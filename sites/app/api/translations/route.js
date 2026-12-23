import {env} from 'cloudflare:workers'
import presets from '../../../lib/presets.json'
import hashes from '../../../lib/card-sources.json'
import legal from '../../../lib/legal.json'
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
  if(op==='sharedAnalysis'||op==='copySharedAnalysis'){
   if(typeof code!=='string'||!/^mcp-[a-z0-9-]{1,60}$/.test(code))return bad()
   await env.DB.prepare('CREATE TABLE IF NOT EXISTS mcp_builtin_decks(id TEXT PRIMARY KEY, updated INTEGER NOT NULL, payload TEXT NOT NULL)').run()
   await env.DB.prepare('CREATE TABLE IF NOT EXISTS builtin_analysis(id TEXT PRIMARY KEY, source_id TEXT NOT NULL, source_changed INTEGER NOT NULL, study TEXT NOT NULL)').run()
   if(op==='copySharedAnalysis'){
    if(!service)return bad(403)
    if(!entries||typeof entries.id!=='string'||!Number.isSafeInteger(entries.changed))return bad()
    const builtin=await sql('SELECT payload FROM mcp_builtin_decks WHERE id=?',code).first()
    const source=await sql('SELECT id,list,study,changed FROM decks WHERE id=?',entries.id).first()
    if(!builtin||!source||source.changed!==entries.changed||!source.study||JSON.parse(builtin.payload).list!==source.list)return bad(409)
    await sql('INSERT OR IGNORE INTO builtin_analysis VALUES(?,?,?,?)',code,source.id,source.changed,source.study).run()
    const existing=await sql('SELECT source_id,source_changed FROM builtin_analysis WHERE id=?',code).first()
    if(existing.source_id!==source.id||existing.source_changed!==source.changed)return bad(409)
    return reply({ok:true,changed:source.changed})
   }
   const row=await sql('SELECT source_changed,study FROM builtin_analysis WHERE id=?',code).first()
   return reply({analysis:row||null})
  }
  if(op==='pushBuiltin'){
   if(!service)return bad(403)
   const d=entries
   if(!d||!/^mcp-[a-z0-9-]{1,60}$/.test(d.id)||typeof d.name!=='string'||!d.name.trim()||d.name.length>80||typeof d.list!=='string'||d.list.length>16000||!/^#main\n(?:\d{1,9}\n)*#extra\n(?:\d{1,9}\n)*!side(?:\n\d{1,9})*$/.test(d.list)||!Number.isSafeInteger(d.updated)||d.updated<=0||d.updated>Date.now()+300000)return bad()
   const groups=d.list.split(/#main|#extra|!side/).slice(1).map(s=>s.trim()?s.trim().split(/\s+/):[])
   if(groups[0].length<40||groups[0].length>60||groups[1].length>15||groups[2].length>15||groups.flat().some(id=>!Object.hasOwn(legal,id)))return bad()
   await env.DB.prepare('CREATE TABLE IF NOT EXISTS mcp_builtin_decks(id TEXT PRIMARY KEY, updated INTEGER NOT NULL, payload TEXT NOT NULL)').run()
   await sql('INSERT INTO mcp_builtin_decks VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET updated=excluded.updated,payload=excluded.payload WHERE excluded.updated>mcp_builtin_decks.updated',d.id,d.updated,JSON.stringify(d)).run()
   const row=await sql('SELECT payload FROM mcp_builtin_decks WHERE id=?',d.id).first()
   return reply({deck:JSON.parse(row.payload)})
  }
  if(op==='profile'||op==='pushProfile'){
   if(!presets.some(d=>d.id===code)){
    await env.DB.prepare('CREATE TABLE IF NOT EXISTS mcp_builtin_decks(id TEXT PRIMARY KEY, updated INTEGER NOT NULL, payload TEXT NOT NULL)').run()
    if(typeof code!=='string'||!await sql('SELECT id FROM mcp_builtin_decks WHERE id=?',code).first())return bad()
   }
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
