// Synchronizacja combo z magazynem w folderze danych (desktop-combos.js) — tylko w aplikacji z kolejką (window.tcgToken),
// także na telefonie przez --lan. Z magazynu: linie dla klucza bieżącej talii (combo-store.js: comboDeckKey), sprawdzone
// w silniku na tej talii w jej trybie (TCG / Genesys, lenient) i dodane do biblioteki z pochodzeniem z magazynu.
// Do magazynu: linie ręczne, z tekstu i zaimportowane w aplikacji (źródło app). Usunięcie linii oznacza wpis jako usunięty.
const COMBO_POLL=60000
const comboState={busy:new Set(),rejected:new Map(),last:null,error:null,added:0}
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
   w.onerror=e=>done(reject,Error('Błąd silnika. '+(e.message||'')))
   w.onmessage=({data:m})=>{
     if(m.type==='loaded')return w.postMessage({type:'init',payload:$('payload').textContent})
     if(m.type==='ready')return w.postMessage({type:'parse',ydk:ydk(d.deck),...rules})
     if(m.type==='parsed')return w.postMessage({type:'manualList',text})
     if(m.type==='error')return done(reject,Error(m.message))
     if(m.type==='manualList')done(resolve,m.results)
   }
 })
}
const comboLine=(d,l)=>listFile(d.deck,d.title,[l]).lines[0]
const comboDeck=d=>({title:d.title,deck:{main:d.deck.main,extra:d.deck.extra},...(d.rules?{rules:d.rules}:{}),...(d.illegal?{illegal:true}:{}),...(d.preset?{preset:d.preset}:d.copyOf?{copyOf:d.copyOf}:{})})
// Jedna synchronizacja talii. quiet: bez komunikatu, gdy nic nie przybyło.
async function comboSync(d=deck,{quiet=true}={}){
 if(!comboOwn(d)||comboState.busy.has(d.id))return
 comboState.busy.add(d.id)
 try{
   const key=comboDeckKey({main:d.deck.main,extra:d.deck.extra,rules:d.rules})
   const r=await desktopAPI('combos-list',{key})
   const rejected=comboState.rejected.get(key)||new Set()
   const plan=comboPlan({lines:d.lines,entries:r.entries,deleted:r.deleted,rejected:[...rejected],shipped:await comboShipped(d)})
   let added=0,refused=0
   if(plan.fresh.length){
     const results=await comboCheck(d,plan.fresh)
     const lax=d.illegal?edMarkText(d):'',signature=l=>l.opening.join()+'|'+l.picks.join()
     const seen=new Set(d.lines.filter(l=>l.picks).map(signature))
     results.forEach((x,i)=>{
       const e=plan.fresh[i]
       if(!x?.ok){rejected.add(e.id);refused++;return}
       if(seen.has(signature(x.line)))return
       seen.add(signature(x.line))
       x.line.source=comboTag(x.line.source,e,lax)
       for(const [id,c] of Object.entries(x.cards||{}))d.cards[id]??=c
       d.lines.push(x.line);added++
     })
     comboState.rejected.set(key,rejected)
     if(added)saveDeck(d)
   }
   for(const l of plan.push)await desktopAPI('combos-save',{deck:comboDeck(d),line:comboLine(d,l)})
   comboState.last=Date.now();comboState.error=null;comboState.added+=added
   if(added||refused)toast('Synchronizacja combo • dodano '+added+(refused?' · odrzucono '+refused+' (nie przechodzą sprawdzenia w silniku na tej talii)':''))
   else if(!quiet)toast('Synchronizacja combo • brak nowych linii')
   if((added||plan.push.length)&&d===deck)draw()
   // Plik w skrzynce jeszcze czeka na sprawdzenie: kolejna próba za chwilę.
   if(r.inbox)setTimeout(()=>comboSync(d),8000)
 }catch(e){comboState.error=e.message;if(!quiet)toast('Synchronizacja combo nie powiodła się • '+e.message)}
 finally{comboState.busy.delete(d.id)}
}
// Usunięcie linii z biblioteki: wpis w magazynie dostaje oznaczenie usunięcia (linia nie wróci z żadnego źródła).
function comboForget(d,l){
 if(!window.tcgToken||!d?.deck||!(comboSyncable(l)||l.source?.sync))return
 desktopAPI('combos-delete',{deck:comboDeck(d),id:comboLineId(l)}).catch(e=>toast('Nie udało się oznaczyć linii jako usuniętej w magazynie combo • '+e.message))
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
