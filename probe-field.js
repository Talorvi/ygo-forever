import {OcgMessageType as M,OcgResponseType as R} from 'ocgcore-wasm'
import {run} from './engine.js'
import {choices,equal,endFeed} from './decisions.js'

export const RAIGEKI=12580477,DUSTER=18144506
const TERROR=53094821,ALMIRAJ=60303245
export function probe(deck,opening,line,spell,respond=true){
  let i=0,ended=false,launched=false,active=false
  const result={spell,negated:false,reply:null,offered:[]}
  // Linia do końca tury (line.end): kroki obejmują już End Phase, test zaczyna się od pola po End Phase.
  const feed=line.end!=null?endFeed(deck,line):null
  const settings={opponentSpell:spell,onMessages(messages,snapshot){
    feed?.messages(messages,snapshot)
    for(const m of messages){
      if(m.type===M.CHAINING&&m.controller===1&&m.code===spell)active=true
      if(m.type===M.CHAIN_NEGATED&&active&&m.chain_size===1)result.negated=true
      if(m.type===M.CHAIN_DISABLED&&active&&m.chain_size===1)result.disabled=true
      if(m.type===M.CHAIN_END)active=false
    }
  }}
  run(deck,opening,(m,snapshot,extra)=>{
    if(feed&&!ended){
      const r=feed(m)
      if(r)return r
      ended=true
      result.extraDelta=deck.extra.length-extra().length
    }
    if(!feed&&i<line.steps.length){
      const step=line.steps[i++]
      if(!choices(m,deck,step).some(c=>equal(c,step)))throw Error('Prefiks '+i)
      return step.response
    }
    if(!ended){
      if(m.type!==M.SELECT_IDLECMD||!m.to_ep||!equal(snapshot(),line.board))throw Error('Pole wejściowe')
      ended=true
      result.extraDelta=deck.extra.length-extra().length
      return {type:R.SELECT_IDLECMD,action:7,index:null}
    }
    if(m.type===M.SELECT_IDLECMD&&m.player===1){
      if(launched){
        result.after=snapshot()
        result.status='resolved'
        return
      }
      result.before=snapshot()
      const index=m.activates.findIndex(c=>c.code===spell)
      if(index<0){result.status='unavailable';return}
      launched=true
      return {type:R.SELECT_IDLECMD,action:5,index}
    }
    if(m.type===M.SELECT_CHAIN){
      if(active&&m.player===0&&!result.reply&&!result.offered.length){
        if(m.forced)throw Error('Wymuszona reakcja na zaklęcie')
        result.offered=m.selects.map(c=>c.code)
        if(typeof respond==='object'){
          const {index,code}=respond
          if(result.offered[index]!==code)throw Error('Inna lista reakcji')
          result.reply=code
          return {type:R.SELECT_CHAIN,index}
        }
        const code=[TERROR,...(spell===RAIGEKI?[ALMIRAJ]:[])].find(id=>result.offered.includes(id))
        if(respond&&code){
          result.reply=code
          return {type:R.SELECT_CHAIN,index:result.offered.indexOf(code)}
        }
      }
      return {type:R.SELECT_CHAIN,index:m.forced?0:null}
    }
    if(m.type===M.SELECT_YESNO||m.type===M.SELECT_EFFECTYN)
      return {type:R[M[m.type]],yes:false}
    if(m.type===M.SELECT_PLACE){
      const response=choices({...m,player:0},deck)[0].response
      if(m.player===1)for(const loc of response.places)loc.player=1-loc.player
      return response
    }
    if(m.type===M.SELECT_CARD&&result.reply===ALMIRAJ&&active){
      const index=Math.max(0,m.selects.findIndex(c=>c.code===99726621))
      result.protected=m.selects[index].code
      return {type:R.SELECT_CARD,indicies:[index]}
    }
    if(typeof respond==='object'&&result.reply&&m.player===0){
      const pick=choices(m,deck)[0]
      if(pick)return pick.response
    }
    throw Error('Decyzja '+M[m.type])
  },settings)
  if(!result.status)throw Error('Brak wyniku testu')
  return result
}
