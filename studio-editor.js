// Edytor talii: zakładka „Edytor talii”. Logika, kontrola TCG i wyszukiwarka są w deck-editor.js (bez DOM); tu jest widok:
// wyszukiwarka z filtrami po lewej, talia w sekcjach pośrodku, podgląd karty po prawej; na wąskim ekranie panele jako zakładki.
// Korzysta z el/button/select/toast/modal ze studio-app.js oraz kafelków, obrazków i PSCT ze studio-view.js.
// ui-design: keep middot-join, arrow-link — „·”, „•” i strzałki w etykietach to dotychczasowy ton aplikacji.
const ED_TAB='Edytor talii',ED_DRAFTS='tcg13.editor.drafts'
// pool: pula według formatu edytowanej talii (TCG z datą listy albo Genesys); lists: listy formatów z pakietu strony (#formats).
// lax: „Pozwól na karty nielegalne” (domyślnie wyłączone: edytor odmawia kart spoza puli, zakazanych i ponad limit).
const editor={pool:null,index:null,loading:null,work:null,query:edQuery(),sel:null,panel:'search',side:false,filters:false,ui:null,seq:0,note:null,
 cards:null,lists:null,pools:new Map(),lax:false}

// ───── Dane: baza kart z pakietu strony (ten sam, z którego startuje silnik) i lista TCG ─────
// Rozpakowanie w osobnym, zwykłym workerze (działa też w studio.html otwartym z pliku), żeby strona nie zamierała.
function editorLoad(){
 if(editor.pool)return Promise.resolve(editor)
 if(!editor.loading){
  const unpack='async function unpack(t){const b=Uint8Array.from(atob(t),c=>c.charCodeAt(0));const p=JSON.parse(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip"))).text());return {cards:p.db,sets:p.scripts["archetype_setcode_constants.lua"]||""}}'
  editor.loading=new Promise((resolve,reject)=>{
   let w,url
   try{
    url=URL.createObjectURL(new Blob([unpack+';onmessage=e=>unpack(e.data).then(r=>postMessage(r),x=>postMessage({error:String(x&&x.message||x)}))'],{type:'text/javascript'}))
    w=new Worker(url)
   }catch(e){reject(e);return}
   const end=()=>{w.terminate();URL.revokeObjectURL(url)}
   w.onmessage=({data})=>{end();if(data.error)reject(Error(data.error));else resolve(data)}
   w.onerror=e=>{end();reject(Error(e.message||'nie udało się uruchomić workera'))}
   w.postMessage($('payload').textContent)
  }).then(async({cards,sets})=>{
   const bytes=Uint8Array.from(atob($('formats').textContent),s=>s.charCodeAt(0))
   editor.lists=dfLists(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json())
   editor.cards=cards
   editor.pool=editorPoolFor(null)
   editor.index=edIndex(editor.pool,edSetNames(sets))
   return editor
  }).catch(e=>{editor.loading=null;throw e})
 }
 return editor.loading
}
const editorId=()=>'ed'+Date.now().toString(36)+(editor.seq++).toString(36)
// Bieżąca data lokalna 'RRRR-MM-DD': domyślna lista i dopiski „obowiązuje od” (deck-format.js nie czyta zegara).
function editorToday(){const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}
// Pula dla zasad talii (bez zasad: TCG z domyślną listą); jedna pula na format, datę i limit.
function editorPoolFor(rules){
 const r=dfRules(rules,editor.lists),key=JSON.stringify(r)
 if(!editor.pools.has(key))editor.pools.set(key,edPool(editor.cards,null,dfFormatOf(r,editor.lists)))
 return editor.pools.get(key)
}
// Zasady talii z edytora po wczytaniu list: talia bez zasad to TCG z domyślną listą (to nie jest niezapisana zmiana).
function editorRulesSync(){
 const s=editor.work?.state
 if(!s){editor.pool=editorPoolFor(null);return}
 const same=JSON.stringify(s.rules??null)===s.savedRules
 s.rules=dfRules(s.rules,editor.lists)
 if(same)s.savedRules=JSON.stringify(s.rules)
 editor.pool=editorPoolFor(s.rules)
}
const editorTitles=()=>[...library.values()].map(d=>d.title)

// ───── Szkice (talie z błędami albo niedokończone): pamięć przeglądarki, poza biblioteką talii ─────
function editorDrafts(){try{const list=JSON.parse(localStorage.getItem(ED_DRAFTS)||'[]');return Array.isArray(list)?list:[]}catch{return []}}
function editorDraftsWrite(list){
 try{localStorage.setItem(ED_DRAFTS,JSON.stringify(list));return true}
 catch{toast('Nie udało się zapisać szkicu: pamięć przeglądarki jest niedostępna.');return false}
}
function editorDraftSave(){
 const w=editor.work,list=editorDrafts()
 w.draft=w.draft||editorId()
 const item={id:w.draft,title:w.state.title.trim()||'Szkic talii',deck:w.state.deck,header:w.state.header,rules:w.state.rules,target:w.target&&!w.fresh?w.target.id:null}
 const at=list.findIndex(d=>d.id===item.id)
 if(at<0)list.push(item);else list[at]=item
 if(!editorDraftsWrite(list))return
 edMarkSaved(w.state)
 w.drafted=true
 editorSay('Zapisano szkic „'+item.title+'”. Szkic czeka w edytorze; do analizy trafi talia zapisana w bibliotece.')
 editorButtons()
 return true
}
function editorDraftDrop(id){if(id)editorDraftsWrite(editorDrafts().filter(d=>d.id!==id))}

// ───── Wejścia ─────
// Niezapisane zmiany: pytanie przed porzuceniem talii z edytora, przed wyjściem z zakładki i przed zamknięciem strony.
function editorDiscard(){
 const w=editor.work
 return !w||!edDirty(w.state)||confirm('Porzucić niezapisane zmiany w talii „'+(w.state.title||'bez nazwy')+'”?')
}
function editorLeave(){
 const w=editor.work
 return !w||!edDirty(w.state)||confirm('Talia „'+(w.state.title||'bez nazwy')+'” ma niezapisane zmiany. Zostaną w edytorze do zamknięcia strony, ale w bibliotece ich jeszcze nie ma. Wyjść z edytora?')
}
window.addEventListener('beforeunload',e=>{
 if(editor.work&&edDirty(editor.work.state)){e.preventDefault();e.returnValue=''}
})
function editorShow(){stop();quiz=null;tab=ED_TAB;close();draw()}
// entry: pozycja biblioteki albo null (nowa talia). Talia wbudowana i przykładowa otwierają się jako kopia.
function editorOpen(entry,draft){
 if(!editorDiscard())return
 let target=entry||null,fresh=false
 if(entry&&(edBuiltin(entry)||entry===base)){target=edCopyEntry(entry,editorId(),editorTitles());fresh=true}
 // Zasady (format, data listy, limit punktów) z talii albo szkicu; uzupełnia je editorRulesSync po wczytaniu list.
 const state=draft?edState(draft.deck,{header:draft.header||null,title:draft.title,rules:draft.rules||null}):edState(target?.deck,{header:target?.header||null,title:target?.title||'Nowa talia',rules:target?.rules||null})
 // Szkic różni się od talii w bibliotece, więc od razu liczy się jako niezapisany.
 if(draft)state.saved=''
 editor.work={state,target,fresh,origin:fresh?entry.title:null,draft:draft?.id||null,notice:null}
 editor.sel=null;editor.note=null
 editor.panel=state.deck.main.length?'deck':'search'
 if(editor.lists)editorRulesSync()
 editorShow()
}
// Talia wbudowana spoza biblioteki: kopia z gotowymi liniami prosto z danych strony; sama talia wbudowana nie jest zapisywana.
async function editorPreset(id){
 const p=presetIndex().find(x=>x.id===id)
 if(!p)return
 const home=[...library.values()].find(d=>edBuiltin(d)&&(d.preset===id||d.id==='preset-'+id))
 let all
 try{all=await presetData()}catch(e){toast('Nie udało się odczytać talii wbudowanej. '+e.message);return}
 // Nagłówek „#created by …” z pliku talii wbudowanej idzie do kopii (eksport YDK go zachowa).
 const d=all[id],file=d.lines,header=edYdkRead(d.ydk).header||undefined
 if(home)return editorOpen({...home,header})
 editorOpen(presetStatus(file,d.expected).ok
  ?{header,id:'preset-'+id,title:p.name,preset:id,deck:file.deck,cards:file.cards,format:file.cardFormat,coverage:file.coverage,lines:[...file.own,...file.lines].map(unpackLine),budget:12,scope:'solo',...presetFlags(p)}
  :{header,id:'preset-'+id,title:p.name,preset:id,deck:edYdkRead(d.ydk).deck,cards:{},format:'',coverage:[],lines:[],scope:'hands'})
}
function editorFile(then){
 const input=document.createElement('input')
 input.type='file';input.accept='.ydk,text/plain'
 input.onchange=async()=>{
  const file=input.files[0]
  if(!file)return
  if(file.size>65536){toast('Wybierz plik .ydk do 64 KB.');return}
  try{then(edYdkRead(await file.text()),file.name.replace(/\.ydk$/i,''))}catch(e){toast('Nie można odczytać pliku. '+e.message)}
 }
 input.click()
}

// ───── Widok ─────
function editorHead(head){
 el(head,'div',(editor.pool?.format||'TCG')+'   /   EDYTOR','tag')
 el(head,'h1','Edytor talii')
}
function editorBack(){
 const w=editor.work
 if(!w)return
 const home=()=>{
  close()
  editor.work=null;editor.sel=null;editor.note=null
  editorShow()
  const heading=v.querySelector('.edhome h2')
  if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true});heading.scrollIntoView({block:'nearest'})}
 }
 if(!edDirty(w.state)){home();return}
 modal('Niezapisane zmiany')
 el(c,'p','Czy zachować „'+(w.state.title.trim()||'Nowa talia')+'” jako szkic przed powrotem do listy talii?')
 const buttons=el(c,'div',null,'flex')
 button(buttons,'Zapisz szkic i wróć',()=>{if(editorDraftSave())home()},'primary').focus()
 button(buttons,'Kontynuuj edycję',close)
 button(buttons,'Wyjdź bez zapisu',home,'plain')
}
function editorView(){
 if(editor.work){
  const nav=el(v,'div',null,'ednav')
  const back=button(nav,'Wróć do listy talii',editorBack)
  back.classList.add('edback')
  el(nav,'strong',editor.work.state.title||'Nowa talia','edcurrent')
 }
 const root=el(v,'div',null,'editor')
 editor.ui=null
 if(!editor.pool){
  const box=el(root,'section',null,'box inspect')
  el(box,'span','EDYTOR TALII','tag')
  el(box,'h2','Wczytywanie bazy kart…')
  const note=el(box,'p','Baza kart i lista TCG są częścią aplikacji. Nic nie jest pobierane z sieci.','muted')
  note.setAttribute('role','status')
  editorLoad().then(()=>{if(root.isConnected)draw()},e=>{
   if(!root.isConnected)return
   note.textContent='Nie udało się wczytać bazy kart. '+e.message;note.className='err'
   button(box,'Spróbuj ponownie',content)
  })
  return
 }
 editorRulesSync()
 if(!editor.work){editorHome(root);return}
 root.classList.add('edwork')
 const tabs=el(root,'div',null,'edtabs')
 tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','Panele edytora')
 for(const [key,label] of [['search','Szukaj'],['deck','Talia'],['card','Karta']]){
  const b=button(tabs,label,()=>editorPanel(key,true))
  b.setAttribute('role','tab');b.dataset.panel=key
 }
 const search=el(root,'section',null,'box edsearch'),list=el(root,'section',null,'box eddeck'),card=el(root,'aside',null,'box edcard')
 search.setAttribute('aria-label','Wyszukiwarka kart');list.setAttribute('aria-label','Talia');card.setAttribute('aria-label','Wybrana karta')
 editor.ui={root,tabs,search,deck:list,card,navTitle:v.querySelector('.edcurrent')}
 editorSearchPanel(search)
 editorDeckPanel()
 if(!editor.sel&&list.querySelector('.edtile'))editorPick(list.querySelector('.edtile'))
 else editorCardPanel()
 editorPanel(editor.panel)
 editorDrag(root)
 root.onkeydown=editorKeys
 root.onclick=editorClick
 root.oncontextmenu=editorMenu
 root.addEventListener('focusin',e=>{const t=e.target.closest?.('.edtile');if(t)editorPick(t)})
 // Crossing the deck on the way from search to the preview should not replace the card.
 let hover
 root.addEventListener('pointerover',e=>{
  if(e.pointerType!=='mouse')return
  const t=e.target.closest?.('.edtile')
  if(t&&t.contains(e.relatedTarget))return
  clearTimeout(hover)
  if(t)hover=setTimeout(()=>{
   if(t.isConnected&&t.matches(':hover')&&!editor.drag?.ghost)editorPick(t)
  },100)
 })
}
// jump: przejście wywołane przez użytkownika w układzie z zakładkami przewija do początku panelu.
function editorPanel(key,jump){
 editor.panel=key
 const ui=editor.ui
 if(!ui)return
 ui.root.dataset.panel=key
 const tabbed=getComputedStyle(ui.tabs).display!=='none'
 // Przy dwóch kolumnach talia jest zawsze widoczna, a lewa kolumna pokazuje wtedy wyszukiwarkę.
 const shown=key==='deck'&&tabbed&&getComputedStyle(ui.tabs.children[1]).display==='none'?'search':key
 if(jump&&tabbed&&ui.root.getBoundingClientRect().top<0)ui.root.scrollIntoView({block:'start'})
 for(const b of ui.tabs.children){
  b.setAttribute('aria-selected',String(b.dataset.panel===shown));b.classList.toggle('on',b.dataset.panel===shown)
  if(b.dataset.panel==='deck')b.textContent='Talia '+ED_SECTIONS.map(s=>editor.work.state.deck[s].length).join('/')
 }
}
// Ekran startowy edytora: nowa talia, talie z biblioteki, talie wbudowane (jako kopie) i szkice.
function editorHome(root){
 const box=el(root,'section',null,'box inspect edhome')
 el(box,'span','EDYTOR TALII · TCG · GENESYS','tag')
 el(box,'h2','Zbuduj albo popraw talię')
 el(box,'p','Wyszukiwarka obejmuje całą bazę kart aplikacji ('+editor.index.size+' kart). Kontrola formatu działa na bieżąco: TCG z listą zakazanych i limitowanych z wybranej daty albo Genesys z punktami, do tego limity kopii i rozmiary sekcji.')
 const bar=el(box,'div',null,'flex')
 button(bar,'Nowa talia',()=>editorOpen(null),'primary')
 button(bar,'Importuj YDK do edytora',()=>editorFile((r,name)=>{
  editorOpen(null,{deck:r.deck,header:r.header,title:name})
  if(r.errors.length)toast('Pominięto wiersze: '+r.errors.length)
 }))
 button(bar,'Pobierz wszystkie obrazki',artAll).title='Pobiera obrazki wszystkich kart z bazy aplikacji z YGOPRODeck i zapisuje je na tym komputerze (tylko w aplikacji z kolejką)'
 const row=(parent,title,info,label,fn,more)=>{
  const line=el(parent,'div',null,'row edrow')
  const text=el(line,'div')
  el(text,'strong',title);el(text,'span',info,'muted')
  const acts=el(line,'div',null,'flex')
  button(acts,label,fn)
  more?.(acts)
 }
 const sizes=d=>d.main.length+' Main · '+d.extra.length+' Extra · '+d.side.length+' Side'
 const drafts=editorDrafts()
 if(drafts.length){
  el(box,'h3','Szkice')
  for(const d of drafts)row(box,d.title,sizes(d.deck)+' · niezapisany w bibliotece','Otwórz szkic',()=>editorOpen(d.target?library.get(d.target)||null:null,d),acts=>button(acts,'Usuń szkic',()=>{
   if(confirm('Usunąć szkic „'+d.title+'”?')){editorDraftDrop(d.id);content()}
  },'plain'))
 }
 el(box,'h3','Talie w bibliotece')
 const labels=deckLabels([...library.values()])
 for(const d of library.values()){
  const copy=!!d.preset||d===base
  row(box,labels.get(d.id),sizes(d.deck)+' · '+dfLabel(dfRules(d.rules,editor.lists))+(d.lines.length?' · linie '+d.lines.length:'')+(d.staleLines?.length?' · nieaktualne '+d.staleLines.length:'')+(copy?' · wbudowana, tylko do odczytu':''),copy?'Edytuj kopię':'Edytuj talię',()=>editorOpen(d),acts=>button(acts,'Przetłumacz',()=>trDialog(labels.get(d.id),d.deck),'plain').title='Przetłumacz teksty kart tej talii')
 }
 const built=presetIndex().filter(p=>![...library.values()].some(d=>d.preset===p.id))
 if(built.length){
  el(box,'h3','Talie wbudowane')
  el(box,'p','Talia wbudowana otwiera się jako kopia z własnymi liniami i combo. Oryginał się nie zmienia.','muted')
  for(const p of built)row(box,p.name,[p.style,p.lines?'linie solvera '+p.lines:'',p.combos?'własne combo '+p.combos:''].filter(Boolean).join(' · '),'Edytuj kopię',()=>editorPreset(p.id))
 }
}

// ───── Wyszukiwarka ─────
function editorSearchPanel(box){
 const q=editor.query,ui=editor.ui,index=editor.index
 const again=()=>{q.page=0;editorResults()}
 const press=(b,on)=>{b.setAttribute('aria-pressed',String(on));b.classList.toggle('on',on)}
 el(box,'span','BAZA KART · '+editor.pool.format,'tag')
 const name=el(box,'input')
 name.type='search';name.placeholder='Nazwa karty…';name.setAttribute('aria-label','Szukaj karty po nazwie');name.value=q.name
 name.oninput=()=>{q.name=name.value;again()}
 const more=el(box,'details',null,'edfilters')
 more.open=editor.filters
 more.ontoggle=()=>{editor.filters=more.open}
 const summary=el(more,'summary','Filtry')
 const form=el(more,'div',null,'edform')
 const field=(label,node,wide)=>{const l=el(form,'label',label,wide?'wide':'');l.append(node);return node}
 const text=field('TEKST EFEKTU',document.createElement('input'),true)
 text.type='search';text.placeholder='np. draw 2 cards';text.value=q.text
 text.oninput=()=>{q.text=text.value;again()}
 const kind=field('RODZAJ KARTY',document.createElement('select'))
 for(const [k,label] of [['','Wszystkie'],...ED_KINDS])el(kind,'option',label).value=k
 kind.value=q.kind
 const subs=el(form,'div',null,'edsubs wide')
 subs.setAttribute('role','group');subs.setAttribute('aria-label','Podtypy')
 const showSubs=()=>{
  subs.replaceChildren()
  subs.hidden=!q.kind
  for(const [key,label] of ED_SUBTYPES[q.kind]||[]){
   const b=button(subs,label,()=>{
    q.sub=q.sub.includes(key)?q.sub.filter(k=>k!==key):[...q.sub,key]
    press(b,q.sub.includes(key));again()
   })
   press(b,q.sub.includes(key))
  }
 }
 kind.onchange=()=>{q.kind=kind.value;q.sub=[];showSubs();again()}
 const attribute=field('ATRYBUT',document.createElement('select'))
 for(const [k,label] of [[0,'Dowolny'],...ED_ATTRIBUTES])el(attribute,'option',label).value=k
 attribute.value=q.attribute
 attribute.onchange=()=>{q.attribute=+attribute.value;again()}
 const race=field('TYP POTWORA',document.createElement('select'))
 for(const [k,label] of [[0,'Dowolny'],...ED_RACES.slice().sort((a,b)=>a[1].localeCompare(b[1]))])el(race,'option',label).value=k
 race.value=q.race
 race.onchange=()=>{q.race=+race.value;again()}
 const range=(label,key,max,step)=>{
  const set=el(form,'fieldset',null,'edrange')
  el(set,'legend',label)
  ;['od','do'].forEach((word,i)=>{
   const n=el(set,'input')
   n.type='number';n.min=0;n.max=max;n.step=step;n.placeholder=word;n.inputMode='numeric'
   n.setAttribute('aria-label',label+' '+word);n.value=q[key][i]??''
   n.oninput=()=>{q[key]=q[key].slice();q[key][i]=n.value===''?null:+n.value;again()}
  })
 }
 range('POZIOM / RANGA / LINK','level',13,1);range('ATK','atk',9999,50);range('DEF','def',9999,50)
 const set=field('ARCHETYP',document.createElement('input'),true)
 const options=el(form,'datalist');options.id='edsets'
 for(const s of index.sets)el(options,'option').value=s.name
 set.setAttribute('list','edsets');set.placeholder='np. Memento';set.type='search'
 set.value=index.sets.find(s=>s.code===q.set)?.name||''
 set.oninput=()=>{
  const want=set.value.trim().toLowerCase()
  const hit=want&&(index.sets.find(s=>s.name.toLowerCase()===want)||(index.sets.filter(s=>s.name.toLowerCase().includes(want)).length===1&&index.sets.find(s=>s.name.toLowerCase().includes(want))))
  const code=hit?hit.code:0
  set.classList.toggle('miss',!!want&&!hit)
  if(code!==q.set){q.set=code;again()}
 }
 const sort=field('SORTOWANIE',document.createElement('select'))
 for(const [k,label] of ED_SORTS)el(sort,'option',label).value=k
 sort.value=q.sort
 sort.onchange=()=>{q.sort=sort.value;again()}
 const dir=button(form,'',()=>{q.desc=!q.desc;showDir();again()},'eddir')
 const showDir=()=>{dir.textContent=q.desc?'Malejąco ↓':'Rosnąco ↑';dir.setAttribute('aria-label','Kolejność sortowania: '+(q.desc?'malejąco':'rosnąco'))}
 showDir()
 const legal=el(box,'label',null,'check')
 const only=el(legal,'input');only.type='checkbox';only.checked=q.legal
 legal.append(' Tylko legalne w formacie')
 legal.title='Według formatu i daty listy talii. Wyłącz, żeby zobaczyć też karty zakazane, spoza puli, wydane po okresie listy i (w Genesys) potwory Link i Pendulum.'
 only.onchange=()=>{q.legal=only.checked;again()}
 const allow=el(box,'label',null,'check')
 const lax=el(allow,'input');lax.type='checkbox';lax.checked=editor.lax
 allow.append(' Pozwól na karty nielegalne')
 allow.title='Karty spoza puli, zakazane i ponad limit wejdą do talii. Talię z problemami zapiszesz po potwierdzeniu, z oznaczeniem „nielegalna”.'
 lax.onchange=()=>{
  editor.lax=lax.checked
  editorSay(lax.checked?'Karty nielegalne można dodawać. Problemy pokaże lista pod nazwą talii.':'Edytor znowu odmawia kart nielegalnych.')
  editorCardPanel()
 }
 button(more,'Wyczyść filtry',()=>{
  editor.query=edQuery({name:q.name,legal:q.legal})
  box.replaceChildren();editorSearchPanel(box)
 },'plain')
 ui.filterCount=()=>{
  const n=[q.text.trim(),q.kind,q.sub.length,q.attribute,q.race,q.set,...['level','atk','def'].map(k=>q[k].some(x=>x!=null))].filter(Boolean).length
  summary.textContent='Filtry'+(n?' · '+n:'')
 }
 const where=el(box,'div',null,'flex edwhere')
 where.setAttribute('role','group');where.setAttribute('aria-label','Kliknięcie karty dodaje ją do')
 el(where,'span','Klik dodaje do','muted')
 const toMain=button(where,'Main / Extra',()=>{editor.side=false;showWhere()}),toSide=button(where,'Side',()=>{editor.side=true;showWhere()})
 const showWhere=()=>{press(toMain,!editor.side);press(toSide,editor.side)}
 showWhere()
 const bar=el(box,'div',null,'row edpager')
 ui.total=el(bar,'label','')
 const nav=el(bar,'div',null,'flex')
 ui.prev=button(nav,'←',()=>{q.page--;editorResults()});ui.prev.setAttribute('aria-label','Poprzednia strona wyników')
 ui.page=el(nav,'span','','muted')
 ui.next=button(nav,'→',()=>{q.page++;editorResults()});ui.next.setAttribute('aria-label','Następna strona wyników')
 ui.say=el(box,'p','','edsay muted')
 ui.say.setAttribute('role','status')
 if(editor.note)editorSay(editor.note.text,editor.note.bad)
 ui.results=el(box,'div',null,'edgrid edresults')
 ui.results.setAttribute('role','group');ui.results.setAttribute('aria-label','Wyniki wyszukiwania')
 el(box,'p','Klik albo Enter dodaje kartę, prawy klik albo Delete usuwa kopię, strzałki przechodzą po wynikach. Myszą można też przeciągać karty do sekcji talii.','muted edhint')
 showSubs()
 editorResults()
}
function editorSay(text,bad){
 editor.note={text,bad:!!bad}
 const say=editor.ui?.say
 if(!say)return
 say.textContent=text
 say.className='edsay '+(bad?'err':'ok')
}
function editorResults(){
 const ui=editor.ui,q=editor.query
 const r=edSearch(editor.index,q,editor.pool)
 q.page=r.page
 ui.filterCount()
 ui.total.textContent='WYNIKI · '+r.total
 ui.page.textContent=(r.page+1)+' / '+r.pages
 ui.prev.disabled=r.page<=0;ui.next.disabled=r.page>=r.pages-1
 ui.results.replaceChildren()
 if(!r.total){
  el(ui.results,'p',q.legal?'Brak kart dla tych filtrów. Wyłącz „Tylko legalne w formacie”, żeby zobaczyć też karty zakazane i spoza puli.':'Brak kart dla tych filtrów.','muted')
  return
 }
 r.ids.forEach((id,i)=>{
  const t=editorTile(ui.results,id)
  t.dataset.from='results';t.tabIndex=i?-1:0
 })
 editorBadges()
}
function editorFace(node,id,full){
 const src=cardImage(id,full),name=editor.pool.name(id)
 const mark=()=>Object.assign(document.createElement('em'),{textContent:name.split(/[\s-]/).filter(Boolean).slice(0,3).map(w=>w[0]).join('')})
 if(!src){node.append(mark());return}
 const img=el(node,'img')
 img.alt='';img.loading='lazy';img.decoding='async';img.draggable=false
 // brak pliku lub uszkodzony obraz: wracamy do kafelka z nazwą i typem
 img.onerror=()=>{img.remove();node.classList.remove('art');node.prepend(mark())}
 img.src=src
 node.classList.add('art')
}
function editorTile(parent,id){
 const x=editor.pool.card(id),[kind,color]=tileKind(x)
 const b=el(parent,'button',null,'tile edtile')
 b.type='button';b.style.setProperty('--tile',color);b.dataset.id=id
 editorFace(b,id)
 el(b,'i',kind)
 el(b,'strong',editor.pool.name(id))
 return b
}
const ED_MARK={banned:'ZAKAZ',out:'POZA TCG',limited:'LIMIT 1',semi:'LIMIT 2'}
// Znak na kafelku: limit z listy TCG, punkty Genesys albo zakaz (w Genesys „LINK ✕” / „PEND ✕”); zawsze tekst, nie tylko kolor.
function editorLabel(t,extra){
 const pool=editor.pool,id=+t.dataset.id,x=pool.card(id),[key,text]=edStatus(pool,id)
 t.querySelector('.edmark')?.remove();t.querySelector('.edpts')?.remove()
 if(key==='points')el(t,'span',pool.points(id)+' pkt','edpts')
 else if(key==='genesys')el(t,'span',(x.type&0x4000000?'LINK':'PEND')+' ✕','edmark banned')
 else if(key==='out'&&pool.kind(id)==='unreleased')el(t,'span','NOWSZA','edmark out')
 // Zapowiedź: plakietka z planowaną premierą TCG albo dopiskiem „tylko OCG”.
 else if(key==='out'&&pool.kind(id)==='upcoming'){const m=el(t,'span','ZAPOWIEDŹ','edmark upcoming'),note=dfUpcomingNote(x);if(note)el(m,'small',note.replace('premiera ',''))}
 else if(key!=='free')el(t,'span',ED_MARK[key],'edmark '+key)
 const label=pool.name(id)+(x?' · '+typeLine(x):'')+' · '+text+(extra?' · '+extra:'')
 t.title=label;t.setAttribute('aria-label',label)
}
// Liczba kopii w talii na kafelkach wyników (bez przerysowania wyników, żeby fokus klawiatury został na karcie).
function editorBadges(){
 const ui=editor.ui,s=editor.work.state
 for(const t of ui.results.querySelectorAll('.edtile')){
  const n=edCopies(s.deck,editor.pool,+t.dataset.id)
  t.querySelector('.edcopies')?.remove()
  if(n)el(t,'span','×'+n,'edcopies')
  editorLabel(t,'w talii '+n)
 }
}

// ───── Talia ─────
function editorDeckPanel(focus){
 const w=editor.work,s=w.state,pool=editor.pool,ui=editor.ui,box=ui.deck
 box.replaceChildren()
 const check=edCheck(s.deck,pool),problems=check.problems,stats=edStats(s.deck,pool)
 el(box,'span',(w.fresh?'KOPIA TALII „'+w.origin+'”':w.target?'TALIA Z BIBLIOTEKI':'NOWA TALIA')+(w.target?.illegal&&!w.fresh?' · ⚠ '+w.target.illegal.label.toUpperCase():''),'tag')
 const head=el(box,'div',null,'edname')
 const label=el(head,'label','NAZWA TALII');label.htmlFor='edname'
 const name=el(head,'input');name.id='edname';name.maxLength=80;name.value=s.title;name.autocomplete='off'
 name.oninput=()=>{s.title=name.value;ui.navTitle.textContent=s.title||'Nowa talia';editorButtons()}
 editorFormatBar(box,check)
 const tools=el(box,'div',null,'flex edtools')
 ui.undo=button(tools,'↶ Cofnij',()=>editorUndo(false));ui.undo.title='Ctrl+Z'
 ui.redo=button(tools,'↷ Ponów',()=>editorUndo(true));ui.redo.title='Ctrl+Y'
 button(tools,'Sortuj',()=>{if(edSort(s,pool))editorChanged('Posortowano talię.')}).title='Potwory, zaklęcia, pułapki; w Extra Fusion, Synchro, Xyz, Link'
 button(tools,'Wyczyść',()=>{if(edClear(s))editorChanged('Wyczyszczono talię. Cofnij przywraca karty.')})
 button(tools,'Przetłumacz talię',()=>trDialog(s.title.trim()||'Talia',s.deck)).title='Tłumaczy teksty kart tej talii przez lokalną Ollamę (w tle aplikacji z kolejką)'
 const save=el(box,'div',null,'flex edsave')
 ui.save=button(save,'Zapisz',()=>editorSave(false),'primary')
 ui.draft=button(save,'Zapisz szkic',editorDraftSave)
 ui.copy=button(save,'Zapisz jako kopię',()=>editorSave(true))
 button(save,'Eksportuj YDK',()=>download(edFileName(s.title),edYdkText(s.deck,s.header)))
 button(save,'Importuj YDK do edytora',()=>editorFile((r,file)=>{
  if(!edReplace(s,r.deck,r.header)){editorSay('Plik ma tę samą listę kart co talia w edytorze.');return}
  if(!s.title.trim()||s.title==='Nowa talia')s.title=file.slice(0,80)
  editorChanged('Wczytano YDK „'+file+'”: '+ED_SECTIONS.map(k=>r.deck[k].length).join(' / ')+' kart'+(r.errors.length?' · pominięto wiersze: '+r.errors.length:'')+'. Cofnij przywraca poprzednią talię.')
 }))
 ui.run=button(save,'Analizuj talię',()=>editorAnalyse(w.target))
 ui.dirty=el(box,'p','','muted eddirty')
 if(w.notice)editorNotice(box,w.notice)
 const report=el(box,'div',null,'edcheck'+(problems.length?' bad':''))
 report.setAttribute('role','status')
 if(!problems.length)el(report,'p','✓ Zgodna z '+pool.format+' · gotowa do analizy','ok')
 else{
  el(report,'h3','⚠ Problemy · '+problems.length+' · '+pool.format)
  const list=el(report,'ul')
  for(const p of problems){
   const li=el(list,'li')
   if(p.code!=null&&pool.card(p.code)){button(li,p.name,()=>editorFocusCard(p.code),'plain');li.append(' · '+p.reason)}
   else li.textContent=p.text
  }
  el(report,'p','Talię z problemami zapiszesz jako szkic albo po potwierdzeniu, z oznaczeniem „'+edIllegalLabel(pool)+'”.','muted')
 }
 const st=el(box,'div',null,'edstats')
 const chips=el(st,'div',null,'flex')
 for(const [text,n] of [['Potwory',stats.main.monsters],['Zaklęcia',stats.main.spells],['Pułapki',stats.main.traps]])el(chips,'span',text+' • '+n,'chip')
 const curve=el(st,'div',null,'edcurve'),levels=stats.levels.map((n,lv)=>[lv,n]).slice(1),top=Math.max(1,...levels.map(x=>x[1]))
 curve.setAttribute('role','img')
 curve.setAttribute('aria-label','Krzywa poziomów potworów w Main Decku: '+(levels.filter(x=>x[1]).map(([lv,n])=>'poziom '+lv+' • '+n).join(', ')||'brak potworów'))
 curve.title='Liczba potworów w Main Decku według poziomu'
 for(const [lv,n] of levels){
  const col=el(curve,'span',null,n?'':'zero')
  el(col,'b',n?String(n):'')
  el(col,'i').style.height=Math.round(n/top*100)+'%'
  el(col,'small',String(lv))
 }
 // Problemy z całej talii (limit kopii) nie mają sekcji: zaznaczają każdą kopię karty.
 const bad=new Set(problems.filter(p=>p.code!=null).map(p=>(p.section==null?'*':p.section)+':'+(p.section==null?pool.same(p.code):p.code)))
 for(const sec of ED_SECTIONS){
  const [min,max]=ED_SIZE[sec],n=s.deck[sec].length,part=el(box,'section',null,'edsection')
  const row=el(part,'div',null,'row')
  el(row,'h3',ED_LABEL[sec].toUpperCase())
  const info=el(row,'div',null,'flex')
  if(sec==='extra'&&n)el(info,'span',[['Fusion',stats.extra.fusion],['Synchro',stats.extra.synchro],['Xyz',stats.extra.xyz],['Link',stats.extra.link]].filter(x=>x[1]).map(x=>x[0]+' '+x[1]).join(' · '),'muted')
  el(info,'span',n+' / '+(min?min+'–'+max:'do '+max),'chip'+(n<min||n>max?' err':''))
  const zone=el(part,'div',null,'edgrid edzone')
  zone.dataset.section=sec
  zone.setAttribute('role','group');zone.setAttribute('aria-label',ED_LABEL[sec]+', kart: '+n)
  if(!n)el(zone,'p',sec==='side'?'Side Deck jest pusty. Przełącz „Klik dodaje do” na Side albo przeciągnij tu kartę.':sec==='extra'?'Extra Deck jest pusty. Potwory Fusion, Synchro, Xyz i Link trafiają tu same.':'Kliknij kartę w wynikach albo przeciągnij ją tutaj.','muted')
  s.deck[sec].forEach((id,i)=>{
   const t=editorTile(zone,id)
   t.dataset.from=sec;t.dataset.index=i;t.tabIndex=-1
   if(bad.has(sec+':'+id)||bad.has('*:'+pool.same(id)))t.classList.add('edbad')
   if(editor.sel?.from===sec&&editor.sel.index===i)t.classList.add('sel')
   editorLabel(t,ED_LABEL[sec]+', pozycja '+(i+1))
  })
 }
 const first=box.querySelector('.edzone .edtile')
 if(first)first.tabIndex=0
 editorButtons()
 editorPanel(editor.panel)
 if(focus){
  const list=box.querySelectorAll('.edzone[data-section="'+focus.section+'"] .edtile')
  ;(list[Math.min(focus.index,list.length-1)]||ui.results.querySelector('.edtile'))?.focus()
 }
}
function editorButtons(){
 const w=editor.work,ui=editor.ui
 if(!ui?.save)return
 const s=w.state,problems=edProblems(s.deck,editor.pool).length,dirty=edDirty(s)
 const mark='Talia ma problemy ('+problems+'): zapis po potwierdzeniu, z oznaczeniem „'+edIllegalLabel(editor.pool)+'”'
 ui.undo.disabled=!s.past.length;ui.redo.disabled=!s.future.length
 ui.save.disabled=!dirty&&!w.fresh&&!!w.target
 ui.save.title=problems?mark:'Zapisuje talię w bibliotece aplikacji'
 ui.copy.title=problems?mark+'; nowa pozycja biblioteki':'Zapisuje talię jako nową pozycję biblioteki; poprzednia zostaje bez zmian'
 ui.draft.hidden=!problems
 // Talia nielegalna zapisana po potwierdzeniu też idzie do solvera (z oznaczeniem).
 ui.run.disabled=dirty||!w.target||w.fresh||!!w.drafted||!!problems&&!w.target.illegal
 ui.run.title=ui.run.disabled?'Najpierw zapisz talię w bibliotece':'Otwiera okno analizy dla zapisanej listy kart; nowe linie dołączą do tej talii'
 ui.dirty.textContent=dirty?'● Niezapisane zmiany':w.drafted?'Szkic zapisany w edytorze'+(w.target&&!w.fresh?' · w bibliotece jest poprzednia wersja talii':' · talii nie ma jeszcze w bibliotece'):w.target&&!w.fresh?'Zapisana w bibliotece':w.fresh?'Kopia jeszcze niezapisana w bibliotece':''
}
// Podsumowanie po zapisie: linie zachowane i nieaktualne, przejście do analizy.
function editorNotice(box,n){
 const note=el(box,'div',null,'delta ednotice')
 note.setAttribute('role','status')
 el(note,'p','Zapisano „'+n.entry.title+'” w bibliotece. '+edRefitText(n.refit)+'.','ok')
 if(n.refit.stale){
  el(note,'p','Linie nieaktualne po zmianie talii używają kart, których w talii już nie ma. Nie biorą udziału w szukaniu, rankingu ani w bibliotece AI; wrócą, gdy karty wrócą.','muted')
  const d=el(note,'details')
  el(d,'summary','Nieaktualne linie · '+n.refit.stale)
  const look=id=>n.entry.cards[id]?.name||editor.pool.name(id)
  for(const l of n.entry.staleLines.slice(0,40))el(d,'p',(isOwn(l)?'Własne combo':'Solver')+' • '+l.opening.map(look).join(' + ')+' · brakuje: '+l.stale.missing.map(m=>look(m.id)+(m.need>1?' ('+m.have+' z '+m.need+')':'')).join(', '),'muted')
  if(n.entry.staleLines.length>40)el(d,'p','… i jeszcze '+(n.entry.staleLines.length-40),'muted')
 }
 const bar=el(note,'div',null,'flex')
 button(bar,'Analizuj tę talię',()=>editorAnalyse(n.entry),'primary').title='Otwiera okno analizy dla zapisanej listy kart; nowe linie dołączą do tej talii'
 button(bar,'Otwórz talię',()=>chooseDeck(n.entry))
 button(bar,'Zamknij edytor',()=>{if(editorDiscard()){editor.work=null;content()}},'plain')
}
// Po każdej zmianie talii: sekcje, liczniki, problemy, znaczki kopii w wynikach i podgląd karty.
function editorChanged(text,bad,focus){
 editor.work.notice=null;editor.work.drafted=false
 if(text)editorSay(text,bad)
 editorDeckPanel(focus)
 editorBadges()
 editorCardPanel()
}
function editorRefuse(reason){editorSay('Odmowa • '+reason,true);toast(reason)}
const ED_LAX_HINT=' · Włącz „Pozwól na karty nielegalne”, żeby dodać ją mimo to.'
function editorAdd(id,section,index){
 const s=editor.work.state,pool=editor.pool,r=edAdd(s,pool,id,section,index,editor.lax)
 if(!r.ok){editorRefuse(r.reason+(!editor.lax&&!edRefusal(s.deck,pool,id,section||edHome(pool,id),false,true)?ED_LAX_HINT:''));return false}
 const n=edCopies(s.deck,pool,id),warn=pool.issue(id)||(n>pool.limit(id)?'ponad limit kopii':'')
 editorChanged('Dodano „'+pool.name(id)+'” do '+ED_LABEL[r.section]+' · kopii w talii: '+n+(warn?' · ⚠ '+warn:''),!!warn)
 return true
}
// Usuwa jedną kopię karty: najpierw z jej sekcji (Main albo Extra), potem z Side.
function editorTake(id){
 const s=editor.work.state,pool=editor.pool,key=pool.same(id)
 for(const sec of [edHome(pool,id),'side','main','extra']){
  const at=s.deck[sec].findLastIndex(x=>pool.same(x)===key)
  if(at>=0){edRemove(s,sec,at);editorChanged('Usunięto „'+pool.name(id)+'” z '+ED_LABEL[sec]+' · kopii w talii: '+edCopies(s.deck,pool,id));return true}
 }
 editorSay('Tej karty nie ma w talii.',true)
 return false
}
function editorRemoveAt(section,index,focus){
 const s=editor.work.state,r=edRemove(s,section,index)
 if(!r.ok){editorRefuse(r.reason);return}
 if(editor.sel?.from===section)editor.sel={id:r.id,from:'results'}
 editorChanged('Usunięto „'+editor.pool.name(r.id)+'” z '+ED_LABEL[section]+'.',false,focus?{section,index}:null)
}
function editorMove(from,index,to,at){
 const r=edMove(editor.work.state,editor.pool,from,index,to,at,editor.lax)
 if(!r.ok){editorRefuse(r.reason);return}
 if(!r.changed)return
 editor.sel={id:r.id,from:to,index:r.index}
 editorChanged(from===to?'Zmieniono kolejność w '+ED_LABEL[to]+'.':'Przeniesiono „'+editor.pool.name(r.id)+'” do '+ED_LABEL[to]+'.')
}
function editorUndo(redo){
 const s=editor.work.state
 if(!(redo?edRedo(s):edUndo(s)))return
 editor.sel=editor.sel&&editor.sel.from!=='results'?{id:editor.sel.id,from:'results'}:editor.sel
 editorChanged(redo?'Ponowiono zmianę.':'Cofnięto zmianę.')
}
// Talia z problemami: zapis dopiero po potwierdzeniu w oknie z listą problemów („Zapisz mimo to”).
function editorSave(copy,confirmed=false){
 const w=editor.work,pool=editor.pool,s=w.state
 const problems=edProblems(s.deck,pool)
 if(problems.length&&!confirmed){editorConfirm(problems,()=>editorSave(copy,true));return}
 const taken=editorTitles()
 try{
  const source=copy&&w.target?edCopyEntry(w.target,editorId(),taken):w.target
  const title=(s.title.trim()||'Nowa talia').slice(0,80)
  const r=edSave(source,s,pool,{id:editorId(),title:copy?(w.target&&!w.fresh&&title===w.target.title?edCopyTitle(title,taken):title):title,illegal:confirmed&&problems.length>0})
  saveDeck(r.entry)
  editorDraftDrop(w.draft)
  w.target=r.entry;w.fresh=false;w.draft=null;w.origin=null;w.drafted=false
  s.title=r.entry.title
  edMarkSaved(s)
  w.notice=r
  editor.note={text:'Zapisano „'+r.entry.title+'”'+(r.entry.illegal?' z oznaczeniem „'+r.entry.illegal.label+'”':'')+'. '+edRefitText(r.refit)+'.',bad:!!r.entry.illegal}
  editorActivate(r.entry)
 }catch(e){editorRefuse(e.message)}
}
function editorConfirm(problems,go){
 const label=edIllegalLabel(editor.pool)
 modal('Zapisać talię z problemami?')
 el(c,'p','Talia nie spełnia zasad '+editor.pool.format+'. Po zapisie dostanie oznaczenie „'+label+'”, widoczne na liście talii, przy wyborze talii w solverze i w Treningu z AI. Można jej tam używać mimo problemów.')
 el(c,'h3','⚠ Problemy · '+problems.length)
 const list=el(c,'ul',null,'edconfirm')
 for(const p of problems.slice(0,12))el(list,'li',p.text)
 if(problems.length>12)el(list,'li','… i jeszcze '+(problems.length-12),'muted')
 const bar=el(c,'div',null,'flex')
 button(bar,'Zapisz mimo to',()=>{close();go()},'primary')
 button(bar,'Wróć do edycji',close).focus()
}
function editorAnalyse(entry){editor.analyse=entry.id;begin(edYdkText(entry.deck),entry.title,entry)}
// Format talii nad listą problemów: TCG albo Genesys, data listy (domyślnie najnowsza; ogłoszona na przyszłość z dopiskiem
// „obowiązuje od”), w Genesys limit punktów i licznik punktów talii.
function editorFormatBar(box,check){
 const s=editor.work.state,r=s.rules,lists=editor.lists,today=editorToday()
 const bar=el(box,'div',null,'edformat')
 bar.setAttribute('role','group');bar.setAttribute('aria-label','Format talii')
 const field=(label,id,node)=>{const l=el(bar,'label',label);l.htmlFor=id;node.id=id;l.append(node);return node}
 const format=field('FORMAT','edfmt',document.createElement('select'))
 for(const f of DF_FORMATS)el(format,'option',DF_NAMES[f]).value=f
 format.value=r.format
 format.onchange=()=>editorSetRules({format:format.value,date:dfDefault(lists,format.value,today).date},'edfmt')
 const date=field('LISTA Z DNIA','edlist',document.createElement('select'))
 const choices=dfChoices(lists.entries(r.format),today)
 for(const x of choices)el(date,'option',x.label).value=x.date
 date.value=r.date
 date.onchange=()=>editorSetRules({...r,date:date.value},'edlist')
 if(r.format==='genesys'){
  const cap=field('LIMIT PUNKTÓW','edcap',document.createElement('input'))
  cap.type='number';cap.min=0;cap.step=1;cap.inputMode='numeric';cap.value=r.cap
  cap.onchange=()=>{
   const v=Number(cap.value)
   if(cap.value.trim()===''||!Number.isInteger(v)||v<0){editorSay('Limit punktów to liczba całkowita od 0 wzwyż.',true);cap.value=r.cap;return}
   editorSetRules({...r,cap:v},'edcap')
  }
 }
 const pick=choices.find(x=>x.date===r.date),now=choices.find(x=>x.now)
 const info=[pick?.future?'Lista ogłoszona, obowiązuje od '+dfDay(r.date)+(now?'. Dziś obowiązuje lista z '+dfDay(now.date):''):pick?.now?'Lista obowiązująca dziś':'Lista historyczna: karty wydane w TCG po jej okresie są poza pulą',
  r.format==='genesys'?'Genesys: bez potworów Link i Pendulum, bez listy F&L TCG, do 3 kopii; punkty Main + Extra + Side do limitu':'']
 el(box,'p',info.filter(Boolean).join('. ')+'.','muted edformatnote')
 const points=dfPointsText(check.points)
 if(!points)return
 const row=el(box,'div',null,'row edpoints')
 const chip=el(row,'span',(points.over?'⚠ ':'')+points.text+(points.over?' · ponad limit o '+points.over:''),'chip'+(points.over?' err':' ok'))
 chip.setAttribute('aria-label',points.label);chip.title=points.label
 if(check.points.cards.length){
  const d=el(row,'details')
  el(d,'summary','Karty z punktami · '+check.points.cards.length)
  for(const x of check.points.cards)el(d,'p',x.name+' · '+x.points+' pkt × '+x.copies+' = '+x.total+' pkt','muted')
 }
}
function editorSetRules(next,focus){
 const w=editor.work,s=w.state
 s.rules=dfRules(next,editor.lists)
 editor.pool=editorPoolFor(s.rules)
 w.notice=null;w.drafted=false
 const ui=editor.ui
 ui.search.replaceChildren();editorSearchPanel(ui.search)
 editorDeckPanel();editorCardPanel()
 editorSay('Format talii: '+editor.pool.format+'.')
 if(focus)document.getElementById(focus)?.focus()
}
// Analiza talii zapisanej w edytorze (przycisk w edytorze albo „Analizuj ponownie” przy tej talii): wynik dołącza do niej,
// jeśli lista kart jest ta sama. Inne talie dostają osobną pozycję biblioteki, jak dotąd.
function editorAdopt(result){
 const target=editor.analyse?library.get(editor.analyse):deck?.edited?deck:null
 editor.analyse=null
 const r=edAdopt(target,result,presetMerge)
 if(r.adopted)el(c,'p','Wynik dołączono do talii „'+r.entry.title+'”: nowych linii '+r.adopted.added+(r.adopted.skipped?', pominięto '+r.adopted.skipped+' już znanych':'')+'. Własne combo i wcześniejsze linie zostały.','ok')
 return r.entry
}
// Zapisana talia staje się bieżącą talią aplikacji (jak po imporcie), a użytkownik zostaje w edytorze.
function editorActivate(entry){
 stop();ownReset();trainReset()
 deck=entry;filter='Wszystkie';endFilter=null;picked=null;$('query').value='';line=entry.lines[0];frame=0;quiz=null;labPage='Ręce'
 decks();draw()
}

// ───── Podgląd karty ─────
function editorPick(t){
 const from=t.dataset.from,id=+t.dataset.id,index=from==='results'?undefined:+t.dataset.index
 if(editor.sel&&editor.sel.id===id&&editor.sel.from===from&&editor.sel.index===index)return
 editor.sel={id,from,index}
 for(const x of editor.ui.root.querySelectorAll('.edtile.sel'))x.classList.remove('sel')
 t.classList.add('sel')
 editorCardPanel()
}
// Karta z listy problemów: pokaż ją w talii i w podglądzie.
function editorFocusCard(id){
 const t=[...editor.ui.deck.querySelectorAll('.edzone .edtile')].find(x=>editor.pool.same(+x.dataset.id)===editor.pool.same(id))
 if(t){t.focus();t.scrollIntoView({block:'nearest'})}
 else{editor.sel={id,from:'results'};editorCardPanel()}
}
function editorCardPanel(){
 const ui=editor.ui,box=ui.card,sel=editor.sel,pool=editor.pool,s=editor.work.state
 const keep=box.dataset.preview===String(sel?.id)?box.scrollTop:0
 box.dataset.preview=String(sel?.id)
 box.replaceChildren()
 const switchView=()=>card2Switch(box,sel?.id,false,null,editorCardPanel)
 if(!sel){
  el(box,'span','KARTA','tag')
  switchView()
  el(box,'p','Wskaż kartę w wynikach albo w talii, żeby zobaczyć jej tekst, status w formacie talii i liczbę kopii w talii.','muted')
  button(box,'Pobierz wszystkie obrazki',artAll).title='Pobiera obrazki wszystkich kart z bazy aplikacji z YGOPRODeck i zapisuje je na tym komputerze (tylko w aplikacji z kolejką)'
  return
 }
 const id=sel.id,x=pool.card(id),home=edHome(pool,id)
 el(box,'span','KARTA · ID '+id,'tag')
 switchView()
 if(!c2Pref.on||!x){
  const name=el(box,'h2',pool.name(id))
  if(x){
   const meta=el(box,'p',typeLine(x),'muted')
   trBind(name,id,item=>{
    name.textContent=item?.name||pool.name(id)
    meta.textContent=item?trTypeLine(x,trPref.lang):typeLine(x)
   })
  }
 }
 const [key,text]=edStatus(pool,id)
 const facts=el(box,'div',null,'flex edfacts')
 const pts=pool.points(id)
 const upcoming=key==='out'&&pool.kind(id)==='upcoming'
 el(facts,'span',upcoming?'Zapowiedź'+(dfUpcomingNote(x)?' • '+dfUpcomingNote(x):''):pool.genesys?{free:'Genesys • 0 pkt',points:'Genesys • '+pts+' pkt',genesys:'Genesys • zakazany ('+(x.type&0x4000000?'Link':'Pendulum')+')',out:'Poza pulą Genesys'}[key]
  :{free:'TCG • do 3 kopii',semi:'TCG • limit 2 kopii',limited:'TCG • limit 1 kopii',banned:'TCG • zakazana',out:pool.kind(id)==='unreleased'?'Wydana po okresie listy':'Poza pulą TCG'}[key],'chip edstat '+key).title=text
 if(upcoming&&x.upcoming?.ocg)el(facts,'span','OCG • '+dfDay(x.upcoming.ocg),'chip')
 if(upcoming&&pool.genesys&&pts)el(facts,'span','Genesys • '+pts+' pkt','chip')
 const same=pool.same(id),per=ED_SECTIONS.map(sec=>s.deck[sec].filter(c=>pool.same(c)===same).length),n=per[0]+per[1]+per[2]
 el(facts,'span','W talii • '+n+(n?' (Main '+per[0]+' · Extra '+per[1]+' · Side '+per[2]+')':''),'chip')
 if(pts&&n)el(facts,'span','Punkty w talii • '+pts*n,'chip')
 if(key==='banned'||key==='out'||key==='genesys')el(box,'p',text[0].toUpperCase()+text.slice(1)+'. '+(editor.lax?'Wejdzie do talii, bo włączone jest „Pozwól na karty nielegalne”; talia będzie nielegalna.':'Tej karty nie można dodać do talii. Włącz „Pozwól na karty nielegalne”, żeby dodać ją mimo to.'),'err')
 const act=el(box,'div',null,'flex edact')
 const can=sec=>!edRefusal(s.deck,pool,id,sec,false,editor.lax)
 const add=(label,sec)=>{const b=button(act,label,()=>editorAdd(id,sec));b.disabled=!can(sec);if(b.disabled)b.title=edRefusal(s.deck,pool,id,sec,false,editor.lax)}
 add('＋ '+(home==='extra'?'Extra':'Main'),home);add('＋ Side','side')
 button(act,'− Usuń kopię',()=>editorTake(id)).disabled=!n
 if(sel.from!=='results'&&s.deck[sel.from]?.[sel.index]===id){
  const to=sel.from==='side'?home:'side'
  button(act,'→ '+ED_LABEL[to],()=>editorMove(sel.from,sel.index,to)).title='Przenosi tę kopię do '+ED_LABEL[to]
 }
 if(c2Pref.on&&x){
  card2Preview(box,id,x,null,null)
  box.scrollTop=keep
  return
 }
 const top=el(box,'div',null,'cardtop'),face=el(top,'div',null,'cardface tile')
 face.style.setProperty('--tile',tileKind(x)[1])
 editorFace(face,id,true)
 if(!face.classList.contains('art')){el(face,'i',tileKind(x)[0]);el(face,'strong',pool.name(id))}
 const side=el(top,'div',null,'cardside')
 if(window.tcgToken&&!photos.has(id)&&!art.full.has(id)){
  const note=el(side,'p',art.small.has(id)?'Podgląd z małego obrazka.':'Brak obrazka tej karty na dysku.','muted')
  button(side,'Pobierz obrazek tej karty',e=>{e.target.disabled=true;artOne(id,note)}).title='Pobiera pełny obrazek z YGOPRODeck i zapisuje go na tym komputerze'
 }else if(!face.classList.contains('art'))el(side,'p','Schematyczny kafelek. Grafiki wczytasz w „Obrazki kart”.','muted')
 if(x){trCardText(box,id,x,p=>psctText(p,x),(p,data,lang)=>psctText(p,x,null,data,trPsctLabels(lang)));psctLegend(box)}
 box.scrollTop=keep
}

// ───── Sterowanie: klik, prawy klik, klawiatura, przeciąganie ─────
function editorClick(e){
 const t=e.target.closest('.edtile')
 if(!t||!editor.ui.root.contains(t))return
 if(editor.skipClick&&e.detail){editor.skipClick=false;e.preventDefault();return}
 editorPick(t)
 if(t.dataset.from==='results'){
  const id=+t.dataset.id
  editorAdd(id,editor.side?'side':undefined)
 }else if(getComputedStyle(editor.ui.tabs).display!=='none')editorPanel('card',true)
}
function editorMenu(e){
 const t=e.target.closest('.edtile')
 if(!t)return
 e.preventDefault()
 if(t.dataset.from==='results')editorTake(+t.dataset.id)
 else editorRemoveAt(t.dataset.from,+t.dataset.index)
}
function editorKeys(e){
 const field=['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName)
 if((e.ctrlKey||e.metaKey)&&!e.altKey&&!field){
  const k=e.key.toLowerCase()
  if(k==='z'||k==='y'){e.preventDefault();editorUndo(k==='y'||e.shiftKey);return}
 }
 const t=e.target.closest?.('.edtile')
 if(!t||e.ctrlKey||e.metaKey||e.altKey)return
 if(e.key==='Delete'||e.key==='Backspace'){
  e.preventDefault()
  if(t.dataset.from==='results')editorTake(+t.dataset.id)
  else editorRemoveAt(t.dataset.from,+t.dataset.index,true)
  return
 }
 const step={ArrowLeft:-1,ArrowRight:1,ArrowUp:'up',ArrowDown:'down',Home:'home',End:'end'}[e.key]
 if(!step)return
 const tiles=[...t.parentNode.querySelectorAll('.edtile')],at=tiles.indexOf(t)
 let to=at
 if(typeof step==='number')to=at+step
 else if(step==='home')to=0
 else if(step==='end')to=tiles.length-1
 else{
  // W górę i w dół: kafelek w sąsiednim wierszu najbliżej w poziomie.
  const top=t.offsetTop,rows=[...new Set(tiles.map(x=>x.offsetTop))].sort((a,b)=>a-b),row=rows[rows.indexOf(top)+(step==='up'?-1:1)]
  if(row!=null)to=tiles.reduce((best,x,i)=>x.offsetTop===row&&(best<0||Math.abs(x.offsetLeft-t.offsetLeft)<Math.abs(tiles[best].offsetLeft-t.offsetLeft))?i:best,-1)
 }
 if(to<0||to>=tiles.length||to===at)return
 e.preventDefault()
 for(const x of tiles)x.tabIndex=-1
 tiles[to].tabIndex=0
 tiles[to].focus()
}
// Przeciąganie tym samym mechanizmem co w pojedynku (studio-duel.js: duelDrag): wskaźnik z przechwyceniem, próg 7 px, kopia
// karty pod kursorem, podświetlone cele. Karty z wyników i z talii upuszcza się na sekcje; kartę z talii upuszczoną na wyniki
// usuwa. Dotyk przewija listy, więc na ekranie dotykowym zostają przyciski w panelu karty.
function editorDrag(root){
 const stopDrag=()=>{
  const d=editor.drag
  if(!d)return
  editor.drag=null
  d.ghost?.remove()
  d.source.classList.remove('dragfrom')
  for(const n of root.querySelectorAll('.dropready,.dropover,.dropno'))n.classList.remove('dropready','dropover','dropno')
  if(d.source.hasPointerCapture?.(d.pointer))d.source.releasePointerCapture(d.pointer)
 }
 const hitAt=e=>document.elementFromPoint(e.clientX,e.clientY)?.closest('.dropready')
 root.ondragstart=e=>e.preventDefault()
 root.onpointerdown=e=>{
  // Niedokończone przeciąganie (puszczone poza edytorem bez przechwycenia) kończy się przy następnym naciśnięciu.
  stopDrag()
  if(!e.isPrimary||e.button!==0||e.pointerType==='touch')return
  editor.skipClick=false
  const source=e.target.closest('.edtile')
  if(!source)return
  // Bez przechwycenia (wskaźnik już puszczony) przeciąganie działa dalej w obrębie edytora.
  try{source.setPointerCapture(e.pointerId)}catch{}
  editor.drag={source,pointer:e.pointerId,x:e.clientX,y:e.clientY,id:+source.dataset.id,from:source.dataset.from,index:+source.dataset.index}
 }
 root.onpointermove=e=>{
  const d=editor.drag
  if(!d||d.pointer!==e.pointerId)return
  if(!d.ghost){
   if(Math.hypot(e.clientX-d.x,e.clientY-d.y)<7)return
   editor.skipClick=true
   const copy=d.ghost=d.source.cloneNode(true)
   copy.className='tile dragcopy'+(d.source.classList.contains('art')?' art':'')
   copy.removeAttribute('data-id');copy.removeAttribute('data-from');copy.removeAttribute('data-index')
   copy.setAttribute('aria-hidden','true');copy.tabIndex=-1
   copy.style.width=d.source.offsetWidth+'px'
   root.append(copy)
   d.source.classList.add('dragfrom')
   const s=editor.work.state,pool=editor.pool
   for(const zone of root.querySelectorAll('.edzone')){
    const sec=zone.dataset.section
    const no=d.from==='results'?edRefusal(s.deck,pool,d.id,sec,false,editor.lax):d.from===sec?null:edRefusal({...s.deck,[d.from]:s.deck[d.from].filter((x,i)=>i!==d.index)},pool,d.id,sec,true,editor.lax)
    zone.classList.add(no?'dropno':'dropready')
    if(no)zone.dataset.no=no
   }
   if(d.from!=='results')editor.ui.search.classList.add('dropready')
  }
  d.ghost.style.left=e.clientX+'px';d.ghost.style.top=e.clientY+'px'
  const hit=hitAt(e)
  for(const n of root.querySelectorAll('.dropready'))n.classList.toggle('dropover',n===hit)
 }
 root.onpointerup=e=>{
  const d=editor.drag
  if(!d||d.pointer!==e.pointerId)return
  const moved=!!d.ghost,under=moved?document.elementFromPoint(e.clientX,e.clientY):null
  const hit=under?.closest('.dropready'),refused=under?.closest('.dropno')
  stopDrag()
  if(!moved)return
  if(refused){editorRefuse(refused.dataset.no);return}
  if(!hit)return
  if(hit===editor.ui.search){editorRemoveAt(d.from,d.index);return}
  const sec=hit.dataset.section,over=under.closest('.edtile')
  // Miejsce w sekcji: przed kartą pod kursorem (za nią, gdy kursor jest na jej prawej połowie); poza kartami na koniec.
  let at
  if(over&&over.parentNode===hit){
   const r=over.getBoundingClientRect()
   at=+over.dataset.index+(e.clientX>r.left+r.width/2?1:0)
   if(d.from===sec&&d.index<at)at--
  }
  if(d.from==='results')editorAdd(d.id,sec,at)
  else editorMove(d.from,d.index,sec,at)
 }
 root.onpointercancel=root.onlostpointercapture=e=>{if(e.pointerId===editor.drag?.pointer)stopDrag()}
}
