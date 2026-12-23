import {parentPort,workerData} from 'node:worker_threads'
import {readFileSync} from 'node:fs'
import {encoder,changed} from './desktop-plan.js'
const p=workerData
// Use the very same compiled engine as the interactive trainer.
let response
globalThis.self={postMessage:m=>{response=m}}
await import('./studio.bundle.mjs')
async function call(data){
 response=null
 await self.onmessage({data})
 if(!response||response.type==='error')throw Error(response?.message||'Brak wyniku silnika')
 return response
}
await call({type:'init',payload:readFileSync('studio.payload','utf8')})
await call({type:'parse',ydk:encoder(p.deck),lenient:p.lenient===true,...(p.ruleset?{ruleset:p.ruleset}:{})})
let last=-1
parentPort.on('message',async({idx,winner,seek})=>{
 try{
   let result
   if(p.kind==='scan'&&p.hands){
     // Ręka 3–6 kart (zadanie „ręka” albo jedna z „najlepszych trójek”): linie biblioteki jako ziarna i punkt odniesienia.
     const {coverage,lines,cards,reduced}=await call({type:'hand',hand:p.hands[idx],budget:p.budget,deep:p.deep,simulate:p.simulate,library:p.library})
     result={coverage,lines,cards,...(reduced?{reduced}:{})}
   }else if(p.kind==='scan'&&seek){
     // Drugi etap skanu: seek z desktop-queue.js (szukacz, ocena jego najlepszej linii i lepsze linie starterów).
     const {seeker,lines,cards}=await call({type:'seeker',...seek,target:p.target||0,simulate:p.simulate})
     result={seeker,lines,cards}
   }else if(p.kind==='scan'){
     // reduced: najlepsza linia z ręką skróconą do użytych kart; scala ją reopen (desktop-plan.js).
     const {coverage,lines,cards,reduced}=await call({type:'job',index:idx,budget:p.budget,scope:p.scope,target:p.target||0,dual:p.dual,deep:p.deep,end:p.end===true,...(p.burn?{burn:true}:{}),...(p.battle?{battle:p.battle}:{}),...(p.rival?{rival:p.rival}:{}),simulate:p.simulate})
     result={coverage,lines,cards,...(reduced?{reduced}:{})}
   }else if(p.kind==='insight'){
     const options={traps:p.traps,routes:p.routes,search:p.search,defense:p.defense}
     // Ostatnie jednostki zadania to linie ręczne dołączone do rankingu.
     const own=p.manual?.[idx-(p.total-p.manual.length)]
     const {coverage,lines,study,cards}=await call(own?{type:'insightLine',line:own,options}:{type:'insight',index:idx,budget:p.budget,options,...(p.end?{end:true}:{})})
     result={coverage,lines,study,cards}
   }else{
     const test=idx>=p.train
     const candidate=test?winner:Math.floor(idx/p.n)
     const key=test?-2:candidate
     if(key!==last){
       const config={goal:p.goal,seed:p.seed,budget:test?p.checkBudget:p.budget}
       const other=candidate?encoder(changed(p.deck,p.changes[candidate])):null
       await call({type:'handSetup',other,otherLenient:p.lenient===true,config})
       last=key
     }
     if(test){
       // Hold-out deals use their own range of indices and never train the optimizer.
       result=(await call({type:'handJob',index:p.n+idx-p.train})).results
     }else{
       const row=(await call({type:'singleHand',index:idx%p.n})).result
       result={hit:row.hit,warn:!!row.issues.length}
     }
   }
   parentPort.postMessage({idx,result})
 }catch(e){parentPort.postMessage({error:e.message})}
})
parentPort.postMessage({ready:true})
