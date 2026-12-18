// Lokalna pamięć obrazków kart dla trybu desktop. Pobiera tylko na wyraźne żądanie użytkownika,
// każdy plik raz, po kolei i z przerwą między zapytaniami. Źródło wymaga pobrania i lokalnego
// przechowywania zamiast hotlinkowania: https://ygoprodeck.com/api-guide/
import {existsSync,mkdirSync,readdirSync,readFileSync,writeFileSync,renameSync} from 'node:fs'
import {join} from 'node:path'
import {setTimeout as wait} from 'node:timers/promises'

export const imageSource={name:'YGOPRODeck',host:'images.ygoprodeck.com',rules:'https://ygoprodeck.com/api-guide/',
 agent:'TCG-Explorer/1.5.0 (+https://github.com/Talorvi/ygo-forever)'}
const folders={small:'cards_small',full:'cards',cropped:'cards_cropped'}
const MONTH=30*24*3600*1000
export class ImageStore{
 // known(id) → czy karta istnieje w bazie, alias(id) → ID podstawowej wersji albo 0
 constructor(dir,{fetch=globalThis.fetch,pause=400,known=()=>true,alias=()=>0,limit=400}={}){
   Object.assign(this,{dir,fetch,pause,known,alias,limit})
   this.job=null
   this.state={state:'idle',total:0,done:0,saved:0,cached:0,missing:0,bytes:0,error:null}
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
 cancel(){
   if(!this.job)return
   this.job.abort()
 }
 start(ids,{full=false,cropped=false,retry=false}={}){
   if(this.job)throw Error('Pobieranie już trwa')
   if(!Array.isArray(ids)||!ids.length)throw Error('Brak kart do pobrania')
   const list=[...new Set(ids)]
   if(list.length>this.limit)throw Error('Zbyt wiele kart w jednym pobieraniu (limit '+this.limit+')')
   for(const id of list)if(!this.path('small',id)||!this.known(id))throw Error('Nieznana karta • '+id)
   const sizes=['small']
   if(cropped)sizes.push('cropped')
   if(full)sizes.push('full')
   const todo=list.flatMap(id=>sizes.map(size=>[size,id]))
   const job=this.job=new AbortController()
   this.state={state:'running',total:todo.length,done:0,saved:0,cached:0,missing:0,bytes:0,error:null}
   this.finished=this.run(todo,job,retry).catch(e=>{
     this.state.state=job.signal.aborted?'cancelled':'failed'
     if(!job.signal.aborted)this.state.error=e.message
   }).finally(()=>{this.job=null})
   return this.status()
 }
 async get(size,id,signal){
   const url='https://'+imageSource.host+'/images/'+folders[size]+'/'+id+'.jpg'
   const res=await this.fetch(url,{redirect:'error',signal:AbortSignal.any([signal,AbortSignal.timeout(20000)]),headers:{'User-Agent':imageSource.agent,Accept:'image/jpeg'}})
   if(res.status===404)return null
   if(res.status!==200)throw Error('Źródło odpowiedziało HTTP '+res.status+'. Pobieranie zatrzymane, spróbuj później.')
   if(!/^image\/jpeg\b/.test(res.headers.get('content-type')||'')||Number(res.headers.get('content-length')||0)>2e6)throw Error('Nieoczekiwana odpowiedź źródła dla karty '+id)
   const bytes=Buffer.from(await res.arrayBuffer())
   if(bytes.length<200||bytes.length>2e6||bytes[0]!==0xff||bytes[1]!==0xd8)throw Error('Plik karty '+id+' nie jest obrazem JPEG')
   return bytes
 }
 async run(todo,job,retry){
   const s=this.state,misses=this.misses(),now=Date.now()
   let asked=false
   const request=async(size,id)=>{
     // przerwa przed każdym kolejnym zapytaniem sieciowym, także po 404
     if(asked&&this.pause)await wait(this.pause,null,{signal:job.signal})
     asked=true
     return this.get(size,id,job.signal)
   }
   for(const [size,id] of todo){
     job.signal.throwIfAborted()
     const target=this.path(size,id),key=size+':'+id
     if(existsSync(target)){s.cached++;s.done++;continue}
     if(!retry&&now-(misses[key]||0)<MONTH){s.missing++;s.done++;continue}
     let bytes=await request(size,id)
     const other=this.alias(id)
     if(!bytes&&other&&other!==id&&this.path(size,other))bytes=await request(size,other)
     mkdirSync(join(this.dir,size),{recursive:true,mode:0o700})
     if(bytes){
       const tmp=target+'.part'
       writeFileSync(tmp,bytes);renameSync(tmp,target)
       delete misses[key]
       s.saved++;s.bytes+=bytes.length
     }else{misses[key]=now;s.missing++}
     writeFileSync(join(this.dir,'missing.json'),JSON.stringify(misses))
     s.done++
   }
   s.state='done'
 }
}
