import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {OcgMessageType as M,OcgResponseType as R} from 'ocgcore-wasm'
import {parse} from './cards.js'
import {discover} from './discovery.js'
import {replay,choices,END_STEP,canEnd} from './decisions.js'
import {lesson,annotate} from './studio-engine.js'
import {runRival,rivalMove,rivalTracker,rivalField,ANCIENT_RULES,SUMMONED_SKULL,WARWOLF} from './rival.js'
import {isRivalLine,rivalScenario,rivalLabel,isEndLine,mainLine} from './manual-data.js'
import {optionKey} from './deep-options.js'

const unchained=parse(readFileSync('unchained.ydk','utf8'))
const ARUHA=26236560,DOMINUS=40366667,SHYMA=31531914,RAKEA=53624265,REINCARNATION=67803035
const quiet=(m,deck)=>canEnd(m)?END_STEP.response:(choices(m,deck).find(c=>/^Pas$|Nie$|pasuje|odmawia/.test(c.label))??choices(m,deck)[0]).response
test('Tura rywala według scenariusza: zagrania rywala, ataki bezpośrednie, LP, koniec na początku tury 3 bez dobierania gracza',()=>{
  for(const [scenario,said,lps,theirs] of [
    ['special',['Rywal aktywuje · Ancient Rules','Rywal: Normal Summon · Gene-Warped Warwolf','Rywal przechodzi do Battle Phase','Rywal atakuje bezpośrednio · Summoned Skull','Rywal atakuje bezpośrednio · Gene-Warped Warwolf','Rywal kończy Battle Phase','Rywal kończy turę (End Phase)'],[3500,8000],2],
    ['summon',['Rywal: Normal Summon · Gene-Warped Warwolf','Rywal przechodzi do Battle Phase','Rywal atakuje bezpośrednio · Gene-Warped Warwolf','Rywal kończy Battle Phase','Rywal kończy turę (End Phase)'],[6000,8000],1]]){
    const labels=[],tracker=rivalTracker()
    let over=0,draws=0,end=null
    runRival(scenario,{onRival:x=>labels.push(x)})(unchained,[ARUHA],(m,snapshot,extra,layout,query)=>{
      if(!m){over++;end={hand:snapshot().hand,theirs:rivalField(query),rival:layout(1).m.filter(Boolean).map(c=>c[0])};return}
      return quiet(m,unchained)
    },{stopOnTurn:1,onMessages(ms){tracker.feed(ms);for(const x of ms)if(x.type===M.DRAW&&x.player===0)draws++}})
    assert.deepEqual(labels,said)
    assert.deepEqual([over,draws,end.hand,end.theirs,tracker.lps,tracker.removed,tracker.turn],[1,0,[ARUHA],theirs,lps,0,3])
    assert.deepEqual(end.rival,scenario==='special'?[SUMMONED_SKULL,WARWOLF]:[WARWOLF])
  }
  assert.throws(()=>runRival('x'))
  assert.deepEqual(['summon','special','x','constructor'].map(s=>!!rivalScenario(s)),[true,true,false,false])
})
test('Skrypt rywala: cel ataku = najsilniejszy potwór gracza, którego zniszczy; strefa liczona od strony rywala',()=>{
  const mine=[{attack:1500,defense:1500,position:1},null,{attack:1800,defense:1000,position:1},{attack:2600,defense:0,position:1}]
  const query=(p,loc)=>p===0?mine:[{attack:2000,position:1,code:WARWOLF}]
  const state={atk:2000}
  const pick=rivalMove({type:M.SELECT_CARD,player:1,min:1,max:1,selects:[0,2,3].map(sequence=>({code:1,controller:0,location:4,sequence}))},query,state)
  assert.deepEqual(pick.response.indicies,[1])
  // równy ATK nie niszczy: Warwolf (2000) nie atakuje potwora z 2000 ATK, wybiera słabszego
  mine[2].attack=2000
  assert.deepEqual(rivalMove({type:M.SELECT_CARD,player:1,min:1,max:1,selects:[0,2,3].map(sequence=>({code:1,controller:0,location:4,sequence}))},query,state).response.indicies,[0])
  // atakujący z 2000 ATK nie zniszczy niczego przy samym potworze 2600 ATK: bez ataku
  const strong=(p)=>p===0?[{attack:2600,defense:0,position:1}]:[{attack:2000,position:1}]
  assert.deepEqual(rivalMove({type:M.SELECT_BATTLECMD,player:1,attacks:[{code:WARWOLF,sequence:0}],chains:[],to_m2:true,to_ep:true},strong).response,{type:R.SELECT_BATTLECMD,action:2,index:null})
  const place=rivalMove({type:M.SELECT_PLACE,player:1,count:1,field_mask:~0b11},query)
  assert.deepEqual(place.response.places,[{player:1,location:4,sequence:0}])
  assert.deepEqual(rivalMove({type:M.SELECT_IDLECMD,player:1,activates:[{code:ANCIENT_RULES}],summons:[{code:WARWOLF}],to_bp:true},query).response,{type:R.SELECT_IDLECMD,action:5,index:0})
  // koniec tury jako opcja solvera: jeden wybór
  assert.equal(optionKey({type:M.SELECT_IDLECMD},END_STEP),'i7')
})
test('Wariant „1.3 • przez turę rywala”: koniec tury jako gałąź, odpowiedź w turze rywala (Dominus Impulse z ręki), zapis i odtworzenie',()=>{
  const r=discover(unchained,[DOMINUS],{budget:2,method:'deep',rival:'special'})
  assert.deepEqual(r.issues,[])
  assert.ok(r.lines.length>=2&&r.lines.every(l=>l.rival==='special'&&Number.isInteger(l.end)&&Array.isArray(l.lps)&&l.removed>=0))
  for(let i=1;i<r.lines.length;i++)assert.ok(r.lines[i-1].kept-r.lines[i-1].theirs>=r.lines[i].kept-r.lines[i].theirs)
  // Dominus w ręce do tury rywala: koniec tury od razu, negacja Ancient Rules (Summoned Skull zostaje w ręce rywala)
  const held=r.lines.find(l=>l.end===0)
  assert.ok(held)
  assert.deepEqual(held.steps[0],END_STEP)
  assert.deepEqual([held.actions,held.kept,held.theirs,held.removed,held.lps],[0,0,1,0,[6000,8000]])
  assert.ok(held.steps.some(s=>s.label==='Dołącz do łańcucha · Dominus Impulse'))
  for(const l of r.lines)assert.ok(replay(unchained,[DOMINUS],l))
  assert.equal(replay(unchained,[DOMINUS],{...held,theirs:2}),false)
  const route=lesson(unchained,[DOMINUS],held)
  assert.deepEqual(route.frames.map(f=>f.phase),['end','rival',undefined])
  const turn=route.frames[1]
  assert.ok(turn.moves.includes('Dołącz do łańcucha · Dominus Impulse'))
  assert.deepEqual(turn.rivalMoves[0],{at:0,label:'Rywal aktywuje · Ancient Rules'})
  assert.ok(turn.rivalMoves.some(x=>x.label==='Rywal atakuje bezpośrednio · Gene-Warped Warwolf'))
  assert.deepEqual([route.rival,route.removed,route.kept,route.theirs,route.lps,route.frames.at(-1).lps,route.frames[0].lps],['special',0,0,1,[6000,8000],[6000,8000],[8000,8000]])
  assert.deepEqual(route.frames.at(-1).rival.filter(Boolean).map(c=>c[0]),[WARWOLF])
  const saved={...route,key:'x'}
  assert.ok(isRivalLine(saved)&&isEndLine(saved))
  assert.equal(rivalLabel(saved),'Przez turę rywala • usunięto 0')
  const main=mainLine(saved)
  assert.deepEqual([main.picks,main.rival,main.removed,main.frames.length,main.frames[0].phase],[[],undefined,undefined,1,undefined])
  assert.deepEqual(annotate(unchained,saved).notes,route.frames.map(f=>f.notes))
  // powtarzalność
  assert.deepEqual(discover(unchained,[DOMINUS],{budget:2,method:'deep',rival:'special'}).hashes,r.hashes)
})
test('Wariant przez turę rywala: Link Summon z potworami rywala w jego turze (Rakea + Reincarnation, budżet 12); błędne połączenia wariantów',()=>{
  const hand=[RAKEA,REINCARNATION]
  const r=discover(unchained,hand,{budget:12,method:'deep',rival:'special'})
  assert.deepEqual(r.issues,[])
  const top=r.lines[0]
  assert.deepEqual([top.removed,top.theirs,top.lps],[2,0,[8000,8000]])
  assert.ok(top.kept>top.theirs)
  assert.equal(r.stats.removed,Math.max(...r.lines.map(l=>l.removed)))
  // oba potwory rywala odchodzą jako materiał Link (Unchained Soul of Rage, potem Unchained Hunger)
  let turn=0,linked=0
  assert.ok(replay(unchained,hand,top,null,{onMessages(ms){for(const m of ms){if(m.type===M.NEW_TURN)turn++;if(turn===2&&m.type===M.MOVE&&m.from.controller===1&&m.from.location===4&&m.reason&0x10000000)linked++}}}))
  assert.equal(linked,2)
  assert.throws(()=>discover(unchained,[SHYMA],{budget:1,method:'deep',rival:'x'}))
  assert.throws(()=>discover(unchained,[SHYMA],{budget:1,method:'deep',rival:'special',burn:true}))
  assert.throws(()=>discover(unchained,[SHYMA],{budget:1,method:'deep',rival:'special',battle:'one'}))
  assert.ok(discover(unchained,[SHYMA],{budget:1,method:'deep',endTurn:true}).lines.every(l=>!('rival' in l)&&!('removed' in l)))
})
