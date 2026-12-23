const studies=new WeakMap()
let labPage='Ręce',demoStudy
const percent=x=>x==null?'—':(100*x).toFixed(1).replace('.',',')+'%'
const points=x=>x==null?'—':(x>0?'+':'')+(100*x).toFixed(1).replace('.',',')+' pp.'
function exampleStudy(){
 if(!demoStudy){
   const data=JSON.parse($('handSample').textContent)
   const b=structuredClone(base.deck)
   b.main[b.main.indexOf(14883228)]=57103969
   demoStudy={...data,cards:base.cards,decks:[base.deck,b],example:true}
 }
 return demoStudy
}
function laboratory(){
 const bar=el(v,'div',null,'flex labbar')
 for(const option of ['Ręce','Przewodnik']){
   button(bar,option,()=>{labPage=option;content()},labPage===option?'on':'')
 }
 if(labPage==='Przewodnik'){showGuide();return}
 button(bar,'Nowy test 5 kart',setupStudy,'primary')
 const sample=deck===base?exampleStudy():null
 const study=studies.get(deck)||sample
 if(sample&&study!==sample)button(bar,'Przywróć przykład',()=>{studies.delete(deck);content()})
 if(!study){
   const box=el(v,'section',null,'box inspect')
   el(box,'h2','Jak często osiągasz wybrane pole?')
   el(box,'p','Wylosuj pełne ręce z Main Decku i sprawdź je w silniku. Możesz porównać dwie talie lub zmienić proporcje kart w aktualnej liście.')
   el(box,'p','Kliknij linię po lewej, jeśli chcesz ustawić jej pole jako cel nowego testu.')
   return
 }
 showStudy(study)
}
function showGuide(){
 const pane=el(v,'section',null,'box inspect')
 const sections=guideRows(deck)
 if(!sections.length){
   el(pane,'p','Przewodnik powstaje z zapisanych linii z jednej i dwóch kart. Uruchom analizę bez filtra celu.')
   button(pane,'Wyszukaj linie',()=>begin(ydk(deck.deck),deck.title,deck))
   return
 }
 el(pane,'h2','Plan nauki • '+deck.title)
 if(deck.insight||deck===base){
   el(pane,'p','Pełny poradnik 1.2 z kolejnością nauki, choke pointami i reakcjami na handtrapy jest w zakładce Nauka.')
   button(pane,'Otwórz poradnik nauki',()=>{tab='Nauka';learnPage='Poradnik';draw()})
 }
 el(pane,'p','Zacznij od krótkich sekwencji. Odtwórz linię, a potem spróbuj samodzielnie wskazać następne ruchy. Każde otwarcie pojawia się raz.')
 button(pane,'Pobierz przewodnik MD',()=>withNotes(guideRows(deck).flatMap(s=>s.lines),()=>download('TCG-przewodnik.md',guideText(deck))))
 for(const section of sections){
   el(pane,'h3',section.title)
   for(const l of section.lines){
     const card=el(pane,'article',null,'rankcard')
     el(card,'strong',names(l.opening))
     el(card,'p',names([...end(l).monsters,...end(l).spells]))
     lineArt(card,l)
     const actions=el(card,'div',null,'flex')
     button(actions,'Odtwórz',()=>{tab='Odtwarzacz';openLine(l)},'primary')
     button(actions,'Ćwicz',()=>{tab='Trening';openLine(l)}).disabled=!l.frames.some(f=>f.quizzes.length)
     const d=el(card,'details')
     el(d,'summary',(l.frames.length-1)+' etapów'+(l.next?.options!=null?' · opcje w turze 3 • '+l.next.options:''))
     stepList(d,l)
   }
 }
}
function setupStudy(){
 modal('Losowe ręce • 5 kart')
 el(c,'p','A • '+deck.title+' · '+deck.deck.main.length+' kart w Main Decku')
 const active=line?fieldKeys(end(line)):[]
 const ids=[...new Set([...deck.deck.extra,...deck.deck.main])]
 const goals=[...(deck.deck.extra.length?[['extra','Dowolny odkryty potwór z Extra Decku']]:[]),...(active.length?[['field','Całe pole wybranej linii']]:[]),...ids.map(id=>[id,nm(id)])]
 el(c,'label','Cel na polu')
 const goal=select(c,goals,'Cel na polu')
 const desc=el(c,'p','','muted')
 const state=select(c,[[0,'Odkryta'],[1,'Zakryta']],'Stan karty')
 goal.onchange=()=>{
   state.hidden=!Number(goal.value)
   desc.textContent=goal.value==='field'?names([...end(line).monsters,...end(line).spells])+' · zakryte • '+names(end(line).facedown):'Dodatkowe karty na polu są dozwolone.'
 }
 goal.onchange()
 el(c,'label','Wariant B')
 const compare=select(c,[['none','Bez porównania'],['swap','Zmień liczbę kopii w Main Decku'],['file','Wczytaj drugi plik YDK'],...Array.from(library.values()).filter(d=>d!==deck).map(d=>[d.id,d.title])],'Wariant B')
 const file=el(c,'input');file.type='file';file.accept='.ydk'
 const swaps=el(c,'div')
 const copies=[...new Set(deck.deck.main)]
 const items=copies.map(id=>[id,deck.deck.main.filter(x=>x===id).length+' × '+nm(id)])
 el(swaps,'label','Usuń kopie')
 const remove=select(swaps,items,'Usuń kopie')
 el(swaps,'label','Zwiększ liczbę kopii')
 const add=select(swaps,items.filter(([id])=>deck.deck.main.filter(x=>x===id).length<3),'Dodaj kopie')
 if(+add.value===+remove.value&&add.options.length>1)add.selectedIndex=1
 const quantity=select(swaps,[[1,'1 kopia'],[2,'2 kopie']],'Liczba zmienianych kopii')
 compare.onchange=()=>{file.hidden=compare.value!=='file';swaps.hidden=compare.value!=='swap'}
 compare.onchange()
 const grid=el(c,'div',null,'labgrid')
 const menu=(title,opts)=>{
   const col=el(grid,'div');el(col,'label',title)
   return select(col,opts.map(x=>[x,x]),title)
 }
 const count=menu('Ręce na wariant',[10,30,100,300,1000]);count.value='30'
 const budget=menu('Przebiegi na rękę',[2,6,12,24]);budget.value='6'
 const seedBox=el(grid,'div');el(seedBox,'label','Ziarno')
 const seed=el(seedBox,'input');seed.type='number';seed.value=2026;seed.min=0;seed.max=4294967295;seed.required=true
 const threads=menu('Wątki',Array.from({length:Math.min(8,navigator.hardwareConcurrency||2)},(_,i)=>i+1))
 threads.value=String(Math.max(1,Math.min(threads.options.length-1,3)))
 el(c,'p','Oba warianty używają tego samego ziarna. Duże serie mogą potrwać wiele minut. Nowy wynik zastąpi poprzedni test w tej sesji. Pobierz CSV, aby go zachować.','muted')
 const message=el(c,'p','','err')
 const start=button(c,'Rozpocznij test',async()=>{
   try{
     if(!seed.checkValidity())throw Error('Podaj całkowite ziarno od 0 do 4294967295.')
     const id=+goal.value
     const config={count:+count.value,budget:+budget.value,seed:+seed.value,
       goal:id?{type:'card',id,set:!!+state.value}:goal.value==='field'?{type:'field',keys:active}:{type:'extra'}}
     let other=null,title='',lax=false
     if(compare.value==='swap'){
       const a=+remove.value,b=+add.value,n=+quantity.value
       if(!a||!b||a===b||deck.deck.main.filter(x=>x===a).length<n)throw Error('Wybierz dwie różne karty i dostępną liczbę kopii.')
       const clone=structuredClone(deck.deck)
       for(let i=0;i<n;i++)clone.main[clone.main.indexOf(a)]=b
       other=ydk(clone);title='−'+n+' '+nm(a)+' / +'+n+' '+nm(b);lax=edLax(deck)
     }else if(compare.value==='file'){
       const f=file.files[0]
       if(!f||!f.name.toLowerCase().endsWith('.ydk')||f.size>65536)throw Error('Wybierz plik YDK do 64 KB.')
       start.disabled=true;other=await f.text();title=f.name
       if(!start.isConnected||!$('modal').open)return
       if(!other.trim())throw Error('Pusty plik YDK.')
     }else if(compare.value!=='none'){
       const b=library.get(compare.value);other=ydk(b.deck);title=b.title;lax=edLax(b)
     }
     runStudy(config,other,title,+threads.value,lax)
   }catch(e){start.disabled=false;message.textContent=e.message}
 },'primary')
}
function runStudy(config,other,title,threads,otherLax=false){
 modal('Test pięciokartowych rąk')
 const source=deck
 const track=progressTrack(c,'Postęp testu rąk',{total:config.count,threads})
 const rows=other?[[],[]]:[[]]
 el(c,'p','Rozdania: '+config.count+' · liczba talii '+rows.length+' · wątki '+threads,'muted')
 button(c,'Przerwij',close)
 let next=0,done=0,started=false,study
 const assign=w=>{
   if(next>=config.count)return
   track.assign(next)
   w.postMessage({type:'handJob',index:next++})
 }
 session(source,(w,m,spawn)=>{
   w.postMessage({type:'handSetup',other,config,...(otherLax?{otherLenient:true}:{})})
   if(!started){
     started=true
     for(let i=1;i<threads&&worker;i++)spawn()
   }
 },(w,m,group)=>{
   if(m.type==='handsReady'){
     study??={config,other,title,rows,cards:{...source.cards,...m.cards},decks:m.other?[source.deck,m.other]:[source.deck]}
     assign(w);return
   }
   if(m.type!=='handResult')return
   if(m.index>=config.count||rows[0][m.index]||m.results.length!==rows.length)throw Error('Niespójne wyniki próby.')
   m.results.forEach((r,i)=>rows[i][m.index]=r)
   track.done(m.index)
   if(++done<config.count)return assign(w)
   group.terminate()
   studies.set(source,study);close();content()
 })
}
function showStudy(study){
 const {config,rows,cards,decks}=study
 const cardName=id=>cards[id]?.name||'#'+id
 const list=ids=>ids.map(cardName).join(' + ')||'—'
 const g=config.goal
 const goal=g.type==='extra'?'Odkryty potwór z Extra Decku':g.type==='card'?cardName(g.id)+(g.set?' · zakryta':' · odkryta'):
   g.keys.map(k=>cardName(+k.slice(1,-1))+(k.endsWith('-')?' (zakryta)':'')).join(' + ')
 const pane=el(v,'section',null,'box inspect labresult')
 el(pane,'span',(study.example?'PRZYKŁAD · ':'')+'CEL W MAIN PHASE 1','tag')
 el(pane,'h2',goal)
 el(pane,'p',config.count+' rąk na wariant · do '+config.budget+' przebiegów na rękę · ziarno '+config.seed)
 const cols=el(pane,'div',null,'studycols')
 for(const [i,set] of rows.entries()){
   const box=el(cols,'div',null,'rankcard'),s=tallyHands(set)
   el(box,'strong',(i?'B • '+study.title:'A • '+(study.originalTitle||deck.title))+' · '+decks[i].main.length+' kart')
   const rate=el(box,'div',null,'flex')
   el(rate,'b',percent(s.p),'bigrate')
   el(rate,'span',s.hits+' / '+s.n+' potwierdzonych')
   gauge(box,s.hits,s.n,'Potwierdzone próby: '+s.hits+' z '+s.n+' ('+percent(s.p)+')','Długość słupka • odsetek rąk, w których potwierdzono cel ('+s.hits+' z '+s.n+'). To wynik testu, nie postęp liczenia.')
   el(box,'p','Przedział 95% • '+percent(s.lo)+' – '+percent(s.hi))
   el(box,'p','Bez celu w limicie • '+s.miss+' · w tym bez rozwinięcia • '+s.stalled+' · niepełne • '+s.unknown,'muted')
 }
 if(rows.length===2){
   const p=pairedHands(...rows)
   const change=el(pane,'div',null,'delta')
   el(change,'strong','Różnica B − A • '+points(p.delta))
   el(change,'p','Tylko A • '+p.onlyA+'   /   tylko B • '+p.onlyB+'   /   oba • '+p.both+'   /   żaden • '+p.neither)
   el(change,'p',p.half===null?'Mniej niż 10 prób z różnymi wynikami. Za mało danych do oceny przewagi.':
     'Przybliżony przedział 95% dla różnicy • '+points(Math.max(-1,p.delta-p.half))+' do '+points(Math.min(1,p.delta+p.half))+(Math.abs(p.delta)<=p.half?' · bez wyraźnej przewagi.':''),'muted')
   if(g.type==='extra')el(change,'p','Każda lista korzysta z własnego Extra Decku.','muted')
   if(rows.some(rs=>rs.some(r=>r.issues.length)))el(change,'p','W serii wystąpiły ostrzeżenia. Sprawdź szczegóły prób przed porównaniem.','err')
 }
 el(pane,'p','Przedziały opisują zmienność losowania. Liczymy potwierdzone wykonania wśród wszystkich prób. Brak wyniku przy tym budżecie nie wyklucza combo. Przeciwnik pasuje.','muted')
 const downloads=el(pane,'div',null,'flex')
 button(downloads,'Pobierz wyniki CSV',()=>download('TCG-rece.csv',handCsv(study)))
 if(study.other)button(downloads,'Pobierz wariant B',()=>download('wariant-B.ydk',study.other))
 const review=el(v,'section',null,'box inspect')
 const controls=el(review,'div',null,'flex')
 const dataset=el(review,'div')
 function change(i){
   dataset.replaceChildren()
   for(const [idx,b] of [...controls.children].entries())b.className=i===idx?'on':''
   const set=rows[i]
   const hands=el(dataset,'section')
   el(hands,'h3','Przejrzyj rozdania')
   const actions=el(hands,'div',null,'flex')
   const which=select(actions,[['all','Wszystkie ręce'],['hits','Cel osiągnięty'],['miss','Bez potwierdzenia'],['stalled','Bez rozwinięcia'],['errors','Ostrzeżenia'],...(rows.length===2?[['diff','Różne wyniki A i B']]:[])],'Wynik próby')
   const ids=[...new Set(decks[i].main)].sort((a,b)=>cardName(a).localeCompare(cardName(b)))
   const has=select(actions,[[0,'Dowolna karta'],...ids.map(id=>[id,cardName(id)])],'Karta w ręce')
   const slot=el(hands,'div')
   // Szukanie linii dla wylosowanej ręki: gdy lista to talia otwarta w bibliotece (ten sam Main Deck).
   const own=!!deck?.deck&&decks[i].main.slice().sort((a,b)=>a-b).join()===deck.deck.main.slice().sort((a,b)=>a-b).join()
   const render=()=>{
     slot.replaceChildren()
     const matches=set.filter(r=>(!+has.value||r.hand.includes(+has.value))&&(
       which.value==='all'||which.value==='hits'&&r.hit||which.value==='miss'&&!r.hit||which.value==='stalled'&&r.stalled||
       which.value==='errors'&&r.issues.length||which.value==='diff'&&r.hit!==rows[1-i][r.index].hit))
     el(slot,'p','Liczba rozdań • '+matches.length,'muted')
     const pages=el(slot,'div',null,'handslist')
     let shown=0
     const more=button(slot,'Pokaż więcej',append)
     function append(){
       for(const r of matches.slice(shown,shown+12)){
         const d=el(pages,'details')
         const status=r.hit?'Cel osiągnięty':r.issues.length?'Niepełna próba':r.stalled?'Bez rozwinięcia':'Brak celu w limicie'
         el(d,'summary','#'+(r.index+1)+' · '+status+' · '+list(r.hand),r.hit?'':'err')
         if(own){
           // Dopasowanie linii biblioteki do ręki (line-facts.js): solver i własne combo na równi, wygrywa ocena pola.
           const fit=handMatches(deck.lines,r.hand,k=>deck.cards[k],3)
           if(fit.length){
             const box=el(d,'div',null,'handfit')
             el(box,'p','Pasujące linie z biblioteki • '+fit.length+(fit.length===3?' najlepsze':''),'muted')
             for(const {l} of fit){
               const fx=lineFacts(l,k=>deck.cards[k])
               const row=el(box,'div',null,'flex')
               el(row,'span',list(l.opening)+' → '+(l.title||goal(l)).slice(0,60)+' · interakcje '+fx.interactions+' na polu + '+fx.handInteractions+' w ręce'+(fx.towers?' · wieże '+fx.towers:''))
               const note=drawNote(l,list)
               if(note)el(row,'span',note,'err')
               const from=fromNote(l,list)
               if(from)el(row,'span',from,'muted')
               const made=composedNote(l,list)
               if(made)el(row,'span',made,'muted')
               if(fx.own)el(row,'span','Własne · '+fx.origin,'chip ownchip')
               button(row,'Otwórz',()=>{tab='Odtwarzacz';openLine(l)},'plain')
             }
           }else el(d,'p','Brak linii z biblioteki zawartej w tej ręce.','muted')
           button(d,'Szukaj linii dla tej ręki',()=>handSearch(r.hand.slice()),'plain').title='Linie dla całej ręki metodą 1.3 (ziarna: znane linie z tej ręki, także własne combo) albo 0.8; wynik trafia do biblioteki talii'
         }
         if(rows.length===2){
           const other=rows[1-i][r.index]
           el(d,'p',(i?'A':'B')+' • '+list(other.hand)+(other.hit?' · cel osiągnięty':' · brak potwierdzenia'))
         }
         if(r.hit){
           el(d,'p','Pole • '+list([...r.end.monsters,...r.end.spells])+' · zakryte • '+list(r.end.facedown))
           if(r.draws.length)el(d,'p','Dobrania • '+list(r.draws))
           r.moves.forEach((f,j)=>el(d,'div',(j+1)+'. '+f.join(' → '),'action'))
         }
         for(const msg of r.issues)el(d,'p',msg,'err')
       }
       shown+=12;more.hidden=shown>=matches.length
     }
     append()
   }
   which.onchange=has.onchange=render;render()
   el(hands,'p','„Bez rozwinięcia” oznacza, że w badanych liniach nie znaleziono aktywacji ani Normal lub Special Summon. Ustawienie pułapki nadal może być wartościowe.','muted')
   el(dataset,'h3','Karty do sprawdzenia')
   el(dataset,'p','Porównaj częstość osiągania celu z kartą i bez niej w początkowej ręce. Kliknij kartę, aby wyświetlić jej rozdania.')
   const scroll=el(dataset,'div',null,'tablewrap')
   const table=el(scroll,'table')
   const header=el(el(table,'thead'),'tr')
   for(const title of ['Karta','W ręce','Z kartą','Bez niej','Różnica','Z talii','2+ kopie','2+ vs 1','Sygnały'])el(header,'th',title)
   const body=el(table,'tbody')
   for(const s of cardSignals(decks[i].main,set)){
     const row=el(body,'tr')
     button(el(row,'td'),s.copies+' × '+cardName(s.id),()=>{has.value=String(s.id);which.value='all';render();hands.scrollIntoView({block:'start'})},'plain')
     for(const x of [s.n,percent(s.withRate),percent(s.withoutRate),points(s.diff),s.fetched,s.multiple,points(s.duplicate),s.flags.join(' · ')||'—'])el(row,'td',x)
   }
   el(dataset,'p','„Z talii” liczy potwierdzone rozdania, w których gracz wybrał kartę z Main Decku w obsługiwanym oknie. „2+ vs 1” porównuje wynik kilku kopii z jedną. Pomijamy niepełne próby bez potwierdzenia.','muted')
   const notes=el(dataset,'details')
   el(notes,'summary','Jak interpretować sygnały?')
   el(notes,'p','Spadek o co najmniej 10 pp. przy co najmniej 15 rozdaniach w każdej grupie oznaczamy do sprawdzenia. Gdy karta była też wybierana z talii w co najmniej trzech udanych próbach, oznaczamy ją jako możliwy garnet. Analogiczny próg dla kilku kopii wymaga 10 rozdań na grupę.')
   el(notes,'p','To wskazówki do porównania wariantów. Wyniki zależą od celu, innych kart w ręce i strategii solvera. Nie oceniają wartości handtrapów w turze przeciwnika.')
 }
 if(rows.length===2)for(const i of [0,1])button(controls,'Rozdania '+(i?'B':'A'),()=>change(i))
 change(0)
}
