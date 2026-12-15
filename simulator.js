import {OcgMessageType as M,OcgResponseType as R,SelectIdleCMDAction as Idle} from 'ocgcore-wasm'
import {duelSteps,run} from './engine.js'
import {choices} from './decisions.js'
import {key as matchKey} from './match.js'
import {isOwn} from './manual-data.js'
import {shuffle} from './trials.js'
import {stepTracker} from './step-notes.js'

// Trening z AI, tura 1. AI prowadzi linię z biblioteki, gracz odpowiada w oknach reakcji.
// Nic tutaj nie zna kart ani talii: linia to zapis decyzji, a wybór poza linią to pierwsza legalna opcja.
function fits(hand,opening){
  if(!Array.isArray(opening)||opening.length<1||opening.length>5)return false
  const left=hand.slice()
  for(const id of opening){
    const i=left.indexOf(id)
    if(i<0)return false
    left.splice(i,1)
  }
  return true
}
// Własne i importowane linie gracza przed liniami solvera, potem ocena, potem linia używająca większej części ręki.
function ranked(hand,library){
  return library.filter(l=>l?.picks?.length&&fits(hand,l.opening))
    .sort((a,b)=>Number(isOwn(b))-Number(isOwn(a))||(b.score??0)-(a.score??0)||b.opening.length-a.opening.length)
}
export function selectLine(hand,library){return ranked(hand,library)[0]}

function key(m,step){
  const r=step.response
  if(r.places||r.position||r.card)return JSON.stringify(r)
  if(m.type===M.ANNOUNCE_NUMBER)return m.type+':'+String(m.options[r.value])
  return matchKey(m,step)
}

// Indeksy biblioteki mają sens wyłącznie w oryginalnym odtworzeniu, więc plan to klucze znaczeń:
// rodzaj czynności, karta, jej strefa i efekt, a przy wyborach wskazane karty.
function compile(deck,line){
  if(!Array.isArray(line.picks)||line.picks.length>512||!line.picks.every(Number.isInteger))throw Error('invalid-line')
  const plan=[]
  let i=0,complete=false
  run(deck,line.opening,m=>{
    if(i===line.picks.length){complete=m.type===M.SELECT_IDLECMD;return}
    const step=choices(m,deck)[line.picks[i++]]
    if(!step)return
    if(!m.player)plan.push({id:key(m,step),pass:m.type===M.SELECT_CHAIN&&step.response.index===null})
    return step.response
  })
  if(!complete||!plan.length)throw Error('invalid-line')
  return plan
}

const QUIET=/^(Pas$|Strefa |Pozycja |Zachowaj kolejność)/
const pass=m=>m.type===M.SELECT_CHAIN&&!m.forced?{type:R.SELECT_CHAIN,index:null}:null
// Karty wskazane przez odpowiedź, ze strefą i pozycją z komunikatu silnika.
function picked(m,r){
  if(m.type===M.SELECT_IDLECMD)return [({5:m.activates,0:m.summons,1:m.special_summons,4:m.spell_sets})[r.action]?.[r.index]].filter(Boolean)
  if(m.type===M.SELECT_CHAIN)return [m.selects[r.index]].filter(Boolean)
  if(m.type===M.SELECT_CARD||m.type===M.SELECT_TRIBUTE)return r.indicies.map(i=>m.selects[i])
  if(m.type===M.SELECT_UNSELECT_CARD)return [m.select_cards[r.index]].filter(Boolean)
  return []
}
// Karta, której druga strona nie widzi: ręka, talia, Extra Deck albo zakryta na polu lub wśród wygnanych.
const concealed=c=>!!(c.location&67)||!!(c.location&44&&c.position&10)
// Wybór poza linią: zakończ turę, spasuj, odmów, a przy wyborze obowiązkowym weź pierwszą legalną opcję.
function fallback(m,legal){
  if(m.type===M.SELECT_IDLECMD)return m.to_ep?{label:'Koniec tury',response:{type:R.SELECT_IDLECMD,action:Idle.TO_EP,index:null}}:null
  if(pass(m))return legal.find(c=>c.response.index===null)??{label:'Pas',response:pass(m)}
  if(m.type===M.SELECT_EFFECTYN||m.type===M.SELECT_YESNO)return legal.find(c=>c.response.yes===false)??null
  return legal[0]??null
}
// Krok AI bez kart, których gracz nie widzi. Ruch kart (mv) dopisuje się po decyzji, więc maskujemy przy odczycie.
function publicEntry(e){
  if(!e.note||e.note.k==='x')return {...e.meta,label:e.label.split(' · ')[0],note:null}
  const note=structuredClone(e.note)
  let label=e.label
  if(note.k==='t'){note.c=0;label='Ustaw · zakryta karta'}
  if(note.ids){
    const secret=new Set()
    e.cards.forEach((c,i)=>{
      if(!c||!concealed(c))return
      const mv=(note.mv||[]).find(x=>x[0]===note.ids[i])
      // Jawna staje się karta, która trafia na pole, cmentarz lub do wygnanych, albo z talii do ręki (rywal ma prawo ją sprawdzić).
      if(!(mv&&(mv[2]&60||mv[1]===1&&mv[2]===2))||note.h===510)secret.add(note.ids[i])
    })
    if(secret.size){
      note.ids=note.ids.map(id=>secret.has(id)?0:id)
      if(note.mv)note.mv=note.mv.map(x=>secret.has(x[0])?[0,...x.slice(1)]:x)
      label=label.split(' · ')[0]+' · zakryta karta'
    }
  }
  return {...e.meta,label,note}
}

export function createTraining({ai,player,seed,library}){
  if(!Number.isSafeInteger(seed)||seed<0||seed>0xffffffff||!Array.isArray(library))throw Error('invalid-settings')
  for(const deck of [ai,player])if(!Array.isArray(deck?.main)||deck.main.length<5||!Array.isArray(deck.extra))throw Error('invalid-deck')
  const main=ai.main.slice(),opponentDeck=player.main.slice()
  shuffle(main,seed)
  shuffle(opponentDeck,seed^0x12345678)
  const chain=[],track=stepTracker(),log=[],lines=[],tried=new Set(),plans=new Map(),stops=[]
  let ended=false,waiting=null,asked=null,serial=0,phase=null,started=false,current=null,resume=null,reason=null,issue=null,last=null,final=null
  const duel=duelSteps({...ai,main},[],{startingDrawCount:5,stopOnTurn:1,opponentDeck,opponentExtra:player.extra,
    seed:[BigInt(seed)+1n,3n,13n,91n],onMessages(messages){
      track.feed(messages)
      for(const m of messages){
        if(m.type===M.NEW_PHASE)phase=m.phase
        if(m.type===M.CHAINING)chain.push({player:m.triggering_controller,code:m.code})
        if(m.type===M.CHAIN_END)chain.length=0
      }
    }})
  // Pole widziane przez gracza: zakryte karty AI bez kodu; ręka, talia i Extra Deck AI tylko jako liczby.
  function look({query,hand}){
    const side=p=>{
      const cards=location=>query(p,location).filter(Boolean)
      const slots=location=>query(p,location).map(c=>c?[!p&&c.position&10?0:c.code,c.position]:null)
      return {m:slots(4),s:slots(8),grave:cards(16).map(c=>c.code),banished:cards(32).map(c=>!p&&c.position&10?0:c.code),
        hand:cards(2).length,deck:cards(1).length,extra:cards(64).length}
    }
    return {ai:side(0),you:{...side(1),cards:hand(1)}}
  }
  function close(){ended=true;waiting=null;resume=null;duel.return()}
  function finish(problem=null,value){
    if(value&&!final)try{final={view:look(value),board:value.snapshot()}}catch{}
    close()
    issue=problem
    if(current)leave(problem?'stopped':'turn-end')
    return {status:problem?'unsupported':'handed',issue:problem}
  }
  function plan(line){
    if(!plans.has(line)){
      let p=null
      try{p=compile(ai,line)}catch{}
      plans.set(line,p)
    }
    return plans.get(line)
  }
  function leave(why){
    current.end=reason=why
    current=null
  }
  // Linia pasująca do kart w ręce. Po zejściu z poprzedniej jej pierwsza czynność musi być teraz legalna. Każda linia najwyżej raz.
  function adopt(m,hand,legal,first){
    for(const line of ranked(hand,library)){
      if(tried.has(line))continue
      tried.add(line)
      const p=plan(line)
      if(!p){
        if(first)return false
        continue
      }
      const at=first?0:p.findIndex(g=>!g.pass)
      if(!first&&!legal.some(c=>key(m,c)===p[at]?.id)){tried.delete(line);continue}
      current={line,plan:p,offset:at,executed:0,end:null}
      lines.push(current)
      reason=null
      return true
    }
    if(first)reason='no-line'
    return true
  }
  function note(m,step,off){
    const n=track.decide(m,step)
    if(QUIET.test(step.label))return false
    // Odmowa użycia efektu karty z ukrytej strefy nie jest widoczna dla rywala.
    if(n?.k==='y'&&!n.a&&n.c&&m.location&67)return false
    log.push({label:step.label,note:n,cards:picked(m,step.response),meta:{line:off?null:lines.indexOf(current),phase}})
    return true
  }
  function decide(m,hand){
    const legal=choices(m,ai),idle=m.type===M.SELECT_IDLECMD
    for(let turn=0;turn<64;turn++){
      if(!current){
        // Po zejściu z linii szukamy innej tylko w swobodnej decyzji; ukończona linia kończy turę.
        if(idle&&reason?.startsWith('diverged'))adopt(m,hand(0),legal,false)
        if(current)continue
        break
      }
      while(current.plan[current.offset]?.pass&&m.type!==M.SELECT_CHAIN)current.offset++
      const goal=current.plan[current.offset]
      if(!goal){
        if(!idle&&pass(m))break
        leave(idle?'complete':'diverged:'+M[m.type])
        break
      }
      const match=legal.find(c=>key(m,c)===goal.id)
      if(match){current.offset++;current.executed++;return {step:match}}
      if(pass(m))break
      leave('diverged:'+M[m.type])
    }
    const step=fallback(m,legal)
    return step&&{step,off:true}
  }
  function ask(m,hand){
    if(pass(m)&&!m.selects.length)return pass(m)
    const legal=choices({...m,player:0},player)
    if(!legal.length)return null
    if(legal.length===1&&![M.SELECT_CHAIN,M.SELECT_EFFECTYN,M.SELECT_YESNO].includes(m.type))return legal[0].response
    waiting=legal.map(c=>{
      const cards=picked(m,c.response),secret=cards.some(x=>x.controller===0&&concealed(x))
      const isPass=m.type===M.SELECT_CHAIN&&c.response.index===null
      return {id:++serial,response:c.response,pass:isPass,note:secret?null:track.preview({...m,player:0},c),label:secret?c.label.split(' · ')[0]+' · zakryta karta rywala':isPass?'Pas':c.label,
        codes:secret?[]:cards.map(x=>x.code),...(!secret&&cards[0]?{code:cards[0].code}:{}),
        ...(m.type===M.SELECT_CHAIN&&cards[0]?{effect:String(cards[0].description)}:{})}
    })
    asked=m.type
    return {status:'reaction',phase,prompt:M[m.type],hand:hand(1),chain:chain.map(c=>({...c})),
      options:waiting.map(({response,...o})=>o)}
  }
  // Pierwsze pytanie silnika: ręce są rozdane, AI wybiera linię do swojej ręki.
  function open(value){
    started=true
    const opening=value.hand(0)
    if(opening.length!==5)return finish('opening',value)
    if(adopt(value.msg,opening,[],true)===false)return finish('invalid-line',value)
  }
  function advance(response,single){
    let paused=false
    try{
      for(let n=0;n<2048;n++){
        if(resume){last=resume;resume=null}
        else{
          const next=duel.next(response)
          if(next.done)return finish('duel-ended')
          last=next.value
        }
        if(last.over)return finish(null,last)
        const {msg:m,hand}=last
        if(!started){
          const stopped=open(last)
          if(stopped)return stopped
        }
        if(m.player===1){
          const reply=ask(m,hand)
          if(!reply)return finish(M[m.type]??'player-prompt',last)
          if(reply.status)return reply
          response=reply;continue
        }
        if(m.player!==0)return finish('unknown-player',last)
        // Krok kończy się przed następną decyzją AI; strefę i pozycję przywołania dogrywamy od razu.
        if(paused&&m.type!==M.SELECT_PLACE&&m.type!==M.SELECT_POSITION){resume=last;return {status:'step'}}
        const move=decide(m,hand)
        if(!move)return finish(M[m.type]??'ai-prompt',last)
        response=move.step.response
        if(note(m,move.step,move.off)&&single)paused=true
      }
      return finish('step-limit',last)
    }catch{return finish('engine')}
  }
  return {
    // Rozdanie bez żadnej decyzji: pierwsze pytanie silnika czeka na step().
    begin(){
      if(ended||last)throw Error('not-ready')
      const next=duel.next()
      if(next.done)return finish('duel-ended')
      last=next.value
      if(last.over)return finish(null,last)
      resume=last
      return open(last)??{status:'ready'}
    },
    // single: zatrzymaj się po każdej pokazanej decyzji AI; inaczej graj do okna reakcji gracza albo końca tury.
    step(single=false){
      if(ended||waiting)throw Error('not-ready')
      return advance(undefined,single)
    },
    answer(id,single=false){
      const option=waiting?.find(o=>o.id===id)
      if(!option)throw Error('invalid-answer')
      waiting=null
      const top=chain.at(-1)
      if(asked===M.SELECT_CHAIN&&!option.pass)stops.push({code:option.code,against:top?.player===0?top.code:null,step:log.length,line:lines.indexOf(current),executed:current?.executed??null})
      if(!option.pass)log.push({label:option.label,note:null,cards:[],meta:{rival:true,codes:option.codes,phase}})
      return advance(option.response,single)
    },
    close,
    // Dane dla gracza: bez ręki, talii i zakrytych kart AI.
    view:()=>ended?final?.view??null:last&&!last.over?look(last):null,
    log:()=>log.map(e=>e.meta.rival?{...e.meta,label:e.label,note:null}:publicEntry(e)),
    lines:()=>lines.map(l=>({line:l.line,executed:l.executed,total:l.plan.length,end:l.end})),
    stops:()=>stops.map(s=>({...s})),
    // Pełne pole AI po turze, do policzenia interakcji po stronie silnika; samo nie trafia do gracza.
    board:()=>final?.board??null,
    // Tylko do testów w workerze, nie do postMessage.
    diagnostics:()=>({executed:lines[0]?.executed??0,total:lines[0]?.plan.length??0,reason:lines[0]?.end??reason,handed:ended&&!issue,issue})
  }
}
