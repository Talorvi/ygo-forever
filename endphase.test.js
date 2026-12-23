import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {parse,openings,name,card} from './cards.js'
import {search} from './search.js'
import {discover} from './discovery.js'
import {replay,END_STEP} from './decisions.js'
import {lesson,annotate} from './studio-engine.js'
import {followup} from './followup.js'
import {isEndLine,mainLine,lineFile,listFile,manualBrief,undoPicks} from './manual-data.js'
import {manualState,manualLine,manualSteps,manualImport,manualImportList,textDrive,textMarks} from './manual.js'
import {stepMarkdown,stepTexts} from './step-notes.js'
import {plan} from './desktop-plan.js'
import {interactions} from './evaluate.js'
import {createTraining} from './simulator.js'
import {reconstruct,rankRoutes} from './studio-probe.js'
import {probe,RAIGEKI} from './probe-field.js'
import {resilience} from './insight.js'
import {insightReport,insightGuide,insightConfig,insightReason} from './insight-data.js'

const load=file=>parse(readFileSync(file,'utf8'))
test('Talie Branded, Unchained i Skull Servant importują się i silnik wczytuje ich skrypty',()=>{
  const sizes={'branded.ydk':[42,15,15],'unchained.ydk':[40,15,15],'skull-servant.ydk':[40,15,15]}
  for(const [file,size] of Object.entries(sizes)){
    const deck=load(file)
    assert.deepEqual([deck.main.length,deck.extra.length,deck.side.length],size,file)
    // jedno krótkie wyszukiwanie na pierwszym otwarciu: brak błędów skryptów i nieobsłużonych decyzji
    const r=search(deck,openings(deck.main)[0],{budget:1})
    assert.deepEqual(r.issues,[],file)
  }
})

const branded=load('branded.ydk')
const byName=text=>branded.main.find(id=>name(id)===text)
const WHITE=byName('Fallen of the White Dragon'),MERCOURIER=byName('Tri-Brigade Mercourier')
test('Wariant „1.3 • do końca tury” znajduje na Branded linię, w której efekt End Phase wyszukuje kartę, i odtwarza ją w silniku',()=>{
  assert.ok(WHITE&&MERCOURIER)
  const plain=discover(branded,[WHITE],{budget:2,method:'deep'})
  const ended=discover(branded,[WHITE],{budget:2,method:'deep',endTurn:true})
  assert.deepEqual(ended.issues,[])
  // zwykłe 1.3 bez zmian: żadna linia nie ma etapu End Phase i każda kończy w Main Phase
  assert.ok(plain.lines.length&&plain.lines.every(l=>l.end===undefined))
  assert.ok(ended.lines.length&&ended.lines.every(l=>Number.isInteger(l.end)&&l.steps[l.end]===END_STEP))
  assert.equal(ended.runs,plain.runs)
  const before=plain.lines[0],best=ended.lines[0]
  // Main Phase: brak interakcji; po End Phase w ręce Tri-Brigade Mercourier wyszukany efektem z cmentarza
  assert.equal(interactions(before.board).length,0)
  assert.ok(!before.board.hand.includes(MERCOURIER))
  assert.ok(best.board.hand.includes(MERCOURIER))
  assert.ok(best.value>before.value+2,best.value+' > '+before.value)
  assert.ok(interactions(best.board).length>=1)
  assert.ok(best.steps.slice(best.end+1).some(s=>s.label==='Wybierz · '+name(MERCOURIER)))
  for(const l of ended.lines)assert.ok(replay(branded,[WHITE],l))
  // zmienione pole albo pominięty krok End Phase: odtworzenie odrzuca linię
  assert.equal(replay(branded,[WHITE],{...best,board:before.board}),false)
  assert.equal(replay(branded,[WHITE],{...best,steps:best.steps.slice(0,-1)}),false)
  // powtórzenie daje to samo (deterministycznie)
  const again=discover(branded,[WHITE],{budget:2,method:'deep',endTurn:true})
  assert.deepEqual(again.lines.map(l=>[l.steps.map(s=>s.label),l.board]),ended.lines.map(l=>[l.steps.map(s=>s.label),l.board]))
})
test('Zapis linii do końca tury: etap End Phase po etapach Main Phase, opisy kroków, część Main Phase dla starszych zadań',()=>{
  const best=discover(branded,[WHITE],{budget:2,method:'deep',endTurn:true}).lines[0]
  const route=lesson(branded,[WHITE],best)
  assert.ok(isEndLine(route))
  assert.equal(route.end,best.end)
  assert.equal(route.picks.length,best.steps.length)
  const stage=route.frames.at(-2),last=route.frames.at(-1)
  assert.equal(stage.phase,'end')
  assert.ok(route.frames.slice(0,-2).every(f=>f.phase===undefined&&f.moves.length))
  assert.ok(stage.moves.includes('Wybierz · '+name(MERCOURIER)))
  assert.equal(stage.notes.length,stage.moves.length)
  assert.ok(stage.notes.every(Boolean))
  assert.deepEqual(last.moves,[])
  assert.deepEqual(last.hand,best.board.hand)
  assert.ok(last.hand.length>stage.hand.length)
  assert.ok(!stage.hand.includes(MERCOURIER))
  // przebieg combo: etap End Phase nazwany w liście kroków
  const text=stepMarkdown(route.frames.slice(0,-1),id=>({name:name(id)}))
  assert.ok(text.some(row=>/^\d+\. End Phase • /.test(row)))
  // opisy do zapisu bez notatek (starsza ścieżka „describe”) odtwarzają tę samą linię
  const told=annotate(branded,{opening:route.opening,picks:route.picks,end:route.end,frames:route.frames.map(f=>({moves:f.moves}))})
  assert.deepEqual(told.notes,route.frames.map(f=>f.notes))
  assert.throws(()=>annotate(branded,{opening:route.opening,picks:route.picks,frames:route.frames.map(f=>({moves:f.moves}))}))
  // część Main Phase: zwykła linia w dotychczasowym formacie, z której działa symulacja tury 3 i plik linii
  const main=mainLine(route)
  assert.equal(main.end,undefined)
  assert.deepEqual(main.picks,route.picks.slice(0,route.end))
  assert.equal(main.frames.length,route.frames.length-1)
  assert.deepEqual([main.frames.at(-1).moves,main.frames.at(-1).phase],[[],undefined])
  assert.deepEqual(main.frames.at(-1).hand,stage.hand)
  const told2=annotate(branded,{opening:main.opening,picks:main.picks,frames:main.frames.map(f=>({moves:f.moves}))})
  assert.deepEqual(told2.notes.slice(0,-1),route.frames.slice(0,-2).map(f=>f.notes))
  assert.equal(followup(branded,main).issue,undefined)
  // plik linii zachowuje całą linię razem z polem end
  assert.deepEqual([lineFile(branded,{...route,key:'k'}).picks,lineFile(branded,{...route,key:'k'}).end],[route.picks,route.end])
  assert.equal(lineFile(branded,{...main,key:'k'}).end,undefined)
  // linia bez etapu End Phase przechodzi przez mainLine bez zmian
  assert.equal(mainLine(main),main)
})
test('Kolejka desktop: wariant do końca tury to znacznik end przy metodzie 1.3, a stare zadania mają ten sam plan',()=>{
  const scan={kind:'scan',ydk:readFileSync('branded.ydk','utf8'),title:'Branded',budget:2,threads:1,scope:'solo'}
  assert.equal(plan({...scan,deep:true}).end,undefined)
  assert.equal(plan({...scan,deep:true,end:true}).end,true)
  assert.equal(plan({...scan,end:true}).end,undefined)
  const {end,...rest}=plan({...scan,deep:true,end:true})
  assert.deepEqual(rest,plan({...scan,deep:true}))
})

// Trening z AI: End Phase własnej tury AI. Talia Branded po obu stronach, AI zaczyna, gracz pasuje. untimed: przeszukiwania
// kończy limit rozgrywek i decyzji, a nie zegar, więc przebieg jest powtarzalny.
const HIGH=byName('Branded in High Spirits'),CARTESIA=byName('Blazing Cartesia, the Virtuous')
function aiTurn(more={}){
  const game=createTraining({ai:branded,player:branded,seed:4,library:[],turns:1,first:'ai',level:'fast',untimed:true,...more})
  const seen=[]
  try{
    let state=game.begin()
    const hand=game.peek().hand
    if(state.status==='ready')state=game.step(true)
    for(let n=0;n<4000&&(state.status==='reaction'||state.status==='step');n++){
      // To, co w tej chwili dostaje gracz, obok ukrytej ręki AI (tylko do testu).
      seen.push({text:JSON.stringify([state,game.view(),game.log()]),phase:game.info().phase,view:game.view().ai,hidden:game.peek()})
      state=state.status==='reaction'?game.answer(state.options.find(o=>o.pass).id,true):game.step(true)
    }
    const log=game.log()
    return {state,hand,seen,log,board:game.board(),stats:game.stats().ai,lines:game.lines(),fault:game.fault(),
      found:game.trace().filter(x=>x.ev==='endphase'),ep:log.filter(e=>!e.rival&&e.phase===512&&e.ep&&!e.thought).map(e=>e.label),
      said:log.filter(e=>e.thought&&e.ep).map(e=>e.label),main:log.filter(e=>e.phase!==512)}
  }finally{game.close()}
}
test('AI w End Phase: poza linią sprawdza opcjonalne efekty w kopiach pojedynku i kończy turę z lepszym polem i ręką niż przy odmowie',()=>{
  // Rozdanie, w którym End Phase ma po co sięgnąć do talii, wychodzi przy fair:false (Main Phase ułożona na prawdziwej kolejności talii).
  // Tryb domyślny sprawdza następny test.
  const known={fair:false},on=aiTurn(known),off=aiTurn({...known,endPhase:false})
  for(const r of [on,off])assert.deepEqual([r.state,r.fault],[{status:'handed',issue:null},null])
  assert.ok([WHITE,HIGH,CARTESIA].every(id=>on.hand.includes(id)))
  // Ten sam przebieg do końca Main Phase: różni się tylko End Phase.
  assert.deepEqual(on.hand,off.hand)
  assert.deepEqual(on.main,off.main)
  // Odmowa: żadnego przeglądu, żadnej aktywacji w End Phase.
  assert.deepEqual([off.found,off.ep,off.said,off.stats.endRuns],[[],[],[],0])
  // Przegląd: w limicie rozgrywek poziomu Szybki (12 plus rozgrywka odniesienia), ocena po turze wyższa niż przy odmowie.
  assert.equal(on.found.length,1)
  const [found]=on.found
  assert.equal(found.kind,'search')
  assert.ok(found.runs>1&&found.runs<=13,String(found.runs))
  assert.ok(found.value>found.base+1,found.value+' > '+found.base)
  assert.deepEqual([on.stats.endChecks,on.stats.endRuns,on.stats.endGains],[1,found.runs,1])
  // Przebieg pokazuje, co AI aktywowało w End Phase, tak jak inne jego ruchy.
  assert.deepEqual(on.said,['AI aktywuje efekty w End Phase: ocena pola po turze rośnie'])
  assert.ok(on.ep.some(l=>l.includes('The Dragon that Devours the Dogma')),on.ep.join(' ; '))
  assert.ok(on.ep.includes('Wybierz · '+name(MERCOURIER)),on.ep.join(' ; '))
  // Pole i ręka po turze: Mercourier w ręce to dodatkowa interakcja; przy odmowie ręka jest pusta.
  assert.ok(on.board.hand.includes(MERCOURIER)&&!off.board.hand.includes(MERCOURIER))
  assert.ok(on.board.hand.length>off.board.hand.length)
  assert.ok(interactions(on.board).length>interactions(off.board).length)
  assert.deepEqual([on.board.monsters,on.board.spells],[off.board.monsters,off.board.spells])
  // Powtarzalność bez zegara: to samo ziarno daje ten sam przebieg i tyle samo rozgrywek.
  const again=aiTurn(known)
  assert.deepEqual([again.log,again.found],[on.log,on.found])
  // Ukryta informacja: inna talia gracza (inna ręka i talia, których AI nie widzi) nie zmienia żadnej decyzji AI.
  const other=aiTurn({...known,player:load('toon.ydk')})
  assert.deepEqual(other.log.filter(e=>!e.rival),on.log.filter(e=>!e.rival))
  // Widok gracza w End Phase: ręka AI to sama liczba kart, a wyszukana karta jest jawna dopiero we wpisie o wyszukaniu.
  const late=on.seen.filter(s=>s.phase===512)
  assert.ok(late.length>0)
  for(const s of on.seen){
    assert.equal(s.view.hand,s.hidden.hand.length)
    // Kod karty w ręce AI tylko dla karty pokazanej graczowi (potwierdzenie wyszukanej karty); reszta to zera.
    assert.ok(s.view.cards.every((c,i)=>c===0||s.view.peek[i]>0))
    assert.ok(s.view.cards.filter(Boolean).length<s.hidden.hand.length||!s.hidden.hand.length||s.view.cards.every(Boolean)===s.view.peek.every(Boolean))
    for(const key of ['deck','extra'])assert.equal(typeof s.view[key],'number')
  }
  // (gra z inną talią gracza: w lustrzanej gracz ma własną kopię tej karty)
  const before=other.seen.filter(s=>!s.text.includes('Wybierz · '+name(MERCOURIER)))
  assert.ok(before.length&&before.every(s=>!s.text.includes(String(MERCOURIER))))
})
test('AI w End Phase bez wiedzy o kolejności talii: przegląd dalej poprawia ocenę, a ukryte karty gracza nie zmieniają decyzji',()=>{
  const on=aiTurn(),off=aiTurn({endPhase:false})
  for(const r of [on,off])assert.deepEqual([r.state,r.fault],[{status:'handed',issue:null},null])
  assert.deepEqual(on.main,off.main)
  const [found]=on.found
  assert.ok(found.value>found.base+1,found.value+' > '+found.base)
  // Karta wybrana z talii w End Phase jest po turze w ręce, a przy odmowie jej tam nie ma.
  const taken=on.ep.filter(l=>l.startsWith('Wybierz · ')).map(l=>l.slice('Wybierz · '.length)),held=b=>b.hand.map(name)
  assert.ok(taken.some(n=>held(on.board).includes(n)&&!held(off.board).includes(n)),on.ep.join(' ; '))
  assert.ok(on.board.hand.length>off.board.hand.length)
  assert.deepEqual([on.board.monsters,on.board.spells],[off.board.monsters,off.board.spells])
  const other=aiTurn({player:load('toon.ydk')})
  assert.deepEqual(other.log.filter(e=>!e.rival),on.log.filter(e=>!e.rival))
})
test('AI w End Phase: linia z biblioteki z polem end jest odtwarzana razem z decyzjami End Phase, a jej nazwa nie trafia do przebiegu',()=>{
  const hand=aiTurn({endPhase:false}).hand
  const raw=discover(branded,hand,{budget:2,method:'deep',endTurn:true}).lines[0],route=lesson(branded,hand,raw)
  assert.ok(isEndLine(route))
  const moves=route.frames.at(-2).moves.filter(m=>!/^(Pas$|Strefa |Pozycja )/.test(m))
  assert.ok(moves.length>=2&&moves.includes('Wybierz · '+name(MERCOURIER)))
  const line={key:'tajna-linia-do-konca-tury',opening:route.opening,picks:route.picks,end:route.end,score:10}
  // Linia grana jako linia (bez planu z przeszukiwania): AI przechodzi jej Main Phase i odtwarza End Phase krok po kroku.
  const on=aiTurn({library:[line],whole:false}),off=aiTurn({library:[line],whole:false,endPhase:false})
  for(const r of [on,off])assert.deepEqual([r.state,r.fault],[{status:'handed',issue:null},null])
  assert.equal(on.lines[0].line.key,line.key)
  assert.equal(on.found[0].kind,'line')
  assert.ok(on.found[0].value>on.found[0].base)
  assert.deepEqual(on.said,['AI odtwarza decyzje End Phase swojej linii'])
  assert.deepEqual(on.ep,moves)
  assert.deepEqual(off.ep,[])
  assert.ok(on.board.hand.length>off.board.hand.length)
  assert.ok(interactions(on.board).length>interactions(off.board).length)
  // Nazwa linii: stan, widok i przebieg, które dostaje gracz, nie zawierają klucza linii (spis linii odsłania go osobną regułą,
  // dopiero gdy wszystkie karty otwarcia były jawne), a wpis o End Phase nie wymienia żadnej karty.
  assert.ok(on.seen.length&&on.seen.every(s=>!s.text.includes(line.key)))
  // Ta sama linia bez pola end to dotychczasowa linia Main Phase: AI ją gra, a End Phase rozstrzyga przegląd wariantów.
  const {end,...plain}=line
  const main=aiTurn({library:[{...plain,picks:line.picks.slice(0,end)}],whole:false})
  assert.equal(main.lines[0].line.key,line.key)
  assert.equal(main.found[0].kind,'search')
  assert.ok(main.found[0].value>main.found[0].base)
  // Plan tury na całej ręce (ustawienie domyślne) z tą linią w bibliotece: End Phase też kończy się zyskiem.
  const whole=aiTurn({library:[line]})
  assert.deepEqual(whole.state,{status:'handed',issue:null})
  assert.ok(whole.found[0].value>whole.found[0].base&&whole.ep.length>0)
})

// „Własne combo” prowadzone przez End Phase (krok END_STEP), zapis w formacie linii z polem end, eksport i import.
const solved=()=>lesson(branded,[WHITE],discover(branded,[WHITE],{budget:2,method:'deep',endTurn:true}).lines[0])
const DOGMA_YES='The Dragon that Devours the Dogma · Tak',TURN='Zakończ turę (End Phase)'
// Prowadzi linię tak jak gracz: po jednej decyzji, wybory wymuszone silnik dogrywa sam.
function lead(route,until=route.picks.length){
  let s=manualState(branded,[WHITE])
  for(let n=0;n<200&&s.picks.length<until&&!s.over;n++){
    const at=s.picks.length,turn=at===route.end
    if(turn)assert.equal(s.prompt.toEnd,route.picks[at])
    const end=turn?at:s.end
    s=manualState(branded,[WHITE],[...s.picks,route.picks[at]],end)
  }
  return s
}
test('Własne combo przez End Phase: krok „Zakończ turę”, decyzje End Phase klikane jak zwykłe kroki, zapis z polem end i etapem END PHASE',()=>{
  const route=solved(),start=manualState(branded,[WHITE])
  // Przed pierwszą akcją nie ma ani końca linii, ani końca tury.
  assert.deepEqual([start.canEnd,start.prompt.toEnd,start.end,start.over],[false,null,null,false])
  const main=lead(route,route.end)
  assert.deepEqual(main.picks,route.picks.slice(0,route.end))
  // Swobodna decyzja Main Phase: krok przejścia to wybór o numerze „liczba opcji”, którego nie ma na liście opcji.
  assert.ok(main.prompt.idle&&main.canEnd&&main.end===null)
  assert.equal(main.prompt.toEnd,main.prompt.options.length)
  assert.ok(!main.prompt.options.some(o=>o.label===TURN))
  // Po kroku przejścia: pytanie End Phase z opcjami silnika, w przebiegu wiersz kroku END PHASE.
  const asked=manualState(branded,[WHITE],[...main.picks,main.prompt.toEnd],main.picks.length)
  assert.equal(asked.end,route.end)
  assert.deepEqual([asked.trail[route.end].label,asked.trail[route.end].end,asked.trail[route.end].idle],[TURN,true,true])
  assert.ok(!asked.prompt.idle&&!asked.over&&asked.prompt.toEnd===null&&asked.canEnd)
  assert.ok(asked.prompt.title.startsWith('End Phase • '),asked.prompt.title)
  assert.deepEqual(asked.prompt.options.map(o=>o.label),[DOGMA_YES,'The Dragon that Devours the Dogma · Nie'])
  assert.ok(asked.trail.slice(route.end+1).every(t=>t.late&&t.forced))
  // Kliknięte decyzje End Phase prowadzą do końca tury: pole po End Phase z wyszukaną kartą w ręce.
  const over=lead(route)
  assert.deepEqual(over.picks,route.picks)
  assert.deepEqual([over.over,over.end,over.canEnd,over.prompt.options,over.prompt.toEnd],[true,route.end,true,[],null])
  assert.ok(over.frame.hand.includes(MERCOURIER)&&!main.frame.hand.includes(MERCOURIER))
  assert.ok(over.trail.some(t=>t.late&&!t.forced&&t.label===DOGMA_YES))
  assert.ok(over.trail.some(t=>t.late&&t.label==='Wybierz · '+name(MERCOURIER)))
  // Zapis: ten sam format co linia solvera do końca tury, pochodzenie „wprowadzona ręcznie”.
  const {line}=manualLine(branded,[WHITE],over.picks,undefined,null,over.end)
  assert.ok(isEndLine(line))
  assert.deepEqual([line.end,line.picks,line.tags,line.source],[route.end,route.picks,['manual'],{kind:'manual'}])
  assert.deepEqual(line.frames.map(f=>[f.phase,f.moves]),route.frames.map(f=>[f.phase,f.moves]))
  assert.equal(line.frames.at(-2).phase,'end')
  assert.ok(line.frames.at(-1).hand.includes(MERCOURIER))
  assert.ok(replay(branded,[WHITE],{steps:manualSteps(branded,[WHITE],line.picks,line.end).steps,board:manualSteps(branded,[WHITE],line.picks,line.end).board,end:line.end}))
  // Odtworzenie zapisu („Prowadź dalej”): ten sam stan końca tury.
  const again=manualState(branded,[WHITE],line.picks,line.end)
  assert.deepEqual([again.over,again.frame.hand,again.trail.map(t=>t.label)],[true,over.frame.hand,over.trail.map(t=>t.label)])
  // Część Main Phase tej linii to zwykła linia, jak dotąd.
  assert.deepEqual(mainLine(line).picks,main.picks)
})
test('Własne combo: „Zakończ linię tutaj” działa w Main Phase i w trakcie End Phase, cofanie zdejmuje krok przejścia',()=>{
  const route=solved(),main=lead(route,route.end)
  // Main Phase: linia bez pola end, jak dotąd.
  const plain=manualLine(branded,[WHITE],main.picks).line
  assert.deepEqual([plain.end,isEndLine(plain),plain.picks],[undefined,false,main.picks])
  assert.ok(plain.frames.every(f=>!f.phase))
  // W trakcie End Phase (pytanie o efekt jeszcze bez odpowiedzi): reszta dogrywa się odmową i linia kończy się z turą.
  const asked=manualState(branded,[WHITE],[...main.picks,main.prompt.toEnd],main.picks.length)
  const early=manualLine(branded,[WHITE],asked.picks,undefined,null,asked.end).line
  assert.ok(isEndLine(early)&&early.end===route.end&&early.picks.length>asked.picks.length)
  assert.deepEqual(early.picks.slice(0,asked.picks.length),asked.picks)
  assert.equal(early.frames.at(-2).phase,'end')
  assert.ok(early.frames.at(-2).moves.includes('The Dragon that Devours the Dogma · Nie'))
  assert.ok(!early.frames.at(-1).hand.includes(MERCOURIER))
  assert.notEqual(early.key,plain.key)
  // Po jednej klikniętej decyzji End Phase („Tak”) zapis zachowuje ją, a wybór karty dogrywa pierwsza opcja.
  const yes=manualState(branded,[WHITE],[...asked.picks,0],asked.end)
  assert.ok(!yes.over&&yes.prompt.options.length>1)
  const mid=manualLine(branded,[WHITE],yes.picks,undefined,null,yes.end).line
  assert.ok(mid.frames.at(-2).moves.includes(DOGMA_YES)&&mid.frames.at(-1).hand.length>early.frames.at(-1).hand.length)
  // Bez kroku przejścia zapis urwany w End Phase nie istnieje, a zły indeks kroku jest odrzucany.
  assert.throws(()=>manualLine(branded,[WHITE],asked.picks),/nie ma opcji|nie jest legalna/)
  assert.throws(()=>manualState(branded,[WHITE],main.picks,main.picks.length),/Nieprawidłowy zapis/)
  assert.throws(()=>manualState(branded,[WHITE],asked.picks,0),/nie można zakończyć tury/)
  assert.throws(()=>manualSteps(branded,[WHITE],asked.picks,asked.end),/nie dochodzi do końca End Phase/)
  // Cofnięcie: z końca tury do ostatniej własnej decyzji End Phase, potem przed krok przejścia (znów Main Phase).
  const over=lead(route)
  const back=undoPicks(over)
  assert.ok(back.length<over.picks.length&&back.length>over.end)
  const late=manualState(branded,[WHITE],back,over.end)
  assert.ok(!late.over&&late.end===over.end&&!late.prompt.idle)
  const before=manualState(branded,[WHITE],over.picks.slice(0,over.end))
  assert.deepEqual([before.end,before.prompt.idle,before.prompt.toEnd!=null,before.picks],[null,true,true,main.picks])
})
test('Lista combo (JSON v2), plik linii i import tekstowy zachowują pole end, a zapisy bez end działają jak dotąd',()=>{
  const route=solved(),over=lead(route)
  const ended=manualLine(branded,[WHITE],over.picks,undefined,{title:'Do końca tury',remarks:[[0,'start']]},over.end).line
  const plain=manualLine(branded,[WHITE],over.picks.slice(0,over.end)).line
  const stage=ended.frames.at(-2),mainMoves=ended.frames.slice(0,-2).flatMap(f=>f.moves).length
  // Eksport listy: linia do końca tury niesie end i endMove, zwykła linia ma zapis bez tych pól.
  const file=JSON.parse(JSON.stringify(listFile(branded,'Branded',[ended,plain])))
  assert.deepEqual([file.kind,file.version,file.lines.length],['lines',2,2])
  const [a,b]=file.lines
  assert.deepEqual([a.end,a.endMove,a.picks,a.name],[ended.end,mainMoves,ended.picks,'Do końca tury'])
  assert.deepEqual(a.moves,ended.frames.flatMap(f=>f.moves))
  assert.deepEqual(a.moves.slice(mainMoves),stage.moves)
  assert.ok(!a.moves.includes(TURN))
  assert.deepEqual(a.field.monsters,ended.frames.at(-1).monsters.filter(Boolean).sort((x,y)=>x-y))
  assert.ok(!('end' in b)&&!('endMove' in b))
  assert.deepEqual(b.picks,plain.picks)
  // Ponowny import listy: obie linie wracają, pierwsza z etapem End Phase i polem po End Phase.
  const back=manualImportList(branded,file)
  assert.deepEqual(back.results.map(r=>[r.ok,r.how]),[[true,'exact'],[true,'exact']])
  const [x,y]=back.results.map(r=>r.line)
  assert.deepEqual([x.end,x.picks,x.title,x.remarks,x.source.kind,x.source.was],[ended.end,ended.picks,'Do końca tury',[[0,'start']],'import','manual'])
  assert.deepEqual(x.frames.map(f=>[f.phase,f.moves,f.hand]),ended.frames.map(f=>[f.phase,f.moves,f.hand]))
  assert.ok(isEndLine(x)&&x.frames.at(-2).phase==='end'&&x.frames.at(-1).hand.includes(MERCOURIER))
  assert.deepEqual([y.end,y.picks,isEndLine(y)],[undefined,plain.picks,false])
  // Drugi obieg eksportu i importu daje ten sam zapis.
  const twice=manualImportList(branded,JSON.parse(JSON.stringify(listFile(branded,'Branded',[x,y]))))
  assert.deepEqual(twice.results.map(r=>[r.line.end,r.line.picks]),[[x.end,x.picks],[y.end,y.picks]])
  // Uszkodzony zapis: bez pola end linia urywa się w End Phase, zły indeks nie przechodzi.
  const {end,endMove,...cut}=a
  const bad=manualImportList(branded,{...file,lines:[cut,{...a,end:a.end-1},{...a,end:a.picks.length},{...a,end:'x'}]})
  assert.deepEqual(bad.results.map(r=>r.ok),[false,false,false,false])
  assert.deepEqual(bad.results.map(r=>r.code),['illegal','illegal','format','format'])
  // Inna lista talii i przesunięte wybory: import po etykietach przechodzi przez End Phase dzięki endMove.
  const other={...file,deck:{...file.deck,main:file.deck.main.slice().reverse()},lines:[{...a,picks:a.picks.map((p,i)=>i===0?p+1:p)}]}
  const adapted=manualImportList(branded,other).results[0]
  assert.deepEqual([adapted.ok,adapted.how,adapted.line?.end,adapted.line?.picks],[true,'adapted',ended.end,ended.picks])
  // Plik pojedynczej linii.
  const single=JSON.parse(JSON.stringify(lineFile(branded,ended)))
  assert.deepEqual([single.end,single.picks,single.frames.length],[ended.end,ended.picks,ended.frames.length])
  const one=manualImport(branded,JSON.stringify(single)).line
  assert.deepEqual([one.end,one.picks,one.frames.at(-2).phase],[ended.end,ended.picks,'end'])
  const old=JSON.parse(JSON.stringify(lineFile(branded,plain)))
  assert.ok(!('end' in old))
  assert.deepEqual([manualImport(branded,old).line.end,manualImport(branded,old).line.picks],[undefined,plain.picks])
  assert.throws(()=>manualImport(branded,{...single,end:undefined}),/nie ma opcji|nie jest legalna|Rozbieżność/)
  // Zadanie „Ranking linii” dostaje całą linię razem z krokiem End Phase; plan kolejki sprawdza ten krok.
  assert.deepEqual(manualBrief([ended]).map(l=>[l.picks,l.end]),[[ended.picks,ended.end]])
  assert.ok(!('end' in manualBrief([{...ended,end:undefined}])[0]))
  const job={kind:'insight',scope:'solo',threads:1,budget:2,ydk:readFileSync('branded.ydk','utf8')}
  assert.equal(plan({...job,manual:manualBrief([ended])}).manual[0].end,ended.end)
  assert.throws(()=>plan({...job,manual:[{...manualBrief([ended])[0],end:ended.picks.length}]}),/End Phase/)
  assert.deepEqual([plan({...job,end:true}).end,plan(job).end],[true,undefined])
  // Import tekstowy: krok „End Phase: …” przechodzi do End Phase, a postęp i zapis niosą pole end.
  const texts=[...ended.frames.slice(0,-2).flatMap(f=>f.moves),'End Phase: '+stage.moves.join(', ')]
  let r=textDrive(branded,[WHITE],texts)
  for(let n=0;n<80&&!r.state.over;n++){
    // Gdzie tekst nie rozstrzyga, gracz klika to samo co w linii (krok przejścia to wybór „liczba opcji”).
    const at=r.picks.length,pick=at===ended.end?r.state.prompt.toEnd:ended.picks[at]
    r=textDrive(branded,[WHITE],texts,{picks:r.picks,meta:r.meta,cur:r.cur,end:r.end,pick})
  }
  assert.ok(r.state.over)
  assert.deepEqual([r.end,r.picks,r.state.end],[ended.end,ended.picks,ended.end])
  assert.ok(['text','manual'].includes(r.meta[ended.end].how))
  assert.equal(r.meta[ended.end].step,texts.length-1)
  // Wskaźnik tekstu na kroku „End Phase: …” w swobodnej decyzji Main Phase: przejście wykonuje się samo, z tekstu.
  const auto=textDrive(branded,[WHITE],texts,{picks:ended.picks.slice(0,ended.end),cur:texts.length-1})
  assert.deepEqual([auto.end,auto.meta[ended.end].how,auto.state.end],[ended.end,'text',ended.end])
  assert.deepEqual(auto.picks.slice(0,ended.end+1),ended.picks.slice(0,ended.end+1))
  // Wznowienie z zapisanego postępu (kolejne kliknięcie w prowadzeniu z tekstu) zachowuje krok przejścia.
  const resumed=textDrive(branded,[WHITE],texts,{picks:r.picks,meta:r.meta,cur:r.cur,end:r.end})
  assert.deepEqual([resumed.end,resumed.picks,resumed.state.over],[r.end,r.picks,true])
  const typed=manualLine(branded,[WHITE],r.picks,{kind:'text'},{title:'Z tekstu',marks:textMarks(texts,r.meta)},r.end).line
  assert.deepEqual([typed.end,typed.picks,typed.source.kind,typed.title],[ended.end,ended.picks,'text','Z tekstu'])
  assert.ok(typed.remarks.some(([,t])=>t.includes('End Phase: ')))
  assert.ok(typed.frames.at(-2).remarks?.some(t=>t?.includes('End Phase: ')))
  // Tekst bez End Phase prowadzi jak dotąd: bez pola end.
  const short=textDrive(branded,[WHITE],texts.slice(0,1))
  assert.deepEqual([short.end,short.state.end,short.state.over],[null,null,false])
})

test('Ranking linii: linia do końca tury liczona od pola po End Phase, handtrapy na części Main Phase',()=>{
  const ECCLESIA=byName('Dogmatika Ecclesia, the Virtuous'),FLEUR=byName('Dogmatika Fleurdelis, the Knighted')
  const found=discover(branded,[ECCLESIA],{budget:6,method:'deep',endTurn:true})
  const full=found.lines.map(l=>lesson(branded,[ECCLESIA],l)).find(l=>l.frames.at(-1).monsters.includes(FLEUR)&&!l.frames.at(-2).monsters.includes(FLEUR))
  assert.ok(full&&isEndLine(full))
  const main=mainLine(full)
  // Odtworzenie razem z decyzjami End Phase: pole po End Phase i osobno część Main Phase.
  const raw=reconstruct(branded,full)
  assert.equal(raw.end,full.end)
  assert.equal(raw.steps.length,full.picks.length)
  assert.deepEqual(raw.board.monsters,full.frames.at(-1).monsters)
  assert.deepEqual([raw.main.steps.length,raw.main.board],[full.end,reconstruct(branded,main).board])
  assert.equal(reconstruct(branded,main).main,undefined)
  // Zaklęcie rywala w jego turze trafia w pole po End Phase, a nie w pole końca Main Phase.
  const hit=probe(branded,[ECCLESIA],raw,RAIGEKI,false),old=probe(branded,[ECCLESIA],reconstruct(branded,main),RAIGEKI,false)
  assert.ok(hit.before.monsters.includes(FLEUR)&&!old.before.monsters.includes(FLEUR))
  assert.equal(hit.before.hand.length,full.frames.at(-1).hand.length)
  const rate=line=>{
    const s=resilience(branded,line,{traps:3,routes:1,search:12}),key='k'
    const cards=Object.fromEntries(line.frames.flatMap(f=>[...f.monsters,...f.spells]).map(id=>[id,{name:name(id),text:card(id).text}]))
    const lines=[{...line,key,next:s.routes[0].next}]
    const entry={key,opening:line.opening,runs:s.runs,warnings:s.warnings,routes:s.routes.map(({line:l,next,index,...rest})=>{
      if(index)lines.push({...l,key:key+'~'+index,next})
      return {index,key:index?key+'~'+index:key,...rest}
    })}
    return {s,row:insightReport({title:'t',deck:branded,cards,lines,insight:{version:1,config:{},entries:[entry]}}).rows[0]}
  }
  const a=rate(full),b=rate(main)
  // Pole, interakcje, ręka i długość z pola po End Phase; obrona pola sprawdzona na polu po End Phase.
  assert.deepEqual(a.row.field,[...full.frames.at(-1).monsters,...full.frames.at(-1).spells])
  assert.ok(a.row.detail.interaction.length>b.row.detail.interaction.length,a.row.detail.interaction.length+' > '+b.row.detail.interaction.length)
  assert.ok(a.row.parts.field>b.row.parts.field)
  assert.equal(a.row.detail.hand,full.frames.at(-1).hand.length)
  assert.equal(a.row.detail.decisions,full.frames.reduce((n,f)=>n+f.moves.length,0))
  assert.ok(a.row.detail.decisions>b.row.detail.decisions)
  assert.ok(a.row.detail.defended&&a.row.detail.sources.every(Number.isInteger),JSON.stringify(a.s.routes[0].defense))
  assert.equal(a.row.detail.goal,a.row.field.length)
  // Handtrapy działają w Main Phase: te same okna i wyniki co dla części Main Phase.
  assert.deepEqual(a.row.traps.map(t=>[t.trap,t.status,t.total,t.windows]),b.row.traps.map(t=>[t.trap,t.status,t.total,t.windows]))
  // Inne drogi tylko z tą samą końcówką End Phase, każda jako linia do końca tury z tym samym polem po End Phase.
  for(const r of a.s.routes.slice(1)){
    assert.ok(isEndLine(r.line))
    assert.deepEqual(r.line.frames.at(-1).monsters,full.frames.at(-1).monsters)
  }
})
const EXPECTED_TOON='[[0,[[14558127,"closed",0,0],[10045474,"held",2,0],[97268402,"held",2,0]],[[1,0,0],[1,0,0]]]]'
test('Ranking linii: linie bez End Phase dają te same wyniki co przed zmianą (toon.ydk)',()=>{
  const toon=load('toon.ydk')
  const opening=openings(toon.main).filter(h=>h.length===1)[0]
  const line=lesson(toon,opening,discover(toon,opening,{budget:2,width:4}).lines[0])
  assert.equal(reconstruct(toon,line).main,undefined)
  const s=resilience(toon,line,{traps:3,routes:1,search:12})
  assert.ok(s.routes.every(r=>!r.line||!isEndLine(r.line)))
  // Odcisk policzony na kodzie sprzed zmiany (91a938d): skrypt .gg/endphase3/d3.mjs, pierwsze otwarcie solo toon.ydk.
  assert.equal(JSON.stringify(s.routes.map(r=>[r.index,r.traps.map(t=>[t.trap,t.status,t.total,t.misses]),r.defense?.map?.(g=>[g.verified,g.best?.independent,g.preserved?.kept])])),EXPECTED_TOON)
})
test('Poradnik nauki: linia do końca tury opisuje etap End Phase i podaje pole po End Phase jako cel',()=>{
  const ECCLESIA=byName('Dogmatika Ecclesia, the Virtuous'),FLEUR=byName('Dogmatika Fleurdelis, the Knighted')
  const found=discover(branded,[ECCLESIA],{budget:6,method:'deep',endTurn:true})
  const full=found.lines.map(l=>lesson(branded,[ECCLESIA],l)).find(l=>l.frames.at(-1).monsters.includes(FLEUR)&&!l.frames.at(-2).monsters.includes(FLEUR))
  const main=mainLine(full),cards={}
  for(const id of full.frames.flatMap(f=>[...f.monsters,...f.spells,...f.hand,...f.grave]))cards[id]={name:name(id),text:card(id).text}
  // Kolejność nauki bierze jedną linię na otwarcie: osobny poradnik dla całej linii i dla jej części Main Phase.
  const guideOf=(key,line,end)=>{
    const s=resilience(branded,line,{traps:3,routes:0,search:12,defense:false})
    const entries=[{key,opening:line.opening,runs:s.runs,warnings:s.warnings,routes:s.routes.map(({line:l,next,index,...rest})=>({index,key,...rest}))}]
    const data={title:'Branded',deck:branded,cards,lines:[{...line,key,next:s.routes[0].next}],insight:{version:1,config:{budget:6,scope:'solo',traps:3,routes:0,search:12,defense:false,...(end?{end:true}:{})},entries}}
    const report=insightReport(data),guide=insightGuide(data,report,20)
    return {data,report,guide,part:guide.slice(guide.indexOf('### 1. ')).split('\n### ')[0]}
  }
  const one=guideOf('koniec',full,true),other=guideOf('main',main,false)
  const ended=one.report.rows[0],own=one.part
  assert.ok(own,'sekcja linii do końca tury w poradniku')
  const stage=full.frames.at(-2)
  assert.ok(own.includes('Cel linii • pole po End Phase • '+ended.field.map(name).join(' + ')))
  assert.ok(own.includes('Pole na końcu Main Phase • '+name(ECCLESIA)))
  assert.ok(own.includes('#### End Phase'))
  for(const s of stepTexts(stage.moves,stage.notes,id=>({name:name(id)}),160))assert.ok(own.includes(s),s)
  assert.ok(own.includes('Pole po End Phase (cel linii) • '+name(FLEUR)))
  assert.ok(own.includes('Ręka po End Phase • ')&&own.includes('Handtrapy działają w Main Phase'))
  // Kroki Main Phase bez etapu End Phase w numerowanej liście (ten ma własną sekcję).
  assert.ok(!/^\d+\. End Phase • /m.test(own))
  // Część Main Phase tej samej linii: dotychczasowy opis.
  const plain=other.part
  assert.ok(plain.includes('Pole po sekwencji • '+name(ECCLESIA))&&!plain.includes('#### End Phase')&&plain.includes('Ręka po combo • '))
  assert.ok(one.guide.includes('Main Phase 1 (linie do końca tury: także End Phase)')&&!other.guide.includes('End Phase)'))
  assert.ok(insightConfig(one.data.insight.config).includes('do końca tury')&&!insightConfig(other.data.insight.config).includes('do końca tury'))
  assert.ok(insightReason(one.data,one.report,one.report.first).some(s=>s.startsWith('Pole po End Phase • ')))
  assert.ok(insightReason(other.data,other.report,other.report.first).some(s=>s.startsWith('Pole • ')))
})
test('Tura 3: linia do końca tury startuje od pola po End Phase, bez drugiego przejścia przez End Phase',()=>{
  const ECCLESIA=byName('Dogmatika Ecclesia, the Virtuous'),FLEUR=byName('Dogmatika Fleurdelis, the Knighted')
  const full=discover(branded,[ECCLESIA],{budget:6,method:'deep',endTurn:true}).lines.map(l=>lesson(branded,[ECCLESIA],l))
    .find(l=>l.frames.at(-1).monsters.includes(FLEUR)&&!l.frames.at(-2).monsters.includes(FLEUR))
  const after=followup(branded,full),before=followup(branded,mainLine(full))
  assert.deepEqual([after.issue,before.issue],[undefined,undefined])
  // Fleurdelis z efektu End Phase stoi na polu na początku tury 3; część Main Phase (odmowa w End Phase) jej nie ma.
  assert.ok(after.board.monsters.includes(FLEUR)&&!before.board.monsters.includes(FLEUR))
  assert.ok(Number.isInteger(after.options))
  // Linia Fallen of the White Dragon: Tri-Brigade Mercourier wyszukany w End Phase jest w ręce w turze 3.
  const white=lesson(branded,[WHITE],discover(branded,[WHITE],{budget:2,method:'deep',endTurn:true}).lines[0])
  const next=followup(branded,white)
  assert.equal(next.issue,undefined)
  assert.ok(next.board.hand.includes(MERCOURIER)&&!followup(branded,mainLine(white)).board.hand.includes(MERCOURIER))
  // Zmienione pole po End Phase: tura 3 odmawia zamiast liczyć z innego stanu.
  const last=white.frames.at(-1)
  assert.match(followup(branded,{...white,frames:[...white.frames.slice(0,-1),{...last,hand:[]}]}).issue,/po End Phase/)
  // Ranking dróg liczy turę 3 od tego samego stanu.
  const ranked=rankRoutes(branded,full,3,undefined,{limit:1,budget:12})
  assert.deepEqual(ranked.rows[0].next,after)
})
