import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {createServer} from 'node:net'
import {once} from 'node:events'
import {readFileSync,mkdtempSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {DatabaseSync} from 'node:sqlite'
import {setTimeout as delay} from 'node:timers/promises'
import {plan} from './desktop-plan.js'
import {Queue} from './desktop-queue.js'
import {consoleBar,consoleLine,reporter} from './desktop-progress.js'

const scan={title:'Próba',ydk:readFileSync('demo.ydk','utf8'),kind:'scan',scope:'all',threads:2,budget:2}
const opt={...scan,kind:'opt',n:5,hold:10,limit:2,seed:123,goal:{type:'extra'},checkBudget:6}
const folder=()=>mkdtempSync(join(tmpdir(),'tcg-progress-'))
async function until(q,id,fn){
 for(let i=0;i<2400;i++){
   const job=q.list().find(j=>j.id===id)
   if(job.state==='failed')throw Error(job.error)
   if(fn(job))return job
   await delay(25)
 }
 throw Error('Timeout')
}
const fields=['done','total','left','fraction','percent','elapsed','eta','rate','phase','early','threads','state']

test('Kolejka zwraca postęp, ETA i czas startu, a pauza, uśpienie i restart nie zawyżają czasu',async()=>{
 const path=join(folder(),'db.sqlite')
 // Zegar testu można przesunąć, tak jak robi to uśpienie komputera.
 let shift=0
 const options={clock:()=>performance.now()+shift,beat:20}
 let q=new Queue(path,options)
 try{
   const a=q.add(scan),b=q.add(opt),c=q.add({...scan,scope:'solo'})
   let job=await until(q,a,j=>j.progress.phase==='running'&&j.count>=24)
   const p=job.progress
   for(const key of fields)assert.ok(key in p,key)
   assert.deepEqual([p.done,p.total,p.state,p.threads,p.early],[job.count,118,'running',2,false])
   assert.equal(p.percent,Math.floor(job.count/118*100))
   assert.ok(p.elapsed>0&&p.eta>0&&p.rate>0)
   // Pierwsze czekające zadanie wystartuje, gdy skończy się bieżące. Dalszych nie da się jeszcze oszacować.
   const waiting=q.list()
   const next=waiting.find(j=>j.id===b).progress,later=waiting.find(j=>j.id===c).progress
   assert.deepEqual([next.state,next.phase,next.done,next.eta],['queued','idle',0,null])
   assert.ok(next.startsIn>0)
   assert.equal(later.startsIn,null)
   q.action(b,'pause');q.action(c,'pause');q.action(a,'pause')
   const paused=q.list().find(j=>j.id===a).progress
   assert.deepEqual([paused.state,paused.phase,paused.done],['paused','idle',q.list().find(j=>j.id===a).count])
   assert.ok(paused.elapsed>=p.elapsed&&paused.eta>0)
   shift+=3*3600e3
   await delay(120)
   assert.deepEqual(q.list().find(j=>j.id===a).progress,paused)
   // Restart procesu: czas pracy, ukończone jednostki i tempo wracają z bazy.
   q.close();q=new Queue(path,options)
   assert.deepEqual(q.list().find(j=>j.id===a).progress,paused)
   q.action(a,'resume')
   const resumed=q.list().find(j=>j.id===a).progress
   assert.deepEqual([resumed.state,resumed.phase,resumed.done],['running','running',paused.done])
   assert.ok(resumed.eta>0&&resumed.elapsed>=paused.elapsed)
   // Uśpienie w trakcie liczenia: osiem godzin na zegarze nie trafia do czasu pracy.
   await delay(100)
   shift+=8*3600e3
   await delay(200)
   job=await until(q,a,j=>j.state==='done')
   const done=job.progress
   assert.deepEqual([done.phase,done.percent,done.done,done.eta,done.left],['done',100,118,0,0])
   assert.ok(done.elapsed>paused.elapsed&&done.elapsed<10*60e3,String(done.elapsed))
   const row=q.db.prepare('SELECT worked,eta FROM jobs WHERE id=?').get(a)
   assert.equal(row.worked,done.elapsed)
   const stats=JSON.parse(row.eta)
   assert.equal(stats.all.n,118)
   assert.ok(stats.kinds.solo.n>0&&stats.kinds.pair.n>0)
   // Linia dla konsoli korzysta z tych samych pól.
   assert.match(consoleLine(job),/^Próba · Otwarcia \[█{24}\] 100% · ukończono 118 z 118 · czas .+ · gotowe$/)
 }finally{q.close()}
})
test('Baza sprzed paska postępu otwiera się bez utraty danych',async()=>{
 const path=join(folder(),'jobs-v1.sqlite')
 const old=new DatabaseSync(path)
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
 const config=JSON.stringify(plan({...scan,scope:'solo'}))
 const add=old.prepare('INSERT INTO jobs(id,created,state,config,error,count,lines,warnings) VALUES(?,?,?,?,?,?,?,?)')
 add.run('stare-gotowe',1700000000000,'done',config,null,14,9,1)
 add.run('stare-pauza',1700000000001,'paused',config,null,0,0,0)
 add.run('stare-blad',1700000000002,'failed',config,'Dawny błąd',0,0,0)
 old.close()
 let q=new Queue(path)
 try{
   const jobs=q.list()
   assert.deepEqual(jobs.map(j=>[j.id,j.created,j.state,j.count,j.lines,j.warnings,j.error]),[
     ['stare-blad',1700000000002,'failed',0,0,0,'Dawny błąd'],['stare-pauza',1700000000001,'paused',0,0,0,null],['stare-gotowe',1700000000000,'done',14,9,1,null]])
   // Stare zadania nie mają zapisanego czasu pracy: pasek pokazuje sam stan.
   assert.deepEqual(jobs.map(j=>[j.progress.phase,j.progress.percent,j.progress.elapsed,j.progress.eta]),[['idle',0,0,null],['idle',0,0,null],['done',100,0,0]])
   q.action('stare-pauza','resume')
   const done=await until(q,'stare-pauza',j=>j.state==='done')
   assert.equal(done.count,14)
   assert.ok(done.progress.elapsed>0)
   // Drugie otwarcie nie dodaje kolumn ponownie.
   q.close();q=new Queue(path)
   assert.equal(q.list().length,3)
   assert.deepEqual(q.db.prepare('PRAGMA table_info(jobs)').all().map(c=>c.name),['id','created','state','config','error','count','lines','warnings','worked','eta'])
 }finally{q.close()}
})
test('Pasek w konsoli: jedna linia w terminalu, okresowe linie w pliku',()=>{
 assert.equal(consoleBar(.5,8),'[████░░░░]')
 assert.equal(consoleBar(null,4),'[····]')
 const job={id:'x',title:'Toon',kind:'insight',active:4,count:6,total:25,state:'running',
   progress:{done:6,total:25,fraction:.24,percent:24,elapsed:65000,eta:190000,rate:2.5,phase:'running',state:'running',early:false}}
 assert.equal(consoleLine(job,10),'Toon · Ranking linii [██░░░░░░░░] 24% · ukończono 6 z 25 · czas 1 min 05 s · zostało ok. 3 min · tempo 2,5/min · wątki 4')
 let current=job,clock=0
 const queue={current:()=>current,list:()=>[{...job,state:'done',count:25,progress:{...job.progress,elapsed:300000}}]}
 const text=tty=>{
   const out={isTTY:tty,columns:60,data:'',write(s){this.data+=s}}
   current=job;clock=0
   const r=reporter(queue,out,{every:30000,beat:1e9,now:()=>clock})
   r.step();clock=1000;r.step();clock=31000;r.step()
   current=null;r.step();r.stop()
   return out.data
 }
 const file=text(false).split('\n')
 // Start, jedna linia po 30 s i podsumowanie: bez linii co sekundę.
 assert.equal(file.length,4)
 assert.equal(file[0],consoleLine(job))
 assert.equal(file[2],'Toon · Ranking linii · GOTOWE · 25 / 25 · czas 5 min 00 s')
 const tty=text(true)
 assert.equal(tty.split('\r\x1b[2K').length,5)
 assert.ok(tty.split('\r\x1b[2K').every(s=>s.replace('\n','').length<60))
 assert.ok(tty.endsWith('GOTOWE · 25 / 25 · czas 5 min 00 s\n'))
})
test('API procesu desktop zwraca pola postępu, a log dostaje pasek z ETA',async()=>{
 const probe=createServer().listen(0,'127.0.0.1')
 await once(probe,'listening')
 const port=probe.address().port
 probe.close();await once(probe,'close')
 const child=spawn(process.execPath,['desktop.js','--no-window'],{stdio:['ignore','pipe','inherit'],
   env:{...process.env,TCG_PORT:String(port),TCG_HOME:folder(),TCG_PROGRESS_SECONDS:'1'}})
 let log=''
 child.stdout.setEncoding('utf8').on('data',s=>log+=s)
 try{
   for(let i=0;i<400&&!log.includes('Ctrl+C');i++)await delay(25)
   const origin='http://127.0.0.1:'+port
   const token=/window\.tcgToken="([0-9a-f]+)"/.exec(await (await fetch(origin)).text())[1]
   const api=async body=>(await fetch(origin+'/api',{method:'POST',body:JSON.stringify(body),
     headers:{'Content-Type':'application/json','X-TCG':token,Origin:origin}})).json()
   // Ikona karty: wbudowane SVG pod /favicon.ico (wcześniej 403 i błąd w konsoli przeglądarki).
   const icon=await fetch(origin+'/favicon.ico')
   assert.deepEqual([icon.status,icon.headers.get('content-type')],[200,'image/svg+xml'])
   assert.match(await icon.text(),/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"[^]*<\/svg>$/)
   const {id}=await api({...scan,action:'add'})
   assert.ok(id)
   let job,seen=false
   for(let i=0;i<2400;i++){
     job=(await api({action:'list'})).jobs.find(j=>j.id===id)
     assert.notEqual(job.state,'failed')
     for(const key of fields)assert.ok(key in job.progress,key)
     assert.ok(!('config' in job)&&!('eta' in job))
     seen||=job.progress.phase==='running'&&job.progress.eta>0&&job.progress.rate>0&&job.progress.elapsed>0
     if(job.state==='done')break
     await delay(25)
   }
   assert.ok(seen,'Brak ETA w trakcie zadania')
   assert.deepEqual([job.progress.percent,job.progress.done,job.progress.total,job.progress.eta],[100,118,118,0])
   for(let i=0;i<200&&!log.includes('GOTOWE');i++)await delay(25)
   assert.match(log,/Próba · Otwarcia \[█*░+\] \d+% · ukończono \d+ z 118/)
   assert.match(log,/Próba · Otwarcia · GOTOWE · 118 \/ 118 · czas /)
   assert.deepEqual(await api({action:'quit'}),{ok:true})
   await once(child,'exit')
 }finally{child.kill()}
})
