import assert from 'node:assert/strict'
import {OcgMessageType as M} from 'ocgcore-wasm'
import {run} from './engine.js'
import {choices,searchChoices,equal} from './decisions.js'
import {name} from './cards.js'
import {distinct,repeatsOrder} from './deep-options.js'

// Test oracle only: the player's pattern lives here, never in the solver.
const targets={4:14816857,8:56196385,11:56196385,17:56196385,19:14816857,22:30581601,26:33781156,27:56196385,28:30581601}
export const GUIDED=31
// Decisions 32+: a label fragment, or '0' = first option (a pass when the chain prompt allows one).
export const pattern=[
 'Kitt · Tak','Mouser','0','0','Shuraig','Bucephalus II','Springans','Shuraig',
 'Bucephalus','Springans','0','0','Fraktall','0','Chimera','Animimicat',
 '0','0','Aktywuj · Tri-Brigade Fraktall','Liczba · 2','Bucephalus II + Yummy','0','0','Double Dragon',
 '0','0','0','Special Summon · Tri-Brigade Ferrijit','Fraktall','Mouser','0','0',
 '0','0','0','Aktywuj · Tri-Brigade Ferrijit','0','0','Animimicat','0',
 '0','Dołącz do łańcucha · Animimicat','0','0','Animimicat','Funny Dark Rabbit','0','0',
 '0','0','Aktywuj · Funny Dark Rabbit','0','0','Perfect Toon World','0','0',
 '0','Aktywuj · Perfect Toon World','0','0','0','0','Aktywuj · Perfect Toon World','0',
 '0','Toon Bookmark','0','0','Aktywuj · Toon Bookmark','0','0','0',
 'Perfect Toon World · Nie','Faceless Mage','0','0','Aktywuj · Dark-Eyes','Opcja 1','0','0',
 'Perfect Toon World · Tak','Funny Dark Rabbit','Mind Scan','0','0','Pas','0','Aktywuj · Funny Dark Rabbit',
 '0','0','Perfect Toon World','Opcja 1','0','0','Aktywuj · Perfect Toon World','0',
 '0','0','0','Aktywuj · Perfect Toon World','0','0','Funny Dark Rabbit','0',
 '0','Normal Summon · Funny Dark Rabbit','0','0','0','0','0','Aktywuj · Funny Dark Rabbit',
 '0','0','Perfect Toon World','Opcja 1','0','0','Aktywuj · Perfect Toon World','0',
 '0','0','0','Aktywuj · Perfect Toon World','0','0','Evil Box','0',
 '0','Aktywuj · Evil Box','0','0','0','0','Tak','Toon Terror',
 'Opcja 1','0','0','Ustaw · Toon Terror','0','0','0',
]
const pass=x=>x.response.index===null
function pick(n,m,options,tail){
 if(n<=GUIDED)return targets[n]?options.find(x=>x.label.endsWith(' · '+name(targets[n]))):
  n===18?options.find(x=>m.options[x.response.value]===1n):options[0]
 const want=tail[n-GUIDED-1]
 if(want==='0')return m.type===M.SELECT_CHAIN&&options.find(pass)||options[0]
 return options.find(x=>x.label.includes(want))
}
// Follows the first 31 decisions and then `tail`; reports the prompt that comes next.
export function drive(deck,opening,tail=pattern,watch){
 const steps=[],chain=[]
 let next
 run(deck,opening,(m,snapshot)=>{
  const options=searchChoices(choices(m,deck)),n=steps.length+1
  watch?.(n,m,options,snapshot)
  if(n>GUIDED+tail.length){next={type:m.type,code:m.code,labels:options.map(x=>x.label),board:snapshot()};return}
  const step=pick(n,m,options,tail)
  assert.ok(step,`Decyzja ${n}: ${tail[n-GUIDED-1]??''} ∉ ${options.map(x=>x.label).join(' | ')}`)
  steps.push(step)
  return step.response
 },{onMessages:ms=>{for(const m of ms)if(m.type===M.CHAINING&&steps.length>=GUIDED)chain.push([m.chain_size,m.code])}})
 return {steps,chain,next}
}
export function probe(deck,opening,lines){
 const yes=drive(deck,opening,['· Tak']),no=drive(deck,opening,['· Nie'])
 assert.equal(yes.steps.length,GUIDED+1)
 assert.deepEqual(yes.steps.slice(0,GUIDED),no.steps.slice(0,GUIDED))
 const full=drive(deck,opening).steps
 let matched=0,continuation,expected
 for(const line of lines){
  let i=0
  while(i<full.length&&equal(full[i],line.steps[i]))i++
  if(i>matched){matched=i;continuation=line.steps.slice(i,i+2).map(x=>x.label);expected=full[i]?.label}
 }
 return {matched,continuation,expected,guided:GUIDED,pattern:full.length,at32:name(56196385),yes:yes.next.labels,no:no.next.labels}
}
// How many decisions of the pattern are real forks once options that are one choice are merged.
export function forks(deck,opening){
 const total={decisions:0,offered:0,forks:0,options:0,merged:0}
 drive(deck,opening,pattern,(n,m,options)=>{
  if(n>GUIDED+pattern.length)return
  const real=distinct(m,options).filter(c=>!repeatsOrder(m,c))
  total.decisions++
  if(options.length>1)total.offered++
  if(real.length>1){total.forks++;total.options+=real.length}
  total.merged+=options.length-real.length
 })
 return total
}
