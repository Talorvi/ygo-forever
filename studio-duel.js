// Sterowanie treningiem. Silnik wyznacza opcje i miejsca, UI przekazuje ich identyfikatory.
const DUEL_MODES=[
 ['all','Zawsze','Pytaj przy każdej dostępnej reakcji.'],
 ['auto','Gdy ważne','Pytaj po aktywacji rywala, o wyzwolone efekty, raz na początku tury rywala, w Damage Step i w chwili, którą wskazuje Twoja karta, np. po przywołaniu.'],
 ['off','Ignoruj','Pasuj w opcjonalnych oknach łańcucha. O wyzwolone efekty Twoich kart gra nadal pyta. Działa do końca jednej gry.']
]
// Zapamiętany tryb to „Zawsze” albo „Gdy ważne”. „Ignoruj” wygasa z końcem gry, żeby nie wyłączyć reakcji w następnej.
const DUEL_KEY='tcg14.chain'
let duelSaved='auto'
try{const x=localStorage.getItem(DUEL_KEY);if(x==='all'||x==='auto')duelSaved=x}catch{}
// duelQuiet: numer tury, do końca której gracz nie chce pytań o reakcję.
// duelMet: okazje, o które gra pyta raz (Standby Phase rywala, walka), z numerem pytania i opcjami, które gracz już widział.
let duelMode=duelSaved,duelQuiet=null
const duelMet=new Map()
function duelFresh(){
 duelQuiet=null
 duelMet.clear()
 if(duelMode==='off')duelMode=duelSaved
}
const duelCommand=s=>s.prompt==='SELECT_IDLECMD'||s.prompt==='SELECT_BATTLECMD'
export function duelPass(s){
 return s?.status==='reaction'&&s.prompt==='SELECT_CHAIN'?s.options.find(o=>o.pass):null
}
// Czy warto pytać: własny wyzwolony efekt zawsze, w łańcuchu po ogniwie rywala, a przy pustym łańcuchu w chwili, którą wskazuje
// karta gracza (timing z simulator.js: chainTiming). Bez tej informacji pytamy. Nie każda karta ma wskazaną chwilę (np. „Called by the
// Grave”) albo wskazuje ją za późno („Dimensional Barrier” po przywołaniu), stąd jeszcze chance: okazja, o którą pytamy raz (duelChance).
export function duelMatters(s,chance=false){
 if(s.timing==='trigger')return true
 const last=s.chain.at(-1)
 // Po własnym ogniwie tylko wtedy, gdy AI właśnie dobrało kartę, a Twoja karta wskazuje tę chwilę (np. „Droll & Lock Bird”).
 if(last)return last.player!==1||!!s.drew&&s.timing==='hint'
 // Silnik uznaje każdą deklarację ataku za właściwą chwilę, więc przy własnym ataku pytamy dopiero w Damage Step, chyba że AI w tej
 // walce już coś zrobiło (np. przywołało potwora albo dobrało kartę) albo masz kartę, której przed atakiem nie dało się użyć (now).
 if(s.battle&&!s.battle.reacted&&!(s.battle.now&&!s.battle.damage)&&(s.battle.damage||s.battle.from[0]===1))return chance
 return chance||s.timing!=='open'
}
export function duelSkip(s,mode,quiet=false,chance=false){
 return !!duelPass(s)&&s.timing!=='trigger'&&(mode==='off'||quiet||mode==='auto'&&!duelMatters(s,chance))
}
// Okazja, o którą gra pyta raz: Standby Phase rywala i Damage Step, w którym walczą dwa potwory albo rywal atakuje bezpośrednio.
export function duelChance(s,info,mine){
 // Pytanie o własny wyzwolony efekt nie zużywa okazji.
 if(!duelPass(s)||s.timing==='trigger'||s.chain.length)return null
 const b=s?.battle
 return b?.damage?b.to||b.from[0]===0?'walka '+info.turn+(mine?' moja ':' rywala ')+b.id:null:info?.phase===2&&!mine?'standby '+info.turn:null
}
// met: okazje już pokazane. To samo pytanie po przerysowaniu nadal się liczy, a w walce także karta, której wcześniej nie było na liście.
export function duelFirst(s,key,met){
 if(!key)return false
 const x=met.get(key)
 return !x||x.id===s.options[0]?.id||key.startsWith('walka')&&s.options.some(o=>!o.pass&&!x.labels.has(o.label))
}
export function duelMeet(s,key,met){
 if(!key)return
 const labels=met.get(key)?.labels||new Set()
 for(const o of s.options)labels.add(o.label)
 met.set(key,{id:s.options[0]?.id,labels})
}
const duelKey=g=>duelChance(g.state,g.info,trainMine(g.info.turn))
const duelWillSkip=g=>duelSkip(g.state,duelMode,duelQuiet===g.info.turn,duelFirst(g.state,duelKey(g),duelMet))
// Pytanie, które zniknie samo po animacji: panel go nie pokazuje, żeby nie znikało pod kursorem ani klawiszem.
// Po błędzie silnika pytanie wraca w całości, żeby dało się odpowiedzieć ponownie.
function duelHeld(g){return !trainIssue&&!g.over&&!g.asking&&g.state.status==='reaction'&&duelWillSkip(g)}
// Co gracz może jeszcze zrobić, zanim zakończy turę: ostrzeżenie przed pochopnym końcem.
// summon: czy w ostatniej Main Phase tej tury dało się jeszcze przywołać normalnie (w Battle Phase silnik tego nie podaje).
export function duelLeft(s,monsters=[],summon=false){
 const has=re=>s.options.some(o=>re.test(o.label)),left=[]
 if(s.prompt==='SELECT_IDLECMD'){
   if(has(/^Normal Summon · /))left.push('przywołać normalnie')
   if(has(/^Przejdź do Battle Phase/)&&monsters.some(c=>c&&c[1]&1))left.push('zaatakować')
 }else if(s.prompt==='SELECT_BATTLECMD'){
   if(has(/^Atak · /))left.push('zaatakować')
   if(summon&&has(/^Przejdź do Main Phase 2/))left.push('przywołać normalnie w Main Phase 2')
 }
 return left
}
// Pasek faz: skrót, nazwa i kody silnika.
const DUEL_PHASES=[['DP','Draw Phase',[1]],['SP','Standby Phase',[2]],['M1','Main Phase 1',[4]],['BP','Battle Phase',[8,16,32,64,128]],['M2','Main Phase 2',[256]],['EP','End Phase',[512]]]
// Przejście do fazy z opcji silnika: skrót fazy docelowej, klawisz i krótki podpis.
export function duelPhaseMove(o){
 return !o||o.at||o.pass?null:/^Przejdź do Battle Phase/.test(o.label)?{to:'BP',key:'B',text:'Battle Phase'}
   :/^Przejdź do Main Phase 2/.test(o.label)?{to:'M2',key:'M',text:'Main Phase 2'}
   :/^Zakończ turę/.test(o.label)?{to:'EP',key:'E',text:'Zakończ turę'}:null
}
// Faza, do której można teraz przejść, jest przyciskiem. Naciska przycisk w panelu, więc ostrzeżenie przed końcem tury działa tak samo.
function duelPhaseBar(parent,g){
 const row=el(parent,'span',null,'phasebar'),moves=g.state.status==='reaction'&&duelCommand(g.state)?g.state.options.map(duelPhaseMove).filter(Boolean):[]
 row.setAttribute('role','group');row.setAttribute('aria-label','Fazy tury')
 for(const [id,name,codes] of DUEL_PHASES){
   const go=moves.find(m=>m.to===id),now=codes.includes(g.info.phase)
   const n=go?button(row,id,e=>e.isTrusted&&trainEarly()||v.querySelector('.phaseactions [data-phase="'+id+'"]')?.click(),'phasechip go'):el(row,'span',id,'phasechip')
   n.title=go?(id==='EP'?'Zakończ turę':'Przejdź do '+name)+' · klawisz '+go.key:name
   if(go)n.setAttribute('aria-label',n.title)
   if(now){n.classList.add('now');n.setAttribute('aria-current','step')}
 }
 return row
}
// Wynik walki z samych ATK i DEF, bez efektów kart. target: {pos,atk,def}, null przy ataku bezpośrednim.
export function duelForecast(atk,target,foe='AI'){
 if(atk==null)return ''
 if(!target)return foe+' −'+atk+' LP'
 if(target.pos&10)return 'Zakryta karta, DEF nieznany'
 const up=!!(target.pos&1),wall=up?target.atk:target.def
 if(wall==null)return ''
 const d=atk-wall
 if(!d)return up&&atk?'Oba potwory zniszczone':'Bez skutku'
 if(d>0)return up?'Zniszczysz, '+foe+' −'+d+' LP':'Zniszczysz, bez obrażeń'
 return (up?'Stracisz potwora':'Nie zniszczysz')+', Ty −'+-d+' LP'
}
// Karta na stole według miejsca silnika: kod, pozycja, ATK i DEF (null, gdy nieznane).
function duelAt(g,at){
 const side=at[0]===1?g.view?.you:g.view?.ai,card=at[1]===4?side?.m?.[at[2]]:null,st=side?.st?.m?.[at[2]]
 return card?{code:card[0],pos:card[1],atk:st?.atk?.[0]??null,def:st?.def?.[0]??null}:null
}
const duelPower=x=>!x||!x.code||x.pos&10?'':x.pos&1?x.atk==null?'':'ATK '+x.atk:x.def==null?'':'DEF '+x.def
// Cele ataku znane przed kliknięciem (o.targets z silnika), każdy z wynikiem bez efektów kart.
function duelAims(g,o){
 if(!o.targets?.length||!o.at||!g.view)return []
 // Potwór, który atakuje z pozycji obrony, liczy walkę z DEF.
 const mine=duelAt(g,o.at),foe=g.other||'AI',power=mine&&(mine.pos&12?mine.def:mine.atk)
 return o.targets.map(target=>{
   if(target==='lp')return {target,code:0,title:'Atak bezpośredni',info:duelForecast(power,null,foe)}
   const x=duelAt(g,[0,4,target]),stat=duelPower(x),same=o.targets.filter(t=>t!=='lp'&&g.view.ai.m[t]?.[0]===x?.code).length>1
   return {target,code:x?.code||0,title:(x?.code?nm(x.code):'Zakryta karta')+(stat?' · '+stat:'')+(same?' · strefa '+(target>4?'EX':'M'+(target+1)):''),info:x?duelForecast(power,x,foe):''}
 })
}
// Gdzie leży karta z listy: strefa na polu (dwie kopie tej samej karty trzeba odróżnić) z ATK albo DEF potwora.
function duelPlaceText(g,o){
 if(!o.at)return ''
 const [p,loc,i]=o.at,stat=loc===4?duelPower(duelAt(g,o.at)):''
 const zone=loc===4?(i>4?'EX '+(i-4):'M'+(i+1)):loc===8?(i===5?'Field':i>5?'Pendulum':'S/T '+(i+1)):TRAIN_ZONE[loc]||''
 return zone+(p===0&&(loc===4||loc===8)?' rywala':'')+(stat?' · '+stat:'')
}
// Własna faza: jedna pozycja na kartę ze wszystkimi jej akcjami. Takie same karty z ręki i Extra Decku tworzą jedną pozycję z liczbą kopii.
export function duelRows(options,type=()=>0){
 const spots=new Map(),rows=new Map()
 for(const o of options){
   const key=o.at?o.at.join(':'):'opcja '+o.id
   if(!spots.has(key))spots.set(key,[])
   spots.get(key).push(o)
 }
 for(const [key,list] of spots){
   const o=list[0],loc=o.at?.[1],same=o.code&&o.at?.[0]===1&&(loc===2||loc===64&&!(type(o.code)&0x1000000))
   const id=same?JSON.stringify([loc,list.map(x=>[x.label,x.effect,x.note])]):key
   if(rows.has(id))rows.get(id).count++
   else rows.set(id,{key,code:o.code,loc,list,count:1})
 }
 return [...rows.values()]
}
// Duży wybór kart spoza stołu (talia, Extra Deck, cmentarz, wygnane) dostaje okno, bo nie zmieści się w panelu i nie zasłania niczego, co trzeba widzieć.
export function duelWide(s){
 const cards=(s?.multi?.cards||s?.options||[]).filter(x=>x.at&&[1,16,32,64].includes(x.at[1]))
 return !!s&&!duelCommand(s)&&!s.declare&&s.prompt!=='SELECT_CHAIN'&&new Set(cards.map(x=>x.code||String(x.at))).size>8
}
// Pytanie o strefę: dla karty (SELECT_PLACE) albo dla efektu (SELECT_DISFIELD). Zawsze wybiera gracz.
export function duelZones(s){return s?.prompt==='SELECT_PLACE'||s?.prompt==='SELECT_DISFIELD'}
// Ostatnie przywołanie albo atak rywala z jawnych zdarzeń, o ile nic nie wydarzyło się po nim. at(miejsce): kod atakującego.
export function duelEvent(events,at=()=>0){
 const e=(events||[]).findLast(e=>['summon','attack','chain','set','turn','phase'].includes(e.t))
 return e?.t==='summon'&&e.at?.[0]===0?{k:'summon',c:e.c}:e?.t==='attack'&&e.f?.[0]===0?{k:'attack',c:at(e.f)}:null
}
// Trwająca walka: „X → Y”. at(miejsce): kod karty albo 0 przy zakrytej.
export function duelFight(b,name,at){
 const card=x=>{const c=at(x);return c?name(c):'zakryta karta'}
 return card(b.from)+' → '+(b.to?card(b.to):'atak bezpośredni')
}
// Liczebnik z odmianą: 1 karta, 2 karty, 5 kart.
export function duelPlural(n,one,few,many){const t=n%100,u=n%10;return n+' '+(n===1?one:u>1&&u<5&&(t<12||t>14)?few:many)}
// Miejsce wpisu w przebiegu: samodzielne zagranie, część zagrania (koszt, materiał, wybór), zdarzenie stołu albo szczegół planu AI.
export function duelLogKind(e){
 if(e.aim)return 'skip'
 if(e.recap||e.drafted||e.thought&&!e.scan||e.system)return 'plan'
 if(e.fight)return 'fight'
 if(e.lp)return 'lp'
 if(e.negate)return 'negate'
 if(e.target)return 'target'
 const k=e.note?.k
 if(k==='y'&&!e.note.a&&!e.rival)return 'refuse'
 return k&&'sruof'.includes(k)||k==='y'&&!e.note.c||e.only?'part':'play'
}
// Skutek walki dla gracza: zniszczone potwory i LP. foe: „AI” albo nick.
export function duelFightResult(f,done,foe='AI'){
 const out=[],lose=p=>p===1?'tracisz potwora':foe+' traci potwora'
 if(f.stopped)out.push('atak zatrzymany')
 if(f.a.dead&&f.t?.dead)out.push('oba potwory zniszczone')
 else for(const x of [f.t,f.a])if(x?.dead)out.push(lose(x.p))
 for(const x of f.lp||[])out.push(duelLife(x,foe))
 return out.length?out.join(', '):!done?'':f.hit?'bez strat':'atak nie doszedł do skutku'
}
export function duelLife(x,foe='AI'){return (x.p===1?'Ty':foe)+' '+(x.d<0?'−':'+')+Math.abs(x.d)+' LP (zostaje '+x.left+')'}
// LP po turach i największa strata każdej strony, z samych wpisów przebiegu. Kolejność zmian podaje n.
export function duelTally(log){
 const all=log.flatMap((e,i)=>[...(e.fight?.lp||[]),...(e.lp?[e.lp]:[])].map(x=>({...x,i,turn:e.turn}))).sort((a,b)=>a.n-b.n)
 const turns=[],worst=[null,null],lp=[8000,8000]
 for(const x of all){
   lp[x.p]=x.left
   if(turns.at(-1)?.turn!==x.turn)turns.push({turn:x.turn,d:[0,0]})
   const t=turns.at(-1)
   t.lp=lp.slice();t.d[x.p]+=x.d
   if(x.d<0&&(!worst[x.p]||x.d<worst[x.p].d))worst[x.p]={d:x.d,left:x.left,turn:x.turn,i:x.i}
 }
 return {turns,worst,lp}
}
// Ostatnia zła wiadomość dla gracza we wpisach od from: zanegowana karta albo strata LP inna niż własny koszt.
export function duelNews(log,from=0){
 return log.slice(from).findLast(e=>e.negate&&e.sides?.[0]===1&&e.codes[0]||e.fight?.lp?.some(x=>x.p===1&&x.d<0)||e.lp&&e.lp.p===1&&e.lp.d<0&&e.lp.k!=='cost')||null
}
// Stół rywala na początku Twojej tury, tylko z tego, co widać: co stoi, co może Ci przerwać i ilu kart nie znasz. effects: boardEffects.
export function duelAftermath(view,lookup,effects){
 const ai=view.ai,up=list=>list.filter(c=>c&&c[0]&&!(c[1]&10)),down=list=>list.filter(c=>c&&(!c[0]||c[1]&10)).length
 const monsters=ai.m.map((c,i)=>c&&c[0]&&!(c[1]&10)?{id:c[0],atk:ai.st?.m?.[i]?.atk?.[0]??null}:null).filter(Boolean),spells=up(ai.s).map(c=>c[0]),known=(ai.cards||[]).filter(Boolean)
 const threats=new Map()
 for(const x of effects({monsters:monsters.map(c=>c.id),spells,facedown:[],grave:ai.grave,banished:ai.banished.filter(Boolean),hand:known},lookup).interactions){
   if(!threats.has(x.id))threats.set(x.id,new Set())
   threats.get(x.id).add(x.kind)
 }
 return {monsters,spells,down:{m:down(ai.m),s:down(ai.s)},hand:ai.hand,known,threats:[...threats].map(([id,kinds])=>({id,kinds:[...kinds]}))}
}
// Nagłówek okna łańcucha: kto i co aktywował, a przy pustym łańcuchu przywołanie, atak albo faza. foe: „AI” albo nick, name(kod): nazwa karty.
export function duelChainTitle(s,{phase,foe,name,event,at=()=>0}){
 const last=s.chain.at(-1)
 if(!duelPass(s))return 'Wybierz obowiązkowy efekt'
 if(s.timing==='trigger')return 'Możesz użyć swojego efektu'
 if(!last&&s.battle&&event?.k!=='summon'){
   const fight=duelFight(s.battle,name,at)
   return s.battle.damage?'Damage Step: '+fight+'. Chcesz coś aktywować?':s.battle.from[0]===1?'Twój atak: '+fight+'. Chcesz coś aktywować?':foe+' atakuje: '+fight
 }
 if(!last&&s.ending)return foe+({8:' kończy Main Phase i przechodzi do Battle Phase',256:' kończy Battle Phase i przechodzi do Main Phase 2'}[s.ending]||' kończy turę')+': chcesz coś aktywować?'
 if(!last)return event?foe+(event.k==='summon'?' przywołuje ':' atakuje: ')+(event.c?name(event.c):event.k==='summon'?'potwora':'zakryta karta'):phase+': chcesz coś aktywować?'
 if(last.player===1)return 'Dołączasz coś do swojej karty '+(last.code?name(last.code):'')+'?'
 return foe+' aktywuje '+(last.code?name(last.code):'zakrytą kartę')
}
// Przy pustym łańcuchu nie ma do czego dołączyć.
export function duelVerb(text,s){return s.prompt==='SELECT_CHAIN'&&!s.chain.length?text.replace(/^Dołącz do łańcucha/,'Aktywuj'):text}
// Nierozróżnialne kopie z ręki, talii i Extra Decku jako jedna pozycja: [opcja, liczba kart, sposób]. Kopie na polu i w cmentarzu zostają osobno,
// tak jak Pendulum w Extra Decku (odkryte i zakryte to różne karty).
// Ta sama karta dwa razy na liście: w łańcuchu to jeden efekt zapisany podwójnie, a przy przywołaniu dwa różne sposoby (np. „Cyber Dragon
// Infinity” z trzech materiałów albo na „Cyber Dragon Nova”), więc każdy zostaje osobno.
export function duelCopies(s,list,type=()=>0){
 const seen=new Map(),times=new Map()
 for(const o of list){
   const loc=o.at?.[1],same=['SELECT_CARD','SELECT_UNSELECT_CARD','SELECT_CHAIN','SELECT_IDLECMD'].includes(s.prompt)&&o.code&&o.codes?.length===1&&o.at[0]===1&&
     (loc===1||loc===2||loc===64&&!(type(o.code)&0x1000000))
   if(!same){seen.set(o,[o,1,0]);continue}
   const base=JSON.stringify([loc,o.label,o.effect,o.note]),spot=base+o.at,n=times.get(spot)||0
   times.set(spot,n+1)
   if(n&&s.prompt==='SELECT_CHAIN')continue
   const key=base+'#'+n
   if(seen.has(key))seen.get(key)[1]++
   else seen.set(key,[o,1,n])
   if(n)seen.get(base+'#0')[3]=true
 }
 return [...seen.values()].map(([o,count,n,ways])=>[o,count,n||ways?n+1:0])
}
// Dopisek pozycji z duelCopies: liczba kart i numer sposobu przywołania.
function duelCount([count,way]){return (way?' · sposób '+way:'')+(count>1?' × '+count:'')}
// Dopisek odróżniający dwie kopie z tym samym opisem. Kopie w talii mają numer kolejny: pozycja w talii zdradzałaby jej kolejność.
// text(opcja): podpis, który widzi gracz. Bez drugiej karty z tym samym podpisem dopisek jest zbędny.
function duelTwin(o,list,text){
 if(!o.at||o.zone||!list.some(x=>x.at&&String(x.at)!==String(o.at)&&text(x)===text(o)))return ''
 return o.at[1]===1?' · kopia '+(list.filter(x=>text(x)===text(o)&&x.at?.[1]===1).indexOf(o)+1):' · '+(TRAIN_ZONE[o.at[1]]||'strefa')+' nr '+(o.at[2]+1)
}
// „Wyślij z ręki na cmentarz” i „Wyślij z pola na cmentarz” → „Wyślij na cmentarz”.
export function duelShared(texts){
 const words=texts.map(t=>t.split(' ')),short=Math.min(...words.map(w=>w.length))
 let a=0,b=0
 while(a<short&&words.every(w=>w[a]===words[0][a]))a++
 while(b<short-a&&words.every(w=>w.at(-1-b)===words[0].at(-1-b)))b++
 const head=words[0].slice(0,a),tail=b?words[0].slice(-b):[],from=tail.findIndex(w=>/^(na|do|jako)$/.test(w))
 while(/^(z|ze|do|na)$/.test(head.at(-1)))head.pop()
 return [...head,...(from<0?[]:tail.slice(from))].join(' ')
}
// Co ogniwo wskazało i zadeklarowało: „Cel: Twoja karta X”.
function duelLinkText(link){
 const where=t=>(t.at[0]===1?'Twoja karta ':'')+(t.code?nm(t.code):t.at[0]===1?'(zakryta)':'zakryta karta')
 return [link.targets?.length?(link.targets.length>1?'Cele: ':'Cel: ')+link.targets.map(where).join(', '):'',link.declared?'Deklaruje: '+nm(link.declared):''].filter(Boolean).join(' · ')
}
// Jeden opis pytania dla okna i panelu: tytuł, dopisek (w ramach czego), tekst efektu i podpis każdej opcji.
function duelAsk(g){
 const s=g.state,list=s.options.filter(o=>!o.pass)
 const steps=new Map(list.map(o=>[o,o.note?explainStep(o.label,o.note,trainCard,150):null]))
 const text=o=>duelVerb(steps.get(o)?.text||o.label,s)
 const plain=s.multi&&s.prompt!=='SELECT_SUM'?'Zaznacz karty i zatwierdź':''
 const out={title:plain||TRAIN_ASK[s.prompt]||({SELECT_CARD:'Wybierz kartę',SELECT_TRIBUTE:'Wybierz daninę',SELECT_OPTION:'Wybierz efekt',SELECT_UNSELECT_CARD:'Wybierz kartę lub zakończ wybór'})[s.prompt]||'Wybierz opcję',
   sub:'',about:'',card:null,block:null,steps,caption:text}
 if(s.declare){out.title=TRAIN_ASK.ANNOUNCE_CARD;return out}
 if(s.prompt==='SELECT_CHAIN'){
   const at=f=>(f[0]===1?g.view?.you:g.view?.ai)?.m[f[2]]?.[0]||0
   out.title=duelChainTitle(s,{phase:TRAIN_PHASE[g.info.phase]||'Teraz',foe:g.other||'AI',name:nm,at,event:duelEvent(g.recent?.at(-1)?.events||g.events,at)})
   const last=s.chain.at(-1)
   if(last?.player===0&&s.timing!=='trigger')out.sub=duelLinkText(last)
   return out
 }
 if(s.prompt==='SELECT_PLACE'&&s.placing)out.title='Gdzie położyć: '+nm(s.placing)+'?'
 if(s.prompt==='SELECT_POSITION'&&s.placing)out.title='W jakiej pozycji położyć: '+nm(s.placing)+'?'
 const first=steps.get(list[0]),note=list[0]?.note
 if(list.length&&list.every(o=>o.note?.k==='y')){
   // Pytanie raz u góry, pod nim same odpowiedzi.
   out.title=first.short||out.title;out.about=first.about||duelEffect(list[0]);out.card=first.card;out.block=first.block;out.sub=note.c?'':first.why
   // Efekt ciągły może pytać przed każdym ogniwem: bez numeru to samo pytanie wygląda na powtórzone.
   const next=s.solving&&s.chain[s.solving-1]
   if(next&&next.code!==note.c&&next.code!==note.q?.[0])out.sub='Zaraz rozpatrzy się '+(s.chain.length>1?'CL'+s.solving+': ':'')+(next.code?nm(next.code):'zakryta karta')
   if(s.battle&&!s.chain.length)out.sub=(s.battle.from[0]===1?'Twój atak: ':(g.other||'AI')+' atakuje: ')+duelFight(s.battle,nm,x=>duelAt(g,x)?.code||0)
   out.caption=o=>o.note.a?(o.note.c?'Tak, użyj efektu':'Tak'):o.note.c?'Nie używaj':'Nie'
   return out
 }
 if(list.length&&list.every(o=>o.label.startsWith('Atak bezpośredni • '))){
   out.title='Zaatakować bezpośrednio?'
   out.caption=o=>o.label.endsWith('tak')?'Tak, atakuj bezpośrednio':'Nie, wybierz cel'
   return out
 }
 if(list.length&&list.every(o=>o.note?.k==='o')&&note.e){out.title=nm(note.e[0])+': wybierz efekt';out.sub=note.e[3]>1?'CL'+note.e[3]:'';return out}
 const cards=list.filter(o=>'sr'.includes(o.note?.k||'-')&&o.note.ids?.length)
 if(!cards.length)return out
 const lead=o=>{const p=steps.get(o).parts[0];return typeof p==='string'&&p.endsWith(' · ')?p.slice(0,-3):''}
 const what=lead(cards[0]),step=steps.get(cards[0]),phase=cards[0].note.e?.[4]
 out.sub=(s.forming&&/^Materiały/.test(what)?'przywołanie '+nm(s.forming)+' · ':'')+step.why
 // Przy pytaniach o jedną kartę naraz (max 1: materiały Link i Synchro) silnik nie podaje łącznej liczby, więc mówimy tylko, ile już wybrano.
 const {n=0,min=0,max=0}=s.picked||{}
 if(n||max>1)out.sub+=(out.sub?' · ':'')+'wybrano '+n+(max<2?'':min===max?' z '+max:min>0?', potrzeba co najmniej '+min:'')
 if(!what)return out
 // Karta z ręki, talii albo Extra Decku nie jest celem, więc wybór przy aktywacji, który ją obejmuje, to koszt. Na samym polu i w cmentarzu
 // silnik nie rozróżnia kosztu od celu.
 const cost=phase===0&&!/^(Wskaż cel|Cel )/.test(what)&&cards.some(o=>o.at&&[1,2,64].includes(o.at[1]))
 const head=t=>cost?'Koszt: '+t[0].toLowerCase()+t.slice(1).replace(/ jako koszt$/,''):t
 if(cards.some(o=>lead(o)!==what)){
   // Karty z różnych miejsc: tytuł to wspólny początek i koniec opisów, a miejsce zostaje przy każdej karcie.
   const same=duelShared(cards.map(lead))
   if(same&&same!=='Wybierz')out.title=head(same)
   return out
 }
 out.title=head(what)+(what==='Wybierz'?' kartę':'')
 if(what==='Wybierz'&&plain)out.title=plain
 out.caption=o=>cards.includes(o)?steps.get(o).text.slice(what.length+3).replace(phase===2?/ → .*$/:/$^/,''):text(o)
 return out
}
// Sprawdzamy tylko dostępność starterów, bez zakładania, że AI przepuści combo.
export function duelHasOpening(hand,opening){
 const pool=hand.slice()
 for(const id of opening){
   const i=pool.indexOf(id)
   if(i<0)return false
   pool.splice(i,1)
 }
 return opening.length>0
}
function duelModes(parent,update,explain=false,label='Pytaj o reakcje'){
 const group=el(parent,'div',null,'duelmodes')
 group.setAttribute('role','group');group.setAttribute('aria-label','Reakcje na łańcuch')
 el(group,'span',label)
 let about=null
 for(const [id,title,hint] of DUEL_MODES){
   const b=button(group,title,()=>{
     duelMode=id;duelQuiet=null
     if(id!=='off'){duelSaved=id;try{localStorage.setItem(DUEL_KEY,id)}catch{}}
     for(const x of document.querySelectorAll('[data-chain-mode]'))x.setAttribute('aria-pressed',String(x.dataset.chainMode===id))
     if(about)about.textContent=hint
     else toast(title+' · '+hint)
     update?.()
   })
   b.dataset.chainMode=id;b.title=hint;b.setAttribute('aria-description',hint)
   b.setAttribute('aria-pressed',String(id===duelMode))
 }
 if(explain){about=el(group,'small',DUEL_MODES.find(x=>x[0]===duelMode)[2],'muted');about.setAttribute('role','status')}
}
// „Nie pytaj do końca tury”: pas teraz i w kolejnych opcjonalnych oknach tej tury. Własne wyzwolone efekty nadal pytają.
function duelHush(parent,g,run){
 if(g.state.timing==='trigger')return
 const b=button(parent,'Nie pytaj do końca tury',()=>{duelQuiet=g.info.turn;run(duelPass(g.state))},'plain hush')
 b.title='Pas teraz i w kolejnych oknach tej tury. O wyzwolone efekty Twoich kart gra nadal zapyta.'
}
// Ofiarę silnik wybiera dopiero po kliknięciu, gdy przywołania nie da się cofnąć, więc uprzedzamy przy samej opcji.
function duelTribute(o){
 const level=/^(Normal Summon|Set potwora) · /.test(o.label)?cardOf(o.codes?.[0])?.level||0:0
 return level<5?'':'Poziom '+level+': zwykle wymaga '+(level<7?'1 ofiary':'2 ofiar')+' z Twojego pola.'
}
function duelEffect(o){
 const tribute=duelTribute(o)
 if(tribute)return tribute
 const detail=o.note?explainStep(o.label,o.note,trainCard,320):null
 const id=detail?.card||o.code
 const text=detail?.detail.find(t=>t.includes('pełny tekst efektu:'))?.split('pełny tekst efektu: ').at(-1)
 return text||detail?.detail.find(t=>t.startsWith('Opis efektu')||t.startsWith('Karta nie ma'))||
   (id&&['a','j','y'].includes(o.note?.k)?cardOf(id)?.text:null)||detail?.why||''
}
const DUEL_ACTIONS={
 'Normal Summon':['Przywołaj normalnie','Połóż potwora odkrytego w pozycji ataku.'],
 'Special Summon':['Przywołaj specjalnie','Silnik poprosi o wymagane materiały lub pozycję, jeśli jest wybór.'],
 'Set potwora':['Ustaw w obronie','Połóż potwora zakrytego w pozycji obrony.'],
 'Ustaw':['Ustaw zakrytą','Połóż kartę na polu bez aktywowania jej efektu.'],
 'Aktywuj':['Aktywuj','']
}
// Lista odpowiedzi, wspólna dla panelu i okna: karta, krótki tytuł i skutek. Tekst wspólny dla wszystkich opcji stoi raz nad listą.
function duelChoices(parent,g,options,choose,{drop=null}={}){
 const s=g.state,ask=duelAsk(g),acts=drop||duelCommand(s),choices=options.filter(o=>!o.pass&&o.note?.k!=='f')
 const effects=choices.map(o=>{const t=ask.about||o.note?.k==='y'?'':duelEffect(o);return !acts&&t===ask.steps.get(o)?.why?'':t})
 // Strefa z opisem strzałek Link: krótka nazwa, a pod nią reszta.
 const zone=o=>duelZones(s)?o.label.replace(/^Strefa · /,'').split(' · '):null
 // Zakryta karta wśród opcji nie ma opisu, ale nie rozbija wspólnego tekstu pozostałych.
 const told=effects.filter(Boolean),common=!acts&&told.length>1&&told.every(t=>t===told[0])
 if(common){
   const o=choices[effects.indexOf(told[0])],x=explainStep(o.label,o.note,trainCard)
   trDescription(el(parent,'p',told[0],'decisioncommon'),x.card||o.code,x.block)
 }
 const list=el(parent,'div',null,'decisionlist'+(duelZones(s)?' zonelist'+(choices.some(o=>zone(o)[1])?' told':''):choices.length>3?' many':'')+(!duelZones(s)&&choices.length>1&&(common||!effects.some(Boolean))?' brief':''))
 const copies=new Map(duelCopies(s,choices,id=>cardOf(id)?.type||0).map(([o,...x])=>[o,x]))
 // Opcja efektu i pytanie: krótki tytuł (co wybierasz), pełny tekst pod spodem albo raz nad listą.
 const caption=o=>{
   const action=acts&&DUEL_ACTIONS[o.label.split(' · ')[0]]
   return action?action[0]:o.note?.k==='o'?explainStep(o.label,o.note,trainCard,200).short||o.label:s.prompt==='SELECT_CHAIN'||acts?duelVerb(o.label,s):duelZones(s)?zone(o)[0]:ask.caption(o)
 }
 sideList(list,[...copies.keys()],(box,o)=>{
   const i=choices.indexOf(o)
   const b=button(box,'',()=>choose(o),'decisionoption')
   if(o.codes.length)thumbs(b,o.codes.slice(0,4))
   if(o.codes.length===1&&o.codes[0])b.dataset.card=o.codes[0]
   if(o.at)b.dataset.at=o.at.join(':')
   const body=el(b,'span')
   const x=o.note?explainStep(o.label,o.note,trainCard,200):null
   const action=acts&&DUEL_ACTIONS[o.label.split(' · ')[0]],title=caption(o)
   // Materiał pod potworem Xyz ma miejsce tego potwora, więc ATK podajemy tylko dla karty, która naprawdę tam leży.
   const spot=!acts&&o.at&&o.note?.k!=='y'?duelAt(g,o.at):null,power=spot?.code===o.code?duelPower(spot):''
   el(body,'strong',title+duelCount(copies.get(o))+(copies.get(o)[0]>1?'':duelTwin(o,choices,caption))+(power?' · '+power:''))
   if(o.note?.k==='o'&&x.about)trDescription(el(body,'span',x.about,'decisioneffect'),x.card||o.note.q?.[0],x.block)
   else{
     const note=zone(o)?.slice(1).join(' · ')||effects[i]||action?.[1]||((x?.text&&!x.text.endsWith(title)&&!'ysrf'.includes(o.note?.k))?x.text:'')
     if(!common&&note){
       const desc=el(body,'span',note,'decisioneffect')
       if(effects[i]&&['a','y','j','o'].includes(o.note?.k))trDescription(desc,x?.card||o.code,x?.block)
     }
   }
   if(x?.detail.length)b.title=x.detail.join('\n')
   return b
 })
 return list
}
// „Zakończ wybór” w stopce, a nie na końcu przewijanej listy.
function duelFinish(foot,s,choose){
 for(const o of s.options.filter(o=>o.note?.k==='f'))button(foot,duelAskLabel(o),()=>choose(o),'primary finish')
}
const duelAskLabel=o=>(o.note?explainStep(o.label,o.note,trainCard,150).text:'')||o.label
// Cyfry 1–9 dla pierwszych opcji. We własnej fazie cyfry wskazują karty w ręce, więc lista ich nie dostaje.
// Strefa dostaje cyfrę równą swojemu numerowi (EX 1 i EX 2: 6 i 7), chyba że numery by się powtórzyły.
function duelNumbers(root){
 const list=[...root.querySelectorAll('.decisionoption,.pickopt')].slice(0,9)
 const zones=list.map(b=>b.closest('.zonelist')&&b.dataset.at?+b.dataset.at.split(':')[2]+1:0),own=zones.every(Boolean)&&new Set(zones).size===zones.length
 list.forEach((b,i)=>{
   const n=own?zones[i]:i+1
   el(b,'kbd',n).setAttribute('aria-hidden','true')
   b.setAttribute('aria-keyshortcuts',String(n))
 })
}
// Okno zostaje dla dużych wyborów kart spoza stołu i dla karty upuszczonej na strefę. Zamknięcie nigdy nie wysyła decyzji.
function duelDialog(work,g,options,answer,drop=null){
 if(!work.isConnected||trainBusy||trainGame!==g||$('modal').open||document.querySelector('dialog[open]'))return
 work.querySelector('.duelmenu')?.dismiss()
 const s=g.state
 const dialog=el(work,'dialog',null,'dueldecision'+(drop?'':' wide'))
 dialog.setAttribute('aria-labelledby','duelquestion')
 const closeDialog=()=>{dialog.close();dialog.remove()}
 const choose=o=>{closeDialog();answer(o,drop?.zone)}
 dialog.oncancel=e=>{e.preventDefault();closeDialog()}
 const top=el(dialog,'div',null,'row')
 // Potwór aktywowany z ręki nie ląduje w strefie, na którą go upuszczono.
 const inHand=drop&&cardOf(drop.id)?.type&1&&drop.options.every(o=>o.label.startsWith('Aktywuj · '))
 el(top,'span',drop?'Z ręki'+(inHand?'':' · '+drop.label):'Tura '+g.info.turn+'  /  '+(TRAIN_PHASE[g.info.phase]||'Pojedynek'),'tag')
 button(top,drop?'Anuluj  ×':'Pokaż stół  ×',closeDialog,'plain').title='Esc'
 const ask=duelAsk(g),title=el(dialog,'h2',drop?nm(drop.id):ask.title,'asktitle')
 title.id='duelquestion';title.tabIndex=-1
 if(!drop&&ask.sub)el(dialog,'p',ask.sub,'muted asksub')
 if(!drop&&ask.about)trDescription(el(dialog,'p',ask.about,'decisioncommon'),ask.card,ask.block)
 const foot=()=>el(dialog,'div',null,'decisionfoot')
 // Wybór kilku kart: zaznaczanie z licznikiem zamiast listy gotowych zestawów; „Zatwierdź” wysyła jedną z tych samych opcji.
 if(s.multi&&!drop){
   pickBox(dialog,s,s.multi,options,{confirm:(o,set)=>choose(o||{set}),free:pickFree(s.multi),freeText:TRAIN_FREE})
   el(foot(),'small','Esc · wróć do planszy bez wybierania')
 }else{
   duelChoices(dialog,g,options,choose,{drop})
   if(!drop){
     const row=foot()
     duelFinish(row,s,choose)
     el(row,'small','Esc · wróć do planszy bez wybierania')
   }
 }
 duelNumbers(dialog)
 dialog.showModal()
 // Fokus na pytaniu: Enter nie zatwierdzi zagrania z góry, a Spacja pasuje, dopóki gracz nie zaznaczy opcji.
 title.focus({preventScroll:true})
}
// Stan pytania: tryby reakcji na pasku, pas bez pytania i chwila, od której gracz widzi decyzję w panelu.
function duelReactions(work,g,answer){
 const s=g.state,ask=work.querySelector('.manualask')
 const reaction=s.status==='reaction'&&!s.declare&&!duelCommand(s)&&!duelZones(s)&&s.options.length
 const current=()=>work.isConnected&&trainGame===g&&!trainBusy&&!trainIssue
 const skip=()=>{
   if(!current()||!duelWillSkip(g)||$('modal').open)return false
   answer(duelPass(s))
   return true
 }
 // Pytanie miało zniknąć samo, a jednak zostaje (zmiana trybu, otwarte okno karty): dopiero teraz rysujemy je w całości.
 if(duelQuiet!==g.info.turn)duelQuiet=null
 const held=duelHeld(g),show=()=>{if(current()&&held){g.asking=true;content()}}
 if(g.over)duelFresh()
 else{
   const bar=document.querySelector('header .trainbar'),update=()=>{if(!skip())show()}
   if(duelQuiet!=null)button(bar,'Bez pytań do końca tury · Wznów',e=>{duelQuiet=null;e.currentTarget.remove();toast('Gra znowu pyta o reakcje.');show()},'plain hush')
   duelModes(bar,update,false,'Pytaj')
   // Na telefonie tryby są pod jednym przyciskiem.
   const name=()=>'Pytaj: '+DUEL_MODES.find(x=>x[0]===duelMode)[1].toLowerCase()
   const one=button(bar,name(),()=>{
     modal('Kiedy gra ma pytać o reakcje')
     // Pytanie mogło się zmienić, gdy okno było otwarte: wtedy stół rysuje się od nowa z nowym trybem.
     duelModes(c,()=>{close();if(work.isConnected){one.textContent=name();update()}else content()},true)
   },'modeone')
 }
 if(held){
   if(reaction)motionIdle().then(()=>{if(!skip())show()})
   return
 }
 if(s.status!=='reaction'||g.over)return
 const open=()=>duelDialog(work,g,s.options,answer),wide=reaction&&duelWide(s)
 if(wide)button(ask.querySelector('.phaseactions'),'Otwórz okno wyboru',open,'plain decisiontoggle')
 motionIdle().then(()=>{
   if(!current()||g.decisionSeen)return
   g.decisionSeen=true
   g.seenAt=performance.now()
   if(!reaction)return
   duelMeet(s,duelKey(g),duelMet)
   ask.classList.add('fresh')
   if(wide&&!work.querySelector('.duelmenu'))open()
 })
}
// Strefa, na którą gracz upuścił kartę, jest używana tylko w bezpośrednio następującym pytaniu SELECT_PLACE.
export function duelPlace(s,zone){
 return zone&&s?.status==='reaction'&&s.prompt==='SELECT_PLACE'&&s.options.find(o=>o.zone&&o.at?.join(':')===zone)
}
export function duelDropActions(type,loc,seq,options){
 const monster=loc===4&&seq>=0&&seq<5,spell=loc===8&&seq>=0&&seq<5,fieldZone=loc===8&&seq===5
 return options.filter(o=>{
   const action=o.label.split(' · ')[0]
   if(['Normal Summon','Special Summon','Set potwora'].includes(action))return monster
   if(!['Aktywuj','Ustaw'].includes(action))return false
   if(type&1)return monster&&action==='Aktywuj'
   return type&0x80000?fieldZone:spell
 })
}
function duelDrops(field,id,options){
 const targets=new Map(),type=cardOf(id)?.type||0
 for(const n of field.querySelectorAll('.boardgrid .slot[data-zone]')){
   const [side,loc,seq]=n.dataset.zone.split(':').map(Number)
   if(side!==1||n.classList.contains('trainback')||n.classList.contains('pile')||!Number.isInteger(seq))continue
   const allowed=duelDropActions(type,loc,seq,options)
   if(allowed.length)targets.set(n,{options:allowed,id,zone:n.dataset.zone,label:loc===4?'M'+(seq+1):seq===5?'Pole':'S/T '+(seq+1)})
 }
 return targets
}
function duelAim(work,source){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
 svg.setAttribute('class','attack-arrow')
 svg.setAttribute('aria-hidden','true')
 svg.innerHTML=`<path class="rim"/><path class="shaft"/><path class="flow"/>
   <circle class="origin" r="9"/><circle class="sight" r="17"/>
   <path class="tip" d="M 0 0 L -28 -12 L -21 0 L -28 12 Z"/>`
 work.append(svg)
 const [rim,shaft,flow,origin,sight,tip]=svg.children
 if(motionSetting()==='off')flow.style.animation='none'
 const center=node=>{
   const r=node.getBoundingClientRect()
   return [r.left+r.width/2,node.classList.contains('duellp')?r.bottom+5:r.top+r.height/2]
 }
 const draw=(e,hit)=>{
   const [x,y]=center(source),[tx,ty]=hit?center(hit):[e.clientX,e.clientY]
   const dx=tx-x,dy=ty-y,len=Math.hypot(dx,dy)
   svg.classList.toggle('locked',!!hit)
   svg.style.visibility=len<32?'hidden':'visible'
   if(len<32)return
   const bend=Math.min(48,len*.17)*Math.tanh(dx/48)
   const cx=x+dx/2+dy*bend/len,cy=y+dy/2-dx*bend/len
   const angle=Math.atan2(ty-cy,tx-cx)
   const ring=hit&&!hit.classList.contains('duellp')
   sight.style.display=ring?'':'none'
   const endX=tx-Math.cos(angle)*(ring?18:0),endY=ty-Math.sin(angle)*(ring?18:0)
   const line='M '+x+' '+y+' Q '+cx+' '+cy+' '+(endX-16*Math.cos(angle))+' '+(endY-16*Math.sin(angle))
   for(const path of [rim,shaft,flow])path.setAttribute('d',line)
   origin.setAttribute('transform',`translate(${x} ${y})`)
   sight.setAttribute('transform',`translate(${tx} ${ty})`)
   tip.setAttribute('transform',`translate(${endX} ${endY}) rotate(${angle*180/Math.PI})`)
 }
 return {draw,remove:()=>svg.remove()}
}
function duelAttackTargets(field,attack){
 const targets=new Map()
 for(const target of attack.targets){
   const node=target==='lp'?field.querySelector('[data-lp="0"]')?.closest('.duellp')
     :field.querySelector('.boardgrid .foe[data-zone="0:4:'+target+'"]')
   if(node)targets.set(node,{attack,target})
 }
 // Gdy da się zaatakować tylko bezpośrednio, celem jest cała strona rywala, a nie sam napis LP.
 if(attack.targets.length===1&&attack.targets[0]==='lp')
   for(const node of field.querySelectorAll('.foecards,.boardgrid [data-zone^="0:4:"]'))targets.set(node,{attack,target:'lp'})
 return targets
}
function duelDrag(field,work,g,spots,answer){
 const attackers=new Map()
 for(const source of field.querySelectorAll('.boardgrid .tile.pick[data-spot^="1:4:"]')){
   const attack=spots.get(source.dataset.spot)?.find(o=>o.targets?.length)
   if(!attack)continue
   attackers.set(source,attack)
   source.classList.add('aimable')
   source.title+=' · przeciągnij na cel ataku'
 }
 let drag=null,ignoreClick=false
 const stop=()=>{
   if(!drag)return
   const d=drag;drag=null
   d.ghost?.remove()
   d.source.classList.remove('dragfrom','aiming')
   for(const node of d.targets.keys())node.classList.remove('dropready','dropover','attack-ready','attack-over')
   if(d.source.hasPointerCapture(d.pointer))d.source.releasePointerCapture(d.pointer)
 }
 field.stopDrag=stop
 field.addEventListener('click',e=>{
   if(ignoreClick&&e.detail){ignoreClick=false;e.preventDefault();e.stopPropagation()}
 },true)
 field.onpointerdown=e=>{
   if(drag||trainBusy||!e.isPrimary||e.button!==0)return
   ignoreClick=false
   const source=e.target.closest('.tile.pick')
   if(!source)return
   const opts=spots.get(source.dataset.spot)
   if(!opts)return
   const attack=attackers.get(source)
   if(!attack&&!source.closest('.rowcards'))return
   const targets=attack?duelAttackTargets(field,attack):duelDrops(field,+source.dataset.id,opts)
   if(!targets.size)return
   source.setPointerCapture(e.pointerId)
   drag={source,attack,targets,pointer:e.pointerId,x:e.clientX,y:e.clientY}
 }
 field.ondragstart=e=>e.preventDefault()
 field.onpointermove=e=>{
   if(!drag||drag.pointer!==e.pointerId)return
   const d=drag
   if(!d.ghost){
     if(Math.hypot(e.clientX-d.x,e.clientY-d.y)<7)return
     motionStop()
     work.querySelector('.duelmenu')?.dismiss()
     ignoreClick=true
     if(d.attack){
       d.ghost=duelAim(work,d.source)
       d.source.classList.add('aiming')
       for(const n of d.targets.keys())n.classList.add('attack-ready')
     }else{
       const copy=d.ghost=d.source.cloneNode(true)
       copy.className='tile dragcopy'+(d.source.classList.contains('art')?' art':'')
       copy.removeAttribute('data-zone');copy.removeAttribute('data-spot');copy.removeAttribute('data-id')
       copy.setAttribute('aria-hidden','true');copy.tabIndex=-1
       copy.style.width=d.source.offsetWidth+'px'
       work.append(copy)
       d.source.classList.add('dragfrom')
       for(const n of d.targets.keys())n.classList.add('dropready')
     }
   }
   const hit=hitAt(e)
   if(d.attack)d.ghost.draw(e,hit)
   else{d.ghost.style.left=e.clientX+'px';d.ghost.style.top=e.clientY+'px'}
   for(const node of d.targets.keys())node.classList.toggle(d.attack?'attack-over':'dropover',node===hit)
 }
 const hitAt=e=>document.elementFromPoint(e.clientX,e.clientY)?.closest(drag.attack?'.attack-ready':'.dropready')
 field.onpointerup=e=>{
   if(!drag||drag.pointer!==e.pointerId)return
   const drop=drag.ghost&&drag.targets.get(hitAt(e))
   stop()
   if(!drop||trainBusy||g!==trainGame)return
   if(drop.attack)return answer(drop.attack,null,drop.target)
   // Aktywacja z ręki może być kosztem albo efektem, nie obietnicą przywołania w wybranym miejscu.
   const resolve=(o,zone)=>{
     const effectInHand=o.label.startsWith('Aktywuj · ')&&(cardOf(drop.id)?.type&1)
     answer(o,effectInHand?null:zone)
   }
   duelDialog(work,g,drop.options,resolve,drop)
 }
 field.onpointercancel=field.onlostpointercapture=e=>{if(e.pointerId===drag?.pointer)stop()}
}
