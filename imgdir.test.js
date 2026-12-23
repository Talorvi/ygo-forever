import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
import {imgdirClassify,imgdirIndex,imgdirResolve,imgdirPick,imgdirStats,imgdirUrls,imgdirSupport,imgdirWalk} from './studio-imgdir.js'

test('Zapamiętany katalog jest przywracany tylko przy istniejącej zgodzie i nie wygrywa z nowym wyborem',async()=>{
 const source=readFileSync('studio-view.js','utf8')
 const restore=source.slice(source.indexOf('async function imgdirRestore(){'),source.indexOf('function imgdirSection('))
 assert.ok(restore.startsWith('async function imgdirRestore()'))
 const calls=[],handle={name:'images',queryPermission:async()=> 'granted'}
 const context={indexedDB:{},imgdir:null,imgdirJob:null,imgdirRestoring:false,imgdirRevision:0,imgdirView:null,
  imgdirDb:async()=>handle,imgdirWalk:h=>h,imgdirLoad:async(...a)=>calls.push(a)}
 vm.runInNewContext(restore,context)
 await context.imgdirRestore()
 assert.equal(calls.length,1)
 assert.equal(calls[0][1],'images')
 handle.queryPermission=async()=> 'prompt'
 await context.imgdirRestore()
 assert.equal(calls.length,1,'brak automatycznej prośby o dostęp')
 handle.queryPermission=async()=>{context.imgdirRevision++;return 'granted'}
 await context.imgdirRestore()
 assert.equal(calls.length,1,'nowy wybór unieważnia stare przywracanie')
})

// Atrapa pliku z wyboru katalogu (webkitdirectory): ścieżka zaczyna się nazwą wskazanego folderu.
const file=path=>({name:path.split('/').pop(),webkitRelativePath:path})
const entries=paths=>paths.map(p=>{const f=file(p);return {path:f.webkitRelativePath,src:f}})
const index=(paths,name=paths[0].split('/')[0],o={})=>imgdirIndex(entries(paths),{name,...o})

test('Katalog: nazwy plików → kod karty i wariant',()=>{
 const c=p=>{const r=imgdirClassify(p);return r&&[r.id,r.kind]}
 assert.deepEqual(c('images/cropped/87209160.jpg'),[87209160,'art'])
 assert.deepEqual(c('images/full/87209160.jpg'),[87209160,'full'])
 assert.deepEqual(c('images/small/87209160.jpg'),[87209160,'small'])
 assert.deepEqual(c('images/Small/100200292.JPG'),[100200292,'small'],'zapowiedź z 9-cyfrowym kodem, wielkość liter')
 assert.deepEqual(c('cropped/1.jpg'),[1,'art'],'wskazany sam podfolder')
 assert.deepEqual(c('moje/87209160.png'),[87209160,'full'])
 assert.deepEqual(c('moje/87209160.art.webp'),[87209160,'art'])
 assert.deepEqual(c('moje/87209160.jpeg'),[87209160,'full'])
 assert.deepEqual(c('ygo/cards_cropped/5.jpg'),[5,'art'],'nazwy folderów YGOPRODeck')
 assert.deepEqual(c('ygo/cards_small/5.jpg'),[5,'small'])
 assert.deepEqual(c('images/small/talia/7.png'),[7,'small'],'najbliższy znany folder wyżej')
 assert.deepEqual(c('images/small/7.art.png'),[7,'art'],'.art to zawsze ilustracja')
 assert.deepEqual(c('a\\full\\9.jpg'),[9,'full'],'ukośniki Windows')
 for(const bad of ['images/bulk.json','images/missing.json','images/small/1.jpg.part','images/small/Thumbs.db','x/abc.png','x/0.png','x/1234567890.png','x/12.gif','x/12.art.art.png','x/12 .png','x/.png'])
   assert.equal(imgdirClassify(bad),null,bad)
})

test('Katalog: rozpoznawanie układów i podsumowanie',async()=>{
 const app=await index(['images/bulk.json','images/missing.json','images/cropped/1.jpg','images/full/1.jpg','images/small/1.jpg','images/small/2.jpg','images/small/3.jpg.part'])
 assert.deepEqual(imgdirStats(app),{cards:2,full:1,art:1,small:2,files:7,skipped:3,clash:0,broken:0,layout:'app'})
 const sub=await index(['cropped/1.jpg','cropped/2.jpg'])
 assert.equal(sub.layout,'sub');assert.deepEqual([...sub.kinds.art.keys()],[1,2]);assert.equal(sub.kinds.full.size,0)
 const flat=await index(['moje/1.png','moje/1.art.png','moje/2.webp','moje/opis.txt'])
 assert.deepEqual(imgdirStats(flat),{cards:2,full:2,art:1,small:0,files:4,skipped:1,clash:0,broken:0,layout:'flat'})
 const mixed=await index(['x/1.png','x/small/2.jpg'])
 assert.equal(mixed.layout,'mixed')
 assert.equal((await index(['x/full/1.jpg'])).layout,'app')
})

test('Katalog: podfoldery dowolnej głębokości tylko przy jednoznacznych nazwach',async()=>{
 const deep=await index(['k/a/b/c/1.png','k/d/2.png'])
 assert.deepEqual([...deep.kinds.full.keys()].sort(),[1,2])
 // ten sam kod i wariant na tej samej głębokości w dwóch miejscach: pomijamy oba
 const two=await index(['k/a/1.png','k/b/1.jpg','k/a/2.png'])
 assert.deepEqual([[...two.kinds.full.keys()],two.clash],[[2],1])
 // płytszy plik wygrywa i znosi niejednoznaczność głębszych
 const top=await index(['k/a/1.png','k/b/1.png','k/1.png'])
 assert.equal(top.kinds.full.get(1).webkitRelativePath,'k/1.png');assert.equal(top.clash,0)
 const first=await index(['k/1.png','k/a/1.png'])
 assert.equal(first.kinds.full.get(1).webkitRelativePath,'k/1.png')
 // różne warianty tego samego kodu się nie gryzą
 assert.equal((await index(['images/full/1.jpg','images/small/1.jpg','images/cropped/1.jpg'])).clash,0)
})

test('Katalog: indeksowanie partiami z postępem i przerwaniem, bez zegara',async()=>{
 const paths=Array.from({length:10},(_,i)=>'k/'+(i+1)+'.png'),seen=[],log=[]
 const r=await index(paths,'k',{batch:3,progress:n=>seen.push(n),pause:async()=>log.push('pause')})
 assert.deepEqual(seen,[3,6,9,10]);assert.equal(log.length,3);assert.equal(r.kinds.full.size,10)
 // przerwa naprawdę oddaje sterowanie: pętla czeka na obietnicę pause
 let release,step=0
 const waiting=imgdirIndex(entries(paths),{batch:4,pause:()=>new Promise(f=>{step++;release=f})})
 await new Promise(f=>setImmediate(f))
 assert.equal(step,1)
 release();await new Promise(f=>setImmediate(f));assert.equal(step,2)
 release();assert.equal((await waiting).files,10)
 const stop=new AbortController()
 await assert.rejects(imgdirIndex(entries(paths),{batch:2,signal:stop.signal,pause:async()=>stop.abort()}))
 // asynchroniczne źródło (spis katalogu z uchwytu)
 async function* slow(){for(const e of entries(paths))yield e}
 assert.equal((await imgdirIndex(slow(),{name:'k'})).kinds.full.size,10)
})

test('Katalog: uchwyty plików zamieniane na File partiami, błędne liczone osobno',async()=>{
 const handle=(p,fail)=>({kind:'file',name:p.split('/').pop(),getFile:async()=>{if(fail)throw Error('NotReadable');return file(p)}})
 const r=await imgdirIndex([{path:'d/1.png',src:handle('d/1.png')},{path:'d/2.png',src:handle('d/2.png',true)},{path:'d/small/3.jpg',src:handle('d/small/3.jpg')}],{name:'d'})
 const steps=[]
 await imgdirResolve(r,{batch:2,progress:(n,t)=>steps.push([n,t])})
 assert.deepEqual(steps,[[2,3],[3,3]])
 assert.equal(r.kinds.full.get(1).webkitRelativePath,'d/1.png')
 assert.deepEqual([r.kinds.full.has(2),r.broken,imgdirStats(r).cards],[false,1,2])
 // spis katalogu: bez ukrytych folderów, z limitem głębokości
 const dir=(name,kids)=>({kind:'directory',name,async *entries(){for(const k of kids)yield [k.name,k]}})
 const tree=dir('images',[dir('small',[handle('x/5.jpg')]),dir('.trash',[handle('x/6.jpg')]),handle('x/7.png'),dir('a',[dir('b',[handle('x/8.png')])])])
 const list=[];for await (const e of imgdirWalk(tree))list.push(e.path)
 assert.deepEqual(list,['images/small/5.jpg','images/7.png','images/a/b/8.png'])
 const flat=[];for await (const e of imgdirWalk(tree,'images',1))flat.push(e.path)
 assert.deepEqual(flat,['images/small/5.jpg','images/7.png'])
})

test('Katalog: object URL tworzony leniwie, najdawniej używane zwalniane powyżej limitu',()=>{
 let n=0
 const made=[],freed=[]
 const urls=imgdirUrls({limit:3,create:f=>{made.push(f);return 'blob:'+(++n)},revoke:u=>freed.push(u)})
 const f=Array.from({length:5},(_,i)=>file('k/'+i+'.png'))
 assert.equal(made.length,0,'nic przed pierwszym użyciem')
 assert.equal(urls.get(f[0]),'blob:1');assert.equal(urls.get(f[0]),'blob:1');assert.equal(made.length,1)
 urls.get(f[1]);urls.get(f[2])
 urls.get(f[0]) // świeżo użyty zostaje
 urls.get(f[3])
 assert.deepEqual(freed,['blob:2']);assert.equal(urls.size,3)
 urls.get(f[4])
 assert.deepEqual(freed,['blob:2','blob:3'])
 assert.equal(urls.get(f[1]),'blob:6','zwolniony dostaje nowy URL')
 assert.deepEqual([urls.size,freed.at(-1)],[3,'blob:1'])
 urls.clear()
 assert.equal(urls.size,0);assert.equal(freed.length,6)
 // 45 tys. plików: liczba żywych URL-i nie przekracza limitu
 const big=imgdirUrls({limit:1000,create:()=>'blob:x',revoke(){}})
 for(let i=0;i<45000;i++)big.get({i})
 assert.equal(big.size,1000)
})

test('Katalog: pierwszeństwo – pojedyncze pliki, potem katalog, potem obrazki pobrane przez aplikację',async()=>{
 const idx=await index(['images/full/1.jpg','images/small/1.jpg','images/cropped/1.jpg','images/small/2.jpg','images/full/3.jpg'])
 const name=f=>f?.webkitRelativePath
 assert.equal(name(imgdirPick(idx,1,['full','small'])),'images/full/1.jpg')
 assert.equal(name(imgdirPick(idx,1,['small','full'])),'images/small/1.jpg')
 assert.equal(name(imgdirPick(idx,2,['full','small'])),'images/small/2.jpg','panel: pełny, potem mały')
 assert.equal(name(imgdirPick(idx,3,['small','full'])),'images/full/3.jpg','kafelek: mały, potem pełny')
 assert.equal(imgdirPick(idx,3,['art']),null)
 assert.equal(imgdirPick(null,1,['full']),null)
 // kod widoków ze strony: cardImage (studio-view.js) i arenaImage (studio-arena.js) w piaskownicy
 const view=readFileSync('studio-view.js','utf8').replaceAll('\r\n','\n'),arena=readFileSync('studio-arena.js','utf8').replaceAll('\r\n','\n')
 const cut=(src,start)=>{const a=src.indexOf(start);return src.slice(a,src.indexOf('\n}\n',a)+3)}
 const s={photos:new Map(),art:{small:new Set([1,2,3,4]),full:new Set([1,2,3,4]),cropped:new Set([1,2,3,4]),illustrations:new Map()},imgdir:idx,
   imgdirPick,imgdirUrl:{get:f=>'blob:'+f.webkitRelativePath},sources:[]}
 s.el=()=>{const img={set src(u){s.sources.push(u)},className:'',remove(){}};s.img=img;return img}
 vm.createContext(s)
 const dirLine=view.replaceAll('\r\n','\n').match(/\nfunction dirImage\(id,order\)\{[^\n]*\}\n/)[0]
 vm.runInContext(cut(view,'function cardImage(')+dirLine+cut(arena,'function arenaImage('),s)
 const ci=(id,full)=>vm.runInContext('cardImage('+id+','+full+')',s)
 assert.equal(ci(1,true),'blob:images/full/1.jpg')
 assert.equal(ci(1,false),'blob:images/small/1.jpg')
 assert.equal(ci(4,true),'/img/full/4.jpg','bez pliku w katalogu: obrazek z aplikacji')
 s.photos.set(1,'blob:own')
 assert.equal(ci(1,true),'blob:own','pojedynczy plik przed katalogiem')
 s.photos.clear()
 // arena: kolejne źródła po błędzie wczytania
 const order=id=>{
   s.sources=[];vm.runInContext('arenaImage({classList:{add(){}}},'+id+',{type:0})',s)
   for(let i=0;i<8&&s.img.onerror;i++){const before=s.sources.length;s.img.onerror();if(s.sources.length===before)break}
   return s.sources
 }
 assert.deepEqual(order(1),['blob:images/cropped/1.jpg','blob:images/full/1.jpg','/img/cropped/1.jpg','/img/full/1.jpg','/img/small/1.jpg'])
 s.art.illustrations.set(2,'blob:own-art')
 assert.deepEqual(order(2),['blob:own-art','blob:images/small/2.jpg','/img/cropped/2.jpg','/img/full/2.jpg','/img/small/2.jpg'])
})

test('Katalog: wsparcie przeglądarki – telefon dostaje komunikat zamiast przycisku',()=>{
 const chrome='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
 assert.equal(imgdirSupport({userAgent:chrome,mobile:false,picker:true,directory:true}),'handle')
 assert.equal(imgdirSupport({userAgent:'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0',directory:true}),'input')
 assert.equal(imgdirSupport({userAgent:'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15',directory:true}),'input')
 assert.equal(imgdirSupport({userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148',directory:true}),null)
 assert.equal(imgdirSupport({userAgent:'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15',touch:5,directory:true}),null,'iPad w trybie komputera')
 assert.equal(imgdirSupport({userAgent:'Mozilla/5.0 (Linux; Android 14) Chrome/131.0 Mobile Safari/537.36',mobile:true,picker:false,directory:true}),null)
 assert.equal(imgdirSupport({userAgent:chrome,mobile:false}),null)
})

test('Katalog: moduł strony bez node:*, wklejony do studio.html przed widokiem, sekcja w oknie obrazków',()=>{
 const mod=readFileSync('studio-imgdir.js','utf8'),build=readFileSync('studio-build.js','utf8'),view=readFileSync('studio-view.js','utf8').replaceAll('\r\n','\n')
 assert.ok(!/from 'node:|import\(|^import /m.test(mod))
 assert.match(build,/read\('studio-imgdir\.js'\)\.replace\(\/\^export \/gm,''\)\+'\\n'\+read\('studio-view\.js'\)/)
 assert.match(view,/ imgdirSection\(parent\)\n\}/)
 assert.match(view,/webkitdirectory=true/)
 assert.match(view,/showDirectoryPicker\(\{id:'tcg-images',mode:'read'\}\)/)
 assert.match(view,/requestPermission\(\{mode:'read'\}\)/)
 assert.match(view,/Użyj zapamiętanego katalogu/);assert.match(view,/Zapomnij katalog/)
 assert.match(view,/działa do zamknięcia strony/)
 // napisy, które witryna Arena podmienia w kodzie Studio, zostają bez zmian
 for(const marker of [" if(!window.tcgToken){"," const info=await artRefresh()","if(window.tcgToken&&!photos.has(id)&&(!art.full.has(id)||!art.cropped.has(id)&&!art.illustrations.has(id))){","e=>{e.target.disabled=true;artOne(id,note)}"])
   assert.ok(view.includes(marker),marker)
})
