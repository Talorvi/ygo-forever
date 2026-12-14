import {fieldKeys} from './studio-analysis.js'
// Pole końcowe liczymy jak w reszcie aplikacji: ID, liczba kopii, strefa potworów lub S/T, zakrycie.
export function boardKey(frame){return fieldKeys(frame).join(' ')}
export function lineCost(l){return l.picks?.length??l.frames.reduce((n,f)=>n+f.moves.length,0)}
// scores: Map(klucz linii → {total,...}) z rankingu 1.2 albo nic.
export function endboards(lines,scores){
 const groups=new Map()
 for(const l of lines){
   const frame=l.frames.at(-1),key=boardKey(frame)
   if(!groups.has(key))groups.set(key,{key,cards:frame.monsters.length+frame.spells.length,lines:[],openings:new Map()})
   const g=groups.get(key),o=l.opening.join()
   g.lines.push(l)
   if(!g.openings.has(o))g.openings.set(o,{opening:l.opening,count:0})
   g.openings.get(o).count++
 }
 const shorter=(a,b)=>lineCost(a)-lineCost(b)||a.frames.length-b.frames.length
 const out=[...groups.values()].map(g=>{
   const shortest=g.lines.slice().sort(shorter)[0]
   const scored=g.lines.filter(l=>scores?.has(l.key)).sort((a,b)=>scores.get(b.key).total-scores.get(a.key).total||shorter(a,b))
   const best=scored[0]||shortest
   return {key:g.key,cards:g.cards,count:g.lines.length,lines:g.lines,shortest,best,score:scored.length?scores.get(best.key):null,
     openings:[...g.openings.values()].sort((a,b)=>b.count-a.count),frame:best.frames.at(-1)}
 })
 // puste pole zawsze na końcu
 return out.sort((a,b)=>!a.cards-!b.cards||b.count-a.count||(b.score?.total??-1)-(a.score?.total??-1)||b.cards-a.cards||(a.key<b.key?-1:1))
}
// Które karty pola docelowego są już na bieżącym polu (z uwzględnieniem kopii, strefy i zakrycia).
export function boardProgress(goal,current){
 const have=fieldKeys(current)
 return fieldKeys(goal).map(k=>{
   const i=have.indexOf(k)
   if(i<0)return [k,false]
   have.splice(i,1)
   return [k,true]
 })
}
