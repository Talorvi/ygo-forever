import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {parse} from './cards.js'
import {discover} from './discovery.js'
import {lesson} from './studio-engine.js'
import {drive} from './fraktall-path.js'
import {manualLine} from './manual.js'
import {OcgMessageType as M,OcgResponseType as R} from 'ocgcore-wasm'
import {createTraining,selectLine,defaultResponse} from './simulator.js'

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
    // Jawne są też karty dodane z talii do ręki (rywal ma prawo je sprawdzić), np. gdy AI dogrywa kolejną linię.
    const searched=game.log().flatMap(e=>(e.note?.mv||[]).filter(x=>x[1]===1&&x[2]===2).map(x=>x[0]))
    const board=game.board(),open=new Set([...game.view().you.cards,...board.monsters,...board.spells,...board.grave,...board.banished,...searched])
    const secret=board.hand.filter(id=>!open.has(id))
    assert.ok(secret.length)
    for(const text of seen)for(const id of secret)assert.ok(!text.includes(String(id)))
    assert.equal(game.view().ai.hand,board.hand.length)
  }finally{game.close()}
})

// Tura 2: gracz prowadzi swoją turę, AI odpowiada interakcjami. Polityka testowa: rozwijaj, atakuj, kończ turę.
const demo=parse(readFileSync('demo.ydk','utf8'))
const toonLines=JSON.parse(readFileSync('studio-seed.json','utf8')).lines.filter(l=>l.picks?.length).map(l=>({key:l.key,opening:l.opening,picks:l.picks,score:l.score}))
function playTurn(game,wants,seen){
  let state=game.begin(),acts=0
  if(state.status==='ready')state=game.step()
  for(let n=0;n<400&&state.status==='reaction';n++){
    const o=state.options,turn=game.info().turn
    seen?.push(JSON.stringify([state,game.view(),game.log(),game.info(),game.replies()]))
    let pick
    if(turn<2||state.prompt==='SELECT_CHAIN')pick=o.find(x=>x.pass)??o[0]
    else if(state.prompt==='SELECT_IDLECMD')pick=(acts++<8&&o.find(x=>wants.test(x.label)))||o.find(x=>/Battle Phase/.test(x.label))||o.find(x=>/Zakończ/.test(x.label))
    else if(state.prompt==='SELECT_BATTLECMD')pick=o.find(x=>/^Atak/.test(x.label))||o.find(x=>/Zakończ/.test(x.label))
    else pick=o[0]
    state=game.answer(pick.id)
  }
  return state
}
test('Tura gracza: Normal Summon, zakrycie karty, atak i End Phase kończą etap z wynikiem',()=>{
  const run=()=>{
    const game=createTraining({ai:demo,player,seed:4,library:[],turns:2})
    try{
      const state=playTurn(game,/^(Normal Summon|Ustaw|Set potwora)/)
      return {state,info:game.info(),log:game.log(),view:game.view(),survival:game.survival(),unhandled:game.unhandled()}
    }finally{game.close()}
  }
  const a=run(),mine=a.log.filter(e=>e.rival&&e.turn===2).map(e=>e.label)
  assert.deepEqual(a.state,{status:'handed',issue:null})
  assert.deepEqual([a.info.turn,a.info.winner,a.info.lp[1]],[3,null,8000])
  assert.ok(a.info.lp[0]<8000)
  for(const want of [/^Normal Summon · /,/^Ustaw · /,/^Przejdź do Battle Phase$/,/^Atak · /,/^Zakończ turę/])assert.ok(mine.some(l=>want.test(l)),String(want))
  assert.ok(a.view.you.m.some(Boolean)&&a.view.you.s.some(c=>c&&c[1]&10))
  assert.deepEqual(a.unhandled,{})
  // To samo ziarno i te same wybory dają ten sam przebieg.
  assert.deepEqual(run(),a)
})
test('Tura gracza: AI odpowiada interakcją z pola zbudowanego linią i nie ujawnia ukrytych kart',()=>{
  const game=createTraining({ai:player,player:demo,seed:4,library:toonLines,turns:2}),seen=[]
  try{
    const state=playTurn(game,/^(Normal Summon|Special Summon|Aktywuj)/,seen)
    assert.deepEqual(state,{status:'handed',issue:null})
    seen.push(JSON.stringify([game.view(),game.log(),game.replies()]))
    const built=game.built(),replies=game.replies()
    assert.ok(game.lines().some(l=>l.end==='complete'))
    // Odpowiedź pochodzi z karty, którą AI miało na polu po swojej turze, i trafia w aktywację gracza.
    assert.ok(replies.length&&replies.every(r=>r.turn===2&&['negacja','usuwanie'].includes(r.kind)&&demo.main.concat(demo.extra).includes(r.against)))
    assert.ok(replies.some(r=>built.spells.includes(r.code)||built.monsters.includes(r.code)))
    const entry=game.log().find(e=>!e.rival&&e.turn===2&&e.against===replies[0].against)
    assert.ok(entry&&entry.note.c===replies[0].code&&entry.why)
    assert.deepEqual(Object.keys(game.survival()),['start','kept'])
    const board=game.board(),log=game.log()
    const searched=log.flatMap(e=>(e.note?.mv||[]).filter(x=>x[1]===1&&x[2]===2).map(x=>x[0]))
    const shown=new Set([...board.monsters.filter(id=>!board.facedown.includes(id)),...board.spells.filter(id=>!board.facedown.includes(id)),...board.grave,...board.banished,...searched,...demo.main,...demo.extra])
    const hidden=[...board.hand,...board.facedown].filter(id=>!shown.has(id))
    assert.ok(hidden.length)
    for(const text of seen)for(const id of hidden)assert.ok(!text.includes(String(id)),String(id))
    assert.equal(game.view().ai.hand,board.hand.length)
  }finally{game.close()}
})
test('Nieobsłużony komunikat dostaje domyślną odpowiedź albo jawnie zatrzymuje grę',()=>{
  assert.deepEqual(defaultResponse({type:M.ANNOUNCE_RACE,player:1,count:1,available:6}),{type:R.ANNOUNCE_RACE,races:[2]})
  assert.deepEqual(defaultResponse({type:M.ANNOUNCE_ATTRIB,player:1,count:2,available:7}),{type:R.ANNOUNCE_ATTRIB,attributes:[1,2]})
  assert.deepEqual(defaultResponse({type:M.SELECT_COUNTER,player:1,count:3,cards:[{count:2},{count:2}]}),{type:R.SELECT_COUNTER,counters:[2,1]})
  assert.deepEqual(defaultResponse({type:M.SELECT_SUM,player:1,select_max:0,amount:8,min:1,max:3,selects_must:[],selects:[{amount:3},{amount:4},{amount:4}]}),{type:R.SELECT_SUM,indicies:[1,2]})
  assert.deepEqual(defaultResponse({type:M.SELECT_DISFIELD,player:1,count:1,field_mask:~2}).places,[{player:1,location:4,sequence:1}])
  assert.equal(defaultResponse({type:M.SELECT_COUNTER,player:1,count:9,cards:[{count:2}]}),null)
  assert.equal(defaultResponse({type:M.TOSS_COIN,player:1}),null)
})
