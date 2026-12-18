import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,existsSync,mkdirSync,writeFileSync,readdirSync} from 'node:fs'
import vm from 'node:vm'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {ImageStore,imageSource} from './desktop-images.js'

const jpeg=Buffer.concat([Buffer.from([0xff,0xd8,0xff,0xe0]),Buffer.alloc(400,7)])
const dir=()=>join(mkdtempSync(join(tmpdir(),'tcg-img-')),'images')
function source(found,options={}){
 const calls=[]
 const fetch=async(url,init)=>{
   calls.push({url,at:Date.now(),agent:init.headers['User-Agent'],redirect:init.redirect})
   init.signal.throwIfAborted()
   const id=Number(/(\d+)\.jpg$/.exec(url)[1])
   if(options.status)return new Response('',{status:options.status})
   if(!found.includes(id))return new Response('brak',{status:404})
   return new Response(options.body||jpeg,{status:200,headers:{'content-type':options.type||'image/jpeg'}})
 }
 return {fetch,calls}
}
test('Obrazki: każdy plik pobierany raz, z przerwą, zapis na dysku i brak ponownych zapytań',async()=>{
 const {fetch,calls}=source([11,22])
 const store=new ImageStore(dir(),{fetch,pause:40})
 assert.deepEqual(store.list(),{small:[],full:[],cropped:[]})
 assert.equal(store.start([11,22,22,33]).total,3)
 assert.throws(()=>store.start([11]),/już trwa/)
 await store.finished
 assert.deepEqual(store.status(),{state:'done',total:3,done:3,saved:2,cached:0,missing:1,bytes:2*jpeg.length,error:null})
 assert.deepEqual(calls.map(c=>c.url),[11,22,33].map(id=>'https://'+imageSource.host+'/images/cards_small/'+id+'.jpg'))
 assert.ok(calls.every(c=>c.agent===imageSource.agent&&c.redirect==='error'))
 assert.ok(calls[1].at-calls[0].at>=35&&calls[2].at-calls[1].at>=35)
 assert.deepEqual(readFileSync(store.file('small',11)),jpeg)
 assert.equal(store.file('small',33),null)
 assert.deepEqual(store.list().small.sort(),[11,22])
 // drugi raz: wszystko z dysku, brakująca karta zapamiętana
 store.start([11,22,33])
 await store.finished
 assert.equal(calls.length,3)
 assert.deepEqual([store.status().cached,store.status().missing,store.status().saved],[2,1,0])
 // pełne warianty i ponowienie brakujących tylko na żądanie
 store.start([11,33],{full:true,retry:true})
 await store.finished
 assert.deepEqual(calls.slice(3).map(c=>c.url.split('/images/')[1]),['cards/11.jpg','cards_small/33.jpg','cards/33.jpg'])
 assert.ok(store.file('full',11))
})
test('Ilustracje areny są opcjonalne i mają niezależną pamięć na dysku',async()=>{
 const {fetch,calls}=source([17])
 const store=new ImageStore(dir(),{fetch,pause:0})
 store.start([17],{full:true})
 await store.finished
 assert.equal(store.file('cropped',17),null)
 store.start([17],{cropped:true})
 await store.finished
 assert.equal(calls.length,3)
 assert.equal(calls.at(-1).url,'https://images.ygoprodeck.com/images/cards_cropped/17.jpg')
 assert.deepEqual(store.list().cropped,[17])
 assert.deepEqual(readFileSync(store.file('cropped',17)),jpeg)
 store.start([17],{cropped:true,full:true})
 await store.finished
 assert.equal(store.status().cached,3)
 assert.equal(calls.length,3)
})
test('Obrazki: alternatywna grafika korzysta z ID podstawowej karty, plik trafia pod żądane ID',async()=>{
 const {fetch,calls}=source([500])
 const store=new ImageStore(dir(),{fetch,pause:0,alias:id=>id===501?500:0})
 store.start([501])
 await store.finished
 assert.equal(calls.length,2)
 assert.ok(store.file('small',501))
 assert.equal(store.status().saved,1)
})
test('Obrazki: przerwanie, odmowa źródła i zła odpowiedź zatrzymują pobieranie bez zapisu',async()=>{
 const slow=source([1,2,3,4,5])
 const store=new ImageStore(dir(),{fetch:slow.fetch,pause:60})
 store.start([1,2,3,4,5])
 setTimeout(()=>store.cancel(),90)
 await store.finished
 assert.equal(store.status().state,'cancelled')
 assert.ok(slow.calls.length<5&&store.status().saved<5)
 const limited=source([1],{status:429})
 const blocked=new ImageStore(dir(),{fetch:limited.fetch,pause:0})
 blocked.start([1,2,3])
 await blocked.finished
 assert.equal(blocked.status().state,'failed')
 assert.match(blocked.status().error,/HTTP 429/)
 assert.equal(limited.calls.length,1)
 for(const options of [{type:'text/html'},{body:Buffer.alloc(500,1)}]){
   const bad=source([1],options),s=new ImageStore(dir(),{fetch:bad.fetch,pause:0})
   s.start([1])
   await s.finished
   assert.equal(s.status().state,'failed')
   assert.equal(s.file('small',1),null)
   assert.ok(!existsSync(s.path('small',1)+'.part'))
 }
})
test('Obrazki: tylko znane ID kart i bezpieczne ścieżki',()=>{
 const store=new ImageStore(dir(),{fetch:()=>{throw Error('sieć')},known:id=>id===7})
 assert.throws(()=>store.start([8]),/Nieznana karta/)
 assert.throws(()=>store.start(['7']),/Nieznana karta/)
 assert.throws(()=>store.start([]),/Brak kart/)
 assert.throws(()=>store.start(Array.from({length:401},(_,i)=>i+1)),/Zbyt wiele/)
 assert.equal(store.path('small','../7'),null)
 assert.equal(store.path('other',7),null)
 assert.equal(store.path('full',1.5),null)
 assert.equal(store.status().state,'idle')
})

// ───── Wszystkie obrazki: atrapa źródła i wstrzykiwany zegar (bez sieci i bez czekania na zegar ścienny) ─────
function clock(){
 const c={t:1.8e12,sleeps:[],now:()=>c.t,sleep:async(ms,signal)=>{signal?.throwIfAborted();c.sleeps.push(ms);c.t+=ms;await null;signal?.throwIfAborted()}}
 return c
}
// plan[id]: kolejne odpowiedzi dla danego ID (liczba = status HTTP, 'ok' = JPEG); po wyczerpaniu 'ok'. hook(id) przed odpowiedzią.
function server(time,plan={},hook=()=>{}){
 const calls=[]
 let busy=0,peak=0
 const fetch=async(url,init)=>{
   const id=Number(/(\d+)\.jpg$/.exec(url)[1])
   calls.push({id,at:time.now(),method:init.method||'GET',url})
   busy++;peak=Math.max(peak,busy)
   try{
     init.signal.throwIfAborted()
     const r=await hook(id,init)
     if(r)return r
     const next=(plan[id]||[]).shift()??'ok'
     if(typeof next==='number')return new Response(next===404?'brak':'',{status:next,headers:next===429?{'retry-after':'30'}:{}})
     return new Response(init.method==='HEAD'?null:jpeg,{status:200,headers:{'content-type':'image/jpeg','content-length':String(jpeg.length+600)}})
   }finally{busy--}
 }
 return {fetch,calls,peak:()=>peak,ids:m=>calls.filter(c=>!m||c.method===m).map(c=>c.id)}
}
const bulkStore=(where,time,src,ids,more={})=>new ImageStore(where,{fetch:src.fetch,clock:time,all:()=>ids,gap:250,backoff:[5000,20000],maxErrors:8,...more})

test('Wszystkie obrazki: pliki już na dysku są pomijane, zapowiedzi bez obrazka liczone bez błędu',async()=>{
 const where=dir(),time=clock(),src=server(time,{100000001:[404]})
 mkdirSync(join(where,'small'),{recursive:true})
 const own=Buffer.concat([jpeg,Buffer.from('własny')])
 writeFileSync(join(where,'small','2.jpg'),own)
 const store=bulkStore(where,time,src,[1,2,3,3,100000001])
 const s=store.startAll()
 assert.deepEqual([s.kind,s.total,s.upcoming],['all',4,1])
 await store.finished
 assert.deepEqual(src.ids(),[1,3,100000001])
 const end=store.status()
 assert.deepEqual([end.state,end.saved,end.cached,end.missing,end.upcomingMissing,end.errors],['done',2,1,1,1,0])
 assert.deepEqual(readFileSync(join(where,'small','2.jpg')),own)
 assert.equal(store.bulk(),null)
 // drugi przebieg: nic do pobrania
 store.startAll();await store.finished
 assert.equal(src.calls.length,3)
 assert.deepEqual([store.status().cached,store.status().missing],[3,1])
})
test('Wszystkie obrazki: oszacowanie ze średniej plików na dysku albo z 3 próbek HEAD',async()=>{
 const time=clock(),src=server(time),empty=bulkStore(dir(),time,src,[1,2,3,4,5])
 const first=await empty.plan()
 assert.deepEqual(first.sizes.small,{total:5,cached:0,missing:0,need:5,avg:jpeg.length+600,from:'sample',n:3,bytes:5*(jpeg.length+600)})
 assert.deepEqual(src.ids('HEAD'),[1,2,3])
 const where=dir()
 mkdirSync(join(where,'small'),{recursive:true})
 for(const [id,n] of [[1,1000],[2,2000],[3,3000]])writeFileSync(join(where,'small',id+'.jpg'),Buffer.alloc(n,1))
 const store=bulkStore(where,time,src,[1,2,3,4,5,100000001])
 const p=await store.plan({cropped:true})
 assert.deepEqual([p.cards,p.upcoming,p.gap],[6,1,250])
 assert.deepEqual(p.sizes.small,{total:6,cached:3,missing:0,need:3,avg:2000,from:'disk',n:3,bytes:6000})
 assert.equal(p.sizes.cropped.from,'sample')
 assert.equal(src.ids('HEAD').length,6)
 assert.equal(src.ids('GET').length,0)
})
test('Wszystkie obrazki: tempo z wstrzykiwanym zegarem, jedno zapytanie naraz, najwyżej 4 na sekundę',async()=>{
 const time=clock(),src=server(time,{3:[404]}),store=bulkStore(dir(),time,src,[1,2,3,4,5,6,7,8])
 store.startAll({cropped:true})
 await store.finished
 assert.equal(src.calls.length,16)
 assert.equal(src.peak(),1)
 const gaps=src.calls.slice(1).map((c,i)=>c.at-src.calls[i].at)
 assert.ok(gaps.every(g=>g>=250),gaps.join(','))
 assert.ok(src.calls.at(-1).at-src.calls[0].at>=15*250)
 // w każdym oknie 1 s najwyżej 4 zapytania
 for(const c of src.calls)assert.ok(src.calls.filter(x=>x.at>=c.at&&x.at<c.at+1000).length<=4)
})
test('Wszystkie obrazki: HTTP 429 i 5xx – odczekanie (Retry-After) i ponowienie tego samego pliku',async()=>{
 const time=clock(),src=server(time,{2:[429],3:[503,502]}),store=bulkStore(dir(),time,src,[1,2,3,4])
 store.startAll()
 await store.finished
 assert.deepEqual(src.ids(),[1,2,2,3,3,3,4])
 assert.ok(time.sleeps.includes(30000),'Retry-After 30 s')
 assert.ok(time.sleeps.includes(5000)&&time.sleeps.includes(20000))
 const s=store.status()
 assert.deepEqual([s.state,s.saved,s.errors,s.waiting],['done',4,0,0])
})
test('Wszystkie obrazki: seria błędów z rzędu zatrzymuje pobieranie z czytelnym komunikatem i możliwością wznowienia',async()=>{
 const where=dir(),time=clock(),src=server(time,{1:[500,500,500],2:[500,500,500],3:[500,500,500]})
 const store=bulkStore(where,time,src,[1,2,3,4,5],{maxErrors:4})
 store.startAll()
 await store.finished
 const s=store.status()
 assert.equal(s.state,'failed')
 assert.match(s.error,/Zatrzymano po 4 błędach z rzędu \(ostatni: Źródło odpowiedziało HTTP 500\)/)
 assert.match(s.error,/Wznów/)
 assert.deepEqual(src.ids(),[1,1,1,2])
 assert.equal(s.errors,1)
 assert.deepEqual([store.bulk().state,store.bulk().done],['failed',1])
 // pojedynczy błąd przerywa serię: zła odpowiedź liczy się jako błąd pliku, kolejne pliki idą dalej
 const bad=server(time,{},id=>id===2?new Response('x',{status:200,headers:{'content-type':'text/html'}}):null)
 const ok=bulkStore(dir(),time,bad,[1,2,3])
 ok.startAll();await ok.finished
 assert.deepEqual([ok.status().state,ok.status().saved,ok.status().errors],['done',2,1])
})
test('Wszystkie obrazki: anulowanie w trakcie odbioru pliku nie zostawia plików częściowych',async()=>{
 const where=dir(),time=clock()
 let started
 const midway=new Promise(f=>{started=f})
 const src=server(time,{},(id,init)=>{
   if(id!==2)return null
   const body=new ReadableStream({start(c){
     c.enqueue(jpeg.subarray(0,100))
     init.signal.addEventListener('abort',()=>c.error(init.signal.reason))
     started()
   }})
   return new Response(body,{status:200,headers:{'content-type':'image/jpeg'}})
 })
 mkdirSync(join(where,'small'),{recursive:true})
 writeFileSync(join(where,'small','9.jpg.part'),'resztka po awarii')
 const store=bulkStore(where,time,src,[1,2,3])
 store.startAll()
 await midway
 store.cancel()
 await store.finished
 assert.equal(store.status().state,'cancelled')
 assert.deepEqual(readdirSync(join(where,'small')).sort(),['1.jpg'])
 assert.deepEqual(store.list().small,[1])
 assert.equal(store.bulk().state,'cancelled')
})
test('Wszystkie obrazki: wznowienie po przerwie i po restarcie aplikacji pobiera tylko brakujące pliki',async()=>{
 const where=dir(),time=clock()
 let store
 const src=server(time,{},(id,init)=>{if(id===4){store.cancel();init.signal.throwIfAborted()}})
 store=bulkStore(where,time,src,[1,2,3,4,5,6])
 store.startAll({cropped:true})
 await store.finished
 assert.equal(store.status().state,'cancelled')
 assert.deepEqual(src.ids(),[1,2,3,4])
 // restart: nowa instancja czyta stan z dysku i niczego nie zaczyna sama
 const again=server(time),next=bulkStore(where,time,again,[1,2,3,4,5,6])
 const b=next.bulk()
 assert.deepEqual([b.state,b.done,b.saved,b.sizes],['cancelled',3,3,['small','cropped']])
 assert.equal(next.status().state,'idle')
 assert.equal(again.calls.length,0)
 next.startAll({cropped:b.sizes.includes('cropped')})
 await next.finished
 assert.deepEqual(again.calls.map(c=>c.url.split('/images/')[1]),[4,5,6].map(id=>'cards_small/'+id+'.jpg').concat([1,2,3,4,5,6].map(id=>'cards_cropped/'+id+'.jpg')))
 assert.deepEqual([next.status().cached,next.status().saved,next.status().state],[3,9,'done'])
 assert.equal(next.bulk(),null)
 assert.equal(bulkStore(where,time,again,[1]).bulk(),null)
 // twarde zamknięcie procesu w trakcie: zapisany stan „running” wraca jako przerwane
 writeFileSync(join(where,'bulk.json'),JSON.stringify({sizes:['small'],state:'running',total:6,done:2}))
 assert.equal(bulkStore(where,time,again,[1]).bulk().state,'interrupted')
})
test('Wszystkie obrazki: w studio.html bez procesu Node przycisk pokazuje komunikat i niczego nie wywołuje',async()=>{
 const src=readFileSync('studio-view.js','utf8'),from=src.indexOf('const ART_ALL_OFFLINE'),to=src.indexOf('// ───── Kafelki')
 assert.ok(from>0&&to>from)
 const shown=[],errors=[],asked=[]
 const sandbox={window:{},c:{},shown,asked,
   modal:t=>shown.push(t),
   el:(p,tag,text)=>{shown.push(text);return {setAttribute(){},append(){}}},
   button:()=>{throw Error('przycisk w trybie offline')},
   desktopAPI:a=>{asked.push(a);throw Error('brak procesu')},
   console:{error:(...a)=>errors.push(a),log(){}}}
 vm.createContext(sandbox)
 vm.runInContext(src.slice(from,to)+';globalThis.run=artAll',sandbox)
 await sandbox.run()
 assert.equal(shown[0],'Wszystkie obrazki kart')
 assert.match(shown[1],/tylko w aplikacji z kolejką/)
 assert.match(shown[1],/Start\.cmd.*Start\.sh.*node desktop\.js/)
 assert.deepEqual([asked,errors],[[],[]])
 // przycisk jest na ekranie startowym edytora i w pustym panelu karty
 assert.equal(readFileSync('studio-editor.js','utf8').match(/button\((bar|box),'Pobierz wszystkie obrazki',artAll\)/g).length,2)
})
