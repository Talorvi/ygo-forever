// Raport talii z gier self-play (selfplay.js): plik <talia>.report.json w katalogu przebiegu i podsumowanie w konsoli.
// npm run report -- --deck A.ydk [--from katalog]
// Uczciwość: przy każdej liczbie wielkość próby, przedział Wilsona 95%; porównania „z kartą / bez” tylko przy próbie ≥ 30
// w obu grupach, a „lepsza” / „gorsza” tylko wtedy, gdy przedziały się nie pokrywają.
import {readFileSync,writeFileSync,existsSync,readdirSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {card} from './cards.js'
import {dataDir,readDeck,deckHash,readGames,runName} from './selfplay.js'

export const REPORT_FORMAT='tcg-deck-report',REPORT_VERSION=1,MIN_SAMPLE=30,Z=1.96
const name=id=>card(id)?.name??String(id)
// Przedział Wilsona 95% dla k sukcesów na n prób.
export function wilson(k,n,z=Z){
  if(!n)return [0,1]
  const p=k/n,d=1+z*z/n,c=p+z*z/(2*n),h=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))
  return [Math.max(0,(c-h)/d),Math.min(1,(c+h)/d)]
}
const r4=x=>Math.round(x*1e4)/1e4
export function rate(wins,n){return {n,wins,rate:n?r4(wins/n):null,ci:wilson(wins,n).map(r4)}}
// „lepsza” / „gorsza” tylko przy rozłącznych przedziałach i próbie ≥ MIN_SAMPLE po obu stronach.
export function verdict(x,y){
  if(x.n<MIN_SAMPLE||y.n<MIN_SAMPLE)return null
  return x.ci[0]>y.ci[1]?'lepsza':x.ci[1]<y.ci[0]?'gorsza':null
}
// Porównanie grup: gry, w których cecha wystąpiła, i reszta. Wynik tylko przy próbie ≥ MIN_SAMPLE w obu grupach.
function split(obs,has){
  let n=0,w=0,N=0,W=0
  for(const o of obs){if(has(o)){n++;w+=o.won}else{N++;W+=o.won}}
  if(n<MIN_SAMPLE||N<MIN_SAMPLE)return null
  const x=rate(w,n),y=rate(W,N)
  return {with:x,without:y,diff:r4(x.rate-y.rate),verdict:verdict(x,y)}
}
// Klucz zagrania: a:kod#n (efekt n karty), a:kod#dN (opis spoza tekstów karty, np. systemowy), a:kod#- (bez opisu), n/s/f/t:kod.
const playKey=p=>p[1]==='a'?'a:'+p[2]+'#'+(p[3]==null?'-':typeof p[3]==='string'?'d'+p[3]:p[3]):p[1]+':'+p[2]
function playLabel(k){
  const [kind,rest]=k.split(':'),[code,eff]=rest.split('#')
  const what={a:'aktywacja',n:'Normal Summon',s:'Special Summon',f:'Flip Summon',t:'ustawienie'}[kind]
  return name(Number(code))+' • '+what+(kind==='a'?eff==='-'?'':eff.startsWith('d')?' (opis '+eff.slice(1)+')':' (efekt '+eff+')':'')
}
// Obserwacje: jedna na grę i stronę grającą badaną talią (w lustrze dwie na grę, strony a i b).
export function observations(games,sides){
  const obs=[]
  for(const g of games){
    if(g.end==='crash'||g.end==='stopped'||!g.hands)continue
    for(const s of sides){
      const own=g.log.find(t=>t.p===s)
      obs.push({seed:g.seed,side:s,role:g.first===s?'first':'second',won:g.winner===s?1:0,decided:g.winner==='a'||g.winner==='b',draw:g.winner==='draw',
        end:g.end,turns:g.turns,hand:g.hands[s],
        plays:own?own.plays.filter(p=>p[0]===s).map(playKey):[],
        field:own?.board?.[s]??null,
        lines:g.log.flatMap(t=>t.lines.filter(l=>l.s===s))})
    }
  }
  return obs
}
function top(map,n){return [...map].sort((x,y)=>y[1]-x[1]||String(x[0]).localeCompare(String(y[0]))).slice(0,n)}
function firstTurn(obs){
  const keys=new Set(obs.flatMap(o=>o.plays))
  const plays=[]
  for(const k of keys){const s=split(obs,o=>o.plays.includes(k));if(s)plays.push({key:k,label:playLabel(k),...s})}
  plays.sort((x,y)=>y.with.n-x.with.n||x.key.localeCompare(y.key))
  const openers=won=>{
    const group=obs.filter(o=>o.won===won),m=new Map()
    for(const o of group){const k=o.plays[0]??'(brak zagrań)';m.set(k,(m.get(k)||0)+1)}
    return {games:group.length,top:top(m,10).map(([k,count])=>({key:k,label:k==='(brak zagrań)'?k:playLabel(k),count,share:r4(count/group.length)}))}
  }
  const byKey=new Map(),byIx=new Map()
  for(const o of obs){
    if(!o.field)continue
    const k=o.field.fk.join(' ')||'(puste pole)'
    const a=byKey.get(k)??byKey.set(k,{n:0,wins:0}).get(k);a.n++;a.wins+=o.won
    const b=byIx.get(o.field.ix)??byIx.set(o.field.ix,{n:0,wins:0}).get(o.field.ix);b.n++;b.wins+=o.won
  }
  const label=k=>k==='(puste pole)'?k:k.split(' ').map(x=>name(Number(x.slice(1,-1)))+(x.endsWith('-')?' (zakryta)':'')).join(', ')
  const fields=[...byKey].map(([k,v])=>({key:k,label:label(k),...rate(v.wins,v.n)})).sort((x,y)=>y.n-x.n||x.key.localeCompare(y.key))
  // Ranking pól: tylko pola z próbą ≥ MIN_SAMPLE, kolejność po dolnej granicy przedziału (ostrożna).
  const ranked=fields.filter(f=>f.n>=MIN_SAMPLE).sort((x,y)=>y.ci[0]-x.ci[0]||y.n-x.n)
  return {games:obs.length,wins:obs.reduce((s,o)=>s+o.won,0),plays,openers:{won:openers(1),lost:openers(0)},
    fields:{distinct:fields.length,common:fields.slice(0,15),ranked,byInteractions:[...byIx].sort((x,y)=>x[0]-y[0]).map(([ix,v])=>({interactions:ix,...rate(v.wins,v.n)}))}}
}
// libraries: linie bibliotek z katalogu przebiegu (library-a.json / library-b.json), do podpisania linii kartami otwarcia.
export function buildReport(games,{deck,meta,sides,libraries=[]}){
  const all=games.length,crash=games.filter(g=>g.end==='crash').length,stopped=games.filter(g=>g.end==='stopped').length
  const obs=observations(games,sides)
  const role=r=>{const o=obs.filter(x=>x.role===r);return rate(o.reduce((s,x)=>s+x.won,0),o.length)}
  const used=games.filter(g=>g.end!=='crash'&&g.end!=='stopped'&&g.hands)
  const dist={}
  for(const g of used)if(g.winner)dist[g.turns]=(dist[g.turns]||0)+1
  const decided=used.filter(g=>g.winner==='a'||g.winner==='b')
  const overall={games:used.length,observations:obs.length,wins:obs.reduce((s,o)=>s+o.won,0),first:role('first'),second:role('second'),
    total:rate(obs.reduce((s,o)=>s+o.won,0),obs.length),
    turnLimit:used.filter(g=>g.end==='turn-limit').length,draws:used.filter(g=>g.winner==='draw').length,
    turns:{mean:used.length?r4(used.reduce((s,g)=>s+g.turns,0)/used.length):null,meanDecided:decided.length?r4(decided.reduce((s,g)=>s+g.turns,0)/decided.length):null,
      distribution:Object.fromEntries(Object.entries(dist).sort((x,y)=>x[0]-y[0]))}}
  overall.firstVsSecond=verdict(overall.first,overall.second)
  // Karty w ręce startowej: obecność co najmniej jednej kopii; pary dwóch różnych kart.
  const codes=[...new Set(obs.flatMap(o=>o.hand))].sort((x,y)=>x-y)
  const handCards=[],small=[]
  for(const c of codes){
    const s=split(obs,o=>o.hand.includes(c))
    if(s)handCards.push({code:c,name:name(c),...s})
    else small.push({code:c,name:name(c),n:obs.filter(o=>o.hand.includes(c)).length})
  }
  handCards.sort((x,y)=>y.diff-x.diff||x.code-y.code)
  const handPairs=[]
  for(let i=0;i<codes.length;i++)for(let j=i+1;j<codes.length;j++){
    const x=codes[i],y=codes[j],s=split(obs,o=>o.hand.includes(x)&&o.hand.includes(y))
    if(s)handPairs.push({codes:[x,y],names:[name(x),name(y)],...s})
  }
  handPairs.sort((p,q)=>q.diff-p.diff||p.codes[0]-q.codes[0]||p.codes[1]-q.codes[1])
  // Linie z biblioteki: gry, w których strona zaczęła linię (wykonała co najmniej jedną decyzję); plan z samego przeszukiwania osobno.
  const lineMap=new Map()
  for(const o of obs){
    const keys=new Set(o.lines.map(l=>l.k??'(plan bez linii z biblioteki)'))
    for(const k of keys){const v=lineMap.get(k)??lineMap.set(k,{n:0,wins:0,starts:0}).get(k);v.n++;v.wins+=o.won}
    for(const l of o.lines)lineMap.get(l.k??'(plan bez linii z biblioteki)').starts++
  }
  const openings=new Map(libraries.filter(l=>l?.key!=null&&Array.isArray(l.opening)).map(l=>[String(l.key),l.opening]))
  const lineLabel=k=>openings.has(k)?openings.get(k).map(name).join(' + ')+' ['+k+']':/^\d+$/.test(k)?name(Number(k))+' ('+k+')':k
  const lines=[...lineMap].map(([k,v])=>{
    const x=rate(v.wins,v.n),rest=obs.filter(o=>!o.lines.some(l=>(l.k??'(plan bez linii z biblioteki)')===k)),y=rate(rest.reduce((s,o)=>s+o.won,0),rest.length)
    return {key:k,label:lineLabel(k),games:v.n,starts:v.starts,...x,without:y,verdict:verdict(x,y)}
  }).sort((x,y)=>y.games-x.games||x.key.localeCompare(y.key))
  return {format:REPORT_FORMAT,version:REPORT_VERSION,deck:{name:deck.name,hash:deckHash(deck)},
    source:{rival:meta?.rival??null,level:meta?.level??null,shuffle:meta?.shuffle??null,games:all,excluded:{crash,stopped},sides,mirror:sides.length===2},
    method:{interval:'Wilson 95%',minSample:MIN_SAMPLE,verdict:'lepsza/gorsza tylko gdy przedziały 95% są rozłączne; brak poprawki na wielokrotne porównania',
      observations:sides.length===2?'lustro: dwie obserwacje na grę (obie strony), wyniki obu stron są zależne':'jedna obserwacja na grę',firstTurn:'pierwsza własna tura strony (tura 1, gdy zaczyna, tura 2, gdy gra jako druga)'},
    overall,handCards,handCardsSmall:small,handPairs,
    firstTurn:{first:firstTurn(obs.filter(o=>o.role==='first')),second:firstTurn(obs.filter(o=>o.role==='second'))},lines}
}
const pct=x=>x==null?'-':(100*x).toFixed(1)+'%'
const ci=r=>pct(r.rate)+' ['+pct(r.ci[0])+'–'+pct(r.ci[1])+'] n='+r.n
const mark=v=>v?' ← '+v.toUpperCase():''
export function formatReport(r){
  const out=[],o=r.overall
  out.push('Raport talii '+r.deck.name+' ('+r.deck.hash+') • rywal '+(r.source.rival?.name??'?')+' • poziom '+r.source.level+' • gier '+o.games+(r.source.mirror?' (lustro: '+o.observations+' obserwacji, obie strony)':'')
    +(r.source.excluded.crash+r.source.excluded.stopped?' • pominięte: awarie '+r.source.excluded.crash+', zatrzymane '+r.source.excluded.stopped:''))
  out.push('Przedziały: Wilson 95%. „LEPSZA/GORSZA” tylko przy rozłącznych przedziałach i próbie ≥ '+MIN_SAMPLE+' w obu grupach; bez poprawki na wiele porównań.')
  out.push('','== Ogólnie ==')
  out.push('Wygrane jako pierwszy: '+ci(o.first))
  out.push('Wygrane jako drugi:    '+ci(o.second)+(o.firstVsSecond?' • pierwszy: '+o.firstVsSecond:' • przedziały się pokrywają'))
  out.push('Limit tur: '+o.turnLimit+' • remisy: '+o.draws+' • średnio tur: '+(o.turns.mean??0).toFixed(2)+' (rozstrzygnięte: '+(o.turns.meanDecided??0).toFixed(2)+', n='+Object.values(o.turns.distribution).reduce((s,v)=>s+v,0)+')')
  out.push('Tura zakończenia: '+Object.entries(o.turns.distribution).map(([t,n])=>t+': '+n).join(' • '))
  const rows=(list,f,n=8)=>list.slice(0,n).forEach(x=>out.push('  '+f(x)))
  out.push('','== Karty w ręce startowej (z kartą / bez, próba ≥ '+MIN_SAMPLE+') ==')
  if(!r.handCards.length)out.push('  za mała próba')
  rows(r.handCards,x=>x.name+': '+ci(x.with)+' / '+ci(x.without)+mark(x.verdict),12)
  if(r.handCards.length>12)out.push('  … i '+(r.handCards.length-12)+' więcej w pliku')
  out.push('','== Pary kart w ręce (najwyższa i najniższa różnica, próba ≥ '+MIN_SAMPLE+') ==')
  if(!r.handPairs.length)out.push('  za mała próba')
  const pairs=r.handPairs.length>10?[...r.handPairs.slice(0,5),null,...r.handPairs.slice(-5)]:r.handPairs
  for(const x of pairs)out.push(x?'  '+x.names.join(' + ')+': '+ci(x.with)+' / '+ci(x.without)+mark(x.verdict):'  …')
  for(const [role,label] of [['first','jako pierwszy (tura 1)'],['second','jako drugi (tura 2)']]){
    const f=r.firstTurn[role]
    out.push('','== Pierwsza własna tura '+label+' • gier '+f.games+', wygranych '+f.wins+' ==')
    out.push(' Zagrania (z zagraniem / bez):')
    if(!f.plays.length)out.push('  za mała próba')
    rows(f.plays,x=>x.label+': '+ci(x.with)+' / '+ci(x.without)+mark(x.verdict))
    for(const [k,t] of [['won','wygranych'],['lost','przegranych']])out.push(' Pierwsze zagranie w grach '+t+' ('+f.openers[k].games+'): '+f.openers[k].top.slice(0,4).map(x=>x.label+' '+x.count+' ('+pct(x.share)+')').join(' • '))
    out.push(' Interakcje na polu po turze: '+f.fields.byInteractions.map(x=>x.interactions+': '+ci(x)).join(' • '))
    out.push(' Pola końca tury (różnych: '+f.fields.distinct+'), próba ≥ '+MIN_SAMPLE+', po dolnej granicy przedziału:')
    if(!f.fields.ranked.length)out.push('  żadne pole nie powtórzyło się '+MIN_SAMPLE+' razy; najczęstsze: '+f.fields.common.slice(0,3).map(x=>x.label+' n='+x.n+' ('+pct(x.rate)+')').join(' • '))
    rows(f.fields.ranked,x=>x.label+': '+ci(x),5)
  }
  out.push('','== Linie z biblioteki (gry z linią / bez) ==')
  rows(r.lines,x=>x.label+': użyta w '+x.games+' grach ('+x.starts+' razy) • '+ci(x)+' / '+ci(x.without)+mark(x.verdict),12)
  return out.join('\n')
}
// Katalogi przebiegów badanej talii: --from albo przebieg lustrzany na poziomie fast w katalogu danych.
export function load(dir,deck){
  const metaFile=join(dir,'meta.json')
  if(!existsSync(metaFile))throw Error('Brak '+metaFile+' (to nie jest katalog przebiegu self-play).')
  const meta=JSON.parse(readFileSync(metaFile,'utf8')),h=deckHash(deck),sides=[]
  if(meta.deck.hash===h)sides.push('a')
  if(meta.rival.hash===h)sides.push('b')
  if(!sides.length)throw Error('Przebieg w '+dir+' nie zawiera talii '+deck.name+' ('+h+'): '+meta.deck.name+' kontra '+meta.rival.name+'.')
  const libraries=sides.flatMap(s=>{const f=join(dir,'library-'+s+'.json');return existsSync(f)?JSON.parse(readFileSync(f,'utf8')):existsSync(join(dir,'library-a.json'))?JSON.parse(readFileSync(join(dir,'library-a.json'),'utf8')):[]})
  return {meta,sides,libraries,games:readGames(join(dir,'games.jsonl'))}
}
function main(){
  const argv=process.argv.slice(2),o={}
  for(let i=0;i<argv.length;i+=2){if(!argv[i].startsWith('--')||argv[i+1]==null)throw Error('Użycie: npm run report -- --deck A.ydk [--from katalog]');o[argv[i].slice(2)]=argv[i+1]}
  if(!o.deck)throw Error('Użycie: npm run report -- --deck A.ydk [--from katalog]')
  const deck=readDeck(o.deck)
  let dir=o.from&&resolve(o.from)
  if(!dir){
    dir=join(dataDir(),runName(deck,deck,'fast'))
    if(!existsSync(dir)){
      const root=dataDir(),found=existsSync(root)?readdirSync(root).filter(d=>d.startsWith(deck.name+'.'+deckHash(deck))):[]
      throw Error('Brak przebiegu '+dir+'. '+(found.length?'Przebiegi tej talii: '+found.join(', ')+' (podaj --from).':'Najpierw: npm run selfplay -- --deck '+o.deck))
    }
  }
  const {meta,sides,libraries,games}=load(dir,deck)
  if(!games.length)throw Error('Brak gier w '+join(dir,'games.jsonl'))
  const r=buildReport(games,{deck,meta,sides,libraries}),file=join(dir,deck.name+'.report.json')
  writeFileSync(file,JSON.stringify(r,null,1)+'\n')
  console.log(formatReport(r))
  console.log('\nZapisano:',file)
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))try{main()}catch(e){console.error('Błąd:',e.message);process.exit(1)}
