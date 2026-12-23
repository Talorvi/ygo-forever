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
export function duelLeft(s,monsters=[]){
 const has=re=>s.options.some(o=>re.test(o.label)),left=[]
 if(s.prompt==='SELECT_IDLECMD'){
   if(has(/^Normal Summon · /))left.push('przywołać normalnie')
   if(has(/^Przejdź do Battle Phase/)&&monsters.some(c=>c&&c[1]&1))left.push('zaatakować')
 }else if(s.prompt==='SELECT_BATTLECMD'&&has(/^Atak · /))left.push('zaatakować')
 return left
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
   return out
 }
 if(s.prompt==='SELECT_PLACE'&&s.placing)out.title='Gdzie położyć: '+nm(s.placing)+'?'
 if(s.prompt==='SELECT_POSITION'&&s.placing)out.title='W jakiej pozycji położyć: '+nm(s.placing)+'?'
 const first=steps.get(list[0]),note=list[0]?.note
 if(list.length&&list.every(o=>o.note?.k==='y')){
   // Pytanie raz u góry, pod nim same odpowiedzi.
   out.title=first.short||out.title;out.about=first.about||duelEffect(list[0]);out.card=first.card;out.block=first.block;out.sub=note.c?'':first.why
   out.caption=o=>o.note.a?(o.note.c?'Tak, użyj efektu':'Tak'):o.note.c?'Nie używaj':'Nie'
   return out
 }
 if(list.length&&list.every(o=>o.label.startsWith('Atak bezpośredni • '))){
   out.title='Zaatakować bezpośrednio?'
   out.caption=o=>o.label.endsWith('tak')?'Tak, atakuj bezpośrednio':'Nie, wybierz cel'
   return out
 }
 const cards=list.filter(o=>'sr'.includes(o.note?.k||'-')&&o.note.ids?.length)
 if(!cards.length)return out
 const lead=o=>{const p=steps.get(o).parts[0];return typeof p==='string'&&p.endsWith(' · ')?p.slice(0,-3):''}
 const what=lead(cards[0]),step=steps.get(cards[0]),phase=cards[0].note.e?.[4]
 out.sub=step.why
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
function duelModes(parent,update,explain=false){
 const group=el(parent,'div',null,'duelmodes')
 group.setAttribute('role','group');group.setAttribute('aria-label','Reakcje na łańcuch')
 el(group,'span','Pytaj o reakcje')
 let about=null
 for(const [id,title,hint] of DUEL_MODES){
   const b=button(group,title,()=>{
     duelMode=id;duelQuiet=null
     if(id!=='off'){duelSaved=id;try{localStorage.setItem(DUEL_KEY,id)}catch{}}
     for(const x of v.querySelectorAll('[data-chain-mode]'))x.setAttribute('aria-pressed',String(x.dataset.chainMode===id))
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
// Okno ma własny cykl życia. Zamknięcie nigdy nie wysyła decyzji.
function duelDialog(work,g,options,answer,drop=null){
 if(!work.isConnected||trainBusy||trainGame!==g||$('modal').open||document.querySelector('dialog[open]'))return
 work.querySelector('.duelmenu')?.dismiss()
 const s=g.state,pass=duelPass(s)
 const dialog=el(work,'dialog',null,'dueldecision')
 dialog.setAttribute('aria-labelledby','duelquestion')
 const closeDialog=()=>{dialog.close();dialog.remove()}
 const choose=o=>{closeDialog();answer(o,drop?.zone)}
 dialog.oncancel=e=>{e.preventDefault();closeDialog()}
 const top=el(dialog,'div',null,'row')
 el(top,'span',drop?'Z ręki · '+drop.label:'Tura '+g.info.turn+'  /  '+(TRAIN_PHASE[g.info.phase]||'Pojedynek'),'tag')
 button(top,drop?'Anuluj  ×':'Pokaż stół  ×',closeDialog,'plain').title='Esc'
 const ask=duelAsk(g),title=el(dialog,'h2',drop?nm(drop.id):ask.title,'asktitle')
 title.id='duelquestion';title.tabIndex=-1
 if(!drop&&ask.sub)el(dialog,'p',ask.sub,'muted asksub')
 if(!drop&&ask.about)trDescription(el(dialog,'p',ask.about,'decisioncommon'),ask.card,ask.block)
 if(s.chain.length){
   const chain=el(dialog,'div',null,'decisionchain')
   for(const [i,x] of s.chain.entries())el(chain,'div','CL'+(i+1)+' · '+(x.player?'Ty':g.other||'AI')+' · '+(x.code?nm(x.code):'Zakryta karta'))
   const last=s.chain.at(-1),text=last.code&&cardOf(last.code)?.text
   if(text){
     const d=el(chain,'details');el(d,'summary','Tekst ostatniej karty');trDescription(el(d,'p',text),last.code)
   }
 }
 const choices=options.filter(o=>!o.pass)
 // Wybór kilku kart: zaznaczanie z licznikiem zamiast listy gotowych zestawów; „Zatwierdź” wysyła jedną z tych samych opcji.
 if(s.multi&&!drop&&options===s.options){
   pickBox(dialog,s,s.multi,options,{confirm:(o,set)=>choose(o||{set}),free:pickFree(s.multi),freeText:TRAIN_FREE})
   const foot=el(dialog,'div',null,'decisionfoot')
   el(foot,'small','Esc · wróć do planszy bez wybierania')
   dialog.showModal()
   title.focus({preventScroll:true})
   return
 }
 const effects=choices.map(o=>{const t=ask.about||o.note?.k==='y'?'':duelEffect(o);return !drop&&t===ask.steps.get(o)?.why?'':t})
 // Zakryta karta wśród opcji nie ma opisu, ale nie rozbija wspólnego tekstu pozostałych.
 const told=effects.filter(Boolean),common=!drop&&told.length>1&&told.every(t=>t===told[0])
 if(common){
   const o=choices[effects.indexOf(told[0])],x=explainStep(o.label,o.note,trainCard)
   trDescription(el(dialog,'p',told[0],'decisioncommon'),x.card||o.code,x.block)
 }
 const list=el(dialog,'div',null,'decisionlist')
 const copies=new Map(duelCopies(s,choices,id=>cardOf(id)?.type||0).map(([o,...x])=>[o,x]))
 // Opcja efektu i pytanie: krótki tytuł (co wybierasz), pełny tekst pod spodem albo raz nad listą.
 const caption=o=>{
   const action=drop&&DUEL_ACTIONS[o.label.split(' · ')[0]]
   return action?action[0]:o.note?.k==='o'?explainStep(o.label,o.note,trainCard,200).short||o.label:s.prompt==='SELECT_CHAIN'||drop?duelVerb(o.label,s):ask.caption(o)
 }
 sideList(list,[...copies.keys()],(box,o)=>{
   const i=choices.indexOf(o)
   const b=button(box,'',()=>choose(o),'decisionoption')
   if(o.codes.length)thumbs(b,o.codes.slice(0,4))
   const body=el(b,'span')
   const x=o.note?explainStep(o.label,o.note,trainCard,200):null
   const action=drop&&DUEL_ACTIONS[o.label.split(' · ')[0]],title=caption(o)
   el(body,'strong',title+duelCount(copies.get(o))+(copies.get(o)[0]>1?'':duelTwin(o,choices,caption)))
   if(o.note?.k==='o'&&x.about)trDescription(el(body,'span',x.about,'decisioneffect'),x.card||o.note.q?.[0],x.block)
   else{
     const note=effects[i]||action?.[1]||((x?.text&&!x.text.endsWith(title)&&!'ysrf'.includes(o.note?.k))?x.text:'')
     if(!common&&note){
       const desc=el(body,'span',note,'decisioneffect')
       if(effects[i]&&['a','y','j','o'].includes(o.note?.k))trDescription(desc,x?.card||o.code,x?.block)
     }
   }
   if(x?.detail.length)b.title=x.detail.join('\n')
   return b
 })
 const foot=el(dialog,'div',null,'decisionfoot')
 if(pass){
   const b=button(foot,'Pas   ·   Spacja',()=>choose(pass),'pass')
   b.setAttribute('aria-keyshortcuts','Space')
   duelHush(foot,g,choose)
   duelModes(foot,()=>{if(duelWillSkip(g))choose(pass)})
 }else if(!drop)el(foot,'small','Esc · wróć do planszy bez wybierania')
 dialog.showModal()
 // Fokus na pytaniu: Enter nie zatwierdzi zagrania z góry, a Spacja pasuje, dopóki gracz nie zaznaczy opcji.
 title.focus({preventScroll:true})
}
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
   const bar=work.querySelector('.trainbar')
   duelModes(bar,()=>{if(!skip())show()})
   if(duelQuiet!=null)button(bar,'Bez pytań do końca tury · Wznów',e=>{duelQuiet=null;e.currentTarget.remove();toast('Gra znowu pyta o reakcje.');show()},'plain hush')
 }
 if(!reaction)return
 if(held){
   motionIdle().then(()=>{if(!skip())show()})
   return
 }
 const open=()=>{g.decisionSeen=true;duelMeet(s,duelKey(g),duelMet);duelDialog(work,g,s.options,answer)}
 const toggle=button(ask,'Pokaż wybór',open,'plain decisiontoggle')
 ask.querySelector('.phaseactions').append(toggle)
 motionIdle().then(()=>{
   if(!current()||work.querySelector('.duelmenu')||g.decisionSeen)return
   open()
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
