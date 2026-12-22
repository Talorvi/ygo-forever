import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,mkdtempSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {setTimeout as delay} from 'node:timers/promises'
import {plan,changed,encoder} from './desktop-plan.js'
import {parse} from './cards.js'
import {Queue} from './desktop-queue.js'
import {Worker} from 'node:worker_threads'
import {dfCheck,dfPoints,dfReleased} from './deck-format.js'
import {card} from './cards.js'
const scan={title:'Próba',ydk:readFileSync('demo.ydk','utf8'),kind:'scan',scope:'all',threads:2,budget:2}
const opt={...scan,kind:'opt',n:5,hold:10,limit:2,seed:123,goal:{type:'extra'},checkBudget:6}
const file=()=>join(mkdtempSync(join(tmpdir(),'tcg-test-')),'db.sqlite')
async function until(q,id,fn){
 for(let i=0;i<1800;i++){
   const job=q.list().find(j=>j.id===id)
   if(job.state==='failed')throw Error(job.error)
   if(fn(job))return job
   await delay(50)
 }
 throw Error('Timeout')
}
test('Zamiany zachowują rozmiar i limity TCG oraz kolejność przy tym samym ziarnie',()=>{
 const a=plan({...opt,limit:512})
 assert.deepEqual(a,plan({...opt,limit:512}))
 const baseline=plan(opt)
 assert.deepEqual([baseline.available,...baseline.changes.slice(1).map(({from,to})=>[from,to])],
   [13,[911883,91152256],[69247929,91152256]])
 assert.ok(a.available>1)
 const keys=new Set()
 for(const c of a.changes){
   const b=parse(encoder(changed(a.deck,c)))
   assert.equal(b.main.length,a.deck.main.length)
   keys.add(b.main.slice().sort().join())
 }
 assert.equal(keys.size,a.changes.length)
 assert.throws(()=>plan({...opt,budget:12,checkBudget:2}))
 assert.deepEqual([plan(scan).deep,plan({...scan,deep:true,dual:true}).deep,plan({...scan,deep:true,dual:true}).dual],[false,true,false])
 assert.throws(()=>plan({...opt,threads:99}))
 assert.throws(()=>plan({...opt,goal:{type:'card',id:666}}))
})
test('Pauza, kolejka, ponowne otwarcie SQLite i wznowienie bez powtórzeń',async()=>{
 const path=file()
 let q=new Queue(path)
 try{
   const a=q.add(scan),b=q.add(opt)
   q.action(b,'pause')
   await until(q,a,j=>j.count>3)
   q.action(a,'pause')
   const saved=q.list().find(j=>j.id===a).count
   q.close();q=new Queue(path)
   assert.ok(q.list().every(j=>j.state==='paused'))
   q.action(a,'resume')
   assert.equal(q.list().find(j=>j.id===a).count,saved)
   await until(q,a,j=>j.count>saved)
   q.close();q=new Queue(path)
   q.action(b,'resume')
   assert.equal(q.list().find(j=>j.id===b).state,'queued')
   const done=await until(q,a,j=>j.state==='done')
   const {data}=q.result(a)
   assert.equal(done.count,118)
   assert.equal(data.coverage.length,118)
   assert.equal(new Set(data.coverage.map(x=>x.opening.join())).size,118)
   assert.equal(data.lines.length,done.lines)
   assert.ok(data.lines.some(l=>l.frames.at(-1).monsters.includes(84013237)))
   const job=await until(q,b,j=>j.state==='done')
   assert.equal(job.count,25)
   const result=q.result(b).data
   assert.equal(result.checkBudget,6)
   assert.equal(result.scores.length,3)
   assert.equal(result.rows[0][0].index,5)
   assert.equal(result.rows[1].length,10)
   assert.ok(result.scores.every(r=>r.n===5))
   q.close();q=new Queue(path)
   assert.deepEqual(result,q.result(b).data)
   q.action(a,'remove')
   assert.equal(q.list().length,1)
   assert.equal(q.db.prepare('select count(*) as n from steps where job=?').get(a).n,0)
 }finally{q.close()}
})
test('Kolejka: ręka 3 kart zapisuje reduced, a wynik ma skróconą linię z oznaczeniem from',async()=>{
 const path=file()
 let q=new Queue(path)
 try{
   const id=q.add({title:'Ręka',ydk:readFileSync('toon.ydk','utf8'),kind:'scan',scope:'hand',hand:[34314989,8915275,14558127],threads:1,budget:2,deep:true})
   await until(q,id,j=>j.state==='done')
   const saved=JSON.parse(q.db.prepare('SELECT result FROM steps WHERE job=?').get(id).result)
   assert.deepEqual(saved.reduced.opening,[34314989])
   const {data}=q.result(id)
   assert.deepEqual(data.lines.filter(l=>!l.from).map(l=>l.key),saved.lines.map(l=>l.key))
   assert.deepEqual(data.lines.filter(l=>l.from).map(l=>[l.key,l.opening,l.from.opening]),[[saved.reduced.line.key,[34314989],saved.coverage.opening]])
   q.close();q=new Queue(path)
   assert.deepEqual(q.result(id).data,data)
 }finally{q.close()}
})
test('Kolejka: zadanie „Przeszukaj otwarcia” z filtrem wymaganej karty zapisuje tylko pola z tą kartą',async()=>{
 const UTOPIA=84013237
 assert.equal(plan({...scan,target:UTOPIA}).target,UTOPIA)
 assert.equal('target' in plan(scan),false)
 assert.equal('target' in plan({...scan,target:0}),false)
 assert.throws(()=>plan({...scan,target:666}),/Wymagana karta spoza talii/)
 assert.throws(()=>plan({...scan,target:'84013237'}),/Wymagana karta spoza talii/)
 const q=new Queue(file())
 try{
   const free=q.add({...scan,scope:'solo'}),only=q.add({...scan,scope:'solo',target:UTOPIA})
   assert.equal(q.list().find(j=>j.id===only).target,'Number 39: Utopia')
   assert.equal(q.list().find(j=>j.id===free).target,undefined)
   await until(q,only,j=>j.state==='done')
   const all=q.result(free).data,filtered=q.result(only).data
   assert.equal(filtered.target,UTOPIA)
   assert.equal(all.target,undefined)
   assert.equal(filtered.coverage.length,all.coverage.length)
   assert.ok(filtered.lines.length>0&&filtered.lines.length<all.lines.length)
   assert.ok(filtered.lines.every(l=>[...l.frames.at(-1).monsters,...l.frames.at(-1).spells].includes(UTOPIA)))
   assert.ok(all.lines.some(l=>!l.frames.at(-1).monsters.includes(UTOPIA)))
 }finally{q.close()}
})


test('Optymalizacja Genesys sprawdza punkty i kopie oraz kończy wszystkie próby workera',async()=>{
 const index=JSON.parse(readFileSync('data/lists/index.json','utf8'))
 const entry=index.genesys.find(e=>e.date==='2026-12-21')
 const list=dfPoints(readFileSync('data/lists/'+entry.file,'utf8'))
 const fmt={format:'genesys',list,cap:50,until:entry.until,released:dfReleased(readFileSync('data/lists/'+index.released,'utf8'))}
 const deck=parse(scan.ydk)
 deck.main.splice(0,3,36637374,36637374,572850)
 deck.extra=deck.extra.filter(id=>id!==98978921)
 assert.equal(dfCheck(deck,card,fmt).ok,true)
 const p=plan({...opt,ydk:encoder(deck),lenient:true,rules:{format:'genesys',date:entry.date,cap:50},limit:512,threads:1,goal:{type:'card',id:36637374}})
 assert.ok(p.changes.some(c=>c.to===36637374))
 assert.ok(!p.changes.some(c=>c.to===572850))
 for(const c of p.changes)assert.equal(dfCheck(changed(deck,c),card,fmt).ok,true)
 const config={...p,changes:[p.changes[0],p.changes.find(c=>c.to===36637374)],train:p.n*2,total:p.n*2+p.hold}
 const worker=new Worker(new URL('./desktop-thread.js',import.meta.url),{workerData:config})
 try{
   let next=0
   await new Promise((resolve,reject)=>{
     worker.on('error',reject)
     worker.on('exit',code=>{if(code!==0&&next<=config.total)reject(Error('Worker exit '+code))})
     worker.on('message',m=>{
       if(m.error)return reject(Error(m.error))
       if(m.ready||m.result){
         if(next===config.total)return resolve()
         worker.postMessage({idx:next++,winner:1})
       }
     })
   })
   assert.equal(next,config.total)
 }finally{await worker.terminate()}
})
