import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {readFileSync,mkdtempSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {once} from 'node:events'
import {DatabaseSync} from 'node:sqlite'
import {setTimeout as delay} from 'node:timers/promises'
import {plan} from './desktop-plan.js'
import {Queue} from './desktop-queue.js'
import {insightReport,insightGuide} from './insight-data.js'
import {parse} from './cards.js'
import {manualState,manualLine} from './manual.js'
import {manualBrief} from './manual-data.js'

const job={title:'Ranking',ydk:readFileSync('demo.ydk','utf8'),kind:'insight',scope:'solo',threads:2,budget:2,traps:3,routes:1,search:12}
const file=name=>join(mkdtempSync(join(tmpdir(),'tcg-insight-')),name)
async function until(q,id,fn){
 for(let i=0;i<2400;i++){
   const row=q.list().find(j=>j.id===id)
   if(row.state==='failed')throw Error(row.error)
   if(fn(row))return row
   await delay(50)
 }
 throw Error('Timeout')
}
test('Plan zadania rankingu sprawdza zakres, zestaw handtrapów i limity dróg',()=>{
 const p=plan(job)
 assert.equal(p.total,14)
 assert.deepEqual([p.traps,p.routes,p.search,p.defense],[3,1,12,true])
 assert.equal(plan({...job,scope:'all'}).total,118)
 assert.deepEqual(plan({...job,traps:undefined,routes:undefined,search:undefined,defense:false}),{...p,traps:3,routes:2,search:24,defense:false})
 for(const bad of [{scope:'pairs'},{traps:5},{routes:5},{routes:-1},{search:7},{budget:3},{threads:0}])assert.throws(()=>plan({...job,...bad}))
})
test('Ranking linii w kolejce: pauza, ponowne otwarcie bazy, wynik i rekomendacja',async()=>{
 const path=file('queue.sqlite')
 let q=new Queue(path)
 try{
   const id=q.add(job)
   await until(q,id,j=>j.count>=2)
   q.action(id,'pause')
   const saved=q.list()[0].count
   assert.ok(saved<14)
   assert.throws(()=>q.result(id),/po zakończeniu/)
   const kept=q.db.prepare('SELECT idx,result FROM steps ORDER BY idx').all()
   q.close();q=new Queue(path)
   assert.equal(q.list()[0].state,'paused')
   assert.equal(q.list()[0].summary,undefined)
   q.action(id,'resume')
   const done=await until(q,id,j=>j.state==='done')
   assert.equal(done.count,14)
   assert.deepEqual([done.kind,done.scope,done.traps,done.routes],['insight','solo',3,1])
   assert.deepEqual(q.db.prepare('SELECT idx,result FROM steps ORDER BY idx').all().filter(r=>kept.some(k=>k.idx===r.idx)),kept)
   const {kind,data}=q.result(id)
   assert.equal(kind,'insight')
   assert.equal(data.coverage.length,14)
   assert.equal(data.lines.filter(l=>!l.tags.includes('alt')).length,done.lines)
   assert.equal(new Set(data.lines.map(l=>l.key)).size,data.lines.length)
   const entries=data.insight.entries
   assert.equal(entries.length,done.lines)
   assert.ok(entries.every(e=>e.routes.every(r=>r.traps.length===3&&data.lines.some(l=>l.key===r.key))))
   assert.ok(entries.every(e=>e.routes.length<=2))
   assert.ok(data.cards[14558127].name.startsWith('Ash'))
   const report=insightReport(data)
   assert.equal(report.rows.length,entries.length)
   assert.deepEqual(report.first.row.opening,[85138716])
   assert.ok(report.first.row.eligible)
   assert.ok(report.chokes.some(c=>c.id===85138716))
   assert.ok(insightGuide(data,report).includes('Rescue Rabbit'))
   const {summary}=q.list()[0]
   assert.deepEqual(summary.first.opening,['Rescue Rabbit'])
   assert.equal(summary.first.total,report.first.row.total)
   assert.equal(summary.ranked,report.ranked)
   assert.ok(report.ranked<report.rows.length)
   q.close();q=new Queue(path)
   assert.deepEqual(q.result(id).data,data)
   assert.deepEqual(q.list()[0].summary,summary)
   q.action(id,'remove')
   assert.equal(q.db.prepare('SELECT count(*) AS n FROM steps').get().n,0)
 }finally{q.close()}
})
test('Nagłe zatrzymanie zadania rankingu i wznowienie bez powtarzania zapisanych jednostek',async()=>{
 const path=file('recovery.sqlite')
 const child=spawn(process.execPath,['--eval',`
   import('./desktop-queue.js').then(({Queue})=>{
     const queue=new Queue(process.env.RECOVERY_DB)
     queue.add({kind:'insight',scope:'solo',threads:1,budget:2,traps:3,routes:1,search:12,ydk:require('node:fs').readFileSync('demo.ydk','utf8')})
     setInterval(()=>{if(queue.list()[0].count>=3)process.exit(37)},25)
   })
 `],{env:{...process.env,RECOVERY_DB:path},stdio:['ignore','pipe','inherit']})
 const [code]=await once(child,'exit')
 assert.equal(code,37)
 const db=new DatabaseSync(path)
 const row=db.prepare('SELECT * FROM jobs').get()
 assert.equal(row.state,'running')
 assert.ok(row.count>=3&&row.count<14)
 const previous=db.prepare('SELECT idx,result FROM steps ORDER BY idx').all()
 db.close()
 const q=new Queue(path)
 try{
   const done=await until(q,row.id,j=>j.state==='done')
   assert.equal(done.count,14)
   assert.deepEqual(q.db.prepare('SELECT idx,result FROM steps ORDER BY idx LIMIT ?').all(row.count),previous)
   assert.equal(q.result(row.id).data.insight.entries.length,done.lines)
   // The same job computed in one go gives the same stored results.
   const again=q.add({...job,threads:1})
   await until(q,again,j=>j.state==='done')
   const steps=id=>q.db.prepare('SELECT idx,result FROM steps WHERE job=? ORDER BY idx').all(id)
   assert.deepEqual(steps(again),steps(row.id))
 }finally{q.close()}
})
test('Baza jobs-v1.sqlite z wersji 1.1 otwiera się bez utraty danych i dostaje tylko dwie kolumny postępu',async()=>{
 const path=file('jobs-v1.sqlite')
 const old=new DatabaseSync(path)
 // Schema and rows exactly as TCG Explorer 1.0 and 1.1 wrote them.
 old.exec(`
   PRAGMA journal_mode=WAL;
   CREATE TABLE IF NOT EXISTS jobs(
     id TEXT PRIMARY KEY, created INTEGER NOT NULL, state TEXT NOT NULL, config TEXT NOT NULL,
     error TEXT, count INTEGER DEFAULT 0, lines INTEGER DEFAULT 0, warnings INTEGER DEFAULT 0
   );
   CREATE TABLE IF NOT EXISTS steps(
     job TEXT REFERENCES jobs(id) ON DELETE CASCADE, idx INTEGER NOT NULL, result TEXT NOT NULL,
     PRIMARY KEY(job,idx)
   ) WITHOUT ROWID;
 `)
 const config={...plan({title:'Stare',ydk:job.ydk,kind:'scan',scope:'solo',threads:1,budget:2}),total:1}
 const step={coverage:{opening:[85138716],runs:2,issues:[],fields:[]},lines:[],cards:{}}
 old.prepare("INSERT INTO jobs(id,created,state,config,count) VALUES('stare',1,'done',?,1)").run(JSON.stringify(config))
 old.prepare("INSERT INTO jobs(id,created,state,config) VALUES('pauza',2,'paused',?)").run(JSON.stringify(config))
 old.prepare("INSERT INTO steps VALUES('stare',0,?)").run(JSON.stringify(step))
 const schema=db=>db.prepare("SELECT name,sql FROM sqlite_master WHERE type='table' ORDER BY name").all()
 const columns=(db,table)=>db.prepare('PRAGMA table_info('+table+')').all()
 const before=schema(old),jobs=columns(old,'jobs')
 old.close()
 const q=new Queue(path)
 // Pasek postępu dopisuje do jobs czas pracy i tempo. Stare kolumny, tabela
 // steps i lista tabel zostają takie, jak zapisały je wersje 1.0 i 1.1.
 const same=()=>{
   const now=schema(q.db)
   assert.deepEqual(now.map(t=>t.name),before.map(t=>t.name))
   assert.deepEqual(now.find(t=>t.name==='steps'),before.find(t=>t.name==='steps'))
   const list=columns(q.db,'jobs')
   assert.deepEqual(list.slice(0,jobs.length),jobs)
   assert.deepEqual(list.slice(jobs.length).map(c=>[c.name,c.type,c.notnull,c.pk]),[['worked','INTEGER',0,0],['eta','TEXT',0,0]])
 }
 try{
   same()
   assert.deepEqual(q.list().map(j=>[j.id,j.state,j.kind,j.count]),[['pauza','paused','scan',0],['stare','done','scan',1]])
   assert.deepEqual(q.result('stare').data.coverage,[step.coverage])
   const id=q.add(job)
   await until(q,id,j=>j.state==='done')
   assert.equal(q.list().length,3)
   same()
   // Zapytania wersji 1.1 nadal działają na tej bazie.
   q.db.prepare("INSERT INTO jobs(id,created,state,config) VALUES('nowe',3,'paused',?)").run(JSON.stringify(config))
   q.db.prepare('UPDATE jobs SET count=count+1,lines=lines+?,warnings=warnings+? WHERE id=?').run(0,0,'nowe')
   assert.equal(q.list().find(j=>j.id==='nowe').count,1)
   q.action('nowe','remove')
   assert.deepEqual(q.result('stare').data.coverage,[step.coverage])
   assert.equal(q.list().find(j=>j.id==='pauza').state,'paused')
 }finally{q.close()}
})
test('Ranking linii w kolejce włącza linię wprowadzoną ręcznie i zachowuje jej pochodzenie',async()=>{
 const deck=parse(job.ydk),hand=[85138716]
 let s=manualState(deck,hand,[])
 while((s.stages<2||!s.prompt.idle)&&s.prompt.options.length)s=manualState(deck,hand,[...s.picks,s.prompt.options[0].index])
 const {line}=manualLine(deck,hand,s.picks)
 const q=new Queue(file('manual.sqlite'))
 try{
   const id=q.add({...job,manual:manualBrief([line])})
   const done=await until(q,id,j=>j.state==='done')
   assert.equal(done.total,15)
   assert.equal(done.count,15)
   const {data}=q.result(id)
   // Linia ręczna jest linią biblioteki i wierszem rankingu, ale nie przeszukanym otwarciem.
   assert.equal(data.coverage.length,14)
   assert.equal(data.references.length,14)
   const own=data.lines.find(l=>l.key===line.key)
   assert.deepEqual(own.frames,line.frames)
   assert.deepEqual([own.tags,own.source],[['manual'],{kind:'manual'}])
   const entry=data.insight.entries.find(e=>e.key===line.key)
   assert.deepEqual(entry.opening,hand)
   assert.ok(entry.routes.length>=1&&entry.routes[0].traps.length===3)
   const report=insightReport(data)
   assert.ok(report.rows.some(r=>r.entry===line.key))
   assert.equal(report.skipped.length,0)
 }finally{q.close()}
})
