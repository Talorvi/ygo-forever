import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {parse,card} from './cards.js'
import {manualState} from './manual.js'
import {motionSolo,motionPlan,motionPublic,motionTiming,motionLinks,boardPose,boardColumn,boardShare,boardShareSeq,boardShared} from './board-motion.js'
import {OcgMessageType as M} from 'ocgcore-wasm'
import {duelSteps} from './engine.js'
import {choices} from './decisions.js'
import {createTraining} from './simulator.js'

const toon=parse(readFileSync('toon.ydk','utf8')),RABBIT=45536531
const kinds=plan=>plan.beats.flatMap(b=>b.steps.map(s=>s.k+(s.how?':'+s.how:'')))
test('Animacje: zdarzenia silnika z „Własnego combo” prowadzą od stanu przed do stanu po w każdym kroku linii',()=>{
 let s=manualState(toon,[RABBIT],[])
 assert.deepEqual(s.events,[])
 const seen=new Set()
 for(let i=0;i<12&&s.prompt.options.length;i++){
   const next=manualState(toon,[RABBIT],[...s.picks,s.prompt.options[0].index])
   // Ten sam stan z pełnego zapisu daje te same zdarzenia.
   assert.deepEqual(manualState(toon,[RABBIT],next.picks).events,next.events)
   const plan=motionPlan(motionSolo(s.frame),motionSolo(next.frame),{events:next.events,lookup:card})
   // source 'events': plan przeszedł kontrolę zgodności pola i ręki ze stanem po.
   assert.equal(plan.source,'events','krok '+i)
   for(const k of kinds(plan))seen.add(k)
   for(const g of motionTiming(plan.beats,1))assert.ok(g.ms>=170)
   s=next
 }
 for(const k of ['move:normal','summon:normal','move:search','move:banish','move:tribute','move:special','summon:special','chain'])assert.ok(seen.has(k),k)
})
test('Animacje: zdarzenia niezgodne ze stanem po ustępują różnicy stanów, a plan nadal opisuje ruch',()=>{
 const start=manualState(toon,[RABBIT],[])
 const next=manualState(toon,[RABBIT],[start.prompt.options.find(o=>o.label.startsWith('Normal Summon')).index])
 const before=motionSolo(start.frame),after=motionSolo(next.frame)
 const broken=next.events.filter(e=>e.t!=='move')
 const plan=motionPlan(before,after,{events:broken,notes:next.trail.map(t=>t.note),lookup:card})
 assert.equal(plan.source,'notes')
 assert.ok(kinds(plan).includes('move:normal'))
 const bare=motionPlan(before,after,{lookup:card})
 assert.equal(bare.source,'diff')
 assert.ok(bare.beats.some(b=>b.steps.some(x=>x.k==='move'&&x.c===RABBIT&&x.from.loc===2&&x.to.loc===4)))
})
test('Animacje: widz nie dostaje nazw ukrytych kart drugiej strony ani ich miejsc w ręce',()=>{
 const events=[
  {t:'move',c:111,f:[0,1,0,0],to:[0,2,3,0],r:0},
  {t:'move',c:222,f:[0,2,3,0],to:[0,8,1,10],r:0},
  {t:'set',c:222,at:[0,8,1,10]},
  {t:'move',c:333,f:[0,2,1,0],to:[0,4,2,1],r:0},
  {t:'summon',k:'n',c:333,at:[0,4,2,1]},
  {t:'draw',p:0,cards:[444]},
  {t:'move',c:555,f:[1,1,0,0],to:[1,2,0,0],r:0},
  {t:'draw',p:1,cards:[666]}
 ]
 const seen=motionPublic(events,1)
 assert.equal(seen[0].c,0)
 assert.deepEqual(seen[0].to,[0,2,-1,0])
 assert.equal(seen[1].c,0)
 assert.equal(seen[2].c,0)
 // Odkryty potwór na polu jest jawny, ale miejsce, z którego wyszedł z ręki, już nie.
 assert.equal(seen[3].c,333)
 assert.deepEqual(seen[3].f,[0,2,-1,0])
 assert.equal(seen[4].c,333)
 assert.deepEqual(seen[5].cards,[0])
 assert.equal(seen[6].c,555)
 assert.deepEqual(seen[7].cards,[666])
 assert.ok(!JSON.stringify(seen).match(/111|222|444/))
})
test('Animacje: Link Summon po osobnym wyborze strefy i odkrycie zakrytej karty S/T mają własne podpisy',()=>{
 const ALMIRAJ=60303245,side=(m,s,extra)=>({m,s,hand:[],grave:[],banished:[],extra,deck:30})
 const empty=[null,null,null,null,null,null,null]
 const before={sides:[side(empty,[[RABBIT,10],null,null,null,null,null],[ALMIRAJ])]}
 const m=empty.slice();m[5]=[ALMIRAJ,1]
 const after={sides:[side(m,[[RABBIT,1],null,null,null,null,null],[])]}
 // Materiał odszedł w poprzedniej porcji zdarzeń, tu jest już tylko wejście potwora z Extra Decku.
 const plan=motionPlan(before,after,{lookup:card,events:[
  {t:'move',c:ALMIRAJ,f:[0,64,0,10],to:[0,4,5,1],r:0},{t:'summon',k:'p',c:ALMIRAJ,at:[0,4,5,1]},
  {t:'pos',c:RABBIT,at:[0,8,0,1],prev:10}]})
 assert.equal(plan.source,'events')
 assert.deepEqual(plan.beats.map(b=>b.label),['Link Summon','Odkryj kartę'])
 assert.ok(kinds(plan).includes('summon:link'))
})
test('Animacje: limit czasu skraca i łączy takty, strzałki Link wskazują strefy tej samej strony',()=>{
 const beats=Array.from({length:60},()=>({steps:[{k:'move'}]}))
 const groups=motionTiming(beats,1,2000)
 assert.ok(groups.length<60)
 assert.equal(groups.reduce((n,g)=>n+g.beats.length,0),60)
 assert.ok(groups.reduce((n,g)=>n+g.ms,0)<=2000+groups.length)
 assert.deepEqual(motionLinks(0,5,1|4),[{d:'BL',to:{p:0,loc:4,seq:0}},{d:'BR',to:{p:0,loc:4,seq:2}}])
 assert.deepEqual(motionLinks(0,0,8),[{d:'L',to:null}])
})
test('Plansza: bity pozycji silnika dają widok karty, poziomo leży tylko potwór w obronie',()=>{
 // Strefa potworów (4): ATK pionowo, DEF poziomo, zakryty potwór poziomo jako rewers.
 assert.deepEqual(boardPose(1,4),{down:false,def:false,cls:'',word:''})
 assert.deepEqual(boardPose(4,4),{down:false,def:true,cls:' def',word:' · w obronie'})
 assert.deepEqual(boardPose(8,4),{down:true,def:true,cls:' hiddenCard def',word:' · zakryta · w obronie'})
 assert.deepEqual(boardPose(2,4),{down:true,def:false,cls:' hiddenCard',word:' · zakryta'})
 // Zakryta karta S/T (silnik podaje 8 albo 10) i karta w ręce zostają pionowo.
 for(const pos of [8,10])assert.deepEqual(boardPose(pos,8),{down:true,def:false,cls:' hiddenCard',word:' · zakryta'})
 assert.equal(boardPose(1,8).cls,'')
 assert.equal(boardPose(4,2).def,false)
 assert.equal(boardPose().cls,'')
})
const KITT=56196385,ALMIRAJ=60303245
test('Wspólny stół: sekwencja 5 jednej strony to ta sama Extra Monster Zone co sekwencja 6 drugiej, kolumny stoją naprzeciw siebie',()=>{
 // Gracz (strona 1) u dołu: lewa EMZ to jego 5 i 6 AI, prawa to jego 6 i 5 AI.
 assert.deepEqual([boardShare(1,5),boardShare(1,6),boardShare(0,5),boardShare(0,6)],[0,1,1,0])
 for(const p of [0,1])for(const slot of [0,1])assert.equal(boardShare(p,boardShareSeq(p,slot)),slot)
 // Strefy główne AI w lustrzanym porządku; EMZ nad kolumnami 1 i 3 stołu.
 assert.deepEqual([0,1,2,3,4].map(s=>boardColumn(1,s)),[0,1,2,3,4])
 assert.deepEqual([0,1,2,3,4].map(s=>boardColumn(0,s)),[4,3,2,1,0])
 assert.deepEqual([boardColumn(1,5),boardColumn(1,6),boardColumn(0,5),boardColumn(0,6)],[1,3,3,1])
 // Każda EMZ leży nad kolumną 1 albo 3 swojej strony, czyli nad jej sekwencją 1 (dla 5) albo 3 (dla 6).
 for(const p of [0,1]){assert.equal(boardColumn(p,5),boardColumn(p,1));assert.equal(boardColumn(p,6),boardColumn(p,3))}
 const empty=()=>({m:Array(7).fill(null)}),ai=empty(),you=empty()
 ai.m[5]=[ALMIRAJ,1];you.m[5]=[KITT,4]
 assert.deepEqual(boardShared([ai,you]),[
  {slot:0,owner:1,seq:5,card:[KITT,4],keys:['0:4:6','1:4:5']},
  {slot:1,owner:0,seq:5,card:[ALMIRAJ,1],keys:['0:4:5','1:4:6']}])
 assert.deepEqual(boardShared([empty(),empty()]).map(z=>[z.owner,z.seq,z.card]),[[null,null,null],[null,null,null]])
})
test('Wspólny stół: silnik zostawia Link Summonowi tylko tę EMZ, której rywal nie zajmuje (jego 5 blokuje moją 6)',()=>{
 for(const [theirs,want] of [[null,[5,6]],[5,[5]],[6,[6]]]){
  const placed=theirs==null?[]:[{code:ALMIRAJ,player:1,location:4,sequence:theirs,position:1}]
  const duel=duelSteps(toon,[KITT],{placed,opponentDeck:toon.main})
  let step=duel.next(),free=null,called=false
  for(let i=0;i<60&&!step.done&&!free;i++){
   const m=step.value.msg
   if(m.type===M.SELECT_PLACE&&called){
    free=[]
    for(let b=0;b<32;b++)if(!(m.field_mask&(1<<b)))free.push([b>>4,b&8?8:4,b%8])
    break
   }
   const list=choices(m,toon)
   let pick=list.find(c=>c.label.includes('Special Summon')&&c.label.includes('Almiraj'))
   if(pick)called=true
   pick??=list.find(c=>c.label.includes('Normal Summon')&&c.label.includes('Kitt'))??list.find(c=>c.label==='Pas'||c.label.startsWith('Nie'))??list[0]
   step=duel.next(pick.response)
  }
  duel.return()
  assert.deepEqual(free,want.map(s=>[0,4,s]),'rywal w sekwencji '+theirs)
  // Zajęta fizyczna strefa rywala i jedyna wolna dla mnie to dwie różne wspólne strefy.
  if(theirs!=null)assert.notEqual(boardShare(1,theirs),boardShare(0,free[0][2]))
 }
})
test('Wspólny stół: przy obu wariantach startu (zaczyna AI albo gracz) potwór w EMZ zostaje u właściciela w tej samej sekwencji i w tej samej wspólnej strefie',()=>{
 const placed=[{code:ALMIRAJ,player:0,location:4,sequence:5,position:1},{code:KITT,player:1,location:4,sequence:5,position:4}]
 for(const first of ['ai','player']){
  const game=createTraining({ai:toon,player:toon,seed:7,library:[],turns:2,placed,first})
  try{
   game.begin()
   assert.equal(game.info().first,first)
   const v=game.view()
   assert.deepEqual(v.ai.m[5],[ALMIRAJ,1],first)
   assert.deepEqual(v.you.m[5],[KITT,4],first)
   assert.equal(v.ai.m[6],null);assert.equal(v.you.m[6],null)
   assert.deepEqual(boardShared([v.ai,v.you]).map(z=>[z.slot,z.owner,z.seq,z.card[0]]),[[0,1,5,KITT],[1,0,5,ALMIRAJ]],first)
  }finally{game.close?.()}
 }
})
