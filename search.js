import {OcgMessageType as M} from 'ocgcore-wasm'
import {run} from './engine.js'
import {prioritize,meets} from './profiles.js'
import {choices,searchChoices,equal,replay,cutIssue} from './decisions.js'
export {replay}
export function search(deck,opening,{budget=12,depth=36,target=0,profile=''}={}){
  const queue=[[]],found=new Map(),issues=new Set()
  let runs=0,cut=0
  while(queue.length && runs<budget && !(profile && found.size)){
    const path=queue.shift(),steps=[]
    runs++
    try{
      run(deck,opening,(m,snapshot)=>{
        if(m.type===M.SELECT_IDLECMD && steps.length){
          const board=snapshot()
          if(profile ? meets(profile,board) : !target||board.monsters.includes(target)||board.spells.includes(target)){
            const key=JSON.stringify(board)
            if(!found.has(key)||found.get(key).steps.length>steps.length)
              found.set(key,{board,steps:steps.slice()})
            if(profile) return
          }
        }
        if(steps.length>=depth){cut++;return}
        let options=searchChoices(choices(m,deck),path[steps.length])
        if(options.cut) issues.add(cutIssue(m))
        if(profile) options=prioritize(profile,m,options,snapshot)
        else if(m.type===M.SELECT_IDLECMD) options=options.filter(c=>c.response.action!==4)
        if(target && m.type===M.SELECT_IDLECMD){
          const goal=c=>c.response.action===1 && m.special_summons[c.response.index].code===target
          options.sort((a,b)=>Number(goal(b))-Number(goal(a)))
        }
        if(!options.length){
          if(m.type!==M.SELECT_IDLECMD) issues.add('Brak obsługi: '+(M[m.type]??m.type))
          return
        }
        if(steps.length>=path.length){
          for(const other of options.slice(1)){
            if(queue.length+runs<budget) queue.push([...steps,other])
            else cut++
          }
        }
        const next=path[steps.length]??options[0]
        if(!options.some(c=>equal(c,next))) throw Error('Rozbieżność gałęzi')
        steps.push(next)
        return next.response
      })
    }catch(e){issues.add(e.message)}
  }
  const lines=[]
  for(const line of found.values()){
    try{
      if(replay(deck,opening,line)) lines.push(line)
      else issues.add('Niezgodność pola')
    }catch(e){issues.add(e.message)}
  }
  return {opening,runs,cut,issues:[...issues],lines}
}

// A second card can change action indices and introduce optional chains.
// Replay by semantic choice and validate the resulting board from scratch.
export function extendSolo(deck,opening,profile,source){
  let i=0,line
  const steps=[]
  run(deck,opening,(m,snapshot)=>{
    if(steps.length>=128)return
    if(m.type===M.SELECT_IDLECMD && meets(profile,snapshot())){
      line={steps,board:snapshot()}
      return
    }
    const options=choices(m,deck)
    let step
    if(m.type===M.SELECT_CHAIN&&!m.forced){
      step=options.find(c=>c.label===source.steps[i]?.label)??options.find(c=>c.response.index===null)
    }
    if(!step){
      while(['Pas','Przeciwnik pasuje'].includes(source.steps[i]?.label))i++
      step=options.find(c=>c.label===source.steps[i]?.label)
    }
    if(!step)return
    if(step.label===source.steps[i]?.label)i++
    steps.push(step)
    return step.response
  })
  if(line&&replay(deck,opening,line))return line
}
