// Ręce 3–6 kart bez silnika: kolejka (desktop-plan.js), strona i worker. Ręka w kolejności kart Main Decku, jak otwarcia solvera.
export const HAND_PICK_MIN=3,HAND_PICK_MAX=6,HAND_TOP=20,HAND_TOP_MAX=50
export function handOrder(main,ids,min=1,max=HAND_PICK_MAX){
 if(!Array.isArray(ids)||ids.length<min||ids.length>max)throw Error('Ręka ma od '+min+' do '+max+' kart.')
 const order=[...new Set(main)],left=main.slice()
 for(const id of ids){
   const i=left.indexOf(id)
   if(i<0)throw Error('Main Deck nie ma tylu kopii karty '+id+'.')
   left.splice(i,1)
 }
 return ids.slice().sort((a,b)=>order.indexOf(a)-order.indexOf(b))
}
// Karty ręki poza otwarciem linii albo null, gdy ręka go nie zawiera.
export function handRest(hand,opening){
 const left=hand.slice()
 for(const id of opening){
   const i=left.indexOf(id)
   if(i<0)return null
   left.splice(i,1)
 }
 return left
}
export const handContains=(hand,opening)=>Array.isArray(opening)&&!!handRest(hand,opening)
// Linia z ręki 3–6 kart (zadanie „ręka” albo „najlepsze trójki”), w odróżnieniu od otwarć solo i par.
export const isHandLine=l=>!!l?.hand&&Array.isArray(l.opening)&&l.opening.length>=3
// „Najlepsze trójki”: N najlepszych par (od najlepszej) i każda karta Main Decku jako trzecia, gdy talia ma tyle kopii.
// Ta sama trójka z dwóch par liczy się raz.
export function handTriples(main,pairs,top=HAND_TOP){
 const ids=[...new Set(main)],seen=new Set(),out=[]
 for(const pair of pairs.slice(0,top))for(const id of ids){
   let hand
   try{hand=handOrder(main,[...pair,id],3,3)}catch{continue}
   const k=hand.join()
   if(seen.has(k))continue
   seen.add(k)
   out.push(hand)
 }
 return out
}
// Zysk ręki względem najlepszej znanej linii zawartej w niej: „+1 interakcja względem pary X + Y”.
export function handGainText(gain,base,name){
 if(!gain||!base)return 'Brak znanej linii solo ani pary z tej ręki do porównania'
 const n=gain.interactions,a=Math.abs(n)
 const what=n?(n>0?'+':'−')+a+' '+(a===1?'interakcja':a%10>=2&&a%10<=4&&(a%100<12||a%100>14)?'interakcje':'interakcji'):'tyle samo interakcji'
 const v=gain.value?' (wartość pola '+(gain.value>0?'+':'−')+String(Math.abs(gain.value)).replace('.',',')+')':''
 // partial: ta linia z pozostałymi kartami ręki nie odtwarza się w całości (np. wyszukuje kartę, która jest w ręce).
 return what+v+' względem '+(base.opening.length===1?'solo ':'pary ')+base.opening.map(name).join(' + ')+(base.partial?' (ta linia nie przechodzi w całości z tą ręką)':'')
}

export function usesDraw(draws,board){
 if(!Array.isArray(draws)||!Array.isArray(board?.hand))return false
 const counts=new Map()
 for(const c of draws)counts.set(c,(counts.get(c)||0)+1)
 for(const c of board.hand)if(counts.has(c))counts.set(c,counts.get(c)-1)
 return [...counts.values()].some(n=>n>0)
}
