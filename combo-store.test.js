import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,readdirSync,existsSync,rmSync,utimesSync} from 'node:fs'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {spawn} from 'node:child_process'
import {tmpdir} from 'node:os'
import {comboHash,comboDeckKey,comboDeckInfo,comboKeyOk,comboSourceOk,comboLineId,comboCheckLine,comboCheckFile,comboPlan,comboSyncable,comboTag,comboFile,COMBO_LIMITS,
 COMBO_TRIM,COMBO_STORE_VERSION,comboView,comboJobs,comboApply,comboStoreId,comboStoreIds,comboCardsKey} from './combo-store.js'
import {ComboStore,threadCheck,COMBO_LOCK} from './desktop-combos.js'
import {listFile,lineFile,manualBrief,lineOrigin,originShort} from './manual-data.js'
import {discover,fingerprint} from './discovery.js'
import {lesson} from './studio-engine.js'
import {parse,card} from './cards.js'
import {manualLine,manualImportList,manualCarry,manualSteps,manualHand,trimHand} from './manual.js'
import {handMatches,composedNote} from './line-facts.js'
import {composeSeeker} from './hand-lines.js'

// Zegar wstrzyknięty: każdy odczyt o sekundę później, bez zegara ściennego.
const clock=(start=Date.UTC(2026,11,20,12))=>{let t=start;return {now:()=>(t+=1000)}}
const memento=JSON.parse(readFileSync('memento-combos.json','utf8'))
const mDeck={main:memento.deck.main,extra:memento.deck.extra}
const good=memento.lines[9],other=memento.lines[0]
const bad={...memento.lines[1],name:'Zła linia',picks:memento.lines[1].picks.map((p,i)=>i===3?99:p)}
const home=()=>mkdtempSync(join(tmpdir(),'tcg-combo-'))
const toLine=(deck,line)=>listFile(deck,'',[line]).lines[0]
const store=(dir,extra={})=>new ComboStore({dir,clock:clock(),toLine,engine:()=>({build:'test',list:'2026.10 TCG'}),...extra})
const ydkOf=d=>['#main',...d.main,'#extra',...d.extra,'!side',''].join('\n')
// Ta sama ścieżka co strona (studio-combosync.js: comboCheck): pakiet silnika i import listy na talii w jej trybie.
const pageCheck=(deck,entries,{lenient=false,ruleset=null,trim}={})=>threadCheck({ydk:ydkOf(deck),lenient,ruleset,trim,
 text:JSON.stringify({app:'TCG Explorer',kind:'lines',version:2,deck,lines:entries.map(e=>e.line)})}).then(r=>r.results)

test('Klucz talii: stały, niezależny od kolejności i nazwy, zależny od formatu, daty listy i limitu punktów',()=>{
 // Wektory FNV-1a 64 i klucz talii Memento: zmiana tych wartości rozłącza magazyn z MCP z ygo-ai.
 assert.equal(comboHash(''),'cbf29ce484222325')
 assert.equal(comboHash('a'),'af63dc4c8601ec8c')
 const key=comboDeckKey(mDeck)
 assert.equal(key,'tcg-ee28e0ac3b68144a')
 assert.ok(comboKeyOk(key))
 assert.equal(comboDeckKey({main:mDeck.main.slice().reverse(),extra:mDeck.extra.slice().reverse(),side:[1]}),key)
 assert.equal(comboDeckInfo({title:'Inna nazwa',deck:{...mDeck,side:[14558127]}}).key,key)
 assert.equal(comboDeckKey({...mDeck,rules:{format:'tcg'}}),key)
 const genesys=comboDeckKey({...mDeck,rules:{format:'genesys',date:'2026-12-21',cap:100}})
 assert.equal(genesys,'genesys-afb3176c4de48873')
 const variants=[genesys,comboDeckKey({...mDeck,rules:{format:'genesys',date:'2026-12-21',cap:80}}),comboDeckKey({...mDeck,rules:{format:'tcg',date:'2026-10-19'}}),
   comboDeckKey({main:mDeck.main.slice(1),extra:mDeck.extra}),comboDeckKey({main:mDeck.main,extra:mDeck.extra.slice(1)})]
 assert.equal(new Set([key,...variants]).size,6)
 // Talia wbudowana: nazwa i id w nagłówku, klucz z kart; kopia talii wbudowanej wskazuje ją przez copyOf.
 const info=comboDeckInfo({title:'Memento',preset:'memento',deck:mDeck})
 assert.deepEqual([info.key,info.preset,info.name,info.format,info.date,info.lenient],[key,'memento','Memento','tcg',null,false])
 assert.equal(comboDeckInfo({title:'Kopia',copyOf:'memento',deck:mDeck,illegal:{label:'x'}}).lenient,true)
 assert.equal(comboLineId({...good,opening:good.opening.slice().reverse()}),comboLineId(good))
 assert.notEqual(comboLineId({...good,picks:good.picks.slice(0,-1)}),comboLineId(good))
 assert.notEqual(comboLineId({...good,end:3}),comboLineId(good))
})

test('combo-store.js bez importów, DOM, zegara i node:* (strona, Node i MCP)',()=>{
 const src=readFileSync('combo-store.js','utf8').replace(/\/\/.*$/gm,'')
 assert.equal(/^\s*import\b|\brequire\(|node:|\b(document|window|localStorage|Date\.now|performance\.now|Math\.random)\b/m.test(src),false)
})

test('Zapis i odczyt magazynu: plik na talię i źródło, zapis atomowy, limity i kontrola wpisów',async()=>{
 const dir=home(),s=store(dir),key=comboDeckKey(mDeck)
 const line=comboCheckLine(good)
 const r=await s.save({deck:{title:'Memento',preset:'memento',deck:mDeck},line,description:'  opis  linii '})
 assert.deepEqual(r,{key,id:comboLineId(good)})
 assert.deepEqual(readdirSync(join(dir,'combos',key)),['app.json'])
 const file=JSON.parse(readFileSync(join(dir,'combos',key,'app.json'),'utf8'))
 assert.deepEqual([file.kind,file.version,file.source,file.deck.key,file.deck.preset,file.deck.name],['combo-store',1,'app',key,'memento','Memento'])
 assert.equal(file.updated,'2026-12-20T12:00:02.000Z')
 const e=file.entries[0]
 assert.deepEqual([e.id,e.source,e.at,e.description,e.validation.ok,e.validation.by,e.validation.engine.build],[r.id,{kind:'app'},'2026-12-20T12:00:01.000Z','opis linii',true,'app','test'])
 assert.deepEqual(e.line.picks,good.picks)
 const listed=s.list(key)
 assert.deepEqual([listed.entries.length,listed.entries[0].file,listed.deleted],[1,'app',[]])
 // Ten sam wpis drugi raz: zastąpiony, nie zdublowany.
 await s.save({deck:{deck:mDeck},line})
 assert.equal(s.list(key).entries.length,1)
 await assert.rejects(s.save({deck:{deck:mDeck},line:{...line,picks:[]}}),/picks/)
 await assert.rejects(s.save({deck:{deck:mDeck},line:{...line,moves:Array(1000).fill('x'.repeat(200))}}),/zbyt duża/)
 await assert.rejects(s.save({deck:{deck:{main:[1.5],extra:[]}},line}),/lista talii/)
 // Zły wpis w pliku źródła (np. z MCP) jest pomijany, reszta pliku zostaje.
 const parsed=comboCheckFile({...file,entries:[...file.entries,{id:'x',line:{opening:'a'}},{line:{opening:[1],picks:[0]},source:{kind:'chatgpt',model:'gpt 5'}}]})
 assert.deepEqual(parsed.entries.map(x=>x.source),[{kind:'app'},{kind:'chatgpt'}])
 assert.equal(comboCheckFile({kind:'combo-store',version:2,entries:[]}),null)
 assert.ok(COMBO_LIMITS.entries>=500)
})

test('Ścieżki: klucz talii, źródło i nazwy plików skrzynki bez wyjścia poza folder magazynu',async()=>{
 const dir=home(),s=store(dir)
 for(const key of ['../x','tcg-../../etc','TCG-EE28E0AC3B68144A','tcg-ee28e0ac3b68144a/..','',null])assert.throws(()=>s.list(key),/klucz/,String(key))
 for(const src of ['..','../app','a/b','App','a'.repeat(41),'.hidden'])assert.equal(comboSourceOk(src),false,src)
 assert.throws(()=>s.path(comboDeckKey(mDeck),'../../x'),/źródła/)
 await assert.rejects(s.remove({deck:{deck:mDeck},id:'../../x'}),/id/)
 // Plik o złej nazwie w katalogu talii nie jest czytany jako źródło.
 const key=comboDeckKey(mDeck)
 mkdirSync(join(dir,'combos',key),{recursive:true})
 writeFileSync(join(dir,'combos',key,'Zła nazwa.json'),JSON.stringify({kind:'combo-store',version:1,entries:[{line:good}]}))
 assert.equal(s.list(key).entries.length,0)
 // Skrzynka czyta tylko pliki *.json o prostych nazwach; katalogi i inne pliki zostają.
 mkdirSync(join(dir,'combos-inbox','sub.json'),{recursive:true})
 writeFileSync(join(dir,'combos-inbox','..json'),'{}')
 writeFileSync(join(dir,'combos-inbox','notatka.txt'),'x')
 let calls=0
 const t=store(dir,{check:async()=>{calls++;return {results:[]}}})
 await t.inbox()
 assert.equal(calls,0)
})

test('Skrzynka → magazyn: dobra linia przyjęta po walidacji w silniku, zła w combos-inbox/failed z opisem',async()=>{
 const dir=home(),logs=[],s=store(dir,{log:t=>logs.push(t)})
 mkdirSync(join(dir,'combos-inbox'))
 writeFileSync(join(dir,'combos-inbox','mieszany.json'),JSON.stringify({...memento,source:'chatgpt',model:'gpt-5.2',lines:[{...good,description:'z poradnika'},bad]}))
 writeFileSync(join(dir,'combos-inbox','dobry.json'),JSON.stringify({...memento,lines:[other]}))
 writeFileSync(join(dir,'combos-inbox','zepsuty.json'),'{"lines":')
 const out=await s.inbox()
 assert.deepEqual(out.map(r=>[r.name,r.added,r.failed]),[['dobry.json',1,0],['mieszany.json',1,1],['zepsuty.json',0,1]])
 assert.deepEqual(readdirSync(join(dir,'combos-inbox')).sort(),['failed'])
 assert.deepEqual(readdirSync(join(dir,'combos-inbox','failed')).sort(),['mieszany.json','mieszany.log','zepsuty.json','zepsuty.log'])
 assert.match(readFileSync(join(dir,'combos-inbox','failed','mieszany.log'),'utf8'),/2\. Zła linia: decyzja nielegalna w kroku 4/)
 assert.ok(logs.some(t=>/mieszany\.json: przyjęto 1, odrzucono 1/.test(t)))
 const key=comboDeckKey(mDeck),{entries}=s.list(key)
 assert.deepEqual(readdirSync(join(dir,'combos',key)),['chatgpt.json'])
 assert.deepEqual(entries.map(e=>[e.file,e.id]).sort(),[['chatgpt',comboLineId(good)],['chatgpt',comboLineId(other)]].sort())
 const e=entries.find(x=>x.id===comboLineId(good))
 assert.deepEqual([e.source,e.description,e.validation.ok,e.validation.by,e.validation.ruleset,e.validation.how],[{kind:'chatgpt',model:'gpt-5.2'},'z poradnika',true,'inbox','tcg','exact'])
 assert.deepEqual(e.validation.field,good.field)
 assert.deepEqual([e.line.name,e.line.moves.length>0],[good.name,true])
 // Druga runda: nic do zrobienia, magazyn bez zmian.
 assert.deepEqual(await s.inbox(),[])
})

test('Aplikacja: linia z magazynu dodana po walidacji, zła odrzucona, duplikat pominięty; linia ręczna idzie do magazynu jako app',async()=>{
 const dir=home(),s=store(dir),key=comboDeckKey(mDeck)
 mkdirSync(join(dir,'combos-inbox'))
 writeFileSync(join(dir,'combos-inbox','mcp.json'),JSON.stringify({...memento,lines:[good,other]}))
 await s.inbox()
 // Zła linia zapisana przez MCP wprost do pliku źródła (bez skrzynki) — strona i tak sprawdza każdą linię.
 const file=JSON.parse(readFileSync(join(dir,'combos',key,'chatgpt.json'),'utf8'))
 file.entries.push({id:comboLineId(bad),line:comboCheckLine(bad),source:{kind:'chatgpt'},at:'2026-12-20T12:00:00.000Z'})
 writeFileSync(join(dir,'combos',key,'chatgpt.json'),JSON.stringify(file))
 // Biblioteka talii: linia solvera i linia „other” już w niej są (duplikat po ręce i decyzjach).
 const deck=parse(ydkOf(mDeck))
 const solver={key:'s1',opening:[54550967],picks:[0,0],tags:[],frames:[]}
 const lib=[solver,{key:'o',opening:other.opening,picks:other.picks,source:{kind:'import'},tags:['manual'],frames:[]}]
 const r=s.list(key)
 let plan=comboPlan({lines:lib,entries:r.entries,deleted:r.deleted})
 assert.deepEqual([plan.fresh.map(e=>e.id).sort(),plan.dup,plan.push.length],[[comboLineId(good),comboLineId(bad)].sort(),1,0])
 const results=await pageCheck(mDeck,plan.fresh)
 const ok=results.filter(x=>x.ok)
 assert.deepEqual([ok.length,results.find(x=>!x.ok).reason],[1,'decyzja nielegalna w kroku 4'])
 const added=ok[0].line
 added.source=comboTag(added.source,plan.fresh[results.indexOf(ok[0])],'')
 assert.deepEqual([added.source.sync,added.source.via,lineOrigin(added),originShort(added),comboSyncable(added)],['mcp','chatgpt','z ChatGPT (MCP)','z ChatGPT (MCP)',false])
 lib.push(added)
 // Następna synchronizacja: dodana linia to duplikat, odrzucona nie wraca do sprawdzenia, nic nie idzie do magazynu.
 plan=comboPlan({lines:lib,entries:r.entries,deleted:r.deleted,rejected:[comboLineId(bad)]})
 assert.deepEqual([plan.fresh.length,plan.dup,plan.push.length],[0,2,0])
 // Linia wprowadzona ręcznie w aplikacji: w planie wysyłki, zapis ze źródłem app; linie solvera i z pakietu talii wbudowanej zostają.
 const hand=memento.lines[3]
 const own=manualLine(deck,hand.opening,hand.picks).line
 const shipped={...own,key:'pakiet',opening:memento.lines[4].opening,picks:memento.lines[4].picks,source:{kind:'import',from:'pakiet'}}
 assert.deepEqual([own.source.kind,comboSyncable(own),comboSyncable(solver)],['manual',true,false])
 plan=comboPlan({lines:[...lib,own,shipped],entries:r.entries,deleted:r.deleted,shipped:['pakiet']})
 assert.deepEqual(plan.push,[own])
 await s.save({deck:{title:'Memento',deck:mDeck},line:toLine(deck,own)})
 const app=s.list(key).entries.filter(e=>e.file==='app')
 assert.deepEqual(app.map(e=>[e.id,e.source.kind,e.line.origin]),[[comboLineId(own),'app','manual']])
 assert.equal(comboPlan({lines:[...lib,own],...s.list(key)}).push.length,0)
 // Drugie urządzenie (telefon) bez tej linii: dostaje ją z pliku app z rodzajem sprzed zapisu.
 const phone=comboPlan({lines:[],...s.list(key)}).fresh.find(e=>e.file==='app')
 const tag=comboTag({kind:'import',was:'manual'},phone,'')
 assert.deepEqual([tag.kind,tag.sync,lineOrigin({source:tag})],['manual','app','wprowadzona ręcznie · z innego urządzenia'])
})

test('Usunięcie linii w aplikacji: oznaczenie w app.json, linia nie wraca z żadnego źródła; ponowny zapis ją przywraca',async()=>{
 const dir=home(),s=store(dir),key=comboDeckKey(mDeck)
 mkdirSync(join(dir,'combos-inbox'))
 writeFileSync(join(dir,'combos-inbox','mcp.json'),JSON.stringify({...memento,lines:[good]}))
 await s.inbox()
 const id=comboLineId(good)
 assert.deepEqual(comboPlan({lines:[],...s.list(key)}).fresh.map(e=>e.id),[id])
 const r=await s.remove({deck:{deck:mDeck},id})
 assert.equal(r.deleted,'2026-12-20T12:00:03.000Z')
 assert.ok(existsSync(join(dir,'combos',key,'chatgpt.json')))
 const listed=s.list(key)
 assert.deepEqual([listed.deleted,listed.entries.map(e=>e.file)],[[id],['chatgpt']])
 assert.equal(comboPlan({lines:[],...listed}).fresh.length,0)
 // Ten sam plik w skrzynce jeszcze raz (np. drugi eksport z MCP): wpis wraca do chatgpt.json, ale linia dalej jest ukryta.
 writeFileSync(join(dir,'combos-inbox','mcp.json'),JSON.stringify({...memento,lines:[good]}))
 await s.inbox()
 assert.equal(comboPlan({lines:[],...s.list(key)}).fresh.length,0)
 // Linia własna usunięta na jednym urządzeniu nie wraca też do wysyłki z drugiego.
 const mine={key:'m',opening:good.opening,picks:good.picks,source:{kind:'manual'},tags:['manual']}
 assert.equal(comboPlan({lines:[mine],...s.list(key)}).push.length,0)
 // Gracz zapisuje tę linię świadomie jeszcze raz: oznaczenie usunięcia znika.
 await s.save({deck:{deck:mDeck},line:comboCheckLine(good)})
 assert.deepEqual(s.list(key).deleted,[])
})

test('Genesys: klucz z formatem, walidacja w trybie Genesys (5 stref potworów, bez Extra Monster Zone)',async()=>{
 const dir=home(),seen=[]
 const s=store(dir,{check:args=>{seen.push(args);return threadCheck(args)}})
 const rules={format:'genesys',date:'2026-12-21',cap:100}
 mkdirSync(join(dir,'combos-inbox'))
 writeFileSync(join(dir,'combos-inbox','genesys.json'),JSON.stringify({...memento,deck:{...memento.deck,rules},lines:[good]}))
 const [out]=await s.inbox()
 assert.deepEqual([out.added,out.failed],[1,0])
 assert.deepEqual([seen[0].ruleset,seen[0].lenient],['genesys',true])
 const key=comboDeckKey({...mDeck,rules})
 assert.ok(key.startsWith('genesys-'))
 assert.equal(s.list(comboDeckKey(mDeck)).entries.length,0)
 const e=s.list(key).entries[0]
 assert.deepEqual([e.validation.ruleset,s.list(key).deck.format,s.list(key).deck.date,s.list(key).deck.cap],['genesys','genesys','2026-12-21',100])
 // Strona sprawdza linię na planszy talii: w Genesys 5 stref potworów, w TCG 7 (z Extra Monster Zone).
 const [g]=await pageCheck(mDeck,[e],{lenient:true,ruleset:'genesys'})
 const [t]=await pageCheck(mDeck,[e])
 assert.deepEqual([g.ok,g.line.frames.at(-1).m.length,t.ok,t.line.frames.at(-1).m.length],[true,5,true,7])
})

// Ta sama blokada co MCP z ygo-ai (<źródło>.json.lock, open wx): zegar i przerwy wstrzyknięte, bez zegara ściennego.
test('Blokada zapisu jak w MCP: zapis czeka na blokadę i nie gubi linii MCP, przeterminowana blokada przejęta, dwa procesy bez utraty wpisów',async()=>{
 const dir=home(),key=comboDeckKey(mDeck),deckDir=join(dir,'combos',key),t0=Date.UTC(2026,11,20,12)
 const deck=comboDeckInfo({title:'Memento',main:mDeck.main,extra:mDeck.extra})
 const entry=l=>({id:comboLineId(l),line:comboCheckLine(l),source:{kind:'chatgpt'},at:'x',validation:{ok:true,by:'mcp'}})
 const ids=f=>JSON.parse(readFileSync(join(deckDir,f),'utf8')).entries.map(e=>e.id)
 const hold=(file,ms)=>{writeFileSync(file,'4242');utimesSync(file,ms/1000,ms/1000)}
 mkdirSync(deckDir,{recursive:true})
 // MCP trzyma świeżą blokadę chatgpt.json i w tym czasie zapisuje swoją linię; aplikacja czeka, potem dopisuje swoją do pliku MCP.
 const lock=join(deckDir,'chatgpt.json.lock')
 hold(lock,t0)
 let waits=0
 const s=store(dir,{clock:{now:()=>t0},sleep:async ms=>{
   assert.equal(ms,COMBO_LOCK.pollMs)
   if(++waits===3){writeFileSync(join(deckDir,'chatgpt.json'),JSON.stringify({...comboFile(deck,'chatgpt'),entries:[entry(memento.lines[0])]}));rmSync(lock)}
 }})
 await s.update(deck,'chatgpt',f=>f.entries.push(entry(memento.lines[1])))
 assert.equal(waits,3)
 assert.deepEqual(ids('chatgpt.json'),[comboLineId(memento.lines[0]),comboLineId(memento.lines[1])])
 // Blokada app.json po awarii procesu (mtime 60 s temu, limit 30 s): przejęta bez czekania, zapis przechodzi i ją zwalnia.
 const logs=[],t=store(dir,{clock:{now:()=>t0},log:x=>logs.push(x),sleep:async()=>assert.fail('niepotrzebne czekanie')})
 hold(join(deckDir,'app.json.lock'),t0-60000)
 await t.save({deck:{deck:mDeck},line:comboCheckLine(good)})
 assert.deepEqual(ids('app.json'),[comboLineId(good)])
 assert.ok(logs.some(x=>/przejęto przeterminowaną blokadę .*app\.json\.lock/.test(x)))
 assert.deepEqual(readdirSync(deckDir).sort(),['app.json','chatgpt.json'])
 // Świeża blokada, która nie znika: po COMBO_LOCK.waitMs błąd, plik bez zmian, blokada innego procesu zostaje.
 hold(lock,t0)
 let now=t0
 const busy=store(dir,{clock:{now:()=>(now+=1000)},sleep:async()=>{}})
 await assert.rejects(busy.update(deck,'chatgpt',f=>f.entries.push(entry(memento.lines[2]))),/Trwa inny zapis do chatgpt\.json/)
 assert.ok(now-t0<COMBO_LOCK.staleMs)
 assert.equal(ids('chatgpt.json').length,2)
 assert.ok(existsSync(lock))
 rmSync(lock)
 // Dwa procesy dopisują naraz po 40 linii do tego samego chatgpt.json: wszystkie zostają, bez plików blokady i tymczasowych.
 const code=`import {ComboStore} from ${JSON.stringify(pathToFileURL(join(process.cwd(),'desktop-combos.js')).href)}
const {dir,deck,from}=JSON.parse(process.env.COMBO_TEST)
const s=new ComboStore({dir})
for(let i=0;i<40;i++){const line={opening:[from+i],picks:[0]};await s.update(deck,'chatgpt',f=>f.entries.push({line,source:{kind:'chatgpt'},at:'x'}))}`
 const run=from=>new Promise((resolve,reject)=>{
   const c=spawn(process.execPath,['--input-type=module','-e',code],{stdio:['ignore','inherit','inherit'],env:{...process.env,COMBO_TEST:JSON.stringify({dir,deck,from})}})
   c.on('error',reject);c.on('exit',n=>n?reject(Error('proces zapisu zakończył się kodem '+n)):resolve())
 })
 await Promise.all([run(1000),run(2000)])
 assert.equal(ids('chatgpt.json').length,82)
 assert.deepEqual(readdirSync(deckDir).sort(),['app.json','chatgpt.json'])
})

// ───── Skracanie ręki do użytych kart, replaces i nagrobki źródeł innych niż app, warianty klucza talii ─────
const ASH=14558127,IMPERM=10045474
const listOf=lines=>({app:'TCG Explorer',kind:'lines',version:2,deck:{title:'Memento',...mDeck},lines})
// Linia Memento z dołożonymi handtrapami, które leżą w ręce do końca (jak linie z MCP), w formacie pliku listy.
const padded=(deck,l,fill=[ASH,IMPERM])=>toLine(deck,manualCarry(deck,l,[...l.opening,...fill],{kind:'import'},{title:l.name}).line)
const mcpEntry=(l,extra={})=>({id:comboLineId(l),line:comboCheckLine(l),source:{kind:'chatgpt'},at:'2026-12-20T10:00:00.000Z',validation:{ok:true,by:'mcp'},...extra})
const mInfo=(rules)=>comboDeckInfo({title:'Memento',main:mDeck.main,extra:mDeck.extra,...(rules?{rules}:{})})
const writeSource=(dir,key,source,entries,deck=mInfo())=>{
 mkdirSync(join(dir,'combos',key),{recursive:true})
 writeFileSync(join(dir,'combos',key,source+'.json'),JSON.stringify({...comboFile(deck,source),entries}))
}
// Jedna synchronizacja biblioteki jak na stronie (studio-combosync.js: comboSync): lista z magazynu, plan, sprawdzenie
// w silniku (ręka skracana tylko wpisom źródeł innych niż app) i zmiana biblioteki.
async function sync(s,key,lib,{rules=null,rejected=[]}={}){
 const r=s.list(key,{deck:mDeck,...(rules?{rules}:{})})
 const plan=comboPlan({lines:lib,entries:r.entries,deleted:r.deleted,rejected,broken:r.broken,trim:COMBO_TRIM})
 const jobs=comboJobs(plan)
 const results=jobs.length?await pageCheck(mDeck,jobs.map(j=>j.entry),{lenient:!!rules,trim:jobs.map(j=>j.entry.file!=='app')}):[]
 return {r,plan,...comboApply(lib,plan,results)}
}
const sorted=ids=>ids.filter(Boolean).sort((a,b)=>a-b)
// Kroki linii; karty w „Wybierz · A + B” bez kolejności (zależy od układu talii po zdjęciu karty z ręki).
const movesOf=l=>l.frames.flatMap(f=>f.moves).map(m=>{const x=/^(.*? · )(.+)$/.exec(m);return x?x[1]+x[2].split(' + ').sort().join(' + '):m})

test('Skracanie ręki: linia z wypełniaczami dostaje rękę z użytych kart, te same decyzje i to samo pole; ręka z pliku zostaje w pochodzeniu',()=>{
 const deck=parse(ydkOf(mDeck)),full=padded(deck,good)
 assert.deepEqual([full.opening.length,full.opening.includes(ASH),full.opening.includes(IMPERM)],[3,true,true])
 const [plain]=manualImportList(deck,listOf([full])).results
 const [cut]=manualImportList(deck,listOf([full]),{trim:true}).results
 assert.deepEqual([plain.ok,plain.line.opening.length,plain.line.source.trim,plain.line.source.hand],[true,3,undefined,undefined])
 // Ręka z jednej karty, zapis decyzji jak w linii bez wypełniaczy (numery opcji przeliczone), kroki i pole bez zmian.
 assert.deepEqual([cut.ok,cut.line.opening,cut.line.source.hand,cut.line.source.trim,cut.line.source.stuck],[true,good.opening,full.opening,COMBO_TRIM,undefined])
 assert.deepEqual(cut.line.picks,good.picks)
 assert.notDeepEqual(plain.line.picks,good.picks)
 assert.deepEqual(movesOf(cut.line),movesOf(plain.line))
 const a=plain.line.frames.at(-1),b=cut.line.frames.at(-1)
 for(const k of ['monsters','spells','grave','banished'])assert.deepEqual(sorted(b[k]),sorted(a[k]),k)
 assert.deepEqual(sorted([...b.hand,ASH,IMPERM]),sorted(a.hand))
 assert.deepEqual(toLine(deck,cut.line).field,good.field)
 // Linia bez wypełniaczy zostaje, jaka była; próba jest odnotowana, żeby nie powtarzać jej przy każdej synchronizacji.
 const [same]=manualImportList(deck,listOf([good]),{trim:true}).results
 assert.deepEqual([same.line.opening,same.line.picks,same.line.source.hand,same.line.source.trim],[good.opening,good.picks,undefined,COMBO_TRIM])
 // Plik wczytany we „Własnym combo” ('file'): linia prowadzona ręcznie i linia solvera zostają z ręką z pliku.
 const file=manualImportList(deck,listOf([{...full,origin:'manual'},full,{...full,origin:'solver'}]),{trim:'file'}).results
 assert.deepEqual(file.map(r=>r.line.opening.length),[3,1,3])
 // Synchronizacja: decyzja linia po linii (wpis z pliku app nie jest skracany).
 const each=manualImportList(deck,listOf([full,full]),{trim:[false,true]}).results
 assert.deepEqual(each.map(r=>[r.line.opening.length,r.line.source.trim]),[[3,undefined],[1,COMBO_TRIM]])
 // trimHand wprost: zdjęte karty i brak kart, których nie dało się zdjąć.
 const hand=manualHand(deck,full.opening),t=trimHand(deck,hand,manualSteps(deck,hand,full.picks))
 assert.deepEqual([t.opening,sorted(t.cut),t.stuck],[good.opening,sorted([ASH,IMPERM]),[]])
})

test('Skracanie ręki nieudane: karta leży w ręce do końca, ale bez niej linia się nie odtwarza; zostaje pełna ręka z oznaczeniem',()=>{
 // Branded: Aluber + Blazing Cartesia do końca tury. Cartesia zostaje w ręce, a jej efekt z ręki jest krokiem linii.
 const deck=parse(readFileSync('branded.ydk','utf8'))
 const preset=JSON.parse(readFileSync('presets/branded.lines.json','utf8'))
 const line=[...preset.own,...preset.lines].find(l=>l.key==='62962630-95515789_0')
 const data={app:'TCG Explorer',kind:'lines',version:2,deck:{title:'Branded',main:deck.main,extra:deck.extra},lines:[{name:'Aluber + Cartesia',opening:line.opening,picks:line.picks,end:line.end}]}
 const [plain]=manualImportList(deck,data).results
 assert.deepEqual([plain.ok,plain.line.opening.length,plain.line.frames.at(-1).hand.includes(95515789)],[true,2,true])
 const [r]=manualImportList(deck,data,{trim:true}).results
 assert.deepEqual([r.ok,r.line.opening,r.line.picks,r.line.end],[true,plain.line.opening,plain.line.picks,plain.line.end])
 assert.deepEqual([r.line.source.trim,r.line.source.stuck,r.line.source.hand],[COMBO_TRIM,1,undefined])
 const entry=toLine(deck,plain.line)
 assert.deepEqual(toLine(deck,r.line).field,entry.field)
 const hand=manualHand(deck,line.opening),t=trimHand(deck,hand,manualSteps(deck,hand,line.picks,line.end))
 assert.deepEqual([t.opening,t.cut,t.stuck],[hand,[],[95515789]])
 // Oznaczenie przechodzi do pochodzenia linii z magazynu.
 const tag=comboTag(r.line.source,{id:comboLineId(entry),file:'chatgpt',source:{kind:'chatgpt'}},'')
 assert.deepEqual([tag.sync,tag.stuck,tag.trim,tag.hand],['mcp',1,COMBO_TRIM,undefined])
})

test('Dopasowanie do ręki po skróceniu: linia z wypełniaczami pasuje tylko do swojej ręki, skrócona do każdej ręki ze starterem',()=>{
 const deck=parse(ydkOf(mDeck)),full=padded(deck,good)
 const [plain]=manualImportList(deck,listOf([full])).results
 const [cut]=manualImportList(deck,listOf([full]),{trim:true}).results
 // Zwykła ręka: starter i cztery inne karty talii (bez Ash Blossom i Infinite Impermanence).
 const rest=[...new Set(mDeck.main)].filter(id=>id!==ASH&&id!==IMPERM&&!good.opening.includes(id)).slice(0,4)
 const hand=[...good.opening,...rest]
 assert.equal(hand.length,5)
 assert.deepEqual(handMatches([plain.line],hand,card),[])
 assert.deepEqual(handMatches([cut.line],hand,card).map(m=>m.l),[cut.line])
 // Ręka z tymi samymi wypełniaczami pasuje do obu, a ręka bez startera do żadnej.
 assert.equal(handMatches([plain.line,cut.line],[...full.opening,...rest.slice(0,2)],card).length,2)
 assert.deepEqual(handMatches([plain.line,cut.line],[ASH,IMPERM,...rest.slice(0,3)],card),[])
})

test('Skrzynka skraca rękę: wpis trzyma skróconą linię i rękę z pliku (hand); stara linia z MCP w bibliotece jest wymieniana, ręczna zostaje',async()=>{
 const dir=home(),s=store(dir),key=comboDeckKey(mDeck),deck=parse(ydkOf(mDeck)),full=padded(deck,good)
 mkdirSync(join(dir,'combos-inbox'))
 writeFileSync(join(dir,'combos-inbox','mcp.json'),JSON.stringify({...listOf([full]),source:'chatgpt'}))
 assert.deepEqual((await s.inbox()).map(r=>[r.added,r.failed]),[[1,0]])
 const [e]=s.list(key).entries
 assert.deepEqual([e.id,e.line.opening,e.line.picks,e.hand,e.validation.field],[comboLineId(good),good.opening,good.picks,full.opening,good.field])
 // MCP zapisał też pełną rękę wprost do pliku źródła (tak powstały linie sprzed tej zmiany), a biblioteka urządzenia ma ją
 // z poprzedniej wersji aplikacji: z pełną ręką i bez znacznika próby. Obok leży linia ręczna gracza o tych samych decyzjach.
 const other2=padded(deck,other)
 writeSource(dir,key,'chatgpt',[mcpEntry(other2)])
 const [old]=manualImportList(deck,listOf([other2])).results
 old.line.source=(({trim,hand,stuck,...x})=>x)(comboTag(old.line.source,{id:comboLineId(other2),file:'chatgpt',source:{kind:'chatgpt'}},''))
 const mine={...manualLine(deck,other2.opening,other2.picks).line}
 assert.deepEqual([mine.source,mine.picks],[{kind:'manual'},old.line.picks])
 const lib=[{key:'s1',opening:[54550967],picks:[0,0],tags:[],frames:[]},mine,old.line]
 const out=await sync(s,key,lib)
 assert.deepEqual([out.plan.renew.length,out.plan.fresh.length,out.added,out.updated,out.removed,out.changed],[1,0,0,1,0,true])
 assert.deepEqual(lib.map(l=>[l.opening.length,l.source?.sync??l.source?.kind??'solver']),[[1,'solver'],[3,'manual'],[1,'mcp']])
 assert.equal(lib[1],mine)
 const fresh=lib[2]
 assert.deepEqual([fresh.opening,fresh.picks,fresh.source.hand,fresh.source.id,fresh.source.trim],[other.opening,other.picks,other2.opening,comboLineId(other2),COMBO_TRIM])
 assert.deepEqual(out.swaps,[[old.line,fresh]])
 // Id w magazynie to id wpisu (pełna ręka), nie id liczone ze skróconej linii: tak trafia oznaczenie usunięcia.
 assert.deepEqual([comboStoreId(fresh),comboStoreIds(fresh),comboStoreId(mine)],[comboLineId(other2),[comboLineId(other2)],comboLineId(mine)])
 assert.notEqual(comboLineId(fresh),comboStoreId(fresh))
 // Następna synchronizacja nic nie zmienia; linia ręczna ma id wpisu MCP (ta sama ręka i decyzje), więc nie jest wysyłana.
 const again=await sync(s,key,lib)
 assert.deepEqual([again.plan.renew.length,again.plan.fresh.length,again.changed,again.plan.push],[0,0,false,[]])
})

test('replaces i nagrobek źródła MCP usuwają z biblioteki linie z MCP; linia ręczna o tych samych decyzjach i wpisy app.json zostają',async()=>{
 const dir=home(),s=store(dir),key=comboDeckKey(mDeck),deck=parse(ydkOf(mDeck))
 const [X,Y,R]=[good,other,memento.lines[2]],idX=comboLineId(X),idY=comboLineId(Y),idR=comboLineId(R)
 writeSource(dir,key,'chatgpt',[mcpEntry(X),mcpEntry(Y)])
 // Telefon ma obie linie z MCP. Komputer ma X wprowadzoną ręcznie (ta sama ręka i decyzje) i dostaje z MCP tylko Y.
 const phone=[],pc=[manualLine(deck,X.opening,X.picks).line]
 const mine=pc[0]
 assert.deepEqual([(await sync(s,key,phone)).added,(await sync(s,key,pc)).added],[2,1])
 assert.deepEqual([phone.map(l=>l.source.sync),pc.map(l=>l.source.sync??l.source.kind)],[['mcp','mcp'],['manual','mcp']])
 // Gracz zapisał też Y na innym urządzeniu: wpis w app.json.
 await s.save({deck:{title:'Memento',deck:mDeck},line:comboCheckLine(Y)})
 // MCP: nowa linia R zastępuje X, a Y dostaje nagrobek (skrzynka: replaces przy linii, delete w pliku).
 mkdirSync(join(dir,'combos-inbox'))
 writeFileSync(join(dir,'combos-inbox','poprawki.json'),JSON.stringify({...listOf([{...R,replaces:[idX,'zły-id',idR]}]),source:'chatgpt',delete:[idY]}))
 assert.deepEqual((await s.inbox()).map(r=>[r.added,r.failed]),[[1,0]])
 const file=JSON.parse(readFileSync(join(dir,'combos',key,'chatgpt.json'),'utf8'))
 assert.deepEqual(file.entries.map(e=>[e.id,e.replaces??null,!!e.deleted,!!e.line]),[[idX,null,false,true],[idY,null,true,true],[idR,[idX],false,true]])
 const r=s.list(key)
 assert.deepEqual(r.entries.map(e=>[e.id,e.file]),[[idY,'app'],[idR,'chatgpt']])
 assert.deepEqual([r.deleted,r.retired],[[],[{id:idX,why:'replaced',by:idR},{id:idY,why:'deleted'}]])
 // Telefon: obie linie z MCP znikają (X zastąpiona, Y usunięta), R dochodzi, a Y wraca jako linia gracza z innego urządzenia.
 const a=await sync(s,key,phone)
 assert.deepEqual([a.added,a.updated,a.removed,a.plan.drop.length,a.plan.replaced.length],[2,1,1,2,1])
 assert.deepEqual(phone.map(l=>[comboStoreId(l),l.source.sync]).sort(),[[idR,'mcp'],[idY,'app']].sort())
 // Komputer: linia z MCP (Y) znika, linia ręczna X zostaje nietknięta i idzie do magazynu jako linia gracza.
 const b=await sync(s,key,pc)
 assert.deepEqual([b.plan.drop.map(comboStoreId),b.added,b.removed,b.updated,b.plan.push],[[idY],2,1,0,[mine]])
 assert.equal(pc[0],mine)
 assert.deepEqual(pc.map(l=>[comboStoreId(l),l.source.sync??l.source.kind]).sort(),[[idX,'manual'],[idR,'mcp'],[idY,'app']].sort())
 // replaces w app.json nic nie znaczy; nagrobek MCP nie ukrywa wpisu app.json o tym samym id.
 const view=comboView([{key,source:'app',data:comboCheckFile({...comboFile(mInfo(),'app'),entries:[{...mcpEntry(Y),source:{kind:'app'},replaces:[idR]}]})},
   {key,source:'chatgpt',data:comboCheckFile({...comboFile(mInfo(),'chatgpt'),entries:[mcpEntry(R),{id:idY,source:{kind:'chatgpt'},at:'x',deleted:'2026-12-21T10:00:00.000Z'}]})}],key)
 assert.deepEqual(view.entries.map(e=>[e.id,e.file]),[[idY,'app'],[idR,'chatgpt']])
 // Źródło, którego pliku nie da się odczytać: nic nie znika z biblioteki, dopóki plik nie wróci.
 writeFileSync(join(dir,'combos',key,'chatgpt.json'),'{"kind":')
 const broken=s.list(key)
 assert.deepEqual([broken.broken,broken.entries.map(e=>e.file)],[['chatgpt'],['app']])
 assert.deepEqual(comboPlan({lines:phone,...broken,trim:COMBO_TRIM}).drop,[])
 // Wpisu nie ma już w pliku źródła (MCP usunął go bez nagrobka): linia z MCP też znika, linie gracza zostają.
 writeSource(dir,key,'chatgpt',[])
 const c=await sync(s,key,phone)
 assert.deepEqual([c.removed,phone.map(l=>l.source.sync)],[1,['app']])
})

test('Linia usunięta przez gracza nie wraca: ani z tego samego wpisu, ani gdy nowy wpis ją zastępuje (następca jest nową linią)',async()=>{
 const dir=home(),s=store(dir),key=comboDeckKey(mDeck),deck=parse(ydkOf(mDeck)),full=padded(deck,good)
 const R=memento.lines[2],idFull=comboLineId(full),idR=comboLineId(R)
 writeSource(dir,key,'chatgpt',[mcpEntry(full)])
 const lib=[]
 await sync(s,key,lib)
 assert.deepEqual([lib.length,lib[0].opening,comboStoreId(lib[0])],[1,good.opening,idFull])
 // „Usuń” we „Własnym combo”: oznaczenie dostaje id wpisu magazynu, a linia znika z biblioteki.
 for(const id of comboStoreIds(lib[0]))await s.remove({deck:{deck:mDeck},id})
 lib.length=0
 assert.deepEqual(s.list(key).deleted,[idFull])
 let out=await sync(s,key,lib)
 assert.deepEqual([out.plan.fresh.length,out.added,lib.length],[0,0,0])
 // MCP zapisuje następcę usuniętej linii: następca dochodzi jako nowa linia, usunięta nie wraca.
 writeSource(dir,key,'chatgpt',[mcpEntry(full),mcpEntry(R,{replaces:[idFull]})])
 out=await sync(s,key,lib)
 assert.deepEqual([out.added,lib.map(comboStoreId),s.list(key).deleted],[1,[idR],[idFull]])
 // MCP zdejmuje replaces i zapisuje tę linię jeszcze raz: dalej ukryta, dopóki gracz sam jej nie zapisze.
 writeSource(dir,key,'chatgpt',[mcpEntry(full,{at:'2026-12-22T10:00:00.000Z'}),mcpEntry(R)])
 out=await sync(s,key,lib)
 assert.deepEqual([out.plan.fresh.length,lib.map(comboStoreId)],[0,[idR]])
 // Gracz usuwa też następcę: znika i on.
 await s.remove({deck:{deck:mDeck},id:idR})
 lib.length=0
 assert.equal((await sync(s,key,lib)).added,0)
})

test('Stare pliki magazynu bez nowych pól czytają się jak dotąd; replaces, hand i nagrobki przechodzą przez zapis pod blokadą',async()=>{
 const dir=home(),s=store(dir),key=comboDeckKey(mDeck),id=comboLineId(good)
 // Plik w kształcie zapisanym przez MCP przed tą zmianą (wersja 1, bez replaces, hand i nagrobków).
 const old={app:'TCG Explorer',kind:'combo-store',version:1,
   deck:{key,name:'Memento',preset:null,format:'tcg',date:null,lenient:false,main:mDeck.main,extra:mDeck.extra},source:'chatgpt',updated:'2026-12-21T19:33:03.802Z',
   entries:[{id,line:comboCheckLine(good),source:{kind:'chatgpt'},at:'2026-12-21T19:33:03.802Z',description:'opis',
     validation:{ok:true,by:'mcp',how:'exact',ruleset:'tcg',engine:{build:'2bf0613f5e1a2337',commit:'0c10862dae7c',list:'2026.10 TCG'},field:good.field,at:'2026-12-21T19:33:03.802Z'}}]}
 mkdirSync(join(dir,'combos',key),{recursive:true})
 writeFileSync(join(dir,'combos',key,'chatgpt.json'),JSON.stringify(old))
 const r=s.list(key)
 assert.deepEqual([r.key,r.deck.name,r.deleted,r.retired,r.variants,r.broken],[key,'Memento',[],[],[],[]])
 assert.deepEqual(r.entries,[{...old.entries[0],file:'chatgpt'}])
 // Plan bez nowych parametrów (stare wywołanie) i z nimi: ten sam wpis do dodania, nic do usunięcia ani wymiany.
 for(const plan of [comboPlan({lines:[],entries:r.entries,deleted:r.deleted}),comboPlan({lines:[],...r,trim:COMBO_TRIM})])
   assert.deepEqual([plan.fresh.map(e=>e.id),plan.push,plan.dup,plan.drop,plan.replaced,plan.renew],[[id],[],0,[],[],[]])
 // Linia pobrana przez starszą aplikację (bez znacznika próby): do ponownego sprawdzenia tylko, gdy strona poda numer metody.
 const line={key:'k',opening:good.opening,picks:good.picks,tags:['manual'],frames:[],source:{kind:'import',sync:'mcp',via:'chatgpt',id}}
 assert.deepEqual([comboPlan({lines:[line],...r}).renew.length,comboPlan({lines:[line],...r,trim:COMBO_TRIM}).renew.map(x=>[x.entry.id,x.line]),
   comboPlan({lines:[{...line,source:{...line.source,trim:COMBO_TRIM}}],...r,trim:COMBO_TRIM}).renew.length],[0,[[id,line]],0])
 // Nowe pola: tylko poprawne id (bez własnego i powtórzeń), ręka dłuższa od ręki linii; zapis pod blokadą ich nie gubi.
 const idO=comboLineId(other)
 await s.update(mInfo(),'chatgpt',f=>{
   Object.assign(f.entries[0],{replaces:[idO,idO,id,'x',5],hand:[...good.opening,ASH]})
   f.entries.push({id:idO,source:{kind:'chatgpt'},at:'2026-12-22T10:00:00.000Z',deleted:'2026-12-22T10:00:00.000Z'},{...mcpEntry(memento.lines[2]),hand:memento.lines[2].opening,replaces:'x'})
 })
 await s.update(mInfo(),'chatgpt',()=>{})
 const file=JSON.parse(readFileSync(join(dir,'combos',key,'chatgpt.json'),'utf8'))
 assert.deepEqual(file.entries.map(e=>[e.id,e.replaces??null,e.hand??null,e.deleted??null,!!e.line]),
   [[id,[idO],[...good.opening,ASH],null,true],[idO,null,null,'2026-12-22T10:00:00.000Z',false],[comboLineId(memento.lines[2]),null,null,null,true]])
 assert.deepEqual([file.version,COMBO_STORE_VERSION],[1,1])
 assert.deepEqual(readdirSync(join(dir,'combos',key)),['chatgpt.json'])
 // Zapis poprawek ze skrzynki czeka na tę samą blokadę co każdy zapis: zajęta blokada = plik w failed, magazyn bez zmian.
 const t0=Date.UTC(2026,11,20,12),lock=join(dir,'combos',key,'chatgpt.json.lock')
 writeFileSync(lock,'4242');utimesSync(lock,t0/1000,t0/1000)
 let now=t0
 const busy=store(dir,{clock:{now:()=>(now+=1000)},sleep:async()=>{},check:async()=>({results:[]})})
 mkdirSync(join(dir,'combos-inbox'))
 const tombs=JSON.stringify({...listOf([]),source:'chatgpt',delete:[id]})
 writeFileSync(join(dir,'combos-inbox','nagrobki.json'),tombs)
 const [held]=await busy.inbox()
 assert.deepEqual([held.added,held.failed],[0,1])
 assert.match(held.reasons[0],/Trwa inny zapis do chatgpt\.json/)
 assert.equal(s.list(key).entries.length,2)
 assert.ok(existsSync(lock))
 rmSync(lock)
 writeFileSync(join(dir,'combos-inbox','nagrobki.json'),tombs)
 assert.deepEqual((await s.inbox()).map(x=>[x.added,x.failed]),[[0,0]])
 assert.deepEqual([s.list(key).entries.map(e=>e.id),s.list(key).retired.map(x=>[x.id,x.why])],[[comboLineId(memento.lines[2])],[[id,'deleted'],[idO,'deleted']]])
 assert.deepEqual(readdirSync(join(dir,'combos',key)),['chatgpt.json'])
})

test('Jeden zapis dla obu kluczy talii: talia z datą listy czyta linie MCP spod klucza bez daty (i odwrotnie), po sprawdzeniu w silniku',async()=>{
 const dir=home(),s=store(dir),rules={format:'tcg',date:'2026-10-19'}
 const key=comboDeckKey(mDeck),dated=comboDeckKey({...mDeck,rules}),genesys=comboDeckKey({...mDeck,rules:{format:'genesys',date:'2026-12-21',cap:100}})
 assert.equal(new Set([key,dated,genesys]).size,3)
 assert.equal(comboCardsKey(mDeck),comboCardsKey({...mDeck,rules}))
 assert.equal(comboCardsKey({main:mDeck.main.slice().reverse(),extra:mDeck.extra}),comboCardsKey(mDeck))
 assert.notEqual(comboCardsKey({...mDeck,rules:{format:'genesys'}}),comboCardsKey(mDeck))
 assert.notEqual(comboCardsKey({main:mDeck.main.slice(1),extra:mDeck.extra}),comboCardsKey(mDeck))
 // MCP zapisał linię raz, pod kluczem bez daty. Talii z datą jeszcze nie ma w magazynie: strona podaje listę kart.
 writeSource(dir,key,'chatgpt',[mcpEntry(good)])
 writeSource(dir,genesys,'chatgpt',[mcpEntry(other)],mInfo({format:'genesys',date:'2026-12-21',cap:100}))
 assert.deepEqual(s.list(dated).entries,[])
 const r=s.list(dated,{deck:mDeck,rules})
 assert.deepEqual([r.variants,r.entries.map(e=>[e.id,e.file,e.from]),r.deck],[[key],[[comboLineId(good),'chatgpt',key]],null])
 assert.throws(()=>s.list(dated,{deck:mDeck}),/nie pasuje do listy kart/)
 // Linia trafia do biblioteki talii z datą po sprawdzeniu w silniku w jej trybie (talia z edytora).
 const lib=[]
 const out=await sync(s,dated,lib,{rules})
 assert.deepEqual([out.added,lib.map(l=>[l.source.sync,comboStoreId(l)])],[1,[['mcp',comboLineId(good)]]])
 // Linie gracza (app.json) nie przechodzą między wariantami; usunięcie w talii z datą ukrywa linię tylko w niej.
 await s.save({deck:{title:'Memento',deck:mDeck,rules},line:comboCheckLine(memento.lines[2])})
 await s.remove({deck:{deck:mDeck,rules},id:comboLineId(good)})
 const a=s.list(dated),b=s.list(key)
 assert.deepEqual([a.variants,a.deleted,a.entries.map(e=>[e.file,e.from??null])],[[key],[comboLineId(good)],[['app',null],['chatgpt',key]]])
 assert.deepEqual([b.variants,b.deleted,b.entries.map(e=>[e.file,e.from??null])],[[dated],[],[['chatgpt',null]]])
 assert.equal(comboPlan({lines:[],...a}).fresh.some(e=>e.id===comboLineId(good)),false)
 // Ta sama linia zapisana pod oba klucze (jak dotąd) wychodzi raz; nagrobek pod jednym kluczem ukrywa starszą kopię pod drugim,
 // a kopia zapisana po nagrobku zostaje.
 writeSource(dir,dated,'chatgpt',[mcpEntry(good),mcpEntry(other)],mInfo(rules))
 writeSource(dir,key,'chatgpt',[mcpEntry(good),mcpEntry(other)])
 assert.deepEqual(s.list(key).entries.map(e=>[e.id,e.from??null]),[[comboLineId(good),null],[comboLineId(other),null]])
 writeSource(dir,key,'chatgpt',[mcpEntry(good),{id:comboLineId(other),source:{kind:'chatgpt'},at:'x',deleted:'2026-12-21T10:00:00.000Z'}])
 assert.deepEqual([s.list(key).entries.map(e=>e.id),s.list(key).retired],[[comboLineId(good)],[{id:comboLineId(other),why:'deleted'}]])
 writeSource(dir,dated,'chatgpt',[mcpEntry(other,{at:'2026-12-22T10:00:00.000Z'})],mInfo(rules))
 assert.deepEqual(s.list(key).entries.map(e=>[e.id,e.from??null]),[[comboLineId(good),null],[comboLineId(other),dated]])
 // replaces pod jednym kluczem zastępuje linię także pod drugim.
 writeSource(dir,key,'chatgpt',[mcpEntry(memento.lines[2],{replaces:[comboLineId(other)]})])
 assert.deepEqual([s.list(dated).entries.filter(e=>e.file!=='app').map(e=>[e.id,e.from??null]),s.list(dated).retired],
   [[[comboLineId(memento.lines[2]),key]],[{id:comboLineId(other),why:'replaced',by:comboLineId(memento.lines[2])}]])
 // Katalog z nagłówkiem innej talii niż jego klucz nie jest wariantem.
 writeSource(dir,'tcg-00000000000000ff','chatgpt',[mcpEntry(good)])
 assert.deepEqual(s.variants(key),[dated])
})


test('Eksport i magazyn zachowują niepuste draws bez zmiany odcisków i odczytują stare wpisy',async()=>{
 const deck=parse(ydkOf(mDeck)),[imported]=manualImportList(deck,{...memento,lines:[good]}).results
 assert.equal(imported.ok,true)
 const base=imported.line, draws=[mDeck.main[0],mDeck.main[0]],withDraw={...base,draws}
 const [exported]=listFile(mDeck,'Memento',[withDraw]).lines
 assert.deepEqual(exported.draws,draws)
 assert.deepEqual(lineFile(mDeck,withDraw).draws,draws)
 assert.deepEqual(manualBrief([withDraw])[0].draws,draws)
 const noDraw={...base};delete noDraw.draws
 const [old]=listFile(mDeck,'Memento',[noDraw]).lines
 assert.equal(Object.hasOwn(old,'draws'),false)
 assert.equal(Object.hasOwn(comboCheckLine({...old,draws:[]}), 'draws'),false)
 assert.throws(()=>comboCheckLine({...old,draws:['bad']}),/draws/)
 assert.equal(comboLineId(exported),comboLineId(old))
 const raw={steps:[{response:0}],board:{hand:[]}}
 assert.equal(fingerprint(raw),fingerprint({...raw,draws}))
 const dir=home(),s=store(dir),key=comboDeckKey(mDeck)
 await s.save({deck:{deck:mDeck},line:exported})
 assert.deepEqual(s.list(key).entries[0].line.draws,draws)
 assert.deepEqual(JSON.parse(readFileSync(join(dir,'combos',key,'app.json'),'utf8')).entries[0].line.draws,draws)
 await s.save({deck:{deck:mDeck},line:old})
 assert.equal(Object.hasOwn(s.list(key).entries[0].line,'draws'),false)
 const checked=manualImportList(deck,{...memento,lines:[exported]}).results[0]
 assert.equal(checked.ok,true)
 assert.ok(Array.isArray(checked.line.draws))
})


test('Solver → eksport → magazyn → replay i biblioteka zachowuje rzeczywiste dobrania',async()=>{
 const deck=parse(readFileSync('demo.ydk','utf8')),pot=55144522
 deck.main.push(pot)
 const raw=discover(deck,[pot],{budget:1}).lines[0]
 assert.ok(raw.draws.length)
 const route=lesson(deck,[pot],raw)
 assert.deepEqual(route.draws,raw.draws)
 const exported=listFile(deck,'Demo',[route]).lines[0]
 assert.deepEqual(exported.draws,raw.draws)
 const dir=home(),s=store(dir),key=comboDeckKey(deck)
 await s.save({deck:{deck},line:exported})
 const listed=s.list(key),plan=comboPlan({lines:[],...listed})
 const results=manualImportList(deck,{kind:'lines',version:2,deck,lines:comboJobs(plan).map(j=>j.entry.line)},{lenient:true}).results
 assert.equal(results[0].ok,true)
 const library=[]
 assert.equal(comboApply(library,plan,results).added,1)
 assert.deepEqual(library[0].draws,raw.draws)
})

test('Linia złożona z szukaczem zachowuje composed w eksporcie, magazynie i bibliotece; zły zapis nie odrzuca linii',async()=>{
 const deck=parse(readFileSync('toon.ydk','utf8')),TENKI=57103969,FRAKTALL=87209160,composed={seeker:TENKI,target:FRAKTALL}
 const starter=discover(deck,[FRAKTALL],{budget:2}).lines.map(raw=>lesson(deck,[FRAKTALL],raw))[0]
 const {line}=composeSeeker(deck,TENKI,starter),plain={...line};delete plain.composed
 assert.deepEqual(line.composed,composed)
 const exported=listFile(deck,'Toon',[line]).lines[0],old=listFile(deck,'Toon',[plain]).lines[0]
 assert.deepEqual([exported.composed,lineFile(deck,line).composed],[composed,composed])
 // Zapis bez oznaczenia jest jak dotąd, a oznaczenie nie zmienia id linii.
 assert.equal(JSON.stringify(comboCheckLine({...exported,composed:undefined})),JSON.stringify(comboCheckLine(old)))
 assert.equal('composed' in comboCheckLine(old),false)
 assert.equal(comboLineId(exported),comboLineId(old))
 for(const wrong of [{seeker:FRAKTALL,target:TENKI},{seeker:TENKI},{seeker:TENKI,target:TENKI},{seeker:'1',target:-2},'x',null])
   assert.equal('composed' in comboCheckLine({...exported,composed:wrong}),false)
 const dir=home(),s=store(dir),key=comboDeckKey(deck)
 await s.save({deck:{deck},line:exported})
 const listed=store(dir).list(key),plan=comboPlan({lines:[],...listed})
 assert.deepEqual(listed.entries[0].line.composed,composed)
 const results=manualImportList(deck,{kind:'lines',version:2,deck,lines:comboJobs(plan).map(j=>j.entry.line)}).results,library=[]
 assert.equal(comboApply(library,plan,results).added,1)
 assert.deepEqual(library[0].composed,composed)
 assert.equal(composedNote(library[0],ids=>ids.map(id=>card(id).name).join(' + ')),'Złożona: Fire Formation - Tenki → Tri-Brigade Fraktall')
 // Pojedynczy plik linii i karta spoza talii.
 assert.deepEqual(manualImportList(deck,JSON.parse(JSON.stringify(lineFile(deck,line)))).results[0].line.composed,composed)
 const foreign=manualImportList(deck,{...lineFile(deck,line),composed:{seeker:TENKI,target:89631139}}).results[0]
 assert.deepEqual([foreign.ok,'composed' in foreign.line],[true,false])
})
