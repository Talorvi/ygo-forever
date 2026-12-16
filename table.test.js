import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {OcgMessageType as M} from 'ocgcore-wasm'
import {parse,card} from './cards.js'
import {duelSteps} from './engine.js'
import {choices} from './decisions.js'
import {createTraining,openReplies} from './simulator.js'
import {manualState} from './manual.js'
import {boardShare,boardShared,boardStatParts} from './board-motion.js'

// Wspólny stół na danych silnika. Osobny plik o nazwie po simulator.test.js: pliki testów biegną alfabetycznie w jednym
// procesie, a rozgrywki uruchomione przed testami AI zmieniały wynik testu budowania pola, który zależy od zegara.
const toon=parse(readFileSync('toon.ydk','utf8')),KITT=56196385,ALMIRAJ=60303245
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
// Statystyki nad kartami: Fire Formation - Tenki (wszystkie Beast-Warrior gracza +100 ATK) i Tri-Brigade Fraktall (1900 ATK).
const FRAKTALL=87209160,TENKI=57103969
test('Statystyki nad kartami: „Własne combo” po Tenki ma dla Fraktalla ATK aktualny i oryginalny z silnika, a zapis etapu zostaje bez zmian',()=>{
 let s=manualState(toon,[FRAKTALL,TENKI],[])
 const go=want=>{
  for(let i=0;i<12;i++){
   const o=s.prompt.options.find(o=>want.test(o.label))??(s.prompt.idle?null:s.prompt.options.find(o=>/^(Pas|Nie)/.test(o.label))??s.prompt.options[0])
   assert.ok(o,'brak opcji '+want)
   const hit=want.test(o.label)
   s=manualState(toon,[FRAKTALL,TENKI],[...s.picks,o.index])
   if(hit)break
  }
  for(let i=0;i<12&&!s.prompt.idle;i++){
   const o=s.prompt.options.find(o=>/^(Pas|Nie)/.test(o.label))??s.prompt.options[0]
   s=manualState(toon,[FRAKTALL,TENKI],[...s.picks,o.index])
  }
 }
 go(/Normal Summon · Tri-Brigade Fraktall/)
 const at=s.frame.m.findIndex(c=>c?.[0]===FRAKTALL)
 assert.ok(at>=0)
 assert.deepEqual(s.stats.m[at],{k:'lv',atk:[1900,1900],def:[1600,1600],lv:[4,4]})
 go(/Aktywuj · Fire Formation - Tenki/)
 assert.ok(s.frame.s.some(c=>c?.[0]===TENKI))
 assert.deepEqual(s.stats.m[at],{k:'lv',atk:[2000,1900],def:[1600,1600],lv:[4,4]})
 assert.deepEqual(boardStatParts(s.stats.m[at],1).map(p=>p.tip),['ATK 2000, oryginalnie 1900','DEF 1600','Poziom 4'])
 assert.equal(boardStatParts(s.stats.m[at],1)[0].t,'▲2000')
 // Format etapu (pola [kod, pozycja]) się nie zmienia: statystyki leżą obok, nie w zapisie linii.
 assert.deepEqual(s.frame.m[at],[FRAKTALL,1])
 assert.deepEqual(Object.keys(s.frame).sort(),['banished','d','facedown','grave','hand','m','monsters','s','spells','x'])
})
test('Statystyki nad kartami: widok gracza w treningu ma ATK aktualny i oryginalny odkrytych potworów obu stron, a zakryty potwór AI nie ma żadnych danych',()=>{
 const placed=[{code:FRAKTALL,player:1,location:4,sequence:0,position:1},{code:TENKI,player:1,location:8,sequence:0,position:1},
  {code:FRAKTALL,player:0,location:4,sequence:0,position:4},{code:KITT,player:0,location:4,sequence:1,position:8}]
 for(const first of ['ai','player']){
  const game=createTraining({ai:toon,player:toon,seed:7,library:[],turns:2,placed,first})
  try{
   game.begin()
   const v=game.view()
   assert.deepEqual(v.you.st.m[0],{k:'lv',atk:[2000,1900],def:[1600,1600],lv:[4,4]},first)
   assert.deepEqual(v.ai.st.m[0],{k:'lv',atk:[1900,1900],def:[1600,1600],lv:[4,4]},first)
   assert.deepEqual(v.ai.m[1],[0,8]);assert.equal(v.ai.st.m[1],null)
   assert.equal(v.you.st.s[0],null)
   // Kitt leży zakryty u AI; w tym rozdaniu gracz nie ma go w ręce, więc jego kod nie może wystąpić w widoku.
   if(!v.you.cards.includes(KITT))assert.ok(!JSON.stringify(v).includes(String(KITT)),first)
   assert.equal(card(KITT).attack,700)
   assert.ok(!JSON.stringify(v.ai.st).includes('700'))
  }finally{game.close?.()}
 }
})
// Podgląd Extra Decku: własny jest jawny dla gracza, Extra Deck AI to liczba kart i tylko karty już ujawnione w tej grze.
const demo=parse(readFileSync('demo.ydk','utf8'))
const seedLines=JSON.parse(readFileSync('studio-seed.json','utf8')).lines.filter(l=>l.picks?.length).map(l=>({key:l.key,opening:l.opening,picks:l.picks,score:l.score}))
test('Podgląd Extra Decku: gracz dostaje własny Extra Deck, a z Extra Decku AI tylko liczbę kart i karty, które stały się jawne; nieujawnione kody nie trafiają do stanu, widoku, przebiegu ani zdarzeń',()=>{
 assert.ok(!toon.extra.some(id=>demo.extra.includes(id)||demo.main.includes(id)))
 let revealed=0
 for(const seed of [4,7]){
  const game=createTraining({ai:toon,player:demo,seed,library:seedLines,turns:2})
  try{
   let state=game.begin()
   // Jawne karty AI liczone niezależnie: odkryte na polu, cmentarz, odkryte wygnane (z widoku) i karty nazwane w przebiegu AI.
   const open=new Set()
   assert.deepEqual(game.view().ai.xseen,[])
   for(let n=0;n<3000&&state.status!=='handed'&&state.status!=='unsupported'&&game.info().turn<2;n++){
    const v=game.view(),log=game.log()
    for(const side of [v.ai,v.you])for(const id of [...side.m,...side.s].filter(Boolean).map(c=>c[0]).concat(side.grave,side.banished))if(id)open.add(id)
    for(const e of log)if(!e.rival)for(const id of [e.note?.c,...(e.note?.ids||[])])if(id)open.add(id)
    assert.equal(typeof v.ai.extra,'number')
    assert.ok(!('x' in v.ai))
    assert.deepEqual(v.you.x.slice().sort(),demo.extra.slice().sort())
    for(const id of v.ai.xseen)assert.ok(toon.extra.includes(id)&&open.has(id),'ujawniona karta '+id+' nie była jawna (ziarno '+seed+', krok '+n+')')
    assert.ok(v.ai.extra+v.ai.xseen.length>=toon.extra.length-v.ai.xseen.length)
    const text=JSON.stringify([state,v,log,game.events(),game.shown()],(k,x)=>typeof x==='bigint'?String(x):x)
    for(const id of toon.extra)if(!open.has(id))assert.ok(!text.includes(String(id)),'wyciek karty Extra Decku AI '+id+' (ziarno '+seed+', krok '+n+')')
    state=state.status==='reaction'?game.answer((state.options.find(o=>o.pass)??state.options[0]).id,true):game.step(true)
   }
   revealed+=game.view()?.ai.xseen.length??0
  }finally{game.close()}
 }
 assert.ok(revealed>0,'AI nie ujawniło żadnej karty z Extra Decku w obu rozdaniach')
})
// Odkryta ręka: Mind Scan (Continuous Trap) z kartą „Toon” na polu każe rywalowi grać z odkrytą ręką (EFFECT_PUBLIC).
// Silnik zgłasza to w zapytaniu o rękę (pozycja odkryta, isPublic), więc widok nie ma reguły pod tę kartę.
const SCAN=34298391,WORLD=7293697,TYPHOON=14883228
const text=x=>JSON.stringify(x,(k,v)=>typeof v==='bigint'?String(v):v)
test('Odkryta ręka AI: bez efektu ukryta, z Mind Scan i kartą Toon gracza widoczna, po zniszczeniu Mind Scan Typhoonem znów ukryta; kody ukrytej ręki nie trafiają do gracza',()=>{
 const mine=new Set([...toon.main,...toon.extra])
 const secret=game=>game.peek().hand.filter(id=>!mine.has(id))
 const leak=(game,state,when)=>{
  const out=text([state,game.view(),game.log(),game.events(),game.shown()])
  for(const id of secret(game))assert.ok(!out.includes(String(id)),'wyciek karty z ręki AI '+id+' ('+when+')')
 }
 // 1. Bez efektu: sama liczba kart.
 let game=createTraining({ai:demo,player:toon,seed:7,library:[],turns:2,first:'player'})
 try{
  const state=game.begin(),v=game.view()
  assert.ok(secret(game).length>0)
  assert.deepEqual([v.ai.hand,v.ai.cards,v.ai.peek],[5,[0,0,0,0,0],[0,0,0,0,0]])
  assert.deepEqual(v.you.open,[false,false,false,false,false])
  leak(game,state,'bez efektu')
 }finally{game.close()}
 // 2. Mind Scan odkryty + Perfect Toon World u gracza: cała ręka AI jawna, dopóki efekt działa.
 const placed=[{code:SCAN,player:1,location:8,sequence:0,position:1},{code:WORLD,player:1,location:8,sequence:5,position:1},{code:TYPHOON,player:1,location:8,sequence:1,position:8}]
 game=createTraining({ai:demo,player:toon,seed:7,library:[],turns:2,first:'player',placed})
 try{
  let state=game.begin(),v=game.view()
  assert.deepEqual(v.ai.cards,game.peek().hand)
  assert.deepEqual(v.ai.peek,[1,1,1,1,1])
  assert.equal(v.ai.hand,5)
  // Sam Mind Scan bez karty „Toon” nie odkrywa ręki: decyduje silnik, nie obecność karty.
  const bare=createTraining({ai:demo,player:toon,seed:7,library:[],turns:2,first:'player',placed:placed.slice(0,1)})
  try{bare.begin();assert.deepEqual(bare.view().ai.cards,[0,0,0,0,0])}finally{bare.close()}
  // 3. Gracz niszczy własny Mind Scan Typhoonem: efekt schodzi z pola, ręka AI znów ukryta.
  state=game.step()
  let used=false
  for(let n=0;n<40&&state.status==='reaction';n++){
   if(used&&state.prompt==='SELECT_IDLECMD')break
   const o=state.options.find(o=>!used&&/^Aktywuj.*Typhoon/.test(o.label))??state.options.find(o=>/Mind Scan/.test(o.label)&&state.prompt==='SELECT_CARD')??state.options.find(o=>o.pass)??state.options[0]
   if(/^Aktywuj.*Typhoon/.test(o.label))used=true
   else if(!used){
    // Dopóki efekt działa, ręka zostaje jawna także w kolejnych oknach.
    assert.deepEqual(game.view().ai.cards,game.peek().hand)
   }
   state=game.answer(o.id)
  }
  assert.ok(used,'Typhoon nie został aktywowany')
  v=game.view()
  assert.ok(!v.you.s.some(c=>c?.[0]===SCAN),'Mind Scan został na polu')
  assert.ok(v.you.grave.includes(SCAN))
  assert.deepEqual(v.ai.cards,v.ai.cards.map(()=>0))
  assert.deepEqual(v.ai.peek,v.ai.peek.map(()=>0))
  assert.equal(v.ai.hand,game.peek().hand.length)
  // Od tej chwili karty, które AI dobierze albo potasuje, są nieznane; ręka została przetasowana przez silnik.
  const out=text([state,v])
  assert.ok(secret(game).length>0)
  for(const id of secret(game))assert.ok(!out.includes(String(id)),'wyciek karty z ręki AI '+id+' (po zejściu efektu)')
 }finally{game.close()}
})
test('Odkryta ręka gracza: gdy AI ma Mind Scan z kartą Toon, widok oznacza rękę gracza jako odkrytą, a AI widzi jej karty tylko wtedy',()=>{
 const placed=[{code:SCAN,player:0,location:8,sequence:0,position:1},{code:WORLD,player:0,location:8,sequence:5,position:1}]
 for(const [cards,want] of [[placed,true],[[],false],[placed.slice(0,1),false]]){
  const game=createTraining({ai:toon,player:demo,seed:7,library:[],turns:2,first:'player',placed:cards})
  try{
   game.begin()
   const v=game.view()
   assert.deepEqual(v.you.open,v.you.cards.map(()=>want))
   assert.deepEqual(v.ai.cards,[0,0,0,0,0])
  }finally{game.close()}
 }
 // Opcje łańcucha rywala widziane przez AI: karta z ręki tylko w pozycji odkrytej (tak silnik podaje jawną rękę).
 const at=(location,position)=>({code:14558127,controller:1,location,sequence:0,position,description:0n})
 assert.deepEqual(openReplies({type:M.SELECT_CHAIN,player:1,selects:[at(2,10),at(2,5),at(2,0),at(1,5),at(64,5)]}).map(x=>x.index),[1])
})
