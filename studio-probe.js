import {followup} from './followup.js'
import {probe as challenge,RAIGEKI,DUSTER} from './probe-field.js'
import {OcgMessageType as M} from 'ocgcore-wasm'
import {run} from './engine.js'
import {choices,equal,optionAt,optionAtEnd} from './decisions.js'
import {isEndLine,mainLine} from './manual-data.js'
import {lesson} from './studio-engine.js'
import {discover} from './discovery.js'
import {fieldKeys} from './studio-analysis.js'
import {prepare,windows,testWindow,traps} from './interruptions.js'

export function reconstruct(deck,line){
  if(isEndLine(line))return reconstructEnd(deck,line)
  const {opening,picks,frames}=line
  let board
  const steps=[]
  run(deck,opening,(m,snapshot)=>{
    if(steps.length===picks.length){
      if(m.type!==M.SELECT_IDLECMD)throw Error('Niepełny zapis decyzji')
      board=snapshot()
      return
    }
    const step=optionAt(m,choices(m,deck),picks[steps.length])
    if(!step)throw Error('Brak zapisanej decyzji')
    steps.push(step)
    return step.response
  })
  if(!board||!Object.keys(board).every(k=>equal(board[k],frames.at(-1)[k])))
    throw Error('Pole kontrolne różni się od zapisu')
  return {steps,board}
}
// Linia do końca tury: wszystkie kroki (z przejściem i decyzjami End Phase), pole po End Phase (`board`, na początku
// tury rywala) oraz część Main Phase (`main`: kroki do przejścia i pole końca Main Phase).
function reconstructEnd(deck,{opening,picks,frames,end}){
  let board,before
  const steps=[]
  run(deck,opening,(m,snapshot)=>{
    if(!m){if(steps.length===picks.length)board=snapshot();return}
    if(steps.length===picks.length)throw Error('Niepełny zapis decyzji')
    if(steps.length===end)before=snapshot()
    const step=optionAtEnd(m,choices(m,deck),picks[steps.length],steps.length===end)
    if(!step)throw Error('Brak zapisanej decyzji')
    steps.push(step)
    return step.response
  },{stopOnTurn:1})
  const same=(b,f)=>b&&f&&Object.keys(b).every(k=>equal(b[k],f[k]))
  if(!same(board,frames.at(-1))||!same(before,frames.at(-2)))throw Error('Pole kontrolne różni się od zapisu')
  return {steps,board,end,main:{steps:steps.slice(0,end),board:before}}
}
export function findVariants(deck,selected,{limit=3,budget=24}={}){
  const {opening}=selected
  const original=reconstruct(deck,selected)
  // Linia do końca tury: handtrapy działają w Main Phase, więc testy i szukanie innych dróg idą od pola końca Main Phase;
  // inna droga liczy się, gdy ta sama końcówka End Phase doprowadza ją do tego samego pola po End Phase.
  const base=original.main??original,tail=original.main?original.steps.slice(original.end):null
  const field=fieldKeys(base.board)
  if(!field.length)throw Error('Wybierz linię z co najmniej jedną kartą na polu.')
  const routes=[{raw:base,line:selected}],warnings=new Set()
  let unmatched=0
  const labels=l=>JSON.stringify(l.frames.map(f=>f.moves))
  const seen=new Set([labels(selected)])
  const result=discover(deck,opening,{budget,width:4,variants:true})
  for(const issue of result.issues)warnings.add(issue)
  const same=result.lines.filter(l=>equal(fieldKeys(l.board),field))
  same.sort((a,b)=>a.actions-b.actions||a.steps.length-b.steps.length)
  for(const raw of same){
    if(routes.length>=limit)break
    try{
      let line
      if(tail){
        try{line=lesson(deck,opening,{steps:[...raw.steps,...tail],board:original.board,end:raw.steps.length,score:raw.score})}
        catch{unmatched++;continue}
      }else line=lesson(deck,opening,raw)
      const id=labels(line)
      if(seen.has(id))continue
      seen.add(id)
      routes.push({raw,line})
    }catch(e){warnings.add(e.message)}
  }
  if(unmatched)warnings.add('Inne drogi bez tej samej końcówki End Phase (pominięte): '+unmatched)
  return {routes,warnings:[...warnings],runs:result.runs,field}
}
// Okna każdej drogi dla jednej karty. Policzone przed testami, żeby pasek
// postępu od początku znał liczbę okien do sprawdzenia.
function scout(deck,selected,variants,trap){
  const {opening}=selected
  return variants.routes.map(route=>{
    try{
      const ctx=route.prepared??=prepare(deck,{opening,line:route.raw,profile:{field:variants.field}})
      const {spots,path}=windows(ctx,trap)
      return {ctx,spots,path}
    }catch(e){return {issue:e.message}}
  })
}
const planned=plan=>plan.reduce((n,r)=>n+Math.min(16,r.spots?.length||0),0)
// `progress` dostaje opis okna tuż przed jego sprawdzeniem.
function testRoutes(deck,selected,variants,trap,progress,plan=scout(deck,selected,variants,trap)){
  const {routes,warnings,runs}=variants
  const rows=[]
  for(const [index,{line}] of routes.entries()){
    const row={line:index?line:null,tests:[],issues:[],windows:0}
    rows.push(row)
    const {ctx,spots,path,issue}=plan[index]
    if(issue){row.issues.push(issue);continue}
    try{
      row.windows=spots.length
      if(spots.length>16)row.issues.push('Limit pierwszych 16 okien')
      for(const spot of spots.slice(0,16)){
        progress?.({index,routes:routes.length,number:spot.number,windows:spots.length})
        try{
          for(const t of testWindow(ctx,trap,path,spot,4)){
            const {number,when,step,target,outcome,draws,moves,notes}=t
            row.tests.push({number,when,step,target,outcome,draws,moves,notes})
          }
        }catch(e){row.issues.push('#'+spot.number+' · '+e.message)}
      }
    }catch(e){row.issues.push(e.message)}
  }
  return {rows,warnings,trap,runs}
}
export function probe(deck,selected,trap,progress){
  if(!traps.includes(trap))throw Error('Nieznana karta')
  progress?.({stage:'search'})
  const variants=findVariants(deck,selected)
  const plan=scout(deck,selected,variants,trap),total=planned(plan)
  let done=0
  const report=testRoutes(deck,selected,variants,trap,progress&&(detail=>progress({stage:'test',done:done++,total,detail})),plan)
  progress?.({stage:'test',done:total,total})
  return report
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
  progress?.({stage:'search'})
  const variants=findVariants(deck,selected,options)
  const rows=variants.routes.map(({line},index)=>({
    index,steps:line.frames.length-1,results:[],safe:0,unknown:0,draws:0,
    next:followup(deck,mainLine(line))
  }))
  const reports=[],list=traps.slice(0,count)
  // Okna wszystkich kart z góry są potrzebne tylko paskowi postępu. Bez
  // niego zostaje dotychczasowa kolejność obliczeń.
  const plans=progress&&list.map(trap=>scout(deck,selected,variants,trap))
  const total=plans?.reduce((n,plan)=>n+planned(plan),0)
  let done=0
  for(const [i,trap] of list.entries()){
    const notify=progress&&(spot=>progress({stage:'test',done:done++,total,detail:{trap,turn:i,count,...spot}}))
    const report=testRoutes(deck,selected,variants,trap,notify,plans?.[i])
    reports.push(report)
    for(const [j,test] of report.rows.entries()){
      const row=rows[j],detail=summarize(test)
      row.results.push({...detail,trap})
      if(detail.status==='held'||detail.status==='closed')row.safe++
      if(detail.unknown)row.unknown++
      row.draws=Math.max(row.draws,detail.draws)
    }
  }
  progress?.({stage:'test',done:total,total})
  rows.sort((a,b)=>b.safe-a.safe||a.unknown-b.unknown||a.draws-b.draws||
    (b.next.options??-1)-(a.next.options??-1)||a.steps-b.steps||a.index-b.index)
  return {rows,reports,count}
}

// A real opponent-turn control and one independent replay per initial response.
// Najpierw obie próby kontrolne: po nich znana jest liczba odpowiedzi do
// sprawdzenia, czyli pełna długość paska postępu.
export function defenses(deck,selected,progress){
  progress?.({stage:'control'})
  const raw=reconstruct(deck,selected)
  const {opening}=selected
  const controls=[RAIGEKI,DUSTER].map(spell=>{
    try{return {spell,baseline:challenge(deck,opening,raw,spell,false)}}
    catch(e){return {spell,issue:e.message}}
  })
  const replies=c=>c.baseline&&c.baseline.status!=='unavailable'?c.baseline.offered.slice(0,12):[]
  const total=controls.reduce((n,c)=>n+replies(c).length,0)
  let done=0
  progress?.({stage:'replies',done,total})
  return controls.map(c=>{
    const {spell,baseline}=c
    if(c.issue)return {spell,issue:c.issue}
    if(baseline.status==='unavailable')return {spell,unavailable:true}
    const responses=replies(c).map((code,index)=>{
      try{
        const play=()=>challenge(deck,opening,raw,spell,{code,index})
        const attempt=play()
        if(attempt.status!=='resolved'||attempt.reply!==code||!equal(attempt,play()))throw Error('Niepotwierdzona odpowiedź')
        return {code,negated:attempt.negated,disabled:!!attempt.disabled,after:attempt.after}
      }catch(e){return {code,issue:e.message}}
      finally{progress?.({stage:'replies',done:++done,total})}
    })
    return {spell,control:baseline.after,responses,truncated:baseline.offered.length>12}
  })
}
