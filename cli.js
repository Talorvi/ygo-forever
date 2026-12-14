import {readFileSync,writeFileSync} from 'node:fs'
import {titles} from './profiles.js'
import {Worker} from 'node:worker_threads'
import {cpus,availableParallelism,freemem} from 'node:os'
import {parse,openings,name,format,card} from './cards.js'
const [file='demo.ydk',goal='0',limit='6']=process.argv.slice(2)
const profile=Object.hasOwn(titles,goal)?goal:''
const target=profile?0:Number(goal),budget=Number(limit)
if(!Number.isSafeInteger(target)||target<0||(target&&!card(target))) throw Error('Nieznany cel')
if(!Number.isSafeInteger(budget)||budget<1||budget>5000) throw Error('Budżet 1–5000')
const deck=parse(readFileSync(file,'utf8'))
const hands=openings(deck.main)
const workers=Math.max(1,Math.min(availableParallelism()-1,Math.floor(freemem()/2**30),8))
console.log(format,cpus()[0]?.model,workers,'wątków roboczych')
const results=[]
let next=0,done=0
function work(){
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./worker.js',import.meta.url),{workerData:{deck,target,budget,profile,depth:profile?128:36}})
    let i
    function send(){
      if(next===hands.length){worker.terminate().then(resolve,reject);return}
      i=next++
      worker.postMessage(hands[i])
    }
    worker.on('error',reject)
    worker.on('message',r=>{
      results[i]=r
      if(++done%20===0||done===hands.length) console.log(done,'/',hands.length)
      send()
    })
    send()
  })
}
await Promise.all(Array.from({length:workers},work))
const names=Object.fromEntries([...deck.main,...deck.extra,...deck.side].map(id=>[id,name(id)]))
for(const r of results){
  for(const id of r.opening) names[id]=name(id)
  for(const l of r.lines) for(const id of Object.values(l.board).flat()) names[id]=name(id)
}
if(target) names[target]=name(target)
const json=JSON.stringify({format,deck,target,budget,names,results,profile,title:titles[profile]})
const base=profile||'report'
writeFileSync(base+'.json',json)
writeFileSync(base+'.html',readFileSync('template.html','utf8').replace('/*DATA*/',()=>json.replaceAll('<','\\u003c')))
console.log('Z wynikiem',results.filter(x=>x.lines.length).length,'Z ostrzeżeniami',results.filter(x=>x.issues.length).length)
