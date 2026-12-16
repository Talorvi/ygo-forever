import {manualHand,manualSteps,goalSeed} from './manual.js'
import {fieldValue,interactions} from './evaluate.js'
import {handOrder,handRest,handContains} from './hand-data.js'

// Linie dla ręki 1–6 kart: cała ręka jest otwarciem (wszystkie karty prawdziwe, bez wypełniaczy). 6 kart to ręka
// gracza jako drugiego, grana jak tura 1 (bez Battle Phase). Ziarnem przeszukiwania 1.3 są znane linie zawarte w ręce.
export const HAND_SEEDS=6,HAND_LIBRARY=40
export const handCards=(deck,ids)=>handOrder(deck.main,ids)
// Pole linii z pozostałymi kartami ręki w ręce: tyle daje dziś zagranie znanej linii z tą ręką.
export function handBoard(board,rest){
 return {monsters:board.monsters,spells:board.spells,hand:[...board.hand,...rest],grave:board.grave,banished:board.banished,facedown:board.facedown}
}
export const handScore=b=>({value:fieldValue(b),interactions:interactions(b).length})
// Znane linie zawarte w ręce (krótsze od niej): każda odtworzona sama (pole na jej końcu plus reszta ręki) i przeniesiona
// na całą rękę (kroki prowadzone po znaczeniu, goalSeed). Najlepsza z nich to punkt odniesienia; do HAND_SEEDS najlepszych
// (najwyżej dwie z tego samego otwarcia) to ziarna przeszukiwania.
export function handSeeds(deck,hand,library,max=HAND_SEEDS){
 const known=[]
 const fit=(library||[]).filter(l=>Array.isArray(l?.opening)&&Array.isArray(l.picks)&&l.picks.length&&l.opening.length<hand.length&&handContains(hand,l.opening))
 for(const l of fit.slice(0,HAND_LIBRARY)){
   let raw
   try{raw=manualSteps(deck,manualHand(deck,l.opening),l.picks)}catch{continue}
   known.push({line:l,...handScore(handBoard(raw.board,handRest(hand,l.opening)))})
 }
 known.sort((a,b)=>b.value-a.value||b.interactions-a.interactions)
 const seeds=[],per=new Map()
 for(const k of known){
   if(seeds.length>=max)break
   const sig=k.line.opening.join()
   if((per.get(sig)||0)>=2)continue
   let steps=null
   try{steps=goalSeed(deck,hand,k.line)}catch{}
   if(!steps?.length)continue
   per.set(sig,(per.get(sig)||0)+1)
   seeds.push({...k,steps})
 }
 const top=known[0]
 return {seeds,base:top?{key:top.line.key??null,opening:top.line.opening,value:top.value,interactions:top.interactions}:null,known:known.length}
}
// Zysk ręki względem najlepszej znanej linii zawartej w niej (interakcje, potem wartość pola).
export function handGain(found,base){
 if(!base)return null
 return {interactions:found.interactions-base.interactions,value:Math.round((found.value-base.value)*100)/100}
}
