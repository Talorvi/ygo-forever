import {deepen,score,DEEP_RUNS} from './discovery.js'
import {replay} from './decisions.js'
import {value as boardValue} from './evaluate.js'
import {goalNormalize,goalMatch} from './goal-data.js'
import {card} from './cards.js'

// Droga do wskazanego pola na metodzie 1.3 (deepen), w dwóch częściach o wspólnym budżecie:
// (1) zwykłe przeszukiwanie z dotychczasową oceną pola, w którym sprawdzamy każdy stan, przez który przeszła
//     rozgrywka: pole z potworem, który zwykle idzie dalej na materiał, bywa takim etapem;
// (2) przeszukiwanie z oceną rozgrywki równą zgodności z celem, zaczęte od najlepszej drogi z części (1)
//     jako linii-ziarna. Dotychczasowa ocena pola rozstrzyga w nim tylko remisy i nigdy nie przeważa
//     jednej jednostki celu.
// Po pełnej zgodności szukamy jeszcze krótko krótszej drogi i kończymy. Wynik jest odtwarzany kontrolnie.
// Nic tutaj nie zna kart ani talii; przy tym samym budżecie wynik jest ten sam (deadline go zmienia).
export const GOAL_BUDGETS=[2,6,12,24,48,96]
const START={monsters:[],spells:[],grave:[],banished:[],facedown:[]}
const usual=b=>boardValue(b)+0.1*score(b)
// seed: kroki znanej linii (linia-ziarno), od której zaczyna przeszukiwanie.
// extra: ile rozgrywek po pierwszym osiągnięciu celu (domyślnie ćwierć budżetu, co najmniej 6).
export function goalPath(deck,opening,goal,{budget=6,seed,deadline,onRun,settings,extra}={}){
 const g=goalNormalize(goal),limit=budget*DEEP_RUNS
 const after=extra??Math.max(6,Math.ceil(limit/4))
 const unit=10/Math.max(1,goalMatch(START,g,card).total)
 let done=0,before=0,reachedAt=0
 const seen=b=>{
   const m=goalMatch(b,g,card)
   if(m.reached&&!reachedAt)reachedAt=done+1
   return m
 }
 const tell=runs=>{done=before+runs;onRun?.(done,limit)}
 const order=(a,b)=>b.m.met-a.m.met||b.m.progress-a.m.progress||a.l.steps.length-b.l.steps.length||b.l.value-a.l.value||b.l.score-a.l.score||a.i-b.i
 const rows=[],issues=new Set(),stats=[]
 const keep=found=>{
   for(const l of found.lines)rows.push({l,i:rows.length,m:goalMatch(l.board,g,card)})
   for(const x of found.issues)issues.add(x)
   stats.push(found.stats)
   before+=found.runs
   done=before
 }
 const first=Math.max(1,Math.floor(limit/2))
 keep(deepen(deck,opening,{runs:first,seed,deadline,settings,outcome:b=>{seen(b);return usual(b)},onRun:tell,until:()=>reachedAt>0}))
 const lead=rows.slice().sort(order)[0]
 const left=reachedAt?Math.min(after,limit-before):limit-before
 if(left>0&&!(deadline&&Date.now()>deadline)){
   const stop=reachedAt?0:after
   keep(deepen(deck,opening,{runs:left,seed:lead?.l.steps??seed,deadline,settings,onRun:tell,
     outcome:b=>{const m=seen(b),old=Math.max(0,usual(b));return 10*m.progress+0.45*unit*old/(old+5)},
     until:()=>stop>0&&reachedAt>0&&done>=reachedAt+stop}))
 }
 // Najlepsza zgodność; remisy: krótsza linia, potem dotychczasowa ocena pola.
 rows.sort(order)
 let best=null,tries=0
 for(const r of rows){
   if(tries++>=8)break
   let ok=false
   try{ok=replay(deck,opening,r.l,undefined,settings)}catch(e){issues.add(e.message)}
   if(ok){best=r;break}
   issues.add('Kontrolne odtworzenie dało inne pole.')
 }
 const start=goalMatch({...START,hand:opening},g,card)
 const m=best?best.m:start
 return {opening,goal:g,fit:m.fit,met:m.met,total:m.total,reached:m.reached,missing:m.missing,
   line:best?{steps:best.l.steps,board:best.l.board,actions:best.l.actions}:null,decisions:best?best.l.steps.length:0,
   start:start.fit,runs:before,limit,reachedAt,stats,issues:[...issues]}
}
