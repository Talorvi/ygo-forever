const learnReports=new WeakMap(),learnLines=new WeakMap()
let learnPage='Rekomendacja',learnPick=null,learnSeen=null,learnFilter='all',learnLimit=10,learnSample
const learnNumber=x=>x.toFixed(1).replace('.',',')
function learnReport(d){
 if(!learnReports.has(d))learnReports.set(d,insightReport(d))
 return learnReports.get(d)
}
function learnLine(k){
 if(!learnLines.has(deck))learnLines.set(deck,new Map(deck.lines.map(l=>[l.key,l])))
 return learnLines.get(deck).get(k)
}
function learnOpen(k,mode){tab=mode;openLine(learnLine(k))}
async function learnExample(){
 try{
   if(!learnSample){
     const bytes=Uint8Array.from(atob($('insight').textContent),s=>s.charCodeAt(0))
     learnSample=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json()
     library.set(learnSample.id,learnSample)
   }
   if(tab!=='Nauka')return
   chooseDeck(learnSample)
   tab='Nauka';learnPage='Rekomendacja';learnPick=null
   draw()
 }catch(e){toast('Nie można wczytać przykładu • '+e.message)}
}
function learning(){
 if(!deck.insight){
   const box=el(v,'section',null,'box inspect')
   el(box,'span','NAUKA  /  RANKING LINII','tag')
   el(box,'h2','Której linii nauczyć się najpierw?')
   if(deck===base&&!learnSample){
     el(box,'p','Wczytuję gotowy ranking Toon Tri-Brigade…')
     learnExample()
     return
   }
   el(box,'p','Ranking powstaje w zadaniu „Ranking linii” w kolejce. Dla każdego otwarcia sprawdza handtrapy, obronę pola, inne drogi do tego samego pola i turę 3, a potem układa kolejność nauki.')
   if(window.tcgToken)button(box,'Przejdź do kolejki',()=>{tab='Kolejka';draw()},'primary')
   else el(box,'p','Własne zadanie wymaga aplikacji z kolejką. Uruchom Start.cmd lub Start.sh. Bez kolejki możesz przejrzeć gotowy wynik dla Toon Tri-Brigade.')
   button(box,'Otwórz gotowy ranking Toon',learnExample,window.tcgToken?'':'primary')
   return
 }
 const report=learnReport(deck)
 const bar=el(v,'div',null,'flex labbar')
 for(const page of ['Rekomendacja','Ranking','Choke pointy','Poradnik'])button(bar,page,()=>{learnPage=page;content()},learnPage===page?'on':'')
 if(!report.first){
   const box=el(v,'section',null,'box inspect')
   el(box,'h2','Brak linii do uszeregowania')
   el(box,'p','Zadanie nie zapisało żadnej linii z kartami na polu. Zwiększ budżet wyszukiwania i dodaj zadanie ponownie.')
   for(const s of report.skipped)el(box,'p',names(s.opening)+' • '+s.issue,'err')
   return
 }
 if(learnPage==='Ranking')learnRanking(report)
 else if(learnPage==='Choke pointy')learnChokes(report)
 else if(learnPage==='Poradnik')learnGuide(report)
 else learnFirst(report)
}
function learnMetrics(parent,cells){
 const grid=el(parent,'div',null,'metrics')
 for(const [value,label] of cells){
   const cell=el(grid,'div');el(cell,'b',value);el(cell,'span',label)
 }
}
function learnFirst(report){
 const pick=report.first,r=pick.row,d=r.detail
 const box=el(v,'section',null,'box inspect learnfirst')
 el(box,'span','NAUCZ SIĘ NAJPIERW TEJ LINII','tag')
 el(box,'h2',names(r.opening))
 el(box,'p',(isEndLine(learnLine(r.key))?'Pole po End Phase • ':'Pole • ')+names(r.field)+(r.facedown.length?' · zakryte • '+names(r.facedown):''))
 lineArt(box,learnLine(r.key))
 learnMetrics(box,[[learnNumber(r.total),'wynik linii / 100'],[d.safe+' / '+d.count,'handtrapy bez utraty pola'],
   [percent(r.odds),'otwarcie w ręce startowej'],[learnNumber(pick.value),'wartość nauki']])
 const reasons=el(box,'ul',null,'learnwhy')
 for(const s of insightReason(deck,report,pick))el(reasons,'li',s)
 const actions=el(box,'div',null,'flex')
 button(actions,'Odtwórz',()=>learnOpen(r.key,'Odtwarzacz'),'primary')
 button(actions,'Ćwicz',()=>learnOpen(r.key,'Trening'))
 button(actions,'Składniki wyniku',()=>{learnPick=r.id;learnPage='Ranking';content()})
 button(actions,'Poradnik',()=>{learnPage='Poradnik';content()})
 el(box,'p','Zakres zadania • '+insightConfig(report.config)+'.','muted')
 el(box,'p','To nie jest win rate. Wynik łączy ograniczone testy w silniku. Brak odzyskanego pola w limicie nie dowodzi, że linia jest przegrana, a rekomendacja może się zmienić przy większym budżecie.','muted')
 const next=el(v,'section',null,'box inspect')
 el(next,'h2','Kolejność nauki')
 el(next,'p','Najlepsza rozwinięta linia każdego otwarcia. Wartość nauki = wynik × dostępność otwarcia / najwyższa dostępność w rankingu ('+percent(report.top)+').')
 for(const x of report.order.slice(0,10)){
   const card=button(next,'',()=>{learnPick=x.row.id;learnPage='Ranking';content()},'rankrow')
   el(card,'span',x.place+'. '+names(x.row.opening)+' → '+names(x.row.field))
   el(card,'strong',learnNumber(x.value)+' · wynik '+learnNumber(x.row.total)+' · '+percent(x.row.odds),x.place===1?'ok':'')
 }
 if(report.order.length>10)el(next,'p','Pozostałe '+(report.order.length-10)+' otwarć znajdziesz w zakładce Poradnik i w pliku CSV.','muted')
 if(report.skipped.length){
   const d2=el(next,'details')
   el(d2,'summary','Linie bez testu • '+report.skipped.length)
   for(const s of report.skipped)el(d2,'p',names(s.opening)+' • '+s.issue)
 }
}
function learnWeights(parent,report){
 const w=report.weights
 const d=el(parent,'details')
 el(d,'summary','Jak liczymy wynik linii?')
 el(d,'p','Handtrapy • maks. '+w.traps+'. Średnia po badanych kartach: 1 za brak okna lub pełne pole we wszystkich próbach, połowa odsetka odzyskanych prób, gdy choć jedna się nie udała, 0 za niepełny test.')
 el(d,'p','Pole • maks. '+w.field+'. W 50% próba Raigeki i Harpie’s Feather Duster w obu kolejnościach: połowa za źródła obrony (z 2), połowa za zachowane karty pola. W 30% liczba kart na polu (5 daje komplet). W 20% karty pola z rozpoznaną w tekście negacją, usuwaniem lub ograniczeniem (2 dają komplet). Ostatnia część jest wskazówką z opisu karty.')
 el(d,'p','Zasoby • maks. '+w.resources+'. W 40% ręka po combo (2 karty dają komplet), w 60% opcje w turze 3 (6 opcji daje komplet). Bez potwierdzonej symulacji tury 3 ta część wynosi 0.')
 el(d,'p','Długość • maks. '+w.length+'. Komplet do 4 decyzji, 0 od 40 decyzji, liniowo pomiędzy.')
 el(d,'p','Dla każdego pola wybieramy drogę z najwyższym wynikiem. Linia rozwinięta ma co najmniej dwie karty na polu oraz aktywację lub Special Summon. Tylko takie linie dostają miejsce w rankingu i trafiają do kolejności nauki, o ile talia ma choć jedną. Pozostałe pokazujemy na końcu bez miejsca, bo brak okna dla handtrapu przy jednej karcie na polu nie świadczy o odporności. Remisy rozstrzygają kolejno: mniej niepełnych składników, więcej punktów za handtrapy, więcej punktów za pole, mniej decyzji, identyfikator otwarcia i linii.')
}
function learnRanking(report){
 const box=el(v,'section',null,'box inspect')
 el(box,'span','RANKING  /  '+report.ranked+' ROZWINIĘTYCH LINII  /  '+(report.rows.length-report.ranked)+' POZA RANKINGIEM','tag')
 el(box,'h2','Wynik każdej linii i jego składniki')
 const bar=el(box,'div',null,'flex')
 const which=select(bar,[['all','Wszystkie linie'],['solo','Solo'],['pairs','Pary'],['ready','Tylko rozwinięte'],['partial','Z niepełnymi testami']],'Filtr rankingu')
 which.value=learnFilter
 which.onchange=()=>{learnFilter=which.value;content()}
 button(bar,'Pobierz ranking CSV',()=>download('TCG-ranking-linii.csv',labCsv(insightRankingTable(deck,report))))
 learnWeights(box,report)
 const rows=report.rows.filter(r=>({all:true,solo:r.opening.length===1,pairs:r.opening.length===2,ready:r.eligible,partial:r.incomplete>0})[learnFilter])
 const places=new Map(report.order.map(x=>[x.row.id,x.place]))
 const wrap=el(box,'div',null,'tablewrap learntable'),table=el(wrap,'table')
 const head=el(el(table,'thead'),'tr'),w=report.weights
 for(const h of ['Linia','Wynik','Handtrapy / '+w.traps,'Pole / '+w.field,'Zasoby / '+w.resources,'Długość / '+w.length,'Niepełne','Dostępność','Nauka'])el(head,'th',h)
 const body=el(table,'tbody')
 let shown=0
 const more=button(box,'Pokaż więcej',append)
 function append(){
   for(const r of rows.slice(shown,shown+100)){
     const tr=el(body,'tr',null,r.id===learnPick?'on':'')
     const cell=el(tr,'td')
     button(cell,(r.place?r.place+'. ':'— ')+names(r.opening)+' → '+names(r.field),()=>{learnPick=r.id;content()},'plain')
     // Linia do końca tury: pole, ręka, obrona i tura 3 liczone od pola po End Phase.
     if(isEndLine(learnLine(r.key)))el(cell,'span','po End Phase','chip')
     for(const x of [learnNumber(r.total),learnNumber(r.parts.traps),learnNumber(r.parts.field),learnNumber(r.parts.resources),learnNumber(r.parts.length),
       r.incomplete||'—',percent(r.odds),places.has(r.id)?'#'+places.get(r.id):r.eligible?'—':'bez rozwinięcia'])el(tr,'td',x)
   }
   shown+=100;more.hidden=shown>=rows.length
 }
 append()
 if(!rows.length)el(box,'p','Brak linii dla tego filtra.')
 el(box,'p','Wyniki to porównanie linii w tych samych, ograniczonych testach. Nie są prawdopodobieństwem wygranej. Niepełny składnik jest liczony jako 0 punktów.','muted')
 const row=report.rows.find(r=>r.id===learnPick)
 if(row){
   const detail=el(v,'section',null,'box inspect')
   learnDetail(detail,report,row)
   if(learnPick!==learnSeen){learnSeen=learnPick;detail.scrollIntoView({block:'nearest'})}
 }
}
function learnStatus(t){
 return {closed:'Brak okna',held:'Cel utrzymany',blocked:'Przerwano',unknown:'Niepełny test'}[t.status]
}
function learnDetail(box,report,r){
 const d=r.detail,w=report.weights,line=learnLine(r.key)
 el(box,'span',r.place?'MIEJSCE '+r.place+' Z '+report.ranked:'POZA RANKINGIEM  /  BEZ ROZWINIĘCIA','tag')
 el(box,'h2',names(r.opening)+' → '+names(r.field))
 if(isEndLine(line))el(box,'span','po End Phase','chip')
 lineArt(box,line)
 const actions=el(box,'div',null,'flex')
 button(actions,'Odtwórz',()=>learnOpen(r.key,'Odtwarzacz'),'primary')
 button(actions,'Ćwicz',()=>learnOpen(r.key,'Trening')).disabled=!line.frames.some(f=>f.quizzes.length)
 const parts=el(box,'div',null,'learnparts')
 for(const [label,value,max,note] of [
   ['Handtrapy',r.parts.traps,w.traps,d.safe+' / '+d.count+' bez utraty pola · odzyskane próby '+d.hits+' / '+d.tests+(d.unknown?' · niepełne '+d.unknown:'')],
   ['Pole',r.parts.field,w.field,d.defended?'źródła obrony '+d.sources.map(x=>x??'—').join(' i ')+' z 2 · zachowane karty '+d.kept.map(x=>x??'—').join(' i ')+' z '+d.goal+' · karty na polu '+d.goal+' · interakcje w tekście '+d.interaction.length:'obrona pola nie była badana · karty na polu '+d.goal+' · interakcje w tekście '+d.interaction.length],
   ['Zasoby',r.parts.resources,w.resources,'ręka '+d.hand+' · opcje w turze 3 • '+(d.options??'brak danych')],
   ['Długość',r.parts.length,w.length,d.decisions+' decyzji · '+d.stages+' etapów']]){
   const cell=el(parts,'div',null,'rankcard')
   const top=el(cell,'div',null,'row')
   el(top,'strong',label);el(top,'b',learnNumber(value)+' / '+max,'tag')
   gauge(cell,value,max,label+': '+learnNumber(value)+' z '+max+' punktów tego składnika wyniku','Długość słupka • punkty zdobyte w tym składniku ('+learnNumber(value)+') względem jego maksimum ('+max+'). To ocena linii, nie postęp liczenia.')
   el(cell,'p',note,'muted')
 }
 el(box,'p','Wynik '+learnNumber(r.total)+' / 100 · kopie '+r.copies.join(' + ')+' · otwarcie w '+percent(r.odds)+' rąk startowych'+(r.incomplete?' · niepełne składniki • '+r.incomplete+' (liczone jako 0)':''))
 for(const msg of r.warnings||[])el(box,'p',msg,'err')
 el(box,'h3','Choke pointy')
 const stops=r.chokes.filter(c=>c.misses)
 if(!stops.length)el(box,'p',d.tests?'Po każdej zbadanej reakcji odtworzono pełne pole.':'Badane handtrapy nie miały okna w tej linii.',d.tests?'ok':'')
 for(const c of stops){
   const item=el(box,'div',null,'flex hint')
   if(c.id)button(item,nm(c.id),()=>cardInfo(c.id),'plain')
   el(item,'span',insightStep(deck,c)+' · bez pola '+c.misses+' / '+c.tests)
   for(const t of c.traps.filter(t=>t.misses))el(item,'span',nm(t.trap)+' '+t.misses+'/'+t.tests,'chip')
 }
 el(box,'h3','Po handtrapie')
 for(const t of r.traps){
   const item=el(box,'details',null,'learntrap')
   el(item,'summary',nm(t.trap)+' · '+learnStatus(t)+(t.total?' · '+(t.total-t.misses)+' / '+t.total:'')+(t.draws?' · dobrania rywala do '+t.draws:''),t.status==='blocked'?'err':'')
   for(const msg of t.issues)el(item,'p',msg,'err')
   if(!t.tests.length)el(item,'p','Silnik nie zaoferował aktywacji tej karty w trakcie linii.')
   for(const test of t.tests){
     const spot='#'+test.number+' · '+test.when+(test.target?' → '+nm(test.target.id):'')
     if(test.outcome==='miss')el(item,'p',spot+' · w limicie nie odzyskano pola','err')
     else if(test.outcome==='direct')el(item,'p',spot+' · graj dalej tę samą linię')
     else{
       el(item,'p',spot+' · odzyskana droga','ok')
       test.moves.forEach((m,j)=>stepRow(item,m,test.notes?.[j]))
     }
   }
 }
 el(box,'h3','Drogi do tego samego pola')
 if(r.routes.length<2)el(box,'p','W '+(r.runs??0)+' przebiegach nie znaleziono innej drogi.')
 const moves=line.frames.flatMap(f=>f.moves),notes=flatNotes(line)
 for(const alt of r.routes){
   const other=learnLine(alt.key),card=el(box,'article',null,'rankcard')
   const top=el(card,'div',null,'row')
   el(top,'strong',(alt.key===r.key?'Wybrana droga':'Inna droga')+' · '+(alt.index?'wariant '+(alt.index+1):'pierwsza znaleziona'))
   el(top,'b',learnNumber(alt.total)+' pkt','tag')
   el(card,'p','Handtrapy '+learnNumber(alt.parts.traps)+' · pole '+learnNumber(alt.parts.field)+' · zasoby '+learnNumber(alt.parts.resources)+' · długość '+learnNumber(alt.parts.length)+
     ' · '+alt.detail.decisions+' decyzji'+(alt.incomplete?' · niepełne • '+alt.incomplete:''))
   if(alt.key!==r.key){
     const b=other.frames.flatMap(f=>f.moves),theirs=flatNotes(other)
     const at=Array.from({length:Math.max(moves.length,b.length)},(_,i)=>i).find(i=>moves[i]!==b[i])
     if(at!==undefined)el(card,'p','Pierwsza różnica w decyzji '+(at+1)+' • '+(moves[at]?stepText(moves[at],notes[at],90):'koniec')+' → '+(b[at]?stepText(b[at],theirs[at],90):'koniec'),'action')
     button(card,'Odtwórz tę drogę',()=>learnOpen(alt.key,'Odtwarzacz'))
   }
 }
 el(box,'h3','Obrona pola i follow-up')
 if(!Array.isArray(r.defense))el(box,'p',r.defense?.issue?'Brak rozstrzygnięcia • '+r.defense.issue:'Obrona pola nie była badana w tym zadaniu.')
 else for(const g of r.defense){
   const text=g.best?g.best.events.map(e=>trialName(e.spell)+' → '+(e.unavailable?'brak aktywacji':e.reply?trialName(e.reply)+(e.negated?' (negacja)':e.disabled?' (efekt wyłączony)':e.saved>0?' (ochrona +'+e.saved+')':' (bez potwierdzonej ochrony)'):'pas')).join(' · ')+
     ' · źródła '+g.best.independent+' / 2 · zostaje '+g.preserved.kept+' / '+g.preserved.goal:'brak zweryfikowanego wyniku'
   el(box,'p',text,g.best?'':'err')
   if(g.issues.length)el(box,'p',g.issues.join(' · '),'err')
 }
 if(d.interaction.length){
   const item=el(box,'div',null,'flex hint')
   el(item,'span','Interakcje w tekście kart','muted')
   for(const id of d.interaction)button(item,nm(id),()=>cardInfo(id),'plain')
 }
 const f=end(line),next=line.next
 el(box,'p','Ręka po combo • '+names(f.hand))
 if(next?.actions)el(box,'p','Tura 3 • opcje '+next.options+' · Normal Summon • '+names(next.actions.normal)+' · Special Summon • '+names(next.actions.special)+' · aktywacje • '+names(next.actions.effects))
 else el(box,'p','Tura 3 • brak potwierdzonej symulacji'+(next?.issue?' • '+next.issue:''),'err')
}
function learnChokes(report){
 const box=el(v,'section',null,'box inspect')
 el(box,'span','CAŁA TALIA  /  '+report.rows.length+' LINII','tag')
 el(box,'h2','Gdzie talia najczęściej się zatrzymuje?')
 el(box,'p','Karta liczy się raz w każdej linii rankingu, w której po reakcji w jej oknie co najmniej jedna próba skończyła się bez pełnego pola. Okno to odpowiedź na jej aktywację, moment po rozpatrzeniu jej łańcucha albo po jej przywołaniu.')
 button(box,'Pobierz choke pointy CSV',()=>download('TCG-choke-pointy.csv',labCsv(insightChokeTable(deck,report))))
 if(!report.chokes.length)el(box,'p','W zbadanych oknach żadna karta nie była punktem zatrzymania.','ok')
 else{
   const table=el(el(box,'div',null,'tablewrap learntable'),'table')
   const head=el(el(table,'thead'),'tr')
   for(const h of ['Karta','Linie','Otwarcia','Bez pola / próby','Handtrapy'])el(head,'th',h)
   const body=el(table,'tbody')
   for(const c of report.chokes){
     const tr=el(body,'tr')
     button(el(tr,'td'),nm(c.id),()=>cardInfo(c.id),'plain')
     for(const x of [c.lines,c.openings,c.misses+' / '+c.tests,c.traps.map(t=>nm(t.trap)+' '+t.misses+'/'+t.tests).join(' · ')])el(tr,'td',x)
   }
 }
 const traps=el(v,'section',null,'box inspect')
 el(traps,'h2','Handtrapy w całej talii')
 const table=el(el(traps,'div',null,'tablewrap learntable'),'table')
 const head=el(el(table,'thead'),'tr')
 for(const h of ['Handtrap','Linie zatrzymane','Cel utrzymany','Brak okna','Niepełny test','Bez pola / próby'])el(head,'th',h)
 const body=el(table,'tbody')
 for(const t of report.traps){
   const tr=el(body,'tr')
   for(const x of [nm(t.trap),t.blocked+' / '+t.lines,t.held,t.closed,t.unknown,t.misses+' / '+t.tests])el(tr,'td',x)
 }
 el(traps,'p','Linia zatrzymana to linia, w której po tej karcie choć jedna próba nie odtworzyła pełnego pola. Liczymy po jednej, najwyżej ocenionej drodze dla każdego pola.','muted')
 const lines=el(v,'section',null,'box inspect')
 el(lines,'h2','Najważniejszy choke point każdego otwarcia')
 for(const x of report.order.slice(0,30)){
   const c=x.row.chokes.find(k=>k.misses)
   const row=button(lines,'',()=>{learnPick=x.row.id;learnPage='Ranking';content()},'rankrow')
   el(row,'span',x.place+'. '+names(x.row.opening))
   el(row,'strong',c?insightStep(deck,c)+' · '+c.misses+' / '+c.tests+' · '+c.traps.filter(t=>t.misses).map(t=>nm(t.trap)).join(', '):x.row.detail.tests?'bez punktu zatrzymania':'brak okien',c?'err':'ok')
 }
 if(report.order.length>30)el(lines,'p','Pokazano 30 z '+report.order.length+' otwarć. Komplet jest w pliku CSV.','muted')
}
function learnGuide(report){
 const box=el(v,'section',null,'box inspect')
 el(box,'span','PORADNIK  /  '+report.order.length+' OTWARĆ','tag')
 el(box,'h2','Plan nauki • '+deck.title)
 el(box,'p','Ucz się linii w tej kolejności. Przy każdej znajdziesz kroki, choke pointy, reakcję na każdy handtrap, inne drogi do tego samego pola i follow-up. Odtwórz linię, a potem przećwicz jej decyzje.')
 const bar=el(box,'div',null,'flex')
 const size=select(bar,[[10,'10 otwarć'],[20,'20 otwarć'],[50,'50 otwarć'],[100000,'Wszystkie']],'Liczba otwarć w poradniku')
 size.value=String(learnLimit)
 size.onchange=()=>{learnLimit=+size.value;content()}
 button(bar,'Pobierz poradnik MD',()=>withNotes(report.order.slice(0,learnLimit).flatMap(x=>[x.row.key,...x.row.routes.map(a=>a.key)]).map(learnLine),
   ()=>download('TCG-poradnik-nauki.md',insightGuide(deck,report,learnLimit))),'primary')
 for(const x of report.order.slice(0,learnLimit)){
   const r=x.row,line=learnLine(r.key)
   const card=el(box,'article',null,'rankcard learncard')
   const top=el(card,'div',null,'row')
   el(top,'strong',x.place+'. '+names(r.opening))
   el(top,'b',learnNumber(r.total)+' pkt · nauka '+learnNumber(x.value),'tag')
   el(card,'p',(isEndLine(line)?'Cel • pole po End Phase • ':'')+names(r.field))
   lineArt(card,line)
   const actions=el(card,'div',null,'flex')
   button(actions,'Odtwórz',()=>learnOpen(r.key,'Odtwarzacz'),x.place===1?'primary':'')
   button(actions,'Ćwicz',()=>learnOpen(r.key,'Trening')).disabled=!line.frames.some(f=>f.quizzes.length)
   const steps=el(card,'details')
   el(steps,'summary',(line.frames.length-1)+' etapów · '+r.detail.decisions+' decyzji')
   stepList(steps,line)
   const more=el(card,'details')
   const stop=r.chokes.find(c=>c.misses)
   el(more,'summary','Choke pointy, handtrapy, inne drogi i follow-up'+(stop?' · '+insightStep(deck,stop):''))
   more.ontoggle=()=>{if(more.open&&more.childElementCount===1)learnDetail(el(more,'div'),report,r)}
 }
}
