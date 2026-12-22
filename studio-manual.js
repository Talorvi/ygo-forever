// Tryb „Własne combo”: gracz prowadzi linię w silniku krok po kroku. Korzysta z el/button/field ze studio-app.js,
// kafelków i opisów kroków ze studio-view.js oraz danych z manual-data.js. Silnik liczy w osobnym workerze (manual.js).
// ui-design: keep middot-join, arrow-link — „·”, „•” i strzałki to dotychczasowy ton aplikacji.
const OWN_TAB='Własne combo'
const OWN_ZONE={1:'talia',2:'ręka',4:'strefa potworów',8:'strefa S/T',16:'cmentarz',32:'wygnane',64:'Extra Deck'}
let ownHand=[],ownState=null,ownBusy=false,ownFocus=null,ownEngine=null,ownIssue='',ownFresh=null,ownImporting=false
function ownStop(){
 ownBusy=false
 if(!ownEngine)return
 ownEngine.w.terminate();URL.revokeObjectURL(ownEngine.url)
 ownEngine=null
}
let ownReport=null,ownGuide=null,ownDraft='',ownJson=''
function ownReset(){ownStop();ownReport=ownGuide=null;ownDraft=ownJson='';ownHand=[];ownState=null;ownFocus=null;ownIssue='';ownFresh=null}
// Jedno pytanie do silnika naraz. Worker żyje, dopóki otwarta jest ta zakładka i ta sama talia.
function ownCall(message){
 return new Promise((resolve,reject)=>{
   const owner=deck
   // Zmiana formatu talii w edytorze zmienia tryb pojedynku: silnik startuje od nowa z nową talią sesji.
   if(ownEngine&&(ownEngine.deck!==owner||JSON.stringify(ownEngine.rules)!==JSON.stringify(edEngine(owner))))ownStop()
   if(ownEngine){
     if(ownEngine.pending)return reject(Error('Silnik jeszcze liczy poprzedni krok.'))
     ownEngine.pending={resolve,reject}
     return ownEngine.w.postMessage(message)
   }
   try{
     const url=engineUrl()
     const e=ownEngine={deck:owner,rules:edEngine(owner),url,w:new Worker(url),ready:false,pending:{resolve,reject}}
     const settle=(fn,value)=>{
       const p=e.pending
       e.pending=null
       if(!e.ready&&ownEngine===e)ownStop()
       p?.[fn](value)
     }
     e.w.onerror=ev=>settle('reject',Error('Błąd silnika. '+(ev.message||'')))
     e.w.onmessage=({data:m})=>{
       if(ownEngine!==e)return
       if(m.type==='loaded')return e.w.postMessage({type:'init',payload:$('payload').textContent})
       if(m.type==='ready')return e.w.postMessage({type:'parse',ydk:ydk(owner.deck),...e.rules})
       if(m.type==='parsed'){
         e.ready=true
         // Starsze zapisy talii nie mają opisów efektów (strN), a opcje ich potrzebują.
         for(const [id,x] of Object.entries(m.cards))if(owner.cards[id]&&!owner.cards[id].strings&&x.strings)owner.cards[id].strings=x.strings
         ownPaint()
         return e.w.postMessage(message)
       }
       if(m.type==='progress')return
       // Trening z AI: worker zaczyna planować turę; odpowiedź na krok przyjdzie osobno.
       if(m.type==='trainPlan')return trainPlanning(m)
       if(m.type==='error')return settle('reject',Error(m.message))
       settle('resolve',m)
     }
   }catch(err){ownEngine=null;reject(err)}
 })
}
// W trakcie liczenia plansza zostaje na miejscu, a przyciski są wyłączone; po odpowiedzi rysujemy widok od nowa.
function ownPaint(){
 if(tab!==OWN_TAB)return
 if(!ownBusy)return content()
 for(const b of v.querySelectorAll('.ownlock button'))b.disabled=true
 const s=v.querySelector('.ownstatus')
 if(s)s.textContent=ownEngine?.ready?'Silnik odtwarza linię od początku…':'Wczytywanie silnika i bazy kart…'
}
// end: indeks kroku „Zakończ turę (End Phase)” w picks, gdy linia jest już w End Phase.
async function ownStep(picks,hand=ownHand,guide=null,end=null){
 if(ownBusy)return
 const owner=deck,was=ownState
 motionStop()
 ownBusy=true;ownIssue='';ownImporting=false;ownFocus=null;ownPaint()
 try{
   const m=await ownCall(guide?{type:'manualText',hand,...guide}:{type:'manual',hand,picks,...(end!=null?{end}:{})})
   if(deck!==owner)return
   // Animacja tylko dla kroku naprzód w tej samej linii; cofnięcie i nowa ręka pokazują planszę od razu.
   const ahead=was&&tab===OWN_TAB&&m.state.opening.join()===was.opening.join()&&m.state.picks.length>was.picks.length&&was.picks.every((x,i)=>x===m.state.picks[i])
   if(ahead)motionRequest({before:motionSolo(was.frame),events:m.state.events})
   else motionForget()
   ownGuide=m.guide||null
   for(const [id,x] of Object.entries(m.state.cards))if(!deck.cards[id])deck.cards[id]=x
   ownState=m.state;ownHand=m.state.opening.slice()
   if(!picks.length){picked=ownHand[0];pickedBlock=null}
 }catch(e){if(deck===owner)ownIssue=e.message}
 if(deck===owner){ownBusy=false;ownPaint()}
}
// Zapis do biblioteki. Przykładowa talia jest tylko do odczytu, więc linie trafiają do jej kopii
// razem z liniami solvera z tego samego otwarcia (do porównania w drzewie i endboardach).
function ownStore(l,cards){
 let d=deck
 if(d===base){
   const id='own-'+base.id
   d=library.get(id)||{id,title:base.title+' • własne combo',deck:base.deck,cards:{...base.cards},format:base.format,...edMark(base),coverage:[],lines:[],scope:'solo',budget:base.budget}
   const o=l.opening.join()
   if(!d.lines.some(x=>x.opening.join()===o)){
     d.lines.push(...base.lines.filter(x=>x.opening.join()===o))
     d.coverage.push(...base.coverage.filter(r=>r.opening.join()===o))
   }
 }
 for(const [id,x] of Object.entries(cards||{}))if(!d.cards[id])d.cards[id]=x
 let known=d.lines.find(x=>x.key===l.key)
 if(!known){d.lines.push(l);known=l}
 saveDeck(d)
 if(d!==deck){
   if(ownEngine)ownEngine.deck=d
   deck=d;filter='Wszystkie';endFilter=null;decks()
   toast('Przykładowa talia jest tylko do odczytu. Linię zapisano w kopii „'+d.title+'”.')
 }
 return known
}
async function ownSave(message){
 if(ownBusy)return
 const owner=deck
 ownBusy=true;ownIssue='';ownImporting=message.text!=null;ownPaint()
 try{
   const extra=ownGuide?{title:ownGuide.name,marks:ownGuide.marks}:null
   const m=await ownCall({type:'manualSave',...message,extra})
   if(deck!==owner)return
   if(extra){
     const {d,added,skipped}=await ownAppend(owner,[{...m,ok:true,label:extra.title}])
     if(added)library.set(d.id,d)
     if(deck!==owner)return
     if(!added)throw Error(skipped[0])
     deck=d;filter='Wszystkie';endFilter=null;decks()
     if(ownEngine)ownEngine.deck=d
     ownReport={added,skipped};ownDraft=''
   }
   const before=deck.lines.length,l=extra?deck.lines.at(-1):ownStore(m.line,m.cards)
   ownState=null;ownHand=[];ownFocus=null;ownGuide=null;ownFresh=l.key
   line=l;frame=0;picked=null
   if(!extra&&deck===owner)toast(deck.lines.length>before?'Linia odtworzona kontrolnie i zapisana w bibliotece talii.':'Ta linia już jest w bibliotece talii.')
   comboSync(deck)
 }catch(e){if(deck===owner)ownIssue=e.message}
 ownBusy=false
 if(tab===OWN_TAB)draw()
}
function ownExport(l){download('linia-'+String(l.key).replace(/[^\w.-]+/g,'_')+'.json',JSON.stringify(lineFile(deck.deck,l)))}
function ownRemove(l){
 if(!confirm('Usunąć tę linię z biblioteki talii?'))return
 comboForget(deck,l)
 deck.lines.splice(deck.lines.indexOf(l),1)
 if(line===l)line=deck.lines[0]
 saveDeck(deck);draw()
}
// „Skróć rękę”: linia gracza z ręką bez kart, które leżą w niej do końca. Stary zapis znika z magazynu jak przy „Usuń”.
function ownTrimmable(l){return !l.source.sync&&['manual','text','import'].includes(l.source.kind)&&l.opening.length>1&&!l.battle&&!l.rival&&!(l.source.trim>=COMBO_TRIM)}
async function ownTrim(l){
 if(ownBusy)return
 const owner=deck
 ownBusy=true;ownIssue='';ownImporting=false;ownPaint()
 try{
   const m=await ownCall({type:'manualTrim',line:{opening:l.opening,picks:l.picks,...(isEndLine(l)?{end:l.end}:{}),title:l.title,remarks:l.remarks,source:l.source}})
   const at=owner.lines.indexOf(l)
   if(deck!==owner||library.get(owner.id)!==owner||at<0)return
   if(!m.cut){
     l.source={...l.source,trim:COMBO_TRIM,...(m.stuck?{stuck:m.stuck}:{})}
     toast(m.stuck?'Ręki nie da się skrócić: karty, które w niej zostają, są potrzebne, żeby linia się odtworzyła.':'Wszystkie karty tej ręki są używane w linii.')
   }else if(owner.lines.some(x=>x!==l&&x.picks&&x.opening.join()===m.line.opening.join()&&x.picks.join()===m.line.picks.join())){
     toast('Linia z krótszą ręką już jest w bibliotece talii.')
     return
   }else{
     comboForget(owner,l)
     for(const [id,c] of Object.entries(m.cards||{}))owner.cards[id]??=c
     owner.lines[at]=m.line;comboStar(owner,l,m.line)
     if(line===l)line=m.line
     ownFresh=m.line.key
     toast('Ręka skrócona z '+l.opening.length+' do '+m.line.opening.length+' • '+names(m.line.opening))
   }
   saveDeck(owner);comboSync(owner)
 }catch(e){if(deck===owner)ownIssue=e.message}
 finally{
   ownBusy=false
   if(tab===OWN_TAB)draw()
 }
}
function ownOpen(l,mode){tab=mode;openLine(l)}
function ownView(){
 if(typeof Worker!=='function'){
   const box=el(v,'section',null,'box inspect')
   el(box,'h2','Własne combo wymaga silnika w przeglądarce')
   el(box,'p','Ta przeglądarka nie uruchamia Web Workerów, więc nie da się prowadzić linii w silniku.')
   return
 }
 if(ownState)ownEditor()
 else ownHome()
}
function ownHome(){
 const box=el(v,'section',null,'box inspect ownlock')
 el(box,'span','WŁASNE COMBO  /  LINIA PROWADZONA RĘCZNIE','tag')
 el(box,'h2','Wprowadź combo, które znasz')
 el(box,'p','Wybierz rękę startową i zagraj turę krok po kroku. Silnik pokazuje tylko legalne opcje, a zakończoną linię odtwarza kontrolnie od początku i zapisuje w bibliotece tej talii obok linii solvera.')
 if(edMarkText(deck))el(box,'p',edMarkText(deck)+' · problemy: '+deck.illegal.count+'. Własne combo działa mimo to; linie zapisują się w tej talii z jej oznaczeniem.','err')
 const left=handLeft(deck.deck.main,ownHand)
 el(box,'label','RĘKA STARTOWA  ·  '+ownHand.length+' / 5')
 const hand=el(box,'div',null,'rowcards')
 if(!ownHand.length)el(hand,'span','Kliknij karty Main Decku poniżej.','muted')
 ownHand.forEach((id,i)=>{
   const t=tile(hand,id)
   t.title='Usuń z ręki • '+nm(id);t.setAttribute('aria-label',t.title)
   t.onclick=()=>{ownHand.splice(i,1);content()}
 })
 el(box,'label','MAIN DECK  ·  '+deck.deck.main.length+' KART')
 const grid=el(box,'div',null,'handpick')
 for(const id of new Set(deck.deck.main)){
   const n=left.get(id)
   const b=button(grid,'',()=>{ownHand.push(id);content();v.querySelector('.handpick [data-id="'+id+'"]')?.focus()})
   b.dataset.id=id
   thumb(b,id);el(b,'span',nm(id));el(b,'small','×'+n,'muted')
   b.disabled=n<1||ownHand.length>=5
   b.setAttribute('aria-label','Dodaj do ręki • '+nm(id)+' · wolne kopie '+n)
 }
 el(box,'p','Ręka składa się tylko z wybranych kart (1–5), bez dobierania do pięciu. Tak samo działają otwarcia solvera: ta sama kolejność talii, to samo ziarno, rywal pasuje. Dzięki temu linię można porównać z liniami znalezionymi automatycznie.','muted')
 const bar=el(box,'div',null,'flex')
 button(bar,'Zacznij prowadzić linię',()=>ownStep([]),'primary').disabled=!ownHand.length||ownBusy
 button(bar,'Wyczyść rękę',()=>{ownHand=[];content()}).disabled=!ownHand.length||ownBusy
 el(box,'p',ownBusy?'Wczytywanie silnika i bazy kart…':'','muted ownstatus').setAttribute('role','status')
 if(ownIssue&&!ownImporting)el(box,'p',ownIssue,'err')
 comboNote(box)
 ownImportBox()
 ownSaved()
}
function ownSaved(){
 const mine=deck.lines.filter(isOwn)
 const box=el(v,'section',null,'box inspect ownlock')
 el(box,'span','BIBLIOTEKA TALII','tag')
 el(box,'h2','Linie ręczne i ich warianty · '+mine.length)
 const synced=comboState.changes.get(deck.id)
 if(synced)el(box,'p','Synchronizacja combo • '+comboChanged(synced)+'.','muted').setAttribute('role','status')
 if(!mine.length){el(box,'p','Jeszcze nic tu nie ma. Zakończona linia pojawi się tutaj, na liście linii po lewej (filtr „Własne”) i we wszystkich widokach talii.');return}
 button(box,'Eksport listy JSON',()=>download('wlasne-combo.json',JSON.stringify(listFile(deck.deck,deck.title,mine))))
 for(const l of mine){
   const card=el(box,'article',null,'rankcard'+(l.key===ownFresh?' fresh':''))
   lineArt(card,l)
   el(card,'strong',l.title||names(l.opening))
   if(l.title)el(card,'p',names(l.opening))
   if(l.source.note)el(card,'p','Opis • '+l.source.note,'muted')
   if(l.source.lax)el(card,'p',l.source.lax+' · linia z magazynu combo dla talii oznaczonej jako nielegalna','err')
   if(l.source.hand)el(card,'p','Ręka skrócona do użytych kart · w zapisie źródłowym: '+names(l.source.hand),'muted')
   if(l.source.stuck)el(card,'p','Pełna ręka • nie udało się skrócić: '+l.source.stuck+' z kart, które zostają w ręce do końca, są potrzebne, żeby linia się odtworzyła.','muted')
   if(l.remarks?.length){
     const notes=el(card,'details')
     el(notes,'summary','Notatki · '+l.remarks.length)
     for(const [i,t] of l.remarks)el(notes,'p','Krok '+(i+1)+': '+t)
   }
   const note=drawNote(l,names)
   if(note)el(card,'p',note,'err')
   const fx=lineFacts(l,id=>deck.cards[id])
   el(card,'p',lineOrigin(l)+' · '+lineCost(l)+' decyzji · '+(l.frames.length-1)+' et. · interakcje '+fx.interactions+' na polu + '+fx.handInteractions+' w ręce'+(fx.towers?' · wieże '+fx.towers:'')+(l.key===ownFresh?' · zapisana przed chwilą':''))
   for(const p of fx.potential)el(card,'p',p.label,'muted')
   const from=l.source.kind==='variant'&&deck.lines.find(x=>x.key===l.source.from)
   if(from)button(card,'Linia źródłowa • '+lineCost(from)+' decyzji',()=>ownOpen(from,'Odtwarzacz'),'plain')
   const bar=el(card,'div',null,'flex')
   button(bar,'Odtwarzacz',()=>ownOpen(l,'Odtwarzacz'),'primary')
   button(bar,'Trening',()=>ownOpen(l,'Trening'))
   button(bar,'Szukaj wariantów',()=>runVariants(l))
   if(isManual(l))button(bar,'Prowadź dalej',()=>ownStep(l.picks,l.opening,null,isEndLine(l)?l.end:null)).title='Wczytaj tę linię do edycji: cofnij decyzje albo dograj kolejne'
   if(ownTrimmable(l))button(bar,'Skróć rękę',()=>ownTrim(l)).title='Skróć rękę do użytych kart: zdejmij karty, które leżą w ręce do końca linii'
   button(bar,'Eksport JSON',()=>ownExport(l))
   button(bar,'Usuń',()=>ownRemove(l),'plain')
 }
}
// Czytaj i dopisuj w jednej transakcji, również gdy inna karta zapisała coś w trakcie odtwarzania.
function ownAppend(owner,results){
 return new Promise((resolve,reject)=>{
   if(!db)return reject(Error('Pamięć lokalna jest niedostępna. Spróbuj ponownie.'))
   const id=owner===base?'own-'+base.id:owner.id
   const tx=db.transaction('decks','readwrite'),store=tx.objectStore('decks'),req=store.get(id)
   let d,added=0,reason='Nie udało się zapisać listy w pamięci lokalnej.'
   const skipped=[],kinds={}
   tx.onabort=()=>reject(Error(reason))
   tx.oncomplete=()=>resolve({d,added,skipped,kinds})
   req.onsuccess=()=>{
     d=req.result||structuredClone(library.get(id)||{id,title:base.title+' • własne combo',deck:base.deck,cards:base.cards,format:base.format,...edMark(base),coverage:[],lines:[],scope:'solo',budget:base.budget})
     if(JSON.stringify(d.deck)!==JSON.stringify(owner.deck)){
       reason='Talia zmieniła się podczas importu. Otwórz ją ponownie.';tx.abort();return
     }
     const signature=l=>l.opening.join()+'|'+l.picks.join()
     const seen=new Set(d.lines.filter(isOwn).map(signature))
     results.forEach(({ok,label,line:l,cards,reason,code},i)=>{
       if(!ok||seen.has(signature(l))){skipped.push((i+1)+'. '+label+': '+(ok?'duplikat':reason));kinds[ok?'dup':code||'illegal']=(kinds[ok?'dup':code||'illegal']||0)+1;return}
       seen.add(signature(l))
       const same=x=>x.opening.join()===l.opening.join()
       if(owner===base&&!d.lines.some(same)){
         d.lines.push(...base.lines.filter(same));d.coverage.push(...base.coverage.filter(same))
       }
       for(const [key,c] of Object.entries(cards))d.cards[key]??=c
       d.lines.push(l);added++
     })
     if(added)store.put(d)
   }
 })
}
async function ownImport(text){
 if(ownBusy)return
 const owner=deck
 ownBusy=true;ownIssue='';ownImporting=true;ownReport=null;ownPaint()
 try{
   // Ręka linii z pliku jest skracana do użytych kart; linie, które gracz prowadził sam, i linie solvera zostają bez zmian.
   const {results}=await ownCall({type:'manualList',text,trim:'file'})
   if(deck!==owner)return
   const {d,added,skipped,kinds}=await ownAppend(owner,results)
   if(added)library.set(d.id,d)
   if(deck!==owner)return
   if(added){
     deck=d;line=d.lines.at(-1);frame=0;ownFresh=line.key;filter='Wszystkie';endFilter=null
     if(ownEngine)ownEngine.deck=d
     decks();ownJson=''
   }
   ownReport={added,skipped,kinds}
   if(added)comboSync(deck)
 }catch(e){if(deck===owner)ownIssue=e.message}
 ownBusy=false
 if(tab===OWN_TAB)draw()
}
function ownImportBox(){
 const box=el(v,'section',null,'box inspect manualimport ownlock')
 el(box,'span','IMPORT','tag')
 el(box,'h2','Wczytaj listę combo lub jedną linię')
 // Talia z edytora (edLax) gra według swojego formatu, także z oznaczeniem nielegalnej; inne talie przechodzą kontrolę TCG (manual.js: ownDeck).
 const lax=edLax(deck)
 el(box,'p','Wybierz plik JSON lub wklej jego treść. Silnik sprawdzi każdą linię na tej talii'+(edRuleset(deck)==='genesys'?' na zasadach Genesys':'')+'. Duplikaty, błędne linie oraz linie z kartami spoza talii'+(lax?'':' albo niezgodnymi z TCG (pula, limity, lista zakazanych)')+' zostaną pominięte z powodem; reszta pliku się importuje. '+(lax?'Talia gra według formatu zapisanego w edytorze.':'Talia musi przechodzić kontrolę TCG.'))
 const text=el(box,'textarea')
 text.setAttribute('aria-label','Zawartość pliku linii JSON');text.placeholder='{"app":"TCG Explorer","kind":"line", …}';text.spellcheck=false
 text.value=ownJson;text.oninput=()=>{ownJson=text.value}
 const bar=el(box,'div',null,'flex')
 const file=el(bar,'input');file.type='file';file.accept='.json,application/json';file.setAttribute('aria-label','Plik linii JSON')
 file.onchange=async()=>{
   const f=file.files[0]
   if(!f)return
   text.value=ownJson=''
   if(f.size>2000000){toast('Plik linii ma najwyżej 2 MB.');return}
   try{text.value=ownJson=await f.text()}catch{toast('Nie udało się odczytać pliku.')}
 }
 button(bar,'Sprawdź i zaimportuj',()=>{
   if(!text.value.trim()){toast('Wklej zawartość pliku linii albo wybierz plik.');return}
   ownImport(text.value)
 },'primary')
 if(ownIssue&&ownImporting)el(box,'p','Nie zaimportowano • '+ownIssue,'err').setAttribute('role','alert')
 if(ownReport){
   // Podsumowanie importu: ile przyjęto, ile odrzucono i z jakich powodów (TCG, karta spoza talii, silnik, duplikat, format).
   const why={tcg:'niezgodne z TCG',card:'karta spoza talii',deck:'inna talia',illegal:'nielegalne w silniku',format:'błędny zapis',dup:'duplikaty'}
   const parts=Object.entries(ownReport.kinds||{}).map(([k,n])=>(why[k]||k)+': '+n)
   el(box,'strong','Przyjęto: '+ownReport.added+' · Odrzucono: '+ownReport.skipped.length+(parts.length?' ('+parts.join(' · ')+')':'')).setAttribute('role','status')
   for(const reason of ownReport.skipped)el(box,'p',reason)
 }
 const section=el(box,'details');section.open=!!ownDraft
 el(section,'summary','Lista tekstowa od gracza')
 el(section,'p','Wybierz rękę powyżej. Wklej jedno combo: opcjonalny tytuł i numerowane kroki, każdy w osobnym wierszu. Niejasne decyzje wybierzesz ręcznie.')
 const draft=el(section,'textarea');draft.setAttribute('aria-label','Kroki combo');draft.value=ownDraft
 draft.oninput=()=>{ownDraft=draft.value}
 button(section,'Prowadź z tekstu',()=>ownStep([],ownHand,{text:draft.value})).disabled=!ownHand.length
}
function ownEditor(){
 const s=ownState,stage=el(v,'div',null,'stage')
 // Krok przejścia do End Phase zostaje w zapisie, dopóki leży przed końcem listy wyborów.
 const go=picks=>ownStep(picks,s.opening,null,s.end!=null&&s.end<picks.length?s.end:null)
 const work=el(stage,'div',null,'manualwork ownlock')
 const left=el(work,'div',null,'boardcol')
 const spot=c=>c[1]+':'+c[2]
 const byCard=new Map(),multi=s.prompt.multi
 // Wybór kilku kart: własna karta na planszy zaznacza się i odznacza tak jak na liście (pick: indeks karty w pytaniu).
 if(multi)for(const c of multi.cards){if(c.at[0]===0)byCard.set(c.at[1]+':'+c.at[2],[{label:'Wybierz',pick:c.i}])}
 else for(const o of s.prompt.options)for(const c of o.cards){
   if(!byCard.has(spot(c)))byCard.set(spot(c),[])
   byCard.get(spot(c)).push(o)
 }
 let fill,picker=null
 const texts=s.prompt.options.map(o=>o.label==='Pas'?'Pas • nie dołączaj kolejnego efektu':stepInfo(o.label,o.note,150).text)
 const choose=o=>ownGuide?ownStep([],s.opening,{text:ownGuide.text,progress:{...ownGuide.progress,pick:o.index}}):go([...s.picks,o.index])
 // Plansza prowadzonej linii po kroku przejścia: End Phase, a po ostatniej decyzji pole po End Phase.
 // Linia FTK: po ostatniej decyzji pole w chwili zwycięstwa.
 field(left,s.win?{...s.frame,label:'WYGRANA W TURZE 1'}:s.end!=null?{...s.frame,label:s.over?'PO END PHASE · TURA RYWALA':'END PHASE'}:s.frame,s.stages,s.stages,(node,loc,seq)=>{
   const key=loc+':'+seq,list=byCard.get(key)
   if(!list)return
   node.classList.add('pick')
   node.dataset.spot=key
   node.title+=multi?' · kliknij, aby zaznaczyć lub odznaczyć':' · kliknij, aby zobaczyć opcje tej karty ('+list.length+')'
   node.setAttribute('aria-label',node.title)
   const show=node.onclick
   node.onclick=multi?e=>{show(e);picker?.toggle(list[0].pick)}:e=>{show(e);ownFocus=ownFocus===key?null:key;fill(true)}
 },s.stats,(loc,ids)=>{
   // Karty stosu z legalną opcją silnika (np. Special Summon z Extra Decku): przycisk przy karcie to ta sama opcja co na liście
   // (picks += jej indeks); przy wyborze kilku kart zaznacza / odznacza kartę w tym samym wyborze.
   const opts=multi?multi.cards.filter(c=>c.at[0]===0).map(c=>({label:'Wybierz',pick:c.i,at:c.at,code:c.code}))
     :s.prompt.options.filter(o=>o.cards.length===1)
   const place=multi?o=>[0,o.at[1],o.at[2],o.code]:o=>[0,o.cards[0][1],o.cards[0][2],o.cards[0][0]]
   const live=pileOptions(pileCards(ids,opts,place,0,loc,id=>cardOf(id)?.type||0),{run:choose,text:o=>texts[s.prompt.options.indexOf(o)],
     title:o=>stepInfo(o.label,o.note,150).detail.join('\n')})
   return multi?{...live,pick:{toggle:i=>picker?.toggle(i),box:(parent,change)=>pickBox(parent,s.prompt,multi,s.prompt.options,{
     confirm:(o,set)=>{close();o?choose(o):go([...s.picks,-set.reduce((mask,i)=>mask+2**i,0)])},free:s.prompt.cardSet?()=>true:null,change})}}:live
 })
 motionControl(left)
 el(left,'p',multi&&left.querySelector('.tile.pick')?'Karty z żółtą ramką można zaznaczyć także tutaj: kliknięcie zaznacza albo odznacza kartę w wyborze obok.':left.querySelector('.tile.pick')?'Karty z żółtą ramką mają teraz legalną opcję. Kliknięcie karty pokazuje jej tekst i zawęża listę opcji do tej karty. Skróty GY, OUT i EXTRA otwierają zawartość strefy.':'Kliknij kartę, aby zobaczyć jej tekst. Skróty GY, OUT i EXTRA otwierają zawartość strefy.','muted')
 const ask=el(work,'section',null,'box manualask')
 el(ask,'span',s.over?s.prompt.title.toUpperCase():'DECYZJA '+(s.picks.length+1)+'  ·  '+s.prompt.title.toUpperCase(),'tag')
 el(ask,'h2',s.win?'Wygrana w turze 1 • LP rywala 0':s.over?'Tura zakończona • pole po End Phase':s.prompt.idle?'Co zagrywasz?':s.prompt.declare?'Zadeklaruj nazwę karty':s.prompt.multi?'Zaznacz karty i zatwierdź':s.end!=null?'End Phase • wybierz jedną z opcji':'Wybierz jedną z opcji')
 if(ownGuide){
   el(ask,'strong',ownGuide.step)
   el(ask,'p',ownGuide.stop.why==='many'?'Pasuje kilka opcji. Wybierz ręcznie.':ownGuide.stop.why==='end'?'Koniec tekstu. Zakończ linię lub graj dalej.':'Brak jednoznacznego dopasowania. Wybierz ręcznie.')
 }
 const why=s.prompt.options.map(o=>stepInfo(o.label,o.note).why).find(Boolean)
 if(why)el(ask,'p','W ramach • '+why)
 el(ask,'p','Pole teraz • ocena '+learnNumber(s.value)+' · interakcje '+s.interactions+' · decyzje '+s.picks.length,'muted ownstatus').setAttribute('role','status')
 const opts=el(ask,'div',null,'manualopts')
 fill=focus=>{
   opts.replaceChildren()
   if(multi){
     // Zestaw z listy to ten sam indeks w picks co dotąd; zestaw spoza uciętej listy zapisuje się maską (jak wcześniej wybór kart po kolei).
     picker=pickBox(opts,s.prompt,multi,s.prompt.options,{
       confirm:(o,set)=>o?choose(o):go([...s.picks,-set.reduce((mask,i)=>mask+2**i,0)]),
       free:s.prompt.cardSet?()=>true:null,
       change:has=>{for(const t of left.querySelectorAll('.tile.pick'))t.classList.toggle('focus',has(byCard.get(t.dataset.spot)?.[0]?.pick))}})
     return
   }
   const all=s.prompt.options,list=ownFocus?all.filter(o=>o.cards.some(c=>spot(c)===ownFocus)):all
   for(const t of left.querySelectorAll('.tile.pick'))t.classList.toggle('focus',t.dataset.spot===ownFocus)
   if(ownFocus){
     const row=el(opts,'div',null,'row')
     el(row,'span','Opcje wskazanej karty · '+list.length+' z '+all.length,'muted')
     button(row,'Pokaż wszystkie',()=>{ownFocus=null;fill()},'plain')
   }
   sideList(opts,list,(box,o)=>{
     const i=all.indexOf(o),x=stepInfo(o.label,o.note,150)
     const b=button(box,'',()=>choose(o),'manualopt')
     const ids=o.cards.length?o.cards.map(c=>c[0]):o.note?.ids||(o.note?.c?[o.note.c]:[])
     if(ids.length)thumbs(b,ids.slice(0,4))
     // Dwie kopie tej samej karty dają ten sam opis, więc dopisujemy miejsce karty.
     const twin=texts.filter(t=>t===texts[i]).length>1&&o.cards.length===1
     const body=el(b,'span',texts[i]+(twin?' · '+(OWN_ZONE[o.cards[0][1]]||'strefa')+' nr '+(o.cards[0][2]+1):''))
     // Opcja efektu: pod opisem z bazy pełny punkt tekstu karty, gdy pasuje jednoznacznie.
     trStep(body,x,o.note)
     if(o.note?.k==='o'&&x.about)trDescription(el(body,'span',x.about,'decisioneffect'),x.card||o.note.q?.[0],x.block)
     if(x.detail.length)b.title=x.detail.join('\n')
     return b
   })
   if(focus)opts.querySelector('.manualopt')?.focus()
 }
 fill()
 if(s.prompt.declare){
   const d=s.prompt.declare,pick=id=>go([...s.picks,-id])
   el(ask,'p','Opcja powyżej to wybór domyślny solvera. Możesz zadeklarować dowolną nazwę z bazy, którą ten efekt dopuszcza.','muted')
   if(d.seen.length){
     el(ask,'span','JAWNE KARTY PRZECIWNIKA','tag')
     const row=el(ask,'div',null,'manualopts')
     for(const id of d.seen){
       const b=button(row,'',()=>pick(id),'manualopt')
       thumbs(b,[id])
       el(b,'span','Zadeklaruj nazwę · '+nm(id))
     }
   }
   declareBox(ask,d.opcodes,pick)
 }
 if(s.prompt.cardSet&&!multi)cardSetBox(ask,s.prompt.cardSet,list=>go([...s.picks,-list.reduce((mask,i)=>mask+2**i,0)]))
 if(s.issue)el(ask,'p',s.issue,'err')
 else if(s.win)el(ask,'p','LP rywala spadły do 0 (obrażenia '+s.damage+'): pojedynek jest wygrany. Zakończ linię, aby zapisać ją jako linię FTK, albo cofnij decyzję.')
 else if(s.over)el(ask,'p','End Phase jest rozegrana, zaczyna się tura rywala. Zakończ linię, aby zapisać ją z etapem End Phase, albo cofnij decyzję.')
 else if(!s.prompt.options.length)el(ask,'p','Silnik nie oferuje już żadnej akcji w Main Phase 1. Zakończ linię, zakończ turę albo cofnij decyzję.')
 if(ownIssue)el(ask,'p',ownIssue,'err')
 const bar=el(ask,'div',null,'flex')
 button(bar,'Zakończ linię tutaj',()=>ownSave({hand:s.opening,picks:s.picks,...(s.end!=null?{end:s.end}:{})}),'primary').disabled=!s.canEnd
 // Przejście do End Phase jako krok linii: potem decyzje End Phase klika się jak zwykłe kroki.
 if(s.end==null){
   const turn=button(bar,'Zakończ turę (End Phase)',()=>ownGuide?ownStep([],s.opening,{text:ownGuide.text,progress:{...ownGuide.progress,pick:s.prompt.toEnd}}):ownStep([...s.picks,s.prompt.toEnd],s.opening,null,s.picks.length))
   turn.disabled=s.prompt.toEnd==null
   turn.title='Przejdź z Main Phase 1 do End Phase. Efekty End Phase wybierasz potem jak zwykłe kroki, a linia zapisze się z etapem END PHASE i polem po End Phase'
 }
 button(bar,'← Cofnij decyzję',()=>go(undoPicks(s))).disabled=!s.picks.length
 button(bar,'Od początku',()=>ownStep([])).disabled=!s.picks.length
 button(bar,'Zmień rękę',()=>{
   if(s.picks.length&&!confirm('Porzucić tę linię i wybrać rękę od nowa?'))return
   ownGuide=null;ownState=null;ownIssue='';content()
 },'plain')
 el(ask,'p',s.win?'Linia kończy się zwycięstwem: zapisze się jako linia FTK z polem w chwili zwycięstwa i LP rywala na każdym etapie.':s.over?'Linia kończy się razem z turą: zapisze się z etapem END PHASE i polem po End Phase.':s.end!=null?'Jesteś w End Phase. Linię można zakończyć także teraz: pozostałe decyzje End Phase silnik dogra odmową (pas, „Nie”, pierwsza opcja wyboru obowiązkowego) i zapisze linię z polem po End Phase.':s.canEnd?'Linię można zakończyć w każdej swobodnej decyzji Main Phase 1 albo przejść do End Phase i poprowadzić ją do końca tury. Silnik odtworzy ją kontrolnie od początku i zapisze w bibliotece talii.':'Zakończenie jest możliwe w swobodnej decyzji Main Phase 1, po co najmniej jednej akcji. Rywal pasuje, jak w liniach solvera.','muted')
 const trail=el(work,'section',null,'box manualtrail')
 trail.setAttribute('aria-label','Przebieg linii')
 el(trail,'div','PRZEBIEG  ·  '+s.trail.length+' DECYZJI  ·  '+s.trail.filter(t=>!t.forced).length+' TWOICH'+(s.damage?'  ·  OBRAŻENIA '+s.damage+' (LP RYWALA '+s.lp+')':''),'tag')
 if(!s.trail.length)el(trail,'p','Tu pojawią się kolejne decyzje. Wybory wymuszone (jedna możliwość) silnik wykonuje sam i oznacza jako „auto”.')
 s.trail.forEach((t,i)=>{
   if(t.idle)el(trail,'small',t.end?'END PHASE':'ETAP '+(t.stage+1),'manualstage')
   const row=el(trail,'div',null,'manualstep'+(t.forced?' auto':''))
   row.dataset.row=i
   el(row,'small',String(i+1))
   stepRow(row,t.label,t.note)
   if(t.forced)el(row,'span','auto','chip').title='Jedyna możliwość: silnik wykonał ją sam'
   else button(row,'↩ Wróć tutaj',()=>go(s.picks.slice(0,i)),'plain').title='Wróć do stanu sprzed tej decyzji; późniejsze decyzje znikną'
 })
 trail.scrollTop=trail.scrollHeight
 if(picked==null||!cardOf(picked))picked=s.opening[0]
 const pane=el(work,'aside',null,'box cardpane')
 pane.id='cardpane'
 pane.setAttribute('aria-label','Wybrana karta')
 cardPanel(pane,picked,false,pickedBlock)
 motionPlay(left,motionSolo(s.frame),{row:motionRows(trail),cap:4500})
}
// „Szukaj wariantów wokół tej linii”: metoda 1.3 z linią jako pierwszą rozgrywką. Wyniki trafiają do biblioteki.
function runVariants(source){
 modal('Warianty wokół linii')
 const owner=deck
 el(c,'p',names(source.opening)+' · '+lineCost(source)+' decyzji · '+(lineOrigin(source)||'linia solvera'))
 el(c,'p','Metoda 1.3 zaczyna od decyzji tej linii jako najlepszej znanej rozgrywki. Od jej punktów rozwidlenia, zaczynając od końca, szuka lepszych zakończeń oraz krótszych dróg do tego samego pola. Lepsze pole to wyższa ocena pola (interakcje i wieże). Znalezione linie zapisujemy w bibliotece jako osobne linie z odnośnikiem do tej.')
 el(c,'label','Budżet')
 const budget=select(c,[[2,'Szybki • 16 rozgrywek'],[6,'Standard • 48 rozgrywek'],[12,'Dokładny • 96 rozgrywek'],[24,'Rozszerzony • 192 rozgrywki'],[48,'Długi • 384 rozgrywki']],'Budżet szukania wariantów')
 budget.value='6'
 el(c,'p','Jedna rozgrywka długiej linii trwa zwykle kilkadziesiąt milisekund. Zamknięcie okna przerywa szukanie.','muted')
 button(c,'Szukaj wariantów',()=>{
   const n=+budget.value
   c.replaceChildren()
   const status=el(c,'p','Wczytywanie silnika i bazy kart…')
   status.setAttribute('role','status')
   const track=progressTrack(c,'Postęp szukania wariantów')
   button(c,'Przerwij',close)
   session(owner,w=>w.postMessage({type:'variants',line:source,budget:n}),(w,m,group)=>{
     if(m.type==='progress'){
       track.report(m)
       status.textContent='Rozgrywka '+m.done+' / '+m.total
       return
     }
     if(m.type!=='variants')return
     group.terminate()
     showVariants(source,m.report)
   })
 },'primary')
}
function showVariants(source,r){
 c.replaceChildren()
 const saved=r.found.map(f=>({...f,line:ownStore(f.line,f.cards)}))
 el(c,'h3',saved.length?'Zapisane warianty • '+saved.length:'Bez lepszego wyniku w tym budżecie')
 if(r.base.damage!=null)el(c,'p','Linia z obrażeniami (wariant „1.3 • FTK / obrażenia”): lepsza znaczy wygrana w turze 1, potem więcej obrażeń; krótsza to ten sam wynik w mniej decyzjach. Linia źródłowa • obrażenia '+r.base.damage+(r.base.win?' (wygrana)':'')+'.')
 el(c,'p','Linia źródłowa • ocena pola '+learnNumber(r.base.value)+' · interakcje '+r.base.interactions+' · '+r.base.decisions+' decyzji. Rozgrywki • '+r.runs+' · najdłuższa '+r.stats.deepest+' decyzji.')
 for(const msg of r.issues)el(c,'p',msg,'err')
 if(!saved.length)el(c,'p','Solver nie znalazł pola ocenionego wyżej ani krótszej drogi do tego samego pola. Większy budżet sprawdza więcej punktów rozwidlenia.')
 for(const f of saved){
   const card=el(c,'article',null,'rankcard')
   // Linia z obrażeniami (FTK): wynik to zwycięstwo i obrażenia, nie ocena pola.
   const burn=r.base.damage!=null
   el(card,'strong',burn?(f.why==='shorter'?'Ten sam wynik w mniej decyzjach':f.win?'Linia FTK • wygrana w turze 1':'Więcej obrażeń'):f.why==='shorter'?'Krótsza droga do tego samego pola':'Lepsze pole')
   miniBoard(card,end(f.line))
   if(burn)el(card,'p',(f.win?'Wygrana · ':'')+'obrażenia '+f.damage+(f.why==='shorter'?'':' zamiast '+r.base.damage)+' · '+f.decisions+' decyzji'+(f.why==='shorter'?' zamiast '+r.base.decisions:''))
   else el(card,'p',f.why==='shorter'?f.decisions+' decyzji zamiast '+r.base.decisions+' · ocena pola '+learnNumber(f.value)+' · interakcje '+f.interactions
     :'Ocena pola '+learnNumber(f.value)+' zamiast '+learnNumber(r.base.value)+' · interakcje '+f.interactions+' zamiast '+r.base.interactions+(f.towers?' · wieże '+f.towers:'')+' · '+f.decisions+' decyzji')
   button(card,'Otwórz w odtwarzaczu',()=>{close();tab='Odtwarzacz';openLine(f.line)},'primary')
 }
 el(c,'p','Ocena pola to szacunek z tekstu kart, nie dowód siły pozycji. Każdy wariant został odtworzony kontrolnie w silniku.','muted')
 button(c,'Zamknij',close)
 draw()
}
// Deklaracja nazwy karty (Własne combo i Trening z AI): pole wyszukiwania po całej bazie. Worker zwraca tylko nazwy
// dopuszczone przez filtr silnika (opcodes), więc każda podpowiedź jest legalną odpowiedzią. Fokus zostaje w polu,
// strzałki chodzą po liście, Enter deklaruje, Escape czyści listę.
// Lista zestawów kart obcięta (pierwsze 48): karty zaznaczane po kolei, zapis jako jeden zestaw.
function cardSetBox(parent,set,onPick){
 const box=el(parent,'div',null,'declare')
 const need=set.min===set.max?String(set.min):set.min+'–'+set.max
 el(box,'p','Lista powyżej pokazuje tylko pierwsze 48 zestawów. Inny zestaw zaznacz tutaj karta po karcie ('+need+').','muted')
 const list=el(box,'div',null,'declarelist'),picked=new Set()
 const ok=button(box,'',()=>onPick([...picked].sort((x,y)=>x-y)))
 const sync=()=>{ok.textContent='Wybierz zaznaczone ('+picked.size+')';ok.disabled=picked.size<set.min||picked.size>set.max}
 set.cards.forEach(([id,loc,seq,who],i)=>{
   const row=el(list,'label',null,'declareopt'),tick=el(row,'input')
   tick.type='checkbox'
   tick.onchange=()=>{if(tick.checked)picked.add(i);else picked.delete(i);sync()}
   thumbs(row,[id])
   el(row,'span',nm(id)+' · '+(who?'rywal · ':'')+(OWN_ZONE[loc]||'strefa')+(loc&(4|8)?' nr '+(seq+1):''))
 })
 sync()
}
let declareSerial=0
function declareBox(parent,opcodes,onPick){
 const box=el(parent,'div',null,'declare'),id='declare'+(++declareSerial)
 el(box,'label','NAZWA KARTY Z CAŁEJ BAZY').htmlFor=id
 const input=el(box,'input')
 Object.assign(input,{id,type:'search',autocomplete:'off',spellcheck:false,placeholder:'Wpisz co najmniej 2 znaki nazwy, np. ash'})
 const status=el(box,'p','Lista pokaże tylko nazwy, które ten efekt pozwala zadeklarować.','muted')
 status.setAttribute('role','status')
 const list=el(box,'div',null,'declarelist')
 list.id=id+'-list';list.setAttribute('role','listbox');list.setAttribute('aria-label','Pasujące nazwy kart');list.hidden=true
 for(const [k,x] of [['role','combobox'],['aria-autocomplete','list'],['aria-expanded','false'],['aria-controls',list.id],['aria-describedby',id+'-status']])input.setAttribute(k,x)
 status.id=id+'-status'
 let rows=[],at=-1,busy=false,next=null,timer=null
 const mark=()=>{
   ;[...list.children].forEach((n,i)=>n.setAttribute('aria-selected',String(i===at)))
   if(at>=0){input.setAttribute('aria-activedescendant',list.children[at].id);list.children[at].scrollIntoView({block:'nearest'})}
   else input.removeAttribute('aria-activedescendant')
 }
 const show=(found,q)=>{
   rows=found;at=found.length?0:-1
   list.replaceChildren()
   list.hidden=!found.length
   input.setAttribute('aria-expanded',String(!!found.length))
   found.forEach((r,i)=>{
     const o=el(list,'div',null,'declareopt')
     o.id=id+'-o'+i;o.setAttribute('role','option')
     if(deck.cards[r.id])thumbs(o,[r.id])
     el(o,'span',r.name)
     // mousedown, żeby pole nie straciło fokusu przed wyborem
     o.onmousedown=e=>{e.preventDefault();onPick(r.id)}
   })
   status.textContent=!q?'Lista pokaże tylko nazwy, które ten efekt pozwala zadeklarować.':found.length?found.length+(found.length>=20?' pierwszych':'')+' pasujących nazw • strzałki wybierają, Enter deklaruje':'Żadna nazwa dopuszczona przez ten efekt nie pasuje do „'+q+'”.'
   mark()
 }
 async function ask(q){
   if(busy){next=q;return}
   busy=true
   try{
     const owner=deck,m=await ownCall({type:'names',opcodes,query:q})
     if(deck===owner){
       for(const [cid,x] of Object.entries(m.cards))if(!deck.cards[cid])deck.cards[cid]=x
       if(input.isConnected&&input.value.trim()===q)show(m.list,q)
     }
   }catch(e){if(input.isConnected)status.textContent=e.message}
   busy=false
   if(next!=null){const q2=next;next=null;if(input.isConnected)ask(q2)}
 }
 input.oninput=()=>{
   clearTimeout(timer)
   const q=input.value.trim()
   if(q.length<2){next=null;show([],'');return}
   timer=setTimeout(()=>ask(q),140)
 }
 input.onkeydown=e=>{
   if(e.key==='ArrowDown'||e.key==='ArrowUp'){
     if(!rows.length)return
     e.preventDefault()
     at=(at+(e.key==='ArrowDown'?1:rows.length-1))%rows.length
     mark()
   }else if(e.key==='Enter'){
     if(at>=0&&rows[at]){e.preventDefault();onPick(rows[at].id)}
   }else if(e.key==='Escape'&&rows.length){e.preventDefault();show([],'')}
 }
 return input
}
