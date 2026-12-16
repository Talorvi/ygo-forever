import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {parse,openings,name} from './cards.js'
import {search} from './search.js'
import {discover} from './discovery.js'
import {replay} from './decisions.js'
import {lesson} from './studio-engine.js'
import {burnLabel,stageDamage,isWinLine,listFile,lineFile} from './manual-data.js'
import {manualSteps,manualImportList,manualImport,manualState,manualLine,variantsAround} from './manual.js'
import {burnOf,burnPotential,burnContext} from './discovery.js'
import {burnSource} from './psct.js'

const load=file=>parse(readFileSync(file,'utf8'))
test('Talie Toon FTK i Cyber Dragon importują się i silnik wczytuje ich skrypty',()=>{
  const sizes={'toon-ftk.ydk':[40,15,0],'cyber-dragon.ydk':[41,15,0]}
  for(const [file,size] of Object.entries(sizes)){
    // Plik bez zmian względem uploadu: pierwsza linia z autorem talii zostaje.
    assert.match(readFileSync(file,'utf8'),/^#created by /,file)
    const deck=load(file)
    assert.deepEqual([deck.main.length,deck.extra.length,deck.side.length],size,file)
    const r=search(deck,openings(deck.main)[0],{budget:1})
    assert.deepEqual(r.issues,[],file)
  }
})

const ftk=load('toon-ftk.ydk')
const RABBIT=45536531,CANNON=79875176,BURN={budget:12,method:'deep',burn:true}
test('Wariant „1.3 • FTK / obrażenia” liczy obrażenia linii i ustawia linie według nich; zwykłe 1.3 bez zmian',()=>{
  const opening=[RABBIT,CANNON]
  const plain=discover(ftk,opening,{budget:12,method:'deep'})
  const burn=discover(ftk,opening,BURN)
  assert.deepEqual(burn.issues,[])
  assert.equal(burn.runs,plain.runs)
  // zwykłe linie nie niosą pól obrażeń
  assert.ok(plain.lines.every(l=>!('damage' in l)&&!('lp' in l)&&!('win' in l)))
  assert.ok(burn.lines.every(l=>Number.isInteger(l.damage)&&l.lp===8000-l.damage&&!l.win))
  // Toon Cannon Soldier: 500 za każde poświęcenie; „poświęć: zadaj” na końcu rozgrywki, więc trzy poświęcenia (Rabbit, Animimicat, on sam)
  assert.equal(burn.stats.damage,1500)
  assert.equal(burn.stats.wins,0)
  assert.equal(burn.lines[0].damage,1500)
  for(let i=1;i<burn.lines.length;i++)assert.ok(burn.lines[i-1].damage>=burn.lines[i].damage)
  assert.ok(Math.max(...plain.lines.map(l=>l.value))>=burn.lines[0].value)
  for(const l of burn.lines.slice(0,8))assert.ok(replay(ftk,opening,l))
  // inna liczba obrażeń w zapisie: odtworzenie odrzuca linię
  assert.equal(replay(ftk,opening,{...burn.lines[0],damage:500}),false)
  const route=lesson(ftk,opening,burn.lines[0])
  assert.deepEqual([route.damage,route.lp,route.win],[1500,6500,undefined])
  assert.deepEqual([route.frames[0].lp,route.frames.at(-1).lp],[8000,6500])
  // zwykła linia bez obrażeń: zapis bez pól lp
  const quiet=lesson(ftk,opening,plain.lines[0])
  assert.ok(quiet.damage===undefined&&quiet.frames.every(f=>!('lp' in f)))
  assert.throws(()=>discover(ftk,opening,{...BURN,endTurn:true}))
})
test('Wariant FTK: LP rywala spada do 0, linia kończy się zwycięstwem i odtwarza się w silniku',()=>{
  const opening=[RABBIT,CANNON],settings={rivalLP:1000}
  const r=discover(ftk,opening,{...BURN,settings})
  assert.deepEqual(r.issues,[])
  assert.ok(r.stats.wins>=1)
  const best=r.lines[0],wins=r.lines.filter(l=>l.win)
  assert.deepEqual([best.win,best.damage,best.lp],[true,1000,0])
  // linie ze zwycięstwem na czele listy, każda kończy się przy 1000 obrażeń
  assert.ok(wins.length>=1&&r.lines.slice(0,wins.length).every(l=>l.win&&l.damage===1000&&l.lp===0))
  // ostatnia akcja przed zwycięstwem: efekt Toon Cannon Soldier (potem jego poświęcenie i odpowiedzi w łańcuchu)
  assert.equal(best.steps.filter(s=>/^Aktywuj · /.test(s.label)).at(-1).label,'Aktywuj · '+name(CANNON))
  assert.ok(replay(ftk,opening,best,null,settings))
  // bez ostatniego kroku nie ma zwycięstwa; przy 8000 LP ta sama linia nie wygrywa
  assert.equal(replay(ftk,opening,{...best,steps:best.steps.slice(0,-1)},null,settings),false)
  assert.equal(replay(ftk,opening,best),false)
  const route=lesson(ftk,opening,best,settings)
  assert.deepEqual([route.win,route.damage,route.lp],[true,1000,0])
  assert.deepEqual(route.frames.at(-1).monsters,best.board.monsters)
  assert.equal(route.frames.at(-1).lp,0)
  assert.ok(route.frames.at(-2).lp>0&&route.frames.at(-2).moves.includes('Aktywuj · '+name(CANNON)))
  // powtórzenie daje to samo
  const again=discover(ftk,opening,{...BURN,settings})
  assert.deepEqual(again.lines.map(l=>[l.steps.map(s=>s.label),l.board,l.damage]),r.lines.map(l=>[l.steps.map(s=>s.label),l.board,l.damage]))
})
test('Widok linii FTK: znaczek listy i obrażenia etapów',()=>{
  const frames=[{lp:8000},{lp:8000},{lp:7500},{lp:0}]
  assert.equal(burnLabel({win:true,damage:8000,frames}),'FTK • 8000')
  assert.equal(burnLabel({damage:1000,frames}),'Obrażenia • 1000')
  // linie bez obrażeń (wszystkie dotychczasowe metody) nie dostają znaczka
  assert.equal(burnLabel({frames:[{},{}]}),null)
  assert.equal(burnLabel({damage:0,frames}),null)
  assert.deepEqual([0,1,2,3].map(i=>stageDamage({frames},i)),[0,500,7500,0])
  assert.equal(stageDamage({frames:[{},{}]},0),0)
  assert.ok(isWinLine({win:true})&&!isWinLine({damage:500}))
})
test('Ręczne FTK na toon-ftk.ydk (Funny Dark Rabbit + Blue-Eyes Toon Dragon): plik linii wygrywa z dokładnie 8000 obrażeń',()=>{
  const file=JSON.parse(readFileSync('toon-ftk-8000.json','utf8'))
  const e=file.lines[0]
  assert.deepEqual([e.opening,e.win,e.damage],[[RABBIT,53183600],true,8000])
  const raw=manualSteps(ftk,e.opening,e.picks)
  assert.deepEqual([raw.win,raw.damage],[true,8000])
  assert.ok(replay(ftk,e.opening,raw))
  // jedna decyzja mniej: bez zwycięstwa; inna liczba obrażeń w zapisie: odrzucona
  assert.equal(replay(ftk,e.opening,{...raw,damage:7500}),false)
  assert.throws(()=>manualSteps(ftk,e.opening,e.picks.slice(0,-1)))
  // import listy przenosi zwycięstwo i obrażenia; etapy: 6 × 1000 (Warlock) i 4 × 500 (Toon Cannon Soldier)
  const [r]=manualImportList(ftk,JSON.stringify(file)).results
  assert.ok(r.ok,r.reason)
  assert.deepEqual([r.line.win,r.line.damage,r.line.lp,r.line.frames.at(-1).lp],[true,8000,0,0])
  const hits=r.line.frames.map((_,i)=>stageDamage(r.line,i)).filter(Boolean)
  assert.deepEqual(hits.sort((a,b)=>b-a),[1000,1000,1000,1000,1000,1000,500,500,500,500])
  // eksport (lista i pojedynczy plik) zachowuje pola, a import z fałszywą liczbą obrażeń jest odrzucany
  assert.deepEqual([listFile(ftk,'t',[r.line]).lines[0].win,listFile(ftk,'t',[r.line]).lines[0].damage],[true,8000])
  const one=lineFile(ftk,r.line)
  assert.deepEqual([one.win,one.damage],[true,8000])
  assert.equal(manualImport(ftk,one).line.win,true)
  assert.throws(()=>manualImport(ftk,{...one,damage:7000}),/7000/)
  assert.equal(manualImportList(ftk,JSON.stringify({...file,lines:[{...e,damage:7000}]})).results[0].ok,false)
  // „Własne combo”: po ostatniej decyzji stan zwycięstwa, linię można zapisać
  const s=manualState(ftk,e.opening,e.picks)
  assert.deepEqual([s.over,s.win,s.damage,s.lp,s.canEnd],[true,true,8000,0,true])
  assert.equal(manualState(ftk,e.opening,e.picks.slice(0,100)).win,undefined)
})
test('Źródła obrażeń z tekstu karty: „za każdą aktywację” i „poświęć: zadaj”; potencjał obrażeń pola',()=>{
  const WARLOCK=29436665,TOC=89997728,BOOKMARK=91500017,PTW=7293697
  assert.deepEqual(burnOf(WARLOCK),{kind:'activate',fuel:'normal',amount:1000})
  assert.deepEqual(burnOf(CANNON),{kind:'tribute',amount:500,once:false})
  assert.equal(burnOf(RABBIT),null)
  assert.deepEqual(burnSource('Once per turn: You can Tribute 1 monster; inflict 800 damage to your opponent.',0x21),{kind:'tribute',amount:800,once:true})
  assert.equal(burnSource('Inflict 500 damage to your opponent.',2),null)
  const board=(monsters,hand)=>({monsters,spells:[],hand,grave:[],banished:[],facedown:[]})
  // Warlock razy Normal Spelle w ręce (Field Spell się nie liczy); Toon Cannon Soldier razy potwory na polu
  assert.equal(burnPotential(board([WARLOCK],[TOC,BOOKMARK,PTW])),2000)
  assert.equal(burnPotential(board([CANNON,RABBIT,WARLOCK],[TOC])),2500)
  assert.equal(burnPotential({...board([WARLOCK],[TOC]),facedown:[WARLOCK]}),0)
  assert.equal(burnPotential(board([RABBIT],[TOC])),0)
  assert.equal(burnContext(load('demo.ydk')),null)
})
test('Wariant FTK od zera: Funny Dark Rabbit + Blue-Eyes Toon Dragon dochodzi do obrażeń Dark Eradicator Warlock',()=>{
  const r=discover(ftk,[RABBIT,53183600],{budget:24,method:'deep',burn:true})
  assert.deepEqual(r.issues,[])
  // przed rankingiem wariantu: 0 obrażeń (Normal Spelle zużyte przed Warlockiem)
  assert.ok(r.stats.damage>=1000)
  assert.ok(r.lines[0].damage>=1000&&replay(ftk,[RABBIT,53183600],r.lines[0]))
})
test('„Szukaj wariantów” od ręcznej linii z obrażeniami: z pierwszych 160 decyzji FTK solver dogrywa zwycięstwo z 8000',()=>{
  const e=JSON.parse(readFileSync('toon-ftk-8000.json','utf8')).lines[0]
  const {line}=manualLine(ftk,e.opening,e.picks.slice(0,160))
  assert.deepEqual([line.damage,line.win],[3000,undefined])
  const r=variantsAround(ftk,line,{budget:24})
  assert.deepEqual(r.issues,[])
  assert.equal(r.base.damage,3000)
  const win=r.found.find(f=>f.win)
  assert.ok(win,'wariant FTK')
  assert.deepEqual([win.why,win.damage,win.line.win,win.line.damage,win.line.lp],['better',8000,true,8000,0])
  assert.ok(r.found.every(f=>f.why!=='better'||f.damage>3000))
  // pełna linia FTK: nic lepszego niż zwycięstwo, bez błędów
  const {line:full}=manualLine(ftk,e.opening,e.picks)
  const again=variantsAround(ftk,full,{budget:2})
  assert.deepEqual([again.issues,again.base.win,again.found.filter(f=>f.why==='better').length],[[],true,0])
})
