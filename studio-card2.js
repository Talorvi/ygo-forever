// Nowy wygląd karty (podgląd za przełącznikiem w panelu karty): karta w proporcjach 63 × 88 mm z paskiem nazwy, ilustracją, polem
// tekstu (wariant A: każda część efektu w osobnej linii z paskiem i znacznikiem W/K/E, wariant B: tekst ciągły z kolorem i podkreśleniem)
// i stopką ATK / DEF. Model z card-face.js; PSCT, tłumaczenie, legenda i obrazki te same co w obecnym panelu (studio-view.js,
// studio-translate.js, studio-arena.js). Panel dostaje tylko kody kart jawnych, więc zakryta karta rywala nie trafia tu wcale.
// ui-design: keep emoji-icon — znaki rodzajów efektów (↯ ⚡ ∞) są te same co w legendzie PSCT i zawsze mają słowo albo etykietę.
// ui-design: keep middot-join — „·” i „•” to dotychczasowy ton aplikacji (jak w studio-view.js).
let c2Pref=c2Prefs((()=>{try{return localStorage.getItem(C2_KEY)}catch{return null}})())
let c2ScaleMap=null
const C2_MARK={condition:['W','Warunek'],cost:['K','Koszt'],effect:['E','Efekt']}
function c2Save(){try{localStorage.setItem(C2_KEY,c2PrefsText(c2Pref))}catch{toast('Ustawienie wyglądu karty tylko w tej sesji')}}
// Skala Pendulum z bazy (zapis talii jej nie ma): kod → skala albo [lewa, prawa].
function c2Scale(id){
 if(!c2ScaleMap){try{c2ScaleMap=JSON.parse(document.getElementById('scales')?.textContent||'{}')}catch{c2ScaleMap={}}}
 return c2ScaleMap[id]??null
}
// Przełącznik „Nowy wygląd karty (podgląd)” i wybór wariantu A/B; przerysowuje ten sam panel z tym samym stanem z silnika.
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
 for(const [v,label,tip] of [['A','A · paski','Każda część efektu w osobnej linii z kolorowym paskiem i znacznikiem W/K/E'],
   ['B','B · kolor','Tekst ciągły jak na karcie; warunek i koszt wyróżnione kolorem i rodzajem podkreślenia']]){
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
   const zoom=button(after,'Powiększ kartę',()=>c2Zoom(id,x,used),'plain c2zoombtn')
   zoom.title='Większa karta z całym tekstem'
 }
 const original=()=>c2Fill(view,x,used,null)
 if(!tr||!trPref.on){original();return}
 if(!trAsk([id],trAllowed()).length){el(after,'p','Tłumaczenie tej karty nie jest dostępne w tym widoku.','muted');original();return}
 view.text.replaceChildren();el(view.text,'p','Wczytywanie tłumaczenia…','muted')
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
function c2Card(wrap,id,x,f){
 const card=el(wrap,'article',null,'c2 v-'+c2Pref.variant+(f.hidden?' back':' f-'+f.frame+(f.pend?' pend':''))+(wrap.c2open?' open':''))
 if(f.hidden){
   card.setAttribute('aria-label',f.label)
   el(el(card,'div',null,'c2-back'),'span',f.label)
   return {card}
 }
 card.setAttribute('aria-label','Karta '+f.name)
 const inner=el(card,'div',null,'c2-in')
 const head=el(inner,'div',null,'c2-head')
 const name=el(head,'h2',f.name,'c2-name')
 if(f.attr){
   const a=el(head,'span',f.attr.glyph,'c2-attr a-'+f.attr.key.toLowerCase())
   a.setAttribute('role','img');a.setAttribute('aria-label',(f.stat?'Atrybut ':'')+f.attr.label);a.title=a.getAttribute('aria-label')
 }
 if(f.stat){const s=el(head,'span',f.stat.text,'c2-lv k-'+f.stat.kind);s.setAttribute('aria-label',f.stat.label);s.title=f.stat.label}
 const pic=el(inner,'div',null,'c2-art')
 el(pic,'em',initials(id),'c2-mark').setAttribute('aria-hidden','true')
 arenaImage(pic,id,x)
 const type=el(inner,'p',null,'c2-type')
 el(type,'span',(f.stat&&f.attr?f.attr.label+' · ':'')+f.type,'c2-chip')
 let pend=null
 if(f.pend){
   const box=el(inner,'div',null,'c2-pend')
   const scale=(side,n,word)=>{const s=el(box,'b',null,'c2-scale '+side);el(s,'small',word);s.append(n==null?'?':String(n));s.title='Skala Pendulum '+(side==='l'?'lewa':'prawa')+' '+(n??'?')}
   scale('l',f.scale?.l,'◂')
   pend=el(box,'div',null,'c2-ptext')
   pend.setAttribute('aria-label','Efekt Pendulum')
   scale('r',f.scale?.r,'▸')
 }
 const text=el(inner,'div',null,'c2-text')
 const src=el(inner,'p',null,'c2-src')
 if(f.foot){
   const foot=el(inner,'div',null,'c2-foot')
   if(f.foot.arrows){
     const grid=el(foot,'span',null,'c2-arrows')
     const on=f.foot.arrows.filter(a=>a.on)
     grid.setAttribute('role','img');grid.setAttribute('aria-label','Strzałki Link: '+(on.map(a=>a.where).join(', ')||'brak'))
     for(const a of f.foot.arrows)el(grid,'i',a.glyph,a.on?'on':'')
     el(foot,'b','LINK-'+f.foot.link,'c2-link')
   }
   const st=statLive?.st
   for(const [k,v,now] of [['ATK',f.foot.atk,st?.atk],['DEF',f.foot.def,st?.def]]){
     if(v==null)continue
     const s=el(foot,'span',null,'c2-st')
     el(s,'small',k)
     const changed=now&&now[0]!=null&&now[1]!=null&&now[0]!==now[1]
     const b=el(s,'b',changed?(now[0]>now[1]?'▲':'▼')+now[0]:v,changed?now[0]>now[1]?'up':'down':'')
     if(changed){el(s,'s',String(now[1]));b.title=k+' na polu '+now[0]+', oryginalnie '+now[1]}
   }
 }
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
 const view={card,name,text,pend,src,more,type}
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
 if(view.pend&&!view.pend.childNodes.length)view.pend.parentNode.hidden=true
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
     if(c2Pref.variant==='B')w.className='c2-kw sr'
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
// Dopasowanie: najpierw mniejsza ilustracja, potem mniejszy tekst (do 15 px); gdy dalej się nie mieści, pole jest przycięte
// i pojawia się „Pokaż całość” (karta rośnie w dół). Przewijanie w środku karty na telefonie łapie przewijanie strony, więc go nie ma.
function c2Fit(view){
 const {card,name}=view
 if(!card?.isConnected)return
 const one=n=>{const lh=parseFloat(getComputedStyle(n).lineHeight)||n.clientHeight;return n.scrollHeight<=lh*1.5}
 const two=n=>{const lh=parseFloat(getComputedStyle(n).lineHeight)||n.clientHeight;return n.scrollHeight<=lh*2.5}
 let done=false
 for(const fs of C2_NAME_FS.slice(0,3)){name.style.fontSize=fs+'px';if(one(name)){done=true;break}}
 if(!done)for(const fs of C2_NAME_FS){name.style.fontSize=fs+'px';if(two(name))break}
 const boxes=[view.text,view.pend].filter(b=>b&&!b.parentNode.hidden)
 const over=()=>boxes.some(b=>b.scrollHeight>b.clientHeight+1)
 if(card.classList.contains('open')){
   card.style.setProperty('--art',C2_STEPS[0].art);card.style.setProperty('--fs',C2_STEPS[0].fs+'px')
   card.classList.remove('clip');view.more.hidden=false
   return
 }
 card.classList.remove('clip')
 let fit=false
 for(const s of C2_STEPS){
   card.style.setProperty('--art',s.art);card.style.setProperty('--fs',s.fs+'px')
   if(!over()){fit=true;break}
 }
 if(!fit){card.style.setProperty('--art',C2_CLIP.art);card.style.setProperty('--fs',C2_CLIP.fs+'px')}
 card.classList.toggle('clip',!fit)
 view.more.hidden=fit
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
// Powiększenie (komputer): ta sama karta szerzej, z całym tekstem.
function c2Zoom(id,x,used){
 const d=el(document.body,'dialog',null,'c2zoom')
 d.setAttribute('aria-label','Karta '+(x?.name||id))
 const top=el(d,'div',null,'row')
 el(top,'span','KARTA · ID '+id,'tag')
 button(top,'Zamknij ✕',()=>d.close(),'plain')
 const wrap=el(d,'div',null,'trbox c2wrap zoom')
 wrap.c2open=true
 wrap.trRender=()=>c2Draw(wrap,id,x,used)
 d.onclose=()=>d.remove()
 d.onclick=e=>{if(e.target===d)d.close()}
 d.showModal()
 wrap.trRender()
}
