import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {mkdtempSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {once} from 'node:events'
import {DatabaseSync} from 'node:sqlite'
import {Queue} from './desktop-queue.js'
import {setTimeout as delay} from 'node:timers/promises'

test('Nagłe zatrzymanie procesu po zapisie i wznowienie bez powtórzeń',async()=>{
 const file=join(mkdtempSync(join(tmpdir(),'tcg-recovery-')),'recovery.sqlite')
 const child=spawn(process.execPath,['--eval',`
   import('./desktop-queue.js').then(({Queue})=>{
     const queue=new Queue(process.env.RECOVERY_DB)
     queue.add({kind:'scan',scope:'all',threads:1,budget:2,ydk:require('node:fs').readFileSync('demo.ydk','utf8')})
     setInterval(()=>{if(queue.list()[0].count>=3)process.exit(37)},25)
   })
 `],{env:{...process.env,RECOVERY_DB:file},stdio:['ignore','pipe','inherit']})
 const [code]=await once(child,'exit')
 assert.equal(code,37)
 const db=new DatabaseSync(file)
 const job=db.prepare('SELECT * FROM jobs').get()
 assert.equal(job.state,'running')
 assert.ok(job.count>=3&&job.count<118)
 const previous=db.prepare('SELECT idx,result FROM steps ORDER BY idx').all()
 db.close()
 const q=new Queue(file)
 try{
   for(let i=0;i<1200&&q.list()[0].state==='running';i++)await delay(50)
   const complete=q.list()[0]
   assert.equal(complete.state,'done')
   assert.equal(complete.count,118)
   assert.equal(q.result(job.id).data.coverage.length,118)
   const current=q.db.prepare('SELECT idx,result FROM steps ORDER BY idx LIMIT ?').all(job.count)
   assert.deepEqual(current,previous)
 }finally{q.close()}
})
