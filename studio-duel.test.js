import test from 'node:test'
import assert from 'node:assert/strict'
import {duelHasOpening,duelDropActions,duelPass,duelPlace,duelSkip} from './studio-duel.js'

test('Podpowiedź combo sprawdza każdą kopię startera i nie zmienia ręki',()=>{
 const hand=[11,12,11,14,15]
 assert.ok(duelHasOpening(hand,[12,11]))
 assert.ok(duelHasOpening(hand,[11,11]))
 for(const cards of [[12,12],[13],[],[11,11,11]])assert.equal(duelHasOpening(hand,cards),false)
 assert.deepEqual(hand,[11,12,11,14,15])
})

const pass={pass:true,id:22},respond={id:21}
const chain={status:'reaction',prompt:'SELECT_CHAIN',options:[respond,pass],chain:[{player:0}]}
test('Spacja i automatyczny pas wymagają opcji pasowania z silnika',()=>{
 assert.equal(duelPass(chain),pass)
 for(const s of [{...chain,options:[respond]},{...chain,prompt:'SELECT_EFFECTYN'},{...chain,status:'handed'},null]){
   assert.ok(!duelPass(s))
   for(const mode of ['off','auto','all'])assert.equal(duelSkip(s,mode),false)
 }
})
test('Auto sprawdza właściciela ostatniego ogniwa, także w turze przeciwnika',()=>{
 const mine={...chain,chain:[{player:0},{player:1}]}
 const empty={...chain,chain:[]}
 for(const s of [mine,chain,empty]){
   assert.equal(duelSkip(s,'all'),false)
   assert.equal(duelSkip(s,'off'),true)
   assert.equal(duelSkip(s,'auto'),s===mine)
 }
})
test('Upuszczenie wybiera wyłącznie pasującą legalną strefę gracza',()=>{
 const target={zone:true,at:[1,4,2],id:5}
 const s={status:'reaction',prompt:'SELECT_PLACE',options:[{zone:true,at:[0,4,2]},target]}
 assert.equal(duelPlace(s,'1:4:2'),target)
 assert.ok(!duelPlace(s,'1:4:3'))
 assert.ok(!duelPlace({...s,prompt:'SELECT_CARD'},'1:4:2'))
 assert.ok(!duelPlace({...s,options:[{...target,zone:false}]},'1:4:2'))
})
test('Rozróżnienie stref potworów, S/T i Field oraz brak zagrań spoza listy',()=>{
 const summon={label:'Normal Summon · A'},set={label:'Set potwora · A'},activate={label:'Aktywuj · B'},spellSet={label:'Ustaw · B'}
 assert.deepEqual(duelDropActions(1,4,4,[summon,set]),[summon,set])
 assert.deepEqual(duelDropActions(1,4,5,[summon]),[])
 assert.deepEqual(duelDropActions(1,8,2,[activate]),[])
 assert.deepEqual(duelDropActions(2,8,2,[activate]),[activate])
 assert.deepEqual(duelDropActions(4,8,5,[spellSet]),[])
 assert.deepEqual(duelDropActions(0x80002,8,5,[activate,spellSet]),[activate,spellSet])
 assert.deepEqual(duelDropActions(0x80002,8,1,[activate]),[])
 assert.deepEqual(duelDropActions(2,8,2,[]),[])
})
