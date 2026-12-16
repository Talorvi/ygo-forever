import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {OcgMessageType as M} from 'ocgcore-wasm'
import {parse} from './cards.js'
import {duelSteps} from './engine.js'
import {choices} from './decisions.js'
import {createTraining} from './simulator.js'
import {boardShare,boardShared} from './board-motion.js'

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
