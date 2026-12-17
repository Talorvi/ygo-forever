import {discover} from './discovery.js'
import {battleScenario,rivalScenario} from './manual-data.js'
import {lesson,lookup} from './studio-engine.js'
import {fieldKeys} from './studio-analysis.js'
import {pickFields} from './field-pick.js'
import {followup} from './followup.js'
import {card} from './cards.js'

// Linie jednego otwarcia tak jak w analizie talii na stronie (worker) i w npm run build:presets.
// seeds: kroki znanych linii przeniesione na rękę 3–6 kart (tylko metoda 1.3, bez wariantów).
export function analyze(deck,opening,budget,target,reference,dual=false,simulate=false,deep=false,endTurn=false,burn=false,battle=null,rival=null,seeds=null){
 // Metoda 1.3 zastępuje 0.8; wynik sortuje według interakcji pola. endTurn: wariant „1.3 • do końca tury”;
 // burn: wariant „1.3 • FTK / obrażenia” (ranking według zwycięstwa i obrażeń, pole rozstrzyga remisy);
 // battle: wariant „1.3 • OTK jako drugi” (scenariusz pola rywala; tura gracza jako drugiego z Battle Phase).
 if(battle!=null&&!battleScenario(battle))throw Error('Nieznany scenariusz pola rywala')
 // rival: wariant „1.3 • przez turę rywala” (scenariusz tury rywala; linia kończy się na początku tury 3).
 if(rival!=null&&!rivalScenario(rival))throw Error('Nieznany scenariusz tury rywala')
 const otk=deep&&battle?battle:null,through=deep&&rival&&!otk?rival:null
 const r=discover(deck,opening,{budget,width:4,method:deep?'deep':undefined,endTurn:deep&&endTurn&&!burn&&!otk&&!through,...(deep&&burn&&!otk&&!through?{burn:true}:{}),...(otk?{battle:otk}:{}),...(through?{rival:through}:{}),...(deep&&seeds?.length?{seeds}:{})})
 if(dual&&!deep){
   const old=discover(deck,opening,{budget,width:4,optimize:false})
   r.runs+=old.runs
   r.issues=[...new Set([...r.issues,...old.issues])]
   r.lines.push(...old.lines)
   r.lines.sort((a,b)=>b.score-a.score||a.actions-b.actions||a.steps.length-b.steps.length)
 }
 const lines=[],ids=new Set(),routes=new Map(),all=new Map()
 for(const l of r.lines){const keys=fieldKeys(l.board),k=keys.join();if(!all.has(k))all.set(k,keys)}
 // Układ da się pokazać, gdy spełnia filtr wymaganej karty i przechodzi kontrolne odtworzenie.
 const usable=({best:l})=>{
   if(target&&![...l.board.monsters,...l.board.spells].includes(target))return false
   if(routes.has(l))return !!routes.get(l)
   try{routes.set(l,lesson(deck,opening,l))}
   catch(e){routes.set(l,null);r.issues.push(e.message)}
   return !!routes.get(l)
 }
 if(!reference)for(const {best:l,boss} of pickFields(r.lines,card,{usable})){
   const route=routes.get(l)
   // Linia FTK kończy pojedynek: nie ma tury 3; linia OTK jako drugi to już nie tura 1, więc też bez „tury 3”.
   // Linia przez turę rywala kończy się już na początku tury 3: bez osobnej „tury 3”.
   if(simulate&&!route.win&&!route.battle&&!route.rival)route.next=followup(deck,route)
   // Karty rywala na etapach (linie OTK i przez turę rywala) spoza talii też trafiają do danych kart strony.
   for(const f of route.frames)for(const id of [...f.monsters,...f.spells,...f.hand,...f.grave,...f.banished,...(f.rival||[]).filter(Boolean).map(x=>x[0])])ids.add(id)
   // Pole dodane poza rankingiem: gwarantowane miejsce dla najcięższego przywołania otwarcia.
   lines.push({...route,key:opening.join('-')+'_'+lines.length,tags:[],...(boss?{boss}:{})})
 }
 const coverage={opening,runs:r.runs,issues:r.issues,stats:r.stats}
 if(opening.length===1)coverage.fields=[...all.values()]
 return {coverage,lines,cards:lookup([...ids].filter(id=>!deck.main.includes(id)&&!deck.extra.includes(id)))}
}
