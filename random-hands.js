import {readFileSync,writeFileSync} from 'node:fs'
import {trial,shuffle} from './trials.js'
import {identify} from './match.js'
import {replay} from './decisions.js'
import assert from 'node:assert/strict'
const deck=JSON.parse(readFileSync('analysis.json'))[0].deck
const count=Number(process.argv[2]||300)
assert.ok(Number.isInteger(count)&&count>0&&count<=10000)
const starters=JSON.parse(readFileSync('consistency.json')).map(({profile,opening,line})=>({
  profile,opening,line:identify(deck,opening,line)
})).sort((a,b)=>a.line.steps.length-b.line.steps.length)
const results=[]
for(let n=1;n<=count;n++){
  const main=deck.main.slice()
  shuffle(main,Math.imul(n+7331,0x45d9f3b))
  const fixed={deck:{...deck,main},hand:main.slice(0,5),seed:[11n,BigInt(n+50),1n,9n]}
  const item={hand:fixed.hand}
  for(const profile of ['toon','link']){
    const matching=starters.filter(s=>s.profile===profile&&fixed.hand.includes(s.opening[0]))
    const log=item[profile]={starters:matching.map(s=>s.opening[0]),attempts:0}
    for(const s of matching){
      log.attempts++
      const ok=trial(deck,s.opening,s.line,profile,n,true,undefined,(actual,hand,d,seed)=>{
        assert.ok(replay(d,hand,actual,undefined,{seed}))
        log.hit=s.opening[0]
      },fixed)
      if(ok)break
    }
  }
  results.push(item)
  if(n%50===0)console.log(n)
}
const counts={total:count}
for(const p of ['toon','link']){
  counts[p]={available:results.filter(x=>x[p].starters.length>0).length,
    success:results.filter(x=>x[p].hit).length}
}
counts.either=results.filter(x=>x.toon.hit||x.link.hit).length
counts.both=results.filter(x=>x.toon.hit&&x.link.hit).length
console.log(counts)
writeFileSync('random-hands.json',JSON.stringify({counts,results}))
