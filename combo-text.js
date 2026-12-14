// Lista combo spisana tekstem przez gracza: podział na combo i kroki, rozpoznanie nazw kart talii
// i słów kluczowych czynności. Bez silnika i bez DOM: wspólne dla strony, workera i testów.
// Nic tutaj nie zna konkretnych kart ani talii. Dopasowanie do opcji silnika robi textDrive() w manual.js.
const comboNorm=s=>String(s).normalize('NFKD').replace(/[̀-ͯ]/g,'').toLowerCase()
export function comboWords(s){return comboNorm(s).match(/[a-z0-9]+/g)||[]}
// Słowa, które same nie wskazują karty, nawet jeśli występują w czyjejś nazwie.
const COMBO_STOP=new Set(('the a an of to and or from in on with for into its it if then by at as is this that your my their using use uses used via off any all one both also again new '+
 'second third first itself up so no we he cc combo x').split(' '))
const COMBO_ACTION=new Set(('activate activates activating activation discard discards send sends sent dump mill search searches add adds normal special summon summons summoned banish banishes '+
 'tribute tributes set sets chain link xyz synchro fusion effect eff trigger triggers ignition quick target targets draw revive ss ns cl hand deck gy grave graveyard field extra banished cost '+
 'resolve card cards monster spell trap place').split(' '))
const comboPlain=w=>COMBO_STOP.has(w)||COMBO_ACTION.has(w)
function comboDistance(a,b,max){
 if(Math.abs(a.length-b.length)>max)return max+1
 let prev=Array.from({length:b.length+1},(_,i)=>i)
 for(let i=1;i<=a.length;i++){
   const row=[i]
   for(let j=1;j<=b.length;j++)row[j]=Math.min(prev[j]+1,row[j-1]+1,prev[j-1]+(a[i-1]===b[j-1]?0:1))
   prev=row
 }
 return prev[b.length]
}
// Zgodność słowa z tekstu ze słowem nazwy: 1 dokładna, mniej dla liczby mnogiej, początku słowa i literówki.
function comboSame(t,w){
 if(t===w)return 1
 if(/^\d+$/.test(t)||/^\d+$/.test(w))return 0
 if(t===w+'s'||w===t+'s')return .9
 if(t.length>=4&&w.length>t.length&&w.startsWith(t))return .8
 if(t.length>=5&&w.length>=5&&comboDistance(t,w,t.length>=9?2:1)<=(t.length>=9?2:1))return .7
 return 0
}
// cards: [{id,name}] kart jednej talii. Dopasowanie nigdy nie wychodzi poza tę listę.
export function cardMatcher(cards){
 const list=[],seen=new Set(),df=new Map()
 for(const c of cards){
   if(!c?.name||seen.has(c.id))continue
   seen.add(c.id)
   const tokens=comboWords(c.name)
   if(!tokens.length)continue
   list.push({id:c.id,name:c.name,tokens})
   for(const t of new Set(tokens))df.set(t,(df.get(t)||0)+1)
 }
 const weight=t=>1/Math.sqrt(df.get(t)||1)
 // Najlepszy ciągły fragment nazwy karty zaczynający się na słowie words[i]. Skrót z pierwszych liter
 // („TB”, „PTW”) zastępuje tyle słów nazwy, ile ma liter.
 function runAt(c,words,i){
   let best=null
   for(let j=0;j<c.tokens.length;j++){
     let k=i,p=j,score=0,strong=false
     while(k<words.length&&p<c.tokens.length){
       const t=words[k],s=comboSame(t,c.tokens[p])
       if(s){
         score+=s*weight(c.tokens[p])
         if(!comboPlain(t)&&t.length>=3)strong=true
         k++;p++
       }else if(/^[a-z]{2,5}$/.test(t)&&!comboPlain(t)&&p+t.length<=c.tokens.length&&[...t].every((ch,x)=>c.tokens[p+x][0]===ch)){
         for(let x=0;x<t.length;x++)score+=.6*weight(c.tokens[p+x])
         strong=true
         k++;p+=t.length
       }else break
     }
     if(k===i||!strong)continue
     const len=k-i,full=j===0&&p===c.tokens.length
     if(!best||len>best.len||len===best.len&&(score>best.score||score===best.score&&full&&!best.full))best={len,score,full}
   }
   return best
 }
 // Wzmianki o kartach w kolejności tekstu: {at,len,text,ids}. Kilka ID oznacza skrót pasujący do kilku kart talii.
 function mentions(text){
   const words=comboWords(text),out=[]
   for(let i=0;i<words.length;){
     let top=null,hits=[]
     for(const c of list){
       const r=runAt(c,words,i)
       if(!r)continue
       if(!top||r.len>top.len||r.len===top.len&&r.score>top.score+1e-9){top=r;hits=[{c,r}]}
       else if(r.len===top.len&&Math.abs(r.score-top.score)<=1e-9)hits.push({c,r})
     }
     if(!top){i++;continue}
     // Pełna nazwa wygrywa z kartą, w której te same słowa są tylko częścią nazwy.
     if(hits.some(h=>h.r.full))hits=hits.filter(h=>h.r.full)
     if(hits.length<=4)out.push({at:i,len:top.len,text:words.slice(i,i+top.len).join(' '),ids:hits.map(h=>h.c.id)})
     i+=top.len
   }
   return out
 }
 return {mentions,names:list.map(c=>c.name)}
}
// Rodzaje czynności wymienione w kroku. Zbiór, bez przypisania czasownika do karty.
export function stepKinds(text){
 const t=' '+comboWords(text).join(' ')+' ',k=new Set(),has=re=>re.test(t)
 if(has(/ (normal summons?|ns) /))k.add('normal')
 if(has(/ (special summons?|ss|revives?|reborn) /))k.add('special')
 if(has(/ (link|xyz|synchro|fusion) (summons?|into|climb)| (link|xyz|synchro|fusion) | using | overlay /))k.add('extra')
 if(has(/ summon/))k.add('summon')
 if(has(/ (activat\w*|effects?|eff|ignition|quick|triggers?|use|chain|cl) /)||has(/ (chain|cl) ?\d/))k.add('activate')
 if(has(/ discard/))k.add('discard')
 if(has(/ (sends?|sent|dumps?|mills?|foolish) /))k.add('send')
 if(has(/ (search\w*|adds?|added|to hand|fetch\w*) /))k.add('add')
 if(has(/ (banish\w*|remov\w*) /))k.add('banish')
 if(has(/ tribut/))k.add('tribute')
 if(has(/ sets? /))k.add('set')
 if(has(/ (returns?|bounces?|shuffles?) /))k.add('return')
 if(has(/ detach/))k.add('detach')
 return k
}
// Kroki jednego combo po kolei. Skrót pasujący do kilku kart talii („Kitt”, „Rabbit”) oznacza tę z nich,
// którą tekst ostatnio nazwał jednoznacznie; bez takiej wzmianki zostaje niejednoznaczny.
export function comboSteps(texts,matcher){
 const recent=new Map()
 let clock=0
 return texts.map(text=>{
   const mentions=matcher.mentions(text)
   for(const m of mentions){
     if(m.ids.length>1){
       const known=m.ids.filter(id=>recent.has(id)).sort((x,y)=>recent.get(y)-recent.get(x))
       if(known.length)m.ids=[known[0]]
     }
     if(m.ids.length===1)recent.set(m.ids[0],++clock)
   }
   return {text,kinds:stepKinds(text),mentions}
 })
}
const COMBO_HINT={500:'tribute',531:'tribute',501:'discard',503:'banish',504:'send',506:'add',505:'return',507:'return',579:'return',519:'detach'}
// Zgodność rodzaju czynności kroku z opcją silnika opisaną notatką step-notes: 2 wprost, 1 nie przeczy, 0 przeczy.
export function stepFits(kinds,note){
 const k=note?.k,has=x=>kinds.has(x)
 if(!k||'uodxf'.includes(k))return 0
 if(k==='y'&&!(note.c&&note.a))return 0
 if(!kinds.size)return 1
 const summons=has('normal')||has('special')||has('extra')||has('summon')
 if(k==='a')return has('activate')?2:has('special')||has('summon')&&!has('normal')&&!has('extra')?1:summons||has('set')?0:1
 if(k==='n')return has('normal')?2:has('summon')&&!has('special')&&!has('extra')?1:0
 if(k==='p')return has('special')||has('extra')?2:has('summon')&&!has('normal')?1:0
 if(k==='t')return has('set')?2:0
 if(k==='j'||k==='y')return has('activate')?2:1
 if(k==='r')return has('tribute')?2:1
 if(k==='s'){
   const h=typeof note.h==='number'?note.h:0,want=COMBO_HINT[h]
   if(want)return has(want)?2:1
   if(h===509||h===508)return summons?2:1
   if(h>=511&&h<=513||h===533)return has('extra')?2:1
   return 1
 }
 return 0
}
// Karty, o które pyta opcja: wszystkie muszą być wymienione w kroku.
export function noteCards(note){return note?.ids?.length?note.ids:note?.c?[note.c]:[]}
const comboAction=o=>'anptjy'.includes(o.note?.k)
// Opcje pasujące do kroku: karta wymieniona w kroku i czynność, której krok nie przeczy.
// lead: karta jest pierwszą wymienioną w kroku, czyli zwykle tą, która działa.
function stepHits(step,options,used){
 const hits=[]
 for(const o of options){
   const ids=noteCards(o.note)
   if(!ids.length)continue
   // Ta sama akcja drugi raz w jednym kroku to zwykle już następny krok tekstu.
   if(comboAction(o)&&used?.has(o.label))continue
   const fit=stepFits(step.kinds,o.note)
   if(!fit)continue
   const at=ids.map(id=>step.mentions.findIndex(m=>m.ids.includes(id)))
   if(at.some(x=>x<0))continue
   hits.push({o,fit,first:Math.min(...at),cover:new Set(at).size,lead:at.includes(0)?1:0})
 }
 return hits
}
export function stepMatches(step,o){return stepHits(step,[o]).length>0}
// Wybór opcji dla bieżącego kroku tekstu i następnego (next może być null). options: [{index,label,note}],
// used/usedNext: etykiety akcji już wykonanych w kroku. Akcja (aktywacja, przywołanie, ustawienie, dołączenie
// do łańcucha, „Tak”) może przesunąć wskaźnik na następny krok tylko kartą, od której ten krok się zaczyna;
// wybór kart najpierw szuka w bieżącym kroku, potem w następnym.
// Zwraca {index,next} przy dokładnie jednej pasującej opcji, {many:[indeksy],next} przy kilku, null gdy nie pasuje żadna.
export function stepChoice(step,next,options,used,usedNext){
 const mark=(hits,n)=>hits.map(h=>({...h,next:n}))
 const a=mark(stepHits(step,options,used),0),b=next?mark(stepHits(next,options,usedNext),1):[]
 const acts=[...a.filter(h=>comboAction(h.o)),...b.filter(h=>comboAction(h.o)&&h.lead)]
 let rest=acts.length?acts:a.length?a:b.filter(h=>!comboAction(h.o))
 if(!rest.length)return null
 // Zgodność czynności, karta wiodąca kroku, bieżący krok przed następnym, liczba wymienionych kart, kolejność w tekście.
 for(const pick of acts.length?[h=>h.fit,h=>h.lead,h=>-h.next,h=>h.cover,h=>-h.first]:[h=>h.fit,h=>h.cover,h=>-h.first]){
   const top=Math.max(...rest.map(pick))
   rest=rest.filter(h=>pick(h)===top)
 }
 const ahead=rest[0].next===1
 if(rest.length===1)return {index:rest[0].o.index,next:ahead}
 return {many:rest.map(h=>h.o.index),next:ahead}
}
// Podział wklejonego tekstu na combo: wiersze numerowane („1.”, „2)”, „Step 3:”) i wypunktowane to kroki,
// pozostałe niepuste wiersze to nagłówek. Nagłówek po krokach albo ponowne „1.” zaczyna następne combo.
export function parseComboText(text){
 const combos=[]
 let cur=null,last=0
 const flush=()=>{if(cur&&(cur.steps.length||cur.head.length))combos.push(cur);cur=null;last=0}
 for(const raw of String(text).replaceAll('\r','').split('\n')){
   const t=raw.trim()
   if(!t)continue
   const num=t.match(/^(?:step\s*)?(\d{1,3})\s*[.):]\s*(\S.*)$/i),dot=!num&&t.match(/^[-*•–]\s+(\S.*)$/)
   if(num||dot){
     const n=num?+num[1]:last+1
     if(cur&&cur.steps.length&&num&&n===1)flush()
     cur??={head:[],steps:[]}
     cur.steps.push((num?num[2]:dot[1]).slice(0,300))
     last=n
   }else{
     if(cur?.steps.length)flush()
     cur??={head:[],steps:[]}
     if(cur.head.length<6)cur.head.push(t.slice(0,200))
   }
 }
 flush()
 return combos.filter(c=>c.steps.length).slice(0,60).map((c,i)=>{
   const hand=c.head.map(h=>h.match(/^#*\s*(?:starting\s+|opening\s+)?(?:hand|ręka|reka|opening|start(?:er)?s?)\b[^:=]*[:=]\s*(.+)$/i)).find(Boolean)
   const title=c.head.find(h=>!/^#*\s*(?:starting\s+|opening\s+)?(?:hand|ręka|reka|opening|start(?:er)?s?)\b[^:=]*[:=]/i.test(h))
   const name=(title||'').replace(/^#+\s*/,'').replace(/^(?:combo|nazwa|name)\s*[:=]\s*/i,'').trim()
   return {name:name||'Combo '+(i+1),handText:hand?hand[1]:name,handFrom:hand?'hand':name?'name':null,steps:c.steps.slice(0,120)}
 })
}
// Ręka startowa z nagłówka: części rozdzielone „+”, przecinkiem, „/”, „and”; „2x Nazwa” to dwie kopie.
// Zwraca {ids,unclear}: unclear to części, których nie dało się przypisać do jednej karty Main Decku.
export function comboHand(text,matcher,main){
 const own=new Set(main),ids=[],unclear=[]
 const one=part=>matcher.mentions(part).map(m=>m.ids.filter(id=>own.has(id))).filter(x=>x.length)
 const parts=String(text||'').split(/\s*(?:\+|,|;|\/|&|\band\b)\s*/i).map(s=>s.trim()).filter(Boolean)
 for(const part of parts){
   const count=part.match(/^(\d)\s*x\b|\bx\s*(\d)$/i),n=count?Math.max(1,+(count[1]||count[2])):1
   const found=one(count?part.replace(count[0],' '):part)
   if(found.length===1&&found[0].length===1)for(let i=0;i<n;i++)ids.push(found[0][0])
   else if(found.length||parts.length>1)unclear.push(part)
 }
 const left=new Map()
 for(const id of main)left.set(id,(left.get(id)||0)+1)
 const ok=ids.length>=1&&ids.length<=5&&ids.every(id=>{left.set(id,left.get(id)-1);return left.get(id)>=0})
 return {ids:ok?ids:[],unclear:ok?unclear:parts}
}
