import {name} from './cards.js'
import {Worker} from 'node:worker_threads'
import {DatabaseSync} from 'node:sqlite'
import {plan,rank,reopen,seekerJobs,reopenInsight,insightSummary,optimizeReport,machine,unitGroups,tripleRanking} from './desktop-plan.js'
import {etaCreate,etaStep,etaView,etaSave} from './studio-eta.js'
import {randomUUID} from 'node:crypto'

export class Queue{
 // `clock` to zegar monotoniczny w ms. Testy podają własny.
 constructor(file,{clock=()=>performance.now(),beat=1000}={}){
   this.clock=clock
   this.db=new DatabaseSync(file)
   this.db.exec(`
     PRAGMA journal_mode=WAL;
     PRAGMA synchronous=FULL;
     PRAGMA foreign_keys=ON;
     CREATE TABLE IF NOT EXISTS jobs(
       id TEXT PRIMARY KEY, created INTEGER NOT NULL, state TEXT NOT NULL, config TEXT NOT NULL,
       error TEXT, count INTEGER DEFAULT 0, lines INTEGER DEFAULT 0, warnings INTEGER DEFAULT 0
     );
     CREATE TABLE IF NOT EXISTS steps(
       job TEXT REFERENCES jobs(id) ON DELETE CASCADE, idx INTEGER NOT NULL, result TEXT NOT NULL,
       PRIMARY KEY(job,idx)
     ) WITHOUT ROWID;
     UPDATE jobs SET state='queued' WHERE state='running';
   `)
   // Bazy sprzed paska postępu dostają dwie kolumny. Dane zostają bez zmian.
   const columns=new Set(this.db.prepare('PRAGMA table_info(jobs)').all().map(c=>c.name))
   if(!columns.has('worked'))this.db.exec('ALTER TABLE jobs ADD COLUMN worked INTEGER DEFAULT 0')
   if(!columns.has('eta'))this.db.exec('ALTER TABLE jobs ADD COLUMN eta TEXT')
   this.record=this.db.prepare('INSERT INTO steps VALUES(?,?,?)')
   this.advance=this.db.prepare('UPDATE jobs SET count=count+1,lines=lines+?,warnings=warnings+?,worked=?,eta=? WHERE id=?')
   this.keep=this.db.prepare('UPDATE jobs SET worked=?,eta=? WHERE id=?')
   this.inRange=this.db.prepare('SELECT COUNT(*) AS n FROM steps WHERE job=? AND idx>=? AND idx<?')
   this.live=null
   this.summaries=new Map()
   let beats=0
   this.timer=setInterval(()=>{
     if(!this.live)return
     this.live.eta=etaStep(this.live.eta,{type:'tick',now:this.clock()})
     // Po awarii procesu czas pracy cofa się najwyżej o kilkanaście sekund.
     if(++beats%15===0)this.persist(this.live.eta,this.live.id)
   },beat)
   this.timer.unref()
   this.pump()
 }
 persist(eta,id){
   const {active,stats}=etaSave(eta)
   this.keep.run(active,JSON.stringify(stats),id)
 }
 // Postęp zadania, które teraz nie liczy, odtworzony z bazy.
 idle(row,p,threads){
   let stats=null
   try{stats=JSON.parse(row.eta)}catch{}
   const units=row.state==='done'?[]:unitGroups(p).map(g=>({kind:g.kind,weight:g.weight,
     count:g.to-g.from-this.inRange.get(row.id,g.from,g.to).n}))
   return etaView(etaCreate({total:p.total,done:row.count,active:row.worked,threads:Math.min(p.threads,threads),units,stats}))
 }
 // Zadanie liczone w tej chwili, dla paska w konsoli.
 current(){
   return this.live?this.list().find(j=>j.id===this.live.id):null
 }
 add(input){
   const config=plan(input),id=randomUUID()
   this.db.prepare("INSERT INTO jobs(id,created,state,config) VALUES(?,?,'queued',?)").run(id,Date.now(),JSON.stringify(config))
   this.pump()
   return id
 }
 list(){
   const rows=this.db.prepare('SELECT * FROM jobs ORDER BY rowid').all(),max=machine().max
   // Czekające zadania startują po kolei: czas startu to suma szacunków przed nimi.
   let wait=this.live?null:0
   for(const row of rows){
     row.plan=JSON.parse(row.config)
     const live=this.live?.id===row.id
     row.progress={...(live?etaView(this.live.eta):this.idle(row,row.plan,max)),state:row.state}
     if(live)wait=row.progress.eta
   }
   for(const row of rows){
     if(row.state!=='queued')continue
     row.progress.startsIn=wait
     wait=wait===null||row.progress.eta===null?null:wait+row.progress.eta
   }
   return rows.reverse().map(({config,eta,worked,plan,...row})=>{
     const {kind,title,total,budget,threads,train,available,changes,scope,n,hold,traps,routes,target,top}=plan
     return {...row,kind,title,total,budget,threads,train,available,variants:changes?.length-1||0,scope,n,hold,traps,routes,target:target?name(target):undefined,...(scope==='hand'?{hand:plan.hands[0].map(name)}:{}),...(top?{top}:{}),...(plan.hands?{deep:plan.deep}:{}),...(plan.end?{end:true}:{}),...(plan.burn?{burn:true}:{}),...(plan.battle?{battle:plan.battle}:{}),...(plan.rival?{rival:plan.rival}:{}),
       summary:kind==='insight'&&row.state==='done'?this.summary(row.id):scope==='triples'&&row.state==='done'?this.triples(row.id):undefined,
       active:this.live?.id===row.id?this.live.pool.length:0}
   })
 }
 state(id,status,error=null){
   this.db.prepare('UPDATE jobs SET state=?,error=? WHERE id=?').run(status,error,id)
 }
 stop(){
   if(!this.live)return
   const {pool,eta,id}=this.live
   this.live=null
   if(eta)this.persist(etaStep(eta,{type:'stop',now:this.clock()}),id)
   for(const w of pool)w.terminate()
 }
 action(id,cmd){
   const row=this.db.prepare('SELECT state FROM jobs WHERE id=?').get(id)
   if(!row)throw Error('Nie znaleziono zadania')
   if(cmd==='pause'&&['running','queued'].includes(row.state)){
     if(this.live?.id===id)this.stop()
     this.state(id,'paused')
   }else if(cmd==='resume'&&['paused','failed'].includes(row.state))this.state(id,'queued')
   else if(cmd==='remove'&&['done','paused','failed'].includes(row.state))
     this.db.prepare('DELETE FROM jobs WHERE id=?').run(id)
   else throw Error('Stan zadania uległ zmianie')
   this.summaries.delete(id)
   this.pump()
 }
 // The recommendation shown on a finished job. Computed once per process.
 summary(id){
   if(!this.summaries.has(id)){
     try{this.summaries.set(id,insightSummary(this.result(id).data))}
     catch(e){this.summaries.set(id,{error:e.message})}
   }
   return this.summaries.get(id)
 }
 // „Najlepsze trójki”: trzy z największym zyskiem względem najlepszej znanej linii zawartej w trójce.
 triples(id){
   if(!this.summaries.has(id)){
     try{this.summaries.set(id,{triples:tripleRanking(this.result(id).data).slice(0,3).map(t=>({...t,hand:t.hand.map(name),base:t.base&&{...t.base,opening:t.base.opening.map(name)}}))})}
     catch(e){this.summaries.set(id,{error:e.message})}
   }
   return this.summaries.get(id)
 }
 scores(id,p){
   const rows=this.db.prepare('SELECT idx,result FROM steps WHERE job=? AND idx<? ORDER BY idx').all(id,p.train)
   return rank(p,rows.map(r=>({idx:r.idx,result:JSON.parse(r.result)})))
 }
 // Drugi etap skanu z zapisanych otwarć. Linie par nie są potrzebne, więc z par czytamy tylko rękę i skróconą linię.
 seekers(id,p){
   const solo=unitGroups(p)[0].to
   const rows=this.db.prepare(`SELECT CASE WHEN idx<? THEN result ELSE json_object('coverage',json_object('opening',json_extract(result,'$.coverage.opening')),
     'reduced',json_extract(result,'$.reduced')) END AS result FROM steps WHERE job=? AND idx<? ORDER BY idx`).all(solo,id,p.openings)
   return seekerJobs(p,rows.map(r=>JSON.parse(r.result)))
 }
 result(id){
   const row=this.db.prepare('SELECT state,config FROM jobs WHERE id=?').get(id)
   if(row?.state!=='done')throw Error('Wyniki będą dostępne po zakończeniu')
   const p=JSON.parse(row.config)
   const records=this.db.prepare('SELECT result FROM steps WHERE job=? AND idx>=? ORDER BY idx').all(id,p.train||0).map(r=>JSON.parse(r.result))
   if(p.kind==='scan')return {kind:p.kind,data:reopen(id,p,records)}
   if(p.kind==='insight')return {kind:p.kind,data:reopenInsight(id,p,records)}
   return {kind:p.kind,data:optimizeReport(p,this.scores(id,p),records),deck:p.deck,title:p.title,cards:reopen(id,p,[]).cards}
 }
 pump(){
   if(this.closed||this.live)return
   const row=this.db.prepare("SELECT id,config,worked,eta FROM jobs WHERE state='queued' ORDER BY rowid LIMIT 1").get()
   if(!row)return
   const {id}=row,p=JSON.parse(row.config)
   this.state(id,'running')
   const saved=new Set(this.db.prepare('SELECT idx FROM steps WHERE job=?').all(id).map(r=>r.idx))
   const work=this.live={id,pool:[]}
   const groups=unitGroups(p),kind=idx=>groups.find(g=>idx<g.to).kind
   // Zadania dwuetapowe: optymalizacja (train, potem test zwycięzcy) i skan z szukaczami (otwarcia, potem seekers).
   let cursor=0,busy=0,limit=p.train||p.openings||p.total,winner,seekers
   const end=(status,err)=>{
     if(this.live!==work)return
     this.stop()
     this.state(id,status,err?.message??null)
     setImmediate(()=>this.pump())
   }
   const next=w=>{
     if(this.live!==work)return
     while(cursor<limit&&saved.has(cursor))cursor++
     if(cursor===limit){
       if(busy)return
       if(limit===p.total)return end('done')
       if(p.kind==='scan')seekers=this.seekers(id,p)
       else winner=this.scores(id,p).find(s=>s.id!==0).id
       limit=p.total
       for(const item of work.pool)if(item.ready)next(item)
       return
     }
     w.task=cursor++;busy++
     work.eta=etaStep(work.eta,{type:'assign',now:this.clock(),key:w.task,kind:kind(w.task)})
     w.postMessage({idx:w.task,winner,...(seekers?{seek:seekers[w.task-p.openings]}:{})})
   }
   const handle=(w,m)=>{
     if(this.live!==work)return
     try{
       if(m.error)throw Error(m.error)
       if(m.ready)w.ready=true
       else{
         if(m.idx!==w.task||!m.result)throw Error('Niezgodny numer próby')
         const r=m.result
         const warning=r.seeker?false:p.kind!=='opt'?r.coverage.issues.length>0||!!r.study?.some(s=>s.issue||s.warnings.length):Array.isArray(r)?r.some(x=>x.issues.length):r.warn
         const eta=etaStep(work.eta,{type:'done',now:this.clock(),key:m.idx})
         const {active,stats}=etaSave(eta)
         this.db.exec('BEGIN IMMEDIATE')
         try{
           this.record.run(id,m.idx,JSON.stringify(r))
           this.advance.run(r.lines?.length||0,Number(warning),active,JSON.stringify(stats),id)
           this.db.exec('COMMIT')
         }catch(e){this.db.exec('ROLLBACK');throw e}
         work.eta=eta
         busy--;w.task=null
       }
       next(w)
     }catch(e){end('failed',e)}
   }
   try{
     if(saved.size===p.total)return end('done')
     const slots=Math.min(p.threads,machine().max,p.total-saved.size)
     let stats=null
     try{stats=JSON.parse(row.eta)}catch{}
     const units=groups.map(g=>{
       let count=g.to-g.from
       for(const idx of saved)if(idx>=g.from&&idx<g.to)count--
       return {kind:g.kind,weight:g.weight,count}
     })
     work.eta=etaStep(etaCreate({total:p.total,done:saved.size,active:row.worked,threads:slots,units,stats}),{type:'start',now:this.clock()})
     for(let i=0;i<slots;i++){
       const w=new Worker(new URL('./desktop-thread.js',import.meta.url),{workerData:p})
       work.pool.push(w)
       w.on('message',m=>handle(w,m))
       w.on('error',e=>end('failed',e))
       w.on('exit',code=>end('failed',Error('Wątek zatrzymany • '+code)))
     }
   }catch(e){end('failed',e)}
 }
 close(){
   this.closed=true
   clearInterval(this.timer)
   if(this.live)this.state(this.live.id,'queued')
   this.stop()
   this.db.close()
 }
}
