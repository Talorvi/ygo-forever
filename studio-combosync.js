// Synchronizacja combo z magazynem w folderze danych (desktop-combos.js) — tylko w aplikacji z kolejką (window.tcgToken),
// także na telefonie przez --lan. Z magazynu: linie dla klucza bieżącej talii (combo-store.js: comboDeckKey), sprawdzone
// w silniku na tej talii w jej trybie (TCG / Genesys, lenient) i dodane do biblioteki z pochodzeniem z magazynu.
// Do magazynu: linie ręczne, z tekstu i zaimportowane w aplikacji (źródło app). Usunięcie linii oznacza wpis jako usunięty.
// Linie ze źródeł innych niż app (MCP) dostają rękę skróconą do użytych kart (manual.js: trimHand), także te pobrane
// wcześniej z pełną ręką, i znikają z biblioteki, gdy źródło je zastąpiło, usunęło albo nie ma ich już w magazynie.
// Linii gracza (ręcznych, z tekstu, zaimportowanych w aplikacji, z innego urządzenia) synchronizacja nie zmienia ani nie usuwa.
const COMBO_POLL=60000
// changes: id talii → {updated, removed} z tej sesji (informacja na liście linii we „Własnym combo”).
const comboState={busy:new Set(),rejected:new Map(),last:null,error:null,added:0,changes:new Map()}
// Talia, której linie biorą udział w synchronizacji: pozycja biblioteki z listą kart (bez przykładowej talii tylko do odczytu).
const comboOwn=d=>!!(window.tcgToken&&d&&d!==base&&library.get(d.id)===d&&Array.isArray(d.deck?.main)&&d.deck.main.length)
// Klucze linii z pakietu talii wbudowanej (te same w każdej instalacji, więc nie idą do magazynu).
async function comboShipped(d){
 const id=d.preset||d.copyOf
 if(!id||!presetIndex().some(p=>p.id===id))return []
 try{return ((await presetData())[id]?.lines?.own||[]).map(l=>l.key)}catch{return []}
}
// Linie z magazynu sprawdza osobny worker silnika na tej talii (import listy jak w „Własnym combo”).
function comboCheck(d,entries){
 return new Promise((resolve,reject)=>{
   const url=engineUrl(),w=new Worker(url),rules=edEngine(d)
   const done=(fn,value)=>{clearTimeout(timer);w.terminate();URL.revokeObjectURL(url);fn(value)}
   const timer=setTimeout(()=>done(reject,Error('Przekroczony czas sprawdzania linii')),300000)
   const text=JSON.stringify({app:'TCG Explorer',kind:'lines',version:2,deck:{title:d.title,main:d.deck.main,extra:d.deck.extra},lines:entries.map(e=>e.line)})
   // Ręka skracana tylko liniom źródeł innych niż app; linia gracza z innego urządzenia zostaje, jak ją zapisał.
   const trim=entries.map(e=>e.file!=='app')
   w.onerror=e=>done(reject,Error('Błąd silnika. '+(e.message||'')))
   w.onmessage=({data:m})=>{
     if(m.type==='loaded')return w.postMessage({type:'init',payload:$('payload').textContent})
     if(m.type==='ready')return w.postMessage({type:'parse',ydk:ydk(d.deck),...rules})
     if(m.type==='parsed')return w.postMessage({type:'manualList',text,trim})
     if(m.type==='error')return done(reject,Error(m.message))
     if(m.type==='manualList')done(resolve,m.results)
   }
 })
}
const comboLine=(d,l)=>listFile(d.deck,d.title,[l]).lines[0]
const comboDeck=d=>({title:d.title,deck:{main:d.deck.main,extra:d.deck.extra},...(d.rules?{rules:d.rules}:{}),...(d.illegal?{illegal:true}:{}),...(d.preset?{preset:d.preset}:d.copyOf?{copyOf:d.copyOf}:{})})
// Ulubiona linia zostaje ulubioną po wymianie na wersję ze skróconą ręką; gwiazdka usuniętej linii znika.
function comboStar(d,old,next){
 const was=d.id+':'+old.key
 if(!stars.delete(was))return
 if(next)stars.add(d.id+':'+next.key)
 try{localStorage.setItem('tcg06.stars',JSON.stringify([...stars]))}catch{}
}
// Jedna synchronizacja talii. quiet: bez komunikatu, gdy nic nie przybyło.
async function comboSync(d=deck,{quiet=true}={}){
 if(!comboOwn(d)||comboState.busy.has(d.id))return
 comboState.busy.add(d.id)
 try{
   const key=comboDeckKey({main:d.deck.main,extra:d.deck.extra,rules:d.rules})
   const r=await desktopAPI('combos-list',{key,deck:comboDeck(d)})
   const rejected=comboState.rejected.get(key)||new Set()
   const plan=comboPlan({lines:d.lines,entries:r.entries,deleted:r.deleted,rejected:[...rejected],shipped:await comboShipped(d),broken:r.broken||[],trim:COMBO_TRIM})
   // Nowe wpisy i linie z MCP sprzed skracania ręki idą do jednego sprawdzenia w silniku.
   const jobs=comboJobs(plan)
   const results=jobs.length?await comboCheck(d,jobs.map(j=>j.entry)):[]
   // Talia zapisana w tym czasie przez import albo edytor: ta runda nic nie zmienia, następna zacznie od nowego stanu.
   if(library.get(d.id)!==d)return
   // Biblioteka po synchronizacji (combo-store.js: comboApply): nowe linie, krótsze ręce linii z MCP i linie z MCP,
   // których wpisu nie ma już w magazynie (zastąpione przez replaces, z nagrobkiem albo usunięte z pliku źródła).
   const {added,updated,removed,refused,rejected:skip,swaps,cards,changed}=comboApply(d.lines,plan,results,d.illegal?edMarkText(d):'')
   for(const id of skip)rejected.add(id)
   comboState.rejected.set(key,rejected)
   for(const [id,c] of Object.entries(cards))d.cards[id]??=c
   for(const [old,next] of swaps){comboStar(d,old,next);if(d===deck&&line===old)line=next||d.lines[0]}
   if(changed)saveDeck(d)
   for(const l of plan.push)await desktopAPI('combos-save',{deck:comboDeck(d),line:comboLine(d,l)})
   comboState.last=Date.now();comboState.error=null;comboState.added+=added
   if(updated||removed){
     const c=comboState.changes.get(d.id)||{updated:0,removed:0}
     comboState.changes.set(d.id,{updated:c.updated+updated,removed:c.removed+removed})
   }
   const parts=[...(added?['dodano '+added]:[]),...(updated||removed?[comboChanged({updated,removed})]:[]),...(refused?['odrzucono '+refused+' (nie przechodzą sprawdzenia w silniku na tej talii)']:[])]
   if(parts.length)toast('Synchronizacja combo • '+parts.join(' · '))
   else if(!quiet)toast('Synchronizacja combo • brak nowych linii')
   if((changed||plan.push.length)&&d===deck)draw()
   // Plik w skrzynce jeszcze czeka na sprawdzenie: kolejna próba za chwilę.
   if(r.inbox)setTimeout(()=>comboSync(d),8000)
 }catch(e){comboState.error=e.message;if(!quiet)toast('Synchronizacja combo nie powiodła się • '+e.message)}
 finally{comboState.busy.delete(d.id)}
}
// „Zaktualizowano N linii z MCP, usunięto M” (N: krótsza ręka albo nowa wersja linii).
function comboChanged({updated,removed}){
 return [...(updated?['zaktualizowano '+updated+' '+comboLines(updated)+' z MCP']:[]),...(removed?['usunięto '+removed+(updated?'':' '+comboLines(removed)+' z MCP')]:[])].join(', ')
}
function comboLines(n){return n===1?'linię':n%10>=2&&n%10<=4&&(n%100<12||n%100>14)?'linie':'linii'}
// Usunięcie linii z biblioteki: wpis w magazynie dostaje oznaczenie usunięcia (linia nie wróci z żadnego źródła).
// Linia z magazynu ma id swojego wpisu (i wpisów, które po skróceniu ręki dały tę samą linię), nie id liczone z krótszej ręki.
function comboForget(d,l){
 if(!window.tcgToken||!d?.deck||!(comboSyncable(l)||l.source?.sync))return
 for(const id of comboStoreIds(l))desktopAPI('combos-delete',{deck:comboDeck(d),id}).catch(e=>toast('Nie udało się oznaczyć linii jako usuniętej w magazynie combo • '+e.message))
}
// Informacja w „Własnym combo”: stan synchronizacji albo wyjaśnienie, że w samym pliku studio.html jej nie ma.
function comboNote(parent){
 if(!window.tcgToken){el(parent,'p','Synchronizacja combo z ChatGPT (MCP) i między urządzeniami działa w aplikacji z kolejką (Start.cmd / Start.sh).','muted');return}
 const mcp=deck.lines.filter(l=>l.source?.sync==='mcp').length
 const row=el(parent,'div',null,'flex')
 el(row,'span','Synchronizacja combo • '+(deck===base?'przykładowa talia nie jest synchronizowana':comboState.error?'błąd: '+comboState.error:comboState.last?'ostatnio '+new Date(comboState.last).toLocaleTimeString('pl-PL',{hour:'2-digit',minute:'2-digit'}):'czeka')+(mcp?' · z MCP: '+mcp:''),'muted')
 if(deck!==base)button(row,'Synchronizuj teraz',()=>comboSync(deck,{quiet:false}).then(()=>{if(tab===OWN_TAB)draw()}),'plain')
}
if(window.tcgToken){
 setInterval(()=>{if(document.visibilityState==='visible')comboSync()},COMBO_POLL)
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')comboSync()})
}
