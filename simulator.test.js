import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {parse} from './cards.js'
import {discover} from './discovery.js'
import {lesson} from './studio-engine.js'
import {drive} from './fraktall-path.js'
import {manualLine} from './manual.js'
import {createTraining,selectLine} from './simulator.js'

const ai=parse(readFileSync('fraktall-5JLmaw.ydk','utf8')),player=parse(readFileSync('toon.ydk','utf8'))
const opening=[87209160],ash=14558127
function session(library){return createTraining({ai,player,seed:22,library})}
function play(library,interrupt){
  const game=session(library)
  let reacted=false,sawStarter=false,last
  try{
    let state=game.step()
    while(state.status==='reaction'){
      assert.deepEqual(Object.keys(state).sort(),['chain','hand','options','phase','prompt','status'])
      assert.ok(state.hand.every(id=>player.main.includes(id)))
      assert.ok(!JSON.stringify(state).includes('97268402')) // prywatna karta AI w tym rozdaniu
      if(!last){
        assert.deepEqual(state.hand,[56196385,45536531,42141493,14883228,ash])
        assert.throws(()=>game.step(),/not-ready/)
        assert.throws(()=>game.answer(-1),/invalid-answer/)
      }else assert.throws(()=>game.answer(last),/invalid-answer/)
      const starter=state.chain[0]?.code===opening[0]
      if(starter)sawStarter=true
      const use=interrupt&&starter&&!reacted
      const option=state.options.find(o=>use?o.code===ash:o.pass)
      assert.ok(option)
      if(use)reacted=true
      last=option.id
      state=game.answer(last)
    }
    assert.deepEqual(state,{status:'handed',issue:null})
    assert.equal(sawStarter,!!library.length)
    assert.equal(reacted,interrupt)
    assert.throws(()=>game.step(),/not-ready/)
    return game.diagnostics()
  }finally{game.close()}
}
function verify(library,total){
  for(const stop of [false,true]){
    assert.deepEqual(play(library,stop),{executed:stop?2:total,total,handed:true,issue:null,
      reason:stop?'diverged:SELECT_IDLECMD':'complete'})
  }
}
test('AI: liczy kopie, preferuje własne/importowane, potem wynik solvera',()=>{
  const line={opening:[1],score:2,picks:[0]},better={...line,score:10}
  const own={...line,opening:[1,1,2,3,4],source:{kind:'import'}}
  const library=[line,better,own]
  assert.equal(selectLine([1,2,3,4,5],library),better)
  assert.equal(selectLine([4,3,1,2,1],library),own)
  assert.equal(selectLine([2,3,4,5,6],library),undefined)
})
test('AI: solver na pięciu kartach, pas 7/7 vs Ash 2/7',()=>{
  const raw=discover(ai,opening,{budget:1,depth:12}).lines[0]
  const solver=lesson(ai,opening,raw)
  assert.equal(solver.picks.length,10)
  verify([solver],7)
})
test('AI: linia ręczna, pas 129/129 vs Ash 2/129',()=>{
  const oracle=drive(ai,opening)
  const {picks}=lesson(ai,opening,{steps:oracle.steps,board:oracle.next.board})
  assert.equal(picks.length,174)
  const {line}=manualLine(ai,opening,picks)
  verify([line],129)
})
test('AI: brak linii oddaje turę, uszkodzony zapis jawnie zatrzymuje sesję',()=>{
  assert.equal(play([],false).reason,'no-line')
  assert.deepEqual(session([{opening,picks:[255]}]).step(),{status:'unsupported',issue:'invalid-line'})
})
test('AI: po przerwaniu gra inną linię z ręki, a log i widok nie pokazują jej ukrytych kart',()=>{
  const build=(id,score)=>{
    const raw=discover(ai,[id],{budget:1,depth:12}).lines[0]
    return raw&&{...lesson(ai,[id],raw),key:String(id),score}
  }
  const library=[build(opening[0],9),...[97268402,59438930,32236916,10045474].map(id=>build(id,1))].filter(Boolean)
  const game=createTraining({ai,player,seed:22,library}),seen=[]
  let used=false,shown=0
  try{
    let state=game.step(true)
    for(let n=0;n<400&&(state.status==='step'||state.status==='reaction');n++){
      seen.push(JSON.stringify([state,game.view(),game.log()]))
      // Jeden krok to dokładnie jedna pokazana decyzja AI.
      if(state.status==='step')assert.equal(game.log().length,shown+1)
      shown=game.log().length
      if(state.status==='step'){state=game.step(true);continue}
      const stop=!used&&state.chain.at(-1)?.code===opening[0]
      const option=state.options.find(o=>stop?o.code===ash:o.pass)
      if(stop){used=true;shown++}
      state=game.answer(option.id,true)
    }
    assert.deepEqual(state,{status:'handed',issue:null})
    seen.push(JSON.stringify([game.view(),game.log()]))
    const lines=game.lines()
    assert.equal(lines[0].line,library[0])
    assert.deepEqual([lines[0].executed,lines[0].end],[2,'diverged:SELECT_IDLECMD'])
    assert.ok(lines.length>1&&lines[1].executed>0&&lines[1].line!==library[0])
    assert.deepEqual(game.stops().map(s=>[s.code,s.against,s.line,s.executed]),[[ash,opening[0],0,1]])
    assert.ok(game.log().some(e=>e.rival&&e.codes[0]===ash))
    assert.equal(game.log().at(-1).label,'Koniec tury')
    // Karty, które do końca tury zostały w ręce AI, nie pojawiają się w niczym, co dostaje gracz.
    const board=game.board(),open=new Set([...game.view().you.cards,...board.monsters,...board.spells,...board.grave,...board.banished])
    const secret=board.hand.filter(id=>!open.has(id))
    assert.ok(secret.length)
    for(const text of seen)for(const id of secret)assert.ok(!text.includes(String(id)))
    assert.equal(game.view().ai.hand,board.hand.length)
  }finally{game.close()}
})
