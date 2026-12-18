import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,existsSync} from 'node:fs'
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
