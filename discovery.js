import {OcgMessageType as M} from 'ocgcore-wasm'
import {choices,searchChoices,lineChoices,equal,cutIssue,END_STEP,canEnd,BP_STEP,canBattle} from './decisions.js'
import {run} from './engine.js'
import {card} from './cards.js'
import {value as boardValue,fieldValue} from './evaluate.js'
import {optionKey,repeatsOrder,distinct,position} from './deep-options.js'
import {effectPlaceMatters,effectPlaceValue} from './board-effects.js'
import {burnSource} from './psct.js'
import {runSecond,attackPotential,attackOrder,fight,isScenario} from './battle.js'
import {runRival,isRivalScenario,rivalTracker,rivalField,rivalSummary,rivalEdge} from './rival.js'
import {usesDraw} from './hand-data.js'
import {createHash} from 'node:crypto'

export const fingerprint=line=>createHash('sha256').update(JSON.stringify([line.steps,line.board])).digest('hex')
const sum=(list,fn)=>list.reduce((n,x)=>n+fn(x),0)
const drawOrder=(a,b)=>Number(usesDraw(a.draws,a.board))-Number(usesDraw(b.draws,b.board))
const preferLine=(line,old)=>!old||drawOrder(line,old)<0||drawOrder(line,old)===0&&(line.actions<old.actions||line.actions===old.actions&&line.steps.length<old.steps.length)
const features=new Map()
function info(id){
  if(features.has(id))return features.get(id)
  const c=card(id)??{text:''},s=c.text
  const result={
    trap:!!(c.type&4), field:!!(c.type&0x80000),monster:!!(c.type&1),
    extra:!!(c.type&0x4802040),atk:Math.max(c.attack||0,0),link:c.type&0x4000000?c.level:0,
    search:/from (?:your |the )?(?:hand or )?Deck|from your (?:hand or )?Deck/i.test(s),
    extends:/special summon this card from your hand/i.test(s),
    grave:/if this card is sent to the GY/i.test(s),
    disrupt:/negate|banish 1 card on the field|destroy 1 card|return .{1,35}to the hand/i.test(s),
    reactive:/your opponent|when a card or effect is activated/i.test(s),
    ignition:/send .{1,90}from your deck to the gy/i.test(s),
    random:/excavate|draw 1 card|draw 2 cards/i.test(s)
  }
  features.set(id,result)
  return result
}
// Resource score only. Text hints do not establish that a response can be activated.
export function score(b){
  return Math.round(10*(sum(b.monsters,id=>{
    const f=info(id)
    return 2+f.atk/2200+0.65*f.link+Number(f.disrupt)
  })+sum(b.spells,id=>1+Number(info(id).field)+Number(info(id).trap&&info(id).disrupt))
    +0.7*b.hand.length+0.15*Math.min(4,b.grave.length)))/10
}
export function priority(m,c,b){
  const r=c.response
  if(m.type===M.SELECT_IDLECMD){
    const src=({5:m.activates,0:m.summons,1:m.special_summons,4:m.spell_sets})[r.action][r.index]
    const f=info(src.code)
    if(r.action===4)return f.trap?4:0
    if(r.action===1)return 6+f.link+Number(f.disrupt)
    if(r.action===0)return 5+3*f.search+2*f.grave-2*f.reactive
    return 8+3*f.ignition+3*f.search+Number(f.field)+Number(f.extends)-3*f.random
  }
  if(m.type===M.SELECT_CHAIN){
    if(r.index===null)return 5
    const a=m.selects[r.index]
    return a.location===16?9:info(a.code).reactive?1:6
  }
  if(m.type===M.SELECT_EFFECTYN){
    const f=info(m.code)
    const accept=m.location===16||(!f.field&&!(f.disrupt&&f.extra)&&!f.random)
    return r.yes===accept?7:2
  }
  if(m.type===M.SELECT_OPTION)return r.index===1?6:5
  if(m.type===M.SELECT_PLACE){
    // Strefa przy karcie z warunkiem strzałek: najpierw ta, w której takie karty wskazują więcej potworów.
    const p=r.places?.length===1?r.places[0]:null
    return p&&p.player===0&&p.location===4&&m.place_zones&&m.place_card&&effectPlaceMatters(m.place_zones,m.place_card,card)?5+effectPlaceValue(m.place_zones,m.place_card,p.sequence,card):5
  }
  if(m.type===M.SELECT_CARD||m.type===M.SELECT_UNSELECT_CARD){
    if(r.index===null)return 9
    const selected=m.selects??m.select_cards
    return sum(r.indicies??[r.index],i=>{
      const a=selected[i],f=info(a.code)
      if(a.location===64)return 5+f.link+f.disrupt+Number(f.ignition)
      if(a.location!==1)return 5
      if(b.spells.includes(a.code)||b.monsters.includes(a.code))return 1
      return 4+2*f.field+2*f.ignition+2*f.search+3*(f.extends&&f.search)+f.grave-f.reactive
    })/Math.max(1,r.indicies?.length??1)
  }
  return 5
}
export function discover(deck,opening,{budget=10,width=4,depth,settings,variants=false,optimize=true,method,endTurn=false,burn=false,battle,rival,seeds}={}){
  if(method==='deep')return deepen(deck,opening,{budget,depth,settings,variants,endTurn,...(seeds?.length?{seeds}:{}),...(burn?{burn}:{}),...(battle?{battle}:{}),...(rival?{rival}:{})})
  depth??=128
  const boards=new Map(),seen=new Set(),issues=new Set()
  // Only an identical decision history in this search may reuse a result.
  // Similar public positions affect ordering but never rule out a legal branch.
  const root={children:new Map()},positions=new Map()
  const stats={prefixHits:0,positions:0,revisits:0,resumed:0}
  let pending=[]
  let beam=[[]],runs=0,cut=0,visits=0
  while(beam.length&&runs<budget){
    const candidates=[]
    for(const prefix of beam){
      if(runs>=budget)break
      runs++
      const steps=[],draws=[]
      let current,active=0,node=root
      try{
        run(deck,opening,(m,snapshot,extra,layout)=>{
          if(m.type===M.SELECT_IDLECMD||!current) current=snapshot()
          const idle=m.type===M.SELECT_IDLECMD
          if(idle&&active)visits++
          if(optimize&&idle&&node.board){
            if(!equal(current,node.board))throw Error('Niezgodność zapamiętanego pola')
            stats.prefixHits++
          }else if(idle&&active){
            if(optimize)node.board=current
            const key=JSON.stringify(variants?[current,steps.map(s=>s.label)]:current),line={board:current,steps:steps.slice(),draws:draws.slice(),actions:active,score:score(current)}
            const old=boards.get(key)
            if(preferLine(line,old))boards.set(key,line)
            seen.add(fingerprint(line))
          }
          if(steps.length>=depth){cut++;return}
          const available=searchChoices(choices(m,deck,m.type===M.SELECT_CARD?prefix[steps.length]:undefined),prefix[steps.length])
          if(available.cut)issues.add(cutIssue(m))
          if(!available.length){
            if(m.type!==M.SELECT_IDLECMD)issues.add('Brak obsługi: '+(M[m.type]??m.type))
            return
          }
          let visitsAtPosition
          if(optimize&&idle&&!node.expanded){
            const key=JSON.stringify([current,layout(),available])
            visitsAtPosition=positions.get(key)
            if(!visitsAtPosition)positions.set(key,visitsAtPosition=new Map())
            else stats.revisits++
            node.expanded=true
          }
          let next=prefix[steps.length]
          if(next){
            if(!available.some(c=>equal(c,next)))throw Error('Rozbieżność prefiksu')
          }else{
            const ranked=available.map(c=>({c,value:priority(m,c,current)-Math.min(3,visitsAtPosition?.get(c.label)||0)})).sort((a,b)=>b.value-a.value)
            next=ranked[0].c
            const used=new Set([next.label])
            for(const {c,value} of ranked.slice(1)){
              if(used.has(c.label)){cut++;continue}
              if(m.type===M.SELECT_PLACE&&value<ranked[0].value){cut++;continue}
              used.add(c.label)
              const valueAtFork=0.25*score(current)+value-ranked[0].value+0.25*value-0.01*steps.length
              // Explore a lower cost before high-resource boards crowd out numeric forks.
              const cheap=m.type===M.ANNOUNCE_NUMBER&&m.options.every(n=>n>=m.options[c.response.value]&&n>0n)
              candidates.push({prefix:[...steps,c],value:valueAtFork+(cheap?1.5:0),fork:node})
            }
          }
          if(m.type===M.SELECT_IDLECMD)active++
          if(optimize){
            if(visitsAtPosition)visitsAtPosition.set(next.label,(visitsAtPosition.get(next.label)||0)+1)
            const token=JSON.stringify(next)
            if(!node.children.has(token))node.children.set(token,{children:new Map()})
            node=node.children.get(token)
          }
          steps.push(next)
          return next.response
        },{...settings,onDraw:cards=>{settings?.onDraw?.(cards);draws.push(...cards.map(c=>c.code))}})
      }catch(e){issues.add(e.message)}
    }
    if(optimize){
      // Keep high-valued forks across waves, while spreading the next wave
      // over different decisions instead of trying every target at one prompt.
      const pool=[...candidates,...pending]
      const counts=new Map()
      beam=[]
      while(pool.length&&beam.length<Math.min(width,budget-runs)){
        let best=0,top=-Infinity
        for(let i=0;i<pool.length;i++){
          const x=pool[i],value=x.value-2*(counts.get(x.fork)||0)
          if(value>top){top=value;best=i}
        }
        const [x]=pool.splice(best,1)
        if(x.saved)stats.resumed++
        counts.set(x.fork,(counts.get(x.fork)||0)+1)
        beam.push(x.prefix)
      }
      pool.sort((a,b)=>b.value-a.value)
      pending=pool.slice(0,Math.max(0,2*(budget-runs-beam.length)))
      for(const x of pending)x.saved=true
      cut+=pool.length-pending.length
    }else{
      candidates.sort((a,b)=>b.value-a.value)
      beam=candidates.slice(0,Math.min(width,budget-runs)).map(x=>x.prefix)
      cut+=candidates.length-beam.length
    }
  }
  const lines=[...boards.values()].sort((a,b)=>drawOrder(a,b)||b.score-a.score||a.actions-b.actions||a.steps.length-b.steps.length)
  stats.positions=positions.size
  return {opening,runs,cut,visits,stats,issues:[...issues],lines,hashes:[...seen]}
}

// Method 1.3. Every run is a full greedy playout; its outcome is the best
// board it passed (interactions and towers first, resources second). New runs
// branch from the playouts with the best outcomes. Each branch taken lowers the
// standing of its decision and of every playout that peaked on the same board,
// so a larger budget reaches lower-ranked options instead of repeating the
// favourites. Options that are one choice are offered once, a playout that
// reaches a position already played on from stops there, and a choice that
// failed in one place stands lower wherever the same prompt returns.
// Nothing here names a card, a deck or a sequence.
export const DEEP_RUNS=8,DEEP_DEPTH=512,END_DEPTH=96
// Wariant „1.3 • FTK / obrażenia”: LP rywala na starcie, ile obrażeń daje punkt oceny rozgrywki i premia za zwycięstwo.
export const START_LP=8000,BURN_UNIT=250,BURN_WIN=40
// Obrażenia, które pole może jeszcze zadać (burnPotential), liczą się w ocenie rozgrywki z tą wagą; zadane liczą się w całości.
export const BURN_POTENTIAL=0.75
const HINT_TOGRAVE=504n
const outcome=b=>boardValue(b)+0.1*score(b)
// Wariant FTK: źródła obrażeń rozpoznane z tekstu karty (psct.js burnSource) i karty, które je zasilają.
const sources=new Map()
export function burnOf(id){
  if(!sources.has(id)){const c=card(id);sources.set(id,c?.text?burnSource(c.text,c.type):null)}
  return sources.get(id)
}
const fuels=(id,fuel)=>{
  const c=card(id)
  if(!c||!(fuel==='trap'?c.type&4:c.type&2))return false
  return fuel!=='normal'||!(c.type&(0x80|0x10000|0x20000|0x40000|0x80000))
}
function faceup(b){
  const down=b.facedown.slice()
  return b.monsters.filter(id=>{const i=down.indexOf(id);if(i<0)return !!id;down.splice(i,1);return false})
}
// Obrażenia, które pole może jeszcze zadać: źródło „za każdym razem, gdy aktywujesz …” razy pasujące karty w ręce,
// źródło „poświęć potwora: zadaj …” razy potwory na polu (z limitem użyć: raz).
export function burnPotential(b){
  const up=faceup(b)
  let n=0
  for(const id of up){
    const s=burnOf(id)
    if(s)n+=s.kind==='activate'?s.amount*b.hand.filter(x=>fuels(x,s.fuel)).length:s.amount*(s.once?1:up.length)
  }
  return n
}
// Źródła obrażeń w talii (Main i Extra Deck); null, gdy talia ich nie ma (wtedy wariant FTK szereguje opcje jak zwykłe 1.3).
export function burnContext(deck){
  const list=[...new Set([...deck.main,...deck.extra])].map(burnOf).filter(Boolean)
  return list.length?{activate:list.filter(s=>s.kind==='activate')}:null
}
// Źródło na polu, które może jeszcze zadać obrażenia: „poświęć: zadaj” zawsze, „za każdą aktywację” z pasującą kartą w ręce.
function working(id,b){
  const s=burnOf(id)
  return !!s&&(s.kind==='tribute'||b.hand.some(x=>fuels(x,s.fuel)))
}
const MATERIAL_SUMMON=0x4000000|0x800000|0x2000
// Ranking opcji wariantu FTK: źródło obrażeń na pole najpierw; paliwo źródła „za każdą aktywację” czeka, aż źródło stoi na polu
// (wtedy idzie przed innymi akcjami); efekt „poświęć: zadaj” na końcu, a przy nim przywołania z Extra Decku zjadające potwory niżej.
export function burnPriority(m,c,b,hint,ctx){
  const base=deepPriority(m,c,b,hint)
  if(!ctx)return base
  const r=c.response
  if(m.type===M.SELECT_IDLECMD){
    const src=({5:m.activates,0:m.summons,1:m.special_summons,4:m.spell_sets})[r.action][r.index]
    const own=burnOf(src.code),live=faceup(b).map(burnOf).filter(Boolean)
    if((r.action===0||r.action===1)&&own)return base+6
    if(r.action===5&&own?.kind==='tribute'&&src.location===4)return Math.min(base,1)
    if(r.action===5&&(src.location===2||src.location===8)&&ctx.activate.some(s=>fuels(src.code,s.fuel)))
      return live.some(s=>s.kind==='activate'&&fuels(src.code,s.fuel))?base+4:base-6
    if(r.action===1&&src.location===64&&card(src.code)?.type&MATERIAL_SUMMON&&live.some(s=>s.kind==='tribute'))return base-8
    return base
  }
  if(m.type!==M.SELECT_CARD&&m.type!==M.SELECT_UNSELECT_CARD&&m.type!==M.SELECT_TRIBUTE)return base
  const picked=(r.indicies??(r.index==null?[]:[r.index])).map(i=>(m.selects??m.select_cards)[i])
  // Źródło z talii do ręki: wyżej. Działające źródło z pola (poświęcenie, materiał, koszt): niżej, dopóki jest inny wybór.
  if(picked.some(x=>x.location===1&&burnOf(x.code)&&!b.hand.includes(x.code)&&!b.monsters.includes(x.code)))return base+5
  if(picked.some(x=>x.location===4&&x.controller===0&&working(x.code,b)))return base-3
  return base
}
// Wariant OTK: planowany cel ataku dla atakującego `index` (pierwszy ruch planu albo najlepszy pojedynczy cel).
function aimOf(order,index){
  const a=order?.ready[index]
  if(!a)return null
  if(order.first?.id===index)return {attack:a.attack,target:order.first.target}
  const theirs=order.theirs
  if(!theirs.length)return {attack:a.attack,target:null}
  let top=null,best=-Infinity
  for(const t of theirs){
    const r=fight(a.attack,t),v=(r.kill?1:0)+r.damage/1000
    if(v>best){best=v;top=t}
  }
  return {attack:a.attack,target:a.direct&&a.attack/1000>best?null:top.sequence}
}
// Ranking opcji wariantu OTK: Main Phase jak wariant FTK; w Battle Phase atak z planu (battlePlan) pierwszy, koniec Battle Phase
// pierwszy, gdy plan nie ma żadnego ataku; cel ataku i atak bezpośredni według planu, potem według wyniku walki.
export function battlePriority(m,c,b,hint,ctx,order,swing){
  const r=c.response
  if(m.type===M.SELECT_BATTLECMD){
    if(r.action===1){
      if(order?.first?.id===r.index)return 10
      const a=order?.ready[r.index]
      if(!a)return 5
      const best=Math.max(a.direct||!order.theirs.length?a.attack:0,...order.theirs.map(t=>{const x=fight(a.attack,t);return x.kill?x.damage+1:-1}))
      return best>0?6+Math.min(2,best/2000):3
    }
    if(r.action===0)return 5
    return order?.plan.moves.length?2:9
  }
  if(swing&&m.type===M.SELECT_CARD&&m.min===1&&m.max===1&&m.selects.every(x=>x.controller===1&&x.location===4)){
    const t=m.selects[r.indicies[0]],seen=order?.theirs.find(x=>x.sequence===t.sequence)
    if(swing.target===t.sequence)return 9
    const x=fight(swing.attack,seen??{position:t.position})
    return x.kill?4+Math.min(3,x.damage/1000):1
  }
  if(swing&&m.type===M.SELECT_YESNO&&Number(m.description)===31)return r.yes===(swing.target==null)?8:3
  return burnPriority(m,c,b,hint,ctx)
}
// Wariant przez turę rywala: ranking decyzji gracza w turze rywala. Okno łańcucha: aktywacja przed pasem, gdy rywal ma
// potwora na polu (cel, materiał, odpowiedź na jego zagranie), wcześniej pas (efekt raz na turę nie przepada w Draw Phase);
// propozycja efektu (trigger po zniszczeniu itp.): Tak; wybór z kartą rywala (cel) wyżej. Reszta jak w 1.3.
export function rivalPriority(m,c,b,hint,foes){
  const r=c.response
  if(m.type===M.SELECT_CHAIN)return r.index===null?5:foes?7:4
  if(m.type===M.SELECT_EFFECTYN)return r.yes?7:3
  const base=deepPriority(m,c,b,hint)
  if((m.type===M.SELECT_CARD||m.type===M.SELECT_UNSELECT_CARD)&&r.index!==null&&(r.indicies??[r.index]).some(i=>(m.selects??m.select_cards)[i]?.controller===1))return base+3
  return base
}
// Wariant przez turę rywala: ranking kroku „Zakończ turę” jako opcji w Main Phase 1 (niżej niż typowe zagrania, więc
// zachłanna rozgrywka gra dalej, a zostawienie kart w ręce na turę rywala jest gałęzią) i waga różnicy zasobów po turze rywala.
export const RIVAL_END=3,RIVAL_UNIT=2
export function deepPriority(m,c,b,hint){
  const r=c.response
  if(m.type===M.SELECT_IDLECMD&&r.action===5){
    // A response aimed at the opponent is rarely worth spending in an empty turn.
    const f=info(m.activates[r.index].code)
    if(f.reactive&&!f.search&&!f.ignition)return priority(m,c,b)-4
  }else if(hint===HINT_TOGRAVE&&m.type===M.SELECT_CARD){
    // Cards picked to be sent to the GY: their GY trigger matters, their on-field text does not.
    return sum(r.indicies,i=>4+3*info(m.selects[i].code).grave)/Math.max(1,r.indicies.length)
  }
  return priority(m,c,b)
}
// `seed`: a known line (its steps) played first as the best known playout. Its
// decisions are opened as branch points like those of any other playout, and a
// later playout that rejoins one of its positions sooner is reported in
// `shortcuts` ({steps, at}: the seed can be resumed from its step `at`).
// `run`, `outcome`, `runs`, `deadline`: the training AI searches from a duel in progress with its own
// runner (a replayed duel instead of an empty-field turn 1), its own outcome, an exact playout count and a time limit.
// `until`: asked before each playout; the search ends when it answers true (the goal search stops soon after its goal is met).
// `endTurn` (the variant "1.3 • do końca tury"): a playout that has nothing left in Main Phase 1 goes on to the End
// Phase (turn 1 has no Battle Phase) and its End Phase prompts are decisions like any other, branch points included,
// until the opponent's turn begins. Its outcome and its line are the board after the End Phase (`end`: the index of
// the step that leaves the Main Phase), so cards waiting for the End Phase count for what they then give. When the
// playout passed a better Main Phase board than the one it ended on, the turn is also ended from that board (one
// more run, not counted in the limit). No text of any card is read for this.
// `burn` (the variant "1.3 • FTK / obrażenia", not with endTurn): every playout counts the damage dealt to the opponent
// (DAMAGE messages) and their LP; a board is rated by its damage (BURN_UNIT per point, BURN_WIN more for a win) on top of
// its outcome, and the damage is part of the position. The damage the board can still deal counts too (burnPotential, weight
// BURN_POTENTIAL), and the options are ranked by burnPriority: both read the damage sources from the card text (psct.js). A playout that brings the opponent's LP to 0 stops there: its line
// ends with the winning step, its board is the one read with the WIN message (`win: true`). Lines carry `damage` and `lp`
// and are ranked by win, then damage, then the board.
// `battle` (the variant "1.3 • OTK jako drugi", a scenario of battle.js: the opponent's field): the turn played is the
// player's first turn as the second player (battle.js runSecond). Damage and wins are counted as with `burn`. A playout
// with nothing left in Main Phase 1 goes to the Battle Phase (`bp`: the index of that step); attacks, targets and the
// end of the Battle Phase are decisions with branch points (equal attacks are one choice), ranked by the best split of
// the attackers over the opponent's monsters (sim-ai.js battlePlan). The line ends with the win or at the start of
// Main Phase 2. A Main Phase 1 board is rated with the battle damage it can deal (attackPotential, weight BURN_POTENTIAL),
// and when a playout passed a better one than the board it attacked from, the Battle Phase is also entered from that
// board (one more run, not counted in the limit), as with endTurn.
// `rival` (the variant "1.3 • przez turę rywala", a scenario of rival.js): the turn is played as with endTurn, then the
// opponent's turn by the scenario (rival.js runRival), and the line ends when the player's turn 3 begins. The player's
// decisions in the opponent's turn are decisions with branch points (ranked by rivalPriority, another END_DEPTH of room).
// Ending the turn is also an option at every Main Phase 1 prompt (a branch, RIVAL_END), so cards can stay in hand for the
// opponent's turn. A line is rated after the opponent's turn: the difference of resources (own field and hand minus the
// opponent's field, RIVAL_UNIT each) on top of the outcome; it carries `rival`, `removed`, `kept`, `theirs` and `lps`
// and is ranked by that difference, then by the board.
// `seeds`: several known lines (for a hand of 3–6 cards: the best solo and pair lines it contains, carried over to the
// whole hand), each played in turn as an open playout like `seed`, before the search branches from any of them.
export function deepen(deck,opening,{budget=10,depth,settings,variants=false,seed,seeds,onRun,run:start=run,outcome:rate=outcome,runs:exact,deadline,until,endTurn=false,burn=false,battle,rival}={}){
  if(rival&&(burn||battle||!isRivalScenario(rival)))throw Error('Wariant przez turę rywala: nieznany scenariusz albo inny wariant naraz')
  if(rival)endTurn=true
  if(burn&&endTurn)throw Error('Wariant FTK nie łączy się z „do końca tury”')
  if(battle&&(burn||endTurn||!isScenario(battle)))throw Error('Wariant OTK jako drugi: nieznany scenariusz albo inny wariant naraz')
  // track: obrażenia i zwycięstwo liczone w rozgrywce (FTK i OTK); exit: krok wyjścia z Main Phase 1 (End Phase albo Battle Phase).
  const track=burn||!!battle,exit=endTurn?END_STEP:battle?BP_STEP:null,canExit=endTurn?canEnd:canBattle
  if(battle)start=runSecond(battle)
  if(rival)start=runRival(rival)
  depth??=DEEP_DEPTH
  const limit=exact??budget*DEEP_RUNS,alternatives=2+Math.floor(Math.log2(Math.max(2,limit)))
  const boards=new Map(),seen=new Set(),issues=new Set(),groups=new Map()
  const stats={prefixHits:0,positions:0,revisits:0,resumed:0,deepest:0,outcome:0,merged:0,...(exit?{finishes:0}:{}),...(track?{damage:0,wins:0}:{}),...(rival?{removed:0}:{})}
  // Learned within this search only, per prompt and option, wherever the prompt
  // returns: a choice that raised the outcome as the single change to a playout
  // is preferred by later playouts; one that did not is branched to later.
  const pool=[],learned=new Map(),failed=new Map()
  // Positions already played on from, and how often each decision was reopened.
  const states=new Map(),decisions=new Map()
  const seedPlaces=new Map(),shortcuts=[]
  // endTurn: positions the turn has been ended from, with the outcome.
  const finished=new Map()
  let runs=0,cut=0,visits=0
  const ctx=track?burnContext(deck):null
  // One playout: follow `prefix`, then the top-ranked option to the end.
  // `open`: the prefix is the seed, so its own decisions are branch points too.
  function play(prefix,open=false){
    runs++
    const steps=[],forks=[],trail=[],used=[],draws=[]
    let current,active=0,place='',since=[],hint,chain=0,best=-Infinity,bestAt=0,bestKey='',joined
    // endTurn: the step that left the Main Phase, the board when the turn ended, the rating of the last Main Phase board and the place of the best.
    let endAt=-1,final=null,lastQ=-Infinity,peakPlace=''
    // endTurn: the same for the value that ranks the lines (fieldValue), which may prefer another board than the search does.
    let topV=-Infinity,topAt=0,topPlace='',lastV=-Infinity
    const sign=(m,c)=>m.type+'|'+c.label+'|'+(m.type===M.SELECT_IDLECMD?'':chain)
    // burn: damage dealt to the opponent in this playout, their LP, and the board read with the WIN message.
    let dealt=0,lp=settings?.rivalLP??START_LP,won=null
    // battle: obrażenia bitewne, które pole Main Phase 1 może zadać, plan ataków w Battle Phase i bieżący atak (ATK, planowany cel).
    let reach=0,order=null,swing=null
    // rival: licznik pojedynku (tura, usunięte karty rywala, LP), karty rywala na polu na końcu i aktywacje gracza w turze rywala.
    const tracker=rival?rivalTracker():null
    let theirs=0,acted=0
    const rated=b=>track?rate(b)+(dealt+(won||(battle&&endAt>=0)?0:BURN_POTENTIAL*(burnPotential(b)+reach)))/BURN_UNIT+(won?BURN_WIN:0):rate(b)
    try{
      start(deck,opening,(m,snapshot,extra,layout,query)=>{
        if(won)return
        if(!m){final=snapshot();if(rival)theirs=rivalField(query);return}
        const idle=m.type===M.SELECT_IDLECMD
        if(idle||!current)current=snapshot()
        if(battle){
          // Po Battle Phase: początek Main Phase 2 kończy linię.
          if(idle&&endAt>=0){final=current;return}
          if(idle){reach=attackPotential(query,lp);swing=null}
          if(m.type===M.SELECT_BATTLECMD){
            order=attackOrder(m,query,lp)
            m.attacks.forEach((c,i)=>{c.attack=order.ready[i].attack})
            swing=null
          }
        }
        // rival: tura rywala ma własny zapas END_DEPTH decyzji.
        const later=rival&&tracker.turn>=2
        const room=endAt<0?depth:depth+END_DEPTH*(later?2:1)
        // Linia-ziarno z wyborem kart spoza listy (zapis ręczny): ten zestaw dołącza do opcji, reszta listy bez zmian.
        const listed=steps.length<room?searchChoices(battle?lineChoices(m,deck):choices(m,deck,m.type===M.SELECT_CARD?prefix[steps.length]:undefined),prefix[steps.length]):[]
        if(listed.cut)issues.add(cutIssue(m))
        // rival: koniec tury jako jedna z opcji Main Phase 1 (gałąź), póki są inne zagrania.
        const available=rival&&idle&&endAt<0&&listed.length&&canExit(m)?[...listed,exit]:listed
        if(idle&&active){
          visits++
          const key=JSON.stringify(variants?[current,steps.map(s=>s.label)]:current)+(track?'|'+dealt:'')
          const q=rated(current)
          lastQ=q
          if(q>best){best=q;bestAt=steps.length;bestKey=key;peakPlace=''}
          if(endTurn){
            lastV=fieldValue(current)
            if(lastV>topV){topV=lastV;topAt=steps.length;topPlace=''}
          }
          if(!exit&&steps.length>=prefix.length){
            const line={board:current,steps:steps.slice(),draws:draws.slice(),actions:active,score:score(current),value:fieldValue(current),...(burn?{damage:dealt,lp}:{})}
            const old=boards.get(key)
            if(preferLine(line,old))boards.set(key,line)
            seen.add(fingerprint(line))
          }
        }
        if(idle){
          place=position(current,layout(),available.map(c=>c.label),used)+(track?'|'+dealt:'')
          since=[]
          const old=states.get(place)
          if(old&&prefix.length&&steps.length>=prefix.length){
            // Already played on from here: the rest of this playout would repeat it.
            stats.revisits++
            joined=old
            const at=seedPlaces.get(place)
            if(at>steps.length)shortcuts.push({steps:steps.slice(),at})
            return
          }
          trail.push({place,q:active?rated(current):-Infinity,key:JSON.stringify(current),at:steps.length,v:endTurn&&active?lastV:-Infinity})
          if(bestAt===steps.length&&!peakPlace)peakPlace=place
          if(topAt===steps.length&&!topPlace)topPlace=place
          if(open&&steps.length<=prefix.length)seedPlaces.set(place,steps.length)
        }
        let next=prefix[steps.length]
        // endTurn / battle: with nothing left in the Main Phase (or at its decision limit, or where the prefix says so) the turn ends / the Battle Phase begins.
        if(exit&&endAt<0&&canExit(m)&&(next?equal(next,exit):!listed.length)){
          endAt=steps.length
          since.push(endTurn?'end':'bp')
          steps.push(exit)
          hint=undefined
          return exit.response
        }
        if(steps.length>=room){cut++;return}
        if(!available.length){
          if(!idle)issues.add('Brak obsługi: '+(M[m.type]??m.type))
          return
        }
        if(next&&!available.some(c=>equal(c,next)))throw Error('Rozbieżność prefiksu')
        if(!next||open){
          const foes=later&&m.type===M.SELECT_CHAIN&&query(1,4,1).some(Boolean)
          const ranked=available.map(c=>({c,value:(c===exit?RIVAL_END:battle?battlePriority(m,c,current,hint,ctx,order,swing):later?rivalPriority(m,c,current,hint,foes):burn?burnPriority(m,c,current,hint,ctx):deepPriority(m,c,current,hint))+(learned.get(sign(m,c))||0)})).sort((a,b)=>b.value-a.value)
          let options=distinct(m,ranked.map(x=>x.c)).map(c=>ranked.find(x=>x.c===c))
          stats.merged+=ranked.length-options.length
          cut+=ranked.length-options.length
          if(next){
            // The seed's own choice leads; every other choice is a branch from it.
            const key=optionKey(m,next),own=ranked.find(x=>equal(x.c,next))
            options=[own,...options.filter(x=>optionKey(m,x.c)!==key)]
          }
          next=options[0].c
          const where=place+'|'+since.join('>')
          options.forEach((x,i)=>{
            if(i===0)return
            // Strefa gorsza dla kart z warunkiem strzałek (mniej wskazywanych potworów) nie jest gałęzią solvera.
            if(i>alternatives&&x.c!==exit||repeatsOrder(m,x.c)||m.type===M.SELECT_PLACE&&x.value<options[0].value){cut++;return}
            // Branches of the seed are tried from its end backwards (endings first), and the
            // ranking that would have chosen otherwise than the seed earns them nothing.
            const seeded=open&&steps.length<prefix.length,gap=x.value-options[0].value
            forks.push({at:steps.length,far:lead?Math.abs(lead.length-steps.length):steps.length,c:x.c,gap:seeded?Math.min(0,gap):gap,where,idle,sign:sign(m,x.c)})
          })
        }
        // rival: ranking wybrał koniec tury (np. wyuczony) – przejście jak wyżej, gałęzie tej decyzji zostają.
        if(rival&&next===exit){
          endAt=steps.length
          since.push('end')
          steps.push(exit)
          hint=undefined
          return exit.response
        }
        if(available.length>1)since.push(optionKey(m,next))
        if(idle)active++
        // Wybrany atak: jego ATK i planowany cel rządzą wyborem celu (SELECT_CARD) i ataku bezpośredniego (SELECT_YESNO).
        if(battle&&m.type===M.SELECT_BATTLECMD)swing=next.response.action===1?aimOf(order,next.response.index):null
        else if(battle&&m.type===M.SELECT_CARD)swing=null
        steps.push(next)
        hint=undefined
        return next.response
      },{...settings,onDraw:cards=>{settings?.onDraw?.(cards);draws.push(...cards.map(c=>c.code))},...(endTurn&&!rival?{stopOnTurn:1}:{}),onMessages:(ms,snapshot)=>{
        settings?.onMessages?.(ms)
        if(rival)for(const x of ms){
          tracker.feed([x])
          if(x.type===M.CHAINING&&x.triggering_controller===0&&tracker.turn>=2)acted++
        }
        if(track)for(const m of ms){
          if(m.type===M.DAMAGE&&m.player===1){dealt+=m.amount;lp=Math.max(0,lp-m.amount)}
          else if(m.type===M.RECOVER&&m.player===1)lp+=m.amount
          else if(m.type===M.LPUPDATE&&m.player===1&&Number.isFinite(m.lp))lp=m.lp
          else if(m.type===M.WIN&&m.player===0&&!won)won=snapshot()
        }
        for(const m of ms){
          if(m.type===M.HINT&&m.hint_type===3&&m.player===0)hint=m.hint
          else if(m.type===M.CHAINING){
            chain=m.code
            if(m.triggering_controller===0)used.push(m.code+':'+m.description)
          }else if(m.type===M.SUMMONING&&m.controller===0)used.push('summon')
        }
      }})
    }catch(e){issues.add(e.message)}
    stats.deepest=Math.max(stats.deepest,steps.length)
    // battle: pola linii (scenariusz i indeks kroku przejścia do Battle Phase, gdy był).
    const scene=battle?{battle,...(endAt>=0?{bp:endAt}:{})}:{}
    if(track){
      stats.damage=Math.max(stats.damage,dealt)
      // The win ends the line: the board is the one read with the WIN message, rated above any board without a win.
      if(won){
        stats.wins++
        const key=JSON.stringify(variants?[won,steps.map(s=>s.label)]:won)+'|'+dealt+'|win'
        const line={board:won,steps:steps.slice(),draws:draws.slice(),actions:active,score:score(won),value:fieldValue(won),damage:dealt,lp:0,win:true,...scene}
        const old=boards.get(key)
        if(preferLine(line,old))boards.set(key,line)
        seen.add(fingerprint(line))
        const q=rated(won)
        if(q>best){best=q;bestAt=steps.length;bestKey=key}
      }
    }
    // endTurn: the only rated board is the one the turn ended on; the best Main Phase board passed is kept as `peak`.
    const peak={q:best,at:bestAt,place:peakPlace,last:lastQ},top={q:topV,at:topAt,place:topPlace,last:lastV,known:joined?.top??-Infinity}
    // battle: the only rated board is the one after the Battle Phase (or the win); Main Phase 1 boards are kept as `peak`.
    if(battle){
      best=-Infinity;bestAt=0;bestKey=''
      for(const t of trail)t.q=-Infinity
      const end=won??final
      if(end&&(active||dealt)){
        const key=won?JSON.stringify(variants?[won,steps.map(s=>s.label)]:won)+'|'+dealt+'|win':JSON.stringify(variants?[end,steps.map(s=>s.label)]:end)+'|'+dealt+'|bp'
        if(!won){
          const line={board:end,steps:steps.slice(),draws:draws.slice(),actions:active,score:score(end),value:fieldValue(end),damage:dealt,lp,...scene}
          const old=boards.get(key)
          if(preferLine(line,old))boards.set(key,line)
          seen.add(fingerprint(line))
        }
        best=rated(end);bestAt=won?steps.length:endAt;bestKey=key
      }
    }
    if(endTurn){
      best=-Infinity;bestAt=0;bestKey=''
      for(const t of trail)t.q=-Infinity
      // rival: linia także bez zagrań w turze 1, gdy gracz coś aktywował w turze rywala; ocena i klucz pola z podsumowaniem tury rywala.
      if(final&&(active||rival&&acted)){
        const after=rival?rivalSummary(final,theirs,tracker):null
        const key=JSON.stringify(variants?[final,steps.map(s=>s.label)]:final)+(after?'|'+JSON.stringify(after):'')
        const line={board:final,steps:steps.slice(),draws:draws.slice(),actions:active,score:score(final),value:fieldValue(final),end:endAt,...(after?{rival,...after}:{})}
        const old=boards.get(key)
        if(preferLine(line,old))boards.set(key,line)
        seen.add(fingerprint(line))
        best=rate(final)+(after?RIVAL_UNIT*rivalEdge(after)+(after.lps[0]-START_LP)/START_LP:0);bestAt=endAt;bestKey=after?key:JSON.stringify(final)
        if(after)stats.removed=Math.max(stats.removed,after.removed)
      }
    }
    // What each position of this playout led to, for playouts that join it later.
    let tail=joined?.tail??-Infinity,tailKey=joined?.key??''
    if(endTurn&&best>tail){tail=best;tailKey=bestKey}
    let topTail=top.known
    for(let i=trail.length-1;i>=0;i--){
      const t=trail[i]
      if(t.q>=tail){tail=t.q;tailKey=t.key}
      if(t.v>topTail)topTail=t.v
      if(!states.has(t.place))states.set(t.place,endTurn?{tail,key:tailKey,top:topTail}:{tail,key:tailKey})
    }
    if(joined&&joined.tail>best){best=joined.tail;bestAt=steps.length;bestKey=joined.key}
    if(best>stats.outcome)stats.outcome=best
    if(exit&&endAt>=0)for(const p of endTurn?[peak,top]:[peak])if(p.at===endAt&&p.place&&!finished.has(p.place))finished.set(p.place,{best,key:bestKey})
    return {steps,forks,best,bestAt,bestKey,joined:!!joined,peak,top,endAt,trail}
  }
  // Rozgrywka, która nie doszła do ocenianego pola (np. zagrała kartę przed Main Phase i została bez opcji),
  // liczy się jak puste pole; inaczej żadne jej rozwidlenie nie zostałoby wybrane.
  const known=x=>x>-Infinity?x:0
  const queue=seeds?seeds.filter(s=>Array.isArray(s)&&s.length):seed?[seed]:[]
  let lead=queue.shift(),prefix=lead??[],origin,open=!!lead
  while(prefix&&runs<limit&&!(deadline&&runs&&Date.now()>deadline)&&!until?.()){
    const r=play(prefix,open)
    onRun?.(runs,limit)
    // endTurn: the playout went past its best Main Phase board (best for the search, or best in the ranking of
    // lines), or stopped at a known position that led to less than that board: end the turn from that board too
    // (once per position). The playout then stands for the best of its ends, and so do the positions before that board.
    const extras=[]
    if(exit)for(const p of endTurn?[r.peak,r.top]:[r.peak]){
      if(!p.place)continue
      let done=finished.get(p.place)
      if(!done&&(r.endAt<0?p.q>(p===r.peak?r.best:p.known)+1e-9:r.endAt>p.at&&p.q>p.last+1e-9)){
        const extra=play([...r.steps.slice(0,p.at),exit])
        runs--
        stats.finishes++
        extras.push(extra)
        done={best:extra.best,key:extra.bestKey}
        finished.set(p.place,done)
      }
      if(done&&done.best>r.best){
        r.best=done.best;r.bestAt=p.at;r.bestKey=done.key
        for(const t of r.trail)if(t.at<=p.at){
          const s=states.get(t.place)
          if(s&&done.best>s.tail){s.tail=done.best;s.key=done.key}
        }
      }
    }
    if(origin){
      const gain=known(r.best)-known(origin.line.best)
      if(gain>0.05)learned.set(origin.sign,Math.min(6,(learned.get(origin.sign)||0)+Math.min(3,gain)))
      const x=failed.get(origin.sign)??{n:0,lost:0}
      x.n++
      x.lost+=gain>0.05?0:Math.max(1,-gain)
      failed.set(origin.sign,x)
    }
    for(const x of [r,...extras]){
      if(!groups.has(x.bestKey))groups.set(x.bestKey,{spawned:0})
      const line={steps:x.steps,best:x.best,bestAt:x.bestAt,group:groups.get(x.bestKey)}
      // A playout that rejoined a known position only repeats the branches of the one it joined,
      // unless neither has reached a rated board: then its own decisions are the only way on.
      if(!x.joined||!(x.best>-Infinity))for(const f of x.forks){
        f.line=line
        if(!decisions.has(f.where))decisions.set(f.where,{tried:0})
        f.node=decisions.get(f.where)
        pool.push(f)
      }
    }
    if(queue.length){prefix=lead=queue.shift();origin=null;continue}
    open=false
    let pick=-1,top=-Infinity
    for(let i=0;i<pool.length;i++){
      const f=pool[i],l=f.line,x=failed.get(f.sign)
      const v=known(l.best)-2*Math.sqrt(l.group.spawned)+0.3*f.gap-0.75*f.node.tried-(x?x.lost/(x.n+1):0)+(f.idle&&f.at===l.bestAt?0.3:0)-0.002*f.far
      if(v>top){top=v;pick=i}
    }
    if(pick<0)break
    const f=pool[pick]
    pool[pick]=pool.at(-1);pool.pop()
    f.line.group.spawned++
    f.node.tried++
    if(f.at>=f.line.bestAt)stats.resumed++
    prefix=[...f.line.steps.slice(0,f.at),f.c]
    origin=f
  }
  cut+=pool.length
  const lines=[...boards.values()].sort((a,b)=>drawOrder(a,b)||(rival?rivalEdge(b)-rivalEdge(a):0)||(track?Number(!!b.win)-Number(!!a.win)||b.damage-a.damage:0)||b.value-a.value||b.score-a.score||a.actions-b.actions||a.steps.length-b.steps.length)
  stats.positions=states.size
  return {opening,runs,cut,visits,stats,issues:[...issues],lines,hashes:[...seen],shortcuts}
}
