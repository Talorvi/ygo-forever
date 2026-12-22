import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {parse,openings} from './cards.js'
import {search,replay} from './search.js'
import {usesDraw} from './hand-data.js'
const raw=readFileSync('demo.ydk','utf8').replaceAll('\r\n','\n')
const deck=parse(raw),rabbit=85138716,dai=911883,target=84013237
test('Otwarcia bez permutacji i duplikatów',()=>{
  assert.deepEqual(openings([1,1,2]),[[1],[2],[1,1],[1,2]])
  assert.equal(openings(deck.main).length,118)
})
test('Import sprawdza limit kopii, rozmiar, listę TCG i strefy',()=>{
  assert.throws(()=>parse(raw+'85138717\n'),/Limit/)
  assert.throws(()=>parse(raw.replace('91152256\n','')),/rozmiar/)
  assert.throws(()=>parse(raw.replace('84013237','21044178')),/Limit/)
  assert.throws(()=>parse(raw.replace('98978921','91152256')),/strefa/)
})
test('Rescue Rabbit osiąga cel, replay odrzuca błędne pole',()=>{
  const r=search(deck,[rabbit],{budget:1,target})
  assert.deepEqual(r.issues,[])
  const line=r.lines[0]
  assert.deepEqual(line.board.monsters,[target])
  assert.ok(replay(deck,[rabbit],line))
  assert.equal(replay(deck,[rabbit],{...line,board:{}}),false)
})
test('Unexpected Dai z potworem i osobno',()=>{
  for(const hand of [[dai],[4148264],[dai,4148264]]){
    const r=search(deck,hand,{budget:3,target})
    assert.deepEqual(r.issues,[])
    assert.equal(r.lines.length>0,hand.length===2)
  }
})
test('Bez celu wyniki obejmują Link Spider',()=>{
  const r=search(deck,[4148264],{budget:1})
  assert.ok(r.lines.some(l=>l.board.monsters.includes(98978921)))
})
const toon=parse(readFileSync('toon.ydk','utf8'))
test('Lista RDYCS ma 46/15/15 kart i 337 otwarć',()=>{
  assert.deepEqual(Object.values(toon).map(x=>x.length),[46,15,15])
  assert.equal(openings(toon.main).length,337)
})
test('Fraktall przechodzi przez Arms Mouser do ustawionego Toon Terror',()=>{
  const r=search(toon,[87209160],{profile:'toon',depth:128,budget:1})
  assert.deepEqual(r.issues,[])
  const l=r.lines[0]
  assert.deepEqual(l.board.facedown,[53094821])
  assert.ok(l.board.monsters.includes(33781156))
  const frames=[]
  assert.ok(replay(toon,r.opening,l,frames))
  assert.deepEqual(frames.at(-1).board,l.board)
})
test('Fraktall może wybrać trzy wykluczenia i wejść w Shuraiga',()=>{
  const line=search(toon,[87209160],{profile:'link',depth:128,budget:1}).lines[0]
  assert.deepEqual(line.board.monsters,[99726621])
  assert.equal(line.board.banished.length,3)
})
test('Test wyboru nazwy oraz poświęcenia potwora',()=>{
  for(const hand of [[34314989,7293697],[45536531,8915275]]){
    const r=search(toon,hand,{profile:'link',depth:128,budget:5})
    assert.deepEqual(r.issues,[])
  }
})
test('Tenki i Kitt otwierają alternatywną linię do Shuraiga',()=>{
  const r=search(toon,[56196385,57103969],{profile:'link',depth:128,budget:32})
  assert.ok(r.lines[0].board.monsters.includes(99726621))
})
import {discover,fingerprint} from './discovery.js'
import {sample} from './trials.js'
test('Tryb uniwersalny potwierdza drogę od Nervalla do Shuraiga',()=>{
  const opening=[14816857]
  const r=discover(toon,opening,{budget:12,width:4})
  const line=r.lines.find(l=>l.board.monsters.includes(99726621))
  assert.ok(line)
  assert.ok(r.hashes.includes(fingerprint(line)))
  assert.ok(replay(toon,opening,line))
  assert.equal(sample(toon,opening,line,'link',3).hits,3)
})
test('Ograniczenie budżetu i deduplikacja widocznego pola',()=>{
  const r=discover(deck,[rabbit],{budget:4,width:2})
  assert.ok(r.runs>0&&r.runs<=4)
  assert.equal(new Set(r.lines.map(l=>JSON.stringify(l.board))).size,r.lines.length)
  assert.ok(r.lines.every(l=>replay(deck,[rabbit],l)))
})
import {probe,RAIGEKI,DUSTER} from './probe-field.js'
import {identify} from './match.js'
import {trial} from './trials.js'
test('Toon Terror zatrzymuje oba zaklęcia w niezależnych próbach',()=>{
  const opening=[45536531]
  const line=search(toon,opening,{profile:'toon',depth:128,budget:1}).lines[0]
  for(const spell of [RAIGEKI,DUSTER]){
    const defended=probe(toon,opening,line,spell)
    assert.equal(defended.negated,true)
    assert.equal(defended.reply,53094821)
    const control=probe(toon,opening,line,spell,false)
    assert.equal(control.negated,false)
    assert.equal(control.after[spell===RAIGEKI?'monsters':'spells'].length,0)
  }
})
test('Almiraj chroni Shuraiga przed Raigeki bez negacji',()=>{
  const opening=[14816857]
  const line=discover(toon,opening,{budget:12,width:4}).lines.find(l=>l.board.monsters.includes(99726621))
  const result=probe(toon,opening,line,RAIGEKI)
  assert.equal(result.negated,false)
  assert.equal(result.extraDelta,3)
  assert.deepEqual(result.after.monsters,[99726621])
  assert.deepEqual(probe(toon,opening,line,RAIGEKI,false).after.monsters,[])
  assert.equal(probe(toon,opening,line,DUSTER).status,'unavailable')
})
test('Przy drugiej kopii wybierany jest efekt z pola',()=>{
  const opening=[45536531]
  const line=search(toon,opening,{profile:'toon',depth:128,budget:1}).lines[0]
  const annotated=identify(toon,opening,line)
  let duplicate=false
  for(let n=1;n<=10;n++){
    trial(toon,opening,annotated,'toon',n,true,undefined,(_,hand)=>{
      if(hand.includes(7293697))duplicate=true
    })
  }
  assert.ok(duplicate)
})
import {prepare,windows,testWindow,inspect} from './interruptions.js'
const baseline=JSON.parse(readFileSync('consistency.json','utf8'))
function starter(profile,id){
  return prepare(toon,baseline.find(r=>r.profile===profile&&r.opening[0]===id))
}
test('Ash na Rabbit i na Evil Box prowadzi do różnych wyników',()=>{
  const ctx=starter('toon',45536531)
  const {tests,windows:n}=inspect(ctx,14558127,6)
  assert.equal(n,3)
  assert.equal(tests[0].outcome,'miss')
  assert.equal(tests.at(-1).outcome,'adapted')
  assert.ok(tests.at(-1).board.facedown.includes(53094821))
})
test('Brak legalnego Nibiru przy krótkiej linii, legalne po przywołaniu Shuraiga',()=>{
  assert.equal(windows(starter('toon',45536531),27204311).spots.length,0)
  const p=inspect(starter('link',14816857),27204311,3)
  assert.equal(p.tests.length,1)
  assert.equal(p.tests[0].outcome,'miss')
  assert.ok(p.tests[0].board.monsters.includes(27204312))
})
test('D.D. Crow wybiera różne karty w tym samym oknie',()=>{
  const ctx=starter('link',14816857)
  const {spots,path}=windows(ctx,24508238)
  const spot=spots.find(s=>s.chain.at(-1)===56196385)
  const tests=testWindow(ctx,24508238,path,spot,2)
  assert.ok(tests.length>=2)
  assert.equal(tests.length,new Set(tests.map(t=>t.target.slot)).size)
})
test('Fuwalos liczy dobrania w badanym odcinku',()=>{
  const ctx=starter('link',14816857)
  const {spots,path}=windows(ctx,42141493)
  assert.equal(testWindow(ctx,42141493,path,spots[0],1)[0].draws,3)
  assert.equal(testWindow(ctx,42141493,path,spots.at(-1),1)[0].draws,0)
})

import {fieldKeys,covers,comparePair,hints,deckLabels} from './studio-analysis.js'
test('Biblioteka talii: ta sama nazwa z importu i z wyniku kolejki nie dubluje się w wyborze talii',()=>{
 const labels=deckLabels([{id:'toon',title:'Toon',lines:[1]},{id:'mx1',title:'ars-magna',lines:[]},
  {id:'desktop-a',title:'ars-magna',lines:[1,2],scope:'solo',deep:true,budget:2},{id:'desktop-b',title:'ars-magna',lines:[1],scope:'all',end:true,deep:true,budget:6}])
 assert.deepEqual([...labels.values()],['Toon','ars-magna · bez linii','ars-magna · kolejka · solo · 1.3 · budżet 2','ars-magna · kolejka · solo i pary · do końca tury · budżet 6'])
 assert.equal(new Set(labels.values()).size,4)
})
import {lesson} from './studio-engine.js'
import {probe as probeLine} from './studio-probe.js'
test('Porównanie uwzględnia kopie, strefy i zakrycie',()=>{
 const f=fieldKeys({monsters:[1,1],spells:[2],facedown:[2]})
 assert.ok(covers(f,['m1+','m1+','s2-']))
 assert.ok(!covers(f,['m1+','m1+','m1+']))
 assert.ok(!covers(f,['s2+']))
 assert.ok(!covers(f,['s1+']))
})
test('Para wykraczająca poza sumę, suma i pole z solo',()=>{
 const refs=new Map([[1,{fields:[['m3+']],issues:[]}],[2,{fields:[['m4+']],issues:[]}]])
 const classify=(monsters,hand=[],opening=[1,2])=>comparePair({opening,frames:[{monsters,hand,spells:[],facedown:[]}]},refs)?.kind
 assert.equal(classify([3]),'solo')
 assert.equal(classify([3,4]),'combined')
 assert.equal(classify([3,3],[],[1,1]),'combined')
 assert.equal(classify([3,5]),'candidate')
 assert.equal(classify([3,5],[1]),'hand')
 assert.equal(classify([]),undefined)
 assert.equal(classify([3,5],[],[1,8]),undefined)
 refs.get(2).issues.push('test')
 assert.equal(classify([3,5]),'partial')
})
test('Wskazówki efektów rozpoznają słowa kluczowe',()=>{
 assert.deepEqual(hints({text:'(Quick Effect): negate the activation, and if you do, destroy it.'}),['negacja','usuwanie','efekt szybki'])
 assert.deepEqual(hints({text:'A normal monster.'}),[])
})
test('Test handtrapu dla importowanej talii odrzuca zły zapis i sprawdza kilka dróg',()=>{
 const opening=[rabbit,dai]
 const raw=discover(deck,opening,{budget:2}).lines.find(l=>l.board.monsters.includes(target))
 const l=lesson(deck,opening,raw)
 assert.throws(()=>probeLine(deck,{...l,picks:[999]},10045474),/decyzji/)
 const result=probeLine(deck,l,10045474)
 assert.equal(result.rows.length,3)
 for(const row of result.rows){
   assert.deepEqual(row.issues,[])
   assert.ok(row.tests.length)
   assert.ok(row.tests.some(t=>t.outcome==='miss'))
   assert.ok(row.tests.some(t=>t.outcome!=='miss'))
   if(row.line)assert.deepEqual(fieldKeys(row.line.frames.at(-1)),fieldKeys(raw.board))
 }
})

import {followup} from './followup.js'
import {summarize,rankRoutes} from './studio-probe.js'
test('Pamięć rozpoznaje prefiksy, a odłożona gałąź wraca do kolejki',()=>{
 const opening=[rabbit,dai]
 const args={budget:8,width:2}
 const a=discover(deck,opening,args)
 const b=discover(deck,opening,args)
 assert.ok(a.stats.prefixHits>0&&a.stats.resumed>0&&a.stats.revisits>0)
 assert.deepEqual(a,b)
 assert.ok(a.runs<=args.budget)
 assert.ok(a.lines.every(l=>replay(deck,opening,l)))
 const old=discover(deck,opening,{...args,optimize:false})
 assert.equal(old.stats.prefixHits,0)
 assert.deepEqual(a.issues,[])
})
test('Po pasie przeciwnika zasoby i aktywacje pochodzą z trzeciej tury',()=>{
 const opening=[rabbit,dai]
 const line=lesson(deck,opening,discover(deck,opening,{budget:2}).lines.find(l=>l.board.monsters.includes(target)))
 const n=followup(deck,line)
 assert.deepEqual(n.draws,[69247929])
 assert.deepEqual(n.actions.effects,[98978921])
 assert.equal(n.options,2)
 assert.ok(followup(deck,{...line,picks:[999]}).issue)
})
test('Ranking odróżnia brak okna, niepełny test, sukces i przerwanie',()=>{
 const base={issues:[],windows:0,tests:[]}
 assert.equal(summarize(base).status,'closed')
 assert.equal(summarize({...base,issues:['Błąd']}).status,'unknown')
 assert.equal(summarize({...base,windows:1}).status,'unknown')
 const tests=[{number:1,outcome:'adapted',draws:2}]
 assert.equal(summarize({...base,windows:1,tests}).status,'held')
 tests.push({number:1,outcome:'miss',draws:1})
 const x=summarize({...base,windows:1,tests})
 assert.equal(x.status,'blocked')
 assert.equal(x.draws,2)
})
test('Ranking sprawdza te same handtrapy dla wszystkich wariantów',()=>{
 const opening=[rabbit,dai]
 const line=lesson(deck,opening,discover(deck,opening,{budget:2}).lines.find(l=>l.board.monsters.includes(target)))
 const r=rankRoutes(deck,line,3)
 assert.equal(r.rows.length,3)
 assert.equal(r.reports.length,3)
 for(const row of r.rows){
   assert.deepEqual(row.results.map(t=>t.trap),[14558127,10045474,97268402])
   assert.equal(row.safe,0)
   assert.equal(row.unknown,0)
   assert.equal(row.next.options,2)
 }
})

import {deal,alignDecks,handTest,reached} from './hands09.js'
import {tallyHands,pairedHands,cardSignals,guideRows,handCsv} from './studio-lab-data.js'
test('Losowanie pięciu fizycznych kopii bez zwracania jest powtarzalne',()=>{
 const [a,b]=alignDecks(deck,{...deck,main:deck.main.slice().reverse()})
 assert.deepEqual(a,b)
 for(let i=0;i<100;i++){
   const x=deal(a,2026,i)
   assert.deepEqual(x,deal(b,2026,i))
   assert.deepEqual(x.hand,x.deck.main.slice(0,5))
   assert.deepEqual(x.deck.main.slice().sort(),deck.main.slice().sort())
 }
 assert.notDeepEqual(deal(a,0,1).deck.main,deal(a,1,1).deck.main)
 assert.throws(()=>deal(a,-1,0))
})
test('Porównanie proporcji zachowuje jedną zmienioną pozycję i obsługuje różne rozmiary',()=>{
 const variant=parse(readFileSync('variant09.ydk','utf8'))
 const [a,b]=alignDecks(toon,variant)
 assert.equal(a.main.filter((v,i)=>v!==b.main[i]).length,1)
 for(let n=0;n<40;n++){
   const x=deal(a,5,n),y=deal(b,5,n)
   assert.equal(x.deck.main.filter((v,i)=>v!==y.deck.main[i]).length,1)
 }
 assert.equal(alignDecks(toon,deck)[1].main.length,40)
})
test('Cele uwzględniają odkrycie, strefy, kopie i przynależność do Extra Decku',()=>{
 const b={monsters:[1,1],spells:[2],facedown:[2]}
 assert.equal(reached(b,{type:'card',id:2}),false)
 assert.ok(reached(b,{type:'card',id:2,set:true}))
 assert.ok(reached(b,{type:'extra',extra:[1]}))
 assert.ok(!reached(b,{type:'extra',extra:[2]}))
 assert.ok(reached(b,{type:'field',keys:['m1+','m1+','s2-']}))
 assert.ok(!reached(b,{type:'field',keys:['m1+','m1+','m1+']}))
})
test('Wyniki A/B, przedział Wilsona i próby nierozstrzygnięte',()=>{
 const rows=[true,false,true,false].map((hit,index)=>({hit,index,issues:index===3?['limit']:[]}))
 const s=tallyHands(rows)
 assert.equal(s.p,0.5)
 assert.equal(s.unknown,1)
 assert.equal(s.miss,1)
 assert.ok(s.lo<0.16&&s.hi>0.84)
 const p=pairedHands(rows,rows.map(r=>({...r,hit:r.index<2})))
 assert.deepEqual(p,{both:1,onlyA:1,onlyB:1,neither:1,delta:0,half:null})
 assert.throws(()=>pairedHands(rows,rows.slice(1)))
})
test('Sygnały kart wymagają odpowiedniej liczby obserwacji',()=>{
 const rows=Array.from({length:50},(_,i)=>({issues:[],hand:i<15?[1,1]:i<30?[1]:[2],hit:i>=15,fromDeck:[1]}))
 const [flag]=cardSignals([1,1,2],rows)
 assert.deepEqual(flag.flags,['Możliwy garnet','Sprawdź kopie'])
 assert.equal(flag.fetched,35)
 assert.equal(flag.multiple,15)
 assert.ok(cardSignals([1],rows.slice(0,12))[0].flags.includes('Mała próba'))
})
test('Przykład 0.9 można powtórzyć w silniku i wyeksportować',()=>{
 const study=JSON.parse(readFileSync('sample09.json'))
 const [a,b]=alignDecks(toon,parse(study.other))
 const seed=JSON.parse(readFileSync('studio-seed.json'))
 for(const [i,d] of [a,b].entries())assert.deepEqual(handTest(d,study.config,0),study.rows[i][0])
 assert.deepEqual(study.rows.map(rs=>tallyHands(rs).hits),[277,275])
 assert.equal(handCsv({...study,cards:seed.cards}).split('\r\n').length,602)
 const guide=guideRows(seed).flatMap(section=>section.lines)
 assert.equal(guide.length,10)
 assert.equal(new Set(guide.map(l=>l.opening.join())).size,10)
})

import {pressure,retained} from './pressure.js'
import {fieldTrial} from './pressure-field.js'
import {trialTable,trialHeader} from './studio-pressure-data.js'
const trials=JSON.parse(readFileSync('studio-seed.json'))
const fraktallTrial=trials.lines[1]
test('Obrona zachowuje liczbę kopii, strefę oraz pozycję odkrytą lub zakrytą',()=>{
 const field={monsters:[7,7,9],spells:[12],facedown:[7,12]}
 assert.equal(retained(['m7+','m7+','m7-','m12-','s12+'],field),2)
 assert.equal(retained(['s12-','m7-','m7+','m9+'],field),4)
})
test('Dwie pułapki z ręki w jednej symulacji i obie kolejności okien',()=>{
 const report=pressure(trials.deck,fraktallTrial,[94145021,24508238])
 assert.deepEqual(report.groups.map(g=>g.windows),[2,16])
 const [first,second]=report.groups[0].rows.map(r=>r.result)
 assert.equal(first.kept,3)
 assert.equal(second.kept,5)
 assert.equal(second.hit,true)
 assert.deepEqual(second.played.map(p=>p.id),[94145021,24508238])
 assert.ok(second.played[1].chain>second.played[0].chain)
 assert.equal(second.frames.at(-1).offset,second.log.length)
 assert.ok(report.groups.every(g=>g.rows.every(r=>!r.issues.length)))
 assert.equal(report.groups[1].rows.at(-1).result.played.length,1)
 assert.throws(()=>pressure(trials.deck,fraktallTrial,[94145021,94145021]),/różne/)
 assert.throws(()=>pressure(trials.deck,fraktallTrial,[94145021,24508238],{second:4}),/zakres/)
})
test('Wspólny łańcuch i późniejsza reakcja wymagają osobnego sprawdzenia legalności',()=>{
 const attempt=policy=>pressure(trials.deck,fraktallTrial,[97268402,10045474],{cap:1,budget:2,...policy}).groups[0].rows[0].result.played
 assert.equal(attempt({}).length,1)
 const together=attempt({sameChain:true})
 assert.equal(together.length,2)
 assert.equal(together[0].chain,together[1].chain)
 assert.equal(attempt({sameChain:true,second:2}).length,1)
})
test('Wydany Toon Terror nie broni przed drugim zaklęciem',()=>{
 const defense=fieldTrial(trials.deck,fraktallTrial)
 assert.deepEqual(defense.map(g=>g.best.independent),[1,1])
 for(const g of defense){
   assert.equal(g.best.spent,1)
   assert.ok(g.best.events[0].negated)
   assert.ok(!g.best.events[1].offered.includes(53094821))
   assert.ok(g.best.kept>g.control.kept)
 }
 const report={groups:[{order:[94145021,24508238],windows:0,rows:[]}],policy:{}}
 assert.ok(trialTable(fraktallTrial,{report,defense},String).every(r=>r.length===trialHeader().length))
})
test('Almiraj i Toon Terror chronią pole w dwóch kolejnych łańcuchach',()=>{
 const route=trials.lines.find(l=>l.key==='ce912409082518cb8b4414816857-91500017')
 const both=fieldTrial(trials.deck,route)
 assert.deepEqual(both.map(g=>g.best.independent),[2,2])
 assert.deepEqual(both[0].best.events.map(e=>e.reply),[60303245,53094821])
 assert.equal(both[0].best.events[0].saved,1)
 assert.ok(both.every(g=>g.best.events.every(e=>e.confirmed&&e.protected)))
})

import {OcgMessageType as M} from 'ocgcore-wasm'
import {name} from './cards.js'
import {probe as fraktallProbe,drive as fraktallDrive,pattern as fraktallPattern,GUIDED} from './fraktall-path.js'
test('Oszczędny wybór liczby zachowuje Fraktalla w GY aż do przywołania Mousera',()=>{
 const deck=parse(readFileSync('fraktall-5JLmaw.ydk','utf8')),opening=[87209160]
 const {lines,issues}=discover(deck,opening,{budget:12,width:4,depth:128})
 assert.deepEqual(issues,[])
 const {matched,guided}=fraktallProbe(deck,opening,lines)
 assert.equal(guided,GUIDED)
 // Decisions 32–37: the only legal trigger order (CL1 Kitt, CL2 Mouser) and Mouser's two cards.
 assert.ok(matched>=37,`zgodność ${matched}`)
 assert.ok(lines.some(l=>l.board.monsters.includes(33781156)&&l.board.grave.includes(87209160)&&
  l.board.banished.includes(14816857)&&replay(deck,opening,l)))
})

test('Triggery po Link Summonie Mousera: silnik TCG dopuszcza tylko CL1 Kitt, CL2 Mouser, a wzorzec Fraktalla przechodzi w całości',()=>{
 const deck=parse(readFileSync('fraktall-5JLmaw.ydk','utf8')),opening=[87209160]
 const KITT=56196385,MOUSER=33781156,SHURAIG=99726621,BUCEPHALUS=10019086,SPRINGANS=19304410
 const join=id=>'Dołącz do łańcucha · '+name(id)
 // Kitt reached the GY before the summon succeeded, so it is asked first and Mouser may only follow it.
 const yes=fraktallDrive(deck,opening,['· Tak']).next
 assert.equal(yes.type,M.SELECT_CHAIN)
 assert.deepEqual(yes.labels,[join(MOUSER),'Pas'])
 const no=fraktallDrive(deck,opening,['· Nie']).next
 assert.deepEqual([no.type,no.code],[M.SELECT_EFFECTYN,MOUSER])
 // Declining Kitt forfeits it: with Mouser as CL1 the player is offered nothing else.
 const alone=fraktallDrive(deck,opening,['· Nie','· Tak','0'])
 assert.deepEqual(alone.chain,[[1,MOUSER]])
 assert.deepEqual(alone.next.labels,['Pas'])
 const without=fraktallDrive(deck,opening,['· Nie','· Tak','0','0','Shuraig','Bucephalus II']).next.board
 assert.ok(!without.grave.includes(SPRINGANS)&&without.grave.includes(SHURAIG)&&without.grave.includes(BUCEPHALUS))
 // Both effects: Mouser resolves first, so its two cards must be ordered before Springans Kitt in the next chain.
 const both=fraktallDrive(deck,opening,fraktallPattern.slice(0,7)).next
 assert.ok([SPRINGANS,SHURAIG,BUCEPHALUS].every(id=>both.board.grave.includes(id)))
 assert.deepEqual(both.labels,[join(BUCEPHALUS),join(SHURAIG),'Pas'])
 assert.deepEqual(fraktallDrive(deck,opening,fraktallPattern.slice(0,9)).next.labels,[join(SPRINGANS),'Pas'])
 const {steps,chain,next}=fraktallDrive(deck,opening)
 assert.deepEqual(chain.slice(0,5),[[1,KITT],[2,MOUSER],[1,SHURAIG],[2,BUCEPHALUS],[3,SPRINGANS]])
 assert.equal(next.type,M.SELECT_IDLECMD)
 assert.equal(steps.length,GUIDED+fraktallPattern.length)
 assert.deepEqual(next.board.monsters.toSorted(),[45536531,45536531,65711558,8915275,26847978].toSorted())
 assert.deepEqual(next.board.spells.toSorted(),[34298391,53094821,7293697].toSorted())
 assert.deepEqual(next.board.facedown,[53094821])
 // Every step is an ordinary solver decision: the application's own replay accepts the whole line.
 assert.ok(replay(deck,opening,{steps,board:next.board}))
})

import {boardEffects} from './board-effects.js'
import {card as cardData} from './cards.js'
test('Metoda 1.3 dochodzi na Fraktallu do pola z co najmniej dwiema interakcjami, a 0.8 zostaje bez zmian',()=>{
 const deck=parse(readFileSync('fraktall-5JLmaw.ydk','utf8')),opening=[87209160]
 const count=l=>boardEffects(l.board,cardData).interactions.length
 const old=discover(deck,opening,{budget:12,width:4})
 assert.equal(old.runs,12)
 assert.ok(old.lines.every(l=>l.steps.length<=128&&count(l)<2))
 const deep=discover(deck,opening,{budget:2,method:'deep'})
 assert.deepEqual(deep.issues,[])
 assert.equal(deep.runs,16)
 const best=deep.lines.toSorted((a,b)=>b.value-a.value)[0]
 assert.ok(count(best)>=2,`interakcje ${count(best)}`)
 assert.ok(deep.lines.every((l,i)=>i===0||Number(usesDraw(deep.lines[i-1].draws,deep.lines[i-1].board))<Number(usesDraw(l.draws,l.board))||usesDraw(deep.lines[i-1].draws,deep.lines[i-1].board)===usesDraw(l.draws,l.board)&&l.value<=deep.lines[i-1].value))
 assert.ok(deep.lines.slice(0,5).every(l=>replay(deck,opening,l)))
 assert.deepEqual(discover(deck,opening,{budget:2,method:'deep'}).hashes,deep.hashes)
})
test('Metoda 1.3 nie gubi pól metody 0.8 na talii demo',()=>{
 const demo=parse(readFileSync('demo.ydk','utf8')),opening=[85138716]
 const old=discover(demo,opening,{budget:6,width:4}),deep=discover(demo,opening,{budget:6,method:'deep'})
 assert.deepEqual(deep.issues,[])
 const top=Math.max(...old.lines.map(l=>l.score))
 assert.ok(deep.lines.some(l=>l.score>=top))
 assert.ok(deep.lines.every(l=>replay(demo,opening,l)))
})

import {optionKey,repeatsOrder,distinct,position} from './deep-options.js'
import {forks as fraktallForks} from './fraktall-path.js'
test('Metoda 1.3 skleja opcje, które są jednym wyborem, i rozróżnia inny efekt oraz inne miejsce karty',()=>{
 const one=index=>({label:'x',response:{indicies:[index]}}),two=(a,b)=>({label:'x',response:{indicies:[a,b]}})
 const pick={type:M.SELECT_CARD,selects:[{code:1,location:16,sequence:0},{code:2,location:16,sequence:1},{code:1,location:16,sequence:2},{code:1,location:1,sequence:0}]}
 assert.equal(optionKey(pick,one(0)),optionKey(pick,one(2)))
 assert.notEqual(optionKey(pick,one(0)),optionKey(pick,one(3)))
 assert.notEqual(optionKey(pick,one(0)),optionKey(pick,one(1)))
 // Ten sam zestaw kart z innych kopii to jeden wybór.
 assert.equal(optionKey(pick,two(0,1)),optionKey(pick,two(1,2)))
 assert.deepEqual(distinct(pick,[0,1,2,3].map(one)).map(c=>c.response.indicies[0]),[0,1,3])
 const idle={type:M.SELECT_IDLECMD,summons:[],special_summons:[{code:7,location:64,sequence:0},{code:7,location:64,sequence:3}],spell_sets:[],
  activates:[{code:5,location:4,sequence:0,description:80n},{code:5,location:4,sequence:0,description:81n},{code:5,location:4,sequence:2,description:80n},{code:5,location:2,sequence:0,description:80n}]}
 const act=(action,index)=>({label:'x',response:{action,index}})
 assert.deepEqual(distinct(idle,[act(5,0),act(5,1),act(5,2),act(5,3),act(1,0),act(1,1)]).map(c=>c.response.action+':'+c.response.index),['5:0','5:1','5:3','1:0'])
 const chain={type:M.SELECT_CHAIN,selects:[{code:5,location:16,description:1n},{code:6,location:16,description:1n}]}
 assert.notEqual(optionKey(chain,{label:'x',response:{index:0}}),optionKey(chain,{label:'x',response:{index:1}}))
 assert.equal(optionKey(chain,{label:'Pas',response:{index:null}}),'pass')
 const yes={type:M.SELECT_EFFECTYN,code:5}
 assert.notEqual(optionKey(yes,{label:'x',response:{yes:true}}),optionKey(yes,{label:'x',response:{yes:false}}))
 const number={type:M.ANNOUNCE_NUMBER,options:[4n,3n,2n]}
 assert.deepEqual([0,1,2].map(value=>optionKey(number,{label:'x',response:{value}})),['n4','n3','n2'])
})
test('Metoda 1.3: wybór po jednej karcie liczy każdy zestaw raz, a pozycja nie zależy od kolejności ani kolumny',()=>{
 const click=index=>({label:'x',response:{index}})
 const first={type:M.SELECT_UNSELECT_CARD,can_finish:false,select_cards:[{code:20,location:4},{code:10,location:4}],unselect_cards:[]}
 assert.deepEqual([0,1].map(i=>repeatsOrder(first,click(i))),[false,false])
 // Po wybraniu 20 karta 10 powtarzałaby zestaw {10, 20} w odwrotnej kolejności; po 10 karta 20 jest nowym wyborem.
 const after=picked=>({...first,select_cards:first.select_cards.filter(c=>c.code!==picked),unselect_cards:[{code:picked,location:4}]})
 assert.equal(repeatsOrder(after(20),click(0)),true)
 assert.equal(repeatsOrder(after(10),click(0)),false)
 assert.equal(repeatsOrder({...after(20),can_finish:true},click(null)),false)
 const board={monsters:[1,2],spells:[3],hand:[4,5],grave:[6,7],banished:[],facedown:[]}
 const layout={m:[[1,1],null,[2,4]],s:[[3,1]],x:[9,8],d:30}
 const same=position({...board,monsters:[2,1],hand:[5,4],grave:[7,6]},{m:[[2,4],[1,1],null],s:[null,[3,1]],x:[8,9],d:30},['b','a'],['2:0','1:0'])
 assert.equal(position(board,layout,['a','b'],['1:0','2:0']),same)
 assert.notEqual(position(board,layout,['a','b'],['1:0']),same)
 assert.notEqual(position(board,{...layout,m:[[1,1],null,[2,1]]},['a','b'],['1:0','2:0']),same)
 assert.notEqual(position({...board,grave:[6]},layout,['a','b'],['1:0','2:0']),same)
 assert.notEqual(position(board,{...layout,d:29},['a','b'],['1:0','2:0']),same)
})
test('Metoda 1.3 na Fraktallu: budżet 24 daje trzy interakcje, a wzorzec ma 69 rzeczywistych rozwidleń',()=>{
 const deck=parse(readFileSync('fraktall-5JLmaw.ydk','utf8')),opening=[87209160]
 assert.deepEqual(fraktallForks(deck,opening),{decisions:174,offered:73,forks:69,options:219,merged:24})
 const deep=discover(deck,opening,{budget:24,method:'deep'})
 assert.deepEqual(deep.issues,[])
 assert.equal(deep.runs,192)
 const best=deep.lines.toSorted((a,b)=>b.value-a.value)[0]
 assert.ok(boardEffects(best.board,cardData).interactions.length>=3)
 assert.ok(best.value>=10.5,`wartość ${best.value}`)
 assert.ok(deep.stats.revisits>0&&deep.stats.merged>0)
 assert.ok(deep.lines.slice(0,8).every(l=>replay(deck,opening,l)))
 assert.ok(fraktallProbe(deck,opening,deep.lines).matched>=38)
})

test('Talie z dodatku BETB importują się z baz wydanych dodatków i listy wydań TCG',async()=>{
  const {card}=await import('./cards.js')
  const ars=parse(readFileSync('ars-magna.ydk','utf8')),hero=parse(readFileSync('destiny-hero.ydk','utf8'))
  assert.deepEqual([ars.main.length,ars.extra.length,ars.side.length],[60,15,15])
  assert.deepEqual([hero.main.length,hero.extra.length,hero.side.length],[41,15,15])
  // release-betb.cdb, flaga OCG w Project Ignis, wydanie TCG 2026-10-08
  assert.equal(card(62542673).name,'Destiny HERO - Doom Overlord')
  assert.ok(card(62542673).ot&2)
  // karta tylko TCG: oficjalny kod wskazuje wiersz i skrypt zapowiedzi
  const saw=card(51307986)
  assert.equal(saw.name,'Skyborne Blue Cularsaw')
  assert.equal(saw.script,101402087)
  assert.equal(saw.ot&0x102,2)
  // silnik wczytuje skrypty wszystkich kart obu talii, także skrypt spod kodu zapowiedzi
  for(const [d,hand] of [[ars,[90875418]],[hero,[62542673]]]){
    const r=search(d,hand,{budget:1})
    assert.deepEqual(r.issues,[])
  }
})
test('Błąd importu wymienia wszystkie karty z nazwą i kodem',()=>{
  const bad=raw.replace('84013237','101403081').replace('98978921','999999999')+'85138717\n'
  assert.throws(()=>parse(bad),e=>{
    assert.match(e.message,/Brak karty w bazie kart: kod 999999999/)
    assert.match(e.message,/Poza pulą TCG \(zapowiedź, jeszcze niewydana\): Nahar-Dex, Driver of the Seven Swords \(101403081\)/)
    assert.match(e.message,/Limit kopii: .+ \(8513871[67]\)/)
    return true
  })
  // kod zapowiedzi karty już wydanej nie wchodzi do puli; wchodzi jej oficjalny kod
  assert.throws(()=>parse(raw.replace('84013237','101402087')),/zapowiedź/)
  assert.throws(()=>parse(raw.replace('84013237','x1')),/nieczytelny wiersz/)
})
import {OcgResponseType as R} from 'ocgcore-wasm'
import {run as runDuel} from './engine.js'
import {choices as decide,sumLegal,cutIssue,SUM_OPTIONS} from './decisions.js'
const sumCard=(code,amount,location=2)=>({code,controller:0,location,sequence:0,position:10,amount})
const sumMsg=o=>({type:M.SELECT_SUM,player:0,select_max:0,amount:8,min:1,max:9,selects_must:[],selects:[],...o})
test('SELECT_SUM: legalne zestawy w trybie dokładnym i „co najmniej”, karty obowiązkowe, dwie wartości, sklejone kopie',()=>{
  const picks=m=>decide(m,deck).map(c=>c.response.indicies)
  // dokładnie 8 z poziomów 3, 4, 4 (dwie kopie tej samej karty), 5: druga kopia nie tworzy osobnej opcji
  const exact=sumMsg({selects:[sumCard(1,3),sumCard(2,4),sumCard(2,4),sumCard(3,5)]})
  assert.deepEqual(picks(exact),[[0,3],[1,2]])
  assert.deepEqual(picks({...exact,max:1}),[])
  assert.deepEqual(picks({...exact,min:3}),[])
  // ta sama karta z innej strefy to inny zestaw
  assert.deepEqual(picks(sumMsg({selects:[sumCard(1,3),sumCard(3,5),sumCard(3,5,16)]})),[[0,1],[0,2]])
  // karta obowiązkowa wlicza się do sumy, ale nie do odpowiedzi
  assert.deepEqual(picks({...exact,selects_must:[sumCard(9,4)]}),[[1]])
  // dwie wartości w parametrze: 4 albo 8 (górne 16 bitów)
  const dual=sumMsg({selects:[sumCard(1,4|8<<16),sumCard(2,4)]})
  assert.deepEqual(picks(dual),[[0],[0,1]])
  // „co najmniej”: próg osiągnięty, a żadna karta nie jest zbędna
  const least=sumMsg({select_max:1,min:0,max:0,selects:[sumCard(1,6),sumCard(2,8),sumCard(3,2),sumCard(4,3)]})
  assert.deepEqual(picks(least),[[1],[0,2],[0,3]])
  assert.equal(sumLegal(least,[least.selects[0],least.selects[1]]),false)
  assert.deepEqual(decide(least,deck).map(c=>c.response.type),Array(3).fill(R.SELECT_SUM))
  assert.match(decide(least,deck)[1].label,/^Wybierz · .+ \+ .+ \(suma 8\)$/)
  assert.equal(decide(least,deck).cut,undefined)
  // ponad limit: pierwsze zestawy w stałej kolejności i znacznik obcięcia zamiast braku obsługi
  const wide=sumMsg({amount:3,selects:Array.from({length:14},(_,i)=>sumCard(100+i,1))})
  const cut=decide(wide,deck)
  assert.equal(cut.length,SUM_OPTIONS)
  assert.equal(cut.cut,true)
  assert.deepEqual(cut[0].response.indicies,[0,1,2])
  assert.deepEqual(decide(wide,deck),cut)
  assert.match(cutIssue(wide),/^Obcięty wybór: SELECT_SUM/)
})
// Dojście pierwszymi opcjami do komunikatu danego typu; zwraca komunikat i odpowiedzi po drodze.
function reach(d,hand,type){
  const path=[];let msg=null
  runDuel(d,hand,m=>{
    if(m.type===type){msg=m;return}
    const o=decide(m,d)[0]
    if(!o||path.length>60)return
    path.push(o.response);return o.response
  })
  return {path,msg}
}
test('SELECT_SUM w silniku: sumLegal zgadza się z silnikiem dla każdej kombinacji w obu trybach, Ritual Summon z Ars Magna przechodzi',()=>{
  // Dark Master - Zorc (8) z Ritual Raven (1 albo cały koszt), dwoma Kuriboh, dwoma Skull Servant i Jack's Knight (5)
  const zorc=97642679,pool=[34334692,40640057,40640057,32274490,32274490,90876561]
  for(const [spell,mode,legal] of [[96420087,1,31],[69035382,0,11]]){
    const hand=[spell,zorc,...pool],d={main:[...hand,...Array(32).fill(32274490)],extra:[]}
    const {path,msg}=reach(d,hand,M.SELECT_SUM)
    assert.equal(msg.select_max,mode)
    assert.equal(msg.amount,8)
    assert.equal(msg.selects.find(c=>c.code===34334692).amount,8|1<<16)
    let accepted=0
    for(let mask=0;mask<1<<msg.selects.length;mask++){
      const indicies=msg.selects.map((_,i)=>i).filter(i=>mask>>i&1)
      let i=0,ok=true
      try{runDuel(d,hand,m=>i<path.length?path[i++]:i++===path.length?{type:R.SELECT_SUM,indicies}:undefined)}
      catch(e){assert.equal(e.message,'RETRY');ok=false}
      assert.equal(sumLegal(msg,indicies.map(i=>msg.selects[i])),ok,'tryb '+mode+' zestaw '+indicies)
      accepted+=ok
    }
    assert.equal(accepted,legal)
    assert.ok(decide(msg,d).length<legal)
  }
  // Black Chaos → Light and Darkness Ritual → Magician of Dark Chaos - Black Chaos: jedyny legalny zestaw to jedna karta o poziomie 8
  const ars=parse(readFileSync('ars-magna.ydk','utf8')),steps=[]
  let board,summed=false
  runDuel(ars,[98684220],(m,snapshot)=>{
    if(summed&&m.type===M.SELECT_IDLECMD){board=snapshot();return}
    const options=decide(m,ars)
    if(m.type===M.SELECT_SUM){
      summed=true
      assert.equal(m.select_max,1)
      assert.deepEqual(m.selects.map(c=>c.amount).sort(),[6,8])
      assert.equal(options.length,1)
      assert.match(options[0].label,/^Wybierz · .+ \(suma 8\)$/)
    }
    if(!options.length||steps.length>80)return
    steps.push(options[0])
    return options[0].response
  })
  assert.ok(board.monsters.map(name).includes('Magician of Dark Chaos - Black Chaos'))
  assert.ok(replay(ars,[98684220],{steps,board}))
  assert.deepEqual(search(ars,[98684220],{budget:8}).issues,[])
  assert.deepEqual(discover(ars,[98684220],{budget:4,width:2}).issues.filter(x=>/SELECT_SUM/.test(x)),[])
})
// Talia rytualna: solver przeprowadza Ritual Summon z jednej karty i zostawia potwora rytualnego na polu końcowym.
import {discover as ritualDiscover} from './discovery.js'
import {value as ritualValue} from './evaluate.js'
import {boardEffects as ritualEffects} from './board-effects.js'
import {card as ritualCard} from './cards.js'
import {fieldKeys as ritualKeys} from './studio-analysis.js'
test('Rytuał Ars Magna: metoda 1.3 z budżetem 6 daje linię z potworem rytualnym na polu, a ocena pola liczy niewrażliwość warunkową i nie liczy efektu Link bez wskazywanych potworów',()=>{
  const ars=parse(readFileSync('ars-magna.ydk','utf8')),MAGICIAN=44001993,CHAOS=98684220,MEDICLIUS=4063756,DHARC=8264361,RAGGED=24461358,TRUNADE=2729965
  const empty={monsters:[],spells:[],hand:[],grave:[],banished:[],facedown:[]}
  const ritual=id=>!!(ritualCard(id).type&1)&&!!(ritualCard(id).type&0x80)
  const ends=l=>l.board.monsters.some(ritual)&&!l.board.facedown.some(ritual)
  // „● 3: (Quick Effect) banish…” i „● 2+: Unaffected…” liczą się dopiero przy tylu innych odkrytych potworach na polu.
  const own=(monsters,key)=>ritualEffects({...empty,monsters},ritualCard)[key].filter(x=>x.id===MEDICLIUS)
  assert.deepEqual([own([MEDICLIUS],'interactions').length,own([MEDICLIUS],'protection').length],[0,0])
  assert.match(own([MEDICLIUS],'notes')[0].condition,/wymaga 3 wskazywanych potworów; innych odkrytych potworów na polu: 0/)
  assert.deepEqual([own([MEDICLIUS,DHARC,DHARC],'interactions').length,own([MEDICLIUS,DHARC,DHARC],'protection').length],[0,1])
  assert.deepEqual(own([MEDICLIUS,DHARC,DHARC,DHARC],'interactions').map(x=>x.kind),['usuwanie'])
  // Zakryty potwór nie jest wskazywanym odkrytym potworem.
  assert.equal(ritualEffects({...empty,monsters:[MEDICLIUS,DHARC,DHARC,DHARC],facedown:[DHARC]},ritualCard).interactions.length,0)
  // Niewrażliwość warunkowa to pół wieży, raz na potwora; potwór bez niej wart tyle, co przedtem.
  assert.equal(ritualValue({...empty,monsters:[MAGICIAN]}),0.98)
  assert.equal(ritualValue({...empty,monsters:[DHARC]}),0.4)
  assert.equal(ritualValue({...empty,monsters:[MAGICIAN],facedown:[MAGICIAN]}),0.2)
  // Jedna karta: rytuał kończy się w 39. decyzji, linia odtwarza się w silniku.
  const solo=ritualDiscover(ars,[CHAOS],{budget:6,method:'deep'})
  const line=solo.lines.filter(ends).sort((a,b)=>a.steps.length-b.steps.length)[0]
  assert.deepEqual(solo.issues,[])
  assert.ok(line,'linia kończąca się potworem rytualnym')
  assert.ok(line.board.monsters.includes(MAGICIAN))
  assert.ok(line.steps.length<=48)
  assert.equal(line.steps.filter(s=>/^Wybierz · .+ \(suma 8\)$/.test(s.label)).length,1)
  assert.ok(replay(ars,[CHAOS],line))
  // Dwie karty: pole z potworem rytualnym jest wśród trzech układów, które pokazuje aplikacja.
  const pair=ritualDiscover(ars,[RAGGED,TRUNADE],{budget:6,method:'deep'}),shown=[]
  for(const l of pair.lines){
    const k=ritualKeys(l.board).join()
    if(!shown.some(x=>x.k===k))shown.push({k,l})
  }
  const top=shown.slice(0,3).map(x=>x.l).find(ends)
  assert.ok(top,'pole z potworem rytualnym wśród trzech pokazywanych')
  assert.ok(replay(ars,[RAGGED,TRUNADE],top))
})
// Pola z bossem: wybór zapisywanych układów gwarantuje miejsce najcięższemu przywołaniu, którego ranking nie pokazał.
import {pickFields as bossFields,bossWeight,FIELDS as RANKED_FIELDS,FIELD_LIMIT} from './field-pick.js'
test('Wybór układów: pole z potworem rytualnym jest zapisywane bez filtra, trzy pierwsze układy zostają, wybór jest deterministyczny',()=>{
  const ars=parse(readFileSync('ars-magna.ydk','utf8')),MAGICIAN=44001993,CHAOS=98684220,RAGGED=24461358,DHARC=8264361
  assert.deepEqual(bossWeight(MAGICIAN,ritualCard),{kind:'ritual',w:[8,2800]})
  assert.equal(bossWeight(DHARC,ritualCard).kind,'link')
  assert.equal(bossWeight(RAGGED,ritualCard),null)
  assert.deepEqual([RANKED_FIELDS,FIELD_LIMIT],[3,5])
  const r=ritualDiscover(ars,[CHAOS],{budget:6,method:'deep'})
  const ranked=[]
  for(const l of r.lines){const k=ritualKeys(l.board).join();if(!ranked.includes(k))ranked.push(k)}
  const shown=bossFields(r.lines,ritualCard),keys=list=>list.map(g=>g.keys.join())
  // Dotychczasowe trzy układy zostają na swoich miejscach; dodatkowe dochodzą za nimi.
  assert.deepEqual(keys(shown).slice(0,3),ranked.slice(0,3))
  assert.ok(shown.slice(0,3).every(g=>!g.boss))
  assert.ok(shown.length>3&&shown.length<=FIELD_LIMIT)
  assert.equal(new Set(keys(shown)).size,shown.length)
  // Pole z potworem rytualnym jest wśród zapisywanych bez filtra wymaganej karty i odtwarza się w silniku.
  const field=shown.find(g=>g.boss===MAGICIAN)
  assert.ok(field,'pole z potworem rytualnym wśród zapisywanych układów')
  assert.ok(field.best.board.monsters.includes(MAGICIAN)&&!field.best.board.facedown.includes(MAGICIAN))
  assert.ok(replay(ars,[CHAOS],field.best))
  assert.deepEqual(keys(bossFields(r.lines,ritualCard)),keys(shown))
  // Bez dodatkowych miejsc wybór jest taki jak dotąd; filtr wymaganej karty działa także na dodatkowe miejsca.
  assert.deepEqual(keys(bossFields(r.lines,ritualCard,{boss:0})),ranked.slice(0,3))
  const only=bossFields(r.lines,ritualCard,{usable:g=>g.best.board.monsters.includes(MAGICIAN)})
  assert.ok(only.length&&only.every(g=>g.best.board.monsters.includes(MAGICIAN)))
  // Układy bez potwora specjalnej procedury: nic nie dochodzi.
  const plain=[1,2,3,4,5].map(n=>({board:{monsters:[],spells:Array(n).fill(RAGGED),facedown:[]},steps:[],actions:n}))
  assert.equal(bossFields(plain,ritualCard).length,3)
})
// Pola z bossem: wycena bossa w rankingu pól metody 1.3; value() i sterowanie wyszukiwaniem zostają bez zmian.
import {bossValue,fieldValue} from './evaluate.js'
test('Wycena bossa: potwór specjalnej procedury podnosi pole w rankingu metody 1.3 według poziomu, ATK i ochrony, mały potwór z Extra Decku nie',()=>{
  const ars=parse(readFileSync('ars-magna.ydk','utf8')),MAGICIAN=44001993,CHAOS=98684220,DHARC=8264361,KURIBOH=40640057
  const empty={monsters:[],spells:[],hand:[],grave:[],banished:[],facedown:[]}
  // Ritual L8, 2800 ATK: 0,1 za każdy poziom ponad 4 i do 0,3 za ATK ponad 1500; ochrona „cannot be targeted / destroyed” dodaje 0,25.
  assert.equal(bossValue(MAGICIAN),0.66)
  assert.equal(bossValue(MAGICIAN,true),0.91)
  assert.equal(bossValue(KURIBOH),0)
  assert.ok(bossValue(DHARC)<0.1)
  // value() bez zmian (steruje wyszukiwaniem, liczy AI); fieldValue() dodaje bossów odkrytych, zakrytych nie.
  assert.equal(ritualValue({...empty,monsters:[MAGICIAN]}),0.98)
  assert.equal(fieldValue({...empty,monsters:[MAGICIAN]}),1.64)
  assert.equal(fieldValue({...empty,monsters:[MAGICIAN],facedown:[MAGICIAN]}),0.2)
  assert.equal(fieldValue({...empty,monsters:[KURIBOH]}),ritualValue({...empty,monsters:[KURIBOH]}))
  // Sama zamiana bossa na małego potwora Link nie daje lepszego pola.
  assert.ok(fieldValue({...empty,monsters:[DHARC]})<fieldValue({...empty,monsters:[MAGICIAN]}))
  // Ranking linii 1.3 używa fieldValue, a zbiór znalezionych linii nie zależy od wyceny bossa.
  const r=ritualDiscover(ars,[CHAOS],{budget:6,method:'deep'})
  assert.ok(r.lines.every(l=>l.value===fieldValue(l.board)))
  assert.ok(r.lines.every((l,i)=>!i||r.lines[i-1].value>=l.value))
  const ritual=r.lines.find(l=>l.board.monsters.includes(MAGICIAN)&&!l.board.facedown.includes(MAGICIAN))
  assert.ok(ritual.value>=ritualValue(ritual.board)+0.66)
})
// Pola z bossem, drobne: opis wygnania materiału z cmentarza i karta zagrana przed Main Phase w metodzie 1.3.
import {lesson as bossLesson} from './studio-engine.js'
import {explainStep as bossExplain} from './step-notes.js'
test('Rytuał z materiałem z cmentarza opisany jako wygnanie, a Dark Magical Curtain solo daje w metodzie 1.3 linię',()=>{
  const ars=parse(readFileSync('ars-magna.ydk','utf8')),MAGICIAN=44001993,CHAOS=98684220,CURTAIN=41350417
  const r=ritualDiscover(ars,[CHAOS],{budget:6,method:'deep'})
  const line=r.lines.filter(l=>l.board.monsters.includes(MAGICIAN)).sort((a,b)=>a.steps.length-b.steps.length)[0]
  const texts=bossLesson(ars,[CHAOS],line).frames.flatMap(f=>f.moves.map((label,i)=>bossExplain(label,f.notes[i],ritualCard).text))
  assert.ok(texts.includes('Wygnaj z cmentarza · Black Chaos (suma poziomów 8)'),texts.filter(t=>/suma/.test(t)).join(' | '))
  assert.ok(!texts.some(t=>/^Poświęć z cmentarza/.test(t)))
  // Poświęcenie z ręki zostaje poświęceniem.
  assert.equal(bossExplain('x',{k:'s',ids:[40640057],z:2,sum:8,h:500},ritualCard).text,'Poświęć z ręki · Kuriboh (suma poziomów 8)')
  // Curtain idzie w łańcuchu jeszcze przed Main Phase: pole, z którym gracz wchodzi w Main Phase, jest linią,
  // a rozgrywka bez ocenionego pola nie zatrzymuje wyszukiwania po pierwszej próbie.
  const solo=ritualDiscover(ars,[CURTAIN],{budget:6,method:'deep'})
  assert.deepEqual(solo.issues,[])
  assert.ok(solo.runs>1)
  const witch=solo.lines.find(l=>l.board.monsters.map(name).includes('Witch of the Black Forest'))
  assert.ok(witch,'linia z potworem przywołanym przez Dark Magical Curtain')
  assert.ok(witch.actions>=1)
  assert.ok(replay(ars,[CURTAIN],witch))
  assert.ok(bossLesson(ars,[CURTAIN],witch).frames.length>=1)
})
// Strona studio skleja pliki aplikacji w jeden zwykły skrypt: import albo export const w którymś z nich zatrzymuje całą stronę.
import {Script as PageScript} from 'node:vm'
test('Strona studio: skrypt aplikacji w studio.html kompiluje się jako zwykły skrypt',()=>{
  const html=readFileSync('studio.html','utf8'),at=html.lastIndexOf('<script>')
  assert.ok(at>0)
  const js=html.slice(at+8,html.indexOf('</script>',at))
  assert.match(js,/function fieldKeys\(/)
  assert.doesNotThrow(()=>new PageScript(js))
})
// Strona otwarta z pliku (file://): Chromium nie uruchamia workera-modułu z adresu blob:, więc strona startuje silnik jako zwykły worker
// (pakiet owinięty przez ENGINE_WRAP). Test bierze pakiet i dane ze zbudowanego studio.html i uruchamia go w wątku jako skrypt, nie moduł.
import {Worker as Thread} from 'node:worker_threads'
test('Strona studio z pliku: silnik startuje jako zwykły worker i Trening z AI dochodzi do drugiej tury obu stron',async()=>{
  const html=readFileSync('studio.html','utf8'),at=html.lastIndexOf('<script>')
  const js=html.slice(at+8,html.indexOf('</script>',at))
  assert.doesNotMatch(js,/type:\s*'module'/)
  const wrap=new Function('return '+js.match(/const ENGINE_WRAP=(\[.*\])\n/)[1])()
  const data=id=>html.match(new RegExp('<script id="'+id+'" type="application/octet-stream">([^<]*)</script>'))[1]
  const source=wrap[0]+Buffer.from(data('bundle'),'base64').toString('utf8')+wrap[1]
  assert.doesNotThrow(()=>new PageScript(source))
  const thread=new Thread(`const {parentPort,workerData}=require('node:worker_threads'),vm=require('node:vm')
globalThis.self=globalThis
globalThis.postMessage=m=>parentPort.postMessage(m)
parentPort.on('message',data=>self.onmessage({data}))
vm.runInThisContext(workerData)`,{eval:true,workerData:source})
  const queue=[]
  let failure=null,wake=null
  thread.on('message',m=>{if(m.type!=='progress'&&m.type!=='trainPlan'){queue.push(m);wake?.()}})
  thread.on('error',e=>{failure=e;wake?.()})
  const ask=async message=>{
    if(message)thread.postMessage(message)
    while(!queue.length&&!failure)await new Promise(r=>{wake=r})
    if(failure)throw failure
    const m=queue.shift()
    if(m.type==='error')throw Error(m.message)
    return m
  }
  try{
    assert.equal((await ask()).type,'loaded')
    assert.equal((await ask({type:'init',payload:data('payload')})).type,'ready')
    assert.equal((await ask({type:'parse',ydk:raw})).type,'parsed')
    let m=await ask({type:'train',op:'start',seed:3,player:readFileSync('toon.ydk','utf8'),library:[],first:'ai',level:'fast'})
    assert.equal(m.type,'train')
    assert.equal(m.info.first,'ai')
    for(let n=0;n<600&&m.info.turn<5&&!['handed','unsupported'].includes(m.state.status);n++){
      const s=m.state,pick=s.status==='reaction'&&(s.options.find(o=>o.pass)??s.options.find(o=>/Zakończ/.test(o.label))??s.options[0])
      m=await ask(pick?{type:'train',op:'answer',id:pick.id}:{type:'train',op:'step'})
      assert.equal(m.state.issue??null,null)
    }
    // Tury 1 i 3 gra AI, 2 i 4 gracz; gra nie skończyła się błędem silnika.
    assert.ok(m.info.turn>=5||m.info.end==='win',JSON.stringify(m.info))
    assert.ok(m.log.some(e=>!e.rival&&e.turn===3),'tura 3 AI w przebiegu')
  }finally{await thread.terminate()}
})

test('Odkrywanie stawia linie niezależne od dobranych kart przed zależnymi',()=>{
 const d=parse(readFileSync('demo.ydk','utf8')),pot=55144522
 d.main.push(pot)
 const r=discover(d,[pot,rabbit],{budget:3,width:3,method:'deep',settings:{seed:[1n,2n,3n,4n]}})
 assert.deepEqual(r.issues,[])
 const independent=r.lines.filter(l=>!usesDraw(l.draws,l.board)),used=r.lines.filter(l=>usesDraw(l.draws,l.board))
 assert.ok(independent.length&&used.length)
 assert.ok(r.lines.indexOf(independent.at(-1))<r.lines.indexOf(used[0]))
 assert.ok(used.some(l=>independent.some(p=>l.value>p.value)))
 assert.ok(used.every(l=>l.draws.every(Number.isInteger)))
})
test('Odkrywanie zachowuje jedyną dostępną linię z dobraniem',()=>{
 const d=parse(readFileSync('demo.ydk','utf8')),pot=55144522
 d.main.push(pot)
 const r=discover(d,[pot],{budget:1,settings:{seed:[1n,2n,3n,4n]}})
 assert.deepEqual(r.issues,[])
 assert.ok(r.lines.length)
 assert.ok(r.lines.every(l=>l.draws.length===2))
})
