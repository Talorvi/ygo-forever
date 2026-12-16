import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {parse,openings,name} from './cards.js'
import {search} from './search.js'
import {discover} from './discovery.js'
import {replay,END_STEP} from './decisions.js'
import {lesson,annotate} from './studio-engine.js'
import {followup} from './followup.js'
import {isEndLine,mainLine,lineFile} from './manual-data.js'
import {stepMarkdown} from './step-notes.js'
import {plan} from './desktop-plan.js'
import {interactions} from './evaluate.js'
import {createTraining} from './simulator.js'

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
  assert.deepEqual(lineFile(branded,{...route,key:'k'}).picks,main.picks)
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
  const on=aiTurn(),off=aiTurn({endPhase:false})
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
  const again=aiTurn()
  assert.deepEqual([again.log,again.found],[on.log,on.found])
  // Ukryta informacja: inna talia gracza (inna ręka i talia, których AI nie widzi) nie zmienia żadnej decyzji AI.
  const other=aiTurn({player:load('toon.ydk')})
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
