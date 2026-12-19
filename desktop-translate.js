// Tłumaczenie talii w tle procesu desktop (Node): jedna karta naraz przez lokalną Ollamę, niezależnie od kolejki solvera
// (zapytania HTTP w pętli zdarzeń, bez wątków). Zamknięcie okna nie przerywa pracy; anulowanie albo restart procesu
// zostawia przetłumaczone karty w pamięci podręcznej, więc wznowienie tłumaczy tylko brakujące.
// Strona dostaje tłumaczenie tylko dla kodów, o które sama zapyta (translate-get), nigdy całej talii naraz.
import {readFileSync,writeFileSync,renameSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {Translator,detectOllama,language,loadSettings,normalizeBase,pickModel,realClock,officialSource} from './translate.js'

export const TRANSLATE_LIMIT=400
export const GET_LIMIT=80
// Szacowany czas na kartę (s), gdy model nie ma jeszcze pomiaru: ok. 0,7 s na miliard parametrów
// (pomiar z kroku 1: qwen3.8:27b ≈ 19 s, qwen3.5:4b ≈ 1,8 s; GPU z całym modelem w VRAM).
export function guessSecs(model){
 const b=Number(/([\d.]+)\s*B/i.exec(model?.params||'')?.[1])||(model?.size?model.size/0.6e9:0)
 return b?Math.max(1,Math.round(b*0.7*10)/10):null
}
const OFFLINE_HINT='Uruchom Ollamę (aplikacja „Ollama” w Windows albo polecenie „ollama serve”) i sprawdź adres w ustawieniach. '+
 'Jeśli aplikacja działa w WSL z siecią NAT, a Ollama w Windows, ustaw w Windows zmienną OLLAMA_HOST=0.0.0.0 i uruchom Ollamę ponownie.'
const save=(file,obj)=>{writeFileSync(file+'.part',JSON.stringify(obj));renameSync(file+'.part',file)}
const read=file=>{try{return JSON.parse(readFileSync(file,'utf8'))}catch{return null}}

export class TranslateService{
 // card(id) → {code,name,text,type} z bazy aplikacji; fetch/clock/env/readFile wstrzykiwane w testach.
 constructor({dir,card,fetch=globalThis.fetch,clock=realClock,env=process.env,readFile,i18nDir,translator={}}={}){
   Object.assign(this,{dir,card,fetch,clock,env,readFile,i18nDir,options:translator})
   this.cacheDir=join(dir,'translations')
   this.job=null
   this.state={state:'idle',total:0,done:0,cached:0,official:0,review:0,translated:0,current:null,error:null}
   // Przerwane tłumaczenie (także sprzed restartu) czeka na „Wznów”; nic nie startuje samo.
   const r=read(join(this.cacheDir,'job.json'))
   this.resume=r&&r.state!=='done'?{...r,state:r.state==='running'?'interrupted':r.state}:null
   this.speed=read(join(this.cacheDir,'speed.json'))||{}
   this.reader=this.translator(null,{})
   this.known=new Map()
 }
 translator(base,extra){
   return new Translator({base,fetch:this.fetch,clock:this.clock,cacheDir:this.cacheDir,...(this.i18nDir?{i18nDir:this.i18nDir}:{}),...this.options,...extra})
 }
 settings(){
   const s=loadSettings(this.dir)
   return {ollama:typeof s.ollama==='string'?s.ollama:'',lang:typeof s.lang==='string'?s.lang:'pl',model:typeof s.model==='string'?s.model:''}
 }
 // Zapis ustawień w translate.json: adres Ollamy (pusty = wykrywanie), domyślny język i model. Inne klucze pliku zostają.
 saveSettings(patch={}){
   const all=loadSettings(this.dir)
   if('ollama' in patch){
     const raw=String(patch.ollama??'').trim()
     if(raw&&!normalizeBase(raw))throw Error('Nieprawidłowy adres Ollamy • '+raw.slice(0,80))
     if(raw)all.ollama=normalizeBase(raw);else delete all.ollama
   }
   if('lang' in patch){language(patch.lang);all.lang=String(patch.lang).trim()}
   if('model' in patch){
     const m=String(patch.model??'').trim()
     if(m.length>120||/[\s"\\<>]/.test(m))throw Error('Nieprawidłowa nazwa modelu')
     if(m)all.model=m;else delete all.model
   }
   mkdirSync(this.dir,{recursive:true,mode:0o700})
   save(join(this.dir,'translate.json'),all)
   return this.settings()
 }
 secs(model){
   const s=this.speed[model.name]
   return s?.n?{secs:Math.round(s.ms/s.n/100)/10,measured:true}:{secs:guessSecs(model),measured:false}
 }
 // Stan połączenia i lista modeli. Model domyślny: zapisany w ustawieniach, jeśli zainstalowany, inaczej największy.
 async connect(){
   const settings=this.settings()
   try{
     const {base,version}=await detectOllama({fetch:this.fetch,env:this.env,settings,readFile:this.readFile,clock:this.clock})
     const models=(await this.translator(base).listModels()).filter(m=>!m.capabilities||m.capabilities.includes('completion'))
       .sort((a,b)=>(b.size||0)-(a.size||0))
     const best=pickModel(models,null)
     this.known=new Map(models.map(m=>[m.name,m]))
     return {ok:true,base,version,best,model:pickModel(models,settings.model||null),settings,
       models:models.map(m=>({name:m.name,size:m.size,params:m.params,...this.secs(m),best:m.name===best}))}
   }catch(e){
     return {ok:false,error:e.message,hint:OFFLINE_HINT,settings,models:[],official:officialSource.languages}
   }
 }
 cards(codes){
   if(!Array.isArray(codes)||!codes.length)throw Error('Brak kart do przetłumaczenia')
   const list=[...new Set(codes.map(Number))]
   if(list.length>TRANSLATE_LIMIT)throw Error('Zbyt wiele kart w jednym tłumaczeniu (limit '+TRANSLATE_LIMIT+')')
   return list.map(id=>{
     const c=Number.isSafeInteger(id)&&id>0&&this.card(id)
     if(!c)throw Error('Nieznana karta • '+id)
     return {code:c.code,name:c.name,text:c.text||'',type:c.type||0}
   })
 }
 // Ile kart trzeba przetłumaczyć i ile to potrwa. Przetłumaczona jest też karta z wpisem innego modelu (np. chatgpt z ygo-ai,
 // także starszym promptem), o ile tekst karty się nie zmienił; again: wszystkie karty od nowa („Przetłumacz ponownie”).
 plan({codes,lang,model=null,names=false,again=false}={}){
   const L=language(lang),cards=this.cards(codes)
   const t=this.translator(null,{translateNames:names===true})
   const todo=again===true?cards.length:cards.filter(c=>!t.isCached(c,{lang:L.code,model:model||null})&&!t.reusable(c,{lang:L.code,model:model||null})).length
   const per=model?this.secs(this.known.get(model)||{name:model}).secs:null
   return {total:cards.length,cached:cards.length-todo,todo,secs:per,estimate:per==null?null:Math.round(per*todo),
     language:L.name,lang:L.code,official:L.official,model:model||null,again:again===true}
 }
 status(){
   const s=this.state,elapsed=s.started!=null?(s.ended??this.clock.now())-s.started:0
   const {codes,...rest}=s
   const {codes:list,...resume}=this.resume||{}
   return {...rest,elapsed,...(this.resume&&!this.job?{resume}:{})}
 }
 record(){
   const s=this.state
   const r={codes:s.codes,lang:s.lang,model:s.model,names:s.names,again:s.again,title:s.title,state:s.state,done:s.done,total:s.total,at:this.clock.now()}
   this.resume=r.state==='done'?null:r
   try{mkdirSync(this.cacheDir,{recursive:true,mode:0o700});save(join(this.cacheDir,'job.json'),r)}catch{}
 }
 // Start w tle. resume:true powtarza przerwane zadanie (karty z pamięci podręcznej idą bez modelu).
 async start(input={}){
   if(this.job)throw Error('Tłumaczenie już trwa')
   const src=input.resume?this.resume:input
   if(!src)throw Error('Brak przerwanego tłumaczenia do wznowienia')
   const L=language(src.lang),cards=this.cards(src.codes),names=src.names===true
   const title=String(src.title||'Talia').slice(0,80)
   // wznowienie „Przetłumacz ponownie” nie tłumaczy drugi raz kart gotowych przed przerwaniem (ten sam model i prompt)
   const again=src.again===true&&!input.resume,redo=src.again===true&&!!input.resume
   let base=null
   try{base=(await detectOllama({fetch:this.fetch,env:this.env,settings:this.settings(),readFile:this.readFile,clock:this.clock})).base}
   catch(e){if(!L.official)throw Error(e.message+' '+OFFLINE_HINT)}
   const t=this.translator(base,{translateNames:names,model:src.model||null})
   const model=base?await t.resolveModel(src.model||null):null
   const job=this.job=new AbortController()
   this.state={state:'running',title,lang:L.code,language:L.name,model,names,again:again||redo,codes:cards.map(c=>c.code),
     total:cards.length,done:0,cached:0,official:0,review:0,translated:0,current:null,error:null,started:this.clock.now()}
   this.record()
   this.finished=t.translateCards(cards,{lang:L.code,model,signal:job.signal,reuse:!redo,again,
     onStart:({card})=>{this.state.current=card.name},
     onProgress:({done,last})=>{
       const s=this.state
       s.done=done;s.current=null
       if(last.cached)s.cached++
       else if(last.official)s.official++
       else s.translated++
       if(last.review)s.review++
       if(!last.cached&&last.model&&Object.values(last.sources).includes('model'))this.measure(last.model,last.ms)
     }}).then(()=>{this.state.state='done'})
     .catch(e=>{
       this.state.state=job.signal.aborted?'cancelled':'failed'
       if(!job.signal.aborted)this.state.error=e.message
     }).finally(()=>{this.state.current=null;this.state.ended=this.clock.now();this.record();this.job=null})
   return this.status()
 }
 cancel(){this.job?.abort()}
 measure(model,ms){
   const s=this.speed[model]||={ms:0,n:0}
   // średnia z ostatnich ok. 50 kart: starsze pomiary tracą wagę
   if(s.n>=50){s.ms=s.ms/s.n*49;s.n=49}
   s.ms+=ms;s.n++
   try{mkdirSync(this.cacheDir,{recursive:true,mode:0o700});save(join(this.cacheDir,'speed.json'),this.speed)}catch{}
 }
 // Zapisane tłumaczenia wyłącznie dla podanych kodów (karty, które strona właśnie pokazuje).
 get({codes,lang}={}){
   const L=language(lang)
   if(!Array.isArray(codes))throw Error('Brak kodów kart')
   const list=[...new Set(codes.map(Number))]
   if(list.length>GET_LIMIT)throw Error('Zbyt wiele kart naraz (limit '+GET_LIMIT+')')
   const prefer=this.settings().model||null,items={},hash=this.reader.prompt(L.code).hash
   for(const id of list){
     const c=Number.isSafeInteger(id)&&id>0&&this.card(id)
     if(!c)continue
     const r=this.reader.stored({code:c.code,name:c.name,text:c.text||''},{lang:L.code,prefer})
     if(r)items[id]={text:r.text,parts:r.parts,name:r.parts?.name||null,model:r.model,official:r.official,
       sources:r.sources,review:r.review,problems:r.problems,language:r.language,lang:r.lang,
       // wpis sprzed bieżącej wersji promptu (np. zapisany przez ygo-ai): pokazywany z dopiskiem
       ...(!r.official&&r.prompt!==hash?{stale:true}:{}),
       // struktura PSCT tłumaczenia (bloki i segmenty z typem z oryginału); stare wpisy i teksty oficjalne jej nie mają
       ...(r.psct?{psct:r.psct}:{}),...(r.psctFailed?{psctFailed:true}:{})}
   }
   return {lang:L.code,language:L.name,official:L.official,items}
 }
}
