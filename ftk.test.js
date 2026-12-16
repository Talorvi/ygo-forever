import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {parse,openings} from './cards.js'
import {search} from './search.js'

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
