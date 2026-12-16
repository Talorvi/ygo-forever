import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {parse,openings,name} from './cards.js'
import {search} from './search.js'
import {discover} from './discovery.js'
import {replay} from './decisions.js'
import {lesson} from './studio-engine.js'
import {burnLabel,stageDamage,isWinLine} from './manual-data.js'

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
  // Toon Cannon Soldier: 500 za każde poświęcenie, dwa poświęcenia
  assert.equal(burn.stats.damage,1000)
  assert.equal(burn.stats.wins,0)
  assert.equal(burn.lines[0].damage,1000)
  for(let i=1;i<burn.lines.length;i++)assert.ok(burn.lines[i-1].damage>=burn.lines[i].damage)
  assert.ok(Math.max(...plain.lines.map(l=>l.value))>=burn.lines[0].value)
  for(const l of burn.lines.slice(0,8))assert.ok(replay(ftk,opening,l))
  // inna liczba obrażeń w zapisie: odtworzenie odrzuca linię
  assert.equal(replay(ftk,opening,{...burn.lines[0],damage:500}),false)
  const route=lesson(ftk,opening,burn.lines[0])
  assert.deepEqual([route.damage,route.lp,route.win],[1000,7000,undefined])
  assert.deepEqual([route.frames[0].lp,route.frames.at(-1).lp],[8000,7000])
  // zwykła linia bez obrażeń: zapis bez pól lp
  const quiet=lesson(ftk,opening,plain.lines[0])
  assert.ok(quiet.damage===undefined&&quiet.frames.every(f=>!('lp' in f)))
  assert.throws(()=>discover(ftk,opening,{...BURN,endTurn:true}))
})
test('Wariant FTK: LP rywala spada do 0, linia kończy się zwycięstwem i odtwarza się w silniku',()=>{
  const opening=[RABBIT,CANNON],settings={rivalLP:1000}
  const r=discover(ftk,opening,{...BURN,settings})
  assert.deepEqual(r.issues,[])
  assert.equal(r.stats.wins,1)
  const best=r.lines[0]
  assert.deepEqual([best.win,best.damage,best.lp],[true,1000,0])
  assert.ok(r.lines.slice(1).every(l=>!l.win))
  // ostatnia decyzja przed zwycięstwem: poświęcenie dla Toon Cannon Soldier (potem tylko pas w oknie łańcucha)
  assert.equal(best.steps.filter(s=>!/^(Pas|Przeciwnik pasuje)$/.test(s.label)).at(-1).label,'Wybierz · '+name(CANNON))
  assert.ok(replay(ftk,opening,best,null,settings))
  // bez ostatniego kroku nie ma zwycięstwa; przy 8000 LP ta sama linia nie wygrywa
  assert.equal(replay(ftk,opening,{...best,steps:best.steps.slice(0,-1)},null,settings),false)
  assert.equal(replay(ftk,opening,best),false)
  const route=lesson(ftk,opening,best,settings)
  assert.deepEqual([route.win,route.damage,route.lp],[true,1000,0])
  assert.deepEqual(route.frames.at(-1).monsters,best.board.monsters)
  assert.equal(route.frames.at(-1).lp,0)
  assert.ok(route.frames.at(-2).lp>0&&route.frames.at(-2).moves.at(-1)==='Wybierz · '+name(CANNON))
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
