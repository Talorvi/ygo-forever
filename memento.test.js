import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {parse,openings,name} from './cards.js'
import {search} from './search.js'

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
