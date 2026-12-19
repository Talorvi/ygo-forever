// Tłumaczenie tekstów kart przez lokalną Ollamę (po stronie Node: desktop.js, CLI). Tylko wbudowany fetch, bez zależności.
// Polski: słownik i prompt z data/i18n (pl-glossary.json, pl-prompt.md, pl-examples.json); inne języki: prompt ogólny
// (data/i18n/prompt.md), a dla fr/de/it/pt najpierw oficjalny tekst Konami z YGOPRODeck. Wyniki w pamięci podręcznej
// w katalogu danych użytkownika; klucz obejmuje skrót promptu i słownika, więc ich zmiana unieważnia wpisy.
import {createHash} from 'node:crypto'
import {existsSync,mkdirSync,readFileSync,readdirSync,writeFileSync,renameSync} from 'node:fs'
import {join,dirname} from 'node:path'
import {homedir} from 'node:os'
import {fileURLToPath} from 'node:url'
import {setTimeout as wait} from 'node:timers/promises'
import {psctPlan,psctRead,psctBuild,psctFieldText,psctFlat,stripMarks,squash} from './psct-tr.js'

const here=dirname(fileURLToPath(import.meta.url))
export const PROMPT_VERSION=3
export const DEFAULT_PORT=11434
export const officialSource={name:'YGOPRODeck',base:'https://db.ygoprodeck.com',rules:'https://ygoprodeck.com/api-guide/',
 agent:'TCG-Explorer/1.5.0 (+https://github.com/Talorvi/ygo-forever)',languages:['fr','de','it','pt']}
// Zegar wstrzykiwany w testach: now() w ms, sleep(ms, signal), timeout(ms) → AbortSignal.
export const realClock={now:()=>Date.now(),sleep:(ms,signal)=>wait(ms,null,{signal}),timeout:ms=>AbortSignal.timeout(ms)}

export function dataDir(env=process.env){
 return env.TCG_HOME||join(env.LOCALAPPDATA||env.XDG_DATA_HOME||join(homedir(),'.local','share'),'TCG-Explorer')
}
// Ustawienia tłumaczenia w katalogu danych: translate.json {"ollama":"http://host:port","model":"nazwa"}.
export function loadSettings(dir=dataDir()){
 try{return JSON.parse(readFileSync(join(dir,'translate.json'),'utf8'))||{}}catch{return {}}
}

const LANGS={
 pl:['Polish','polski','polish','pl-pl','polski język'],en:['English','angielski','english'],de:['German','niemiecki','deutsch','german'],
 fr:['French','francuski','français','francais','french'],it:['Italian','włoski','italiano','italian'],pt:['Portuguese','portugalski','português','portugues','portuguese'],
 es:['Spanish','hiszpański','español','espanol','spanish'],ja:['Japanese','japoński','日本語','japanese'],ko:['Korean','koreański','한국어','korean'],
 zh:['Chinese (Simplified)','chiński','中文','chinese'],ru:['Russian','rosyjski','русский','russian'],uk:['Ukrainian','ukraiński','українська','ukrainian'],
 cs:['Czech','czeski','čeština','czech'],sk:['Slovak','słowacki','slovenčina','slovak'],nl:['Dutch','niderlandzki','holenderski','nederlands','dutch'],
 sv:['Swedish','szwedzki','svenska','swedish'],tr:['Turkish','turecki','türkçe','turkish'],hu:['Hungarian','węgierski','magyar','hungarian'],
 ro:['Romanian','rumuński','română','romanian'],lt:['Lithuanian','litewski','lietuvių','lithuanian']}
// Dowolny język: kod (pl, de-DE) albo nazwa (polski, German); nieznany zostaje pod podaną nazwą.
export function language(input){
 const raw=String(input||'').trim()
 if(!raw)throw Error('Nie podano języka tłumaczenia')
 if(raw.length>40||/[\n\r"\\{}<>]/.test(raw))throw Error('Nieprawidłowa nazwa języka')
 const low=raw.toLowerCase(),base=low.split(/[-_]/)[0]
 for(const [code,[name,...alias]] of Object.entries(LANGS))
   if(low===code||base===code&&/^[a-z]{2}([-_][a-z]{2,4})?$/.test(low)||low===name.toLowerCase()||alias.includes(low))
     return {code,name,official:officialSource.languages.includes(code)}
 return {code:low.normalize('NFKD').replace(/[^\w]+/g,'-').replace(/^-|-$/g,'')||'x',name:raw,official:false}
}

// Tekst karty → części: pendulum (Efekt Pendulum), text (efekt potwora / opis / efekt), kind, note (dopisek o tekście z OCG).
const NOTE=/\n*\*\s*The above text is unofficial and describes the card's functionality in the OCG\.?\s*$/i
export function splitText(text){
 let rest=String(text||'').replace(/\r\n?/g,'\n'),note=null
 if(NOTE.test(rest)){note='ocg';rest=rest.replace(NOTE,'')}
 const m=/^\s*\[\s*Pendulum Effect\s*\]\s*\n([\s\S]*?)\n-{5,}\s*\n\s*\[\s*(Monster Effect|Flavor Text)\s*\]\s*\n([\s\S]*)$/i.exec(rest)
 if(m)return {pendulum:m[1].trim(),text:m[3].trim(),kind:/flavor/i.test(m[2])?'flavor':'effect',note}
 return {text:rest.trim(),kind:'effect',note}
}
const HEAD={pl:{pendulum:'[ Efekt Pendulum ]',effect:'[ Efekt Potwora ]',flavor:'[ Opis ]',ocg:'* Powyższy tekst jest nieoficjalny i opisuje działanie karty w OCG.'}}
const HEAD_EN={pendulum:'[ Pendulum Effect ]',effect:'[ Monster Effect ]',flavor:'[ Flavor Text ]',ocg:"* The above text is unofficial and describes the card's functionality in the OCG."}
// Części z powrotem w jeden tekst (nagłówki Pendulum i dopisek po polsku dla pl, po angielsku dla innych języków).
export function joinText(parts,lang='en'){
 const h=HEAD[lang]||HEAD_EN
 let out=parts.pendulum!=null?h.pendulum+'\n'+parts.pendulum+'\n----------------------------------------\n'+h[parts.kind==='flavor'?'flavor':'effect']+'\n'+(parts.text??''):(parts.text??'')
 if(parts.note==='ocg')out+='\n\n'+h.ocg
 return out
}

const sha=s=>createHash('sha256').update(s).digest('hex')
const quoteRe=/"[^"\n]*"/g
const plainQuotes=s=>String(s??'').replace(/[„“”]/g,'"')
const outside=s=>plainQuotes(s).replace(quoteRe,' " ')
const rx=s=>new RegExp(s,'iu')

// Prompt systemowy i przykłady dla języka. PL: pl-prompt.md + słownik + few-shot; inne: prompt.md z nazwą języka.
export function loadPrompt(lang,dir=join(here,'data','i18n')){
 const L=typeof lang==='string'?language(lang):lang
 const format='\n\nInput: a JSON object with the card text parts ("text", optionally "pendulum" for the Pendulum Effect, optionally "name"). '+
   'Output: only a JSON object with exactly the same keys, each value translated. Translate every part separately; never move text between parts.'
 // Zasady znaczników PSCT osobno, po opisie formatu (narzędzia, które wysyłają zwykły tekst, biorą zasady sprzed „Input:”).
 const marks='\n\n'+readFileSync(join(dir,L.code==='pl'?'pl-markers.md':'markers.md'),'utf8').trim().replaceAll('{{language}}',L.name)
 if(L.code==='pl'){
   const glossary=JSON.parse(readFileSync(join(dir,'pl-glossary.json'),'utf8'))
   const examples=JSON.parse(readFileSync(join(dir,'pl-examples.json'),'utf8')).examples
   const rules=readFileSync(join(dir,'pl-prompt.md'),'utf8').trim()
   const table=glossary.terms.map(t=>t.en+' → '+t.pl+(t.note?' ('+t.note+')':'')).join('\n')
   const system=rules+'\n\nSłownik (angielski → polski):\n'+table+format+marks
   return {lang:L,system,examples,glossary,hash:sha(JSON.stringify([PROMPT_VERSION,system,examples])).slice(0,16)}
 }
 const system=readFileSync(join(dir,'prompt.md'),'utf8').trim().replaceAll('{{language}}',L.name)+format+marks
 return {lang:L,system,examples:[],glossary:null,hash:sha(JSON.stringify([PROMPT_VERSION,system])).slice(0,16)}
}
// Deterministyczne poprawki po odpowiedzi modelu (pl), poza nazwami w cudzysłowie:
// „ze Talii” → „z Talii” (i inne terminy strefy), „z swojej” → „ze swojej”, zaimki „twój/ty” małą literą poza początkiem zdania (jak w yugioh.pl/zasady).
const ZE_WRONG=/(^|[^\p{L}])([Zz])e (Talii|Talia|Talię|Cmentarza|Ręki|ręki|Pola|pola|Extra Decku|Dodatkowej Talii|Głównej Talii|Strefy Pola|Strefy Potworów)(?![\p{L}])/gu
const Z_WRONG=/(^|[^\p{L}])([Zz]) (swojej|swojego|swoich|swoim|swoją|swych|swej|sobą|Strefy|strefy)(?![\p{L}])/gu
const PRON=/(?<![\p{L}])(Twój|Twoja|Twoje|Twojego|Twojej|Twoją|Twoim|Twoich|Twoimi|Twojemu|Ty|Tobie|Ciebie|Cię)(?![\p{L}])/gu
function fixPolishPlain(s,head){
 return s.replace(ZE_WRONG,(m,pre,z,w)=>pre+z+' '+w).replace(Z_WRONG,(m,pre,z,w)=>pre+z+'e '+w)
   .replace(PRON,(w,_,i,all)=>{
     const before=(head+all.slice(0,i)).replace(/(?:[\s"„“(]|⟦\/?[A-Z]\d*⟧)+$/u,'')
     // początek tekstu, zdania, wiersza albo punktu ●: zostaje wielka litera
     return !before||/[.!?\n●]$/u.test(before)?w:w.toLowerCase()
   })
}
export function fixPolish(text){
 const s=String(text??'')
 let out='',last=0
 // nazwy kart i archetypów w cudzysłowie zostają nietknięte
 for(const m of s.matchAll(/"[^"\n]*"|„[^”"\n]*[”"]/g)){out+=fixPolishPlain(s.slice(last,m.index),out)+m[0];last=m.index+m[0].length}
 return out+fixPolishPlain(s.slice(last),out)
}
export function messages(prompt,parts,fix=null){
 const out=[{role:'system',content:prompt.system}]
 for(const e of prompt.examples)out.push({role:'user',content:JSON.stringify(e.input)},{role:'assistant',content:JSON.stringify(e.output)})
 out.push({role:'user',content:JSON.stringify(parts)})
 if(fix)out.push({role:'assistant',content:JSON.stringify(fix.output)},{role:'user',content:fix.message})
 return out
}

// Kontrola jakości jednej części: liczby, nazwy w cudzysłowie, : ; ●, terminy słownika (tylko pl). Lista problemów po polsku.
export function checkPart(src,out,glossary=null){
 const problems=[]
 if(typeof out!=='string'||!stripMarks(out).trim())return ['pusta odpowiedź']
 // znaczniki PSCT (⟦W1⟧ itd.) nie liczą się do treści
 const a=plainQuotes(stripMarks(src)),b=plainQuotes(stripMarks(out))
 const count=(s,re)=>{const m=new Map();for(const x of s.match(re)||[])m.set(x,(m.get(x)||0)+1);return m}
 const nb=count(b,/\d+/g)
 for(const [n,k] of count(a,/\d+/g))if((nb.get(n)||0)<k)problems.push('zgubiona liczba '+n)
 for(const q of new Set(a.match(quoteRe)||[]))if(!b.includes(q))problems.push('zmieniona lub brakująca nazwa '+q)
 const oa=outside(a),ob=outside(b)
 for(const [ch,label] of [[':','dwukropków'],[';','średników'],['●','punktów ●']]){
   const x=oa.split(ch).length-1,y=ob.split(ch).length-1
   if(x!==y)problems.push('liczba '+label+' '+y+' zamiast '+x)
 }
 if(glossary)for(const t of glossary.terms){
   if(!t.check)continue
   const en=rx(t.check.en)
   if(en.test(oa)&&!rx(t.check.pl).test(ob))problems.push('brak terminu „'+t.pl+'” (w oryginale: '+oa.match(en)[0]+')')
   const left=t.forbid&&ob.match(en)
   if(left)problems.push('nieprzetłumaczony termin „'+left[0]+'” (powinno być: '+t.pl+')')
 }
 return [...new Set(problems)]
}
export function checkParts(src,out,glossary=null){
 const problems=[]
 for(const k of Object.keys(src)){
   if(k==='name'){if(typeof out?.[k]!=='string'||!out[k].trim())problems.push('name: pusta odpowiedź');continue}
   for(const p of checkPart(src[k],out?.[k],glossary))problems.push((k==='pendulum'?'Efekt Pendulum: ':'')+p)
 }
 return problems
}
// Kontrola odpowiedzi ze znacznikami PSCT: znaczniki (liczba, kolejność, typ, puste części), potem dotychczasowe kontrole
// dla każdej części i dla całego pola. Gdy znaczniki są złe, kontrola jakości dotyczy tekstu bez znaczników.
export function psctJudge(plan,sent,out,glossary=null){
 const read=psctRead(plan,out),quality=[]
 for(const [f,F] of Object.entries(plan.fields)){
   const pre=f==='pendulum'?'Efekt Pendulum: ':''
   if(!read.ok){for(const p of checkPart(F.plain,psctFlat(plan,f,String(out?.[f]??'')),glossary))quality.push(pre+p);continue}
   const each=[]
   if(F.units.length>1)for(const u of F.units)for(const p of checkPart(u.src,read.got.get(u.n).text,glossary))each.push(pre+'⟦'+u.tag+u.n+'⟧ '+p)
   for(const p of checkPart(F.plain,psctFieldText(plan,read,f),glossary))if(!each.some(x=>x.endsWith('⟧ '+p)))quality.push(pre+p)
   quality.push(...each)
 }
 if('name' in sent&&(typeof out?.name!=='string'||!out.name.trim()))quality.push('name: pusta odpowiedź')
 return {read,quality,problems:[...read.fatal,...read.loose,...quality]}
}
// Tekst „oficjalny”, który w źródle został po angielsku (częste przy Pendulum): traktujemy jak brak.
export function looksEnglish(s){
 const words=String(s||'').replace(quoteRe,' ').match(/\p{L}+/gu)||[]
 if(words.length<4)return false
 const hits=words.filter(w=>/^(the|you|your|this|card|cards|can|from|monster|monsters|of|to|if|and|it|its|that|or|is|by|on|turn|once)$/i.test(w)).length
 return hits/words.length>0.18
}

// Adres Ollamy: TCG_OLLAMA_URL, translate.json, OLLAMA_HOST, localhost, a w WSL z siecią NAT także host Windows.
export function normalizeBase(value){
 let s=String(value||'').trim()
 if(!s)return null
 if(!/^https?:\/\//i.test(s))s='http://'+s
 let u
 try{u=new URL(s)}catch{return null}
 if(u.hostname==='0.0.0.0'||u.hostname==='[::]')u.hostname='127.0.0.1'
 if(!u.port&&!/^https?:\/\/[^/]+:\d+/i.test(s))u.port=String(DEFAULT_PORT)
 return u.origin
}
export function wslHosts({readFile=f=>readFileSync(f,'utf8')}={}){
 const out=[]
 try{if(!/microsoft/i.test(readFile('/proc/version')))return out}catch{return out}
 try{
   const ns=/^nameserver\s+(\d+\.\d+\.\d+\.\d+)/m.exec(readFile('/etc/resolv.conf'))?.[1]
   if(ns&&!ns.startsWith('127.'))out.push(ns)
 }catch{}
 try{
   for(const line of readFile('/proc/net/route').split('\n').slice(1)){
     const f=line.trim().split(/\s+/)
     if(f[1]==='00000000'&&f[2]&&f[2]!=='00000000'){
       const ip=f[2].match(/../g).reverse().map(h=>parseInt(h,16)).join('.')
       if(!out.includes(ip))out.push(ip)
     }
   }
 }catch{}
 return out
}
export function ollamaCandidates({env=process.env,settings={},readFile}={}){
 const list=[env.TCG_OLLAMA_URL,settings.ollama,env.OLLAMA_HOST,'http://127.0.0.1:'+DEFAULT_PORT,'http://localhost:'+DEFAULT_PORT,
   ...wslHosts({readFile}).map(ip=>'http://'+ip+':'+DEFAULT_PORT)].map(normalizeBase).filter(Boolean)
 return [...new Set(list)]
}
export async function detectOllama({fetch=globalThis.fetch,env=process.env,settings=loadSettings(dataDir(env)),readFile,clock=realClock,timeout=1500}={}){
 const tried=[]
 for(const base of ollamaCandidates({env,settings,readFile})){
   try{
     const res=await fetch(base+'/api/version',{redirect:'error',signal:clock.timeout(timeout)})
     const body=res.ok?await res.json():null
     if(body&&typeof body.version==='string')return {base,version:body.version}
   }catch{}
   tried.push(base)
 }
 throw Error('Nie znaleziono Ollamy (sprawdzone adresy: '+tried.join(', ')+'). Uruchom Ollamę albo podaj jej adres w zmiennej TCG_OLLAMA_URL '+
   'lub w pliku translate.json w katalogu danych. Jeśli Ollama działa w Windows, a WSL używa sieci NAT, ustaw w Windows OLLAMA_HOST=0.0.0.0 '+
   'albo włącz networkingMode=mirrored w .wslconfig.')
}
// Model domyślny: wskazany, jeśli zainstalowany; inaczej największy model tekstowy.
export function pickModel(models,preferred){
 const text=models.filter(m=>!m.capabilities||m.capabilities.includes('completion'))
 if(preferred){
   const hit=models.find(m=>m.name===preferred||m.name===preferred+':latest')
   if(hit)return hit.name
 }
 return [...text].sort((a,b)=>(b.size||0)-(a.size||0))[0]?.name??null
}

export class TranslationCache{
 constructor(dir){this.dir=dir}
 key({code,text,lang,model,prompt}){return sha(JSON.stringify([Number(code)||0,sha(text),lang,model,prompt]))}
 file(lang,code,key){return join(this.dir,String(lang).replace(/[^\w-]/g,'_'),(Number(code)||0)+'-'+key.slice(0,24)+'.json')}
 get(lang,code,key){
   try{
     const e=JSON.parse(readFileSync(this.file(lang,code,key),'utf8'))
     return e&&e.key===key?e:null
   }catch{return null}
 }
 // Wszystkie wpisy karty w danym języku (do wyświetlania bez znajomości modelu); accept(entry) odrzuca nieaktualne.
 find(lang,code,accept=()=>true){
   const dir=join(this.dir,String(lang).replace(/[^\w-]/g,'_')),prefix=(Number(code)||0)+'-'
   let files=[]
   try{files=readdirSync(dir).filter(f=>f.startsWith(prefix)&&f.endsWith('.json'))}catch{return []}
   const out=[]
   for(const f of files){
     try{const e=JSON.parse(readFileSync(join(dir,f),'utf8'));if(e?.result&&accept(e))out.push(e)}catch{}
   }
   return out
 }
 set(lang,code,key,entry){
   const f=this.file(lang,code,key)
   mkdirSync(dirname(f),{recursive:true,mode:0o700})
   writeFileSync(f+'.part',JSON.stringify({...entry,key}));renameSync(f+'.part',f)
 }
}

// Skrót tekstu źródłowego karty: wpis pamięci jest aktualny tylko dla tego samego tekstu i nazwy.
export const sourceHash=card=>sha(JSON.stringify([card.name,card.text])).slice(0,16)
const errText=e=>e?.cause?.code||e?.name||e?.message||String(e)
export class Translator{
 constructor({base,model=null,fetch=globalThis.fetch,clock=realClock,cacheDir=join(dataDir(),'translations'),i18nDir=join(here,'data','i18n'),
   timeout=180000,retries=1,backoff=2000,seed=42,numCtx=8192,official=true,officialBase=officialSource.base,gap=300,translateNames=false}={}){
   Object.assign(this,{base:normalizeBase(base)||'http://127.0.0.1:'+DEFAULT_PORT,model,fetch,clock,i18nDir,timeout,retries,backoff,seed,numCtx,
     official,officialBase,gap,translateNames})
   this.cache=new TranslationCache(cacheDir)
   this.prompts=new Map()
   this.models=null
   this.lastOfficial=-Infinity
 }
 prompt(lang){
   const L=language(lang)
   if(!this.prompts.has(L.code))this.prompts.set(L.code,loadPrompt(L,this.i18nDir))
   return this.prompts.get(L.code)
 }
 async listModels(){
   let res
   try{res=await this.fetch(this.base+'/api/tags',{redirect:'error',signal:this.clock.timeout(10000)})}
   catch(e){throw Error(this.offline(e))}
   if(!res.ok)throw Error('Ollama odpowiedziała HTTP '+res.status+' na liście modeli ('+this.base+')')
   const body=await res.json()
   this.models=(body.models||[]).map(m=>({name:m.name,size:m.size||0,params:m.details?.parameter_size||'',capabilities:m.capabilities||null}))
   return this.models
 }
 offline(e){
   return 'Nie można połączyć się z Ollamą pod adresem '+this.base+' ('+errText(e)+'). Uruchom Ollamę albo ustaw jej adres w zmiennej TCG_OLLAMA_URL '+
     '(lub w pliku translate.json w katalogu danych).'
 }
 async resolveModel(model){
   const want=model||this.model
   if(want&&this.models?.some(m=>m.name===want))return want
   const models=this.models||await this.listModels()
   const name=pickModel(models,want)
   if(want&&name!==want&&!models.some(m=>m.name===want+':latest'))
     throw Error('Model „'+want+'” nie jest zainstalowany w Ollamie. Zainstalowane: '+(models.map(m=>m.name).join(', ')||'brak')+'.')
   if(!name)throw Error('W Ollamie nie ma żadnego modelu. Zainstaluj model, np. poleceniem: ollama pull qwen3:8b')
   return name
 }
 // Jedno zapytanie /api/chat z limitem czasu; ponowienie przy błędzie sieci, przekroczeniu czasu albo HTTP 5xx.
 async chat(model,msgs,keys,signal){
   const info=this.models?.find(m=>m.name===model)
   const schema={type:'object',properties:Object.fromEntries(keys.map(k=>[k,{type:'string'}])),required:keys,additionalProperties:false}
   const body={model,messages:msgs,stream:false,format:schema,options:{temperature:0,seed:this.seed,num_ctx:this.numCtx},keep_alive:'15m',
     ...(info?.capabilities?.includes('thinking')?{think:false}:{})}
   let last
   for(let n=0;n<=this.retries;n++){
     if(n)await this.clock.sleep(this.backoff,signal)
     signal?.throwIfAborted()
     let res
     try{
       const sig=this.clock.timeout(this.timeout)
       res=await this.fetch(this.base+'/api/chat',{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),
         signal:signal?AbortSignal.any([signal,sig]):sig})
       if(res.status===404){
         const t=await res.text()
         throw Object.assign(Error(/model/i.test(t)?'Model „'+model+'” nie jest zainstalowany w Ollamie.':'Ollama odpowiedziała HTTP 404 ('+this.base+')'),{final:true})
       }
       if(res.status>=500){
         const t=(await res.text()).slice(0,300)
         // np. „failed to allocate buffer”: model nie mieści się w pamięci obok innych załadowanych modeli
         last=Error(/alloc|memory|startup failed/i.test(t)
           ?'Ollama nie mogła uruchomić modelu '+model+' (HTTP '+res.status+', prawdopodobnie brak pamięci RAM/VRAM). Zamknij inne modele albo wybierz mniejszy. Szczegóły: '+t
           :'Ollama odpowiedziała HTTP '+res.status+': '+t)
         continue
       }
       if(!res.ok)throw Object.assign(Error('Ollama odpowiedziała HTTP '+res.status+': '+(await res.text()).slice(0,200)),{final:true})
       const data=await res.json()
       let out
       try{out=JSON.parse(data?.message?.content??'')}catch{throw Object.assign(Error('Model zwrócił odpowiedź w nieoczekiwanym formacie (nie JSON).'),{final:true})}
       if(!out||typeof out!=='object')throw Object.assign(Error('Model zwrócił odpowiedź w nieoczekiwanym formacie.'),{final:true})
       return out
     }catch(e){
       if(e.final)throw e
       if(signal?.aborted)throw signal.reason??e
       last=e.name==='TimeoutError'||e.cause?.name==='TimeoutError'
         ?Error('Ollama nie odpowiedziała w ciągu '+Math.round(this.timeout/1000)+' s (model '+model+'). Spróbuj ponownie albo wybierz mniejszy model.')
         :Error(this.offline(e))
     }
   }
   throw last
 }
 // Części tekstu przez model, z kontrolą jakości i jednym ponowieniem z opisem błędów.
 // plan (psctPlan): części ze znacznikami PSCT; wynik ma wtedy psct (struktura) albo psctFailed i zwykły tekst.
 async modelParts(parts,{lang,model,signal,plan=null}){
   const p=this.prompt(lang),keys=Object.keys(parts)
   const tidy=o=>p.lang.code==='pl'&&o&&typeof o==='object'?Object.fromEntries(Object.entries(o).map(([k,v])=>[k,k!=='name'&&typeof v==='string'?fixPolish(v):v])):o
   const judge=o=>plan?psctJudge(plan,parts,o,p.glossary):{problems:checkParts(parts,o,p.glossary)}
   let out=tidy(await this.chat(model,messages(p,parts),keys,signal)),j=judge(out),attempts=1
   if(j.problems.length){
     const message=p.lang.code==='pl'
       ?'Popraw tłumaczenie. Kontrola wykryła: '+j.problems.join('; ')+'. Zwróć cały poprawiony JSON z tymi samymi kluczami'+(plan?' i dokładnie tymi samymi znacznikami ⟦…⟧ w tej samej liczbie i kolejności':'')+'.'
       :'Fix the translation. The check found: '+j.problems.join('; ')+'. Return the whole corrected JSON with the same keys'+(plan?' and exactly the same ⟦…⟧ markers in the same number and order':'')+'.'
     const again=tidy(await this.chat(model,messages(p,parts,{output:out,message}),keys,signal))
     const k=judge(again)
     attempts=2
     // ze znacznikami wygrywa odpowiedź z poprawnym podziałem, potem ta z mniejszą liczbą problemów
     if(plan&&k.read.ok!==j.read.ok?k.read.ok:k.problems.length<=j.problems.length){out=again;j=k}
   }
   const flat=Object.fromEntries(keys.map(k=>[k,String(out?.[k]??'')]))
   if(!plan)return {out:flat,problems:j.problems,attempts}
   const text=Object.fromEntries(keys.map(k=>[k,k==='name'?flat[k]:j.read.ok?psctFieldText(plan,j.read,k):psctFlat(plan,k,flat[k])]))
   if(!j.read.ok)return {out:text,problems:[...j.quality,'podział PSCT nie powiódł się ('+j.read.fatal.map(x=>x.replace(/^znaczniki PSCT: /,'')).join('; ')+')'],attempts,psctFailed:true}
   return {out:text,problems:j.quality,attempts,psct:psctBuild(plan,j.read,HEAD[p.lang.code]||HEAD_EN),psctLoose:j.read.loose}
 }
 // Oficjalne teksty fr/de/it/pt z YGOPRODeck: wiele kodów w jednym zapytaniu, odstęp między zapytaniami (gap ms).
 async officialTexts(codes,lang,signal){
   const L=language(lang),found=new Map()
   if(!L.official||!this.official||!codes.length)return found
   const run=async list=>{
     const d=this.lastOfficial+this.gap-this.clock.now()
     if(d>0)await this.clock.sleep(d,signal)
     this.lastOfficial=this.clock.now()
     let res
     try{
       res=await this.fetch(this.officialBase+'/api/v7/cardinfo.php?id='+list.join(',')+'&language='+L.code,
         {redirect:'error',signal:signal?AbortSignal.any([signal,this.clock.timeout(20000)]):this.clock.timeout(20000),headers:{'User-Agent':officialSource.agent,Accept:'application/json'}})
     }catch(e){if(signal?.aborted)throw e;return}
     // 400: żadna karta z listy nie ma tekstu w tym języku (albo jedna psuje zapytanie) – dzielimy listę na pół.
     if(res.status===400&&list.length>1){const h=list.length>>1;await run(list.slice(0,h));await run(list.slice(h));return}
     if(!res.ok)return
     let body
     try{body=await res.json()}catch{return}
     for(const c of body?.data||[]){
       const id=Number(c.id)
       if(!list.includes(id))continue
       const parts=c.pend_desc!=null||c.monster_desc!=null?{pendulum:c.pend_desc??'',text:c.monster_desc??''}:{text:c.desc??''}
       found.set(id,{name:c.name||null,...parts})
     }
   }
   const uniq=[...new Set(codes.map(Number))]
   for(let i=0;i<uniq.length;i+=40)await run(uniq.slice(i,i+40))
   return found
 }
 cacheKey(card,lang,model,prompt){
   return this.cache.key({code:card.code,text:JSON.stringify([card.name,card.text,this.translateNames]),lang,model,prompt})
 }
 // card: {code, name, text, type}. Wynik: {code, lang, model, parts:{pendulum?, text, name?}, kind, note, text (złożony), sources, review, problems, cached, ms,
 // psct (struktura PSCT tłumaczenia) albo psctFailed (podział się nie udał, sam tekst)}.
 // reuse: karta z innym aktualnym tłumaczeniem (reusable) nie idzie do modelu; again: tłumaczenie od nowa mimo pamięci podręcznej.
 async translateCard(card,{lang,model,signal,official=null,reuse=false,again=false}={}){
   const L=language(lang),split=splitText(card.text)
   const src={...(split.pendulum!=null?{pendulum:split.pendulum}:{}),text:split.text}
   if(this.translateNames)src.name=card.name
   const useModel=await this.resolveModelLazy(model,L)
   const prompt=this.prompt(L.code)
   const key=this.cacheKey(card,L.code,useModel??'official-only',prompt.hash)
   const hit=!again&&(this.cache.get(L.code,card.code,key)?.result||reuse&&this.reusable(card,{lang:L.code,model:useModel}))
   if(hit)return {...hit,cached:true,ms:0}
   signal?.throwIfAborted()
   const t0=this.clock.now()
   const parts={},sources={}
   if(L.official&&this.official){
     const off=official??(await this.officialTexts([card.code],L.code,signal)).get(Number(card.code))
     if(off)for(const k of Object.keys(src)){
       const v=k==='name'?off.name:off[k]
       if(typeof v==='string'&&v.trim()&&!looksEnglish(v)){parts[k]=v.trim();sources[k]='official'}
     }
   }
   const todo=Object.fromEntries(Object.entries(src).filter(([k,v])=>!(k in parts)&&String(v).trim()))
   for(const k of Object.keys(src))if(!(k in parts)&&!String(src[k]).trim()){parts[k]='';sources[k]='empty'}
   let problems=[],attempts=0,used=null,structure={}
   if(Object.keys(todo).length){
     used=useModel??await this.resolveModel(model)
     // Podział PSCT tylko, gdy cały tekst tłumaczy model (bez części oficjalnych) i plan pokrywa dokładnie te same pola.
     let plan=Object.values(sources).includes('official')?null:psctPlan(card.text,card.type||0)
     const fields=Object.keys(todo).filter(k=>k!=='name')
     if(plan&&!(fields.length===Object.keys(plan.fields).length&&fields.every(k=>squash(plan.fields[k]?.plain)===squash(todo[k]))))plan=null
     const send=plan?Object.fromEntries(Object.entries(todo).map(([k,v])=>[k,k==='name'?v:plan.fields[k].input])):todo
     const r=await this.modelParts(send,{lang:L.code,model:used,signal,plan})
     Object.assign(parts,r.out);problems=r.problems;attempts=r.attempts
     for(const k of Object.keys(todo))sources[k]='model'
     if(r.psct)structure={psct:r.psct,...(r.psctLoose?.length?{psctNotes:r.psctLoose}:{})}
     else if(r.psctFailed)structure={psctFailed:true}
   }
   const isOfficial=Object.values(sources).includes('official')&&Object.values(sources).every(s=>s==='official'||s==='empty')
   // dopisek „tekst nieoficjalny (OCG)” dotyczy angielskiego oryginału, nie oficjalnego tekstu Konami
   const note=isOfficial?null:split.note
   const result={code:card.code,name:card.name,lang:L.code,language:L.name,model:used,
     parts,kind:split.kind,note,text:joinText({...parts,kind:split.kind,note},L.code),
     sources,official:isOfficial,review:problems.length>0,problems,attempts,prompt:prompt.hash,...structure}
   this.cache.set(L.code,card.code,key,{at:this.clock.now(),src:sourceHash(card),names:this.translateNames,result})
   return {...result,cached:false,ms:this.clock.now()-t0}
 }
 // Czy karta jest już w pamięci dla tego języka i modelu (bez zapytań; model null = tylko tekst oficjalny).
 isCached(card,{lang,model}){
   const L=language(lang)
   return !!this.cache.get(L.code,card.code,this.cacheKey(card,L.code,model??'official-only',this.prompt(L.code).hash))
 }
 // Wpisy karty dla bieżącego tekstu (ten sam skrót src), bez względu na model i wersję promptu, od najlepszego:
 // tekst oficjalny, bieżący prompt z preferowanym modelem, bieżący prompt, potem najnowsze (np. chatgpt z ygo-ai, starszy prompt).
 entries(card,{lang,prefer=null}={}){
   const L=language(lang),hash=this.prompt(L.code).hash,src=sourceHash(card)
   const rank=e=>e.result.official===true?3:e.result.prompt===hash?(prefer!=null&&e.result.model===prefer?2:1):0
   return this.cache.find(L.code,card.code,e=>e.src===src).sort((a,b)=>rank(b)-rank(a)||(b.at||0)-(a.at||0))
 }
 // Zapisane tłumaczenie do wyświetlenia (wynik najlepszego wpisu) albo null; wpisy z innym tekstem karty nie są aktualne.
 stored(card,{lang,prefer=null}={}){
   return this.entries(card,{lang,prefer})[0]?.result??null
 }
 // Wpis, który zwalnia kartę z tłumaczenia modelem: tekst oficjalny, bieżący prompt albo tłumaczenie innego modelu (np. chatgpt, także
 // starszym promptem). Wpis tego samego modelu ze starszym promptem nie zwalnia, bo nowy prompt go poprawia. Przy tłumaczeniu nazw tylko wpisy z nazwą.
 reusable(card,{lang,model=null}={}){
   const L=language(lang),hash=this.prompt(L.code).hash
   const ok=e=>(!this.translateNames||e.names===true)&&(e.result.official===true||e.result.prompt===hash||(e.result.model??null)!==(model??null))
   return this.entries(card,{lang:L.code,prefer:model}).find(ok)?.result??null
 }
 // Model jest częścią klucza pamięci. Dla języków z tekstem oficjalnym brak Ollamy nie jest błędem, dopóki model nie jest potrzebny.
 async resolveModelLazy(model,L){
   if(!(L.official&&this.official))return this.resolveModel(model)
   try{return await this.resolveModel(model)}catch{return null}
 }
 // Talia: unikalne karty po kolei (jedna karta na zapytanie), oficjalne teksty pobierane wcześniej jednym zapytaniem na 40 kart.
 async translateCards(cards,{lang,model,signal,onProgress,onStart,reuse=false,again=false}={}){
   const L=language(lang),uniq=[...new Map(cards.map(c=>[c.code,c])).values()]
   const off=L.official&&this.official?await this.officialTexts(uniq.map(c=>c.code),L.code,signal):new Map()
   const out=[]
   for(const [i,c] of uniq.entries()){
     signal?.throwIfAborted()
     onStart?.({index:i,total:uniq.length,card:c})
     out.push(await this.translateCard(c,{lang:L.code,model,signal,official:off.get(Number(c.code))??(L.official?false:null),reuse,again}))
     onProgress?.({done:i+1,total:uniq.length,last:out.at(-1)})
   }
   return out
 }
}

// CLI: node translate.js [--lang pl] [--model nazwa] [--deck talia.ydk] [--names] [--json] [kody…]
async function cli(argv){
 const arg=(n,d)=>{const i=argv.indexOf(n);return i>=0?argv[i+1]:d}
 process.chdir(here)
 const {card,parse}=await import('./cards.js')
 const lang=arg('--lang','pl'),deckFile=arg('--deck'),json=argv.includes('--json')
 const flags=new Set(['--lang','--model','--deck'])
 const codes=argv.filter((a,i)=>/^\d+$/.test(a)&&!flags.has(argv[i-1])).map(Number)
 if(deckFile){const d=parse(readFileSync(deckFile,'utf8'),{lenient:true});codes.push(...d.main,...d.extra,...d.side)}
 if(!codes.length){console.error('Użycie: node translate.js [--lang pl] [--model nazwa] [--deck talia.ydk] [--names] [--json] [kody kart…]');process.exitCode=2;return}
 const settings=loadSettings()
 const {base,version}=await detectOllama({settings}).catch(e=>{
   if(language(lang).official)return {base:null,version:null}
   throw e
 })
 const t=new Translator({base,model:arg('--model',process.env.TCG_OLLAMA_MODEL||settings.model||null),translateNames:argv.includes('--names')})
 if(base)console.error('Ollama '+version+' • '+base+' • model '+(await t.resolveModel()))
 const cards=[...new Set(codes)].map(c=>{const x=card(c);if(!x)throw Error('Nieznana karta • '+c);return {code:x.code,name:x.name,text:x.text,type:x.type||0}})
 const res=await t.translateCards(cards,{lang,onProgress:({done,total,last})=>console.error(done+'/'+total+' '+last.name+' • '+(last.cached?'pamięć':Math.round(last.ms/100)/10+' s')+
   (last.official?' • tekst oficjalny':'')+(last.review?' • do sprawdzenia: '+last.problems.join('; '):''))})
 if(json)console.log(JSON.stringify(res,null,1))
 else for(const r of res)console.log('\n# '+r.name+' ('+r.code+')'+(r.official?' [tekst oficjalny]':'')+(r.review?' [do sprawdzenia]':'')+'\n'+r.text)
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1])cli(process.argv.slice(2)).catch(e=>{console.error(e.message);process.exitCode=1})
