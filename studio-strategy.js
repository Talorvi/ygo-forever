const rankings=new WeakMap()
function playRoute(route,next){
 let alt=deck.lines.find(l=>l.opening.join()===route.opening.join()&&String(l.picks)===String(route.picks))
 if(!alt){
   const key=route.opening.join('-')+'_alt_'+route.picks.join('.')
   const refs=deck.references?.map(r=>[r.opening[0],r])
   alt={...route,key,tags:[],comparison:refs?comparePair(route,composedSolos(new Map(refs),deck.lines)):undefined}
   deck.lines.push(alt)
 }
 if(next)alt.next=next
 if(deck!==base)saveDeck(deck)
 tab='Odtwarzacz';openLine(alt)
}
function runStrategy(count){
 const source=line
 modal(count?'Ranking odporności':'Następna tura')
 const status=el(c,'p',count?'Szukanie dróg do tego samego pola…':'Odtwarzanie kolejnych tur w silniku…')
 const track=progressTrack(c,count?'Postęp rankingu odporności':'Postęp symulacji tury 3')
 button(c,'Przerwij',close)
 session(deck,w=>w.postMessage({type:count?'rank':'followup',line:source,count}),(w,m,group)=>{
   if(m.type==='progress'){
     track.report(m)
     const d=m.detail
     if(d)status.textContent='Karta '+(d.turn+1)+' / '+d.count+' · '+base.cards[d.trap].name+
       ' · wariant '+(d.index+1)+' / '+d.routes+' · okno '+d.number+' / '+Math.min(16,d.windows)
     return
   }
   if(m.type!=='ranked'&&m.type!=='next')return
   group.terminate()
   if(m.type==='ranked'){
     rankings.set(source,m.ranking)
     const map=reports.get(source)||new Map()
     for(const report of m.ranking.reports)map.set(report.trap,report)
     reports.set(source,map)
     source.next=m.ranking.rows.find(r=>!r.index).next
   }else source.next=m.next
   if(deck!==base)saveDeck(deck)
   close();draw()
 })
}
function strategy(){
 if(!line.picks){el(v,'p','Wczytaj talię ponownie, aby zapisać decyzje potrzebne do symulacji.');return}
 const first=el(v,'section',null,'box inspect')
 el(first,'span','TURA 3 · MAIN PHASE 1','tag')
 el(first,'h2','Co możesz zagrać w kolejnej turze?')
 const next=line.next
 if(!next)button(first,'Symuluj następną turę',()=>runStrategy(0),'primary')
 else if(next.issue)el(first,'p',next.issue,'err')
 else{
   const {board:b,actions:a}=next
   const stats=el(first,'div',null,'metrics')
   for(const [label,val] of [['Opcje gry',next.options],['Ręka',b.hand.length],['Na polu',b.monsters.length+b.spells.length],['Efekty z GY',a.grave.length]]){
     const x=el(stats,'div')
     el(x,'b',val);el(x,'span',label)
   }
   for(const [label,ids] of [['Dobrania w turze 3',next.draws],['Ręka',b.hand],['Pole',[...b.monsters,...b.spells]],['Normal Summon',a.normal],['Special Summon',a.special],['Aktywacje',a.effects],['W tym z GY',a.grave],['Do ustawienia',a.set]]){
     if(!ids.length)continue
     const row=el(first,'div',null,'resource')
     el(row,'strong',label)
     const list=el(row,'div',null,'flex')
     for(const id of ids)button(list,nm(id),()=>cardInfo(id),'plain')
   }
   if(next.forced.length)el(first,'p','Dodatkowe wybory silnika • '+next.forced.join(' · '))
 }
 el(first,'p','Obie strony pasują po zakończeniu linii. Liczymy różne ID kart, które można przywołać lub aktywować na początku własnej Main Phase. Te opcje mogą się wzajemnie wykluczać. Dobrania zależą od ustalonej kolejności kart.','muted')
 const box=el(v,'section',null,'box inspect')
 el(box,'span','TESTY W SILNIKU','tag')
 el(box,'h2','Ranking odporności')
 if(!fieldKeys(end(line)).length){el(box,'p','Wybierz linię z co najmniej jedną kartą na polu.');return}
 el(box,'p','Porównaj wybraną linię i maksymalnie dwie inne drogi do tego samego pola. Szybki test obejmuje Ash Blossom, Infinite Impermanence i Effect Veiler.')
 const bar=el(box,'div',null,'flex')
 button(bar,'Test 3 handtrapów',()=>runStrategy(3),'primary')
 button(bar,'Test 8 handtrapów',()=>runStrategy(8))
 el(box,'p','Długie linie z wieloma celami mogą wymagać kilku minut. Ranking pozostaje w tej sesji.','muted')
 const result=rankings.get(line)
 if(result)renderRanking(box,result)
 const r=deck.coverage.find(r=>r.opening.join()===line.opening.join())
 if(r?.stats){
   const details=el(box,'details')
   el(details,'summary','Jak przebiegało wyszukiwanie dla tego otwarcia?')
   if(r.stats.deepest!==undefined)el(details,'p','Metoda 1.3 • rozgrywki '+r.runs+' · najdłuższa '+r.stats.deepest+' decyzji · rozpoznane pozycje '+r.stats.positions+' · ponowne wizyty inną drogą '+r.stats.revisits+' · kontynuacje od najlepszego pola '+r.stats.resumed)
   else el(details,'p','Wersja 0.8 • rozpoznane pozycje '+r.stats.positions+' · ponowne wizyty inną drogą '+r.stats.revisits+' · ponownie użyte wyniki częściowe '+r.stats.prefixHits+' · wznowione gałęzie '+r.stats.resumed)
   if(r.before!==undefined)el(details,'p','Pola według otwarcia • 0.7 znalazła '+r.before+', 0.8 znalazła '+r.after+'. Tylko w 0.8 • '+r.gained+'. Tylko w 0.7 • '+r.lost+'.')
 }
}
function renderRanking(box,result){
 const labels={blocked:'Przerwano',closed:'Brak okna',held:'Cel utrzymany',unknown:'Niepełny test'}
 const getLine=i=>result.reports[0].rows[i].line||line
 el(box,'h3',result.rows.length>1?'Kolejność wariantów':'Znaleziono jedną drogę')
 el(box,'p','Punkt za każdy handtrap bez okna lub z osiągniętym celem we wszystkich próbach. Jedna nieudana próba wystarczy do utraty punktu. Cel obejmuje karty na polu i ich zakrycie.','muted')
 for(const warning of result.reports[0].warnings)el(box,'p',warning,'err')
 const same=(a,b)=>a.safe===b.safe&&a.unknown===b.unknown&&a.draws===b.draws&&a.next.options===b.next.options&&a.steps===b.steps
 let position=1
 for(const [place,r] of result.rows.entries()){
   if(place&&!same(r,result.rows[place-1]))position=place+1
   const route=getLine(r.index)
   const card=el(box,'article',null,'rankcard')
   const top=el(card,'div',null,'row')
   el(top,'strong',position+'. '+(r.index?'Wariant '+(r.index+1):'Wybrana linia'))
   el(top,'b',r.safe+' / '+result.count+' pkt','tag')
   el(card,'p',r.steps+' etapów · opcje w turze 3 • '+(r.next.options??'brak danych')+' · maks. dobrań rywala • '+r.draws)
   el(card,'p',route.frames.slice(0,-1).filter(f=>f.moves.length).map(f=>stepText(f.moves[0],f.notes?.[0],70)).join(' → '),'muted')
   if(r.index){
     const orig=line.frames.flatMap(f=>f.moves),alt=route.frames.flatMap(f=>f.moves)
     const first=Array.from({length:Math.max(orig.length,alt.length)},(_,i)=>i).find(i=>orig[i]!==alt[i])
     if(first!==undefined)el(card,'p','Pierwsza różnica w decyzji '+(first+1)+' • '+(orig[first]?stepText(orig[first],flatNotes(line)[first],90):'koniec')+' → '+(alt[first]?stepText(alt[first],flatNotes(route)[first],90):'koniec'),'action')
   }
   for(const t of r.results){
     const link=button(card,'',()=>{lastTrap=t.trap;tab='Analiza';draw();v.querySelector('.inspect:last-child')?.scrollIntoView({block:'start'})},'rankrow')
     el(link,'span',base.cards[t.trap].name)
     el(link,'strong',labels[t.status]+(t.unknown&&t.misses?' · część prób pominięta':'')+(t.total?' · '+(t.total-t.misses)+'/'+t.total:'')+' →',t.status==='blocked'?'err':t.unknown?'':'ok')
   }
   button(card,'Odtwórz tę drogę',()=>playRoute(route,r.next))
 }
 el(box,'p','Kliknij wyniki handtrapu, aby zobaczyć jego okna i cele. Remisy rozstrzygają kolejno mniej niepełnych testów, mniej dobrań przeciwnika w najgorszym przypadku, więcej opcji w niezakłóconej turze 3 i mniej etapów. „Przerwano” oznacza brak pełnego pola w limicie co najmniej jednej próby.','muted')
}
