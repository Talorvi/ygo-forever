import {matches} from './match.js'
import {OcgMessageType as M} from 'ocgcore-wasm'
import {choices} from './decisions.js'
import {run} from './engine.js'
import {meets} from './profiles.js'

export function shuffle(cards,seed){
  let x=seed+0x9e3779b9
  for(let i=cards.length-1;i>0;i--){
    x^=x<<13;x^=x>>>17;x^=x<<5
    const j=Math.floor((x>>>0)/4294967296*(i+1))
    ;[cards[i],cards[j]]=[cards[j],cards[i]]
  }
}
// Match the recorded decisions by label, tolerate reordered indices and optional passes.
// This measures repeatability of a route, not optimal play for a hand.
export function trial(deck,opening,line,profile,n,full=false,onFail,onResult,fixed){
  const rest=deck.main.slice()
  for(const id of opening)rest.splice(rest.indexOf(id),1)
  shuffle(rest,Math.imul(n,0x45d9f3b))
  const hand=fixed?.hand??(full?[...opening,...rest.slice(0,5-opening.length)]:opening)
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
export function sample(deck,opening,line,profile,total,full=false){
  let hits=0,errors=0
  const failed={}
  const report=key=>{failed[key]=(failed[key]??0)+1}
  for(let i=1;i<=total;i++){
    try{if(trial(deck,opening,line,profile,i,full,report))hits++}catch{errors++}
  }
  return {hits,total,errors,failed}
}
