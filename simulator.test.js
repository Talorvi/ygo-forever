import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {parse} from './cards.js'
import {discover} from './discovery.js'
import {lesson} from './studio-engine.js'
import {drive} from './fraktall-path.js'
import {shuffle} from './trials.js'
import {manualLine} from './manual.js'
import {OcgMessageType as M,OcgResponseType as R,OcgOpCode as O} from 'ocgcore-wasm'
import {announceMatch,declareStep,declareNames,declareGuess,declareSeen,pickOk} from './declare.js'
import {choices,optionAt} from './decisions.js'
import {duelSteps,spareCores} from './engine.js'
import {explainStep} from './step-notes.js'
import {duelTally} from './studio-duel.js'
import {sideGroups,sideTag} from './card-side.js'
import {openReplies,firstTurn,mirror,createTraining,selectLine,defaultResponse,developChoice,attackChoice,attackThreat,replyChoice,placeChoices,playerChoices,chainTiming} from './simulator.js'
import {playGame,playSet,playMatch,careful,decks,library} from './sim-duel.js'
import {STRATEGIES,LEVELS,deckProfile,pickStrategy,battlePlan,attackPlan,incomingDamage,duelValue,activationValue,replyProfile,replyFits,matchPlan,looseKey} from './sim-ai.js'
import {card} from './cards.js'
import {scoutModel} from './scout.js'
import {boardEffects} from './board-effects.js'
import {pickFree,pickCheck} from './card-pick.js'
import {isEndLine,isWinLine,isBattleLine,isRivalLine} from './manual-data.js'

const ai=parse(readFileSync('fraktall-5JLmaw.ydk','utf8')),player=parse(readFileSync('toon.ydk','utf8'))
const opening=[87209160],ash=14558127
function session(library,more={}){return createTraining({ai,player,seed:22,library,...more})}
function play(library,interrupt,more){
  const game=session(library,more)
  let reacted=false,sawStarter=false,last
  try{
    let state=game.step()
    while(state.status==='reaction'){
      // timing (okno łańcucha) opisuje wyłącznie opcje gracza, placing to jego kładziona karta, picked to jego licznik materiałów.
      // battle i ending to jawna walka i koniec fazy, drew: czy AI dobrało kartę, autoZone: jedyna dozwolona strefa karty gracza.
      assert.deepEqual(Object.keys(state).filter(k=>!['timing','drew','placing','picked','battle','ending','autoZone'].includes(k)).sort(),['chain','hand','options','phase','prompt','status'])
      assert.deepEqual([state.timing!=null,state.picked!=null],[state.prompt==='SELECT_CHAIN',state.prompt==='SELECT_UNSELECT_CARD'])
      assert.ok(state.timing==null||['open','hint','trigger'].includes(state.timing))
      assert.ok(state.hand.every(id=>player.main.includes(id)))
      assert.ok(!JSON.stringify(state).includes('97268402')) // prywatna karta AI w tym rozdaniu
      if(!last){
        assert.deepEqual(state.hand,[56196385,45536531,42141493,14883228,ash])
        assert.throws(()=>game.step(),/not-ready/)
        assert.throws(()=>game.answer(-1),/invalid-answer/)
      }else assert.throws(()=>game.answer(last),/invalid-answer/)
      const starter=state.chain[0]?.code===opening[0]
      if(starter)sawStarter=true
      const use=interrupt&&starter&&!reacted
      const option=state.options.find(o=>use?o.code===ash:o.pass)
      assert.ok(option)
      if(use)reacted=true
      last=option.id
      state=game.answer(last)
    }
    assert.deepEqual(state,{status:'handed',issue:null})
    if(library.length)assert.ok(sawStarter)
    assert.equal(reacted,interrupt)
    assert.throws(()=>game.step(),/not-ready/)
    return game.diagnostics()
  }finally{game.close()}
}
function verify(library,total,more,cut='diverged:SELECT_IDLECMD',executed=total){
  for(const stop of [false,true]){
    assert.deepEqual(play(library,stop,more),{executed:stop?2:executed,total,handed:true,issue:null,
      reason:stop?cut:'complete'})
  }
}
test('AI: liczy kopie, wybiera najlepszą ocenę niezależnie od pochodzenia (własne combo wygrywa tylko remis)',()=>{
  const line={opening:[1],score:2,picks:[0]},better={...line,score:10}
  const own={...line,opening:[1,1,2,3,4],source:{kind:'import'}}
  const library=[line,better,own]
  assert.equal(selectLine([1,2,3,4,5],library),better)
  // własne combo z niższą oceną nie wyprzedza lepszej linii solvera; z wyższą wygrywa
  assert.equal(selectLine([4,3,1,2,1],library),better)
  const strong={...own,score:12}
  assert.equal(selectLine([4,3,1,2,1],[...library,strong]),strong)
  // ta sama ocena i ta sama ręka: remis rozstrzyga pochodzenie (własne combo)
  const twin={...better,source:{kind:'manual'}}
  assert.equal(selectLine([1],[better,twin]),twin)
  assert.equal(selectLine([2,3,4,5,6],library),undefined)
})
test('AI: solver na pięciu kartach, pas 7/7 vs Ash 2/7',()=>{
  const raw=discover(ai,opening,{budget:1,depth:12}).lines[0]
  const solver=lesson(ai,opening,raw)
  assert.equal(solver.picks.length,10)
  // Dopasowanie linii po znaczeniu sprawdzamy na wersji odniesienia, która gra pierwszą pasującą linię bez oceny pola.
  verify([solver],7,{previous:true})
  // Ta linia kończy się pustym polem, więc AI jej nie gra: buduje pole przeszukiwaniem i kończy z większą liczbą interakcji.
  const turn=previous=>{
    const game=session([solver],{previous})
    try{
      let state=game.step()
      while(state.status==='reaction')state=game.answer(state.options.find(o=>o.pass).id)
      return {n:boardEffects(game.board(),card).interactions.length,lines:game.lines()}
    }finally{game.close()}
  }
  const was=turn(true),now=turn(false)
  assert.equal(was.lines[0].executed,7)
  // Jedyny zapis to plan tury z samego przeszukiwania (bez linii wiodącej).
  assert.deepEqual(now.lines.map(l=>[l.plan,l.line.key]),[[true,null]])
  assert.ok(now.n>was.n,now.n+' vs '+was.n)
})
test('AI: linia ręczna, pas 129/129 vs Ash 2/129',()=>{
  const oracle=drive(ai,opening)
  const {picks}=lesson(ai,opening,{steps:oracle.steps,board:oracle.next.board})
  assert.equal(picks.length,174)
  const {line}=manualLine(ai,opening,picks)
  // Plan tury zaczyna się linią ręczną i ma jej 129 decyzji; po Ash Blossom AI przelicza plan (zapis kończy się 'interrupted').
  // Linia deklaruje Mind Scan zapisaną nazwę; AI widzi wtedy odkrytą rękę gracza i deklaruje jego handtrap, więc ten jeden krok
  // linii nie jest odtwarzany (128 z 129), a linia i tak dochodzi do końca.
  verify([line],129,{},'interrupted',128)
  // Także bez planu całej tury przerwanie własnej linii uruchamia szukanie alternatywy.
  verify([line],129,{whole:false},'interrupted',128)
  // Bez korzystania z jawnej ręki (scan:false) linia odtwarza się w całości, jak przed zmianą.
  verify([line],129,{scan:false},'interrupted')
})
test('AI: bez linii powód to no-line, uszkodzony zapis jawnie zatrzymuje sesję',()=>{
  assert.equal(play([],false,{whole:false}).reason,'no-line')
  // Z planem tury pusta biblioteka daje plan z samego przeszukiwania.
  // Układ talii znany (fair:false): plan wychodzi co do kroku. Domyślnie AI go nie zna, więc po prawdziwym dobraniu plan może przestać pasować.
  assert.equal(play([],false,{fair:false}).reason,'complete')
  assert.match(play([],false).reason,/^(complete|diverged:SELECT_IDLECMD)$/)
  assert.deepEqual(session([{opening,picks:[255]}]).step(),{status:'unsupported',issue:'invalid-line'})
})
test('AI: po przerwaniu gra inną linię z ręki, a log i widok nie pokazują jej ukrytych kart',()=>{
  const build=(id,score)=>{
    const raw=discover(ai,[id],{budget:1,depth:12}).lines[0]
    return raw&&{...lesson(ai,[id],raw),key:String(id),score}
  }
  const library=[build(opening[0],9),...[97268402,59438930,32236916,10045474].map(id=>build(id,1))].filter(Boolean)
  // Przełączanie linii po przerwaniu sprawdzamy na wersji odniesienia: nowe AI krótkich linii solvera, które nie poprawiają pola, nie gra.
  const game=createTraining({ai,player,seed:22,library,previous:true}),seen=[]
  let used=false,shown=0
  try{
    let state=game.step(true)
    for(let n=0;n<400&&(state.status==='step'||state.status==='reaction');n++){
      seen.push(JSON.stringify([state,game.view(),game.log()]))
      // Jeden krok to dokładnie jedna pokazana decyzja AI (wpis o negacji ogniwa jest osobnym zdarzeniem, nie decyzją).
      const made=game.log().filter(e=>!e.negate).length
      if(state.status==='step')assert.equal(made,shown+1)
      shown=made
      if(state.status==='step'){state=game.step(true);continue}
      const stop=!used&&state.chain.at(-1)?.code===opening[0]
      const option=state.options.find(o=>stop?o.code===ash:o.pass)
      if(stop){used=true;shown++}
      state=game.answer(option.id,true)
    }
    assert.deepEqual(state,{status:'handed',issue:null})
    seen.push(JSON.stringify([game.view(),game.log()]))
    const lines=game.lines()
    assert.equal(lines[0].line,library[0])
    assert.deepEqual([lines[0].executed,lines[0].end],[2,'diverged:SELECT_IDLECMD'])
    assert.ok(lines.length>1&&lines[1].executed>0&&lines[1].line!==library[0])
    assert.deepEqual(game.stops().map(s=>[s.code,s.against,s.line,s.executed]),[[ash,opening[0],0,1]])
    assert.ok(game.log().some(e=>e.rival&&e.codes[0]===ash))
    // Ash Blossom zanegował efekt karty otwierającej AI: wpis mówi co, czym i czyje.
    assert.ok(game.log().some(e=>e.negate&&e.codes[0]===opening[0]&&e.codes[1]===ash&&e.sides.join()==='0,1'),JSON.stringify(game.log().filter(e=>e.negate)))
    assert.equal(game.log().at(-1).label,'Koniec tury')
    // Karty, które do końca tury zostały w ręce AI, nie pojawiają się w niczym, co dostaje gracz.
    // Jawne są też karty dodane z talii do ręki (rywal ma prawo je sprawdzić), np. gdy AI dogrywa kolejną linię.
    const searched=game.log().flatMap(e=>(e.note?.mv||[]).filter(x=>x[1]===1&&x[2]===2).map(x=>x[0]))
    const board=game.board(),open=new Set([...game.view().you.cards,...board.monsters,...board.spells,...board.grave,...board.banished,...searched])
    const secret=board.hand.filter(id=>!open.has(id))
    assert.ok(secret.length)
    for(const text of seen)for(const id of secret)assert.ok(!text.includes(String(id)))
    assert.equal(game.view().ai.hand,board.hand.length)
  }finally{game.close()}
})

// Tura 2: gracz prowadzi swoją turę, AI odpowiada interakcjami. Polityka testowa: rozwijaj, atakuj, kończ turę.
const demo=parse(readFileSync('demo.ydk','utf8'))
const toonLines=JSON.parse(readFileSync('studio-seed.json','utf8')).lines.filter(l=>l.picks?.length).map(l=>({key:l.key,opening:l.opening,picks:l.picks,score:l.score}))
function playTurn(game,wants,seen){
  let state=game.begin(),acts=0
  if(state.status==='ready')state=game.step()
  for(let n=0;n<400&&state.status==='reaction';n++){
    const o=state.options,turn=game.info().turn
    seen?.push(JSON.stringify([state,game.view(),game.log(),game.info(),game.replies()]))
    let pick
    if(turn<2||state.prompt==='SELECT_CHAIN')pick=o.find(x=>x.pass)??o[0]
    else if(state.prompt==='SELECT_IDLECMD')pick=(acts++<8&&o.find(x=>wants.test(x.label)))||o.find(x=>/Battle Phase/.test(x.label))||o.find(x=>/Zakończ/.test(x.label))
    else if(state.prompt==='SELECT_BATTLECMD')pick=o.find(x=>/^Atak/.test(x.label))||o.find(x=>/Zakończ/.test(x.label))
    else pick=o[0]
    state=game.answer(pick.id)
  }
  return state
}
test('Tura gracza: Normal Summon, zakrycie karty, atak i End Phase kończą etap z wynikiem',()=>{
  const run=()=>{
    const game=createTraining({ai:demo,player,seed:4,library:[],turns:2,baseline:true})
    try{
      const state=playTurn(game,/^(Normal Summon|Ustaw|Set potwora)/)
      return {state,info:game.info(),log:game.log(),view:game.view(),survival:game.survival(),unhandled:game.unhandled()}
    }finally{game.close()}
  }
  const a=run(),mine=a.log.filter(e=>e.rival&&e.turn===2).map(e=>e.label)
  assert.deepEqual(a.state,{status:'handed',issue:null})
  assert.deepEqual([a.info.turn,a.info.winner,a.info.lp[1]],[3,null,8000])
  assert.ok(a.info.lp[0]<8000)
  for(const want of [/^Normal Summon · /,/^Ustaw · /,/^Przejdź do Battle Phase$/,/^Atak · /,/^Zakończ turę/])assert.ok(mine.some(l=>want.test(l)),String(want))
  assert.ok(a.view.you.m.some(Boolean)&&a.view.you.s.some(c=>c&&c[1]&10))
  assert.deepEqual(a.unhandled,{})
  // To samo ziarno i te same wybory dają ten sam przebieg.
  assert.deepEqual(run(),a)
})
test('Tura gracza: AI odpowiada interakcją z pola zbudowanego linią i nie ujawnia ukrytych kart',()=>{
  const game=createTraining({ai:player,player:demo,seed:4,library:toonLines,turns:2}),seen=[]
  try{
    const state=playTurn(game,/^(Normal Summon|Special Summon|Aktywuj)/,seen)
    assert.deepEqual(state,{status:'handed',issue:null})
    seen.push(JSON.stringify([game.view(),game.log(),game.replies()]))
    const built=game.built(),replies=game.replies()
    assert.ok(game.lines().some(l=>l.end==='complete'))
    // Odpowiedź pochodzi z karty, którą AI miało na polu po swojej turze, i trafia w aktywację gracza.
    assert.ok(replies.length&&replies.every(r=>r.turn===2&&['negacja','usuwanie'].includes(r.kind)&&demo.main.concat(demo.extra).includes(r.against)))
    assert.ok(replies.some(r=>built.spells.includes(r.code)||built.monsters.includes(r.code)))
    const entry=game.log().find(e=>!e.rival&&e.turn===2&&e.against===replies[0].against)
    assert.ok(entry&&entry.note.c===replies[0].code&&entry.why)
    assert.deepEqual(Object.keys(game.survival()),['start','kept'])
    const board=game.board(),log=game.log()
    const searched=log.flatMap(e=>(e.note?.mv||[]).filter(x=>x[1]===1&&x[2]===2).map(x=>x[0]))
    const shown=new Set([...board.monsters.filter(id=>!board.facedown.includes(id)),...board.spells.filter(id=>!board.facedown.includes(id)),...board.grave,...board.banished,...searched,...demo.main,...demo.extra])
    const hidden=[...board.hand,...board.facedown].filter(id=>!shown.has(id))
    assert.ok(hidden.length)
    for(const text of seen)for(const id of hidden)assert.ok(!text.includes(String(id)),String(id))
    assert.equal(game.view().ai.hand,board.hand.length)
  }finally{game.close()}
})
test('Nieobsłużony komunikat dostaje domyślną odpowiedź albo jawnie zatrzymuje grę',()=>{
  assert.deepEqual(defaultResponse({type:M.ANNOUNCE_RACE,player:1,count:1,available:6}),{type:R.ANNOUNCE_RACE,races:[2]})
  assert.deepEqual(defaultResponse({type:M.ANNOUNCE_ATTRIB,player:1,count:2,available:7}),{type:R.ANNOUNCE_ATTRIB,attributes:[1,2]})
  assert.deepEqual(defaultResponse({type:M.SELECT_COUNTER,player:1,count:3,cards:[{count:2},{count:2}]}),{type:R.SELECT_COUNTER,counters:[2,1]})
  assert.deepEqual(defaultResponse({type:M.SELECT_SUM,player:1,select_max:0,amount:8,min:1,max:3,selects_must:[],selects:[{amount:3},{amount:4},{amount:4}]}),{type:R.SELECT_SUM,indicies:[1,2]})
  assert.deepEqual(defaultResponse({type:M.SELECT_DISFIELD,player:1,count:1,field_mask:~2}).places,[{player:1,location:4,sequence:1}])
  assert.equal(defaultResponse({type:M.SELECT_COUNTER,player:1,count:9,cards:[{count:2}]}),null)
  assert.equal(defaultResponse({type:M.TOSS_COIN,player:1}),null)
})
// Pętla tur do końca gry. Najpierw nowa logika na samych komunikatach, potem pełne pojedynki „skrypt kontra AI” (sim-duel.js).
const from=(code,location,sequence)=>({code,controller:0,location,sequence,description:0n})
const idleMsg=o=>({type:M.SELECT_IDLECMD,player:0,activates:[],summons:[],special_summons:[],spell_sets:[],monster_sets:[],pos_changes:[],to_bp:true,to_ep:true,...o})
test('Polityka zapasowa AI: ranking solvera, tylko pułapki i quick-play do zakrycia, limit powtórzeń, Set słabszego potwora',()=>{
  const rabbit=45536531,terra=73628505,imperm=10045474
  const m=idleMsg({activates:[from(terra,2,1)],summons:[from(rabbit,2,0)],monster_sets:[from(rabbit,2,0)],spell_sets:[from(terra,2,1),from(imperm,2,2)]})
  const first=developChoice(m,player)
  assert.deepEqual([first.label,first.response,first.id],['Aktywuj · Terraforming',{type:R.SELECT_IDLECMD,action:5,index:0},'5:73628505:2:0'])
  // Ta sama aktywacja najwyżej dwa razy na turę, potem następna czynność z rankingu.
  const used=new Map([[first.id,2]])
  assert.equal(developChoice(m,player,used).label,'Normal Summon · Funny Dark Rabbit')
  // Potwór słabszy od odkrytego potwora gracza i z DEF wyższym niż ATK idzie na pole zakryty.
  assert.deepEqual(developChoice(m,player,used,2000).response,{type:R.SELECT_IDLECMD,action:3,index:0})
  const sets=idleMsg({spell_sets:[from(terra,2,1),from(imperm,2,2)]})
  assert.deepEqual([developChoice(sets,player).label,developChoice(sets,player).response.index],['Ustaw · Infinite Impermanence',1])
  assert.equal(developChoice(idleMsg({spell_sets:[from(terra,2,1)]}),player),null)
  assert.equal(developChoice(idleMsg({}),player),null)
  // Negacje zostają na turę gracza: wstrzymana aktywacja ustępuje następnej czynności.
  assert.equal(developChoice(m,player,new Map(),0,c=>c.code===terra).label,'Normal Summon · Funny Dark Rabbit')
})
test('Atak AI: tylko gdy ATK przewyższa ATK/DEF celu albo pole gracza jest puste',()=>{
  const attacker=sequence=>({code:1,controller:0,location:4,sequence,can_direct:false})
  const m={type:M.SELECT_BATTLECMD,player:0,chains:[],attacks:[attacker(0),attacker(2)],to_m2:true,to_ep:true}
  const own=[{sequence:0,attack:1400},{sequence:2,attack:2500}]
  assert.deepEqual(attackChoice(m,own,[]),{index:1,direct:true})
  // Najsilniejszy atakujący bierze najmocniejszego potwora, którego pokonuje: ATK w ataku, DEF w obronie.
  assert.deepEqual(attackChoice(m,own,[{sequence:1,position:1,attack:2000,defense:0},{sequence:3,position:4,attack:3000,defense:1000}]),{index:1,target:1})
  assert.deepEqual(attackChoice(m,own,[{sequence:1,position:1,attack:2600,defense:0},{sequence:3,position:4,attack:0,defense:1300}]),{index:1,target:3})
  assert.equal(attackChoice(m,own,[{sequence:0,position:1,attack:2500,defense:0}]),null)
  // Zakryty potwór gracza: AI nie zna DEF, atakuje dopiero potworem z ATK co najmniej 1500.
  assert.deepEqual(attackChoice(m,own,[{sequence:4,position:8}]),{index:1,target:4})
  assert.equal(attackChoice({...m,attacks:[attacker(0)]},own,[{sequence:4,position:8}]),null)
  assert.deepEqual(attackChoice({...m,attacks:[{...attacker(0),can_direct:true}]},own,[{sequence:0,position:1,attack:3000,defense:0}]),{index:0,direct:true})
  assert.equal(attackChoice({...m,attacks:[]},own,[]),null)
})
test('Reakcja AI na atak: tylko atak bezpośredni albo niszczący potwora, usuwanie przed negacją',()=>{
  assert.equal(attackThreat({attack:1800},null),'atak bezpośredni')
  assert.equal(attackThreat({attack:1800},{position:1,attack:1500,defense:0}),'atak niszczący potwora')
  assert.equal(attackThreat({attack:1800},{position:1,attack:1800,defense:0}),'atak niszczący potwora')
  assert.equal(attackThreat({attack:1800},{position:1,attack:2000,defense:0}),null)
  assert.equal(attackThreat({attack:1800},{position:4,attack:0,defense:1800}),null)
  assert.equal(attackThreat({attack:1801},{position:8,attack:0,defense:1800}),'atak niszczący potwora')
  assert.equal(attackThreat(null,null),null)
  assert.deepEqual(replyChoice(['negacja',null,'usuwanie'],true),{kind:'usuwanie',index:2})
  assert.deepEqual(replyChoice(['usuwanie',null,'negacja'],false),{kind:'negacja',index:2})
  assert.deepEqual(replyChoice([null,'negacja'],true),{kind:'negacja',index:1})
  assert.equal(replyChoice([null,null],true),null)
})
test('Wybór strefy: gracz dostaje każdą wolną strefę osobno, także Extra Monster Zone i pole rywala',()=>{
  const m={type:M.SELECT_PLACE,player:1,count:1,field_mask:~((1<<1)|(1<<5)|(1<<10)|(1<<18))}
  const list=placeChoices(m)
  assert.deepEqual(list.map(c=>c.label),['Strefa · potwory M2','Strefa · Extra Monster Zone 1','Strefa · S/T 3','Strefa · pole rywala · potwory M3'])
  assert.deepEqual(list.map(c=>c.response.places),[[{player:1,location:4,sequence:1}],[{player:1,location:4,sequence:5}],[{player:1,location:8,sequence:2}],[{player:0,location:4,sequence:2}]])
  assert.deepEqual(playerChoices(m,demo),list)
  // Maska z silnika jest liczbą bez znaku: pięć wolnych stref potworów.
  assert.equal(placeChoices({...m,field_mask:4294967264}).length,5)
  // Kilka stref naraz: gracz wybiera z wszystkich zestawów, nic nie jest brane za niego.
  const pairs=placeChoices({...m,count:2})
  assert.deepEqual([pairs.length,pairs[0].label,new Set(pairs.map(c=>JSON.stringify(c.response.places))).size],[6,'Strefa · potwory M2 + Extra Monster Zone 1',6])
  assert.ok(pairs.every(c=>c.response.places.length===2))
})
test('Efekt „przenieś potwora do innej strefy” (Elfnotes: Aristeia of Trust) pyta gracza o strefę i kładzie potwora w środkowej',()=>{
  const ARISTEIA=50590801
  const game=createTraining({ai:{main:Array(40).fill(CELTIC),extra:[]},player:{main:Array(40).fill(CELTIC),extra:[]},seed:1,library:[],turns:1,first:'player',shuffle:2,level:'fast',
    placed:[{code:ARISTEIA,player:1,location:8,sequence:0,position:5},{code:CELTIC,player:1,location:4,sequence:0,position:1}]})
  try{
    let state=game.begin(),zones=null
    if(state.status==='ready')state=game.step()
    for(let n=0;n<60&&state.status==='reaction';n++){
      if(state.prompt==='SELECT_DISFIELD'){
        zones=state.options
        state=game.answer(zones.find(o=>o.at.join()==='1,4,2').id)
        break
      }
      const o=state.options.find(x=>x.code===ARISTEIA)??state.options.find(x=>x.pass)??state.options[0]
      state=game.answer(o.id)
    }
    assert.equal(game.fault(),null)
    assert.deepEqual(zones?.map(o=>[o.label,o.zone]),[['Strefa · potwory M2',true],['Strefa · potwory M3',true],['Strefa · potwory M4',true],['Strefa · potwory M5',true]])
    assert.deepEqual(game.view().you.m.map(c=>c?.[0]??0).slice(0,5),[0,0,CELTIC,0,0])
    assert.deepEqual(game.unhandled(),{})
  }finally{game.close()}
})
test('Okno łańcucha mówi, czy karta gracza wskazuje tę chwilę',()=>{
  assert.deepEqual([0,1,3,0x7f].map(spe_count=>chainTiming({spe_count})),['open','hint','hint','trigger'])
})
// Scenariusz z kartami na polu: gracz zaczyna, pick wybiera opcję, a zwracane są wszystkie zadane pytania.
function scene(placed,pick,more={}){
  const filler={main:Array(40).fill(91152256),extra:[]},game=createTraining({ai:filler,player:filler,seed:1,library:[],turns:2,first:'player',shuffle:2,level:'fast',placed,...more})
  const asked=[]
  try{
    let state=game.begin()
    if(state.status==='ready')state=game.step()
    for(let n=0;n<80&&['reaction','step'].includes(state.status);n++){
      if(state.status==='step'){state=game.step();continue}
      asked.push(state)
      const o=pick(state,asked)
      if(!o)break
      state=game.answer(o.id)
    }
    assert.equal(game.fault(),null)
    return {asked,log:game.log(),view:game.view()}
  }finally{game.close()}
}
const named=(state,re)=>state.options.find(o=>re.test(o.label))
test('Normal Summon z ofiarą pyta także o jedyną ofiarę i zapisuje ją w przebiegu',()=>{
  const CYBER=70095154,SHYAMA=88554436,deck={main:Array(40).fill(SHYAMA),extra:[]}
  const r=scene([{code:CYBER,player:1,location:4,sequence:2,position:1}],(s,all)=>s.prompt==='SELECT_IDLECMD'?all.some(x=>x.prompt==='SELECT_TRIBUTE')?null:named(s,/^Normal Summon/):s.options.find(o=>o.pass)??s.options[0],{player:deck})
  const tribute=r.asked.find(s=>s.prompt==='SELECT_TRIBUTE')
  assert.ok(tribute,'pytanie o ofiarę')
  assert.deepEqual(tribute.options.map(o=>o.codes),[[CYBER]])
  assert.ok(r.log.some(e=>e.rival&&e.codes?.includes(CYBER)),'wpis o ofierze')
  // Dopiero po ofierze wybór strefy i pozycji, z nazwą karty.
  assert.equal(r.asked.find(s=>s.prompt==='SELECT_PLACE')?.placing,SHYAMA)
})
test('Pytanie „aktywować efekt?” opisuje efekt, o który pyta silnik, a nie inny efekt tej samej karty',()=>{
  const FIELD=43338320,TRAP=43215738
  const r=scene([{code:FIELD,player:1,location:8,sequence:5,position:5},{code:TRAP,player:1,location:16,sequence:0,position:5}],
    s=>s.prompt==='SELECT_EFFECTYN'?null:named(s,/Zakończ/)??s.options.find(o=>o.pass)??s.options[0])
  const ask=r.asked.find(s=>s.prompt==='SELECT_EFFECTYN')
  assert.ok(ask,'pytanie o efekt End Phase')
  assert.match(explainStep(ask.options[0].label,ask.options[0].note,card,200).about,/^Once per turn, during your End Phase/)
  assert.doesNotMatch(explainStep(ask.options[0].label,ask.options[0].note,card,200).about,/destroyed by battle/)
})
test('Odpowiedź AI na atak gracza jest zapisana w walce, więc okno po niej znów jest właściwą chwilą',()=>{
  // Potwory gracza atakują, AI ma zakrytą Mirror Force, a gracz zakryty Mystical Space Typhoon.
  const own=[0,1].map(sequence=>({code:70095154,player:1,location:4,sequence,position:1}))
  const r=scene([...own,{code:5318639,player:1,location:8,sequence:1,position:8},{code:44095762,player:0,location:8,sequence:2,position:8}],
    s=>s.prompt==='SELECT_CHAIN'?s.options.find(o=>o.pass)??s.options[0]:named(s,/^Atak/)??named(s,/Battle Phase/)??named(s,/Zakończ/)??s.options[0],{turns:3})
  const seen=r.asked.filter(s=>s.battle?.from[0]===1)
  assert.ok(seen.some(s=>!s.battle.reacted&&!s.chain.length),'sama deklaracja')
  assert.ok(seen.some(s=>s.battle.reacted&&s.chain.at(-1)?.code===44095762),'odpowiedź AI')
})
test('Przy własnym ataku gra wie, że karta gracza działa dopiero przy deklaracji',()=>{
  // Ego Boost tylko przy deklaracji ataku, Rush Recklessly także przed nią.
  const run=code=>scene([{code:70095154,player:1,location:4,sequence:0,position:1},{code,player:1,location:8,sequence:1,position:8}],
    s=>s.prompt==='SELECT_CHAIN'?s.options.find(o=>o.pass)??s.options[0]:named(s,/^Atak/)??named(s,/Battle Phase/)??named(s,/Zakończ/)??s.options[0],{turns:3}).asked.filter(s=>s.battle?.from[0]===1&&s.prompt==='SELECT_CHAIN'&&!s.battle.damage)
  const boost=run(73178098),rush=run(70046172)
  assert.ok(boost.length&&boost.every(s=>s.battle.now),'Ego Boost')
  assert.ok(rush.length&&rush.every(s=>!s.battle.now),'Rush Recklessly')
})
test('Zakryty potwór AI pozostaje bez nazwy przy zmianie jego pozycji i przy ofierze',()=>{
  const DOWN={code:70095154,player:0,location:4,sequence:1,position:8},hides=r=>{for(const s of r.asked)assert.ok(!JSON.stringify(s).includes('70095154'),s.prompt)}
  // Mimighoul Archfiend obraca zakrytego potwora: silnik podaje w pytaniu o pozycję jego kod.
  const flip=scene([DOWN],(s,all)=>all.some(x=>x.prompt==='SELECT_POSITION'&&x.chain.length)?null:named(s,/^Normal Summon/)??s.options.find(o=>!o.pass&&/Tak|Aktywuj|Dołącz|zakryta/.test(o.label))??s.options[0],
    {player:{main:Array(40).fill(50415441),extra:[]}})
  assert.ok(flip.asked.some(s=>s.prompt==='SELECT_POSITION'&&s.chain.length&&s.placing==null),'pytanie o pozycję')
  hides(flip)
  // Soul Exchange pozwala oddać potwora rywala; przy ofierze silnik nie mówi, że karta jest zakryta.
  const give=scene([DOWN,{code:68005187,player:1,location:8,sequence:1,position:8}],(s,all)=>all.some(x=>x.prompt==='SELECT_TRIBUTE')?null:named(s,/Soul Exchange/)??named(s,/^Normal Summon/)??s.options.find(o=>o.pass)??s.options[0],
    {player:{main:Array(40).fill(88554436),extra:[]}})
  assert.ok(give.asked.some(s=>s.prompt==='SELECT_TRIBUTE'),'pytanie o ofiarę')
  hides(give)
})
test('Okno reakcji zna trwającą walkę i to, że AI kończy fazę',()=>{
  const DROPLET=24299458,deck={main:Array(40).fill(DROPLET),extra:[]}
  const r=scene([{code:DROPLET,player:1,location:8,sequence:1,position:8},{code:91152256,player:1,location:4,sequence:1,position:1},{code:70095154,player:0,location:4,sequence:3,position:1}],
    s=>s.prompt==='SELECT_CHAIN'?s.options.find(o=>o.pass)??s.options[0]:named(s,/Zakończ/)??s.options[0],{player:deck,turns:3})
  // Najpierw atak na potwora gracza, potem bezpośredni; każdy ma okno przy deklaracji i w Damage Step.
  const fight=[...new Set(r.asked.filter(s=>s.battle).map(s=>JSON.stringify(s.battle)))].map(x=>JSON.parse(x))
  assert.deepEqual(fight.map(b=>[b.id,b.to,b.damage]),[[1,[1,4,1],false],[1,[1,4,1],true],[2,null,false],[2,null,true]])
  assert.ok(fight.every(b=>b.from[0]===0&&b.from[1]===4))
  assert.ok(r.asked.every(s=>!s.battle||s.prompt!=='SELECT_IDLECMD'))
  assert.ok(r.asked.some(s=>s.ending===8)&&r.asked.some(s=>s.ending===512),'koniec Main Phase i tury')
  // Przebieg: atak na potwora z jego stratą, potem bezpośredni z LP; bilans zgadza się ze stołem.
  const fights=r.log.filter(e=>e.fight).map(e=>e.fight)
  assert.deepEqual([fights[0].by,fights[0].a.c,fights[0].t.c],[0,70095154,91152256])
  assert.equal(fights[0].t.dead,true)
  assert.equal(fights[1].t,null)
  assert.equal(fights[1].lp[0].d,-fights[1].a.atk)
  assert.equal(8000+fights.flatMap(f=>f.lp||[]).filter(x=>x.p===1).reduce((n,x)=>n+x.d,0),fights.at(-1).lp.at(-1).left)
})
const passive=state=>state.options.find(x=>x.pass)??state.options.find(x=>/Zakończ/.test(x.label))??state.options[0]
test('Pełne gry: sześć pojedynków kończy się wynikiem, AI gra linie z biblioteki także po turze 1',()=>{
  const t=playSet([1,2,5])
  assert.deepEqual([t.games,t.stopped,t.result,t.limit,t.unhandled,t.issues],[6,0,6,0,{},[]])
  assert.ok(t.lateLines>0&&t.turns>12)
  // To samo ziarno i ta sama polityka gracza dają ten sam przebieg.
  // untimed: przeszukiwania kończy limit rozgrywek, nie zegar, więc powtarzalność nie zależy od obciążenia maszyny.
  const run=()=>{const r=playGame({ai:'toon',player:'demo',seed:5,untimed:true});return [r.info,r.log,r.lines.map(l=>[l.turn,l.executed,l.end]),r.replies]}
  assert.deepEqual(run(),run())
})
for(const first of ['ai','player'])test('Pełna gra: gracz nie dostaje kart, które AI trzyma w ręce albo zakryte, przez wszystkie tury • zaczyna '+first,()=>{
  const open=new Set([...decks.demo.main,...decks.demo.extra])
  let checked=0,states=0
  const r=playGame({ai:'toon',player:'demo',seed:2,policy:careful,first,onState(state,game){
    const hidden=game.peek(),view=game.view()
    if(!hidden||!view)return
    states++
    assert.equal(typeof view.ai.hand,'number')
    assert.equal(view.ai.hand,hidden.hand.length)
    for(const c of [...view.ai.m,...view.ai.s])if(c&&c[1]&10)assert.equal(c[0],0)
    const log=game.log()
    // Jawne: odkryte karty na polu AI, cmentarz, wygnane, ogniwa łańcucha oraz karty dodane z talii do ręki; jawna karta zostaje znana.
    for(const c of [...view.ai.m,...view.ai.s])if(c?.[0])open.add(c[0])
    for(const id of [...view.ai.grave,...view.ai.banished,...(state.chain||[]).map(c=>c.code)])open.add(id)
    for(const e of log)for(const x of e.note?.mv||[])if(x[1]===1&&x[2]===2)open.add(x[0])
    const secret=[...hidden.hand,...hidden.facedown].filter(id=>!open.has(id))
    checked+=secret.length
    // Suma zmian LP w przebiegu daje LP na stole, a wpis o końcu tury AI nie zdradza liczby interakcji.
    if(state.status==='reaction')assert.deepEqual(duelTally(log).lp,game.info().lp)
    assert.ok(state.status!=='reaction'||log.every(e=>!e.recap||!/\d/.test(e.label)))
    const text=JSON.stringify([state,view,log,game.replies(),game.stops(),game.info()])
    for(const id of secret)assert.ok(!text.includes(String(id)),'tura '+game.info().turn+' karta '+id)
  }})
  assert.deepEqual([r.state,r.info.end],[{status:'handed',issue:null},'win'])
  assert.ok(r.info.turn>3&&states>10&&checked>10,[r.info.turn,states,checked].join())
})
test('Limit tur kończy grę bez rozstrzygnięcia, a poddanie oddaje zwycięstwo AI',()=>{
  const r=playGame({ai:'demo',player:'toon',seed:1,turns:4,policy:passive})
  assert.deepEqual([r.state,r.info.end,r.info.winner,r.info.turn,r.info.turns],[{status:'handed',issue:null},'turn-limit',null,5,4])
  assert.ok(r.log.some(e=>!e.rival&&e.turn===3))
  const game=createTraining({ai:demo,player,seed:3,library:[],turns:40})
  try{
    assert.throws(()=>game.surrender(),/not-ready/)
    let state=game.begin()
    state=game.step()
    while(game.info().turn<2)state=game.answer(passive(state).id)
    assert.equal(state.status,'reaction')
    assert.deepEqual(game.surrender(),{status:'handed',issue:null})
    assert.deepEqual([game.info().end,game.info().winner,game.info().turn],['surrender',0,2])
    assert.ok(game.view().you.cards.length>=5)
    assert.throws(()=>game.surrender(),/not-ready/)
    assert.throws(()=>game.answer(state.options[0].id),/invalid-answer/)
  }finally{game.close()}
})
test('Deck-out kończy grę z wynikiem po obu stronach, a gracz odrzuca do limitu ręki',()=>{
  const six={main:Array(6).fill(91152256),extra:[]}
  // AI z sześcioma kartami nie ma czego dobrać w turze 5. Gracz tylko pasuje, więc w turze 4 odrzuca siódmą kartę.
  const a=playGame({ai:six,player:'demo',seed:1,lines:[],policy:passive})
  assert.deepEqual([a.state,a.info.end,a.info.winner,a.info.turn,a.view.ai.deck],[{status:'handed',issue:null},'win',1,5,0])
  assert.ok(a.info.lp[0]>0&&a.info.lp[1]>0&&a.info.lp[1]<8000)
  assert.ok(a.log.some(e=>e.rival&&e.turn===4&&/^Wybierz · /.test(e.label)))
  assert.equal(a.view.you.cards.length,6)
  // AI atakuje bezpośrednio w turze 3, bo pole gracza jest puste.
  assert.ok(a.log.some(e=>!e.rival&&e.turn===3&&/^Atak · /.test(e.label)))
  const b=playGame({ai:'demo',player:six,seed:1,lines:[],policy:passive})
  assert.deepEqual([b.state,b.info.end,b.info.winner,b.info.turn,b.view.you.deck],[{status:'handed',issue:null},'win',0,4,0])
  assert.ok(b.info.lp[1]>0)
})
test('Gracz w prawdziwej grze: Set potwora, zmiana pozycji, ataki bezpośrednie do LP 0, AI odrzuca do limitu ręki',()=>{
  // AI ma same karty, których nie może zagrać (brak potworów i Field Spelli w talii), więc jego pole zostaje puste.
  const idleDeck={main:[...Array(10).fill(73628505),...Array(10).fill(81439173)],extra:[]}
  const memory={}
  const policy=(state,info)=>{
    const o=state.options,pick=re=>o.find(x=>re.test(x.label))
    if(info.turn%2)return o.find(x=>x.pass)??o[0]
    if(memory.turn!==info.turn){memory.turn=info.turn;memory.done=false}
    if(state.prompt==='SELECT_IDLECMD'){
      const play=memory.done?null:info.turn===2?pick(/^Set potwora/):pick(/^Zmień pozycję/)||pick(/^Normal Summon · (?!Rescue)/)
      if(play){if(!/^Zmień/.test(play.label))memory.done=true;return play}
      return pick(/Battle Phase/)||pick(/Zakończ/)
    }
    if(state.prompt==='SELECT_BATTLECMD')return pick(/^Atak/)||pick(/Zakończ/)
    if(state.prompt==='SELECT_CHAIN')return o.find(x=>x.pass)??o[0]
    return o[0]
  }
  const seen=[]
  const r=playGame({ai:idleDeck,player:'demo',seed:3,lines:[],policy,onState(state,game){seen.push([game.info().turn,game.info().lp[0],game.view()?.ai.hand])}})
  assert.deepEqual([r.state,r.info.end,r.info.winner,r.info.lp[0]],[{status:'handed',issue:null},'win',1,0])
  const mine=r.log.filter(e=>e.rival).map(e=>e.turn+' '+e.label)
  assert.ok(mine.some(l=>/^2 Set potwora · /.test(l)),'set')
  assert.ok(mine.some(l=>/^4 Zmień pozycję · /.test(l)),'pozycja')
  assert.ok(mine.filter(l=>/^\d+ Atak · /.test(l)).length>=3,'ataki')
  // Każdy atak szedł w puste pole, więc LP AI spadały bez wyboru celu.
  assert.ok(!mine.some(l=>/Wybierz/.test(l)))
  assert.ok(seen.some(([turn,lp])=>turn===4&&lp<8000&&lp>0))
  // AI dobiera i nic nie zagrywa: w End Phase tury 5 odrzuca siódmą kartę (jawnie, na cmentarz) i wraca do 6 kart w ręce.
  assert.ok(r.log.some(e=>!e.rival&&e.turn===5&&/^Wybierz · /.test(e.label)))
  assert.ok(r.info.turn>=6&&seen.filter(([turn])=>turn>=6).every(([,,hand])=>hand===6))
  assert.deepEqual(r.unhandled,{})
})
// Kto zaczyna. Silnik daje turę 1 stronie 0, więc gdy zaczyna gracz, AI siada na drugim miejscu, a komunikaty są odbijane.
test('Kto zaczyna: wybór albo powtarzalne losowanie z ziarna, odbicie stron w komunikatach',()=>{
  assert.deepEqual([firstTurn('ai',5),firstTurn('player',5)],['ai','player'])
  const drawn=Array.from({length:200},(_,seed)=>firstTurn('random',seed))
  assert.deepEqual(drawn,Array.from({length:200},(_,seed)=>firstTurn('random',seed)))
  const share=drawn.filter(x=>x==='player').length
  assert.ok(share>70&&share<130&&drawn.every(x=>x==='ai'||x==='player'))
  assert.deepEqual(mirror({player:0,card:{controller:1,location:4,sequence:2},amount:3n,list:[{owner:1,code:7}],value:1,triggering_controller:0,winner:2}),
    {player:1,card:{controller:0,location:4,sequence:2},amount:3n,list:[{owner:0,code:7}],value:1,triggering_controller:1,winner:2})
  assert.throws(()=>createTraining({ai:demo,player,seed:1,library:[],turns:4,first:'ja'}),/invalid-settings/)
})
test('Zaczyna gracz: tura 1 bez dobierania i bez Battle Phase, AI odpowiada w niej z ręki, potem gra turę 2 z dobraniem i walką',()=>{
  const mine=[],hands=[]
  const r=playGame({ai:'toon',player:'demo',seed:1,first:'player',onState(state,game){
    const i=game.info()
    if(state.status==='reaction'&&i.turn===1){
      assert.equal(i.active,1)
      mine.push(state)
    }
    if(state.status==='reaction')hands.push([i.turn,game.view().ai.hand,game.view().ai.deck])
  }})
  assert.deepEqual([r.state,r.info.end,r.info.first,r.info.drawn],[{status:'handed',issue:null},'win','player',false])
  const idle=mine.filter(s=>s.prompt==='SELECT_IDLECMD')
  assert.ok(idle.length&&idle[0].hand.length===5)
  assert.ok(mine.every(s=>!s.options.some(o=>/Battle Phase/.test(o.label))))
  // AI nie ma tury 1, ale ma w niej okno reakcji: odpowiedź z ręki jest w przebiegu i w reakcjach.
  assert.ok(r.log.some(e=>e.rival&&e.turn===1)&&r.log.some(e=>!e.rival&&e.turn===1&&e.against))
  assert.ok(r.replies.some(x=>x.turn===1))
  // Tura 2 należy do AI: dobiera kartę (talia AI maleje o jedną między turą 1 a pierwszym stanem tury 3), gra linię i atakuje.
  const deck1=hands.find(h=>h[0]===1)[2],deck3=hands.find(h=>h[0]===3)[2]
  assert.ok(deck3<deck1)
  assert.ok(r.lines.length&&r.lines.every(l=>l.turn%2===0)&&r.lines[0].executed>0)
  assert.ok(r.log.some(e=>!e.rival&&e.turn===2&&/^Atak · /.test(e.label)))
  assert.deepEqual(r.unhandled,{})
  // Losowanie: wynik zależy tylko od ziarna i jest oznaczony jako wylosowany.
  const a=playGame({ai:'demo',player:'toon',seed:4,first:'random'}),b=playGame({ai:'demo',player:'toon',seed:1,first:'random'})
  assert.deepEqual([a.info.first,a.info.drawn,b.info.first,b.info.drawn],[firstTurn('random',4),true,firstTurn('random',1),true])
  assert.notEqual(a.info.first,b.info.first)
  assert.deepEqual([a.state,b.state],[{status:'handed',issue:null},{status:'handed',issue:null}])
})
test('Pełne gry w obu układach startu: każda kończy się wynikiem, bez nieobsłużonych pytań',()=>{
  const t=playSet([3,6],undefined,undefined,undefined,'player')
  assert.deepEqual([t.games,t.stopped,t.result,t.limit,t.unhandled,t.issues],[4,0,4,0,{},[]])
})
// Nowa logika AI (sim-ai.js): czyste funkcje na sztucznych stanach, potem pełne gry AI kontra AI.
const atk=(id,attack,direct)=>({id,attack,...(direct?{direct:true}:{})})
const foe=(sequence,position,attack,defense)=>({sequence,position,attack,defense})
test('Plan ataków: najpierw atak otwierający drogę, potem bezpośrednie; bez tracenia potworów bez powodu',()=>{
  // Silniejszy potwór zdejmuje jedynego obrońcę, słabszy idzie bezpośrednio: reguła „silniejszy w słabszego” zatrzymałaby słabszego.
  const plan=battlePlan([atk(0,1000),atk(1,2500)],[foe(2,1,2000,0)],{lp:8000})
  assert.deepEqual(plan.moves,[{id:1,target:2,blind:false},{id:0,target:null,blind:false}])
  assert.deepEqual([plan.damage,plan.kills,plan.losses,plan.lethal],[1500,1,0,false])
  // Atak w silniejszego potwora nie wchodzi do planu, a w obronę z wyższym DEF też nie.
  assert.deepEqual(battlePlan([atk(0,1500)],[foe(0,1,2000,0),foe(1,4,0,1600)]).moves,[])
  // Obrońca w pozycji obronnej: zniszczenie bez obrażeń, potem atak bezpośredni drugim potworem.
  assert.deepEqual(battlePlan([atk(0,1800),atk(1,1700)],[foe(3,4,3000,1500)]).moves.map(m=>m.target),[3,null])
  // Zakryty potwór: atak dopiero od progu strategii, a obrażenia po takim ataku nie liczą się jako pewne zabójstwo.
  assert.deepEqual(battlePlan([atk(0,1400)],[{sequence:1,position:8}],{w:STRATEGIES.control}).moves,[])
  const blind=battlePlan([atk(0,2100),atk(1,3000)],[{sequence:1,position:8}],{lp:3000,w:STRATEGIES.control})
  assert.deepEqual([blind.moves.length,blind.damage,blind.lethal],[2,3000,false])
  // Potwór z atakiem bezpośrednim omija obrońców.
  assert.deepEqual(battlePlan([atk(0,1200,true)],[foe(0,1,3000,0)]).moves,[{id:0,target:null,blind:false}])
})
test('Zabójstwo i obrona: suma legalnych ataków na LP rywala, obrażenia grożące AI w następnej turze',()=>{
  // Wymiana przy równym ATK otwiera drogę do zabójstwa: plan obrażeń ją bierze, ostrożna strategia sama z siebie nie.
  const mine=[atk(0,2000),atk(1,1900)],theirs=[foe(0,1,2000,0)]
  const kill=attackPlan(mine,theirs,1900,STRATEGIES.control)
  assert.deepEqual([kill.lethal,kill.why,kill.moves.map(m=>m.target)],[true,'zabójstwo',[0,null]])
  assert.equal(attackPlan(mine,theirs,8000,STRATEGIES.control).lethal,false)
  assert.equal(attackPlan([atk(0,3000),atk(1,2500),atk(2,2500)],[],8000).lethal,true)
  assert.equal(attackPlan([atk(0,3000),atk(1,2500)],[],8000).lethal,false)
  // Obrona: dwa potwory rywala przeciw pustemu polu, jednemu potworowi w ataku i temu samemu w obronie.
  const rival=[foe(0,1,2500,0),foe(1,1,1800,0),{sequence:2,position:8}]
  assert.equal(incomingDamage(rival,[]),4300)
  assert.equal(incomingDamage(rival,[{position:1,attack:1000,defense:2000}]),3300)
  assert.equal(incomingDamage(rival,[{position:4,attack:1000,defense:2000}]),1800)
  assert.equal(incomingDamage([{sequence:0,position:8}],[]),0)
  // Ocena pojedynku: śmierć w następnej turze przeważa każdą inną wartość, zabójstwo także.
  const board={monsters:[],spells:[],hand:[],grave:[],banished:[],facedown:[]}
  const state=o=>({board,mine:[],theirs:rival.slice(0,2),lp:[4000,8000],hand:[3,3],theirOpen:[],theirGrave:[],theirBack:0,battle:false,...o})
  const dead=duelValue(state({})),alive=duelValue(state({mine:[{position:4,attack:1000,defense:2000}]}))
  assert.deepEqual([dead.danger,dead.incoming,alive.danger,alive.incoming],[true,4300,false,1800])
  assert.ok(alive.total>dead.total+20)
  const win=duelValue(state({mine:[{position:1,attack:3000,defense:0},{position:1,attack:3000,defense:0}],theirs:[],lp:[4000,5000],battle:true}))
  assert.ok(win.parts.battle>=1000)
  // LP obu stron i przewaga kart wchodzą do oceny.
  assert.ok(duelValue(state({theirs:[],lp:[8000,2000]})).total>duelValue(state({theirs:[],lp:[2000,8000]})).total)
  assert.ok(duelValue(state({theirs:[],hand:[5,1]})).total>duelValue(state({theirs:[],hand:[1,5]})).total)
})
test('Strategie dają różne decyzje w tym samym stanie: atak kontra wstrzymanie, negacja teraz kontra później',()=>{
  // Ten sam stan walki: wymiana potworów przy równym ATK. Agresja wymienia, Kontrola i Combo nie atakują.
  const mine=[atk(0,2000)],theirs=[foe(0,1,2000,0)]
  const go=id=>{const w=STRATEGIES[id],p=attackPlan(mine,theirs,8000,w);return p.moves.length>0&&p.score>=w.edge}
  assert.deepEqual(['aggro','midrange','control','combo'].map(go),[true,false,false,false])
  // Ten sam atak bezpośredni za 500: Agresja i Midrange atakują, Kontrola czeka na przewagę.
  const poke=id=>{const w=STRATEGIES[id],p=attackPlan([atk(0,500)],[],8000,w);return p.score>=w.edge}
  assert.deepEqual(['aggro','midrange','control'].map(poke),[true,true,false])
  // Ta sama aktywacja rywala (wyszukiwanie, nie pierwsza w turze): Agresja i Midrange negują od razu, Combo i Kontrola trzymają negację.
  const search=activationValue('You can add 1 "X" monster from your Deck to your hand.',{mine:2})
  assert.deepEqual([search.value,search.kind],[2,'wyszukiwanie'])
  assert.deepEqual(['aggro','midrange','control','combo'].map(id=>search.value>=STRATEGIES[id].negate),[true,true,false,false])
  // Efekt usuwający kartę AI przekracza próg każdej strategii, drobny efekt żadnej.
  const removal=activationValue('Target 1 card your opponent controls; destroy that target.',{mine:1})
  const minor=activationValue('This card gains 500 ATK until the end of this turn.',{mine:1})
  for(const id of Object.keys(STRATEGIES)){assert.ok(removal.value>=STRATEGIES[id].negate,id);assert.ok(minor.value<STRATEGIES[id].negate,id)}
  assert.equal(activationValue('Add 1 monster from your Deck to your hand.',{first:true}).kind,'wyszukiwanie startera')
  assert.equal(activationValue('Special Summon 1 Link monster from your Extra Deck.').value,3)
  // Bez własnych kart na polu efekt usuwający nie jest groźny dla AI.
  assert.equal(activationValue('Destroy 1 card your opponent controls.',{mine:0}).value,1)
})
test('Ocena reakcji: odpowiedź musi pasować do sytuacji, a na atak tylko efekt, który go zatrzymuje',()=>{
  // Mind Scan z talii Toon: neguje aktywowane efekty zadeklarowanej karty, ataku nie zatrzyma (błąd z poprzedniej wersji).
  const scan=replyProfile(card(34298391).text)
  assert.equal(replyFits(scan,{attack:true}),false)
  const stop=replyProfile('When an opponent\'s monster declares an attack: Negate the attack.')
  assert.deepEqual([stop.kind,stop.negAttack,replyFits(stop,{attack:true})],['negacja',true,true])
  const wipe=replyProfile('When an opponent\'s monster declares an attack: Destroy all Attack Position monsters your opponent controls.')
  assert.deepEqual([wipe.kind,replyFits(wipe,{attack:true})],['usuwanie',true])
  // Wyłączenie efektów potwora nie zatrzymuje ataku, ale pasuje do aktywacji i przywołania.
  const veil=replyProfile('Target 1 face-up monster your opponent controls; negate its effects until the end of this turn.')
  assert.deepEqual([veil.negEffects,replyFits(veil,{attack:true}),replyFits(veil,{summon:true}),replyFits(veil,{link:{type:0x21}})],[true,false,true,true])
  // Negacja aktywacji działa na to, co wymienia warunek karty.
  const monsterOnly=replyProfile('When your opponent activates a monster effect (Quick Effect): You can negate the activation, and if you do, destroy it.')
  assert.deepEqual([replyFits(monsterOnly,{link:{type:0x21}}),replyFits(monsterOnly,{link:{type:2}}),replyFits(monsterOnly,{link:{type:4}})],[true,false,false])
  const spellTrap=replyProfile('When a Spell/Trap Card is activated: Negate the activation, and if you do, destroy it.')
  assert.deepEqual([replyFits(spellTrap,{link:{type:0x21}}),replyFits(spellTrap,{link:{type:2}}),replyFits(spellTrap,{link:{type:4}})],[false,true,true])
  assert.equal(replyFits(replyProfile('Draw 1 card.'),{attack:true}),false)
})
test('Elastyczne dopasowanie linii: pomija kroki nielegalne teraz, zaczyna od środka i rozpoznaje kartę w innej strefie',()=>{
  const I=M.SELECT_IDLECMD+':',C=M.SELECT_CARD+':'
  const plan=[{id:'x',pass:true},{id:I+'5:100/0/2/0'},{id:C+'200/0/1/0'},{id:I+'0:300/0/2/0'},{id:C+'400/0/1/0'},{id:I+'1:500/0/64/0'}]
  const opt={idleType:String(M.SELECT_IDLECMD)}
  // Pierwsza czynność linii jest już wykonana (karta leży na polu): linia zaczyna się od następnej legalnej czynności.
  assert.deepEqual(matchPlan(plan,0,[I+'0:300/0/2/0',I+'1:500/0/64/0'],{...opt,idle:true}),{index:0,at:3,skipped:3,loose:false})
  // Po kroku nielegalnym szukana jest dalsza czynność tej samej linii.
  assert.deepEqual(matchPlan(plan,3,[I+'1:500/0/64/0'],{...opt,idle:true}),{index:0,at:5,skipped:2,loose:false})
  assert.equal(matchPlan(plan,3,[I+'5:999/0/2/0'],{...opt,idle:true}),null)
  // Karta potrzebna do kroku jest w innej strefie niż przy nagraniu (cmentarz zamiast talii).
  assert.equal(looseKey(C+'200/0/1/0'),looseKey(C+'200/0/16/0'))
  assert.deepEqual(matchPlan(plan,2,[C+'200/0/16/0'],opt),{index:0,at:2,skipped:0,loose:true})
  // W środku czynności dopasowanie nie przeskakuje do następnej czynności linii.
  assert.equal(matchPlan(plan,2,[I+'0:300/0/2/0'],opt),null)
  // Swobodna decyzja nie dopasowuje się do wyboru karty.
  assert.equal(matchPlan(plan,1,[C+'200/0/1/0'],{...opt,idle:true}),null)
})
test('Profil talii i dobór strategii: z listy kart i biblioteki, z uzasadnieniem i ręcznym nadpisaniem',()=>{
  const lookup=id=>cards[id]
  const cards={
    1:{name:'Bijak',type:0x21,attack:2600,text:'This card can attack directly.'},
    2:{name:'Mur',type:0x20004,attack:0,text:'Neither player can Special Summon monsters.'},
    3:{name:'Dziura',type:4,attack:0,text:'When your opponent Summons a monster: Destroy all monsters your opponent controls.'},
    4:{name:'Starter',type:0x21,attack:1200,text:'If this card is Normal Summoned: You can add 1 monster from your Deck to your hand, then you can Link Summon.'},
    5:{name:'Klocek',type:0x11,attack:1500,text:''}}
  const deck=(ids,extra=0)=>({main:ids,extra:Array(extra).fill(5)})
  const aggro=deckProfile(deck([...Array(20).fill(1),...Array(20).fill(5)]),[],lookup)
  assert.deepEqual([aggro.cards,aggro.damage,aggro.traps,aggro.atk],[40,0.5,0,2050])
  assert.equal(pickStrategy(aggro).id,'aggro')
  const stun=deckProfile(deck([...Array(14).fill(2),...Array(10).fill(3),...Array(16).fill(5)]),[],lookup)
  assert.deepEqual([stun.floodgates,stun.traps,pickStrategy(stun).id],[0.35,0.6,'stun'])
  const control=deckProfile(deck([...Array(18).fill(3),...Array(22).fill(5)]),[],lookup)
  assert.equal(pickStrategy(control).id,'control')
  const lines=Array.from({length:6},()=>({picks:Array(40).fill(0),score:21}))
  const combo=deckProfile(deck([...Array(24).fill(4),...Array(16).fill(5)],15),lines,lookup)
  assert.deepEqual([combo.extra,combo.starters,combo.lines,combo.lineLength,combo.lineInteractions,combo.lineTowers],[15,1,6,40,2,1])
  const pick=pickStrategy(combo)
  assert.equal(pick.id,'combo')
  assert.match(pick.reason,/Extra Deck 15 kart/)
  // Profil niejednoznaczny daje strategię domyślną z powodem.
  const plain=pickStrategy(deckProfile(deck(Array(40).fill(5)),[],lookup))
  assert.deepEqual([plain.id,plain.name],['midrange','Midrange'])
  assert.match(plain.reason,/profil niejednoznaczny/)
  // W grze: automatyczne rozpoznanie i ręczne nadpisanie są widoczne w info().
  const auto=createTraining({ai:demo,player,seed:1,library:[],turns:2}),manual=createTraining({ai:demo,player,seed:1,library:[],turns:2,strategy:'aggro',level:'fast'})
  try{
    assert.deepEqual([auto.info().strategy.auto,auto.info().level,typeof auto.info().strategy.reason],[true,'normal','string'])
    assert.deepEqual([manual.info().strategy.id,manual.info().strategy.auto,manual.info().strategy.name,manual.info().level],['aggro',false,'Agresja / OTK','fast'])
    assert.equal(manual.info().strategy.found,auto.info().strategy.id)
  }finally{auto.close();manual.close()}
  assert.throws(()=>createTraining({ai:demo,player,seed:1,library:[],strategy:'szybka'}),/invalid-settings/)
  assert.throws(()=>createTraining({ai:demo,player,seed:1,library:[],level:'max'}),/invalid-settings/)
  assert.ok(Object.values(LEVELS).every(l=>l.runs>0&&l.ms>=1000))
})
test('Nowe AI w silniku: w turze 1 bez linii rozwija pole przeszukiwaniem, po turze 1 gra więcej decyzji z linii niż polityka 3edfd53',()=>{
  // Talia bez linii w bibliotece: stara polityka tylko kończy turę 1, nowe AI szuka od bieżącego stanu i coś zagrywa.
  const turn1=baseline=>{
    const game=createTraining({ai:player,player:demo,seed:3,library:[],turns:1,baseline,untimed:true})
    try{
      let state=game.step()
      while(state.status==='reaction')state=game.answer(state.options.find(o=>o.pass).id)
      return {state,log:game.log(),stats:game.stats().ai,board:game.board()}
    }finally{game.close()}
  }
  const old=turn1(true),fresh=turn1(false)
  assert.deepEqual([old.state,fresh.state],[{status:'handed',issue:null},{status:'handed',issue:null}])
  assert.deepEqual(old.log.map(e=>e.label),['Koniec tury'])
  assert.ok(fresh.stats.searches>=1&&fresh.stats.played>0&&fresh.log.some(e=>e.search))
  assert.ok(fresh.board.monsters.length+fresh.board.spells.length>0)
  // Ta sama gra i to samo ziarno dają ten sam przebieg także z przeszukiwaniem.
  assert.deepEqual(turn1(false).log,fresh.log)
  // Mecz AI kontra AI na tej samej talii: gra kończy się wynikiem, a nowe AI wykonuje po pierwszej turze więcej decyzji z linii.
  const late=(lines,opening)=>lines.filter(l=>l.turn>opening).reduce((n,l)=>n+l.executed,0)
  let mine=0,theirs=0
  for(const seed of [1,2]){
    const r=playMatch({ai:'toon',player:'toon',seed,side:{},rival:{baseline:true}})
    assert.deepEqual([r.state,r.info.end,r.unhandled],[{status:'handed',issue:null},'win',{}])
    assert.equal(r.info.strategy.auto,true)
    mine+=late(r.lines,1);theirs+=late(r.rivalLines,2)
    assert.ok(r.stats.ai.turns>0&&r.stats.rival.searches===0)
  }
  assert.ok(mine>theirs,mine+' vs '+theirs)
})

// Jawne interakcje gracza w symulacjach AI (wary). Scenariusz na prawdziwych kartach z bazy: gracz ma na polu odkrytą Baronne de Fleur
// (jawna negacja, raz na turę), AI ma w ręce Dark Hole (usuwanie) i Pot of Greed (dobieranie). Karty stoją na polu od rozdania (placed).
const BARONNE=84815190,DARK_HOLE=53129443,POT=55144522,CELTIC=91152256,SOLEMN=41420027,JAMMER=77414722,REBORN=83764718
const waryAi={main:[DARK_HOLE,POT,CELTIC,CELTIC,CELTIC,CELTIC,CELTIC],extra:[]}
const openNegate={code:BARONNE,player:1,location:4,sequence:2,position:1}
// Tura 1 AI. answer: którą opcję wybiera gracz w oknie reakcji (domyślnie pas). untimed: sprawdzenia i przeszukiwania kończy limit
// kopii i rozgrywek, nie zegar, więc porównania przebiegów i liczby rozgrywek nie zależą od obciążenia maszyny.
function waryTurn({wary,placed=[openNegate],deck=Array(20).fill(CELTIC),seed=7,answer=()=>null}){
  const game=createTraining({ai:waryAi,player:{main:deck,extra:[]},seed,library:[],turns:1,wary,placed,untimed:true})
  try{
    game.begin()
    const hand=game.peek().hand,offered=new Set()
    let state=game.step()
    for(let n=0;n<40&&state.status==='reaction';n++){
      for(const o of state.options)if(o.code)offered.add(o.code)
      state=game.answer((answer(state)??state.options.find(o=>o.pass)).id)
    }
    return {state,hand,offered,log:game.log(),labels:game.log().filter(e=>!e.rival&&!e.drafted).map(e=>e.label),stats:game.stats().ai,view:game.view(),fault:game.fault()}
  }finally{game.close()}
}
test('Jawne interakcje: z opcji łańcucha rywala zostają tylko karty, które AI widzi',()=>{
  const at=(code,location,position,controller=1)=>({code,controller,location,sequence:0,position,description:0n})
  const m={type:M.SELECT_CHAIN,player:1,forced:false,selects:[at(14558127,2,0),at(SOLEMN,8,8),at(BARONNE,4,1),at(JAMMER,8,10),at(CELTIC,16,1),at(CELTIC,32,5),at(CELTIC,32,10),at(POT,1,8),at(BARONNE,64,8),at(BARONNE,4,8),at(CELTIC,4,1,0)]}
  assert.deepEqual(openReplies(m).map(x=>[x.c.code,x.c.location,x.index]),[[BARONNE,4,2],[CELTIC,16,4],[CELTIC,32,5]])
  assert.deepEqual(openReplies({type:M.SELECT_CHAIN,player:1,selects:[]}),[])
})
test('Jawne interakcje: przy tej samej informacji jawnej AI decyduje tak samo dla różnych rąk i zakrytych kart gracza',()=>{
  const set=code=>({code,player:1,location:8,sequence:1,position:8})
  // Ta sama jawna Baronne, jedna zakryta karta i pięć kart w ręce; różni się tylko to, czego AI nie widzi.
  const variants=[
    {deck:Array(20).fill(CELTIC),placed:[openNegate,set(SOLEMN)]},
    {deck:Array(20).fill(14558127),placed:[openNegate,set(JAMMER)]},
    {deck:Array(20).fill(97268402),placed:[openNegate,set(REBORN)]}]
  const runs=variants.map(v=>waryTurn({wary:true,...v}))
  for(const r of runs){
    assert.deepEqual([r.state,r.fault],[{status:'handed',issue:null},null])
    assert.ok(r.stats.waryChecks>0&&r.stats.warySims>2)
    assert.deepEqual(r.labels,runs[0].labels)
    assert.equal(r.view.you.hand,runs[0].view.you.hand)
  }
  assert.deepEqual(runs[0].hand,runs[1].hand)
  // Sprawdzian samego scenariusza: silnik naprawdę oferuje graczowi zakrytą kontrę, więc w kopii pojedynku jest co odfiltrować.
  assert.ok(runs[0].offered.has(SOLEMN)&&runs[0].offered.has(BARONNE)&&runs[1].offered.has(JAMMER))
  assert.ok(!runs[2].offered.has(REBORN))
  // Wpisy AI o tym rozumowaniu wymieniają wyłącznie jawne karty: żadnej z ręki ani zakrytych kart gracza.
  for(const r of runs)for(const e of r.log.filter(e=>e.thought))for(const hidden of ['Solemn','Magic Jammer','Ash Blossom','Effect Veiler','Monster Reborn'])assert.ok(!e.label.includes(hidden),e.label)
})
test('Jawne interakcje: AI wabi jawną negację tańszą aktywacją, a bez przełącznika gra jak dotąd',()=>{
  const old=waryTurn({wary:false}),fresh=waryTurn({wary:true})
  assert.deepEqual(old.hand.slice().sort(),fresh.hand.slice().sort())
  assert.ok(old.hand.includes(DARK_HOLE)&&old.hand.includes(POT))
  // Bez przełącznika: najpierw cenniejsza aktywacja (usuwanie), potem dobieranie; żadnych kopii pojedynku na najgorszy przypadek.
  assert.deepEqual(old.labels,['Aktywuj · Dark Hole','Aktywuj · Pot of Greed','Koniec tury'])
  assert.deepEqual([old.stats.waryChecks,old.stats.warySims,old.stats.waryBaits],[0,0,0])
  // Z przełącznikiem: najpierw tańsza aktywacja, potem usuwanie; wpis w przebiegu pojawia się po aktywacji przynęty i wymienia jawną kartę gracza.
  const acts=fresh.labels.filter(l=>l.startsWith('Aktywuj'))
  assert.deepEqual(acts,['Aktywuj · Pot of Greed','Aktywuj · Dark Hole'])
  const said=fresh.log.findIndex(e=>e.thought&&e.label.startsWith('AI wabi negację'))
  assert.equal(fresh.log[said].label,'AI wabi negację: najpierw Pot of Greed (spodziewa się odpowiedzi: Baronne de Fleur)')
  assert.ok(said>fresh.log.findIndex(e=>e.label==='Aktywuj · Pot of Greed'))
  assert.ok(fresh.stats.waryBaits===1&&fresh.stats.warySims>2)
  // Ten sam stan i to samo ziarno dają ten sam przebieg.
  assert.deepEqual(waryTurn({wary:true}).log,fresh.log)
  // Gracz, który neguje pierwszą aktywację: bez przełącznika traci na tym AI (Dark Hole zanegowany, Baronne zostaje),
  // z przełącznikiem negacja schodzi na przynętę i Dark Hole czyści pole gracza.
  const negate=state=>state.options.find(o=>o.code===BARONNE)
  const hit=waryTurn({wary:false,answer:negate}),lured=waryTurn({wary:true,answer:negate})
  assert.deepEqual([hit.state,lured.state],[{status:'handed',issue:null},{status:'handed',issue:null}])
  assert.equal(hit.view.you.m[2]?.[0],BARONNE)
  assert.ok(lured.view.you.m.every(c=>!c)&&lured.view.you.grave.includes(BARONNE))
})
test('Jawne interakcje: bez jawnych kart gracza przełącznik nie zmienia przebiegu ani kosztu',()=>{
  const old=waryTurn({wary:false,placed:[]}),fresh=waryTurn({wary:true,placed:[]})
  assert.deepEqual(fresh.log,old.log)
  assert.deepEqual([fresh.stats.waryChecks,fresh.stats.warySims,fresh.stats.waryMs],[0,0,0])
  assert.equal(fresh.stats.runs,old.stats.runs)
  // Zakryta karta gracza nie jest jawną interakcją: nadal bez zmian.
  const back=[{code:SOLEMN,player:1,location:8,sequence:1,position:8}]
  const a=waryTurn({wary:false,placed:back}),b=waryTurn({wary:true,placed:back})
  assert.deepEqual(b.labels,a.labels)
  assert.equal(b.stats.warySims,0)
})
// Deklaracje silnika: nazwa karty z filtrem opcode (Mind Scan), typ i atrybut.
const MIND=34298391,TOC=89997728,TOON_GOBLIN=15270885,FOOLISH=81439173
const NOT_NORMAL=[16n,O.ISTYPE,O.NOT]
test('Deklaracja nazwy: filtr opcode, wyszukiwarka po całej bazie i odpowiedź do silnika',()=>{
  const m={type:M.ANNOUNCE_CARD,player:0,opcodes:NOT_NORMAL}
  // Filtr Mind Scan: wszystko poza potworami Normalnymi; karta z łańcucha odpada przez ISCODE NOT AND.
  assert.equal(announceMatch(card(CELTIC),NOT_NORMAL),false)
  assert.equal(announceMatch(card(ash),NOT_NORMAL),true)
  assert.equal(announceMatch(card(ash),[...NOT_NORMAL,BigInt(ash),O.ISCODE,O.NOT,O.AND]),false)
  assert.equal(announceMatch(card(FOOLISH),[...NOT_NORMAL,BigInt(ash),O.ISCODE,O.NOT,O.AND]),true)
  // Atrybut, typ potwora, archetyp i arytmetyka na stosie.
  assert.equal(announceMatch(card(ash),[BigInt(card(ash).attribute),O.ISATTRIBUTE]),true)
  assert.equal(announceMatch(card(ash),[BigInt(card(ash).attribute)<<1n,O.ISATTRIBUTE]),false)
  assert.equal(announceMatch(card(ash),[O.GETRACE,card(ash).race,O.BAND]),true)
  assert.equal(announceMatch(card(TOC),[0x62n,O.ISSETCARD]),true)
  assert.equal(announceMatch(card(FOOLISH),[0x62n,O.ISSETCARD]),false)
  assert.equal(announceMatch(card(FOOLISH),[O.GETCODE,BigInt(FOOLISH),O.SUB,O.NOT]),true)
  assert.equal(announceMatch(null,NOT_NORMAL),false)
  // Odpowiedź do silnika tylko dla nazwy dopuszczonej przez filtr.
  assert.deepEqual(declareStep(m,ash),{label:'Zadeklaruj · Ash Blossom & Joyous Spring',response:{type:R.ANNOUNCE_CARD,card:ash}})
  assert.equal(declareStep(m,CELTIC),null)
  assert.equal(declareStep(m,999999999),null)
  assert.equal(declareStep({...m,type:M.ANNOUNCE_NUMBER},ash),null)
  // Wyszukiwarka: cała baza, bez wielkości liter, kilka słów, tylko nazwy dopuszczone przez filtr.
  const found=declareNames(NOT_NORMAL,'ASH bloss')
  assert.deepEqual(found[0],{id:ash,name:'Ash Blossom & Joyous Spring'})
  assert.ok(declareNames(NOT_NORMAL,'mind scan').some(x=>x.id===MIND))
  assert.ok(!declareNames(NOT_NORMAL,'celtic guard').some(x=>x.id===CELTIC))
  assert.ok(declareNames([16n,O.ISTYPE],'celtic guard').some(x=>x.id===CELTIC))
  assert.ok(declareNames(NOT_NORMAL,'dark',8).length===8)
  assert.deepEqual(declareNames(NOT_NORMAL,''),[])
  assert.deepEqual(declareNames(NOT_NORMAL,'zzzqqq'),[])
  // Karta spoza talii (dodatek BETB, kod z zapowiedzi) też jest w wyszukiwarce, raz i pod oficjalnym kodem.
  assert.deepEqual(declareNames(NOT_NORMAL,'skyborne blue cularsaw'),[{id:51307986,name:'Skyborne Blue Cularsaw'}])
  // Zapis w linii: indeks opcji albo minus kod karty.
  assert.ok([0,255,-ash].every(pickOk)&&![256,1.5,-(2**48),'1'].some(pickOk)&&pickOk(-(2**48-1)))
  // Solver i stare linie: jedna opcja domyślna pod indeksem 0; nazwa z zapisu dołącza jako druga i wraca przez optionAt.
  const legacy=choices(m,player)
  assert.equal(legacy.length,1)
  assert.equal(legacy[0].response.card,player.main.find(id=>!(card(id).type&16)))
  assert.deepEqual(choices(m,player,declareStep(m,FOOLISH)).map(c=>c.response.card),[legacy[0].response.card,FOOLISH])
  assert.equal(choices(m,player,{response:{type:R.ANNOUNCE_CARD,card:CELTIC}}).length,1)
  assert.deepEqual(optionAt(m,legacy,-FOOLISH),declareStep(m,FOOLISH))
  assert.equal(optionAt(m,legacy,0),legacy[0])
  assert.equal(optionAt(m,legacy,-CELTIC),undefined)
  assert.equal(optionAt({...m,player:1},legacy,-FOOLISH),undefined)
})
test('Deklaracja nazwy przez AI: najczęściej widziana jawna karta rywala, nigdy pierwsza karta własnej talii bez powodu',()=>{
  const m={type:M.ANNOUNCE_CARD,player:0,opcodes:NOT_NORMAL},rabbit=45536531
  assert.equal(player.main[0]===rabbit||player.main.includes(rabbit),true)
  // Rywal pokazał Baronne (na polu, liczona podwójnie) i raz aktywował Dark Hole.
  assert.equal(declareGuess(m,player,new Map([[DARK_HOLE,1],[BARONNE,2]])).response.card,BARONNE)
  // Potwór Normalny rywala nie przechodzi przez filtr, więc zostaje następna jawna karta.
  assert.equal(declareGuess(m,player,new Map([[CELTIC,5],[DARK_HOLE,1]])).response.card,DARK_HOLE)
  // Przy remisie karta, której AI samo nie gra, przed kartą z własnej talii.
  assert.equal(declareGuess(m,player,new Map([[rabbit,2],[BARONNE,2]])).response.card,BARONNE)
  // Bez jawnych kart rywala: odpowiedź z ręki z własnej talii (handtrap), nie Funny Dark Rabbit.
  const blind=declareGuess(m,player).response.card
  assert.notEqual(blind,rabbit)
  assert.match(card(blind).text,/Quick Effect|opponent/)
  assert.ok(player.main.includes(blind))
  // Talia bez takiej karty: pierwsza dopuszczona; nic dopuszczonego: brak kroku.
  assert.equal(declareGuess(m,{main:[CELTIC,DARK_HOLE,POT],extra:[]}).response.card,DARK_HOLE)
  assert.equal(declareGuess(m,{main:[CELTIC],extra:[]}),null)
  assert.deepEqual(declareSeen(m,new Map([[POT,1],[CELTIC,9],[BARONNE,3]])),[BARONNE,POT])
})
test('Deklaracja typu i atrybutu: lista dostępnych wartości zamiast odpowiedzi domyślnej',()=>{
  const race=playerChoices({type:M.ANNOUNCE_RACE,player:1,count:1,available:6n},player)
  assert.deepEqual(race.map(c=>[c.label,c.response]),[['Typ · Spellcaster',{type:R.ANNOUNCE_RACE,races:[2n]}],['Typ · Fairy',{type:R.ANNOUNCE_RACE,races:[4n]}]])
  const attr=choices({type:M.ANNOUNCE_ATTRIB,player:0,count:1,available:0x30},player)
  assert.deepEqual(attr.map(c=>[c.label,c.response]),[['Atrybut · LIGHT',{type:R.ANNOUNCE_ATTRIB,attributes:[16]}],['Atrybut · DARK',{type:R.ANNOUNCE_ATTRIB,attributes:[32]}]])
  // Kilka wartości naraz: pierwszy legalny zestaw, jak dotychczasowa odpowiedź domyślna.
  const two=choices({type:M.ANNOUNCE_ATTRIB,player:0,count:2,available:7},player)
  assert.deepEqual(two.map(c=>c.response),[defaultResponse({type:M.ANNOUNCE_ATTRIB,player:1,count:2,available:7})])
  assert.equal(two[0].label,'Atrybut · EARTH + WATER')
  assert.deepEqual(choices({type:M.ANNOUNCE_RACE,player:0,count:3,available:3n},player),[])
  // Liczba: gracz dostaje każdą wartość osobno.
  assert.deepEqual(playerChoices({type:M.ANNOUNCE_NUMBER,player:1,options:[1n,2n,3n]},player).map(c=>c.label).sort(),['Liczba · 1','Liczba · 2','Liczba · 3'])
})
test('Mind Scan w silniku: zadeklarowana nazwa spoza opcji domyślnej jest przyjęta, a aktywacja tej karty zanegowana',()=>{
  const placed=[{code:MIND,player:0,location:8,sequence:0,position:1},{code:TOC,player:0,location:16,position:5},{code:TOON_GOBLIN,player:0,location:16,position:5}]
  const seen=[]
  const duel=duelSteps(player,[FOOLISH,TOC],{placed,onMessages:ms=>seen.push(...ms)})
  let declared=false,asked=null
  try{
    let v=duel.next()
    for(let n=0;n<40&&!v.done;n++){
      const m=v.value.msg,opts=choices(m,player)
      let step
      if(m.type===M.ANNOUNCE_CARD){
        asked=m
        // Opcja domyślna solvera to inna karta; gracz deklaruje Foolish Burial.
        assert.notEqual(opts[0].response.card,FOOLISH)
        step=declareStep(m,FOOLISH);declared=true
      }else if(m.type===M.SELECT_IDLECMD){
        if(seen.some(x=>x.type===M.CHAIN_DISABLED))break
        step=opts.find(o=>o.label===(declared?'Aktywuj · Foolish Burial':'Aktywuj · Mind Scan'))
      }else step=opts.find(o=>o.label==='Pas'||o.label==='Przeciwnik pasuje')??opts[0]
      assert.ok(step,'brak kroku przy '+M[m.type])
      v=duel.next(step.response)
    }
  }finally{duel.return()}
  assert.ok(asked&&announceMatch(card(FOOLISH),asked.opcodes)&&!announceMatch(card(CELTIC),asked.opcodes))
  assert.ok(!seen.some(m=>m.type===M.RETRY))
  // Silnik pokazuje zadeklarowaną nazwę na Mind Scan i neguje aktywację karty o tej nazwie.
  assert.ok(seen.some(m=>m.type===M.CARD_HINT&&Number(m.description)===FOOLISH&&m.location===8))
  const chained=seen.filter(m=>m.type===M.CHAINING).map(m=>m.code)
  assert.deepEqual(chained,[MIND,FOOLISH])
  assert.equal(seen.filter(m=>m.type===M.CHAIN_DISABLED).length,1)
  // Foolish Burial nie wysłał nic z talii: w cmentarzu tylko karty scenariusza i sam czar.
  assert.ok(seen.findIndex(m=>m.type===M.CHAIN_DISABLED)>seen.findLastIndex(m=>m.type===M.CHAINING))
})
test('Mind Scan w treningu: gracz dostaje pytanie o nazwę, silnik przyjmuje deklarację, a zadeklarowana karta AI nie działa',()=>{
  const placed=[{code:MIND,player:1,location:8,sequence:0,position:1},{code:TOC,player:1,location:16,sequence:0,position:5},{code:TOON_GOBLIN,player:1,location:16,sequence:1,position:5}]
  function turn(name,first='ai'){
    const game=createTraining({ai:waryAi,player:{main:Array(20).fill(CELTIC),extra:[]},seed:7,library:[],turns:first==='ai'?1:2,placed,first})
    try{
      game.begin()
      let state=game.step(),used=false,prompt=null,held=null
      for(let n=0;n<80&&state.status==='reaction';n++){
        if(state.declare){
          prompt=state
          held=game.view().ai.cards
          assert.equal(state.prompt,'ANNOUNCE_CARD')
          assert.deepEqual(game.declaring().map(String),state.declare.opcodes)
          // Tylko nazwy dopuszczone przez filtr silnika; błędna nazwa nie zamyka pytania.
          assert.throws(()=>game.declare(CELTIC),/invalid-answer/)
          assert.throws(()=>game.declare(123),/invalid-answer/)
          assert.throws(()=>game.step(),/not-ready/)
          state=game.declare(name)
          assert.equal(game.declaring(),null)
          continue
        }
        const mind=name&&!used&&active(game,first)&&state.options.find(o=>o.code===MIND)
        if(mind)used=true
        state=game.answer((mind||state.options.find(o=>o.pass)||state.options.find(o=>/Zakończ/.test(o.label))||state.options[0]).id)
      }
      return {state,prompt,held,log:game.log(),view:game.view(),fault:game.fault(),unhandled:game.unhandled()}
    }finally{game.close()}
  }
  // Mind Scan używamy w turze AI (w jej oknach łańcucha).
  const active=(game,first)=>game.info().active===0
  const pot=turn(POT),hole=turn(DARK_HOLE),none=turn(null)
  for(const r of [pot,hole,none])assert.deepEqual([r.state,r.fault,r.unhandled],[{status:'handed',issue:null},null,{}])
  // Pytanie: filtr dla wyszukiwarki. Mind Scan leży odkryty przy kartach „Toon” w cmentarzu gracza, więc silnik zgłasza rękę AI
  // jako jawną i skróty to wyłącznie karty z tej odkrytej ręki (nic z talii gracza, nic spoza ręki).
  assert.ok(pot.held.length>0&&pot.held.every(Boolean))
  assert.ok(pot.prompt.options.length>0&&pot.prompt.options.every(o=>pot.held.includes(o.code)))
  assert.ok(pot.prompt.declare.opcodes.every(x=>/^\d+$/.test(x)))
  assert.equal(none.prompt,null)
  // Przebieg pokazuje wybraną nazwę jako krok gracza.
  const said=r=>r.log.find(e=>e.rival&&e.note?.k==='d')
  assert.deepEqual([said(pot).label,said(pot).note.c,said(pot).codes],['Zadeklaruj · Pot of Greed',POT,[POT]])
  assert.equal(explainStep(said(pot).label,said(pot).note,card).text,'Zadeklaruj nazwę · Pot of Greed')
  assert.equal(said(hole).note.c,DARK_HOLE)
  // Skutek: przy zadeklarowanym Pot of Greed AI nie dobiera z niego kart; przy innej nazwie i bez deklaracji dobiera dwie.
  assert.equal(none.view.ai.deck,hole.view.ai.deck)
  assert.equal(pot.view.ai.deck,none.view.ai.deck+2)
  // Ta sama deklaracja, gdy gracz siedzi w silniku na pierwszym miejscu (odbicie stron): silnik ją przyjmuje.
  const swapped=turn(POT,'player')
  assert.deepEqual([swapped.state,swapped.fault],[{status:'handed',issue:null},null])
  assert.equal(said(swapped)?.note.c,POT)
  // Skróty: karta AI aktywowana wcześniej w tej grze wraca jako gotowa opcja deklaracji (nie w tym samym łańcuchu: tam filtr ją wyklucza).
  const game=createTraining({ai:waryAi,player:{main:Array(20).fill(CELTIC),extra:[]},seed:7,library:[],turns:3,placed})
  try{
    game.begin()
    let state=game.step(),shortcut=null
    for(let n=0;n<200&&state.status==='reaction'&&!shortcut;n++){
      if(state.declare){shortcut=state;break}
      const seenPot=game.log().some(e=>!e.rival&&e.label==='Aktywuj · Pot of Greed')
      const mind=seenPot&&!state.chain.length&&state.options.find(o=>o.code===MIND)
      state=game.answer((mind||state.options.find(o=>o.pass)||state.options.find(o=>/Zakończ/.test(o.label))||state.options[0]).id)
    }
    assert.ok(shortcut,'brak pytania o nazwę po aktywacji AI')
    const o=shortcut.options.find(x=>x.code===POT)
    assert.ok(o&&o.label==='Zadeklaruj · Pot of Greed'&&o.note.k==='d')
    game.answer(o.id)
    assert.equal(game.fault(),null)
    assert.equal(game.log().findLast(e=>e.rival&&e.note?.k==='d').note.c,POT)
  }finally{game.close()}
})

// Budowanie pola w turze AI: wybór linii po wartości pola z kopii pojedynku, granie do wyczerpania i limit czasu liczony z czasu myślenia.
// untimed: przeszukiwania kończy limit rozgrywek i decyzji, nie zegar ścienny, więc wynik nie zależy od obciążenia maszyny;
// przerwy między krokami idą po zegarze wirtualnym (now), który stoi w trakcie decyzji AI.
// Ręka AI w ziarnie 22 zawiera Tri-Brigade Fraktall; gracz pasuje. Interakcje liczone z samego pola (bez ręki AI).
const fieldCount=board=>boardEffects({...board,hand:[]},card).interactions.length
function fraktallLines(){
  const oracle=drive(ai,opening)
  const {picks}=lesson(ai,opening,{steps:oracle.steps,board:oracle.next.board})
  const hand=manualLine(ai,opening,picks).line
  const manual={key:'manual',opening:hand.opening,picks:hand.picks,score:10*fieldCount(oracle.next.board),source:hand.source,field:fieldCount(oracle.next.board)}
  const deep=discover(ai,opening,{budget:1,method:'deep'}).lines
  // Linie solvera 0.8 i 1.3: pełne pole, drugie w kolejności i pole pośrednie.
  const solver=[discover(ai,opening,{budget:1,depth:12}).lines[0],deep[0],deep[1],deep[Math.floor(deep.length/2)]].filter(Boolean).map((raw,i)=>{
    const l=lesson(ai,opening,raw)
    return {key:'solver'+i,opening:l.opening,picks:l.picks,score:10*fieldCount(raw.board),field:fieldCount(raw.board)}
  })
  return {manual,solver}
}
function buildTurn(library,more={},onStep){
  const game=createTraining({ai,player,seed:22,library,untimed:true,...more})
  try{
    let state=game.begin()
    for(let n=0;n<2000&&state.status!=='handed'&&state.status!=='unsupported';n++){
      state=state.status==='reaction'?game.answer(state.options.find(o=>o.pass).id,true):game.step(true)
      onStep?.()
    }
    const trace=game.trace()
    return {state,field:fieldCount(game.board()),lines:game.lines(),log:game.log().map(e=>e.label),cut:trace.some(e=>e.ev==='leave'&&e.why==='limit')||trace.some(e=>e.ev==='end'&&e.tired),stats:game.stats().ai}
  }finally{game.close()}
}
test('Budowanie pola: z ręką z Tri-Brigade Fraktall AI kończy turę 1 polem nie gorszym niż linia ręczna, a z samymi liniami solvera nie gorszym niż najlepsza z nich',()=>{
  const {manual,solver}=fraktallLines()
  const best=Math.max(...solver.map(l=>l.field))
  assert.ok(manual.field>=5&&best>=1&&manual.field>best,[manual.field,best].join())
  // Biblioteka z linią ręczną i liniami solvera (także krótką i do pola pośredniego): AI bierze linię dającą najlepsze pole.
  const full=buildTurn([...solver,manual])
  assert.deepEqual(full.state,{status:'handed',issue:null})
  assert.equal(full.lines[0].line.key,'manual')
  assert.ok(full.field>=manual.field,full.field+' < '+manual.field)
  // Sama biblioteka solvera: pole nie gorsze niż najlepsza linia solvera dla tej ręki, także gdy krótka linia stoi w bibliotece pierwsza.
  const only=buildTurn(solver)
  assert.deepEqual(only.state,{status:'handed',issue:null})
  assert.ok(only.field>=best,only.field+' < '+best)
  // Wersja odniesienia (4510f1c) na tej samej bibliotece nie jest lepsza.
  assert.ok(only.field>=buildTurn(solver,{previous:true}).field)
})
test('Budowanie pola: przerwy między pokazanymi krokami (animacje, czekanie na gracza) nie skracają tury AI',()=>{
  const {manual}=fraktallLines()
  // Zegar wirtualny: każdy pokazany krok trwa na nim 2 s, więc tura zajmuje kilka minut, a limit czasu tury to 6,5 s czasu myślenia.
  let skew=0
  const now=()=>skew
  const quick=buildTurn([manual])
  const slow=buildTurn([manual],{now},()=>{skew+=2000})
  assert.equal(slow.cut,false)
  assert.deepEqual(slow.log,quick.log)
  assert.ok(slow.field>=manual.field)
  // Wersja odniesienia liczyła zegar od początku tury i ucinała linię.
  skew=0
  const before=buildTurn([manual],{previous:true,now},()=>{skew+=2000})
  assert.equal(before.cut,true)
  assert.ok(before.field<slow.field,before.field+' vs '+slow.field)
})
test('Budowanie pola na talii Toon (ziarna 10 i 13): przerwy między krokami nie zmieniają pola, a pole po turze nie jest gorsze niż po ukończonej pierwszej linii',async()=>{
  // Kopie z pamięci tylko dla czasu testu: gra jest ta sama (plan-world.test.js).
  await spareCores(2)
  const toon=decks.toon,lines=library('toon')
  const turn=(seed,more={},onStep)=>{
    const game=createTraining({ai:toon,player:decks.demo,seed,library:lines,first:'ai',untimed:true,reuse:true,...more})
    try{
      let state=game.begin(),first=null
      for(let n=0;n<2000&&state.status!=='handed'&&state.status!=='unsupported';n++){
        state=state.status==='reaction'?game.answer(state.options.find(o=>o.pass).id,true):game.step(true)
        // Pole w chwili, gdy pierwsza linia tury została ukończona.
        if(first==null&&game.lines()[0]?.end==='complete')first=fieldCount(game.board())
        onStep?.()
      }
      const trace=game.trace()
      return {state,first,field:fieldCount(game.board()),cut:trace.some(e=>e.ev==='leave'&&e.why==='limit')||trace.some(e=>e.ev==='end'&&e.tired)}
    }finally{game.close()}
  }
  for(const seed of [10,13]){
    let skew=0
    // Linia z dobraniem dochodzi do końca bez przeliczania tylko przy znanym układzie talii (fair:false).
    const known={fair:false},quick=turn(seed,known),slow=turn(seed,{...known,now:()=>skew},()=>{skew+=2000})
    assert.deepEqual(quick.state,{status:'handed',issue:null})
    assert.ok(quick.first!=null,'ziarno '+seed+': pierwsza linia nieukończona')
    assert.deepEqual([slow.cut,slow.field],[false,quick.field],'ziarno '+seed)
    assert.ok(quick.field>=quick.first,'ziarno '+seed+': '+quick.field+' < '+quick.first)
    // Wersja odniesienia (4510f1c) dogrywała kolejne linie na ślepo i kończyła z gorszym polem.
    const before=turn(seed,{...known,previous:true}).field
    assert.ok(quick.field>before,'ziarno '+seed)
    // Domyślnie, bez wiedzy o talii: też lepsze pole niż w wersji odniesienia, a przerwy między krokami nic nie zmieniają.
    skew=0
    const fair=turn(seed),paused=turn(seed,{now:()=>skew},()=>{skew+=2000})
    assert.deepEqual([fair.state,paused.cut,paused.field],[{status:'handed',issue:null},false,fair.field],'ziarno '+seed)
    assert.ok(fair.field>before,'ziarno '+seed+' bez wiedzy o talii: '+fair.field)
  }
})
test('Podsumowanie tury AI w przebiegu: liczba interakcji pola i najlepsza znana linia dla ręki, bez kart',()=>{
  const {manual}=fraktallLines()
  const game=createTraining({ai,player,seed:22,library:[manual],turns:2})
  try{
    let state=game.begin()
    if(state.status==='ready')state=game.step()
    for(let n=0;n<400&&state.status==='reaction'&&game.info().turn<2;n++)state=game.answer(state.options.find(o=>o.pass).id)
    // Interakcje liczą także rękę i zakryte karty AI, więc w trakcie gry wpis ich nie podaje.
    assert.deepEqual(game.log().find(x=>x.recap),{line:null,phase:null,turn:1,open:true,recap:true,label:'Koniec tury AI',note:null})
    const built=game.built()
    game.surrender()
    const e=game.log().find(x=>x.recap)
    assert.ok(e,'brak wpisu')
    assert.deepEqual([e.turn,e.known,e.note,e.open],[1,manual.field,null,true])
    assert.equal(e.interactions,boardEffects(built,card).interactions.length)
    assert.match(e.label,/^Pole AI po turze • pole: \d+ interakcji • plan tury: wykonano \d+ z \d+ decyzji • najlepsza znana linia dla tej ręki: \d+$/)
    assert.deepEqual(Object.keys(e.done).sort(),['again','executed','plan','total'])
  }finally{game.close()}
})
// Plan tury na całej ręce: tura 1 AI na talii Fraktall z biblioteką (linie solvera i linia ręczna), do początku tury gracza.
function planTurn(more={},interrupt=false){
  const {manual,solver}=fraktallLines()
  const game=createTraining({ai,player,seed:22,library:[...solver,manual],turns:2,untimed:true,...more}),seen=[]
  try{
    let state=game.begin(),used=false
    for(let n=0;n<2000&&state.status!=='handed'&&state.status!=='unsupported'&&game.info().turn<2;n++){
      seen.push(JSON.stringify([state,game.view(),game.log()]))
      if(state.status!=='reaction'){state=game.step(true);continue}
      const hit=interrupt&&!used&&state.options.find(o=>o.code===ash)
      if(hit)used=true
      state=game.answer((hit||state.options.find(o=>o.pass)).id,true)
    }
    seen.push(JSON.stringify([state,game.view(),game.log()]))
    const trace=game.trace()
    const out={manual,used,seen,hidden:game.peek(),field:fieldCount(game.built()),lines:game.lines(),log:game.log(),cut:trace.some(e=>e.ev==='leave'&&e.why==='limit')||trace.some(e=>e.ev==='end'&&e.tired),
      ms:trace.find(e=>e.ev==='end')?.ms}
    // Pełne podsumowanie tury AI jest w przebiegu dopiero po grze.
    game.surrender()
    return {...out,log:game.log()}
  }finally{game.close()}
}
test('Plan tury na całej ręce: jedna sekwencja z linią gracza na czele, pole nie gorsze niż linia ręczna i niż linia z dogrywaniem, sygnał planowania i licznik w podsumowaniu',()=>{
  const calls=[]
  const plan=planTurn({notify:m=>calls.push(m)}),old=planTurn({whole:false})
  assert.ok(plan.manual.field>=5)
  assert.ok(plan.field>=plan.manual.field,plan.field+' < '+plan.manual.field)
  assert.ok(plan.field>=old.field,plan.field+' < '+old.field)
  // Sygnał dla interfejsu przychodzi raz, przed liczeniem, z budżetem planu w granicach limitu myślenia tury (6,5 s).
  assert.equal(calls.length,1)
  assert.deepEqual([calls[0].kind,calls[0].again],['plan',false])
  assert.ok(calls[0].ms>=500&&calls[0].ms<=6500)
  assert.ok(!plan.cut&&plan.ms<=6500,'myślenie '+plan.ms)
  // Plan jest jednym zapisem w spisie linii: zaczyna się linią gracza i jest wykonany do końca.
  const first=plan.lines[0]
  assert.deepEqual([first.plan,first.line.key,first.end,first.turn],[true,'manual','complete',1])
  assert.ok(first.executed>0&&first.executed<=first.total)
  const drafted=plan.log.filter(e=>e.drafted),recap=plan.log.find(e=>e.recap)
  assert.equal(drafted.length,1)
  assert.match(drafted[0].label,/^AI planuje turę na całej ręce • plan: \d+ decyzji$/)
  assert.deepEqual([drafted[0].note,drafted[0].open,'ms' in drafted[0],drafted[0].runs>0],[null,true,false,true])
  assert.equal(recap.label,'Pole AI po turze • pole: '+recap.interactions+' interakcji • plan tury: wykonano '+first.executed+' z '+first.total+' decyzji • najlepsza znana linia dla tej ręki: '+plan.manual.field)
  assert.deepEqual(recap.done,{plan:true,executed:first.executed,total:first.total,again:0})
  // Bez planu licznik dotyczy pierwszej linii tury.
  assert.match(old.log.find(e=>e.recap).label,/ • linia: wykonano \d+ z \d+ decyzji • /)
  assert.ok(!old.log.some(e=>e.drafted)&&!old.lines.some(l=>l.plan))
  // To samo ziarno daje ten sam przebieg.
  assert.deepEqual(planTurn().log.map(e=>e.label),plan.log.map(e=>e.label))
})
test('Plan tury na całej ręce: po odpowiedzi gracza AI przelicza plan od bieżącego stanu i gra dalej, a wpisy o planie nie zdradzają ukrytych kart',()=>{
  const calls=[]
  // Na zegarze: test sprawdza budżet czasu myślenia przeliczenia planu (reszta budżetu tury), a przy zatrzymanym zegarze reszta jest pełna.
  const cut=planTurn({notify:m=>calls.push(m),untimed:false},true)
  assert.ok(cut.used,'gracz nie dostał okna z Ash Blossom')
  assert.deepEqual(calls.map(c=>c.again),[false,true])
  assert.ok(calls[1].ms>=500&&calls[0].ms+calls[1].ms<=6500)
  assert.ok(!cut.cut&&cut.ms<=6500,'myślenie '+cut.ms)
  // AI nie kończy tury na przerwanej linii: po odpowiedzi gra kolejne decyzje i zostawia pole.
  const at=cut.log.findIndex(e=>e.rival&&e.codes?.[0]===ash)
  assert.ok(at>0)
  assert.ok(cut.log.slice(at+1).filter(e=>!e.rival&&!e.recap&&!e.drafted&&e.turn===1).length>3)
  assert.ok(cut.field>=1,'pole '+cut.field)
  const recap=cut.log.find(e=>e.recap)
  assert.match(recap.label,/ • plan tury: wykonano \d+ z \d+ decyzji/)
  // Karty, które zostały w ręce AI, nie pojawiają się w niczym, co dostał gracz (wpisy planu to same liczby).
  const board=cut.log.flatMap(e=>(e.note?.mv||[]).filter(x=>x[1]===1&&x[2]===2).map(x=>x[0]))
  const secret=cut.hidden?cut.hidden.hand.filter(id=>!board.includes(id)&&!player.main.includes(id)):[]
  for(const text of cut.seen)for(const id of secret)assert.ok(!text.includes(String(id)),'wyciek '+id)
  for(const e of cut.log.filter(e=>e.drafted))assert.deepEqual([e.note,e.line],[null,null])
})
import {sumChoice} from './simulator.js'
test('Zestaw o wymaganej sumie: gracz dostaje listę zestawów, AI oddaje najmniej wartościowy',()=>{
  // próg 8: Jinzo (poziom wpisany jako 8) albo Kuriboh + Skull Servant po 4
  const at=(code,amount,sequence)=>({code,controller:0,location:2,sequence,position:10,amount})
  const m={type:M.SELECT_SUM,player:1,select_max:1,amount:8,min:0,max:0,selects_must:[],selects:[at(77585513,8,0),at(40640057,4,1),at(32274490,4,2)]}
  const legal=playerChoices(m,player)
  assert.deepEqual(legal.map(c=>c.response),[{type:R.SELECT_SUM,indicies:[0]},{type:R.SELECT_SUM,indicies:[1,2]}])
  assert.deepEqual(legal.map(c=>c.label),['Wybierz · Jinzo (suma 8)','Wybierz · Kuriboh + Skull Servant (suma 8)'])
  assert.deepEqual(sumChoice(m,legal).response.indicies,[1,2])
  // bez tańszego zestawu zostaje jedyny legalny; pusta lista nie daje wyboru
  assert.deepEqual(sumChoice(m,legal.slice(0,1)).response.indicies,[0])
  assert.equal(sumChoice(m,[]),null)
  assert.equal(explainStep(legal[1].label,{k:'s',ids:[40640057,32274490],z:2,sum:8,h:500},card).text,'Poświęć z ręki · Kuriboh + Skull Servant (suma poziomów 8)')
})
test('Spis linii w widoku gracza: klucz linii (nazwy kart otwarcia) dopiero, gdy wszystkie jej karty otwarcia były jawne, i po grze',()=>{
  const {manual,solver}=fraktallLines()
  const library=[...solver,manual],byKey=new Map(library.map(l=>[l.key,l]))
  const game=createTraining({ai,player,seed:22,library,turns:2})
  try{
    let state=game.begin(),named=0
    // Jawne karty AI liczone niezależnie od silnika gry: z widoku gracza i z wpisów AI w przebiegu.
    const open=new Set()
    for(let n=0;n<2000&&state.status!=='handed'&&state.status!=='unsupported'&&game.info().turn<2;n++){
      const v=game.view().ai
      for(const id of [...v.m,...v.s].filter(Boolean).map(c=>c[0]).concat(v.grave,v.banished))if(id)open.add(id)
      for(const e of game.log())if(!e.rival)for(const id of [e.note?.c,...(e.note?.ids||[])])if(id)open.add(id)
      const shown=game.shown()
      assert.equal(shown.length,game.lines().length)
      for(const l of shown){
        assert.deepEqual(Object.keys(l).sort(),['end','executed','key','own','plan','skipped','total','turn'])
        if(l.key==null)continue
        named++
        assert.equal(l.own,!!byKey.get(l.key).source)
        for(const id of byKey.get(l.key).opening)assert.ok(open.has(id),'wyciek '+id+' w nazwie linii '+l.key)
      }
      state=state.status==='reaction'?game.answer(state.options.find(o=>o.pass).id,true):game.step(true)
    }
    assert.ok(named>0,'linia nie dostała nazwy po odkryciu kart otwarcia')
    // Podsumowanie po grze podaje pełną nazwę każdej linii.
    game.surrender()
    assert.deepEqual(game.shown().map(l=>l.key),game.lines().map(l=>l.line.key))
  }finally{game.close()}
})
test('Spis linii w widoku gracza: linia z kartą otwarcia, która została w ręce AI, nie zdradza jej nazwą przed końcem gry',()=>{
  // Linia solvera 1.3 dla pary Tri-Brigade Fraktall + Effect Veiler: Veiler zostaje w ręce AI przez całą turę.
  const veiler=97268402,pair=[opening[0],veiler]
  assert.ok(!player.main.includes(veiler))
  // Test prywatności potrzebuje linii wybranej przez AI, a nie pierwszej według preferencji braku dobrań.
  const raw=discover(ai,pair,{budget:1,method:'deep'}).lines.toSorted((a,b)=>b.value-a.value)[0]
  const l=lesson(ai,pair,raw)
  const line={key:'para-z-veilerem',opening:l.opening,picks:l.picks,score:50}
  // W tym rozdaniu plan od linii z biblioteki wychodzi przy znanym układzie talii (fair:false).
  const game=createTraining({ai,player,seed:22,library:[line],turns:2,fair:false})
  try{
    let state=game.begin(),hidden=0
    for(let n=0;n<2000&&state.status!=='handed'&&state.status!=='unsupported'&&game.info().turn<2;n++){
      assert.ok(game.peek().hand.includes(veiler))
      const shown=game.shown(),text=JSON.stringify([state,game.view(),game.log(),shown])
      assert.ok(!text.includes(String(veiler))&&!text.includes(line.key),'wyciek karty z ręki AI w kroku '+n)
      for(const x of shown){
        // Ukryta linia: samo źródło (solver) i liczniki decyzji.
        assert.deepEqual([x.key,x.own,x.plan,x.total>0],[null,false,true,true])
        hidden++
      }
      state=state.status==='reaction'?game.answer(state.options.find(o=>o.pass).id,true):game.step(true)
    }
    assert.ok(hidden>0,'AI nie zagrało planu od linii z biblioteki')
    assert.equal(game.lines()[0].line.key,line.key)
    game.surrender()
    assert.deepEqual(game.shown().map(x=>[x.key,x.own]),[[line.key,false]])
  }finally{game.close()}
})
test('Własne combo w AI: przełącznik own:false daje przebieg identyczny jak biblioteka bez własnych combo',()=>{
  const {manual,solver}=fraktallLines()
  // Ta sama linia jako własne combo z niższą oceną niż linia solvera: wybór po ocenie, nie po pochodzeniu.
  const weak={...manual,key:'weak',score:0}
  assert.equal(selectLine(opening,[...solver,weak]).key,solver.slice().sort((a,b)=>b.score-a.score)[0].key)
  const off=planTurn({own:false}),none=planTurn({library:solver})
  assert.deepEqual(off.log.map(e=>e.label),none.log.map(e=>e.label))
  assert.equal(off.field,none.field)
  assert.ok(!off.lines.some(l=>l.line?.key==='manual'))
  // Z włączonym przełącznikiem własne combo (najlepsze pole tej ręki) prowadzi plan tury i zostaje zagrane do końca.
  const on=planTurn()
  assert.deepEqual([on.lines[0].line.key,on.lines[0].end],['manual','complete'])
  assert.ok(on.field>=manual.field)
})

// Pot of Desires, Umi i Terraforming. Pozostałe karty to zwykłe potwory wymagające trybutu.
function recoveryDeck(available=true){
  const cards=[35261759,22702055,13069066,10949074,6740720,28546905,17658803,6368038,28279543,31477025,
    27054370,32626733,15023985,17192817,28103028,16972957,2964201,4179849,14977074,30113682,
    26378150,31447217,7562372,31122090,14214060,29172562,20624263,3797883,11761845,19737320,
    6631034,13140300,24311372,24433920,32012841,4035199,14015067,18246479,10538007,73628505]
  if(!available)[cards[1],cards[18]]=[cards[18],cards[1]]
  const order=cards.map((_,i)=>i),main=[]
  shuffle(order,22)
  order.forEach((v,i)=>main[v]=cards[cards.length-1-i])
  return parse('#main\n'+main.join('\n')+'\n#extra\n!side')
}
test('AI preferuje ręczne otwarcie przy podobnej wartości w silniku, nawet gdy solver ma wyższą ocenę w bibliotece',()=>{
  const pot=35261759,umi=22702055,deck=recoveryDeck()
  const solver={key:'draw',opening:[pot],picks:Array(6).fill(0),score:20}
  const manual={key:'field',opening:[umi],picks:Array(5).fill(0),score:0,source:{kind:'manual'}}
  for(const whole of [true,false]){
    const first=line=>buildTurn([solver,line],{ai:deck,level:'fast',strategy:'combo',whole}).lines[0].line.key
    assert.equal(first(manual),'field')
    assert.equal(first({...manual,source:null}),'draw')
  }
})

test('Po Ash AI wchodzi w inną ręczną linię bez jej startera i odrzuca niedostępne wejścia',()=>{
  const pot=35261759,terraform=73628505,umi=22702055
  const potLine={key:'pot',opening:[pot],picks:Array(6).fill(0),source:{kind:'manual'}}
  // Terraforming → wyszukaj Umi → aktywuj Umi. Terraforming zostaje w talii.
  const fieldLine={key:'field',opening:[terraform],picks:Array(12).fill(0),source:{kind:'import'}}
  function duel(available){
    const deck=recoveryDeck(available)
    const calls=[],game=createTraining({ai:deck,player,seed:22,library:[potLine,fieldLine],level:'fast',strategy:'combo',untimed:true,notify:e=>calls.push(e)})
    try{
      let state=game.step()
      while(state.status==='reaction'&&!state.options.some(o=>o.code===ash))state=game.answer(state.options.find(o=>o.pass).id)
      assert.equal(state.chain[0].code,pot)
      state=game.answer(state.options.find(o=>o.code===ash).id)
      while(state.status==='reaction')state=game.answer(state.options.find(o=>o.pass).id)
      assert.deepEqual(state,{status:'handed',issue:null})
      assert.deepEqual(calls.map(c=>c.recover),[false,true])
      assert.ok(!game.trace().find(e=>e.ev==='hand').hand.includes(terraform))
      const retry=game.trace().find(e=>e.ev==='plan'&&e.again)
      if(available){
        assert.ok(retry.entry>0)
        assert.equal(game.lines()[1].line.key,'field')
        assert.equal(game.lines()[1].end,'complete')
        assert.ok(game.board().spells.includes(umi))
        assert.ok(!game.log().some(e=>e.label.includes('Terraforming')))
      }else{
        assert.equal(game.trace().find(e=>e.ev==='recover').hits,0)
        assert.ok(!game.lines().some(l=>l.line.key==='field'))
      }
    }finally{game.close()}
  }
  duel(true)
  duel(false)
})

test('Priorytet FTK działa również dla starego importu bez znacznika zwycięstwa',()=>{
  const deck=parse(readFileSync('toon-ftk.ydk','utf8'))
  const {own}=JSON.parse(readFileSync('presets/toon-ftk.lines.json','utf8'))
  const finish=own.find(l=>l.win),setup={...own.find(l=>!l.win),score:9999}
  assert.equal(selectLine(finish.opening,[setup,finish]).key,finish.key)
  assert.equal(selectLine(finish.opening,[setup,{...finish,battle:'one',score:0}]).key,setup.key)
  const legacy={...finish,score:0}
  delete legacy.win
  delete legacy.damage
  const game=createTraining({ai:deck,player,library:[setup,legacy],seed:22,shuffle:2,turns:1,level:'fast'})
  try{
    let s=game.step()
    while(s.status==='reaction')s=game.answer(s.options.find(o=>o.pass).id)
    assert.deepEqual([game.info().winner,game.info().turn,game.info().lp[1]],[0,1,0])
    assert.equal(game.lines()[0].line.key,finish.key)
    assert.equal(game.stats().ai.searches,0)
  }finally{game.close()}
})

test('Toon FTK ma pierwszeństwo przed oceną pola, ale Ash może przerwać sekwencję',()=>{
  const deck=parse(readFileSync('toon-ftk.ydk','utf8'))
  const {lines,own}=JSON.parse(readFileSync('presets/toon-ftk.lines.json','utf8'))
  const combo=own.find(l=>l.win)
  const routes=[...lines.map(l=>({...l,score:100})),{...combo,score:0}]
  for(const [seed,interrupt] of [[22,false],[72,false],[22,true],[92,false]]){
    // 72 ma już Warlocka w ręce. W 92 brakuje ważnych celów w talii, choć są oba startery.
    const game=createTraining({ai:deck,player,library:routes,seed,shuffle:2,turns:1,level:'fast'})
    try{
      let state=game.step(),used=false
      while(state.status==='reaction'){
        const counter=interrupt&&!used&&state.options.find(o=>o.code===ash)
        if(counter)used=true
        state=game.answer((counter||state.options.find(o=>o.pass)).id)
      }
      assert.equal(used,interrupt)
      assert.deepEqual(state,{status:'handed',issue:null})
      const {winner,turn,lp}=game.info(),first=game.lines()[0]
      if(seed===92){
        assert.ok(!game.trace().some(e=>e.ev==='win-plan'))
        assert.ok(game.trace().some(e=>e.ev==='plan'))
        continue
      }
      assert.equal(first.line.key,combo.key)
      if(interrupt){
        assert.equal(first.end,'interrupted')
        assert.ok(game.trace().some(e=>e.ev==='recover'))
        assert.ok(lp[1]>0)
      }else{
        assert.deepEqual([winner,turn,lp[1],first.end],[0,1,0,'complete'])
        assert.equal(first.executed,first.total)
        assert.ok(!game.log().some(e=>e.label==='Koniec tury'))
      }
    }finally{game.close()}
  }
})

test('AI rozpoznaje zwycięstwo w wyszukiwaniu bez zapisu FTK i bez obniżenia LP',()=>{
  // Upstart Goblin i cztery części Exodii. Piąta leży na wierzchu talii.
  const cards=[70368879,33396948,44519536,8124921,7902349,70903634,...recoveryDeck().main.slice(6)]
  const order=cards.map((_,i)=>i),main=[]
  shuffle(order,22,2)
  order.forEach((v,i)=>main[v]=cards[cards.length-1-i])
  const deck=parse('#main\n'+main.join('\n')+'\n#extra\n!side')
  // Zwycięstwo w planie da się rozpoznać tylko przy znanym wierzchu talii (fair:false).
  const game=createTraining({ai:deck,player,library:[],seed:22,shuffle:2,level:'fast',fair:false})
  try{
    let state=game.step()
    while(state.status==='reaction')state=game.answer(state.options.find(o=>o.pass).id)
    assert.deepEqual(state,{status:'handed',issue:null})
    assert.ok(game.trace().some(e=>e.ev==='win-plan'))
    assert.deepEqual([game.info().winner,game.info().turn,game.info().lp[1]],[0,1,9000])
  }finally{game.close()}
  // Domyślnie AI tego nie wie: piąta część na wierzchu i na spodzie talii daje ten sam plan, bez pewnego zwycięstwa.
  const plan=stack=>{
    const game=createTraining({ai:deck,player,library:[],seed:22,shuffle:2,level:'fast',untimed:true,turns:1,stack})
    try{
      let state=game.step()
      while(state.status==='reaction')state=game.answer(state.options.find(o=>o.pass).id)
      const e=game.trace().find(e=>['plan','win-plan','search'].includes(e.ev))
      return [e.ev,e.best,e.runs,e.plan??null]
    }finally{game.close()}
  }
  let top=null
  const onTop=plan(own=>{top=own.at(-6)}),atBottom=plan(own=>{[own[0],own[own.length-6]]=[own[own.length-6],own[0]]})
  assert.equal(top,70903634)
  assert.notEqual(onTop[0],'win-plan')
  assert.deepEqual(atBottom,onTop)
})

// Strona kart w oknach wyboru (card-side.js). Lustro Toon kontra Toon, tura AI, okno łańcucha gracza: want to karta gracza,
// którą aktywuje, choose wybiera opcję z pierwszego pytania o karty po aktywacji. Bez zegara (untimed).
function sideTurn(placed,want,choose){
  const game=createTraining({ai:player,player,seed:7,library:[],turns:1,first:'ai',placed,untimed:true})
  try{
    game.begin()
    let state=game.step(),used=false,pick=null,answered=null
    for(let n=0;n<80&&state.status==='reaction';n++){
      const act=!used&&state.prompt==='SELECT_CHAIN'&&state.options.find(o=>o.code===want)
      if(act)used=true
      let o=act||null
      if(!o&&used&&!pick&&state.prompt==='SELECT_CARD'){pick=JSON.parse(JSON.stringify(state));o=answered=choose(state.options)}
      state=game.answer((o||state.options.find(o=>o.pass)||state.options.find(o=>/Zakończ/.test(o.label))||state.options[0]).id)
    }
    return {state,pick,answered,log:game.log(),fault:game.fault()}
  }finally{game.close()}
}
test('Strona kart: Evil Box w lustrze Toon kontra Toon oznacza karty z cmentarza rywala i opisuje powrót do jego talii',()=>{
  const BOX=8915275,KITT=56196385,FRAK=87209160
  // Gracz (strona 1 w silniku): Evil Box na polu, w cmentarzu Kitt i Ash; AI (strona 0): w cmentarzu Kitt i Fraktall.
  const placed=[{code:BOX,player:1,location:4,sequence:0,position:1},
    {code:KITT,player:1,location:16,sequence:0,position:1},{code:ash,player:1,location:16,sequence:1,position:1},
    {code:KITT,player:0,location:16,sequence:0,position:1},{code:FRAK,player:0,location:16,sequence:1,position:1}]
  const r=sideTurn(placed,BOX,list=>list.find(o=>o.code===KITT&&o.mine===false))
  assert.equal(r.fault,null)
  assert.equal(r.pick.prompt,'SELECT_CARD')
  // Kolejność i etykiety z decisions.js bez zmian; dochodzi tylko dopisek strony i pola mine / sides.
  assert.deepEqual(r.pick.options.map(o=>[o.label,o.code,o.mine,o.sides]),[
    ['Wybierz · Tri-Brigade Fraktall · z cmentarza rywala',FRAK,false,[{mine:false,location:16,sequence:1,place:'Cmentarz'}]],
    ['Wybierz · Tri-Brigade Kitt · z cmentarza rywala',KITT,false,[{mine:false,location:16,sequence:0,place:'Cmentarz'}]],
    ['Wybierz · Ash Blossom & Joyous Spring',ash,true,[{mine:true,location:16,sequence:1,place:'Cmentarz'}]],
    ['Wybierz · Tri-Brigade Kitt',KITT,true,[{mine:true,location:16,sequence:0,place:'Cmentarz'}]]])
  // Skrypt: cel z obu cmentarzy, Duel.SendtoDeck(tc,nil,…) odsyła kartę do talii jej właściciela.
  const texts=r.pick.options.map(o=>explainStep(o.label,o.note,card).text)
  assert.deepEqual([texts[1],texts[3]],['Zwróć z cmentarza rywala do talii rywala · Tri-Brigade Kitt','Zwróć z cmentarza do talii · Tri-Brigade Kitt'])
  // Przebieg: wpis gracza ma ten sam dopisek w etykiecie i w opisie kroku.
  const entry=r.log.find(e=>e.rival&&e.label.startsWith('Wybierz · Tri-Brigade Kitt'))
  assert.equal(entry.label,'Wybierz · Tri-Brigade Kitt · z cmentarza rywala')
  assert.equal(explainStep(entry.label,entry.note,card).text,'Zwróć z cmentarza rywala do talii rywala · Tri-Brigade Kitt')
  // Okno wyboru: sekcje „Twoje karty” / „Karty rywala” z tymi samymi obiektami opcji (id i kolejność opcji w stanie bez zmian), plakietka „rywal”.
  const ids=r.pick.options.map(o=>o.id)
  assert.deepEqual(sideGroups(r.pick.options).map(g=>[g.key,g.title,g.items.map(o=>o.id)]),[['mine','Twoje karty',[ids[2],ids[3]]],['foe','Karty rywala',[ids[0],ids[1]]]])
  assert.ok(sideGroups(r.pick.options).flatMap(g=>g.items).every(o=>r.pick.options.includes(o)))
  assert.deepEqual(r.pick.options.map(sideTag),['rywal','rywal','',''])
})
test('Strona kart: sekcje tylko przy kartach obu stron, opcje bez kart na końcu',()=>{
  const mine={id:1,mine:true,sides:[{mine:true}]},foe={id:2,mine:false,sides:[{mine:false}]},both={id:3,sides:[{mine:true},{mine:false}]},end={id:4}
  assert.deepEqual(sideGroups([foe,end,mine,both]).map(g=>[g.title,g.items.map(o=>o.id)]),[['Twoje karty',[1]],['Karty rywala',[2]],['Karty obu stron',[3]],['Pozostałe',[4]]])
  for(const list of [[mine,end],[foe,foe,end],[both],[]])assert.deepEqual(sideGroups(list),[{key:null,title:'',items:list}])
  assert.deepEqual([both,end].map(sideTag),['Twoje + rywala',''])
  assert.equal(sideTag({mine:false,sides:[{mine:false,ownerMine:true}]}),'rywal · Twoja karta u rywala')
})
test('Strona kart: zakryta karta AI ma w opcji tylko stronę i strefę, a przejęta karta rywala właściciela',()=>{
  const MST=5318639,MIND=34298391,PTW=7293697
  // Gracz: zakryty Mystical Space Typhoon i odkryty Perfect Toon World należący do AI (owner); AI: zakryty Mind Scan.
  const placed=[{code:MST,player:1,location:8,sequence:0,position:8},{code:MIND,player:0,location:8,sequence:1,position:8},
    {code:PTW,player:1,owner:0,location:8,sequence:2,position:1}]
  const r=sideTurn(placed,MST,list=>list.find(o=>o.mine===false))
  assert.equal(r.fault,null)
  const [hidden,taken]=r.pick.options
  assert.deepEqual(hidden,{id:hidden.id,pass:false,note:null,label:'Wybierz · zakryta karta rywala · z pola rywala (S/T 2)',codes:[],at:[0,8,1],
    mine:false,sides:[{mine:false,location:8,sequence:1,place:'Pole · S/T 2'}]})
  assert.deepEqual([taken.label,taken.code,taken.mine,taken.sides],['Wybierz · Perfect Toon World · karta rywala pod Twoją kontrolą',PTW,true,
    [{mine:true,location:8,sequence:2,place:'Pole · S/T 3',ownerMine:false}]])
  assert.equal(explainStep(taken.label,taken.note,card).text,'Zniszcz z pola · Perfect Toon World (karta rywala)')
  // Bez wycieku: ani kod, ani nazwa zakrytej karty AI w danych opcji ani we wpisie gracza z tego wyboru. (Później AI samo
  // odkrywa Mind Scan, dołączając go do łańcucha, więc dalszy przebieg może go już jawnie nazywać.)
  assert.equal(r.answered.id,hidden.id)
  const entry=r.log.find(e=>e.rival&&e.label.startsWith('Wybierz · zakryta karta rywala'))
  assert.deepEqual([entry.label,entry.note,entry.codes],['Wybierz · zakryta karta rywala · z pola rywala (S/T 2)',null,[]])
  // Oznaczenia w oknie wyboru (plakietka, sekcje) też pochodzą tylko ze strony i strefy.
  assert.deepEqual([sideTag(hidden),sideTag(taken)],['rywal','przejęta · karta rywala'])
  const groups=sideGroups(r.pick.options)
  assert.deepEqual(groups.map(g=>g.title).slice(0,2),['Twoje karty','Karty rywala'])
  const seen=JSON.stringify([r.pick,entry,groups,r.pick.options.map(sideTag)])
  assert.ok(!seen.includes(String(MIND))&&!seen.includes(card(MIND).name))
})
// Podgląd stosu w Treningu z AI (pile-act.js): akcje z tych samych opcji (ten sam id odpowiedzi), zakryte wygnane karty AI bez akcji i bez kodu.
import {pileCards} from './pile-act.js'
test('Podgląd stosu: Evil Box wskazuje karty z cmentarzy obu stron przyciskiem przy karcie, a zakryta wygnana karta AI nie wycieka',()=>{
  const BOX=8915275,KITT=56196385,FRAK=87209160,SECRET=55144522
  const placed=[{code:BOX,player:1,location:4,sequence:0,position:1},
    {code:KITT,player:1,location:16,sequence:0,position:1},{code:ash,player:1,location:16,sequence:1,position:1},
    {code:KITT,player:0,location:16,sequence:0,position:1},{code:FRAK,player:0,location:16,sequence:1,position:1},
    {code:SECRET,player:0,location:32,sequence:0,position:8}]
  const game=createTraining({ai:player,player,seed:7,library:[],turns:1,first:'ai',placed,untimed:true})
  try{
    game.begin()
    let state=game.step(),used=false,seen=null
    for(let n=0;n<80&&state.status==='reaction'&&!seen;n++){
      const act=!used&&state.prompt==='SELECT_CHAIN'&&state.options.find(o=>o.code===BOX)
      if(act)used=true
      if(used&&!act&&state.prompt==='SELECT_CARD'){seen={state,view:game.view()};break}
      state=game.answer((act||state.options.find(o=>o.pass)||state.options[0]).id)
    }
    assert.ok(seen)
    const {view}=seen,options=seen.state.options,place=o=>o.at&&[...o.at,o.code]
    const verbs=(ids,side,loc,list=options)=>pileCards(ids,list,place,side,loc,id=>card(id).type).map(x=>[x.id,x.acts.map(a=>[a.verb,a.option.id])])
    const id=(code,mine)=>options.find(o=>o.code===code&&o.mine===mine).id
    assert.deepEqual(verbs(view.ai.grave,0,16),[[KITT,[['Wybierz',id(KITT,false)]]],[FRAK,[['Wybierz',id(FRAK,false)]]]])
    assert.deepEqual(verbs(view.you.grave,1,16),[[KITT,[['Wybierz',id(KITT,true)]]],[ash,[['Wybierz',id(ash,true)]]]])
    // Zakryta wygnana karta AI: w widoku 0, w podglądzie jej nie ma, więc nie dostaje przycisku nawet przy opcji wskazującej jej strefę.
    assert.deepEqual(view.ai.banished,[0])
    const hidden={id:-1,pass:false,note:null,label:'Wybierz · zakryta karta rywala · z wygnanych rywala',codes:[],at:[0,32,0],mine:false,sides:[{mine:false,location:32,sequence:0,place:'Wygnane'}]}
    assert.deepEqual(verbs(view.ai.banished,0,32,[...options,hidden]),[])
    // Talia i ręka AI nie mają podglądu: w widoku są tylko liczby.
    assert.deepEqual([typeof view.ai.deck,typeof view.ai.hand],['number','number'])
    assert.ok(!JSON.stringify([seen.state,view,verbs(view.ai.banished,0,32,[...options,hidden]),verbs(view.ai.grave,0,16)]).includes(String(SECRET)))
    // Klik przycisku przy Kitcie AI = game.answer(id) tej samej opcji: ten sam wpis w przebiegu co wybór z listy.
    game.answer(id(KITT,false))
    assert.ok(game.log().some(e=>e.rival&&e.label==='Wybierz · Tri-Brigade Kitt · z cmentarza rywala'))
    assert.equal(game.fault(),null)
  }finally{game.close()}
})
test('Trening z AI: zestaw kart spoza 48 gotowych opcji (Pot of Prosperity, 6 z 15) trafia do silnika, a odrzucony daje komunikat bez przerwania gry',()=>{
  const POT=84211599
  const game=createTraining({ai:player,player,seed:7,library:[],turns:1,first:'player',placed:[{code:POT,player:1,location:2,sequence:0,position:1}],untimed:true})
  try{
    game.begin()
    let state=game.step()
    for(let n=0;n<6&&!state.multi;n++)state=game.answer((state.options.find(o=>o.label==='Aktywuj · Pot of Prosperity')||state.options.find(o=>o.label==='Liczba · 6')||state.options[0]).id)
    const spec=state.multi,set=[9,10,11,12,13,14]
    assert.equal(state.prompt,'SELECT_CARD')
    assert.deepEqual([spec.min,spec.max,spec.cut,spec.cards.length,state.options.length],[6,6,true,15,48])
    assert.ok(!state.options.some(o=>o.set.join()===set.join()))
    // Strona: zestaw spoza listy da się zatwierdzić (pickFree), za mało kart nie; bez pickFree jak dotąd zablokowany.
    const free=pickFree(spec)
    assert.deepEqual([pickCheck(spec,state.options,set,free).ok,pickCheck(spec,state.options,set,free).option],[true,null])
    assert.equal(pickCheck(spec,state.options,set.slice(1),free).ok,false)
    assert.equal(pickCheck(spec,state.options,set,null).ok,false)
    // 5 kart: silnik odrzuca odpowiedź na kopii pojedynku; zły zapis indeksów odrzuca worker. Pytanie czeka dalej, przebieg bez zmian.
    const before=game.log().length,extra=game.view().you.x.length
    assert.throws(()=>game.answerSet(set.slice(1)),/Silnik nie przyjął tego zestawu kart/)
    assert.throws(()=>game.answerSet([9,9,10,11,12,13]),/Nieprawidłowy wybór kart/)
    assert.throws(()=>game.answerSet([9,10,11,12,13,15]),/Nieprawidłowy wybór kart/)
    assert.equal(game.log().length,before)
    assert.equal(game.view().you.x.length,extra)
    state=game.answerSet(set)
    assert.ok(game.log().some(e=>e.rival&&e.label==='Wybierz · '+set.map(i=>card(spec.cards[i].code).name).join(' + ')))
    assert.equal(game.view().you.x.length,extra-6)
    assert.equal(game.fault(),null)
    assert.equal(state.status,'reaction')
    assert.throws(()=>game.answerSet(set),/Nieprawidłowy wybór kart/)
  }finally{game.close()}
})

// Własna tura przed Main Phase 1 (Draw i Standby Phase): plan tury powstaje dopiero w pierwszej swobodnej decyzji Main Phase, więc gdy
// biblioteka ma linię dla ręki, efekt opcjonalny, który silnik zaoferuje także wtedy, czeka na plan. Mini-talia: Elfnote Lucina, Regina i Fortuna, reszta to potwory Normalne,
// w Extra Decku Evolzar Lars. Regina ma szybki efekt z ręki (koszt: inna karta „Elfnote” z ręki), oferowany już w Draw Phase.
const LUCINA=13597785,REGINA=56651978,FORTUNA=85976588,LARS=35103106,LAVA=102380,FROG=12538374,TYPHOON=5318639,GRIFFOH=97462632
const elf={main:[LUCINA,LUCINA,LUCINA,REGINA,REGINA,REGINA,FORTUNA,FORTUNA,FORTUNA,...Array(31).fill(CELTIC)],extra:[LARS]}
// Linia gracza „Lucina + Regina → Evolzar Lars”: Regina aktywowana w Main Phase, po wyszukaniu Fortuny na jej koszt.
function elfLine(){
  const l=manualLine(elf,[LUCINA,REGINA],[1,1,1,0,0,0,0,1,0,1,0,1,0,1,0,0,0,0,0,0,0,0,0,0,1,0,0,0,0,0,0,0],{kind:'manual'},undefined,null,{lenient:true}).line
  assert.deepEqual(l.frames.at(-1).monsters,[LARS])
  return {key:l.key,opening:l.opening,picks:l.picks,score:10,source:l.source}
}
// Jedna tura AI; gracz pasuje, chyba że answer(stan, gra) wskaże opcję. early: wpisy AI sprzed Main Phase 1, main: z Main Phase 1 (bez wpisu o planie).
function earlyTurn(more,answer=()=>null){
  const game=createTraining({ai:elf,player:{main:Array(40).fill(CELTIC),extra:[]},seed:1,library:[],turns:1,first:'ai',untimed:true,shuffle:2,level:'fast',...more})
  try{
    game.begin()
    let state=game.step()
    for(let n=0;n<900&&state.status!=='handed'&&state.status!=='unsupported';n++){
      if(state.status!=='reaction'){state=game.step();continue}
      const o=answer(state,game)??state.options.find(x=>x.pass)??state.options.find(x=>/Zakończ|Koniec/.test(x.label))??state.options[0]
      state=game.answer(o.id)
    }
    const trace=game.trace(),log=game.log(),mine=log.filter(e=>!e.rival&&!/^AI planuje/.test(e.label))
    return {state,fault:game.fault(),hand:trace.find(e=>e.ev==='hand').hand.slice().sort((a,b)=>a-b),held:trace.filter(e=>e.ev==='hold').map(e=>[e.code,e.phase]),
      board:game.board(),lp:game.info().lp,lines:game.lines(),log,early:mine.filter(e=>e.phase<4).map(e=>e.label),main:mine.filter(e=>e.phase===4).map(e=>e.label)}
  }finally{game.close()}
}
const handed=r=>assert.deepEqual([r.state,r.fault],[{status:'handed',issue:null},null])
const elfHand=[LUCINA,REGINA,CELTIC,CELTIC,CELTIC].sort((a,b)=>a-b)

test('Przed planem tury: szybki efekt z ręki czeka do Main Phase 1, AI zaczyna linią gracza i kończy z jej polem',()=>{
  const line=elfLine()
  // Ziarno 33: w ręce Lucina i dwie Reginy. Dotąd AI aktywowało Reginę w Draw Phase (koszt: Lucina) i linia przestawała być legalna.
  const r=earlyTurn({seed:33,library:[line],level:'normal'})
  handed(r)
  assert.deepEqual(r.hand,[LUCINA,REGINA,REGINA,CELTIC,CELTIC].sort((a,b)=>a-b))
  assert.deepEqual(r.early,[])
  // Silnik oferował efekt Reginy w Draw i w Standby Phase; oba razy wstrzymany.
  assert.ok(r.held.length>=2&&r.held.every(([code,phase])=>code===REGINA&&phase<4))
  assert.deepEqual([...new Set(r.held.map(h=>h[1]))],[1,2])
  assert.equal(r.main[0],'Special Summon · Elfnote Lucina')
  assert.deepEqual(r.lines.map(l=>[l.line.key,l.end,l.plan,l.executed===l.total]),[[line.key,'complete',true,true]])
  assert.ok(r.board.monsters.includes(LARS))
})
test('Przed planem tury: efekt obowiązkowy w Standby Phase rozstrzyga się, a efekt opcjonalny z tego samego okna czeka',()=>{
  // Lava Golem na polu AI: obowiązkowe 1000 obrażeń w Standby Phase. Silnik pyta w oknie wymuszonym, w którym jest też efekt Reginy.
  const r=earlyTurn({library:[elfLine()],placed:[{code:LAVA,player:0,location:4,sequence:0,position:1}]})
  handed(r)
  assert.deepEqual(r.hand,elfHand)
  assert.deepEqual(r.early,['Dołącz do łańcucha · Lava Golem','AI −1000 LP • zostaje 7000'])
  assert.deepEqual(r.lp,[7000,8000])
  assert.ok(r.held.length>=2&&r.held.every(([code])=>code===REGINA)&&r.held.some(([,phase])=>phase===2))
  // Regina została w ręce do planu tury: AI gra nią w Main Phase.
  assert.equal(r.main[0],'Special Summon · Elfnote Lucina')
  assert.ok(r.main.some(l=>/Elfnote Regina/.test(l)))
})
test('Przed planem tury: odpowiedź na aktywację rywala w Draw Phase działa jak dotąd',()=>{
  // Gracz ma zakryty Mystical Space Typhoon i aktywuje go w Draw Phase AI; AI odpowiada zakrytym Solemn Judgment.
  let used=null
  const r=earlyTurn({library:[elfLine()],placed:[{code:TYPHOON,player:1,location:8,sequence:0,position:8},{code:SOLEMN,player:0,location:8,sequence:2,position:8}]},
    (state,game)=>{
      const o=used==null&&state.prompt==='SELECT_CHAIN'&&state.options.find(x=>x.code===TYPHOON)
      if(o)used=game.info().phase
      return o||null
    })
  handed(r)
  assert.equal(used,1)
  const at=r.log.findIndex(e=>e.rival&&/Mystical Space Typhoon/.test(e.label))
  assert.deepEqual(r.log.slice(at,at+5).map(e=>[!!e.rival,e.phase,e.label]),[[true,1,'Dołącz do łańcucha · Mystical Space Typhoon'],
    [true,1,'Wybierz · zakryta karta rywala'],[false,1,'Dołącz do łańcucha · Solemn Judgment'],[false,1,'AI −4000 LP • zostaje 4000'],[false,1,'Aktywacja zanegowana · Mystical Space Typhoon · przez Solemn Judgment']])
  assert.deepEqual(r.lp,[4000,8000])
  // Poza odpowiedzią AI nie aktywuje przed Main Phase 1 niczego własnego.
  assert.ok(!r.early.some(l=>/Elfnote/.test(l)))
  assert.equal(r.main[0],'Special Summon · Elfnote Lucina')
})
test('Przed planem tury: efekt dostępny tylko w Standby Phase AI aktywuje jak dotąd',()=>{
  // Treeborn Frog w cmentarzu AI: opcjonalne przywołanie wyłącznie w Standby Phase, w tym samym oknie co efekt Reginy.
  const r=earlyTurn({library:[elfLine()],placed:[{code:FROG,player:0,location:16,sequence:0,position:5}]})
  handed(r)
  assert.deepEqual(r.hand,elfHand)
  assert.deepEqual(r.early,['Dołącz do łańcucha · Treeborn Frog'])
  assert.ok(r.held.length&&r.held.every(([code])=>code===REGINA))
})
test('Przed planem tury: bez linii w bibliotece AI gra jak dotąd',()=>{
  // Pusta biblioteka: nie ma linii, którą wcześniejsza aktywacja mogłaby zepsuć, więc Regina idzie w Draw Phase jak przed zmianą.
  const bare=earlyTurn({})
  handed(bare)
  assert.deepEqual(bare.hand,elfHand)
  assert.deepEqual([bare.early[0],bare.held],['Dołącz do łańcucha · Elfnote Regina',[]])
})
test('Przed planem tury: krok linii biblioteki nagrany w Draw Phase AI nadal wykonuje, a przy linii bez tego kroku ten sam efekt czeka',()=>{
  // Wbudowana Ars Magna: linie solvera dla Griffoh zaczynają się jego szybkim efektem z ręki w Draw Phase (ziarno 12: Griffoh w ręce);
  // własna linia „Griffoh → Mind Shuffle i Black Chaos” zaczyna od czynności Main Phase.
  const magna=parse(readFileSync('ars-magna.ydk','utf8')),deck={main:magna.main,extra:magna.extra}
  const file=JSON.parse(readFileSync('presets/ars-magna.lines.json','utf8')),slim=l=>({key:l.key,opening:l.opening,picks:l.picks,score:l.score,...(l.source?{source:l.source}:{})})
  const lines=file.lines.filter(l=>String(l.key).startsWith(GRIFFOH+'_')).map(slim),own=file.own.filter(l=>l.opening.join()===String(GRIFFOH)).map(slim)
  assert.deepEqual([lines.length,own.length],[5,1])
  const withLine=earlyTurn({ai:deck,seed:12,library:lines}),alone=earlyTurn({ai:deck,seed:12,library:own})
  handed(withLine);handed(alone)
  assert.ok(withLine.hand.includes(GRIFFOH))
  assert.equal(withLine.early[0],'Dołącz do łańcucha · Griffoh')
  assert.deepEqual(withLine.held,[])
  assert.deepEqual(alone.early,[])
  assert.ok(alone.held.length&&alone.held.every(([code])=>code===GRIFFOH))
})

// Tura rywala z modelem linii jego archetypu (scout.js lineThreat): wybór celu negacji. Bez zegara ściennego (untimed), stałe ziarna.
// Scenariusz na kartach położonych przed rozdaniem: AI ma zakryty Magic Jammer; gracz ma odkrytego Mystical Elf (otwarcie linii
// z modelu), zakryte Monster Reborn i Pot of Greed oraz potwora w cmentarzu. W turze 2 gracz aktywuje Monster Reborn, potem Pot of Greed.
const ELF=15025844
const jamPlaced=[{code:JAMMER,player:0,location:8,sequence:2,position:8},{code:ELF,player:1,location:4,sequence:2,position:1},
  {code:REBORN,player:1,location:8,sequence:0,position:8},{code:POT,player:1,location:8,sequence:1,position:8},{code:CELTIC,player:1,location:16,sequence:0,position:5}]
function jamTurn(scout){
  const deck={main:Array(40).fill(CELTIC),extra:[]}
  const game=createTraining({ai:deck,player:deck,seed:1,library:[],turns:2,first:'ai',untimed:true,shuffle:2,level:'fast',strategy:'midrange',placed:jamPlaced,scout})
  try{
    game.begin()
    let state=game.step()
    const done=new Set()
    for(let n=0;n<400&&state.status!=='handed'&&state.status!=='unsupported';n++){
      if(state.status!=='reaction'){state=game.step();continue}
      let o=null
      if(state.prompt==='SELECT_IDLECMD'&&game.info().turn===2)for(const [k,re] of [['reborn',/^Aktywuj · Monster Reborn/],['pot',/^Aktywuj · Pot of Greed/]]){
        if(done.has(k))continue
        o=state.options.find(x=>re.test(x.label))
        if(o){done.add(k);break}
      }
      o??=state.options.find(x=>x.pass)??state.options.find(x=>/Zakończ|Koniec/.test(x.label))??state.options[0]
      state=game.answer(o.id)
    }
    const log=game.log(),labels=log.map(e=>(e.rival?'G ':'A ')+e.turn+' '+e.label),stats=game.stats().ai
    return {state,fault:game.fault(),labels,t2:labels.filter(l=>l[2]==='2'),replies:game.replies().map(r=>[r.code,r.kind,r.against,r.why]),
      saved:stats.saved,held:stats.held,saves:game.trace().filter(t=>t.ev==='save').map(t=>[t.code,t.next]),view:game.view(),log}
  }finally{game.close()}
}
test('Tura rywala: bez modelu linii AI odpowiada jak dotąd, z modelem jedyna negacja czeka na kartę linii i w nią trafia',()=>{
  const plain=jamTurn(false),empty=jamTurn({v:1,lines:[],chokes:{}}),lined=jamTurn({v:1,chokes:{},lines:[{o:[ELF],s:10,a:[POT]}]})
  for(const r of [plain,empty,lined])assert.deepEqual([r.state,r.fault],[{status:'handed',issue:null},null])
  // Bez modelu: przebieg tury 2 zapisany z kopii simulator.js sprzed zmiany (4dc0fae). Monster Reborn (tekst: przywołanie, 2)
  // przekracza próg strategii Midrange i zabiera jedyną negację; Pot of Greed przechodzi.
  // Jedyny cel Monster Reborn wybiera się sam, ale zostaje wpis.
  assert.deepEqual(plain.t2,['G 2 Aktywuj · Monster Reborn','G 2 Wybierz · Celtic Guardian','A 2 Dołącz do łańcucha · Magic Jammer','A 2 Wybierz · Celtic Guardian',
    'A 2 Aktywacja zanegowana · Monster Reborn · przez Magic Jammer','G 2 Aktywuj · Pot of Greed','G 2 Zakończ turę (End Phase)','G 2 Wybierz · Celtic Guardian + Celtic Guardian'])
  assert.deepEqual(plain.replies,[[JAMMER,'negacja',REBORN,'przywołanie']])
  assert.deepEqual([plain.saved,plain.saves],[0,[]])
  // Pusty (nieużywalny) model: cały przebieg gry identyczny z grą bez modelu.
  assert.deepEqual(empty.labels,plain.labels)
  assert.deepEqual([empty.replies,empty.saved],[plain.replies,0])
  // Model: rywal pokazał otwarcie linii (odkryty Mystical Elf), a linia aktywuje dalej Pot of Greed. Monster Reborn jest spoza linii,
  // więc negacja czeka (stats.saved, ślad „save” ze wskazaniem późniejszego celu) i pada na Pot of Greed, choć jego tekst jest wart mniej.
  assert.deepEqual(lined.t2,['G 2 Aktywuj · Monster Reborn','G 2 Wybierz · Celtic Guardian','G 2 Aktywuj · Pot of Greed','A 2 Dołącz do łańcucha · Magic Jammer','A 2 Wybierz · Celtic Guardian',
    'A 2 Aktywacja zanegowana · Pot of Greed · przez Magic Jammer','G 2 Zakończ turę (End Phase)'])
  assert.deepEqual(lined.replies,[[JAMMER,'negacja',POT,'kluczowa karta linii']])
  assert.deepEqual([lined.saved,lined.saves],[1,[[REBORN,POT]]])
  // Tura 1 (własna tura AI) nie zależy od modelu.
  assert.deepEqual(lined.labels.filter(l=>l[2]==='1'),plain.labels.filter(l=>l[2]==='1'))
  // Wpis o odpowiedzi podaje tylko jawne karty; model ani wstrzymanie nie trafiają do widoku gracza.
  assert.ok(!/share|later|scout|"saved"/.test(JSON.stringify([lined.view,lined.log],(k,v)=>typeof v==='bigint'?String(v):v)))
})
test('Tura rywala: w grze dwóch AI bez modelu decyzje są identyczne jak przed zmianą, z modelem odpowiedź trafia w kartę linii rywala',()=>{
  // Wbudowane talie Branded (AI) i Memento (drugie AI), ziarno 3, poziom Szybki. Skrót przebiegu bez modelu po obu stronach pochodzi
  // z kopii simulator.js sprzed zmiany (4dc0fae): ta sama gra, wpis po wpisie.
  const read=id=>{const d=parse(readFileSync(id+'.ydk','utf8'));return {main:d.main,extra:d.extra}}
  const full=id=>JSON.parse(readFileSync('presets/'+id+'.lines.json','utf8')).lines
  const slim=lines=>lines.filter(l=>l.picks?.length).map(l=>({key:l.key,opening:l.opening,picks:l.picks,score:l.score}))
  const branded=read('branded'),memento=read('memento'),named=n=>[...memento.main,...memento.extra].find(id=>card(id).name===n)
  const VEILER=97268402,SHLEEPY=named('Mementotlan Shleepy'),GOBLIN=named('Mementotlan Goblin')
  function duel(scout){
    const game=createTraining({ai:branded,player:memento,seed:3,library:slim(full('branded')),turns:2,first:'ai',level:'fast',untimed:true,shuffle:2,
      // Skrót pochodzi z wersji, w której AI znało układ talii: fair:false odtwarza ją co do wpisu.
      fair:false,rival:{library:slim(full('memento')),level:'fast',scout:false},scout})
    try{
      let state=game.begin()
      for(let n=0;n<200&&state.status!=='handed'&&state.status!=='unsupported';n++)state=game.step()
      const labels=game.log().map(e=>(e.rival?'R ':'A ')+e.turn+' '+e.label)
      return {state,labels,hash:createHash('sha1').update(JSON.stringify(labels)).digest('hex').slice(0,12),replies:game.replies().map(r=>[r.turn,r.code,r.kind,r.against,r.why])}
    }finally{game.close()}
  }
  const plain=duel(false)
  assert.deepEqual(plain.state,{status:'handed',issue:null})
  assert.deepEqual([plain.labels.length,plain.hash],[30,'02f0e6a0c66b'])
  assert.deepEqual(plain.replies,[[2,VEILER,'negacja',SHLEEPY,'przywołanie z Extra Decku']])
  // Model archetypu z biblioteki Memento (linie z notatkami kroków, jak w aplikacji): ta sama negacja pada na kartę linii rywala
  // (jej tekst sam nie przekraczał progu), zamiast czekać na pierwszy efekt z mocnym tekstem.
  const model=scoutModel(full('memento')),lined=duel(model)
  assert.deepEqual(lined.state,{status:'handed',issue:null})
  assert.deepEqual(lined.replies,[[2,VEILER,'negacja',GOBLIN,'kluczowa karta linii']])
  assert.ok(model.lines.some(l=>l.a.includes(GOBLIN)))
  // Tura 1 (własna tura AI) nie zależy od modelu.
  assert.deepEqual(lined.labels.filter(l=>l.startsWith('A 1 ')),plain.labels.filter(l=>l.startsWith('A 1 ')))
})
// W3: podwójny budżet rozgrywek tylko tam, gdzie linia z biblioteki nie prowadzi. Talia Unchained (preset), gracz bierny, poziom Szybki, untimed.
function budgetTurn(seed,library,{ash=false,baseline=false}={}){
  const read=id=>{const d=parse(readFileSync(id+'.ydk','utf8'));return {main:d.main,extra:d.extra}}
  const ASH=14558127
  const game=createTraining({ai:read('unchained'),player:ash?{main:Array(40).fill(ASH),extra:[]}:read('branded'),seed,library,turns:1,first:'ai',level:'fast',untimed:true,shuffle:2,baseline})
  try{
    let state=game.begin(),fired=null
    for(let n=0;n<4000&&state.status!=='handed'&&state.status!=='unsupported';n++){
      if(state.status!=='reaction'){state=game.step();continue}
      const top=state.chain?.at(-1)
      // Gracz odpala Ash Blossom w pierwszym oknie na ogniwo AI, poza tym pasuje.
      const pick=ash&&!fired&&state.prompt==='SELECT_CHAIN'&&top?.player===0?state.options.find(o=>!o.pass&&o.code===ASH):null
      if(pick)fired=top.code
      state=game.answer((pick??state.options.find(o=>o.pass)??state.options[0]).id)
    }
    const labels=game.log().map(e=>e.turn+' '+e.label)
    return {state,fired,labels,hash:createHash('sha1').update(JSON.stringify(labels)).digest('hex').slice(0,12),boosted:game.stats().ai.boosted,
      plans:game.trace().filter(x=>x.ev==='plan').map(p=>({again:!!p.again,boost:!!p.boost,runs:p.runs})),
      field:boardEffects(game.board(),card).interactions.filter(x=>x.zone!=='ręka').length}
  }finally{game.close()}
}
const unchainedLines=()=>JSON.parse(readFileSync('presets/unchained.lines.json','utf8')).lines.filter(l=>l.picks?.length)
  .map(l=>({key:l.key,opening:l.opening,picks:l.picks,score:l.score,...(l.source?{source:l.source}:{})}))
test('Budżet planu: ręka z kandydatem z biblioteki gra jak dotąd, ręka bez kandydata dostaje podwójny budżet rozgrywek i lepsze pole',()=>{
  // Ziarno 3 z liniami presetu: runda 1 planu ma kandydata. Skrót przebiegu z kopii simulator.js sprzed zmiany (b7d4864): ta sama gra.
  const lined=budgetTurn(3,unchainedLines())
  assert.deepEqual(lined.state,{status:'handed',issue:null})
  assert.deepEqual([lined.labels.length,lined.hash,lined.boosted],[44,'8b242294f685',0])
  assert.ok(lined.plans.length&&lined.plans.every(p=>!p.boost))
  // Ziarno 17 bez biblioteki: plan bez kandydata dostaje 2 × budżet (przed zmianą: 48 rozgrywek, pole bez interakcji,
  // Sharvara + Abominable Unchained Soul + Sarama); teraz Unchained Soul of Abominable Rage i Escape of the Unchained.
  const bare=budgetTurn(17,[])
  assert.deepEqual(bare.state,{status:'handed',issue:null})
  assert.ok(bare.boosted>0&&bare.plans[0].boost&&!bare.plans[0].again)
  assert.ok(bare.field>=2,'interakcje pola: '+bare.field)
  // Wersja odniesienia (baseline) nie planuje i nie dostaje dodatkowego budżetu.
  assert.equal(budgetTurn(17,[],{baseline:true}).boosted,0)
})
test('Budżet planu: przeliczenie planu po odpowiedzi rywala (Ash Blossom) dostaje podwójny budżet, pierwszy plan nie',()=>{
  // Ta sama ręka co wyżej (ziarno 3, linie presetu). Przed zmianą: plan po przerwaniu 43 rozgrywki, 2 interakcje pola.
  const r=budgetTurn(3,unchainedLines(),{ash:true})
  assert.deepEqual(r.state,{status:'handed',issue:null})
  assert.ok(r.fired)
  assert.deepEqual(r.plans.map(p=>[p.again,p.boost]),[[false,false],[true,true]])
  assert.ok(r.plans[1].runs>43&&r.boosted>0)
  assert.ok(r.field>=2,'interakcje pola: '+r.field)
})
// W4: pułapka aktywowana z ręki pod warunkiem pola (Infinite Impermanence) liczy się w ocenie planu jako ustawiona, po obu stronach porównania.
// Talia Cyber Dragon (preset) z liniami presetu i własnymi, gracz bierny, poziom Szybki, untimed.
function impermTurn(seed){
  const read=id=>{const d=parse(readFileSync(id+'.ydk','utf8'));return {main:d.main,extra:d.extra}}
  const file=JSON.parse(readFileSync('presets/cyber-dragon.lines.json','utf8'))
  const library=[...file.lines,...(file.own??[])].filter(l=>l.picks?.length&&l.opening?.length&&!isBattleLine(l)&&!isRivalLine(l))
    .map(l=>({key:l.key,opening:l.opening,picks:l.picks,score:l.score??0,...(l.source?{source:l.source}:{}),...(isEndLine(l)?{end:l.end}:{}),...(isWinLine(l)?{win:true}:{})}))
  const game=createTraining({ai:read('cyber-dragon'),player:read('branded'),seed,library,turns:1,first:'ai',level:'fast',untimed:true,shuffle:2})
  try{
    let state=game.begin()
    for(let n=0;n<4000&&state.status!=='handed'&&state.status!=='unsupported';n++){
      if(state.status!=='reaction'){state=game.step();continue}
      state=game.answer((state.options.find(o=>o.pass)??state.options[0]).id)
    }
    // Wpisy zdarzeń (walka, LP) opisują skutki, nie decyzje AI, więc nie wchodzą do skrótu przebiegu.
    const labels=game.log().filter(e=>!e.event||e.negate).map(e=>e.turn+' '+e.label),b=game.board()
    return {state,labels,hash:createHash('sha1').update(JSON.stringify(labels)).digest('hex').slice(0,12),board:b,
      field:boardEffects(b,card).interactions.filter(x=>x.zone!=='ręka').length}
  }finally{game.close()}
}
test('Ocena planu: Infinite Impermanence w ręce liczona jako ustawiona, więc AI gra linię zamiast samego Set; ręce bez niej grają jak dotąd',()=>{
  const IMPERM=10045474,KNIGHT=29301450
  // Ziarno 7 (Imperm, Limiter Removal, Cyberdark Chimera…): przed zmianą (7710a4e) AI tylko ustawiało Imperm i Limiter Removal (3 wpisy,
  // pole z 1 interakcją), bo każda linia „traciła” interakcję Impermy z ręki. Teraz Cyberdark Chimera → S:P Little Knight, a Imperm i tak zakryta.
  const r=impermTurn(7)
  assert.deepEqual(r.state,{status:'handed',issue:null})
  assert.ok(r.labels.some(l=>l.startsWith('1 Normal Summon')),r.labels.join(' | '))
  assert.ok(r.board.monsters.includes(KNIGHT)&&r.board.facedown.includes(IMPERM))
  assert.ok(r.field>=2,'interakcje pola: '+r.field)
  // Ziarno 3: Imperm w ręce, ale nic nie poprawia stanu (jak przed zmianą); ziarno 4: ręka bez Impermy, przebieg jak przed zmianą (skróty z 7710a4e).
  // Skrót ziarna 4 zmieniły tylko nazwy potworów Fusion i ich materiałów, wcześniej podpisanych jako zakryte karty; ruchy AI są te same.
  assert.deepEqual([3,4].map(s=>{const x=impermTurn(s);return [x.state.status,x.labels.length,x.hash]}),[['handed',3,'1afffb6e5662'],['handed',45,'6fb31fc35455']])
})
