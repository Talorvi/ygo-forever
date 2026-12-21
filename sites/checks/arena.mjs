import assert from 'node:assert/strict'
import {readFileSync as file} from 'node:fs'
const presets=JSON.parse(file('lib/presets.json','utf8')),salt=crypto.randomUUID()
const call=async(u,p,n=200)=>{
 const r=await fetch('http://127.0.0.1:49189/api/arena',{method:'POST',headers:{...(u?{'oai-authenticated-user-id':salt+u}:{}),'Content-Type':'application/json','X-Arena':'1'},body:JSON.stringify(p)})
 const j=await r.json();assert.equal(r.status,n,p.op+' '+j.error);return j
}

const a=await call('a',{op:'save',name:'YDK',list:presets[0].list})
const id=a.decks[0].id
assert.equal((await call('b',{op:'home'})).decks.length,0)
await call('b',{op:'delete',id},403)
await call('b',{op:'save',id,list:presets[0].list,name:'X'},403)
await call('a',{op:'delete',id:'memento'},403)
await call('a',{op:'save',id:'memento',name:'X',list:presets[2].list},403)
await call('a',{op:'save',name:'Test',list:'#main\n11223344'},400)
const r=await call('a',{op:'create',deck:id,first:0})
const code=r.code
await call('b',{op:'read',code},404)
const g=await call('b',{op:'join',deck:'toon-ftk',code})
assert.ok(!g.job&&!g.lists&&!g.seed)
const h=await call('a',{op:'read',code})
assert.equal(h.job.lists.length,2)
await call('c',{op:'join',deck:'memento',code},409)
const result={sides:[123,234].map((id,i)=>({view:{you:{cards:[id]},ai:{hand:5}},state:{options:i?[]:[{label:'Pas'}]},events:[],info:{turn:1}})),actor:0,winner:null}
await call('b',{op:'result',result,code,rev:h.rev},403)
const s=await call('a',{op:'result',result,code,rev:h.rev})
const v=await call('b',{op:'read',code})
assert.deepEqual(v.view,result.sides[1])
await call('b',{op:'move',pick:0,rev:s.rev,code},403)
await call('a',{op:'move',pick:999,rev:s.rev,code},400)
await call('a',{op:'move',pick:0,rev:s.rev,code})
await call('a',{op:'move',pick:0,rev:s.rev,code},409)
const multi={cut:true,min:2,max:2,cards:[{i:0},{i:1},{i:2}]}
result.sides[1].state.multi=multi
result.actor=1
const m=await call('a',{op:'result',code,rev:s.rev+1,result})
for(const indices of [[0],[1,1],[1,3],[0,2,1]])await call('b',{op:'move',indices,code,rev:m.rev},400)
const pending=await call('b',{op:'move',indices:[0,2],code,rev:m.rev})
await call('b',{op:'rejectSet',code,rev:pending.rev},403)
const host=await call('a',{op:'read',code})
assert.deepEqual(host.job.moves.at(-1),{indices:[0,2]})
const retry=await call('a',{op:'rejectSet',code,rev:pending.rev})
const guest=await call('b',{op:'read',code})
assert.equal(guest.invalidSet,true)
assert.equal(guest.stage,'play')
assert.equal(guest.steps,m.steps)
const end=await call('b',{op:'resign',code,rev:retry.rev})
assert.equal(end.winner,0)
await call('a',{op:'close',code,rev:end.rev})
await call('b',{op:'read',code},404)
const changed=a.decks[0].changed
await call('b',{op:'study',id,changed},409)
await call('b',{op:'home',scope:a.scope},403)
await call('a',{op:'delete',id,changed:changed-1},409)
const u=await call('a',{op:'save',name:'edited',id,changed,list:presets[1].list,study:'eA=='})
await call('a',{op:'save',name:'old',id,changed,list:presets[0].list},409)
assert.equal((await call('a',{op:'study',id,changed:u.changed})).study,'eA==')
const invalid=await call('a',{op:'save',list:'#main\n#extra\n!side',name:'pusta',study:'eA=='})
assert.equal(invalid.studioOnly,1)
await call('a',{op:'create',deck:invalid.id},400)
await call('a',{op:'draftSave',data:'[{}]',changed:0})
await call('a',{op:'draftSave',data:'[]',changed:0},409)
assert.equal((await call('b',{op:'drafts'})).data,'[]')
await call('a',{op:'delete',id,changed:u.changed})
console.log('PASS auth, decks, access, key, revision, board projection, moves and close')
{
const sample=JSON.parse(file('lib/starter.json','utf8'))
const home=await call('g',{op:'home'})
const score=home.builtins.find(d=>d.id===sample.id).points
assert.ok(score>0&&score<=100)
const own=await call('g',{op:'save',name:'Genesys',genesys:true,study:'eA==',list:sample.list})
assert.equal(own.studioOnly,0)
const create={op:'create',ruleset:'genesys',deck:own.id,cap:score}
for(const cap of [-1,score-1,2.4,'100'])await call('g',{...create,cap},400)
await call('g',{...create,deck:'memento',cap:10000},400)
await call('g',{...create,ruleset:'x'},400)
const waitRoom=await call('g',create)
const invite={code:waitRoom.code,op:'rules'}
assert.deepEqual(await call('other',invite),{ruleset:'genesys',cap:score,date:home.genesysDate})
await call('other',{...invite,op:'join',deck:'memento',ruleset:'tcg'},400)
await call('other',{...invite,op:'join',deck:'branded',cap:9999},400)
const guest=await call('other',{...invite,op:'join',deck:sample.id})
assert.equal(guest.ruleset,'genesys')
assert.ok(!guest.job)
const resume=await call('g',{...invite,op:'read'})
assert.equal(resume.job.ruleset,'genesys')
assert.equal(resume.job.cap,score)
const solo=await call('g',{...create,solo:true,second:sample.id})
assert.equal(solo.job.ruleset,'genesys')
console.log('Genesys · 1v1, room privacy, host limits, solo OK')
}
