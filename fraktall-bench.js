import {readFileSync} from 'node:fs'
import {parse,name,card} from './cards.js'
import {discover} from './discovery.js'
import {replay} from './decisions.js'
import {boardEffects} from './board-effects.js'
import {value} from './evaluate.js'
import {probe} from './fraktall-path.js'
import assert from 'node:assert/strict'
const deck=parse(readFileSync('fraktall-5JLmaw.ydk','utf8')),opening=[87209160]
assert.deepEqual([deck.main.length,deck.extra.length],[45,15])
const opts={budget:12,width:4,depth:128}
const start=performance.now()
const {runs,lines,issues}=discover(deck,opening,opts)
console.log({...opts,runs,ms:Math.round(performance.now()-start),boards:lines.length,issues})
assert.deepEqual(issues,[])
assert.ok(lines.every(line=>replay(deck,opening,line)))
function summary({steps,board,score}){
 const {interactions,towers}=boardEffects(board,card)
 return {decisions:steps.length,score,value:value(board),field:[...board.monsters,...board.spells].map(name),
  interactions:interactions.map(x=>name(x.id)),towers:towers.map(x=>name(x.id))}
}
console.log('score',summary(lines[0]))
console.log('value',summary(lines.toSorted((a,b)=>value(b.board)-value(a.board))[0]))
console.log('longest',summary(lines.toSorted((a,b)=>b.steps.length-a.steps.length)[0]))
console.log('test',probe(deck,opening,lines))
// Metoda 1.3 na tym samym otwarciu: node fraktall-bench.js 12 48
for(const budget of process.argv.slice(2).map(Number)){
 const start=performance.now(),deep=discover(deck,opening,{budget,method:'deep'})
 const ms=Math.round(performance.now()-start)
 assert.deepEqual(deep.issues,[])
 assert.ok(replay(deck,opening,deep.lines[0]))
 console.log('1.3',{budget,runs:deep.runs,ms,boards:deep.lines.length,deepest:deep.stats.deepest,matched:probe(deck,opening,deep.lines).matched},summary(deep.lines[0]))
}
