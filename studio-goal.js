// „Szukaj drogi do tego pola”: okno przy endboardzie. Cel to karty wskazanego pola (do edycji), solver szuka do niego
// drogi z jednego otwarcia, z otwarć solo albo z par: par ze wskazanymi kartami, par „druga karta do najlepszych solo”
// albo wszystkich. Dane celu i listy par: goal-data.js; liczenie: zadanie `goal` w workerze, po jednym otwarciu na
// wątek. Stan zostaje do zmiany talii lub pola, a ostatni cel i wyniki talii są pamiętane w przeglądarce.
let goalState=null,goalDb=null
const GOAL_BUDGET_ITEMS=[[2,'Szybki • 16 rozgrywek na otwarcie'],[6,'Standard • 48 rozgrywek na otwarcie'],[12,'Dokładny • 96 rozgrywek na otwarcie'],[24,'Rozszerzony • 192 rozgrywki na otwarcie'],[48,'Długi • 384 rozgrywki na otwarcie'],[96,'Bardzo długi • 768 rozgrywek na otwarcie']]
// Ile wyników zachowuje linię w pamięci przeglądarki, ile kart wyników pokazujemy naraz i od ilu otwarć oraz od
// jakiego szacowanego czasu ostrzegamy przed startem (wszystkie pary ostrzegają zawsze).
const GOAL_KEEP=150,GOAL_PAGE=30,GOAL_MANY=100,GOAL_LONG=120000
const goalThreadLimit=()=>Math.min(8,navigator.hardwareConcurrency||2)
const goalPlural=(n,one,few,many)=>n===1?one:n%10>=2&&n%10<=4&&(n%100<12||n%100>14)?few:many
const goalCount=n=>n+' '+goalPlural(n,'otwarcie','otwarcia','otwarć')
const goalPairCount=n=>n+' '+goalPlural(n,'para','pary','par')
const goalInCount=n=>n+' '+(n===1?'otwarciu':'otwarciach')
const goalAllLabels=goal=>[...goal.cards,...(goal.monsters?[{monsters:goal.monsters}]:[]),...(goal.conds??[]).map(c=>({cond:c}))].map(r=>goalLabel(r,nm)).join(' · ')
const goalLook=id=>deck.cards[id]
// Cel musi mieć co najmniej jedno wymaganie: karty, liczbę potworów albo warunek strzałek.
const goalEmpty=g=>!g.cards.length&&!g.monsters&&!g.conds?.length
// Pamięć ostatniego celu talii: osobna baza, żeby nie zmieniać zapisu biblioteki talii.
function goalStore(){
 return goalDb??=new Promise(done=>{
   try{
     const q=indexedDB.open('tcg-explorer-goal',1)
     q.onupgradeneeded=()=>q.result.createObjectStore('goals',{keyPath:'deck'})
     q.onsuccess=()=>done(q.result)
     q.onerror=()=>done(null)
   }catch{done(null)}
 })
}
// Zapis: cel, ustawienia i wyniki. Linie zostają przy najlepszych wynikach; zapisana w bibliotece linia wraca po kluczu.
function goalKeep(){
 const s=goalState
 if(!s||!s.deck?.id)return
 const best=new Set(s.results.filter(r=>r.line&&r.fit>0).sort((a,b)=>b.fit-a.fit||a.decisions-b.decisions).slice(0,GOAL_KEEP))
 const record={deck:s.deck.id,key:s.key,goal:s.goal,scope:s.scope,budget:s.budget,cards:s.cards,top:s.top,threads:s.threads,seed:s.seed,note:s.note,total:s.total,solo:s.solo,only:s.only,
   results:s.results.map(x=>{
     const {saved,line,cards,...r}=x,keep=best.has(x)||!!saved
     return {...r,line:keep?line:null,cards:keep?cards:{},savedKey:saved?.key??null}
   })}
 goalStore().then(db=>{
   if(!db)return
   try{db.transaction('goals','readwrite').objectStore('goals').put(record)}catch{}
 })
}
function goalLoad(id){
 return goalStore().then(db=>new Promise(done=>{
   if(!db)return done(null)
   try{
     const q=db.transaction('goals').objectStore('goals').get(id)
     q.onsuccess=()=>done(q.result||null)
     q.onerror=()=>done(null)
   }catch{done(null)}
 }))
}
function goalRestore(s,m){
 try{
   const goal=goalNormalize(m.goal)
   Object.assign(s,{key:m.key,goal,scope:m.scope||'solo',budget:m.budget||6,cards:Array.isArray(m.cards)?m.cards:[],top:m.top||8,threads:m.threads||s.threads,seed:m.seed||'',
     note:m.note||'',total:m.total||0,solo:Array.isArray(m.solo)?m.solo:[],only:!!m.only,memo:null,
     results:(m.results||[]).map(({savedKey,...r})=>({...r,saved:savedKey&&deck.lines.find(l=>l.key===savedKey)||null}))})
 }catch{s.memo=null}
}
function goalOpen(g){
 if(!goalState||goalState.deck!==deck||goalState.key!==g.key){
   const limit=goalThreadLimit()
   const fresh=goalState={deck,key:g.key,goal:goalFromBoard(g.frame,goalLook),scope:'solo',budget:6,cards:[],top:8,threads:Math.min(4,Math.max(1,limit-1)),seed:'',results:[],solo:[],total:0,note:'',only:false,shown:GOAL_PAGE,
     openings:g.openings.slice(0,12).map(o=>o.opening),memo:null,touched:false}
   goalLoad(deck.id).then(m=>{
     if(!m||goalState!==fresh||fresh.touched||fresh.running||deck!==fresh.deck)return
     if(m.key===fresh.key)goalRestore(fresh,m)
     else fresh.memo=m
     if($('modal').open&&$('modal-title').textContent===GOAL_TITLE)goalDraw()
   })
 }
 const s=goalState
 if(s.running){
   // Okno zamknięte w trakcie szukania: worker już nie liczy, a wyniki przyjęte do tej chwili zostają.
   s.batch?.stop()
   s.running=false
   s.note='Przerwano • wyniki dla '+s.results.length+' z '+(s.total||'?')+' otwarć.'
   goalKeep()
 }
 goalDraw()
}
const GOAL_TITLE='Droga do wskazanego pola'
function goalChanged(){const s=goalState;s.results=[];s.solo=[];s.total=0;s.note='';s.touched=true;s.shown=GOAL_PAGE;goalDraw()}
// Karta talii po nazwie: dokładna nazwa albo jedyna pasująca część nazwy.
function goalFind(text){
 const q=text.trim().toLowerCase(),ids=[...new Set([...deck.deck.main,...deck.deck.extra])]
 if(!q)return {issue:'Wpisz nazwę karty z talii.'}
 const exact=ids.filter(id=>nm(id).toLowerCase()===q),part=exact.length?exact:ids.filter(id=>nm(id).toLowerCase().includes(q))
 if(!part.length)return {issue:'W talii nie ma karty o takiej nazwie.'}
 if(part.length>1)return {issue:'Pasuje kilka kart • '+part.slice(0,4).map(nm).join(' · ')+(part.length>4?' · …':'')+'. Wpisz dokładniejszą nazwę.'}
 return {id:part[0]}
}
// Otwarcia zakresu w kolejności liczenia. `first`: zakres „najlepsze solo” bez wyników solo zaczyna od otwarć solo,
// a pary dochodzą po nich (goalRun). Błąd zakresu jako issue.
function goalJobs(s){
 const main=deck.deck.main,solo=[...new Set(main)].map(id=>[id])
 try{
   if(s.scope==='solo')return {jobs:solo}
   if(s.scope==='with')return {jobs:goalPairs(main,{mode:'with',cards:s.cards,solo:s.solo}),pairs:true}
   if(s.scope==='all')return {jobs:goalPairs(main,{mode:'all',solo:s.solo}),pairs:true}
   if(s.scope==='top'){
     if(!s.solo.length)return {jobs:solo,first:true,pairs:true}
     const jobs=goalPairs(main,{mode:'top',solo:s.solo,top:s.top})
     return jobs.length?{jobs,pairs:true}:{jobs,pairs:true,issue:'W poprzednim przebiegu żadne otwarcie solo nie spełniło ani części celu, więc nie ma do czego dobierać drugiej karty. Wskaż karty sam albo wybierz wszystkie pary.'}
   }
   return {jobs:[s.scope.split(',').map(Number)]}
 }catch(e){return {jobs:[],pairs:true,issue:e.message}}
}
// Szacunek czasu jednego otwarcia: średnia z wyników tego budżetu, a bez nich orientacyjnie z budżetu.
function goalPace(s,pairs){
 const known=s.results.filter(r=>r.limit===s.budget*8&&(!pairs||r.opening.length===2))
 const any=known.length?known:s.results.filter(r=>r.limit===s.budget*8)
 if(any.length)return {ms:any.reduce((n,r)=>n+r.ms,0)/any.length*(pairs&&!known.length?1.5:1),measured:true}
 return {ms:s.budget*(pairs?300:120),measured:false}
}
function goalDraw(){
 const s=goalState
 modal(GOAL_TITLE)
 el(c,'p','Solver zwykle ocenia pole „tu i teraz” i gra dalej, np. zużywa potwora na materiał. Tutaj wskazujesz pole, z którym chcesz skończyć, a metoda 1.3 szuka linii, która do niego prowadzi. Dodatkowe karty na polu są dozwolone.')
 if(s.memo){
   const box=el(c,'div',null,'goalmemo')
   el(box,'p','Zapamiętany ostatni cel tej talii • '+(()=>{try{return goalAllLabels(goalNormalize(s.memo.goal))}catch{return '—'}})()+' • '+goalCount((s.memo.results||[]).length)+' z wynikiem')
   button(box,'Przywróć ostatni cel i wyniki',()=>{goalRestore(s,s.memo);s.shown=GOAL_PAGE;goalDraw()})
 }
 const size=s.goal.cards.length+(s.goal.monsters?1:0)+(s.goal.conds?.length||0)
 el(c,'h3','Cel • '+size+' '+goalPlural(size,'wymaganie','wymagania','wymagań'))
 const list=el(c,'div',null,'goallist')
 s.goal.cards.forEach((r,i)=>{
   const row=el(list,'div',null,'goalreq')
   el(row,'span',goalLabel(r,nm))
   const b=button(row,'Usuń',()=>{
     const next={...s.goal,cards:s.goal.cards.filter((_,k)=>k!==i)}
     if(goalEmpty(next))return toast('Cel musi mieć co najmniej jedno wymaganie.')
     s.goal=next;goalChanged()
   },'plain')
   b.setAttribute('aria-label','Usuń z celu • '+goalLabel(r,nm))
 })
 for(const c of s.goal.conds??[]){
   const row=el(list,'div',null,'goalreq')
   el(row,'span',goalLabel({cond:c},nm))
   const b=button(row,'Usuń',()=>{
     const next={...s.goal,conds:s.goal.conds.filter(x=>x!==c)}
     if(goalEmpty(next))return toast('Cel musi mieć co najmniej jedno wymaganie.')
     s.goal=goalNormalize(next);goalChanged()
   },'plain')
   b.setAttribute('aria-label','Usuń z celu • '+goalLabel({cond:c},nm))
 }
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
   try{s.goal=goalNormalize({...s.goal,cards:[...s.goal.cards,{id:hit.id,zone:zone.value,face:face.disabled?'any':face.value,count:1}]})}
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
   if(goalEmpty({...s.goal,monsters:+count.value})){count.value=String(s.goal.monsters);return toast('Cel musi mieć co najmniej jedno wymaganie.')}
   s.goal={...s.goal,monsters:+count.value};goalChanged()
 }
 // Warunek strzałek kart Link z efektami zależnymi od liczby wskazywanych potworów (np. Mediclius: ● 3).
 for(const id of [...new Set([...deck.deck.extra,...deck.deck.main])].filter(id=>effectPointsCard(goalLook(id)))){
   const box=el(c,'div',null,'goalfield')
   const most=Math.max(1,Math.min(GOAL_POINTS,goalLook(id).level||3))
   el(box,'label','Warunek • '+nm(id)).htmlFor='goal-points-'+id
   const have=s.goal.conds?.find(x=>x.id===id)?.n??0
   const pick=select(box,[[0,'Bez warunku strzałek'],...Array.from({length:most},(_,i)=>[i+1,'Wskazuje co najmniej '+(i+1)+' '+(i===0?'potwora':i<4?'potwory':'potworów')])],'Warunek strzałek • '+nm(id))
   pick.id='goal-points-'+id;pick.value=String(have)
   pick.onchange=()=>{
     const next={...s.goal,conds:[...(s.goal.conds??[]).filter(x=>x.id!==id),...(+pick.value?[{id,kind:'points',n:+pick.value}]:[])]}
     if(goalEmpty(next)){pick.value=String(have);return toast('Cel musi mieć co najmniej jedno wymaganie.')}
     s.goal=goalNormalize(next);goalChanged()
   }
   el(box,'p','Karta liczy się tylko, gdy wskazuje tyle potworów (strefy pod strzałkami Link). Szukanie nagradza też częściowe spełnienie.','muted')
 }
 const main=deck.deck.main,solo=[...new Set(main)]
 const scope=el(c,'div',null,'goalfield')
 el(scope,'label','Zakres otwarć').htmlFor='goal-scope'
 const seen=new Set(),picks=[]
 for(const o of [...s.openings,...solo.map(id=>[id])]){
   const k=o.join()
   if(!seen.has(k)){seen.add(k);picks.push([k,'Otwarcie • '+names(o)])}
 }
 const all=goalPairs(main).length
 const range=select(scope,[['solo','Wszystkie otwarcia solo • '+solo.length],['with','Pary ze wskazanymi kartami'],['top','Pary • druga karta do najlepszych solo'],['all','Wszystkie pary • '+all],...picks],'Zakres otwarć')
 range.id='goal-scope';range.value=s.scope
 if(range.value!==s.scope)range.value=s.scope='solo'
 // Pary ze wskazanymi kartami: lista kart Main Decku do zaznaczenia.
 const withBox=el(scope,'fieldset',null,'goalcards')
 el(withBox,'legend','Karty, które mają być w parze')
 s.cards=s.cards.filter(id=>solo.includes(id))
 for(const id of solo){
   const row=el(withBox,'label',null,'check')
   const box=el(row,'input');box.type='checkbox';box.checked=s.cards.includes(id)
   row.append(' '+nm(id)+(main.indexOf(id)!==main.lastIndexOf(id)?' ×'+main.filter(x=>x===id).length:''))
   box.onchange=()=>{s.cards=solo.filter(x=>x===id?box.checked:s.cards.includes(x));refresh()}
 }
 // Druga karta do najlepszych solo: ile najlepszych otwarć solo z poprzedniego przebiegu.
 const topBox=el(scope,'div',null,'goalfield')
 el(topBox,'label','Ile najlepszych otwarć solo').htmlFor='goal-top'
 const top=select(topBox,[[3,'3 najlepsze solo'],[5,'5 najlepszych solo'],[8,'8 najlepszych solo'],[10,'10 najlepszych solo'],[15,'15 najlepszych solo']],'Ile najlepszych otwarć solo')
 top.id='goal-top';top.value=String(s.top)
 top.onchange=()=>{s.top=+top.value;refresh()}
 const topNote=el(topBox,'p',null,'muted')
 el(scope,'label','Budżet').htmlFor='goal-budget'
 const budget=select(scope,GOAL_BUDGET_ITEMS,'Budżet szukania drogi')
 budget.id='goal-budget';budget.value=String(s.budget)
 budget.onchange=()=>{s.budget=+budget.value;refresh()}
 el(scope,'label','Wątki obliczeniowe').htmlFor='goal-threads'
 const limit=goalThreadLimit(),auto=Math.min(4,Math.max(1,limit-1))
 const threads=select(scope,Array.from({length:limit},(_,i)=>[i+1,String(i+1)+(i+1===auto?' • zalecane':'')]),'Liczba wątków')
 threads.id='goal-threads';threads.value=String(Math.min(limit,s.threads))
 s.threads=+threads.value
 threads.onchange=()=>{s.threads=+threads.value;refresh()}
 // Linia-ziarno: znana linia z biblioteki jako pierwsza rozgrywka w otwarciach, które zawierają jej rękę.
 const seeds=deck.lines.filter(l=>Array.isArray(l.picks)&&l.picks.length).sort((a,b)=>(isOwn(b)?1:0)-(isOwn(a)?1:0)).slice(0,300)
 el(scope,'label','Linia-ziarno z biblioteki').htmlFor='goal-seed'
 const seed=select(scope,[['','Bez linii-ziarna'],...seeds.map(l=>[l.key,(isOwn(l)?'Własna':'Solver')+' • '+names(l.opening)+' → '+(l.title||goal(l)).slice(0,60)+' • '+mainLine(l).picks.length+' dec.'])],'Linia-ziarno z biblioteki')
 seed.id='goal-seed';seed.value=s.seed
 if(seed.value!==s.seed)seed.value=s.seed=''
 seed.onchange=()=>{s.seed=seed.value;refresh()}
 const seedNote=el(scope,'p',null,'muted')
 const plan=el(c,'p',null,'goalplan')
 plan.setAttribute('role','status')
 const warn=el(c,'p',null,'goalwarn')
 warn.setAttribute('role','alert')
 el(c,'p','Jedna rozgrywka trwa zwykle kilkadziesiąt milisekund. Po osiągnięciu celu solver szuka jeszcze krótko krótszej drogi i przechodzi do następnego otwarcia. Pary idą od najbardziej obiecujących: od kart, które solo były najbliżej celu. Zamknięcie okna przerywa szukanie, a wyniki policzone do tej chwili zostają.','muted')
 const bar=el(c,'div',null,'flex')
 const go=button(bar,'Szukaj drogi',goalRun,'primary')
 button(bar,'Zamknij',close)
 function refresh(){
   withBox.hidden=s.scope!=='with'
   topBox.hidden=s.scope!=='top'
   const j=goalJobs(s),best=goalBestSolo(s.solo,s.top)
   topNote.textContent=!s.solo.length?'Brak wyników solo dla tego celu: najpierw policzymy '+goalCount(solo.length)+' solo, potem pary z najlepszymi.'
     :best.length?'Najlepsze solo z poprzedniego przebiegu • '+best.map(x=>nm(x.id)+' '+percent(x.near).replace(',0%','%')).join(' · '):''
   const line=s.seed&&deck.lines.find(l=>l.key===s.seed)
   const fits=line?j.jobs.filter(o=>{const left=o.slice();return line.opening.every(id=>{const i=left.indexOf(id);if(i<0)return false;left.splice(i,1);return true})}).length:0
   seedNote.textContent=line?'Linia zaczyna szukanie w '+goalInCount(fits)+' tego zakresu (otwarcia zawierające '+names(line.opening)+'); w parze jej kroki są prowadzone, dopóki pasują.':'Linia solvera albo własna jako punkt wyjścia: solver zaczyna od niej i szuka odgałęzień.'
   const n=j.jobs.length,pace=goalPace(s,j.pairs&&!j.first),ms=n*pace.ms/Math.min(s.threads,Math.max(1,n))
   const what=j.first?goalCount(n)+' solo, potem pary z '+s.top+' najlepszymi':j.pairs?goalPairCount(n):goalCount(n)
   plan.textContent=j.issue?'':'Do sprawdzenia • '+what+' · '+n*s.budget*8+' rozgrywek najwyżej · szacunkowo '+etaText(ms)+' przy '+s.threads+' '+goalPlural(s.threads,'wątku','wątkach','wątkach')+(pace.measured?' (z pomiaru poprzedniego przebiegu)':' (orientacyjnie, pierwszy przebieg)')
   warn.textContent=j.issue||(n>1&&(s.scope==='all'||n>=GOAL_MANY&&ms>=GOAL_LONG)?'Uwaga • '+what+', szacunkowo '+etaText(ms)+' przy '+s.threads+' '+goalPlural(s.threads,'wątku','wątkach','wątkach')+'. Wyniki pojawiają się na bieżąco i można przerwać w dowolnej chwili bez ich utraty. Krócej: pary ze wskazanymi kartami albo druga karta do najlepszych solo.':'')
   warn.hidden=!warn.textContent
   go.disabled=!!j.issue||!n
   go.textContent=(s.results.length?'Szukaj ponownie':'Szukaj drogi')+(n>1?' • '+(j.pairs&&!j.first?goalPairCount(n):goalCount(n)):'')
 }
 range.onchange=()=>{s.scope=range.value;refresh()}
 refresh()
 if(s.results.length||s.note)goalResults(el(c,'div',null,'goalresults'))
}
function goalRun(){
 const s=goalState,owner=deck,main=owner.deck.main
 const first=goalJobs(s)
 if(first.issue||!first.jobs.length)return toast(first.issue||'Brak otwarć w tym zakresie.')
 const seedOf=s.seed&&owner.lines.find(l=>l.key===s.seed)
 const seedLine=seedOf?{opening:seedOf.opening,picks:mainLine(seedOf).picks}:null
 const batch=goalBatch(first.jobs)
 let later=!!first.first,started=false,track
 s.results=batch.results;s.batch=batch;s.note='';s.running=true;s.touched=true;s.total=batch.total;s.shown=GOAL_PAGE
 if(later)s.solo=[]
 c.replaceChildren()
 el(c,'p','Cel • '+goalAllLabels(s.goal))
 const status=el(c,'p','Wczytywanie silnika i bazy kart…')
 status.setAttribute('role','status')
 const holder=el(c,'div')
 const plan=()=>{
   holder.replaceChildren()
   // Po przebiegu solo zostają same pary; pasek liczy tylko otwarcia jeszcze niepoliczone.
   const done=batch.results.length,left=batch.total-done
   const solo=done?0:first.jobs.filter(o=>o.length===1).length
   track=progressTrack(holder,later?'Postęp szukania: otwarcia solo':'Postęp szukania drogi do celu',{total:left,threads:s.threads,units:etaOpenings(solo,left)})
 }
 plan()
 const stop=note=>{
   batch.stop()
   worker?.terminate()
   s.running=false
   s.note=note
   goalKeep()
   goalDraw()
 }
 button(c,'Przerwij i pokaż wyniki',()=>stop('Przerwano • wyniki dla '+s.results.length+' z '+s.total+' otwarć.'))
 const live=el(c,'p',null,'muted')
 const found=el(c,'ol',null,'goallive')
 found.setAttribute('aria-label','Otwarcia, z których cel jest osiągnięty')
 const idle=new Set()
 const give=w=>{
   const j=batch.take()
   if(!j){idle.add(w);return}
   idle.delete(w)
   track.assign(j.index,j.opening.length===1?'solo':'pair')
   w.postMessage({type:'goal',scope:'opening',opening:j.opening,goal:s.goal,budget:s.budget,job:j.index,...(seedLine?{seedLine}:{})})
 }
 session(ydk(owner.deck),(w,m,spawn)=>{
   if(!started){
     started=true
     status.textContent=later?'Najpierw otwarcia solo, potem pary z najlepszymi.':'Szukanie…'
     for(let i=1;i<Math.min(s.threads,batch.total)&&worker;i++)spawn()
   }
   give(w)
 },(w,m,group)=>{
   if(m.type==='goalResult'){
     const r={...m.result,line:m.line,cards:m.cards,saved:null}
     if(!batch.put(m.job,r))return
     track.done(m.job)
     if(r.opening.length===1){
       s.solo=s.solo.filter(x=>x.opening[0]!==r.opening[0])
       s.solo.push({opening:r.opening,met:r.met,total:r.total,missing:r.missing})
     }
     const hit=s.results.filter(x=>x.reached).length
     status.textContent=(later?'Otwarcia solo • ':'Otwarcie ')+s.results.length+' / '+batch.total
     live.textContent='Cel osiągnięty z '+hit+' z '+s.results.length+' sprawdzonych otwarć'
     if(r.reached)el(found,'li',names(r.opening)+' • '+r.decisions+' decyzji')
     return
   }
   if(m.type!=='goalDone')return
   if(later&&batch.finished){
     // Solo policzone: dokładamy pary z najlepszymi i rozdajemy je wszystkim czekającym wątkom.
     later=false
     const pairs=goalPairs(main,{mode:'top',solo:s.solo,top:s.top})
     if(!pairs.length){
       group.terminate()
       return stop('Żadne otwarcie solo nie spełniło ani części celu, więc pary nie były liczone.')
     }
     batch.add(pairs)
     s.total=batch.total
     plan()
     for(const x of [...idle])give(x)
   }
   give(w)
   if(!batch.finished)return
   group.terminate()
   s.running=false
   goalKeep()
   goalDraw()
 })
}
const goalSeconds=ms=>ms>=60000?etaElapsed(ms):(ms/1000).toFixed(1).replace('.',',')+' s'
function goalResults(box){
 const s=goalState
 const rows=s.results.slice().sort((a,b)=>b.fit-a.fit||goalNear(b)-goalNear(a)||a.decisions-b.decisions)
 const sum=goalSummary(s.results),hit=sum.reached
 const pairs=s.results.length&&s.results.every(r=>r.opening.length===2)
 const head=el(box,'h3',!s.results.length?'Brak wyników':s.results.length===1?(hit?'Cel osiągnięty':'Cel nieosiągnięty w tym budżecie'):'Cel osiągnięty z '+hit+' z '+(pairs?goalPairCount(s.results.length):goalCount(s.results.length)))
 head.setAttribute('role','status')
 if(s.note)el(box,'p',s.note,'muted')
 if(s.results.length>1){
   if(sum.cards.length)el(box,'p','Najczęściej potrzebne karty • '+sum.cards.slice(0,6).map(x=>nm(x.id)+' ×'+x.count).join(' · '))
   if(sum.missing.length)el(box,'p','Najczęstsze braki • '+sum.missing.slice(0,4).map(x=>goalLabel(x.req,nm)+' ×'+x.count).join(' · '))
 }
 if(s.results.length)el(box,'p','Łącznie '+s.results.reduce((n,r)=>n+r.runs,0)+' rozgrywek, '+goalSeconds(s.results.reduce((n,r)=>n+r.ms,0))+' pracy wątków. Każda pokazana linia została odtworzona kontrolnie w silniku.','muted')
 if(s.results.length>1){
   const row=el(box,'label',null,'check')
   const only=el(row,'input');only.type='checkbox';only.checked=s.only
   row.append(' Tylko otwarcia, z których cel jest osiągnięty')
   only.onchange=()=>{s.only=only.checked;s.shown=GOAL_PAGE;box.replaceChildren();goalResults(box)}
 }
 const shown=rows.filter(r=>r.fit>0&&(!s.only||r.reached))
 for(const r of shown.slice(0,s.shown)){
   const card=el(box,'article',null,'rankcard goalrow'+(r.reached?' fresh':''))
   const top=el(card,'div',null,'row')
   el(top,'strong',names(r.opening))
   el(top,'span',r.reached?'cel osiągnięty':'zgodność '+percent(r.fit).replace(',0%','%')+' · '+r.met+' z '+r.total,'chip')
   if(!r.reached)el(card,'p','Brakuje: '+r.missing.map(m=>goalLabel(m,nm)).join(' · '))
   if(r.line)miniBoard(card,end(r.line))
   el(card,'p',r.decisions+' decyzji · '+r.runs+' z '+r.limit+' rozgrywek · '+goalSeconds(r.ms)+(r.seeded?' · start z linii-ziarna':''),'muted')
   for(const msg of r.issues)el(card,'p',msg,'err')
   if(!r.line){el(card,'p','Linia tego wyniku nie została zapamiętana. Uruchom szukanie ponownie, żeby ją odtworzyć.','muted');continue}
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
     goalKeep()
     draw()
   })
   save.disabled=!!r.saved
 }
 if(shown.length>s.shown)button(box,'Pokaż więcej · '+(shown.length-s.shown),()=>{s.shown+=GOAL_PAGE;box.replaceChildren();goalResults(box)})
 if(s.only&&!shown.length&&s.results.length)el(box,'p','Żadne sprawdzone otwarcie nie osiągnęło celu. Odznacz filtr, żeby zobaczyć otwarcia najbliżej celu.','muted')
 const none=rows.filter(r=>!r.fit)
 if(none.length&&!s.only){
   const p=el(box,'details',null,'goalnone')
   el(p,'summary','Bez żadnego wymagania celu • '+goalCount(none.length))
   el(p,'p',none.map(r=>names(r.opening)).join(' · '),'muted')
   const why=none[0].missing.map(m=>goalLabel(m,nm)).join(' · ')
   if(why)el(p,'p','Brakuje: '+why,'muted')
 }
 if(s.results.length&&!hit)el(box,'p','Żadne sprawdzone otwarcie nie doszło do pełnego celu w tym budżecie. Większy budżet sprawdza więcej rozwidleń; jedna karta często nie wystarcza na całe pole, wtedy pomaga zakres par.')
}
