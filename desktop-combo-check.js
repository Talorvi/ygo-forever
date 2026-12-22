// Wątek sprawdzania linii ze skrzynki combo (desktop-combos.js): ten sam pakiet silnika co strona i kolejka,
// talia w trybie z pliku (lenient, Genesys), import listy jak „Własne combo” (manualList). trim: ręka skracana do użytych kart.
import {parentPort,workerData} from 'node:worker_threads'
import {readFileSync} from 'node:fs'
let response
globalThis.self={postMessage:m=>{if(m?.type!=='progress')response=m}}
try{
 await import('./studio.bundle.mjs')
 const call=async data=>{
   response=null
   await self.onmessage({data})
   if(!response||response.type==='error')throw Error(response?.message||'Brak wyniku silnika')
   return response
 }
 await call({type:'init',payload:readFileSync(new URL('./studio.payload',import.meta.url),'utf8')})
 await call({type:'parse',ydk:workerData.ydk,lenient:workerData.lenient===true,...(workerData.ruleset?{ruleset:workerData.ruleset}:{})})
 parentPort.postMessage(await call({type:'manualList',text:workerData.text,...(workerData.trim?{trim:workerData.trim}:{})}))
}catch(e){parentPort.postMessage({type:'error',message:e.message})}
