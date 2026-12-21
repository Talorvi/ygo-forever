// Nowy wygląd karty (podgląd za przełącznikiem w panelu karty): ramka z modułu „Atelier kart” (card-atelier.js, SVG 63 × 88 mm) w stałym
// układzie AT_BOX (pasek nazwy, ilustracja, pole tekstu i stopka w tym samym miejscu i rozmiarze dla każdego rodzaju karty) w warstwach:
// tło ramki, ilustracja (HTML, te same obrazki co arena, object-fit: cover), ramka z paskiem nazwy, atrybutem, gwiazdkami i polem tekstu,
// a na papierze pola tekst efektu z PSCT aplikacji (HTML). Tekst nigdy nie przewija się i nie powiększa karty: rozmiar czcionki jest
// dopasowany do pola (atFitSize, pomiar po wyrenderowaniu), a gdy spada poniżej AT_READ_PX, karta podpowiada „Stuknij, aby powiększyć”
// (ta sama karta w większej skali). Warianty pola tekstu: B karta (domyślny, jak na koncepcji: warunek pogrubiony morskim, koszt kursywą
// w kolorze rdzy, czynności pogrubione, limit na dole), A paski (każda część w osobnej linii ze znacznikiem W/K/E), C jak druk.
// Model z card-face.js; PSCT, tłumaczenie, legenda i obrazki te same co w obecnym panelu (studio-view.js, studio-translate.js,
// studio-arena.js). Panel dostaje tylko kody kart jawnych, więc zakryta karta rywala nie trafia tu wcale.
// ui-design: keep emoji-icon — znaki rodzajów efektów (↯ ⚡ ∞) są te same co w legendzie PSCT i zawsze mają słowo albo etykietę.
// ui-design: keep middot-join — „·” i „•” to dotychczasowy ton aplikacji (jak w studio-view.js).
let c2Pref=c2Prefs((()=>{try{return localStorage.getItem(C2_KEY)}catch{return null}})())
let c2ScaleMap=null,c2Uid=0
const C2_MARK_EN={condition:['C','Condition'],cost:['C','Cost'],effect:['E','Effect']}
const C2_KIND_EN={trigger:'Trigger',quick:'Quick',continuous:'Continuous',ignition:'Ignition',activate:'Activation',summon:'Summon',materials:'Materials'}
const C2_KIND_LOCAL={
 de:['Trigger','Schnell','Permanent','Zündeffekt','Aktivierung','Beschwörung','Material'],
 fr:['Déclencheur','Rapide','Continu','Ignition','Activation','Invocation','Matériels'],
 it:['Innescato','Rapido','Continuo','Ignizione','Attivazione','Evocazione','Materiali'],
 pt:['Gatilho','Rápido','Contínuo','Ignição','Ativação','Invocação','Matérias'],
 es:['Disparo','Rápido','Continuo','Ignición','Activación','Invocación','Materiales']
}
const C2_PER_EN={'na turę':'per turn','na łańcuch':'per Chain','na pojedynek':'per Duel','na Battle Phase':'per Battle Phase'}
const C2_MARK={condition:['W','Warunek'],cost:['K','Koszt'],effect:['E','Efekt']}
const C2_VARIANTS=[['B','Karta','Jak na karcie: warunek pogrubiony w kolorze morskim, koszt kursywą w kolorze rdzy, kluczowe czynności pogrubione, limit drobną linią na dole'],
 ['A','Paski W/K/E','Każda część efektu w osobnej linii z kolorowym paskiem, znacznikiem W/K/E i rodzajem efektu'],
 ['C','Jak druk','Tekst jednolity jak na wydrukowanej karcie; zostają numery efektów i linia limitu']]
function c2Save(){try{localStorage.setItem(C2_KEY,c2PrefsText(c2Pref))}catch{toast('Ustawienie wyglądu karty tylko w tej sesji')}}
// Skala Pendulum z bazy (zapis talii jej nie ma): kod → skala albo [lewa, prawa].
function c2Scale(id){
 if(!c2ScaleMap){try{c2ScaleMap=JSON.parse(document.getElementById('scales')?.textContent||'{}')}catch{c2ScaleMap={}}}
 return c2ScaleMap[id]??null
}
// Przełącznik „Nowy wygląd karty (podgląd)” i wybór wariantu pola tekstu; przerysowuje ten sam panel z tym samym stanem z silnika.
function card2Switch(parent,id,roomy,used,redraw=null){
 const note=statNote,live=statLive
 const again=focus=>{
   statNote=note;statLive=live
   try{if(redraw)redraw();else cardPanel(parent,id,roomy,used)}finally{statNote='';statLive=null}
   parent.querySelector(focus)?.focus()
 }
 const row=el(parent,'div',null,'c2switch')
 const lab=el(row,'label',null,'check')
 const box=el(lab,'input');box.type='checkbox';box.checked=c2Pref.on
 lab.append(' Nowy wygląd karty (podgląd)')
 box.onchange=()=>{c2Pref={...c2Pref,on:box.checked};c2Save();again('.c2switch input')}
 if(!c2Pref.on)return
 const group=el(row,'div',null,'c2variant')
 group.setAttribute('role','group');group.setAttribute('aria-label','Wariant pola tekstu')
 for(const [v,label,tip] of C2_VARIANTS){
   const b=button(group,label,()=>{c2Pref={...c2Pref,variant:v};c2Save();again('.c2v[aria-pressed=true]')},'c2v')
   b.setAttribute('aria-pressed',String(c2Pref.variant===v));b.title=tip
 }
}
function card2Panel(parent,id,roomy,used){
 const x=cardOf(id)
 el(parent,'span','KARTA · ID '+id,'tag')
 card2Switch(parent,id,roomy,used)
 if(statNote)el(parent,'p',statNote,'statnote')
 card2Preview(parent,id,x,used,statLive)
}
function card2Preview(parent,id,x,used,live){
 const wrap=el(parent,'div',null,'trbox c2wrap')
 wrap.c2live=live
 wrap.trRender=()=>c2Draw(wrap,id,x,used)
 wrap.trRender()
 const side=el(parent,'div',null,'c2side')
 if(window.tcgToken&&!photos.has(id)&&(!art.full.has(id)||!art.cropped.has(id)&&!art.illustrations.has(id))){
   const note=el(side,'p',art.full.has(id)?'Ilustracja to fragment pełnego obrazka karty.':art.small.has(id)?'Ilustracja z małego obrazka.':'Brak obrazka tej karty na dysku.','muted')
   button(side,art.full.has(id)?'Pobierz ilustrację':'Pobierz obrazek tej karty',e=>{e.target.disabled=true;artOne(id,note)}).title='Pobiera obrazek karty i ilustrację z YGOPRODeck na ten komputer'
 }else if(!cardImage(id,true)&&!art.illustrations.has(id)&&!dirHas(id,['art'])){
   if(tab===TRAIN_TAB)button(side,'Wczytaj grafiki z dysku',trainArt,'plain')
   else el(side,'p','Schematyczny kafelek. Grafiki wczytasz w „Obrazki kart”.','muted')
 }
 if(x)arenaControls(side,id,x)
 if(x?.text)psctLegend(parent)
}
// Karta z przełącznikiem „Oryginał / Tłumaczenie”: te same zapytania co obecny panel (tylko pokazywana karta, filtr trAllowed).
function c2Draw(wrap,id,x,used){
 wrap.replaceChildren()
 const f=c2Face(x,{scale:c2Scale(id),markers:x?x.link_marker||motionCard(id)?.link_marker||0:0})
 const tr=!!(window.tcgToken&&x?.text)
 if(tr){
   const bar=el(wrap,'div',null,'trbar')
   bar.setAttribute('role','group');bar.setAttribute('aria-label','Tekst karty')
   const labels=trToggleLabels(trPref)
   const a=button(bar,labels.original,()=>{wrap.c2orig=false;trSet(false)},'trtab'),b=button(bar,labels.translated,()=>{wrap.c2orig=false;trSet(true)},'trtab')
   a.setAttribute('aria-pressed',String(!trPref.on));b.setAttribute('aria-pressed',String(trPref.on))
   trLanguageControl(bar)
 }
 const view=c2Card(wrap,id,x,c2Language(f,'en'),used)
 view.originalFace=f;view.originalType=view.f?.type
 const after=el(wrap,'div',null,'c2after')
 if(f.hidden){el(after,'p','Brak opisu w bazie.','muted');return}
 if(!wrap.classList.contains('zoom')){
   const zoom=button(after,'Powiększ kartę',()=>c2Zoom(id,x,used,wrap.c2live,view.card),'plain c2zoombtn')
   zoom.title='Ta sama karta w większej skali'
 }
 const original=()=>c2Fill(view,x,used,null)
 if(!tr||!trPref.on){original();return}
 if(!trAsk([id],trAllowed()).length){el(after,'p','Tłumaczenie tej karty nie jest dostępne w tym widoku.','muted');original();return}
 view.text.replaceChildren();el(view.text,'p','Wczytywanie tłumaczenia…','muted')
 c2Fit(view)
 const lang=trPref.lang
 trRead(id,lang).then(item=>{
   if(!after.isConnected||!trPref.on||lang!==trPref.lang)return
   if(!item){el(after,'p','Brak tłumaczenia tej karty ('+trLangName(lang)+'). Użyj przycisku „Przetłumacz talię” w edytorze talii albo w bibliotece talii.','muted');original();return}
   c2Translated(wrap,view,x,used,item,after,lang)
 }).catch(e=>{if(wrap.isConnected){el(after,'p','Nie udało się wczytać tłumaczenia • '+e.message,'err');original()}})
}
function c2Translated(wrap,view,x,used,item,after,lang){
 const flip=label=>{
   const b=button(after,label,()=>{wrap.c2orig=!wrap.c2orig;wrap.trRender();wrap.querySelector('.c2flip')?.focus()},'plain c2flip')
   b.setAttribute('aria-pressed',String(!!wrap.c2orig))
 }
 if(item.review){
   const warn=el(after,'div',null,'trwarn');warn.setAttribute('role','note')
   el(warn,'strong','⚠ Do sprawdzenia. ')
   warn.append('Kontrola jakości wykryła: '+(item.problems||[]).map(trProblem).join('; ')+'. Porównaj z oryginałem.')
 }
 if(wrap.c2orig){
   c2Fill(view,x,used,null)
   view.src.textContent='tekst oryginalny'
   flip('Wróć do tłumaczenia')
   return
 }
 // nazwa w pasku: oryginał, chyba że tłumaczenie talii objęło nazwy (wtedy wpis ma inną nazwę niż baza)
 if(item.name&&item.name!==x.name){view.title=item.name;view.nameSr.textContent=item.name}
 const language=item.lang||lang
 view.card.lang=language
 if(view.hint&&language==='pl')view.hint.textContent='Stuknij, aby powiększyć'
 view.f=c2Language(view.originalFace,language)
 view.card.setAttribute('aria-label',view.title||view.f.name)
 view.meta.textContent=view.meta.textContent.replace(view.originalType,view.f.type)
 if(language==='pl')view.meta.textContent=view.meta.textContent.replace('Level ','Poziom ').replace('Rank ','Ranga ').replace('Scale ','Skala ').replaceAll('(original ','(oryginalnie ')
 const data=trPsctView(item)
 if(data)c2Fill(view,x,used,data)
 else{
   view.text.replaceChildren();view.lims.replaceChildren()
   for(const line of String(item.text).split('\n'))if(line.trim())el(view.text,'p',line,'c2-plain')
   c2Fit(view)
 }
 view.src.textContent=trBadge(item)
 view.src.classList.toggle('official',!!item.official)
 flip('Pokaż oryginał')
}
// Karta: warstwy SVG z card-atelier.js (rysowane w c2Fit) i HTML na nich, wszystko w prostokątach AT_BOX (studio.css).
function c2Card(wrap,id,x,f,used){
 const card=el(wrap,'article',null,'c2 v-'+c2Pref.variant+(f.hidden?' back':' c2at f-'+f.frame+(f.pend?' pend':'')))
 if(f.hidden){
   card.setAttribute('aria-label',f.label)
   el(el(card,'div',null,'c2-back'),'span',f.label)
   return {card}
 }
 card.lang='en';card.setAttribute('aria-label',f.name)
 const k=atKind(f,x.type||0)
 card.classList.toggle('has-stars',k.monster&&!k.link)
 const live=wrap.c2live?.st||null
 const base=el(card,'div',null,'c2-l')
 base.setAttribute('aria-hidden','true')
 const pic=el(card,'div',null,'c2-art')
 el(pic,'em',x.name?.split(/[\s-]/).filter(Boolean).slice(0,3).map(w=>w[0]).join('')||initials(id),'c2-mark').setAttribute('aria-hidden','true')
 arenaImage(pic,id,x)
 const top=el(card,'div',null,'c2-l top')
 top.setAttribute('aria-hidden','true')
 // Nazwa, typ i statystyki są w rysunku SVG (aria-hidden); czytnik ekranu dostaje je jako tekst.
 const nameSr=el(card,'h2',f.name,'sr')
 const stats=f.foot?[f.foot.link!=null?'LINK-'+f.foot.link:null,...[['ATK',f.foot.atk,live?.atk],['DEF',f.foot.def,live?.def]].filter(s=>s[1]!=null).map(([k2,v,now])=>
   now&&now[0]!=null&&now[1]!=null&&now[0]!==now[1]?k2+' '+now[0]+' (original '+now[1]+')':k2+' '+v)].filter(Boolean):[]
 const description=el(card,'p',[f.attr?.label,f.stat&&!f.foot?.link?f.stat.label:null,f.type,f.scale?'Scale '+f.scale.l+' / '+f.scale.r:null,...stats].filter(Boolean).join(' · '),'sr')
 // stan z silnika w górnej części ilustracji (pod gwiazdkami): NEG, liczniki, materiały, wyposażenie, zmieniony poziom; nie zmienia układu
 if(wrap.c2live?.st){
   const parts=boardStatParts(wrap.c2live.st,wrap.c2live.pos,nm).filter(p=>p.cls.startsWith('mk')||p.cls==='lv'&&p.dir!=null)
   if(parts.length){
     const row=el(card,'div',null,'c2-live')
     for(const p of parts){const s=el(row,'span',p.t,'c2-lv2'+(p.cls.includes('neg')?' neg':'')+(p.dir>0?' up':p.dir<0?' down':''));s.title=p.tip}
   }
 }
 const meta=el(card,'div',null,'c2-meta')
 let pend=null
 if(f.pend){
   const px=el(card,'div',null,'c2-px')
   pend=el(px,'div',null,'c2-ptext')
   pend.setAttribute('aria-label','Pendulum Effect')
 }
 const box=el(card,'div',null,'c2-tx')
 const text=el(box,'div',null,'c2-text')
 const lims=el(box,'div',null,'c2-limits')
 const src=el(wrap,'p',null,'c2-src')
 let hint=null
 if(!wrap.classList.contains('zoom')){
   // podpowiedź na prawym końcu linii typu (linia „[ TYP ]” zwęża się jak przy plakietkach) tylko przy drobnym tekście; całą kartę też
   // można wtedy stuknąć
   hint=button(meta,'Stuknij, aby powiększyć',()=>c2Zoom(id,x,used,wrap.c2live,card),'c2-hint')
   hint.textContent='Tap to enlarge'
   hint.hidden=true
   hint.title='Powiększ kartę'
   card.addEventListener('click',e=>{if(card.classList.contains('small')&&!e.target.closest('button'))c2Zoom(id,x,used,wrap.c2live,card)})
 }
 const view={card,meta:description,nameSr,text,pend,lims,src,hint,type:meta,base,top,f,k,live,title:null,uid:'c2a'+(++c2Uid)}
 card.c2View=view
 c2Watch?.observe(card)
 return view
}
function c2Fill(view,x,used,data){
 if(!view.text)return
 view.text.replaceChildren();view.pend?.replaceChildren();view.lims.replaceChildren()
 for(const n of view.type.querySelectorAll('.c2-speed'))n.remove()
 if(!x?.text){el(view.text,'p','Brak opisu w bazie.','muted');c2Fit(view);return}
 const pl=view.card.lang.split(/[-_]/)[0]==='pl'
 const t=c2Text(data||parsePsct(x.text||'',x.type||0),x.type||0,psctOff)
 // Spell Speed: plakietka przy linii typu w wariancie A; w pozostałych ikona rodzaju na ilustracji, a pełna nazwa w podpowiedzi karty
 if(t.speed&&!psctOff.has('quick')){
   const label='Spell Speed '+(t.speed==='counter'?3:2),tip=!pl?(t.speed==='counter'?'Only a Counter Trap can respond.':'Can be activated in response to another effect.'):t.speed==='counter'?'Odpowiedzieć może tylko inna Counter Trap.':'Można aktywować w odpowiedzi, także w turze rywala'+(t.speed==='trap'?' (po turze, w której została zakryta).':' (z ręki tylko we własnej turze).')
   if(c2Pref.variant==='A'){const s=el(view.type,'span','⚡ '+label,'c2-chip c2-speed');s.title=tip}
   else view.card.title=label+' • '+tip
 }
 if(t.legacy)el(view.text,'p',!pl?'Pre-PSCT text. Effect parts may be ambiguous.':'Tekst sprzed PSCT: bez dwukropków i średników części efektu zostają bez wyróżnienia.','c2-note')
 for(const s of t.sections){
   const pendHost=s.key==='pendulum'&&view.pend
   const host=pendHost?view.pend:view.text
   for(const item of s.items)c2Item(host,item,used,view.card.lang)
   // limit „raz na turę” jako drobna pogrubiona linia z pełnym zdaniem na dole pola (Pendulum: na dole pola Pendulum)
   for(const l of s.limits){
     const p=el(pendHost?view.pend:view.lims,'p',l.full,'c2-limit '+(l.hard?'hard':'soft'))
     p.title=!pl?l.full:(l.hard?'Twarde':'Miękkie')+' ograniczenie • '+l.text
   }
 }
 c2Fit(view)
}
function c2Item(host,item,used,lang){
 const code=lang.toLowerCase().split(/[-_]/)[0],pl=code==='pl'
 const marks=pl?C2_MARK:C2_MARK_EN
 if(item.type!=='effect'){el(host,'p',item.text,'c2-'+item.type);return}
 const node=el(host,'div',null,'c2-block'+(item.kind?' k-'+item.kind:'')+(item.id===used?' used':'')+(item.bullet?' sub':''))
 const kind=item.kind&&C2_KIND[item.kind],name=kind&&(pl?kind[1]:C2_KIND_LOCAL[code]?.[Object.keys(C2_KIND_EN).indexOf(item.kind)]||C2_KIND_EN[item.kind])
 const rows=c2Pref.variant==='A'
 const lead=parent=>{
   if(item.bullet)el(parent,'span','●','c2-dot').setAttribute('aria-hidden','true')
   if(item.n){const n=el(parent,'span',String(item.n),'c2-n');n.setAttribute('aria-label',(pl?'Efekt ':'Effect ')+item.n+'.')}
   // rodzaj efektu i plakietka limitu tylko w wariancie A; w karcie (B) i druku (C) rodzaj zostaje dla czytnika ekranu
   if(kind){
     const k=el(parent,'span',null,'c2-kind'+(rows?'':' sr'))
     el(k,'span',kind[0],'c2-kg').setAttribute('aria-hidden','true')
     el(k,'span',name,'c2-kw')
     k.title=name
   }
   if(rows&&item.limit)el(parent,'span',item.limit.count+'× '+(pl?item.limit.per:C2_PER_EN[item.limit.per]||'per turn'),'c2-blim'+(item.limit.hard?' hard':'')).title=!pl?(item.limit.hard?'Hard':'Soft')+' once per turn':(item.limit.hard?'Twarde':'Miękkie')+' raz na turę'
   if(item.id===used)el(parent,'span',!pl?'USED IN THIS STEP':'UŻYTY W TYM KROKU','psct-used')
 }
 if(rows){
   // punkt ● bez własnego rodzaju: wcięcie pod zdaniem nadrzędnym wystarcza, bez pustego wiersza nagłówka
   if(item.n||kind||item.limit||item.id===used)lead(el(node,'div',null,'c2-bh'))
   for(const row of item.rows){
     const p=el(node,'p',null,'c2-row'+(row.part?' r-'+row.part:''))
     if(row.part){const m=el(p,'b',marks[row.part][0],'c2-mk');m.title=marks[row.part][1];m.setAttribute('aria-label',marks[row.part][1]+':')}
     c2Segs(p,row.segs)
   }
 }else{
   const p=el(node,'p',null,'c2-flow')
   lead(p)
   item.rows.forEach((row,i)=>{
     if(i)p.append(' ')
     const h=row.part?el(p,'span',null,'c2-pt r-'+row.part):p
     if(row.part)h.title=marks[row.part][1]
     c2Segs(h,row.segs)
   })
 }
 for(const s of item.sub)c2Item(node,s,used,lang)
}
function c2Segs(host,segs){
 for(const s of segs){
   let h=host
   for(const k of s.cats)h=el(h,'span',null,'c2c c-'+k)
   if(s.label)h=el(h,'b',null,'c2-label')
   for(const r of s.runs){if(!r.k)h.append(r.t);else el(h,r.k==='act'?'b':'span',r.t,r.k==='act'?'c2-act':r.k==='num'?'c2-num':'c2-q')}
 }
}
// Dopasowanie: ramka SVG w stałym układzie, potem największa czcionka (wyszukiwanie binarne atFitSize, start AT_TEXT_MAX jednostek karty),
// przy której treść pola tekstu (i osobno pola Pendulum) mieści się bez przepełnienia; interlinia proporcjonalna (CSS). Przewijania
// i rośnięcia karty nie ma. Poniżej AT_READ_PX karta pokazuje „Stuknij, aby powiększyć”. Wynik w data-fs / data-pfs (sprawdzenia).
function c2Fit(view){
 const {card,text,pend,k}=view
 if(!card?.isConnected||!text||!k)return
 const width=card.getBoundingClientRect().width
 if(!width)return
 const u=width/AT_W,f=view.f
 const fit=(node,prop,max)=>{
   const box=node.parentNode
   const size=atFitSize(s=>{card.style.setProperty(prop,s+'px');return box.scrollHeight<=box.clientHeight&&box.scrollWidth<=box.clientWidth},max)
   card.style.setProperty(prop,size+'px')
   return size
 }
 const fs=fit(text,'--fs',AT_TEXT_MAX*u),pfs=pend?fit(pend,'--pfs',AT_PEND_MAX*u):null
 card.dataset.fs=String(fs)
 if(pfs!=null)card.dataset.pfs=String(pfs)
 const small=!!view.hint&&Math.min(fs,pfs??fs)<AT_READ_PX
 card.classList.toggle('small',small)
 if(view.hint)view.hint.hidden=!small
 // ramka po dopasowaniu: linia typu zostawia miejsce na plakietki i podpowiedź (szerokość .c2-meta)
 const metaW=view.type.offsetWidth?view.type.offsetWidth/u+10:0
 const svg=atFrame({uid:view.uid,k,name:view.title||f.name,attr:f.attr?.key,attrLabel:f.attr?.key,level:f.stat?.n,arrows:(f.foot?.arrows||[]).filter(a=>a.on).map(a=>AT_NUMPAD[a.bit]),
   scale:f.scale,atk:f.foot?.atk,def:f.foot?.def,link:f.foot?.link,category:f.type,metaW,live:view.live})
 view.base.innerHTML=svg.base
 view.top.innerHTML=svg.top
 // fonty z danych strony wczytują się asynchronicznie; po wczytaniu wysokość tekstu może się zmienić
 if(document.fonts&&document.fonts.status!=='loaded'&&!view.fontWait){view.fontWait=true;document.fonts.ready.then(()=>c2Fit(view))}
}
// Szerokość panelu zmienia się (obrót telefonu, okno): dopasowanie od nowa tylko przy zmianie szerokości karty.
const c2Watch=typeof ResizeObserver==='function'?new ResizeObserver(list=>{
 for(const e of list){
   const card=e.target
   if(!card.isConnected){c2Watch.unobserve(card);continue}
   const w=Math.round(e.contentRect.width)
   if(w&&w!==card.c2Width){card.c2Width=w;c2Fit(card.c2View)}
 }
}):null
// Powiększenie: ta sama karta (ten sam układ i stan z silnika) w większej skali na pełnym ekranie: wysokość okna, ale co najmniej
// 1,5 × karta z panelu (na telefonie w pionie kartę można wtedy przesunąć w oknie; tekst na karcie nadal się nie przewija).
function c2Zoom(id,x,used,live,from){
 const d=el(document.body,'dialog',null,'c2zoom')
 d.setAttribute('aria-label','Karta '+(x?.name||id))
 const top=el(d,'div',null,'row')
 el(top,'span','KARTA · ID '+id,'tag')
 button(top,'Zamknij ✕',()=>d.close(),'plain')
 const fitW=Math.min(innerWidth-28,(innerHeight-110)*AT_W/AT_H),base=from?.getBoundingClientRect().width||0
 d.style.setProperty('--zw',Math.round(Math.min(1100,Math.max(fitW,base*1.5)))+'px')
 const wrap=el(d,'div',null,'trbox c2wrap zoom')
 wrap.c2live=live
 wrap.trRender=()=>c2Draw(wrap,id,x,used)
 d.onclose=()=>d.remove()
 d.onclick=e=>{if(e.target===d)d.close()}
 d.showModal()
 wrap.trRender()
}
