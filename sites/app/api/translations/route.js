import {env} from 'cloudflare:workers'
import presets from '../../../lib/presets.json'
import hashes from '../../../lib/card-sources.json'
export const dynamic='force-dynamic'
const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}})
const bad=(status=400)=>reply({error:'Nie można odczytać lub zapisać tłumaczenia.'},status)
const langOk=x=>typeof x==='string'&&/^[a-z]{2}$/.test(x)
const codeOk=x=>Number.isSafeInteger(x)&&x>0&&Object.hasOwn(hashes,x)
async function writer(req){
 const secret=req.headers.get('x-tcg-writer')
 if(!env.TCG_TRANSLATION_HASH||!secret||secret.length!==64)return false
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(secret))
 return [...new Uint8Array(digest)].map(n=>n.toString(16).padStart(2,'0')).join('')===env.TCG_TRANSLATION_HASH
}
export async function POST(req){
 try{
  if(!req.headers.get('content-type')?.startsWith('application/json')||Number(req.headers.get('content-length'))>480000)return bad()
  const visit=req.headers.get('oai-authenticated-user-id')&&req.headers.get('x-arena')==='1'
  const service=await writer(req)
  if(!visit&&!service)return bad(403)
  const raw=await req.text()
  if(raw.length>450000)return bad(413)
  const {op,lang='pl',code,entries}=JSON.parse(raw)
  if(!langOk(lang))return bad()
  const sql=(q,...v)=>env.DB.prepare(q).bind(...v)
  if(op==='profile'||op==='pushProfile'){
   if(!presets.some(d=>d.id===code))return bad()
   if(op==='pushProfile'&&!service)return bad(403)
   await env.DB.prepare('CREATE TABLE IF NOT EXISTS deck_profiles(id TEXT PRIMARY KEY, updated INTEGER, payload TEXT)').run()
   if(op==='pushProfile'){
    const p=entries
    if(p?.id!==code||!Number.isSafeInteger(p.updated)||p.updated<=0||p.updated>Date.now()+300000||
       !['description','strategy','lore'].every(k=>typeof p[k]==='string'&&p[k].length<=12000)||
       typeof p.banner!=='string'||p.banner.length>320000||p.banner&&!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(p.banner)||
       !Array.isArray(p.featured)||p.featured.length>12||!p.featured.every(x=>typeof x?.key==='string'&&typeof x.name==='string'&&x.name.length<=100))return bad()
    await sql('INSERT INTO deck_profiles VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET updated=excluded.updated,payload=excluded.payload WHERE excluded.updated>deck_profiles.updated',code,p.updated,JSON.stringify(p)).run()
   }
   const row=await sql('SELECT payload FROM deck_profiles WHERE id=?',code).first()
   return reply({profile:row?JSON.parse(row.payload):null})
  }
  if(op==='push'){
   if(!service)return bad(403)
   if(!Array.isArray(entries)||!entries.length||entries.length>24)return bad()
   const batch=[],skipped=[]
   for(const e of entries){
    const t=e?.result
    if(!t||t.model!=='chatgpt'||t.lang!==lang||!Number.isSafeInteger(t.code)||!Number.isSafeInteger(e.at)||e.at<=0||e.at>Date.now()+300000||
       typeof t.text!=='string'||!t.text.trim()||typeof t.review!=='boolean'||t.official||JSON.stringify(e).length>48000)return bad()
    if(!codeOk(t.code)||hashes[t.code]!==e.src){skipped.push(t.code);continue}
    const payload={code:t.code,lang,model:'chatgpt',text:t.text,name:t.name,psct:t.psct,parts:t.parts,kind:t.kind,note:t.note,review:t.review,
     problems:Array.isArray(t.problems)?t.problems.slice(0,30):[],prompt:t.prompt,official:false}
    batch.push(sql(`INSERT INTO translations(id,lang,code,source,updated,payload)
     VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET source=excluded.source, updated=excluded.updated, payload=excluded.payload
      WHERE translations.updated<excluded.updated OR translations.source<>excluded.source`,
     lang+':'+t.code,lang,t.code,e.src,e.at,JSON.stringify(payload)))
   }
   const result=batch.length?await env.DB.batch(batch):[]
   return reply({changed:result.reduce((n,x)=>n+x.meta.changes,0),skipped})
  }
  if(op==='status'){
   const data=await sql('SELECT code,source,updated FROM translations WHERE lang=? ORDER BY code',lang).all()
   const current=data.results.filter(x=>x.source===hashes[x.code])
   return reply({lang,count:current.length,updated:current.reduce((n,x)=>Math.max(n,x.updated),0),cards:current.map(x=>[x.code,x.updated])})
  }
  if(op==='card'){
   if(!codeOk(code))return reply({item:null})
   const row=await sql('SELECT payload FROM translations WHERE id=? AND source=?',lang+':'+code,hashes[code]).first()
   return reply({item:row?JSON.parse(row.payload):null})
  }
  return bad()
 }catch{return bad(500)}
}
