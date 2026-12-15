import {run} from './engine.js'
import {choices,equal} from './decisions.js'
import {OcgMessageType as M} from 'ocgcore-wasm'
import assert from './checks.js'

// Match a replay to another initial hand. Engine indices are only local to a prompt.
export function key(m,step){
  const r=step.response
  const source=m.type===M.SELECT_IDLECMD?({0:m.summons,1:m.special_summons,4:m.spell_sets,5:m.activates})[r.action]:
    m.type===M.SELECT_CHAIN?m.selects:m.type===M.SELECT_UNSELECT_CARD?m.select_cards:undefined
  const identity=c=>[c.code,c.controller,c.location,String(c.description??'')].join('/')
  const item=source?.[r.index]
  if(item)return [m.type,r.action,identity(item)].join(':')
  if(r.indicies&&m.selects)return m.type+':'+r.indicies.map(i=>identity(m.selects[i])).sort().join(',')
  if(m.type===M.SELECT_OPTION)return m.type+':'+String(m.options[r.index])
  if(m.type===M.SELECT_YESNO||m.type===M.SELECT_EFFECTYN)return [m.type,m.code,m.location,String(m.description),r.yes].join(':')
  return m.type+':'+step.label
}
export function identify(deck,opening,line){
  let index=0
  const steps=[]
  run(deck,opening,(m,snapshot)=>{
    if(index===line.steps.length){assert.deepEqual(snapshot(),line.board);return}
    const step=line.steps[index++]
    assert.ok(choices(m,deck,step).some(c=>equal(c,step)))
    steps.push({...step,match:key(m,step)})
    return step.response
  })
  assert.equal(steps.length,line.steps.length)
  return {...line,steps}
}
export const matches=(m,choice,step)=>step?.match?key(m,choice)===step.match:choice.label===step?.label
