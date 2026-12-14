import {OcgMessageType as M} from 'ocgcore-wasm'
import {choices,equal} from './decisions.js'
import {run} from './engine.js'
import {card} from './cards.js'
import {createHash} from 'node:crypto'

export const fingerprint=line=>createHash('sha256').update(JSON.stringify([line.steps,line.board])).digest('hex')
const sum=(list,fn)=>list.reduce((n,x)=>n+fn(x),0)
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
export function discover(deck,opening,{budget=10,width=4,depth=128,settings,variants=false,optimize=true}={}){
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
      const steps=[]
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
            const key=JSON.stringify(variants?[current,steps.map(s=>s.label)]:current),line={board:current,steps:steps.slice(),actions:active,score:score(current)}
            const old=boards.get(key)
            if(!old||active<old.actions||(active===old.actions&&steps.length<old.steps.length))boards.set(key,line)
            seen.add(fingerprint(line))
          }
          if(steps.length>=depth){cut++;return}
          const available=choices(m,deck)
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
        },settings)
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
  const lines=[...boards.values()].sort((a,b)=>b.score-a.score||a.actions-b.actions||a.steps.length-b.steps.length)
  stats.positions=positions.size
  return {opening,runs,cut,visits,stats,issues:[...issues],lines,hashes:[...seen]}
}
