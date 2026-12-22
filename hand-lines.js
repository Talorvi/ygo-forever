import {manualHand,manualSteps,trimHand} from './manual.js'
import {lesson} from './studio-engine.js'
import {score} from './discovery.js'
import {run} from './engine.js'
import {choices,equal} from './decisions.js'
import {fieldValue,interactions} from './evaluate.js'
import {handOrder,handRest,handContains,usesDraw} from './hand-data.js'

// Linie dla ręki 1–6 kart: cała ręka jest otwarciem (wszystkie karty prawdziwe, bez wypełniaczy). 6 kart to ręka
// gracza jako drugiego, grana jak tura 1 (bez Battle Phase). Ziarnem przeszukiwania 1.3 są znane linie zawarte w ręce.
export const HAND_SEEDS=6,HAND_LIBRARY=40
export const handCards=(deck,ids)=>handOrder(deck.main,ids)
// Pole linii z pozostałymi kartami ręki w ręce: tyle dałaby znana linia, gdyby reszta ręki niczego nie zmieniała.
export function handBoard(board,rest){
 return {monsters:board.monsters,spells:board.spells,hand:[...board.hand,...rest],grave:board.grave,banished:board.banished,facedown:board.facedown}
}
export const handScore=b=>({value:fieldValue(b),interactions:interactions(b).length})
// Linia przeniesiona na całą rękę: kroki prowadzone po znaczeniu (ta sama decyzja albo ta sama etykieta, jak goalSeed),
// do pierwszego kroku, którego z tą ręką nie ma; board = pole po ostatnim kroku, gdy przeszła cała.
function carry(deck,hand,own){
 const out=[]
 let board=null
 run(deck,hand,(m,snapshot)=>{
   if(out.length===own.length){board=snapshot();return}
   const want=own[out.length],options=choices(m,deck)
   const step=options.find(c=>equal(c,want))??options.find(c=>c.label===want.label)
   if(!step)return
   out.push(step)
   return step.response
 })
 return {steps:out,complete:out.length===own.length,board}
}
// Znane linie zawarte w ręce (także z całą ręką, np. własne combo z tymi kartami), każda przeniesiona na całą rękę. Linia, która przechodzi w całości, ma pole
// z tego odtworzenia; inna (np. wyszukuje kartę, która jest teraz w ręce) tylko pole „linia + reszta ręki” i oznaczenie partial.
// Punkt odniesienia: najlepsza linia przenoszona w całości, a gdy takiej nie ma, najlepsza z pozostałych (partial: true).
// Ziarna: do HAND_SEEDS najlepszych (najpierw przenoszone w całości), najwyżej dwie z tego samego otwarcia.
export function handSeeds(deck,hand,library,max=HAND_SEEDS){
 const known=[]
 const fit=(library||[]).filter(l=>Array.isArray(l?.opening)&&Array.isArray(l.picks)&&l.picks.length&&l.opening.length<=hand.length&&handContains(hand,l.opening))
 for(const l of fit.slice(0,HAND_LIBRARY)){
   let raw,moved
   try{raw=manualSteps(deck,manualHand(deck,l.opening),l.picks);moved=carry(deck,hand,raw.steps)}catch{continue}
   const full=moved.complete&&moved.board
   const board=full?moved.board:handBoard(raw.board,handRest(hand,l.opening))
   known.push({line:l,steps:moved.steps,complete:!!full,usesDraw:usesDraw(l.draws,board),...handScore(board)})
 }
 known.sort((a,b)=>Number(a.usesDraw)-Number(b.usesDraw)||Number(b.complete)-Number(a.complete)||b.value-a.value||b.interactions-a.interactions)
 const seeds=[],per=new Map()
 for(const k of known){
   if(seeds.length>=max)break
   const sig=k.line.opening.join()
   if(!k.steps.length||(per.get(sig)||0)>=2)continue
   per.set(sig,(per.get(sig)||0)+1)
   seeds.push(k)
 }
 const top=known[0]
 return {seeds,base:top?{key:top.line.key??null,opening:top.line.opening,value:top.value,interactions:top.interactions,...(top.complete?{}:{partial:true})}:null,known:known.length,complete:known.filter(k=>k.complete).length}
}
// Zysk ręki względem najlepszej znanej linii zawartej w niej (interakcje, potem wartość pola).
export function handGain(found,base){
 if(!base)return null
 return {interactions:found.interactions-base.interactions,value:Math.round((found.value-base.value)*100)/100}
}
// Najlepsza linia pary albo ręki (interakcje, potem wartość pola; remis: kolejność solvera) z ręką skróconą do użytych kart
// (manual.js: trimHand). {opening, line} w formacie linii wyniku, gdy coś zdjęto, a ani ta linia, ani skrócona nie zużywa
// dobranej karty; inaczej null. Scalanie wyników nie ma silnika, więc skrót liczy worker.
export function handReduced(deck,opening,lines){
 if(opening.length<2||!lines?.length)return null
 let best=null,top=null
 for(const l of lines){
   const s=l.hand??handScore(l.frames.at(-1))
   if(!top||s.interactions>top.interactions||s.interactions===top.interactions&&s.value>top.value){best=l;top=s}
 }
 // Linie OTK jako drugi i przez turę rywala: trimHand odtwarza tylko turę 1.
 if(best.battle||best.rival||usesDraw(best.draws,best.frames.at(-1)))return null
 try{
   const t=trimHand(deck,opening,manualSteps(deck,opening,best.picks,best.end??null))
   if(!t.cut.length)return null
   const {draws,...line}=lesson(deck,t.opening,{...t.raw,score:score(t.raw.board)})
   if(usesDraw(draws,line.frames.at(-1)))return null
   return {opening:t.opening,line:{...line,...(draws.length?{draws}:{}),key:best.key+'~r',tags:[]}}
 }catch{return null}
}
