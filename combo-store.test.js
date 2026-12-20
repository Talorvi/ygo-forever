import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,readdirSync,existsSync,rmSync,utimesSync} from 'node:fs'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {spawn} from 'node:child_process'
import {tmpdir} from 'node:os'
import {comboHash,comboDeckKey,comboDeckInfo,comboKeyOk,comboSourceOk,comboLineId,comboCheckLine,comboCheckFile,comboPlan,comboSyncable,comboTag,comboFile,COMBO_LIMITS} from './combo-store.js'
import {ComboStore,threadCheck,COMBO_LOCK} from './desktop-combos.js'
import {listFile,lineOrigin,originShort} from './manual-data.js'
import {parse} from './cards.js'
import {manualLine} from './manual.js'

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
const pageCheck=(deck,entries,{lenient=false,ruleset=null}={})=>threadCheck({ydk:ydkOf(deck),lenient,ruleset,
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
