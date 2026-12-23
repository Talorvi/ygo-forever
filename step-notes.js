import {OcgMessageType as M} from 'ocgcore-wasm'
import {parsePsct} from './psct.js'
// Wspólny opis decyzji. stepTracker() zbiera z komunikatów silnika zwartą notatkę do każdej decyzji,
// explainStep() zamienia etykietę i notatkę na tekst. Etykiety z decisions.js zostają bez zmian, bo są częścią zapisu linii.
// Notatka: k rodzaj, c karta, l strefa, d indeks efektu (strN z bazy), g tekst systemowy, q [karta,indeks] cudzego tekstu,
// cl ogniwo łańcucha, w łańcuch miał kilka ogniw, h podpowiedź wyboru, e [karta,strefa,efekt,ogniwo,faza,rywal] efekt w tle,
// p pytanie zadane rywalowi, sum suma wartości zestawu (SELECT_SUM),
// ids wybrane karty, z ich strefa, sd strona każdej z ids (1 kontroluje rywal | 2 właściciel inny niż kontroler; tylko gdy nie same zera),
// mv [karta,skąd,dokąd,1 koszt|2 materiał|4 walka|8 zakryta po ruchu,1 skąd u rywala|2 dokąd u rywala (piąty element tylko gdy niezerowy)], n liczba, f podpowiedź wyboru po liczbie, a odpowiedź, i opcja.
const STEP_ZONE={1:['z talii','do talii'],2:['z ręki','do ręki'],4:['z pola','na pole'],8:['z pola','na pole'],16:['z cmentarza','na cmentarz'],32:['z wygnanych','do wygnanych'],64:['z Extra Decku','do Extra Decku'],128:['z materiałów Xyz','pod potwora Xyz']}
// Strefy czytelnika, gdy decyduje jego rywal (ruch AI w Treningu czytany przez gracza).
const STEP_ZONE_YOU={1:['z Twojej talii','do Twojej talii'],2:['z Twojej ręki','do Twojej ręki'],4:['z Twojego pola','na Twoje pole'],8:['z Twojego pola','na Twoje pole'],16:['z Twojego cmentarza','na Twój cmentarz'],32:['z Twoich wygnanych','do Twoich wygnanych'],64:['z Twojego Extra Decku','do Twojego Extra Decku'],128:['z Twoich materiałów Xyz','pod Twojego potwora Xyz']}
// Podpowiedzi wyboru silnika (HINTMSG_* z constant.lua): czasownik i ewentualna strefa docelowa.
const STEP_HINT={500:['Poświęć'],501:['Odrzuć'],502:['Zniszcz'],503:['Wygnaj'],504:['Wyślij',16],505:['Zwróć',2],506:['Dodaj',2],507:['Zwróć',1],508:['Przywołaj'],509:['Special Summon'],510:['Ustaw'],
 511:['Materiały Fusion'],512:['Materiały Synchro'],513:['Materiały Xyz'],514:['Wybierz odkrytą kartę'],515:['Wybierz zakrytą kartę'],518:['Wyposaż'],519:['Odłącz materiał Xyz'],520:['Przejmij kontrolę'],
 526:['Pokaż'],527:['Połóż na polu'],528:['Zmień pozycję'],561:['Zmień pozycję'],531:['Poświęć'],533:['Materiały Link'],549:['Cel ataku'],551:['Wskaż cel'],575:['Zaneguj'],578:['Podłącz jako materiał Xyz'],579:['Zwróć',16]}
const STEP_COUNT={500:'Liczba kart do poświęcenia',501:'Liczba kart do odrzucenia',502:'Liczba kart do zniszczenia',503:'Liczba kart do wygnania',504:'Liczba kart do wysłania na cmentarz',505:'Liczba kart do zwrócenia do ręki',
 506:'Liczba kart do dodania do ręki',507:'Liczba kart do zwrócenia do talii',509:'Liczba przywoływanych potworów',519:'Liczba odłączanych materiałów',551:'Liczba celów'}
// Teksty systemowe silnika w opcjach i pytaniach (repo nie ma strings.conf): tylko numery, których znaczenie wynika ze skryptów
// w data/scripts (DECLTYPE_* w constant.lua, aux.ToHandOrElse w utility.lua, gałęzie SelectOption w skryptach kart).
const STEP_SYS={70:'karta potwora',71:'karta zaklęcia',72:'karta pułapki',573:'dodaj do ręki',574:'wyślij na cmentarz',1152:'Special Summon',
 1056:'Fusion',1057:'Ritual',1063:'Synchro',1073:'Xyz',1074:'Pendulum'}
const STEP_SYS_ASK={94:'użyć efektu'}
// Krótkie napisy opcji z bazy kart są po angielsku. Polski odpowiednik mają tylko te o stałej budowie, reszta zostaje w oryginale.
const STEP_CARD=[['monster','potwora'],['Spell/Trap','Spell/Trap'],['card','kartę'],['Spell','Spell'],['Trap','Trap']]
const stepKind=(name,kind)=>(STEP_CARD.find(x=>x[0]===kind)?.[1]||'kartę')+(name?' „'+name+'”':'')
const STEP_SAY=[
 [/^Special Summon it$/,'przywołaj specjalnie'],
 [/^Special Summon it, ignoring its Summoning conditions$/,'przywołaj specjalnie, bez warunków przywołania'],
 [/^Special Summon (?:it )?in Defense Position$/,'przywołaj w pozycji obrony'],
 [/^Search or Special Summon$/,'wyszukaj albo przywołaj'],
 [/^Set it to your field$/,'ustaw na polu'],[/^Set it directly from your Deck$/,'ustaw prosto z talii'],
 [/^Set 1 Spell\/Trap from your hand$/,'ustaw Spell/Trap z ręki'],
 [/^Add it to your hand(?: instead)?$/,'dodaj do ręki'],
 [/^Attach it to this card as material$/,'podłącz pod tę kartę jako materiał'],
 [/^Detach (\d+) materials? from this card$/,'odłącz materiały od tej karty: $1'],
 [/^Equip it to this card$/,'wyposaż tę kartę'],[/^Place it face-up on your field$/,'połóż odkrytą na polu'],
 [/^Destroy this card$/,'zniszcz tę kartę'],[/^Destroy that card$/,'zniszcz tamtą kartę'],
 [/^Destroy 1 card you control$/,'zniszcz jedną swoją kartę'],
 [/^Destroy 1 (?:more|other) card on the field$/,'zniszcz jeszcze jedną kartę na polu'],
 [/^Destroy 1 card on the field$/,'zniszcz jedną kartę na polu'],[/^Destroy 1 face-up card on the field$/,'zniszcz jedną odkrytą kartę na polu'],
 [/^Destroy 1 Spell\/Trap on the field$/,'zniszcz jeden Spell/Trap na polu'],
 [/^Destroy 1 card in your opponent's hand \(at random\)$/,'zniszcz losową kartę w ręce rywala'],
 [/^Destroy 1 card in your opponent's field$/,'zniszcz jedną kartę na polu rywala'],
 [/^Destroy all your opponent's Attack Position monsters$/,'zniszcz wszystkie potwory rywala w pozycji ataku'],
 [/^Destroy all your opponent's Spells\/Traps$/,'zniszcz wszystkie Spell/Trap rywala'],
 [/^Destroy all face-up Spells your opponent controls$/,'zniszcz wszystkie odkryte Spelle rywala'],
 [/^Return 1 monster from the field to the hand$/,'zwróć jednego potwora z pola do ręki'],
 [/^Return all Spells\/Traps your opponent controls to the hand$/,'zwróć wszystkie Spell/Trap rywala do ręki'],
 [/^Change the battle position of 1 monster on the field$/,'zmień pozycję jednego potwora na polu'],
 [/^Special Summon 1 monster from either GY$/,'przywołaj jednego potwora z dowolnego cmentarza'],
 [/^Special Summon 1 monster from your Spell\/Trap Zone$/,'przywołaj jednego potwora ze swojej strefy S/T'],
 [/^(Increase|Decrease) its Level by (\d+)$/,(m,a,n)=>(a==='Increase'?'zwiększ':'zmniejsz')+' poziom o '+n],
 [/^Draw (\d+) cards?$/,(m,n)=>n==='1'?'dobierz kartę':'dobierz karty: '+n],
 [/^Take (\d+) damage$/,'otrzymaj $1 obrażeń'],[/^Pay (\d+) LP$/,'zapłać $1 LP'],
 [/^Add 1 (?:"([^"]+)" )?(monster|Spell\/Trap|Spell|Trap|card) from your (Deck|GY) to your hand$/,(m,n,k,z)=>'dodaj z '+(z==='GY'?'cmentarza':'talii')+' do ręki '+stepKind(n,k)],
 [/^Add 1 "([^"]+)" from your (Deck|GY) to your hand$/,(m,n,z)=>'dodaj z '+(z==='GY'?'cmentarza':'talii')+' do ręki „'+n+'”'],
 [/^Special Summon 1 "([^"]+)" monster(?: from your (Deck|GY|hand))?$/,(m,n,z)=>'przywołaj potwora „'+n+'”'+({Deck:' z talii',GY:' z cmentarza',hand:' z ręki'}[z]||'')],
 [/^Banish 1 Toon monster you control until immediately after that card\/effect resolves$/,'wygnaj swojego potwora Toon do końca rozpatrywania tej karty albo efektu']
]
export function stepSay(text){
 const raw=String(text||'').trim().replace(/[?.]$/,'')
 for(const [re,to] of STEP_SAY)if(re.test(raw))return raw.replace(re,to)
 return ''
}
const STEP_STOP=new Set(['the','and','from','your','this','card','that','with','for','you','can','its','their','then','also','all'])
const STEP_PHASE=['aktywacja (koszt lub cel)','rozpatrzenie efektu','procedura przywołania']
const stepCache=new Map()
// Słowa stref, podpowiedzi i faz efektu dla innych modułów (animacje planszy używają tych samych etykiet).
export function stepLabels(){return {zone:STEP_ZONE,hint:STEP_HINT,phase:STEP_PHASE}}
export function stepDesc(desc,code){
 const v=BigInt(desc??0)
 if(v===0n)return null
 if(v<10000n)return {g:Number(v)}
 const c=Number(v>>20n),i=Number(v&0xfffffn)
 return c===code?{d:i}:{q:[c,i]}
}
function stepHintValue(h){
 if(h==null)return null
 const v=BigInt(h)
 if(v===0n)return null
 return v<10000n?Number(v):[Number(v>>20n),Number(v&0xfffffn)]
}
// Część notatki znana z samego komunikatu i odpowiedzi, bez kontekstu łańcucha.
// side(c): strona karty względem decydującego (pole sd); domyślnie 0, czyli same własne karty.
function stepBase(m,step,side=()=>0){
 const r=step.response,note={}
 const put=(k,card)=>Object.assign(note,{k},card?{c:card.code,l:card.location}:null)
 switch(m.type){
  case M.SELECT_IDLECMD:{
    const pick={5:[m.activates,'a'],0:[m.summons,'n'],1:[m.special_summons,'p'],4:[m.spell_sets,'t'],3:[m.monster_sets,'t']}[r.action]
    const card=pick?.[0][r.index]
    if(!card)return put('x')
    put(pick[1],card)
    if(pick[1]==='a')Object.assign(note,stepDesc(card.description,card.code))
    return note
  }
  case M.SELECT_CHAIN:{
    const card=m.selects[r.index]
    if(!card)return put('x')
    return Object.assign(put('j',card),stepDesc(card.description,card.code))
  }
  case M.SELECT_EFFECTYN:return Object.assign(put('y',m),stepDesc(m.description,m.code),{a:r.yes?1:0})
  case M.SELECT_YESNO:return Object.assign(put('y'),stepDesc(m.description,0),{a:r.yes?1:0})
  case M.SELECT_CARD:case M.SELECT_UNSELECT_CARD:case M.SELECT_TRIBUTE:case M.SELECT_SUM:{
    const pool=m.selects??m.select_cards,idx=r.indicies??(r.index==null?null:[r.index])
    if(!idx)return put('f')
    const cards=idx.map(i=>pool[i]).filter(Boolean)
    put(m.type===M.SELECT_TRIBUTE?'r':'s')
    note.ids=cards.map(c=>c.code)
    const sd=cards.map(side)
    if(sd.some(Boolean))note.sd=sd
    // Suma jak w etykiecie z decisions.js: wymagana przy dokładnej, największa możliwa przy „co najmniej”.
    if(m.type===M.SELECT_SUM)note.sum=m.select_max?[...(m.selects_must||[]),...cards].reduce((n,c)=>n+Math.max(c.amount&0xffff,c.amount>>>16),0):m.amount
    if(cards.length&&cards.every(c=>c.location===cards[0].location))note.z=cards[0].location
    return note
  }
  case M.ANNOUNCE_NUMBER:return Object.assign(put('u'),{n:Number(m.options[r.value])})
  case M.SELECT_OPTION:return Object.assign(put('o'),{i:r.index},stepDesc(m.options[r.index],0))
  case M.ANNOUNCE_CARD:return Object.assign(put('d'),{c:r.card})
  default:return put('x')
 }
}
// me: numer strony decydującego w silniku (karty innego kontrolera to karty rywala); owner(c): właściciel karty z zapytania
// silnika albo nic. Same własne karty dają notatki jak dotąd.
export function stepTracker(me=0,owner=null){
 const side=c=>{const o=owner?.(c);return (c.controller!==me?1:0)|((o===0||o===1)&&o!==c.controller?2:0)}
 // opens: wybory, które czekają na ruch swoich kart. aside: karta spoza rozpatrywanego ogniwa, na której efekt gracz właśnie się zgodził.
 let chain=[],links=[],solving=0,activating=null,proc=null,hint=null,opens=[],pending=null,number=null,last=null,aside=null
 const context=()=>{
   if(aside&&solving)return aside
   const x=activating||solving&&chain[solving-1]||null
   if(x)return [x.c,x.l,x.d??-1,x.cl,activating?0:1,...(x.p?[1]:[])]
   return proc?[proc.c,proc.l,-1,0,2]:null
 }
 function feed(messages){
  for(const m of messages){
   if(m.type===M.HINT){if(m.hint_type===3&&m.player===0)hint=m.hint}
   else if(m.type===M.CHAINING){
     const link={c:m.code,l:m.triggering_location,cl:m.chain_size,p:m.triggering_controller,...stepDesc(m.description,m.code)}
     if(pending&&!link.p&&pending.c===m.code){
       pending.cl=m.chain_size
       if(pending.d==null&&link.d!=null&&!pending.q)pending.d=link.d
       link.l=pending.l
       links.push(pending);pending=null
     }
     chain.length=m.chain_size-1;chain.push(link);activating=link
   }
   else if(m.type===M.CHAINED)activating=null
   else if(m.type===M.CHAIN_SOLVING)solving=m.chain_size
   else if(m.type===M.CHAIN_SOLVED){solving=0;aside=null}
   else if(m.type===M.CHAIN_END){
     if(chain.length>1)for(const n of links)n.w=1
     chain=[];links=[];solving=0;activating=null;aside=null
   }
   else if(m.type===M.SUMMONING||m.type===M.SPSUMMONING){if(proc?.c===m.code)proc=null}
   else if(m.type===M.MOVE&&opens.length){
     const same=x=>x.code===m.card&&x.location===m.from.location&&x.controller===m.from.controller,exact=x=>same(x)&&x.sequence===m.from.sequence
     const open=opens.find(o=>o.wait.some(exact))||opens.find(o=>o.wait.some(same))
     if(open){
       const i=open.wait.findIndex(exact)
       open.wait.splice(i<0?open.wait.findIndex(same):i,1)
       // Flagi ruchu: 1 koszt, 2 materiał, 4 zniszczenie w walce (cel ataku w Battle Phase), 8 karta leży potem zakryta.
       const away=(m.from.controller!==me?1:0)|(m.to.controller!==me?2:0)
       ;(open.note.mv??=[]).push([m.card,m.from.location,m.to.location,(m.reason&0x80?1:0)|(m.reason&8?2:0)|(m.reason&0x20?4:0)|(m.to.location&44&&!(m.to.location&128)&&m.to.position&10?8:0),...(away?[away]:[])])
     }
   }
  }
 }
 // Notatka do wybranej decyzji gracza; pasy, strefy i pozycje nie mają notatki i nie zamykają poprzedniej.
 function decide(m,step){
   if(m.player!==0){
     last=null
     // Odmowa biernego przeciwnika: pytanie silnika zostaje w notatce, żeby krok miał czytelny opis.
     if(step.label!=='Przeciwnik odmawia')return null
     const e=context()
     return {k:'y',p:1,...(m.code?{c:m.code,l:m.location}:null),...stepDesc(m.description,m.code||0),a:0,...(e?{e}:null)}
   }
   const h=stepHintValue(hint);hint=null
   if(/^(Pas$|Strefa |Pozycja )/.test(step.label))return last=null
   const num=number,e=context()
   pending=null;number=null;aside=null
   const note=stepBase(m,step,side)
   // Seria wyborów w ramach jednego efektu albo przywołania (np. potwór Fusion, potem materiały): karty ruszają dopiero po ostatnim z nich.
   opens=opens.filter(o=>e&&e[4]&&o.note.e?.join()===e.join())
   if(m.type===M.SELECT_IDLECMD)proc=note.k==='n'||note.k==='p'?note:null
   if('aj'.includes(note.k)||note.k==='y'&&note.c&&note.a)pending=note
   if(note.k==='u')number=note
   if(note.ids){
     const pool=m.selects??m.select_cards,idx=step.response.indicies??[step.response.index]
     opens.push({note,wait:idx.map(i=>({...pool[i]}))})
     if(num&&note.ids.length===num.n&&typeof h==='number')num.f=h
   }
   if(h!=null&&'sfuro'.includes(note.k))note.h=h
   if(e&&!'ajnpt'.includes(note.k)&&!(note.k==='y'&&note.c))note.e=e
   // Efekt ciągły pyta w środku cudzego ogniwa i nie ma własnego, więc wybór po „Tak” należy do niego. Sąsiedni kod to ta sama karta z inną grafiką.
   if(note.k==='y'&&note.a&&solving){
     const link=chain[solving-1],from=note.c||note.q?.[0]
     if(link&&from&&Math.abs(from-link.c)>10)aside=[from,note.l||8,note.d??-1,0,1]
   }
   last={h,e}
   return note
 }
 // Notatka do niewybranej opcji tej samej decyzji (trening). Wołać po decide().
 function option(m,step){
   if(!last||/^(Pas$|Strefa |Pozycja )/.test(step.label))return null
   const note=stepBase(m,step,side)
   if(last.h!=null&&'sfuro'.includes(note.k))note.h=last.h
   if(last.e&&!'ajnpt'.includes(note.k)&&!(note.k==='y'&&note.c))note.e=last.e
   return note
 }
 // Notatka do opcji przed wyborem (tryb „Własne combo”): jak decide(), ale bez zmiany stanu.
 // Ogniwo łańcucha znamy z góry tylko wtedy, gdy łańcuch już trwa albo silnik każe ułożyć kilka efektów.
 function preview(m,step){
   if(m.player!==0||/^(Pas$|Strefa |Pozycja )/.test(step.label))return null
   const h=stepHintValue(hint),e=context(),note=stepBase(m,step,side)
   if('aj'.includes(note.k)&&(chain.length||m.type===M.SELECT_CHAIN&&m.selects.length>1))Object.assign(note,{cl:chain.length+1,w:1})
   if(h!=null&&'sfuro'.includes(note.k))note.h=h
   if(e&&!'ajnpt'.includes(note.k)&&!(note.k==='y'&&note.c))note.e=e
   return note
 }
 return {feed,decide,option,preview}
}

function stepWords(s){
 const out=new Set()
 for(const w of String(s).toLowerCase().match(/[a-z0-9]+/g)||[])if(!STEP_STOP.has(w)&&(w.length>2||/\d/.test(w)))out.add(w.replace(/(?:ed|s)$/,''))
 return out
}
function stepZones(t){
 const z=new Set()
 if(/this card (?:from|in) your hand|discard this card|this card is in your hand|from your hand or (?:face-up )?field/i.test(t))z.add(2)
 if(/hand or (?:face-up )?field|field or hand/i.test(t))z.add(4)
 if(/this card (?:is )?in (?:your|the) GY|this card from (?:your|the) GY|if this card is sent (?:from [^:]*?)?to the GY|if this card is (?:destroyed|Tributed)/i.test(t))z.add(16)
 if(/this card is banished|this banished card|if this card is (?:face-up )?banished/i.test(t))z.add(32)
 if(!z.size)z.add(4)
 return z
}
function stepBlocks(card){
 const key=card.type+'|'+card.text
 if(!stepCache.has(key)){
   const {segments,blocks}=parsePsct(card.text||'',card.type||0)
   const list=blocks.filter(b=>['effect','bullet','materials'].includes(b.kind)).map(b=>{
     const own=segments.filter(s=>s.effect===b.id&&s.kind!=='mark'),tidy=list=>list.map(s=>s.text).join('').replace(/\s+/g,' ').trim()
     const text=tidy(own)
     // core: bez dopisanego na końcu limitu użyć („You can only use…”), który parser łączy z efektem.
     const core=tidy(own.slice(0,own.findLastIndex(s=>s.part)+1)).replace(/\.$/,'')||text
     return {id:b.id,kind:b.kind,cats:b.cats,parent:b.parent,active:b.kind!=='materials'&&b.parts.some(p=>p==='effect'||p==='cost'),text,core,zones:stepZones(text),words:stepWords(text)}
   })
   if(stepCache.size>4000)stepCache.clear()
   stepCache.set(key,list)
 }
 return stepCache.get(key)
}
// Dopasowanie efektu z silnika do bloku tekstu karty. Zwraca blok tylko przy pewnym dopasowaniu.
// Blok tekstu pasujący do opisu efektu z silnika (string) i jego numeru d: block tylko przy jednoznacznym wyniku.
function stepBest(pool,act,string,d){
 if(!pool.length)return {top:[],score:0,block:null}
 const want=string?[...stepWords(string)]:[]
 const score=b=>want.length?want.filter(w=>b.words.has(w)).length/want.length:0
 const ranked=pool.map(b=>[score(b),b]).sort((a,b)=>b[0]-a[0]),first=ranked[0][0]
 const top=ranked.filter(x=>x[0]===first).map(x=>x[1])
 let block=null
 if(top.length===1&&(first>0||act.length===1||act[d]===top[0]))block=top[0]
 // Remis rozstrzyga kolejność efektów w tekście, jeśli wskazuje jeden z remisujących bloków.
 else if(top.length>1&&top.includes(act[d])&&(first>0||!want.length))block=act[d]
 return {top,score:first,block}
}
export function stepEffect(card,note){
 const out={block:null,string:null,plain:false}
 if(!card)return out
 const strings=card.strings||[]
 if(note.d!=null&&strings[note.d])out.string=strings[note.d]
 if(note.q)return out
 const all=stepBlocks(card),act=all.filter(b=>b.active)
 const type=card.type||0,zone=note.l===8?4:note.l
 if(note.g===96&&note.k==='y'){
   // Pytanie o efekt zastępujący zniszczenie: zdanie „would be destroyed … instead”.
   const swap=all.filter(b=>/would be destroyed/i.test(b.text)&&/\binstead\b/i.test(b.text))
   if(swap.length===1)out.block=swap[0]
   return out
 }
 if(note.g&&note.k!=='y')return out
 const oneShot=type&2?!(type&0xe0000):type&4?!(type&0x20000):false
 // Aktywacja samej karty Spell/Trap: z ręki albo jednorazowej z pola.
 if(type&6&&'aj'.includes(note.k)&&(note.d==null||note.l===2||oneShot&&note.l!==16&&note.l!==32)){
   const opening=act.find(b=>/^When this card is activated/i.test(b.text))
   if(opening)out.block=opening
   else if(oneShot&&act.length){
     // Efekt działający tylko z cmentarza albo spośród wygnanych nie jest aktywacją karty z ręki ani z pola, i odwrotnie.
     const away=note.l===16||note.l===32,there=act.filter(b=>b.zones.has(note.l))
     const own=away?there.length?there:act:act.filter(b=>!b.zones.size||[...b.zones].some(z=>z!==16&&z!==32))
     out.block=own.find(b=>b.kind==='effect')||own[0]||null
   }
   else out.plain=true
   return out
 }
 // Własne pytanie karty (tekst strN zamiast „aktywować efekt?”) może dotyczyć także zdania bez dwukropka.
 const custom=note.k==='y'&&!note.g&&note.d!=null
 let pool=(custom?all.filter(b=>b.kind!=='materials'):act).filter(b=>b.zones.has(zone))
 if(note.d==null){
   // Bez wskazanego efektu: jedyny efekt karty w tej strefie, a przy pytaniu jedyny trigger.
   if(note.k==='y'){
     // „FLIP:” i „During the End Phase:” też bywają pytaniem, więc przy nich jedyny trigger nie jest pewny. Rozstrzyga v: numer efektu z kopii
     // pojedynku. Karta zniszczona na polu pyta już z cmentarza, więc bez dopasowania w jej strefie szukamy także w innych.
     const other=b=>/^FLIP:/.test(b.text)||/^[^:]*\b(during|at the (start|end) of)\b[^:]*\b(Phase|Step)\b[^:]*:/i.test(b.text)&&!/Quick Effect|Main Phase/.test(b.text.split(':')[0])
     const trigger=b=>b.cats.includes('trigger'),sure=pool.filter(trigger)
     if(sure.length===1&&!pool.some(b=>!trigger(b)&&other(b)))pool=sure
     else{
       const by=z=>stepBest(act.filter(b=>b.zones.has(z)),act,strings[note.v]||null,note.v).block
       const found=note.v==null?null:by(zone)||[4,16,2].filter(z=>z!==zone).map(by).find(b=>b&&(trigger(b)||other(b)))
       pool=found&&(trigger(found)||other(found))?[found]:[]
     }
   }
   if(pool.length===1)out.block=pool[0]
   return out
 }
 if(!pool.length)return out
 const best=stepBest(pool,act,out.string,note.d)
 if(!custom)out.block=best.block
 else if(best.top.length===1&&best.score>=.5)out.block=best.top[0]
 return out
}
// Punkt („●”) tekstu karty pasujący do opisu opcji strN: tylko przy jednoznacznym dopasowaniu co najmniej połowy słów opisu.
export function stepBullet(card,string){
 if(!card||!string)return null
 const pool=stepBlocks(card).filter(b=>b.kind==='bullet'),want=[...stepWords(string)]
 if(!pool.length||!want.length)return null
 const ranked=pool.map(b=>[want.filter(w=>b.words.has(w)).length/want.length,b]).sort((a,b)=>b[0]-a[0])
 return ranked[0][0]>=.5&&(ranked.length===1||ranked[1][0]<ranked[0][0])?ranked[0][1]:null
}
// Notatka bez kart, których czytelnik nie widzi (shown(kod) fałszywe): zostaje rodzaj, opcja, odpowiedź i tekst systemowy.
export function stepPublic(note,shown){
 if(!note)return note
 const ids=[note.c,note.q?.[0],note.e?.[0],Array.isArray(note.h)?note.h[0]:null,...(note.ids||[])].filter(Boolean)
 if(ids.every(id=>shown(id)))return note
 const out={k:note.k}
 for(const key of ['i','a','g','p','n'])if(note[key]!=null)out[key]=note[key]
 return out
}
function stepCut(s,max){return s.length>max?s.slice(0,max-1).replace(/\s+\S*$/,'')+'…':s}
function stepBrief(b){return b.core.replace(/^You can /,'').replace(/(: )You can /,'$1')}
// you: decyduje rywal czytelnika (ruch AI w Treningu), więc karty „rywala” z notatki to karty czytelnika: „z Twojego cmentarza”, „(Twoja)”.
export function explainStep(label,note,lookup,max=130,you=false){
 // short: krótki tytuł opcji (okno wyboru), about: pełniejszy opis pod nim; puste, gdy nie ma czego dodać.
 const out={label,text:label,parts:[label],why:'',detail:[],card:null,block:null,limited:!note,short:'',about:'',local:null}
 if(!note||!note.k||note.k==='x')return out
 const name=id=>lookup(id)?.name||'#'+id
 const from=l=>STEP_ZONE[l]?.[0]||''
 const join=(...xs)=>xs.filter(Boolean).join(' ')
 const cl=note.w&&note.cl?' (CL'+note.cl+')':''
 const parts=[]
 const cardPart=(id,block)=>parts.push({t:name(id),id,...(block==null?{}:{b:block})})
 const effectDetail=(ef,who)=>{
   if(ef.block)out.detail.push((who?who+' • ':'')+'pełny tekst efektu: '+ef.block.text)
   if(ef.string)out.detail.push('Opis efektu w silniku: „'+ef.string+'”.')
   if(!ef.block&&!ef.plain)out.detail.push('Nie dopasowano pewnie fragmentu tekstu karty'+(ef.string?', więc pokazujemy tylko opis z silnika.':'; silnik nie podał opisu efektu.'))
 }
 // Efekt, w ramach którego pada wybór.
 let ctx=null
 if(note.e){
   const [c,l,d,link,phase,foe]=note.e
   const ef=phase===2?{block:null}:stepEffect(lookup(c),{k:'a',l,...(d>=0?{d}:{})})
   ctx={c,phase,ef}
   out.why=(phase===2?'przywołanie ':phase===0?'aktywacja efektu ':'efekt ')+name(c)+(link>1?' (CL'+link+')':'')+(foe?you?' · Twoja karta':' · rywal':'')
   out.detail.push('W ramach: '+name(c)+(link?' (CL'+link+')':'')+' • '+STEP_PHASE[phase]+(foe?you?' • Twoja karta':' • karta rywala':'')+'.')
   if(phase!==2)effectDetail(ef,name(c))
 }
 const k=note.k
 if(k==='a'||k==='j'){
   const ef=stepEffect(lookup(note.c),note)
   parts.push(join(k==='a'?'Aktywuj':'Dołącz do łańcucha',from(note.l))+cl+' · ')
   cardPart(note.c,ef.block?.id)
   if(ef.block)parts.push(': '+stepCut(stepBrief(ef.block),max))
   else if(ef.string)parts.push(' • efekt „'+ef.string+'”')
   else if(ef.plain)parts.push(' • aktywacja karty')
   out.card=note.c;out.block=ef.block?.id??null
   effectDetail(ef)
   if(ef.plain)out.detail.push('Karta nie ma efektu rozpatrywanego przy aktywacji; jej efekty działają, gdy leży na polu.')
 }else if(k==='n'||k==='p'||k==='t'){
   const card=lookup(note.c),type=card?.type||0
   const how=k==='n'?'Normal Summon':k==='t'?'Ustaw':note.l!==64?'Special Summon':type&0x4000000?'Link Summon':type&0x2000?'Synchro Summon':type&0x800000?'Xyz Summon':'Special Summon'
   parts.push(join(how,from(note.l))+' · ')
   const blocks=card?stepBlocks(card):[]
   const rule=k!=='p'?null:note.l===64?blocks.find(b=>b.kind==='materials'):blocks.filter(b=>b.cats.includes('summon')&&/Special Summon this card/i.test(b.text))
   const block=Array.isArray(rule)?rule.length===1?rule[0]:null:rule
   cardPart(note.c,block?.id)
   if(block){parts.push(': '+stepCut(block.core,max));out.detail.push('Warunek przywołania: '+block.text);out.block=block.id}
   out.card=note.c
 }else if(k==='y'){
   const answer=' · '+(note.a?'Tak':'Nie')
   if(note.p)parts.push('Przeciwnik · ')
   if(note.c){
     const ef=stepEffect(lookup(note.c),note)
     cardPart(note.c,ef.block?.id)
     const ask=({95:'użyć efektu',96:'użyć efektu zamiast zniszczenia'}[note.g]||'aktywować efekt')+' '+from(note.l)
     if(!note.g&&ef.string)parts.push(': „'+ef.string+'”'+cl+answer)
     else parts.push(': '+ask+(ef.block?' ('+stepCut(stepBrief(ef.block),max)+')':ef.string?' („'+ef.string+'”)':'')+'?'+cl+answer)
     out.short=name(note.c)+': '+(!note.g&&ef.string?'„'+ef.string+'”':ask.trim()+'?')
     out.about=ef.block?.text||(note.g&&ef.string?'Opis efektu w silniku: „'+ef.string+'”':'')
     out.card=note.c;out.block=ef.block?.id??null
     effectDetail(ef)
   }else{
     const source=note.q?.[0]??ctx?.c,text=note.q&&lookup(note.q[0])?.strings?.[note.q[1]]
     if(source){cardPart(source,ctx?.c===source?ctx.ef.block?.id:undefined);parts.push(': ')}
     const sys=!text&&STEP_SYS_ASK[note.g]
     const said=text?stepSay(text):''
     if(said)out.local=[text,said]
     const ask=text?'„'+text+'”':sys?sys+'?':ctx?'zastosować opcjonalną część efektu?':'pytanie silnika'+(note.g?' nr '+note.g:'')
     parts.push(ask+answer)
     out.short=(source?name(source)+': ':'')+(said?said+'?':ask)
     if(said)out.about='Tekst karty: „'+text+'”'
     if(!text&&!sys)out.detail.push('Silnik nie podał treści pytania'+(note.g?' (tekst systemowy nr '+note.g+')':'')+'.')
     out.card=source??null
   }
 }else if(k==='s'||k==='r'||k==='f'){
   const hint=typeof note.h==='number'?STEP_HINT[note.h]:null
   const mv=note.mv||[],to=mv.length&&mv.every(x=>x[2]===mv[0][2])?mv[0][2]:0
   const src=mv.length&&mv.every(x=>x[1]===mv[0][1])?mv[0][1]:note.z
   const cost=mv.some(x=>x[3]&1),material=mv.some(x=>x[3]&2),battle=mv.some(x=>x[3]&4)
   let verb=hint?.[0],dest=hint?.[1]?STEP_ZONE[hint[1]][1]:''
   if(k==='r')verb='Poświęć'
   // Wskazówka silnika mówi o poświęceniu także wtedy, gdy materiał z cmentarza jest wygnany.
   if(verb==='Poświęć'&&(to===32||src===16)){verb='Wygnaj';dest=''}
   else if(!verb){
     const auto={16:['Wyślij',16],32:['Wygnaj'],2:[src===1?'Dodaj':'Zwróć',2],1:['Zwróć',1],4:['Połóż',4],8:['Połóż',8],64:[src===1?'Dodaj':'Zwróć',64]}[to]
     verb=auto?.[0]||(ctx?.phase===2?'Materiały':'Wybierz');dest=auto?.[1]?STEP_ZONE[auto[1]][1]:''
   }
   // Wskazanie celu przy aktywacji: jeszcze nic się nie stało, więc bez nazwy skutku.
   if(note.aim){verb='Cel';dest=''}
   if(k==='f'){parts.push('Zatwierdź wybór'+(verb&&verb!=='Wybierz'?' • '+verb:''))}
   else{
     // Strona kart (sd, mv[4]) względem decydującego: „z cmentarza rywala”, „do talii rywala”, przy zestawie z obu stron „(rywala)”.
     const sd=note.ids.map((_,i)=>note.sd?.[i]||0),foe=sd.length>0&&sd.every(x=>x&1),mixed=!foe&&sd.some(x=>x&1)
     // Właściciel to rywal: inny kontroler albo przejęta karta rywala.
     const owned=x=>(x&1)!==(x&2?1:0)
     // Bez ruchu kart (cel efektu): stos, ręka i Extra Deck z podpowiedzi należą do właściciela karty.
     const destFoe=mv.length?mv.every(x=>(x[4]||0)&2):!!hint?.[1]&&!(hint[1]&12)&&sd.length>0&&sd.every(owned)
     const destZone=+Object.keys(STEP_ZONE).find(z=>STEP_ZONE[z][1]===dest)
     const srcWord=src&&from(src)?foe?you?STEP_ZONE_YOU[src][0]:from(src)+' rywala':from(src):'',destWord=dest&&destFoe?you?STEP_ZONE_YOU[destZone][1]:dest+' rywala':dest
     parts.push(join(verb,srcWord,destWord,cost?'jako koszt':'')+' · ')
     // Z perspektywy czytelnika (you): karta rywala decydującego jest „Twoja”, a jego własna karta pod Twoją kontrolą to „przejęta karta rywala”.
     const mark=you?x=>x===3?' (przejęta karta rywala)':(x&1&&(mixed||!srcWord)?' (Twoja)':'')+(x&2?' (Twoja karta)':'')
       :x=>(x&1&&(mixed||!srcWord)?' (rywala)':'')+(x&2?(x&1?' (własna karta)':' (karta rywala)'):'')
     if(note.ids.length)note.ids.forEach((id,i)=>{if(i)parts.push(' + ');cardPart(id);const t=mark(sd[i]);if(t)parts.push(t)})
     else parts.push('pomiń')
     if(note.sum!=null)parts.push(' (suma poziomów '+note.sum+')')
     if(ctx?.phase===2&&(material||/^Materiały/.test(verb))){parts.push(' → ');cardPart(ctx.c)}
     if(to&&src)out.detail.push('Ruch kart: '+from(src)+' '+STEP_ZONE[to][1]+(cost?' jako koszt aktywacji':material?' jako materiał':battle?' po zniszczeniu w walce':' efektem')+'.')
     else if(!mv.length)out.detail.push('Silnik nie pokazał przeniesienia tych kart zaraz po wyborze (np. wskazanie celu).')
     if(Array.isArray(note.h)){const s=lookup(note.h[0])?.strings?.[note.h[1]];if(s)out.detail.push('Polecenie karty: „'+s+'”.')}
     out.card=note.ids[0]??null
   }
 }else if(k==='u'){
   let what=STEP_COUNT[note.f]||(note.h===567?'Poziom, Ranga lub Link Rating':'Zadeklarowana liczba')
   const text=ctx?.ef.block?.text||''
   const eq=text.match(/\b(Link Rating|Level|Rank)s? equal to (?:the|that) (?:total )?number/i)
   if(eq)what+=' = '+({'link rating':'Link Rating',level:'Poziom',rank:'Ranga'})[eq[1].toLowerCase()]+(/Special Summon/i.test(text)?' przywoływanego potwora':'')
   parts.push(what+': '+note.n)
   if(ctx)out.card=ctx.c,out.block=ctx.ef.block?.id??null
 }else if(k==='o'){
   const src=note.q?lookup(note.q[0]):null,text=src?.strings?.[note.q[1]]||'',sys=!text&&note.g?STEP_SYS[note.g]||'':''
   // Opis opcji (strN) bywa krótki: dokładamy punkt tekstu karty, jeśli pasuje jednoznacznie.
   const bullet=text?stepBullet(src,text):null
   if(ctx){cardPart(ctx.c,bullet&&note.q[0]===ctx.c?bullet.id:ctx.ef.block?.id);parts.push(' • ')}
   parts.push('opcja '+(note.i+1)+(text?': „'+text+'”':sys?': '+sys:''))
   const said=text?stepSay(text):'',brief=said||sys
   if(said)out.local=[text,said]
   out.short='Opcja '+(note.i+1)+(text||sys?' · '+(brief?brief[0].toUpperCase()+brief.slice(1):text):'')
   if(said)out.about='Tekst karty: „'+text+'”'
   if(bullet){out.about=bullet.text;out.detail.push('Opcja '+(note.i+1)+' • tekst karty: '+bullet.text)}
   if(!text&&!sys)out.detail.push('Silnik nie podał opisu tej opcji'+(note.g?' (tekst systemowy nr '+note.g+')':'')+'.')
   else if(sys)out.detail.push('Opis opcji z tekstu systemowego silnika nr '+note.g+'.')
   out.card=ctx?.c??null
   if(bullet&&note.q[0]===ctx?.c)out.block=bullet.id
 }else if(k==='d'){
   parts.push('Zadeklaruj nazwę · ');cardPart(note.c);out.card=note.c
 }
 if(!parts.length)return out
 if(typeof parts[0]==='string')parts[0]=parts[0][0].toUpperCase()+parts[0].slice(1)
 out.parts=parts
 out.text=parts.map(p=>p.t??p).join('')
 return out
}
// Teksty kroków jednego etapu: moves to etykiety, notes to notatki albo nic (starszy zapis).
export function stepTexts(moves,notes,lookup,max){
 return moves.map((m,i)=>explainStep(m,notes?.[i],lookup,max).text)
}
// Etapy linii jako lista Markdown: pierwszy krok w wierszu numerowanym, kolejne jako punkty pod nim.
export function stepMarkdown(frames,lookup){
 const out=[]
 frames.forEach((f,i)=>{
   const texts=stepTexts(f.moves,f.notes,lookup,160)
   // Etap End Phase linii „do końca tury” (phase 'end') ma własną nazwę w wierszu numerowanym.
   out.push((i+1)+'. '+(f.phase==='end'?'End Phase • '+(texts[0]||'bez decyzji'):f.phase==='rival'?'Tura rywala • '+(texts[0]||'bez odpowiedzi'):f.phase==='battle'?'Battle Phase • '+(texts[0]||'bez ataków'):texts[0]||'—'))
   for(const s of texts.slice(1))out.push('   - '+s)
 })
 return out
}
