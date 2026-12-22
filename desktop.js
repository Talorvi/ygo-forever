import http from 'node:http'
import {randomBytes,createHash} from 'node:crypto'
import {existsSync,mkdirSync,readFileSync,createReadStream} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {dirname,join} from 'node:path'
import {homedir} from 'node:os'
import {spawn} from 'node:child_process'
process.chdir(dirname(fileURLToPath(import.meta.url)))
const {Queue}=await import('./desktop-queue.js')
const {machine}=await import('./desktop-plan.js')
const {ImageStore,imageSource}=await import('./desktop-images.js')
const {reporter}=await import('./desktop-progress.js')
const {card,ids}=await import('./cards.js')
const {TranslateService}=await import('./desktop-translate.js')
const {LanAccess,pairPage,pairedPage,SESSIONS_FILE}=await import('./desktop-lan.js')
const {deckProfile}=await import('./deck-profile.js')
const {ComboStore}=await import('./desktop-combos.js')
const {builtinList}=await import('./desktop-builtin.js')
const {listFile}=await import('./manual-data.js')
const {format:cardList}=await import('./cards.js')
const token=randomBytes(32).toString('hex')
const data=process.env.TCG_HOME||join(process.env.LOCALAPPDATA||process.env.XDG_DATA_HOME||join(homedir(),'.local','share'),'TCG-Explorer')
const port=Number(process.env.TCG_PORT||43651)
const host='127.0.0.1:'+port,origin='http://'+host
const html=readFileSync('studio.html','utf8')
// Ten sam katalog co proces synchronizacji Windows i MCP w WSL. TCG_HOME ma pierwszeństwo.
function profileHome(){
 const settings=join(data,'TranslationSync','settings.json')
 if(process.platform!=='win32'||process.env.TCG_HOME||!existsSync(settings))return data
 const {folder}=JSON.parse(readFileSync(settings,'utf8'))
 if(typeof folder!=='string'||!folder.endsWith('\\TCG-Explorer\\translations')||!existsSync(folder))throw Error('Katalog synchronizacji MCP jest niedostępny. Sprawdź WSL.')
 return dirname(folder)
}
let profileKeys
async function presetKeys(id){
 if(!profileKeys){
  const packed=html.match(/<script[^>]*id="presets"[^>]*>([^<]+)</)
  const {gunzipSync}=await import('node:zlib')
  const packs=JSON.parse(gunzipSync(Buffer.from(packed[1],'base64')))
  profileKeys=new Map(Object.entries(packs).map(([k,p])=>[k,new Set([...p.lines.own,...p.lines.lines].map(l=>l.key))]))
 }
 if(!profileKeys.has(id))throw Error('Nieznana talia')
 return profileKeys.get(id)
}
const page=html.replace('/*DESKTOP*/','window.tcgToken="'+token+'";window.tcgLocal=true;')
const remotePage=html.replace('/*DESKTOP*/','window.tcgToken="'+token+'";')
const noWindow=process.argv.includes('--no-window')
// Sieć lokalna: domyślnie wyłączona. TCG_TEST_LAN_ADDRESS (tylko adres prywatny) dodaje adres do prób bez prawdziwej sieci.
const lan=new LanAccess({port,enabled:process.argv.includes('--lan')||process.env.TCG_LAN==='1',extra:[process.env.TCG_TEST_LAN_ADDRESS].filter(Boolean),file:join(data,SESSIONS_FILE)})
const lanLog=()=>{
 const info=lan.info()
 console.log(info.url?'Dostęp z telefonu (sieć lokalna, bez HTTPS) • '+info.pair+'\nKod jednorazowy, ważny 30 min. Nowy kod • panel „Dostęp z telefonu” w zakładce Kolejka.':'Dostęp z telefonu • brak adresu w sieci prywatnej')
}
let queue,report
// Obrazki kart: tylko z dysku użytkownika. Pobieranie startuje wyłącznie z akcji images-start i images-all.
// Zapowiedzi (kody 9-cyfrowe) też mają obrazki w źródle; gdy brak, próbujemy jeszcze oficjalnego kodu karty.
// TCG_TEST_IMAGE_BASE (tylko adres 127.0.0.1) i TCG_TEST_IMAGE_LIMIT służą wyłącznie do prób z atrapą serwera obrazków.
const testBase=/^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.TCG_TEST_IMAGE_BASE||'')?process.env.TCG_TEST_IMAGE_BASE:null
const testLimit=Number(process.env.TCG_TEST_IMAGE_LIMIT)||0
const images=new ImageStore(join(data,'images'),{known:id=>!!card(id),alias:id=>card(id)?.alias||card(id)?.upcoming?.code||0,
 all:()=>testLimit?ids().sort((a,b)=>a-b).slice(0,testLimit):ids(),...(testBase?{base:testBase}:{})})
// Tłumaczenie talii przez lokalną Ollamę: w tle tego procesu, jedna karta naraz; ustawienia w translate.json w folderze danych.
const translations=new TranslateService({dir:data,card})
// Magazyn combo (combos/ i combos-inbox/ w folderze danych): wspólny dla strony, telefonu (--lan) i MCP z ygo-ai.
// Opis silnika w wyniku walidacji: skrót pakietu silnika strony, commit repozytorium (gdy jest) i lista kart.
let engineInfo=null
const comboEngine=()=>engineInfo??={build:(()=>{try{return createHash('sha256').update(readFileSync('studio.bundle.mjs')).digest('hex').slice(0,16)}catch{return null}})(),
 commit:(()=>{try{const head=readFileSync('.git/HEAD','utf8').trim(),ref=/^ref: (.+)$/.exec(head)?.[1];return (ref?readFileSync(join('.git',ref),'utf8'):head).trim().slice(0,12)||null}catch{return null}})(),list:cardList}
const combos=new ComboStore({dir:data,engine:comboEngine,toLine:(deck,line)=>listFile(deck,'',[line]).lines[0],log:text=>console.log(text)})
let comboTimer
function openApp(){
 if(noWindow)return
 let cmd,args=['--app='+origin]
 if(process.platform==='win32'){
   const roots=[process.env['ProgramFiles(x86)'],process.env.ProgramFiles,process.env.LOCALAPPDATA].filter(Boolean)
   cmd=roots.flatMap(root=>['Microsoft/Edge/Application/msedge.exe','Google/Chrome/Application/chrome.exe'].map(f=>join(root,f))).find(existsSync)
   if(!cmd){cmd=join(process.env.SystemRoot,'explorer.exe');args=[origin]}
 }else{
   cmd=['/usr/bin/google-chrome','/usr/bin/chromium','/usr/bin/chromium-browser','/snap/bin/chromium'].find(existsSync)
   if(!cmd){cmd='xdg-open';args=[origin]}
 }
 const app=spawn(cmd,args,{detached:true,stdio:'ignore'})
 app.on('error',()=>console.log('Otwórz ręcznie '+origin))
 app.unref()
}
// Ikona karty przeglądarki: logo z nagłówka strony, wbudowane SVG (bez plików i sieci); to samo logo ma strona w <link rel="icon">.
const ICON='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 42 42"><rect width="42" height="42" rx="9" fill="#0e151d"/><path d="M21 2 38 12 38 30 21 40 4 30 4 12Z M4 12 21 22 38 12 M21 22V40 M12 7 30 17 30 27 21 32 M12 17V26L21 31" fill="none" stroke="#82e8cd" stroke-width="2.4" stroke-linejoin="round"/></svg>'
const server=http.createServer(async(req,res)=>{
 const send=(code,obj)=>{
   res.writeHead(code,{'Content-Type':'application/json; charset=utf-8'})
   res.end(JSON.stringify(obj))
 }
 res.setHeader('Cache-Control','no-store')
 res.setHeader('X-Content-Type-Options','nosniff')
 res.setHeader('Referrer-Policy','no-referrer')
 res.setHeader('Cross-Origin-Resource-Policy','same-origin')
 res.setHeader('Content-Security-Policy',"frame-ancestors 'none'; base-uri 'none'; object-src 'none'; connect-src 'self' blob: data:; img-src 'self' blob: data:; worker-src 'self' blob:")
 const where=lan.classify(req.headers.host,req.socket.remoteAddress)
 if(!where)return send(403,{error:'Host'})
 const html=(code,body,head={})=>{res.writeHead(code,{'Content-Type':'text/html; charset=utf-8',...head});res.end(body)}
 if(req.method==='GET'&&req.url==='/favicon.ico'){
   res.writeHead(200,{'Content-Type':'image/svg+xml','Cache-Control':'private, max-age=86400'})
   return res.end(ICON)
 }
 // Urządzenie z sieci bez sesji: tylko strona parowania, bez danych i bez API.
 if(where==='lan'){
   const url=new URL(req.url,'http://x')
   if(req.method==='GET'&&url.pathname==='/'&&url.searchParams.has('pair')){
     const id=lan.redeem(url.searchParams.get('pair'),{ua:req.headers['user-agent'],ip:req.socket.remoteAddress})
     if(!id)return html(403,pairPage(lan.state()==='active'?'Nieprawidłowy kod.':'Kod wygasł lub został już użyty. Wygeneruj nowy w panelu „Dostęp z telefonu” na komputerze.'))
     console.log('Dostęp z telefonu • sparowano urządzenie '+req.socket.remoteAddress+' na 24 h')
     return html(200,pairedPage(),{'Set-Cookie':lan.cookie(id)})
   }
   if(!lan.session(req.headers.cookie)){
     if(req.method==='GET'&&url.pathname==='/')return html(200,pairPage())
     return send(401,{error:'Urządzenie niesparowane'})
   }
 }
 if(req.method==='GET'&&req.url==='/status')return send(200,{app:'TCG-Explorer-1'})
 if(req.method==='GET'&&req.url==='/'&&queue)return html(200,where==='local'?page:remotePage)
 const art=req.method==='GET'&&queue&&/^\/img\/(small|full|cropped)\/(\d{1,9})\.jpg$/.exec(req.url.split('?')[0])
 if(art){
   const file=images.file(art[1],Number(art[2]))
   if(!file)return send(404,{error:'Brak obrazka'})
   res.writeHead(200,{'Content-Type':'image/jpeg','Cache-Control':'private, max-age=86400'})
   return createReadStream(file).pipe(res)
 }
 if(!queue||req.method!=='POST'||req.url!=='/api'||req.headers.origin!==(where==='local'?origin:'http://'+req.headers.host)||
    req.headers['x-tcg']!==token||req.headers['content-type']!=='application/json')return send(403,{error:'Brak dostępu'})
 try{
   let body=''
   req.setEncoding('utf8')
   for await(const part of req){
     body+=part
     if(body.length>480000)return send(413,{error:'Zbyt duże żądanie'})
   }
   const input=JSON.parse(body)
   if(body.length>80000&&input.action!=='profile-save')return send(413,{error:'Zbyt duże żądanie'})
   // Zarządzanie parowaniem i zamknięcie procesu tylko z okna na tym komputerze.
   if(where!=='local'&&['profile-save','quit','lan','lan-renew','lan-revoke'].includes(input.action))return send(403,{error:'Tylko na komputerze z aplikacją'})
   switch(input.action){
     case 'list':return send(200,{jobs:queue.list(),machine:machine(),data})
     case 'add':return send(200,{id:queue.add(input)})
     case 'result':return send(200,queue.result(input.id))
     case 'pause':case 'resume':case 'remove':
       queue.action(input.id,input.action)
       return send(200,{ok:true})
     case 'images':return send(200,{status:images.status(),have:images.list(),dir:images.dir,source:imageSource})
     case 'images-start':return send(200,{status:images.start(input.ids,{full:input.full===true,cropped:input.cropped===true,retry:input.retry===true})})
     case 'images-cancel':images.cancel();return send(200,{status:images.status()})
     case 'images-status':return send(200,{status:images.status(),bulk:images.bulk(),source:imageSource,dir:images.dir})
     case 'images-plan':return send(200,{plan:await images.plan({full:input.full===true,cropped:input.cropped===true,retry:input.retry===true}),status:images.status(),bulk:images.bulk(),source:imageSource,dir:images.dir})
     case 'images-all':return send(200,{status:images.startAll({full:input.full===true,cropped:input.cropped===true,retry:input.retry===true})})
     case 'translate-connect':return send(200,await translations.connect())
     case 'translate-settings':return send(200,{settings:input.save?translations.saveSettings(input.save):translations.settings()})
     case 'translate-plan':return send(200,translations.plan({codes:input.codes,lang:input.lang,model:input.model||null,names:input.names===true,again:input.again===true}))
     case 'translate-start':return send(200,{status:await translations.start(input.resume===true?{resume:true}:{codes:input.codes,lang:input.lang,model:input.model||null,names:input.names===true,again:input.again===true,title:input.title})})
     case 'translate-status':return send(200,{status:translations.status()})
     case 'translate-cancel':translations.cancel();return send(200,{status:translations.status()})
     case 'translate-get':return send(200,translations.get({codes:input.codes,lang:input.lang}))
     // Combo: lista dla klucza talii (najpierw skrzynka, najwyżej 20 s), zapis linii z aplikacji, oznaczenie usunięcia.
     case 'builtin-list':return send(200,builtinList(profileHome(),combos))
     case 'profile-get':
     case 'profile-save': {
       const id=input.id
       if(typeof id!=='string'||!/^[a-z0-9-]{1,64}$/.test(id))return send(400,{error:'Talia'})
       if(input.action==='profile-get')return send(200,deckProfile(profileHome(),id))
       return send(200,deckProfile(profileHome(),id,input.profile,await presetKeys(id)))
     }
     case 'combos-list':
       if(combos.pending())await Promise.race([combos.inbox(),new Promise(r=>setTimeout(r,20000).unref())])
       return send(200,{...combos.list(input.key,input.deck),inbox:combos.pending()})
     case 'combos-save':return send(200,await combos.save({deck:input.deck,line:input.line,description:input.description}))
     case 'combos-delete':return send(200,await combos.remove({deck:input.deck,id:input.id}))
     case 'lan':return send(200,lan.info())
     case 'lan-renew':
       if(lan.enabled){lan.renew();lanLog()}
       return send(200,lan.info())
     case 'lan-revoke':lan.revoke(typeof input.id==='string'?input.id:null);return send(200,lan.info())
     case 'quit':
       send(200,{ok:true});shutdown();return
     default:return send(400,{error:'Nieznana operacja'})
   }
 }catch(e){send(400,{error:e.message})}
})
function shutdown(){
 if(!queue)return
 images.cancel()
 translations.cancel()
 clearInterval(comboTimer)
 report?.stop()
 queue.close();queue=null
 server.close()
}
server.on('error',async e=>{
 if(e.code==='EADDRINUSE'&&!noWindow){
   try{
     const status=await fetch(origin+'/status',{redirect:'error',signal:AbortSignal.timeout(2000)}).then(r=>r.json())
     if(status.app==='TCG-Explorer-1'){openApp();return}
   }catch{}
 }
 console.error('Nie można uruchomić aplikacji na '+origin+' • '+e.message);process.exitCode=1
})
server.listen(port,lan.enabled?'0.0.0.0':'127.0.0.1',()=>{
 mkdirSync(data,{recursive:true,mode:0o700})
 queue=new Queue(join(data,'jobs-v1.sqlite'))
 console.log('Duel Atelier 1.7.0 • '+origin+'\nBaza • '+data+'\nZamknij okno przeglądarki, aby kontynuować obliczenia w tle.\nZatrzymanie procesu • Ctrl+C')
 if(lan.enabled)lanLog()
 // Skrzynka combo: przy starcie i co 20 s (pliki z tcgCombos export w ygo-ai).
 mkdirSync(join(data,'combos-inbox'),{recursive:true,mode:0o700})
 combos.inbox()
 comboTimer=setInterval(()=>combos.inbox(),20000)
 comboTimer.unref()
 // Gdy log idzie do pliku, linia postępu pojawia się co TCG_PROGRESS_SECONDS (domyślnie 30).
 report=reporter(queue,process.stdout,{every:Math.max(1,Number(process.env.TCG_PROGRESS_SECONDS)||30)*1000})
 openApp()
})
process.on('SIGINT',shutdown);process.on('SIGTERM',shutdown)
