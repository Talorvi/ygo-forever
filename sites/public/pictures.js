const browserArtKey='tcg-images-'+window.arenaScope
let downloading=false,activePictureTask=null
const artUrl=(kind,id)=>'/api/art?kind='+kind+'&id='+id
const pictureCache=()=>Promise.resolve().then(()=>caches.open(browserArtKey)).catch(()=>null)
const fullPictures=new Set()
function browserPicture(kind,id,blob){
 const target=kind==='cards_cropped'?art.illustrations:photos
 if(kind==='cards_small'&&target.has(id))return
 if(kind==='cards')fullPictures.add(id)
 if(target.has(id))URL.revokeObjectURL(target.get(id))
 target.set(id,URL.createObjectURL(blob))
}
async function restoreArt(){
 const cache=await pictureCache()
 if(!cache)return
 for(const key of await cache.keys()){
  const u=new URL(key.url),id=Number(u.searchParams.get('id')),kind=u.searchParams.get('kind')
  if(!id||kind==='cards_small'&&photos.has(id))continue
  const response=await cache.match(key)
  if(response?.ok)browserPicture(kind,id,await response.blob())
 }
}
const pictureError=code=>({
 auth:'Sesja wygasła. Odśwież stronę i zaloguj się ponownie.',
 limit:'Źródło ograniczyło liczbę zapytań. Wznów pobieranie później.',
 timeout:'Upłynął czas oczekiwania na odpowiedź źródła.',
 format:'Źródło nie zwróciło poprawnego pliku JPEG.',
 'upstream-403':'Serwer grafik odmówił dostępu z witryny.',
 'upstream-401':'Serwer grafik wymaga autoryzacji.'
})[code]||'Nie można połączyć się z serwerem grafik.'
async function fetchPicture(url,signal){
 for(let attempt=0;attempt<2;attempt++){
  try{
   const r=await fetch(url,{headers:{'x-arena':'1'},signal})
   if(r.status===404||r.status===400)return null
   if(r.ok&&r.headers.get('content-type')?.startsWith('image/jpeg'))return await r.blob()
   const code=(await r.json().catch(()=>({}))).error||(r.status===403?'auth':'network')
   throw Object.assign(Error(pictureError(code)),{code})
  }catch(e){
   if(signal.aborted||attempt||['auth','limit','upstream-403','upstream-401'].includes(e.code))throw e
   await new Promise(resolve=>setTimeout(resolve,950))
  }
 }
}
async function browserArt(options){
 const foe=trainGame?.view?.ai
 const publicIds=foe&&!options.one?[...foe.m,...foe.s].filter(Boolean).map(c=>c[0]).concat(foe.grave,foe.banished,foe.cards,foe.xseen):[]
 const ids=[...new Set([...(options.duelIds||artIds()),...publicIds].filter(Boolean))]
 el(c,'p','Pobierz grafiki z YGOPRODeck do tej przeglądarki. Do źródła trafiają numery kart. ZIP zawiera najlepszą dostępną wersję każdej karty i zapisane ilustracje.')
 const cropped=el(c,'label',null,'check'),crop=el(cropped,'input')
 crop.type='checkbox';crop.checked=true;cropped.append(' Ilustracje bez ramek do prezentacji')
 const fullRow=el(c,'label',null,'check'),full=el(fullRow,'input')
 full.type='checkbox';full.checked=!!options.one;fullRow.append(' Pełne obrazki do podglądu')
 const msg=el(c,'p',downloading?'Pobieranie w toku.':'Karty w zestawie · '+ids.length,'muted')
 msg.setAttribute('role','status')
 const bar=el(c,'div',null,'flex')
 let task=activePictureTask
 const follow=task
 const start=button(bar,options.one?'Pobierz obrazek':options.duelIds?'Pobierz obrazki ('+ids.length+')':'Pobierz obrazki talii',async()=>{
   if(downloading)return
   task=activePictureTask=new AbortController()
   downloading=true;start.disabled=true;cancel.hidden=false
   const cache=await pictureCache()
   const kinds=['cards_small',...(crop.checked?['cards_cropped']:[]),...(full.checked?['cards']:[])]
   let n=0,saved=0,miss=0,errors=0,consecutive=0,local=0,why='',temporary=!cache
   try{
    outer:for(const id of ids)for(const kind of kinds){
     if(task.signal.aborted)break outer
     msg.textContent='Sprawdzam · '+(++n)+' / '+(kinds.length*ids.length)+' · pobrane '+saved
     const url=artUrl(kind,id)
     const cached=cache&&await cache.match(url).catch(()=>null)
     if(cached){
      if(kind==='cards_cropped'?!art.illustrations.has(id):kind==='cards'?!fullPictures.has(id):!photos.has(id))browserPicture(kind,id,await cached.blob())
      local++;continue
     }
     try{
      const blob=await fetchPicture(url,task.signal)
      consecutive=0
      if(!blob)miss++
      else{
       if(cache)try{await cache.put(url,new Response(blob))}catch{temporary=true}
       browserPicture(kind,id,blob);saved++
      }
     }catch(e){
      if(task.signal.aborted)break outer
      errors++;why=e.code?e.message:pictureError('network')
      if(['limit','auth','upstream-403','upstream-401'].includes(e.code)||++consecutive>=3)break outer
     }
     await new Promise(resolve=>setTimeout(resolve,450))
    }
    const interrupted=task.signal.aborted||errors>0
    msg.textContent=(interrupted?'Przerwano':'Gotowe')+' · pobrane '+saved+' · niedostępne '+miss+' · w pamięci '+local+(errors?' · błędy '+errors+'. '+why:'')+(temporary?' Pamięć trwała jest niedostępna. Zapisz ZIP przed zamknięciem strony.':'')
    if(interrupted)start.textContent='Wznów pobieranie'
    if(!trainBusy&&msg.isConnected)content()
   }catch(e){msg.textContent=e.message}
   finally{downloading=false;activePictureTask=null;start.disabled=false;cancel.hidden=true;task.signal.dispatchEvent(new Event('complete'))}
 },'primary')
 start.disabled=downloading||!ids.length
 const cancel=button(bar,'Przerwij',()=>task?.abort())
 cancel.hidden=!follow
 if(follow)follow.signal.addEventListener('complete',()=>{
  start.disabled=!ids.length;cancel.hidden=true
  msg.textContent='Poprzednie pobieranie zakończone. Dostępne grafiki kart · '+ids.filter(id=>photos.has(id)).length+' / '+ids.length
 },{once:true})
 const zip=button(bar,'Zapisz ZIP',async()=>{
  zip.disabled=true
  try{await exportPictures(ids,msg)}catch{msg.textContent='Nie udało się utworzyć archiwum.'}finally{zip.disabled=false}
 })
 const check=button(bar,'Sprawdź połączenie',async()=>{
  check.disabled=true;msg.textContent='Sprawdzam dostępność YGOPRODeck…'
  try{
   const r=await fetch('/api/art?check=1',{headers:{'x-arena':'1'}})
   const result=await r.json()
   msg.textContent=result.ok?'Serwer grafik działa. Sprawdzono sygnaturę JPEG.':pictureError(result.error)
  }catch{msg.textContent=pictureError('network')}finally{check.disabled=false}
 },'plain')
 if(parent!==window&&location.hash==='#konto'&&new URLSearchParams(location.search).has('check'))check.click()
 artImport(c)
 const folder=el(c,'input')
 if('webkitdirectory' in folder){
  folder.type='file';folder.webkitdirectory=true;folder.hidden=true
  button(c,'Wczytaj folder z aplikacji desktopowej',()=>folder.click())
  const info=el(c,'p','Wskaż folder images. Zostaną wczytane tylko karty z tego zestawu. Pliki pozostają na Twoim urządzeniu.','muted')
  folder.onchange=async()=>{
   const cache=await pictureCache(),wanted=new Set(ids)
   let found=0,persisted=0
   for(const file of folder.files){
    const match=file.webkitRelativePath.match(/(?:^|\/)(small|full|cropped)\/(\d{1,9})\.jpe?g$/i)
    if(!match||!wanted.has(Number(match[2]))||file.size>2000000)continue
    const id=Number(match[2]),kind=({small:'cards_small',full:'cards',cropped:'cards_cropped'})[match[1].toLowerCase()]
    const sig=new Uint8Array(await file.slice(0,2).arrayBuffer())
    if(sig[0]!==255||sig[1]!==216)continue
    browserPicture(kind,id,file);found++
    if(cache)try{await cache.put(artUrl(kind,id),new Response(file));persisted++}catch{}
   }
   info.textContent='Wczytano · '+found+' · zapisano w przeglądarce · '+persisted
   if(found&&!trainBusy&&info.isConnected)content()
  }
 }else folder.remove()
}
restoreArt().then(()=>{if(photos.size&&!trainBusy&&!trainGame?.state)draw()}).catch(()=>{})
// Flat ZIP, no recompression for already compressed images.
function pictureZip(files){
 const header=(n,...parts)=>{
  const data=new Uint8Array(n),v=new DataView(data.buffer)
  for(const [offset,w,value] of parts)if(w===4)v.setUint32(offset,value,true);else v.setUint16(offset,value,true)
  return data
 }
 const crc=new Uint32Array(256)
 for(let i=0;i<256;i++){
  let x=i
  for(let b=0;b<8;b++)x=x&1?0xedb88320^(x>>>1):x>>>1
  crc[i]=x
 }
 const blocks=[],directory=[]
 let offset=0,size=0
 for(const {name,data} of files){
  const path=new TextEncoder().encode(name)
  let sum=-1
  for(const b of data)sum=crc[(sum^b)&255]^(sum>>>8)
  const info=[[4,2,20],[12,2,33],[14,4,~sum],[18,4,data.length],[22,4,data.length],[26,2,path.length]]
  const file=header(30,[0,4,0x04034b50],...info)
  const entry=header(46,[0,4,0x02014b50],[4,2,20],[42,4,offset])
  entry.set(file.subarray(4,30),6)
  directory.push(entry,path)
  blocks.push(file,path,data)
  offset+=file.length+path.length+data.length
  size+=entry.length+path.length
 }
 return new Blob([...blocks,...directory,header(22,[0,4,0x06054b50],[8,2,files.length],[10,2,files.length],[12,4,size],[16,4,offset])],{type:'application/zip'})
}
async function exportPictures(ids,msg){
 const files=[]
 for(const id of ids)for(const [map,part] of [[photos,''],[art.illustrations,'.art']]){
  const url=map.get(id)
  if(!url?.startsWith('blob:'))continue
  const blob=await fetch(url).then(r=>r.blob())
  const ext=({'image/png':'png','image/webp':'webp'})[blob.type]||'jpg'
  files.push({name:id+part+'.'+ext,data:new Uint8Array(await blob.arrayBuffer())})
 }
 if(!files.length){msg.textContent='Najpierw pobierz grafiki albo wczytaj je z dysku.';return}
 const a=document.createElement('a')
 a.download='TCG-Explorer-grafiki.zip'
 a.href=URL.createObjectURL(pictureZip(files));document.body.append(a);a.click();a.remove()
 setTimeout(()=>URL.revokeObjectURL(a.href),60000)
 msg.textContent='Pliki w archiwum ZIP · '+files.length
}
