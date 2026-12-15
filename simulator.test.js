import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {parse} from './cards.js'
import {discover} from './discovery.js'
import {lesson} from './studio-engine.js'
import {drive} from './fraktall-path.js'
import {manualLine} from './manual.js'
import {OcgMessageType as M,OcgResponseType as R} from 'ocgcore-wasm'
import {firstTurn,mirror,createTraining,selectLine,defaultResponse,developChoice,attackChoice,attackThreat,replyChoice,placeChoices,playerChoices} from './simulator.js'
import {playGame,playSet,careful,decks} from './sim-duel.js'

const ai=parse(readFileSync('fraktall-5JLmaw.ydk','utf8')),player=parse(readFileSync('toon.ydk','utf8'))
const opening=[87209160],ash=14558127
function session(library){return createTraining({ai,player,seed:22,library})}
function play(library,interrupt){
  const game=session(library)
  let reacted=false,sawStarter=false,last
  try{
    let state=game.step()
    while(state.status==='reaction'){
      assert.deepEqual(Object.keys(state).sort(),['chain','hand','options','phase','prompt','status'])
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
    assert.equal(sawStarter,!!library.length)
    assert.equal(reacted,interrupt)
    assert.throws(()=>game.step(),/not-ready/)
    return game.diagnostics()
  }finally{game.close()}
}
function verify(library,total){
  for(const stop of [false,true]){
    assert.deepEqual(play(library,stop),{executed:stop?2:total,total,handed:true,issue:null,
      reason:stop?'diverged:SELECT_IDLECMD':'complete'})
  }
}
test('AI: liczy kopie, preferuje własne/importowane, potem wynik solvera',()=>{
  const line={opening:[1],score:2,picks:[0]},better={...line,score:10}
  const own={...line,opening:[1,1,2,3,4],source:{kind:'import'}}
  const library=[line,better,own]
  assert.equal(selectLine([1,2,3,4,5],library),better)
  assert.equal(selectLine([4,3,1,2,1],library),own)
  assert.equal(selectLine([2,3,4,5,6],library),undefined)
})
test('AI: solver na pięciu kartach, pas 7/7 vs Ash 2/7',()=>{
  const raw=discover(ai,opening,{budget:1,depth:12}).lines[0]
  const solver=lesson(ai,opening,raw)
  assert.equal(solver.picks.length,10)
  verify([solver],7)
})
test('AI: linia ręczna, pas 129/129 vs Ash 2/129',()=>{
  const oracle=drive(ai,opening)
  const {picks}=lesson(ai,opening,{steps:oracle.steps,board:oracle.next.board})
  assert.equal(picks.length,174)
  const {line}=manualLine(ai,opening,picks)
  verify([line],129)
})
test('AI: brak linii oddaje turę, uszkodzony zapis jawnie zatrzymuje sesję',()=>{
  assert.equal(play([],false).reason,'no-line')
  assert.deepEqual(session([{opening,picks:[255]}]).step(),{status:'unsupported',issue:'invalid-line'})
})
test('AI: po przerwaniu gra inną linię z ręki, a log i widok nie pokazują jej ukrytych kart',()=>{
  const build=(id,score)=>{
    const raw=discover(ai,[id],{budget:1,depth:12}).lines[0]
    return raw&&{...lesson(ai,[id],raw),key:String(id),score}
  }
  const library=[build(opening[0],9),...[97268402,59438930,32236916,10045474].map(id=>build(id,1))].filter(Boolean)
  const game=createTraining({ai,player,seed:22,library}),seen=[]
  let used=false,shown=0
  try{
    let state=game.step(true)
    for(let n=0;n<400&&(state.status==='step'||state.status==='reaction');n++){
      seen.push(JSON.stringify([state,game.view(),game.log()]))
      // Jeden krok to dokładnie jedna pokazana decyzja AI.
      if(state.status==='step')assert.equal(game.log().length,shown+1)
      shown=game.log().length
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
    const game=createTraining({ai:demo,player,seed:4,library:[],turns:2})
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
  // Kilka stref naraz: jeden gotowy zestaw.
  assert.deepEqual(placeChoices({...m,count:2}).map(c=>c.response.places.length),[2])
})
const passive=state=>state.options.find(x=>x.pass)??state.options.find(x=>/Zakończ/.test(x.label))??state.options[0]
test('Pełne gry: sześć pojedynków kończy się wynikiem, AI gra linie z biblioteki także po turze 1',()=>{
  const t=playSet([1,2,5])
  assert.deepEqual([t.games,t.stopped,t.result,t.limit,t.unhandled,t.issues],[6,0,6,0,{},[]])
  assert.ok(t.lateLines>0&&t.turns>12)
  // To samo ziarno i ta sama polityka gracza dają ten sam przebieg.
  const run=()=>{const r=playGame({ai:'toon',player:'demo',seed:5});return [r.info,r.log,r.lines.map(l=>[l.turn,l.executed,l.end]),r.replies]}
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
    const text=JSON.stringify([state,view,log,game.replies(),game.stops(),game.info()])
    for(const id of secret)assert.ok(!text.includes(String(id)),'tura '+game.info().turn+' karta '+id)
  }})
  assert.deepEqual([r.state,r.info.end],[{status:'handed',issue:null},'win'])
  assert.ok(r.info.turn>5&&states>30&&checked>50,[r.info.turn,states,checked].join())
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
