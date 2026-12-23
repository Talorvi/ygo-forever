// Runs in the Studio document, sharing its native editor and solver.
const accountStatus=$('accountStatus')
const accountStyle=el(document.head,'style')
accountStyle.textContent=`
:root,body:not(.playing){--bg:#0e131a;--pane:#151e28;--well:#111922;--fg:#f5f2e9;--dim:#aab7c6;--line:#303e4d;--hi:#edc783;--focus:#2c3949;--ink:#131923}
body:not(.playing) #layout>aside{background:#121b25}
body:not(.playing) :is(input,select,button:not(.primary,.plain,.on,.edtile,.tile,.preset)):not(:hover){background-color:#1a2532}
body:not(.playing) #tabs button:not(.on):not(:hover){background:transparent}
body:not(.playing) .box{background-color:var(--pane)}
body:not(.playing) .headtools{flex-wrap:wrap}
body.playing #accountStatus:not([data-error]){display:none}
#accountStatus{max-width:176px;color:#edc783;font-size:12px;line-height:1.35;overflow-wrap:anywhere}
#accountStatus[data-error]{color:#ffb5a2;max-width:320px}
#studioQuick{display:contents}
#accountStatus:empty{display:none}
body:not(.playing) header #tabs{justify-content:flex-start}
#studioSidebar .deckActionsRow{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px}
#studioSidebar .deckActionsRow #import{color:var(--fg);background:var(--pane);border-color:var(--line)}
#studioSidebar .deckActionsRow button{margin:0;min-width:0}
#studioQuick button{flex:auto;font-size:12px}
#studioQuick button:first-child{color:#ffdb97;border-color:#ad8e55}
body:not(.playing) header{background:#10171f}
body:not(.playing) #tabs button.on{color:#ffdfaa;background:#322b22;border-color:#746143}
`
function accountNote(msg,error=false){
 accountStatus.textContent=error||!msg.endsWith('✓')?msg:''
 accountStatus.toggleAttribute('data-error',error)
 if(error)toast(msg)
}
function accountSend(op,id){
 if(parent===window){if(op==='arena'||op==='gallery')location.href=op==='arena'?'/':'/#talie';return}
 parent.postMessage({channel:'studio-account',scope:window.arenaScope,op,id},location.origin)
}
async function accountPost(data){
 const r=await fetch('/api/arena',{method:'POST',headers:{'Content-Type':'application/json','x-arena':'1'},body:JSON.stringify({...data,scope:window.arenaScope})})
 if(!r.headers.get('content-type')?.includes('application/json'))throw Error('Sprawdź połączenie i zaloguj się ponownie.')
 const v=await r.json()
 if(!r.ok)throw Error(v.error)
 return v
}
async function accountZip(snapshot){
 const bytes=new Uint8Array(await new Response(new Blob([snapshot]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer())
 if(bytes.length>=1125000)throw Error('Analiza jest za duża do synchronizacji. Wynik pozostał na urządzeniu.')
 let s=''
 for(let i=0;i<bytes.length;i+=16384)s+=String.fromCharCode(...bytes.subarray(i,i+16384))
 return btoa(s)
}
async function accountRead(row){
 const {study}=await accountPost({op:'study',id:row.id,changed:row.changed})
 let d
 if(study){
  const bytes=Uint8Array.from(atob(study),ch=>ch.charCodeAt(0))
  d=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json()
  if(!Array.isArray(d.lines)||!Array.isArray(d.coverage)||!d.id||d.preset||d.id===base.id)throw Error('Nie można odczytać analizy.')
 }else{
  const {pool}=await editorLoad()
  const list=edYdkRead(row.list).deck
  d={id:'account-'+row.id,cards:edCards([...list.main,...list.extra,...list.side],pool),format:pool.format,coverage:[],lines:[],scope:'hands'}
 }
 d.title=row.name;d.deck=edYdkRead(row.list).deck;d.edited=true
 d.cloud={id:row.id,changed:row.changed,studioOnly:row.studioOnly}
 return d
}
const accountLocal=saveDeck
const accountWriting=new WeakMap()
let accountWrites=Promise.resolve(),accountPending=0,accountDraftVersion=0,accountFailed=new Set()
function accountQueue(key,fn){
 accountPending++;accountNote('Zapisuję na koncie…')
 accountWrites=accountWrites.then(fn).then(()=>{
  accountFailed.delete(key)
  if(accountPending===1)accountNote(accountFailed.size?'Część zmian tylko lokalnie':'Zapisano na koncie ✓',!!accountFailed.size)
 }).catch(e=>{accountFailed.add(key);accountNote('Zapis tylko lokalny. '+e.message,true)}).finally(()=>{accountPending--})
}
window.addEventListener('beforeunload',e=>{if(accountPending){e.preventDefault();e.returnValue=''}})
saveDeck=function(d){
 if(d===base||d.preset)return accountLocal(d)
 d.edited=true
 const {cloud,...data}=d
 const snapshot=JSON.stringify(data),list=edYdkText(d.deck).trim(),name=d.title,genesys=edRuleset(d)==='genesys'
 const writing={}
 accountWriting.set(d,writing)
 d.cloud={...cloud,pending:true}
 accountLocal(d)
 accountQueue(d.id,async()=>{
  const study=await accountZip(snapshot)
  const {id,changed,studioOnly}=await accountPost({op:'save',id:d.cloud.id,changed:d.cloud.changed,list,name,genesys,study})
  d.cloud={id,changed,studioOnly,pending:accountWriting.get(d)!==writing}
  accountLocal(d)
  accountSend('saved',id)
 })
}
function accountDrafts(list){
 const data=JSON.stringify(list)
 tcgStorage.setItem('account.draftPending','1')
 accountQueue('drafts',async()=>{
  const v=await accountPost({op:'draftSave',data,changed:accountDraftVersion})
  accountDraftVersion=v.changed
  tcgStorage.setItem('account.draftVersion',String(v.changed))
  if(JSON.stringify(editorDrafts())===data)tcgStorage.removeItem('account.draftPending')
 })
}
async function accountLoadDrafts(){
 const v=await accountPost({op:'drafts'})
 const local=editorDrafts(),version=Number(tcgStorage.getItem('account.draftVersion')||0)
 accountDraftVersion=v.changed
 if(tcgStorage.getItem('account.draftPending')&&version===v.changed){accountDrafts(local);return}
 if(!version&&local.length||tcgStorage.getItem('account.draftPending')){
  const merged=JSON.parse(v.data)
  for(const item of local){
   const remote=merged.find(x=>x.id===item.id)
   if(!remote)merged.push(item)
   else if(JSON.stringify(item)!==JSON.stringify(remote))merged.push({...item,id:editorId(),title:item.title+' (kopia)'})
  }
  editorDraftsWrite(merged)
 }else if(version!==v.changed){
  tcgStorage.setItem(ED_DRAFTS,v.data)
  tcgStorage.setItem('account.draftVersion',String(v.changed))
 }
}
function accountActions(actions){
 const d=deck
 if(d!==base&&!d.preset&&!d.cloud?.id)button(actions,'Zapisz na koncie',()=>saveDeck(d))
 if(d.cloud?.id&&!d.cloud.studioOnly||d.preset)button(actions,'Graj online',()=>accountSend('arena',d.preset||d.cloud.id))
 button(actions,'Moje talie',()=>accountSend('gallery',d.cloud?.id))
}
async function accountRefresh(){
 await accountWrites
 const {decks:rows}=await accountPost({op:'home'})
 const cache=new Map([...library.values()].filter(d=>d.cloud?.id).map(d=>[d.cloud.id,d]))
 for(const row of rows){
  const old=cache.get(row.id)
  cache.delete(row.id)
  if(old?.cloud.changed===row.changed)continue
  if(old?.cloud.pending||old&&(old===deck&&trainGame?.state||editor.work?.target===old&&edDirty(editor.work.state)))throw Error('Zmieniono talię na innym urządzeniu. Zapisz kopię i odśwież stronę.')
  const d=await accountRead(row)
  if(old&&old!==library.get(old.id)||old?.cloud.pending)continue
  if(old){
   library.delete(old.id)
   if(editor.work?.target===old)editor.work=null
  }
  accountLocal(d)
  if(old===deck)chooseDeck(d)
 }
 for(const old of cache.values()){
  if(old.cloud.pending)continue
  if(editor.work?.target===old&&edDirty(editor.work.state))continue
  if(editor.work?.target===old)editor.work=null
  library.delete(old.id)
  if(db)db.transaction('decks','readwrite').objectStore('decks').delete(old.id)
  if(old===deck)chooseDeck(base)
 }
 decks()
}
function accountCombo(d){
 if(d.preset||d===base){
  const copy=edCopyEntry(d,editorId(),editorTitles())
  copy.edited=true
  begin(ydk(copy.deck),copy.title,copy)
  editor.accountCopy=copy
 }else begin(ydk(d.deck),d.title,d)
}
function accountEditorArt(host){
 const list=editor.work?.state.deck||deck.deck
 const ids=[...new Set([...list.main,...list.extra,...list.side])]
 const btn=button(host,'Obrazki talii',()=>artDialog({duelIds:ids}))
 btn.disabled=!ids.length
 if(editor.ui?.results)button(host,'Obrazki wyników',()=>{
  const results=[...editor.ui.results.querySelectorAll('[data-id]')].map(t=>Number(t.dataset.id))
  artDialog({duelIds:results})
 }).title='Karty z widocznej strony wyników wyszukiwania'
}
// Analiza gotowej talii jest dołączana tylko raz i wyłącznie do identycznego składu.
async function accountBuiltinAnalysis(d){
 if(d.preset==='mcp-hero-cosmo-neos'||d.preset==='mcp-ars-magna-elfnote-bologna'){
  try{
   if(d.sharedCombosVersion!=='verified-v1'){
    const r=await fetch('/'+d.preset+'-combos.bin')
    if(!r.ok)throw Error('Nie udało się odczytać własnych comb')
    const own=await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json()
    if(!sameDeck(d.deck,edYdkRead(own.list).deck)||!Array.isArray(own.lines))throw Error('Comba nie pasują do składu talii')
    presetMerge(d,own);d.sharedCombosVersion='verified-v1';accountLocal(d)
   }
   const response=await fetch('/api/translations',{method:'POST',headers:{'content-type':'application/json','x-arena':'1'},body:JSON.stringify({op:'sharedAnalysis',code:d.preset})})
   if(!response.ok)throw Error('Nie udało się odczytać analizy')
   const {analysis}=await response.json()
   if(!analysis||d.sharedAnalysisVersion===analysis.source_changed)return
   const bytes=Uint8Array.from(atob(analysis.study),ch=>ch.charCodeAt(0))
   const data=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json()
   if(!sameDeck(d.deck,data.deck)||!Array.isArray(data.lines)||!Array.isArray(data.coverage))throw Error('Analiza nie pasuje do składu talii')
   presetMerge(d,data)
   d.references=data.references||[];d.budget=data.budget;d.deep=data.deep;d.scope=data.scope
   d.sharedAnalysisVersion=analysis.source_changed
   accountLocal(d)
  }catch(e){accountNote('Nie udało się wczytać analizy talii. '+e.message,true)}
  return
 }
 if(d.preset!=='mcp-destiny-hero-manaus'||d.analysisVersion==='manaus-1.3-48-v1')return
 try{
  const res=await fetch('/destiny-manaus-analysis.bin')
  if(!res.ok)throw Error('Nie udało się pobrać analizy')
  const data=await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).json()
  if(!sameDeck(d.deck,data.deck)||!Array.isArray(data.lines)||!Array.isArray(data.coverage))throw Error('Analiza nie pasuje do składu talii')
  presetMerge(d,data)
  d.references=data.references||[]
  d.budget=data.budget;d.deep=data.deep;d.scope=data.scope
  d.analysisVersion='manaus-1.3-48-v1'
  accountLocal(d)
 }catch(e){accountNote('Nie udało się wczytać analizy talii. '+e.message,true)}
}
const accountQuick=el($('decks').parentElement,'div',null)
accountQuick.id='studioQuick'
button(accountQuick,'Szukaj combo',()=>accountCombo(deck))
deckActionsRow.prepend(accountQuick)
button(accountQuick,'Arena 1 na 1',()=>{
 const id=deck.preset||deck.cloud?.id
 if(id&&!deck.cloud?.studioOnly)accountSend('arena',id)
 else if(!id&&deck!==base)manage()
 else toast('Wybierz w galerii talię zgodną z TCG lub Genesys.')
})
async function accountOpen({mode,id,scope,lineKey}){
 try{c2Pref=c2Prefs(window.tcgStorage.getItem(C2_KEY))}catch{}
 if(scope&&scope!==window.arenaScope)throw Error('Zmieniono konto. Odśwież stronę.')
 if(mode==='resume'){if(!$('modal').open&&!trainGame?.state)await accountRefresh();return}
 if($('modal').open){
  if(worker&&!confirm('Zamknąć bieżące okno i przerwać trwającą analizę?'))return
  close()
  await new Promise(resolve=>setTimeout(resolve,30))
 }
 await accountRefresh()
 if(mode==='editor'){await accountLoadDrafts();editorShow();return}
 if(mode==='featured'){
  if(trainGame?.state&&!confirm('Zakończyć bieżący trening z AI i otworzyć combo?'))return
  const pack=(await presetData())[id]?.lines
  const src=pack&&[...pack.own,...pack.lines].find(l=>l.key===lineKey)
  if(!src)throw Error('To combo nie jest już dostępne.')
  await presetOpen(id,d=>{
   const l=d.lines.find(l=>l.key===lineKey)||d.lines.find(l=>l.opening.join()===src.opening.join()&&l.picks?.join()===src.picks?.join())
   chooseDeck(d)
   if(l)openLine(l);else toast('To combo nie jest już dostępne.')
  })
  return
 }
 if(mode==='new'){editorOpen(null);return}
 let d=[...library.values()].find(x=>x.cloud?.id===id||x.preset===id)
 if(typeof id==='string'&&id.startsWith('mcp-')){
  const row=(await accountPost({op:'home'})).shared?.find(x=>x.id===id)
  if(!row)throw Error('Nie znaleziono talii wbudowanej.')
  if(!d||d.builtinUpdated!==row.updated){
   const {pool}=await editorLoad(),list=edYdkRead(row.list).deck
   const matches=d&&sameDeck(d.deck,list)
   if(d&&!matches&&(d.lines?.length||d.coverage?.length)){
    accountLocal({...d,id:'archive-'+crypto.randomUUID(),preset:undefined,title:d.title+' · poprzedni skład',edited:true})
   }
   d={...(matches?d:{}),id:'preset-'+id,title:row.name,preset:id,deck:list,cards:{...(matches?d.cards:{}),...edCards([...list.main,...list.extra,...list.side],pool)},format:pool.format,coverage:matches?d.coverage:[],lines:matches?d.lines:[],scope:matches?d.scope:'hands',builtinUpdated:row.updated}
   accountLocal(d)
  }
 }
 if(!d&&presetIndex().some(p=>p.id===id))await presetOpen(id,x=>{d=x})
 if(!d)throw Error('Nie znaleziono talii w bibliotece.')
 await accountBuiltinAnalysis(d)
 if(mode==='edit'){editorOpen(d);return}
 if(trainGame?.state&&d!==deck&&!confirm('Zakończyć bieżący trening z AI i zmienić talię?'))return
 if(mode==='ai'&&trainGame?.state&&trainSetup.rival===d.id){tab=TRAIN_TAB;draw();return}
 if(d!==deck)chooseDeck(d)
 else if(mode==='view'){tab=d.lines.length?'Odtwarzacz':'Test talii';draw()}
 if(mode==='ai'){trainSetup.rival=d.id;tab=TRAIN_TAB;draw()}
 if(mode==='combo')accountCombo(d)
 if(mode==='art')artDialog()
}
async function accountInit(){
 await Promise.race([window.localReady,new Promise(r=>setTimeout(r,4000))])
 await accountRefresh()
 await accountLoadDrafts()
 if(!accountPending)accountNote([...library.values()].some(d=>d.cloud?.pending)?'Zmiany tylko na tym urządzeniu':'Połączono z kontem ✓')
 if(parent!==window){
  window.addEventListener('message',e=>{
   if(e.origin!==location.origin||e.source!==parent||e.data?.channel!=='open-studio')return
   accountOpen(e.data).catch(e=>accountNote(e.message,true))
  })
  accountSend('ready')
 }else{
  button(accountQuick,'Arena',()=>accountSend('arena'))
  if(location.hash==='#trening'){tab=TRAIN_TAB;draw()}
 }
}
accountInit().catch(e=>{accountNote(e.message,true);button(accountStatus,'Ponów',()=>location.reload())})
