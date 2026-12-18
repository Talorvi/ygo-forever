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

// Zasady pola Genesys w silniku (engine.js: DUEL_FLAGS): Extra Deck tylko do głównych stref, bez Extra Monster Zone.
import {OcgMessageType as GM,OcgDuelMode as GD} from 'ocgcore-wasm'
import {run as duelRun,DUEL_FLAGS,setRuleset,currentRuleset} from './engine.js'
import {choices as duelChoices} from './decisions.js'
import {edRuleset,edEngine,edRunKey,edAdopt,edOffField} from './deck-editor.js'
import {presetMerge} from './preset-data.js'
import {plan as queuePlan} from './desktop-plan.js'
const POLY=24094653,CYBER=70095154,TWIN=74157028,DOUBLE=43422537,WOLF=69247929,PEARL=71594310
// Mała talia Genesys: Fusion (Cyber Twin Dragon) i Xyz (Gem-Knight Pearl), bez Linków i Pendulum.
const gdeck=deckOf(fill([POLY,CYBER,CYBER,DOUBLE,WOLF,WOLF]),[TWIN,PEARL])
// Przebieg do przyzwania z Extra Decku pierwszymi opcjami (preferowane karty z listy): maski stref, pole, komunikaty.
function summon(hand,goal,prefer,ruleset){
 const out={masks:[],types:[],m:null,monsters:null,bp:null}
 let n=0
 duelRun(gdeck,hand,(m,snapshot,extra,layout)=>{
  if(++n>120)return
  out.types.push(m.type)
  const o=duelChoices(m,gdeck)
  if(m.type===GM.SELECT_PLACE&&m.place_card===goal)out.masks.push(m.field_mask>>>0)
  if(m.type!==GM.SELECT_IDLECMD)return o[0]?.response
  out.bp??=!!m.to_bp
  const b=snapshot()
  if(b.monsters.includes(goal)){out.m=layout().m;out.monsters=b.monsters;return}
  for(const re of prefer){const pick=o.find(x=>re.test(x.label));if(pick)return pick.response}
 },ruleset?{ruleset}:undefined)
 return out
}
test('Genesys w silniku: Fusion i Xyz z Extra Decku tylko do głównych stref, pole bez Extra Monster Zone; TCG bez zmian',()=>{
 assert.equal(dfCheck(gdeck,db,gen(GNEWEST)).ok,true)
 assert.deepEqual(edOffField({deck:gdeck,cards:db}),[])
 // Flagi: TCG jak dotąd, Genesys = te same bez stref Pendulum i Extra Monster Zone.
 assert.equal(DUEL_FLAGS.tcg,GD.MODE_MR5|GD.TCG_SEGOC_NONPUBLIC|GD.TCG_SEGOC_FIRSTTRIGGER)
 assert.equal(DUEL_FLAGS.genesys,DUEL_FLAGS.tcg&~(GD.PZONE|GD.EMZONE))
 for(const [hand,goal,prefer] of [[[POLY,CYBER,CYBER],TWIN,[/Polymerization/]],[[DOUBLE,WOLF,WOLF],PEARL,[/Pearl/,/Double Summon/,/Warwolf/]]]){
  const g=summon(hand,goal,prefer,'genesys'),t=summon(hand,goal,prefer)
  // Genesys: wolne tylko strefy 1–5 (bity 5 i 6 = EMZ zajęte), 5 stref w polu; TCG: także obie EMZ, 7 stref.
  assert.deepEqual(g.masks,[0xffffffe0],String(goal))
  assert.deepEqual(t.masks,[0xffffff80],String(goal))
  assert.deepEqual(g.m.map(x=>x?.[0]??null),[goal,null,null,null,null])
  assert.deepEqual(t.m.map(x=>x?.[0]??null),[goal,null,null,null,null,null,null])
  assert.deepEqual(g.monsters,[goal]);assert.deepEqual(t.monsters,[goal])
  // Reszta zasad jak w TCG: ta sama kolejność decyzji, pierwsza tura bez Battle Phase.
  assert.deepEqual(g.types,t.types)
  assert.equal(g.bp,false);assert.equal(t.bp,false)
 }
 // Tryb bieżący (ustawia go worker): domyślnie TCG; nieznany tryb to błąd.
 assert.equal(currentRuleset(),'tcg')
 assert.equal(setRuleset('genesys'),'tcg')
 try{assert.deepEqual(summon([POLY,CYBER,CYBER],TWIN,[/Polymerization/]).masks,[0xffffffe0])}
 finally{setRuleset('tcg')}
 assert.throws(()=>setRuleset('mr3'),/Nieznany tryb/)
 assert.throws(()=>duelRun(gdeck,[POLY],()=>{},{ruleset:'speed'}),/Nieznany tryb/)
})
test('Genesys: tryb w wiadomościach silnika, kluczu wyników i konfiguracji zadania w kolejce',()=>{
 const rules={format:'genesys',date:GNEWEST,cap:100}
 const old={id:'stara',deck:gdeck,lines:[],coverage:[],cards:{}},tcgEntry={...old,id:'tcg',rules:{format:'tcg',date:NEWEST}},genesys={...old,id:'gen',rules}
 assert.deepEqual([old,tcgEntry,genesys].map(edRuleset),['tcg','tcg','genesys'])
 assert.deepEqual(edEngine(old),{});assert.deepEqual(edEngine(tcgEntry),{lenient:true});assert.deepEqual(edEngine(genesys),{lenient:true,ruleset:'genesys'})
 // Klucz TCG jak dotąd (sama lista kart), Genesys tej samej listy inny.
 assert.equal(edRunKey(old),edRunKey(tcgEntry))
 assert.notEqual(edRunKey(genesys),edRunKey(tcgEntry))
 assert.equal(edRunKey(old),['main','extra','side'].map(k=>gdeck[k].join(',')).join('|'))
 // Wynik Genesys nie dołącza do talii TCG z tą samą listą (i odwrotnie); TCG do TCG dołącza jak dotąd.
 const result=(r,id)=>({id,title:'Wynik',deck:structuredClone(gdeck),...(r?{rules:r}:{}),cards:{},coverage:[],lines:[],budget:2,scope:'solo'})
 assert.equal(edAdopt(structuredClone(tcgEntry),result(rules,'w1'),presetMerge).adopted,null)
 assert.equal(edAdopt(structuredClone(genesys),result(tcgEntry.rules,'w2'),presetMerge).adopted,null)
 assert.notEqual(edAdopt(structuredClone(genesys),result(rules,'w3'),presetMerge).adopted,null)
 assert.notEqual(edAdopt(structuredClone(old),result(null,'w4'),presetMerge).adopted,null)
 // Kolejka: tryb w konfiguracji zadania tylko dla Genesys; zadanie TCG bez pola ruleset.
 const ydk=['#main',...gdeck.main,'#extra',...gdeck.extra,'!side',''].join('\n')
 const input={kind:'scan',title:'Genesys',ydk,budget:2,threads:1,scope:'solo',lenient:true}
 assert.equal(queuePlan({...input,rules}).ruleset,'genesys')
 assert.equal('ruleset' in queuePlan({...input,rules:tcgEntry.rules}),false)
 assert.equal('ruleset' in queuePlan({...input,lenient:false}),false)
 // Talia z Linkiem lub Pendulum: lista do ostrzeżenia w Treningu z AI.
 const link=Object.values(db).find(c=>inPool(c)&&c.type&0x4000000&&!c.alias).code
 assert.deepEqual(edOffField({deck:{...gdeck,extra:[...gdeck.extra,link]},cards:db}),[link])
})

// ───── Zapowiedzi (Winter Raven z IMPH, w Project Ignis pod kodami zapowiedzi 101403xxx) ─────
import {parse as parseYdk} from './cards.js'
import {edPool as zPool,edIndex as zIndex,edSearch as zSearch,edAdd as zAdd,edState as zState,edSave as zSave,edStatus as zStatus,edLax as zLax,edProblems as zProblems} from './deck-editor.js'
import {dfFormat as zFormat,dfUpcomingNote} from './deck-format.js'
import {discover as zDiscover} from './discovery.js'
import {scriptError} from './engine.js'
const WR_YDK=readFileSync('winter-raven.ydk','utf8'),AITVARAS=101403038,DIABELLZE=101403034,PURIFIRE=101403009
test('Zapowiedź Winter Raven: w bazie pod oficjalną nazwą OCG, ze skryptem i dopiskiem „tylko OCG” albo datą TCG',()=>{
 const a=card(AITVARAS)
 assert.equal(a.name,'Aitvaras, Knight of the Winter Raven')
 assert.ok(a.ot&0x100)
 assert.match(a.text,/Winter Raven/)
 assert.ok(existsSync('data/scripts/pre-release/c'+AITVARAS+'.lua'))
 assert.equal(a.upcoming.ocgOnly,true);assert.equal(a.upcoming.tcg,null);assert.equal(a.upcoming.code,95294854)
 assert.equal(dfUpcomingNote(a),'tylko OCG')
 assert.equal(card(DIABELLZE).upcoming.tcg,'2027-01-28')
 assert.equal(dfUpcomingNote(card(DIABELLZE)),'premiera TCG 28.01.2027')
 // karta wydana i zwykła karta TCG nie mają pola zapowiedzi
 assert.equal(card(84013237).upcoming,undefined)
})
test('Zapowiedź w edytorze: ukryta przy filtrze legalności, dodawalna przy „Pozwól na karty nielegalne”, talia oznaczona',()=>{
 const pool=zPool(db,readFileSync('data/lists/0TCG.lflist.conf','utf8')),index=zIndex(pool)
 assert.equal(zSearch(index,{name:'Winter Raven',size:500}).ids.includes(AITVARAS),false)
 const all=zSearch(index,{name:'Winter Raven',legal:false,size:500}).ids
 assert.ok(all.includes(AITVARAS)&&all.includes(PURIFIRE))
 assert.equal(pool.kind(AITVARAS),'upcoming')
 assert.deepEqual(zStatus(pool,AITVARAS),['out','zapowiedź, jeszcze niewydana w TCG (tylko OCG)'])
 const s=zState({main:[],extra:[],side:[]})
 let r=zAdd(s,pool,AITVARAS)
 assert.equal(r.ok,false);assert.match(r.reason,/zapowiedź/)
 r=zAdd(s,pool,AITVARAS,undefined,undefined,true)
 assert.deepEqual(r,{ok:true,section:'extra',index:0})
 // cała talia z pliku: problemy „upcoming” z nazwą karty, zapis tylko z potwierdzeniem, z oznaczeniem nielegalnej
 const deck=parseYdk(WR_YDK,{lenient:true})
 assert.deepEqual([deck.main.length,deck.extra.length],[40,8])
 const st=zState(deck,{title:'Winter Raven'})
 const problems=zProblems(st.deck,pool)
 assert.ok(problems.length>0&&problems.every(p=>p.kind==='upcoming'))
 assert.ok(problems.some(p=>p.text.startsWith('Purifire of the Winter Raven\'s Forest (101403009): zapowiedź')))
 assert.throws(()=>zSave(null,st,pool,{id:'wr'}),/Zapisz mimo to/)
 const {entry}=zSave(null,st,pool,{id:'wr',illegal:true})
 assert.equal(entry.illegal.label,'nielegalna w '+pool.format)
 assert.equal(zLax(entry),true)
 // parse: tryb ścisły odrzuca zapowiedzi, lenient (talia nielegalna) przyjmuje; kolejka też w trybie lenient
 assert.throws(()=>parseYdk(WR_YDK),/Poza pulą TCG \(zapowiedź, jeszcze niewydana\): Purifire of the Winter Raven's Forest \(101403009\)/)
 assert.equal(queuePlan({kind:'scan',title:'WR',ydk:WR_YDK,budget:2,threads:1,scope:'solo',lenient:true}).kind,'scan')
})
test('Zapowiedź w Genesys: punkty z listy pod kodem zapowiedzi albo oficjalnym kodem',()=>{
 const deck=parseYdk(WR_YDK,{lenient:true})
 const f=zFormat({format:'genesys',list:{name:'Test',points:{[AITVARAS]:5,95294854:99,63928793:7}},cap:100})
 const r=dfCheck(deck,db,f)
 const pts=Object.fromEntries(r.points.cards.map(c=>[c.code,c.total]))
 assert.equal(pts[AITVARAS],10)
 assert.equal(pts[DIABELLZE],7)
 assert.ok(kinds(r).includes('upcoming'))
 assert.equal(r.points.total,17)
})
test('Solver: linia z zapowiedzią Winter Raven, bez błędów skryptów; błąd skryptu z nazwą karty',()=>{
 const deck=parseYdk(WR_YDK,{lenient:true}),wr=new Set([...deck.main,...deck.extra].filter(id=>card(id).ot&0x100))
 const r=zDiscover(deck,[PURIFIRE],{budget:3,width:3})
 assert.deepEqual([...r.issues],[])
 assert.ok(r.lines.some(l=>Object.values(l.board).flat().some(id=>wr.has(id)&&id!==PURIFIRE)))
 assert.equal(scriptError('[string "c101403038.lua"]:12: attempt to call a nil value'),
  'Błąd skryptu karty „Aitvaras, Knight of the Winter Raven” (101403038), zapowiedź: skrypt Project Ignis może być jeszcze niedokończony: [string "c101403038.lua"]:12: attempt to call a nil value')
 assert.equal(scriptError('inny błąd'),'inny błąd')
})

// ───── Własne combo w talii Genesys (manual.js: ownDeck) ─────
import {manualState as ownState,manualLine as ownLine,manualImport as ownImport,manualImportList as ownList} from './manual.js'
import {listFile as ownFile} from './manual-data.js'
import {tcgProblems} from './cards.js'
test('Własne combo: talia Genesys z kartą zakazaną w TCG zapisuje i odtwarza combo na polu bez EMZ; TCG bez zmian',()=>{
 const tcgNow=tcg(NEWEST),genNow=gen(GNEWEST)
 // Karta zakazana w TCG, w Genesys bez punktów (nie Link, nie Pendulum, nie do Extra Decku).
 const BANNED=Object.values(db).find(c=>inPool(c)&&!c.alias&&!(c.type&0x5802040)&&tcgNow.list.limits.get(c.code)===0&&!genNow.list.points.has(c.code)).code
 const gban=deckOf([...gdeck.main.slice(0,39),BANNED],gdeck.extra)
 assert.equal(dfCheck(gban,db,genNow).ok,true)
 assert.ok(tcgProblems(gban).some(p=>p.includes(String(BANNED))))
 assert.deepEqual(tcgProblems(gdeck),[])
 const hand=[POLY,CYBER,CYBER]
 const drive=deck=>{
  let st,picks=[]
  for(let i=0;i<40;i++){
   st=ownState(deck,hand,picks)
   if(st.prompt.idle&&st.frame.monsters.includes(TWIN))return st
   const o=st.prompt.idle?st.prompt.options.find(x=>/Aktywuj · Polymerization/.test(x.label)):st.prompt.options[0]
   picks=[...st.picks,o.index]
  }
  assert.fail('linia nie doszła do Cyber Twin Dragon')
 }
 const lenient={lenient:true}
 let g
 setRuleset('genesys')
 try{
  const st=drive(gban)
  assert.deepEqual(st.frame.m.map(x=>x?.[0]??null),[TWIN,null,null,null,null])
  // Talia spoza edytora: kontrola TCG jak dotąd; talia z edytora (lenient, edEngine) zapisuje combo mimo karty zakazanej w TCG.
  assert.throws(()=>ownLine(gban,hand,st.picks),e=>e.code==='tcg'&&/kontroli TCG/.test(e.message))
  g=ownLine(gban,hand,st.picks,{kind:'manual'},null,null,lenient).line
  assert.equal(g.frames.at(-1).m.length,5)
  assert.ok(g.frames.at(-1).monsters.includes(TWIN))
  // Odtworzenie zapisu (import pliku linii i listy combo) w trybie Genesys daje te same etapy.
  const one=ownImport(gban,{opening:g.opening,picks:g.picks,frames:g.frames.map(f=>({moves:f.moves}))},lenient).line
  assert.deepEqual(one.frames,g.frames)
  const list=ownList(gban,ownFile(gban,'Genesys',[g]),lenient).results
  assert.deepEqual(list.map(x=>x.ok),[true])
  assert.deepEqual(list[0].line.frames,g.frames)
  assert.throws(()=>ownList(gban,ownFile(gban,'Genesys',[g])),/kontroli TCG/)
 }finally{setRuleset('tcg')}
 // TCG: ta sama ścieżka na talii legalnej w TCG, pole z 7 strefami; lenient nie zmienia zapisu TCG.
 const st=drive(gdeck)
 assert.deepEqual(st.frame.m.map(x=>x?.[0]??null),[TWIN,null,null,null,null,null,null])
 const t=ownLine(gdeck,hand,st.picks).line
 assert.equal(t.frames.at(-1).m.length,7)
 assert.deepEqual(ownLine(gdeck,hand,st.picks,{kind:'manual'},null,null,lenient).line,t)
 assert.deepEqual(t.picks,g.picks)
 const back=ownList(gdeck,ownFile(gdeck,'TCG',[t])).results
 assert.deepEqual(back.map(x=>x.ok),[true])
 assert.deepEqual(back[0].line.frames,t.frames)
 // Talia z kartą zakazaną bez trybu lenient: linia z tą kartą odrzucona jak dotąd.
 assert.throws(()=>ownLine(gban,hand,st.picks),/kontroli TCG/)
})
