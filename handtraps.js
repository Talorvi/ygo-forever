import {readFileSync,writeFileSync} from 'node:fs'
import {isMainThread,Worker,parentPort,workerData} from 'node:worker_threads'
import {availableParallelism} from 'node:os'
import {prepare,windows,testWindow,traps} from './interruptions.js'
import {name} from './cards.js'
import assert from 'node:assert/strict'
if(!isMainThread){
 const {deck,rows,budget}=workerData
 const cache=new Map()
 parentPort.on('message',({i,trap})=>{
   if(!cache.has(i))cache.set(i,prepare(deck,rows[i]))
   const ctx=cache.get(i)
   const {spots,path}=windows(ctx,trap)
   const errors=[],tests=[]
   for(const spot of spots){
     try{tests.push(...testWindow(ctx,trap,path,spot,budget))}
     catch(e){errors.push({number:spot.number,message:e.message.slice(0,200)})}
   }
   parentPort.postMessage({trap,windows:spots.length,tests,errors})
 })
}else{
 const budget=Number(process.argv[2]||6)
 assert.ok(Number.isInteger(budget)&&budget>=1&&budget<=100)
 const deck=JSON.parse(readFileSync('analysis.json'))[0].deck
 const rows=JSON.parse(readFileSync('consistency.json')).map(({opening,profile,line})=>({opening,profile,line}))
 const tasks=rows.flatMap((row,i)=>traps.map(trap=>({i,trap})))
 const output=rows.map(({opening,profile})=>({opening,profile,probes:[]}))
 let next=0,done=0
 function worker(){
  return new Promise((resolve,reject)=>{
    const w=new Worker(new URL(import.meta.url),{workerData:{deck,rows,budget}})
    let job
    function send(){
      if(next===tasks.length){w.terminate().then(resolve,reject);return}
      job=tasks[next++];w.postMessage(job)
    }
    w.on('error',reject)
    w.on('message',probe=>{
      output[job.i].probes[traps.indexOf(job.trap)]=probe
      if(probe.errors.length)console.log('ERROR',job.i,job.trap,probe.errors[0])
      if(++done%10===0)console.log(done,tasks.length)
      send()
    })
    send()
  })
 }
 await Promise.all(Array.from({length:Math.min(4,availableParallelism())},worker))
 const names=Object.fromEntries([...traps,...deck.main,...deck.extra,27204312].map(id=>[id,name(id)]))
 const all=output.flatMap(r=>r.probes)
 console.log('Kontrole',all.length,'okna',all.reduce((a,p)=>a+p.windows,0),'próby',all.flatMap(p=>p.tests).length,'błędy',all.flatMap(p=>p.errors).length)
 writeFileSync('handtraps.json',JSON.stringify({budget,names,traps,rows:output}))
}
