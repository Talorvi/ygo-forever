import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,writeFileSync,statSync,existsSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir,networkInterfaces} from 'node:os'
import {createServer,request} from 'node:http'
import net from 'node:net'
import {spawn} from 'node:child_process'
import {LanAccess,privateIPv4,lanAddresses,deviceName,tokenHash,PAIR_TTL,SESSION_TTL,SESSIONS_FILE,COOKIE} from './desktop-lan.js'

test('Adresy prywatne RFC 1918 i kolejność adresów komputera',()=>{
 for(const ip of ['10.0.0.1','172.16.0.1','172.31.255.255','192.168.31.236','::ffff:192.168.1.2'])assert.ok(privateIPv4(ip),ip)
 for(const ip of ['8.8.8.8','172.15.0.1','172.32.0.1','127.0.0.1','169.254.1.1','192.169.0.1','100.64.0.1','evil.example','::1','300.1.1.1'])assert.ok(!privateIPv4(ip),ip)
 const list={lo:[{family:'IPv4',address:'127.0.0.1',internal:true}],zt:[{family:'IPv4',address:'10.242.1.2',internal:false}],
   eth:[{family:'IPv4',address:'192.168.31.236',internal:false},{family:'IPv6',address:'fe80::1',internal:false}],pub:[{family:'IPv4',address:'25.1.1.1',internal:false}]}
 assert.deepEqual(lanAddresses(list),['192.168.31.236','10.242.1.2'])
})

test('Bez trybu sieci lokalnej: tylko 127.0.0.1 z pętli zwrotnej, obce Host odrzucone',()=>{
 const lan=new LanAccess({port:43651,addresses:()=>['192.168.31.236']})
 assert.equal(lan.classify('127.0.0.1:43651','127.0.0.1'),'local')
 assert.equal(lan.classify('localhost:43651','127.0.0.1'),null)
 assert.equal(lan.classify('192.168.31.236:43651','192.168.31.50'),null)
 assert.equal(lan.classify('192.168.31.236:43651','127.0.0.1'),null)
 assert.deepEqual(lan.info(),{enabled:false})
})

test('Tryb sieci lokalnej: Host tylko z prywatnych adresów komputera, ochrona przed DNS rebinding',()=>{
 const lan=new LanAccess({port:43651,enabled:true,addresses:()=>['192.168.31.236']})
 assert.equal(lan.classify('127.0.0.1:43651','127.0.0.1'),'local')
 assert.equal(lan.classify('127.0.0.1:43651','::ffff:127.0.0.1'),'local')
 assert.equal(lan.classify('192.168.31.236:43651','192.168.31.50'),'lan')
 assert.equal(lan.classify('192.168.31.236:43651','::ffff:192.168.31.50'),'lan')
 // Urządzenie z sieci podające Host 127.0.0.1 nie jest oknem lokalnym.
 assert.equal(lan.classify('127.0.0.1:43651','192.168.31.50'),null)
 for(const host of ['evil.example:43651','rebind.evil.example','localhost:43651','8.8.8.8:43651','192.168.31.99:43651','192.168.31.236:80','192.168.31.236',undefined])
   assert.equal(lan.classify(host,'192.168.31.50'),null,String(host))
 // Połączenie spoza sieci prywatnej odrzucone także z poprawnym Host.
 assert.equal(lan.classify('192.168.31.236:43651','203.0.113.9'),null)
 assert.equal(new LanAccess({port:1,enabled:true,addresses:()=>[],extra:['8.8.8.8','10.1.2.3']}).hosts().join(),'10.1.2.3')
})

test('Kod parowania: jednorazowy, ważny ograniczony czas, blokada po błędnych próbach, odnawialny',()=>{
 let now=1000
 const lan=new LanAccess({port:43651,enabled:true,now:()=>now,addresses:()=>['192.168.31.236']})
 const info=lan.info()
 assert.match(info.code,/^[a-z2-9]{8}$/)
 assert.equal(info.pair,'http://192.168.31.236:43651/?pair='+info.code)
 assert.equal(info.until,1000+PAIR_TTL)
 assert.equal(lan.redeem('zzzzzzzz'),null)
 assert.equal(lan.redeem(''),null)
 const id=lan.redeem(info.code.toUpperCase())
 assert.match(id,/^[0-9a-f]{64}$/)
 assert.ok(lan.session(COOKIE+'='+id))
 assert.ok(lan.session('a=b; '+COOKIE+'='+id+'; c=d'))
 assert.ok(!lan.session(COOKIE+'=x'+id.slice(1)))
 assert.ok(!lan.session(undefined))
 assert.match(lan.cookie(id),/HttpOnly; SameSite=Strict; Path=\//)
 // Zużyty kod.
 assert.equal(lan.state(),'used')
 assert.equal(lan.redeem(info.code),null)
 // Przeterminowany kod.
 const code=lan.renew()
 assert.notEqual(code,info.code)
 now+=PAIR_TTL
 assert.equal(lan.state(),'expired')
 assert.equal(lan.redeem(code),null)
 // Blokada po 10 błędnych próbach, nawet dla poprawnego kodu.
 const next=lan.renew()
 for(let i=0;i<10;i++)assert.equal(lan.redeem('aaaaaaaa'),null)
 assert.equal(lan.state(),'blocked')
 assert.equal(lan.redeem(next),null)
 assert.ok(lan.redeem(lan.renew()))
 assert.equal(lan.info().devices,2)
 lan.revoke()
 assert.ok(!lan.session(COOKIE+'='+id))
})

const free=()=>new Promise(r=>{const s=createServer().listen(0,'127.0.0.1',()=>{const {port}=s.address();s.close(()=>r(port))})})
function get(port,path,{host,method='GET',headers={},body}={}){
 return new Promise((resolve,reject)=>{
   const req=request({host:'127.0.0.1',port,path,method,headers:{Host:host,...headers}},res=>{
     let text='';res.setEncoding('utf8');res.on('data',c=>text+=c);res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,text}))
   })
   req.on('error',reject);req.end(body)
 })
}
async function start(args,env){
 const port=await free()
 const child=spawn(process.execPath,['desktop.js','--no-window',...args],{stdio:['ignore','pipe','inherit'],
   env:{...process.env,TCG_LAN:'',TCG_PORT:String(port),TCG_HOME:mkdtempSync(join(tmpdir(),'tcg-lan-')),...env}})
 let log=''
 child.stdout.setEncoding('utf8')
 await new Promise((resolve,reject)=>{
   child.stdout.on('data',d=>{log+=d;if(log.includes('Ctrl+C')&&(!args.includes('--lan')||log.includes('?pair=')))resolve()})
   child.on('exit',()=>reject(Error('desktop.js zakończył się • '+log)))
 })
 return {port,child,log:()=>log}
}
const stop=child=>new Promise(r=>{child.removeAllListeners('exit');child.on('exit',r);child.kill('SIGINT')})
const reach=(host,port)=>new Promise(r=>{const s=net.connect({host,port},()=>{s.destroy();r(true)});s.on('error',()=>r(false))})
const outside=()=>Object.values(networkInterfaces()).flat().find(i=>i.family==='IPv4'&&!i.internal)?.address

test('Proces bez --lan: nasłuch tylko na 127.0.0.1, obce Host odrzucone, panel wyłączony',async()=>{
 const {port,child,log}=await start([],{TCG_TEST_LAN_ADDRESS:'192.168.77.7'})
 try{
   assert.doesNotMatch(log(),/pair=/)
   const ip=outside()
   if(ip)assert.equal(await reach(ip,port),false,'port osiągalny z '+ip)
   const page=await get(port,'/',{host:'127.0.0.1:'+port})
   assert.equal(page.status,200)
   assert.match(page.text,/window\.tcgToken="[0-9a-f]+";window\.tcgLocal=true;/)
   for(const host of ['192.168.77.7:'+port,'localhost:'+port,'evil.example:'+port])assert.equal((await get(port,'/',{host})).status,403,host)
   const origin='http://127.0.0.1:'+port,token=/tcgToken="([0-9a-f]+)"/.exec(page.text)[1]
   const api=await get(port,'/api',{host:'127.0.0.1:'+port,method:'POST',headers:{Origin:origin,'X-TCG':token,'Content-Type':'application/json'},body:'{"action":"lan"}'})
   assert.deepEqual(JSON.parse(api.text),{enabled:false})
 }finally{await stop(child)}
})

test('Proces z --lan: parowanie kodem, ciasteczko sesji, API tylko po sparowaniu, lokalnie jak dotąd',async()=>{
 const lanHost='192.168.77.7'
 const {port,child,log}=await start(['--lan'],{TCG_TEST_LAN_ADDRESS:lanHost})
 try{
   const host=lanHost+':'+port,origin='http://'+host
   const ip=outside()
   if(ip)assert.equal(await reach(ip,port),true,'brak nasłuchu na '+ip)
   const code=/\?pair=([a-z2-9]{8})/.exec(log())[1]
   const local=await get(port,'/',{host:'127.0.0.1:'+port})
   assert.equal(local.status,200)
   const token=/tcgToken="([0-9a-f]+)"/.exec(local.text)[1]
   const json={'X-TCG':token,'Content-Type':'application/json'}
   const localApi=body=>get(port,'/api',{host:'127.0.0.1:'+port,method:'POST',headers:{...json,Origin:'http://127.0.0.1:'+port},body:JSON.stringify(body)})
   assert.equal((await localApi({action:'list'})).status,200)
   const info=JSON.parse((await localApi({action:'lan'})).text)
   assert.equal(info.state,'active');assert.equal(info.code,code);assert.ok(info.addresses.includes(lanHost))
   for(const h of ['localhost:'+port,'evil.example:'+port,'8.8.8.8:'+port])assert.equal((await get(port,'/',{host:h})).status,403,h)
   // Bez sesji: strona parowania bez danych, 401 na API, obrazki i status.
   const pair=await get(port,'/',{host})
   assert.equal(pair.status,200)
   assert.match(pair.text,/name="pair"/)
   assert.doesNotMatch(pair.text,/tcgToken|<script|jobs/)
   const remoteApi=(body,cookie)=>get(port,'/api',{host,method:'POST',headers:{...json,Origin:origin,...(cookie?{Cookie:cookie}:{})},body:JSON.stringify(body)})
   assert.equal((await remoteApi({action:'list'})).status,401)
   assert.equal((await get(port,'/img/small/1.jpg',{host})).status,401)
   assert.equal((await get(port,'/status',{host})).status,401)
   // Błędny kod.
   const wrong=await get(port,'/?pair=aaaaaaaa',{host})
   assert.equal(wrong.status,403);assert.equal(wrong.headers['set-cookie'],undefined)
   // Ważny kod: ciasteczko HttpOnly SameSite=Strict i przejście na adres bez kodu.
   const ok=await get(port,'/?pair='+code,{host})
   assert.equal(ok.status,200)
   const set=ok.headers['set-cookie'][0]
   assert.match(set,/^tcg_lan=[0-9a-f]{64}; HttpOnly; SameSite=Strict; Path=\/; Max-Age=86400$/)
   assert.match(ok.text,/http-equiv="refresh" content="0;url=\/"/)
   const cookie=set.split(';')[0]
   const app=await get(port,'/',{host,headers:{Cookie:cookie}})
   assert.match(app.text,/window\.tcgToken="[0-9a-f]+";/)
   assert.doesNotMatch(app.text,/tcgLocal=true/)
   assert.equal(JSON.parse((await remoteApi({action:'list'},cookie)).text).jobs.length,0)
   // Z telefonu bez zarządzania parowaniem i bez zamykania procesu; Origin musi pasować do Host.
   for(const action of ['quit','lan','lan-renew'])assert.equal((await remoteApi({action},cookie)).status,403,action)
   assert.equal((await get(port,'/api',{host,method:'POST',headers:{...json,Origin:'http://127.0.0.1:'+port,Cookie:cookie},body:'{"action":"list"}'})).status,403)
   // Zużyty kod odrzucony; lokalnie nowy kod działa.
   assert.equal((await get(port,'/?pair='+code,{host})).status,403)
   assert.equal(JSON.parse((await localApi({action:'lan'})).text).state,'used')
   const renewed=JSON.parse((await localApi({action:'lan-renew'})).text)
   assert.equal(renewed.state,'active');assert.notEqual(renewed.code,code)
   assert.equal((await get(port,'/?pair='+renewed.code,{host})).status,200)
   // Odłączenie urządzeń unieważnia sesje.
   assert.equal(JSON.parse((await localApi({action:'lan-revoke'})).text).devices,0)
   assert.equal((await remoteApi({action:'list'},cookie)).status,401)
 }finally{await stop(child)}
})

const PHONE='Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'
const IPHONE='Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1'

test('Opis urządzenia z User-Agent',()=>{
 assert.equal(deviceName(PHONE),'Android · Chrome')
 assert.equal(deviceName(IPHONE),'iPhone · Safari')
 assert.equal(deviceName('Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36'),'Android · Samsung Internet')
 assert.equal(deviceName('curl/8.5.0'),'curl/8.5.0')
 assert.equal(deviceName(''),'Nieznane urządzenie')
})

test('Sesja 24 h z zegarem wstrzykiwanym: plik ze skrótem, restart, wygaśnięcie bez przedłużania, odłączanie, bez --lan brak dostępu',()=>{
 let now=Date.UTC(2026,11,19,12)
 const file=join(mkdtempSync(join(tmpdir(),'tcg-lan-s-')),SESSIONS_FILE)
 const make=(enabled=true)=>new LanAccess({port:43651,enabled,now:()=>now,addresses:()=>['192.168.31.236'],file})
 assert.equal(SESSION_TTL,86400000)
 const first=make()
 assert.ok(!existsSync(file))
 const sid=first.redeem(first.info().code,{ua:PHONE,ip:'::ffff:192.168.31.50'})
 assert.equal(first.cookie(sid),COOKIE+'='+sid+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=86400')
 // W pliku tylko skrót tokenu, czas utworzenia i wygaśnięcia, opis urządzenia i IP.
 const text=readFileSync(file,'utf8')
 assert.ok(!text.includes(sid))
 const [saved]=JSON.parse(text).sessions
 assert.deepEqual(Object.keys(saved).sort(),['created','device','expires','hash','id','ip'])
 assert.equal(saved.hash,tokenHash(sid))
 assert.deepEqual([saved.created,saved.expires,saved.device,saved.ip],[now,now+SESSION_TTL,'Android · Chrome','192.168.31.50'])
 if(process.platform!=='win32')assert.equal(statSync(file).mode&0o777,0o600)
 // Restart: nowa instancja z tym samym plikiem przyjmuje sesję; aktywność nie przesuwa wygaśnięcia.
 now+=SESSION_TTL-1
 const second=make()
 assert.ok(second.session(COOKIE+'='+sid))
 assert.ok(second.session(COOKIE+'='+sid))
 assert.equal(second.info().paired[0].expires,saved.expires)
 assert.equal(JSON.parse(readFileSync(file,'utf8')).sessions[0].expires,saved.expires)
 // Bez trybu --lan sesja nie daje dostępu, a plik zostaje nietknięty.
 const off=make(false)
 assert.ok(!off.session(COOKIE+'='+sid))
 assert.deepEqual(off.info(),{enabled:false})
 assert.equal(readFileSync(file,'utf8'),text)
 // Po 24 h: odrzucona i usunięta z pliku.
 now+=1
 assert.ok(!second.session(COOKIE+'='+sid))
 assert.deepEqual(JSON.parse(readFileSync(file,'utf8')).sessions,[])
 // Wygasłe wpisy znikają też przy wczytaniu po restarcie.
 const third=make()
 const old=third.redeem(third.info().code,{ua:IPHONE,ip:'192.168.31.51'})
 now+=SESSION_TTL
 const fourth=make()
 assert.deepEqual(fourth.paired(),[])
 assert.deepEqual(JSON.parse(readFileSync(file,'utf8')).sessions,[])
 assert.ok(!fourth.session(COOKIE+'='+old))
 // Odłącz jedno urządzenie, potem wszystkie; obowiązuje także po restarcie.
 const a=fourth.redeem(fourth.info().code,{ua:PHONE,ip:'192.168.31.50'})
 now+=1000
 const b=fourth.redeem(fourth.renew(),{ua:IPHONE,ip:'192.168.31.51'})
 const list=fourth.info().paired
 assert.deepEqual(list.map(d=>d.device),['Android · Chrome','iPhone · Safari'])
 assert.ok(list.every(d=>/^[0-9a-f]{16}$/.test(d.id)&&!('hash' in d)))
 fourth.revoke(list[0].id)
 assert.ok(!fourth.session(COOKIE+'='+a))
 assert.ok(fourth.session(COOKIE+'='+b))
 const fifth=make()
 assert.ok(!fifth.session(COOKIE+'='+a))
 assert.ok(fifth.session(COOKIE+'='+b))
 fifth.revoke()
 assert.ok(!fifth.session(COOKIE+'='+b))
 assert.ok(!make().session(COOKIE+'='+b))
 // Uszkodzony plik nie zatrzymuje aplikacji.
 writeFileSync(file,'{nie json')
 assert.deepEqual(make().paired(),[])
})

test('Proces z --lan: sesja z ciasteczkiem 24 h przetrwa restart, bez --lan nie daje dostępu, „Odłącz” ją unieważnia',async()=>{
 const lanHost='192.168.77.7',home=mkdtempSync(join(tmpdir(),'tcg-lan-r-')),env={TCG_TEST_LAN_ADDRESS:lanHost,TCG_HOME:home}
 const file=join(home,SESSIONS_FILE)
 const local=async port=>{
   const key=/window\.tcgToken="([0-9a-f]+)"/.exec((await get(port,'/',{host:'127.0.0.1:'+port})).text)[1]
   return async body=>JSON.parse((await get(port,'/api',{host:'127.0.0.1:'+port,method:'POST',headers:{'X-TCG':key,'Content-Type':'application/json',Origin:'http://127.0.0.1:'+port},body:JSON.stringify(body)})).text)
 }
 let run=await start(['--lan'],env),cookie
 try{
   const code=/\?pair=([a-z2-9]{8})/.exec(run.log())[1]
   const ok=await get(run.port,'/?pair='+code,{host:lanHost+':'+run.port,headers:{'User-Agent':IPHONE}})
   const set=ok.headers['set-cookie'][0]
   assert.match(set,/; HttpOnly; SameSite=Strict; Path=\/; Max-Age=86400$/)
   cookie=set.split(';')[0]
 }finally{await stop(run.child)}
 const sid=cookie.split('=')[1],text=readFileSync(file,'utf8')
 assert.ok(!text.includes(sid))
 assert.equal(JSON.parse(text).sessions[0].hash,tokenHash(sid))
 // Restart bez --lan: brak dostępu z sieci, plik bez zmian.
 run=await start([],env)
 try{
   assert.equal((await get(run.port,'/',{host:lanHost+':'+run.port,headers:{Cookie:cookie}})).status,403)
   assert.deepEqual(await (await local(run.port))({action:'lan'}),{enabled:false})
 }finally{await stop(run.child)}
 assert.equal(readFileSync(file,'utf8'),text)
 // Restart z --lan: ta sama sesja działa bez kodu; „Odłącz” z panelu ją kończy.
 run=await start(['--lan'],env)
 try{
   const host=lanHost+':'+run.port
   const app=await get(run.port,'/',{host,headers:{Cookie:cookie}})
   assert.equal(app.status,200)
   assert.match(app.text,/window\.tcgToken="[0-9a-f]+";/)
   const api=await local(run.port)
   const info=await api({action:'lan'})
   assert.equal(info.devices,1)
   assert.equal(info.paired[0].device,'iPhone · Safari')
   assert.equal(info.paired[0].expires-info.paired[0].created,SESSION_TTL)
   assert.equal((await api({action:'lan-revoke',id:info.paired[0].id})).devices,0)
   const after=await get(run.port,'/',{host,headers:{Cookie:cookie}})
   assert.match(after.text,/name="pair"/)
   assert.doesNotMatch(after.text,/tcgToken/)
   assert.deepEqual(JSON.parse(readFileSync(file,'utf8')).sessions,[])
 }finally{await stop(run.child)}
})
