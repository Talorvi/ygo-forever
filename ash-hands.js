import {readFileSync,writeFileSync} from 'node:fs'
import {Worker,isMainThread,workerData,parentPort} from 'node:worker_threads'
import {availableParallelism} from 'node:os'
import {prepare,windows,testWindow} from './interruptions.js'
import {trial} from './trials.js'
import assert from 'node:assert/strict'
const ASH=14558127
function evaluate(row){
 const {deck,limit,budget}=workerData
 const base=prepare(deck,row)
 const list=[]
 for(const c of row.cases.filter(c=>c.status==='direct').slice(0,limit)){
  const ok=trial(deck,row.opening,{steps:base.route},row.profile,c.n,true,undefined,(line,hand,shuffled,seed)=>{
    assert.deepEqual(hand,c.hand)
    const ctx={...base,deck:shuffled,opening:hand,line,seed}
    const {path,spots}=windows(ctx,ASH)
    if(!spots.length){list.push({n:c.n,hand,outcome:'unavailable'});return}
    const test=testWindow(ctx,ASH,path,spots[0],budget)[0]
    list.push({n:c.n,hand,...test})
  })
  assert.ok(ok)
 }
 return {profile:row.profile,opening:row.opening,list}
}
if(!isMainThread)parentPort.on('message',row=>parentPort.postMessage(evaluate(row)))
else{
 const deck=JSON.parse(readFileSync('analysis.json'))[0].deck
 const rows=JSON.parse(readFileSync('consistency.json'))
 const limit=100,budget=8,output=[]
 let next=0
 function work(){
   return new Promise((resolve,reject)=>{
    const w=new Worker(new URL(import.meta.url),{workerData:{deck,limit,budget}})
    let i
    function send(){
      if(next===rows.length){w.terminate().then(resolve,reject);return}
      i=next++
      w.postMessage(rows[i])
    }
    w.on('error',reject)
    w.on('message',r=>{
      output[i]=r
      console.log(i,r.profile,r.opening,r.list.length,r.list.filter(t=>t.outcome==='adapted'||t.outcome==='direct').length)
      send()
    })
    send()
   })
 }
 await Promise.all(Array.from({length:Math.min(4,availableParallelism())},work))
 writeFileSync('ash-hands.json',JSON.stringify({limit,budget,rows:output}))
}
