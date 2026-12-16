import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {parse,openings} from './cards.js'
import {search} from './search.js'

const load=file=>parse(readFileSync(file,'utf8'))
test('Talie Branded, Unchained i Skull Servant importują się i silnik wczytuje ich skrypty',()=>{
  const sizes={'branded.ydk':[42,15,15],'unchained.ydk':[40,15,15],'skull-servant.ydk':[40,15,15]}
  for(const [file,size] of Object.entries(sizes)){
    const deck=load(file)
    assert.deepEqual([deck.main.length,deck.extra.length,deck.side.length],size,file)
    // jedno krótkie wyszukiwanie na pierwszym otwarciu: brak błędów skryptów i nieobsłużonych decyzji
    const r=search(deck,openings(deck.main)[0],{budget:1})
    assert.deepEqual(r.issues,[],file)
  }
})
