// ───── Tłumaczenie talii (lokalna Ollama przez proces desktop) ─────
// Strona pyta o tłumaczenie tylko pokazywanej karty (translate-get z jednym kodem); w Treningu z AI tylko o kod,
// który już jest w jawnych danych gry (trShown). Talii AI nie pobieramy z wyprzedzeniem.
let trPref=trPrefs((()=>{try{return localStorage.getItem(TR_KEY)}catch{return null}})())
const trMemo=new Map()
const trMissing=new Map()
function trSavePrefs(){try{localStorage.setItem(TR_KEY,trPrefsText(trPref))}catch{toast('Ustawienie tłumaczenia tylko w tej sesji')}}
function trSet(on,lang,save=true){
 trPref={...trPref,on,...(lang?{lang,name:trLangName(lang)}:{})}
 if(save)trSavePrefs()
 for(const box of document.querySelectorAll('.trbox,.trbound')){box.c2orig=false;box.trRender?.()}
 // legenda PSCT podaje etykiety w języku tłumaczenia (plakietki po polsku)
 for(const node of document.querySelectorAll('.psct-legend'))psctLegendFill(node)
}
// Etykiety plakietek PSCT dla bieżącego trybu: po polsku przy tłumaczeniu na polski, inaczej null (etykiety oryginału).
function trPsctNames(){return window.tcgToken&&trPref.on?trPsctLabels(trPref.lang)||TR_PSCT_EN:TR_PSCT_EN}
function trAllowed(){
 if(tab===TRAIN_TAB&&trainGame){const shown=trShown(trainGame);return id=>shown.has(id)}
 return null
}
async function trFetch(id,lang){
 const key=lang+':'+id
 if(trMemo.has(key))return trMemo.get(key)
 const r=await desktopAPI('translate-get',{codes:[id],lang})
 const item=r.items[id]||null
 // brak zapamiętujemy tylko do najbliższego odczytu: tłumaczenie w tle mogło już dodać kartę
 if(item)trMemo.set(key,item)
 return item
}
function trLines(parent,text){
 const box=el(parent,'div',null,'trtext')
 for(const line of String(text).split('\n'))if(line.trim())el(box,'p',line)
 return box
}
// Tekst karty z przełącznikiem „Oryginał / Tłumaczenie (język)”; original(parent) rysuje tekst angielski (PSCT),
// translated(parent, struktura, język) rysuje tłumaczenie z podziałem PSCT tym samym rendererem.
function trCardText(parent,id,x,original,translated){
 if(!window.tcgToken||!x?.text){original(parent);return}
 const box=el(parent,'div',null,'trbox')
 box.trRender=()=>{
   box.replaceChildren()
   const bar=el(box,'div',null,'trbar')
   bar.setAttribute('role','group');bar.setAttribute('aria-label','Tekst karty')
   const labels=trToggleLabels(trPref)
   const a=button(bar,labels.original,()=>trSet(false),'trtab'),b=button(bar,labels.translated,()=>trSet(true),'trtab')
   a.setAttribute('aria-pressed',String(!trPref.on));b.setAttribute('aria-pressed',String(trPref.on))
   trLanguageControl(bar)
   const body=el(box,'div',null,'trbody')
   if(!trPref.on){original(body);return}
   if(!trAsk([id],trAllowed()).length){el(body,'p','Tłumaczenie tej karty nie jest dostępne w tym widoku.','muted');original(body);return}
   const wait=el(body,'p','Wczytywanie tłumaczenia…','muted')
   const lang=trPref.lang
   trRead(id,lang).then(item=>{
     if(!body.isConnected||!trPref.on||lang!==trPref.lang)return
     wait.remove()
     if(!item){
       el(body,'p','Brak tłumaczenia tej karty ('+trLangName(lang)+'). Użyj przycisku „Przetłumacz talię” w edytorze talii albo w bibliotece talii.','muted')
       original(body);return
     }
     trShow(body,item,original,translated,lang)
   }).catch(e=>{if(box.isConnected){wait.textContent='Nie udało się wczytać tłumaczenia • '+e.message;original(body)}})
 }
 box.trRender()
}
function trShow(body,item,original,translated,lang){
 const head=el(body,'div',null,'trnote')
 el(head,'span',trBadge(item),'chip'+(item.official?' trofficial':''))
 if(item.name)el(head,'strong',item.name)
 const cols=el(body,'div',null,'trcols')
 const side=document.createElement('div');side.className='trorig'
 const peek=label=>{
   const b=document.createElement('button');b.className='plain';b.textContent=label
   b.setAttribute('aria-expanded','false')
   b.onclick=()=>{
     const open=!side.isConnected
     if(open){side.replaceChildren();el(side,'span','ORYGINAŁ','tag');original(side);cols.append(side)}else side.remove()
     for(const x of body.querySelectorAll('[aria-expanded]')){x.setAttribute('aria-expanded',String(open));x.textContent=open?'Ukryj oryginał':x.dataset.label}
   }
   b.dataset.label=label
   return b
 }
 if(item.review){
   const warn=el(body,'div',null,'trwarn');warn.setAttribute('role','note')
   el(warn,'strong','⚠ Do sprawdzenia. ')
   warn.append('Kontrola jakości wykryła: '+(item.problems||[]).map(trProblem).join('; ')+'. Porównaj z oryginałem.')
   warn.append(' ',peek('Pokaż oryginał obok'))
   body.insertBefore(warn,cols)
 }
 // ze strukturą PSCT: te same bloki, plakietki i kolory co oryginał; stare wpisy i teksty oficjalne jako zwykły tekst
 const data=translated&&trPsctView(item)
 if(data)translated(cols,data,item.lang||lang)
 else trLines(cols,item.text)
 if(!item.review)head.append(peek('Oryginał obok'))
}

// Okno „Przetłumacz talię”: język, model, nazwy, liczba kart i czas, potem postęp z „Anuluj”.
async function trDialog(title,d){
 modal('Przetłumacz talię')
 if(!window.tcgToken){
   el(c,'p',TR_STANDALONE)
   el(c,'p','Gotowe tłumaczenia pokazuje przełącznik „Oryginał / Tłumaczenie” w panelu karty, także tylko w aplikacji.','muted')
   return
 }
 const root=el(c,'div',null,'trdialog')
 el(root,'p','„'+title+'” · '+trDeckCodes(d).length+' różnych kart (Main, Extra i Side). Tłumaczenie biegnie w tle aplikacji, jedna karta naraz; zamknięcie okna go nie przerywa.')
 const area=el(root,'div')
 let status
 try{status=(await desktopAPI('translate-status')).status}catch(e){el(area,'p',e.message,'err');return}
 if(status.state==='running')return trWatch(area,title,d)
 trForm(area,title,d,status)
}
async function trForm(area,title,d,status){
 area.replaceChildren()
 if(status?.resume?.total){
   const r=status.resume,note=el(area,'div',null,'delta')
   el(note,'strong',(r.state==='interrupted'?'Przerwane':r.state==='failed'?'Zatrzymane przez błąd':'Anulowane')+' tłumaczenie „'+(r.title||'talia')+'” · '+trLangName(r.lang)+' · '+r.done+' z '+r.total)
   el(note,'p','Wznowienie bierze gotowe karty z pamięci podręcznej i tłumaczy tylko resztę.')
   button(note,'Wznów',async e=>{
     e.target.disabled=true
     try{await desktopAPI('translate-start',{resume:true});trWatch(area,r.title,d)}catch(x){e.target.disabled=false;toast(x.message)}
   })
 }
 const conn=el(area,'p','Łączenie z Ollamą…','muted')
 const grid=el(area,'div',null,'labgrid trgrid')
 const col=label=>{const x=el(grid,'div');el(x,'label',label);return x}
 const lc=col('Język')
 const lang=select(lc,[...TR_LANGS.map(([k,n])=>[k,n+' ('+k+')']),['other','Inny język…']],'Język tłumaczenia')
 const other=el(lc,'input');other.placeholder='kod albo nazwa, np. es, Spanish';other.maxLength=40;other.setAttribute('aria-label','Inny język: kod albo nazwa')
 const offNote=el(lc,'p','tekst oficjalny Konami (YGOPRODeck), model tylko dla brakujących części','ok trsmall')
 const mc=col('Model')
 const model=select(mc,[],'Model Ollamy')
 const speed=el(mc,'p','','muted trsmall')
 const namesRow=el(area,'label',null,'trcheck')
 const names=el(namesRow,'input');names.type='checkbox';names.checked=false
 namesRow.append(' Tłumacz też nazwy kart (domyślnie nazwy zostają po angielsku)')
 // karty już przetłumaczone (także przez ChatGPT w ygo-ai albo starszym promptem) są pomijane, chyba że użytkownik zechce od nowa
 const againRow=el(area,'label',null,'trcheck')
 const again=el(againRow,'input');again.type='checkbox';again.checked=false
 againRow.append(' Przetłumacz ponownie (także karty już przetłumaczone, np. przez ChatGPT)')
 const plan=el(area,'p','','trplan')
 plan.setAttribute('aria-live','polite')
 const msg=el(area,'p','','err')
 const actions=el(area,'div',null,'flex')
 const start=button(actions,'Przetłumacz',null,'primary')
 button(actions,'Zamknij',close,'plain')
 const setup=el(area,'details',null,'trsetup')
 el(setup,'summary','Adres Ollamy')
 const addr=el(setup,'input');addr.placeholder='wykrywanie automatyczne (np. http://127.0.0.1:11434)';addr.setAttribute('aria-label','Adres Ollamy')
 const saveAddr=button(setup,'Zapisz i połącz ponownie',null)
 el(setup,'p','Pusty adres: aplikacja sprawdza TCG_OLLAMA_URL, ten adres, OLLAMA_HOST, 127.0.0.1:11434 i host Windows w WSL. Ustawienia trafiają do translate.json w folderze danych.','muted')
 let info={ok:false,models:[]},planned=0
 const pick=()=>lang.value==='other'?other.value.trim():lang.value
 const sync=()=>{
   other.hidden=lang.value!=='other'
   offNote.hidden=!trOfficial(pick())
   const m=info.models?.find(x=>x.name===model.value)
   speed.textContent=m?(m.best?'Najlepsza jakość':'Szybki, mniej dokładny')+(m.secs?' · '+trSecs(m.secs)+(m.measured?' (pomiar)':' (szacunek)'):''):''
   const usable=info.ok&&info.models.length||trOfficial(pick())
   start.disabled=!usable||!trLangValid(pick())
   recount()
 }
 async function recount(){
   const n=++planned
   if(!trLangValid(pick())){plan.textContent='Podaj kod albo nazwę języka.';return}
   try{
     const p=await desktopAPI('translate-plan',{codes:trDeckCodes(d),lang:pick(),model:info.ok?model.value:null,names:names.checked,again:again.checked})
     if(n===planned)plan.textContent=trPlanText(p)
   }catch(e){if(n===planned)plan.textContent=e.message}
 }
 async function connect(){
   conn.className='muted';conn.textContent='Łączenie z Ollamą…'
   info=await desktopAPI('translate-connect')
   addr.value=info.settings?.ollama||''
   const want=info.settings?.lang||trPref.lang||'pl'
   if(TR_LANGS.some(([k])=>k===want))lang.value=want;else{lang.value='other';other.value=want}
   model.replaceChildren()
   if(info.ok){
     conn.className='ok';conn.textContent='Ollama '+info.version+' · '+info.base+' · modele: '+info.models.length
     for(const m of info.models)el(model,'option',trModelLabel(m)).value=m.name
     if(info.model)model.value=info.model
     if(!info.models.length){conn.className='err';conn.textContent='Ollama działa ('+info.base+'), ale nie ma żadnego modelu. Zainstaluj model, np. ollama pull qwen3:8b.'}
   }else{
     conn.className='err trwarn'
     conn.textContent='Ollama jest niedostępna. '+info.error+'\n'+info.hint+(TR_OFFICIAL.length?'\nDla fr, de, it i pt tekst oficjalny Konami można pobrać także bez Ollamy.':'')
     el(model,'option','brak połączenia z Ollamą').value=''
   }
   model.disabled=!info.ok
   sync()
 }
 lang.onchange=sync;other.oninput=sync;model.onchange=sync;names.onchange=recount;again.onchange=recount
 saveAddr.onclick=async()=>{
   try{await desktopAPI('translate-settings',{save:{ollama:addr.value}});await connect()}catch(e){msg.textContent=e.message}
 }
 start.onclick=async()=>{
   msg.textContent=''
   const l=pick()
   if(!trLangValid(l)){msg.textContent='Podaj kod albo nazwę języka.';return}
   start.disabled=true
   try{
     await desktopAPI('translate-settings',{save:{lang:l,...(info.ok&&model.value?{model:model.value}:{})}})
     await desktopAPI('translate-start',{codes:trDeckCodes(d),lang:l,model:info.ok?model.value:null,names:names.checked,again:again.checked,title})
     trSet(true,l)
     trWatch(area,title,d)
   }catch(e){start.disabled=false;msg.textContent=e.message}
 }
 try{await connect()}catch(e){conn.className='err';conn.textContent=e.message}
}
// Postęp zadania w oknie: odświeżanie co sekundę, dopóki okno jest otwarte.
function trWatch(area,title,d){
 area.replaceChildren()
 const head=el(area,'p','','tag')
 const bar=progressBar(area,'Postęp tłumaczenia')
 const text=el(area,'p','');text.setAttribute('aria-live','polite')
 const actions=el(area,'div',null,'flex')
 const cancel=button(actions,'Anuluj',async()=>{
   cancel.disabled=true
   try{await desktopAPI('translate-cancel')}catch(e){toast(e.message)}
 })
 const show=button(actions,'Pokaż tłumaczenia',()=>{trSet(true);close()},'primary');show.hidden=true
 let done=null
 const again=button(actions,'Nowe tłumaczenie',()=>trForm(area,title,d,done));again.hidden=true
 button(actions,'Zamknij',close,'plain')
 let last=-1
 const tick=async()=>{
   if(!area.isConnected)return
   try{
     const s=(await desktopAPI('translate-status')).status
     if(!area.isConnected)return
     head.textContent=(s.state==='running'?'TŁUMACZENIE W TLE':s.state==='done'?'GOTOWE':'ZATRZYMANE')+' · '+(s.lang?trLangName(s.lang):s.language||'')
     bar.show(trProgress(s))
     text.textContent=trStatusText(s)
     // nowe karty w pamięci: wyczyść zapamiętane braki, żeby panel karty pokazał świeże tłumaczenie
     if(s.done!==last){last=s.done;trMemo.clear();trMissing.clear()}
     const running=s.state==='running'
     cancel.hidden=!running;show.hidden=s.state!=='done'||!s.done;again.hidden=running
     done=s
     if(running)setTimeout(tick,1000)
     else if(s.lang){trSet(trPref.on,s.lang)}
   }catch(e){text.textContent=e.message;setTimeout(tick,3000)}
 }
 tick()
}

// Update only text nodes. A language change must not replay a turn or reset an open decision.
const trPending=new Map()
function trRead(id,lang){
 const key=lang+':'+id
 if(trMissing.get(key)>Date.now())return Promise.resolve(null)
 if(!trPending.has(key))trPending.set(key,trFetch(id,lang).then(item=>{
   if(!item)trMissing.set(key,Date.now()+15000)
   return item
 }).finally(()=>trPending.delete(key)))
 return trPending.get(key)
}
function trBind(node,id,paint){
 if(!id||!(window.tcgToken||window.arenaScope))return
 node.classList.add('trbound')
 let revision=0
 node.trRender=()=>{
   const n=++revision,lang=trPref.lang
   const allowed=()=>trAsk([id],trAllowed()).length!==0
   if(!trPref.on||!allowed()){paint(null);return}
   const cached=trMemo.get(lang+':'+id)
   paint(cached||null)
   if(cached)return
   trRead(Number(id),lang).then(item=>{
    if(item&&node.isConnected&&n===revision&&trPref.on&&lang===trPref.lang&&allowed())paint(item)
   }).catch(()=>{}) // retain original when offline
 }
 node.trRender()
}
function trDescription(node,id,block){
 const original=node.textContent
 trBind(node,id,item=>{
  node.textContent=trExcerpt(item,block)||original
  node.lang=item?trPref.lang:'en'
  if(item?.review)node.title='Tłumaczenie do sprawdzenia'
  else node.removeAttribute('title')
 })
 return node
}
function trStep(node,x,note){
 if(!['a','j','p','o','y'].includes(note?.k)||!x?.card||x.block==null)return
 // Preserve action, card links, answer, zone suffix and distinct option numbers.
 const tail=x.parts.at(-1)
 if(typeof tail!=='string')return
 const part=[...node.childNodes].findLast(n=>n.nodeType===3&&n.data.includes(tail))
 if(!part)return
 const before=part.data,tooltip=node.closest('button')||node
 const tip=x.detail.join('\n')
 trBind(node,x.card,item=>{
   const excerpt=trExcerpt(item,x.block)
   const suffix=note.k==='y'?' · '+(note.a?'Tak':'Nie'):note.k==='o'?' · opcja '+(note.i+1):''
   if(tip&&['a','p','j','y','o'].includes(note.k))tooltip.title=excerpt||tip
   part.data=excerpt?before.replace(tail,()=>': '+stepCut(excerpt,150)+suffix):before
 })
}
function trSyncPref(raw){
 const p=trPrefs(raw)
 if(p.on===trPref.on&&p.lang===trPref.lang)return
 trSet(p.on,p.lang,false)
}
window.addEventListener('storage',e=>{
 const key=(window.arenaScope?window.arenaScope+':':'')+TR_KEY
 if(e.key===key)trSyncPref(e.newValue)
})

function trTypeLine(x,lang){
 const face=c2Language(c2Face(x),lang)
 return face.type?[face.type,face.stat?.label,face.foot?'ATK '+face.foot.atk+(face.foot.def!=null?' / DEF '+face.foot.def:''):''].filter(Boolean).join(' · '):typeLine(x)
}
function trHeading(parent,id,x){
 const name=el(parent,'h2',nm(id))
 if(!x)return
 const meta=el(parent,'p',typeLine(x),'muted')
 trBind(name,id,item=>{
  name.textContent=item?.name||nm(id)
  meta.textContent=item?trTypeLine(x,trPref.lang):typeLine(x)
 })
}

function trLanguageControl(bar){
 const options=TR_LANGS.map(([code,label])=>[code,code.toUpperCase()+' · '+label])
 if(!options.some(([k])=>k===trPref.lang))options.push([trPref.lang,trPref.lang])
 const pick=select(bar,options,'Język tekstu kart')
 pick.value=trPref.lang
 pick.title='Język kart we wszystkich widokach'
 pick.style.cssText='max-width:7em;padding:3px 4px;font-size:12px'
 pick.onchange=()=>trSet(true,pick.value)
}
