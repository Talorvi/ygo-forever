// Strona i miejsce kart w oknach wyboru (Trening z AI, „Własne combo”). Moduł bez silnika, bez DOM i bez node:*.
// Dane opisowe: nie zmieniają opcji, ich kolejności, etykiet z decisions.js ani odpowiedzi dla silnika (zapisane picks i linie bez zmian).
const SIDE_PLACE={1:'Talia',2:'Ręka',16:'Cmentarz',32:'Wygnane',64:'Extra Deck'}
const SIDE_FROM={1:'z talii',2:'z ręki',4:'z pola',8:'z pola',16:'z cmentarza',32:'z wygnanych',64:'z Extra Decku'}
// Pytania silnika, w których gracz wybiera karty z listy albo aktywuje efekt karty z łańcucha.
const SIDE_PROMPTS=new Set(['SELECT_CARD','SELECT_UNSELECT_CARD','SELECT_TRIBUTE','SELECT_SUM','SELECT_CHAIN'])
export const sidePrompt=type=>SIDE_PROMPTS.has(type)
// Miejsce karty: „Cmentarz”, „Pole · M3”, „Pole · S/T 2”, „Pole · EMZ 1”.
export function sidePlace(location,sequence){
 if(location&128)return 'Materiał Xyz'
 if(location===4)return 'Pole · '+(sequence>4?'EMZ '+(sequence-4):'M'+(sequence+1))
 if(location===8)return 'Pole · '+(sequence===5?'Field Spell':sequence>5?'Pendulum':'S/T '+(sequence+1))
 return SIDE_PLACE[location]||'Strefa '+location
}
// Wpis karty opcji względem wybierającego gracza (me: numer strony w silniku). mine: kontroler to wybierający;
// ownerMine: tylko gdy silnik podał właściciela innego niż kontroler (np. przejęty potwór). Bez kodu karty.
export function sideCard(c,me,owner){
 const out={mine:c.controller===me,location:c.location,sequence:c.sequence,place:sidePlace(c.location,c.sequence)}
 if((owner===0||owner===1)&&owner!==c.controller)out.ownerMine=owner===me
 return out
}
// Właściciel karty z zapytania silnika (flagi CODE|OWNER). Pytamy tylko o pole: w stosach i w ręce karta leży u właściciela.
export function sideOwners(query){
 const seen=new Map()
 return c=>{
   if(c.location!==4&&c.location!==8)return undefined
   const k=c.controller+':'+c.location
   if(!seen.has(k)){
     let list=[]
     try{list=query(c.controller,c.location,0x40001)||[]}catch{}
     seen.set(k,list)
   }
   return seen.get(k)[c.sequence]?.owner
 }
}
// Pola opcji: sides (wpis każdej karty) i mine, gdy wszystkie karty leżą po jednej stronie.
export function sideFields(sides){
 if(!sides?.length)return {}
 const all=sides.every(s=>s.mine),none=sides.every(s=>!s.mine)
 return {...(all||none?{mine:all}:{}),sides}
}
const sideWhere=s=>(SIDE_FROM[s.location]||'z '+s.place.toLowerCase())+' rywala'+(s.location===4||s.location===8?' ('+s.place.slice(7)+')':'')
const sideOwn=s=>s.ownerMine===false?'karta rywala pod Twoją kontrolą':s.ownerMine===true?'Twoja karta u rywala':''
// Dopisek do etykiety opcji, gdy któraś karta nie jest w pełni karty wybierającego; pusty dla samych własnych kart.
// names[i]: nazwa karty i do listy przy zestawie z kart obu stron (zakryta karta: „zakryta karta”).
export function sideSuffix(sides,names=[]){
 if(!sides?.length||sides.every(s=>s.mine&&s.ownerMine==null))return ''
 const own=[...new Set(sides.map(sideOwn).filter(Boolean))]
 if(sides.every(s=>!s.mine)){
   const where=[...new Set(sides.map(sideWhere))]
   return ' · '+(where.length===1?where[0]:'karty rywala')+own.map(x=>' · '+x).join('')
 }
 const foe=sides.flatMap((s,i)=>s.mine?[]:[names[i]||s.place])
 return (foe.length?' · rywala: '+foe.join(', '):'')+own.map(x=>' · '+x).join('')
}

// Wygląd okien wyboru (strona UI; tylko pola mine i sides, nigdy kod ani nazwa karty, więc zakryta karta rywala nic nie ujawnia).
// Strona opcji: 'mine' same karty wybierającego, 'foe' same karty rywala, 'both' zestaw z obu stron, null opcja bez kart.
export function sideOf(o){
 if(o?.mine===true)return 'mine'
 if(o?.mine===false)return 'foe'
 return o?.sides?.length?'both':null
}
// Tekst plakietki (drugi kanał obok koloru); pusty dla samych własnych kart u siebie.
export function sideTag(o){
 const side=sideOf(o),sides=o?.sides||[]
 if(!side)return ''
 const taken=sides.some(s=>s.mine&&s.ownerMine===false),lent=sides.some(s=>!s.mine&&s.ownerMine===true)
 const own=[taken?'przejęta · karta rywala':'',lent?'Twoja karta u rywala':''].filter(Boolean)
 if(side==='mine')return own.join(' · ')
 return [side==='foe'?'rywal':'Twoje + rywala',...own].join(' · ')
}
const SIDE_GROUPS=[['mine','Twoje karty'],['foe','Karty rywala'],['both','Karty obu stron'],[null,'Pozostałe']]
// Sekcje listy opcji, gdy wybór obejmuje karty obu stron: te same obiekty opcji, w każdej sekcji w pierwotnej kolejności.
// Jedna sekcja bez tytułu, gdy wszystkie karty leżą po jednej stronie. Odpowiedź (id, index) zostaje przy opcji.
export function sideGroups(list){
 const keys=list.map(sideOf)
 if(new Set(keys.filter(Boolean)).size<2)return [{key:null,title:'',items:list.slice()}]
 return SIDE_GROUPS.map(([key,title])=>({key,title,items:list.filter((o,i)=>keys[i]===key)})).filter(g=>g.items.length)
}
