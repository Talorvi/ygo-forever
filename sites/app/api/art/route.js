import legal from "../../../lib/legal.json"
export async function GET(req){
 const url=new URL(req.url),id=url.searchParams.get('id'),kind=url.searchParams.get('kind')
 if(!req.headers.get('oai-authenticated-user-id')||req.headers.get('x-arena')!=='1')return new Response(null,{status:403})
 if(!/^\d{1,9}$/.test(id)||!Object.hasOwn(legal,id)||!['cards_small','cards_cropped','cards'].includes(kind))return new Response(null,{status:400})
 try{
  const r=await fetch('https://images.ygoprodeck.com/images/'+kind+'/'+id+'.jpg',{headers:{Accept:'image/jpeg','User-Agent':'TCG-Explorer/1.5.0 (+https://github.com/Talorvi/ygo-forever)'},redirect:'error',signal:AbortSignal.timeout(15000)})
  if(r.status===404)return new Response(null,{status:404})
  if(r.status!==200||!r.headers.get('content-type')?.startsWith('image/jpeg')||Number(r.headers.get('content-length'))>2000000)throw Error()
  const b=new Uint8Array(await r.arrayBuffer())
  if(b.length>2000000||b.length<200||b[0]!==255||b[1]!==216)throw Error()
  return new Response(b,{headers:{'Content-Type':'image/jpeg','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}})
 }catch{return new Response(null,{status:502})}
}