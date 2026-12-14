import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {endboards,boardKey,boardProgress,lineCost} from './studio-endboard-data.js'

const frame=(monsters,spells=[],facedown=[])=>({monsters,spells,facedown,moves:[]})
const line=(key,opening,last,picks,steps=2)=>({key,opening,picks,frames:[...Array.from({length:steps},()=>({...frame([]),moves:['x']})),last]})
test('Endboardy: identyczne pole to ID, kopie, strefa i zakrycie',()=>{
 assert.equal(boardKey(frame([1,2],[3])),boardKey(frame([2,1],[3])))
 assert.notEqual(boardKey(frame([1,1])),boardKey(frame([1])))
 assert.notEqual(boardKey(frame([1],[3])),boardKey(frame([1,3])))
 assert.notEqual(boardKey(frame([1],[3],[3])),boardKey(frame([1],[3])))
 const lines=[line('a',[10],frame([1,2],[3]),[1,2,3,4]),line('b',[10],frame([2,1],[3]),[1,2]),line('c',[11,12],frame([1,2],[3]),[1,2,3],4),
   line('d',[10],frame([1],[3],[3]),[1]),line('e',[13],frame([]),[])]
 const groups=endboards(lines)
 assert.deepEqual(groups.map(g=>g.count),[3,1,1])
 assert.deepEqual(groups[0].lines.map(l=>l.key),['a','b','c'])
 assert.equal(groups[0].shortest.key,'b')
 assert.equal(groups[0].best.key,'b')
 assert.equal(groups[0].score,null)
 assert.deepEqual(groups[0].openings.map(o=>[o.opening.join(),o.count]),[['10',2],['11,12',1]])
 assert.equal(groups.at(-1).cards,0)
 // wynik rankingu 1.2 wybiera najlepszą drogę zamiast najkrótszej
 const ranked=endboards(lines,new Map([['a',{total:70}],['c',{total:55}]]))
 assert.equal(ranked[0].best.key,'a')
 assert.equal(ranked[0].score.total,70)
 assert.equal(ranked[0].shortest.key,'b')
 assert.equal(ranked[1].score,null)
 assert.equal(lineCost({frames:[{moves:['a','b']},{moves:['c']}]}),3)
})
test('Endboardy: postęp do pola docelowego uwzględnia kopie i zakrycie',()=>{
 const goal=frame([5,5],[7],[7])
 assert.deepEqual(boardProgress(goal,frame([5],[7])).map(x=>x[1]),[true,false,false])
 assert.deepEqual(boardProgress(goal,frame([5,5,9],[7],[7])).map(x=>x[1]),[true,true,true])
})
test('Endboardy: wbudowana talia Toon • każda linia trafia do jednej grupy, otwarcie i cała talia',()=>{
 const seed=JSON.parse(readFileSync('studio-seed.json','utf8'))
 const groups=endboards(seed.lines)
 assert.equal(groups.reduce((n,g)=>n+g.count,0),seed.lines.length)
 assert.equal(new Set(groups.map(g=>g.key)).size,groups.length)
 for(const g of groups){
   assert.ok(g.lines.every(l=>boardKey(l.frames.at(-1))===g.key))
   assert.ok(g.lines.includes(g.shortest)&&g.lines.includes(g.best))
   assert.ok(g.lines.every(l=>lineCost(l)>=lineCost(g.shortest)))
 }
 assert.ok(groups[0].count>=groups[1].count)
 assert.ok(groups[0].openings.length>1)
 const solo=seed.lines.filter(l=>l.opening.join()==='87209160')
 const own=endboards(solo)
 assert.equal(own.reduce((n,g)=>n+g.count,0),solo.length)
 assert.ok(own.length>=1&&own.length<=solo.length)
})

import {boardEffects} from './board-effects.js'
import {interactions,value} from './evaluate.js'
import {card} from './cards.js'
const effects=b=>boardEffects(b,card)
const world=7293697,box=8915275,terror=53094821,scan=34298391,cat=72921536,chimera=1769875

test('Toon Terror i Mind Scan: wymagania, negacja z niszczeniem, HOPT',()=>{
 const b=frame([box],[world,terror,terror,scan],[terror,terror])
 assert.deepEqual(interactions(b).map(x=>x.id),[box,terror,scan])
 assert.match(interactions(b).at(-1).condition,/spoza aktywacji/)
 assert.equal(interactions({...b,facedown:b.spells}).length,1)
 assert.equal(interactions({...frame([],[scan],[scan]),grave:[21296502,world]}).length,1)
 assert.equal(interactions({...frame([],[scan]),grave:[cat,world]}).length,0)
})
test('Shuraig + Double Dragon Lords + Evil Box: Chimera uruchamia, nie zakłóca',()=>{
 const b={...frame([99726621,65711558,box],[world]),grave:[chimera,cat],hand:[],banished:[]}
 assert.equal(card(cat).name,'Animimicat')
 assert.equal(card(cat).race,16384n)
 assert.deepEqual(interactions(b).map(x=>x.id),[99726621,65711558,box,cat])
 assert.equal(interactions({...b,spells:[]}).length,3)
 const other={...b,grave:[chimera],banished:[cat]}
 assert.equal(interactions(other).length,2)
 assert.ok(value(other)<value(b))
 const group=endboards([line('a',[1],b,[1,2]),line('b',[2],other,[1])])[0]
 assert.equal(group.count,2)
 assert.equal(interactions(group.frame).length,2)
 assert.equal(interactions({...frame([]),grave:[chimera,cat]}).length,0)
})
test('Ręka, lock, set, Quick Effect i aktywator bez zakłócenia',()=>{
 const b={...frame([]),hand:[14558127,14558127,94145021,10045474]}
 assert.deepEqual(interactions(b).map(x=>x.kind),['negacja','lock','negacja'])
 assert.equal(interactions({...b,monsters:[52331012]}).length,2)
 assert.equal(interactions(frame([],[40975243],[40975243])).length,0)
 assert.equal(interactions(frame([50954680])).length,1)
 assert.equal(interactions(frame([15291624]))[0].kind,'lock')
})
test('Pełna niewrażliwość a warunkowa, aktywowane efekty, cel i zniszczenie',()=>{
 const b=frame([54082269,11738489,83827392,60465049,37818794])
 assert.deepEqual(effects(b).towers.map(x=>x.id),[54082269,11738489])
 assert.deepEqual(effects(b).protection.map(x=>x.id),[83827392,60465049,37818794,37818794])
 assert.equal(effects(frame([54082269],[],[54082269])).towers.length,0)
})
