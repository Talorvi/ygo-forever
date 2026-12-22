import {OcgMessageType as M} from 'ocgcore-wasm'
import {lineChoices,equal,optionAtLine,END_STEP,canEnd,BP_STEP,canBattle,burnTracker,SUM_OPTIONS,cardSetPick} from './decisions.js'
import {runnerFor} from './battle.js'
import {rivalTracker,rivalField,rivalSummary} from './rival.js'
import {card} from './cards.js'
import {stepTracker} from './step-notes.js'
import {boardStats,boardFlags} from './board-motion.js'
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
  let pos=0,ok=false,endStats
  const readStats=query=>boardStats([{m:query(0,4,boardFlags()),s:query(0,8,boardFlags())}],card)[0]
  const track=stepTracker()
  // Linia do końca tury (line.end: indeks kroku „Zakończ turę”): etap z polem na końcu Main Phase dostaje phase 'end'
  // i decyzje End Phase, a ostatni etap to pole po End Phase, na początku tury rywala.
  const end=line.end!=null
  // Linia FTK (line.win): ostatni etap to pole w chwili zwycięstwa. Obrażenia rywala: etapy dostają lp (LP rywala), gdy linia je zadaje.
  const win=line.win===true,burn=burnTracker(settings.rivalLP)
  let winFrame=null
  const lps=[]
  // Linia OTK jako drugi (line.battle, line.bp): etap z polem na końcu Main Phase 1 dostaje phase 'battle', decyzje Battle Phase
  // i `attacks` [{a: atakujący, t: cel albo null = bezpośrednio, damage, kill}]; ostatni etap to pole w Main Phase 2 albo w chwili zwycięstwa.
  const battle=typeof line.battle==='string',bp=Number.isInteger(line.bp)?line.bp:-1
  let fighting=null,swing=null
  // Linia przez turę rywala (line.rival): po etapie End Phase etap z phase 'rival' (pole na początku tury rywala, odpowiedzi
  // gracza w turze rywala i rivalMoves [{at: ile odpowiedzi gracza było wcześniej, label}]), ostatni etap = pole po turze rywala.
  // Etapy dostają lps [LP gracza, LP rywala] z początku etapu; linia: podsumowanie tury rywala (rivalSummary).
  const rivalLine=typeof line.rival==='string',rv=rivalLine?rivalTracker():null,both=[]
  let theirs=0
  const seen=battle||rivalLine
  const close=()=>{if(!ok&&win&&winFrame&&pos===line.steps.length&&equal(burn.won,line.board)){frames.push(winFrame);lps.push(burn.lp);ok=true}}
  runnerFor(line,{onRival:label=>{const f=frames.at(-1);if(f?.phase==='rival')f.rivalMoves.push({at:f.moves.length,label})}})(deck,opening,(m,snapshot,extra,layout,query)=>{
    if(win&&burn.won){close();if(ok)endStats=readStats(query);return}
    if(!m){
      ok=end&&pos===line.steps.length&&equal(snapshot(),line.board)
      if(ok)endStats=readStats(query)
      frames.push({...layout(),...snapshot(),...(seen?{rival:layout(1).m}:{}),moves:[],notes:[],quizzes:[]})
      lps.push(burn.lp)
      if(rv){both.push(rv.lps.slice());theirs=rivalField(query)}
      return
    }
    const step=line.steps[pos]
    const opts=lineChoices(m,deck,step)
    if(m.type===M.SELECT_IDLECMD){
      fighting=null
      // Linia OTK: etap pokazuje też strefy potworów rywala (rival, jak m: [kod, pozycja] albo null).
      const frame={...layout(),...snapshot(),...(seen?{rival:layout(1).m}:{}),moves:[],notes:[],quizzes:[]}
      frames.push(frame)
      lps.push(burn.lp)
      if(rv)both.push(rv.lps.slice())
    }
    if(!step){
      ok=!end&&!win&&m.type===M.SELECT_IDLECMD&&equal(snapshot(),line.board)
      if(ok)endStats=readStats(query)
      return
    }
    if(end&&pos===line.end){
      if(!canEnd(m)||!equal(step,END_STEP))throw Error('Rozbieżność decyzji '+pos)
      picks.push(opts.length)
      frames.at(-1).phase='end'
      pos++
      return step.response
    }
    if(pos===bp){
      if(!canBattle(m)||!equal(step,BP_STEP))throw Error('Rozbieżność decyzji '+pos)
      picks.push(opts.length)
      fighting=frames.at(-1)
      fighting.phase='battle'
      fighting.attacks=[]
      pos++
      return step.response
    }
    const pick=opts.findIndex(c=>equal(c,step))
    if(pick<0)throw Error('Rozbieżność decyzji '+pos)
    // Nazwa zadeklarowana spoza opcji domyślnej zapisuje się kodem karty (minus kod), nie indeksem.
    // Zestaw kart spoza listy (dołączony po SUM_OPTIONS opcjach) zapisuje się maską (cardSetPick).
    picks.push(m.type===M.ANNOUNCE_CARD&&pick>0?-step.response.card:m.type===M.SELECT_CARD&&pick>=SUM_OPTIONS?cardSetPick(step.response.indicies):pick)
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
    if(rv){
      const before=rv.turn
      rv.feed(ms)
      if(before<2&&rv.turn>=2&&frames.at(-1)?.phase==='end'){
        frames.push({...layout(),...snapshot(),rival:layout(1).m,phase:'rival',moves:[],notes:[],quizzes:[],rivalMoves:[]})
        lps.push(burn.lp)
        both.push(rv.lps.slice())
      }
    }
    if(fighting)for(const x of ms){
      if(x.type===M.ATTACK){
        const at=(c,p)=>c&&c.location===4?layout(p).m[c.sequence]?.[0]??null:null
        swing={a:at(x.card,x.card.controller),t:x.target?at(x.target,x.target.controller):null,damage:0,kill:false}
        fighting.attacks.push(swing)
      }else if(x.type===M.BATTLE&&swing)swing.kill=!!x.target?.destroyed&&x.target.controller===1
      else if(x.type===M.DAMAGE&&x.player===1&&swing)swing.damage+=x.amount
    }
    const had=burn.won
    burn.feed(ms,snapshot)
    if(!had&&burn.won)winFrame={...layout(),...burn.won,...(battle?{rival:layout(1).m}:{}),moves:[],notes:[],quizzes:[]}
    settings.onMessages?.(ms)
  },onDraw:cards=>draws.push(...cards.map(c=>c.code))})
  close()
  if(!ok||frames.length<2)throw Error('Nie udało się potwierdzić pola')
  // Pola obrażeń tylko w linii, która je zadaje: zapis pozostałych linii bez zmian.
  if(burn.dealt||battle)frames.forEach((f,i)=>{f.lp=lps[i]})
  if(rv)frames.forEach((f,i)=>{f.lps=both[i]})
  return {opening,frames,draws,picks,score:line.score,...(endStats?{endStats}:{}),...(end?{end:line.end}:{}),...(battle?{battle:line.battle,...(bp>=0?{bp}:{})}:{}),...(burn.dealt||battle?{damage:burn.dealt,lp:burn.lp}:{}),...(win?{win:true}:{}),
    ...(rv?{rival:line.rival,...rivalSummary(frames.at(-1),theirs,rv)}:{})}
}
// Notatki do linii zapisanej bez nich: odtwarza zapisane decyzje i sprawdza, że etykiety są te same.
export function annotate(deck,line){
  const steps=[],end=Number.isInteger(line.end),win=line.win===true,burn=burnTracker(),battle=typeof line.battle==='string'
  let board
  runnerFor(line)(deck,line.opening,(m,snapshot)=>{
    if(win&&burn.won){if(steps.length===line.picks.length)board=burn.won;return}
    if(!m){board=snapshot();return}
    if(steps.length===line.picks.length){if(!end)board=snapshot();return}
    const step=optionAtLine(m,lineChoices(m,deck),line.picks[steps.length],steps.length,line)
    if(!step)throw Error('Brak zapisanej decyzji')
    steps.push(step)
    return step.response
  },{...(end?{stopOnTurn:1}:{}),onMessages:(ms,snapshot)=>burn.feed(ms,snapshot)})
  if(win&&!board&&burn.won&&steps.length===line.picks.length)board=burn.won
  if(!board)throw Error('Brak zapisanej decyzji')
  const fresh=lesson(deck,line.opening,{steps,board,...(end?{end:line.end}:{}),...(typeof line.rival==='string'?{rival:line.rival}:{}),...(battle?{battle:line.battle,...(Number.isInteger(line.bp)?{bp:line.bp}:{})}:{}),...(win?{win:true}:{})})
  if(fresh.frames.length!==line.frames.length||fresh.frames.some((f,i)=>!equal(f.moves,line.frames[i].moves)))throw Error('Zapis linii różni się od odtworzenia')
  return {notes:fresh.frames.map(f=>f.notes),alts:fresh.frames.map(f=>f.quizzes.map(q=>q.notes)),...(fresh.endStats?{endStats:fresh.endStats}:{})}
}
