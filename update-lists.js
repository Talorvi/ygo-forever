// Listy formatów dla kontroli talii (deck-format.js): historia F&L TCG i punktów Genesys (TCG, nie OCG) w data/lists.
// Uruchamiane tylko przy aktualizacji danych; aplikacja i studio.html czytają gotowe pliki bez sieci.
//   node update-lists.js --fetch <dir>   pobiera brakujące źródła do <dir> (Neuron, strona Genesys, Wayback, blog Konami, YGOPRODeck);
//                                        przy każdej aktualizacji nowy katalog, bo pobrane już pliki są pomijane
//   node update-lists.js --from <dir>    buduje data/lists/tcg/*.lflist.conf, data/lists/genesys/*.json, index.json, released-tcg.json
// Źródła:
//   TCG: oficjalna baza Neuron, lista rozwijana dat obowiązywania i pełna lista dla każdej daty (nazwa + cid Konami).
//   Genesys: oficjalna strona yugioh-card.com/en/genesys (tylko bieżąca lista, bez daty), jej snapshoty w Wayback Machine
//   i wpisy bloga Konami z listami zmian i datami wejścia w życie (tabela GENESYS niżej).
//   Kody kart: YGOPRODeck cardinfo.php?misc=yes (konami_id, nazwa TCG, data wydania TCG) i baza kart programu (cards.js).
import {readFileSync,writeFileSync,existsSync,mkdirSync,readdirSync,rmSync,statSync} from 'node:fs'
import {join} from 'node:path'
import {gunzipSync} from 'node:zlib'
import {ids,card} from './cards.js'

const arg=name=>{const i=process.argv.indexOf(name);return i<0?null:process.argv[i+1]}
const NEURON='https://www.db.yugioh-card.com/yugiohdb/forbidden_limited.action?request_locale=en'
const PAGE='https://www.yugioh-card.com/en/genesys/'
const BLOG='https://yugiohblog.konami.com/'
const YGOPRODECK='https://db.ygoprodeck.com/api/v7/cardinfo.php?misc=yes'
// Aktualizacje punktów Genesys (TCG) z bloga Konami: data ogłoszenia, data obowiązywania podana we wpisie (albo null:
// wpis jej nie podaje, przyjmujemy dzień ogłoszenia) i rodzaj wpisu (zmiany „a->b” albo punkty nowych kart „-> b”).
// Listy przed pierwszą aktualizacją (start formatu) są stanami oficjalnej strony z Wayback Machine (snap).
const GENESYS=[
 {snap:'20250922161034',note:'najstarszy snapshot oficjalnej strony; dzień ogłoszenia formatu niepotwierdzony'},
 {snap:'20250924222131',note:'zmiany na stronie bez wpisu na blogu; data = dzień snapshotu'},
 {snap:'20251001050047',note:'zmiany na stronie bez wpisu na blogu; data = dzień snapshotu'},
 {post:'2025/genesys/october-27-2025-genesys-points-update/',announced:'2025-10-27',effective:'2025-10-27',why:'„Here are today’s changes”'},
 {post:'2025/genesys/genesys-december-points-update/',announced:'2025-12-15',effective:'2025-12-15',why:'„Here are today’s changes”'},
 {post:'2026/genesys/burst-protocol-pre-release-points/',announced:'2026-01-29',effective:null,why:'punkty nowych kart przed Premiere „this weekend”'},
 {post:'2026/genesys/genesys-march-points-update/',announced:'2026-03-05',effective:'2026-03-05',why:'„Here are today’s changes”'},
 {post:'2026/genesys/blazing-dominion-genesys-points-update/',announced:'2026-04-30',effective:null,why:'punkty nowych kart'},
 {post:'2026/genesys/genesys-june-points-update/',announced:'2026-06-08',effective:'2026-06-08',why:'zmiany ogłoszone razem z artykułem'},
 {post:'2026/genesys/chaos-origins-glorious-gallery-points-update/',announced:'2026-06-22',effective:null,why:'punkty nowych kart'},
 {post:'2026/genesys/post-genesys-championships-august-points-update/',announced:'2026-07-30',effective:'2026-08-03',why:'„will take effect on Monday” (wpis z czwartku 30.07)'},
 {post:'2026/genesys/magnificent-monsters-points-update/',announced:'2026-08-24',effective:null,why:'punkty nowych kart'},
 {post:'2026/genesys/beyond-the-brave-initial-genesys-points/',announced:'2026-09-22',effective:null,why:'punkty nowych kart, Premiere tydzień później',plain:true},
 {post:'2026/genesys/genesys-big-1st-anniversary-update/',announced:'2026-10-05',effective:null,why:'„This latest point list”'},
 {post:'2026/genesys/magnificent-maestros-points-update/',announced:'2026-11-10',effective:'2026-11-13',why:'„release date and legality date … Friday, November 13”'},
 {post:'2026/genesys/glorious-victors-points-update/',announced:'2026-11-22',effective:'2026-12-04',why:'„releasing December 4th! These cards will be legal …”'},
 {post:'2026/genesys/december-genesys-points-update/',announced:'2026-12-17',effective:'2026-12-21',why:'„will go into effect on Monday, December 21st”'},
]

// Literówki i skróty z wpisów bloga oraz zapis „O7” zamiast „Ω7” na stronie → nazwy kart TCG.
const ALIAS={
 'All 6 Barrier Statues':['Barrier Statue of the Abyss','Barrier Statue of the Drought','Barrier Statue of the Heavens','Barrier Statue of the Inferno','Barrier Statue of the Stormwinds','Barrier Statue of the Torrent'],
 'Gem-Knight Lapis Lazuli':['Gem-Knight Lady Lapis Lazuli'],'Exosister Mikalis':['Exosister Mikailis'],'Ichika Sayori-Hime':['Ichiki Sayori-Hime'],
 'Union Hanger':['Union Hangar'],'Clown Crew Matinee Operactics':['Clown Crew Matinee Operatics'],'The Phantom Knights of Doomed Sorelet':['The Phantom Knights of Doomed Soleret'],
 'Hideout in the Sky, Columb':['Hideout in the Sky, Coulomb'],'Mikumari the Barrier Ashtra':['Mikumari the Banisher Ashtra'],'Incredible Eccelsia, the Virtuous':['Incredible Ecclesia, the Virtuous'],
 'Exstellarknight Constellar Ptolemy O7':['Exstellarknight Constellar Ptolemy Ω7'],
}
const UA='Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36'
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
const text=f=>{const b=readFileSync(f);return (b[0]===0x1f&&b[1]===0x8b?gunzipSync(b):b).toString('utf8')}
async function download(url,file,pause,min=4000){
 if(existsSync(file)&&readFileSync(file).length>min)return
 for(let i=0;i<4;i++){
  const r=await fetch(url,{headers:{'user-agent':UA},signal:AbortSignal.timeout(150000)}).catch(e=>({ok:false,status:e.message}))
  const body=r.ok?Buffer.from(await r.arrayBuffer()):null
  if(body&&body.length>min){writeFileSync(file,body);console.log('pobrano',url);await sleep(pause);return}
  console.log('ponawiam',url,r.status)
  await sleep(pause*(i+2)*2)
 }
 throw Error('Nie udało się pobrać '+url)
}
async function fetchAll(dir){
 for(const d of ['neuron','wayback','blog'])mkdirSync(join(dir,d),{recursive:true})
 await download(NEURON,join(dir,'neuron/index.html'),1500)
 for(const d of neuronDates(dir))await download(NEURON+'&forbiddenLimitedDate='+d,join(dir,'neuron',d+'.html'),1500)
 await download(PAGE,join(dir,'genesys.html'),1000)
 for(const g of GENESYS){
  if(g.snap)await download('https://web.archive.org/web/'+g.snap+'id_/'+PAGE,join(dir,'wayback',g.snap+'.html'),12000)
  if(g.post)await download(BLOG+g.post,join(dir,'blog',slug(g.post)+'.html'),1500)
 }
 // Snapshoty do kontroli list zbudowanych z bloga: spis z CDX, jeden na zmianę treści.
 const cdx=join(dir,'wayback/cdx.json')
 if(!existsSync(cdx))await download('https://web.archive.org/cdx/search/cdx?url=yugioh-card.com/en/genesys/&output=json&fl=timestamp,digest&filter=statuscode:200&collapse=digest',cdx,12000,100)
 for(const [ts] of JSON.parse(readFileSync(cdx,'utf8')).slice(1))await download('https://web.archive.org/web/'+ts+'id_/'+PAGE,join(dir,'wayback',ts+'.html'),12000).catch(e=>console.log(e.message))
 await download(YGOPRODECK,join(dir,'ygoprodeck.json'),1000)
}
const slug=p=>p.replace(/\/$/,'').split('/').pop()
const neuronDates=dir=>[...text(join(dir,'neuron/index.html')).matchAll(/<option value="(\d{4}-\d\d-\d\d)"/g)].map(m=>m[1]).sort()

// ───── Nazwy kart → kody ─────
const ent=s=>s.replace(/&#(\d+);?/g,(m,n)=>String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);?/gi,(m,n)=>String.fromCodePoint(parseInt(n,16)))
 .replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&gt;/g,'>').replace(/&lt;/g,'<').replace(/&nbsp;/g,' ').replace(/&amp;/g,'&')
const norm=s=>ent(s).normalize('NFKD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[‐-―−]/g,'-').replace(/[‘’\u0060´]/g,"'")
 .replace(/^["“”]+(.*?)["“”]+$/,'$1').replace(/[“”]/g,'"').replace(/\s*-\s*/g,'-').replace(/\s+/g,' ').trim()
const loose=s=>norm(s).replace(/[^a-z0-9Øø]/g,'')
// Ostatnia próba: same litery ASCII (snapshoty z Wayback mają czasem zepsute „Ø”).
const ascii=s=>norm(s).replace(/[^a-z0-9]/g,'')
function cardNames(api){
 const base=new Map(),byKonami=new Map(),released=new Map(),exact=new Map(),rough=new Map(),bare=new Map()
 const root=id=>{const c=card(id);return c?(c.alias||c.code):id}
 const put=(map,key,id)=>{const s=map.get(key)||new Set();s.add(id);map.set(key,s)}
 for(const c of api.data){
  const m=c.misc_info?.[0]||{},id=root(c.id)
  base.set(c.id,id)
  if(m.konami_id)byKonami.set(+m.konami_id,id)
  if(m.formats?.includes('TCG')&&m.tcg_date){const d=released.get(id);if(!d||m.tcg_date<d)released.set(id,m.tcg_date)}
  if(c.type==='Token')continue
  put(exact,norm(c.name),id);put(rough,loose(c.name),id);put(bare,ascii(c.name),id)
 }
 // Baza programu: nazwy TCG z cards.js (także karty, których YGOPRODeck nie ma).
 for(const id of ids()){
  const c=card(id)
  if(!c||c.type&0x4000)continue
  const r=c.alias||c.code
  if(!exact.has(norm(c.name)))put(exact,norm(c.name),r)
  if(!rough.has(loose(c.name)))put(rough,loose(c.name),r)
  if(!bare.has(ascii(c.name)))put(bare,ascii(c.name),r)
 }
 const find=name=>{
  for(const [map,key] of [[exact,norm(name)],[rough,loose(name)],[bare,ascii(name)]]){
   const s=map.get(key)
   if(s?.size===1)return [...s][0]
   if(s?.size>1)return {ambiguous:[...s]}
  }
  return null
 }
 return {find,byKonami,released,root}
}

// ───── TCG z Neuron ─────
function neuronList(html){
 const part=(id,next)=>{const a=html.indexOf('id="'+id+'"'),b=html.indexOf('id="'+next+'"',a);return a<0?'':html.slice(a,b<0?undefined:b)}
 const rows=s=>[...s.matchAll(/<span class="name">([^<]*)<\/span>\s*<input type="hidden" class="link_value" value="[^"]*cid=(\d+)"/g)].map(m=>({name:ent(m[1]).trim(),cid:+m[2]}))
 const count=s=>+(/class="mai">(\d+) Card/.exec(s)?.[1]??-1)
 const out={}
 for(const [key,id,next] of [[0,'list_forbidden','list_limited'],[1,'list_limited','list_semi_limited'],[2,'list_semi_limited','list_release_of_restricted']]){
  const s=part(id,next),r=rows(s)
  if(r.length!==count(s))throw Error('Neuron: '+id+' ma '+r.length+' wierszy, nagłówek mówi '+count(s))
  out[key]=r
 }
 return out
}

// ───── Genesys: strona i blog ─────
function pagePoints(html){
 const m=new Map()
 for(const r of html.matchAll(/<td class="column-1">([^]*?)<\/td>\s*<td class="column-2">([^]*?)<\/td>/g)){
  const name=ent(r[1].replace(/<[^>]*>/g,'')).trim(),p=ent(r[2].replace(/<[^>]*>/g,'')).trim()
  if(name&&/^\d+$/.test(p))m.set(name,+p)
 }
 if(m.size<400)throw Error('Strona Genesys: tylko '+m.size+' wierszy tabeli')
 return m
}
// Wiersze „Nazwa a->b” i „Nazwa -> b” (nowe karty; w części wpisów „Nazwa b”) z treści wpisu.
function blogChanges(html,plain){
 const a=html.indexOf('<!-- Post Date -->'),b=html.indexOf('Previous post',a)
 if(a<0||b<0)throw Error('Nierozpoznany układ wpisu bloga')
 const body=html.slice(a,b).replace(/<br\s*\/?>|<\/p>|<\/li>|<\/h\d>|<\/div>|<\/td>\s*<\/tr>/gi,'\n').replace(/<\/td>/gi,' ').replace(/<[^>]*>/g,'')
 const out=[]
 for(const line of ent(body).split('\n').map(s=>s.replace(/\s+/g,' ').trim())){
  let m=/^(.+?)\s+(?:(\d{1,3})\s*)?-\s*>\s*(\d{1,3})$/.exec(line)
  if(!m&&plain&&(m=/^(.{2,70}?)\s+(\d{1,3})$/.exec(line))){out.push({name:m[1],from:null,to:+m[2],plain:true});continue}
  if(m&&m[1].length<90)out.push({name:m[1],from:m[2]===''||m[2]==null?null:+m[2],to:+m[3]})
 }
 return out
}

async function build(dir){
 // Dzień pobrania bieżącej strony Genesys: lista obowiązująca w tym dniu jest brana ze strony.
 const today=arg('--today')||statSync(join(dir,'genesys.html')).mtime.toISOString().slice(0,10)
 const api=JSON.parse(readFileSync(join(dir,'ygoprodeck.json'),'utf8'))
 if(!(api.data?.length>10000))throw Error('Niepełny zrzut YGOPRODeck')
 const names=cardNames(api)
 const report={unmatched:new Map(),notes:[]}
 const miss=(name,where)=>{const s=report.unmatched.get(name)||new Set();s.add(where);report.unmatched.set(name,s)}
 const code=(name,where)=>{const r=names.find(ALIAS[name]?.[0]??name);if(typeof r==='number')return r;miss(name+(r?.ambiguous?' (niejednoznaczna: '+r.ambiguous.join(', ')+')':''),where);return null}
 const pageCodes=(byName,where)=>{
  const m=new Map()
  for(const [n,p] of byName){const id=code(n,where);if(id!=null&&p>0)m.set(id,p)}
  return m
 }
 // Wiersz wpisu → [{id,from,to}]: aliasy (także „wszystkie 6”), a „Orbital 7 -> 20” to nazwa z cyfrą, nie zmiana 7→20.
 const blogCodes=(c,where)=>{
  if(c.from!=null&&typeof names.find(c.name)!=='number'&&typeof names.find(c.name+' '+c.from)==='number')c={name:c.name+' '+c.from,from:null,to:c.to}
  // We wpisach bez strzałek („Nazwa 11”) wiersz bez dopasowanej karty to zwykły tekst, nie zmiana.
  if(c.plain&&typeof names.find(ALIAS[c.name]?.[0]??c.name)!=='number')return []
  return (ALIAS[c.name]||[c.name]).map(n=>({id:code(n,where),name:c.name,from:c.from,to:c.to})).filter(x=>x.id!=null)
 }
 for(const d of ['tcg','genesys']){rmSync(join('data/lists',d),{recursive:true,force:true});mkdirSync(join('data/lists',d),{recursive:true})}
 const index={version:1,
  sources:{tcg:NEURON+'&forbiddenLimitedDate=RRRR-MM-DD',genesys:PAGE,blog:BLOG+'category/genesys/',codes:YGOPRODECK},
  default:{},tcg:[],genesys:[],released:'released-tcg.json'}

 // TCG
 const dates=neuronDates(dir)
 dates.forEach((d,i)=>{
  const list=neuronList(text(join(dir,'neuron',d+'.html')))
  const name=d.replaceAll('-','.')+' TCG'
  const lines=['#[TCG '+d+'] '+NEURON+'&forbiddenLimitedDate='+d,'!'+name]
  const seen=new Set()
  for(const [n,title] of [[0,'Forbidden'],[1,'Limited'],[2,'Semi-limited']]){
   lines.push('#'+title)
   for(const r of list[n]){
    const id=names.byKonami.get(r.cid)??code(r.name,'TCG '+d)
    if(id==null||seen.has(id))continue
    seen.add(id)
    lines.push(id+' '+n+' --'+r.name)
   }
  }
  writeFileSync(join('data/lists/tcg',d+'.lflist.conf'),lines.join('\n')+'\n')
  index.tcg.push({date:d,until:dates[i+1]??null,name,file:'tcg/'+d+'.lflist.conf',counts:[0,1,2].map(n=>list[n].length)})
 })
 index.default.tcg=dates.at(-1)

 // Genesys: lista startowa ze strony (Wayback), potem każda wersja = poprzednia + zmiany z wpisu bloga (data obowiązywania
 // z wpisu). Strona nie ma dat i bywa spóźniona (karty z zapowiedzi dochodzą dopiero po premierze), więc służy do kontroli:
 // każdą wersję porównujemy ze snapshotami z jej okresu i ze stroną bieżącą, różnice trafiają do raportu i do pola note.
 const snaps=[...(existsSync(join(dir,'wayback'))?readdirSync(join(dir,'wayback')).filter(f=>/^\d{14}\.html$/.test(f)).sort():[])
  .map(f=>({ts:f.slice(0,14),date:f.slice(0,4)+'-'+f.slice(4,6)+'-'+f.slice(6,8),file:join(dir,'wayback',f)})),
  {ts:'strona '+today,date:today,file:join(dir,'genesys.html')}]
 for(const s of snaps)s.points=pageCodes(pagePoints(text(s.file)),'Genesys strona '+s.ts)
 const diff=(a,b)=>{const d=[];for(const k of new Set([...a.keys(),...b.keys()]))if((a.get(k)||0)!==(b.get(k)||0))d.push(k);return d}
 const label=(id,a,b)=>(card(id)?.name||id)+' '+(a.get(id)||0)+'→'+(b.get(id)||0)
 const versions=[]
 let prev=null
 const dateOf=g=>g?(g.snap?g.snap.slice(0,4)+'-'+g.snap.slice(4,6)+'-'+g.snap.slice(6,8):g.effective||g.announced):null
 GENESYS.forEach((g,i)=>{
  if(g.snap){
   const s=snaps.find(x=>x.ts===g.snap)
   if(!s)throw Error('Brak snapshotu '+g.snap)
   prev=s.points
   versions.push({date:s.date,announced:null,basis:'snapshot',snap:g.snap,source:'https://web.archive.org/web/'+g.snap+'/'+PAGE,note:g.note,points:prev})
   return
  }
  const changes=blogChanges(text(join(dir,'blog',slug(g.post)+'.html')),g.plain)
  if(!changes.length)throw Error('Brak zmian we wpisie '+g.post)
  const points=new Map(prev),wrongFrom=[]
  for(const c of changes)for(const x of blogCodes(c,'Genesys '+g.announced+' (blog)')){
   if(x.from!=null&&(prev.get(x.id)||0)!==x.from)wrongFrom.push(c.name+' '+x.from+'->'+x.to+' (poprzednia lista: '+(prev.get(x.id)||0)+')')
   if(x.to>0)points.set(x.id,x.to);else points.delete(x.id)
  }
  if(wrongFrom.length)report.notes.push('Genesys '+(g.effective||g.announced)+': wpis podaje inną wartość „przed” niż poprzednia lista: '+wrongFrom.join('; '))
  const v={date:g.effective||g.announced,announced:g.announced,basis:'blog',source:BLOG+g.post,note:g.why+(g.effective?'':'; wpis nie podaje daty obowiązywania, data = dzień ogłoszenia'),points}
  // Lista obowiązująca dziś to bieżąca oficjalna strona (pełna lista); różnice względem łańcucha wpisów idą do raportu.
  const next=dateOf(GENESYS[i+1])
  if(v.date<=today&&(!next||next>today)){
   const page=snaps.at(-1).points,d=diff(points,page)
   if(d.length)report.notes.push('Genesys '+v.date+': bieżąca strona zamiast łańcucha wpisów, różnice: '+d.map(id=>label(id,points,page)).join('; '))
   Object.assign(v,{basis:'page',source:PAGE,note:v.note+'; lista z oficjalnej strony z '+today+(d.length?' (wpisy dawały inaczej: '+d.map(id=>label(id,points,page)).join('; ')+')':'')+'; zmiany z wpisu: '+BLOG+g.post,points:page})
  }
  prev=v.points
  versions.push(v)
 })
 versions.forEach((v,i)=>{
  const until=versions[i+1]?.date
  const seen=snaps.filter(s=>s.date>=v.date&&(!until||s.date<until)&&s.ts!==v.snap)
  if(!seen.length){v.note+='; brak snapshotu strony z okresu tej listy';return}
  const best=seen.map(s=>({s,d:diff(v.points,s.points)})).sort((a,b)=>a.d.length-b.d.length)[0]
  v.note+='; strona '+best.s.ts+': '+(best.d.length?best.d.length+' różnic':'zgodna')
  if(best.d.length)report.notes.push('Genesys '+v.date+' vs strona '+best.s.ts+': '+best.d.length+' różnic: '+best.d.slice(0,10).map(id=>label(id,v.points,best.s.points)).join('; ')+(best.d.length>10?' …':''))
 })
 versions.forEach((v,i)=>{
  const file='genesys/'+v.date+'.json'
  const points=Object.fromEntries([...v.points].sort((a,b)=>a[0]-b[0]))
  writeFileSync(join('data/lists',file),JSON.stringify({name:v.date.replaceAll('-','.')+' Genesys',format:'genesys',date:v.date,announced:v.announced,cap:100,
   basis:v.basis,source:v.source,note:v.note,points})+'\n')
  index.genesys.push({date:v.date,until:versions[i+1]?.date??null,name:v.date.replaceAll('-','.')+' Genesys',file,announced:v.announced,basis:v.basis,cards:v.points.size})
 })
 index.default.genesys=versions.at(-1).date

 // Daty wydania TCG (YGOPRODeck) kart wydanych po dacie najstarszej listy: wykluczenie kart nowszych niż okres listy.
 const first=dates[0],byDate={}
 for(const [id,d] of [...names.released].sort((a,b)=>a[1]<b[1]?-1:a[1]>b[1]?1:a[0]-b[0]))if(d>first)(byDate[d]||=[]).push(id)
 writeFileSync('data/lists/released-tcg.json',JSON.stringify({source:YGOPRODECK+' (misc_info.tcg_date)',after:first,dates:byDate})+'\n')
 writeFileSync('data/lists/index.json',JSON.stringify(index,null,1)+'\n')

 console.log('TCG',index.tcg.length,'list',index.tcg[0].date,'…',index.default.tcg)
 console.log('Genesys',index.genesys.length,'list',index.genesys[0].date,'…',index.default.genesys)
 for(const n of report.notes)console.log('Uwaga:',n)
 console.log('Nazwy bez kodu:',report.unmatched.size)
 for(const [n,w] of report.unmatched)console.log('  ',n,'←',[...w].slice(0,3).join(', ')+(w.size>3?' …':''))
}

const from=arg('--from'),into=arg('--fetch')
if(into)await fetchAll(into)
else if(from)await build(from)
else console.log('Użycie: node update-lists.js --fetch <dir> | --from <dir>')
