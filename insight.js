import {rankRoutes,summarize} from './studio-probe.js'
import {fieldTrial} from './pressure-field.js'

// Keep the verdicts of the 1.1 field trial, without its board snapshots.
function shield(deck,line){
 try{
   return fieldTrial(deck,line).map(g=>({order:g.order,issues:g.issues,verified:g.verified,
     control:g.control?{kept:g.control.kept,goal:g.control.goal}:null,
     preserved:g.preserved?{kept:g.preserved.kept,goal:g.preserved.goal}:null,
     best:g.best?{independent:g.best.independent,kept:g.best.kept,goal:g.best.goal,
       events:g.best.events.map(e=>({spell:e.spell,reply:e.reply||0,negated:!!e.negated,disabled:!!e.disabled,
         saved:e.saved||0,protected:!!e.protected,unavailable:!!e.unavailable}))}:null}))
 }catch(e){return {issue:e.message}}
}
// One line of one opening: other routes to the same field, every hand trap
// on every route, the following turn and the opponent-turn field trial.
export function resilience(deck,line,{traps=3,routes=2,search=24,defense=true}={},progress){
 const ranking=rankRoutes(deck,line,traps,progress,{limit:routes+1,budget:search})
 const first=ranking.reports[0]
 const rows=ranking.rows.slice().sort((a,b)=>a.index-b.index)
 return {key:line.key,runs:first.runs,warnings:first.warnings,routes:rows.map(row=>{
   const route=first.rows[row.index].line
   const item={index:row.index,line:route,next:row.next,traps:ranking.reports.map(report=>{
     const test=report.rows[row.index]
     // Only a changed line needs its moves. A direct result repeats the route.
     const tests=test.tests.map(t=>t.outcome==='adapted'?t:{...t,moves:[],notes:[]})
     return {trap:report.trap,windows:test.windows,issues:test.issues,tests,...summarize(test)}
   })}
   if(defense)item.defense=shield(deck,route||line)
   return item
 })}
}
