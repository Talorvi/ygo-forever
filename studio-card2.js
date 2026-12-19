// Nowy wygląd karty (podgląd za przełącznikiem w panelu karty): ramka z modułu „Atelier kart” (card-atelier.js, SVG 63 × 88 mm) w warstwach:
// tło ramki, ilustracja (HTML, te same obrazki co arena), ramka z paskiem nazwy, atrybutem, gwiazdkami, ornamentami i polem tekstu, a na
// papierze pola tekst efektu z PSCT aplikacji (HTML: bloki, części W/K/E, cel, łączniki, plakietki limitów, legenda). Warianty pola tekstu:
// A paski (każda część w osobnej linii ze znacznikiem W/K/E), B kolory PSCT (tekst ciągły, warunek i koszt kolorem jak w Atelier),
// C jak druk (tekst jednolity, opcja „Kolory PSCT” wyłączona w Atelier). Model z card-face.js; PSCT, tłumaczenie, legenda i obrazki te same
// co w obecnym panelu (studio-view.js, studio-translate.js, studio-arena.js). Panel dostaje tylko kody kart jawnych, więc zakryta karta
// rywala nie trafia tu wcale.
// ui-design: keep emoji-icon — znaki rodzajów efektów (↯ ⚡ ∞) są te same co w legendzie PSCT i zawsze mają słowo albo etykietę.
// ui-design: keep middot-join — „·” i „•” to dotychczasowy ton aplikacji (jak w studio-view.js).
let c2Pref=c2Prefs((()=>{try{return localStorage.getItem(C2_KEY)}catch{return null}})())
let c2ScaleMap=null,c2Uid=0
const C2_MARK={condition:['W','Warunek'],cost:['K','Koszt'],effect:['E','Efekt']}
const C2_VARIANTS=[['A','A · paski','Każda część efektu w osobnej linii z kolorowym paskiem i znacznikiem W/K/E'],
 ['B','B · kolory PSCT','Tekst ciągły jak na karcie; warunek i koszt kolorem (jak opcja „Kolory PSCT” w Atelier) i rodzajem podkreślenia'],
 ['C','C · jak druk','Tekst jednolity jak na wydrukowanej karcie; zostają numery efektów i plakietki limitów']]
function c2Save(){try{localStorage.setItem(C2_KEY,c2PrefsText(c2Pref))}catch{toast('Ustawienie wyglądu karty tylko w tej sesji')}}
// Skala Pendulum z bazy (zapis talii jej nie ma): kod → skala albo [lewa, prawa].
function c2Scale(id){
 if(!c2ScaleMap){try{c2ScaleMap=JSON.parse(document.getElementById('scales')?.textContent||'{}')}catch{c2ScaleMap={}}}
 return c2ScaleMap[id]??null
}
// Przełącznik „Nowy wygląd karty (podgląd)” i wybór wariantu pola tekstu; przerysowuje ten sam panel z tym samym stanem z silnika.
function card2Switch(parent,id,roomy,used){
 const note=statNote,live=statLive
 const again=focus=>{
   statNote=note;statLive=live
   try{cardPanel(parent,id,roomy,used)}finally{statNote='';statLive=null}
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
 const wrap=el(parent,'div',null,'trbox c2wrap')
 wrap.c2open=c2Pref.open
 wrap.c2live=statLive
 wrap.trRender=()=>c2Draw(wrap,id,x,used)
 wrap.trRender()
 const side=el(parent,'div',null,'c2side')
 if(window.tcgToken&&!photos.has(id)&&(!art.full.has(id)||!art.cropped.has(id)&&!art.illustrations.has(id))){
   const note=el(side,'p',art.full.has(id)?'Ilustracja to fragment pełnego obrazka karty.':art.small.has(id)?'Ilustracja z małego obrazka.':'Brak obrazka tej karty na dysku.','muted')
   button(side,art.full.has(id)?'Pobierz ilustrację':'Pobierz obrazek tej karty',e=>{e.target.disabled=true;artOne(id,note)}).title='Pobiera obrazek karty i ilustrację z YGOPRODeck na ten komputer'
 }else if(!cardImage(id,true)&&!art.illustrations.has(id)){
   if(tab===TRAIN_TAB)button(side,'Wczytaj grafiki z dysku',trainArt,'plain')
   else el(side,'p','Schematyczny kafelek. Grafiki wczytasz w „Obrazki kart”.','muted')
 }
 if(x)arenaControls(side,id,x)
 if(x?.text)psctLegend(parent)
}
// Karta z przełącznikiem „Oryginał / Tłumaczenie”: te same zapytania co obecny panel (tylko pokazywana karta, filtr trAllowed).
function c2Draw(wrap,id,x,used){
 wrap.replaceChildren()
 const f=c2Face(x,{scale:c2Scale(id),markers:x?motionCard(id)?.link_marker||0:0})
 const tr=!!(window.tcgToken&&x?.text)
 if(tr){
   const bar=el(wrap,'div',null,'trbar')
   bar.setAttribute('role','group');bar.setAttribute('aria-label','Tekst karty')
   const labels=trToggleLabels(trPref)
   const a=button(bar,labels.original,()=>{wrap.c2orig=false;trSet(false)},'trtab'),b=button(bar,labels.translated,()=>{wrap.c2orig=false;trSet(true)},'trtab')
   a.setAttribute('aria-pressed',String(!trPref.on));b.setAttribute('aria-pressed',String(trPref.on))
 }
 const view=c2Card(wrap,id,x,f)
 const after=el(wrap,'div',null,'c2after')
 if(f.hidden){el(after,'p','Brak opisu w bazie.','muted');return}
 if(!wrap.classList.contains('zoom')){
   const zoom=button(after,'Powiększ kartę',()=>c2Zoom(id,x,used,wrap.c2live),'plain c2zoombtn')
   zoom.title='Większa karta z całym tekstem'
 }
 const original=()=>c2Fill(view,x,used,null)
 if(!tr||!trPref.on){original();return}
 if(!trAsk([id],trAllowed()).length){el(after,'p','Tłumaczenie tej karty nie jest dostępne w tym widoku.','muted');original();return}
 view.text.replaceChildren();el(view.text,'p','Wczytywanie tłumaczenia…','muted')
 c2Fit(view)
 const lang=trPref.lang
 trFetch(id,lang).then(item=>{
   if(!wrap.isConnected||lang!==trPref.lang)return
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
 const data=trPsctView(item)
 if(data)c2Fill(view,x,used,data)
 else{
   view.text.replaceChildren()
   for(const line of String(item.text).split('\n'))if(line.trim())el(view.text,'p',line,'c2-plain')
   c2Fit(view)
 }
 view.src.textContent=trBadge(item)+(item.name&&item.name!==x.name?' · '+item.name:'')
 view.src.classList.toggle('official',!!item.official)
 flip('Pokaż oryginał')
}
// Karta: warstwy SVG z card-atelier.js (rysowane w c2Fit, bo zależą od wysokości tekstu) i HTML na nich.
function c2Card(wrap,id,x,f){
 const card=el(wrap,'article',null,'c2 v-'+c2Pref.variant+(f.hidden?' back':' c2at f-'+f.frame+(f.pend?' pend':''))+(wrap.c2open?' open':''))
 if(f.hidden){
   card.setAttribute('aria-label',f.label)
   el(el(card,'div',null,'c2-back'),'span',f.label)
   return {card}
 }
 card.setAttribute('aria-label','Karta '+f.name)
 const k=atKind(f,x.type||0)
 const live=wrap.c2live?.st||null
 const base=el(card,'div',null,'c2-l')
 base.setAttribute('aria-hidden','true')
 const pic=el(card,'div',null,'c2-art')
 el(pic,'em',initials(id),'c2-mark').setAttribute('aria-hidden','true')
 arenaImage(pic,id,x)
 const top=el(card,'div',null,'c2-l top')
 top.setAttribute('aria-hidden','true')
 // Nazwa, typ i statystyki są w rysunku SVG (aria-hidden); czytnik ekranu dostaje je jako tekst.
 const name=el(card,'h2',f.name,'sr')
 const stats=f.foot?[f.foot.link!=null?'LINK-'+f.foot.link:null,...[['ATK',f.foot.atk,live?.atk],['DEF',f.foot.def,live?.def]].filter(s=>s[1]!=null).map(([k2,v,now])=>
   now&&now[0]!=null&&now[1]!=null&&now[0]!==now[1]?k2+' '+now[0]+' (oryginalnie '+now[1]+')':k2+' '+v)].filter(Boolean):[]
 el(card,'p',[f.attr?.label,f.stat&&!f.foot?.link?f.stat.label:null,f.type,f.scale?'Skala '+f.scale.l+' / '+f.scale.r:null,...stats].filter(Boolean).join(' · '),'sr')
 // stan z silnika na ilustracji: NEG, liczniki, materiały, wyposażenie, zmieniony poziom (te same części co pasek nad kartą na planszy)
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
   const box=el(card,'div',null,'c2-px')
   pend=el(box,'div',null,'c2-ptext')
   pend.setAttribute('aria-label','Efekt Pendulum')
 }
 const box=el(card,'div',null,'c2-tx')
 const text=el(box,'div',null,'c2-text')
 const src=el(wrap,'p',null,'c2-src')
 const more=button(wrap,wrap.c2open?'Zwiń tekst':'Pokaż całość',()=>{
   wrap.c2open=!wrap.c2open
   if(!wrap.classList.contains('zoom')){c2Pref={...c2Pref,open:wrap.c2open};c2Save()}
   card.classList.toggle('open',wrap.c2open)
   more.textContent=wrap.c2open?'Zwiń tekst':'Pokaż całość'
   more.setAttribute('aria-expanded',String(wrap.c2open))
   c2Fit(view)
   if(!wrap.c2open)card.scrollIntoView({block:'nearest'})
 },'c2more')
 more.setAttribute('aria-expanded',String(!!wrap.c2open))
 more.hidden=!wrap.c2open
 const view={card,name,text,pend,src,more,type:meta,base,top,f,k,live,uid:'c2a'+(++c2Uid)}
 card.c2View=view
 c2Watch?.observe(card)
 return view
}
function c2Fill(view,x,used,data){
 if(!view.text)return
 view.text.replaceChildren();view.pend?.replaceChildren()
 for(const n of view.type.querySelectorAll('.c2-speed'))n.remove()
 if(!x?.text){el(view.text,'p','Brak opisu w bazie.','muted');c2Fit(view);return}
 const t=c2Text(data||parsePsct(x.text||'',x.type||0),x.type||0,psctOff)
 if(t.speed&&!psctOff.has('quick')){
   const s=el(view.type,'span','⚡ Spell Speed '+(t.speed==='counter'?3:2),'c2-chip c2-speed')
   s.title=t.speed==='counter'?'Odpowiedzieć może tylko inna Counter Trap.':'Można aktywować w odpowiedzi, także w turze rywala'+(t.speed==='trap'?' (po turze, w której została zakryta).':' (z ręki tylko we własnej turze).')
 }
 if(t.legacy)el(view.text,'p','Tekst sprzed PSCT: bez dwukropków i średników części efektu zostają bez wyróżnienia.','c2-note')
 for(const s of t.sections){
   const host=s.key==='pendulum'&&view.pend?view.pend:view.text
   for(const item of s.items)c2Item(host,item,used)
   if(s.limits.length){
     const foot=el(host,'div',null,'c2-limits')
     for(const l of s.limits){
       const full=document.createElement('p');full.className='c2-limfull';full.textContent=l.full;full.hidden=true
       const b=button(foot,'',()=>{
         full.hidden=!full.hidden
         b.setAttribute('aria-expanded',String(!full.hidden))
         c2Fit(view)
       },'c2-lim '+(l.hard?'hard':'soft'))
       el(b,'span',l.text+(l.hard?'':' · miękkie'))
       b.setAttribute('aria-expanded','false')
       b.title=(l.hard?'Twarde':'Miękkie')+' raz na turę • stuknij, aby zobaczyć całe zdanie'
       foot.append(full)
     }
   }
 }
 c2Fit(view)
}
function c2Item(host,item,used){
 if(item.type!=='effect'){el(host,'p',item.text,'c2-'+item.type);return}
 const node=el(host,'div',null,'c2-block'+(item.kind?' k-'+item.kind:'')+(item.id===used?' used':'')+(item.bullet?' sub':''))
 const kind=item.kind&&C2_KIND[item.kind]
 const lead=parent=>{
   if(item.bullet)el(parent,'span','●','c2-dot').setAttribute('aria-hidden','true')
   if(item.n){const n=el(parent,'span',String(item.n),'c2-n');n.setAttribute('aria-label','Efekt '+item.n+'.')}
   if(kind){
     const k=el(parent,'span',null,'c2-kind')
     el(k,'span',kind[0],'c2-kg').setAttribute('aria-hidden','true')
     const w=el(k,'span',kind[1],'c2-kw')
     k.title=kind[1]
     if(c2Pref.variant!=='A')w.className='c2-kw sr'
   }
   if(item.limit)el(parent,'span',item.limit.count+'× '+item.limit.per,'c2-blim'+(item.limit.hard?' hard':'')).title=(item.limit.hard?'Twarde':'Miękkie')+' raz na turę'
   if(item.id===used)el(parent,'span','UŻYTY W TYM KROKU','psct-used')
 }
 if(c2Pref.variant==='A'){
   // punkt ● bez własnego rodzaju: wcięcie pod zdaniem nadrzędnym wystarcza, bez pustego wiersza nagłówka
   if(item.n||kind||item.limit||item.id===used)lead(el(node,'div',null,'c2-bh'))
   for(const row of item.rows){
     const p=el(node,'p',null,'c2-row'+(row.part?' r-'+row.part:''))
     if(row.part){const m=el(p,'b',C2_MARK[row.part][0],'c2-mk');m.title=C2_MARK[row.part][1];m.setAttribute('aria-label',C2_MARK[row.part][1]+':')}
     c2Segs(p,row.segs)
   }
 }else{
   const p=el(node,'p',null,'c2-flow')
   lead(p)
   item.rows.forEach((row,i)=>{
     if(i)p.append(' ')
     const h=row.part?el(p,'span',null,'c2-pt r-'+row.part):p
     if(row.part)h.title=C2_MARK[row.part][1]
     c2Segs(h,row.segs)
   })
 }
 for(const s of item.sub)c2Item(node,s,used)
}
function c2Segs(host,segs){
 for(const s of segs){
   let h=host
   for(const k of s.cats)h=el(h,'span',null,'c2c c-'+k)
   if(s.label)h=el(h,'b',null,'c2-label')
   for(const r of s.runs){if(!r.k)h.append(r.t);else el(h,r.k==='num'?'b':'span',r.t,r.k==='num'?'c2-num':'c2-q')}
 }
}
// Dopasowanie: wysokość tekstu przy kolejnych rozmiarach (AT_FS, najmniej 15 px) wyznacza ilustrację i pole tekstu jak w Atelier
// (atPlace); gdy ilustracja byłaby mniejsza niż AT_MIN_ART, pole jest przycięte i pojawia się „Pokaż całość” (karta rośnie w dół).
// Przewijanie w środku karty na telefonie łapie przewijanie strony, więc go nie ma. Ramka SVG jest rysowana po wyliczeniu geometrii.
function c2Fit(view){
 const {card,text,pend,k}=view
 if(!card?.isConnected||!text||!k)return
 const width=card.getBoundingClientRect().width
 if(!width)return
 const u=width/AT_W
 const fsAt=fs=>{card.style.setProperty('--fs',fs+'px');return {text:text.offsetHeight/u,ptext:pend?pend.offsetHeight/u:0}}
 const metaW=view.type.childNodes.length?view.type.offsetWidth/u+10:0
 const open=card.classList.contains('open')
 let place=null
 if(open){const m=fsAt(AT_OPEN.fs);place=atPlace({monster:k.monster,pend:k.pend,...m,art:k.pend?AT_OPEN.pendArt:AT_OPEN.art,grow:true})}
 else{
   for(const fs of AT_FS){const p=atPlace({monster:k.monster,pend:k.pend,...fsAt(fs)});if(p.fit){place=p;break}}
   if(!place){const m=fsAt(AT_CLIP.fs);place=atPlace({monster:k.monster,pend:k.pend,text:m.text,ptext:Math.min(m.ptext,AT_CLIP.ph),art:k.pend?AT_CLIP.pendArt:AT_CLIP.art})}
 }
 const set=(n,v)=>card.style.setProperty(n,String(Math.round(v*100)/100))
 set('--H',place.H);set('--ax',(AT_W-place.art)/2);set('--as',place.art);set('--by',place.boxY);set('--ph',place.ph);set('--tb',place.H-place.foot-4)
 const f=view.f
 const svg=atFrame({uid:view.uid,k,name:f.name,attr:f.attr?.key,attrLabel:f.attr?.key,level:f.stat?.n,arrows:(f.foot?.arrows||[]).filter(a=>a.on).map(a=>AT_NUMPAD[a.bit]),
   scale:f.scale,atk:f.foot?.atk,def:f.foot?.def,link:f.foot?.link,category:f.type,metaW,live:view.live,...place})
 view.base.innerHTML=svg.base
 view.top.innerHTML=svg.top
 card.classList.toggle('clip',!open&&!place.fit)
 view.more.hidden=!open&&place.fit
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
// Powiększenie (komputer): ta sama karta szerzej, z całym tekstem i tym samym stanem z silnika.
function c2Zoom(id,x,used,live){
 const d=el(document.body,'dialog',null,'c2zoom')
 d.setAttribute('aria-label','Karta '+(x?.name||id))
 const top=el(d,'div',null,'row')
 el(top,'span','KARTA · ID '+id,'tag')
 button(top,'Zamknij ✕',()=>d.close(),'plain')
 const wrap=el(d,'div',null,'trbox c2wrap zoom')
 wrap.c2open=true
 wrap.c2live=live
 wrap.trRender=()=>c2Draw(wrap,id,x,used)
 d.onclose=()=>d.remove()
 d.onclick=e=>{if(e.target===d)d.close()}
 d.showModal()
 wrap.trRender()
}
