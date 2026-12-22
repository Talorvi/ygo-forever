import test from 'node:test'
import assert from 'node:assert/strict'
import {planPotential} from './plan-cards.js'

const cit=37279096,contact=75047173,cosmo=90050480,neos=89943723,patron=31822037,ars=36270527
const db={
 [cit]:{name:'Ars Magna - "Citrinitas"',type:1,text:'You can activate effects as Quick Effects. Once while face-up on the field: You can add 1 card.'},
 [patron]:{name:'Purification Power Patron',type:0x4000001,text:''},
 [ars]:{name:'Ars Magna of Infinity and Finity',type:1,text:'You can banish this card from your hand; add 1 card. If you control a "Power Patron" Link Monster: You can target 1 monster; banish it.'},
 [neos]:{name:'Elemental HERO Neos',type:1},
 1:{name:'Neo-Spacian Aqua Dolphin',attribute:2,type:1},
 2:{name:'Neo-Spacian Air Hummingbird',attribute:8,type:1},
 3:{name:'Neo-Spacian Grand Mole',attribute:1,type:1},
 [contact]:{name:'Favorite Contact',type:4}
}
const lookup=id=>db[id]
const base=()=>({monsters:[],spells:[],facedown:[],hand:[],grave:[],banished:[],extra:[]})
const result=(v,dbLookup=lookup)=>planPotential(v,dbLookup)

test('Citrinitas wymaga odkrytego Linka Power Patron i odbiorcy',()=>{
 const v={...base(),monsters:[cit,patron,ars]}
 const rows=result(v)
 assert.ok(rows.some(x=>x.code===ars&&x.kind==='granted'&&/target 1 monster/.test(x.text)))
 assert.ok(rows.some(x=>x.code===cit))
 assert.ok(rows.every(x=>x.sure===false&&x.missing.length===0))
 assert.deepEqual(result({...v,monsters:[cit,ars]}),[])
 assert.deepEqual(result({...v,facedown:[cit]}),[])
 assert.deepEqual(result({...v,facedown:[patron]}),[])
 assert.ok(!result({...v,facedown:[ars]}).some(x=>x.code===ars))
 const other=id=>id===ars?{name:'Inny potwór',type:1,text:'Once per turn: Draw 1 card.'}:lookup(id)
 assert.ok(!result(v,other).some(x=>x.code===ars))
 const notLink=id=>id===patron?{...db[patron],type:1}:lookup(id)
 assert.deepEqual(result(v,notLink),[])
})
test('Pominięcie ograniczenia Main Phase, Quick Effect i efektów z ręki',()=>{
 const v={...base(),monsters:[cit,patron,ars]}
 const custom=id=>id===ars?{...db[ars],text:'During your Main Phase: Draw 1 card. Once per turn (Quick Effect): Draw 1 card. You can banish this card from your hand; draw 1 card. Once per turn: Target 1 monster; banish it. You can banish 1 card from your GY; draw 1 card.'}:lookup(id)
 assert.deepEqual(result(v,custom).filter(x=>x.code===ars).map(x=>x.text),['Once per turn: Target 1 monster; banish it.','You can banish 1 card from your GY; draw 1 card.'])
})
test('Favorite Contact: komplet, braki i nieznane',()=>{
 const v={...base(),spells:[contact],facedown:[contact],hand:[neos,1],monsters:[2],grave:[3],extra:[cosmo]}
 assert.deepEqual(result(v),[{code:contact,kind:'plan',text:'Cosmo Neos w turze rywala',sure:false,missing:[]}])
 assert.deepEqual(result({...v,hand:[],monsters:[],grave:[]})[0].missing,['Elemental HERO Neos','3 różne atrybuty Neo-Spacian'])
 assert.deepEqual(result({...v,extra:[]})[0].missing,['Elemental HERO Cosmo Neos w Extra Decku'])
 assert.deepEqual(result({spells:[contact],facedown:[contact]})[0].missing,['nieznane'])
 assert.deepEqual(result({...v,hand:[neos,1,1],grave:[]})[0].missing,['3 różne atrybuty Neo-Spacian'])
 assert.deepEqual(result({...v,hand:[neos,1,999]})[0].missing,['nieznane'])
 assert.deepEqual(result({...v,facedown:[]}),[])
})
test('Pusty widok',()=>assert.deepEqual(planPotential({}),[]))
