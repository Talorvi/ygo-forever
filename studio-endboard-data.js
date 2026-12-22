import {fieldKeys} from './studio-analysis.js'
// Pole końcowe liczymy jak w reszcie aplikacji: ID, liczba kopii, strefa potworów lub S/T, zakrycie.
export function boardKey(frame){return fieldKeys(frame).join(' ')}
export function lineCost(l){return l.picks?.length??l.frames.reduce((n,f)=>n+f.moves.length,0)}
// scores: Map(klucz linii → {total,...}) z rankingu 1.2 albo nic.
// count: linia → {interactions,towers,protection}, liczby z board-effects.js dla jej stanu końcowego, albo nic.
export function endboards(lines,scores,count){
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
   const row={key:g.key,cards:g.cards,count:g.lines.length,lines:g.lines,shortest,best,score:scored.length?scores.get(best.key):null,
     openings:[...g.openings.values()].sort((a,b)=>b.count-a.count),frame:best.frames.at(-1)}
   if(count){
     // To samo pole może mieć inną rękę, cmentarz i wygnane w każdej linii: trzymamy zakres [min,max] i linię z najwyższym wynikiem.
     const stats=g.lines.map(l=>({l,...count(l)}))
     const span=k=>[Math.min(...stats.map(s=>s[k])),Math.max(...stats.map(s=>s[k]))]
     const top=stats.slice().sort((a,b)=>b.interactions-a.interactions||b.towers-a.towers||b.protection-a.protection||shorter(a.l,b.l)||(String(a.l.key)<String(b.l.key)?-1:1))[0].l
     row.effects={interactions:span('interactions'),...(stats.every(s=>Number.isFinite(s.handInteractions))?{handInteractions:span('handInteractions')}:{handInteractions:[0,0]}),towers:span('towers'),protection:span('protection'),top}
     row.effects.varies=['interactions','handInteractions','towers','protection'].some(k=>row.effects[k][0]!==row.effects[k][1])
   }
   return row
 })
 // puste pole zawsze na końcu
 return out.sort((a,b)=>!a.cards-!b.cards||b.count-a.count||(b.score?.total??-1)-(a.score?.total??-1)||b.cards-a.cards||(a.key<b.key?-1:1))
}
// Kolejność endboardów. Interakcje i wieże liczymy po najlepszej linii pola (górna granica zakresu);
// remisy: druga z tych miar (pełne wieże przed ochroną częściową), liczba linii, na końcu kolejność z endboards().
export function endboardOrder(groups,mode){
 const top=(g,k)=>g.effects?g.effects[k][1]:-1
 const by={count:g=>[g.count],openings:g=>[g.openings.length],cards:g=>[g.cards],score:g=>[g.score?.total??-1],
   interactions:g=>[top(g,'interactions'),top(g,'towers'),top(g,'protection'),g.count],
   towers:g=>[top(g,'towers'),top(g,'protection'),top(g,'interactions'),g.count]}[mode]
 if(!by)throw Error('Nieznana kolejność endboardów')
 return groups.map((g,i)=>[g,by(g),i]).sort((a,b)=>{
   if(!a[0].cards!==!b[0].cards)return !a[0].cards-!b[0].cards
   for(let i=0;i<a[1].length;i++)if(a[1][i]!==b[1][i])return b[1][i]-a[1][i]
   return a[2]-b[2]
 }).map(x=>x[0])
}
// tower: pole z pełną wieżą w choć jednej linii; guard: także z ochroną częściową lub warunkową.
export function endboardFilter(groups,mode){
 if(mode==='tower')return groups.filter(g=>g.effects?.towers[1]>0)
 if(mode==='guard')return groups.filter(g=>g.effects?.towers[1]>0||g.effects?.protection[1]>0)
 return groups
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
