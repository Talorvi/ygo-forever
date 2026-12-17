import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {parse,card,name,openings} from './cards.js'
import {boardEffects,effectLinks,effectLayout,effectLinkTargets,effectControl} from './board-effects.js'
import {value} from './evaluate.js'
import {equal,choices,placeAbout} from './decisions.js'
import {OcgMessageType as M} from 'ocgcore-wasm'
import {deepen,fingerprint} from './discovery.js'
import {goalNormalize,goalMatch,goalFromBoard,goalLabel,goalNear} from './goal-data.js'

const load=f=>parse(readFileSync(f,'utf8'))
const ars=load('ars-magna.ydk'),branded=load('branded.ydk')
const byName=(deck,n)=>[...deck.main,...deck.extra].find(id=>name(id)===n)
const MEDI=byName(ars,'Mediclius the Extraordinary Power Patron'),FIREWALL=byName(ars,'Firewall Dragon'),MEDIUS=byName(ars,'Medius the Pure')
const MERC=byName(branded,'Tri-Brigade Mercourier'),MIRROR=byName(branded,'Mirrorjade the Iceblade Dragon'),ALBAZ=byName(branded,'Fallen of Albaz')
const empty={monsters:[],spells:[],hand:[],grave:[],banished:[],facedown:[]}
// zones: 7 stref potworów (0–4 główne, 5–6 dodatkowe), 0 = pusto
const at=zones=>({...empty,monsters:zones.filter(Boolean),zones})

test('Warunki pola: Mediclius liczy efekty ● N+ według potworów, które naprawdę wskazuje',()=>{
 assert.ok(MEDI&&FIREWALL&&MEDIUS)
 assert.deepEqual(effectLinkTargets(5,card(MEDI).link_marker),[0,1,2])
 assert.deepEqual(effectLinkTargets(1,card(MEDI).link_marker),[])
 const full=boardEffects(at([MEDIUS,MEDIUS,MEDIUS,0,0,MEDI,0]),card)
 assert.equal(full.conditions.length,1)
 assert.deepEqual([full.conditions[0].ok,full.conditions[0].label],[true,'wskazuje 3/3 potworów'])
 assert.ok(full.interactions.some(x=>x.id===MEDI&&x.kind==='usuwanie'))
 assert.ok(full.protection.some(x=>x.id===MEDI))
 const two=boardEffects(at([MEDIUS,MEDIUS,0,MEDIUS,0,MEDI,0]),card)
 assert.deepEqual([two.conditions[0].ok,two.conditions[0].have,two.conditions[0].need],[false,2,3])
 assert.ok(!two.interactions.some(x=>x.id===MEDI))
 assert.ok(two.protection.some(x=>x.id===MEDI))
 // w strefie głównej strzałki ↙↓↘ wskazują strefy S/T: żadnego potwora, choć obok stoją trzy
 const main=boardEffects(at([MEDIUS,MEDI,MEDIUS,MEDIUS,0,0,0]),card)
 assert.equal(main.conditions[0].label,'wskazuje 0/3 potworów')
 assert.ok(!main.interactions.length&&!main.protection.length)
 assert.ok(value(at([MEDIUS,MEDIUS,MEDIUS,0,0,MEDI,0]))>value(at([MEDIUS,MEDI,MEDIUS,MEDIUS,0,0,0])))
 // bez stref zostaje dotychczasowe przybliżenie (inne odkryte potwory), oznaczone jako szacunek
 const old=boardEffects({...empty,monsters:[MEDIUS,MEDI,MEDIUS,MEDIUS]},card)
 assert.deepEqual([old.conditions[0].ok,old.conditions[0].exact],[true,false])
 assert.equal(old.interactions.length,1)
 // strefy z etapu odtwarzacza (frame.m) działają jak board.zones
 const m=boardEffects({...empty,monsters:[MEDIUS,MEDIUS,MEDI],m:[[MEDIUS,1],[MEDIUS,1],null,null,null,[MEDI,1],null]},card)
 assert.equal(m.conditions[0].label,'wskazuje 2/3 potworów')
})

test('Warunki pola: Firewall Dragon zwraca karty tylko przy wzajemnym linku, Diactorus neguje tylko przy 3 różnych Typach',()=>{
 const alone=boardEffects(at([0,MEDIUS,0,0,0,FIREWALL,0]),card)
 assert.ok(!alone.interactions.some(x=>x.id===FIREWALL))
 assert.equal(alone.conditions[0].label,'wzajemnie zlinkowane: 0')
 const pair=boardEffects(at([0,FIREWALL,0,0,0,FIREWALL,0]),card)
 assert.ok(pair.interactions.some(x=>x.id===FIREWALL&&x.kind==='usuwanie'))
 assert.ok(pair.conditions.every(x=>x.ok))
 const links=effectLinks(at([0,FIREWALL,0,0,0,FIREWALL,0]),card)
 assert.deepEqual([...links.values()].map(x=>[x.seq,x.co]),[[1,1],[5,1]])
 assert.ok(MERC&&MIRROR&&ALBAZ)
 // Artmage Diactorus: negacja tylko przy 3+ różnych Typach potworów na polu
 const DIA=byName(ars,'Artmage Diactorus'),race=id=>Number(card(id).race)
 const others=[...new Set([...ars.main,...ars.extra])].filter(id=>card(id).type&1&&race(id)!==race(DIA))
 const second=others[0],third=others.find(id=>race(id)!==race(second))
 const one=boardEffects({...empty,monsters:[DIA]},card)
 assert.ok(!one.interactions.some(x=>x.id===DIA))
 assert.equal(one.conditions[0].label,'różne Typy potworów 1/3')
 const three=boardEffects({...empty,monsters:[DIA,second,third]},card)
 assert.ok(three.interactions.some(x=>x.id===DIA&&x.kind==='negacja'))
 assert.ok(three.conditions.some(x=>x.id===DIA&&x.ok))
 // Mercourier w ręce: warunku nie sprawdzamy (jak przed zmianą; na nim stoją linie End Phase Branded)
 assert.ok(boardEffects({...empty,monsters:[ALBAZ],hand:[MERC]},card).interactions.some(x=>x.id===MERC))
 assert.ok(MIRROR)
 // opis, którego nie umiemy sprawdzić, nie jest warunkiem
 assert.equal(effectControl('If you control a "Tri-Brigade" or "Springans" monster: negate it.',[],-1),null)
 assert.equal(effectControl('If you control no monsters: negate it.',[],-1),null)
})

test('Warunki pola: strefy zapisywane tylko przy karcie z warunkiem strzałek, stare pola bez stref nadal równe',()=>{
 const slot=code=>code?{code,position:1}:null
 assert.equal(effectLayout([MEDIUS,MEDIUS,0,0,0,0,0].map(slot),card),null)
 assert.deepEqual(effectLayout([MEDIUS,0,0,0,0,MEDI,0].map(slot),card),[MEDIUS,0,0,0,0,MEDI,0])
 const b=at([MEDIUS,0,0,0,0,MEDI,0]),{zones,...plain}=b
 assert.ok(equal(b,plain)&&equal(plain,b))
 assert.ok(!equal(b,{...b,zones:[0,MEDIUS,0,0,0,MEDI,0]}))
 assert.ok(!equal(plain,{...plain,hand:[1]}))
})

// Odciski wszystkich linii 1.3 (budżet 2) policzone na kodzie sprzed zmiany (4083cfb): skrypt .gg/cond/fp.mjs.
const EXPECTED={toon:['67536b56ec566204','cddc2a0c6f7ae392'],demo:['ad52b99b37979876','2e1c29eaa5dd2602'],branded:['b55ef29960734f4e','20052228a8198dc4']}
test('Warunki pola: talie bez rozpoznanych warunków dają te same linie co przed zmianą (toon, demo, branded)',()=>{
 for(const [d,hashes] of Object.entries(EXPECTED)){
  const deck=load(d+'.ydk')
  openings(deck.main).filter(h=>h.length===1).slice(0,2).forEach((o,i)=>{
   const r=deepen(deck,o,{budget:2})
   assert.ok(r.lines.every(l=>!('zones' in l.board)),d)
   assert.equal(createHash('sha256').update(r.lines.map(l=>fingerprint(l)+':'+l.value).join()).digest('hex').slice(0,16),hashes[i],d+' '+name(o[0]))
  })
 }
})

test('Cel z warunkiem strzałek: Mediclius wskazujący N potworów, częściowe spełnienie w postępie',()=>{
 const goal=goalNormalize({cards:[{id:MEDI,zone:'monsters',face:'up'}],monsters:0,conds:[{id:MEDI,kind:'points',n:2},{id:MEDI,n:3}]})
 assert.deepEqual(goal.conds,[{id:MEDI,kind:'points',n:3}])
 assert.equal(goalNormalize({cards:[{id:MEDI}]}).conds,undefined)
 assert.ok(goalNormalize({cards:[],conds:[{id:MEDI,n:1}]}))
 for(const bad of [{cards:[],conds:[{id:MEDI,n:0}]},{cards:[],conds:[{id:MEDI,n:6}]},{cards:[],conds:[{id:MEDI,kind:'co',n:1}]},{cards:[],conds:{}}])
  assert.throws(()=>goalNormalize(bad),/[Ww]arunek|warunk/)
 const full=goalMatch(at([MEDIUS,MEDIUS,MEDIUS,0,0,MEDI,0]),goal,card)
 assert.deepEqual([full.reached,full.met,full.total],[true,2,2])
 const two=goalMatch(at([MEDIUS,MEDIUS,0,0,0,MEDI,0]),goal,card)
 assert.deepEqual([two.reached,two.met,two.missing],[false,1,[{cond:{id:MEDI,kind:'points',n:3},have:2}]])
 assert.ok(Math.abs(two.progress-(1+2/3)/2)<1e-9)
 assert.ok(two.progress>goalMatch(at([MEDIUS,0,0,0,0,MEDI,0]),goal,card).progress)
 // Mediclius w strefie głównej nic nie wskazuje; pole bez stref też nie spełnia warunku
 assert.equal(goalMatch(at([MEDIUS,MEDI,MEDIUS,MEDIUS,0,0,0]),goal,card).missing[0].have,0)
 assert.equal(goalMatch({...empty,monsters:[MEDIUS,MEDIUS,MEDIUS,MEDI]},goal,card).reached,false)
 assert.equal(goalLabel(two.missing[0],name),'Mediclius the Extraordinary Power Patron wskazuje co najmniej 3 potwory (jest 2)')
 assert.ok(Math.abs(goalNear({met:1,total:2,missing:two.missing})-(1+2/3)/2)<1e-9)
 // cel z pola: karta i warunek w liczbie potworów wskazywanych na tym polu
 const from=goalFromBoard(at([MEDIUS,MEDIUS,0,0,0,MEDI,0]),card)
 assert.deepEqual(from.conds,[{id:MEDI,kind:'points',n:2}])
 assert.equal(goalFromBoard(at([MEDIUS,MEDIUS,0,0,0,MEDI,0])).conds,undefined)
 assert.equal(goalFromBoard(at([0,FIREWALL,0,0,0,FIREWALL,0]),card).conds,undefined)
})

// Wybór strefy: maska silnika (bit = zajęta) z wolnymi strefami free; kontekst z engine.js (place_card, place_zones).
const place=(free,code,zones)=>({type:M.SELECT_PLACE,player:0,count:1,field_mask:~free.reduce((a,s)=>a|1<<s,0),place_card:code,place_zones:zones})
test('Wybór strefy: dodatkowe strefy tylko przy karcie z warunkiem strzałek i tylko o innym układzie wskazań',()=>{
 const seqs=m=>choices(m,ars).map(c=>c.response.places.map(p=>p.sequence).join())
 // potwór pod Medicliusem w EMZ lewej: strefa wskazywana (pierwsza wolna, jak dotąd) albo niewskazywana; 1–2 i 3–4 scalone
 const under=place([0,1,2,3,4],MEDIUS,[0,0,0,0,0,MEDI,0])
 assert.deepEqual(seqs(under),['0','3'])
 assert.deepEqual(choices(under,ars).map(c=>c.label),['Strefa 1','Strefa 4'])
 assert.deepEqual(placeAbout(under,choices(under,ars)[0]),['Strefa potworów 1','wskazywana przez Mediclius the Extraordinary Power Patron','Mediclius the Extraordinary Power Patron wskaże 1 potwora'])
 assert.deepEqual(placeAbout(under,choices(under,ars)[1]).slice(1),['niewskazywana przez Link','Mediclius the Extraordinary Power Patron wskaże 0 potworów'])
 // Mediclius do EMZ: lewa i prawa różnią się, gdy pod jedną z nich stoi potwór; przy pustym polu jedna opcja
 assert.deepEqual(seqs(place([5,6],MEDI,[0,0,0,MEDIUS,MEDIUS,0,0])),['5','6'])
 assert.deepEqual(seqs(place([5,6],MEDI,[0,0,0,0,0,0,0])),['5'])
 assert.deepEqual(seqs(place([0,5,6],MEDI,[0,MEDIUS,0,0,0,0,0])),['0','5','6'])
 // bez karty z warunkiem strzałek albo bez kontekstu: jedna opcja jak dotąd
 assert.deepEqual(seqs(place([0,1,2,3,4],MEDIUS,[MEDIUS,0,0,0,0,0,0])),['0'])
 assert.deepEqual(seqs({...under,place_card:undefined,place_zones:undefined}),['0'])
 assert.equal(placeAbout(place([0,1],MEDIUS,[0,0,0,0,0,0,0]),choices(under,ars)[0]),null)
})

test('Wybór strefy: wzajemny link liczy się tylko u karty z efektem „co-linked” (Firewall Dragon), nie u Medicliusa',()=>{
 const PURI=byName(ars,'Purification Power Patron')
 assert.ok(PURI&&card(PURI).type&0x4000000)
 // Link pod Medicliusem w strefie 1 i 2: obie wskazywane, różni je tylko wzajemny link, który Medicliusowi nic nie daje
 const seqs=m=>choices(m,ars).map(c=>c.response.places[0].sequence)
 assert.deepEqual(seqs(place([0,1,2,3,4],PURI,[0,0,0,0,0,MEDI,0])),[0,3])
 assert.equal(placeAbout(place([0,1,2,3,4],PURI,[0,0,0,0,0,MEDI,0]),{response:{places:[{player:0,location:4,sequence:0}]}})[0],'Strefa potworów 1')
})

test('Cranium Burst: negacja efektów potworów tylko przy odkrytej Combined Creation, do ⌊5000 ATK / 1000⌋ = 5 aktywacji',()=>{
 const memento=load('memento.ydk')
 const CB=byName(memento,'Mementotlan Cranium Burst'),CC1=byName(memento,'Mementoal Tecuhtlica - Combined Creation'),CC2=byName(memento,'Mementomictlan Tecuhtlica - Creation King')
 assert.ok(CB&&CC1&&CC2&&card(CC1).attack===5000)
 const negs=r=>r.interactions.filter(x=>x.id===CB&&x.kind==='negacja')
 // bez Combined Creation (inny potwór Memento na polu): 0 negacji, warunek niespełniony
 const without=boardEffects({...empty,monsters:[CC2],spells:[CB],facedown:[CB]},card)
 assert.equal(negs(without).length,0)
 assert.ok(without.conditions.some(c=>c.id===CB&&!c.ok&&c.uses===0))
 // Combined Creation zakryta też nie spełnia warunku (cel musi być odkryty)
 assert.equal(negs(boardEffects({...empty,monsters:[CC1],spells:[CB],facedown:[CC1,CB]},card)).length,0)
 // z Combined Creation: 5 negacji (zestawiony i odkryty Cranium Burst), pierwsza pełna waga, kolejne połowa
 for(const down of [[CB],[]]){
  const r=boardEffects({...empty,monsters:[CC1],spells:[CB],facedown:down},card)
  assert.equal(negs(r).length,5)
  assert.deepEqual(negs(r).map(x=>x.worth),[3,1.5,1.5,1.5,1.5])
  const c=r.conditions.find(c=>c.id===CB)
  assert.ok(c.ok&&c.uses===5&&/Combined Creation na polu · do 5 negacji/.test(c.label))
 }
 assert.ok(value({...empty,monsters:[CC1],spells:[CB],facedown:[CB]})>value({...empty,monsters:[CC2],spells:[CB],facedown:[CB]}))
})
