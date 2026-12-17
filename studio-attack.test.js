import test from 'node:test'
import assert from 'node:assert/strict'
import {createTraining} from './simulator.js'

const idle={main:Array(40).fill(81439173),extra:[],side:[]}
const monster=(player,sequence,code=91152256,position=1)=>({player,sequence,code,location:4,position})
function battle(t,enemies,code=89631139,first='ai'){
  const game=createTraining({ai:idle,player:idle,seed:42,library:[],turns:3,baseline:true,attackTargets:true,
    first,placed:[monster(1,1,code),...enemies]})
  t.after(()=>game.close())
  let state=game.begin()
  if(state.status==='ready')state=game.step()
  for(let i=0;i<20&&state.status==='reaction'&&state.prompt!=='SELECT_BATTLECMD';i++){
    const o=state.options.find(x=>x.pass)||state.options.find(x=>/Battle Phase/.test(x.label))||
      state.options.find(x=>/Zakończ/.test(x.label))||state.options[0]
    state=game.answer(o.id)
  }
  assert.equal(state.prompt,'SELECT_BATTLECMD')
  const attack=state.options.find(o=>o.label.startsWith('Atak ·'))
  assert.deepEqual(attack.at,[1,4,1])
  return {game,attack}
}
test('Atak na LP przy pustym polu rywala',t=>{
  const {game,attack}=battle(t,[])
  assert.deepEqual(attack.targets,['lp'])
  game.answer(attack.id,false,'lp')
  assert.equal(game.info().lp[0],5000)
})
test('Niedozwolony cel nie zużywa ataku, trafia wybrany zakryty potwór w strefie 0',t=>{
  const {game,attack}=battle(t,[monster(0,0,91152256,8),monster(0,3)])
  assert.deepEqual(attack.targets.toSorted(),[0,3])
  assert.throws(()=>game.answer(attack.id,false,'lp'),/celu/)
  game.answer(attack.id,false,0)
  assert.ok(!game.view().ai.m[0])
  assert.equal(game.view().ai.m[3][0],91152256)
})
test('Potwór mogący ominąć obronę ma do wyboru LP i potwora',t=>{
  const {game,attack}=battle(t,[monster(0,2)],32809211)
  assert.deepEqual(attack.targets.toSorted(),[2,'lp'])
  game.answer(attack.id,false,'lp')
  assert.equal(game.info().lp[0],7500)
})
test('Wybranie potwora zamiast LP rozstrzyga obie decyzje o celu',t=>{
  const {game,attack}=battle(t,[monster(0,0),monster(0,4)],32809211)
  assert.deepEqual(attack.targets.toSorted(),[0,4,'lp'])
  game.answer(attack.id,false,4)
  assert.equal(game.info().lp[1],7100)
  assert.ok(!game.view().you.m[1])
})
test('Zwykły atak z menu nadal pyta o cel',t=>{
  const {game,attack}=battle(t,[monster(0,1),monster(0,3)])
  const state=game.answer(attack.id)
  assert.equal(state.prompt,'SELECT_CARD')
  assert.deepEqual(state.options.map(o=>o.at[2]).toSorted(),[1,3])
})
test('Po rozpoczęciu gry przez człowieka cel nadal wskazuje pole AI',t=>{
  const {game,attack}=battle(t,[],89631139,'player')
  assert.equal(game.info().turn,3)
  assert.deepEqual(attack.targets,['lp'])
  game.answer(attack.id,false,'lp')
  assert.equal(game.info().lp[0],5000)
})
