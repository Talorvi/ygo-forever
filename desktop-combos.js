// Magazyn combo w folderze danych (proces desktop): TCG_HOME/combos/<klucz talii>/<źródło>.json i skrzynka combos-inbox.
// Format i klucz talii: combo-store.js (te same funkcje liczy strona i MCP z ygo-ai). Każdy zapis: pod blokadą <źródło>.json.lock
// (ta sama co w MCP), odczyt pliku tuż przed zapisem, plik tymczasowy + fsync + rename.
// Pliki w combos-inbox (format listy „Własnego combo”) silnik sprawdza w osobnym wątku (desktop-combo-check.js); przyjęte linie
// trafiają do magazynu, a plik z odrzuconymi liniami idzie do combos-inbox/failed/ z opisem w pliku .log i w logu procesu.
import {readFileSync,writeFileSync,renameSync,mkdirSync,readdirSync,statSync,rmSync,existsSync,openSync,closeSync,fsyncSync,lstatSync,unlinkSync} from 'node:fs'
import {randomBytes} from 'node:crypto'
import {join} from 'node:path'
import {Worker} from 'node:worker_threads'
import {COMBO_LIMITS,comboDeckInfo,comboDeckKey,comboCardsKey,comboKeyOk,comboSourceOk,comboIdOk,comboLineId,comboCheckLine,comboCheckFile,comboFile,comboSource,comboDescription,comboView,comboReplaces} from './combo-store.js'

const INBOX_NAME=/^[\w.-]{1,120}\.json$/
// Blokada zapisu jak w MCP z ygo-ai (mcp/tcg-combo-store.mjs): <źródło>.json.lock obok pliku źródła, open(…,'wx') z pid procesu,
// czekanie najwyżej waitMs co pollMs; blokada starsza (mtime) niż staleMs zostaje po awarii procesu i jest przejmowana.
export const COMBO_LOCK={waitMs:5000,staleMs:30000,pollMs:50}
const iso=ms=>new Date(ms).toISOString()
// Walidacja w wątku z tym samym pakietem silnika co strona: {ydk, lenient, ruleset, text, trim} → wynik manualList.
// trim: ręka linii skracana do użytych kart (manual.js: trimHand): true = każdej, tablica = linia po linii.
export function threadCheck({ydk,lenient,ruleset,text,trim},timeout=300000){
 return new Promise((resolve,reject)=>{
   const w=new Worker(new URL('./desktop-combo-check.js',import.meta.url),{workerData:{ydk,lenient,ruleset,text,trim:trim===true||Array.isArray(trim)?trim:false}})
   const timer=setTimeout(()=>{w.terminate();reject(Error('Przekroczony czas sprawdzania linii'))},timeout)
   w.once('message',m=>{clearTimeout(timer);w.terminate();m?.type==='error'?reject(Error(m.message)):resolve(m)})
   w.once('error',e=>{clearTimeout(timer);reject(e)})
   w.once('exit',code=>{clearTimeout(timer);if(code)reject(Error('Wątek sprawdzania zakończył się kodem '+code))})
 })
}
const ydkOf=deck=>['#main',...deck.main,'#extra',...deck.extra,'!side',''].join('\n')
// Pole końcowe linii zapisanej przez silnik (frames) albo z pliku listy (field).
const fieldOf=line=>{
 const f=line?.frames?.at(-1)
 if(f)return {monsters:f.monsters.filter(Boolean).sort((a,b)=>a-b),spells:f.spells.filter(Boolean).sort((a,b)=>a-b)}
 return line?.field?{monsters:line.field.monsters,spells:line.field.spells}:null
}

export class ComboStore{
 // dir: folder danych; clock.now() w ms (też wiek blokady); check: walidacja w silniku (threadCheck); engine(): opis silnika do wyniku walidacji;
 // toLine(deck,title,line): linia biblioteki → linia w formacie importu (manual-data.js: listFile); log: wiersz do logu procesu;
 // sleep(ms): przerwa między próbami zajęcia blokady.
 constructor({dir,clock={now:()=>Date.now()},check=threadCheck,engine=()=>({}),toLine,log=()=>{},sleep=ms=>new Promise(r=>setTimeout(r,ms))}={}){
   Object.assign(this,{clock,check,engine,toLine,log,sleep})
   this.root=join(dir,'combos');this.inboxDir=join(dir,'combos-inbox')
   this.running=null;this.known=new Map()
 }
 path(key,source){
   if(!comboKeyOk(key))throw Error('Nieprawidłowy klucz talii')
   if(source!=null&&!comboSourceOk(source))throw Error('Nieprawidłowa nazwa źródła')
   return source==null?join(this.root,key):join(this.root,key,source+'.json')
 }
 read(key,source){
   const file=this.path(key,source)
   try{
     if(statSync(file).size>COMBO_LIMITS.fileBytes)return null
     return comboCheckFile(JSON.parse(readFileSync(file,'utf8')))
   }catch{return null}
 }
 write(key,source,data){
   const file=this.path(key,source),text=JSON.stringify(data)
   if(text.length>COMBO_LIMITS.fileBytes)throw Error('Plik magazynu combo przekroczyłby limit rozmiaru')
   mkdirSync(this.path(key),{recursive:true,mode:0o700})
   const part=join(this.path(key),'.'+source+'.json.'+process.pid+'.'+randomBytes(6).toString('hex')+'.part')
   const fd=openSync(part,'wx',0o600)
   try{writeFileSync(fd,text);fsyncSync(fd)}finally{closeSync(fd)}
   try{renameSync(part,file)}catch(e){rmSync(part,{force:true});throw e}
 }
 // Zajęcie blokady pliku źródła (COMBO_LOCK); zwraca funkcję zwalniającą. Zegar czytany tylko, gdy blokada jest zajęta.
 async lock(key,source){
   const file=this.path(key,source)+'.lock'
   let until=null
   for(;;){
     try{
       const fd=openSync(file,'wx',0o600)
       try{writeFileSync(fd,String(process.pid))}catch(e){closeSync(fd);rmSync(file,{force:true});throw e}
       closeSync(fd)
       return ()=>{try{unlinkSync(file)}catch{}}
     }catch(e){if(e?.code!=='EEXIST')throw Error('Nie da się zablokować pliku magazynu combo '+source+'.json • '+(e?.code||e?.message))}
     let st=null
     try{st=lstatSync(file)}catch(e){if(e?.code==='ENOENT')continue}
     if(st&&!st.isFile())throw Error('Blokada '+source+'.json.lock nie jest zwykłym plikiem; nic nie zapisano')
     if(st&&this.clock.now()-st.mtimeMs>COMBO_LOCK.staleMs){
       try{unlinkSync(file);this.log('Combo • przejęto przeterminowaną blokadę '+key+'/'+source+'.json.lock');continue}catch(e){if(e?.code==='ENOENT')continue}
     }
     until??=this.clock.now()+COMBO_LOCK.waitMs
     if(this.clock.now()>until)throw Error('Trwa inny zapis do '+source+'.json (np. MCP); spróbuj za chwilę')
     await this.sleep(COMBO_LOCK.pollMs)
   }
 }
 // Zmiana pliku źródła pod blokadą: odczyt tuż przed zapisem, fn(plik), zapis. Nagłówek talii z pierwszego zapisu zostaje, nazwa się odświeża.
 async update(deck,source,fn){
   mkdirSync(this.path(deck.key),{recursive:true,mode:0o700})
   const release=await this.lock(deck.key,source)
   try{
     const file=this.read(deck.key,source)||comboFile(deck,source)
     file.deck={...file.deck,...deck}
     fn(file)
     if(file.entries.length>COMBO_LIMITS.entries)throw Error('Plik magazynu combo ma limit '+COMBO_LIMITS.entries+' linii')
     file.updated=iso(this.clock.now())
     this.write(deck.key,source,file)
     return file
   }finally{release()}
 }
 sources(key){
   try{return readdirSync(this.path(key)).filter(f=>f.endsWith('.json')).map(f=>f.slice(0,-5)).filter(comboSourceOk).sort()}catch{return []}
 }
 // Odcisk listy kart katalogu talii z nagłówka pliku źródła (nagłówek musi dawać klucz katalogu); pamiętany do zmiany plików.
 cards(key){
   const names=this.sources(key)
   const stamp=names.map(s=>{try{const st=statSync(this.path(key,s));return s+':'+st.mtimeMs+':'+st.size}catch{return s}}).join('|')
   const hit=this.known.get(key)
   if(hit?.stamp===stamp)return hit.cards
   let cards=null
   for(const source of names){
     const d=this.read(key,source)?.deck
     if(!d||!Array.isArray(d.main)||!Array.isArray(d.extra))continue
     const rules={format:d.format,date:d.date??undefined,cap:d.cap}
     if(comboDeckKey({main:d.main,extra:d.extra,rules})===key){cards=comboCardsKey({main:d.main,extra:d.extra,rules});break}
   }
   this.known.set(key,{stamp,cards})
   return cards
 }
 // Klucze wariantów talii: ta sama lista kart i format, inna data listy (albo limit punktów). Talia z pliku YDK i ta sama
 // lista zapisana w edytorze z datą czytają dzięki temu te same linie źródeł innych niż app; zapis idzie pod jeden klucz.
 // deck: lista kart od strony (gdy katalogu talii jeszcze nie ma); bez niej odcisk z nagłówka własnego katalogu.
 variants(key,deck){
   if(!comboKeyOk(key))throw Error('Nieprawidłowy klucz talii')
   const want=deck?comboCardsKey(deck):this.cards(key)
   if(!want)return []
   let dirs=[]
   try{dirs=readdirSync(this.root)}catch{return []}
   return dirs.filter(k=>k!==key&&comboKeyOk(k)&&k.split('-')[0]===key.split('-')[0]&&this.cards(k)===want).sort()
 }
 // Widok magazynu dla talii (combo-store.js: comboView): wpisy ze wszystkich źródeł ({...wpis, file, from?}), id usunięte
 // w aplikacji (deleted w app.json tej talii), retired (linie źródeł innych niż app zastąpione albo z nagrobkiem),
 // variants (klucze tej samej listy kart z inną datą, czytane razem; z nich tylko źródła inne niż app) i broken
 // (pliki źródeł, których nie dało się odczytać: strona nie usuwa wtedy linii z biblioteki).
 // deck: opcjonalny opis talii od strony; musi dawać ten sam klucz.
 list(key,deck){
   if(!comboKeyOk(key))throw Error('Nieprawidłowy klucz talii')
   const info=deck!=null?this.deckOf(deck):null
   if(info&&info.key!==key)throw Error('Klucz talii nie pasuje do listy kart')
   const variants=this.variants(key,info&&{main:info.main,extra:info.extra,rules:{format:info.format}})
   const files=[],broken=[]
   let head=null
   for(const k of [key,...variants])for(const source of this.sources(k)){
     if(k!==key&&source==='app')continue
     const data=this.read(k,source)
     if(!data){broken.push(source);continue}
     if(k===key)head??=data.deck
     files.push({key:k,source,data})
   }
   return {key,deck:head,...comboView(files,key),variants,broken:[...new Set(broken)]}
 }
 // Opis talii od strony albo z pliku listy: klucz zawsze liczony z kart i formatu, nigdy przyjęty z zewnątrz.
 deckOf(input){
   const main=input?.main??input?.deck?.main,extra=input?.extra??input?.deck?.extra
   const ok=list=>Array.isArray(list)&&list.every(n=>Number.isSafeInteger(n)&&n>0)
   if(!ok(main)||!ok(extra)||main.length<1||main.length>60||extra.length>15)throw Error('Nieprawidłowa lista talii')
   return comboDeckInfo(input)
 }
 // Zapis linii z aplikacji (źródło app). Strona odtworzyła linię w silniku przed zapisem; zapis zdejmuje oznaczenie usunięcia.
 async save({deck,line,description}={}){
   const d=this.deckOf(deck),l=comboCheckLine(line),id=comboLineId(l),now=iso(this.clock.now())
   const entry={id,line:l,source:{kind:'app'},at:now,...(comboDescription(description)?{description:comboDescription(description)}:{}),
     validation:{ok:true,by:'app',ruleset:d.format,engine:this.engine(),...(l.field?{field:l.field}:{}),at:now}}
   await this.update(d,'app',f=>{
     const at=f.entries.findIndex(e=>e.id===id)
     if(at>=0)f.entries[at]=entry;else f.entries.push(entry)
   })
   return {key:d.key,id}
 }
 // Usunięcie w aplikacji: wpis zostaje w app.json z polem deleted, więc linia nie wraca z żadnego źródła.
 async remove({deck,id}={}){
   const d=this.deckOf(deck)
   if(!comboIdOk(id))throw Error('Nieprawidłowe id linii')
   const now=iso(this.clock.now())
   await this.update(d,'app',f=>{
     const e=f.entries.find(x=>x.id===id)
     if(e)e.deleted=now;else f.entries.push({id,source:{kind:'app'},at:now,deleted:now})
   })
   return {key:d.key,id,deleted:now}
 }
 // Jedna runda skrzynki: każdy plik po kolei. Równoległe wywołania czekają na tę samą rundę.
 inbox(){
   this.running??=this.drain().finally(()=>{this.running=null})
   return this.running
 }
 pending(){
   try{return readdirSync(this.inboxDir,{withFileTypes:true}).filter(f=>f.isFile()&&INBOX_NAME.test(f.name)).length}catch{return 0}
 }
 async drain(){
   let names=[]
   try{names=readdirSync(this.inboxDir,{withFileTypes:true}).filter(f=>f.isFile()&&INBOX_NAME.test(f.name)).map(f=>f.name).sort()}catch{return []}
   const out=[]
   for(const name of names)out.push(await this.take(name))
   return out
 }
 // Plik skrzynki: lista combo (kind 'lines', wersja 2), pojedyncza linia z talią albo tablica linii z deck w pliku.
 // Pola dodatkowe: source ('chatgpt' domyślnie), model, description (pliku albo linii), deck.rules, deck.preset, deck.lenient.
 async take(name){
   const file=join(this.inboxDir,name)
   const fail=(reasons,{keep=true,added=0}={})=>{
     this.log('Combo • skrzynka • '+name+': przyjęto '+added+', odrzucono '+reasons.length)
     for(const r of reasons.slice(0,20))this.log('  ✗ '+r)
     if(keep)this.park(name,reasons)
     return {name,added,failed:reasons.length,reasons}
   }
   let data
   try{
     if(statSync(file).size>COMBO_LIMITS.inboxBytes)return fail(['plik większy niż '+COMBO_LIMITS.inboxBytes+' bajtów'])
     data=JSON.parse(readFileSync(file,'utf8'))
   }catch(e){return fail(['nie da się odczytać pliku JSON • '+e.message.slice(0,200)])}
   // Plik samych nagrobków (delete: [id, …], bez linii) też jest poprawny.
   const lines=Array.isArray(data)?data:Array.isArray(data?.lines)?data.lines:data?.opening?[data]:Array.isArray(data?.delete)?[]:null
   if(!lines||!lines.length&&!(Array.isArray(data.delete)&&data.delete.length))return fail(['plik nie zawiera linii (lines)'])
   if(lines.length>COMBO_LIMITS.inboxLines)return fail(['plik ma więcej niż '+COMBO_LIMITS.inboxLines+' linii'])
   let deck
   try{deck=this.deckOf({...(data.deck||{}),title:data.deck?.title??data.title})}catch(e){return fail(['brak talii albo nieprawidłowa lista kart (deck.main, deck.extra) • '+e.message])}
   const source=comboSource(data.source??'chatgpt','chatgpt')
   if(source.kind==='app')return fail(['źródło „app” jest zarezerwowane dla aplikacji'])
   if(typeof data.model==='string'&&!source.model)Object.assign(source,comboSource({kind:source.kind,model:data.model}))
   const reasons=[],checked=[]
   lines.forEach((l,i)=>{
     try{checked.push({at:i,line:comboCheckLine(l),description:l?.description??data.description,replaces:l?.replaces})}
     catch(e){reasons.push((i+1)+'. '+(l?.name||'linia')+': '+e.message)}
   })
   let results=[]
   if(checked.length){
     try{
       const text=JSON.stringify({app:'TCG Explorer',kind:'lines',version:2,deck:{title:deck.name,main:deck.main,extra:deck.extra},lines:checked.map(c=>c.line)})
       results=(await this.check({ydk:ydkOf(deck),lenient:deck.lenient,ruleset:deck.format==='genesys'?'genesys':null,text,trim:true})).results||[]
     }catch(e){return fail([...reasons,'silnik nie sprawdził pliku • '+e.message])}
   }
   const now=iso(this.clock.now()),engine=this.engine(),accepted=[]
   checked.forEach((c,j)=>{
     const r=results[j]
     if(!r?.ok){reasons.push((c.at+1)+'. '+(r?.label||c.line.name||'linia')+': '+(r?.reason||'brak wyniku silnika'));return}
     let line=c.line
     try{if(this.toLine)line=comboCheckLine({...this.toLine(deck,r.line),...(c.line.name?{name:c.line.name}:{})})}catch{}
     // Silnik skrócił rękę do użytych kart: wpis trzyma skróconą linię, a rękę z pliku w polu hand.
     const hand=Array.isArray(r.line?.source?.hand)&&r.line.source.hand.length>line.opening.length?r.line.source.hand:null
     const id=comboLineId(line),replaces=comboReplaces(c.replaces,id)
     accepted.push({id,line,source,at:now,...(replaces.length?{replaces}:{}),...(hand?{hand}:{}),
       ...(comboDescription(c.description)?{description:comboDescription(c.description)}:{}),
       validation:{ok:true,by:'inbox',how:r.how||'exact',ruleset:deck.format,engine,field:fieldOf(r.line),at:now}})
   })
   // delete: id linii tego źródła do usunięcia (nagrobki); przyjęta linia z tego samego pliku zdejmuje swój nagrobek.
   const tombs=Array.isArray(data.delete)?[...new Set(data.delete.filter(comboIdOk))].slice(0,COMBO_LIMITS.entries):[]
   if(accepted.length||tombs.length){
     try{
       await this.update(deck,source.kind,f=>{
         for(const id of tombs){
           const e=f.entries.find(x=>x.id===id)
           if(e)e.deleted=now;else f.entries.push({id,source,at:now,deleted:now})
         }
         for(const e of accepted){
           const at=f.entries.findIndex(x=>x.id===e.id)
           if(at>=0)f.entries[at]=e;else f.entries.push(e)
         }
       })
     }catch(e){return fail([...reasons,'zapis do magazynu nie powiódł się • '+e.message])}
   }
   if(reasons.length)return fail(reasons,{added:accepted.length})
   rmSync(file,{force:true})
   this.log('Combo • skrzynka • '+name+': przyjęto '+accepted.length+(tombs.length?', nagrobki '+tombs.length:'')+' (talia '+deck.key+(deck.name?' • '+deck.name:'')+')')
   return {name,added:accepted.length,failed:0,reasons:[],key:deck.key}
 }
 // Plik z odrzuconymi liniami: combos-inbox/failed/<nazwa> (bez nadpisywania) i obok <nazwa>.log z powodami.
 park(name,reasons){
   const dir=join(this.inboxDir,'failed')
   mkdirSync(dir,{recursive:true,mode:0o700})
   let target=join(dir,name)
   for(let n=2;existsSync(target);n++)target=join(dir,name.replace(/\.json$/,'')+'-'+n+'.json')
   renameSync(join(this.inboxDir,name),target)
   writeFileSync(target.replace(/\.json$/,'.log'),iso(this.clock.now())+'\n'+reasons.join('\n')+'\n',{mode:0o600})
 }
}
export {comboDeckKey}
