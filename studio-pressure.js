const trialCache=new WeakMap()
const trialName=id=>({12580477:'Raigeki',18144506:'Harpie’s Feather Duster'})[id]||base.cards[id]?.name||nm(id)
const trialOrder=ids=>ids.map(trialName).join(' → ')
function trialRun(ids,policy){
 if(ids[0]===ids[1])return toast('Wybierz dwie różne karty przeciwnika.')
 const source=line
 modal('Próba odporności')
 const status=el(c,'p','Sprawdzam obronę pola w turze przeciwnika…')
 const track=progressTrack(c,'Postęp próby odporności')
 button(c,'Przerwij',close)
 session(ydk(deck.deck),w=>w.postMessage({type:'pressure',line:source,ids,policy}),(w,m,group)=>{
   if(m.type==='progress'){
     track.report(m)
     const d=m.detail
     if(d)status.textContent=trialOrder(d.order)+' · okno '+d.number+' / '+d.total
   }
   if(m.type!=='pressure')return
   group.terminate()
   Object.assign(deck.cards,m.cards)
   trialCache.set(source,{ids,report:m.report,defense:m.defense})
   close();content()
 })
}
function trialReplay(container,result,number){
 let at=result.frames.length-1
 const last=at
 function render(){
   container.replaceChildren()
   el(container,'h3','Okno '+number+' · '+trialOrder(result.played.map(p=>p.id)))
   const panel=el(container,'div',null,'flex')
   button(panel,'← Cofnij',()=>{at--;render()}).disabled=at===0
   button(panel,'Dalej →',()=>{at++;render()}).disabled=at===last
   for(const p of result.played)button(panel,trialName(p.id),()=>{
     at=result.frames.findIndex(f=>f.offset>p.at);render()
   })
   button(panel,'Koniec',()=>{at=last;render()}).disabled=at===last
   const frame=result.frames[at],split=el(container,'div',null,'split')
   field(split,frame,at,last)
   const log=el(split,'div',null,'rankcard')
   el(log,'strong','Przebieg próby')
   const list=el(log,'ol',null,'triallog')
   const start=result.frames[at-1]?.offset||0
   result.log.forEach((s,i)=>el(list,'li',s,(i>=start&&i<frame.offset?'current ':'')+(/^(Rywal|Cel rywala) •/.test(s)?'enemy':'')))
   const active=list.querySelector('.current')
   if(active)list.scrollTop=active.offsetTop-list.firstElementChild.offsetTop
   el(container,'p','Zgodne karty pola na końcu próby • '+result.kept+' / '+result.goal+
     ' · Dobrania rywala od pierwszej reakcji • '+result.draws+(result.changed?' · Zmieniono decyzje gracza':''))
   const have=fieldKeys(result.board)
   const missing=fieldKeys(end(line)).filter(k=>{
     const idx=have.indexOf(k)
     if(idx<0)return true
     have.splice(idx,1)
     return false
   })
   const describe=k=>nm(+k.slice(1,-1))+(k.endsWith('-')?' (SET)':'')
   if(missing.length)el(container,'p','Brakujące karty • '+missing.map(describe).join(' + '))
   if(have.length)el(container,'p','Dodatkowe karty • '+have.map(describe).join(' + '))
   el(container,'p','Etapy pokazują stan przy kolejnej swobodnej decyzji w Main Phase 1. Kilka efektów może rozstrzygnąć się w jednym etapie.','muted')
 }
 render()
}
function trialDefense(root,defense){
 const box=el(root,'section',null,'box inspect trialresult')
 el(box,'div','TURA PRZECIWNIKA  /  POLE WYJŚCIOWE','tag')
 el(box,'h2','Dwa zaklęcia w jednej turze')
 el(box,'p','Każda kolejność zaczyna się od pierwotnego pola. Liczymy różne karty, które zanegowały zaklęcie, wyłączyły efekt lub zachowały więcej kart w zagrożonej strefie niż pas.')
 const pair=el(box,'div',null,'trialpair')
 for(const g of defense){
   const panel=el(pair,'div',null,'rankcard')
   el(panel,'strong',trialOrder(g.order))
   const path=(parent,x)=>{
     for(const e of x.events){
       const outcome=e.unavailable?'brak legalnej aktywacji':!e.reply?'pas':
         trialName(e.reply)+' · '+(e.negated?'negacja aktywacji':e.disabled?'wyłączony efekt':e.saved>0?'ochrona +'+e.saved:'brak potwierdzonej ochrony')
       el(parent,'p',trialName(e.spell)+' → '+outcome,e.protected?'ok':'')
       if(e.moves?.length)el(parent,'div',e.moves.join(' • '),'muted')
     }
     el(parent,'strong','Pozostało '+x.kept+' / '+x.goal+' kart pola')
   }
   if(g.best){
     el(panel,'p','Skuteczne źródła obrony • '+g.best.independent+' / 2','tag')
     path(panel,g.best)
     el(panel,'p','Bez reakcji • '+g.control.kept+' / '+g.control.goal+' · Sprawdzone warianty • '+g.verified,'muted')
     if(g.preserved.kept>g.best.kept){
       const details=el(panel,'details')
       el(details,'summary','Jak zachować więcej kart pola')
       path(details,g.preserved)
     }
   }else el(panel,'p','Brak zweryfikowanego wyniku','err')
   if(g.issues.length)el(panel,'p',g.issues.join(' · '),'err')
 }
 el(box,'p','Do pięciu opcji na zaklęcie, jedna wybrana reakcja i domyślne koszty oraz cele. Liczba źródeł dotyczy tylko tych dwóch zaklęć.','muted')
}
function pressureView(){
 if(!line.picks||!fieldKeys(end(line)).length){el(v,'p','Wybierz linię z zapisanymi decyzjami i niepustym polem.');return}
 const cache=trialCache.get(line),ids=cache?.ids||[94145021,24508238]
 const p=cache?.report.policy||{second:1,budget:6,cap:3,last:false,sameChain:false}
 const box=el(v,'section',null,'box inspect')
 el(box,'div','TWOJA TURA  /  DWIE KARTY RYWALA','tag')
 el(box,'h2','Czy da się odzyskać pole?')
 el(box,'p','Cel • '+names([...end(line).monsters,...end(line).spells]))
 const form=el(box,'div',null,'trialgrid')
 function option(title,items,value){
   const label=el(form,'label',title)
   const ctrl=select(label,items,title)
   ctrl.value=String(value)
   return ctrl
 }
 const traps=base.traps.map(id=>[id,trialName(id)])
 const a=option('Karta A',traps,ids[0]),b=option('Karta B',traps,ids[1])
 const cap=option('Pierwsze okna każdej karty',[[1,'1 okno'],[3,'Do 3 okien'],[6,'Do 6 okien']],p.cap)
 const second=option('Okno drugiej reakcji',[[1,'Pierwsze legalne'],[2,'Drugie legalne'],[3,'Trzecie legalne']],p.second)
 const budget=option('Przebiegi na okno',[2,6,12,24].map(n=>[n,n]),p.budget)
 const target=option('Cel rywala',[[0,'Pierwszy na liście'],[1,'Ostatni na liście']],+p.last)
 const chain=option('Łańcuchy',[[0,'Oddzielne'],[1,'Dopuść wspólny']],+p.sameChain)
 const actions=el(box,'div',null,'flex')
 button(actions,'Sprawdź obie kolejności',()=>trialRun([+a.value,+b.value],{cap:+cap.value,second:+second.value,budget:+budget.value,last:!!+target.value,sameChain:!!+chain.value}),'primary')
 el(box,'p','Symulacja sprawdza też pole wyjściowe przeciwko Raigeki i Harpie’s Feather Duster. Wyniki pozostają w tej karcie przeglądarki do odświeżenia.','muted')
 if(deck===base)button(actions,'Gotowe próby Toon',trialLibrary)
 if(!cache)return
 button(actions,'Pobierz wyniki CSV',()=>download('proby.csv',labCsv([trialHeader(),...trialTable(line,cache,trialName)])))
 const panel=el(v,'section',null,'box inspect trialresult')
 el(panel,'div',(cache.key?'PRZYKŁAD TOON':'OSTATNIA PRÓBA')+'  /  LIMIT NA OKNO • '+p.budget,'tag')
 el(panel,'h2','Linie po reakcjach rywala')
 const groups=cache.report.groups,rows=groups.flatMap(g=>g.rows),both=rows.filter(r=>r.result?.played.length===2)
 const metrics=el(panel,'div',null,'metrics')
 for(const [n,label] of [[rows.length,'badane okna'],[both.length,'dwie aktywacje'],[both.filter(r=>r.result.hit).length,'pełne pole po obu'],[rows.filter(r=>r.result?.played.length===1).length,'tylko jedna potwierdzona']]){
   const cell=el(metrics,'div');el(cell,'b',n);el(cell,'span',label)
 }
 el(panel,'p','Każdy wiersz pokazuje najlepszy potwierdzony przebieg dla danego okna. Pełne pole wymaga tych samych kart, stref i stanu odkrycia. Może zawierać dodatkowe karty.')
 const pair=el(panel,'div',null,'trialpair'),replay=el(panel,'div'),buttons=[]
 function open(r,selected,jump){
   for(const b of buttons)b.classList.toggle('on',b===selected)
   trialReplay(replay,r.result,r.number)
   if(jump)replay.scrollIntoView({block:'nearest'})
 }
 for(const g of groups){
   const col=el(pair,'div')
   el(col,'h3',trialOrder(g.order))
   el(col,'span',g.issue||('Zbadano '+g.rows.length+' z '+g.windows+' okien pierwszej karty'),g.issue?'err':'muted')
   const list=el(col,'div',null,'trialrows')
   for(const r of g.rows){
     const x=r.result,btn=button(list,'',()=>open(r,btn,true))
     btn.disabled=!x
     const head=el(btn,'div',null,'row')
     el(head,'b','Okno '+r.number+' · '+(x?x.played.length+' / 2 aktywacje':'brak wyniku'))
     if(x)el(head,'strong',x.kept+' / '+x.goal+' kart',x.hit?'ok':'')
     el(btn,'div',r.when,'muted')
     if(x?.played.length===2)el(btn,'div','→ '+x.played[1].when+(x.played[0].chain===x.played[1].chain?' • wspólny łańcuch':''),'muted')
     if(r.issues.length)el(list,'span',r.issues.join(' · '),'err')
     buttons.push(btn)
   }
 }
 const first=both.find(r=>r.result.hit)||both[0]||rows.find(r=>r.result)
 if(first)open(first,buttons[rows.indexOf(first)],false)
 el(panel,'p','Wyniki zależą od ustawień i budżetu. Jedna potwierdzona aktywacja oznacza, że w odtworzonej części linii wystąpiła tylko jedna reakcja. Brak wyniku nie dowodzi, że linia jest niemożliwa.','muted')
 form.onchange=()=>toast('Wyniki dotyczą poprzednich ustawień. Uruchom próbę ponownie, aby je zaktualizować.')
 trialDefense(v,cache.defense)
}
let trialSamples
async function trialLibrary(){
 modal('Gotowe próby Toon')
 const status=el(c,'p','Wczytuję zapisane symulacje…')
 try{
   if(!trialSamples){
     const bytes=Uint8Array.from(atob($('trials').textContent),s=>s.charCodeAt(0))
     const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
     const index=new Map(base.lines.map(l=>[l.key,l]))
     trialSamples=(await new Response(stream).json()).map(data=>{
       const source=index.get(data.key)
       const tests=data.report.groups.flatMap(g=>g.rows)
       const both=tests.filter(r=>r.result?.played.length===2)
       const hit=both.filter(r=>r.result.hit)
       const counters=data.defense.map(g=>g.best?.independent)
       return {data,source,both:both.length,hit:hit.length,windows:tests.length,counters}
     }).filter(t=>t.source)
   }
   if(!status.isConnected||!$('modal').open)return
   status.textContent='Droll & Lock Bird i D.D. Crow, do trzech okien na kolejność, do sześciu przebiegów na okno. Wybierz linię, aby otworzyć jej zapis.'
   el(c,'p','Obrona podaje liczbę skutecznych źródeł dla obu kolejności zaklęć. W pierwszej zaczyna Raigeki, w drugiej Harpie’s Feather Duster.','muted')
   const filterBy=select(c,[['all','Wszystkie linie'],['full','Pełne pole po obu reakcjach'],['two','Dwa źródła obrony w obu kolejnościach'],['diff','Obrona zależna od kolejności'],['pairs','Wybrane pary']],'Filtr prób Toon')
   const count=el(c,'div',null,'tag')
   const list=el(c,'div',null,'trialrows')
   function refresh(){
     list.replaceChildren()
     for(const t of trialSamples){
       const {data,source,hit,both,windows,counters}=t
       if(!({all:true,full:hit>0,two:counters.every(n=>n===2),diff:counters[0]!==counters[1],pairs:source.opening.length===2})[filterBy.value])continue
       const btn=button(list,'',()=>{
         trialCache.set(source,data)
         close();$('query').value='';filter='Wszystkie'
         openLine(source)
         $('summary').scrollIntoView()
       })
       el(btn,'strong',names(source.opening)+' · '+(source.frames.length-1)+' et.')
       el(btn,'div',names([...end(source).monsters,...end(source).spells]),'muted')
       el(btn,'div','Okna '+windows+' · Obie aktywacje '+both+' · Pełne pole po obu '+hit+' · Obrona '+counters.map(n=>n??'—').join(' / '),hit?'ok':'')
     }
     count.textContent='LINIE  ·  '+list.childElementCount+' / '+trialSamples.length
   }
   filterBy.onchange=refresh
   refresh()
 }catch(e){status.textContent='Błąd odczytu prób • '+e.message}
}
