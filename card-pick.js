// Wybór kilku kart przez zaznaczanie (Trening z AI, „Własne combo”). Moduł bez silnika, bez DOM i bez node:*.
// Zaznaczony zestaw mapuje się na istniejącą opcję z choices() (ten sam indeks i ta sama odpowiedź), więc picks i linie się nie zmieniają.
import {sideCard} from './card-side.js'
const PICK_KINDS={SELECT_CARD:'card',SELECT_TRIBUTE:'tribute',SELECT_SUM:'sum'}
// Rodzaj wyboru z zaznaczaniem albo null: wybór dokładnie jednej karty zostaje jednym kliknięciem,
// a SELECT_UNSELECT_CARD (silnik pyta po jednej karcie) zostaje listą jak dotąd.
export function pickKind(type,m){
 const kind=PICK_KINDS[type]
 if(!kind||!m?.selects?.length)return null
 return kind==='sum'||m.max>1&&m.selects.length>1?kind:null
}
const pickValues=(kind,c)=>kind==='sum'?[c.amount&0xffff,c.amount>>>16].filter((v,i)=>v||!i):[c.release_param??1]
// Dane okna: karty ze stroną i miejscem (card-side.js), kod i wartość (suma, danina) tylko karty jawnej dla wybierającego.
// hide(c): karta, której wybierający nie widzi; owners(c): właściciel karty na polu; cut: lista choices() pomija część zestawów.
// twin: pierwsza karta o tym samym kodzie, stronie, strefie i wartości (SELECT_SUM skleja takie kopie w jeden zestaw).
export function pickSpec(type,m,me,hide,owners,cut){
 const kind=pickKind(type,m)
 if(!kind)return null
 const first=new Map()
 const cards=m.selects.map((c,i)=>{
   const hidden=!!hide(c),side=sideCard(c,me,hidden?undefined:owners?.(c))
   const key=hidden?'h'+i:[c.code,c.controller,c.location,c.amount].join('/')
   if(!first.has(key))first.set(key,i)
   return {i,code:hidden?0:c.code,at:[c.controller,c.location,c.sequence],mine:side.mine,sides:[side],...(hidden||kind==='card'?{}:{value:pickValues(kind,c)}),...(kind==='sum'?{twin:first.get(key)}:{})}
 })
 const must=kind==='sum'?(m.selects_must||[]).map(c=>hide(c)?null:pickValues(kind,c)):[]
 if(kind==='tribute')return {kind,min:1,max:m.max,amount:m.min,cut:!!cut,cards}
 if(kind==='sum')return {kind,min:m.select_max?0:m.min,max:m.select_max?cards.length:m.max,amount:m.amount,atLeast:!!m.select_max,cut:!!cut,cards,must}
 return {kind,min:m.min,max:m.max,cut:!!cut,cards}
}
// Trening z AI przy uciętej liście (spec.cut): czy zestaw spoza listy spełnia warunki pytania (liczba kart, daniny, suma).
// Silnik i tak sprawdza go przed wysłaniem; przy zakrytej karcie rywala (bez wartości) decyduje tylko silnik. null bez uciętej listy.
export function pickFree(spec){
 if(!spec?.cut)return null
 return set=>{
   if(set.length<spec.min||set.length>spec.max)return false
   if(spec.kind==='card')return true
   const vals=[...(spec.must||[]),...set.map(i=>spec.cards[i]?.value)]
   if(!vals.every(Boolean))return true
   if(spec.kind==='tribute')return vals.reduce((s,v)=>s+v[0],0)>=spec.amount
   if(spec.atLeast){
     const low=vals.map(v=>Math.min(...v))
     return vals.reduce((s,v)=>s+Math.max(...v),0)>=spec.amount&&low.reduce((s,x)=>s+x,0)-Math.min(...low)<spec.amount
   }
   let sums=new Set([0])
   for(const v of vals){const next=new Set();for(const s of sums)for(const x of v)if(s+x<=spec.amount)next.add(s+x);sums=next}
   return sums.has(spec.amount)
 }
}
const pickCount=n=>n===1?'kartę':n%10>=2&&n%10<=4&&(n%100<12||n%100>14)?'karty':'kart'
const pickSig=list=>list.slice().sort((a,b)=>a-b).join(',')
// Stan zaznaczenia: licznik, suma, opcja z listy (option) albo powód blokady (why). free(set): zestaw spoza listy, który strona
// umie zapisać inaczej („Własne combo”: maska wyboru kart przy uciętej liście). same: opcja z inną kopią tej samej karty (SELECT_SUM).
export function pickCheck(spec,options,chosen,free){
 const set=[...new Set(chosen)].filter(i=>spec.cards[i]).sort((a,b)=>a-b),n=set.length,sig=pickSig(set)
 let option=options.find(o=>o.set&&pickSig(o.set)===sig)||null,same=false
 if(!option&&spec.kind==='sum'){
   const twin=list=>pickSig(list.map(i=>spec.cards[i]?.twin??i))
   option=options.find(o=>o.set&&twin(o.set)===twin(set))||null
   same=!!option
 }
 const vals=spec.kind==='card'?[]:[...(spec.must||[]),...set.map(i=>spec.cards[i].value)]
 const known=vals.every(Boolean)
 const lo=known?vals.reduce((s,v)=>s+Math.min(...v),0):null,hi=known?vals.reduce((s,v)=>s+Math.max(...v),0):null
 const total=lo==null?'?':lo===hi?String(lo):lo+'–'+hi
 const need=spec.min===spec.max?String(spec.max):spec.min+'–'+spec.max
 const text=spec.kind==='tribute'?'Wybrano '+n+' · daniny '+total+' z wymaganych '+spec.amount
   :spec.kind==='sum'?'Wybrano '+n+(spec.atLeast?'':' z '+need)+' · suma '+total+(spec.atLeast?', wymagane co najmniej ':' z wymaganych ')+spec.amount
   :'Wybrano '+n+' z '+need
 const ok=!!option||!!free&&n>=spec.min&&n<=spec.max&&!!free(set)
 let why=''
 if(!ok){
   if(!n)why='Kliknij karty, aby je zaznaczyć.'
   else if(spec.kind!=='tribute'&&n<spec.min)why='Zaznacz jeszcze '+(spec.min-n)+' '+pickCount(spec.min-n)+'.'
   else if(n>spec.max)why='Za dużo kart: najwyżej '+spec.max+'. Odznacz '+(n-spec.max)+' '+pickCount(n-spec.max)+'.'
   else if(spec.kind==='tribute'&&lo!=null&&hi<spec.amount)why='Za mało danin: wymagane '+spec.amount+'.'
   else if(spec.kind==='sum'&&lo!=null&&(spec.atLeast?hi<spec.amount:lo>spec.amount||hi<spec.amount))why='Suma musi '+(spec.atLeast?'wynosić co najmniej ':'wynosić dokładnie ')+spec.amount+'.'
   else if(spec.cut&&!free)why='Tego zestawu nie ma na liście silnika: przy tylu kartach aplikacja wylicza tylko pierwsze 48 zestawów. Wybierz inny zestaw.'
   else why=spec.kind==='sum'&&spec.atLeast?'Silnik nie przyjmie tego zestawu: bez którejś karty suma też byłaby wystarczająca.':'Silnik nie przyjmie tego zestawu.'
 }
 return {set,n,option,same,ok,lo,hi,text,why}
}
