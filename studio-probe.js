import {followup} from './followup.js'
import {probe as challenge,RAIGEKI,DUSTER} from './probe-field.js'
import {OcgMessageType as M} from 'ocgcore-wasm'
import {run} from './engine.js'
import {choices,equal} from './decisions.js'
import {lesson} from './studio-engine.js'
import {discover} from './discovery.js'
import {fieldKeys} from './studio-analysis.js'
import {prepare,windows,testWindow,traps} from './interruptions.js'

export function reconstruct(deck,{opening,picks,frames}){
  let board
  const steps=[]
  run(deck,opening,(m,snapshot)=>{
    if(steps.length===picks.length){
      if(m.type!==M.SELECT_IDLECMD)throw Error('Niepełny zapis decyzji')
      board=snapshot()
      return
    }
    const step=choices(m,deck)[picks[steps.length]]
    if(!step)throw Error('Brak zapisanej decyzji')
    steps.push(step)
    return step.response
  })
  if(!board||!Object.keys(board).every(k=>equal(board[k],frames.at(-1)[k])))
    throw Error('Pole kontrolne różni się od zapisu')
  return {steps,board}
}
export function findVariants(deck,selected,{limit=3,budget=24}={}){
  const {opening}=selected
  const original=reconstruct(deck,selected)
  const field=fieldKeys(original.board)
  if(!field.length)throw Error('Wybierz linię z co najmniej jedną kartą na polu.')
  const routes=[{raw:original,line:selected}],warnings=new Set()
  const labels=l=>JSON.stringify(l.frames.map(f=>f.moves))
  const seen=new Set([labels(selected)])
  const result=discover(deck,opening,{budget,width:4,variants:true})
  for(const issue of result.issues)warnings.add(issue)
  const same=result.lines.filter(l=>equal(fieldKeys(l.board),field))
  same.sort((a,b)=>a.actions-b.actions||a.steps.length-b.steps.length)
  for(const raw of same){
    if(routes.length>=limit)break
    try{
      const line=lesson(deck,opening,raw)
      const id=labels(line)
      if(seen.has(id))continue
      seen.add(id)
      routes.push({raw,line})
    }catch(e){warnings.add(e.message)}
  }
  return {routes,warnings:[...warnings],runs:result.runs,field}
}
function testRoutes(deck,selected,variants,trap,progress){
  const {routes,warnings,runs,field}=variants
  const {opening}=selected
  const rows=[]
  for(const [index,{raw,line}] of routes.entries()){
    const row={line:index?line:null,tests:[],issues:[],windows:0}
    rows.push(row)
    try{
      const ctx=routes[index].prepared??=prepare(deck,{opening,line:raw,profile:{field}})
      const {spots,path}=windows(ctx,trap)
      row.windows=spots.length
      if(spots.length>16)row.issues.push('Limit pierwszych 16 okien')
      for(const spot of spots.slice(0,16)){
        progress?.({index,total:routes.length,number:spot.number,windows:spots.length})
        try{
          for(const t of testWindow(ctx,trap,path,spot,4)){
            const {number,when,step,target,outcome,draws,moves}=t
            row.tests.push({number,when,step,target,outcome,draws,moves})
          }
        }catch(e){row.issues.push('#'+spot.number+' · '+e.message)}
      }
    }catch(e){row.issues.push(e.message)}
  }
  return {rows,warnings,trap,runs}
}
export function probe(deck,selected,trap,progress){
  if(!traps.includes(trap))throw Error('Nieznana karta')
  return testRoutes(deck,selected,findVariants(deck,selected),trap,progress)
}

// Treat each hand trap as one opponent choice, regardless of how many targets
// it has. An incomplete test never earns credit for surviving all windows.
export function summarize(row){
  const misses=row.tests.filter(t=>t.outcome==='miss').length
  const draws=Math.max(0,...row.tests.map(t=>t.draws))
  const unknown=!!row.issues.length||row.windows!==new Set(row.tests.map(t=>t.number)).size
  return {misses,draws,unknown,total:row.tests.length,
    status:misses?'blocked':unknown?'unknown':row.windows?'held':'closed'}
}
export function rankRoutes(deck,selected,count=3,progress,options){
  if(![3,8].includes(count))throw Error('Nieznany zakres testów')
  const variants=findVariants(deck,selected,options)
  const rows=variants.routes.map(({line},index)=>({
    index,steps:line.frames.length-1,results:[],safe:0,unknown:0,draws:0,
    next:followup(deck,line)
  }))
  const reports=[]
  for(const [i,trap] of traps.slice(0,count).entries()){
    const notify=spot=>progress?.({trap,done:i,count,...spot})
    notify({})
    const report=testRoutes(deck,selected,variants,trap,notify)
    reports.push(report)
    for(const [j,test] of report.rows.entries()){
      const row=rows[j],detail=summarize(test)
      row.results.push({...detail,trap})
      if(detail.status==='held'||detail.status==='closed')row.safe++
      if(detail.unknown)row.unknown++
      row.draws=Math.max(row.draws,detail.draws)
    }
  }
  rows.sort((a,b)=>b.safe-a.safe||a.unknown-b.unknown||a.draws-b.draws||
    (b.next.options??-1)-(a.next.options??-1)||a.steps-b.steps||a.index-b.index)
  return {rows,reports,count}
}

// A real opponent-turn control and one independent replay per initial response.
export function defenses(deck,selected){
  const raw=reconstruct(deck,selected)
  const {opening}=selected
  return [RAIGEKI,DUSTER].map(spell=>{
    try{
      const baseline=challenge(deck,opening,raw,spell,false)
      if(baseline.status==='unavailable')return {spell,unavailable:true}
      const responses=baseline.offered.slice(0,12).map((code,index)=>{
        try{
          const play=()=>challenge(deck,opening,raw,spell,{code,index})
          const attempt=play()
          if(attempt.status!=='resolved'||attempt.reply!==code||!equal(attempt,play()))throw Error('Niepotwierdzona odpowiedź')
          return {code,negated:attempt.negated,disabled:!!attempt.disabled,after:attempt.after}
        }catch(e){return {code,issue:e.message}}
      })
      return {spell,control:baseline.after,responses,truncated:baseline.offered.length>12}
    }catch(e){return {spell,issue:e.message}}
  })
}
