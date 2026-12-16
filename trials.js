import {matches} from './match.js'
import {OcgMessageType as M} from 'ocgcore-wasm'
import {choices} from './decisions.js'
import {run} from './engine.js'
import {meets} from './profiles.js'

// Wersje tasowania. 1: xorshift z ziarna wprost (zapisane wyniki: consistency.json, analysis.json, ash-hands.json,
// random-hands.json, testy); dla małych ziaren pierwszy krok jest prawie stały, więc ostatnia karta talii (pierwsza karta
// ręki w treningu) powtarza się u sąsiednich ziaren. 2: ziarno mieszane, potem mulberry32 i Fisher–Yates bez obciążenia modulo.
export const SHUFFLES=[1,2],SHUFFLE=2
const hash32=x=>{x=Math.imul(x^x>>>16,0x7feb352d);x=Math.imul(x^x>>>15,0x846ca68b);return (x^x>>>16)>>>0}
// Generator liczb 32-bitowych z ziarna (całkowite, bezpieczne, także ujemne) i strumienia; ta sama para = ten sam ciąg na każdej maszynie.
export function generator(seed,stream=0){
  if(!Number.isSafeInteger(seed)||!Number.isInteger(stream))throw Error('invalid-seed')
  const hi=Math.floor(seed/4294967296)>>>0
  let a=hash32((seed>>>0)^hash32(hi^hash32((stream^0x9e3779b9)>>>0)))
  const next=()=>{
    a=(a+0x6d2b79f5)>>>0
    let t=Math.imul(a^a>>>15,a|1)
    t^=t+Math.imul(t^t>>>7,t|61)
    return (t^t>>>14)>>>0
  }
  for(let i=0;i<4;i++)next()
  // Liczba całkowita z [0, n) bez obciążenia: wyniki z niepełnego ostatniego przedziału są odrzucane.
  const below=n=>{
    const limit=4294967296-4294967296%n
    let x
    do x=next();while(x>=limit)
    return x%n
  }
  return {next,below}
}
export function shuffle(cards,seed,version=1,stream=0){
  if(!SHUFFLES.includes(version))throw Error('invalid-shuffle')
  if(version===2){
    const {below}=generator(seed,stream)
    for(let i=cards.length-1;i>0;i--){const j=below(i+1);[cards[i],cards[j]]=[cards[j],cards[i]]}
    return
  }
  let x=seed+0x9e3779b9
  for(let i=cards.length-1;i>0;i--){
    x^=x<<13;x^=x>>>17;x^=x<<5
    const j=Math.floor((x>>>0)/4294967296*(i+1))
    ;[cards[i],cards[j]]=[cards[j],cards[i]]
  }
}
// Rozdanie próby n: reszta talii poza otwarciem przetasowana, ręka = otwarcie + pierwsze karty reszty (full).
// Wersja 1: ziarno Math.imul(n,0x45d9f3b) jak w zapisanych wynikach; wersja 2 tasuje z samego n.
export function deal(deck,opening,n,full=false,version=1){
  const rest=deck.main.slice()
  for(const id of opening)rest.splice(rest.indexOf(id),1)
  shuffle(rest,version===1?Math.imul(n,0x45d9f3b):n,version)
  return {rest,hand:full?[...opening,...rest.slice(0,5-opening.length)]:opening}
}
// Match the recorded decisions by label, tolerate reordered indices and optional passes.
// This measures repeatability of a route, not optimal play for a hand.
export function trial(deck,opening,line,profile,n,full=false,onFail,onResult,fixed,version=1){
  const dealt=deal(deck,opening,n,full,version),rest=dealt.rest
  const hand=fixed?.hand??dealt.hand
  const steps=line.steps.filter(s=>!['Pas','Przeciwnik pasuje'].includes(s.label))
  let step=0,ok=false
  const path=[]
  const shuffled=fixed?.deck??{...deck,main:[...opening,...rest]},seed=fixed?.seed??[BigInt(n+1),3n,13n,91n]
  run(shuffled,hand,(m,snapshot)=>{
    if(step===steps.length&&m.type===M.SELECT_IDLECMD){const board=snapshot();ok=meets(profile,board);if(ok)onResult?.({steps:path,board},hand,shuffled,seed);return}
    const options=choices(m,deck)
    const next=options.find(c=>matches(m,c,steps[step]))
    if(next){step++;path.push(next);return next.response}
    if(m.type===M.SELECT_CHAIN&&!m.forced){const pass=options.find(c=>c.response.index===null);if(pass)path.push(pass);return pass?.response}
  },{seed})
  if(!ok)onFail?.(steps[step]?.label??"Pole końcowe",hand,shuffled,seed)
  return ok
}
export function sample(deck,opening,line,profile,total,full=false,version=1){
  let hits=0,errors=0
  const failed={}
  const report=key=>{failed[key]=(failed[key]??0)+1}
  for(let i=1;i<=total;i++){
    try{if(trial(deck,opening,line,profile,i,full,report,undefined,undefined,version))hits++}catch{errors++}
  }
  return {hits,total,errors,failed}
}
