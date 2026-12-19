import legal from "../../../lib/legal.json"
export const dynamic='force-dynamic'
const noStore={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}
const failure=(status,error)=>Response.json({error},{status,headers:noStore})
export async function GET(req){
 const url=new URL(req.url),check=url.searchParams.get('check')==='1'
 const id=check?'34314989':url.searchParams.get('id'),kind=check?'cards_small':url.searchParams.get('kind')
 if(!req.headers.get('oai-authenticated-user-id')||req.headers.get('x-arena')!=='1')return failure(403,'auth')
 if(!/^\d{1,9}$/.test(id)||!Object.hasOwn(legal,id)||!['cards_small','cards_cropped','cards'].includes(kind))return failure(400,'unknown')
 const controller=new AbortController()
 const timer=setTimeout(()=>controller.abort(),15000)
 try{
  const r=await fetch('https://images.ygoprodeck.com/images/'+kind+'/'+id+'.jpg',{
   method:'GET',headers:{Accept:'image/jpeg','User-Agent':'TCG-Explorer/1.5.0 (+https://github.com/Talorvi/ygo-forever)'},redirect:'manual',signal:controller.signal
  })
  const type=r.headers.get('content-type')?.split(';')[0].toLowerCase()
  if(check||r.status!==200&&r.status!==404)console.log('art upstream',r.status,type?.slice(0,32)||'none')
  if(r.status===404)return failure(404,'missing')
  if(r.status===429)return failure(429,'limit')
  if(r.status!==200)return failure(502,'upstream-'+r.status)
  if(type!=='image/jpeg'||Number(r.headers.get('content-length'))>2000000)return failure(502,'format')
  if(check){
   // Test the same GET path as the downloader, discarding the stream after the JPEG signature.
   const reader=r.body.getReader()
   const signature=[]
   try{
    while(signature.length<2){
     const chunk=await reader.read()
     if(chunk.done)break
     signature.push(...chunk.value.subarray(0,2-signature.length))
    }
   }finally{await reader.cancel().catch(()=>{})}
   if(signature[0]!==255||signature[1]!==216)return failure(502,'format')
   return Response.json({ok:true},{headers:noStore})
  }
  const b=new Uint8Array(await r.arrayBuffer())
  if(b.length>2000000||b.length<200||b[0]!==255||b[1]!==216)return failure(502,'format')
  return new Response(b,{headers:{...noStore,'Content-Type':'image/jpeg'}})
 }catch(e){
  console.warn('art request failed',e.name,String(e.message).split('https:')[0].slice(0,110))
  return failure(controller.signal.aborted?504:502,controller.signal.aborted?'timeout':'network')
 }finally{clearTimeout(timer)}
}