import {readFileSync} from 'node:fs'
import {parse,name,card} from './cards.js'
import {discover} from './discovery.js'
import {replay} from './decisions.js'
import {boardEffects} from './board-effects.js'
import {value} from './evaluate.js'
import {probe,drive,forks} from './fraktall-path.js'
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
// Rozwidlenia wzorca po sklejeniu opcji równoważnych i pole wzorca jako punkt odniesienia.
console.log('wzorzec',forks(deck,opening))
const goal=drive(deck,opening).next.board,want=[...goal.monsters,...goal.spells]
function covered(board){
 const rest=want.slice()
 return [...board.monsters,...board.spells].filter(id=>rest.includes(id)&&rest.splice(rest.indexOf(id),1)).length+'/'+want.length
}
console.log('pole wzorca',summary({steps:[],board:goal,score:0}))
// Metoda 1.3 na tym samym otwarciu: node fraktall-bench.js 12 48
for(const budget of process.argv.slice(2).map(Number)){
 const start=performance.now(),deep=discover(deck,opening,{budget,method:'deep'})
 const ms=Math.round(performance.now()-start)
 assert.deepEqual(deep.issues,[])
 assert.ok(replay(deck,opening,deep.lines[0]))
 console.log('1.3',{budget,runs:deep.runs,ms,boards:deep.lines.length,deepest:deep.stats.deepest,merged:deep.stats.merged,rejoined:deep.stats.revisits,matched:probe(deck,opening,deep.lines).matched,covered:covered(deep.lines[0].board)},summary(deep.lines[0]))
}
