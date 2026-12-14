function startTrapView(){
 const data=sets[0].interruptions, root=$id('interruptions'), sw=$id('view')
 const {names,traps,rows,full}=data
 const renderNames=ids=>ids.map(id=>names[id]??id).join(' + ')||'—'
 const goals={toon:'Toon Terror',link:'Shuraig'}
 const compact=['Ash','Imperm','Veiler','Droll','Nibiru','Belle','Crow','Fuwalos']
 const isDraw=id=>id===42141493
 const resultLabel={direct:'Cel osiągnięty bez zmiany wyborów',adapted:'Cel osiągnięty po zmianie wyborów',miss:'Nie znaleziono drogi do celu'}
 const exposure=r=>r.probes.filter(p=>!isDraw(p.trap)&&p.tests.some(miss)).length
 const miss=t=>t.outcome==='miss'
 const button=elem(sw,'button','Handtrapy')
 sw.prepend(button)
 function toggle(on){
   root.hidden=!on
   button.classList.toggle('active',on)
   if(on){
     $id('existing').hidden=true
     $id('dashboard').hidden=true
     for(const b of sw.children)if(b!==button)b.classList.remove('active')
   }
 }
 for(const b of sw.children)if(b!==button)b.addEventListener('click',()=>toggle(false))
 button.onclick=()=>toggle(true)
 toggle(true)
 elem(root,'h1','Toon Tri-Brigade')
 elem(root,'p','Test przerwań  /  TCG  /  Jeden handtrap przeciwnika  /  Main Phase 1')
 const mode=elem(root,'div',undefined,'groups')
 const solo=elem(mode,'button','Pojedynczy starter','active')
 const five=elem(mode,'button','Ash • pełna ręka')
 const studyArea=elem(root,'div')
 const details=elem(root,'div')
 const total=rows.flatMap(r=>r.probes)
 const allTests=total.flatMap(p=>p.tests)
 const hands=full.rows.flatMap(r=>r.list)
 const intro=elem(root,'footer')
 intro.textContent='Wersja 0.5 · Wynik dotyczy konkretnego nagrania. Solver kończy próbę po osiągnięciu celu w Main Phase 1. Nie testuje End Phase, drugiego handtrapa ani obrony w następnej turze. Brak wyniku przy tym budżecie nie dowodzi, że combo jest niemożliwe.'
 function showBoard(parent,board){
   if(!board)return
   for(const [key,label] of Object.entries({monsters:'Potwory',spells:'Zaklęcia i pułapki',facedown:'W tym zakryte',hand:'Ręka',grave:'GY',banished:'Wykluczone'})){
     if(!board[key].length&&['grave','banished','facedown'].includes(key))continue
     const p=elem(parent,'p');elem(p,'b',label+' · ');p.append(renderNames(board[key]))
   }
 }
 function title(r){return names[r.opening[0]]+' → '+goals[r.profile]}
 function when(t){
   let text=t.when.replace(/^Łańcuch (\d+) · /,'CL$1 · ')
   if(t.target)text+=' → '+names[t.target.id]+(t.target.zone===16?' (GY)':'')
   return text
 }
 function selection(r,probe,idx,wide){
   details.replaceChildren()
   const box=elem(details,'article',undefined,'htdetail')
   const info=elem(box,'div',undefined,'row')
   elem(info,'small',wide?'PIĘĆ KART • ASH BLOSSOM':names[probe.trap].toUpperCase())
   elem(info,'span',wide?'Pierwszy legalny moment':'Okna aktywacji · '+probe.windows,'fine')
   elem(box,'h2',title(r))
   const trigger=elem(box,'p',r.profile==='toon'?'Cel wymaga Perfect Toon World, ustawionego Toon Terror i odkrytego Funny Dark Rabbit, Animimicat lub Evil Box.':'Celem jest odkryty Tri-Brigade Shuraig the Ominous Omen.')
   const tests=wide?probe.list:probe.tests
   if(probe.errors?.length)elem(box,'p','Liczba nieukończonych okien · '+probe.errors.length)
   if(!tests.length){
     elem(box,'b','Silnik nie zaproponował tej odpowiedzi przed osiągnięciem celu.')
     return
   }
   const filters=elem(box,'div',undefined,'groups')
   const branch=elem(box,'div')
   const menuButtons=[]
   const types=[['all','Wszystkie'],['miss','Bez wyniku'],['adapted','Zmienione'],['direct','Bez zmian']]
   function refresh(list){
     branch.replaceChildren()
     const sel=elem(branch,'select')
     sel.setAttribute('aria-label',wide?'Wybierz rękę':'Moment i cel aktywacji')
     for(const t of list){
       const label=wide?'Ręka '+t.n+' · '+renderNames(t.hand.slice(1)):'#'+t.number+' · '+when(t)
       elem(sel,'option',label+(isDraw(probe.trap)?' · +'+t.draws:''))
     }
     const card=elem(branch,'div')
     function draw(){
       const t=list[sel.selectedIndex]
       card.replaceChildren()
       if(wide)elem(card,'p',renderNames(t.hand))
       elem(card,'h2',when(t))
       const outcome=elem(card,'div',resultLabel[t.outcome],miss(t)?'outcome halt':'outcome')
       if(isDraw(probe.trap))outcome.textContent+=' · Przeciwnik dobrał '+t.draws
       if(t.chain.length)elem(card,'p','Łańcuch przed odpowiedzią · '+t.chain.map((c,i)=>'CL'+(i+1)+' '+names[c]).join(' → '))
       if(t.target)elem(card,'p','Cel · '+names[t.target.id]+(t.target.zone===16?' w GY, indeks '+t.target.slot:' w strefie '+(t.target.slot+1)))
       const past=elem(card,'details')
       elem(past,'summary','Zagrania przed handtrapem')
       const path=study[idx].line.steps.filter(s=>!['Pas','Przeciwnik pasuje'].includes(s.label)).slice(0,t.pos)
       const listEl=elem(past,'ol')
       for(const s of path)if(! /^(Strefa |Pozycja )/.test(s.label))elem(listEl,'li',s.label)
       if(!listEl.children.length)elem(past,'p','Przed pierwszą akcją gracza.')
       const before=elem(card,'details')
       elem(before,'summary','Stan w chwili aktywacji')
       showBoard(before,t.before)
       const grid=elem(card,'div',undefined,'htsplit')
       const left=elem(grid,'div')
       elem(left,'small',miss(t)?'PIERWSZA PRÓBA PO ODPOWIEDZI':'DECYZJE PO ODPOWIEDZI')
       if(t.moves.length){
         const moves=elem(left,'ol')
         for(const move of t.moves)elem(moves,'li',move)
       }else elem(left,'p','Brak dalszych wyborów w tej próbie.')
       const right=elem(grid,'div',undefined,'zones')
       elem(right,'small',miss(t)?'POLE W PIERWSZEJ PRÓBIE':'OSIĄGNIĘTE POLE')
       showBoard(right,t.board)
       elem(card,'p','Przebiegi wyszukiwania · '+t.runs+'   /   Powtórzenie kontrolne · zgodne','fine')
     }
     sel.onchange=draw;draw()
   }
   for(const [key,text] of types){
     const filtered=key==='all'?tests:tests.filter(t=>t.outcome===key)
     if(!filtered.length)continue
     const b=elem(filters,'button',text+' '+filtered.length)
     menuButtons.push(b)
     b.onclick=()=>{for(const x of menuButtons)x.classList.toggle('active',x===b);refresh(filtered)}
   }
   menuButtons[0].click()
 }
 function render(wide,order='deck'){
   solo.classList.toggle('active',!wide);five.classList.toggle('active',wide)
   studyArea.replaceChildren()
   const guide=elem(studyArea,'div',undefined,'intro')
   if(wide){
     elem(guide,'b','Czy pozostałe cztery karty pomagają po Ash Blossom?')
     elem(guide,'p','Badamy tylko ręce, na których podstawowa linia wcześniej działała. Przeciwnik używa Ash w pierwszym legalnym momencie. Każda próba zaczyna się od tych samych kart i kolejności talii co próba kontrolna. Solver ma do '+full.budget+' przebiegów po przerwaniu.')
     elem(guide,'span','Wyniki są warunkowe. Ta sama ręka może występować przy różnych celach.','fine')
   }else{
     elem(guide,'b','Kiedy warto przerwać combo?')
     elem(guide,'p','Kliknij komórkę. Licznik pokazuje próby bez osiągnięcia celu, a mianownik wszystkie testowane wybory momentu i celu.')
     elem(guide,'span','— brak okazji    ·    +N maksymalna liczba kart dobranych przez przeciwnika dzięki Fuwalos    ·    CL oznacza ogniwo łańcucha','fine')
   }
   const stats=elem(studyArea,'div',undefined,'stats')
   const numbers=wide?[[hands.length,'Próby z pełną ręką'],[hands.filter(t=>!miss(t)).length,'Cel osiągnięty'],[hands.filter(miss).length,'Bez wyniku'],[full.budget,'Limit przebiegów']]:
     [[rows.length,'Linie bazowe'],[data.traps.length,'Handtrapy'],[total.reduce((a,p)=>a+p.windows,0),'Okna aktywacji'],[allTests.length,'Próby z celami']]
   for(const [n,txt] of numbers){
     const div=elem(stats,'div')
     elem(div,'strong',n);elem(div,'span',txt)
   }
   const orderControl=elem(studyArea,'select')
   orderControl.setAttribute('aria-label','Kolejność starterów')
   elem(orderControl,'option','Kolejność talii').value='deck'
   elem(orderControl,'option',wide?'Ranking według odsetka udanych prób':'Ranking według odporności').value='best'
   orderControl.value=order
   orderControl.onchange=()=>render(wide,orderControl.value)
   if(!wide)elem(studyArea,'p','Kolumna „Ryzyko” liczy handtrapy, przy których co najmniej raz nie osiągnięto celu. Mniejsza liczba oznacza mniej wykrytych słabych punktów. Fuwalos mierzymy oddzielnie.','fine')
   const wrap=elem(studyArea,'div',undefined,'htwrap')
   const table=elem(wrap,'table',undefined,'httable')
   const head=elem(table,'tr')
   for(const label of ['Starter',...(wide?['Cel osiągnięty','Bez wyniku','Próby']:['Ryzyko',...compact])])elem(head,'th',label)
   const buttons=[]
   const source=wide?full.rows:rows
   const score=r=>wide?r.list.filter(miss).length/r.list.length:exposure(r)
   const sorted=[...source.entries()]
   if(order==='best')sorted.sort(([,a],[,b])=>a.profile===b.profile?score(a)-score(b):a.profile==='toon'?-1:1)
   let first,previous
   for(const [i,r] of sorted){
     if(r.profile!==previous){
       previous=r.profile
       const cell=elem(elem(table,'tr'),'th',goals[r.profile].toUpperCase(),'section')
       cell.colSpan=wide?4:10
     }
     const tr=elem(table,'tr')
     elem(tr,'th',names[r.opening[0]])
     if(!wide)elem(tr,'td',exposure(r)+' / 7')
     for(const probe of wide?[r]:r.probes){
       const tests=wide?probe.list:probe.tests,loss=tests.filter(miss).length
       const cell=elem(tr,'td')
       const draw=isDraw(probe.trap)
       const b=elem(cell,'button',!tests.length?'—':wide?Math.round((1-loss/tests.length)*100)+'%  ('+(tests.length-loss)+')':draw?'+'+Math.max(...tests.map(t=>t.draws)):loss+' / '+tests.length)
       b.className=wide?'htgood':!tests.length?'htna':draw?'htdraw':loss===0?'htgood':loss===tests.length?'htbad':'htmix'
       b.title=title(r)+' · '+(wide?'Ash Blossom':names[probe.trap])+' · '+b.textContent
       b.setAttribute('aria-label',b.title)
       buttons.push(b)
       function activate(scroll){
         for(const other of buttons)other.classList.toggle('selected',other===b)
         selection(r,probe,i,wide)
         if(scroll)details.scrollIntoView?.({behavior:'smooth',block:'start'})
       }
       b.onclick=()=>activate(true)
       if(!first)first=()=>activate(false)
       if(wide){
         elem(tr,'td',loss)
         elem(tr,'td',tests.length)
       }
     }
   }
   first()
 }
 solo.onclick=()=>render(false);five.onclick=()=>render(true);render(false)
}
