import {OcgMessageType as M} from 'ocgcore-wasm'
import {run} from './engine.js'
import {choices,equal} from './decisions.js'
import {card} from './cards.js'
export function lookup(ids){
  const cards={}
  for(const id of new Set(ids)){
    const c=card(id)
    if(c){
      const {name,attack,defense,type,level,attribute,text}=c
      cards[id]={name,attack,defense,type,level,attribute,text}
    }
  }
  return cards
}
const shown=s=>! /^(Pas$|Przeciwnik pasuje|Strefa |Pozycja )/.test(s.label)
export function lesson(deck,opening,line,settings={},onChoice){
  const frames=[],draws=[],picks=[]
  let pos=0,ok=false
  run(deck,opening,(m,snapshot,extra,layout)=>{
    const step=line.steps[pos]
    const opts=choices(m,deck)
    if(m.type===M.SELECT_IDLECMD){
      const frame={...layout(),...snapshot(),moves:[],quizzes:[]}
      frames.push(frame)
    }
    if(!step){
      ok=m.type===M.SELECT_IDLECMD&&equal(snapshot(),line.board)
      return
    }
    const pick=opts.findIndex(c=>equal(c,step))
    picks.push(pick)
    if(pick<0)throw Error('Rozbieżność decyzji '+pos)
    onChoice?.(m,step)
    const f=frames.at(-1)
    if(f&&shown(step)){
      const unique=[...new Set(opts.filter(shown).map(c=>c.label))]
      if(unique.length>1){
        const alternatives=unique.filter(v=>v!==step.label).slice(0,3)
        f.quizzes.push({at:f.moves.length,options:[step.label,...alternatives]})
      }
      f.moves.push(step.label)
    }
    pos++
    return step.response
  },{...settings,onDraw:cards=>draws.push(...cards.map(c=>c.code))})
  if(!ok||frames.length<2)throw Error('Nie udało się potwierdzić pola')
  return {opening,frames,draws,picks,score:line.score}
}
