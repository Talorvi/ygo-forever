let jobPoll
async function desktopAPI(action,args={}){
 const response=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json','X-TCG':window.tcgToken},body:JSON.stringify({action,...args})})
 const data=await response.json()
 if(data.error)throw Error(data.error)
 return data
}
// Panel „Dostęp z telefonu”: tylko w oknie na tym komputerze i tylko w trybie --lan. Kod ukryty, dopóki użytkownik go nie odsłoni.
async function phonePanel(box){
 let info,shown=false
 try{info=await desktopAPI('lan')}catch{box.remove();return}
 if(!info.enabled){box.remove();return}
 const draw=()=>{
   box.replaceChildren()
   el(box,'div','SIEĆ LOKALNA · BEZ HTTPS','tag')
   el(box,'h2','Dostęp z telefonu')
   if(!info.url){el(box,'p','Brak adresu w sieci prywatnej. Połącz komputer z siecią Wi-Fi lub Ethernet i uruchom aplikację ponownie.','err');return}
   el(box,'p','Otwórz na telefonie w tej samej sieci adres poniżej. Kod działa raz i wygasa po 30 minutach. Sparowane urządzenie ma dostęp przez 24 godziny. Używaj tylko w zaufanej sieci.')
   const active=info.state==='active'
   const row=el(box,'p',null,'phonecode')
   el(row,'span','Adres • ')
   if(active&&shown){const a=el(row,'a',info.pair);a.href=info.pair;a.target='_blank';a.rel='noreferrer'}
   else el(row,'strong',info.url+'/?pair=••••••••')
   const code=el(box,'p',null,'phonecode')
   el(code,'span','Kod • ')
   el(code,'strong',active?(shown?info.code:'••••••••'):({used:'wykorzystany',expired:'wygasł',blocked:'zablokowany po błędnych próbach'})[info.state])
   if(active)el(code,'span',' · ważny do '+new Date(info.until).toLocaleTimeString('pl-PL',{hour:'2-digit',minute:'2-digit'}),'muted')
   const bar=el(box,'div',null,'flex')
   if(active)button(bar,shown?'Ukryj kod':'Pokaż kod',()=>{shown=!shown;draw()},'primary')
   button(bar,'Nowy kod',()=>act('lan-renew',true),active?'':'primary')
   button(bar,'Odśwież',()=>act('lan'),'plain')
   if(info.addresses.length>1)el(box,'p','Inne adresy tego komputera • '+info.addresses.slice(1).join(', '),'muted')
   // Sparowane urządzenia: sesja 24 h od sparowania, przetrwa restart aplikacji.
   const paired=info.paired||[]
   el(box,'h3','Sparowane urządzenia ('+paired.length+')','phonehead')
   if(!paired.length){el(box,'p','Brak. Po sparowaniu urządzenie ma dostęp przez 24 godziny, także po ponownym uruchomieniu aplikacji.','muted');return}
   const list=el(box,'ul',null,'phonelist')
   const when=t=>new Date(t).toLocaleString('pl-PL',{day:'numeric',month:'2-digit',hour:'2-digit',minute:'2-digit'})
   for(const d of paired){
     const li=el(list,'li')
     const text=el(li,'div')
     el(text,'strong',d.device)
     el(text,'span',(d.ip?' · '+d.ip:'')+' · wygasa '+when(d.expires),'muted')
     button(li,'Odłącz',()=>{if(confirm('Odłączyć urządzenie „'+d.device+'”? Będzie potrzebować nowego kodu.'))act('lan-revoke',false,{id:d.id})},'plain').setAttribute('aria-label','Odłącz '+d.device)
   }
   button(el(box,'div',null,'flex'),'Odłącz wszystkie',()=>{if(confirm('Odłączyć wszystkie sparowane urządzenia? Każde będzie potrzebować nowego kodu.'))act('lan-revoke')},'plain')
 }
 async function act(action,show,args){
   try{info=await desktopAPI(action,args);if(show)shown=true;draw()}catch(e){toast('Dostęp z telefonu • '+e.message)}
 }
 draw()
}
// Druga linia karty: to, czego nie pokazuje sam pasek postępu.
function jobStats(job){
 const opt=job.kind==='opt'
 return (opt?(job.count>=job.train?'Etap kontrolny':'Wybór wariantu'):'Linie '+job.lines)+(job.active?' · wątki '+job.active:'')+' · ostrzeżenia '+job.warnings
}
async function desktopHome(){
 clearTimeout(jobPoll)
 const top=el(v,'section',null,'box inspect')
 const hardware=el(top,'div','Ładowanie kolejki…','tag')
 el(top,'h2','Analizy w tle')
 el(top,'p','Zamknięcie okna aplikacji nie zatrzymuje obliczeń. Pozostaw uruchomiony proces w konsoli. Każda zakończona próba trafia do bazy na dysku.')
 const bar=el(top,'div',null,'flex')
 if(window.tcgLocal)phonePanel(el(v,'section',null,'box inspect phone'))
 const root=el(v,'section',null,'box inspect')
 const foot=el(v,'p','','muted')
 let lock=false,shape=null
 const states=new Map()
 const cards=new Map()
 const problem=e=>{if(top.isConnected)toast('Kolejka • '+e.message)}
 async function refresh(){
   if(!top.isConnected||lock)return
   clearTimeout(jobPoll)
   lock=true
   try{
     const {jobs,machine,data}=await desktopAPI('list')
     if(!top.isConnected)return
     hardware.textContent=machine.cpu+' CPU LOGICZNYCH · '+machine.gb+' GB RAM · LIMIT '+machine.max+' WĄTKÓW'
     if(!bar.children.length){
       button(bar,'Ranking linii',()=>jobForm('insight',machine),'primary')
       button(bar,'Przeszukaj otwarcia',()=>jobForm('scan',machine))
       button(bar,'Optymalizuj proporcje',()=>jobForm('opt',machine))
       if(window.tcgLocal)button(bar,'Zakończ proces',async()=>{
         if(!confirm('Zatrzymać obliczenia i zamknąć proces? Po ponownym uruchomieniu zadania z kolejki będą kontynuowane.'))return
         try{
           await desktopAPI('quit')
           clearTimeout(jobPoll)
           document.body.replaceChildren()
           el(document.body,'p','Zapisano kolejkę. Możesz zamknąć to okno i później uruchomić aplikację ponownie.','box')
         }catch(e){problem(e)}
       },'plain')
     }
     foot.textContent='Folder danych • '+data
     // Jeden cichy sygnał, gdy zadanie skończyło się od ostatniego odświeżenia (gra tylko, gdy karta jest w tle).
     let ended=false
     for(const job of jobs){if(job.state==='done'&&['running','queued'].includes(states.get(job.id)))ended=true;states.set(job.id,job.state)}
     if(ended)soundJobDone()
     // Dopóki lista i stany zadań się nie zmieniają, odświeżamy tylko paski.
     // Przyciski zostają na miejscu i nie gubią kliknięcia ani fokusu.
     const next=jobs.map(j=>[j.id,j.state,j.error,!!j.summary].join()).join(';')
     if(next===shape){
       for(const job of jobs){
         const card=cards.get(job.id)
         card.bar.show(job.progress)
         card.stats.textContent=jobStats(job)
       }
       return
     }
     shape=next;cards.clear()
     root.replaceChildren()
     el(root,'h2','Zadania i zapisane wyniki')
     if(!jobs.length)el(root,'p','Wybierz talię po lewej lub zaimportuj plik YDK. Dodaj zadanie przyciskiem powyżej.')
     for(const job of jobs){
       const card=el(root,'article',null,'rankcard')
       const title=el(card,'div',null,'row')
       el(title,'strong',job.title)
       el(title,'span',({running:'W TOKU',paused:'PAUZA',failed:'BŁĄD',done:'GOTOWE',queued:'OCZEKUJE'})[job.state],job.state==='failed'?'err':'tag')
       const opt=job.kind==='opt',ins=job.kind==='insight'
       const label=ins?'Ranking linii · '+({all:'solo i pary',solo:'solo'})[job.scope]+' · '+(job.traps===8?'8 handtrapów':'3 handtrapy')+' · do '+job.routes+' dodatkowych dróg'+(job.end?' · do końca tury':''):opt?'Optymalizacja · '+job.variants+' zmian · '+job.n+' rąk na listę · '+job.hold+' par kontrolnych':'Otwarcia · '+({all:'solo i pary',pairs:'pary z kontrolą solo',solo:'solo',hand:'ręka • '+(job.hand||[]).join(' + '),triples:'najlepsze trójki z '+job.top+' najlepszych par'})[job.scope]+(job.hand||job.top?' · metoda '+(job.deep?'1.3':'0.8'):'')+(job.target?' · wymagana karta na polu: '+job.target:'')+(job.burn?' · 1.3 FTK / obrażenia':'')+(job.battle?' · 1.3 OTK jako drugi · '+battleScenario(job.battle):'')+(job.rival?' · 1.3 przez turę rywala · '+rivalScenario(job.rival):'')
       el(card,'p',label+' · budżet '+job.budget+' · '+new Date(job.created).toLocaleString('pl-PL'))
       const bar=progressBar(card,'Postęp zadania '+job.title)
       bar.show(job.progress)
       cards.set(job.id,{bar,stats:el(card,'p',jobStats(job),'muted')})
       if(job.error)el(card,'p',job.error,'err')
       if(job.summary?.first){
         const first=job.summary.first,note=el(card,'div',null,'delta')
         el(note,'strong','Naucz się najpierw • '+first.opening.join(' + ')+' → '+first.field.join(' + '))
         for(const s of first.reason.slice(1,3))el(note,'p',s)
       }else if(job.summary?.triples){
         const note=el(card,'div',null,'delta')
         el(note,'strong','Najlepsze trójki • zysk względem najlepszej znanej linii z trójki')
         if(!job.summary.triples.length)el(note,'p','Brak wyników.')
         for(const t of job.summary.triples)el(note,'p',t.hand.join(' + ')+' • interakcje '+t.interactions+' • '+handGainText(t.gain,t.base,x=>x))
       }else if(job.summary)el(card,'p',job.summary.error||'Brak linii do uszeregowania.','err')
       const controls=el(card,'div',null,'flex')
       const act=async cmd=>{
         try{await desktopAPI(cmd,{id:job.id});await refresh()}catch(e){problem(e)}
       }
       if(['running','queued'].includes(job.state))button(controls,'Wstrzymaj',()=>act('pause'))
       else{
         if(job.state==='done')button(controls,ins?'Otwórz ranking':opt?'Pokaż ranking':'Otwórz linie',async()=>{
           try{
             const item=await desktopAPI('result',{id:job.id})
             if(!top.isConnected)return
             if(opt)showOptimization(item)
             else{
               // Linie rąk 3–6 kart wracają do talii, z której zlecono zadanie (gdy jest w bibliotece), inaczej jak zwykłe otwarcia.
               const home=item.data.hands&&item.data.origin&&library.get(item.data.origin)
               if(home){
                 const d=handStore(home,item.data.lines,item.data.cards)
                 chooseDeck(d);filter='Ręce 3–5';draw()
                 return
               }
               const d=library.get(item.data.id)||item.data
               saveDeck(d);chooseDeck(d)
               if(ins){tab='Nauka';learnPage='Rekomendacja';learnPick=null;draw()}
             }
           }catch(e){problem(e)}
         },'primary')
         else button(controls,'Wznów',()=>act('resume'))
         button(controls,'Usuń z kolejki',()=>{
           if(confirm('Trwale usunąć to zadanie i jego wyniki z SQLite? Kopie otwarte w bibliotece przeglądarki pozostaną dostępne.'))act('remove')
         },'plain')
       }
     }
   }catch(e){problem(e)}
   finally{lock=false;if(top.isConnected)jobPoll=setTimeout(refresh,shape?.includes(',running,')?1000:2400)}
 }
 await refresh()
}
function jobForm(kind,machine){
 const opt=kind==='opt',ins=kind==='insight'
 modal(ins?'Ranking linii':opt?'Optymalizator proporcji':'Przeszukaj otwarcia')
 el(c,'p',deck.title+' · '+deck.deck.main.length+' Main · '+deck.deck.extra.length+' Extra')
 const grid=el(c,'div',null,'labgrid')
 function menu(label,values,initial){
   const col=el(grid,'div');el(col,'label',label)
   const result=select(col,values.map(x=>Array.isArray(x)?x:[x,x]),label)
   if(initial!==undefined)result.value=String(initial)
   return result
 }
 const threads=menu('Wątki',Array.from({length:machine.max},(_,i)=>i+1),machine.suggested)
 const budget=menu('Przebiegi',opt?[2,6,12,24]:[2,6,12,24,48,96],opt?6:12)
 let config
 if(opt){
   const limit=menu('Liczba zmian',[[4,'Do 4'],[8,'Do 8'],[24,'Do 24'],[64,'Do 64'],[512,'Do 512']],8)
   const n=menu('Ręce na wariant',[10,30,60,100,300,1000],60)
   const hold=menu('Pary kontrolne',[20,100,200,500,1000,5000],200)
   const checkBudget=menu('Budżet kontrolny',[2,6,12,24],6)
   budget.onchange=()=>{if(+checkBudget.value<+budget.value)checkBudget.value=budget.value}
   const col=el(grid,'div');el(col,'label','Ziarno')
   const seed=el(col,'input');seed.type='number';seed.value='2026';seed.min=0;seed.max=4294967295;seed.required=true
   el(c,'label','Cel na polu')
   const target=select(c,[...(deck.deck.extra.length?[[0,'Odkryty potwór z Extra Decku']]:[]),...[...new Set([...deck.deck.extra,...deck.deck.main])].map(id=>[id,nm(id)])],'Cel optymalizacji')
   const state=select(c,[[0,'Odkryta'],[1,'Zakryta']],'Stan karty')
   target.onchange=()=>state.hidden=target.value==='0';target.onchange()
   el(c,'p','Każda zmiana zastępuje jedną kopię inną kartą z Main Decku. Z legalnych zmian wybieramy próbkę według ziarna. Najlepszy zmieniony wariant porównamy z oryginałem na oddzielnej serii rąk.')
   const estimate=el(c,'p','','muted')
   function cost(){estimate.textContent='Do '+((+limit.value+1)*n.value+2*hold.value)+' symulowanych rąk. Duże serie mogą trwać wiele godzin.'}
   n.onchange=hold.onchange=limit.onchange=cost;cost()
   config=()=>{
     if(!seed.checkValidity())throw Error('Podaj ziarno od 0 do 4294967295.')
     const goal=+target.value?{type:'card',id:+target.value,set:!!+state.value}:{type:'extra'}
     return {goal,checkBudget:+checkBudget.value,seed:+seed.value,n:+n.value,hold:+hold.value,limit:+limit.value}
   }
 }else if(ins){
   const scope=menu('Zakres',[['solo','Tylko solo'],['all','Solo i pary']])
   const traps=menu('Handtrapy',[[3,'Szybki • 3 karty'],[8,'Pełny • 8 kart']])
   const routes=menu('Dodatkowe drogi',[[0,'Bez porównania'],[1,'Do 1'],[2,'Do 2'],[3,'Do 3'],[4,'Do 4']],2)
   const search=menu('Budżet dróg',[[12,'12 przebiegów'],[24,'24 przebiegi'],[48,'48 przebiegów']],24)
   const defense=menu('Obrona pola',[[1,'Tak'],[0,'Nie']])
   const method=menu('Metoda',[[0,'0.8 • pole w Main Phase'],[1,'1.3 • do końca tury']])
   const own=manualBrief(deck.lines)
   config=()=>({scope:scope.value,traps:+traps.value,routes:+routes.value,search:+search.value,defense:!!+defense.value,end:!!+method.value,manual:own})
   if(own.length)el(c,'p','Do rankingu dołączymy linie wprowadzone ręcznie w tej talii • '+own.length+'. Silnik odtworzy każdą z zapisanych decyzji i sprawdzi ją tak samo jak linie znalezione przez solver.','ok')
   el(c,'p','Dla każdego otwarcia zadanie wyszukuje do pięciu pól (trzy z rankingu i do dwóch z najcięższym przywołaniem, których ranking nie pokazał), szuka innych dróg do każdego z nich i sprawdza je handtrapami, próbą Raigeki i Harpie’s Feather Duster oraz symulacją tury 3. Wynikiem jest ranking linii, choke pointy talii, poradnik i rekomendacja pierwszej linii do nauki.')
   el(c,'p','Metoda „1.3 • do końca tury” dogrywa linie przez End Phase: pole, ręka, obrona pola i tura 3 liczą się od pola po End Phase, a handtrapy (działające w Main Phase) od części Main Phase. Liczy się kilka razy dłużej niż 0.8.','muted')
   el(c,'p','Jedno otwarcie zajmuje zwykle od kilku sekund do kilku minut. Zacznij od solo i szybkiego zestawu. Pary i pełny zestaw warto zostawić na dłuższą sesję.','muted')
 }else{
   const scope=menu('Zakres',[['all','Solo i pary'],['solo','Tylko solo'],['pairs','Pary z kontrolą solo'],['hand','Ręka: wybierz 1–5 kart'],['triples','Najlepsze trójki']])
   const mode=menu('Metoda',[[0,'0.8'],[1,'0.8 + 0.7'],[2,'1.3 • pogłębianie'],[3,'1.3 • do końca tury'],[4,'1.3 • FTK / obrażenia'],[5,'1.3 • OTK jako drugi'],[6,'1.3 • przez turę rywala']])
   // Pole rywala dla „OTK jako drugi”: rywal ma turę 1 bez zagrań, gracz gra turę 2 z Battle Phase przeciw temu polu.
   const field=menu('Pole rywala (OTK jako drugi)',[['empty','Puste pole'],['one','1 potwór • 2500 ATK w ataku'],['two','2 potwory • 2500 ATK w ataku + 2000 DEF w obronie']])
   // Scenariusz dla „przez turę rywala”: po turze gracza rywal gra stały skrypt (bez efektów), gracz odpowiada w jego turze.
   const turn=menu('Tura rywala (przez turę rywala)',[['special','Ancient Rules → Special Summon 2500, Normal Summon 2000, atak'],['summon','Normal Summon 2000, atak']])
   const future=menu('Symuluj turę 3',[[1,'Tak'],[0,'Nie']])
   el(c,'label','Filtr wyników')
   const target=select(c,[[0,'Dowolny układ pola'],...[...new Set([...deck.deck.extra,...deck.deck.main])].map(id=>[id,nm(id)])],'Wymagana karta na polu')
   // Ręka 3–6 kart i „Najlepsze trójki”: tylko 0.8 albo 1.3 • pogłębianie; ziarna i punkt odniesienia z biblioteki tej talii.
   const handBox=el(c,'div')
   const hp=el(handBox,'div'),tp=el(handBox,'div')
   el(hp,'label','Ręka: wybierz 1–5 kart (6 dla ręki gracza jako drugiego)')
   const picker=handPicker(hp,deck,{min:1})
   el(tp,'label','Liczba najlepszych par')
   const top=select(tp,[[10,'10 par'],[20,'20 par'],[30,'30 par'],[50,'50 par']],'Liczba najlepszych par');top.value='20'
   const handNote=el(handBox,'p','','muted')
   const handy=()=>scope.value==='hand'||scope.value==='triples'
   let wasHandy=false
   const sync=()=>{
     // Przy przejściu na rękę domyślnie 1.3 (ziarna z biblioteki); 0.8 można wybrać ręcznie.
     if(handy()&&!wasHandy)mode.value='2'
     wasHandy=handy()
     handBox.hidden=!handy();hp.hidden=scope.value!=='hand';tp.hidden=scope.value!=='triples'
     field.parentElement.hidden=turn.parentElement.hidden=handy()
     for(const o of mode.options)o.disabled=handy()&&!['0','2'].includes(o.value)
     if(handy()&&!['0','2'].includes(mode.value))mode.value='2'
     target.disabled=handy()
     const pairs=deck.lines.filter(l=>l.opening?.length===2&&l.picks?.length).length
     handNote.textContent=scope.value==='triples'?'Dla N najlepszych par z biblioteki (wg interakcji ich pola) zadanie dokłada każdą kartę Main Decku jako trzecią i szuka linii dla trójki, z linią pary jako ziarnem. Wynik: trójki z największym zyskiem względem pary. Pary w bibliotece tej talii • '+pairs+'.':'Cała ręka jest otwarciem (wszystkie karty prawdziwe). Metoda 1.3 zaczyna od najlepszych znanych linii solo i par z tej ręki i rozszerza je o pozostałe karty. Linie wrócą do tej talii.'
   }
   scope.addEventListener('change',sync);mode.addEventListener('change',sync);sync()
   const handConfig=()=>{
     if(scope.value==='hand'){
       if(!picker.ok())throw Error('Wybierz od 1 do 6 kart ręki.')
       const hand=picker.hand()
       return {hand,library:[...handSeedLines(deck,hand),...handNearLines(deck,hand)]}
     }
     const {lines,pairs}=handPairLines(deck,+top.value)
     if(!pairs)throw Error('Biblioteka tej talii nie ma linii par: najpierw przeszukaj pary.')
     return {top:+top.value,library:lines}
   }
   config=()=>handy()?{scope:scope.value,deep:+mode.value===2,simulate:!!+future.value,origin:deck.id,...handConfig()}:({scope:scope.value,dual:+mode.value===1,deep:+mode.value>=2,end:+mode.value===3,burn:+mode.value===4,...(+mode.value===5?{battle:field.value}:{}),...(+mode.value===6?{rival:turn.value}:{}),simulate:!!+future.value,target:+target.value})
   el(c,'p','Zapisz do pięciu zweryfikowanych pól na otwarcie: trzy z rankingu i do dwóch z najcięższym przywołaniem (na przykład potwór rytualny), których ranking nie pokazał. Filtr zostawia tylko pola z wybraną kartą i uwzględnia karty zakryte. Wyniki otworzysz w odtwarzaczu i treningu. Połączenie metod przydziela osobny budżet każdej z nich. Metoda 1.3 wykonuje 8 pełnych rozgrywek na jednostkę budżetu, do 512 decyzji, i wybiera pola według interakcji. Liczy się kilka razy dłużej. Wariant „do końca tury” dogrywa każdą rozgrywkę przez End Phase i ocenia pole na początku tury rywala: wybierz go dla talii, które zyskują zasoby w End Phase. Wariant „FTK / obrażenia” ocenia rozgrywkę po obrażeniach zadanych rywalowi efektami w turze 1 (zwycięstwo, czyli 8000, najwyżej), a pole rozstrzyga remisy: wybierz go dla talii FTK. Wariant „OTK jako drugi” gra turę gracza jako drugiego (rywal w turze 1 nic nie robi, pole rywala według wyboru, bez jego efektów i handtrapów; gracz nie dobiera, ręka = otwarcie) przez Main Phase 1 i Battle Phase i ocenia ją po zwycięstwie, potem obrażeniach (bitewnych i z efektów), potem polu: wybierz go dla talii OTK. Symulacja tury 3 i pozostałe testy takiej linii liczą jej część do końca Main Phase.')
 }
 const msg=el(c,'p','','err')
 const start=button(c,'Dodaj do kolejki',async()=>{
   try{
     start.disabled=true
     await desktopAPI('add',{kind,title:deck.title,ydk:ydk(deck.deck),...(edLax(deck)?{lenient:true,...edMark(deck)}:{}),budget:+budget.value,threads:+threads.value,...config()})
     close();content()
   }catch(e){start.disabled=false;msg.textContent=e.message}
 },'primary')
}
function showOptimization(item){
 v.replaceChildren()
 const {data:r,deck:original,title,cards}=item
 const top=el(v,'section',null,'box inspect')
 button(top,'← Wróć do kolejki',content,'plain')
 el(top,'h2','Optymalizator • '+title)
 el(top,'p','Sprawdzono '+(r.scores.length-1)+' z '+r.available+' legalnych zmian jednej kopii. Budżet • '+r.budget+' · ziarno '+r.seed)
 el(top,'h3','Wariant kontrolny • '+r.chosen.label)
 el(top,'p',r.better?'W osobnym teście wariant uzyskał wyższy wynik dla wybranego celu.':'Wynik kontrolny nie daje podstaw do zalecenia tej zmiany.',r.better?'ok':'')
 el(top,'p','Poniżej porównanie na nowych rękach od próby '+(r.n+1)+'. Wynik dotyczy gry bez reakcji przeciwnika i zależy od limitu przeszukiwania.','muted')
 const d=el(top,'details')
 el(d,'summary','Ranking wstępny · '+r.n+' rąk na listę')
 const grid=el(d,'div',null,'tablewrap')
 const table=el(grid,'table')
 const header=el(table,'tr')
 for(const h of ['Lista','Trafienia','Wynik','Ostrzeżenia'])el(header,'th',h)
 for(const s of r.scores){
   const row=el(table,'tr')
   for(const x of [s.label,s.hits+' / '+s.n,percent(s.hits/s.n),s.issues])el(row,'td',x)
 }
 button(d,'Pobierz ranking CSV',()=>download('ranking.csv',labCsv([['Zmiana','Trafienia','Próby','Ostrzeżenia'],...r.scores.map(s=>[s.label,s.hits,s.n,s.issues])])))
 const b=structuredClone(original)
 b.main[b.main.indexOf(r.chosen.from)]=r.chosen.to
 showStudy({originalTitle:title,title:r.chosen.label,config:{count:r.hold,budget:r.checkBudget,goal:r.goal,seed:r.seed},cards,rows:r.rows,decks:[original,b],other:r.ydk})
}
