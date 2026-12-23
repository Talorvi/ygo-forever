// Widok: obrazki kart, panel karty z PSCT, endboardy. Korzysta z el/button/select ze studio-app.js.
// ui-design: keep middot-join, emoji-icon, arrow-link — „·” i „•” to dotychczasowy ton aplikacji, a znaki kategorii PSCT odróżniają je nie tylko kolorem.
const art={small:new Set(),full:new Set(),cropped:new Set(),illustrations:new Map(),dir:'',source:null}
const boardCache=new WeakMap()
let statNote=''
// stan karty z silnika (ATK / DEF ▲▼) dla nowego wyglądu karty; ustawiany razem ze statNote
let statLive=null
let picked=null,pickedBlock=null,endFilter=null,endSort='count',endTower='all',endShown=24,endOrigin='all',psctOff=new Set(),psctOpen=false
try{psctOff=new Set(JSON.parse(localStorage.getItem('tcg12.psct')||'[]'))}catch{}

// ───── Obrazki ─────
async function artRefresh(){
 if(!window.tcgToken)return null
 try{
   const r=await desktopAPI('images')
   art.small=new Set(r.have.small);art.full=new Set(r.have.full);art.cropped=new Set(r.have.cropped);art.dir=r.dir;art.source=r.source
   return r
 }catch{return null}
}
function cardImage(id,full){
 if(photos.has(id))return photos.get(id)
 const own=dirImage(id,full?['full','small']:['small','full'])
 if(own)return own
 if(full&&art.full.has(id))return '/img/full/'+id+'.jpg'
 return art.small.has(id)?'/img/small/'+id+'.jpg':null
}
// Talia (Main, Extra, Side) oraz karty rywala używane w testach.
function artIds(){return [...new Set([...deck.deck.main,...deck.deck.extra,...deck.deck.side,...base.traps,12580477,18144506])]}
function artButton(){
 const b=$('art')
 if(!window.tcgToken){b.textContent='Obrazki kart';return}
 const missing=artIds().filter(id=>!art.small.has(id)&&!photos.has(id)&&!dirHas(id,['small','full'])).length
 b.textContent=missing?'Pobierz obrazki talii':'Obrazki kart ✓'
}
function artImport(parent){
 el(parent,'h3','Własne grafiki z dysku')
 el(parent,'p','Wybierz pliki PNG, JPG lub WebP. Użyj nazwy 87209160.png dla całej karty lub 87209160.art.png dla samej ilustracji na arenę. Własne pliki mają pierwszeństwo do zamknięcia strony.')
 const images=el(parent,'input');images.type='file';images.accept='image/png,image/jpeg,image/webp';images.multiple=true
 images.setAttribute('aria-label','Własne grafiki kart')
 images.onchange=()=>{
   let n=0
   for(const file of images.files){
     const m=file.name.match(/^(\d+)(\.art)?\.(png|jpe?g|webp)$/i)
     if(!m)continue
     const id=Number(m[1]),target=m[2]?art.illustrations:photos
     if(target.has(id))URL.revokeObjectURL(target.get(id))
     target.set(id,URL.createObjectURL(file));n++
   }
   close();draw();toast('Wczytane grafiki: '+n)
 }
 imgdirSection(parent)
}
// ───── Katalog z grafikami (studio-imgdir.js): indeks kod → plik, URL-e leniwie i z limitem ─────
let imgdir=null,imgdirJob=null,imgdirView=null,imgdirRevision=0,imgdirRestoring=false
const imgdirUrl=imgdirUrls({limit:1000,create:f=>URL.createObjectURL(f),revoke:u=>URL.revokeObjectURL(u)})
const imgdirIdle=()=>new Promise(f=>setTimeout(f))
function dirImage(id,order){const f=imgdirPick(imgdir,id,order);return f?imgdirUrl.get(f):null}
function dirHas(id,order){return !!imgdirPick(imgdir,id,order)}
// Zapamiętany uchwyt katalogu (tylko showDirectoryPicker): baza IndexedDB z jednym wpisem.
function imgdirDb(mode,act){
 return new Promise((ok,fail)=>{
   const q=indexedDB.open('tcg-imgdir',1)
   q.onupgradeneeded=()=>q.result.createObjectStore('dir')
   q.onerror=()=>fail(q.error)
   q.onsuccess=()=>{
     const db=q.result,t=db.transaction('dir',mode),r=act(t.objectStore('dir'))
     t.oncomplete=()=>{db.close();ok(r.result)}
     t.onerror=t.onabort=()=>{db.close();fail(t.error)}
   }
 })
}
function imgdirSummary(x){
 const s=imgdirStats(x),layout={app:'format aplikacji',sub:'jeden podfolder',flat:'płaski folder',mixed:'układ mieszany'}[s.layout]
 return 'Katalog „'+x.name+'” ('+layout+') • karty '+artCount(s.cards)+' · całe '+artCount(s.full)+' · ilustracje '+artCount(s.art)+' · miniatury '+artCount(s.small)+
   ' · pominięte '+artFiles(s.skipped)+' z nazwą spoza formatu'+(s.clash?' · niejednoznaczne '+artCount(s.clash):'')+(s.broken?' · nieczytelne '+artCount(s.broken):'')
}
async function imgdirLoad(entries,name,handle,{silent=false}={}){
 imgdirJob?.abort()
 const job=imgdirJob=new AbortController(),say=(t,cls='muted')=>imgdirView?.say(t,cls)
 imgdirView?.render()
 try{
   const next=await imgdirIndex(entries,{name,pause:imgdirIdle,signal:job.signal,progress:n=>say('Zindeksowano '+artFiles(n)+'…')})
   await imgdirResolve(next,{pause:imgdirIdle,signal:job.signal,progress:(n,t)=>say('Zindeksowano '+artFiles(next.files)+' · otwieram '+artCount(n)+' z '+artCount(t)+'…')})
   if(job.signal.aborted||imgdirJob!==job)return
   imgdirUrl.clear();imgdir=next
   if(handle)await imgdirDb('readwrite',s=>s.put(handle,'dir')).catch(()=>{})
   say(imgdirSummary(next))
   draw();if(!silent)toast('Katalog z grafikami: '+artCount(imgdirStats(next).cards)+' kart')
 }catch(e){
   say(job.signal.aborted?'Przerwano indeksowanie. Poprzedni katalog działa bez zmian.':'Nie udało się odczytać katalogu: '+e.message,job.signal.aborted?'muted':'err')
 }finally{if(imgdirJob===job)imgdirJob=null;imgdirView?.render()}
}
// Przywrócenie nie prosi o uprawnienia. Przeglądarka wymaga gestu użytkownika,
// gdy dostęp do zapamiętanego katalogu wygasł.
async function imgdirRestore(){
 if(imgdir||imgdirJob||imgdirRestoring||typeof indexedDB==='undefined')return
 imgdirRestoring=true
 const revision=imgdirRevision
 try{
  const saved=await imgdirDb('readonly',s=>s.get('dir'))
  if(!saved||typeof saved.queryPermission!=='function'||await saved.queryPermission({mode:'read'})!=='granted')return
  if(revision!==imgdirRevision||imgdir||imgdirJob)return
  await imgdirLoad(imgdirWalk(saved),saved.name,saved,{silent:true})
 }catch{}finally{imgdirRestoring=false;imgdirView?.render()}
}
function imgdirSection(parent){
 const app=!!window.tcgToken
 const how=imgdirSupport({userAgent:navigator.userAgent,mobile:navigator.userAgentData?.mobile,touch:navigator.maxTouchPoints,
   picker:typeof window.showDirectoryPicker==='function',directory:'webkitdirectory' in HTMLInputElement.prototype})
 // W aplikacji z kolejką folder danych działa sam, więc wybór katalogu jest zwinięty.
 const box=el(parent,app?'details':'div',null,'imgdir')
 if(app){el(box,'summary','Cały katalog z grafikami');box.open=!!(imgdir||imgdirJob)}
 if(!how){
   el(box,'p','Ta przeglądarka nie pozwala wskazać katalogu (zwykle telefon lub tablet). Wybierz pojedyncze pliki powyżej'+(app?'. Obrazki zapisane przez aplikację na komputerze widać tu i tak.':'.'),'muted')
   return
 }
 el(box,'p',(app?'Obrazki z folderu '+(art.dir||'danych aplikacji')+' aplikacja pokazuje sama. Inny katalog wskaż tylko wtedy, gdy grafiki leżą gdzie indziej: ':'Możesz też wskazać cały katalog: ')+
   'folder images z danych aplikacji (np. %LOCALAPPDATA%\\TCG-Explorer\\images albo \\\\wsl.localhost\\Ubuntu-22.04\\home\\<użytkownik>\\.local\\share\\TCG-Explorer\\images), jeden z jego podfolderów cropped, full lub small albo folder z plikami 87209160.png i 87209160.art.png. Strona tylko czyta pliki z dysku: nic nie pobiera z sieci i niczego nie kopiuje do pamięci przeglądarki.')
 el(box,'p',how==='handle'?'Przeglądarka zapamięta katalog i wczyta go w tle, gdy dostęp jest nadal przyznany. Jeśli dostęp wygasł, użyj przycisku zapamiętanego katalogu.'
   :'W tej przeglądarce katalog działa do zamknięcia strony. Pytanie o „przesłanie” plików to zgoda na odczyt: pliki nie opuszczają komputera.','muted')
 const input=el(box,'input');input.type='file';input.webkitdirectory=true;input.multiple=true;input.hidden=true
 input.setAttribute('aria-label','Katalog z grafikami kart')
 input.onchange=()=>{
   const files=[...input.files];input.value=''
   if(files.length)imgdirLoad((function*(){for(const f of files)yield {path:f.webkitRelativePath||f.name,src:f}})(),(files[0].webkitRelativePath||'').split('/')[0]||'katalog',null)
 }
 const actions=el(box,'div',null,'flex')
 const status=el(box,'p',imgdir?imgdirSummary(imgdir):'','muted');status.setAttribute('role','status')
 const view=imgdirView={say(t,cls){status.textContent=t;status.className=cls},render}
 async function remembered(h){
   try{
     if(await h.queryPermission({mode:'read'})!=='granted'&&await h.requestPermission({mode:'read'})!=='granted'){view.say('Brak zgody na odczyt katalogu.','err');return}
   }catch(e){view.say('Nie można otworzyć katalogu: '+e.message,'err');return}
   imgdirLoad(imgdirWalk(h),h.name,h)
 }
 async function render(){
   const saved=how==='handle'&&!imgdirJob?await imgdirDb('readonly',s=>s.get('dir')).catch(()=>null):null
   if(imgdirView!==view)return
   actions.replaceChildren()
   if(imgdirJob){button(actions,'Przerwij',()=>imgdirJob?.abort());return}
   button(actions,'Wybierz katalog',async()=>{
     imgdirRevision++
     if(how==='input'){input.click();return}
     let h
     try{h=await window.showDirectoryPicker({id:'tcg-images',mode:'read'})}
     catch(e){if(e.name!=='AbortError')view.say(e.message,'err');return}
     imgdirLoad(imgdirWalk(h),h.name,h)
   },imgdir?'plain':'primary')
   if(saved&&!imgdir)button(actions,'Użyj zapamiętanego katalogu „'+saved.name+'”',()=>remembered(saved),'primary')
   if(saved||imgdir)button(actions,'Zapomnij katalog',async()=>{
     imgdirRevision++
     await imgdirDb('readwrite',s=>s.delete('dir')).catch(()=>{})
     imgdirUrl.clear();imgdir=null
     view.say('Katalog zapomniany.');render();draw()
   },'plain')
 }
 render()
}
async function artWatch(update){
 for(;;){
   const r=await desktopAPI('images')
   update(r.status)
   if(r.status.state!=='running'){await artRefresh();return r.status}
   await new Promise(f=>setTimeout(f,500))
 }
}
function artSummary(s){
 const head={done:'Gotowe',cancelled:'Przerwano',failed:'Zatrzymano',running:'Pobieranie',idle:''}[s.state]
 return head+' • '+s.done+' / '+s.total+' · nowe '+s.saved+' · już na dysku '+s.cached+' · brak w źródle '+s.missing+(s.bytes?' · '+(s.bytes/1048576).toFixed(1).replace('.',',')+' MB':'')
}
async function artDialog(options={}){
 modal('Obrazki kart')
 if(!window.tcgToken){
   el(c,'p','Ta kopia działa bez procesu Node, więc niczego nie pobiera z sieci. Karty pokazujemy jako schematyczne kafelki albo z grafik, które wczytasz sam poniżej.')
   el(c,'p','Automatyczne pobieranie działa tylko w aplikacji z kolejką (Start.cmd lub Start.sh). Przeglądarka nie może zapisać obrazków z YGOPRODeck we własnej pamięci, bo serwer obrazków nie wysyła nagłówków CORS, a wyświetlanie ich wprost z cudzego serwera (hotlinkowanie) jest tam zabronione.','muted')
   artImport(c);return
 }
 const info=await artRefresh()
 if(!$('modal').open)return
 c.replaceChildren()
 if(!info){el(c,'p','Nie można połączyć się z procesem aplikacji.','err');return}
 const ids=options.duelIds||artIds(),have=ids.filter(id=>art.small.has(id)).length,haveFull=ids.filter(id=>art.full.has(id)).length
 el(c,'p','Aplikacja może pobrać obrazki kart tej talii z '+info.source.name+' ('+info.source.host+') i zapisać je na tym komputerze. To jedyna funkcja, która łączy się z internetem, i działa tylko po kliknięciu przycisku poniżej.')
 const list=el(c,'ul',null,'learnwhy')
 for(const s of [options.aiOnly?'Zakres • talia AI. Wczytaj plik YDK, aby dołączyć karty gracza.':options.duelIds?'Zakres • obie talie pojedynku (Main, Extra i Side), łącznie '+ids.length+' różnych kart.':'Zakres • Main, Extra i Side Deck talii „'+deck.title+'” oraz karty rywala z testów (handtrapy, Raigeki, Harpie’s Feather Duster): '+ids.length+' kart.',
   'Na dysku jest '+have+' małych i '+haveFull+' pełnych obrazków z tego zestawu. Każdy plik pobieramy raz, po kolei, najwyżej kilka zapytań na sekundę.',
   'Do źródła trafia tylko numer karty w adresie pliku. Nie wysyłamy talii, linii ani wyników.',
   'Pliki leżą w '+info.dir+' i nie są częścią aplikacji ani repozytorium. Ilustracje należą do ich właścicieli.'])el(list,'li',s)
 const showArt=el(c,'label',null,'check')
 const cropped=el(showArt,'input');cropped.type='checkbox';cropped.checked=true
 showArt.append(' Pobierz też ilustracje bez ramek do prezentacji na arenie (na dysku '+ids.filter(id=>art.cropped.has(id)).length+' z '+ids.length+')')
 const row=el(c,'label',null,'check')
 const full=el(row,'input');full.type='checkbox'
 row.append(' Pobierz też pełne obrazki do podglądu karty (ok. 150–200 KB każdy, małe mają ok. 30 KB)')
 const bar=el(c,'progress');bar.hidden=true
 const status=el(c,'p','','muted');status.setAttribute('role','status')
 const actions=el(c,'div',null,'flex')
 const start=button(actions,'Pobierz obrazki talii',async()=>{
   try{await desktopAPI('images-start',{ids,full:full.checked,cropped:cropped.checked,retry:again.checked});follow()}
   catch(e){status.textContent=e.message;status.className='err'}
 },'primary')
 const stopper=button(actions,'Przerwij',()=>desktopAPI('images-cancel').catch(()=>{}))
 stopper.hidden=true
 const retry=el(c,'label',null,'check')
 const again=el(retry,'input');again.type='checkbox'
 retry.append(' Sprawdź ponownie karty, których wcześniej nie było w źródle')
 el(c,'p','Zamknięcie tego okna nie przerywa pobierania. Zasady źródła: '+info.source.rules,'muted')
 artImport(c)
 async function follow(){
   start.disabled=true;stopper.hidden=false;bar.hidden=false;status.className='muted'
   try{
     const s=await artWatch(s=>{bar.max=s.total||1;bar.value=s.done;status.textContent=artSummary(s)})
     status.textContent=artSummary(s)+(s.error?' · '+s.error:'')
     if(s.error)status.className='err'
   }catch(e){status.textContent=e.message;status.className='err'}
   start.disabled=false;stopper.hidden=true
   if(!$('modal').open||status.isConnected)draw()
 }
 if(info.status.state==='running')follow()
 else if(info.status.total)status.textContent='Ostatnie pobieranie • '+artSummary(info.status)+(info.status.error?' · '+info.status.error:'')
}
async function artOne(id,note){
 try{
   await desktopAPI('images-start',{ids:[id],full:true,cropped:true,retry:true})
   const s=await artWatch(()=>{})
   if(s.error)toast(s.error)
   else if(!art.small.has(id))toast('Źródło nie ma obrazka tej karty.')
   draw()
   if($('modal').open&&note.isConnected)cardInfo(id)
 }catch(e){toast(e.message)}
}
// Wszystkie obrazki (edytor talii): oszacowanie, start po potwierdzeniu, postęp. Pobiera proces Node w tle, więc zamknięcie okna niczego nie przerywa.
const ART_ALL_OFFLINE='Pobieranie wszystkich obrazków działa tylko w aplikacji z kolejką: uruchom Start.cmd (Windows), Start.sh (Linux i macOS) albo node desktop.js. Ta kopia strony działa bez procesu Node, więc niczego nie pobiera z sieci.'
const artSize=b=>b>=1073741824?(b/1073741824).toFixed(1).replace('.',',')+' GB':(b/1048576).toFixed(b<10485760?1:0).replace('.',',')+' MB'
const artCount=n=>n.toLocaleString('pl-PL')
const artFiles=n=>artCount(n)+(n===1?' plik':n%10>=2&&n%10<=4&&(n%100<12||n%100>14)?' pliki':' plików')
function artAllSummary(s){
 const head={done:'Gotowe',cancelled:'Anulowano',failed:'Zatrzymano',running:s.waiting?'Czekam '+Math.round(s.waiting/1000)+' s po odmowie źródła':'Pobieranie',interrupted:'Przerwane',idle:''}[s.state]
 return head+' • pobrano '+artCount(s.saved)+' · zostało '+artCount(s.total-s.done)+' · błędy '+artCount(s.errors||0)+' · już na dysku '+artCount(s.cached)+' · brak w źródle '+artCount(s.missing)+(s.bytes?' · '+artSize(s.bytes):'')
}
async function artAll(){
 modal('Wszystkie obrazki kart')
 if(!window.tcgToken){
  el(c,'p',ART_ALL_OFFLINE)
  el(c,'p','Własne grafiki z dysku wczytasz w „Obrazki kart” pod wyborem talii.','muted')
  return
 }
 const box=el(c,'div')
 el(box,'p','Liczę karty i pliki na dysku…','muted').setAttribute('role','status')
 let info
 try{info=await desktopAPI('images-plan')}catch(e){if(box.isConnected){box.replaceChildren();el(box,'p','Nie można połączyć się z procesem aplikacji. '+e.message,'err')}return}
 if(!box.isConnected)return
 box.replaceChildren()
 el(box,'p','Aplikacja pobierze z '+info.source.name+' ('+info.source.host+') obrazki wszystkich kart z bazy aplikacji i zapisze je na tym komputerze. Pliki już zapisane pomijamy, więc przerwane pobieranie można wznowić bez zaczynania od nowa.')
 const pick=el(box,'div')
 const opt=text=>{const row=el(pick,'label',null,'check'),i=el(row,'input');i.type='checkbox';row.append(' '+text);return i}
 const cropped=opt('Także ilustracje bez ramek do prezentacji na arenie'),full=opt('Także pełne obrazki do podglądu karty'),again=opt('Sprawdź ponownie karty, których wcześniej nie było w źródle')
 const facts=el(box,'ul',null,'learnwhy')
 const bar=el(box,'progress');bar.hidden=true
 const status=el(box,'p','','muted');status.setAttribute('role','status')
 const actions=el(box,'div',null,'flex')
 const go=button(actions,'Pobierz',()=>launch({full:full.checked,cropped:cropped.checked,retry:again.checked}),'primary')
 const resume=button(actions,'Wznów pobieranie',()=>launch({full:info.bulk.sizes.includes('full'),cropped:info.bulk.sizes.includes('cropped'),retry:!!info.bulk.retry}))
 const stopper=button(actions,'Anuluj',async()=>{stopper.disabled=true;try{await desktopAPI('images-cancel')}catch(e){status.textContent=e.message;status.className='err'}})
 el(box,'p','Jedno zapytanie naraz, najwyżej '+Math.round(1000/info.plan.gap)+' na sekundę (źródło dopuszcza 20). Po odmowie (HTTP 429 lub 5xx) czekamy i ponawiamy, a po serii błędów z rzędu pobieranie się zatrzymuje. Zamknięcie tego okna ani edytora nie przerywa pobierania. Do źródła trafia tylko numer karty w adresie pliku. Pliki: '+info.dir+'. Zasady źródła: '+info.source.rules,'muted')
 function show(){
  const p=info.plan,parts=Object.entries(p.sizes),need=parts.reduce((a,[,x])=>a+x.need,0),cached=parts.reduce((a,[,x])=>a+x.cached,0)
  const known=parts.reduce((a,[,x])=>a+x.missing,0),unknown=parts.some(([,x])=>x.need&&x.bytes==null),bytes=parts.reduce((a,[,x])=>a+(x.bytes||0),0)
  const label={small:'małe',cropped:'bez ramek',full:'pełne'}
  facts.replaceChildren()
  for(const s of ['Karty w bazie • '+artCount(p.cards)+', w tym '+artCount(p.upcoming)+' zapowiedzi z kodami 9-cyfrowymi. Źródło ma obrazki także dla zapowiedzi; brakujące pomijamy bez błędu i liczymy jako „brak w źródle”.',
   'Na dysku • '+artCount(cached)+' z '+artCount(parts.length*p.cards)+' plików'+(known?' · wcześniej brak w źródle '+artCount(known):'')+'.',
   'Do pobrania • '+artFiles(need)+(need?', ok. '+(unknown?'? (brak próbek)':artSize(bytes)):'')+'. Średni plik: '+parts.filter(([,x])=>x.avg).map(([k,x])=>label[k]+' '+Math.round(x.avg/1024)+' KB ('+(x.from==='disk'?'z '+artFiles(x.n)+' na dysku':'z '+x.n+' próbek')+')').join(' · '),
   'Czas • co najmniej ok. '+artCount(Math.ceil(need*p.gap/60000))+' min.'])el(facts,'li',s)
  go.textContent=need?'Pobierz '+artFiles(need):'Wszystko już na dysku'
  go.disabled=!need||info.status.state==='running'
 }
 function idle(){
  const s=info.status,running=s.state==='running',b=info.bulk
  pick.hidden=running;stopper.hidden=!running;stopper.disabled=false;bar.hidden=!running
  resume.hidden=running||!b
  if(b&&!running){resume.textContent='Wznów pobieranie ('+artCount(b.total-b.done)+' z '+artCount(b.total)+' do sprawdzenia)';status.textContent=artAllSummary(b)+(b.error?' · '+b.error:'');status.className=b.error?'err':'muted'}
  show()
 }
 async function replan(){
  go.disabled=true
  try{info=await desktopAPI('images-plan',{full:full.checked,cropped:cropped.checked,retry:again.checked})}catch(e){status.textContent=e.message;status.className='err';return}
  if(box.isConnected)idle()
 }
 for(const i of [cropped,full,again])i.onchange=replan
 async function launch(options){
  go.disabled=resume.disabled=true
  try{info.status=(await desktopAPI('images-all',options)).status;follow()}
  catch(e){status.textContent=e.message;status.className='err';go.disabled=resume.disabled=false}
 }
 async function follow(){
  resume.disabled=stopper.disabled=false;status.className='muted'
  for(;;){
   const s=info.status
   pick.hidden=true;stopper.hidden=false;bar.hidden=false;go.disabled=true;resume.hidden=true
   bar.max=s.total||1;bar.value=s.done
   status.textContent=s.kind==='all'?artAllSummary(s):'Trwa pobieranie obrazków talii • '+artSummary(s)
   if(s.state!=='running')break
   await new Promise(f=>setTimeout(f,700))
   if(!box.isConnected)return
   try{Object.assign(info,await desktopAPI('images-status'))}catch(e){status.textContent=e.message;status.className='err';return}
  }
  await artRefresh()
  if(!box.isConnected)return
  await replan()
  if(!box.isConnected)return
  const s=info.status
  status.textContent=(s.kind==='all'?artAllSummary(s):artSummary(s))+(s.error?' · '+s.error:'')
  status.className=s.error?'err':'muted'
 }
 if(info.status.state==='running')follow()
 else idle()
}

// ───── Kafelki i miniatury ─────
function tileKind(x){
 const type=x?.type||0
 return type&2?['SPELL','#60d8b8']:type&4?['TRAP','#ef89bd']:type&0x4000000?['LINK '+x.level,'#79b6ff']:type&0x2000?['SYN','#ddeaff']:type&0x800000?['XYZ','#b5baff']:type&64?['FUS','#d0a4ff']:['LV '+(x?.level||'?'),'#f6b971']
}
const initials=id=>nm(id).split(/[\s-]/).filter(Boolean).slice(0,3).map(w=>w[0]).join('')
function tileFace(node,id,full){
 const src=cardImage(id,full)
 if(src){
   const img=el(node,'img');img.alt='';img.loading='lazy';img.decoding='async'
   // brak pliku lub uszkodzony obraz: wracamy do schematycznego kafelka
   img.onerror=()=>{img.remove();node.classList.remove('art');node.prepend(Object.assign(document.createElement('em'),{textContent:initials(id)}))}
   img.src=src
   node.classList.add('art')
 }else el(node,'em',initials(id))
}
// loc: strefa karty (4 potwory, 8 S/T); bez niej kafelek jest zawsze pionowy (ręka, listy).
function tile(parent,id,pos=0,loc=0){
 const [t,color]=tileKind(cardOf(id)),pose=boardPose(pos,loc)
 const b=button(parent,'',()=>cardInfo(id),'tile'+pose.cls+(id===picked?' sel':''))
 b.style.setProperty('--tile',color)
 b.dataset.id=id
 b.title=nm(id)+pose.word
 b.setAttribute('aria-label',b.title)
 tileFace(b,id)
 el(b,'i',pos&10?'SET':t)
 el(b,'strong',nm(id))
 return b
}
// Strzałki Link na potworach Link w strefach potworów planszy (area), w układzie stołu z boardLinks (strona bottom u dołu).
// Strzałka wskazująca zajętą strefę potworów (którejkolwiek strony) jest zapalona. Osobny element w komórce siatki karty, jak
// pasek statystyk: wystaje poza kartę, nie obraca się z obrazkiem karty rywala i chowa się z kartą na czas animacji (node._links).
function linkArrows(area,bottom=0){
 const busy=k=>[...area.querySelectorAll('[data-zone="'+k+'"],[data-alias="'+k+'"]')].some(n=>n.classList.contains('tile')||n.classList.contains('trainback'))
 for(const n of area.querySelectorAll('.tile[data-zone]')){
   const at=/^(\d):4:(\d)$/.exec(n.dataset.zone),c=at&&motionCard(Number(n.dataset.id))
   if(!c||!(c.type&0x4000000)||!c.link_marker)continue
   const links=boardLinks(Number(at[1]),Number(at[2]),c.link_marker,bottom),lit=links.filter(l=>l.to&&busy(l.to.p+':4:'+l.to.seq))
   const box=el(n.parentNode,'div',null,'links')
   box.style.gridColumn=n.style.gridColumn;box.style.gridRow=n.style.gridRow
   box.setAttribute('aria-hidden','true')
   for(const l of links)el(box,'i',null,'lk '+l.at+(lit.includes(l)?' on':''))
   n._links=box
   n.title+=' · strzałki Link: '+links.length+(lit.length?', wskazują zajęte strefy: '+lit.length:'')
   n.setAttribute('aria-label',n.title)
 }
}
// Pasek statystyk karty na polu (ATK / DEF, poziom, znaczniki; części z boardStatParts). Osobny element w tej samej
// komórce siatki, zaraz po kafelku: nie obraca się z kartą w obronie i znika razem z nią na czas animacji (.mo-hold+.stat).
// Te same dane idą do podpowiedzi kafelka i do panelu karty po kliknięciu (na telefonie podpowiedzi nie ma).
function statStrip(node,st,pos){
 const parts=boardStatParts(st,pos,nm)
 if(!parts.length)return null
 const bar=el(node.parentNode,'div',null,'stat')
 bar.style.gridColumn=node.style.gridColumn;bar.style.gridRow=node.style.gridRow
 bar.setAttribute('aria-hidden','true')
 for(const p of parts)el(bar,'span',p.t,p.cls+(p.dir>0?' up':p.dir<0?' down':p.dir===0?' chg':'')+(p.off?' off':''))
 const tip=parts.map(p=>p.tip).join(' · ')
 node.title+=' · '+tip
 node.setAttribute('aria-label',node.title)
 const show=node.onclick
 node.onclick=e=>{statNote=(st.base?'Wartości z bazy kart • ':'Na polu • ')+tip;statLive={st,pos};try{show?.(e)}finally{statNote='';statLive=null}}
 return bar
}
// Miniatura bez interakcji, do list i przycisków.
function thumb(parent,id,down,cls){
 const s=el(parent,'span',null,'thumb'+(down?' hiddenCard':'')+(cls?' '+cls:''))
 s.style.setProperty('--tile',tileKind(cardOf(id))[1])
 s.title=nm(id)+(down?' · zakryta':'')
 tileFace(s,id)
 return s
}
function thumbs(parent,ids,cls){
 const row=el(parent,'span',null,'thumbs'+(cls?' '+cls:''))
 for(const id of ids)thumb(row,id)
 return row
}
// Lista opcji wyboru kart: przy kartach obu stron sekcje „Twoje karty” / „Karty rywala” (card-side.js sideGroups).
// Kolejność na ekranie może się zmienić, ale każda opcja wysyła swoją odpowiedź; render(box,o) zwraca przycisk opcji.
function sideList(parent,list,render){
 for(const g of sideGroups(list)){
   let box=parent
   if(g.title){
     box=el(parent,'div',null,'sidegroup side-'+(g.key||'rest'))
     box.setAttribute('role','group');box.setAttribute('aria-label',g.title)
     el(box,'div',g.title+' · '+g.items.length,'sidehead').setAttribute('aria-hidden','true')
   }
   for(const o of g.items)sideMark(render(box,o),o)
 }
}
// Wybór kilku kart (card-pick.js): klik zaznacza albo odznacza kartę, licznik mówi, ile wybrano (przy sumie także sumę),
// a „Zatwierdź” działa tylko przy zestawie, który jest opcją silnika. Zatwierdzenie wysyła tę opcję (ten sam indeks / id co dotąd).
// key: obiekt pytania (zaznaczenie przetrwa przerysowanie i jest wspólne dla panelu i okna); confirm(option,set); free(set): zestaw
// spoza listy, który strona zapisze inaczej (freeText: co się wtedy stanie); change(has): po każdej zmianie (ramki kart na planszy). Zwraca toggle(i) i has(i).
const pickChosen=new WeakMap(),pickViews=new WeakMap()
const PICK_HINT={card:'Kliknij karty, aby je zaznaczyć lub odznaczyć, potem zatwierdź wybór.',tribute:'Zaznacz potwory do poświęcenia, potem zatwierdź.',sum:'Zaznacz karty, których wartości dają wymaganą sumę, potem zatwierdź.'}
function pickBox(parent,key,spec,options,{confirm,free,freeText,change}={}){
 if(!pickChosen.has(key)){pickChosen.set(key,new Set());pickViews.set(key,new Set())}
 const chosen=pickChosen.get(key),views=pickViews.get(key)
 const box=el(parent,'div',null,'cardpick')
 el(box,'p',PICK_HINT[spec.kind],'muted')
 const count=el(box,'strong',null,'pickcount');count.setAttribute('role','status')
 const list=el(box,'div',null,'picklist'),buttons=new Map()
 const label=c=>(c.code?nm(c.code):'Zakryta karta')
 const twins=new Map()
 for(const c of spec.cards){const k=label(c)+'|'+c.sides[0].place;twins.set(k,(twins.get(k)||0)+1)}
 sideList(list,spec.cards,(row,c)=>{
   const b=button(row,'',()=>toggle(c.i),'manualopt pickopt')
   if(c.code){thumbs(b,[c.code]);b.dataset.card=c.code}
   else el(el(b,'span',null,'thumbs'),'span',null,'thumb hiddenCard').title='Zakryta karta'
   const place=c.sides[0].place,twin=twins.get(label(c)+'|'+place)>1&&!(c.at[1]&12)
   const value=c.value?(spec.kind==='sum'?' · wartość '+c.value.join(' albo '):c.value[0]>1?' · liczy się za '+c.value[0]:''):''
   el(b,'span',label(c)+' · '+place+(!twin?'':c.at[1]===1?' · kopia '+(spec.cards.filter(x=>label(x)===label(c)&&x.sides[0].place===place).indexOf(c)+1):' nr '+(c.at[2]+1))+value)
   buttons.set(c.i,b)
   return b
 })
 const why=el(box,'p',null,'muted pickwhy')
 const bar=el(box,'div',null,'flex pickbar')
 const ok=button(bar,'Zatwierdź',()=>{const r=check();if(r.ok)confirm(r.option,r.set)},'primary')
 const clear=button(bar,'Wyczyść',()=>{chosen.clear();list.querySelector('.pickopt')?.focus({preventScroll:true});syncAll()},'plain')
 const check=()=>pickCheck(spec,options,[...chosen],free)
 const sync=()=>{
   const r=check()
   count.textContent=r.text
   why.textContent=r.ok?(r.option?'Gotowe do zatwierdzenia'+(r.option.label.includes(' · ')?': '+r.option.label.replace(/^.*? · /,''):'')+(r.same?' (ta sama karta z tej samej strefy co zaznaczona)':''):freeText||'Zestawu nie ma wśród 48 gotowych opcji: zapisze się jako wybór tych kart.'):r.why
   why.classList.toggle('err',!r.ok&&r.n>0)
   ok.disabled=!r.ok;clear.disabled=!r.n
   for(const [i,b] of buttons){b.setAttribute('aria-pressed',String(chosen.has(i)));b.classList.toggle('picked',chosen.has(i))}
   change?.(i=>chosen.has(i))
 }
 const syncAll=()=>{for(const f of [...views]){if(f.box.isConnected)f();else views.delete(f)}}
 sync.box=box;views.add(sync)
 const toggle=i=>{if(chosen.has(i))chosen.delete(i);else chosen.add(i);syncAll()}
 sync()
 return {toggle,has:i=>chosen.has(i),sync:syncAll}
}
// Oznaczenie przycisku opcji: ramka w kolorze strony i plakietka z tekstem („rywal”, „przejęta · karta rywala”), bez kodów kart.
function sideMark(b,o){
 const side=sideOf(o),tag=sideTag(o)
 if(side==='foe'||side==='both')b.classList.add('side-'+side)
 if(o.sides?.some(s=>s.ownerMine!=null))b.classList.add('side-taken')
 if(tag)el(b,'span',tag,'sidetag')
}
// Pole w miniaturze: rząd potworów i rząd S/T. progress: wynik boardProgress albo nic.
function miniBoard(parent,frame,progress){
 const box=el(parent,'span',null,'mini')
 const left=progress?progress.slice():null
 const names=[]
 for(const [zone,slots,label] of [['m',frame.m,'M'],['s',frame.s,'S/T']]){
   const cards=(slots||[]).filter(Boolean)
   const row=el(box,'span',null,'minirow')
   el(row,'small',label)
   if(!cards.length)el(row,'span','—','muted')
   for(const [id,pos] of cards){
     const down=!!(pos&10)
     let got=''
     if(left){
       const i=left.findIndex(([k])=>k===zone+id+(down?'-':'+'))
       const hit=i<0?left.findIndex(([k])=>k.slice(0,-1)===zone+id):i
       if(hit>=0){got=left[hit][1]?'got':'todo';left.splice(hit,1)}
     }
     thumb(row,id,down,got)
     names.push(nm(id)+(down?' (zakryta)':''))
   }
 }
 box.setAttribute('role','img')
 box.setAttribute('aria-label','Pole • '+(names.join(', ')||'puste'))
 return box
}

// ───── PSCT ─────
function psctToggle(key){
 if(psctOff.has(key))psctOff.delete(key);else psctOff.add(key)
 try{localStorage.setItem('tcg12.psct',JSON.stringify([...psctOff]))}catch{}
 for(const node of document.querySelectorAll('.psct'))psctFill(node,node.psctCard)
 for(const node of document.querySelectorAll('.psct-legend'))psctLegendFill(node)
 for(const node of document.querySelectorAll('.c2wrap'))node.trRender?.()
}
function psctFill(box,x){
 box.psctCard=x
 box.replaceChildren()
 // psctData: gotowa struktura tłumaczenia (bloki i typy z oryginału); psctLabels: etykiety plakietek w języku tłumaczenia
 const info=psctInfo(),r=box.psctData||parsePsct(x?.text||'',x?.type||0),names=box.psctLabels||TR_PSCT_EN,english=names===TR_PSCT_EN
 const part=new Map(info.parts.map(p=>[p[0],p])),cat=new Map(info.cats.map(k=>[k[0],k]))
 const catName=k=>names?.cats?.[k]||cat.get(k)[1]
 if(english)for(const [id,[mark,label]] of Object.entries(C2_MARK_EN))part.set(id,[id,label,mark,label])
 if(!x?.text){el(box,'p','Brak opisu w bazie.','muted');return}
 if(r.speed&&!psctOff.has('quick')){
   const note=el(box,'p',null,'psct-note')
   el(note,'span','⚡ '+(names?.speed?.[r.speed]||{trap:'Karta pułapka',counter:'Counter Trap',quickplay:'Quick-Play Spell'}[r.speed]),'psct-chip c-quick')
   note.append(english?(r.speed==='counter'?' Spell Speed 3':' Spell Speed 2'):r.speed==='counter'?' Spell Speed 3: odpowiedzieć może tylko inna Counter Trap.':' Spell Speed 2: można aktywować w odpowiedzi, także w turze rywala'+(r.speed==='trap'?' (po turze, w której została zakryta).':' (z ręki tylko we własnej turze).'))
 }
 if(r.legacy)el(box,'p',english?'Pre-PSCT text. Effect parts may be ambiguous.':'Tekst sprzed PSCT: bez dwukropków i średników nie da się pewnie rozdzielić warunku, kosztu i efektu, więc zdania aktywowane zostają bez koloru.','psct-note')
 const groups=new Map()
 let extra=0
 for(const s of r.segments){
   if(s.kind==='break')continue
   const id=s.effect<0?'x'+extra:s.effect
   if(!groups.has(id))groups.set(id,[])
   groups.get(id).push(s)
   if(s.effect<0&&s.text.trim())extra++
 }
 for(const [id,list] of groups){
   if(!list.some(s=>s.text.trim()))continue
   const b=r.blocks.find(b=>b.id===id)
   const used=id===box.psctUsed
   const node=el(box,'div',null,'psct-block'+(b?' k-'+b.kind:'')+(used?' used':''))
   if(used)el(node,'span',english?'USED IN THIS STEP':'UŻYTY W TYM KROKU','psct-used')
   const cats=(b?.cats||[]).filter(k=>k!=='conj'&&!psctOff.has(k))
   if(cats.length){
     const tags=el(node,'span',null,'psct-tags')
     for(const k of cats){
       const chip=el(tags,'span',cat.get(k)[2]+' '+catName(k),'psct-chip c-'+k)
       chip.title=english?catName(k):cat.get(k)[3]
     }
   }
   const line=el(node,'p')
   let last=null
   for(const s of list){
     const p=s.part&&!psctOff.has(s.part)?s.part:null
     const marks=s.cats.filter(k=>!psctOff.has(k))
     if(!p&&!marks.length){line.append(s.text);if(s.text.trim())last=null;continue}
     let host=line
     const title=[]
     if(p){
       host=el(line,'span',null,'pp p-'+p)
       title.push(part.get(p)[1]+': '+part.get(p)[3])
       if(p!==last)el(host,'b',part.get(p)[2],'psct-lab').title=part.get(p)[1]
     }
     last=p
     marks.forEach((k,i)=>{
       host=el(host,'span',null,'pc c-'+k+' u'+Math.min(i,2))
       title.push(english?catName(k):catName(k)+': '+cat.get(k)[3])
     })
     host.append(s.text)
     ;(p?line.lastElementChild:host).title=title.join('\n')
   }
 }
}
function psctText(parent,x,used,data=null,labels=null){
 const box=el(parent,'div',null,'psct'+(data?' trpsct':''))
 box.psctUsed=used??null
 box.psctData=data;box.psctLabels=labels
 psctFill(box,x)
 return box
}
function psctLegendFill(box){
 box.replaceChildren()
 const info=psctInfo(),names=trPsctNames()
 const d=el(box,'details');d.open=psctOpen
 d.ontoggle=()=>{psctOpen=d.open}
 el(d,'summary','Legenda PSCT · włącz lub wyłącz kategorie')
 const row=el(d,'div',null,'flex')
 for(const [key,label,mark,text] of [...info.parts,...info.cats]){
   const on=!psctOff.has(key),isPart=info.parts.some(p=>p[0]===key)
   const b=button(row,'',()=>psctToggle(key),'psct-key')
   b.setAttribute('aria-pressed',String(on))
   b.title=text
   if(isPart)el(b,'b',mark,'psct-lab p-'+key)
   else el(b,'span',mark,'psct-chip c-'+key)
   el(b,'span',names?.cats?.[key]||label,isPart?'pp p-'+key:'pc c-'+key+' u0')
 }
 el(d,'p','Nieoficjalna pomoc w czytaniu tekstu, nie orzeczenie rulingowe. Parser jest heurystyczny: zdanie, którego nie rozpoznaje, zostawia bez koloru. Tło oznacza część efektu, podkreślenie i etykieta kategorię.','muted')
 const list=el(d,'dl',null,'psct-help')
 for(const [key,label,mark,text] of [...info.parts,...info.cats]){el(list,'dt',mark+' '+(names?.cats?.[key]||label));el(list,'dd',text)}
}
function psctLegend(parent){
 const box=el(parent,'div',null,'psct-legend')
 psctLegendFill(box)
 return box
}

// ───── Panel karty ─────
function typeLine(x){
 const t=x.type||0,has=b=>t&b
 if(has(2))return (has(0x10000)?'Quick-Play':has(0x20000)?'Continuous':has(0x40000)?'Equip':has(0x80000)?'Field':has(0x80)?'Ritual':'Normal')+' Spell'
 if(has(4))return (has(0x20000)?'Continuous':has(0x100000)?'Counter':'Normal')+' Trap'
 const kinds=[has(0x40)&&'Fusion',has(0x2000)&&'Synchro',has(0x800000)&&'Xyz',has(0x4000000)&&'Link',has(0x80)&&'Ritual',has(0x1000000)&&'Pendulum',has(0x400000)&&'Toon',has(0x1000)&&'Tuner',has(0x200000)&&'Flip',has(0x20)?'Effect':has(0x10)&&'Normal'].filter(Boolean)
 return kinds.join(' / ')+' Monster · '+(has(0x4000000)?'LINK '+x.level:(has(0x800000)?'Rank ':'Level ')+x.level)+' · ATK '+(x.attack<0?'?':x.attack)+(has(0x4000000)?'':' / DEF '+(x.defense<0?'?':x.defense))
}
function cardPanel(parent,id,roomy,used){
 parent.replaceChildren()
 if(c2Pref.on)return card2Panel(parent,id,roomy,used)
 const x=cardOf(id)
 el(parent,'span','KARTA · ID '+id,'tag')
 card2Switch(parent,id,roomy,used)
 trHeading(parent,id,x)
 if(statNote)el(parent,'p',statNote,'statnote')
 const top=el(parent,'div',null,'cardtop'+(roomy?' roomy':''))
 const src=cardImage(id,true)
 const face=el(top,'div',null,'cardface tile')
 face.style.setProperty('--tile',tileKind(x)[1])
 tileFace(face,id,true)
 if(!src){el(face,'i',tileKind(x)[0]);el(face,'strong',nm(id))}
 const side=el(top,'div',null,'cardside')
 if(window.tcgToken&&!photos.has(id)&&(!art.full.has(id)||!art.cropped.has(id)&&!art.illustrations.has(id))){
   const note=el(side,'p',art.full.has(id)?'Na arenie używany jest fragment karty.':art.small.has(id)?'Podgląd z małego obrazka.':'Brak obrazka tej karty na dysku.','muted')
   button(side,art.full.has(id)?'Pobierz ilustrację na arenę':'Pobierz obrazek tej karty',e=>{e.target.disabled=true;artOne(id,note)}).title='Pobiera obrazek karty i ilustrację z YGOPRODeck na ten komputer'
 }else if(!src){
   if(tab===TRAIN_TAB)button(side,'Wczytaj grafiki z dysku',trainArt,'plain')
   else el(side,'p','Schematyczny kafelek. Grafiki wczytasz w „Obrazki kart”.','muted')
 }
 if(x)arenaControls(side,id,x)
 trCardText(parent,id,x,p=>psctText(p,x,used),(p,data,lang)=>psctText(p,x,used,data,trPsctLabels(lang)))
 psctLegend(parent)
}
// block: numer bloku PSCT (z explainStep) do podświetlenia jako efekt użyty w klikniętym kroku.
function cardInfo(id,block,actionable=false){
 pickedBlock=block??null
 const pane=document.getElementById('cardpane')
 if(pane&&!$('modal').open){
   picked=id
   cardPanel(pane,id,false,pickedBlock)
   for(const t of document.querySelectorAll('#view .tile'))t.classList.toggle('sel',+t.dataset.id===id)
   if(document.body.classList.contains('playing')){
     pane.scrollTop=0
     if(matchMedia('(max-width: 1030px)').matches&&!actionable){
       modal(nm(id));cardPanel(c,id,true,pickedBlock)
     }
     return
   }
   if(pane.getBoundingClientRect().top>innerHeight-80)pane.scrollIntoView({block:'nearest'})
   pane.querySelector('.psct-block.used,.c2-block.used')?.scrollIntoView({block:'nearest'})
   return
 }
 modal(nm(id))
 cardPanel(c,id,true,pickedBlock)
}

// ───── Opis decyzji (step-notes.js) ─────
const noteJobs=new WeakMap()
let noteBusy=false
function cardOf(id){
 return deck.cards[id]||(tab==='Trening z AI'&&library.get(trainSetup.rival)?.cards?.[id])||base.cards[id]
}
const hasNotes=l=>l.frames.some(f=>f.notes)
// full: notatki z silnika; wait: da się je uzupełnić odtworzeniem zapisanych decyzji; limited: zostaje sama etykieta.
function noteState(l){return hasNotes(l)?'full':l.picks&&noteJobs.get(l)!=='fail'&&typeof Worker==='function'?'wait':'limited'}
function stepInfo(label,note,max){return explainStep(label,note,cardOf,max)}
function stepText(label,note,max){return stepInfo(label,note,max).text}
const flatNotes=l=>l.frames.flatMap(f=>f.notes||f.moves.map(()=>null))
// Wiersz kroku: krótki opis z klikalnymi nazwami kart, kontekst i pełny tekst po rozwinięciu oraz w podpowiedzi.
function stepRow(parent,label,note,cls){
 const x=stepInfo(label,note),row=el(parent,'div',null,(cls||'action')+' step')
 const text=el(row,'span')
 for(const p of x.parts){
   if(typeof p==='string'){text.append(p);continue}
   const b=button(text,p.t,e=>{e.stopPropagation();cardInfo(p.id,p.b)},'plain stepcard')
   b.title='Pokaż kartę'+(p.b==null?'':' z podświetlonym efektem')
 }
 if(x.why)el(row,'small',x.why,'stepwhy')
 if(x.detail.length){
   text.title=x.detail.join('\n')
   const more=el(row,'details',null,'stepmore')
   el(more,'summary','Pełny opis')
   for(const s of x.detail){
     const p=el(more,'p',s)
     if(/^(pełny tekst efektu|Warunek przywołania|Opcja .*tekst karty):/.test(s))trDescription(p,x.card,x.block)
   }
 }
 trStep(text,x,note)
 return row
}
// Starsze zapisy bez notatek: odtwarza decyzje w silniku (w tle, jedna partia naraz) i dopisuje notatki do linii.
function fillNotes(lines,done){
 const owner=deck,list=[...new Set(lines)].filter(l=>l?.picks&&!hasNotes(l)&&noteJobs.get(l)!=='fail')
 if(!list.length||noteBusy||typeof Worker!=='function'){done?.(false);return}
 noteBusy=true
 let w,url
 const finish=ok=>{
   w?.terminate()
   if(url)URL.revokeObjectURL(url)
   noteBusy=false
   if(!ok)for(const l of list)noteJobs.set(l,'fail')
   if(done)done(ok)
   else if(deck===owner&&!$('modal').open&&['Odtwarzacz','Drzewo','Trening'].includes(tab))content()
 }
 try{
   url=engineUrl()
   w=new Worker(url)
   w.onerror=()=>finish(false)
   w.onmessage=({data:m})=>{
     if(m.type==='error')return finish(false)
     if(m.type==='loaded')return w.postMessage({type:'init',payload:$('payload').textContent})
     if(m.type==='ready')return w.postMessage({type:'parse',ydk:ydk(owner.deck),...edEngine(owner)})
     if(m.type==='parsed')return w.postMessage({type:'describe',lines:list.map(l=>({opening:l.opening,picks:l.picks,...(isEndLine(l)?{end:l.end}:{}),...(isBattleLine(l)?{battle:l.battle,...(Number.isInteger(l.bp)?{bp:l.bp}:{}),...(isWinLine(l)?{win:true}:{})}:{}),...(isRivalLine(l)?{rival:l.rival}:{}),frames:l.frames.map(f=>({moves:f.moves}))}))})
     if(m.type!=='described')return
     m.rows.forEach((r,i)=>{
       const l=list[i]
       if(r.issue){noteJobs.set(l,'fail');return}
       l.frames.forEach((f,j)=>{f.notes=r.notes[j];f.quizzes?.forEach((q,k)=>{q.notes=r.alts[j][k]})})
     })
     for(const [id,s] of Object.entries(m.strings))if(owner.cards[id]&&!owner.cards[id].strings)owner.cards[id].strings=s
     // Tylko talie już zapisane w przeglądarce; notatki to dodatkowe pola, reszta zapisu zostaje bez zmian.
     if(owner!==base&&db)try{
       const store=db.transaction('decks','readwrite').objectStore('decks'),known=store.getKey(owner.id)
       known.onsuccess=()=>{if(known.result!==undefined)store.put(owner)}
     }catch{}
     finish(true)
   }
 }catch{finish(false)}
}
// Eksport: najpierw uzupełnij brakujące notatki, potem wykonaj fn.
function withNotes(lines,fn){
 const need=lines.filter(l=>l?.picks&&!hasNotes(l)&&noteJobs.get(l)!=='fail')
 if(!need.length||noteBusy||typeof Worker!=='function')return fn()
 toast('Uzupełniam opisy efektów w silniku • linie: '+need.length)
 fillNotes(need,()=>fn())
}
function noteStatus(parent,l){
 const state=noteState(l)
 if(state==='wait')el(parent,'p','Uzupełniam opisy efektów: odtwarzam zapisane decyzje w silniku…','muted').setAttribute('role','status')
 else if(state==='limited')el(parent,'p','Starszy zapis bez danych o efektach. Kroki pokazujemy w skróconej formie.','muted')
}
// Etapy linii w rozwijanej liście (Nauka, Test talii); brakujące notatki dociągamy przy otwarciu.
function stepList(parent,l){
 const fill=()=>{
   for(const n of parent.querySelectorAll(':scope>.action'))n.remove()
   for(const [i,f] of l.frames.slice(0,-1).entries())el(parent,'div',(i+1)+'. '+(f.phase==='end'?'End Phase • '+(f.moves.length?'':'bez decyzji'):f.phase==='rival'?'Tura rywala • '+(f.moves.length?'':'bez odpowiedzi'):f.phase==='battle'?'Battle Phase • ':'')+stepTexts(f.moves,f.notes,cardOf,90).join(' → '),'action')
 }
 fill()
 if(noteState(l)==='wait')parent.addEventListener('toggle',()=>{
   if(parent.open&&!hasNotes(l))fillNotes([l],ok=>{if(ok&&parent.isConnected)fill()})
 })
}

// Otwarcie → pole końcowe jako miniatury, do ekranów Nauka i Przewodnik.
function lineArt(parent,l){
 const row=el(parent,'div',null,'learnart')
 thumbs(row,l.opening)
 el(row,'b','→')
 miniBoard(row,end(l))
 return row
}

// ───── Endboardy ─────
function boardScores(){
 if(!deck.insight)return null
 const map=new Map()
 for(const r of learnReport(deck).rows)for(const route of r.routes)
   map.set(route.key,{total:route.total,safe:route.detail.safe,count:route.detail.count,place:route.key===r.key?r.place:null})
 return map
}
// Filtr pochodzenia endboardów (line-facts.js originMatch): 'all', 'solver', 'own'.
function boards(origin='all'){
 if(origin!=='all'){
  const all=boards(),hit=all.origins??=new Map()
  if(!hit.has(origin))hit.set(origin,endboards(deck.lines.filter(l=>originMatch(l,origin)),all.scores,all.count))
  return {...all,all:hit.get(origin)}
 }
 let hit=boardCache.get(deck)
 if(!hit||hit.size!==deck.lines.length){
   const scores=boardScores()
   // Liczby z board-effects.js zależą też od ręki, cmentarza i wygnanych, więc liczymy je dla każdej linii (raz na ten sam stan).
   const seen=new Map()
   const count=l=>{
     const f=end(l),id=JSON.stringify([f.monsters,f.spells,f.facedown,f.hand,f.grave,f.banished,f.m,l.endStats])
     if(!seen.has(id)){
       const r=boardEffectsShown(l,k=>deck.cards[k])
       seen.set(id,{interactions:r.interactions.filter(x=>x.zone==='pole'||x.zone==='set').length,handInteractions:r.interactions.filter(x=>x.zone==='ręka').length,towers:r.towers.length,protection:r.protection.length})
     }
     return seen.get(id)
   }
   hit={size:deck.lines.length,scores,count,all:endboards(deck.lines,scores,count),byOpening:new Map()}
   boardCache.set(deck,hit)
 }
 return hit
}
function openingBoards(opening){
 const hit=boards(),id=opening.join()
 if(!hit.byOpening.has(id))hit.byOpening.set(id,endboards(deck.lines.filter(l=>l.opening.join()===id),hit.scores,hit.count))
 return hit.byOpening.get(id)
}
const endMatches=l=>!endFilter||boardKey(end(l))===endFilter.key&&(!endFilter.opening||l.opening.join()===endFilter.opening)
function endScore(parent,g){
 if(!g.score)return
 const s=g.score
 el(parent,'span','wynik '+learnNumber(s.total)+(s.count?' · handtrapy '+s.safe+'/'+s.count:'')+(s.place?' · miejsce '+s.place:''),'chip')
}
const endRoute=l=>lineCost(l)+' decyzji · '+(l.frames.length-1)+' et.'
function endPick(g,opening){
 endFilter={key:g.key,opening:opening?opening.join():null,label:names([...g.frame.monsters,...g.frame.spells])}
 tab='Odtwarzacz';openLine(g.best)
}
function endClear(){endFilter=null;draw()}
// Znaczek „Własne” przy polu albo linii: pole osiągane własnym combo (i czy solver znalazł to samo pole).
function ownChip(parent,lines){
 const own=lines.filter(isOwn)
 if(!own.length)return
 const solver=lines.length>own.length
 el(parent,'span','Własne'+(own.length>1?' ×'+own.length:'')+(solver?' · także solver':''),'chip ownchip').title=solver?'To pole daje własne combo i linia solvera':'To pole daje tylko własne combo (ręczne, import, wariant lub droga do celu)'
}
// Cel linii i wszystkie pola końcowe tego otwarcia, nad planszą.
// range: zakres po wszystkich liniach pola (endboards z licznikiem) albo nic, gdy opisujemy jedną linię.
function effectCount(parent,l,label,range){
 // Linia do końca tury: liczby dotyczą pola po End Phase.
 if(isRivalLine(l))label+=' · po turze rywala'
 else if(isEndLine(l))label+=' · po End Phase'
 else if(isBattleLine(l))label+=' · po Battle Phase'
 const {interactions,towers,protection,notes,conditions}=boardEffectsShown(l,id=>deck.cards[id])
 const box=el(parent,'details',null,'effect-count')
 condChips(parent,conditions)
 const summary=el(box,'summary')
 const span=([a,b])=>a===b?String(a):a+'–'+b
 if(range?.varies){
   el(summary,'b','Interakcje: '+span(range.interactions)+' na polu + '+span(range.handInteractions)+' w ręce · Wieże: '+span(range.towers)+(range.protection[1]?' · Ochrona częściowa: '+span(range.protection):''))
   el(summary,'span','zakres zależy od linii (ręka, cmentarz, wygnane) · '+label+' · szacunek','muted')
 }else{
   el(summary,'b','Interakcje: '+interactions.filter(x=>x.zone==='pole'||x.zone==='set').length+' na polu + '+interactions.filter(x=>x.zone==='ręka').length+' w ręce · Wieże: '+towers.length+(range&&protection.length?' · Ochrona częściowa: '+protection.length:''))
   el(summary,'span',label+' · szacunek','muted')
 }
 el(box,'p',names(l.opening)+' · '+endRoute(l)+' · #'+l.key)
 el(box,'p','Tura rywala. Silnik potwierdził pole, nie aktywacje. Koszty i cele mogą się wykluczać.','muted')
 for(const p of lineFacts(l,id=>deck.cards[id]).potential)el(box,'p',p.label,'muted')
 for(const [title,items] of [['Zakłócenia',interactions],['Wieże',towers],['Inna ochrona',protection],['Nie doliczono',notes]]){
   if(!items.length)continue
   el(box,'strong',title)
   for(const x of items){
     // Kolejne aktywacje tego samego efektu (licznik, np. Cranium Burst przy Combined Creation) w jednym wierszu „× N”.
     if(x.repeat)continue
     const times=items===interactions?1+items.filter(y=>y.repeat&&y.id===x.id&&y.kind===x.kind&&y.condition===x.condition).length:1
     const p=el(box,'p')
     el(p,'b',nm(x.id)+' ('+x.zone+')')
     if(items!==notes)el(p,'span',' → '+x.kind+(times>1?' × '+times:''))
     el(p,'small',x.condition)
   }
 }
 if(!interactions.length&&!towers.length)el(box,'p','Nie rozpoznano zakłóceń ani pełnej niewrażliwości.')
}
// Warunki pola przy kartach (board-effects.js): znaczek z ✓/✗ i krótkim opisem, np. „wskazuje 2/3 potworów”.
function condChips(parent,conditions){
 if(!conditions?.length)return
 const row=el(parent,'div',null,'flex condchips')
 for(const x of conditions){
  const chip=el(row,'span',(x.ok?'✓ ':'✗ ')+nm(x.id)+' · '+x.label,'chip condchip '+(x.ok?'met':'unmet'))
  chip.title=(x.ok?'Warunek spełniony':'Warunek niespełniony')+(x.exact?'':' (szacunek bez stref)')+': '+x.label
 }
}
function endStrip(parent){
 const groups=openingBoards(line.opening),mine=boardKey(end(line))
 const box=el(parent,'section',null,'box goalbar')
 const goal=el(box,'div',null,'goal')
 el(goal,'span','CEL LINII · DOKĄD ZMIERZAMY'+(isRivalLine(line)?' · POLE PO TURZE RYWALA':isEndLine(line)?' · POLE PO END PHASE':''),'tag')
 const progress=boardProgress(end(line),line.frames[frame])
 miniBoard(goal,end(line),progress)
 const done=progress.filter(x=>x[1]).length
 el(goal,'p',progress.length?'Na polu '+done+' z '+progress.length+' kart celu':'Ta linia kończy się pustym polem','muted')
 effectCount(goal,line,'Ta linia')
 const rest=el(box,'div',null,'endlist')
 const head=el(rest,'div',null,'row')
 el(head,'span','ENDBOARDY TEGO OTWARCIA · '+groups.length,'tag')
 if(endFilter)button(head,'Pokaż wszystkie linie',endClear,'plain')
 else button(head,'Endboardy całej talii',()=>{tab='Endboardy';draw()},'plain')
 const row=el(rest,'div',null,'endrow')
 for(const g of groups){
   const on=endFilter?.key===g.key&&endFilter.opening===line.opening.join()
   const b=button(row,'',()=>on?endClear():endPick(g,line.opening),'endcard'+(g.key===mine?' on':''))
   b.setAttribute('aria-pressed',String(on))
   b.title=(on?'Wyłącz filtr':'Pokaż linie do tego pola i wczytaj najlepszą')+' • '+names([...g.frame.monsters,...g.frame.spells])
   miniBoard(b,g.frame)
   el(b,'b',g.count+(g.count===1?' linia':g.count<5?' linie':' linii')+(g.key===mine?' · ta linia':''))
   if(g.lines.some(isRivalLine))el(b,'span',g.lines.every(isRivalLine)?'po turze rywala':'także po turze rywala','chip')
   else if(g.lines.some(isEndLine))el(b,'span',g.lines.every(isEndLine)?'po End Phase':'także po End Phase','chip')
   if(g.lines.some(l=>isWinLine(l)&&!isBattleLine(l)))el(b,'span','FTK','chip')
   if(g.lines.some(l=>isWinLine(l)&&isBattleLine(l)))el(b,'span','OTK','chip')
   else if(g.lines.some(isBattleLine))el(b,'span','po Battle Phase','chip')
   el(b,'span','najkrótsza • '+endRoute(g.shortest),'muted')
   endScore(b,g)
 }
}
function endboardsView(){
 const hit=boards(endOrigin),all=hit.all
 const box=el(v,'section',null,'box inspect')
 const openings=new Set(deck.lines.map(l=>l.opening.join())).size
 el(box,'span','CAŁA TALIA  /  '+deck.lines.length+' LINII  /  '+openings+' OTWARĆ','tag')
 el(box,'h2','Do których pól talia dochodzi najczęściej?')
 if(!all.length){el(box,'p','Brak zapisanych linii. Uruchom analizę otwarć albo zadanie w kolejce.');return}
 el(box,'p','Identyczne pola końcowe z różnych otwarć są zgrupowane. O identyczności decydują ID kart, liczba kopii, strefa potworów lub S/T i zakrycie. Liczby dotyczą linii znalezionych w ograniczonym wyszukiwaniu, nie częstości w grze.')
 el(box,'p','Procent przy polu to udział jego linii we wszystkich liniach talii. Słupek porównuje liczbę linii z najczęstszym polem (pełny słupek = najczęstsze pole) i nie jest postępem żadnego liczenia ani nie zależy od wybranej kolejności.')
 el(box,'p','Interakcje i wieże to szacunek z tekstu kart dla stanu po linii. Gdy linie do tego samego pola kończą z inną ręką, cmentarzem lub wygnanymi, pokazujemy zakres, a sortujemy po linii z najwyższą liczbą. Wieża to potwór z pełną niewrażliwością na efekty; ochrona częściowa lub warunkowa liczy się w remisach po pełnych wieżach.')
 // Linie FTK (wariant „1.3 • FTK / obrażenia”) i OTK (wariant „1.3 • OTK jako drugi”): osobne kafle nad endboardami, bo ich wynikiem jest zwycięstwo, nie pole.
 for(const otk of [false,true]){
 const wins=deck.lines.filter(l=>isWinLine(l)&&isBattleLine(l)===otk),kind=otk?'OTK':'FTK'
 if(wins.length){
   const tile=el(v,'section',null,'box rankcard endboard')
   const shortest=wins.reduce((a,b)=>lineCost(b)<lineCost(a)?b:a)
   el(tile,'span',otk?'OTK · WYGRANA W TURZE 2 (JAKO DRUGI)':'FTK · WYGRANA W TURZE 1','tag')
   el(tile,'strong',wins.length+(wins.length===1?' linia ':wins.length<5?' linie ':' linii ')+kind+' z '+new Set(wins.map(l=>l.opening.join())).size+' otwarć')
   el(tile,'p','Najkrótsza • '+names(shortest.opening)+' · '+endRoute(shortest)+' · obrażenia '+shortest.damage+(otk?' · pole rywala: '+battleScenario(shortest.battle):''))
   button(tile,'Otwórz najkrótszą linię '+kind,()=>{tab='Odtwarzacz';openLine(shortest)})
 }
 }
 const bar=el(box,'div',null,'flex endbar')
 const sorts=[['count','Najwięcej linii'],['interactions','Najwięcej interakcji'],['towers','Najwięcej wież'],['openings','Najwięcej otwarć'],['cards','Najwięcej kart na polu'],...(hit.scores?[['score','Najwyższy wynik rankingu']]:[])]
 if(!sorts.some(s=>s[0]===endSort))endSort='count'
 const sorter=select(bar,sorts,'Kolejność endboardów')
 sorter.value=endSort
 sorter.onchange=()=>{endSort=sorter.value;endShown=24;content()}
 const towers=select(bar,[['all','Wszystkie pola'],['tower','Zawiera wieżę'],['guard','Wieża lub ochrona częściowa']],'Filtr wież')
 towers.value=endTower
 towers.onchange=()=>{endTower=towers.value;endShown=24;content()}
 // Pochodzenie linii: własne combo (ręczne, import, warianty, drogi do celu) liczone tymi samymi miarami co linie solvera.
 if(deck.lines.some(isOwn)){
  const origin=select(bar,[['all','Solver i własne'],['solver','Tylko solver'],['own','Tylko własne']],'Pochodzenie linii')
  origin.value=endOrigin
  origin.onchange=()=>{endOrigin=origin.value;endShown=24;content()}
 }
 if(endFilter)button(bar,'Wyłącz filtr pola',endClear)
 const rows=endboardOrder(endboardFilter(all,endTower),endSort)
 el(bar,'span',(endTower==='all'?all.length+' różnych pól':rows.length+' z '+all.length+' pól')+(hit.scores?' · z wynikami rankingu 1.2':' · bez rankingu 1.2 (zadanie „Ranking linii”)'),'muted').setAttribute('role','status')
 if(!rows.length){
   el(v,'p',endTower==='tower'?'Żadne zapisane pole nie zawiera potwora z pełną niewrażliwością na efekty. Filtr „Wieża lub ochrona częściowa” pokaże pola z ochroną warunkową.':'Żadne zapisane pole nie ma rozpoznanej wieży ani ochrony.')
   return
 }
 const grid=el(v,'div',null,'endgrid')
 const top=all.reduce((n,g)=>Math.max(n,g.count),1)
 for(const g of rows.slice(0,endShown)){
   const card=el(grid,'article',null,'rankcard endboard'+(endFilter?.key===g.key&&!endFilter.opening?' on':''))
   miniBoard(card,g.frame)
   el(card,'strong',g.cards?names([...g.frame.monsters,...g.frame.spells]):'Puste pole')
   ownChip(card,g.lines)
   if(g.frame.facedown.length)el(card,'span','zakryte • '+names(g.frame.facedown),'muted')
   if(g.lines.some(isRivalLine))el(card,'span',g.lines.every(isRivalLine)?'pole po turze rywala':'pole osiągane także po turze rywala','chip')
   else if(g.lines.some(isEndLine))el(card,'span',g.lines.every(isEndLine)?'pole po End Phase':'pole osiągane także po End Phase','chip')
   if(g.lines.some(l=>isWinLine(l)&&!isBattleLine(l)))el(card,'span','pole w chwili FTK','chip')
   if(g.lines.some(l=>isWinLine(l)&&isBattleLine(l)))el(card,'span','pole w chwili OTK','chip')
   else if(g.lines.some(isBattleLine))el(card,'span','pole po Battle Phase (tura 2)','chip')
   const share=percent(g.count/deck.lines.length)+' wszystkich linii talii'
   gauge(card,g.count,top,'Częstość pola: '+g.count+' linii, '+share+'. Słupek liczony względem najczęstszego pola ('+top+' linii).',
     'Długość słupka • liczba linii do tego pola ('+g.count+') względem najczęstszego pola ('+top+'). To porównanie pól, nie postęp liczenia.')
   el(card,'p',g.count+' linii · '+share+' · '+g.openings.length+' otwarć · najkrótsza • '+endRoute(g.shortest))
   const from=el(card,'p',null,'muted')
   from.textContent='Najczęściej z • '+g.openings.slice(0,3).map(o=>names(o.opening)+(o.count>1?' ×'+o.count:'')).join(' · ')+(g.openings.length>3?' · i '+(g.openings.length-3)+' innych':'')
   endScore(card,g)
   effectCount(card,g.effects.varies?g.effects.top:g.best,g.effects.varies?'rozpiska linii z najwyższą liczbą':g.score?'Najlepsza linia':'Najkrótsza linia',g.effects)
   const actions=el(card,'div',null,'flex')
   button(actions,hit.scores&&g.score?'Odtwórz najlepszą':'Odtwórz najkrótszą',()=>endPick(g),'primary')
   button(actions,'Pokaż linie',()=>{endFilter={key:g.key,opening:null,label:names([...g.frame.monsters,...g.frame.spells])||'puste pole'};draw()})
   if(g.cards)button(actions,'Szukaj drogi do tego pola',()=>goalOpen(g)).title='Wskaż to pole jako cel: solver poszuka linii, która na nim kończy, także z innych otwarć'
 }
 if(rows.length>endShown)button(v,'Pokaż więcej · '+(rows.length-endShown),()=>{endShown+=48;content()})
}
