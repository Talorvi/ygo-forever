// Zakładka „Trening z AI” (wersja wstępna): pełny pojedynek tura po turze. AI gra swoje tury liniami z biblioteki talii
// i polityką zapasową, gracz odpowiada w oknach reakcji i prowadzi własne tury przez legalne opcje silnika.
// Silnik liczy w workerze trybu „Własne combo” (ownCall), a widok korzysta z jego kafelków, opcji i przebiegu.
// ui-design: keep middot-join, arrow-link — „·”, „•” i strzałki to dotychczasowy ton aplikacji.
const TRAIN_TAB='Trening z AI'
const TRAIN_FILE='__ydk__'
const TRAIN_END={complete:'ukończona','turn-end':'tura skończyła się przed końcem linii',stopped:'zatrzymana razem z turą',limit:'przerwana limitem decyzji albo czasu na turę AI'}
const TRAIN_ISSUE={'invalid-line':'Zapis wybranej linii nie odtwarza się na tej talii.',opening:'Silnik nie rozdał AI pięciu kart.','duel-ended':'Pojedynek skończył się przed końcem tury.',
 'step-limit':'Tura przekroczyła limit decyzji.',engine:'Silnik zgłosił błąd w trakcie tury.','unknown-player':'Silnik zapytał nieznanego gracza.'}
const TRAIN_PHASE={1:'Draw Phase',2:'Standby Phase',4:'Main Phase 1',8:'Battle Phase',16:'Battle Phase',32:'Battle Phase • Damage Step',64:'Battle Phase • Damage Step',128:'Battle Phase',256:'Main Phase 2',512:'End Phase'}
const TRAIN_ASK={SELECT_IDLECMD:'Co zagrywasz?',SELECT_BATTLECMD:'Atakuj albo przejdź dalej',SELECT_CHAIN:'Możesz aktywować efekt albo spasować',SELECT_POSITION:'Wybierz pozycję karty',SELECT_PLACE:'Wybierz strefę na polu',SELECT_YESNO:'Odpowiedz na pytanie silnika',SELECT_EFFECTYN:'Czy użyć efektu?'}
const TRAIN_ZONE={1:'talia',2:'ręka',4:'strefa potworów',8:'strefa S/T',16:'cmentarz',32:'wygnane',64:'Extra Deck'}
const trainScores=new WeakMap()
let trainSetup={rival:'',text:'',file:'',seed:'',first:'random'},trainGame=null,trainBusy=false,trainAuto=false,trainIssue='',trainTimer=null,trainFocus=null,trainYield=false
function trainReset(){clearTimeout(trainTimer);trainGame=null;trainFocus=null;trainBusy=trainAuto=trainYield=false;trainIssue=''}
// Kto gra turę 1, mówi silnik (info.first): wybór gracza albo losowanie z ziarna. Tury idą potem na zmianę.
const trainFirst=()=>trainGame?.info?.first==='player'
const trainMine=turn=>turn>0&&(turn%2===1)===trainFirst()
// Pierwsza własna tura AI: 1, gdy zaczyna AI, inaczej 2.
const trainOpen=()=>trainFirst()?2:1
const TRAIN_FIRST=[['random','Losuj z ziarna'],['player','Zaczynam ja'],['ai','Zaczyna AI']]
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
 trainBusy=true;trainIssue='';trainYield=false;trainPaint()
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
 trainSend({op:'start',seed,player:other?ydk(other.deck):s.text,library:trainLibrary(),first:s.first},true)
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
 el(box,'h2','Zagraj swoją talią przeciw AI')
 el(box,'p','Pełny pojedynek tura po turze, do LP 0, braku kart w talii, poddania albo limitu 40 tur. AI dobiera 5 kart z wybranej talii i gra turę 1 linią z jej biblioteki: najpierw Twoje własne i zaimportowane combo, potem linie solvera. Ty dobierasz 5 kart, odpowiadasz w oknach reakcji i grasz własne tury przeciw polu AI. W kolejnych turach AI znów sięga po linię z biblioteki, a gdy żadna nie pasuje, gra prostą polityką zapasową.')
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
 el(box,'label','KTO ZACZYNA')
 const first=select(box,TRAIN_FIRST,'Kto zaczyna pojedynek')
 first.value=s.first
 first.onchange=()=>{s.first=first.value}
 el(box,'p','Losowanie wynika z ziarna, więc to samo ziarno daje ten sam wynik. Kto zaczyna, gra turę 1 bez dobierania i bez Battle Phase.','muted')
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
 for(const t of ['To wersja wstępna. AI nie jest silnym przeciwnikiem, a zgodność z rulingami zależy od silnika i od tego, które jego pytania trening obsługuje. Pytanie bez obsługi dostaje najprostszą legalną odpowiedź z wpisem w przebiegu albo zatrzymuje grę z komunikatem.',
   'Gra toczy się do końca: LP 0, brak kart do dobrania, poddanie przyciskiem „Poddaj się” albo limit 40 tur, po którym gra kończy się bez rozstrzygnięcia.',
   'W swojej turze wybierasz z listy legalnych opcji silnika albo klikasz kartę na planszy. Gdy silnik pyta o strefę, wybierasz ją z listy albo klikasz wolną strefę z żółtą ramką. Wybór kilku kart naraz pokazuje najwyżej 48 kombinacji.',
   'Tura 1 AI to linie z biblioteki. W kolejnych turach AI gra linię, jeśli pasuje do ręki i jej pierwsza czynność jest legalna; schodzi z niej, gdy krok przestaje być legalny. Poza linią gra polityką zapasową: czynności rozwijające według rankingu solvera, Normal Summon albo Set, zakrycie pułapek, atak tylko silniejszym potworem albo w puste pole, koniec tury. Ma limit decyzji i czasu na turę.',
   'W Twojej turze AI odpowiada negacją albo usuwaniem na pierwszą aktywację, która wyszukuje, przywołuje lub usuwa kartę z pola, na przywołanie potwora oraz na atak, który zniszczyłby jego potwora albo zadał obrażenia bezpośrednie. Nie ocenia, czy to dobry moment.',
   'Nie widzisz ręki, talii ani zakrytych kart AI, a AI nie zna Twojej ręki ani Twoich zakrytych kart.'])el(note,'p',t)
}
// Jedna strona stołu. Zakryte karty AI przychodzą z silnika bez kodu (0). spots: opcje gracza według miejsca karty.
function trainSide(parent,side,mine,spots,onSpot){
 const who=mine?'Twoje':'AI',area=el(parent,'section',null,'board trainside')
 const top=el(area,'div',null,'row')
 el(top,'span',mine?'TWOJE POLE':'POLE AI','tag')
 el(top,'span','Ręka '+side.hand+' · Talia '+side.deck+' · Extra '+side.extra,'muted')
 const grid=el(area,'div',null,'boardgrid')
 const mark=(n,loc,seq)=>{
   const key=(mine?1:0)+':'+loc+':'+seq,list=spots?.get(key)
   if(!list)return
   n.classList.add('pick')
   n.dataset.spot=key
   n.title+=' · kliknij, aby zobaczyć opcje tej karty ('+list.length+')'
   n.setAttribute('aria-label',n.title)
   const show=n.onclick
   n.onclick=e=>{show?.(e);onSpot(key)}
 }
 const slot=(col,row,data,label,loc,seq)=>{
   let n
   const free=(mine?1:0)+':'+loc+':'+seq
   if(!data&&spots?.has(free)){
     n=button(grid,label,()=>onSpot(free),'slot pick trainzone')
     n.title='Wolna strefa '+label+(mine?'':' na polu AI')+' · kliknij, aby położyć tu kartę'
     n.setAttribute('aria-label',n.title)
   }else if(!data)n=el(grid,'div',label,'slot')
   else if(data[0])n=tile(grid,data[0],data[1])
   else{
     const live=spots?.has('0:'+loc+':'+seq)
     n=el(grid,live?'button':'div','SET','slot trainback');n.title='Zakryta karta AI'
     if(!live)n.setAttribute('role','img')
     n.setAttribute('aria-label',n.title)
   }
   if(data)mark(n,loc,seq)
   n.style.gridColumn=col;n.style.gridRow=row
 }
 const stack=(col,row,short,title,ids)=>{
   const known=ids.filter(Boolean)
   const b=button(grid,short+'\n'+ids.length,()=>pile(title+(known.length<ids.length?' • zakryte '+(ids.length-known.length):''),known),'slot pile')
   b.style.gridColumn=col;b.style.gridRow=row
 }
 slot(3,1,side.m[5],'EX 1',4,5);slot(5,1,side.m[6],'EX 2',4,6)
 for(let j=0;j<5;j++){slot(j+2,2,side.m[j],'M'+(j+1),4,j);slot(j+2,3,side.s[j],'S/T '+(j+1),8,j)}
 slot(1,2,side.s[5],'FIELD',8,5)
 stack(7,1,'OUT','Wygnane • '+who,side.banished);stack(7,2,'GY','Cmentarz • '+who,side.grave)
 if(mine){
   el(area,'label','TWOJA RĘKA  ·  '+side.cards.length)
   const hand=el(area,'div',null,'rowcards')
   if(!side.cards.length)el(hand,'span','Brak kart w ręce','muted')
   side.cards.forEach((id,i)=>mark(tile(hand,id),2,i))
 }
 return area
}
// Pasek stanu: numer tury, czyja tura, faza i punkty życia obu stron.
function trainBar(parent,g){
 const i=g.info,bar=el(parent,'div',null,'trainbar')
 bar.setAttribute('role','status')
 if(g.over){
   el(bar,'strong',i.end==='surrender'?'Poddanie':i.winner!=null?'Koniec pojedynku':i.end==='turn-limit'?'Limit tur':'Gra zatrzymana')
   el(bar,'span','Tura '+Math.min(i.turn,i.turns))
 }else{
   el(bar,'strong','Tura '+i.turn+' • '+(trainMine(i.turn)?'Twoja':'AI'))
   el(bar,'span',TRAIN_PHASE[i.phase]||'początek tury')
 }
 el(bar,'span','LP • Ty '+i.lp[1]+' · AI '+i.lp[0])
}
function trainRow(parent,e,i){
 const row=el(parent,'div',null,'manualstep'+(e.rival?' trainrival':''))
 el(row,'small',String(i+1))
 const x=explainStep(e.label,e.note,trainCard),line=el(row,'div',null,'action step'),text=el(line,'span')
 const noted=e.note&&e.note.k!=='x'
 if(e.rival)text.append('Ty • ')
 else if(e.turn>=2)text.append('AI • ')
 const late=!trainMine(e.turn)&&e.turn>trainOpen()
 if(e.rival&&!noted&&e.codes?.length){
   text.append(e.label.split(' · ')[0]+' · ')
   e.codes.forEach((id,n)=>{if(n)text.append(' + ');button(text,nm(id),()=>cardInfo(id),'plain stepcard')})
 }else for(const p of x.parts){
   if(typeof p==='string'||!p.id){text.append(p.t??p);continue}
   button(text,p.t,()=>cardInfo(p.id,p.b),'plain stepcard').title='Pokaż kartę'
 }
 if(e.against){
   text.append(' • odpowiedź na ')
   button(text,nm(e.against),()=>cardInfo(e.against),'plain stepcard')
   if(e.why)text.append(' ('+e.why+')')
 }
 if(x.why)el(line,'small',x.why,'stepwhy')
 if(e.system)el(row,'span','domyślna odpowiedź','chip').title='Trening nie obsługuje jeszcze tego pytania silnika, więc odpowiedział najprostszą legalną odpowiedzią'
 else if(!e.rival&&e.line==null&&late)el(row,'span','polityka','chip').title='Decyzja polityki zapasowej AI, poza liniami z biblioteki'
 else if(!e.rival&&e.line==null&&!(e.turn>=2))el(row,'span','poza linią','chip').title='Decyzja spoza zapisanej linii: pas, odmowa, pierwsza legalna opcja albo koniec tury'
}
function trainTable(){
 const g=trainGame,s=g.state,stage=el(v,'div',null,'stage'),turn=g.info.turn,own=trainMine(turn)
 const answer=o=>{trainFocus=null;trainSend({op:'answer',id:o.id,single:!trainAuto&&g.single},true)}
 const work=el(stage,'div',null,'manualwork trainlock')
 const left=el(work,'div',null,'boardcol')
 const spots=new Map(),ask0=!g.over&&s.status==='reaction'
 if(ask0)for(const o of s.options)if(o.at){
   const key=o.at.join(':')
   if(!spots.has(key))spots.set(key,[])
   spots.get(key).push(o)
 }
 if(trainFocus&&!spots.has(trainFocus))trainFocus=null
 let fill=null
 trainBar(left,g)
 if(g.view){
   const on=key=>{
     // Wolna strefa to jedna gotowa odpowiedź, więc kliknięcie od razu ją wysyła.
     const zone=spots.get(key)
     if(zone?.length===1&&zone[0].zone){answer(zone[0]);return}
     trainFocus=trainFocus===key?null:key;fill?.(true)
   }
   trainSide(left,g.view.ai,false,spots,on);trainSide(left,g.view.you,true,spots,on)
   if(ask0&&s.prompt==='SELECT_PLACE')el(left,'p','Strefy z żółtą ramką są wolne. Kliknij strefę albo wybierz ją z listy.','muted')
   else if(spots.size)el(left,'p','Karty z żółtą ramką mają teraz legalną opcję. Kliknięcie karty pokazuje jej tekst i zawęża listę opcji do tej karty.','muted')
 }
 const ask=el(work,'section',null,'box manualask')
 el(ask,'span',(g.over?'KONIEC GRY':own?'TWOJA TURA '+turn:'TURA '+turn+' AI')+'  ·  WERSJA WSTĘPNA  ·  ZIARNO '+g.seed,'tag')
 const banner=text=>el(el(ask,'p',null,'trainline'),'strong',text)
 if(!g.over&&!own){
   // Linie z tej tury AI; wcześniejsze tury są w przebiegu i w podsumowaniu.
   const lines=g.lines.filter(l=>l.turn===turn),now=lines.at(-1),live=now&&!now.end
   for(const l of lines.slice(0,live?-1:undefined))el(ask,'p',(l.end==='complete'?'AI zagrało linię: ':'AI zeszło z linii: ')+trainName(l.key)+' • po '+l.executed+' z '+l.total+' decyzji • '+(TRAIN_END[l.end]||'plan przestał pasować do sytuacji na polu'),'muted')
   if(live)banner('AI gra linię: '+trainName(now.key)+' • decyzja '+now.executed+' z '+now.total)
   else if(turn>trainOpen())banner(lines.length?'AI gra dalej polityką zapasową: rozwija pole, atakuje, kończy turę.':'AI nie ma linii pasującej do tej ręki i pola. Gra polityką zapasową: rozwija pole, atakuje, kończy turę.')
   else if(!lines.length)banner(g.count?'AI nie ma w bibliotece linii pasującej do tej ręki.':'Biblioteka talii AI nie ma linii z zapisem decyzji.')
   else banner('AI gra poza linią i kończy turę.')
 }else if(!g.over){
   const used=g.replies.filter(r=>r.turn===turn)
   el(ask,'p','Reakcje AI w tej turze • '+(used.length?used.map(r=>nm(r.code)+' ('+r.kind+') na '+nm(r.against)).join(' · '):'jeszcze żadnej'),'muted')
 }
 if(g.over)trainSummary(ask)
 else if(s.status==='reaction'){
   el(ask,'h2',own?TRAIN_ASK[s.prompt]||'Wybierz jedną z opcji':'Twoje okno reakcji')
   if(s.chain.length)el(ask,'p','Na łańcuchu • '+s.chain.map((c,i)=>'CL'+(i+1)+' '+nm(c.code)+(c.player?' (Ty)':' (AI)')).join(' → '))
   else if(!own)el(ask,'p',s.prompt==='SELECT_CHAIN'?'Możesz aktywować efekt albo spasować.':'Silnik prosi o wybór do Twojego efektu.')
   const opts=el(ask,'div',null,'manualopts')
   const texts=s.options.map(o=>o.pass?'Pas • nie reaguj':o.label.startsWith('Set potwora')?o.label:(o.note?.k==='y'?(o.note.a?'Tak • ':'Nie • '):'')+((o.note?explainStep(o.label,o.note,trainCard,150).text:null)||o.label))
   fill=focus=>{
     opts.replaceChildren()
     const list=trainFocus?spots.get(trainFocus):s.options
     for(const t of left.querySelectorAll('.pick'))t.classList.toggle('focus',t.dataset.spot===trainFocus)
     if(trainFocus){
       const row=el(opts,'div',null,'row')
       el(row,'span','Opcje wskazanej karty · '+list.length+' z '+s.options.length,'muted')
       button(row,'Pokaż wszystkie',()=>{trainFocus=null;fill()},'plain')
     }
     list.forEach((o,n)=>{
       const i=s.options.indexOf(o)
       const b=button(opts,'',()=>answer(o),'manualopt'+(n?'':' trainfocus'))
       if(o.codes.length)thumbs(b,o.codes.slice(0,4))
       // Dwie kopie tej samej karty dają ten sam opis, więc dopisujemy miejsce karty.
       const twin=o.at&&!o.zone&&texts.filter(t=>t===texts[i]).length>1
       el(b,'span',texts[i]+(twin?' · '+(TRAIN_ZONE[o.at[1]]||'strefa')+' nr '+(o.at[2]+1):''))
       const x=o.note?explainStep(o.label,o.note,trainCard,150):null
       if(x?.detail.length)b.title=x.detail.join('\n')
     })
     if(focus)opts.querySelector('.manualopt')?.focus()
   }
   fill()
 }else el(ask,'h2',trainAuto?'AI gra…':s.status==='ready'?'Rozdanie gotowe':'AI wykonało krok')
 // Wynik losowania albo wyboru widać przed pierwszą decyzją.
 if(!g.over&&s.status==='ready')el(el(ask,'p',null,'trainline trainfirst'),'strong',(g.info.drawn?'Losowanie z ziarna '+g.seed+' • ':'Wybór przed grą • ')+(trainFirst()?'zaczynasz Ty. Grasz turę 1 bez dobierania i bez Battle Phase, AI może odpowiadać kartami z ręki.':'zaczyna AI. Gra turę 1 bez dobierania i bez Battle Phase, Ty odpowiadasz w oknach reakcji.'))
 if(!g.over){
   const bar=el(ask,'div',null,'flex')
   if(trainAuto)button(bar,'Zatrzymaj',()=>{trainLeave();if(!trainBusy)content()},'trainstop trainfocus')
   else if(s.status==='ready'&&trainFirst())button(bar,'Zacznij swoją turę 1',()=>{g.single=false;trainSend({op:'step',single:false},true)},'primary trainfocus')
   else if(s.status!=='reaction'){
     button(bar,'Krok',()=>{g.single=true;trainSend({op:'step',single:true},true)},'primary trainfocus')
     button(bar,'Odtwarzaj do następnego okna',()=>{g.single=false;trainAuto=true;trainSend({op:'step',single:true})})
   }
   // Poddanie w dwóch kliknięciach, żeby nie zakończyć gry przypadkiem.
   if(trainYield){
     button(bar,'Potwierdź poddanie',()=>trainSend({op:'surrender'},true),'trainyield')
     button(bar,'Graj dalej',()=>{trainYield=false;content()},'plain')
   }else if(!trainAuto)button(bar,'Poddaj się',()=>{trainYield=true;content()},'plain')
   button(bar,'Nowa gra',()=>{trainReset();content()},'plain')
   el(ask,'p',trainYield?'Poddanie kończy pojedynek zwycięstwem AI i pokazuje podsumowanie.':s.status!=='reaction'?'„Krok” pokazuje jedną decyzję AI. Odtwarzanie zatrzyma się, gdy dostaniesz okno reakcji z legalną odpowiedzią albo zacznie się Twoja tura.':
     own?'Prowadzisz swoją turę przez legalne opcje z silnika: przywołania, zakrywanie kart, aktywacje, zmiana pozycji, wybór strefy, Battle Phase i koniec tury. AI może odpowiedzieć na Twoje zagrania i ataki.':
     'Tura AI czeka na Twoją decyzję. Okna, w których nie masz legalnej odpowiedzi, przechodzą same.','muted')
 }
 el(ask,'p','','muted trainstatus').setAttribute('role','status')
 if(trainIssue)el(ask,'p',trainIssue,'err').setAttribute('role','alert')
 const trail=el(work,'section',null,'box manualtrail')
 trail.setAttribute('aria-label','Przebieg pojedynku')
 el(trail,'div','PRZEBIEG  ·  '+g.log.length+' KROKÓW','tag')
 if(!g.log.length)el(trail,'p','Tu pojawią się kolejne decyzje AI i Twoje zagrania. Pasy oraz wybory strefy i pozycji są pominięte.')
 let shown=-1,stage0=1
 g.log.forEach((e,i)=>{
   if(e.turn>stage0){stage0=e.turn;shown=-1;el(trail,'small','TURA '+e.turn+'  ·  '+(trainMine(e.turn)?'TWOJA':'AI'),'manualstage')}
   // Po linii w późniejszej turze AI osobny nagłówek dla decyzji polityki zapasowej.
   if(!e.rival&&e.line==null&&shown>=0&&!trainMine(e.turn)&&e.turn>trainOpen()){shown=-1;el(trail,'small','POLITYKA ZAPASOWA','manualstage')}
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
 const g=trainGame,s=g.state,i=g.info,last=Math.min(i.turn,i.turns),played=i.turn>=2,win=i.winner
 el(ask,'h2',s.issue?'Gra zatrzymana':i.end==='surrender'?'Poddajesz pojedynek':win===1?'Wygrywasz pojedynek':win===0?'AI wygrywa pojedynek':win===2?'Remis':i.end==='turn-limit'?'Limit tur • gra bez rozstrzygnięcia':'Koniec gry')
 if(s.issue)el(ask,'p',(TRAIN_ISSUE[s.issue]||'Silnik zadał pytanie, którego trening jeszcze nie obsługuje ('+s.issue+').')+' Gra została zatrzymana w tym miejscu, bez zgadywania odpowiedzi.','err').setAttribute('role','alert')
 else if(i.end==='surrender')el(ask,'p','Wynik • poddanie w turze '+last+', wygrywa AI.')
 else if(win!=null)el(ask,'p','Wynik • '+(win===2?'remis':i.lp[win?0:1]===0?'LP '+(win?'AI':'Twoje')+' spadły do 0':(win?'AI':'Ty')+' nie '+(win?'ma':'masz')+' już jak dobrać karty albo zadziałał inny warunek zwycięstwa')+'.')
 else if(i.end==='turn-limit')el(ask,'p','Wynik • brak. Gra doszła do limitu '+i.turns+' tur. To limit treningu, nie zasada gry.')
 const box=el(ask,'article',null,'rankcard')
 el(box,'span','PODSUMOWANIE','tag')
 el(box,'p','Tury • '+last+' · LP • Ty '+i.lp[1]+' · AI '+i.lp[0]+' · zaczynał'+(trainFirst()?'eś Ty':'o AI')+(i.drawn?' (losowanie)':' (wybór)'))
 // Linie z biblioteki według tur AI: ile decyzji z ilu wykonało i jak się skończyły.
 el(box,'h3','Linie AI z biblioteki')
 if(!g.lines.length)el(box,'p','AI nie zagrało żadnej linii z biblioteki.')
 for(const l of g.lines)el(box,'p','Tura '+l.turn+' • '+trainName(l.key)+' • wykonano '+l.executed+' z '+l.total+' decyzji • '+(TRAIN_END[l.end]||'przerwana, plan przestał pasować do sytuacji na polu'))
 const bare=[]
 for(let t=trainOpen()+2;t<=last;t+=2)if(!g.lines.some(l=>l.turn===t))bare.push(t)
 if(bare.length)el(box,'p','Tury AI bez linii z biblioteki (sama polityka zapasowa) • '+bare.join(', '))
 el(box,'h3','Twoje przerwania w turach AI')
 if(!g.stops.length)el(box,'p','Brak, nie użyto żadnej odpowiedzi.')
 for(const x of g.stops)el(box,'p','Tura '+x.turn+' • '+(x.code?nm(x.code):'efekt')+(x.against?' w odpowiedzi na '+nm(x.against):'')+' • po kroku '+x.step+' przebiegu'+(x.line>=0&&x.executed!=null?', przy decyzji '+x.executed+' z '+g.lines[x.line].total+' linii „'+trainName(g.lines[x.line].key)+'”':', poza linią'))
 el(box,'h3','Interakcje AI')
 if(played&&g.summary?.interactions!=null)el(box,'p','Pole AI po jego pierwszej turze • interakcje '+g.summary.interactions+(g.summary.towers?' · wieże '+g.summary.towers:'')+'. Liczba pochodzi z pełnego pola AI, także z kart zakrytych i z ręki; same karty pozostają ukryte.')
 if(played&&!g.replies.length)el(box,'p','AI nie zużyło żadnej interakcji w Twoich turach.')
 for(const r of g.replies)el(box,'p','Tura '+r.turn+' • AI zużyło '+nm(r.code)+' ('+r.kind+') w odpowiedzi na '+nm(r.against)+' • powód: '+r.why)
 const you=g.view?.you
 if(you)el(box,'p','Tobie zostało • ręka '+you.cards.length+' · potwory '+you.m.filter(Boolean).length+' · S/T '+you.s.filter(Boolean).length+' · talia '+you.deck)
 const missed=Object.entries(g.outcome?.unhandled||{})
 if(missed.length)el(box,'p','Pytania silnika z domyślną odpowiedzią • '+missed.map(([k,n])=>k+' ×'+n).join(' · '))
 el(ask,'p',s.issue?'Gra nie doszła do rozstrzygnięcia.':i.end==='turn-limit'?'Pojedynek nie jest rozstrzygnięty.':'Pojedynek jest rozstrzygnięty.').setAttribute('role','status')
 const bar=el(ask,'div',null,'flex')
 button(bar,'Powtórz to rozdanie',()=>trainStart(g.seed),'primary trainfocus')
 button(bar,'Nowe rozdanie',()=>trainStart(Math.floor(Math.random()*1e9)))
 button(bar,'Zmień ustawienia',()=>{trainReset();content()},'plain')
}
