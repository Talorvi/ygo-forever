import {env} from "cloudflare:workers"
import presets from "../../../lib/presets.json"
import legal from "../../../lib/legal.json"
import starter from "../../../lib/starter.json"
import genesys from "../../../lib/genesys.json"
import {dfCheck,dfFormat} from "../../../lib/deck-format.js"
export const dynamic='force-dynamic'
const send=(d,s=200)=>Response.json(d,{status:s,headers:{"Cache-Control":"private, no-store","Vary":"Cookie"}})
function check(ok,msg='Nieprawidłowe dane.',status=400){if(!ok)throw Object.assign(Error(msg),{status})}
const label=(s,n)=>String(s||'').replace(/[\x00-\x1f]/g,' ').trim().slice(0,n)
const random=n=>[...crypto.getRandomValues(new Uint32Array(n))]
const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const geneFormat=dfFormat({format:'genesys',list:genesys,cap:Number.MAX_SAFE_INTEGER})
const tcgFormat=dfFormat({format:'tcg',list:{name:'TCG',limits:new Map(Object.values(legal).map(([base,n])=>[base,n]))}})
const card=id=>legal[id]?{code:id,alias:legal[id][0],type:legal[id][2],ot:2}:null
function inspect(input){
 check(typeof input==='string'&&input.length<=16000,'Wybierz plik YDK do 16 KB.')
 const groups={main:[],extra:[],side:[]}
 let k
 for(const raw of input.replace(/^\uFEFF/,'').split('\n')){
  const s=raw.trim()
  if(['#main','#extra','!side'].includes(s)){k=s.slice(1);continue}
  if(!s||s.startsWith('#'))continue
  const id=Number(s)
  check(k&&/^\d{1,9}$/.test(s)&&legal[id],'Niepoprawny wpis lub karta spoza puli TCG • '+s.slice(0,30))
  groups[k].push(id)
 }
 check(groups.main.length>=40&&groups.main.length<=60&&groups.extra.length<=15&&groups.side.length<=15,'Talia musi mieć 40–60 kart Main, do 15 Extra i do 15 Side.')
 const tcg=dfCheck(groups,card,tcgFormat),g=dfCheck(groups,card,geneFormat)
 return {list:['#main',...groups.main,'#extra',...groups.extra,'!side',...groups.side].join('\n'),tcg:tcg.ok,points:g.ok?g.points.total:null,
  issue:tcg.problems[0]?.text,gIssue:g.problems[0]?.text}
}
function formats(d){
 try{
  const {tcg,points}=inspect(d.list)
  return {...d,tcg,points,studioOnly:Number(!tcg&&points===null)}
 }catch{return {...d,tcg:false,points:null,studioOnly:1}}
}
const builtins=[...presets,starter].map(formats).map(({id,tcg,points})=>({id,tcg,points}))
function rules(data){
 return data.ruleset==='genesys'?{ruleset:'genesys',cap:data.cap,date:data.date}:{ruleset:'tcg'}
}
const lifetime=6*3600000
function present(row,uid){
 const {code,rev,data,host,expires}=row
 const {nick,solo,stage,first,actor,winner,views,seed,lists,moves}=data
 const owner=host===uid
 const seat=solo?actor:owner?0:1
 return {...rules(data),code,rev,nick,solo,stage,first,actor,winner,owner,seat,expires,steps:moves.length,invalidSet:data.invalidSet===seat,view:views?.[seat]||null,ownList:lists[seat],
  ...(stage==='sync'&&owner?{job:{...rules(data),lists,seed,first,moves,code,rev}}:{})}
}
async function run(req){
 const uid=req.headers.get('oai-authenticated-user-id')
 check(uid,'Zaloguj się do ChatGPT, aby wejść na arenę.',401)
 check(req.headers.get('x-arena')==='1'&&(!req.headers.get('sec-fetch-site')||req.headers.get('sec-fetch-site')==='same-origin'),'Otwórz arenę w nowej karcie.',403)
 check(req.headers.get('content-type')?.startsWith('application/json')&&Number(req.headers.get('content-length')||0)<1800000)
 const body=await req.text()
 check(body.length<1750000)
 const a=JSON.parse(body),now=Date.now()
 const sql=(q,...v)=>env.DB.prepare(q).bind(...v)
 await env.DB.prepare('CREATE TABLE IF NOT EXISTS mcp_builtin_decks(id TEXT PRIMARY KEY, updated INTEGER NOT NULL, payload TEXT NOT NULL)').run()
 const shared=(await sql('SELECT payload FROM mcp_builtin_decks ORDER BY id').all()).results.flatMap(row=>{try{const d=JSON.parse(row.payload);inspect(d.list);return [{...d,style:'mcp'}]}catch{return []}})
 check(['save','draftSave'].includes(a.op)||body.length<110000)
 const scope=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(uid)))).map(n=>n.toString(16).padStart(2,'0')).join('').slice(0,24)
 if(a.scope!==undefined)check(a.scope===scope,'Zmieniono konto. Odśwież stronę.',403)
 const owned=async id=>presets.find(p=>p.id===id)||shared.find(p=>p.id===id)||await sql('SELECT id,name,list,changed,studio_only AS studioOnly FROM decks WHERE owner=? AND id=?',uid,id).first()
 const deck=async (id,room)=>{
  const d=room.ruleset==='genesys'&&id===starter.id?starter:await owned(id)
  check(d,'Wybierz dostępną talię.',404)
  const {tcg,points,issue,gIssue}=inspect(d.list)
  if(room.ruleset==='genesys')check(room.date===genesys.date,'Lista punktów zmieniła się. Utwórz nowy pokój.',409)
  if(room.ruleset==='genesys'){
   check(points!==null,'Genesys · '+gIssue)
   check(points<=room.cap,'Genesys · '+points+' pkt, limit pokoju '+room.cap+' pkt.')
  }else check(tcg,'TCG · '+issue)
  return d.list
 }
 const list=async(savedId)=>{
  const decks=(await sql('SELECT id,name,list,changed,studio_only AS studioOnly FROM decks WHERE owner=? ORDER BY changed DESC',uid).all()).results
  const rooms=(await sql('SELECT code,rev,host,data,expires FROM rooms WHERE (host=? OR guest=?) AND expires>? ORDER BY expires DESC LIMIT 20',uid,uid,now).all()).results
  return send({scope,savedId,builtins,shared:shared.map(formats),genesysDate:genesys.date,decks:decks.map(formats),rooms:rooms.map(r=>{const d=JSON.parse(r.data);return {...rules(d),code:r.code,nick:d.nick,stage:d.stage,solo:d.solo}}).filter(x=>x.stage!=='end')})
 }
 if(a.op==='home')return list()
 const outdated='W innej karcie lub na innym urządzeniu zapisano nowszą wersję. Zachowaj kopię i odśwież stronę.'
 if(a.op==='drafts'){
  const row=await sql('SELECT data,changed FROM drafts WHERE owner=?',uid).first()
  return send(row||{data:'[]',changed:0})
 }
 if(a.op==='draftSave'){
  check(typeof a.data==='string'&&a.data.length<250000&&Array.isArray(JSON.parse(a.data))&&Number.isSafeInteger(a.changed),'Szkice mogą zajmować łącznie do 250 KB.')
  const changed=Math.max(now,a.changed+1)
  const x=a.changed
   ?await sql('UPDATE drafts SET data=?,changed=? WHERE owner=? AND changed=?',a.data,changed,uid,a.changed).run()
   :await sql('INSERT OR IGNORE INTO drafts(owner,data,changed) VALUES(?,?,?)',uid,a.data,changed).run()
  check(x.meta.changes,outdated,409)
  return send({changed})
 }
 if(a.op==='study'){
  check(typeof a.id==='string')
  const row=await sql('SELECT study,changed FROM decks WHERE owner=? AND id=?',uid,a.id).first()
  check(row&&row.changed===a.changed,outdated,409)
  return send(row)
 }
 if(a.op==='save'||a.op==='delete'){
  let id=a.id
  if(id){
   check(typeof id==='string'&&!presets.some(p=>p.id===id)&&!shared.some(p=>p.id===id)&&await owned(id),'Możesz zmieniać tylko własne talie.',403)
   check(Number.isSafeInteger(a.changed),outdated,409)
  }
  if(a.op==='delete'){
   check(id)
   const x=await sql('DELETE FROM decks WHERE id=? AND owner=? AND changed=?',id,uid,a.changed).run()
   check(x.meta.changes,outdated,409)
   return list()
  }
  const name=label(a.name,80),study=a.study??null
  check(name,'Podaj nazwę talii.')
  check(study===null||typeof study==='string'&&study.length>0&&study.length<1500000&&/^[a-zA-Z0-9+/=]+$/.test(study),'Za duża analiza. Zachowaj ją lokalnie.')
  let ydk,studioOnly=0
  try{
   const result=inspect(a.list)
   check(result.tcg||result.points!==null,result.issue||result.gIssue)
   ydk=result.list
  }catch(e){
   if(!study)throw e
   check(typeof a.list==='string'&&a.list.length<=16000&&/^#main\n(?:\d{1,9}\n)*#extra\n(?:\d{1,9}\n)*!side(?:\n\d{1,9})*$/.test(a.list))
   ydk=a.list;studioOnly=1
  }
  const changed=id?Math.max(now,a.changed+1):now
  if(id){
   const x=await sql('UPDATE decks SET name=?,list=?,changed=?,study=?,studio_only=? WHERE id=? AND owner=? AND changed=?',name,ydk,changed,study,studioOnly,id,uid,a.changed).run()
   check(x.meta.changes,outdated,409)
  }else{
   id=crypto.randomUUID()
   const x=await sql('INSERT INTO decks(id,owner,name,list,changed,study,studio_only) SELECT ?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM decks WHERE owner=?)<100',id,uid,name,ydk,changed,study,studioOnly,uid).run()
   check(x.meta.changes,'Limit 100 własnych talii.')
  }
  if(study)return send({id,changed,studioOnly})
  return list(id)
 }
 const nick=label(a.nick,22)||'Gracz'
 if(a.op==='create'){
  await sql('DELETE FROM rooms WHERE expires<=?',now).run()
  const code=random(12).map(x=>alphabet[x%32]).join(''),solo=a.solo===true
  const first=[0,1].includes(a.first)?a.first:random(1)[0]%2
  const {ruleset='tcg',cap=100}=a
  check(['tcg','genesys'].includes(ruleset),'Nieznany format pokoju.')
  if(ruleset==='genesys')check(Number.isSafeInteger(cap)&&cap>=0,'Podaj nieujemny, całkowity limit punktów.')
  const mode=rules({ruleset,cap,date:genesys.date})
  const data={...mode,nick:[nick],lists:[await deck(a.deck,mode)],solo,first,actor:first,stage:solo?'sync':'wait',seed:random(6),moves:[],winner:null}
  if(solo){data.nick.push('Gracz 2');data.lists.push(await deck(a.second,mode))}
  const expires=now+(solo?lifetime:1800000)
  const x=await sql('INSERT INTO rooms(code,host,rev,data,expires) SELECT ?,?,0,?,? WHERE (SELECT COUNT(*) FROM rooms WHERE host=?)<20',code,uid,JSON.stringify(data),expires,uid).run()
  check(x.meta.changes,'Zamknij starsze pokoje przed utworzeniem nowego.')
  return send(present({code,rev:0,data,host:uid,expires},uid))
 }
 const code=String(a.code||'').toUpperCase().replace(/[-\s]/g,'')
 check(/^[A-Z2-9]{12}$/.test(code),'Klucz ma 12 znaków.')
 const row=await sql('SELECT * FROM rooms WHERE code=? AND expires>?',code,now).first()
 check(row&&(['join','rules'].includes(a.op)||[row.host,row.guest].includes(uid)),'Nie ma takiego pokoju lub klucz wygasł.',404)
 const d=row.data=JSON.parse(row.data),host=row.host===uid,seat=d.solo?d.actor:host?0:1
 if(a.op==='rules'){
  check(d.stage==='wait'&&!row.guest,'Klucz jest już wykorzystany.',409)
  return send(rules(d))
 }
 if(a.op==='read'||(a.op==='join'&&(host||uid===row.guest))){
  if(a.op==='read'&&row.rev===a.rev)return send({same:true})
  return send(present(row,uid))
 }
 const conflict=()=>check(false,'Stan pokoju się zmienił. Odświeżam.',409)
 if(a.op==='join'){
  check(!row.guest&&d.stage==='wait','Klucz jest już wykorzystany.',409)
  d.lists.push(await deck(a.deck,d));d.nick.push(nick===d.nick[0]?nick+' 2':nick);row.guest=uid;d.stage='sync'
 }else{
  if(row.rev!==a.rev)conflict()
  if(a.op==='close'){
   check(host||d.stage==='end','Tylko gospodarz zamyka pokój.',403)
   const r=await sql('DELETE FROM rooms WHERE code=? AND rev=?',code,row.rev).run()
   if(!r.meta.changes)conflict()
   return send({closed:true})
  }
  check(d.stage!=='end'&&d.stage!=='wait','Rozgrywka nie jest aktywna.')
  if(a.op==='resign'){d.stage='end';d.winner=1-seat}
  else if(a.op==='move'){
   check(d.stage==='play'&&seat===d.actor,'Poczekaj na swoją decyzję.',403)
   const state=d.views[seat].state
   const target=a.target??null,declare=a.declare??null
   const indices=a.indices
   if(indices!=null){
    const multi=state.multi
    check(multi?.cut&&declare===null&&target===null&&Array.isArray(indices)&&indices.length>0&&indices.length>=multi.min&&indices.length<=multi.max&&new Set(indices).size===indices.length&&indices.every(i=>Number.isInteger(i)&&i>=0&&i<multi.cards.length),'Nieprawidłowy zestaw kart.')
   }else if(declare!==null)check(state.declare&&Number.isInteger(declare)&&declare>0&&declare<1e9,'Nieprawidłowa deklaracja.')
   else{
    check(Number.isInteger(a.pick)&&a.pick>=0&&a.pick<state.options.length,'Nieaktualne zagranie.')
    check(target===null||state.options[a.pick].targets?.includes(target),'Nieprawidłowy cel.')
   }
   check(d.moves.length<5000,'Osiągnięto limit decyzji.')
   delete d.invalidSet
   d.moves.push(indices?{indices}:{i:declare?null:a.pick,target,declare});d.stage='sync'
  }else if(a.op==='rejectSet'){
   check(host&&d.stage==='sync'&&d.moves.at(-1)?.indices,'Brak zestawu do poprawienia.',403)
   d.moves.pop();d.stage='play';d.invalidSet=d.actor
  }else if(a.op==='result'){
   check(host&&d.stage==='sync','Tylko komputer gospodarza obsługuje silnik.',403)
   const {sides,actor,winner}=a.result
   check([0,1].includes(actor)&&[0,1,2,null].includes(winner)&&sides.length===2&&sides.every(v=>Array.isArray(v.state?.options)&&v.view?.you&&v.view?.ai&&v.info&&Array.isArray(v.events)))
   d.views=sides;d.actor=actor;d.winner=winner;d.stage=winner===null?'play':'end'
  }else check(false)
 }
 row.expires=now+(d.stage==='end'?300000:lifetime)
 const r=await sql('UPDATE rooms SET data=?,guest=?,rev=rev+1,expires=? WHERE code=? AND rev=?',JSON.stringify(d),row.guest||null,row.expires,code,row.rev).run()
 if(!r.meta.changes)conflict()
 row.rev++
 return send(present(row,uid))
}
export async function POST(req){
 try{return await run(req)}catch(e){return send({error:e.status?e.message:'Nie udało się przetworzyć żądania.'},e.status||500)}
}
