// Legalność talii w formacie TCG (lista F&L z wybranej daty) albo Genesys (punkty, bez potworów Link i Pendulum).
// Strona i Node: bez DOM i bez node:* (testy: deck-format.test.js). Listy w data/lists (update-lists.js, index.json).
// Pula kart jak w deck-editor.js (edPool): tylko karty wydane w TCG, bez żetonów i zapowiedzi; limit kopii liczony razem
// w Main + Extra + Side, dla wszystkich grafik tej samej karty.
export const DF_FORMATS=['tcg','genesys']
export const DF_CAP=100
export const DF_SIZE={main:[40,60],extra:[0,15],side:[0,15]}
const DF_SECTIONS=['main','extra','side'],DF_LABEL={main:'Main Deck',extra:'Extra Deck',side:'Side Deck'}
const EXTRA=0x4802040,TOKEN=0x4000,LINK=0x4000000,PENDULUM=0x1000000

// Plik lflist (EDOPro): „!nazwa”, potem „kod limit”.
export function dfLflist(text){
 if(text?.limits instanceof Map)return text
 const s=String(text||'')
 return {name:(/^!(.+)/m.exec(s)?.[1]||'TCG').trim(),limits:new Map([...s.matchAll(/^(\d+)\s+([0123])\b/gm)].map(m=>[+m[1],+m[2]]))}
}
// Lista punktów Genesys (data/lists/genesys/*.json): {name, date, cap, points:{kod:punkty}}.
export function dfPoints(data){
 if(data?.points instanceof Map)return data
 const d=typeof data==='string'?JSON.parse(data):data||{}
 return {name:d.name||'Genesys',date:d.date||null,cap:d.cap??DF_CAP,points:new Map(Object.entries(d.points||{}).map(([k,v])=>[+k,+v]))}
}
// Daty wydania TCG (data/lists/released-tcg.json): kod → 'RRRR-MM-DD'.
export function dfReleased(data){
 if(data instanceof Map)return data
 const d=typeof data==='string'?JSON.parse(data):data||{},out=new Map()
 for(const [date,codes] of Object.entries(d.dates||{}))for(const c of codes)out.set(+c,date)
 return out
}
// Lista obowiązująca w dniu date ('RRRR-MM-DD') z pozycji indeksu (index.tcg albo index.genesys), albo null.
export function dfPick(entries,date){
 let best=null
 for(const e of entries||[])if(e.date<=date&&(!best||e.date>best.date))best=e
 return best
}
const copiesWord=n=>n===1?'kopię':'kopie'

// Sprawdza talię {main,extra,side} wobec formatu. db: kod → karta (name, type, ot, alias, code) albo funkcja kod → karta.
// fmt: {format:'tcg'|'genesys', list, cap, until, released}
//   list: treść lflist (TCG) albo lista punktów (Genesys), także już przeczytana (dfLflist / dfPoints);
//   cap: limit punktów Genesys (domyślnie z listy, standardowo 100; dozwolone 0);
//   until: koniec okresu listy (data następnej, wyłącznie); z released wyklucza karty wydane w TCG od tego dnia.
// Wynik: {format,name,ok,problems:[{kind,section,code,name,reason,text}],points:{total,cap,cards}|null}.
// kind: unknown | pool | unreleased | banned | genesys | section | limit | copies | points | size.
export function dfCheck(deck,db,fmt={}){
 const format=fmt.format||'tcg'
 if(!DF_FORMATS.includes(format))throw Error('Nieznany format talii: '+format)
 const get=typeof db==='function'?db:id=>db?.[id]||null
 const same=id=>{const c=get(id);return c?c.alias||c.code||+id:+id}
 const genesys=format==='genesys'
 const list=genesys?dfPoints(fmt.list):dfLflist(fmt.list)
 const cap=genesys?Number(fmt.cap??list.cap??DF_CAP):null
 if(genesys&&!(Number.isInteger(cap)&&cap>=0))throw Error('Limit punktów Genesys musi być liczbą całkowitą ≥ 0')
 const released=fmt.released?dfReleased(fmt.released):null,until=fmt.until||null
 const out=[],seen=new Set()
 const add=(kind,section,code,reason)=>{
  const key=kind+'|'+code+'|'+(kind==='limit'||kind==='copies'?'':section)
  if(seen.has(key))return
  seen.add(key)
  const c=code==null?null:get(code),name=code==null?null:c?.name||'#'+code
  out.push({kind,section,code:code??null,name,reason,text:(name?name+(c?' ('+code+')':'')+': ':'')+reason})
 }
 const counts=new Map(),scored=new Map()
 for(const section of DF_SECTIONS)for(const raw of deck?.[section]||[]){
  const id=Number(raw),c=get(id)
  if(!c){add('unknown',section,id,'brak w bazie kart (kod '+id+')');continue}
  if(c.type&TOKEN){add('pool',section,id,'żeton, poza pulą TCG');continue}
  if(c.ot&0x100){add('pool',section,id,'zapowiedź, jeszcze niewydana w TCG');continue}
  if(!(c.ot&2)){add('pool',section,id,'karta tylko z OCG, poza pulą TCG');continue}
  const key=same(id)
  const when=released&&until&&(released.get(key)??released.get(id))
  if(when&&when>=until){add('unreleased',section,id,'wydana w TCG '+when+', po okresie listy '+list.name+' (obowiązywała do '+until+')');continue}
  if(genesys){
   if(c.type&LINK){add('genesys',section,id,'potwór Link, zakazany w Genesys');continue}
   if(c.type&PENDULUM){add('genesys',section,id,'potwór Pendulum, zakazany w Genesys');continue}
  }else if(list.limits.get(key)===0){add('banned',section,id,'zakazana na liście '+list.name);continue}
  if(section!=='side'&&!!(c.type&EXTRA)!==(section==='extra'))add('section',section,id,section==='extra'?'nie należy do Extra Decku':'potwór z Extra Decku leży w Main Decku')
  counts.set(key,(counts.get(key)||0)+1)
  if(genesys){const p=list.points.get(key)??list.points.get(id)??0;if(p)scored.set(key,p)}
 }
 for(const [key,n] of counts){
  const limit=genesys?3:list.limits.get(key)??3
  if(n<=limit)continue
  if(limit===3)add('copies',null,key,'najwyżej 3 kopie, w talii '+n+' (Main + Extra + Side)')
  else add('limit',null,key,'lista '+list.name+' pozwala na '+limit+' '+copiesWord(limit)+', w talii '+n+' (Main + Extra + Side)')
 }
 let points=null
 if(genesys){
  const cards=[...scored].map(([code,p])=>({code,name:get(code)?.name||'#'+code,points:p,copies:counts.get(code),total:p*counts.get(code)}))
   .sort((a,b)=>b.total-a.total||a.name.localeCompare(b.name,'en'))
  const total=cards.reduce((s,c)=>s+c.total,0)
  points={total,cap,cards}
  if(total>cap)add('points',null,null,'Genesys: '+total+' pkt, limit '+cap+' pkt (Main + Extra + Side)')
 }
 for(const section of DF_SECTIONS){
  const n=(deck?.[section]||[]).length,[min,max]=DF_SIZE[section]
  if(n<min||n>max)add('size',section,null,DF_LABEL[section]+': '+n+' kart, wymagane '+(min?min+'–'+max:'najwyżej '+max))
 }
 return {format,name:genesys?list.name+' (limit '+cap+' pkt)':list.name,ok:!out.length,problems:out,points}
}
