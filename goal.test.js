import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {parse,name} from './cards.js'
import {replay} from './decisions.js'
import {deepen} from './discovery.js'
import {fieldKeys,covers} from './studio-analysis.js'
import {goalNormalize,goalMatch,goalFromBoard,goalLabel} from './goal-data.js'
import {goalPath} from './goal.js'

const board=(o={})=>({monsters:[],spells:[],hand:[],grave:[],banished:[],facedown:[],...o})
test('Cel: zgodność stanu to ułamek spełnionych wymagań z listą braków, dodatkowe karty dozwolone',()=>{
 const goal=goalNormalize({cards:[{id:1,zone:'monsters',face:'up'},{id:2,zone:'spells',face:'down'},{id:3,zone:'grave'},{id:4,zone:'any',count:2}],monsters:2})
 assert.equal(goal.cards.length,4)
 const full=goalMatch(board({monsters:[1,9,4],spells:[2,8],grave:[3,7],hand:[4],facedown:[2]}),goal)
 assert.deepEqual([full.fit,full.met,full.total,full.reached,full.missing],[1,6,6,true,[]])
 // zła strefa, złe ułożenie, brak kopii i za mało potworów: każdy brak osobno
 const part=goalMatch(board({monsters:[1],spells:[2],banished:[3],hand:[4],facedown:[1]}),goal)
 assert.equal(part.met,1)
 assert.equal(part.fit,1/6)
 assert.equal(part.reached,false)
 assert.deepEqual(part.missing,[{id:1,zone:'monsters',face:'up',count:1,have:0},{id:2,zone:'spells',face:'down',count:1,have:0},
   {id:3,zone:'grave',face:'any',count:1,have:0},{id:4,zone:'any',face:'any',count:2,have:1},{monsters:2,have:0}])
 // część warunku ogólnego liczy się tylko w ocenie przeszukiwania
 const near=goalMatch(board({monsters:[9]}),goal)
 assert.equal(near.met,0)
 assert.equal(near.progress,0.5/6)
 assert.deepEqual(near.missing.at(-1),{monsters:2,have:1})
})
test('Cel: jedna karta spełnia jedno wymaganie, a dokładniejsze wymaganie dobiera przed ogólnym',()=>{
 const goal=goalNormalize({cards:[{id:5,zone:'any'},{id:5,zone:'monsters',face:'up'}]})
 assert.deepEqual(goal.cards.map(r=>r.zone),['monsters','any'])
 assert.equal(goalMatch(board({monsters:[5]}),goal).met,1)
 assert.equal(goalMatch(board({monsters:[5],grave:[5]}),goal).reached,true)
 // te same wymagania łączą się, zakrycie przydzielane jak w fieldKeys
 const two=goalNormalize({cards:[{id:5,zone:'monsters',face:'up'},{id:5,zone:'monsters',face:'up'}]})
 assert.deepEqual(two.cards,[{id:5,zone:'monsters',face:'up',count:2}])
 assert.equal(goalMatch(board({monsters:[5,5],facedown:[5]}),two).met,1)
 // poza polem ułożenie nie ma znaczenia
 assert.deepEqual(goalNormalize({cards:[{id:5,zone:'hand',face:'down'}]}).cards,[{id:5,zone:'hand',face:'any',count:1}])
 for(const bad of [{},{cards:[]},{cards:[{id:0}]},{cards:[{id:5,zone:'deck'}]},{cards:[{id:5,zone:'monsters',face:'x'}]},{cards:[{id:5,count:9}]},{monsters:9},null])
   assert.throws(()=>goalNormalize(bad),/cel|Cel|celu/)
})
test('Cel: cel z pola i opisy po polsku',()=>{
 const b=board({monsters:[7,7,8],spells:[9],facedown:[9],grave:[1]})
 const goal=goalFromBoard(b)
 assert.deepEqual(goal,{cards:[{id:7,zone:'monsters',face:'up',count:2},{id:8,zone:'monsters',face:'up',count:1},{id:9,zone:'spells',face:'down',count:1}],monsters:0})
 assert.equal(goalMatch(b,goal).reached,true)
 const n=id=>'K'+id
 assert.equal(goalLabel(goal.cards[0],n),'K7 • potwory, odkryta ×2')
 assert.equal(goalLabel({id:3,zone:'any',face:'any',count:1},n),'K3 • dowolna strefa')
 assert.equal(goalLabel({monsters:4,have:3},n),'co najmniej 4 odkryte potwory na polu (jest 3)')
})

const toon=parse(readFileSync('toon.ydk','utf8')),RABBIT=45536531
test('Droga do celu w silniku: istniejący endboard Toon z otwarcia solo, linia odtwarzalna, wynik powtarzalny',()=>{
 const base=deepen(toon,[RABBIT],{budget:2})
 const again=deepen(toon,[RABBIT],{budget:2})
 assert.deepEqual(again.lines.map(l=>l.steps.length),base.lines.map(l=>l.steps.length))
 const top=base.lines[0]
 const goal=goalFromBoard(top.board)
 assert.ok(goal.cards.length>0)
 const r=goalPath(toon,[RABBIT],goal,{budget:2})
 assert.deepEqual(r.issues,[])
 assert.equal(r.reached,true)
 assert.equal(r.fit,1)
 assert.deepEqual(r.missing,[])
 assert.ok(r.reachedAt>0&&r.runs<=r.limit)
 assert.ok(r.decisions>0&&r.decisions===r.line.steps.length)
 assert.ok(r.decisions<=top.steps.length,'nie dłuższa niż linia zwykłego przeszukiwania')
 assert.ok(replay(toon,[RABBIT],r.line))
 assert.ok(covers(fieldKeys(r.line.board),fieldKeys(top.board)))
 const twice=goalPath(toon,[RABBIT],goal,{budget:2})
 assert.deepEqual(twice.line.steps,r.line.steps)
 assert.equal(twice.runs,r.runs)
 console.log('Cel Toon',{pole:[...top.board.monsters,...top.board.spells].map(name),decyzje:r.decisions,zwykle:top.steps.length,rozgrywki:r.runs+'/'+r.limit,osiagniety:r.reachedAt})
})
test('Droga do celu: pole pośrednie, które zwykła ocena porzuca, cel nieosiągalny podaje braki, linia-ziarno',()=>{
 const base=deepen(toon,[RABBIT],{budget:2})
 // pole niebędące najwyżej ocenionym: droga do niego kończy się na nim, a nie na polu „lepszym”
 const other=base.lines.find(l=>l.board.monsters.length&&fieldKeys(l.board).join()!==fieldKeys(base.lines[0].board).join())
 assert.ok(other)
 const r=goalPath(toon,[RABBIT],goalFromBoard(other.board),{budget:6})
 assert.equal(r.reached,true)
 assert.ok(replay(toon,[RABBIT],r.line))
 assert.ok(covers(fieldKeys(r.line.board),fieldKeys(other.board)))
 // karta spoza talii: zgodność częściowa, brak nazwany
 const goal={cards:[...goalFromBoard(other.board).cards,{id:999999,zone:'monsters',face:'up'}]}
 const miss=goalPath(toon,[RABBIT],goal,{budget:6})
 assert.equal(miss.reached,false)
 assert.ok(miss.fit>0&&miss.fit<1)
 assert.deepEqual(miss.missing,[{id:999999,zone:'monsters',face:'up',count:1,have:0}])
 assert.ok(miss.runs<=miss.limit)
 assert.ok(replay(toon,[RABBIT],miss.line))
 // linia-ziarno: znana droga jako pierwsza rozgrywka, cel osiągnięty już w niej
 const seeded=goalPath(toon,[RABBIT],goalFromBoard(other.board),{budget:2,seed:other.steps})
 assert.equal(seeded.reached,true)
 assert.equal(seeded.reachedAt,1)
 assert.ok(seeded.decisions<=other.steps.length)
 // warunek ogólny bez kart
 const many=goalPath(toon,[RABBIT],{monsters:1},{budget:1})
 assert.equal(many.reached,true)
 assert.throws(()=>goalPath(toon,[RABBIT],{cards:[]}),/żadnego wymagania/)
})
