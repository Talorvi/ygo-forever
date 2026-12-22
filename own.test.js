import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {parse,card,name} from './cards.js'
import {discover} from './discovery.js'
import {lesson} from './studio-engine.js'
import {manualLine,manualImportList} from './manual.js'
import {fieldValue} from './evaluate.js'
import {lineFacts,mergeOwn,handMatches,originMatch,lineSpot} from './line-facts.js'

// Własne combo jako pełnoprawna linia talii: te same miary co linia solvera, jedna pozycja przy tym samym polu z tych samych kart.
const load=f=>parse(readFileSync(f,'utf8'))
const memento=load('memento.ydk')
const byName=n=>[...memento.main,...memento.extra].find(id=>name(id)===n)
const DARK=byName('Mementotlan Dark Blade')
const solverLine=(deck,opening)=>{
 const raw=discover(deck,opening,{budget:1,method:'deep'}).lines[0]
 return {...lesson(deck,opening,raw),key:opening.join('-')+'_0',tags:[]}
}
let solver=null,own=null
test('Własne combo i ta sama linia solvera: te same interakcje, wieże, wartość pola, klucz pola i ręki',()=>{
 solver=solverLine(memento,[DARK])
 own=manualLine(memento,[DARK],solver.picks,{kind:'manual'},{title:'Dark Blade (z solvera)'}).line
 const a=lineFacts(solver,card,fieldValue),b=lineFacts(own,card,fieldValue)
 assert.equal(a.own,false);assert.equal(b.own,true);assert.equal(b.origin,'ręczna')
 for(const k of ['interactions','towers','protection','field','hand','size','end','win','damage','decisions','value'])assert.deepEqual(b[k],a[k],k)
 assert.equal(lineSpot(own,card),lineSpot(solver,card))
 // jedna pozycja: linia solvera znika, własne combo zostaje ze znacznikiem „także solver”
 const merged=mergeOwn([solver,own],card)
 assert.deepEqual(merged.lines,[own])
 assert.ok(merged.twins.has(own))
 assert.deepEqual([originMatch(own,'own'),originMatch(own,'solver'),originMatch(solver,'solver'),originMatch(solver,'all')],[true,false,true,true])
})
test('Import listy combo: każda zaimportowana linia ma te same miary co przy odtworzeniu (przeliczane z etapów przy wczytaniu)',()=>{
 const file=JSON.parse(readFileSync('memento-combos.json','utf8'))
 const r=manualImportList(memento,{...file,lines:file.lines.slice(0,2)})
 assert.ok(r.results.every(x=>x.ok))
 for(const x of r.results){
  const f=lineFacts(x.line,card,fieldValue)
  assert.equal(f.own,true);assert.equal(f.origin,'import pliku')
  assert.ok(f.interactions>=1&&f.value>0&&f.field.length)
  // stary zapis bez żadnych pól wyliczeń (tylko etapy): to samo po ponownym wczytaniu
  const old=JSON.parse(JSON.stringify(x.line))
  assert.deepEqual(lineFacts(old,card,fieldValue),f)
 }
})
test('Dopasowanie linii do ręki: własne combo i linia solvera zawarte w ręce; wygrywa lepsza ocena, nie pochodzenie',()=>{
 assert.ok(solver&&own)
 const hand=[DARK,byName('Ash Blossom & Joyous Spring'),byName('Mementotlan Angwitch')]
 // linia z kartą spoza ręki nie pasuje
 assert.equal(handMatches([own],[byName('Mementotlan Angwitch')],card).length,0)
 const top=handMatches([solver,own],hand,card,5)
 assert.equal(top.length,2)
 // ta sama ocena: remis rozstrzyga długość ręki i decyzje, nie pochodzenie (obie linie mają te same kroki)
 assert.equal(top[0].rate,top[1].rate)
 // lepsza linia solvera (wyższa ocena) wygrywa z własną
 const fake={...solver,key:'x',frames:[...solver.frames.slice(0,-1),{...solver.frames.at(-1),monsters:[...solver.frames.at(-1).monsters,byName('Mementomictlan Tecuhtlica - Creation King')]}]}
 assert.equal(handMatches([own,fake],hand,card)[0].l,fake)
})
test('Własne combo w szukaniu: ziarno szukania dla ręki (także z całą ręką), ziarno drogi do pola, endboard z filtrem pochodzenia',async()=>{
 assert.ok(solver&&own)
 const {handSeeds}=await import('./hand-lines.js')
 const {goalSeed}=await import('./manual.js')
 const {endboards}=await import('./studio-endboard-data.js')
 // ręka = dokładnie ręka własnego combo: dawniej pomijana (tylko linie krótsze od ręki), teraz ziarno i punkt odniesienia
 const seeds=handSeeds(memento,[DARK],[own])
 assert.equal(seeds.seeds.length,1)
 assert.equal(seeds.base.key,own.key)
 assert.equal(seeds.seeds[0].steps.length,own.picks.length)
 // większa ręka: własne combo przeniesione na całą rękę
 const ash=byName('Ash Blossom & Joyous Spring')
 assert.ok(handSeeds(memento,[DARK,ash],[own]).known===1)
 // „Szukaj drogi do pola”: własne combo jako linia-ziarno
 assert.equal(goalSeed(memento,[DARK],own).length,own.picks.length)
 // endboardy: solver i własne combo z tym samym polem = jedna pozycja; filtr „Tylko własne” / „Tylko solver”
 const count=l=>{const f=lineFacts(l,card);return {interactions:f.interactions,towers:f.towers,protection:f.protection}}
 const all=endboards([solver,own],null,count)
 assert.equal(all.length,1)
 assert.deepEqual(all[0].lines,[solver,own])
 assert.equal(all[0].effects.interactions[1],lineFacts(own,card).interactions)
 assert.deepEqual(endboards([solver,own].filter(l=>originMatch(l,'own')),null,count)[0].lines,[own])
 assert.deepEqual(endboards([solver,own].filter(l=>originMatch(l,'solver')),null,count)[0].lines,[solver])
})
test('Self-play: lista własnych combo talii trafia do biblioteki AI (memento-combos.json obok memento.ydk), ocena jak w aplikacji',async()=>{
 const {ownLibrary}=await import('./sim-duel.js')
 const {readCombos,runName}=await import('./selfplay.js')
 const c=readCombos('memento.ydk')
 assert.ok(c&&c.file==='memento-combos.json'&&c.hash.length===12)
 assert.equal(readCombos('toon.ydk'),null)
 const own=ownLibrary(memento,{...c.list,lines:c.list.lines.slice(0,2)})
 assert.equal(own.lines.length,2);assert.deepEqual(own.skipped,[])
 for(const l of own.lines){
  assert.equal(l.source.kind,'import')
  assert.ok(l.score>=10&&l.picks.length>0)
 }
 // katalog przebiegu z własnymi combo ma inną nazwę niż bez nich
 const a={name:'memento',main:memento.main,extra:memento.extra}
 assert.notEqual(runName(a,a,'fast',null,null,null,{a:c.hash,b:c.hash}),runName(a,a,'fast'))
})
test('TCG dla własnych combo: import listy odrzuca linie z kartami zakazanymi lub spoza talii (reszta się importuje), talia niezgodna z TCG nie zapisze combo',async()=>{
 const {tcgDeck}=await import('./manual.js')
 const {tcgIssue}=await import('./cards.js')
 const file=JSON.parse(readFileSync('memento-combos.json','utf8'))
 const good=file.lines[0],CALLED=24224830,MAXX=23434538
 assert.match(tcgIssue(CALLED),/zakazana na liście/)
 assert.equal(tcgIssue(DARK),null)
 const toon=load('toon.ydk'),outside=toon.main.find(id=>!memento.main.includes(id)&&!memento.extra.includes(id)&&!tcgIssue(id))
 const list={...file,lines:[good,{...good,name:'z zakazaną kartą',opening:[...good.opening,CALLED]},{...good,name:'Maxx w kartach',cards:[...good.cards,MAXX]},{...good,name:'karta spoza talii',opening:[outside]}]}
 const r=manualImportList(memento,list).results
 assert.deepEqual(r.map(x=>x.ok),[true,false,false,false])
 assert.deepEqual(r.slice(1).map(x=>x.code),['tcg','tcg','deck'])
 assert.match(r[1].reason,/^karta niezgodna z TCG • Called by the Grave \(zakazana na liście /)
 assert.match(r[2].reason,/Maxx "C"/)
 // talia z 4 kopiami karty: brak zapisu i importu z czytelnym komunikatem
 const bad={...memento,main:[...memento.main,DARK]}
 assert.throws(()=>tcgDeck(bad),e=>e.code==='tcg'&&/kontroli TCG/.test(e.message)&&/Mementotlan Dark Blade/.test(e.message))
 assert.throws(()=>manualLine(bad,[DARK],own.picks),/kontroli TCG/)
 assert.throws(()=>manualImportList(bad,list),/kontroli TCG/)
 assert.doesNotThrow(()=>tcgDeck(memento))
})

test('Interakcje w ręce nie podnoszą oceny ani miejsca linii',()=>{
 const ash=byName('Ash Blossom & Joyous Spring')
 const empty={monsters:[],spells:[],hand:[ash],grave:[],banished:[],facedown:[]}
 const frame={...empty,hand:[],monsters:[8915275]}
 const inHand={opening:[ash,DARK],picks:[{}],frames:[empty]}
 const onField={opening:[DARK],picks:[{}],frames:[frame]}
 const a=lineFacts(inHand,card),b=lineFacts(onField,card)
 assert.equal(a.interactions,0)
 assert.equal(a.handInteractions,1)
 assert.equal(b.interactions,1)
 const grave={opening:[ash],picks:[{}],frames:[{...empty,hand:[],grave:[1769875,72921536]}]}
 assert.equal(lineFacts(grave,card).interactions,0)
 assert.equal(handMatches([inHand,onField],[ash,DARK],card)[0].l,onField)
})

test('Odtworzona linia ma statystyki końcowego pola poza etapami',async()=>{
 const {annotate}=await import('./studio-engine.js')
 const {fingerprint}=await import('./discovery.js')
 const raw=discover(memento,[DARK],{budget:1,method:'deep'}).lines[0]
 const line=lesson(memento,[DARK],raw)
 assert.ok(Array.isArray(line.endStats.m))
 assert.ok(line.endStats.m.some(st=>Array.isArray(st?.atk)))
 assert.deepEqual(annotate(memento,line).endStats,line.endStats)
 assert.equal(fingerprint(raw),fingerprint({...raw,endStats:line.endStats}))
})
