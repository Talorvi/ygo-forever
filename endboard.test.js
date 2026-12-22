import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {endboards,endboardOrder,endboardFilter,boardKey,boardProgress,lineCost} from './studio-endboard-data.js'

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

// Licznik jak w widoku: liczby z board-effects.js dla stanu po linii.
const tally=l=>{const r=effects(l.frames.at(-1));return {interactions:r.interactions.length,towers:r.towers.length,protection:r.protection.length}}
test('Endboardy: sortowanie po interakcjach i wieżach, remisy i filtr wież',()=>{
 const group=(key,count,interactions,towers,protection=[0,0],cards=2)=>({key,count,cards,openings:[],score:null,effects:{interactions,towers,protection}})
 const groups=[group('a',9,[1,1],[0,0]),group('b',5,[0,3],[0,0]),group('c',4,[3,3],[1,1]),group('d',7,[3,3],[0,0],[2,2]),group('e',2,[3,3],[0,0],[2,2]),
   group('f',8,[2,2],[2,2]),group('g',6,[1,1],[0,1],[0,3]),group('pusty',50,[9,9],[9,9],[9,9],0)]
 const order=mode=>endboardOrder(groups,mode).map(g=>g.key).join('')
 // najlepsza linia pola (górna granica), potem pełne wieże, ochrona częściowa, liczba linii, kolejność wejściowa; puste pole na końcu
 assert.equal(order('interactions'),'cdebfgapusty')
 // pełne wieże, przy remisie ochrona częściowa, dopiero potem interakcje i liczba linii
 assert.equal(order('towers'),'fgcdebapusty')
 assert.equal(order('count'),'afdgbcepusty')
 assert.deepEqual(groups.map(g=>g.key),['a','b','c','d','e','f','g','pusty'],'wejście bez zmian')
 assert.equal(order('interactions'),order('interactions'))
 assert.throws(()=>endboardOrder(groups,'inne'),/kolejność/)
 assert.deepEqual(endboardFilter(groups,'tower').map(g=>g.key),['c','f','g','pusty'])
 assert.deepEqual(endboardFilter(groups,'guard').map(g=>g.key),['c','d','e','f','g','pusty'])
 assert.equal(endboardFilter(groups,'all'),groups)
 // grupy bez licznika (np. pola jednego otwarcia) lądują za policzonymi, nie psują kolejności
 assert.deepEqual(endboardOrder([{key:'x',count:1,cards:1,openings:[]},groups[0]],'interactions').map(g=>g.key),['a','x'])
})
test('Endboardy: to samo pole z innym cmentarzem daje zakres i sortuje się po najlepszej linii',()=>{
 const field=frame([99726621,65711558,box],[world])
 const rich={...field,grave:[chimera,cat],hand:[],banished:[]},poor={...field,grave:[chimera],hand:[],banished:[cat]}
 const tower={...frame([54082269]),grave:[],hand:[],banished:[]}
 const lines=[line('poor',[1],poor,[1]),line('rich',[2],rich,[1,2,3]),line('tower',[3],tower,[1]),line('tower2',[3],tower,[1,2])]
 const groups=endboards(lines,null,tally)
 const g=groups.find(x=>x.count===2&&x.cards===4),t=groups.find(x=>x.cards===1)
 assert.deepEqual(g.effects.interactions,[2,4])
 assert.ok(g.effects.varies)
 assert.equal(g.effects.top.key,'rich','rozpiska dla linii z najwyższą liczbą, nie dla najkrótszej')
 assert.equal(g.best.key,'poor')
 assert.deepEqual(t.effects.towers,[1,1])
 assert.ok(!t.effects.varies)
 assert.equal(t.effects.top.key,'tower')
 assert.deepEqual(endboardOrder(groups,'interactions').map(x=>x.key),[g.key,t.key])
 assert.deepEqual(endboardOrder(groups,'towers').map(x=>x.key),[t.key,g.key])
 assert.deepEqual(endboardFilter(groups,'tower'),[t])
 assert.equal(endboards(lines)[0].effects,undefined)
})
test('Endboardy: wbudowana talia Toon • nowe sortowania są deterministyczne i nie ruszają częstości',()=>{
 const seed=JSON.parse(readFileSync('studio-seed.json','utf8'))
 const cards=id=>seed.cards[id]
 const count=l=>{const r=boardEffects(l.frames.at(-1),cards);return {interactions:r.interactions.length,towers:r.towers.length,protection:r.protection.length}}
 const groups=endboards(seed.lines,null,count)
 const most=groups[0].count
 const byI=endboardOrder(groups,'interactions'),byT=endboardOrder(groups,'towers')
 assert.equal(Math.max(...byI.map(g=>g.count)),most,'słupek częstości liczony z tych samych grup')
 assert.deepEqual(byI.map(g=>g.key),endboardOrder(groups.slice().reverse(),'interactions').length&&endboardOrder(groups,'interactions').map(g=>g.key))
 const filled=byI.filter(g=>g.cards)
 for(let i=1;i<filled.length;i++){
   const a=filled[i-1].effects,b=filled[i].effects
   assert.ok(a.interactions[1]>b.interactions[1]||a.interactions[1]===b.interactions[1]&&(a.towers[1]>b.towers[1]||a.towers[1]===b.towers[1]&&(a.protection[1]>b.protection[1]||
     a.protection[1]===b.protection[1]&&filled[i-1].count>=filled[i].count)))
 }
 const towers=byT.filter(g=>g.cards)
 for(let i=1;i<towers.length;i++)assert.ok(towers[i-1].effects.towers[1]>=towers[i].effects.towers[1])
 assert.ok(byI[0].effects.interactions[1]>=2)
 assert.ok(groups.some(g=>g.effects.varies),'są pola, których liczba interakcji zależy od linii')
 for(const g of groups){
   assert.ok(g.lines.includes(g.effects.top))
   assert.equal(count(g.effects.top).interactions,g.effects.interactions[1])
 }
 assert.ok(endboardFilter(groups,'guard').length>=endboardFilter(groups,'tower').length)
})

import {lineFacts,lineRate,lineRateShown,handMatches} from './line-facts.js'
import {boardEffectsShown} from './board-effects.js'
test('Dystopia: wyświetlana interakcja wymaga zmienionego ATK, trening bez zmian',()=>{
 const id=90579153,board={...frame([id]),m:[[id,1],null,null,null,null,null,null],hand:[],grave:[],banished:[]}
 const make=atk=>({key:String(atk),opening:[id],picks:[0],frames:[board],...(atk?{endStats:{m:[{atk},null,null,null,null,null,null],s:[]}}:{})})
 const old=make(null),same=make([2800,2800]),up=make([3000,2800]),down=make([2700,2800]),unknown=make([null,2800])
 assert.equal(boardEffects(board,card).interactions.filter(x=>x.id===id).length,1)
 assert.equal(lineFacts(old,card).interactions,1)
 assert.equal(lineFacts(same,card).interactions,0)
 assert.equal(lineFacts(up,card).interactions,1)
 assert.equal(lineFacts(down,card).interactions,1)
 assert.equal(lineFacts(unknown,card).interactions,0)
 assert.equal(boardEffectsShown(same,card).interactions.filter(x=>x.id===id).length,0)
 for(const l of [old,same,up,down,unknown])assert.equal(lineRate(l,card),10)
 assert.equal(lineRateShown(same,card),0)
 assert.equal(lineRateShown(up,card),10)
 assert.equal(handMatches([same,up],[id],card)[0].l,up)
})

test('Potencjał Favorite Contact jest osobny i rozstrzyga remis bez zmiany treningu',()=>{
 const contact=75047173,cosmo=90050480,neos=89943723
 const db={[contact]:{name:'Favorite Contact',type:4,text:''},[neos]:{name:'Elemental HERO Neos',type:1,text:''},1:{name:'Neo-Spacian Aqua Dolphin',attribute:2,type:1,text:''},2:{name:'Neo-Spacian Air Hummingbird',attribute:8,type:1,text:''},3:{name:'Neo-Spacian Grand Mole',attribute:1,type:1,text:''}}
 const lookup=id=>db[id]
 const board={monsters:[],spells:[contact],facedown:[contact],hand:[neos,1,2,3],grave:[],banished:[],x:[cosmo]}
 const make=f=>({opening:[contact],picks:[0],frames:[f]})
 const full=make(board),missing=make({...board,hand:[]}),plain=make({...board,spells:[],facedown:[]})
 assert.match(lineFacts(full,lookup).potential[0].label,/Cosmo Neos przez Favorite Contact/)
 assert.match(lineFacts(missing,lookup).potential[0].label,/braki: Elemental HERO Neos/)
 assert.equal(lineFacts(full,lookup).interactions,lineFacts(plain,lookup).interactions)
 assert.equal(handMatches([plain,full],[contact],lookup)[0].l,full)
 assert.equal(lineRate(full,lookup),lineRate(plain,lookup))
})
