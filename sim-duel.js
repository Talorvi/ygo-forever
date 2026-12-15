// „Skrypt kontra AI”: pełne pojedynki treningu bez przeglądarki. Gracz to prosta polityka
// (pierwsza legalna czynność rozwijająca, atak, koniec tury), AI to simulator.js z biblioteką linii.
// npm run test:duel gra 14 ziaren toon.ydk kontra demo.ydk i odwrotnie; kilka ziaren jest też w npm test.
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {parse,card} from './cards.js'
import {discover} from './discovery.js'
import {lesson} from './studio-engine.js'
import {createTraining} from './simulator.js'

export const TURN_LIMIT=40
const read=file=>parse(readFileSync(new URL(file,import.meta.url),'utf8'))
export const decks={toon:read('toon.ydk'),demo:read('demo.ydk')}
const libraries={}
// Toon: linie z przykładu aplikacji. Inne talie: krótka linia solvera na każdą z pierwszych sześciu kart.
export function library(name){
  if(libraries[name])return libraries[name]
  if(name==='toon')return libraries[name]=JSON.parse(readFileSync(new URL('studio-seed.json',import.meta.url),'utf8')).lines.filter(l=>l.picks?.length)
    .map(l=>({key:l.key,opening:l.opening,picks:l.picks,score:l.score}))
  const deck=decks[name],out=[]
  for(const id of new Set(deck.main)){
    if(out.length>=6)break
    try{
      const raw=discover(deck,[id],{budget:1,depth:12}).lines[0]
      if(raw){const l=lesson(deck,[id],raw);if(l.picks?.length)out.push({...l,key:String(id),score:out.length})}
    }catch{}
  }
  return libraries[name]=out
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
export function playGame({ai,player,seed,lines=library(ai),turns=TURN_LIMIT,policy=choose,onState,first='ai'}){
  const game=createTraining({ai:decks[ai]??ai,player:decks[player]??player,seed,library:lines,turns,first})
  const memory={}
  let decisions=0
  try{
    let state=game.begin()
    onState?.(state,game)
    if(state.status==='ready'){state=game.step();onState?.(state,game)}
    for(;decisions<4000&&state.status==='reaction';decisions++){
      state=game.answer(policy(state,game.info(),memory,game.view()).id)
      onState?.(state,game)
    }
    return {state,decisions,info:game.info(),lines:game.lines(),stops:game.stops(),replies:game.replies(),unhandled:game.unhandled(),log:game.log(),view:game.view(),fault:game.fault()}
  }finally{game.close()}
}
// Zestaw gier: ile skończyło się wynikiem, ile limitem tur, średnia liczba tur, nieobsłużone komunikaty, linie AI po turze 1.
export function playSet(seeds,pairs=[['toon','demo'],['demo','toon']],report,policy=choose,first='ai'){
  const total={games:0,result:0,limit:0,stopped:0,turns:0,lateLines:0,lateGames:0,replies:0,attackReplies:0,unhandled:{},issues:[]}
  for(const [ai,player] of pairs)for(const seed of seeds){
    const start=Date.now(),r=playGame({ai,player,seed,policy,first}),end=r.info.end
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
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const start=Date.now(),verbose=process.argv.includes('-v'),one=process.argv.slice(2).find(a=>/^\d+$/.test(a))
  const seeds=one?[Number(one)]:Array.from({length:14},(_,i)=>i+1)
  const wary=process.argv.includes('--ostrozny')
  console.log('Polityka gracza:',wary?'ostrożna (atak tylko silniejszym potworem albo bezpośredni)':'prosta (rozwijaj, atakuj, kończ turę)')
  const t=playSet(seeds,undefined,(ai,player,seed,r,ms)=>{
    console.log(ai,'vs',player,'ziarno',seed,'•',r.state.issue??r.info.end,'• tura',r.info.turn,'• LP AI/gracz',r.info.lp.join('/'),'• zwycięzca',r.info.winner??'-','• decyzje gracza',r.decisions,
      '• linie AI',r.lines.map(l=>'T'+l.turn+' '+l.executed+'/'+l.total).join(', ')||'-','• reakcje AI',r.replies.length,'•',ms+' ms')
    if(verbose)for(const e of r.log)console.log('   T'+e.turn,e.rival?'TY':'AI',e.label,e.against?'<- '+e.against+' ('+e.why+')':'')
  },wary?careful:choose)
  console.log('Gry',t.games,'• wynik',t.result,'• limit tur',t.limit,'• zatrzymane',t.stopped,'• średnia liczba tur',(t.turns/t.games).toFixed(1),
    '• nieobsłużone',JSON.stringify(t.unhandled),'• linie AI po turze 1',t.lateLines,'(w '+t.lateGames+' grach)','• reakcje AI',t.replies,'w tym na atak',t.attackReplies,'• czas',((Date.now()-start)/1000).toFixed(1)+' s')
  for(const x of t.issues)console.log('ZATRZYMANA:',x)
  if(t.stopped)process.exit(1)
}
