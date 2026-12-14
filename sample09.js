import {readFileSync,writeFileSync} from 'node:fs'
import {Worker,isMainThread,workerData,parentPort} from 'node:worker_threads'
import {parse} from './cards.js'
import {alignDecks,handTest} from './hands09.js'

const raw=readFileSync('toon.ydk','utf8')
const other=raw.replace('14883228','57103969')
const decks=alignDecks(parse(raw),parse(other))
const config={budget:6,seed:2026,goal:{type:'extra'},count:300}
if(isMainThread){
 const rows=await Promise.all(decks.map((_,i)=>new Promise((resolve,reject)=>{
   const w=new Worker(new URL(import.meta.url),{workerData:i})
   w.once('message',resolve);w.once('error',reject)
 })))
 for(const set of rows)console.log(set.filter(r=>r.hit).length,set.filter(r=>r.issues.length).length)
 writeFileSync('sample09.json',JSON.stringify({config,other,title:'Toon • +1 Tenki, −1 Typhoon',rows}))
 writeFileSync('variant09.ydk',other)
}else{
 const out=[]
 for(let i=0;i<config.count;i++){
   out.push(handTest(decks[workerData],config,i))
   if(i%50===49)console.log(workerData,i+1)
 }
 parentPort.postMessage(out)
}
