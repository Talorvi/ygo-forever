// „Szukaj drogi do tego pola”: okno przy endboardzie. Cel to karty wskazanego pola (do edycji), solver szuka do niego
// drogi z otwarć solo albo z jednego otwarcia. Dane celu: goal-data.js; liczenie: zadanie `goal` w workerze.
// Stan zostaje do zmiany talii lub pola, więc po „Odtwórz” można wrócić do wyników tym samym przyciskiem.
let goalState=null
const GOAL_BUDGET_ITEMS=[[2,'Szybki • 16 rozgrywek na otwarcie'],[6,'Standard • 48 rozgrywek na otwarcie'],[12,'Dokładny • 96 rozgrywek na otwarcie'],[24,'Rozszerzony • 192 rozgrywki na otwarcie'],[48,'Długi • 384 rozgrywki na otwarcie'],[96,'Bardzo długi • 768 rozgrywek na otwarcie']]
function goalOpen(g){
 if(!goalState||goalState.deck!==deck||goalState.key!==g.key)
   goalState={deck,key:g.key,goal:goalFromBoard(g.frame),scope:'solo',budget:6,results:[],total:0,note:'',openings:g.openings.slice(0,12).map(o=>o.opening)}
 goalState.running=false
 goalDraw()
}
function goalChanged(){goalState.results=[];goalState.total=0;goalState.note='';goalDraw()}
// Karta talii po nazwie: dokładna nazwa albo jedyna pasująca część nazwy.
function goalFind(text){
 const q=text.trim().toLowerCase(),ids=[...new Set([...deck.deck.main,...deck.deck.extra])]
 if(!q)return {issue:'Wpisz nazwę karty z talii.'}
 const exact=ids.filter(id=>nm(id).toLowerCase()===q),part=exact.length?exact:ids.filter(id=>nm(id).toLowerCase().includes(q))
 if(!part.length)return {issue:'W talii nie ma karty o takiej nazwie.'}
 if(part.length>1)return {issue:'Pasuje kilka kart • '+part.slice(0,4).map(nm).join(' · ')+(part.length>4?' · …':'')+'. Wpisz dokładniejszą nazwę.'}
 return {id:part[0]}
}
function goalDraw(){
 const s=goalState
 modal('Droga do wskazanego pola')
 el(c,'p','Solver zwykle ocenia pole „tu i teraz” i gra dalej, np. zużywa potwora na materiał. Tutaj wskazujesz pole, z którym chcesz skończyć, a metoda 1.3 szuka linii, która do niego prowadzi. Dodatkowe karty na polu są dozwolone.')
 const size=s.goal.cards.length+(s.goal.monsters?1:0)
 el(c,'h3','Cel • '+size+' '+(size===1?'wymaganie':size%10>=2&&size%10<=4&&(size<12||size>14)?'wymagania':'wymagań'))
 const list=el(c,'div',null,'goallist')
 s.goal.cards.forEach((r,i)=>{
   const row=el(list,'div',null,'goalreq')
   el(row,'span',goalLabel(r,nm))
   const b=button(row,'Usuń',()=>{
     const cards=s.goal.cards.filter((_,k)=>k!==i)
     if(!cards.length&&!s.goal.monsters)return toast('Cel musi mieć co najmniej jedno wymaganie.')
     s.goal={cards,monsters:s.goal.monsters};goalChanged()
   },'plain')
   b.setAttribute('aria-label','Usuń z celu • '+goalLabel(r,nm))
 })
 if(!s.goal.cards.length)el(list,'p','Bez wymaganych kart: liczy się tylko warunek liczby potworów.','muted')
 const add=el(c,'div',null,'goaladd')
 el(add,'label','Dodaj kartę z talii').htmlFor='goal-name'
 const input=el(add,'input')
 Object.assign(input,{id:'goal-name',type:'search',autocomplete:'off',spellcheck:false,placeholder:'Nazwa karty, np. fragment nazwy'})
 input.setAttribute('list','goal-names')
 const options=el(add,'datalist')
 options.id='goal-names'
 for(const id of new Set([...deck.deck.main,...deck.deck.extra]))el(options,'option').value=nm(id)
 const zone=select(add,GOAL_ZONES.map(z=>[z,'Strefa • '+goalZoneName(z)]),'Strefa wymaganej karty')
 const face=select(add,[['up','Odkryta'],['down','Zakryta'],['any','Odkryta lub zakryta']],'Ułożenie wymaganej karty')
 zone.onchange=()=>{face.disabled=zone.value!=='monsters'&&zone.value!=='spells'}
 const issue=el(add,'p',null,'err')
 issue.setAttribute('role','alert');issue.hidden=true
 const put=()=>{
   const hit=goalFind(input.value)
   if(hit.issue){issue.textContent=hit.issue;issue.hidden=false;input.focus();return}
   try{s.goal=goalNormalize({cards:[...s.goal.cards,{id:hit.id,zone:zone.value,face:face.disabled?'any':face.value,count:1}],monsters:s.goal.monsters})}
   catch(e){issue.textContent=e.message;issue.hidden=false;return}
   goalChanged()
 }
 input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();put()}}
 button(add,'Dodaj do celu',put)
 const many=el(c,'div',null,'goalfield')
 el(many,'label','Warunek ogólny').htmlFor='goal-monsters'
 const count=select(many,[[0,'Bez warunku liczby potworów'],...Array.from({length:GOAL_MONSTERS},(_,i)=>[i+1,'Co najmniej '+(i+1)+' odkryt'+(i===0?'y potwór':i<4?'e potwory':'ych potworów')+' na polu'])],'Co najmniej N odkrytych potworów na polu')
 count.id='goal-monsters';count.value=String(s.goal.monsters)
 count.onchange=()=>{
   if(!+count.value&&!s.goal.cards.length){count.value=String(s.goal.monsters);return toast('Cel musi mieć co najmniej jedno wymaganie.')}
   s.goal={cards:s.goal.cards,monsters:+count.value};goalChanged()
 }
 const solo=[...new Set(deck.deck.main)]
 const scope=el(c,'div',null,'goalfield')
 el(scope,'label','Zakres otwarć').htmlFor='goal-scope'
 const seen=new Set(),picks=[]
 for(const o of [...s.openings,...solo.map(id=>[id])]){
   const k=o.join()
   if(!seen.has(k)){seen.add(k);picks.push([k,'Otwarcie • '+names(o)])}
 }
 const range=select(scope,[['solo','Wszystkie otwarcia solo • '+solo.length],...picks],'Zakres otwarć')
 range.id='goal-scope';range.value=s.scope
 if(range.value!==s.scope)range.value=s.scope='solo'
 range.onchange=()=>{s.scope=range.value}
 el(scope,'label','Budżet').htmlFor='goal-budget'
 const budget=select(scope,GOAL_BUDGET_ITEMS,'Budżet szukania drogi')
 budget.id='goal-budget';budget.value=String(s.budget)
 budget.onchange=()=>{s.budget=+budget.value}
 el(c,'p','Jedna rozgrywka trwa zwykle kilkadziesiąt milisekund. Po osiągnięciu celu solver szuka jeszcze krótko krótszej drogi i przechodzi do następnego otwarcia. Zamknięcie okna przerywa szukanie.','muted')
 const bar=el(c,'div',null,'flex')
 button(bar,s.results.length?'Szukaj ponownie':'Szukaj drogi',goalRun,'primary')
 button(bar,'Zamknij',close)
 if(s.results.length||s.note)goalResults(el(c,'div',null,'goalresults'))
}
function goalRun(){
 const s=goalState,owner=deck
 s.results=[];s.note='';s.running=true
 c.replaceChildren()
 el(c,'p','Cel • '+[...s.goal.cards,...(s.goal.monsters?[{monsters:s.goal.monsters}]:[])].map(r=>goalLabel(r,nm)).join(' · '))
 const status=el(c,'p','Wczytywanie silnika i bazy kart…')
 status.setAttribute('role','status')
 const track=progressTrack(c,'Postęp szukania drogi do celu')
 button(c,'Przerwij i pokaż wyniki',()=>{
   worker?.terminate()
   s.running=false
   s.note='Przerwano • wyniki dla '+s.results.length+' z '+(s.total||'?')+' otwarć.'
   goalDraw()
 })
 const live=el(c,'p',null,'muted')
 const message={type:'goal',goal:s.goal,budget:s.budget,...(s.scope==='solo'?{scope:'solo'}:{scope:'opening',opening:s.scope.split(',').map(Number)})}
 session(ydk(owner.deck),w=>w.postMessage(message),(w,m,group)=>{
   if(m.type==='progress'){track.report(m);return}
   if(m.type==='goalResult'){
     s.total=m.total
     s.results.push({...m.result,line:m.line,cards:m.cards,saved:null})
     status.textContent='Otwarcie '+m.done+' / '+m.total
     live.textContent='Cel osiągnięty z '+s.results.filter(r=>r.reached).length+' z '+s.results.length+' sprawdzonych otwarć'
     return
   }
   if(m.type!=='goalDone')return
   group.terminate()
   s.running=false
   goalDraw()
 })
}
const goalSeconds=ms=>(ms/1000).toFixed(1).replace('.',',')+' s'
function goalResults(box){
 const s=goalState
 const rows=s.results.slice().sort((a,b)=>b.fit-a.fit||a.decisions-b.decisions)
 const hit=rows.filter(r=>r.reached).length
 const head=el(box,'h3',!s.results.length?'Brak wyników':s.results.length===1?(hit?'Cel osiągnięty':'Cel nieosiągnięty w tym budżecie'):'Cel osiągnięty z '+hit+' z '+s.results.length+' otwarć')
 head.setAttribute('role','status')
 if(s.note)el(box,'p',s.note,'muted')
 if(s.results.length)el(box,'p','Łącznie '+s.results.reduce((n,r)=>n+r.runs,0)+' rozgrywek w '+goalSeconds(s.results.reduce((n,r)=>n+r.ms,0))+'. Każda pokazana linia została odtworzona kontrolnie w silniku.','muted')
 for(const r of rows.filter(r=>r.line&&r.fit>0)){
   const card=el(box,'article',null,'rankcard goalrow'+(r.reached?' fresh':''))
   const top=el(card,'div',null,'row')
   el(top,'strong',names(r.opening))
   el(top,'span',r.reached?'cel osiągnięty':'zgodność '+percent(r.fit).replace(',0%','%')+' · '+r.met+' z '+r.total,'chip')
   if(!r.reached)el(card,'p','Brakuje: '+r.missing.map(m=>goalLabel(m,nm)).join(' · '))
   miniBoard(card,end(r.line))
   el(card,'p',r.decisions+' decyzji · '+r.runs+' z '+r.limit+' rozgrywek · '+goalSeconds(r.ms),'muted')
   for(const msg of r.issues)el(card,'p',msg,'err')
   const bar=el(card,'div',null,'flex')
   button(bar,'Odtwórz',()=>{
     const l=r.saved||r.line
     for(const [id,x] of Object.entries(r.cards||{}))if(!deck.cards[id])deck.cards[id]=x
     close();tab='Odtwarzacz';openLine(l)
     if(!r.saved)toast('Linia niezapisana. Wyniki czekają pod „Szukaj drogi do tego pola” w zakładce Endboardy.')
   },'primary')
   const save=button(bar,r.saved?'Zapisano w bibliotece ✓':'Zapisz linię w bibliotece',()=>{
     r.saved=ownStore(r.line,r.cards)
     s.deck=deck
     save.textContent='Zapisano w bibliotece ✓';save.disabled=true
     draw()
   })
   save.disabled=!!r.saved
 }
 const none=rows.filter(r=>!r.line||!r.fit)
 if(none.length){
   const p=el(box,'details',null,'goalnone')
   el(p,'summary','Bez żadnego wymagania celu • '+none.length+' otwarć')
   el(p,'p',none.map(r=>names(r.opening)).join(' · '),'muted')
   const why=none[0].missing.map(m=>goalLabel(m,nm)).join(' · ')
   if(why)el(p,'p','Brakuje: '+why,'muted')
 }
 if(s.results.length&&!hit)el(box,'p','Żadne sprawdzone otwarcie nie doszło do pełnego celu w tym budżecie. Większy budżet sprawdza więcej rozwidleń; otwarcie z jednej karty może też po prostu nie wystarczać na to pole.')
}
