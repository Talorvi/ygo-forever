import {update} from './match-worker.js'
import {readFileSync as file} from 'node:fs'
import {strict as assert} from 'node:assert'
const presets=JSON.parse(file(process.argv[2]+'/lib/presets.json','utf8'))
let aims=0,attacks=0,anim=0
for(const [i,d] of presets.entries()){
 const job={code:d.id,first:i%2,lists:[d.list,presets[(i+1)%8].list],seed:[2,8,7,3,13,91],moves:[]}
 let state,used=new Set()
 for(let n=0;n<150;n++){
   state=update(job)
   const {actor,sides}=state
   for(const v of sides){
    assert.equal(typeof v.view.ai.hand,'number')
    assert.equal(typeof v.view.ai.extra,'number')
    for(const c of v.view.ai.m.concat(v.view.ai.s))if(c&&c[1]&10)assert.equal(c[0],0)
    if(v.events.some(e=>e.t==='summon'))anim++
   }
   if(state.winner!=null||sides[0].info.turn>4)break
   const o=sides[actor].state.options
   assert.equal(sides[1-actor].state.options.length,0)
   assert.ok(o.length)
   const pick=re=>o.findIndex(x=>re.test(x.label))
   let p=pick(/^(Pas|Nie$)/)
   if(p<0&&!used.has(sides[0].info.turn)){p=pick(/^(Normal Summon|Set potwora|Ustaw)/);if(p>=0)used.add(sides[0].info.turn)}
   if(p<0)p=pick(/^(Atak · |Przejdź do Battle Phase)/)
   if(p<0)p=pick(/Zakończ turę/)
   if(p<0)p=0
   if(o[p].label.startsWith('Atak · '))attacks++
   const target=o[p].targets?.[0]
   if(target!=null)aims++
   job.moves.push({i:p,target:target??null,declare:null})
 }
 console.log(d.name,job.moves.length,state.sides[0].info.turn,used.size)
 assert.ok(state.sides[0].info.turn>=3)
 const replay=update({...job,code:'replay'+d.id})
 assert.deepEqual(replay,state)
}
console.log({aims,attacks,anim});assert.ok(aims&&attacks&&anim)

const starter=JSON.parse(file(process.argv[2]+'/lib/starter.json','utf8'))
for(const first of [0,1]){
 const job={code:'test-g'+first,ruleset:'genesys',lists:[starter.list,starter.list],seed:[71,99,5],first,moves:[]}
 const state=update(job)
 assert.equal(state.actor,first)
 for(const side of state.sides){
  assert.equal(side.view.you.m.length,5)
  assert.equal(side.view.ai.m.length,5)
  assert.equal(typeof side.view.ai.hand,'number')
 }
 const options=state.sides[first].state.options
 const summon=options.findIndex(o=>o.label.startsWith('Normal Summon'))
 job.moves.push({i:Math.max(summon,0)})
 const after=update(job)
 assert.deepEqual(update({...job,code:'resume-g'+first}),after)
 assert.equal(update({...job,code:'back-tcg'+first,moves:[],ruleset:'tcg'}).sides[0].view.you.m.length,7)
}
console.log('Genesys · both seats, replay, TCG reset OK')
