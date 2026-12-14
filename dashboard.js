const $id=id=>document.getElementById(id)
function elem(parent,tag,value,cls){
 const e=document.createElement(tag)
 if(value!==undefined)e.textContent=value
 if(cls)e.className=cls
 parent.append(e)
 return e
}
const study=sets[0].study||[], dbNames=sets[0].names
const listNames=ids=>ids.map(id=>dbNames[id]||id).join(' + ')||'—'
function describeField(parent,line){
 if(!line.tests)return
 const b=line.board
 const tests=line.tests
 const summary=elem(parent,'div',undefined,'checks')
 const extra=tests.find(t=>t.before)?.extraDelta
 elem(summary,'small','POLE PO COMBO')
 elem(summary,'p',listNames([...b.monsters,...b.spells]))
 elem(summary,'p','W ręce '+b.hand.length+'  ·  Ubyło z Extra Decku '+(extra??'—')+'  ·  W GY '+b.grave.length)
 for(const t of tests){
   const details=elem(summary,'details')
   const outcome=t.status==='error'?'Niepełny test':t.status==='unavailable'?'Brak legalnej aktywacji':
    t.negated?'Negacja przez '+dbNames[t.reply]:t.protected&&t.after.monsters.includes(t.protected)?'Ochrona przez '+dbNames[t.reply]:'Bez negacji'
   elem(details,'summary',dbNames[t.spell]+' · '+outcome)
   if(t.error){elem(details,'p',t.error);continue}
   const field=x=>listNames([...x.monsters,...x.spells])
   elem(details,'p','Przed zagraniem • '+field(t.before))
   if(t.status==='unavailable'){elem(details,'p','W pierwszej Main Phase przeciwnik nie mógł aktywować tego zaklęcia.');continue}
   if(t.offered.length)elem(details,'p','Dostępne odpowiedzi • '+listNames(t.offered))
   if(t.reply)elem(details,'p','Wybrana odpowiedź • '+dbNames[t.reply]+(t.protected?' → '+dbNames[t.protected]:''))
   elem(details,'p','Po rozpatrzeniu • '+field(t.after))
   if(t.pass)elem(details,'p','Próba kontrolna bez odpowiedzi • '+field(t.pass))
   elem(details,'p','Karty pozostałe w ręce • '+listNames(t.after.hand))
 }
 elem(summary,'p','Każde zaklęcie testowano osobno. Silnik rozpatruje wybraną obronę przez Toon Terror lub Almiraja. Inne opcjonalne odpowiedzi pomijamy.','fine')
}
function stepsView(parent,line){
 const ol=elem(parent,'ol')
 for(const step of line.steps)if(!/^(Pas$|Przeciwnik pasuje|Strefa |Pozycja )/.test(step.label))elem(ol,'li',step.label)
 elem(parent,'p','Wynik • '+listNames([...line.board.monsters,...line.board.spells]))
 elem(parent,'p','Ręka • '+listNames(line.board.hand))
}
function startDashboard(){
 const root=$id('dashboard'), sw=$id('view')
 const titles={toon:'Toon Terror',link:'Shuraig'}
 const nav=elem(sw,'button','Testy starterów','active')
 const explore=elem(sw,'button','Macierz i odtwarzacz')
 function toggle(on){
   root.hidden=!on;$id('existing').hidden=on
   nav.classList.toggle('active',on);explore.classList.toggle('active',!on)
 }
 nav.onclick=()=>toggle(true);explore.onclick=()=>toggle(false);toggle(true)
 elem(root,'h1','Toon Tri-Brigade')
 elem(root,'p','Nathan Oh  /  Remote Duel YCS  /  10. miejsce  ·  46 Main  ·  15 Extra  ·  15 Side')
 const intro=elem(root,'div',undefined,'intro')
 elem(intro,'b','Jak często starter prowadzi do celu?')
 elem(intro,'p','Każdy wiersz to '+study[0].cases.length+' rąk z wybranym starterem i czterema kartami dobranymi z pozostałej talii. Gdy podstawowa linia zawodzi, solver szuka alternatywy. Wybierz wiersz, aby zobaczyć ręce i przebieg gry.')
 const legend=elem(intro,'div',undefined,'legend')
 for(const [text,cls] of [['Linia podstawowa','ok'],['Alternatywa','alt'],['Bez wyniku','bad']])elem(legend,'span',text,cls)
 const random=sets[0].random
 if(random){
   const {counts,results}=random
   const section=elem(root,'details',undefined,'random')
   elem(section,'summary',counts.total+' losowych rozdań bez wymuszonego startera')
   elem(section,'p','Te same ręce sprawdzamy osobno dla obu celów. Próbujemy znanych linii od najkrótszej. W tej próbce nie uruchamiamy ponownego wyszukiwania.')
   const stats=elem(section,'div',undefined,'stats')
   for(const [k,n] of [['toon','Toon Terror'],['link','Shuraig']]){
     const cell=elem(stats,'div')
     elem(cell,'strong',counts[k].success+' / '+counts.total)
     elem(cell,'span',n+' · starter w '+counts[k].available+' rękach')
   }
   for(const [k,n] of [['either','Co najmniej jeden cel'],['both','Wybór między celami']]){
     const cell=elem(stats,'div')
     elem(cell,'strong',counts[k]+' / '+counts.total)
     elem(cell,'span',n)
   }
   const filter=elem(section,'select')
   filter.setAttribute('aria-label','Rodzaj rozdania')
   for(const [k,n] of [['all','Wszystkie rozdania'],['both','Obie opcje'],['one','Jeden cel'],['none','Żaden cel']])elem(filter,'option',n).value=k
   const menu=elem(section,'select')
   menu.setAttribute('aria-label','Numer rozdania')
   const example=elem(section,'div')
   filter.onchange=()=>{
     menu.replaceChildren()
     results.forEach((v,i)=>{
       const n=Number(!!v.toon.hit)+Number(!!v.link.hit)
       if(filter.value==='all'||filter.value===['none','one','both'][n])elem(menu,'option','Rozdanie '+(i+1)).value=i
     })
     menu.onchange()
   }
   menu.onchange=()=>{
     example.replaceChildren()
     if(!menu.options.length)return
     const deal=results[+menu.value]
     elem(example,'p',listNames(deal.hand))
     for(const k of ['toon','link']){
       const d=deal[k]
       elem(example,'div',titles[k]+' · '+(d.hit?'udana linia od '+dbNames[d.hit]:d.attempts?'znane sekwencje nie osiągnęły celu':'brak startera z listy'))
     }
   }
   filter.onchange()
 }
 const layout=elem(root,'div',undefined,'layout')
 const table=elem(layout,'div',undefined,'startertable')
 const panel=elem(layout,'article',undefined,'panel')
 const title=elem(panel,'div')
 const buttons=[]
 function select(item,button){
  for(const b of buttons)b.classList.toggle('active',b===button)
  title.replaceChildren()
  const {cases,opening,profile,line}=item
  elem(title,'small',titles[profile].toUpperCase()+'   /   LINIA Z WERSJI '+item.source)
  elem(title,'h2',listNames(opening))
  const count=status=>cases.filter(c=>c.status===status).length
  elem(title,'b',(count('direct')+count('alt'))+' / '+cases.length+' rąk osiągnęło cel')
  elem(title,'p',profile==='toon'?'Celem jest odkryty Perfect Toon World, ustawiony Toon Terror i odkryty Funny Dark Rabbit, Animimicat lub Evil Box.':'Celem jest odkryty Tri-Brigade Shuraig the Ominous Omen.')
  const base=elem(title,'details')
  elem(base,'summary','Linia podstawowa z jedną kartą')
  stepsView(base,line)
  elem(title,'p','Poniższe dwa testy obrony dotyczą pola z samego startera.')
  describeField(title,line)
  elem(title,'small','PRÓBY Z PIĘCIOMA KARTAMI')
  const groups=elem(title,'div',undefined,'groups')
  const view=elem(title,'div')
  const reasons={}
  for(const c of cases)if(c.reason)reasons[c.reason]=(reasons[c.reason]||0)+1
  const cause=elem(title,'details')
  elem(cause,'summary','Na których decyzjach zatrzymała się linia podstawowa?')
  for(const [text,n] of Object.entries(reasons).sort((a,b)=>b[1]-a[1]))elem(cause,'p',n+' × '+text)
  if(!Object.keys(reasons).length)elem(cause,'p','Brak przerwanych sekwencji.')
  for(const [status,label] of [['alt','Alternatywy'],['direct','Podstawowe'],['miss','Bez wyniku'],['error','Błędy']]){
   const rows=cases.filter(c=>c.status===status)
   if(!rows.length)continue
   const tab=elem(groups,'button',label+' '+rows.length)
   tab.onclick=()=>{
    for(const b of groups.children)b.classList.toggle('active',b===tab)
    view.replaceChildren()
    const menu=elem(view,'select')
    menu.setAttribute('aria-label','Wybierz próbę')
    for(const c of rows)elem(menu,'option','Próba '+c.n+' · '+listNames(c.hand?.slice(1)||[]))
    const result=elem(view,'div')
    menu.onchange=()=>{
      const c=rows[menu.selectedIndex]
      result.replaceChildren()
      elem(result,'p','Ręka startowa • '+listNames(c.hand||[]))
      if(c.reason)elem(result,'p','Przerwana decyzja • '+c.reason)
      if(c.error)elem(result,'p',c.error)
      if(c.issues?.length)elem(result,'p','Ostrzeżenie • '+c.issues.join(', '))
      if(c.line){
        const det=elem(result,'details')
        elem(det,'summary','Zobacz alternatywne combo')
        stepsView(det,c.line)
      }else if(c.board)elem(result,'p','Pole • '+listNames([...c.board.monsters,...c.board.spells]))
      else elem(result,'p','Nie znaleziono kontynuacji w badanych ścieżkach.')
    }
    menu.onchange()
   }
  }
  groups.firstChild.click()
 }
 for(const profile of ['toon','link']){
  const rows=study.filter(r=>r.profile===profile).sort((a,b)=>b.success-a.success||b.direct-a.direct)
  elem(table,'h2',titles[profile])
  for(const item of rows){
   const b=elem(table,'button',undefined,'starter')
   const top=elem(b,'div',undefined,'row')
   elem(top,'span',listNames(item.opening))
   elem(top,'b',Math.round(100*item.success/item.cases.length)+'%')
   const bar=elem(b,'div',undefined,'bar')
   const nums=[item.direct,item.success-item.direct,item.cases.length-item.success]
   nums.forEach((v,i)=>{const seg=elem(bar,'div',undefined,['ok','alt','bad'][i]);seg.style.width=100*v/item.cases.length+'%'})
   elem(b,'span',nums[0]+' podstawowych   ·   '+nums[1]+' alternatywnych   ·   '+nums[2]+' bez wyniku','fine')
   b.onclick=()=>{select(item,b);if(window.innerWidth<900)panel.scrollIntoView?.({block:'start'})}
   buttons.push(b)
   if(item.opening[0]===14816857)select(item,b)
  }
 }
 if(!title.children.length)buttons[0].click()
 elem(root,'footer','Próbki warunkowe mogą obejmować te same karty w różnych testach. Nie sumuj wyników jako szansy wygranej. Cel sprawdzamy w Main Phase 1 bez przerwań. Tylko testy obrony przechodzą do tury przeciwnika. Każda próba alternatywna ma limit 12 przebiegów.')
}
