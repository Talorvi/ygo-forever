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
