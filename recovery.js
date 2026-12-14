import {trial} from './trials.js'
import {discover} from './discovery.js'
import {replay} from './decisions.js'
import {meets} from './profiles.js'
import {name} from './cards.js'
import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const data=JSON.parse(readFileSync('analysis.json'))
const audit=[]
for(const set of data){
  for(const r of set.results.filter(r=>r.full)){
    const cases=[]
    const failed={}
    for(let i=1;i<=r.full.total;i++){
      let record
      const ok=trial(set.deck,r.opening,r.lines[0],set.profile,i,true,(reason,hand,deck,seed)=>{
        failed[reason]=(failed[reason]??0)+1
        const options={seed}
        const result=discover(deck,hand,{budget:12,width:4,settings:options})
        const route=result.lines.find(l=>meets(set.profile,l.board))
        if(route)assert.ok(replay(deck,hand,route,undefined,options))
        record={trial:i,reason,hand:hand.map(name),recovered:!!route,issues:result.issues,route}
      })
      if(!ok)cases.push(record)
    }
    assert.equal(r.full.total-cases.length,r.full.hits)
    r.full.failed=failed
    r.full.recovered=cases.filter(x=>x.recovered).length
    set.audit=cases
    audit.push({profile:set.profile,opening:r.opening.map(name),sample:r.full,cases})
    console.log(r.full)
  }
}
writeFileSync('audit.json',JSON.stringify(audit,null,2))
writeFileSync('analysis.json',JSON.stringify(data))
