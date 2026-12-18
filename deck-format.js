// Legalność talii w formacie TCG (lista F&L z wybranej daty) albo Genesys (punkty, bez potworów Link i Pendulum).
// Strona i Node: bez DOM, bez zegara i bez node:* (testy: deck-format.test.js). Listy w data/lists (update-lists.js, index.json);
// w stronie spakowane (dfPack w studio-build.js, odczyt dfLists).
// Pula kart jak w deck-editor.js (edPool): tylko karty wydane w TCG, bez żetonów i zapowiedzi; limit kopii liczony razem
// w Main + Extra + Side, dla wszystkich grafik tej samej karty.
export const DF_FORMATS=['tcg','genesys']
export const DF_NAMES={tcg:'TCG',genesys:'Genesys'}
export const DF_CAP=100
export const DF_SIZE={main:[40,60],extra:[0,15],side:[0,15]}
const DF_SECTIONS=['main','extra','side'],DF_LABEL={main:'Main Deck',extra:'Extra Deck',side:'Side Deck'}
const DF_EXTRA=0x4802040,DF_TOKEN=0x4000,DF_LINK=0x4000000,DF_PENDULUM=0x1000000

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
const dfCopiesWord=n=>n===1?'kopię':'kopie'

// Format przeczytany raz (dfCheck i edytor): {format, list, cap, until, released, date} → gotowy obiekt.
export function dfFormat(fmt={}){
 if(fmt.ready)return fmt
 const format=fmt.format||'tcg'
 if(!DF_FORMATS.includes(format))throw Error('Nieznany format talii: '+format)
 const genesys=format==='genesys'
 const list=genesys?dfPoints(fmt.list):dfLflist(fmt.list)
 const cap=genesys?Number(fmt.cap??list.cap??DF_CAP):null
 if(genesys&&!(Number.isInteger(cap)&&cap>=0))throw Error('Limit punktów Genesys musi być liczbą całkowitą ≥ 0')
 return {ready:true,format,genesys,list,cap,until:fmt.until||null,released:fmt.released?dfReleased(fmt.released):null,date:fmt.date||list.date||null,
  name:genesys?list.name+' (limit '+cap+' pkt)':list.name}
}
// Dopisek do zapowiedzi (cards.js: c.upcoming): „premiera TCG 28.01.2027”, „tylko OCG” albo pusty.
export function dfUpcomingNote(c){
 const u=c?.upcoming
 return u?.tcg?'premiera TCG '+dfDay(u.tcg):u?.ocgOnly?'tylko OCG':''
}
// Powód dla zapowiedzi (ot 0x100): nielegalna przed wydaniem w TCG, do talii tylko z „Pozwól na karty nielegalne”.
export function dfUpcomingReason(c){
 const note=dfUpcomingNote(c)
 return 'zapowiedź, jeszcze niewydana w TCG'+(note?' ('+note+')':'')
}
// Czy karta może grać w formacie (bez limitu kopii i sekcji): {kind,reason} albo null. key: kod bazowy (alias).
// kind upcoming: zapowiedź; w talii nielegalnej liczy się jak zwykła karta (limit kopii, sekcja, punkty Genesys).
export function dfCardIssue(c,key,f){
 if(!c)return {kind:'unknown',reason:'brak w bazie kart'}
 if(c.type&DF_TOKEN)return {kind:'pool',reason:'żeton, poza pulą TCG'}
 if(c.ot&0x100)return {kind:'upcoming',reason:dfUpcomingReason(c)}
 if(!(c.ot&2))return {kind:'pool',reason:'karta tylko z OCG, poza pulą TCG'}
 const when=f.released&&f.until&&(f.released.get(key)??f.released.get(c.code))
 if(when&&when>=f.until)return {kind:'unreleased',reason:'wydana w TCG '+when+', po okresie listy '+f.list.name+' (obowiązywała do '+f.until+')'}
 if(f.genesys){
  if(c.type&DF_LINK)return {kind:'genesys',reason:'potwór Link, zakazany w Genesys'}
  if(c.type&DF_PENDULUM)return {kind:'genesys',reason:'potwór Pendulum, zakazany w Genesys'}
 }else if(f.list.limits.get(key)===0)return {kind:'banned',reason:'zakazana na liście '+f.list.name}
 return null
}
// Najwięcej kopii w Main + Extra + Side: Genesys zawsze 3, TCG według listy.
export function dfLimit(key,f){return f.genesys?3:f.list.limits.get(key)??3}
// Punkty Genesys jednej kopii (0, gdy karta nie ma punktów); w TCG null. c: karta; zapowiedź szuka też pod oficjalnym kodem.
export function dfCardPoints(key,id,f,c){
 if(!f.genesys)return null
 const p=f.list.points
 return p.get(key)??p.get(+id)??(c?.upcoming?.code?p.get(c.upcoming.code):undefined)??0
}

// Sprawdza talię {main,extra,side} wobec formatu. db: kod → karta (name, type, ot, alias, code) albo funkcja kod → karta.
// fmt: {format:'tcg'|'genesys', list, cap, until, released} albo wynik dfFormat
//   list: treść lflist (TCG) albo lista punktów (Genesys), także już przeczytana (dfLflist / dfPoints);
//   cap: limit punktów Genesys (domyślnie z listy, standardowo 100; dozwolone 0);
//   until: koniec okresu listy (data następnej, wyłącznie); z released wyklucza karty wydane w TCG od tego dnia.
// Wynik: {format,name,ok,problems:[{kind,section,code,name,reason,text}],points:{total,cap,cards}|null}.
// kind: unknown | pool | upcoming | unreleased | banned | genesys | section | limit | copies | points | size.
export function dfCheck(deck,db,fmt={}){
 const f=dfFormat(fmt),genesys=f.genesys
 const get=typeof db==='function'?db:id=>db?.[id]||null
 const same=id=>{const c=get(id);return c?c.alias||c.code||+id:+id}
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
  const key=same(id),issue=dfCardIssue(c,key,f)
  if(issue){add(issue.kind,section,id,issue.reason);if(issue.kind!=='upcoming')continue}
  if(issue&&genesys&&c.type&(DF_LINK|DF_PENDULUM)){add('genesys',section,id,'potwór '+(c.type&DF_LINK?'Link':'Pendulum')+', zakazany w Genesys');continue}
  if(section!=='side'&&!!(c.type&DF_EXTRA)!==(section==='extra'))add('section',section,id,section==='extra'?'nie należy do Extra Decku':'potwór z Extra Decku leży w Main Decku')
  counts.set(key,(counts.get(key)||0)+1)
  if(genesys){const p=dfCardPoints(key,id,f,c);if(p)scored.set(key,p)}
 }
 for(const [key,n] of counts){
  const limit=dfLimit(key,f)
  if(n<=limit)continue
  if(limit===3)add('copies',null,key,'najwyżej 3 kopie, w talii '+n+' (Main + Extra + Side)')
  else add('limit',null,key,'lista '+f.list.name+' pozwala na '+limit+' '+dfCopiesWord(limit)+', w talii '+n+' (Main + Extra + Side)')
 }
 let points=null
 if(genesys){
  const cards=[...scored].map(([code,p])=>({code,name:get(code)?.name||'#'+code,points:p,copies:counts.get(code),total:p*counts.get(code)}))
   .sort((a,b)=>b.total-a.total||a.name.localeCompare(b.name,'en'))
  const total=cards.reduce((s,c)=>s+c.total,0)
  points={total,cap:f.cap,cards}
  if(total>f.cap)add('points',null,null,'Genesys: '+total+' pkt, limit '+f.cap+' pkt (Main + Extra + Side)')
 }
 for(const section of DF_SECTIONS){
  const n=(deck?.[section]||[]).length,[min,max]=DF_SIZE[section]
  if(n<min||n>max)add('size',section,null,DF_LABEL[section]+': '+n+' kart, wymagane '+(min?min+'–'+max:'najwyżej '+max))
 }
 return {format:f.format,name:f.name,ok:!out.length,problems:out,points}
}
// Licznik punktów talii: „87 / 100 pkt”; over: o ile przekroczony limit (0, gdy mieści się w limicie).
export function dfPointsText(points){
 if(!points)return null
 const over=Math.max(0,points.total-points.cap)
 return {text:points.total+' / '+points.cap+' pkt',over,label:'Punkty Genesys: '+points.total+' z '+points.cap+(over?', ponad limit o '+over:'')}
}

// ───── Listy w stronie i wybór listy ─────
// Pakiet list do strony (studio-build.js, gzip + base64): bez komentarzy z nazwami kart. read: plik względem data/lists.
export function dfPack(index,read){
 const text=t=>String(t).split(/\r?\n/).filter(l=>/^(!|\d)/.test(l)).map(l=>l.replace(/\s*--.*$/,'').trim()).join('\n')
 return {version:1,default:index.default,
  tcg:index.tcg.map(e=>({date:e.date,until:e.until,name:e.name,text:text(read(e.file))})),
  genesys:index.genesys.map(e=>{const d=JSON.parse(read(e.file));return {date:e.date,until:e.until,name:e.name,cap:d.cap??DF_CAP,points:d.points}}),
  released:{dates:JSON.parse(read(index.released)).dates}}
}
// Listy z pakietu (albo z indeksu i plików w Node): wpisy od najstarszej, lista po dacie (przeczytana raz), daty wydania TCG.
export function dfLists(pack){
 const cache=new Map()
 let released=null
 const entries=format=>pack?.[format]||[]
 const entry=(format,date)=>entries(format).find(e=>e.date===date)||null
 return {default:pack.default,entries,entry,
  list(format,date){
   const e=entry(format,date),key=format+'|'+date
   if(!e)return null
   if(!cache.has(key))cache.set(key,format==='genesys'?dfPoints({name:e.name,date:e.date,cap:e.cap,points:e.points}):dfLflist(e.text))
   return cache.get(key)
  },
  released(){return released??=dfReleased(pack.released)}}
}
export function dfDay(date){const [y,m,d]=String(date).split('-');return d+'.'+m+'.'+y}
const dfDayBefore=date=>{const [y,m,d]=date.split('-').map(Number),t=new Date(Date.UTC(y,m-1,d-1));return t.toISOString().slice(0,10)}
// Zasady talii zapisane razem z nią: {format, date, cap}. Talia bez nich (starsza) to TCG z domyślną listą; nieznana data → domyślna.
export function dfRules(rules,lists){
 const format=DF_FORMATS.includes(rules?.format)?rules.format:'tcg'
 const date=lists.entry(format,rules?.date)?rules.date:lists.default[format]
 if(format!=='genesys')return {format,date}
 const cap=Number.isInteger(rules?.cap)&&rules.cap>=0?rules.cap:DF_CAP
 return {format,date,cap}
}
// Format do dfCheck / edPool dla zasad talii.
export function dfFormatOf(rules,lists){
 const r=dfRules(rules,lists),e=lists.entry(r.format,r.date)
 return dfFormat({format:r.format,list:lists.list(r.format,r.date),cap:r.cap,until:e.until,released:lists.released(),date:r.date})
}
// Daty list formatu do listy rozwijanej, od najnowszej. today: bieżąca data 'RRRR-MM-DD' (z zewnątrz, bez zegara w module).
// Lista ogłoszona na przyszłość: „obowiązuje od DD.MM.RRRR”, dopóki ta data nie minie; lista obowiązująca dziś: „obowiązuje teraz”.
export function dfChoices(entries,today){
 const now=dfPick(entries,today)
 return entries.slice().reverse().map(e=>({date:e.date,name:e.name,future:e.date>today,now:e===now,
  label:e.date+' · '+(e.date>today?'obowiązuje od '+dfDay(e.date):e===now?'obowiązuje teraz':'do '+dfDay(dfDayBefore(e.until)))}))
}
// Domyślna lista formatu (najnowsza, także ogłoszona na przyszłość) i dopisek do niej.
export function dfDefault(lists,format,today){
 const date=lists.default[format]
 return {date,note:date>today?'obowiązuje od '+dfDay(date):dfPick(lists.entries(format),today)?.date===date?'obowiązuje teraz':''}
}
// Nazwa formatu z datą do oznaczeń: „Genesys (21.12.2026)”, przy innym limicie punktów z limitem.
export function dfLabel(rules){
 return DF_NAMES[rules.format]+' ('+dfDay(rules.date)+(rules.format==='genesys'&&rules.cap!==DF_CAP?', limit '+rules.cap+' pkt':'')+')'
}
