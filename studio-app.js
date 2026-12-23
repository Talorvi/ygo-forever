'use strict'
const $=id=>document.getElementById(id)
function el(parent,tag,text,cls){
 const n=document.createElement(tag)
 if(text!=null)n.textContent=text
 if(cls)n.className=cls
 parent.append(n);return n
}
// Słupek udziału (częstość, punkty, odsetek). To nie postęp: bez role=progressbar i bez animacji.
function gauge(parent,value,max,label,tip){
 const g=el(parent,'div',null,'gauge')
 g.setAttribute('role','img');g.setAttribute('aria-label',label);g.title=tip||label
 el(g,'span').style.width=(max>0?Math.max(0,Math.min(1,value/max))*100:0).toFixed(1)+'%'
 return g
}
function button(parent,text,fn,cls){const b=el(parent,'button',text,cls);b.onclick=fn;return b}
function select(parent,items,label){
 const s=el(parent,'select');s.setAttribute('aria-label',label)
 for(const [k,v] of items)el(s,'option',v).value=k
 return s
}
const base=JSON.parse($('data').textContent),library=new Map([[base.id,base]])
const c=$('content'),v=$('view')
let deck=base,line=base.lines[1],frame=line.frames.length-1,tab='Odtwarzacz',filter='Wszystkie',sort=0
let timer,notice,quiz,worker,db,photos=new Map(),stars=new Set()
try{stars=new Set(JSON.parse(localStorage.getItem('tcg06.stars')||'[]'))}catch{}
const nm=id=>cardOf(id)?.name||'#'+id
const names=ids=>ids.map(nm).join(' + ')||'—'
const end=l=>l.frames.at(-1)
const key=l=>deck.id+':'+l.key
const fav=l=>stars.has(key(l))
const goal=l=>l.tags.includes('toon')?'Toon Terror':l.tags.includes('link')?'Shuraig':names([...end(l).monsters,...end(l).spells])
const shuffle=items=>{const a=items.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
function stop(){clearInterval(timer);timer=null}
function toast(text){$('toast').hidden=false;$('toast').textContent=text;clearTimeout(notice);notice=setTimeout(()=>$('toast').hidden=true,4200)}
function modal(title){stop();$('modal-title').textContent=title;c.replaceChildren();if(!$('modal').open)$('modal').showModal()}
function close(){if($('modal').open)$('modal').close()}
$('close').onclick=close
$('modal').onclose=()=>{if(!$("modal").open)worker?.terminate()}
function saveDeck(d){
 library.set(d.id,d)
 if(db){
  try{const t=db.transaction('decks','readwrite');t.objectStore('decks').put(d);t.onabort=()=>toast('Brak miejsca na zapis. Wyniki dostępne do zamknięcia strony.')}
  catch{toast('Sesja tymczasowa. Nie udało się zapisać talii.')}
 }else toast('Talia dostępna do zamknięcia strony. Pamięć lokalna jest niedostępna.')
}
function decks(){
 $('decks').replaceChildren()
 const labels=deckLabels([...library.values()])
 for(const d of library.values())el($('decks'),'option',labels.get(d.id)).value=d.id
 $('decks').value=deck.id
 comboSync(deck)
}
try{
 const req=indexedDB.open('tcg-explorer06',1)
 req.onupgradeneeded=()=>req.result.createObjectStore('decks',{keyPath:'id'})
 req.onsuccess=()=>{
  db=req.result
  const get=db.transaction('decks').objectStore('decks').getAll()
  get.onsuccess=async()=>{
    const saved=get.result
    let packages
    if(saved.some(d=>d.preset&&!d.edited&&!(d.guideVersion>=GUIDE_VERSION))){
      try{packages=await presetData()}catch{toast('Nie udało się odczytać poradników. Twoje zapisane talie są dostępne.')}
    }
    for(const d of saved)if(!library.has(d.id)){
      if(presetAddGuides(d,packages?.[d.preset]))saveDeck(d)
      else library.set(d.id,d)
    }
    decks()
    if(tab===TRAIN_TAB&&!trainGame&&!trainLoading)content()
  }
 }
}catch{}
function chooseDeck(d){
 stop();ownReset();trainReset();deck=d;filter='Wszystkie';endFilter=null;picked=null;$('query').value='';line=d.lines[0];frame=0;tab=d.scope==='hands'?'Test talii':'Odtwarzacz';labPage='Ręce';quiz=null;decks();draw()
}
$('decks').onchange=()=>chooseDeck(library.get($('decks').value))
function openLine(l,at=0){
 stop();if(l!==line)picked=null
 line=l;frame=at;quiz=null
 if(tab==='Drzewo'||tab==='Endboardy'||tab===OWN_TAB||tab===TRAIN_TAB||tab==='Quiz Toon'&&!line?.probes)tab='Odtwarzacz'
 draw()
}
function favorite(){
 if(fav(line))stars.delete(key(line));else stars.add(key(line))
 try{localStorage.setItem('tcg06.stars',JSON.stringify([...stars]))}catch{toast('Ulubione tylko w tej sesji')}
 draw()
}
const terms=new WeakMap()
function keywords(l){
 if(!terms.has(l))terms.set(l,[names(l.opening),goal(l),names([...end(l).monsters,...end(l).spells]),...l.frames.flatMap(f=>f.moves)].join(' ').toLowerCase())
 return terms.get(l)
}
// Ręce własnych combo, których nie ma w otwarciach analizy (deck.coverage).
function ownOpenings(d){
 const have=new Set((d.coverage||[]).map(r=>r.opening.join())),out=new Map()
 for(const l of d.lines)if(isOwn(l)&&!have.has(l.opening.join()))out.set(l.opening.join(),l.opening)
 return [...out.values()]
}
function showList(){
 const q=$('query').value.trim().toLowerCase()
 const source=tab==='Quiz Toon'?deck.lines.filter(l=>l.probes):deck.lines
 // Solver i własne combo z tym samym polem z tych samych kart: jedna pozycja (własne combo ze znaczkiem „także solver”).
 const look=k=>deck.cards[k],merged=filter==='Solver'||filter==='Własne'||filter==='Z MCP'?{lines:source,twins:new Set()}:mergeOwn(source,look)
 const rows=merged.lines.filter(l=>(filter==='Wszystkie'||filter==='Solo'&&l.opening.length===1||filter==='Pary'&&l.opening.length===2||filter==='Ręce 3–5'&&l.opening.length>=3||filter==='Synergia'&&l.comparison?.kind==='candidate'||filter==='Nowe'&&l.tags.includes('fresh')||filter==='Suma'&&l.comparison?.kind==='combined'||filter==='Własne'&&isOwn(l)||filter==='Z MCP'&&l.source?.sync==='mcp'||filter==='Solver'&&!isOwn(l)||filter==='★'&&fav(l))&&endMatches(l)&&(!q||String(l.key).toLowerCase()===q||keywords(l).includes(q)))
 if(sort===2)rows.sort((a,b)=>(b.next?.options??-1)-(a.next?.options??-1))
 if(sort===1)rows.sort((a,b)=>a.frames.length-b.frames.length)
 $('count').textContent='LINIE  ·  '+rows.length+' / '+source.length
 const list=$('list'),scroll=list.scrollTop
 list.replaceChildren()
 for(const l of rows){
  const b=button(list,'',()=>{studioPanel(false);openLine(l)},l===line?'on':'')
  thumbs(b,l.opening)
  el(b,'b',(fav(l)?'★  ':'')+names(l.opening))
  const t=goal(l)
  if(l.comparison?.kind==='candidate')el(b,'small','Możliwa synergia','ok')
  if(l.boss)el(b,'small','Pole z bossem • '+nm(l.boss),'ok ownbadge')
  if(l.hand)el(b,'small',handGainText(l.hand.gain,l.hand.base,nm),'ok ownbadge')
  if(isRivalLine(l))el(b,'small',rivalLabel(l),'ok ownbadge')
  else if(isEndLine(l))el(b,'small','Do końca tury • pole po End Phase','ok ownbadge')
  if(isBattleLine(l))el(b,'small','Jako drugi • tura 2 z Battle Phase','ok ownbadge')
  const burn=burnLabel(l)
  if(burn)el(b,'small',burn,'ok ownbadge')
  if(l.source)el(b,'small','Własne · '+(l.source.kind==='variant'?'wariant linii ręcznej':l.source.kind==='goal'?'droga do celu':originShort(l))+(merged.twins.has(l)?' · także solver':''),'ok ownbadge')
  if(l.source?.lax)el(b,'small',l.source.lax,'err ownbadge').title='Linia z magazynu combo dla talii oznaczonej jako nielegalna'
  const note=drawNote(l,names)
  if(note)el(b,'small',note,'err ownbadge')
  const from=fromNote(l,names)
  if(from)el(b,'small',from,'ok ownbadge')
  const made=composedNote(l,names)
  if(made)el(b,'small',made,'ok ownbadge')
  // Te same miary dla każdej linii (line-facts.js): interakcje i wieże pola końcowego z warunkami i licznikiem aktywacji.
  const fx=lineFacts(l,look)
  el(b,'span',(l.frames.length-1)+' et.  ·  interakcje '+fx.interactions+' na polu + '+fx.handInteractions+' w ręce'+(fx.towers?' · wieże '+fx.towers:'')+'  ·  '+(t.length>30?t.slice(0,29)+'…':t),'muted')
  for(const p of fx.potential)el(b,'small',p.label,'muted')
  if(sort===2)el(b,'small','Tura 3 • '+(l.next?.options??'brak danych'),'ok')
  b.title=t
 }
 if(!rows.length)el(list,'p','Brak pasujących linii. Zmień filtr lub wyszukiwanie.')
 list.scrollTop=scroll
}
$('query').oninput=showList
$('sort').onclick=()=>{sort=(sort+1)%3;$('sort').textContent=['Sortuj ↓','Najkrótsze ↑','Tura 3 ↓'][sort];showList()}
// Podgląd stosu (cmentarz, wygnane, Extra Deck): miniatury z nazwami, klik pokazuje panel karty z PSCT pod listą.
// marks: Map indeks karty → opis legalnej opcji z silnika (np. „można teraz przywołać”); note: zdanie nad listą.
// acts: Map indeks karty → akcje z listy decyzji [{text,about,title,run,off}] (klik zamyka podgląd i wysyła tę samą odpowiedź)
// albo [{pick}] przy wyborze kilku kart: wtedy klik zaznacza / odznacza, a podgląd zostaje otwarty z tym samym wyborem (pick.box).
function pile(title,ids,{marks,note,empty,acts,pick}={}){
 modal(title+' · '+ids.length)
 if(note)el(c,'p',note,'muted')
 if(!ids.length)el(c,'p',empty||'Strefa jest pusta.')
 const list=el(c,'div',null,'pilelist'),pane=el(c,'div',null,'pilepane'),toggles=[]
 ids.forEach((id,i)=>{
   const can=marks?.get(i),act=acts?.get(i)||[]
   const box=act.length?el(list,'div',null,'pileitem'):list
   const b=button(box,'',()=>{
     for(const x of list.querySelectorAll('.pilecard'))x.setAttribute('aria-pressed',x===b)
     cardPanel(pane,id,true)
     pane.scrollIntoView({block:'nearest'})
   },'pilecard'+(can?' can':''))
   b.setAttribute('aria-pressed','false')
   thumb(b,id);el(b,'span',nm(id))
   if(can)el(b,'small','✓ '+can)
   if(!act.length)return
   const row=el(box,'div',null,'pileacts')
   row.setAttribute('role','group');row.setAttribute('aria-label','Akcje · '+nm(id))
   for(const a of act){
     if(a.pick!=null){
       const t=button(row,'Zaznacz',()=>pick.toggle(a.pick),'pileact')
       t.setAttribute('aria-pressed','false');t.title='Zaznacz albo odznacz tę kartę w wyborze kart';toggles.push([t,a.pick])
       continue
     }
     const t=button(row,'',()=>{close();a.run()},'pileact')
     el(t,'strong',a.text)
     if(a.about)el(t,'small',a.about)
     t.title=a.title||a.about||a.text
     t.disabled=!!a.off
   }
 })
 // Wybór kilku kart: licznik i „Zatwierdź” jak w panelu decyzji (wspólne zaznaczenie), przyciski kart podglądu idą za nim.
 if(pick)pick.box(el(c,'div',null,'pilepick'),has=>{for(const [t,i] of toggles){const on=has(i);t.textContent=on?'Odznacz':'Zaznacz';t.setAttribute('aria-pressed',String(on));t.classList.toggle('picked',on)}})
}
// Akcje podglądu stosu z kart pileCards (pile-act.js): run(o) to ta sama ścieżka co klik opcji na liście decyzji,
// text(o) ten sam opis co na liście. Zwraca {marks, acts} dla pile().
function pileOptions(cards,{run,text,title,off}){
 const marks=new Map(),acts=new Map()
 cards.forEach((x,i)=>{
   if(!x.acts.length)return
   marks.set(i,pileCan(x.acts.map(a=>a.option.raw||a.option.label)))
   acts.set(i,x.acts.map(a=>a.option.pick!=null?{pick:a.option.pick}:{text:a.verb,about:text(a.option),title:title?.(a.option),off:off?.(a.option),run:()=>run(a.option)}))
 })
 return {marks,acts}
}
// Opis legalnej opcji dla karty w stosie z etykiet opcji silnika: przywołanie nazywamy wprost.
const pileCan=labels=>labels.some(t=>/Summon/.test(t))?'można teraz przywołać':'legalna opcja teraz'
// mark(node,strefa,numer): wywoływane dla każdej karty na polu i w ręce (tryb „Własne combo”).
// stats: bieżące statystyki kart z silnika ({m,s} z boardStats); bez nich (zapis etapu linii) potwory mają wartości z bazy kart.
// can(strefa,karty): {marks, acts, pick} dla kart stosu (Extra Deck, cmentarz, wygnane) — zaznaczenie i akcje w podglądzie (pile).
function field(parent,f,at=frame,total=line.frames.length-1,mark,stats,can){
 const area=el(parent,'section',null,'board')
 const top=el(area,'div',null,'row')
 el(top,'span',f.label?f.label:f.phase==='end'?'MAIN PHASE 1 → END PHASE':f.phase==='rival'?'TURA RYWALA · POLE PO END PHASE':f.phase==='battle'?'MAIN PHASE 1 → BATTLE PHASE':isRivalLine(line)&&f===line.frames.at(-1)?'PO TURZE RYWALA · POCZĄTEK TURY 3':isEndLine(line)&&f===line.frames.at(-1)?'PO END PHASE · TURA RYWALA':isBattleLine(line)&&f===line.frames.at(-1)?(isWinLine(line)?'WYGRANA W TURZE 2':'MAIN PHASE 2 · PO BATTLE PHASE'):isWinLine(line)&&f===line.frames.at(-1)?'WYGRANA W TURZE 1':isBattleLine(line)?'MAIN PHASE 1 · TURA 2':'MAIN PHASE 1','tag');el(top,'span','Etap '+at+' / '+total,'muted')
 // Licznik LP rywala (linie z obrażeniami): zmiana względem poprzedniego etapu, gdy krok zadał obrażenia.
 if(Number.isFinite(f.lp)){
   const before=line?.frames?.[at-1]?.lp,drop=line?.frames?.[at]===f&&Number.isFinite(before)&&before>f.lp
   const lp=el(top,'span','LP rywala • '+(drop?before+' → ':''),drop?'tag':'muted')
   // Liczba osobno (data-lp: strona 1 = rywal), żeby animacja przejścia mogła ją odliczać.
   el(lp,'span',String(f.lp)).dataset.lp='1'
   lp.setAttribute('role','status')
 }
 // Linia przez turę rywala: LP obu stron na początku etapu, ze zmianą względem poprzedniego etapu.
 if(Array.isArray(f.lps)){
   const before=line?.frames?.[at-1]?.lps,mine=line?.frames?.[at]===f&&Array.isArray(before)
   const lp=el(top,'span',null,mine&&(before[0]!==f.lps[0]||before[1]!==f.lps[1])?'tag':'muted')
   ;[[0,'LP gracza • '],[1,'  ·  LP rywala • ']].forEach(([k,who])=>{
     lp.append(who+(mine&&before[k]!==f.lps[k]?before[k]+' → ':''))
     el(lp,'span',String(f.lps[k])).dataset.lp=String(k)
   })
   lp.setAttribute('role','status')
 }
 // Linia OTK jako drugi i linia przez turę rywala: strefy potworów rywala nad planszą gracza.
 if(Array.isArray(f.rival)){
   const left=f.rival.filter(Boolean).length
   el(area,'label','POLE RYWALA  ·  '+(isRivalLine(line)?'tura rywala: '+rivalScenario(line.rival):'scenariusz: '+battleScenario(line?.battle))+'  ·  potworów na polu: '+left)
   const rg=el(area,'div',null,'boardgrid rivalgrid')
   for(let j=0;j<5;j++){
     const data=f.rival[4-j],n=data?tile(rg,data[0],data[1],4):el(rg,'div','M'+(5-j),'slot')
     n.style.gridColumn=j+2;n.style.gridRow=1;n.dataset.zone='1:4:'+(4-j)
     if(data)statStrip(n,boardStatBase(data[1],cardOf(data[0])),data[1])
   }
 }
 const grid=el(area,'div',null,'boardgrid')
 const slot=(col,row,data,label,loc,seq)=>{
   const n=data?tile(grid,data[0],data[1],loc):el(grid,'div',label,'slot')
   n.style.gridColumn=col;n.style.gridRow=row
   // Kotwice stref dla warstwy animacji (studio-motion.js): strona:strefa[:numer].
   n.dataset.zone='0:'+loc+':'+seq
   if(data)statStrip(n,stats?(loc===4?stats.m:stats.s)[seq]:loc===4?boardStatBase(data[1],cardOf(data[0])):null,data[1])
   if(data&&mark)mark(n,loc,seq)
 }
 function stack(col,row,short,title,ids,n=ids.length){
   // Talia (DECK) nie ma podglądu ani akcji.
   const loc={OUT:32,GY:16,DECK:1,EXTRA:64}[short],live=short==='DECK'?null:can?.(loc,ids),marks=live?.marks
   // Akcje liczone przy otwarciu podglądu: ich stan (np. opcja quizu już odrzucona) jest z chwili kliknięcia.
   const b=button(grid,short+'\n'+n,()=>{const now=can?.(loc,ids)||live;pile(title,ids,{...now,note:now?.pick?'Zaznacz karty tutaj albo na liście obok, potem zatwierdź wybór.':now?.acts?.size?'Akcja przy karcie działa tak samo jak wybór tej opcji z listy decyzji.':now?.marks?.size?'Zaznaczone karty mają teraz legalną opcję w silniku. Wybierz ją z listy decyzji.':null})},'slot pile'+(marks?.size?' live':''))
   b.style.gridColumn=col;b.style.gridRow=row
   b.title=title+' • '+n+(marks?.size?' • z legalną opcją: '+marks.size:'')+(short==='DECK'?'':' • kliknij, aby zobaczyć karty');b.setAttribute('aria-label',b.title)
   b.dataset.zone='0:'+loc;b.dataset.pre=short+'\n'
   if(short==='DECK')b.disabled=true
 }
 // Genesys: oryginalny układ pola, bez Extra Monster Zone (stref Pendulum plansza nie pokazuje osobno w żadnym trybie).
 if(edRuleset(deck)!=='genesys'){slot(3,1,f.m[5],'EX 1',4,5);slot(5,1,f.m[6],'EX 2',4,6)}
 for(let j=0;j<5;j++){slot(j+2,2,f.m[j],'M'+(j+1),4,j);slot(j+2,3,f.s[j],'S/T '+(j+1),8,j)}
 slot(1,2,f.s[5],'FIELD',8,5)
 stack(7,1,'OUT','Wykluczone',f.banished);stack(7,2,'GY','Cmentarz',f.grave)
 stack(7,3,'DECK','Talia',[],f.d);stack(1,3,'EXTRA','Extra Deck',f.x)
 el(area,'label','RĘKA  ·  '+f.hand.length)
 const hand=el(area,'div',null,'rowcards')
 hand.dataset.zone='0:2'
 if(!f.hand.length)el(hand,'span','Brak kart w ręce','muted')
 f.hand.forEach((id,i)=>{const t=tile(hand,id);t.dataset.zone='0:2:'+i;mark?.(t,2,i)})
 linkArrows(area,0)
 return area
}
// how: 'scrub' (suwak) zmienia etap zawsze bez animacji.
function navigate(n,how){stop();const from=frame;frame=Math.max(0,Math.min(n,line.frames.length-1));lineMotion(from,frame,how);content()}
let lineLast=-Infinity
// Przejście etapu odtwarzacza: animacja (i dźwięk z jej taktów) tylko o jeden etap naprzód, z notatek etapu albo różnicy stanów
// (board-motion.js, ten sam plan co „Własne combo” i „Trening z AI”). Inaczej trwająca animacja kończy się od razu, bez kolejki.
function lineMotion(from,to,how){
 motionStop()
 const now=performance.now(),gap=how==='auto'?Infinity:now-lineLast
 lineLast=now
 const f=line.frames[from],g=line.frames[to]
 if(!f||!g||motionStepKind(from,to,{scrub:how==='scrub',gap})!=='animate'){motionForget();return}
 const rival=Array.isArray(f.rival)&&Array.isArray(g.rival)
 motionRequest({before:motionLine(f,rival),notes:f.notes,attacks:f.attacks,rival,bottom:0})
 if(to===line.frames.length-1&&isWinLine(line))soundCue('win',.35)
}
let compareOpen=false
function player(){
 if(picked==null||!deck.cards[picked]){picked=line.opening[0];pickedBlock=null}
 fillNotes([line])
 const stage=el(v,'div',null,'stage playback')
 const compare=el(stage,'details',null,'compareFields')
 el(compare,'summary','Porównaj pola końcowe tego otwarcia')
 compare.open=compareOpen
 compare.ontoggle=()=>{if(compare.isConnected)compareOpen=compare.open}
 endStrip(compare)
 const split=el(stage,'div',null,'work'),left=el(split,'div',null,'boardcol')
 field(left,line.frames[frame])
 const max=line.frames.length-1
 const range=el(left,'input');range.type='range';range.min=0;range.max=max;range.value=frame;range.setAttribute('aria-label','Etap combo')
 range.oninput=()=>navigate(+range.value,'scrub')
 const controls=el(left,'div',null,'controls')
 button(controls,'↤',()=>navigate(0)).disabled=!frame
 button(controls,'← Wstecz',()=>navigate(frame-1)).disabled=!frame
 button(controls,timer?'Ⅱ Pauza':frame===max?'▶ Powtórz':'▶ Odtwórz',()=>{
  if(timer)stop()
  else{
   if(frame===max)frame=0
   timer=setInterval(()=>{frame++;lineMotion(frame-1,frame,'auto');if(frame>=max)stop();content()},2400)
  }
  content()
 },'primary')
 button(controls,'Dalej →',()=>navigate(frame+1)).disabled=frame===max
 button(controls,'↦',()=>navigate(max)).disabled=frame===max
 motionControl(left)
 el(left,'p','Kliknij kartę, aby zobaczyć ją w panelu karty z podziałem tekstu na warunek, koszt i efekt. Skróty GY, OUT i EXTRA otwierają zawartość strefy.','muted')
 const right=el(split,'div',null,'box timeline')
 el(right,'div','PRZEBIEG COMBO','tag')
 noteStatus(right,line)
 line.frames.forEach((f,i)=>{
   // Etap to przycisk nawigacji; kroki bieżącego etapu leżą pod nim, bo mają własne przyciski kart.
   const group=el(right,'div',null,'stepgroup'+(i===frame?' on':''))
   const b=button(group,'',()=>navigate(i),i===frame?'on':'')
   if(i===frame)b.setAttribute('aria-current','step')
   el(b,'small',i===max?isRivalLine(line)?'PO TURZE RYWALA':isEndLine(line)?'WYNIK PO END PHASE':isBattleLine(line)?(isWinLine(line)?'WYGRANA W TURZE 2':'WYNIK PO BATTLE PHASE'):isWinLine(line)?'WYGRANA W TURZE 1':'WYNIK W MAIN PHASE':(f.phase==='end'?'END PHASE':f.phase==='rival'?'TURA RYWALA':f.phase==='battle'?'BATTLE PHASE':'ETAP '+i+' → '+(i+1))+(f.moves.length>1?' · decyzje: '+f.moves.length:'')+(stageDamage(line,i)?' · obrażenia '+stageDamage(line,i):''))
   const moveTitle=el(b,'b',f.moves.length?i===frame?f.moves[0]:stepText(f.moves[0],f.notes?.[0],80):i===max?goal(line):f.phase==='rival'?(f.rivalMoves?.[0]?.label||'Bez odpowiedzi w turze rywala'):'Bez decyzji w End Phase')
   if(f.moves.length&&i!==frame)trStep(moveTitle,stepInfo(f.moves[0],f.notes?.[0],80),f.notes?.[0])
   // Etap tury rywala: zagrania rywala (według scenariusza) przeplecione z odpowiedziami gracza w kolejności pojedynku.
   const theirs=i===frame&&f.phase==='rival'?f.rivalMoves||[]:[]
   if(i===frame&&(f.moves.length||theirs.length)){
     const list=el(group,'div',null,'steps')
     const rival=at=>{for(const x of theirs)if(x.at===at)el(list,'p','↯ '+x.label,'muted rivalstep')}
     f.moves.forEach((m,j)=>{rival(j);stepRow(list,m,f.notes?.[j])})
     rival(f.moves.length)
   }
   // Etap Battle Phase: kto zaatakował co i ile obrażeń zadał każdy atak.
   if(i===frame&&f.attacks?.length){
     const list=el(group,'div',null,'steps')
     f.attacks.forEach((a,j)=>el(list,'p',(j+1)+'. '+(a.a?nm(a.a):'Potwór')+' → '+(a.t?nm(a.t):'atak bezpośredni')+(a.damage?' · obrażenia '+a.damage:' · bez obrażeń')+(a.kill?' · zniszczony':''),'muted'))
   }
 })
 const current=right.querySelector('.stepgroup.on')
 if(current)right.scrollTop=Math.max(0,current.offsetTop-70)
 const pane=el(split,'aside',null,'box cardpane')
 pane.id='cardpane'
 pane.setAttribute('aria-label','Wybrana karta')
 cardPanel(pane,picked)
 // Animacja przejścia (zgłoszona w lineMotion) rysuje się nad gotową planszą; przy autoodtwarzaniu mieści się w odstępie etapów.
 motionPlay(left,motionLine(line.frames[frame],!!motionPending()?.rival),{cap:timer?1900:4500,foe:null})
}
function tree(){
 const related=deck.lines.filter(l=>l.opening.join()===line.opening.join())
 const root={kids:new Map(),ends:[]}
 for(const l of related){
   let node=root
   for(const f of l.frames.slice(0,-1)){
     const id=f.moves.join(' • ')
     if(!node.kids.has(id))node.kids.set(id,{kids:new Map(),ends:[],count:0,frame:f})
     node=node.kids.get(id);node.count++
   }
   node.ends.push(l)
 }
 fillNotes(related)
 const pane=el(v,'div',null,'box tree')
 el(pane,'h2','Wspólne decyzje · '+related.length+' linii')
 el(pane,'p','Gałęzie łączą etapy o tych samych opisach. Wybierz wynik, żeby odtworzyć sekwencję.')
 function show(parent,node){
   for(const l of node.ends)button(parent,'▶ '+goal(l)+' · '+(l.frames.length-1)+' et.',()=>openLine(l),'branch')
   for(const [label,kid] of node.kids){
     const d=el(parent,'details');d.open=true
     el(d,'summary',stepTexts(kid.frame.moves,kid.frame.notes,cardOf,70).join(' • ')+'  ('+kid.count+')').title=label
     show(d,kid)
   }
 }
 show(pane,root)
}
function practice(){
 if(!quiz){
  const questions=line.frames.flatMap((f,i)=>f.quizzes.map(q=>({...q,i})))
  quiz={questions,index:0,correct:0}
 }
 const q=quiz.questions[quiz.index]
 if(!q){
  const pane=el(v,'div',null,'box')
  el(pane,'h2',quiz.questions.length?'Wynik  '+quiz.correct+' / '+quiz.questions.length:'Brak etapów z kilkoma opisanymi wyborami.')
  el(pane,'p','Punkty za prawidłowy wybór za pierwszym razem. Pytania dotyczą odtwarzanej linii.')
  if(quiz.questions.length)button(pane,'Ćwicz ponownie',()=>{quiz=null;content()},'primary')
  return
 }
 frame=q.i
 fillNotes([line])
 const f=line.frames[frame],split=el(v,'div',null,'split')
 // Opis nagranego wyboru bez danych znanych dopiero po decyzji (ruch kart, ogniwo), żeby nie wyróżniał się wśród opcji.
 const bare=n=>{
   if(!n)return n
   const {mv,cl,w,f:after,...rest}=n
   if(rest.k==='y'&&rest.g)delete rest.d
   return rest
 }
 // Opcje quizu z kartą w stosie mają w podglądzie stosu przycisk, który działa jak kliknięcie tej samej odpowiedzi poniżej
 // (zapis linii nie ma numeru karty w strefie, więc akcję dostaje każda kopia z tym kodem).
 const answers=new Map()
 field(el(split,'div'),f,undefined,undefined,undefined,undefined,(loc,ids)=>{
   const opts=q.options.map((label,at)=>({label,at,note:at?q.notes?.[at-1]:bare(f.notes?.[q.at])}))
   return pileOptions(pileCards(ids,opts,o=>notePlace(o.note),0,loc,id=>cardOf(id)?.type||0),{
     run:o=>answers.get(o.at)?.click(),text:o=>answers.get(o.at)?.textContent||o.label,off:o=>answers.get(o.at)?.disabled??true})
 })
 const pane=el(split,'div',null,'box')
 el(pane,'span','DECYZJA '+(quiz.index+1)+' / '+quiz.questions.length+(f.phase==='end'?' · END PHASE':''),'tag')
 el(pane,'h2','Co dalej w tej linii?')
 el(pane,'p','Plansza pokazuje początek etapu. Uwzględnij wykonane w nim decyzje.')
 noteStatus(pane,line)
 f.moves.slice(0,q.at).forEach((s,j)=>stepRow(pane,s,f.notes?.[j]))
 const actions=el(pane,'div'),msg=el(pane,'p')
 for(const option of shuffle(q.options)){
   const at=q.options.indexOf(option),info=stepInfo(option,at?q.notes?.[at-1]:bare(f.notes?.[q.at]),110)
   const b=button(actions,info.text,()=>{
    if(option===q.options[0]){
     if(!q.tried)quiz.correct++
     soundCue('right')
     msg.textContent='Tak, to zapisany wybór.';msg.className='ok'
     for(const btn of actions.children)btn.disabled=true
     button(pane,'Dalej →',()=>{quiz.index++;content()},'primary')
    }else{
     q.tried=true;b.disabled=true;msg.className='err'
     soundCue('wrong')
     msg.textContent='Silnik oferował ten wybór, ale nagrana linia prowadzi inną drogą. Spróbuj ponownie.'
    }
   },'answer')
   trStep(b,info,at?q.notes?.[at-1]:bare(f.notes?.[q.at]))
   answers.set(at,b)
   if(info.detail.length)b.title=info.detail.join('\n')
 }
}
function interception(){
 if(!line.probes){el(v,'p','Ćwiczenia handtrapów przygotowano dla trzynastu linii Toon Tri-Brigade.');return}
 if(!quiz){
  const groups=line.probes.filter(p=>p.tests.some(t=>t.outcome==='miss')&&p.tests.some(t=>t.outcome!=='miss'))
  quiz={groups:shuffle(groups),index:0,correct:0}
 }
 const p=quiz.groups[quiz.index],pane=el(v,'div',null,'box')
 if(!p){
  el(pane,'h2',quiz.groups.length?'Wynik  '+quiz.correct+' / '+quiz.groups.length:'Brak kontrastujących wyników dla tej linii.')
  el(pane,'p','Pytania wymagają przynajmniej jednej skutecznej i jednej nieskutecznej próby przerwania.')
  button(pane,'Inna linia',()=>openLine(shuffle(deck.lines.filter(l=>l.probes&&l!==line&&l.probes.some(p=>p.tests.some(t=>t.outcome==='miss')&&p.tests.some(t=>t.outcome!=='miss'))))[0]||line))
  return
 }
 const bad=t=>t.outcome==='miss'
 const options=shuffle([shuffle(p.tests.filter(bad))[0],...shuffle(p.tests.filter(t=>!bad(t))).slice(0,2)])
 el(pane,'span','PYTANIE '+(quiz.index+1)+' / '+quiz.groups.length,'tag')
 el(pane,'h2',nm(p.trap))
 el(pane,'p','Kiedy po użyciu tej karty solver nie zdołał osiągnąć celu? Test dotyczy jednej karty startowej i ograniczonego budżetu.')
 const answers=el(pane,'div')
 for(const t of options){
   button(answers,'#'+t.number+'  '+t.when+(t.target?' → '+nm(t.target.id)+' [indeks '+t.target.slot+']':''),()=>{
    for(const b of answers.children)b.disabled=true
    if(bad(t))quiz.correct++
    soundCue(bad(t)?'right':'wrong')
    const correct=options.find(bad)
    el(pane,'h3',bad(t)?'Trafnie!':'Po tej odpowiedzi solver osiągnął cel.',bad(t)?'ok':'err')
    el(pane,'p','Próba bez wyniku • #'+correct.number+' '+correct.when+(correct.target?' → '+nm(correct.target.id):''))
    if(!bad(t))t.moves.forEach((m,j)=>stepRow(pane,m,t.notes?.[j]))
    button(pane,'Dalej →',()=>{quiz.index++;content()},'primary')
   },'answer')
 }
}
const pairCount=d=>new Set(d.lines.filter(l=>l.comparison?.kind==='candidate').map(l=>l.opening.join())).size
let lastTrap=14558127
const reports=new WeakMap(),defenseReports=new WeakMap()
function analysis(){
 const box=el(v,'section',null,'box inspect')
 const f=end(line)
 el(box,'span','WYNIK · MAIN PHASE 1','tag')
 el(box,'h2',names([...f.monsters,...f.spells]))
 if(line.hand){
   el(box,'p','Ręka '+line.opening.length+' kart • '+handGainText(line.hand.gain,line.hand.base,nm)+' • metoda '+line.hand.method+', '+line.hand.budget+' przebiegów',line.hand.gain?.interactions>0?'ok':'')
   el(box,'p','Cała ręka jest otwarciem: wszystkie karty są prawdziwe. Porównanie z najlepszą znaną linią solo albo pary z tej ręki, której pole liczymy z pozostałymi kartami w ręce.','muted')
 }
 if(line.opening.length===2){
   const diff=line.comparison
   if(diff?.kind==='candidate')el(box,'p','Możliwa synergia. Żadna z kart startowych nie pozostała w ręce. Nawet po połączeniu wyników obu prób solo nie znaleziono całego pola.','ok')
   else if(diff?.kind==='combined')el(box,'p','Suma pól. Obie karty zniknęły z ręki. Zawartość tego pola mieści się w połączonych wynikach solo. To porównanie zasobów, bez założenia, że obie sekwencje da się wykonać w jednej turze.')
   else if(diff?.kind==='solo')el(box,'p','Takie pole lub pole z dodatkowymi kartami znaleziono też solo • '+names(diff.solo))
   else if(diff?.kind==='hand')el(box,'p','Co najmniej jedna karta o nazwie startera jest w ręce końcowej. Udział obu kopii pozostaje niepewny.')
   else if(diff?.kind==='partial')el(box,'p','Niepełne porównanie. W próbach solo wystąpiły ostrzeżenia.','err')
   else el(box,'p','Uruchom nową analizę par w sekcji Zarządzaj, aby porównać je z próbami solo.')
   if(diff)el(box,'p','Porównanie uwzględnia kopie i zakrycie kart. Budżet solo • '+deck.budget+' przebiegów'+(deck===base?' na metodę oraz dodatkowe linie z biblioteki':deck.dual?' na metodę':'')+'. Nie dowodzi konieczności obu kart.','muted')
 }
 el(box,'h3','Potencjalne interakcje')
 let any=false
 for(const [id,pos] of [...f.m,...f.s].filter(Boolean)){
   const tags=hints(deck.cards[id])
   if(!tags.length)continue
   any=true
   const row=el(box,'div',null,'flex hint')
   button(row,nm(id),()=>cardInfo(id),'plain')
   if(pos&10)el(row,'span','zakryta','muted')
   for(const t of tags)el(row,'span',t,'chip')
 }
 if(!any)el(box,'p','Brak rozpoznanych słów kluczowych na polu.')
 el(box,'p','Wskazówki z angielskiego tekstu. Kliknij nazwę, aby sprawdzić warunki, koszty i ograniczenia efektu.','muted')
 if(line.picks&&fieldKeys(f).length){
   button(box,'Sprawdź obronę pola',runDefense)
   el(box,'p','Silnik sprawdzi odpowiedzi na Raigeki oraz Harpie’s Feather Duster w turze przeciwnika.','muted')
   if(defenseReports.has(line))showDefense(box,defenseReports.get(line))
 }
 const panel=el(v,'section',null,'box inspect')
 el(panel,'span','SYMULACJA · PRZECIWNIK','tag')
 el(panel,'h2','Test handtrapu')
 el(panel,'p','Sprawdź, czy po jednej odpowiedzi przeciwnika uda się odtworzyć wszystkie karty pola. Dodatkowe karty są dozwolone. Test obejmuje wybraną linię i maksymalnie dwie inne drogi do tego samego pola.')
 if(!line.picks){el(panel,'p','Starszy zapis. Uruchom analizę talii ponownie.');return}
 if(!fieldKeys(f).length){el(panel,'p','Wybierz linię z kartami na polu.');return}
 const bar=el(panel,'div',null,'flex')
 const menu=select(bar,base.traps.map(id=>[id,base.cards[id].name]),'Handtrap')
 menu.value=String(lastTrap)
 const results=el(panel,'div')
 const render=()=>{
   results.replaceChildren()
   const report=reports.get(line)?.get(lastTrap)
   if(report)showReport(results,report)
 }
 menu.onchange=()=>{lastTrap=+menu.value;render()}
 button(bar,'Przetestuj',()=>runTrap(+menu.value),'primary')
 el(panel,'p','Do 24 przebiegów wyszukiwania wariantów. Dla każdej drogi do 16 okien i 4 prób na cel. Wyniki testu pozostają w tej sesji.','muted')
 render()
}
function runDefense(){
 const source=line
 modal('Obrona pola')
 const status=el(c,'p','Symulacja dwóch niezależnych tur przeciwnika…')
 const track=progressTrack(c,'Postęp obrony pola')
 button(c,'Przerwij',close)
 session(deck,w=>w.postMessage({type:'defense',line:source}),(w,m,group)=>{
   if(m.type==='progress'){
     track.report(m)
     status.textContent=m.stage==='control'?'Próby kontrolne bez odpowiedzi…':'Sprawdzanie odpowiedzi na Raigeki i Harpie’s Feather Duster…'
   }
   if(m.type!=='defense')return
   group.terminate()
   defenseReports.set(source,m.rows)
   close();content()
 })
}
function showDefense(box,rows){
 const field=b=>names([...b.monsters,...b.spells])
 for(const row of rows){
   const pane=el(box,'div',null,'probe')
   el(pane,'h3',row.spell===12580477?'Raigeki':'Harpie’s Feather Duster')
   if(row.issue){el(pane,'p','Brak rozstrzygnięcia • '+row.issue,'err');continue}
   if(row.unavailable){el(pane,'p','Silnik nie zaoferował aktywacji zaklęcia.');continue}
   el(pane,'p','Pole po pasie • '+field(row.control))
   if(!row.responses.length)el(pane,'p','Silnik nie zaoferował bezpośredniej odpowiedzi.')
   for(const a of row.responses){
     const result=a.issue?'Błąd próby • '+a.issue:a.negated?'Negacja aktywacji':a.disabled?'Negacja efektu':'Brak potwierdzonej negacji'
     el(pane,'div',nm(a.code)+' · '+result,'action '+(a.negated||a.disabled?'ok':''))
     if(a.after)el(pane,'p','Pole po reakcji • '+field(a.after),'muted')
   }
   if(row.truncated)el(pane,'p','Pokazano pierwszych 12 odpowiedzi.')
 }
 el(box,'p','Każda odpowiedź jest testowana osobno, z uproszczonym wyborem kosztów i celów. Brak negacji może oznaczać inny efekt ochronny.','muted')
}
function runTrap(trap){
 const source=line
 modal('Test • '+base.cards[trap].name)
 const status=el(c,'p','Sprawdzanie linii i wyszukiwanie wariantów…')
 const track=progressTrack(c,'Postęp testu handtrapu')
 button(c,'Przerwij',close)
 session(deck,w=>w.postMessage({type:'probe',line:source,trap}),(w,m,group)=>{
   if(m.type==='progress'){
     track.report(m)
     const d=m.detail
     if(d)status.textContent='Wariant '+(d.index+1)+' / '+d.routes+' · okno '+d.number+' / '+Math.min(16,d.windows)
   }
   if(m.type!=='report')return
   group.terminate()
   if(!reports.has(source))reports.set(source,new Map())
   reports.get(source).set(trap,m.report)
   close();content()
 })
}
function showReport(parent,report){
 el(parent,'p','Przebiegi wyszukiwania • '+report.runs+' · porównane drogi • '+report.rows.length)
 for(const msg of report.warnings)el(parent,'p',msg,'err')
 const selected=line
 for(const [i,row] of report.rows.entries()){
   const route=row.line||selected
   const box=el(parent,'div',null,'probe')
   const hits=row.tests.filter(t=>t.outcome!=='miss').length
   const title=(i?'Wariant '+(i+1):'Wybrana linia')+' · '+(route.frames.length-1)+' etapów'
   el(box,'h3',title)
   const counts=row.tests.length?'Osiągnięte pole • '+hits+' / '+row.tests.length+' prób z różnymi oknami lub celami':row.issues.length?'Brak rozstrzygnięcia':'Brak okna aktywacji na tej drodze'
   el(box,'p',counts,hits&&hits===row.tests.length&&!row.issues.length?'ok':'')
   for(const msg of row.issues)el(box,'p',msg,'err')
   if(i){
     button(box,'Odtwórz wariant',()=>playRoute(route))
   }
   for(const t of row.tests){
     const d=el(box,'details')
     const outcome={direct:'Cel osiągnięty',adapted:'Cel po zmianie',miss:'Brak wyniku'}[t.outcome]
     const desc='#'+t.number+' · '+t.when+(t.target?' → '+nm(t.target.id)+' ['+t.target.slot+']':'')
     el(d,'summary',desc+' · '+outcome+(t.draws?' · dobrania rywala '+t.draws:''),t.outcome==='miss'?'err':'')
     el(d,'p',t.moves.length?'Decyzje gracza po odpowiedzi':'Brak dalszych zapisanych ruchów.')
     t.moves.forEach((m,j)=>stepRow(d,m,t.notes?.[j]))
   }
 }
 el(parent,'p','Każda próba dotyczy jednej aktywacji. Brak wyniku oznacza, że w limicie nie odnaleziono celu. Liczba prób zależy od liczby okien i możliwych celów. Nie jest to prawdopodobieństwo wygranej.','muted')
}
function content(){
 const training=tab===TRAIN_TAB,playing=training&&!!trainGame?.state
 document.body.classList.toggle('watching',tab==='Odtwarzacz')
 document.body.classList.toggle('training',training)
 document.body.classList.toggle('playing',playing)
 $('leaveTable').hidden=!playing
 $('duelArt').hidden=!training
 if(training)$('duelArt').textContent=window.tcgToken?'Pobierz grafiki kart':'Grafiki kart'
 motionBegin()
 clearTimeout(jobPoll)
 v.replaceChildren()
 // Silnik trybu ręcznego działa tylko przy otwartej zakładce; ręka i wybory zostają do powrotu.
 // Trening z AI liczy w tym samym workerze; wyjście z obu zakładek go zamyka i kończy rozpoczętą turę.
 if(tab!==TRAIN_TAB)trainLeave()
 if(tab!==OWN_TAB&&tab!==TRAIN_TAB){ownStop();trainReset()}
 if(tab===OWN_TAB){ownView();return}
 if(tab===TRAIN_TAB){trainView();return}
 if(tab===ED_TAB){editorView();return}
 if(tab==='Kolejka'){desktopHome();return}
 if(tab==='Test talii'){laboratory();return}
 if(tab==='Nauka'){learning();return}
 if(tab==='Endboardy'){endboardsView();return}
 if(!line){el(v,'p','Nie znaleziono pasującej linii. Zobacz szczegóły w sekcji Zarządzaj.');return}
 if(tab==='Drzewo')tree()
 else if(tab==='Strategia')strategy()
 else if(tab==='Próby')pressureView()
 else if(tab==='Analiza')analysis()
 else if(tab==='Trening')practice()
 else if(tab==='Quiz Toon')interception()
 else player()
}
async function archive(){
 const iframe=$('previous')
 if(iframe.hasAttribute('srcdoc'))return
 try{
  const bytes=Uint8Array.from(atob($('report').textContent),s=>s.charCodeAt(0))
  iframe.srcdoc=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text()
 }catch{toast('Do otwarcia raportu potrzebna jest nowsza przeglądarka.')}
}
function studioView(label){
 if(tab===ED_TAB&&label!==ED_TAB&&!editorLeave())return
 stop();tab=label;quiz=null
 if(tab==='Quiz Toon'){
  if(deck!==base){deck=base;decks();toast('Trening handtrapów korzysta z przykładowej talii Toon Tri-Brigade.')}
  filter='Wszystkie';$('query').value=''
  if(!line?.probes)line=base.lines[0]
 }
 if(tab==='Trening'||tab==='Quiz Toon')frame=0
 studioPanel(false)
 draw()
}
function studioPanel(open){
 $('layout').classList.toggle('showLibrary',open)
 $('studioLibrary')?.setAttribute('aria-expanded',String(open))
}
function studioNav(){
 const nav=$('tabs')
 nav.replaceChildren()
 nav.setAttribute('aria-label','Widoki Studio')
 const primary=['Odtwarzacz','Trening',OWN_TAB,TRAIN_TAB,ED_TAB]
 const groups=[['Linia combo',['Drzewo','Strategia','Próby','Analiza']],['Talia',['Endboardy','Nauka','Test talii']],['Pozostałe',['Quiz Toon',...(window.tcgToken?['Kolejka']:[]),'Raport 0.5']]]
 const title=label=>label==='Trening'?'Ćwicz combo':label
 for(const label of primary){
  const b=button(nav,title(label),()=>studioView(label),tab===label?'on':'')
  if(label===tab)b.setAttribute('aria-current','page')
 }
 for(const mobile of [false,true]){
  const menu=el(nav,'select',null,mobile?'allViews':'otherViews')
  menu.setAttribute('aria-label',mobile?'Widok Studio':'Więcej widoków')
  if(!mobile){const more=el(menu,'option','Więcej');more.value='';more.disabled=true}
  for(const [name,labels] of mobile?[['Studio',primary],...groups]:groups){
   const g=el(menu,'optgroup');g.label=name
   for(const label of labels)el(g,'option',title(label)).value=label
  }
  menu.value=!mobile&&primary.includes(tab)?'':tab
  menu.classList.toggle('on',!!menu.value)
  menu.onchange=()=>{
   const value=menu.value
   menu.value=!mobile&&primary.includes(tab)?'':tab
   studioView(value)
  }
 }
 const toggle=button(nav,'Talia i linie',()=>studioPanel(!$('layout').classList.contains('showLibrary')),'libraryToggle')
 toggle.id='studioLibrary'
 toggle.setAttribute('aria-controls','studioSidebar')
 toggle.setAttribute('aria-expanded',String($('layout').classList.contains('showLibrary')))
 toggle.hidden=[TRAIN_TAB,ED_TAB,'Raport 0.5'].includes(tab)
}
function draw(){
 const old=tab==='Raport 0.5'
 if(old)document.body.classList.remove('training','playing')
 $('duelArt').hidden=tab!==TRAIN_TAB
 $('leaveTable').hidden=tab!==TRAIN_TAB||!trainGame?.state
 $('layout').hidden=old;$('previous').hidden=!old
 studioNav()
 artButton()
 if(old){archive();return}
 const extraOpen=ownOpenings(deck).length
 $('deckinfo').textContent=deck.deck.main.length+' Main   ·   '+deck.deck.extra.length+' Extra   ·   '+(deck.coverage.length+extraOpen)+' otwarć'+(extraOpen?' (w tym '+extraOpen+' z własnych combo)':'')+(edMarkText(deck)?'   ·   '+edMarkText(deck):'')
 $('filters').replaceChildren()
 for(const type of ['Wszystkie','Solo','Pary',...(deck.lines.some(l=>l.opening.length>=3)?['Ręce 3–5']:[]),...(tab!=='Quiz Toon'&&deck.references&&deck.scope!=='solo'?['Synergia','Suma']:[]),...(tab!=='Quiz Toon'&&deck===base?['Nowe']:[]),...(tab!=='Quiz Toon'&&deck.lines.some(isOwn)?['Solver','Własne']:[]),...(tab!=='Quiz Toon'&&deck.lines.some(l=>l.source?.sync==='mcp')?['Z MCP']:[]),'★']){
  button($('filters'),type,()=>{filter=type;draw()},filter===type?'on':'').title=({ '★':'Ulubione',Nowe:'Linie dodane w wersji 0.8','Własne':'Własne combo: linie wprowadzone ręcznie, zaimportowane, warianty i drogi do celu','Z MCP':'Linie z magazynu combo dodane przez MCP (np. ChatGPT), sprawdzone w silniku na tej talii',Solver:'Tylko linie znalezione przez solver',Synergia:'Pole wykracza poza sumę znalezionych pól solo',Suma:'Pole mieści się w sumie dwóch pól solo','Ręce 3–5':'Linie dla całej ręki 3–6 kart (szukanie dla ręki, najlepsze trójki, linie ręczne)' })[type]||type
 }
 if(endFilter)button($('filters'),'Pole • '+(endFilter.label.length>34?endFilter.label.slice(0,33)+'…':endFilter.label)+'  ✕',endClear,'on endchip').title='Linie do wybranego endboardu'+(endFilter.opening?' z tego otwarcia':'')+'. Kliknij, aby wyłączyć filtr.'
 showList()
 const head=$('summary');head.replaceChildren()
 if(tab==='Kolejka'){
   el(head,'div','DESKTOP · '+deck.title,'tag')
   el(head,'h1','Kolejka')
 }else if(tab==='Test talii'){
   el(head,'div',deck.format+'   /   '+deck.title,'tag')
   el(head,'h1','Test talii')
 }else if(tab==='Nauka'){
   el(head,'div',deck.format+'   /   '+deck.title,'tag')
   el(head,'h1','Nauka talii')
 }else if(tab==='Endboardy'){
   el(head,'div',deck.format+'   /   '+deck.title,'tag')
   el(head,'h1','Endboardy talii')
 }else if(tab===OWN_TAB){
   el(head,'div',deck.format+'   /   '+deck.title,'tag')
   el(head,'h1','Własne combo')
 }else if(tab===TRAIN_TAB){
   el(head,'div',deck.format+'   /   '+deck.title+'   /   WERSJA WSTĘPNA','tag')
   el(head,'h1','Trening z AI')
 }else if(tab===ED_TAB){
   editorHead(head)
 }else if(line){
   frame=Math.min(frame,line.frames.length-1)
   el(head,'div',deck.format+'   /   '+deck.title+'   /   '+(line.opening.length===1?'SOLO':line.opening.length===2?'PARA':'RĘKA '+line.opening.length+' KART'),'tag')
   const row=el(head,'div',null,'row')
   el(row,'h1',names(line.opening))
   button(row,fav(line)?'★':'☆',favorite).title='Dodaj lub usuń z ulubionych'
   el(head,'p','Cel • '+goal(line)+(isRivalLine(line)?' (pole po turze rywala)   ·   Tura rywala: '+rivalScenario(line.rival)+'   ·   usunięte karty rywala: '+(line.removed||0)+', na jego polu: '+line.theirs+', własne karty (pole + ręka): '+line.kept+'   ·   LP '+line.lps.join(' / '):isEndLine(line)?' (pole po End Phase)':'')+(isBattleLine(line)?'   ·   Jako drugi, pole rywala: '+battleScenario(line.battle)+(isWinLine(line)?'   ·   OTK: LP rywala '+line.frames[0].lp+' → 0, obrażenia '+line.damage:'   ·   Obrażenia rywala: '+(line.damage||0)+' (LP '+line.frames[0].lp+' → '+line.lp+')'):isWinLine(line)?'   ·   FTK: LP rywala '+line.frames[0].lp+' → 0, obrażenia '+line.damage:line.damage>0?'   ·   Obrażenia rywala: '+line.damage+' (LP '+line.frames[0].lp+' → '+line.lp+')':'')+(line.draws?.length?'   ·   Dobrania w linii: '+names(line.draws):''))
   // Pochodzenie linii ręcznej lub wariantu oraz akcje, które zaczynają od zapisanych decyzji.
   if(line.source||line.picks){
     const details=el(head,'details',null,'lineDetails')
     el(details,'summary','Źródło i narzędzia linii')
     const origin=el(details,'div',null,'flex lineorigin')
     if(line.source)el(origin,'span','Pochodzenie • '+lineOrigin(line),'chip')
     const from=line.source?.kind==='variant'&&deck.lines.find(l=>l.key===line.source.from)
     if(from)button(origin,'Linia źródłowa',()=>openLine(from),'plain')
     // Linia OTK jako drugi i linia przez turę rywala: warianty i eksport liczą od tury 1, więc tych linii nie obsługują.
     if(line.picks&&typeof Worker==='function'&&!isBattleLine(line)&&!isRivalLine(line)){
       button(origin,'Szukaj wariantów wokół tej linii',()=>runVariants(line),'plain').title='Metoda 1.3 zaczyna od decyzji tej linii i szuka lepszych zakończeń oraz krótszych dróg do tego samego pola'
       button(origin,'Eksport linii JSON',()=>ownExport(line),'plain')
     }
   }
 }
 content()
}
function download(file,text){
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}))
 a.download=file;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
function ydk(d){return ['#main',...d.main,'#extra',...d.extra,'!side',...d.side].join('\n')+'\n'}
function manage(){
 modal('Biblioteka talii')
 el(c,'p',deck.title+' · '+deck.lines.length+' linii z '+deck.coverage.length+' otwarć')
 if(deck.staleLines?.length)el(c,'p','Linie nieaktualne po zmianie talii • '+deck.staleLines.length+'. Używają kart, których w talii już nie ma; nie biorą udziału w szukaniu, rankingu ani w bibliotece AI i wrócą, gdy karty wrócą (Edytor talii).','muted')
 const actions=el(c,'div',null,'flex')
 button(actions,'Eksport YDK',()=>download(deck.title+'.ydk',ydk(deck.deck)))
 button(actions,'Analizuj ponownie',()=>begin(ydk(deck.deck),deck.title,deck))
 button(actions,deck.preset||deck===base?'Edytuj kopię':'Edytuj talię',()=>editorOpen(deck)).title=deck.preset||deck===base?'Talia wbudowana otwiera się w edytorze jako kopia; oryginał się nie zmienia':'Otwiera tę talię w edytorze talii'
 button(actions,'Nowa talia',()=>editorOpen(null))
 button(actions,'Przetłumacz talię',()=>trDialog(deck.title,deck.deck)).title='Tłumaczy teksty kart tej talii przez lokalną Ollamę (w tle aplikacji z kolejką)'
 const preset=presetFor(deck)
 if(preset)button(actions,'Przywróć wbudowane linie',()=>presetOpen(preset.id)).title='Dokłada brakujące linie solvera i własne combo talii wbudowanej „'+preset.name+'”. Niczego nie usuwa.'
 if(deck!==base)button(actions,'Usuń z biblioteki',()=>{
   if(!confirm('Usunąć tę analizę z pamięci przeglądarki?'))return
   if(db)db.transaction('decks','readwrite').objectStore('decks').delete(deck.id)
   library.delete(deck.id);close();chooseDeck(base)
 })
 for(const [key,ids] of Object.entries(deck.deck)){
   const d=el(c,'details')
   el(d,'summary',key.toUpperCase()+' · '+ids.length)
   for(const id of new Set(ids))el(d,'p',ids.filter(i=>i===id).length+' × '+nm(id))
 }
 const t=el(c,'details')
 el(t,'summary','Otwarcia i ostrzeżenia')
 for(const r of [...deck.coverage,...(deck.scope==='pairs'?deck.references||[]:[])]){
   const lines=deck.lines.filter(l=>l.opening.join()===r.opening.join()).length
   el(t,'p',names(r.opening)+' • '+(deck.scope==='pairs'&&r.fields?'porównanie solo':lines+' linii')+(r.issues?.length?' • '+r.issues.join(', '):''),r.issues?.length?'err':'')
 }
 // Otwarcia dane tylko przez własne combo (ręka spoza analizy solvera): pełnoprawne otwarcia talii.
 for(const o of ownOpenings(deck))el(t,'p',names(o)+' • '+deck.lines.filter(l=>l.opening.join()===o.join()).length+' linii · Własne')
 if(window.tcgToken){
   el(c,'h3','Obrazki kart')
   button(c,'Pobierz obrazki talii…',artDialog)
 }
 artImport(c)
}
$('manage').onclick=manage
$('editDeck').onclick=()=>editorOpen(deck)
$('art').onclick=artDialog
$('duelArt').onclick=()=>trainArt()
$('leaveTable').onclick=()=>trainExit(true)
$('about').onclick=()=>{
 modal('Duel Atelier • 1.8.0')
 el(c,'p','Obliczenia są lokalne. Jedyny wyjątek to pobieranie obrazków kart z YGOPRODeck w aplikacji z kolejką, uruchamiane wyłącznie przyciskiem „Pobierz obrazki talii” lub „Pobierz obrazek tej karty”. Pliki trafiają do folderu danych na tym komputerze. Aplikacja nie zawiera ilustracji kart.')
 el(c,'p','Kolorowanie tekstu kart (PSCT) to nieoficjalna, heurystyczna pomoc w czytaniu, nie orzeczenie rulingowe.')
 el(c,'p','Lokalny analizator talii TCG. Dane Project Ignis 2026.10 oraz korekty kart z listy Nathana Oh. Gra jako pierwszy, ręka minimalna, stałe ziarno, przeciwnik pasuje. Nie wszystkie decyzje są obsługiwane. Brak wyniku przy limicie nie wyklucza combo.')
 el(c,'p','Pola pokazujemy w Main Phase 1. Wybór stref i pozycji jest ograniczony. Punkty za zasoby i wynik linii w zakładce Nauka są heurystyką, nie miarą szans na wygraną. Odtworzenie w silniku nie rozstrzyga wszystkich rulingów turniejowych.')
 for(const url of ['https://github.com/n1xx1/ocgcore-wasm','https://github.com/edo9300/ygopro-core','https://github.com/ProjectIgnis/CardScripts','https://github.com/ProjectIgnis/BabelCDB','https://github.com/ProjectIgnis/LFLists']){
   const a=el(el(c,'p'),'a',url);a.href=url;a.target='_blank';a.rel='noopener'
 }
 const d=el(c,'details');el(d,'summary','Licencje MIT i AGPLv3')
 d.append($('licence').content.cloneNode(true))
}
function importBox(){
 modal('Importuj talię')
 el(c,'p','Obliczenia odbywają się na tym urządzeniu. Plik YDK musi zawierać 40–60 kart w Main Decku.')
 const zone=button(c,'Przeciągnij plik .ydk lub wybierz go z dysku',()=>input.click(),'drop')
 const input=el(c,'input');input.type='file';input.accept='.ydk';input.hidden=true
 input.onchange=()=>readFile(input.files[0])
 zone.ondragover=e=>e.preventDefault()
 zone.ondrop=e=>{e.preventDefault();e.stopPropagation();readFile(e.dataTransfer.files[0])}
 button(c,'Przetestuj import na przykładowej talii',()=>begin($('sample').textContent,'Utopia • demo'))
 button(c,'Nowa talia w edytorze',()=>editorOpen(null))
 presetTiles(c)
}
$('presetsBtn').onclick=presetBox
async function readFile(file){
 if(!file)return
 if(!/\.ydk$/i.test(file.name)||file.size>65536){modal('Nieprawidłowy plik');el(c,'p','Wybierz plik .ydk do 64 KB.');return}
 try{begin(await file.text(),file.name.replace(/\.ydk$/i,''))}catch(e){modal('Nie można odczytać pliku');el(c,'p',e.message)}
}
$('import').onclick=importBox
window.addEventListener('dragover',e=>e.preventDefault())
window.addEventListener('drop',e=>{e.preventDefault();if(!worker)readFile(e.dataTransfer.files[0])})
// Silnik startuje jako zwykły (klasyczny) worker: Chromium nie uruchamia workera-modułu z adresu blob: na stronie otwartej z pliku (file://).
// Pakiet ma await na najwyższym poziomie (start WASM), więc owijamy go w funkcję async; błąd startu wraca jako zdarzenie error workera.
const ENGINE_WRAP=['(async function(){"use strict";\n','\n}).call(undefined).catch(e=>setTimeout(()=>{throw e}))']
const engineUrl=()=>URL.createObjectURL(new Blob([ENGINE_WRAP[0],Uint8Array.from(atob($('bundle').textContent),s=>s.charCodeAt(0)),ENGINE_WRAP[1]],{type:'text/javascript'}))
// source: tekst YDK albo pozycja biblioteki. from: pozycja, której zasady obowiązują (edEngine: lenient dla talii z edytora
// z własnym formatem albo nielegalnej, tryb pojedynku Genesys); domyślnie sama pozycja source, przy tekście bez nich (TCG).
function session(source,onparsed,ondata,from=typeof source==='string'?null:source){
  const text=typeof source==='string'?source:ydk(source.deck),rules=edEngine(from)
  worker?.terminate()
  const pool=new Set()
  let url
  const group={terminate(){
    for(const w of pool)w.terminate()
    pool.clear()
    if(url)URL.revokeObjectURL(url)
    if(worker===group)worker=null
  }}
  worker=group
  const fail=msg=>{
    group.terminate()
    c.replaceChildren();el(c,'p',msg,'err')
    button(c,'Zamknij',close)
  }
  function spawn(){
    try{
      if(!url)url=engineUrl()
      const w=new Worker(url)
      pool.add(w)
      w.onerror=e=>{if(worker===group)fail('Błąd silnika. Spróbuj zmniejszyć liczbę wątków. '+(e.message||''))}
      w.onmessage=({data:m})=>{
        if(worker!==group||!$('modal').open)return
        try{
          if(m.type==='error')return fail(m.message)
          if(m.type==='loaded')return w.postMessage({type:'init',payload:$('payload').textContent})
          if(m.type==='ready')return w.postMessage({type:'parse',ydk:text,...rules})
          if(m.type==='parsed')return onparsed(w,m,spawn)
          ondata(w,m,group)
        }catch(e){fail(e.message)}
      }
    }catch(e){fail(e.message)}
  }
  spawn()
}
// from: pozycja biblioteki, z której jest lista (format i oznaczenie talii nielegalnej przechodzą na wynik).
function begin(text,title,from){
 modal('Analiza talii')
 el(c,'p','Wczytywanie silnika i bazy kart…')
 let result,next=0,total=0,done=0,started,track,solo
 // seekers: drugi etap (hand-data.js: seekerPlan), po komplecie otwarć: linie starterów złożone z kartami, które je wyszukują.
 let seekers=[],jobs=null,seek=0,left=0
 const batch=[],idle=[],made=[]
 function assign(w){
   if(next>=total){
     if(!jobs)idle.push(w)
     else if(seek<jobs.length){
       track.assign(total+seek,'seeker')
       w.postMessage({type:'seeker',index:seek,target:result.target,simulate:result.simulate,...jobs[seek++]})
     }
     return
   }
   track.assign(next,next<solo?'solo':'pair')
   w.postMessage({type:'job',index:next++,scope:result.scope,budget:result.budget,target:result.target,dual:result.dual,deep:result.deep,end:result.end===true,...(result.burn?{burn:true}:{}),...(result.battle?{battle:result.battle}:{}),...(result.rival?{rival:result.rival}:{}),simulate:result.simulate})
 }
 session(text,(w,m,spawn)=>{
   if(result)return assign(w)
   c.replaceChildren();el(c,'label','Nazwa w bibliotece')
   const titleBox=el(c,'input');titleBox.value=title;titleBox.maxLength=80
   el(c,'p',m.deck.main.length+' Main · '+m.deck.extra.length+' Extra · '+m.deck.side.length+' Side')
   if(edMarkText(from))el(c,'p',edMarkText(from)+' · problemy: '+from.illegal.count+'. Solver liczy linie mimo to; oznaczenie zostaje przy wyniku.','err')
   button(c,'Przejdź od razu do testu 5 kart',()=>{
     worker.terminate()
     const entry={id:Date.now().toString(36),title:titleBox.value.trim()||title,deck:m.deck,cards:m.cards,format:m.format,...edMark(from),coverage:[],lines:[],scope:'hands'}
     saveDeck(entry);chooseDeck(entry);setupStudy()
   })
   if(window.tcgToken)button(c,'Otwórz w kolejce zadań',()=>{
     worker.terminate()
     const entry={id:Date.now().toString(36),title:titleBox.value.trim()||title,deck:m.deck,cards:m.cards,format:m.format,...edMark(from),coverage:[],lines:[],scope:'hands'}
     close();saveDeck(entry);chooseDeck(entry);tab='Kolejka';draw()
   })
   el(c,'p','Poniżej możesz zamiast tego wyszukać linie z jednej lub dwóch kart.')
   el(c,'label','Otwarcia')
   const scope=select(c,[['all','Solo i pary • '+m.total],['solo','Tylko solo • '+m.solo],['pairs','Tylko pary • '+(m.total-m.solo)+' i porównanie z solo']],'Zakres')
   el(c,'label','Budżet na otwarcie')
   const budget=select(c,[[2,'Szybki • 2 przebiegi'],[6,'Standard • 6 przebiegów'],[12,'Dokładny • 12 przebiegów'],[24,'Rozszerzony • 24 przebiegi']],'Budżet')
   budget.value='6'
   el(c,'label','Wyszukiwanie')
   const mode=select(c,[['new','0.8 • wznawianie gałęzi'],['both','0.8 + 0.7 • oddzielny budżet na każdą metodę'],['deep','1.3 • pogłębianie, 8 rozgrywek na przebieg, kilka razy dłużej'],['end','1.3 • do końca tury, jak 1.3 i dalej przez End Phase (pole na początku tury rywala)'],['burn','1.3 • FTK / obrażenia, ocena po obrażeniach zadanych rywalowi w turze 1 (zwycięstwo najwyżej)'],['battle','1.3 • OTK jako drugi, tura 2 z Battle Phase przeciw wybranemu polu rywala (zwycięstwo najwyżej)'],['rival','1.3 • przez turę rywala, tura 1 do końca, potem tura rywala według scenariusza (ocena po turze rywala)']],'Metoda')
   el(c,'label','Pole rywala (OTK jako drugi)')
   // Rywal ma turę 1 bez zagrań i bez efektów; gracz gra turę 2 bez dobrania (ręka = otwarcie) przez Main Phase 1 i Battle Phase.
   const field=select(c,[['empty','Puste pole • czysty sufit obrażeń'],['one','1 potwór • 2500 ATK w ataku'],['two','2 potwory • 2500 ATK w ataku + 2000 DEF w obronie']],'Pole rywala')
   el(c,'label','Tura rywala (przez turę rywala)')
   // Rywal bez efektów i handtrapów gra stały skrypt; gracz odpowiada w jego turze, linia kończy się na początku tury 3.
   const turn=select(c,[['special','Ancient Rules → Special Summon 2500, Normal Summon 2000, atak'],['summon','Normal Summon 2000, atak']],'Tura rywala')
   el(c,'label','Zasoby w następnej turze')
   const future=select(c,[['later','Na żądanie w zakładce Strategia'],['now','Oblicz od razu dla wszystkich wyników']],'Symulacja tury 3')
   el(c,'label','Filtr wyników')
   const ids=[...new Set([...m.deck.extra,...m.deck.main])]
   const target=select(c,[[0,'Dowolny układ pola'],...ids.map(id=>[id,m.cards[id].name])],'Wymagana karta na polu')
   const limit=Math.min(8,navigator.hardwareConcurrency||2)
   const auto=Math.min(4,Math.max(1,limit-1))
   el(c,'label','Wątki obliczeniowe')
   const threads=select(c,Array.from({length:limit},(_,i)=>[i+1,String(i+1)+(i+1===auto?' • zalecane':'')]),'Liczba wątków')
   threads.value=String(auto)
   el(c,'p','Każdy wątek ładuje własną kopię silnika i danych. Do trzech pól na otwarcie z rankingu i do dwóch dodatkowych z najcięższym przywołaniem (na przykład potwór rytualny albo z Extra Decku), jeśli ranking ich nie pokazał. Filtr uwzględnia karty zakryte. W trybie par sprawdzamy też solo jako punkt odniesienia. Zamknięcie okna przerywa obliczenia.')
   button(c,'Analizuj talię',()=>{
     result={id:Date.now().toString(36),title:titleBox.value.trim()||title,deck:m.deck,cards:m.cards,format:m.format,...edMark(from),coverage:[],lines:[],budget:+budget.value,scope:scope.value,target:+target.value,threads:+threads.value,dual:mode.value==='both',deep:mode.value==='deep'||mode.value==='end'||mode.value==='burn'||mode.value==='battle'||mode.value==='rival',...(mode.value==='end'?{end:true}:mode.value==='burn'?{burn:true}:mode.value==='battle'?{battle:field.value}:mode.value==='rival'?{rival:turn.value}:{}),simulate:future.value==='now'}
     total=result.scope==='solo'?m.solo:m.total
     solo=m.solo
     seekers=seekerScan(result)?seekerCards(m.deck.main,id=>m.cards[id]?.text):[]
     started=performance.now()
     c.replaceChildren()
     el(c,'h3',result.title)
     track=progressTrack(c,'Postęp analizy otwarć',{total:total+seekers.length,threads:result.threads,units:[...etaOpenings(solo,total),...(seekers.length?[etaSeekers(seekers.length,result.budget,result.deep)]:[])]})
     el(c,'p','Otwarcia: '+total+(seekers.length?' · szukacze starterów: '+seekers.length:'')+' · wątki '+result.threads+' · budżet '+result.budget,'muted')
     button(c,'Przerwij',close)
     assign(w)
     for(let i=1;i<result.threads&&worker;i++)spawn()
   },'primary')
 },(w,m,group)=>{
   if(m.type==='seekerLines'){
     if(made[m.index]||!(m.index<jobs?.length))throw Error('Nieprawidłowy indeks szukacza')
     made[m.index]=m
     track.done(total+m.index)
     if(--left)return assign(w)
   }else{
     if(m.type!=='result')return
     if(batch[m.index]||m.index>=total)throw Error('Nieprawidłowy indeks otwarcia')
     batch[m.index]=m
     track.done(m.index)
     if(++done!==total)return assign(w)
     if(seekers.length){
       jobs=seekerPlanRates(batch,seekers);left=jobs.length
       for(const x of [...idle.splice(0),w])assign(x)
       return
     }
   }
   group.terminate()
   const solos=new Map()
   for(const {coverage,lines,cards} of mergeSeekersRates(batch,made)){
     if(coverage.opening.length===1){
       solos.set(coverage.opening[0],coverage)
       if(result.scope==='pairs')continue
     }
     result.lines.push(...lines);result.coverage.push(coverage);Object.assign(result.cards,cards)
   }
   const known=composedSolos(solos,result.lines)
   for(const l of result.lines)l.comparison=comparePair(l,known)
   result.references=[...solos.values()]
   result.seconds=Math.round((performance.now()-started)/100)/10
   c.replaceChildren();el(c,'h2','Analiza ukończona')
   el(c,'p',result.lines.length+' linii · '+result.coverage.length+' otwarć · '+batch.filter(x=>x.coverage.issues.length).length+' otwarć z ostrzeżeniami.')
   el(c,'p','Pary z możliwą synergią • '+pairCount(result)+' · wątki '+result.threads+' · czas '+result.seconds+' s')
   if(result.simulate)el(c,'p','Potwierdzone symulacje tury 3 • '+result.lines.filter(l=>l.next&&!l.next.issue).length+' / '+result.lines.length)
   result=editorAdopt(result)
   saveDeck(result)
   button(c,'Otwórz wyniki',()=>{close();chooseDeck(result)},'primary')
 },from)
}
window.addEventListener('keydown',e=>{
 if($('modal').open||['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName)||tab!=='Odtwarzacz'||!line)return
 if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();navigate(frame+(e.key==='ArrowLeft'?-1:1))}
})
const studioSidebar=document.querySelector('#layout>aside')
studioSidebar.id='studioSidebar'
const deckActionsRow=el(studioSidebar,'div',null,'deckActionsRow')
$('deckinfo').parentElement.after(deckActionsRow)
deckActionsRow.append($('presetsBtn'),$('import'))
$('presetsBtn').textContent='Gotowe talie'
$('import').textContent='Importuj YDK'
if(location.hash==='#trening')tab=TRAIN_TAB
decks();draw()
imgdirRestore()
window.addEventListener('focus',imgdirRestore)
if(window.tcgToken)artRefresh().then(r=>{if(r)draw()})
