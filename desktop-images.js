// Lokalna pamięć obrazków kart dla trybu desktop. Pobiera tylko na wyraźne żądanie użytkownika,
// każdy plik raz, po kolei i z przerwą między zapytaniami. Źródło wymaga pobrania i lokalnego
// przechowywania zamiast hotlinkowania: https://ygoprodeck.com/api-guide/
import {existsSync,mkdirSync,readdirSync,readFileSync,writeFileSync,renameSync,statSync,unlinkSync} from 'node:fs'
import {join} from 'node:path'
import {setTimeout as wait} from 'node:timers/promises'

export const imageSource={name:'YGOPRODeck',host:'images.ygoprodeck.com',rules:'https://ygoprodeck.com/api-guide/',
 agent:'TCG-Explorer/1.5.0 (+https://github.com/Talorvi/ygo-forever)'}
const folders={small:'cards_small',full:'cards',cropped:'cards_cropped'}
const MONTH=30*24*3600*1000
// Zegar wstrzykiwany w testach: now() w ms, sleep(ms, signal) przerywany anulowaniem.
export const realClock={now:()=>Date.now(),sleep:(ms,signal)=>wait(ms,null,{signal})}
// Pobieranie całej bazy: jedno zapytanie naraz, najwyżej 4 na sekundę (limit źródła to 20/s, po przekroczeniu blokada na godzinę).
export const bulkRules={gap:250,backoff:[5000,20000,60000],maxErrors:8}
export class ImageStore{
 // known(id) → czy karta istnieje w bazie, alias(id) → ID podstawowej wersji albo 0, all() → ID wszystkich kart bazy
 constructor(dir,{fetch=globalThis.fetch,pause=400,known=()=>true,alias=()=>0,limit=400,all=()=>[],base='https://'+imageSource.host,clock=realClock,
   gap=bulkRules.gap,backoff=bulkRules.backoff,maxErrors=bulkRules.maxErrors}={}){
   Object.assign(this,{dir,fetch,pause,known,alias,limit,all,base,clock,gap,backoff,maxErrors})
   this.job=null
   this.state={state:'idle',total:0,done:0,saved:0,cached:0,missing:0,bytes:0,error:null}
   // Przerwane pobieranie całej bazy (także sprzed restartu aplikacji) czeka na „Wznów”; nic nie startuje samo.
   this.resume=null
   try{
     const r=JSON.parse(readFileSync(join(dir,'bulk.json'),'utf8'))
     if(r&&r.state!=='done')this.resume={...r,state:r.state==='running'?'interrupted':r.state}
   }catch{}
 }
 path(size,id){
   if(!Object.hasOwn(folders,size)||!Number.isSafeInteger(id)||id<1||id>999999999)return null
   return join(this.dir,size,id+'.jpg')
 }
 file(size,id){
   const f=this.path(size,id)
   return f&&existsSync(f)?f:null
 }
 list(){
   const out={}
   for(const size of Object.keys(folders)){
     const d=join(this.dir,size)
     out[size]=existsSync(d)?readdirSync(d).map(f=>/^(\d+)\.jpg$/.exec(f)?.[1]).filter(Boolean).map(Number):[]
   }
   return out
 }
 misses(){
   try{return JSON.parse(readFileSync(join(this.dir,'missing.json'),'utf8'))}catch{return {}}
 }
 status(){return {...this.state}}
 bulk(){return this.resume?{...this.resume}:null}
 cancel(){
   if(!this.job)return
   this.job.abort()
 }
 // Wszystkie karty bazy aplikacji z poprawnym ID, bez powtórzeń.
 cards(){return [...new Set(this.all())].filter(id=>this.path('small',id)&&this.known(id))}
 sizes({full=false,cropped=false}={}){return ['small',...(cropped?['cropped']:[]),...(full?['full']:[])]}
 // Oszacowanie przed pobraniem całej bazy: pliki na dysku, znane braki w źródle i miejsce ze średniej istniejących plików
 // (przy mniej niż 3 plikach danego rodzaju: z rozmiaru 3 próbek, zapytania HEAD).
 async plan(options={}){
   const ids=this.cards(),misses=this.misses(),now=this.clock.now(),have=this.list()
   const out={cards:ids.length,upcoming:ids.filter(id=>id>=1e8).length,gap:this.gap,sizes:{}}
   for(const size of this.sizes(options)){
     const on=new Set(have[size])
     const cached=ids.filter(id=>on.has(id)).length
     const missing=options.retry?0:ids.filter(id=>!on.has(id)&&size+':'+id in misses&&now-misses[size+':'+id]<MONTH).length
     const need=ids.length-cached-missing
     const files=have[size].slice(0,3000).map(id=>{try{return statSync(this.path(size,id)).size}catch{return 0}}).filter(Boolean)
     let avg=null,from='disk',n=files.length
     if(n>=3)avg=Math.round(files.reduce((a,b)=>a+b,0)/n)
     else if(need&&!this.job){
       const sample=await this.sample(size,ids.filter(id=>!on.has(id)).slice(0,3))
       if(sample.length){avg=Math.round(sample.reduce((a,b)=>a+b,0)/sample.length);from='sample';n=sample.length}
     }
     out.sizes[size]={total:ids.length,cached,missing,need,avg,from,n,bytes:avg==null?null:avg*need}
   }
   return out
 }
 async sample(size,ids){
   const out=[]
   for(const [i,id] of ids.entries()){
     if(i)await this.clock.sleep(this.gap)
     try{
       const res=await this.fetch(this.url(size,id),{method:'HEAD',redirect:'error',signal:AbortSignal.timeout(10000),headers:{'User-Agent':imageSource.agent,Accept:'image/jpeg'}})
       const n=Number(res.headers.get('content-length')||0)
       if(res.status===200&&n>0&&n<2e6)out.push(n)
     }catch{}
   }
   return out
 }
 start(ids,{full=false,cropped=false,retry=false}={}){
   if(this.job)throw Error('Pobieranie już trwa')
   if(!Array.isArray(ids)||!ids.length)throw Error('Brak kart do pobrania')
   const list=[...new Set(ids)]
   if(list.length>this.limit)throw Error('Zbyt wiele kart w jednym pobieraniu (limit '+this.limit+')')
   for(const id of list)if(!this.path('small',id)||!this.known(id))throw Error('Nieznana karta • '+id)
   const todo=list.flatMap(id=>this.sizes({full,cropped}).map(size=>[size,id]))
   this.state={state:'running',total:todo.length,done:0,saved:0,cached:0,missing:0,bytes:0,error:null}
   // Talia: pierwsza odmowa źródła zatrzymuje pobieranie (bez ponowień).
   return this.launch(todo,retry,{gap:this.pause,backoff:[],maxErrors:1})
 }
 // Cała baza aplikacji. Pliki już na dysku są pomijane, więc wznowienie (także po restarcie) pobiera tylko brakujące.
 startAll({full=false,cropped=false,retry=false}={}){
   if(this.job)throw Error('Pobieranie już trwa')
   const ids=this.cards()
   if(!ids.length)throw Error('Brak kart do pobrania')
   const sizes=this.sizes({full,cropped})
   const todo=sizes.flatMap(size=>ids.map(id=>[size,id]))
   this.state={kind:'all',sizes,retry,state:'running',total:todo.length,done:0,saved:0,cached:0,missing:0,bytes:0,errors:0,
     upcoming:ids.filter(id=>id>=1e8).length*sizes.length,upcomingMissing:0,waiting:0,error:null}
   return this.launch(todo,retry,{gap:this.gap,backoff:this.backoff,maxErrors:this.maxErrors})
 }
 launch(todo,retry,rules){
   const job=this.job=new AbortController()
   this.clean()
   this.record()
   this.finished=this.run(todo,job,retry,rules).catch(e=>{
     this.state.state=job.signal.aborted?'cancelled':'failed'
     if(!job.signal.aborted)this.state.error=e.message
   }).finally(()=>{this.state.waiting&&=0;this.record();this.job=null})
   return this.status()
 }
 // Stan pobierania całej bazy na dysku (bulk.json): po restarcie aplikacji widać, co zostało przerwane.
 record(){
   const s=this.state
   if(s.kind!=='all')return
   const r={sizes:s.sizes,retry:s.retry,state:s.state,total:s.total,done:s.done,saved:s.saved,cached:s.cached,missing:s.missing,
     errors:s.errors,bytes:s.bytes,error:s.error,at:this.clock.now()}
   this.resume=r.state==='done'?null:r
   try{
     mkdirSync(this.dir,{recursive:true,mode:0o700})
     const f=join(this.dir,'bulk.json')
     writeFileSync(f+'.part',JSON.stringify(r));renameSync(f+'.part',f)
   }catch{}
 }
 // Pliki tymczasowe po twardym zamknięciu procesu w trakcie zapisu.
 clean(){
   for(const size of Object.keys(folders)){
     const d=join(this.dir,size)
     if(existsSync(d))for(const f of readdirSync(d))if(f.endsWith('.part'))try{unlinkSync(join(d,f))}catch{}
   }
 }
 url(size,id){return this.base+'/images/'+folders[size]+'/'+id+'.jpg'}
 // Jedno zapytanie: {bytes} (null przy 404) albo {error, retry} – retry dla 429, 5xx i błędów sieci.
 async attempt(size,id,signal){
   let res,bytes
   try{
     res=await this.fetch(this.url(size,id),{redirect:'error',signal:AbortSignal.any([signal,AbortSignal.timeout(20000)]),headers:{'User-Agent':imageSource.agent,Accept:'image/jpeg'}})
     if(res.status===404)return {bytes:null}
     if(res.status===429||res.status>=500)return {retry:true,after:Number(res.headers.get('retry-after'))||0,error:'Źródło odpowiedziało HTTP '+res.status}
     if(res.status!==200)return {error:'Źródło odpowiedziało HTTP '+res.status}
     if(!/^image\/jpeg\b/.test(res.headers.get('content-type')||'')||Number(res.headers.get('content-length')||0)>2e6)return {error:'Nieoczekiwana odpowiedź źródła dla karty '+id}
     bytes=Buffer.from(await res.arrayBuffer())
   }catch(e){
     signal.throwIfAborted()
     return {retry:true,error:'Błąd połączenia ze źródłem ('+(e.cause?.code||e.message)+')'}
   }
   if(bytes.length<200||bytes.length>2e6||bytes[0]!==0xff||bytes[1]!==0xd8)return {error:'Plik karty '+id+' nie jest obrazem JPEG'}
   return {bytes}
 }
 async run(todo,job,retry,{gap,backoff,maxErrors}){
   const s=this.state,misses=this.misses(),now=this.clock.now(),clock=this.clock
   let last=-Infinity,streak=0,since=0
   const request=async(size,id)=>{
     for(let n=0;;n++){
       // odstęp między początkami kolejnych zapytań, także po 404 i przed ponowieniem
       const d=last+gap-clock.now()
       if(d>0)await clock.sleep(d,job.signal)
       job.signal.throwIfAborted()
       last=clock.now()
       const r=await this.attempt(size,id,job.signal)
       if(!r.error){streak=0;return r}
       if(++streak>=maxErrors)throw Error(maxErrors===1?r.error+'. Pobieranie zatrzymane, spróbuj później.'
         :'Zatrzymano po '+streak+' błędach z rzędu (ostatni: '+r.error+'). Źródło może chwilowo ograniczać zapytania. Pobrane pliki zostają na dysku, a „Wznów” później pobierze tylko brakujące.')
       if(!r.retry||n>=backoff.length)return r
       // 429/5xx: odczekaj (Retry-After, jeśli dłuższe, najwyżej 10 min) i spróbuj ponownie
       const pause=Math.max(backoff[n],Math.min(r.after*1000,600000))
       s.waiting=pause
       await clock.sleep(pause,job.signal)
       s.waiting=0
     }
   }
   const note=()=>writeFileSync(join(this.dir,'missing.json'),JSON.stringify(misses))
   for(const [size,id] of todo){
     job.signal.throwIfAborted()
     const target=this.path(size,id),key=size+':'+id
     if(existsSync(target)){s.cached++;s.done++;continue}
     if(!retry&&key in misses&&now-misses[key]<MONTH){s.missing++;s.done++;if(s.kind&&id>=1e8)s.upcomingMissing++;continue}
     let r=await request(size,id)
     const other=this.alias(id)
     if(!r.error&&!r.bytes&&other&&other!==id&&this.path(size,other))r=await request(size,other)
     mkdirSync(join(this.dir,size),{recursive:true,mode:0o700})
     if(r.error)s.errors++
     else if(r.bytes){
       const tmp=target+'.part'
       writeFileSync(tmp,r.bytes);renameSync(tmp,target)
       if(key in misses){delete misses[key];note()}
       s.saved++;s.bytes+=r.bytes.length
     }else{
       misses[key]=now;note()
       s.missing++
       if(s.kind&&id>=1e8)s.upcomingMissing++
     }
     s.done++
     if(++since>=25){since=0;this.record()}
   }
   s.state='done'
 }
}
