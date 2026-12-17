import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {OcgMessageType as M} from 'ocgcore-wasm'
import {parse,card} from './cards.js'
import {explainStep} from './step-notes.js'
import {discover} from './discovery.js'
import {replay,battleChoices,BP_STEP} from './decisions.js'
import {lesson,annotate} from './studio-engine.js'
import {runSecond,fieldMonsters,SUMMONED_SKULL,MYSTICAL_ELF} from './battle.js'
import {burnLabel,isBattleLine,battleScenario,isWinLine} from './manual-data.js'
import {distinct} from './deep-options.js'

const skull=parse(readFileSync('skull-servant.ydk','utf8'))
const SERVANT=32274490,KING=36021814,FOOLISH=81439173
test('Gra jako drugi: tury 1 i 2 mijają bez zagrań, gracz nie dobiera, pole rywala według scenariusza, w turze gracza jest Battle Phase',()=>{
  const seen=[]
  for(const scenario of ['empty','one','two']){
    let first=null,draws=0
    runSecond(scenario)(skull,[SERVANT],(m,snapshot,extra,layout,query)=>{
      first={type:m.type,player:m.player,bp:!!m.to_bp,hand:snapshot().hand,rival:fieldMonsters(query,1).map(c=>[c.code,c.position,c.attack,c.defense])}
    },{onMessages(ms){for(const x of ms)if(x.type===M.DRAW&&x.player===0)draws++}})
    assert.deepEqual([first.type,first.player,first.bp,first.hand,draws],[M.SELECT_IDLECMD,0,true,[SERVANT],0])
    seen.push(first.rival)
  }
  assert.deepEqual(seen,[[],[[SUMMONED_SKULL,1,2500,1200]],[[MYSTICAL_ELF,4,800,2000],[SUMMONED_SKULL,1,2500,1200]]])
  assert.throws(()=>runSecond('three'))
})
test('Wariant „1.3 • OTK jako drugi”: ataki w Battle Phase, obrażenia i LP rywala w linii, odtworzenie i etap Battle Phase',()=>{
  const r=discover(skull,[FOOLISH],{budget:2,method:'deep',battle:'one'})
  assert.deepEqual(r.issues,[])
  assert.ok(r.lines.length>1)
  assert.ok(r.lines.every(l=>l.battle==='one'&&Number.isInteger(l.bp)&&l.lp===8000-l.damage&&!l.win))
  for(let i=1;i<r.lines.length;i++)assert.ok(r.lines[i-1].damage>=r.lines[i].damage)
  // King of the Skull Servants (3800 ATK) niszczy Summoned Skull (2500 ATK w ataku): 1300
  const top=r.lines[0]
  assert.equal(top.damage,1300)
  assert.equal(r.stats.damage,1300)
  assert.ok(top.board.monsters.includes(KING))
  assert.deepEqual(top.steps[top.bp],BP_STEP)
  for(const l of r.lines.slice(0,6))assert.ok(replay(skull,[FOOLISH],l))
  assert.equal(replay(skull,[FOOLISH],{...top,damage:2000}),false)
  // ta sama linia bez scenariusza nie odtworzy się w turze 1
  let plain
  try{plain=replay(skull,[FOOLISH],{...top,battle:undefined})}catch{plain=false}
  assert.equal(plain,false)
  const route=lesson(skull,[FOOLISH],top)
  assert.deepEqual([route.battle,route.bp,route.damage,route.lp,route.win],['one',top.bp,1300,6700,undefined])
  const fight=route.frames.at(-2)
  assert.equal(fight.phase,'battle')
  assert.deepEqual(fight.attacks,[{a:KING,t:SUMMONED_SKULL,damage:1300,kill:true}])
  assert.deepEqual(fight.moves.slice(0,2),['Atak · King of the Skull Servants','Wybierz · Summoned Skull'])
  assert.deepEqual([route.frames[0].lp,fight.lp,route.frames.at(-1).lp],[8000,8000,6700])
  const notes=annotate(skull,{...route,opening:[FOOLISH]})
  assert.equal(notes.notes.length,route.frames.length)
  // Cel ataku ginie w walce: opis kroku nie mówi o efekcie, a plan animacji pokazuje zniszczenie.
  const target=explainStep(fight.moves[1],notes.notes[route.frames.length-2][1],card)
  assert.match(target.detail.join(' '),/Ruch kart: z pola na cmentarz po zniszczeniu w walce\./)
  assert.doesNotMatch(target.detail.join(' '),/efektem/)
  assert.ok(isBattleLine(route)&&!isWinLine(route))
  assert.equal(burnLabel(route),'Obrażenia • 1300 • 1 potwór')
  // powtarzalność
  assert.deepEqual(discover(skull,[FOOLISH],{budget:2,method:'deep',battle:'one'}).hashes,r.hashes)
})
test('OTK jako drugi: LP rywala spadają do 0 w Battle Phase, linia kończy się zwycięstwem',()=>{
  const settings={rivalLP:300}
  const r=discover(skull,[SERVANT],{budget:2,method:'deep',battle:'empty',settings})
  assert.ok(r.stats.wins>=1)
  const best=r.lines[0]
  assert.deepEqual([best.win,best.lp,best.damage,best.battle],[true,0,300,'empty'])
  assert.ok(replay(skull,[SERVANT],best,null,settings))
  const route=lesson(skull,[SERVANT],best,settings)
  assert.ok(route.win&&route.frames.at(-2).phase==='battle')
  assert.deepEqual(route.frames.at(-2).attacks,[{a:SERVANT,t:null,damage:300,kill:false}])
  assert.equal(burnLabel(route),'OTK • 300 • puste pole')
})
test('OTK jako drugi: równe ataki to jeden wybór, opcje Battle Phase, scenariusze i warianty, których nie da się łączyć',()=>{
  const m={type:M.SELECT_BATTLECMD,player:0,chains:[],to_m2:true,to_ep:true,attacks:[{code:SERVANT,attack:300,can_direct:false},{code:SERVANT,attack:300,can_direct:false},{code:SERVANT,attack:600,can_direct:false}]}
  const options=battleChoices(m)
  assert.deepEqual(options.map(c=>c.label),['Atak · Skull Servant','Atak · Skull Servant','Atak · Skull Servant','Zakończ Battle Phase'])
  assert.deepEqual(distinct(m,options).map(c=>c.response.index),[0,2,null])
  assert.deepEqual(['empty','one','two','x','constructor'].map(battleScenario),['puste pole','1 potwór','2 potwory',null,null])
  assert.throws(()=>discover(skull,[SERVANT],{budget:1,method:'deep',battle:'three'}))
  assert.throws(()=>discover(skull,[SERVANT],{budget:1,method:'deep',battle:'one',burn:true}))
  assert.throws(()=>discover(skull,[SERVANT],{budget:1,method:'deep',battle:'one',endTurn:true}))
  // zwykłe 1.3 bez pól OTK
  assert.ok(discover(skull,[SERVANT],{budget:1,method:'deep'}).lines.every(l=>!('battle' in l)&&!('bp' in l)&&!('damage' in l)))
})
