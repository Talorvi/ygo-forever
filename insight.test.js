import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {parse} from './cards.js'
import {discover} from './discovery.js'
import {lesson} from './studio-engine.js'
import {openingOdds,trapCredit,routeChokes,insightReport,insightReason,insightGuide,insightRankingTable,insightChokeTable,insightWeights} from './insight-data.js'
import {resilience} from './insight.js'

// A small hand-made result of the mass trial. Card 1 has three copies, card 2 one.
const text='(Quick Effect): You can negate the activation.'
const cards=Object.fromEntries([1,2,3,4,5,6,7,8,9,14558127,10045474].map(id=>[id,{name:'Karta '+id,text:id===5?text:''}]))
const main=[1,1,1,2,...Array.from({length:36},()=>9)]
const board=monsters=>({monsters,spells:[],hand:[],facedown:[],moves:[]})
const line=(key,opening,moves,monsters,options=3)=>({key,opening,frames:[{moves},board(monsters)],next:{options}})
function trap(id,outcomes,extra={}){
 const tests=outcomes.map((outcome,i)=>({number:i+1,when:'Po przywołaniu · Karta 3',step:{kind:i?'chain':'summon',id:i?4:3},outcome,draws:0,moves:[]}))
 const misses=tests.filter(t=>t.outcome==='miss').length
 return {trap:id,windows:tests.length,issues:[],tests,misses,draws:0,unknown:false,total:tests.length,
   status:misses?'blocked':tests.length?'held':'closed',...extra}
}
const defense=n=>[0,1].map(()=>({order:[12580477,18144506],issues:[],verified:3,control:{kept:0,goal:2},
 preserved:{kept:n,goal:2},best:{independent:n,kept:n,goal:2,events:[]}}))
const route=(key,traps,shield=defense(1),index=0)=>({index,key,traps,defense:shield})
const moves=['Aktywuj · Karta 1','Special Summon · Karta 3']
const data=(lines,entries)=>({title:'Próba',deck:{main,extra:[],side:[]},cards,lines,
 insight:{config:{budget:2,scope:'solo',traps:3,routes:2,search:24,defense:true},entries}})

test('Dostępność otwarcia zgadza się z wyliczeniem wszystkich rąk pięciokartowych',()=>{
 const small=[1,1,1,2,2,3,4,5,6]
 const hands=[]
 const pick=(start,hand)=>{
   if(hand.length===5){hands.push(hand);return}
   for(let i=start;i<small.length;i++)pick(i+1,[...hand,small[i]])
 }
 pick(0,[])
 const share=fn=>hands.filter(fn).length/hands.length
 const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-12,a+' / '+b)
 close(openingOdds(small,[1]),share(h=>h.includes(1)))
 close(openingOdds(small,[3]),share(h=>h.includes(3)))
 close(openingOdds(small,[1,2]),share(h=>h.includes(1)&&h.includes(2)))
 close(openingOdds(small,[1,1]),share(h=>h.filter(x=>x===1).length>=2))
 assert.ok(openingOdds(main,[1])>2.5*openingOdds(main,[2]))
})
test('Niepełny test handtrapu nie daje punktów, częściowe odzyskanie daje najwyżej połowę',()=>{
 assert.equal(trapCredit(trap(1,[])),1)
 assert.equal(trapCredit(trap(1,['direct','adapted'])),1)
 assert.equal(trapCredit(trap(1,['adapted','miss','miss','direct'])),0.25)
 assert.equal(trapCredit(trap(1,['miss'])),0)
 assert.equal(trapCredit(trap(1,['direct'],{unknown:true,status:'unknown'})),0)
 assert.equal(trapCredit(trap(1,['direct','miss'],{unknown:true})),0)
})
test('Choke pointy grupują okna według karty i handtrapu',()=>{
 const list=routeChokes([trap(14558127,['direct','miss']),trap(10045474,['miss','miss']),trap(7,[])])
 assert.deepEqual(list.map(c=>[c.kind,c.id,c.misses,c.tests]),[['chain',4,2,2],['summon',3,1,2]])
 assert.deepEqual(list[0].traps,[{trap:14558127,tests:1,misses:1},{trap:10045474,tests:1,misses:1}])
 assert.deepEqual(list[1].traps,[{trap:14558127,tests:1,misses:0},{trap:10045474,tests:1,misses:1}])
 const old=routeChokes([{trap:7,tests:[{number:2,when:'Draw Phase',outcome:'miss'}]}])
 assert.deepEqual([old[0].kind,old[0].when,old[0].misses],['when','Draw Phase',1])
})
test('Ranking linii pokazuje składniki, nie nagradza braków i rozstrzyga remisy deterministycznie',()=>{
 const held=()=>[trap(14558127,['direct']),trap(10045474,[]),trap(7,['adapted'])]
 const lines=[line('a',[1],moves,[3,4]),line('b',[1],moves,[3,4]),line('c',[1],moves,[3,4]),line('d',[1],moves,[3,4]),
   line('e',[1],moves,[3,4]),line('f',[1],['Normal Summon · Karta 6'],[6])]
 lines[4].next={issue:'Nie osiągnięto trzeciej tury'}
 const entries=[
   {key:'b',opening:[1],routes:[route('b',held())]},
   {key:'a',opening:[1],routes:[route('a',held())]},
   {key:'c',opening:[1],routes:[route('c',[...held().slice(0,2),trap(7,['direct'],{unknown:true,status:'unknown'})])]},
   {key:'d',opening:[1],routes:[route('d',held(),{issue:'Nie można zakończyć tury'})]},
   {key:'e',opening:[1],routes:[route('e',held())]},
   {key:'f',opening:[1],routes:[route('f',[trap(14558127,[]),trap(10045474,[]),trap(7,[])],defense(2))]},
   {key:'g',opening:[1],issue:'Wybierz linię z co najmniej jedną kartą na polu.'}]
 const report=insightReport(data(lines,entries))
 const row=key=>report.rows.find(r=>r.key===key)
 const w=insightWeights()
 assert.equal(w.traps+w.field+w.resources+w.length,100)
 for(const r of report.rows){
   assert.equal(r.total,Math.round((r.parts.traps+r.parts.field+r.parts.resources+r.parts.length)*10)/10)
   assert.ok(r.parts.traps<=w.traps&&r.parts.field<=w.field&&r.parts.resources<=w.resources&&r.parts.length<=w.length)
 }
 assert.equal(row('a').parts.traps,40)
 assert.equal(row('a').incomplete,0)
 assert.equal(row('a').total,row('b').total)
 assert.deepEqual(report.rows.slice(0,2).map(r=>r.key),['a','b'])
 // An unfinished hand trap, a failed field trial and a missing turn 3 all lower the score.
 assert.ok(row('c').parts.traps<row('a').parts.traps)
 assert.equal(row('c').incomplete,1)
 assert.ok(row('d').parts.field<row('a').parts.field)
 assert.equal(row('d').incomplete,1)
 assert.ok(row('e').parts.resources<row('a').parts.resources)
 assert.equal(row('e').incomplete,1)
 for(const key of ['c','d','e'])assert.ok(row(key).total<row('a').total&&row(key).place>2)
 assert.equal(report.ranked,5)
 assert.equal(row('f').place,null)
 // A summoned monster with no window scores high, yet stays below developed lines.
 assert.equal(row('f').eligible,false)
 assert.ok(row('f').total>row('c').total)
 assert.equal(report.rows.at(-1).key,'f')
 assert.deepEqual(report.skipped.map(s=>s.key),['g'])
 const again=insightReport(data(lines.slice().reverse(),entries.slice().reverse()))
 assert.deepEqual(again.rows.map(r=>[r.key,r.place,r.total]),report.rows.map(r=>[r.key,r.place,r.total]))
 assert.deepEqual(insightReport(data(lines,entries)),report)
})
test('Rekomendacja uwzględnia liczbę kopii, wybiera najlepszą drogę i pomija linie bez rozwinięcia',()=>{
 const safe=()=>[trap(14558127,['direct']),trap(10045474,[]),trap(7,[])]
 const weak=()=>[trap(14558127,['miss','direct']),trap(10045474,[]),trap(7,[])]
 const lines=[line('rare',[2],moves,[3,4]),line('common',[1],moves,[3,4]),line('common~1',[1],[...moves,'Aktywuj · Karta 5'],[3,4]),
   line('still',[1],['Normal Summon · Karta 6'],[6])]
 const entries=[
   {key:'rare',opening:[2],runs:24,warnings:[],routes:[route('rare',safe(),defense(2))]},
   {key:'common',opening:[1],runs:24,warnings:[],routes:[route('common',weak()),route('common~1',safe(),defense(1),1)]},
   {key:'still',opening:[1],runs:24,warnings:[],routes:[route('still',safe(),defense(2))]}]
 const input=data(lines,entries),report=insightReport(input)
 assert.deepEqual(report.rows.map(r=>r.key),['rare','common~1','still'])
 assert.equal(report.rows[1].entry,'common')
 assert.deepEqual(report.rows[1].routes.map(r=>r.key),['common~1','common'])
 assert.ok(report.rows[0].total>report.rows[1].total)
 // The rare opening has the best line, the common one is learned first.
 assert.deepEqual(report.order.map(x=>x.row.key),['common~1','rare'])
 assert.equal(report.first.row.key,'common~1')
 assert.equal(report.first.value,report.rows[1].total)
 assert.equal(report.order[1].value,Math.round(10*report.rows[0].total*openingOdds(main,[2])/openingOdds(main,[1]))/10)
 const reason=insightReason(input,report,report.first).join(' ')
 assert.match(reason,/kopie 3 z 40 kart/)
 assert.match(reason,/Handtrapy 3 \/ 3/)
 assert.deepEqual(insightReport(data(lines,[entries[1]])).chokes,[])
 const one=insightReport(data(lines,[{...entries[1],routes:[entries[1].routes[0]]}]))
 assert.deepEqual(one.chokes.map(c=>[c.id,c.lines,c.openings,c.misses,c.tests]),[[3,1,1,1,1]])
 assert.deepEqual(one.chokes[0].traps,[{trap:14558127,tests:1,misses:1}])
 assert.equal(one.traps.find(t=>t.trap===14558127).blocked,1)
 const guide=insightGuide(input,report)
 for(const part of ['## Naucz się najpierw tej linii','## Kolejność nauki','## Choke pointy talii','#### Kroki','#### Po handtrapie',
   '#### Inne drogi do tego samego pola','#### Follow-up','To nie jest win rate'])assert.ok(guide.includes(part),part)
 assert.ok(guide.indexOf('### 1. Karta 1')<guide.indexOf('### 2. Karta 2'))
 for(const table of [insightRankingTable(input,report),insightChokeTable(input,one)])assert.ok(table.every(r=>r.length===table[0].length))
 assert.equal(insightRankingTable(input,report).length,4)
})
test('Jednostka zadania masowego zapisuje okna z kartą, drogi, turę 3 i obronę pola',()=>{
 const deck=parse(readFileSync('demo.ydk','utf8')),opening=[85138716,911883]
 const found=discover(deck,opening,{budget:2}).lines.find(l=>l.board.monsters.includes(84013237))
 const source={...lesson(deck,opening,found),key:'x'}
 const r=resilience(deck,source,{traps:3,routes:1,search:24,defense:true})
 assert.equal(r.key,'x')
 assert.deepEqual(r.routes.map(x=>x.index),[0,1])
 assert.equal(r.routes[0].line,null)
 assert.ok(r.routes[1].line.picks.length)
 for(const item of r.routes){
   assert.deepEqual(item.traps.map(t=>t.trap),[14558127,10045474,97268402])
   assert.equal(item.next.options,2)
   assert.equal(item.defense.length,2)
   for(const t of item.traps){
     assert.equal(t.status,'blocked')
     for(const x of t.tests){
       assert.ok(['chain','after','summon'].includes(x.step.kind)&&x.step.id>0)
       if(x.outcome!=='adapted')assert.deepEqual(x.moves,[])
     }
   }
 }
 assert.deepEqual(resilience(deck,source,{traps:3,routes:1,search:24,defense:true}),r)
 assert.equal(resilience(deck,source,{traps:3,routes:0,defense:false}).routes[0].defense,undefined)
})
