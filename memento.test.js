import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {parse,openings,name} from './cards.js'
import {search} from './search.js'
import {replay,SUM_OPTIONS,cardSetPick} from './decisions.js'
import {manualState,manualSteps,manualImportList,manualLine,variantsAround} from './manual.js'

const load=file=>parse(readFileSync(file,'utf8'))
test('Talia Memento (memento.ydk) importuje się i silnik wczytuje jej skrypty',()=>{
  assert.match(readFileSync('memento.ydk','utf8'),/^#created by Biggstarr - https:\/\/www\.masterduelmeta\.com\/articles\/guides\/memento-biggstarr/)
  const deck=load('memento.ydk')
  assert.deepEqual([deck.main.length,deck.extra.length,deck.side.length],[40,13,0])
  const names=new Set([...deck.main,...deck.extra].map(name))
  for(const n of ['Mementotlan Angwitch','Mementotlan Dark Blade','Mementotlan Fusion','Mementomictlan','Mementotlan Bone Party',
    'Mementoal Tecuhtlica - Combined Creation','Mementomictlan Tecuhtlica - Creation King','Mementotlan Twin Dragon','S:P Little Knight'])assert.ok(names.has(n),n)
  const r=search(deck,openings(deck.main)[0],{budget:1})
  assert.deepEqual(r.issues,[])
})
test('Lista z poradnika (Master Duel) nie przechodzi kontroli TCG: karty zakazane i ograniczone są zgłaszane',()=>{
  // Maxx "C", Called by the Grave, Crossout Designator, Cross-Sheep, Apollousa, Predaplant Verte Anaconda: zakazane; Droll & Lock Bird: 1 kopia.
  const md=['#main',...Array(3).fill(94145021),23434538,24224830,65681983,'#extra',50277355,4280258,70369116].join('\n')
  const problems=(()=>{try{parse(md)}catch(e){return e.message}})()
  for(const n of ['Droll & Lock Bird','Maxx "C"','Called by the Grave','Crossout Designator','Cross-Sheep','Apollousa, Bow of the Goddess','Predaplant Verte Anaconda'])
    assert.ok(problems.includes(n),n)
})

const memento=load('memento.ydk')
const combos=JSON.parse(readFileSync('memento-combos.json','utf8'))
test('Wybór kart spoza pierwszych 48 zestawów: „Własne combo” pokazuje karty, zapis maską odtwarza się; solver widzi tę samą listę',()=>{
  const e=combos.lines[0],at=e.picks.findIndex(p=>p<0)
  assert.ok(at>0)
  // Creation King wysyła 3 karty z 24: lista choices() to nadal pierwsze 48 zestawów, osobno wszystkie karty do zaznaczenia
  const s=manualState(memento,e.opening,e.picks.slice(0,at))
  assert.deepEqual([s.prompt.options.length,s.prompt.cardSet.min,s.prompt.cardSet.max,s.prompt.cardSet.cards.length],[SUM_OPTIONS,3,3,24])
  const names=s.prompt.cardSet.cards.map(c=>name(c[0]))
  const want=['Mementomictlan Tecuhtlica - Creation King','Mementotlan Akihiron','Mementotlan Ghattic'].map(n=>names.indexOf(n))
  assert.equal(e.picks[at],cardSetPick(want))
  // zestawu z poradnika nie ma wśród 48 opcji; zapisany maską prowadzi dalej
  assert.ok(!s.prompt.options.some(o=>o.label.includes('Akihiron')&&o.label.includes('Ghattic')&&o.label.includes('Creation King')))
  assert.equal(manualState(memento,e.opening,e.picks.slice(0,at+1)).picks[at],e.picks[at])
  // zestaw o złej liczbie kart albo poza listą kandydatów: odrzucony
  assert.throws(()=>manualState(memento,e.opening,[...e.picks.slice(0,at),cardSetPick(want.slice(0,2))]),/tego zestawu kart/)
  assert.throws(()=>manualState(memento,e.opening,[...e.picks.slice(0,at),cardSetPick([...want,23])]),/tego zestawu kart/)
  // zwykły wybór bez obcięcia: bez pola cardSet
  assert.equal(manualState(memento,e.opening,e.picks.slice(0,at+1)).prompt.cardSet,undefined)
})
test('Pakiet combo Memento (memento-combos.json): każda linia z poradnika odtwarza się w silniku i kończy zapisanym polem',()=>{
  assert.equal(combos.lines.length,10)
  assert.deepEqual([combos.deck.main,combos.deck.extra],[memento.main,memento.extra])
  for(const e of combos.lines){
    assert.match(e.remarks?.[0]?.[1]??'',/Biggstarr.*memento-biggstarr/,e.name)
    const raw=manualSteps(memento,e.opening,e.picks)
    assert.ok(replay(memento,e.opening,raw),e.name)
    const end={monsters:raw.board.monsters.filter(Boolean).sort((a,b)=>a-b),spells:raw.board.spells.filter(Boolean).sort((a,b)=>a-b)}
    assert.deepEqual(end,e.field,e.name)
  }
  const r=manualImportList(memento,JSON.stringify(combos)).results
  assert.deepEqual(r.map(x=>[x.ok,x.how]),Array(10).fill([true,'exact']))
  // każde pole kończy się Combined Creation (CC1) na polu, poza Purulia / Dark Blade (S:P + set Fusion, CC1 w GY)
  const CC1=23288411
  assert.equal(combos.lines.filter(e=>e.field.monsters.includes(CC1)).length,9)
})
test('„Szukaj wariantów” od linii combo Memento z wyborem kart spoza listy działa bez błędów',()=>{
  const e=combos.lines.find(l=>l.name.startsWith('Droll'))
  const {line}=manualLine(memento,e.opening,e.picks)
  const r=variantsAround(memento,line,{budget:2})
  assert.deepEqual(r.issues,[])
  // warianty to zwykłe linie ręczne: ich zapis (picks) odtwarza się w silniku
  for(const f of r.found)assert.ok(manualSteps(memento,e.opening,f.line.picks).steps.length)
})
