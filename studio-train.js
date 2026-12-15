// Zakładka „Trening z AI” (wersja wstępna): AI gra turę 1 linią z biblioteki talii, gracz odpowiada w oknach reakcji.
// Silnik liczy w workerze trybu „Własne combo” (ownCall), a widok korzysta z jego kafelków, opcji i przebiegu.
// ui-design: keep middot-join, arrow-link — „·”, „•” i strzałki to dotychczasowy ton aplikacji.
const TRAIN_TAB='Trening z AI'
const TRAIN_FILE='__ydk__'
const TRAIN_END={complete:'ukończona','turn-end':'tura skończyła się przed końcem linii',stopped:'zatrzymana razem z turą'}
const TRAIN_ISSUE={'invalid-line':'Zapis wybranej linii nie odtwarza się na tej talii.',opening:'Silnik nie rozdał AI pięciu kart.','duel-ended':'Pojedynek skończył się przed końcem tury.',
 'step-limit':'Tura przekroczyła limit decyzji.',engine:'Silnik zgłosił błąd w trakcie tury.','unknown-player':'Silnik zapytał nieznanego gracza.'}
const trainScores=new WeakMap()
let trainSetup={rival:'',text:'',file:'',seed:''},trainGame=null,trainBusy=false,trainAuto=false,trainIssue='',trainTimer=null
function trainReset(){clearTimeout(trainTimer);trainGame=null;trainBusy=trainAuto=false;trainIssue=''}
function trainLeave(){clearTimeout(trainTimer);trainAuto=false}
// Linie z zapisem decyzji; ocena pola końcowego szereguje linie solvera, własne idą przed nimi w silniku.
function trainLibrary(){
 return deck.lines.filter(l=>l.picks?.length&&l.opening?.length).map(l=>{
   if(!trainScores.has(l)){
     const fx=boardEffects(end(l),id=>deck.cards[id])
     trainScores.set(l,fx.interactions.length*10+fx.towers.length)
   }
   return {key:l.key,opening:l.opening,picks:l.picks,score:trainScores.get(l),...(l.source?{source:l.source}:{})}
 })
}
const trainLine=key=>deck.lines.find(l=>l.key===key)
function trainName(key){
 const l=trainLine(key)
 return l?(l.title||names(l.opening))+' ('+(isOwn(l)?'własne combo · '+originShort(l):'solver')+')':'linia spoza biblioteki'
}
const trainCard=id=>id?cardOf(id):{name:'zakryta karta'}
async function trainSend(message,follow){
 if(trainBusy)return
 const owner=deck
 trainBusy=true;trainIssue='';trainPaint()
 try{
   const m=await ownCall({type:'train',...message})
   if(deck!==owner)return
   for(const [id,x] of Object.entries(m.cards))if(!deck.cards[id])deck.cards[id]=x
   trainGame={...trainGame,...m,over:m.state.status==='handed'||m.state.status==='unsupported'}
   if(m.state.status!=='step')trainAuto=false
 }catch(e){
   if(deck===owner){trainIssue=e.message;trainAuto=false}
 }
 if(deck!==owner)return
 trainBusy=false
 if(tab!==TRAIN_TAB){trainAuto=false;return}
 content()
 if(trainAuto)trainTimer=setTimeout(()=>trainSend({op:'step',single:true}),260)
 else if(follow)v.querySelector('.trainfocus')?.focus()
}
function trainPaint(){
 if(tab!==TRAIN_TAB)return
 for(const b of v.querySelectorAll('.trainlock button:not(.trainstop)'))b.disabled=true
 const s=v.querySelector('.trainstatus')
 if(s&&!trainAuto)s.textContent=ownEngine?.ready?'Silnik liczy…':'Wczytywanie silnika i bazy kart…'
}
function trainStart(seed){
 const s=trainSetup,other=s.rival===TRAIN_FILE?null:library.get(s.rival)||deck
 if(s.rival===TRAIN_FILE&&!s.text.trim()){trainIssue='Wybierz plik YDK z talią gracza.';content();return}
 if(seed==null){
   const typed=s.seed.trim()
   if(typed&&!/^\d{1,9}$/.test(typed)){trainIssue='Ziarno to liczba całkowita od 0 do 999999999.';content();return}
   seed=typed?Number(typed):Math.floor(Math.random()*1e9)
 }
 clearTimeout(trainTimer);trainAuto=false
 trainGame={seed,rival:other?other.title:s.file||'plik YDK',count:trainLibrary().length}
 trainSend({op:'start',seed,player:other?ydk(other.deck):s.text,library:trainLibrary()},true)
}
function trainView(){
 if(typeof Worker!=='function'){
   const box=el(v,'section',null,'box inspect')
   el(box,'h2','Trening z AI wymaga silnika w przeglądarce')
   el(box,'p','Ta przeglądarka nie uruchamia Web Workerów, więc nie da się rozegrać tury w silniku.')
   return
 }
 if(trainGame?.state)trainTable()
 else trainHome()
}
function trainHome(){
 const s=trainSetup,box=el(v,'section',null,'box inspect trainlock trainform')
 el(box,'span','TRENING Z AI  /  WERSJA WSTĘPNA','tag')
 el(box,'h2','Przerwij combo, które gra AI')
 el(box,'p','AI dobiera 5 kart z wybranej talii i gra turę 1 linią z jej biblioteki: najpierw Twoje własne i zaimportowane combo, potem linie solvera. Ty dobierasz 5 kart ze swojej talii i odpowiadasz w oknach reakcji, na przykład handtrapem z ręki.')
 const lines=deck.lines.filter(l=>l.picks?.length),mine=lines.filter(isOwn).length
 el(box,'label','TALIA AI')
 const ai=select(box,[...library.values()].map(d=>[d.id,d.title]),'Talia AI')
 ai.value=deck.id
 ai.onchange=()=>{const d=library.get(ai.value);if(d){chooseDeck(d);tab=TRAIN_TAB;draw()}}
 el(box,'p','Linie z zapisem decyzji • '+lines.length+' · własne i importowane '+mine+' · solvera '+(lines.length-mine)+(lines.length?'':'. Bez linii AI od razu odda turę. Dodaj combo w zakładce „Własne combo” albo policz talię w kolejce.'),lines.length?'muted':'err')
 el(box,'label','TWOJA TALIA')
 const rival=select(box,[...[...library.values()].map(d=>[d.id,d.title]),[TRAIN_FILE,'Plik YDK z dysku…']],'Twoja talia')
 if(!s.rival||s.rival!==TRAIN_FILE&&!library.has(s.rival))s.rival=deck.id
 rival.value=s.rival
 rival.onchange=()=>{s.rival=rival.value;trainIssue='';content()}
 if(s.rival===TRAIN_FILE){
   const row=el(box,'div',null,'flex')
   const file=el(row,'input');file.type='file';file.accept='.ydk,text/plain';file.setAttribute('aria-label','Plik YDK z Twoją talią')
   file.onchange=async()=>{
     const f=file.files[0]
     if(!f)return
     if(f.size>200000){toast('Plik YDK ma najwyżej 200 KB.');return}
     try{s.text=await f.text();s.file=f.name;trainIssue='';content()}catch{toast('Nie udało się odczytać pliku.')}
   }
   el(row,'span',s.file?'Wczytano • '+s.file:'Nie wybrano pliku','muted')
 }
 el(box,'label','ZIARNO ROZDANIA')
 const seed=el(box,'input');seed.type='text';seed.inputMode='numeric';seed.placeholder='puste = losowe';seed.value=s.seed
 seed.className='trainseed';seed.setAttribute('aria-label','Ziarno rozdania, puste oznacza losowe')
 seed.oninput=()=>{s.seed=seed.value}
 el(box,'p','To samo ziarno i te same talie dają te same ręce, więc rozdanie można powtórzyć.','muted')
 const bar=el(box,'div',null,'flex')
 button(bar,'Start',()=>trainStart(),'primary trainfocus').disabled=trainBusy
 el(box,'p',trainBusy?'Wczytywanie silnika i bazy kart…':'','muted trainstatus').setAttribute('role','status')
 if(trainIssue)el(box,'p',trainIssue,'err').setAttribute('role','alert')
 const note=el(v,'section',null,'box inspect')
 el(note,'span','OGRANICZENIA','tag')
 el(note,'h2','Co ta wersja potrafi')
 for(const t of ['To narzędzie treningowe, nie pełny pojedynek: rozgrywana jest tylko tura 1 AI. Twoja tura, Battle Phase i kolejne tury nie są jeszcze zaimplementowane.',
   'AI nie jest silnym przeciwnikiem. Odtwarza zapisane linie; po przerwaniu próbuje innej linii z biblioteki pasującej do kart w ręce, a gdy żadna nie pasuje, kończy turę.',
   'Nie widzisz ręki, talii ani zakrytych kart AI, a AI nie zna Twojej ręki.'])el(note,'p',t)
}
// Jedna strona stołu. Zakryte karty AI przychodzą z silnika bez kodu (0).
function trainSide(parent,side,mine){
 const who=mine?'Twoje':'AI',area=el(parent,'section',null,'board trainside')
 const top=el(area,'div',null,'row')
 el(top,'span',mine?'TWOJE POLE':'POLE AI','tag')
 el(top,'span','Ręka '+side.hand+' · Talia '+side.deck+' · Extra '+side.extra,'muted')
 const grid=el(area,'div',null,'boardgrid')
 const slot=(col,row,data,label)=>{
   let n
   if(!data)n=el(grid,'div',label,'slot')
   else if(data[0])n=tile(grid,data[0],data[1])
   else{n=el(grid,'div','SET','slot trainback');n.title='Zakryta karta AI';n.setAttribute('role','img');n.setAttribute('aria-label',n.title)}
   n.style.gridColumn=col;n.style.gridRow=row
 }
 const stack=(col,row,short,title,ids)=>{
   const known=ids.filter(Boolean)
   const b=button(grid,short+'\n'+ids.length,()=>pile(title+(known.length<ids.length?' • zakryte '+(ids.length-known.length):''),known),'slot pile')
   b.style.gridColumn=col;b.style.gridRow=row
 }
 slot(3,1,side.m[5],'EX 1');slot(5,1,side.m[6],'EX 2')
 for(let j=0;j<5;j++){slot(j+2,2,side.m[j],'M'+(j+1));slot(j+2,3,side.s[j],'S/T '+(j+1))}
 slot(1,2,side.s[5],'FIELD')
 stack(7,1,'OUT','Wygnane • '+who,side.banished);stack(7,2,'GY','Cmentarz • '+who,side.grave)
 if(mine){
   el(area,'label','TWOJA RĘKA  ·  '+side.cards.length)
   const hand=el(area,'div',null,'rowcards')
   if(!side.cards.length)el(hand,'span','Brak kart w ręce','muted')
   for(const id of side.cards)tile(hand,id)
 }
 return area
}
function trainRow(parent,e,i){
 const row=el(parent,'div',null,'manualstep'+(e.rival?' trainrival':''))
 el(row,'small',String(i+1))
 const x=explainStep(e.label,e.note,trainCard),line=el(row,'div',null,'action step'),text=el(line,'span')
 if(e.rival)text.append('Ty • ')
 if(e.rival&&e.codes?.length){
   text.append(e.label.split(' · ')[0]+' · ')
   e.codes.forEach((id,n)=>{if(n)text.append(' + ');button(text,nm(id),()=>cardInfo(id),'plain stepcard')})
 }else for(const p of x.parts){
   if(typeof p==='string'||!p.id){text.append(p.t??p);continue}
   button(text,p.t,()=>cardInfo(p.id,p.b),'plain stepcard').title='Pokaż kartę'
 }
 if(x.why)el(line,'small',x.why,'stepwhy')
 if(!e.rival&&e.line==null)el(row,'span','poza linią','chip').title='Decyzja spoza zapisanej linii: pas, odmowa, pierwsza legalna opcja albo koniec tury'
}
function trainTable(){
 const g=trainGame,s=g.state,stage=el(v,'div',null,'stage')
 const work=el(stage,'div',null,'manualwork trainlock')
 const left=el(work,'div',null,'boardcol')
 if(g.view){trainSide(left,g.view.ai,false);trainSide(left,g.view.you,true)}
 const ask=el(work,'section',null,'box manualask')
 el(ask,'span','TURA 1 AI  ·  WERSJA WSTĘPNA  ·  ZIARNO '+g.seed,'tag')
 const now=g.lines.at(-1),live=now&&!now.end
 for(const l of g.lines.slice(0,live?-1:undefined))el(ask,'p','AI zeszło z linii: '+trainName(l.key)+' • po '+l.executed+' z '+l.total+' decyzji • '+(TRAIN_END[l.end]||'plan przestał pasować do sytuacji na polu'),'muted')
 const banner=text=>el(el(ask,'p',null,'trainline'),'strong',text)
 if(live)banner('AI gra linię: '+trainName(now.key)+' • decyzja '+now.executed+' z '+now.total)
 else if(!g.lines.length)banner(g.count?'AI nie ma w bibliotece linii pasującej do tej ręki.':'Biblioteka talii AI nie ma linii z zapisem decyzji.')
 else if(!g.over)banner('AI gra poza linią i kończy turę.')
 if(g.over)trainSummary(ask)
 else if(s.status==='reaction'){
   el(ask,'h2','Twoje okno reakcji')
   if(s.chain.length)el(ask,'p','Na łańcuchu • '+s.chain.map((c,i)=>'CL'+(i+1)+' '+nm(c.code)+(c.player?' (Ty)':' (AI)')).join(' → '))
   else el(ask,'p',s.prompt==='SELECT_CHAIN'?'Możesz aktywować efekt albo spasować.':'Silnik prosi o wybór do Twojego efektu.')
   const opts=el(ask,'div',null,'manualopts')
   s.options.forEach((o,i)=>{
     const b=button(opts,'',()=>trainSend({op:'answer',id:o.id,single:!trainAuto&&g.single},true),'manualopt'+(i?'':' trainfocus'))
     if(o.codes.length)thumbs(b,o.codes.slice(0,4))
     const x=o.note?explainStep(o.label,o.note,trainCard,150):null
     el(b,'span',o.pass?'Pas • nie reaguj':x?.text||o.label)
     if(x?.detail.length)b.title=x.detail.join('\n')
   })
 }else el(ask,'h2',trainAuto?'AI gra…':s.status==='ready'?'Rozdanie gotowe':'AI wykonało krok')
 if(!g.over){
   const bar=el(ask,'div',null,'flex')
   if(trainAuto)button(bar,'Zatrzymaj',()=>{trainLeave();if(!trainBusy)content()},'trainstop trainfocus')
   else if(s.status!=='reaction'){
     button(bar,'Krok',()=>{g.single=true;trainSend({op:'step',single:true},true)},'primary trainfocus')
     button(bar,'Odtwarzaj do następnego okna',()=>{g.single=false;trainAuto=true;trainSend({op:'step',single:true})})
   }
   button(bar,'Nowa gra',()=>{trainReset();content()},'plain')
   el(ask,'p',s.status==='reaction'?'Tura AI czeka na Twoją decyzję. Okna, w których nie masz legalnej odpowiedzi, przechodzą same.':'„Krok” pokazuje jedną decyzję AI. Odtwarzanie zatrzyma się, gdy dostaniesz okno reakcji z legalną odpowiedzią.','muted')
 }
 el(ask,'p','','muted trainstatus').setAttribute('role','status')
 if(trainIssue)el(ask,'p',trainIssue,'err').setAttribute('role','alert')
 const trail=el(work,'section',null,'box manualtrail')
 trail.setAttribute('aria-label','Przebieg tury AI')
 el(trail,'div','PRZEBIEG  ·  '+g.log.length+' KROKÓW','tag')
 if(!g.log.length)el(trail,'p','Tu pojawią się kolejne decyzje AI i Twoje odpowiedzi. Pasy oraz wybory strefy i pozycji są pominięte.')
 let shown=-1
 g.log.forEach((e,i)=>{
   if(!e.rival&&e.line!=null&&e.line!==shown){shown=e.line;el(trail,'small','LINIA '+(shown+1)+'  ·  '+trainName(g.lines[shown]?.key),'manualstage')}
   trainRow(trail,e,i)
 })
 trail.scrollTop=trail.scrollHeight
 if(picked==null||!cardOf(picked))picked=g.view?.you.cards[0]??deck.deck.main[0]
 const pane=el(work,'aside',null,'box cardpane')
 pane.id='cardpane'
 pane.setAttribute('aria-label','Wybrana karta')
 cardPanel(pane,picked,false,pickedBlock)
}
function trainSummary(ask){
 const g=trainGame,s=g.state
 el(ask,'h2',s.issue?'Tura AI zatrzymana':'Koniec tury 1 AI')
 if(s.issue)el(ask,'p',(TRAIN_ISSUE[s.issue]||'Silnik zadał pytanie, którego trening jeszcze nie obsługuje ('+s.issue+').')+' Tura została zatrzymana w tym miejscu, bez zgadywania odpowiedzi.','err').setAttribute('role','alert')
 const box=el(ask,'article',null,'rankcard')
 el(box,'span','PODSUMOWANIE','tag')
 if(!g.lines.length)el(box,'p','AI nie zagrało żadnej linii i oddało turę.')
 g.lines.forEach((l,i)=>el(box,'p','Linia '+(i+1)+' • '+trainName(l.key)+' • wykonano '+l.executed+' z '+l.total+' decyzji • '+(TRAIN_END[l.end]||'przerwana, plan przestał pasować do sytuacji na polu')))
 if(!g.stops.length)el(box,'p','Przerwania • brak, nie użyto żadnej odpowiedzi.')
 for(const x of g.stops)el(box,'p','Przerwanie • '+(x.code?nm(x.code):'efekt')+(x.against?' w odpowiedzi na '+nm(x.against):'')+' • po kroku '+x.step+' przebiegu'+(x.line>=0&&x.executed!=null?', przy decyzji '+x.executed+' z '+g.lines[x.line].total+' linii '+(x.line+1):''))
 if(g.summary?.interactions!=null)el(box,'p','Końcowe pole AI • interakcje '+g.summary.interactions+(g.summary.towers?' · wieże '+g.summary.towers:'')+'. Liczba pochodzi z pełnego pola AI, także z kart zakrytych i z ręki; same karty pozostają ukryte.')
 el(ask,'p','Dalsza część pojedynku (Twoja tura, Battle Phase, kolejne tury) nie jest jeszcze zaimplementowana. Trening kończy się po turze 1 AI.').setAttribute('role','status')
 const bar=el(ask,'div',null,'flex')
 button(bar,'Powtórz to rozdanie',()=>trainStart(g.seed),'primary trainfocus')
 button(bar,'Nowe rozdanie',()=>trainStart(Math.floor(Math.random()*1e9)))
 button(bar,'Zmień ustawienia',()=>{trainReset();content()},'plain')
}
