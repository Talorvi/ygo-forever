import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,writeFileSync,existsSync,mkdirSync,symlinkSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {createServer,request} from 'node:http'
import {spawn} from 'node:child_process'
import {comboDeckKey,comboLineId} from './combo-store.js'
import {ComboStore} from './desktop-combos.js'
import {builtinList} from './desktop-builtin.js'

const free=()=>new Promise(r=>{const s=createServer().listen(0,'127.0.0.1',()=>{const {port}=s.address();s.close(()=>r(port))})})
function get(port,path,{host,method='GET',headers={},body}={}){
 return new Promise((resolve,reject)=>{
   const req=request({host:'127.0.0.1',port,path,method,headers:{Host:host,...headers}},res=>{
     let text='';res.setEncoding('utf8');res.on('data',c=>text+=c);res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,text}))
   })
   req.on('error',reject);req.end(body)
 })
}
const memento=JSON.parse(readFileSync('memento-combos.json','utf8'))
const mDeck={main:memento.deck.main,extra:memento.deck.extra}

test('API combo: zapis, lista i oznaczenie usunięcia z tokenem; bez tokenu 403, telefon bez sesji 401; skrzynka przed listą',async()=>{
 const port=await free(),home=mkdtempSync(join(tmpdir(),'tcg-combo-api-')),lanHost='192.168.77.7'
 const child=spawn(process.execPath,['desktop.js','--no-window','--lan'],{stdio:['ignore','pipe','inherit'],
   env:{...process.env,TCG_LAN:'',TCG_PORT:String(port),TCG_HOME:home,TCG_TEST_LAN_ADDRESS:lanHost}})
 let log=''
 child.stdout.setEncoding('utf8')
 await new Promise((resolve,reject)=>{
   child.stdout.on('data',d=>{log+=d;if(log.includes('?pair='))resolve()})
   child.on('exit',()=>reject(Error('desktop.js zakończył się • '+log)))
 })
 try{
   const local='127.0.0.1:'+port,page=await get(port,'/',{host:local})
   const token=/tcgToken="([0-9a-f]+)"/.exec(page.text)[1]
   const api=(body,{host=local,headers={}}={})=>get(port,'/api',{host,method:'POST',body:JSON.stringify(body),
     headers:{Origin:'http://'+host,'Content-Type':'application/json',...headers}})
   const ok=async body=>{const r=await api(body,{headers:{'X-TCG':token}});assert.equal(r.status,200,r.text);return JSON.parse(r.text)}
   const key=comboDeckKey(mDeck),line=memento.lines[9],id=comboLineId(line)
   assert.ok(existsSync(join(home,'combos-inbox')))
   assert.deepEqual(await ok({action:'combos-list',key}),{key,deck:null,entries:[],deleted:[],retired:[],variants:[],broken:[],inbox:0})
   // Bez tokenu: 403 jak reszta API; urządzenie z sieci bez sesji: 401.
   assert.equal((await api({action:'combos-list',key})).status,403)
   assert.equal((await api({action:'builtin-list'})).status,403)
   assert.deepEqual(await ok({action:'builtin-list'}),{decks:[],warnings:[]})
   assert.equal((await api({action:'combos-save',deck:{deck:mDeck},line},{headers:{'X-TCG':'0'.repeat(32)}})).status,403)
   for(const action of ['combos-list','combos-save','combos-delete'])
     assert.equal((await api({action,key,deck:{deck:mDeck},line,id},{host:lanHost+':'+port,headers:{'X-TCG':token}})).status,401,action)
   // Klucz z poza magazynu: 400.
   for(const bad of ['../../etc','tcg-../x'])assert.equal((await api({action:'combos-list',key:bad},{headers:{'X-TCG':token}})).status,400)
   assert.deepEqual(await ok({action:'combos-save',deck:{title:'Memento',deck:mDeck},line}),{key,id})
   const file=JSON.parse(readFileSync(join(home,'combos',key,'app.json'),'utf8'))
   assert.deepEqual([file.source,file.entries[0].source,file.entries[0].validation.ok,typeof file.entries[0].validation.engine.build],['app',{kind:'app'},true,'string'])
   let listed=await ok({action:'combos-list',key})
   assert.deepEqual(listed.entries.map(e=>[e.id,e.file]),[[id,'app']])
   const gone=await ok({action:'combos-delete',deck:{deck:mDeck},id})
   assert.equal(gone.id,id)
   listed=await ok({action:'combos-list',key})
   assert.deepEqual([listed.entries.length,listed.deleted],[0,[id]])
   // Plik w skrzynce: lista czeka na sprawdzenie w silniku i zwraca linię z MCP.
   writeFileSync(join(home,'combos-inbox','eksport.json'),JSON.stringify({...memento,source:'chatgpt',lines:[memento.lines[0]]}))
   listed=await ok({action:'combos-list',key})
   assert.deepEqual([listed.inbox,listed.entries.map(e=>[e.id,e.file,e.validation.ok])],[0,[[comboLineId(memento.lines[0]),'chatgpt',true]]])
   assert.match(log,/Combo • skrzynka • eksport\.json: przyjęto 1/)
   // Sparowany telefon: ta sama lista przez API z sesją (ciasteczko) i jego własnym Origin.
   const code=/\?pair=([a-z2-9]{8})/.exec(log)[1],lan=lanHost+':'+port
   const paired=await get(port,'/?pair='+code,{host:lan})
   const cookie=paired.headers['set-cookie'][0].split(';')[0]
   const builtinsPhone=await api({action:'builtin-list'},{host:lan,headers:{'X-TCG':token,Cookie:cookie}})
   assert.equal(builtinsPhone.status,200)
   const phone=await api({action:'combos-list',key},{host:lan,headers:{'X-TCG':token,Cookie:cookie}})
   assert.equal(phone.status,200)
   assert.deepEqual(JSON.parse(phone.text).entries.map(e=>e.file),['chatgpt'])
 }finally{
   await new Promise(r=>{child.removeAllListeners('exit');child.on('exit',r);child.kill('SIGINT')})
 }
})


test('Pakiet desktop zawiera każdy moduł importowany przez aplikację',()=>{
 const pack=readFileSync('desktop-pack.py','utf8'),listed=new Set(pack.slice(pack.indexOf('files="""')+9,pack.indexOf('""".split()')).split(/\s+/))
 const seen=new Set(),queue=['desktop.js','desktop-thread.js','desktop-combo-check.js']
 while(queue.length){
   const file=queue.pop()
   if(seen.has(file))continue
   seen.add(file)
   if(file==='studio.bundle.mjs')continue
   for(const m of readFileSync(file,'utf8').matchAll(/(?:from\s*|import\s*\(?\s*)['"]\.\/([^'"]+)['"]/g))queue.push(m[1])
 }
 assert.ok(seen.has('desktop-builtin.js')&&seen.has('evaluate.js'))
 assert.deepEqual([...seen].filter(f=>!listed.has(f)),[])
})

test('Talie MCP: walidacja plików i liczba widocznych linii magazynu',async()=>{
 const home=mkdtempSync(join(tmpdir(),'tcg-builtin-')),dir=join(home,'builtin-decks')
 const store=new ComboStore({dir:home,clock:{now:()=>0}})
 assert.deepEqual(builtinList(home,store),{decks:[],warnings:[]})
 mkdirSync(dir)
 assert.deepEqual(builtinList(home,store),{decks:[],warnings:[]})
 const list=['#main',...mDeck.main,'#extra',...mDeck.extra,'!side',''].join('\n')
 const write=(file,row)=>writeFileSync(join(dir,file),JSON.stringify(row))
 write('mcp-one.json',{id:'mcp-one',name:'Jeden',list,updated:0})
 write('mcp-two.json',{id:'mcp-two',name:'Dwa',list,updated:'2020-01-01T00:00:00.000Z'})
 write('mcp-wrong.json',{id:'mcp-other',name:'Zły',list,updated:0})
 writeFileSync(join(dir,'mcp-bad.json'),'{')
 writeFileSync(join(dir,'mcp-large.json'),'x'.repeat(128*1024+1))
 symlinkSync(join(dir,'mcp-one.json'),join(dir,'mcp-link.json'))
 await store.save({deck:{deck:mDeck},line:memento.lines[0]})
 let result=builtinList(home,store)
 assert.deepEqual(result.decks.map(x=>[x.id,x.lines,x.key]),[['mcp-one',1,comboDeckKey(mDeck)],['mcp-two',1,comboDeckKey(mDeck)]])
 assert.deepEqual(result.warnings.map(x=>x.file),['mcp-bad.json','mcp-large.json','mcp-link.json','mcp-wrong.json'])
 await store.remove({deck:{deck:mDeck},id:comboLineId(memento.lines[0])})
 result=builtinList(home,store)
 assert.deepEqual(result.decks.map(x=>x.lines),[0,0])
 assert.throws(()=>builtinList(join(dir,'mcp-one.json'),store),/ENOTDIR/)
})
