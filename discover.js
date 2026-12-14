import {Worker} from 'node:worker_threads'
import {availableParallelism,freemem} from 'node:os'
import {readFileSync,writeFileSync} from 'node:fs'
import {parse,openings} from './cards.js'
import {gzipSync} from 'node:zlib'
const [file='toon.ydk',limit='10',widthArg='4',output='discovery.json.gz']=process.argv.slice(2)
const budget=Number(limit),width=Number(widthArg)
if(![budget,width].every(n=>Number.isSafeInteger(n)&&n>=1&&n<=500))throw Error('Budżet i szerokość 1–500')
const deck=parse(readFileSync(file,'utf8')),hands=openings(deck.main)
const workers=Math.max(1,Math.min(availableParallelism(),Math.floor(freemem()/2**30),6))
const results=[]
let next=0,done=0
const start=Date.now()
function work(){
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./discover-worker.js',import.meta.url),{workerData:{deck,width,budget}})
    let i
    function send(){
      if(next===hands.length){worker.terminate().then(resolve,reject);return}
      i=next++
      worker.postMessage(hands[i])
    }
    worker.on('error',reject)
    worker.on('message',r=>{
      results[i]=r
      if(++done%25===0||done===hands.length)console.log(done,hands.length,(Date.now()-start)/1000)
      send()
    })
    send()
  })
}
await Promise.all(Array.from({length:workers},work))
writeFileSync(output,gzipSync(JSON.stringify({deck,budget,width,results,workers,seconds:(Date.now()-start)/1000})))
