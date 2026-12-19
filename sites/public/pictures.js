const browserArtKey='tcg-images-'+window.arenaScope
let downloading=false
async function restoreArt(){
 try{
  const cache=await caches.open(browserArtKey)
  const keys=await cache.keys()
  for(const key of keys){
   const u=new URL(key.url),id=Number(u.searchParams.get('id')),kind=u.searchParams.get('kind')
   if(!id||kind==='cards_small'&&photos.has(id))continue
   const response=await cache.match(key)
   if(response?.ok)browserPicture(kind,id,await response.blob())
  }
 }catch{}
}
function browserPicture(kind,id,blob){
 const target=kind==='cards_cropped'?art.illustrations:photos
 if(kind==='cards_small'&&target.has(id))return
 if(target.has(id))URL.revokeObjectURL(target.get(id))
 target.set(id,URL.createObjectURL(blob))
}
async function browserArt(options){
 const foe=trainGame?.view?.ai
 const publicIds=foe?[...foe.m,...foe.s].filter(Boolean).map(c=>c[0]).concat(foe.grave,foe.banished,foe.cards,foe.xseen):[]
 const ids=[...new Set([...(options.duelIds||artIds()),...publicIds].filter(Boolean))]
 el(c,'p','Pobierz grafiki z YGOPRODeck dla swojej talii i widocznych kart. Przeglądarka zachowa je lokalnie dla tego konta. Do źródła trafiają numery kart.')
 const cropped=el(c,'label',null,'check'),crop=el(cropped,'input')
 crop.type='checkbox';crop.checked=true;cropped.append(' Ilustracje bez ramek do prezentacji')
 const fullRow=el(c,'label',null,'check'),full=el(fullRow,'input')
 full.type='checkbox';full.checked=!!options.one;fullRow.append(' Pełne obrazki do podglądu')
 const msg=el(c,'p',downloading?'Pobieranie w toku.':'Karty w zestawie · '+ids.length,'muted')
 const bar=el(c,'div',null,'flex')
 let stopped=false
 const start=button(bar,options.one?'Pobierz obrazek':options.duelIds?'Pobierz obrazki ('+ids.length+')':'Pobierz obrazki talii',async()=>{
   if(downloading)return
   downloading=true;stopped=false;start.disabled=true;cancel.hidden=false
   try{
    const cache=await caches.open(browserArtKey)
    const kinds=['cards_small',...(crop.checked?['cards_cropped']:[]),...(full.checked?['cards']:[])]
    let n=0,saved=0,miss=0
    outer:for(const id of ids)for(const kind of kinds){
     if(stopped)break outer
     msg.textContent='Sprawdzam · '+(++n)+' / '+(kinds.length*ids.length)+' · pobrane '+saved
     const url='/api/art?kind='+kind+'&id='+id
     const cached=await cache.match(url)
     if(cached){
      if(kind==='cards_cropped'?!art.illustrations.has(id):!photos.has(id))browserPicture(kind,id,await cached.blob())
      continue
     }
     const r=await fetch(url,{headers:{'x-arena':'1'}})
     if(r.status===404||r.status===400)miss++
     else{
      if(!r.ok||!r.headers.get('content-type')?.includes('image/jpeg'))throw Error('Źródło jest niedostępne. Ponów pobieranie później.')
      const blob=await r.blob()
      await cache.put(url,new Response(blob))
      browserPicture(kind,id,blob);saved++
     }
     await new Promise(resolve=>setTimeout(resolve,450))
    }
    msg.textContent=(stopped?'Przerwano':'Gotowe')+' · pobrane '+saved+' · niedostępne '+miss
    if(!trainBusy)content()
   }catch(e){msg.textContent=e.message}
   finally{downloading=false;start.disabled=false;cancel.hidden=true}
 },'primary')
 start.disabled=downloading
 const cancel=button(bar,'Przerwij',()=>{stopped=true})
 cancel.hidden=true
 artImport(c)
}
restoreArt().then(()=>{if(photos.size&&!trainBusy&&!trainGame?.state)draw()})
