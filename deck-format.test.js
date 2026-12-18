import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
import {ids,card} from './cards.js'
import {presetManifest,presetLoad} from './presets.js'
import {DF_CAP,dfLflist,dfPoints,dfReleased,dfPick,dfCheck} from './deck-format.js'

// Daty są stałe (bez zegara): listy wybiera się po dacie z indeksu data/lists/index.json.
const read=f=>readFileSync('data/lists/'+f,'utf8')
const index=JSON.parse(read('index.json'))
const db={}
for(const id of ids()){const c=card(id);if(c)db[id]={...c,race:String(c.race)}}
const released=dfReleased(read(index.released))
const tcg=date=>{const e=index.tcg.find(x=>x.date===date);return {format:'tcg',list:dfLflist(read(e.file)),until:e.until,released}}
const gen=(date,cap)=>{const e=index.genesys.find(x=>x.date===date);return {format:'genesys',list:dfPoints(read(e.file)),until:e.until,released,...(cap!=null?{cap}:{})}}
const NEWEST=index.default.tcg,GNEWEST=index.default.genesys
const base=id=>db[id].alias||db[id].code
const inPool=c=>c&&c.ot&2&&!(c.ot&0x100)&&!(c.type&0x4000)&&c.type&7
const onAnyList=new Set(index.tcg.flatMap(e=>[...dfLflist(read(e.file)).limits.keys()]))
const scoredEver=new Set(index.genesys.flatMap(e=>Object.keys(dfPoints(read(e.file)).points).map(Number)))
// Karty bez historii: w puli TCG, starsze niż najstarsza lista, nigdy na liście F&L ani z punktami Genesys, bez Link i Pendulum.
const plain=Object.values(db).filter(c=>inPool(c)&&!c.alias&&!released.has(c.code)&&!onAnyList.has(c.code)&&!scoredEver.has(c.code)&&!(c.type&0x5000000))
 .sort((a,b)=>a.code-b.code)
const MAINS=plain.filter(c=>!(c.type&0x4802040)).map(c=>c.code)
const deckOf=(main,extra=[],side=[])=>({main:[...main],extra:[...extra],side:[...side]})
const fill=(cards,n=40)=>{const out=[...cards];for(const id of MAINS){if(out.length>=n)break;for(let i=0;i<3&&out.length<n;i++)out.push(id)}return out}
const kinds=r=>r.problems.map(p=>p.kind)

test('Listy formatów: indeks, pliki, kolejność dat i domyślne listy',()=>{
 assert.ok(index.tcg.length>=50&&index.genesys.length>=10)
 for(const key of ['tcg','genesys']){
  const list=index[key]
  list.forEach((e,i)=>{
   assert.ok(existsSync('data/lists/'+e.file),e.file)
   assert.equal(e.until,list[i+1]?.date??null)
   if(i)assert.ok(list[i-1].date<e.date)
  })
 }
 assert.equal(NEWEST,index.tcg.at(-1).date)
 assert.equal(GNEWEST,index.genesys.at(-1).date)
 // Domyślna lista TCG (0TCG.lflist.conf, ta sama co w cards.js i edytorze) ma te same limity co najnowsza lista z datą.
 const own=dfLflist(read('0TCG.lflist.conf')),dated=dfLflist(read(index.tcg.at(-1).file))
 const norm=l=>new Map([...l.limits].map(([k,v])=>[db[k]?base(k):k,v]))
 assert.deepEqual([...norm(dated)].sort((a,b)=>a[0]-b[0]),[...norm(own)].sort((a,b)=>a[0]-b[0]))
 // Kody w listach to kody bazowe kart z bazy (bez drugich grafik).
 for(const e of index.tcg.slice(-3))for(const k of dfLflist(read(e.file)).limits.keys())assert.ok(!db[k]||!db[k].alias,e.date+' '+k)
 assert.equal(dfPick(index.tcg,'2026-10-18').date,'2026-09-21')
 assert.equal(dfPick(index.tcg,'2026-10-19').date,'2026-10-19')
 assert.equal(dfPick(index.genesys,'2026-12-20').date,'2026-12-04')
 assert.equal(dfPick(index.genesys,'2025-01-01'),null)
})

test('TCG: karta zakazana na jednej dacie, dozwolona na innej; limit kopii z listy',()=>{
 const before=tcg('2026-09-21'),after=tcg('2026-10-19')
 // Karta z puli TCG, poza Extra Deckiem, wydana przed 2026-09-21, bez ograniczeń 21.09 i zakazana od 19.10.
 const id=[...after.list.limits].filter(([k,v])=>v===0&&!before.list.limits.has(k)).map(([k])=>k)
  .find(k=>inPool(db[k])&&!(db[k].type&0x4802040)&&(released.get(k)??'')<'2026-09-21')
 assert.ok(id,'brak karty zakazanej dopiero 2026-10-19')
 const deck=deckOf(fill([id]))
 const a=dfCheck(deck,db,before),b=dfCheck(deck,db,after)
 assert.deepEqual(a.problems,[])
 assert.equal(a.ok,true)
 assert.deepEqual(kinds(b),['banned'])
 assert.equal(b.problems[0].code,id)
 assert.match(b.problems[0].text,/zakazana na liście 2026\.10\.19 TCG/)
 // Limit 1: druga kopia to problem „limit”, czwarta kopia zwykłej karty to „copies”.
 const one=[...after.list.limits].find(([k,v])=>v===1&&inPool(db[k])&&!(db[k].type&0x4802040))[0]
 const r=dfCheck(deckOf(fill([one,one])),db,after)
 assert.deepEqual(kinds(r),['limit']);assert.match(r.problems[0].text,/pozwala na 1 kopię, w talii 2/)
 const four=dfCheck(deckOf(fill([MAINS[0]],39).concat(MAINS[0])),db,after)
 assert.ok(kinds(four).includes('copies'))
 // Rozmiar i sekcje.
 assert.deepEqual(kinds(dfCheck(deckOf(fill([],39)),db,after)),['size'])
})

test('TCG: karta wydana po okresie listy historycznej jest odrzucana, na najnowszej liście nie',()=>{
 const e=index.tcg.find(x=>x.date==='2020-12-15')
 const id=[...released].find(([k,d])=>d>='2021-03-15'&&d<'2021-07-01'&&inPool(db[k])&&!(db[k].type&0x4802040)&&!onAnyList.has(k))?.[0]
 assert.ok(id)
 const deck=deckOf(fill([id]))
 const old=dfCheck(deck,db,tcg(e.date))
 assert.deepEqual(kinds(old),['unreleased'])
 assert.match(old.problems[0].text,/wydana w TCG 2021-0[3-6]-\d\d, po okresie listy 2020\.12\.15 TCG \(obowiązywała do 2021-03-15\)/)
 assert.equal(dfCheck(deck,db,tcg(NEWEST)).ok,true)
 // Bez dat wydania (released) kontrola daty jest pomijana.
 assert.equal(dfCheck(deck,db,{...tcg(e.date),released:null}).ok,true)
})

test('Genesys: ponad 100 punktów, potwory Link i Pendulum; F&L TCG nie obowiązuje',()=>{
 const g=gen(GNEWEST)
 assert.equal(g.list.cap,DF_CAP)
 // Karty z punktami z Main Decku, po 3 kopie, aż suma przekroczy 100.
 const scored=[...g.list.points].filter(([k])=>inPool(db[k])&&!(db[k].type&0x5802040)).sort((a,b)=>b[1]-a[1]||a[0]-b[0])
 const pick=[];let sum=0
 for(const [k,p] of scored){if(sum>100)break;pick.push(k,k);sum+=2*p}
 assert.ok(sum>100)
 const link=Object.values(db).find(c=>inPool(c)&&c.type&0x4000000&&!c.alias).code
 const pend=Object.values(db).find(c=>inPool(c)&&c.type&0x1000000&&!(c.type&0x4802040)&&!c.alias).code
 const r=dfCheck(deckOf(fill([...pick,pend]),[link]),db,g)
 assert.equal(r.points.total,sum)
 assert.equal(r.points.cap,100)
 assert.deepEqual(r.points.cards.map(c=>c.copies),r.points.cards.map(()=>2))
 assert.deepEqual(kinds(r).sort(),['genesys','genesys','points'])
 assert.match(r.problems.find(p=>p.code===link).text,/potwór Link, zakazany w Genesys/)
 assert.match(r.problems.find(p=>p.code===pend).text,/potwór Pendulum, zakazany w Genesys/)
 assert.match(r.problems.find(p=>p.kind==='points').text,new RegExp('Genesys: '+sum+' pkt, limit 100 pkt'))
 // Karta zakazana w TCG jest w Genesys dozwolona (liczą się tylko punkty).
 const banned=[...tcg(NEWEST).list.limits].find(([k,v])=>v===0&&inPool(db[k])&&!(db[k].type&0x5802040)&&!g.list.points.get(k))?.[0]
 if(banned)assert.equal(dfCheck(deckOf(fill([banned])),db,g).ok,true)
 // Więcej niż 3 kopie także w Genesys.
 assert.ok(kinds(dfCheck(deckOf(fill([MAINS[0]],39).concat(MAINS[0])),db,g)).includes('copies'))
})

test('Genesys: limit punktów 0 i zmiana listy w czasie',()=>{
 const g0=gen(GNEWEST,0)
 const cheap=[...g0.list.points].filter(([k])=>inPool(db[k])&&!(db[k].type&0x5802040)).sort((a,b)=>a[1]-b[1]||a[0]-b[0])[0]
 const one=dfCheck(deckOf(fill([cheap[0]])),db,g0)
 assert.deepEqual(kinds(one),['points'])
 assert.equal(one.points.total,cheap[1]);assert.equal(one.points.cap,0)
 assert.match(one.name,/limit 0 pkt/)
 assert.equal(dfCheck(deckOf(fill([])),db,g0).ok,true)
 assert.equal(dfCheck(deckOf(fill([])),db,g0).points.total,0)
 assert.throws(()=>dfCheck(deckOf(fill([])),db,{...g0,cap:-1}),/≥ 0/)
 // Grudniowa zmiana: Magistus Chorozo 10 → 33 (obowiązuje od 2026-12-21).
 const chorozo=Object.values(db).find(c=>c.name==='Magistus Chorozo')?.code
 if(chorozo){assert.equal(gen('2026-12-04').list.points.get(chorozo),10);assert.equal(gen('2026-12-21').list.points.get(chorozo),33)}
})

// Talie wbudowane: legalne w TCG na najnowszej liście; zgodność z Genesys tylko do raportu (diagnostyka testu).
const presets=presetManifest().map(p=>({p,deck:presetLoad(p).deck}))
test('Talie wbudowane legalne w TCG na najnowszej liście',()=>{
 for(const {p,deck} of presets){
  const r=dfCheck(deck,db,tcg(NEWEST))
  assert.deepEqual(r.problems.map(x=>x.text),[],p.id)
 }
})
test('Talie wbudowane w Genesys (raport)',t=>{
 for(const {p,deck} of presets){
  const r=dfCheck(deck,db,gen(GNEWEST))
  assert.equal(typeof r.points.total,'number')
  t.diagnostic(p.id+': '+(r.ok?'zgodna':'niezgodna')+', '+r.points.total+' pkt'+(r.ok?'':' — '+r.problems.slice(0,4).map(x=>x.text).join('; ')))
 }
})
