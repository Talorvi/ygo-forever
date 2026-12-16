import {OcgMessageType as M} from 'ocgcore-wasm'
import {run} from './engine.js'
import {choices,equal,optionAtEnd,END_STEP,canEnd,burnTracker} from './decisions.js'
import {card} from './cards.js'
import {stepTracker} from './step-notes.js'
export function lookup(ids){
  const cards={}
  for(const id of new Set(ids)){
    const c=card(id)
    if(c){
      const {name,attack,defense,type,level,attribute,text,strings,race,link_marker}=c
      // race i link_marker: warunki pola w board-effects.js (Typ potworów, strzałki Link).
      cards[id]={name,attack,defense,type,level,attribute,text,...(strings?.length?{strings}:{}),race:Number(race??0),...(link_marker?{link_marker}:{})}
    }
  }
  return cards
}
const shown=s=>! /^(Pas$|Przeciwnik pasuje|Strefa |Pozycja )/.test(s.label)
export function lesson(deck,opening,line,settings={},onChoice){
  const frames=[],draws=[],picks=[]
  let pos=0,ok=false
  const track=stepTracker()
  // Linia do końca tury (line.end: indeks kroku „Zakończ turę”): etap z polem na końcu Main Phase dostaje phase 'end'
  // i decyzje End Phase, a ostatni etap to pole po End Phase, na początku tury rywala.
  const end=line.end!=null
  // Linia FTK (line.win): ostatni etap to pole w chwili zwycięstwa. Obrażenia rywala: etapy dostają lp (LP rywala), gdy linia je zadaje.
  const win=line.win===true,burn=burnTracker(settings.rivalLP)
  let winFrame=null
  const lps=[]
  const close=()=>{if(!ok&&win&&winFrame&&pos===line.steps.length&&equal(burn.won,line.board)){frames.push(winFrame);lps.push(burn.lp);ok=true}}
  run(deck,opening,(m,snapshot,extra,layout)=>{
    if(win&&burn.won){close();return}
    if(!m){
      ok=end&&pos===line.steps.length&&equal(snapshot(),line.board)
      frames.push({...layout(),...snapshot(),moves:[],notes:[],quizzes:[]})
      lps.push(burn.lp)
      return
    }
    const step=line.steps[pos]
    const opts=choices(m,deck,step)
    if(m.type===M.SELECT_IDLECMD){
      const frame={...layout(),...snapshot(),moves:[],notes:[],quizzes:[]}
      frames.push(frame)
      lps.push(burn.lp)
    }
    if(!step){
      ok=!end&&!win&&m.type===M.SELECT_IDLECMD&&equal(snapshot(),line.board)
      return
    }
    if(end&&pos===line.end){
      if(!canEnd(m)||!equal(step,END_STEP))throw Error('Rozbieżność decyzji '+pos)
      picks.push(opts.length)
      frames.at(-1).phase='end'
      pos++
      return step.response
    }
    const pick=opts.findIndex(c=>equal(c,step))
    if(pick<0)throw Error('Rozbieżność decyzji '+pos)
    // Nazwa zadeklarowana spoza opcji domyślnej zapisuje się kodem karty (minus kod), nie indeksem.
    picks.push(m.type===M.ANNOUNCE_CARD&&pick>0?-step.response.card:pick)
    onChoice?.(m,step)
    const note=track.decide(m,step)
    const f=frames.at(-1)
    if(f&&shown(step)){
      const unique=[...new Set(opts.filter(shown).map(c=>c.label))]
      if(unique.length>1){
        const alternatives=unique.filter(v=>v!==step.label).slice(0,3)
        // notes: notatki do opcji niewybranych, w kolejności options od drugiej.
        f.quizzes.push({at:f.moves.length,options:[step.label,...alternatives],notes:alternatives.map(v=>track.option(m,opts.find(c=>c.label===v)))})
      }
      f.moves.push(step.label)
      f.notes.push(note)
    }
    pos++
    return step.response
  },{...settings,...(end?{stopOnTurn:1}:{}),onMessages(ms,snapshot,layout){
    track.feed(ms)
    const had=burn.won
    burn.feed(ms,snapshot)
    if(!had&&burn.won)winFrame={...layout(),...burn.won,moves:[],notes:[],quizzes:[]}
    settings.onMessages?.(ms)
  },onDraw:cards=>draws.push(...cards.map(c=>c.code))})
  close()
  if(!ok||frames.length<2)throw Error('Nie udało się potwierdzić pola')
  // Pola obrażeń tylko w linii, która je zadaje: zapis pozostałych linii bez zmian.
  if(burn.dealt)frames.forEach((f,i)=>{f.lp=lps[i]})
  return {opening,frames,draws,picks,score:line.score,...(end?{end:line.end}:{}),...(burn.dealt?{damage:burn.dealt,lp:burn.lp}:{}),...(win?{win:true}:{})}
}
// Notatki do linii zapisanej bez nich: odtwarza zapisane decyzje i sprawdza, że etykiety są te same.
export function annotate(deck,line){
  const steps=[],end=Number.isInteger(line.end),win=line.win===true,burn=burnTracker()
  let board
  run(deck,line.opening,(m,snapshot)=>{
    if(win&&burn.won){if(steps.length===line.picks.length)board=burn.won;return}
    if(!m){board=snapshot();return}
    if(steps.length===line.picks.length){if(!end)board=snapshot();return}
    const step=optionAtEnd(m,choices(m,deck),line.picks[steps.length],end&&steps.length===line.end)
    if(!step)throw Error('Brak zapisanej decyzji')
    steps.push(step)
    return step.response
  },{...(end?{stopOnTurn:1}:{}),onMessages:(ms,snapshot)=>burn.feed(ms,snapshot)})
  if(win&&!board&&burn.won&&steps.length===line.picks.length)board=burn.won
  if(!board)throw Error('Brak zapisanej decyzji')
  const fresh=lesson(deck,line.opening,{steps,board,...(end?{end:line.end}:{}),...(win?{win:true}:{})})
  if(fresh.frames.length!==line.frames.length||fresh.frames.some((f,i)=>!equal(f.moves,line.frames[i].moves)))throw Error('Zapis linii różni się od odtworzenia')
  return {notes:fresh.frames.map(f=>f.notes),alts:fresh.frames.map(f=>f.quizzes.map(q=>q.notes))}
}
