import {identify} from './match.js'
import {readFileSync,writeFileSync} from 'node:fs'
import {trial} from './trials.js'
import {discover} from './discovery.js'
import {meets} from './profiles.js'
import {replay} from './decisions.js'
import {isMainThread,Worker,workerData,parentPort} from 'node:worker_threads'
import {availableParallelism} from 'node:os'
import assert from 'node:assert/strict'
function evaluate({deck,profile,opening,source,line,total}){
  const cases=[]
  const annotated=identify(deck,opening,line)
  for(let n=1;n<=total;n++){
    let result={n}
    try{
      const ok=trial(deck,opening,annotated,profile,n,true,(reason,hand,shuffled,seed)=>{
        Object.assign(result,{hand,reason,status:'miss'})
        const found=discover(shuffled,hand,{budget:12,width:4,settings:{seed}})
        const alt=found.lines.find(l=>meets(profile,l.board))
        result.issues=found.issues
        if(alt){
          assert.ok(replay(shuffled,hand,alt,undefined,{seed}))
          Object.assign(result,{status:'alt',line:alt})
        }
      },(actual,hand)=>{
        Object.assign(result,{status:'direct',hand,board:actual.board})
      })
      assert.equal(ok,result.status==='direct')
    }catch(e){result.status='error';result.error=e.message}
    cases.push(result)
  }
  return {profile,opening,source,line,cases}
}
if(!isMainThread){
  parentPort.on('message',job=>parentPort.postMessage(evaluate({...job,deck:workerData})))
}else{
  const [, ...sets]=JSON.parse(readFileSync('analysis.json'))
  const total=Number(process.argv[2]||100)
  assert.ok(Number.isInteger(total)&&total>=1&&total<=1000)
  assert.ok(sets.length)
  const deck=sets[0].deck
  const jobs=[]
  for(const set of sets){
    const ref=JSON.parse(readFileSync(set.profile+'-verified.json'))
    assert.deepEqual(set.deck,ref.deck)
    for(const [i,r] of set.results.entries()){
      if(r.opening.length!==1)continue
      const line=r.lines[0]??ref.results[i].lines[0]
      if(!line)continue
      assert.ok(meets(set.profile,line.board))
      jobs.push({profile:set.profile,opening:r.opening,source:r.lines.length?'0.3':'0.2',line,total})
    }
  }
  const results=[]
  let next=0
  function worker(){
    return new Promise((resolve,reject)=>{
      const w=new Worker(new URL(import.meta.url),{workerData:deck})
      let i
      function send(){
        if(next>=jobs.length){w.terminate().then(resolve,reject);return}
        i=next++
        w.postMessage(jobs[i])
      }
      w.on('error',reject)
      w.on('message',r=>{
        results[i]=r
        console.log(r.profile,r.opening[0],['direct','alt','miss','error'].map(k=>r.cases.filter(c=>c.status===k).length))
        send()
      })
      send()
    })
  }
  await Promise.all(Array.from({length:Math.min(4,availableParallelism())},worker))
  writeFileSync('consistency.json',JSON.stringify(results))
}
