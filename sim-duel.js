// „Skrypt kontra AI”: pełne pojedynki treningu bez przeglądarki. Gracz to prosta polityka
// (pierwsza legalna czynność rozwijająca, atak, koniec tury), AI to simulator.js z biblioteką linii.
// npm run test:duel gra 14 ziaren toon.ydk kontra demo.ydk i odwrotnie (w obu wariantach startu), potem mecze AI kontra AI:
// nowe AI przeciw polityce z wersji 3edfd53 oraz strategie między sobą. Kilka gier jest też w npm test.
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {parse,card} from './cards.js'
import {discover} from './discovery.js'
import {lesson} from './studio-engine.js'
import {createTraining} from './simulator.js'
import {SHUFFLE} from './trials.js'
import {announceMatch} from './declare.js'
import {boardEffects} from './board-effects.js'
import {manualImportList} from './manual.js'

export const TURN_LIMIT=40
const read=file=>parse(readFileSync(new URL(file,import.meta.url),'utf8'))
export const decks={toon:read('toon.ydk'),demo:read('demo.ydk'),fraktall:read('fraktall-5JLmaw.ydk')}
const libraries={}
// Toon: linie z przykładu aplikacji. Inne talie: krótka linia solvera na każdą z pierwszych sześciu kart.
export function library(name){
  if(libraries[name])return libraries[name]
  // Ocena linii jak w aplikacji: 10 × interakcje + wieże pola końcowego.
  const rate=l=>{const end=l.frames?.at(-1),fx=end&&boardEffects(end,card);return fx?fx.interactions.length*10+fx.towers.length:0}
  if(name==='toon')return libraries[name]=JSON.parse(readFileSync(new URL('studio-seed.json',import.meta.url),'utf8')).lines.filter(l=>l.picks?.length)
    .map(l=>({key:l.key,opening:l.opening,picks:l.picks,score:rate(l)}))
  return libraries[name]=solverLines(decks[name],rate)
}
function solverLines(deck,rate){
  const out=[]
  for(const id of new Set(deck.main)){
    if(out.length>=6)break
    try{
      const raw=discover(deck,[id],{budget:1,depth:12}).lines[0]
      if(raw){const l=lesson(deck,[id],raw);if(l.picks?.length)out.push({key:String(id),opening:l.opening,picks:l.picks,score:rate(l)})}
    }catch{}
  }
  return out
}
// Własne combo talii z listy combo (manual-data.js listFile, wersja 2): każda linia sprawdzona importem w silniku na tej talii,
// ocena jak w aplikacji (10 × interakcje + wieże pola końcowego), na równi z liniami solvera. Zwraca linie i odrzucone wpisy.
export function ownLibrary(deck,list){
  const rate=l=>{const end=l.frames?.at(-1),fx=end&&boardEffects(end,card);return fx?fx.interactions.length*10+fx.towers.length:0}
  const out=[],skipped=[]
  for(const r of manualImportList(deck,list).results){
    if(!r.ok){skipped.push({label:r.label,reason:r.reason});continue}
    const l=r.line
    out.push({key:l.key,opening:l.opening,picks:l.picks,score:rate(l),source:l.source,...(l.win&&!l.battle?{win:true}:{}),...(l.title?{title:l.title}:{}),...(Number.isInteger(l.end)?{end:l.end}:{})})
  }
  return {lines:out,skipped}
}
// Biblioteka dla dowolnej talii (self-play): talia Toon z przykładu dostaje jego linie, inne krótkie linie solvera jak wyżej.
// own: linie z ownLibrary (własne combo talii) dołączone na równi z liniami solvera.
export function libraryFor(deck,own=null){
  if(own?.length)return [...libraryFor(deck),...own]
  const same=(a,b)=>a.length===b.length&&a.slice().sort().join()===b.slice().sort().join()
  if(same(deck.main,decks.toon.main)&&same(deck.extra,decks.toon.extra))return library('toon')
  const rate=l=>{const end=l.frames?.at(-1),fx=end&&boardEffects(end,card);return fx?fx.interactions.length*10+fx.towers.length:0}
  return solverLines(deck,rate)
}
const GROW=/^(Normal Summon|Special Summon|Aktywuj|Ustaw|Set potwora)/
// Polityka gracza: w oknach reakcji pas, w Main Phase do ośmiu czynności rozwijających, potem atak każdym potworem i koniec tury.
export function choose(state,info,memory){
  const o=state.options
  if(memory.turn!==info.turn){memory.turn=info.turn;memory.acts=0}
  if(info.active!==1||state.prompt==='SELECT_CHAIN')return o.find(x=>x.pass)??o[0]
  if(state.prompt==='SELECT_IDLECMD')return (memory.acts++<8&&o.find(x=>GROW.test(x.label)))||o.find(x=>/Battle Phase/.test(x.label))||o.find(x=>/Zakończ/.test(x.label))||o[0]
  if(state.prompt==='SELECT_BATTLECMD')return o.find(x=>/^Atak/.test(x.label))||o.find(x=>/Zakończ/.test(x.label))||o.at(-1)
  return o[0]
}
// Ostrożniejszy wariant tej samej polityki: atakuje tylko wtedy, gdy AI nie ma potworów albo bazowy ATK atakującego
// przewyższa każdego potwora AI (zakryty liczony jako 2000). Daje dłuższe gry niż atak za wszelką cenę.
export function careful(state,info,memory,view){
  if(info.active!==1||state.prompt!=='SELECT_BATTLECMD')return choose(state,info,memory)
  const o=state.options,wall=Math.max(-1,...view.ai.m.filter(Boolean).map(([id,pos])=>!id?2000:pos&1?card(id)?.attack??0:card(id)?.defense??0))
  return o.find(x=>/^Atak/.test(x.label)&&(card(x.code)?.attack??0)>wall)||o.find(x=>/Zakończ/.test(x.label))||o.at(-1)
}
// Jedna gra do rozstrzygnięcia albo limitu tur. onState dostaje każdy stan, który zobaczyłby gracz.
// shuffle: wersja tasowania (trials.js); 1 = rozdania jak w testach i dawnych pomiarach, pomiary z wiersza poleceń grają SHUFFLE (2).
// untimed: przeszukiwania AI kończy limit rozgrywek, nie zegar (powtarzalne testy).
export function playGame({ai,player,seed,lines=library(ai),turns=TURN_LIMIT,policy=choose,onState,first='ai',shuffle=1,untimed=false}){
  const game=createTraining({ai:decks[ai]??ai,player:decks[player]??player,seed,library:lines,turns,first,shuffle,untimed})
  const memory={}
  let decisions=0
  try{
    let state=game.begin()
    onState?.(state,game)
    if(state.status==='ready'){state=game.step();onState?.(state,game)}
    for(;decisions<4000&&state.status==='reaction';decisions++){
      // Deklaracja nazwy: skryptowany gracz podaje, jak dotąd, pierwszą dopuszczoną kartę własnej talii.
      if(state.declare){
        const mine=decks[player]??player,filter=game.declaring()
        state=game.declare([...mine.main,...mine.extra].find(id=>announceMatch(card(id),filter)))
      }
      else state=game.answer(policy(state,game.info(),memory,game.view()).id)
      onState?.(state,game)
    }
    return {state,decisions,info:game.info(),lines:game.lines(),stops:game.stops(),replies:game.replies(),unhandled:game.unhandled(),log:game.log(),view:game.view(),fault:game.fault()}
  }finally{game.close()}
}
// Zestaw gier: ile skończyło się wynikiem, ile limitem tur, średnia liczba tur, nieobsłużone komunikaty, linie AI po turze 1.
export function playSet(seeds,pairs=[['toon','demo'],['demo','toon']],report,policy=choose,first='ai',shuffle=1){
  const total={games:0,result:0,limit:0,stopped:0,turns:0,lateLines:0,lateGames:0,replies:0,attackReplies:0,unhandled:{},issues:[]}
  for(const [ai,player] of pairs)for(const seed of seeds){
    const start=Date.now(),r=playGame({ai,player,seed,policy,first:typeof first==='function'?first(seed):first,shuffle}),end=r.info.end
    total.games++
    if(r.state.status!=='handed'||r.state.issue){total.stopped++;total.issues.push(ai+' vs '+player+' ziarno '+seed+': '+(r.state.issue??r.state.status)+(r.fault?' '+r.fault.split('\n')[0]:''))}
    else if(end==='win')total.result++
    else total.limit++
    total.turns+=Math.min(r.info.turn,TURN_LIMIT)
    const late=r.lines.filter(l=>l.turn>(r.info.first==='player'?2:1)&&l.executed>0).length
    total.lateLines+=late
    if(late)total.lateGames++
    total.replies+=r.replies.length
    total.attackReplies+=r.replies.filter(x=>x.why.startsWith('atak')).length
    for(const [k,n] of Object.entries(r.unhandled))total.unhandled[k]=(total.unhandled[k]||0)+n
    report?.(ai,player,seed,r,Date.now()-start)
  }
  return total
}
// AI kontra AI: obie strony prowadzi simulator.js. side / rival: {baseline, strategy, level}; baseline to polityka z wersji 3edfd53.
export function playMatch({ai,player,seed,first='ai',turns=TURN_LIMIT,side={},rival={},shuffle=1}){
  const game=createTraining({ai:decks[ai],player:decks[player],seed,library:library(ai),turns,first,shuffle,...side,rival:{library:library(player),...rival}})
  try{
    let state=game.begin()
    if(state.status==='ready')state=game.step()
    return {state,info:game.info(),lines:game.lines(),rivalLines:game.rivalLines(),stats:game.stats(),unhandled:game.unhandled(),log:game.log(),fault:game.fault()}
  }finally{game.close()}
}
const tally=()=>({games:0,wins:0,turns:0,ms:0,lateTurns:0,lateDecisions:0,lateSkipped:0,searches:0,better:0,runs:0,played:0,checks:0,useless:0,held:0,lethal:0,defended:0,
  waryChecks:0,warySims:0,waryBaits:0,warySwitches:0,waryMs:0,slowest:0})
function count(t,stats,lines,opening,won){
  t.games++
  if(won)t.wins++
  for(const k of ['turns','ms','searches','better','runs','played','checks','useless','held','lethal','defended','waryChecks','warySims','waryBaits','warySwitches','waryMs'])t[k]+=stats[k]
  t.slowest=Math.max(t.slowest,stats.slowest??0)
  // Tury po pierwszej własnej turze: tam linie nagrane na pustym polu trafiają na pole po kilku turach gry.
  t.lateTurns+=Math.max(0,stats.turns-1)
  for(const l of lines)if(l.turn>opening){t.lateDecisions+=l.executed;t.lateSkipped+=l.skipped??0}
}
// Nowe AI kontra polityka odniesienia: każda para talii, każde ziarno, oba warianty startu i obie strony stołu.
export function compare(seeds,pairs,report,shuffle=SHUFFLE){
  const total={games:0,stopped:0,limit:0,draws:0,fresh:tally(),old:tally(),unhandled:{},issues:[],byPair:{}}
  for(const [x,y] of pairs)for(const seed of seeds)for(const first of ['ai','player'])for(const fresh of ['ai','player']){
    const start=Date.now()
    const r=playMatch({ai:x,player:y,seed,first,side:{baseline:fresh!=='ai'},rival:{baseline:fresh!=='player'},shuffle})
    total.games++
    const bad=r.state.status!=='handed'||r.state.issue
    if(bad){total.stopped++;total.issues.push(x+' vs '+y+' ziarno '+seed+' start '+first+' nowe '+fresh+': '+(r.state.issue??r.state.status)+(r.fault?' '+r.fault.split('\n')[0]:''))}
    else if(r.info.end!=='win')total.limit++
    else if(r.info.winner===2)total.draws++
    const winner=bad||r.info.end!=='win'?null:r.info.winner===0?'ai':r.info.winner===1?'player':null
    const pair=total.byPair[x+' vs '+y]??={games:0,fresh:0,old:0}
    pair.games++
    if(winner)pair[winner===fresh?'fresh':'old']++
    count(fresh==='ai'?total.fresh:total.old,r.stats.ai,r.lines,first==='ai'?1:2,winner==='ai')
    count(fresh==='player'?total.fresh:total.old,r.stats.rival,r.rivalLines,first==='player'?1:2,winner==='player')
    for(const [k,n] of Object.entries(r.unhandled))total.unhandled[k]=(total.unhandled[k]||0)+n
    report?.(x,y,seed,first,fresh,r,Date.now()-start)
  }
  return total
}
// Jawne interakcje: to samo nowe AI z oceną najgorszego przypadku (wary) i bez niej, każda gra w obu wariantach startu i z zamianą stron.
export function compareWary(seeds,pairs,report,shuffle=SHUFFLE){
  const total={games:0,stopped:0,limit:0,draws:0,wary:tally(),plain:tally(),unhandled:{},issues:[]}
  for(const [x,y] of pairs)for(const seed of seeds)for(const first of ['ai','player'])for(const wary of ['ai','player']){
    const start=Date.now()
    const r=playMatch({ai:x,player:y,seed,first,side:{wary:wary==='ai'},rival:{wary:wary==='player'},shuffle})
    total.games++
    const bad=r.state.status!=='handed'||r.state.issue
    if(bad){total.stopped++;total.issues.push(x+' vs '+y+' ziarno '+seed+' start '+first+' wary '+wary+': '+(r.state.issue??r.state.status)+(r.fault?' '+r.fault.split('\n')[0]:''))}
    else if(r.info.end!=='win')total.limit++
    else if(r.info.winner===2)total.draws++
    const winner=bad||r.info.end!=='win'?null:r.info.winner===0?'ai':r.info.winner===1?'player':null
    count(wary==='ai'?total.wary:total.plain,r.stats.ai,r.lines,first==='ai'?1:2,winner==='ai')
    count(wary==='player'?total.wary:total.plain,r.stats.rival,r.rivalLines,first==='player'?1:2,winner==='player')
    for(const [k,n] of Object.entries(r.unhandled))total.unhandled[k]=(total.unhandled[k]||0)+n
    report?.(x,y,seed,first,wary,r,Date.now()-start)
  }
  return total
}
// Strategie między sobą na tej samej talii: każda para strategii, oba warianty startu i obie strony stołu.
export function strategyTable(deck,seeds,ids=['combo','control','aggro','midrange'],report,shuffle=SHUFFLE){
  const wins=Object.fromEntries(ids.map(id=>[id,{games:0,wins:0,against:{}}]))
  let stopped=0,games=0
  for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++)for(const seed of seeds)for(const first of ['ai','player'])for(const flip of [false,true]){
    const a=flip?ids[j]:ids[i],b=flip?ids[i]:ids[j]
    const r=playMatch({ai:deck,player:deck,seed,first,side:{strategy:a},rival:{strategy:b},shuffle})
    games++
    if(r.state.status!=='handed'||r.state.issue){stopped++;continue}
    wins[a].games++;wins[b].games++
    const w=r.info.end==='win'?r.info.winner===0?a:r.info.winner===1?b:null:null
    if(w){wins[w].wins++;const l=w===a?b:a;wins[w].against[l]=(wins[w].against[l]||0)+1}
    report?.(a,b,seed,first,r)
  }
  return {wins,stopped,games}
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  // --tasowanie 1: rozdania sprzed zmiany tasowania (do porównań z dawnymi pomiarami); domyślnie SHUFFLE.
  const args=process.argv.slice(2),start=Date.now(),verbose=args.includes('-v'),at=args.indexOf('--tasowanie')
  const one=args.find((a,i)=>/^\d+$/.test(a)&&(at<0||i!==at+1)),deal=at<0?SHUFFLE:Number(args[at+1])
  console.log('Tasowanie talii: wersja',deal)
  const only=['--skrypt','--porownanie','--strategie'].filter(a=>args.includes(a)),want=part=>only.length?only.includes(part):!args.includes('--jawne')
  const pct=(a,b)=>b?Math.round(100*a/b)+'%':'-',avg=(a,b,d=1)=>b?(a/b).toFixed(d):'-'
  let failed=false
  if(want('--skrypt')){
    const seeds=one?[Number(one)]:Array.from({length:14},(_,i)=>i+1)
    const wary=args.includes('--ostrozny')
    console.log('== Skrypt kontra AI ==  polityka gracza:',wary?'ostrożna (atak tylko silniejszym potworem albo bezpośredni)':'prosta (rozwijaj, atakuj, kończ turę)','• start: ziarna nieparzyste AI, parzyste gracz')
    const t=playSet(seeds,undefined,(ai,player,seed,r,ms)=>{
      console.log(ai,'vs',player,'ziarno',seed,'• zaczyna',r.info.first,'•',r.info.strategy.name,'•',r.state.issue??r.info.end,'• tura',r.info.turn,'• LP AI/gracz',r.info.lp.join('/'),'• zwycięzca',r.info.winner??'-','• decyzje gracza',r.decisions,
        '• linie AI',r.lines.map(l=>'T'+l.turn+' '+l.executed+'/'+l.total).join(', ')||'-','• reakcje AI',r.replies.length,'•',ms+' ms')
      if(verbose)for(const e of r.log)console.log('   T'+e.turn,e.rival?'TY':'AI',e.label,e.search?'[przeszukiwanie]':'',e.against?'<- '+e.against+' ('+e.why+')':'')
    },wary?careful:choose,seed=>seed%2?'ai':'player',deal)
    console.log('Gry',t.games,'• wynik',t.result,'• limit tur',t.limit,'• zatrzymane',t.stopped,'• średnia liczba tur',(t.turns/t.games).toFixed(1),
      '• nieobsłużone',JSON.stringify(t.unhandled),'• linie AI po pierwszej turze AI',t.lateLines,'(w '+t.lateGames+' grach)','• reakcje AI',t.replies,'w tym na atak',t.attackReplies,'• czas',((Date.now()-start)/1000).toFixed(1)+' s')
    for(const x of t.issues)console.log('ZATRZYMANA:',x)
    if(t.stopped||Object.keys(t.unhandled).length)failed=true
  }
  if(want('--porownanie')){
    const at=Date.now(),seeds=one?[Number(one)]:[1,2,3]
    const pairs=[['toon','toon'],['demo','demo'],['fraktall','fraktall'],['toon','demo'],['toon','fraktall'],['demo','fraktall']]
    console.log('== Nowe AI kontra polityka 3edfd53 ==  ziarna',seeds.join(', '),'• każda gra w obu wariantach startu i z zamianą stron')
    const t=compare(seeds,pairs,(x,y,seed,first,fresh,r,ms)=>{
      if(verbose)console.log(x,'vs',y,'ziarno',seed,'• zaczyna',first,'• nowe AI:',fresh==='ai'?x:y,'('+(fresh==='ai'?r.info.strategy.name:'druga strona')+')','•',r.state.issue??r.info.end,'• tura',r.info.turn,'• LP',r.info.lp.join('/'),'• zwycięzca',r.info.winner??'-','•',ms+' ms')
    },deal)
    const decided=t.fresh.wins+t.old.wins
    console.log('Gry',t.games,'• rozstrzygnięte',decided,'• limit tur',t.limit,'• remisy',t.draws,'• zatrzymane',t.stopped,'• nieobsłużone',JSON.stringify(t.unhandled),'• czas',((Date.now()-at)/1000).toFixed(1)+' s')
    console.log('Wygrane nowego AI',t.fresh.wins,'z',decided,'rozstrzygniętych ('+pct(t.fresh.wins,decided)+') • stara polityka',t.old.wins)
    for(const [k,p] of Object.entries(t.byPair))console.log('  ',k,'• gry',p.games,'• nowe',p.fresh,'• stare',p.old)
    for(const [label,s] of [['nowe AI',t.fresh],['polityka 3edfd53',t.old]])console.log(label,'• decyzje z linii biblioteki na turę po pierwszej własnej',avg(s.lateDecisions,s.lateTurns),'('+s.lateDecisions+' w '+s.lateTurns+' turach, pominięte kroki '+s.lateSkipped+')',
      '• średni czas tury',avg(s.ms,s.turns,0)+' ms','• przeszukiwania',s.searches,'(rozgrywki '+s.runs+', lepsze niż zachłanny przebieg '+s.better+', zagrane decyzje '+s.played+')',
      '• sprawdzenia reakcji w silniku',s.checks,'(odrzucone jako bezużyteczne '+s.useless+')','• wstrzymane odpowiedzi',s.held,'• ataki na zabójstwo',s.lethal,'• ruchy obronne',s.defended)
    for(const x of t.issues)console.log('ZATRZYMANA:',x)
    if(t.stopped||Object.keys(t.unhandled).length)failed=true
  }
  if(want('--strategie')){
    const at=Date.now(),seeds=one?[Number(one)]:[1]
    for(const deck of ['toon','fraktall']){
      const t=strategyTable(deck,seeds,undefined,undefined,deal)
      console.log('== Strategie między sobą • talia',deck,'==  gry',t.games,'• zatrzymane',t.stopped,'• czas',((Date.now()-at)/1000).toFixed(1)+' s')
      for(const [id,s] of Object.entries(t.wins))console.log('  ',id,'• wygrane',s.wins,'z',s.games,'('+pct(s.wins,s.games)+')','• z kim:',Object.entries(s.against).map(([k,n])=>k+' '+n).join(', ')||'-')
      if(t.stopped)failed=true
    }
  }
  // Tylko na żądanie (nie wchodzi do npm run test:duel): node sim-duel.js --jawne [--para toon,fraktall] [--ziarna 1,2,3]
  if(args.includes('--jawne')){
    const at=Date.now(),list=args[args.indexOf('--ziarna')+1],duo=args[args.indexOf('--para')+1]
    const seeds=args.includes('--ziarna')?list.split(',').map(Number):one?[Number(one)]:[1,2,3,4,5,6]
    const pairs=args.includes('--para')?[duo.split(',')]:[['toon','toon'],['demo','demo'],['fraktall','fraktall'],['toon','demo'],['toon','fraktall'],['demo','fraktall']]
    console.log('== Jawne interakcje gracza w symulacjach: nowe AI z oceną najgorszego przypadku kontra to samo AI bez niej ==  pary',pairs.map(p=>p.join('-')).join(', '),'• ziarna',seeds.join(', '),'• oba warianty startu i zamiana stron')
    const t=compareWary(seeds,pairs,(x,y,seed,first,wary,r,ms)=>{
      if(!verbose)return
      const s=wary==='ai'?r.stats.ai:r.stats.rival
      console.log(x,'vs',y,'ziarno',seed,'• zaczyna',first,'• z oceną:',wary==='ai'?x:y,'•',r.state.issue??r.info.end,'• tura',r.info.turn,'• zwycięzca',r.info.winner??'-','• sprawdzenia',s.waryChecks,'kopie',s.warySims,'wabienie',s.waryBaits,'zmiana linii',s.warySwitches,'•',ms+' ms')
      for(const e of r.log)if(e.thought)console.log('   T'+e.turn,e.label)
    },deal)
    const decided=t.wary.wins+t.plain.wins
    console.log('Gry',t.games,'• rozstrzygnięte',decided,'• limit tur',t.limit,'• remisy',t.draws,'• zatrzymane',t.stopped,'• nieobsłużone',JSON.stringify(t.unhandled),'• czas',((Date.now()-at)/1000).toFixed(1)+' s')
    console.log('Wygrane z oceną najgorszego przypadku',t.wary.wins,'z',decided,'rozstrzygniętych ('+pct(t.wary.wins,decided)+') • bez niej',t.plain.wins)
    for(const [label,s] of [['z oceną',t.wary],['bez oceny',t.plain]])console.log(label,'• tury AI',s.turns,'• średni czas tury',avg(s.ms,s.turns,0)+' ms','• najdłuższa tura',s.slowest+' ms','• przeszukiwania',s.searches,
      '• sprawdzenia najgorszego przypadku',s.waryChecks,'(kopie pojedynku '+s.warySims+', czas '+s.waryMs+' ms)','• zmienione decyzje',s.waryBaits+s.warySwitches,'(wabienie '+s.waryBaits+', inna linia '+s.warySwitches+')')
    for(const x of t.issues)console.log('ZATRZYMANA:',x)
    if(t.stopped||Object.keys(t.unhandled).length)failed=true
  }
  console.log('Czas łącznie',((Date.now()-start)/1000).toFixed(1)+' s')
  if(failed)process.exit(1)
}
