import {discover} from './discovery.js'
import {lesson} from './studio-engine.js'
import {fieldKeys,covers} from './studio-analysis.js'
import {OcgMessageType as M} from 'ocgcore-wasm'

// Give equal-sized lists as many identical physical slots as possible.
// This pairing is only for variance reduction. Each marginal is a full shuffle.
export function alignDecks(a,b){
  const sorted=d=>({...d,main:d.main.slice().sort((x,y)=>x-y),extra:d.extra.slice().sort((x,y)=>x-y)})
  const first=sorted(a)
  if(!b)return [first]
  const second=sorted(b)
  if(first.main.length===second.main.length){
    const spare=second.main.slice()
    const slots=first.main.map(id=>{
      const at=spare.indexOf(id)
      if(at<0)return null
      spare.splice(at,1)
      return id
    })
    second.main=slots.map(id=>id??spare.shift())
  }
  return [first,second]
}
function mix(x){
  x=Math.imul(x^(x>>>16),0x7feb352d)
  x=Math.imul(x^(x>>>15),0x846ca68b)
  return (x^(x>>>16))>>>0
}
export function deal(deck,seed,index){
  if(!Number.isInteger(seed)||seed<0||seed>4294967295||!Number.isInteger(index)||index<0||index>=10000)
    throw Error('Nieprawidłowe ziarno lub indeks próby')
  const main=deck.main.slice()
  const key=mix(seed+Math.imul(index+1,0x9e3779b9))
  let state=key
  for(let i=main.length-1;i>0;i--){
    let n
    do{state=(state+0x9e3779b9)>>>0;n=mix(state)}while(n>=4294967296-4294967296%(i+1))
    const j=n%(i+1)
    ;[main[i],main[j]]=[main[j],main[i]]
  }
  return {deck:{...deck,main},hand:main.slice(0,5),settings:{seed:[BigInt(key)+1n,BigInt(index+1),BigInt(seed)+1n,91n]}}
}
export function reached(board,goal){
  if(goal.type==='field'&&goal.keys?.length)return covers(fieldKeys(board),goal.keys)
  if(goal.type==='card')return fieldKeys(board).some(k=>k.slice(1)===String(goal.id)+(goal.set?'-':'+'))
  if(goal.type==='extra')return fieldKeys(board).some(k=>k.startsWith('m')&&k.endsWith('+')&&goal.extra.includes(+k.slice(1,-1)))
  throw Error('Nieznany cel testu')
}
export function handTest(list,config,index){
  const {budget,seed,goal}=config
  const {hand,deck,settings}=deal(list,seed,index)
  if(![2,6,12,24].includes(budget))throw Error('Nieprawidłowy budżet')
  const criterion=goal.type==='extra'?{...goal,extra:list.extra}:goal
  const r=discover(deck,hand,{budget,width:4,settings})
  const attempts=r.lines.filter(l=>reached(l.board,criterion))
  attempts.sort((a,b)=>a.actions-b.actions||a.steps.length-b.steps.length||b.score-a.score)
  const entry={hand,index,runs:r.runs,issues:r.issues,hit:false}
  for(const raw of attempts){
    try{
      const used=new Set()
      const route=lesson(deck,hand,raw,settings,(m,choice)=>{
        const answer=choice.response
        if(m.type===M.SELECT_CARD||m.type===M.SELECT_UNSELECT_CARD){
          const options=m.selects??m.select_cards
          for(const j of answer.indicies??[answer.index]){
            const c=options?.[j]
            if(c&&c.location===1&&c.controller===0)used.add(c.code)
          }
        }
      })
      return {...entry,hit:true,fromDeck:[...used],moves:route.frames.slice(0,-1).map(f=>f.moves),end:raw.board,draws:route.draws}
    }catch(e){entry.issues.push(e.message)}
  }
  entry.stalled=!r.issues.length&&!r.lines.some(l=>l.steps.some(s=>[0,1,5].includes(s.response.action)))
  return entry
}
