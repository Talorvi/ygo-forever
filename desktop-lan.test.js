import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir,networkInterfaces} from 'node:os'
import {createServer,request} from 'node:http'
import net from 'node:net'
import {spawn} from 'node:child_process'
import {LanAccess,privateIPv4,lanAddresses,PAIR_TTL,COOKIE} from './desktop-lan.js'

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
   assert.match(set,/^tcg_lan=[0-9a-f]{64}; HttpOnly; SameSite=Strict; Path=\//)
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
