import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,writeFileSync,existsSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {spawn} from 'node:child_process'
import {setTimeout as delay} from 'node:timers/promises'
import {TranslateService,guessSecs,TRANSLATE_LIMIT} from './desktop-translate.js'
import {stripMarks} from './psct-tr.js'
import {TranslationCache,sourceHash} from './translate.js'
import {trBadge} from './translate-view.js'

// Tłumaczenie talii w procesie desktop: atrapa Ollamy jako wstrzyknięty fetch, sztuczny zegar (bez czasu ściennego).
const CARDS={
 1:{code:1,name:'Pot',text:'Draw 1 card.'},
 2:{code:2,name:'Jar',text:'Draw 2 cards.'},
 3:{code:3,name:'Urn',text:'Draw 3 cards.'},
 4:{code:4,name:'Vase',text:'Draw 4 cards.'}}
const PL={'Draw 1 card.':'Dobierz 1 kartę.','Draw 2 cards.':'Dobierz 2 karty.','Draw 3 cards.':'Dobierz 3 karty.','Draw 4 cards.':'Dobierz 4 karty.','Draw 5 cards.':'Dobierz karty.'}
const MODELS=[{name:'small:4b',size:3.4e9,details:{parameter_size:'4.2B'},capabilities:['completion','thinking']},
 {name:'big:27b',size:17e9,details:{parameter_size:'27.3B'},capabilities:['completion','thinking']},
 {name:'embed',size:1e8,details:{parameter_size:'0.3B'},capabilities:['embedding']}]
function clock(){
 let t=0
 return {now:()=>t,tick:ms=>{t+=ms},sleep:async ms=>{t+=ms},timeout:()=>new AbortController().signal}
}
// hold: zapytanie /api/chat czeka na zwolnienie (release) albo przerwanie sygnałem anulowania.
function ollama({down=false,hold=false,time,official=null}={}){
 const calls=[],waiting=[]
 const json=(o,status=200)=>({ok:status<300,status,json:async()=>o,text:async()=>JSON.stringify(o)})
 const fetch=async(url,opt={})=>{
   const u=new URL(url),body=opt.body?JSON.parse(opt.body):null
   calls.push({path:u.pathname,search:u.search,body})
   if(u.pathname==='/api/v7/cardinfo.php')return official?json(official(u)):json({error:'x'},400)
   if(down)throw Object.assign(new TypeError('fetch failed'),{cause:{code:'ECONNREFUSED'}})
   if(u.pathname==='/api/version')return json({version:'0.40.22'})
   if(u.pathname==='/api/tags')return json({models:MODELS})
   if(u.pathname==='/api/chat'){
     // przy ponowieniu ostatnia wiadomość to opis błędów, a tekst karty jest dwie wiadomości wcześniej
     const src=JSON.parse(body.messages.at(body.messages.at(-1).content.startsWith('{')?-1:-3).content)
     if(hold)await new Promise((ok,no)=>{
       waiting.push(ok)
       opt.signal?.addEventListener('abort',()=>no(opt.signal.reason),{once:true})
     })
     time?.tick(2000)
     // tekst ze znacznikami PSCT; karta z jedną częścią może wrócić bez znaczników
     const plain=stripMarks(src.text)
     return json({message:{role:'assistant',content:JSON.stringify({text:PL[plain]??plain})}})
   }
   return json({},404)
 }
 return {fetch,calls,chats:()=>calls.filter(c=>c.path==='/api/chat'),release:()=>waiting.shift()?.(),waiting}
}
const home=()=>mkdtempSync(join(tmpdir(),'tcg-tr-'))
const env={TCG_OLLAMA_URL:'http://ollama.test:11434'}
const noWsl=()=>{throw Error('not wsl')}
const make=(dir,o,c=clock())=>new TranslateService({dir,card:id=>CARDS[id]||null,fetch:o.fetch,clock:c,env,readFile:noWsl,translator:{officialBase:'http://official.test'}})
// Pętla zdarzeń bez zegara: kilka obrotów mikro- i makrozadań.
const settle=async(n=20)=>{for(let i=0;i<n;i++)await new Promise(ok=>setImmediate(ok))}
async function until(fn,n=500){for(let i=0;i<n;i++){if(fn())return;await settle(1)}throw Error('warunek niespełniony')}

test('Lista modeli i stan połączenia: modele tekstowe od największego, domyślnie najlepszy jakościowo, szacowany czas na kartę',async()=>{
 const dir=home(),o=ollama()
 const s=make(dir,o)
 const r=await s.connect()
 assert.equal(r.ok,true)
 assert.equal(r.version,'0.40.22')
 assert.equal(r.base,'http://ollama.test:11434')
 assert.deepEqual(r.models.map(m=>m.name),['big:27b','small:4b'])
 assert.equal(r.best,'big:27b')
 assert.equal(r.model,'big:27b')
 assert.deepEqual(r.models.map(m=>[m.best,m.secs,m.measured]),[[true,19.1,false],[false,2.9,false]])
 assert.equal(guessSecs({params:'27.3B'}),19.1)
 // zapisany model w translate.json ma pierwszeństwo, jeśli jest zainstalowany
 s.saveSettings({model:'small:4b',lang:'pl'})
 assert.equal((await s.connect()).model,'small:4b')
})

test('Brak Ollamy: czytelny komunikat z podpowiedzią (adres, OLLAMA_HOST=0.0.0.0 przy NAT); start po polsku odmawia, tekst oficjalny (de) działa bez modelu',async()=>{
 const dir=home(),o=ollama({down:true,official:u=>({data:u.searchParams.get('id').split(',').map(id=>({id:+id,name:'N'+id,desc:'Ziehe '+id+' Karte.'}))})})
 const s=make(dir,o)
 const r=await s.connect()
 assert.equal(r.ok,false)
 assert.match(r.error,/Nie znaleziono Ollamy/)
 assert.match(r.error,/http:\/\/ollama\.test:11434/)
 assert.match(r.hint,/Uruchom Ollamę/)
 assert.match(r.hint,/OLLAMA_HOST=0\.0\.0\.0/)
 await assert.rejects(s.start({codes:[1,2],lang:'pl',title:'T'}),/Nie znaleziono Ollamy[^]*OLLAMA_HOST=0\.0\.0\.0/)
 assert.equal(s.status().state,'idle')
 await s.start({codes:[1,2],lang:'de',title:'T'})
 await s.finished
 const st=s.status()
 assert.deepEqual([st.state,st.done,st.official,st.translated,st.model],['done',2,2,0,null])
 const got=s.get({codes:[1],lang:'de'})
 assert.equal(got.items[1].text,'Ziehe 1 Karte.')
 assert.equal(got.items[1].official,true)
})

test('Start, postęp i anulowanie: jedna karta naraz w tle, bieżąca karta w stanie, anulowanie zostawia gotowe karty w pamięci',async()=>{
 const dir=home(),c=clock(),o=ollama({hold:true,time:c})
 const s=make(dir,o,c)
 const plan=s.plan({codes:[1,2,3,3],lang:'pl',model:'big:27b'})
 assert.deepEqual([plan.total,plan.cached,plan.todo],[3,0,3])
 const first=await s.start({codes:[1,2,3],lang:'pl',model:'big:27b',title:'Talia testowa'})
 assert.equal(first.state,'running')
 assert.ok(!('codes' in first))
 await assert.rejects(s.start({codes:[1],lang:'pl'}),/już trwa/)
 await until(()=>o.waiting.length===1)
 assert.equal(s.status().current,'Pot')
 assert.equal(s.status().done,0)
 o.release()
 await until(()=>s.status().done===1&&o.waiting.length===1)
 // jedna karta naraz: drugie zapytanie startuje dopiero po pierwszym
 assert.equal(o.chats().length,2)
 const mid=s.status()
 assert.deepEqual([mid.done,mid.total,mid.translated,mid.current,mid.title,mid.language,mid.model],[1,3,1,'Jar','Talia testowa','Polish','big:27b'])
 assert.equal(mid.elapsed,2000)
 s.cancel()
 await s.finished
 const end=s.status()
 assert.equal(end.state,'cancelled')
 assert.equal(end.done,1)
 assert.equal(end.resume.state,'cancelled')
 assert.equal(end.resume.total,3)
 // pomiar czasu modelu: 2 s/kartę (sztuczny zegar), zapisany na dysku
 assert.deepEqual(JSON.parse(readFileSync(join(dir,'translations','speed.json'),'utf8')),{'big:27b':{ms:2000,n:1}})
 assert.equal(s.get({codes:[1,2],lang:'pl'}).items[1].text,'Dobierz 1 kartę.')
 assert.equal(s.get({codes:[1,2],lang:'pl'}).items[2],undefined)
})

test('Wznowienie po restarcie procesu: przerwane zadanie czeka na „Wznów”, gotowe karty idą z pamięci podręcznej',async()=>{
 const dir=home(),c=clock(),o=ollama({hold:true,time:c})
 const s=make(dir,o,c)
 await s.start({codes:[1,2,3],lang:'pl',model:'big:27b',title:'Talia'})
 await until(()=>o.waiting.length===1)
 o.release()
 await until(()=>s.status().done===1)
 // twarde zamknięcie procesu: job.json zostaje w stanie „running”
 assert.equal(JSON.parse(readFileSync(join(dir,'translations','job.json'),'utf8')).state,'running')
 const o2=ollama({time:c}),again=make(dir,o2,c)
 const st=again.status()
 assert.equal(st.state,'idle')
 assert.equal(st.resume.state,'interrupted')
 assert.equal(st.resume.title,'Talia')
 // nic nie startuje samo
 await settle()
 assert.equal(o2.chats().length,0)
 assert.deepEqual(again.plan({codes:[1,2,3],lang:'pl',model:'big:27b'}).cached,1)
 // szacowany czas z pomiaru: 2 s/kartę × 2 karty
 assert.equal(again.plan({codes:[1,2,3],lang:'pl',model:'big:27b'}).estimate,4)
 await again.start({resume:true})
 await again.finished
 const done=again.status()
 assert.deepEqual([done.state,done.done,done.cached,done.translated],['done',3,1,2])
 assert.equal(o2.chats().length,2)
 assert.ok(!('resume' in done))
 assert.deepEqual(Object.keys(again.get({codes:[1,2,3],lang:'pl'}).items),['1','2','3'])
 await assert.rejects(again.start({resume:true}),/Brak przerwanego/)
 s.cancel();await s.finished
})

test('Odczyt tłumaczeń: tylko podane kody, z oznaczeniem modelu i flagą „do sprawdzenia”; limit liczby kart; nieznane kody pomijane',async()=>{
 const dir=home(),o=ollama()
 const s=make(dir,o)
 const bad={...CARDS,5:{code:5,name:'Bad',text:'Draw 5 cards.'}}
 s.card=id=>bad[id]||null
 await s.start({codes:[1,2,5],lang:'pl',title:'T'})
 await s.finished
 assert.equal(s.status().review,1)
 const r=s.get({codes:[1,5,999],lang:'pl'})
 assert.deepEqual(Object.keys(r.items).sort(),['1','5'])
 assert.equal(r.items[1].model,'big:27b')
 assert.equal(r.items[1].official,false)
 assert.equal(r.items[5].review,true)
 assert.ok(r.items[5].problems.length)
 // struktura PSCT tłumaczenia trafia do strony razem z tekstem
 assert.deepEqual(r.items[1].psct.segments.map(s=>[s.text,s.part,s.effect]),[['Dobierz 1 kartę.',null,0]])
 assert.equal(r.items[1].lang,'pl')
 assert.throws(()=>s.get({codes:Array.from({length:81},(_,i)=>i+1),lang:'pl'}),/limit/)
 assert.throws(()=>s.plan({codes:Array.from({length:TRANSLATE_LIMIT+1},(_,i)=>i+1),lang:'pl'}),/limit/)
 assert.throws(()=>s.plan({codes:[1,999],lang:'pl'}),/Nieznana karta • 999/)
 // innego języka nie ma w pamięci
 assert.deepEqual(s.get({codes:[1],lang:'cs'}).items,{})
})

test('Ustawienia w translate.json: adres Ollamy, domyślny język i model; złe wartości odrzucone, inne klucze pliku zostają',()=>{
 const dir=home(),s=make(dir,ollama())
 writeFileSync(join(dir,'translate.json'),JSON.stringify({extra:1}))
 assert.deepEqual(s.saveSettings({ollama:'0.0.0.0',lang:'polski',model:'big:27b'}),{ollama:'http://127.0.0.1:11434',lang:'polski',model:'big:27b'})
 assert.equal(JSON.parse(readFileSync(join(dir,'translate.json'),'utf8')).extra,1)
 assert.throws(()=>s.saveSettings({ollama:'http://[zły'}),/Nieprawidłowy adres/)
 assert.throws(()=>s.saveSettings({model:'a b'}),/Nieprawidłowa nazwa modelu/)
 assert.throws(()=>s.saveSettings({lang:'x"y'}),/Nieprawidłowa nazwa języka/)
 assert.equal(s.saveSettings({ollama:''}).ollama,'')
})

// Proces desktop: akcje API przez HTTP z tokenem, Ollama jako atrapa HTTP pod TCG_OLLAMA_URL.
test('API procesu desktop: translate-connect, plan, start, status, get i anulowanie; tłumaczenie nie blokuje kolejki',async()=>{
 const fakeOllama=createServer(async(req,res)=>{
   let body='';for await(const p of req)body+=p
   const send=o=>{res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(o))}
   if(req.url==='/api/version')return send({version:'0.40.22'})
   if(req.url==='/api/tags')return send({models:MODELS})
   if(req.url==='/api/chat'){
     const src=JSON.parse(JSON.parse(body).messages.at(-1).content)
     return send({message:{role:'assistant',content:JSON.stringify({text:'PL • '+stripMarks(src.text)})}})
   }
   res.writeHead(404);res.end('{}')
 }).listen(0,'127.0.0.1')
 await once(fakeOllama,'listening')
 const probe=createServer().listen(0,'127.0.0.1')
 await once(probe,'listening')
 const port=probe.address().port
 probe.close();await once(probe,'close')
 const data=home()
 const child=spawn(process.execPath,['desktop.js','--no-window'],{stdio:['ignore','pipe','inherit'],
   env:{...process.env,TCG_PORT:String(port),TCG_HOME:data,TCG_OLLAMA_URL:'http://127.0.0.1:'+fakeOllama.address().port}})
 let log=''
 child.stdout.setEncoding('utf8').on('data',s=>log+=s)
 try{
   for(let i=0;i<400&&!log.includes('Ctrl+C');i++)await delay(25)
   const origin='http://127.0.0.1:'+port
   const html=await (await fetch(origin)).text()
   const pass=html.slice(html.indexOf('tcgToken="')+10).split('"')[0]
   assert.match(pass,/^[0-9a-f]{16,}$/)
   const api=async body=>(await fetch(origin+'/api',{method:'POST',body:JSON.stringify(body),
     headers:{'Content-Type':'application/json','X-TCG':pass,Origin:origin}})).json()
   // bez tokenu: odmowa
   assert.equal((await fetch(origin+'/api',{method:'POST',body:'{"action":"translate-get","codes":[1],"lang":"pl"}',headers:{'Content-Type':'application/json',Origin:origin}})).status,403)
   const conn=await api({action:'translate-connect'})
   assert.equal(conn.ok,true)
   assert.equal(conn.model,'big:27b')
   const codes=[46986414,89631139]
   const plan=await api({action:'translate-plan',codes,lang:'pl',model:'big:27b'})
   assert.deepEqual([plan.total,plan.todo,plan.secs],[2,2,19.1])
   const started=await api({action:'translate-start',codes,lang:'pl',model:'big:27b',title:'Próba'})
   assert.ok(['running','done'].includes(started.status.state))
   // kolejka solvera odpowiada w trakcie tłumaczenia
   assert.ok(Array.isArray((await api({action:'list'})).jobs))
   let st
   for(let i=0;i<400;i++){st=(await api({action:'translate-status'})).status;if(st.state!=='running')break;await delay(25)}
   assert.deepEqual([st.state,st.done,st.total],['done',2,2])
   const got=await api({action:'translate-get',codes:[46986414],lang:'pl'})
   assert.deepEqual(Object.keys(got.items),['46986414'])
   assert.match(got.items[46986414].text,/^PL • /)
   assert.equal((await api({action:'translate-cancel'})).status.state,'done')
   const saved=await api({action:'translate-settings',save:{lang:'pl',model:'big:27b'}})
   assert.deepEqual(saved.settings,{ollama:'',lang:'pl',model:'big:27b'})
   assert.ok(existsSync(join(data,'translate.json')))
   assert.match((await api({action:'translate-start',codes:[1],lang:'pl'})).error,/Nieznana karta/)
 }finally{child.kill('SIGINT');await once(child,'exit');fakeOllama.closeAllConnections();fakeOllama.close()}
})

test('Wpis z ygo-ai (model chatgpt, starsza wersja promptu): pokazywany z oznaczeniem, liczony jako przetłumaczony, „Przetłumacz ponownie” tłumaczy od nowa; inny tekst karty nie jest aktualny; tekst oficjalny ma pierwszeństwo',async()=>{
 const dir=home(),c=clock(),o=ollama({time:c}),s=make(dir,o,c)
 const cache=new TranslationCache(join(dir,'translations'))
 const put=(id,k,entry)=>cache.set('pl',id,k.repeat(64),entry)
 const res=(id,text,extra={})=>({code:id,name:CARDS[id].name,lang:'pl',language:'Polish',model:'chatgpt',parts:{text},kind:'effect',note:null,text,
   sources:{text:'model'},official:false,review:false,problems:[],attempts:1,prompt:'5137e612ce0ad38a',...extra})
 // zapis jak w ygo-ai (mcp/translate-cards.mjs): zwykły tekst, names:false, skrót bieżącego tekstu karty
 put(1,'a',{at:1,src:sourceHash(CARDS[1]),names:false,result:res(1,'Dobierz 1 kartę (chatgpt).')})
 // karta 2: wpis dla innego (starego) tekstu karty
 put(2,'b',{at:1,src:sourceHash({name:'Jar',text:'Draw 9 cards.'}),names:false,result:res(2,'Dobierz 9 kart.')})
 s.saveSettings({model:'big:27b'})
 const g=s.get({codes:[1,2],lang:'pl'})
 assert.deepEqual(Object.keys(g.items),['1'])
 assert.deepEqual([g.items[1].text,g.items[1].model,g.items[1].stale,g.items[1].psct],['Dobierz 1 kartę (chatgpt).','chatgpt',true,undefined])
 assert.equal(trBadge(g.items[1]),'tłumaczenie: chatgpt · starsza wersja promptu')
 const p=s.plan({codes:[1,2],lang:'pl',model:'big:27b'})
 assert.deepEqual([p.total,p.cached,p.todo,p.again],[2,1,1,false])
 await s.start({codes:[1,2],lang:'pl',model:'big:27b',title:'T'})
 await s.finished
 const st=s.status()
 assert.deepEqual([st.state,st.done,st.cached,st.translated],['done',2,1,1])
 // Ollama dostała tylko kartę 2
 assert.deepEqual(o.chats().map(x=>stripMarks(JSON.parse(x.body.messages.at(-1).content).text)),['Draw 2 cards.'])
 assert.equal(s.get({codes:[1],lang:'pl'}).items[1].model,'chatgpt')
 // „Przetłumacz ponownie”: wszystkie karty przez model, nowy wpis bieżącego promptu i wybranego modelu ma pierwszeństwo
 const p2=s.plan({codes:[1,2],lang:'pl',model:'big:27b',again:true})
 assert.deepEqual([p2.cached,p2.todo,p2.again],[0,2,true])
 await s.start({codes:[1,2],lang:'pl',model:'big:27b',title:'T',again:true})
 await s.finished
 assert.deepEqual([s.status().cached,s.status().translated],[0,2])
 assert.equal(o.chats().length,3)
 const g2=s.get({codes:[1],lang:'pl'}).items[1]
 assert.deepEqual([g2.text,g2.model,g2.stale],['Dobierz 1 kartę.','big:27b',undefined])
 assert.equal(trBadge(g2),'tłumaczenie maszynowe (big:27b)')
 // wpis z ygo-ai zostaje na dysku
 assert.equal(cache.find('pl',1).length,2)
 // tekst oficjalny przed każdym tłumaczeniem, także starszym wpisem
 put(1,'c',{at:0,src:sourceHash(CARDS[1]),names:false,result:res(1,'Oficjalny.',{model:null,official:true,sources:{text:'official'},prompt:'stary'})})
 const g3=s.get({codes:[1],lang:'pl'}).items[1]
 assert.deepEqual([g3.text,g3.official,g3.stale],['Oficjalny.',true,undefined])
 assert.equal(trBadge(g3),'tekst oficjalny')
})

test('Wznowienie „Przetłumacz ponownie”: karty gotowe przed przerwaniem idą z pamięci, wpis chatgpt dalej tłumaczony od nowa',async()=>{
 const dir=home(),c=clock(),o=ollama({hold:true,time:c}),s=make(dir,o,c)
 const cache=new TranslationCache(join(dir,'translations'))
 for(const id of [1,2])cache.set('pl',id,String(id).repeat(64),{at:1,src:sourceHash(CARDS[id]),names:false,
   result:{code:id,name:CARDS[id].name,lang:'pl',model:'chatgpt',parts:{text:'x'},text:'x',sources:{text:'model'},official:false,review:false,problems:[],prompt:'p'}})
 await s.start({codes:[1,2],lang:'pl',model:'big:27b',title:'T',again:true})
 await until(()=>o.waiting.length===1)
 o.release()
 await until(()=>s.status().done===1)
 s.cancel();await s.finished
 assert.equal(s.status().resume.again,true)
 const o2=ollama({time:c}),next=make(dir,o2,c)
 await next.start({resume:true})
 await next.finished
 assert.deepEqual([next.status().cached,next.status().translated],[1,1])
 assert.equal(o2.chats().length,1)
 assert.equal(next.get({codes:[2],lang:'pl'}).items[2].model,'big:27b')
})
