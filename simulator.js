import {OcgMessageType as M,OcgResponseType as R,SelectIdleCMDAction as Idle} from 'ocgcore-wasm'
import {duelSteps,run} from './engine.js'
import {choices} from './decisions.js'
import {key as matchKey} from './match.js'
import {isOwn} from './manual-data.js'
import {shuffle} from './trials.js'
import {stepTracker,stepEffect,stepDesc} from './step-notes.js'
import {parsePsct} from './psct.js'
import {card,name} from './cards.js'
import {priority} from './discovery.js'

// Trening z AI. Tura 1: AI prowadzi linię z biblioteki, gracz odpowiada w oknach reakcji.
// Tury parzyste: gracz prowadzi swoją turę przez legalne opcje silnika, a AI odpowiada interakcjami.
// Kolejne tury AI: linia z biblioteki, gdy pasuje do ręki i jej pierwsza czynność jest legalna, inaczej polityka zapasowa.
// Nic tutaj nie zna kart ani talii: linia to zapis decyzji, a polityka zapasowa korzysta z rankingu opcji solvera.
const AI_DECISIONS=160,AI_ACTIONS=16,AI_ATTACKS=12,AI_MS=4000,BLIND_ATK=1500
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
const POSITION={1:'ATK',4:'DEF',8:'zakryta DEF',2:'zakryta ATK'}
const pass=m=>m.type===M.SELECT_CHAIN&&!m.forced?{type:R.SELECT_CHAIN,index:null}:null
// Karty wskazane przez odpowiedź, ze strefą i pozycją z komunikatu silnika.
function picked(m,r){
  if(m.type===M.SELECT_IDLECMD)return [({5:m.activates,0:m.summons,1:m.special_summons,4:m.spell_sets,3:m.monster_sets,2:m.pos_changes})[r.action]?.[r.index]].filter(Boolean)
  if(m.type===M.SELECT_BATTLECMD)return [({0:m.chains,1:m.attacks})[r.action]?.[r.index]].filter(Boolean)
  if(m.type===M.SELECT_CHAIN)return [m.selects[r.index]].filter(Boolean)
  if(m.type===M.SELECT_CARD||m.type===M.SELECT_TRIBUTE)return (r.indicies||[]).map(i=>m.selects[i])
  if(m.type===M.SELECT_UNSELECT_CARD)return [m.select_cards[r.index]].filter(Boolean)
  return []
}
// Karta, której druga strona nie widzi: ręka, talia, Extra Deck albo zakryta na polu lub wśród wygnanych.
const concealed=c=>!!(c.location&67)||!!(c.location&44&&c.position&10)
// Opcje gracza w jego turze: to, co daje warstwa decyzji „Własnego combo”, plus fazy, Set potwora, zmiana pozycji, Battle Phase i wybór pozycji.
const idle=(action,index)=>({type:R.SELECT_IDLECMD,action,index})
const battle=(action,index)=>({type:R.SELECT_BATTLECMD,action,index})
// Wolne strefy z maski silnika. Maska jest liczona od strony pytanego (who), a odpowiedź podaje właściciela strefy.
function freePlaces(m,who){
  const out=[]
  for(let i=0;i<32;i++)if(!(m.field_mask&(1<<i)))out.push({player:i>>4?1-who:who,location:(i&8)?8:4,sequence:i%8})
  return out
}
const placeName=(p,who)=>(p.player===who?'':'pole rywala · ')+(p.location===4?p.sequence>4?'Extra Monster Zone '+(p.sequence-4):'potwory M'+(p.sequence+1):
  p.sequence===5?'Field':p.sequence>5?'Pendulum '+(p.sequence-5):'S/T '+(p.sequence+1))
// Gracz wybiera jedną z wolnych stref; przy kilku strefach naraz zostaje pierwszy legalny zestaw.
export function placeChoices(m,who=1){
  const free=freePlaces(m,who),type=R.SELECT_PLACE
  if(m.count!==1)return [{label:'Strefa '+free.slice(0,m.count).map(x=>x.sequence+1).join(', '),response:{type,places:free.slice(0,m.count)}}]
  return free.map(place=>({label:'Strefa · '+placeName(place,who),response:{type,places:[place]},place}))
}
// Polityka zapasowa AI w Main Phase: najwyżej oceniona czynność rozwijająca z rankingu solvera. Zakrywa tylko pułapki i quick-play,
// tę samą aktywację powtarza najwyżej dwa razy na turę, a potwora słabszego od pola rywala i z DEF wyższym niż ATK zakrywa.
// hold: aktywacje, które AI zostawia na turę gracza (negacje).
export function developChoice(m,deck,used=new Map(),rivalAtk=0,hold){
  let best=null
  for(const c of choices({...m,player:0},deck)){
    const r=c.response,src=picked(m,r)[0],d=card(src.code)||{}
    const id=[r.action,src.code,src.location,String(src.description??'')].join(':')
    if((used.get(id)||0)>=(r.action===5?2:5))continue
    if(r.action===4&&!(d.type&4||d.type&0x10000))continue
    if(r.action===5&&hold?.(src))continue
    const rank=priority(m,c)
    if(best&&rank<=best.rank)continue
    best={...c,id,rank}
    if(r.action===0&&d.attack<rivalAtk&&d.defense>d.attack){
      const i=m.monster_sets.findIndex(x=>x.code===src.code&&x.sequence===src.sequence)
      if(i>=0)best={label:'Set potwora · '+name(src.code),response:idle(Idle.SELECT_MONSTER_SET,i),id,rank}
    }
  }
  return best
}
// Atak AI: najsilniejszy atakujący bije najmocniejszego potwora, którego ATK/DEF przewyższa; puste pole to atak bezpośredni.
// own: [{sequence,attack}], theirs: [{sequence,position,attack?,defense?}] (zakryty potwór gracza bez statystyk).
export function attackChoice(m,own,theirs){
  const guard=t=>t.attack==null?null:t.position&1?t.attack:t.defense
  const order=m.attacks.map((c,index)=>({index,c,atk:own.find(o=>o.sequence===c.sequence)?.attack??0})).sort((a,b)=>b.atk-a.atk||a.index-b.index)
  for(const a of order){
    if(a.atk<=0)continue
    if(!theirs.length||a.c.can_direct)return {index:a.index,direct:true}
    const beat=theirs.filter(t=>guard(t)==null?a.atk>=BLIND_ATK:a.atk>guard(t)).sort((x,y)=>(guard(y)??-1)-(guard(x)??-1)||x.sequence-y.sequence)[0]
    if(beat)return {index:a.index,target:beat.sequence}
  }
  return null
}
// Czy zadeklarowany atak gracza szkodzi AI: obrażenia bezpośrednie albo zniszczenie potwora AI.
export function attackThreat(attacker,target){
  if(!attacker)return null
  if(!target)return 'atak bezpośredni'
  return attacker.attack>=(target.position&1?target.attack:target.defense+1)?'atak niszczący potwora':null
}
// Kolejność odpowiedzi AI: na atak najpierw usuwanie, na efekt najpierw negacja.
export function replyChoice(kinds,attack){
  const prefer=attack?'usuwanie':'negacja'
  return kinds.map((kind,index)=>({kind,index})).filter(x=>x.kind).sort((a,b)=>Number(b.kind===prefer)-Number(a.kind===prefer))[0]??null
}
export function playerChoices(m,deck){
  const as={...m,player:0},make=(label,response)=>({label,response})
  if(m.type===M.SELECT_IDLECMD){
    return [...choices(as,deck),
      ...m.monster_sets.map((c,i)=>make('Set potwora · '+name(c.code),idle(Idle.SELECT_MONSTER_SET,i))),
      ...m.pos_changes.map((c,i)=>make('Zmień pozycję · '+name(c.code),idle(Idle.SELECT_POS_CHANGE,i))),
      ...(m.to_bp?[make('Przejdź do Battle Phase',idle(Idle.TO_BP,null))]:[]),
      ...(m.to_ep?[make('Zakończ turę (End Phase)',idle(Idle.TO_EP,null))]:[])]
  }
  if(m.type===M.SELECT_BATTLECMD){
    return [...m.attacks.map((c,i)=>make('Atak · '+name(c.code),battle(1,i))),
      ...m.chains.map((c,i)=>make('Aktywuj · '+name(c.code),battle(0,i))),
      ...(m.to_m2?[make('Przejdź do Main Phase 2',battle(2,null))]:[]),
      ...(m.to_ep?[make('Zakończ turę (End Phase)',battle(3,null))]:[])]
  }
  if(m.type===M.SELECT_POSITION)return [1,4,8,2].filter(x=>x&m.positions).map(position=>make('Pozycja '+POSITION[position],{type:R.SELECT_POSITION,position}))
  if(m.type===M.SELECT_PLACE)return placeChoices(m,1)
  return choices(as,deck)
}
// Komunikaty bez obsługi w warstwie decyzji: najprostsza poprawna odpowiedź, zawsze z wpisem „nieobsłużone” w przebiegu.
function bits(mask,count){
  const big=typeof mask==='bigint',out=[]
  for(let i=0;i<64&&out.length<count;i++)if(BigInt(mask)>>BigInt(i)&1n)out.push(big?1n<<BigInt(i):2**i)
  return out
}
function sumPick(m){
  const cards=m.selects.slice(0,16),must=m.selects_must||[]
  const values=c=>[c.amount&0xffff,c.amount>>>16].filter((v,i)=>v||!i)
  const reach=list=>{
    let sums=new Set([0])
    for(const c of list){const next=new Set();for(const s of sums)for(const v of values(c))next.add(s+v);sums=next}
    return m.select_max?[...sums].some(s=>s>=m.amount):sums.has(m.amount)
  }
  for(let mask=must.length?0:1;mask<1<<cards.length;mask++){
    const idx=cards.map((_,i)=>i).filter(i=>mask>>i&1)
    if(m.min&&idx.length<m.min||m.max&&idx.length>m.max)continue
    if(reach([...must,...idx.map(i=>cards[i])]))return idx
  }
  return null
}
export const defaultResponse=m=>defaults(m)
function defaults(m){
  const type=R[M[m.type]]
  switch(m.type){
    case M.SELECT_SUM:{const indicies=sumPick(m);return indicies&&{type,indicies}}
    case M.SELECT_COUNTER:{
      let left=m.count
      const counters=m.cards.map(c=>{const n=Math.min(left,c.count);left-=n;return n})
      return left?null:{type,counters}
    }
    case M.SELECT_DISFIELD:{
      const places=[]
      for(let i=0;i<32&&places.length<m.count;i++)if(!(m.field_mask&(1<<i)))places.push({player:m.player?1-(i>>4):i>>4,location:(i&8)?8:4,sequence:i%8})
      return {type,places}
    }
    case M.ANNOUNCE_RACE:return {type,races:bits(m.available,m.count)}
    case M.ANNOUNCE_ATTRIB:return {type,attributes:bits(m.available,m.count)}
    case M.ROCK_PAPER_SCISSORS:return {type,value:1}
    case M.SELECT_BATTLECMD:return {type,action:m.to_ep?3:2,index:null}
    case M.SELECT_IDLECMD:return m.to_ep?{type,action:Idle.TO_EP,index:null}:null
    default:return null
  }
}
// Tekst efektu wskazanego przez silnik (blok z psct.js dopasowany w step-notes.js), a gdy brak pewnego dopasowania, cały tekst karty.
function effectText(code,location,description){
  const c=card(code)
  if(!c)return {text:'',whole:true}
  const block=stepEffect(c,{k:'j',l:location,...stepDesc(description,code)}).block
  return block?{text:block.text,whole:false}:{text:c.text||'',whole:true}
}
// Czy aktywacja gracza wyszukuje, przywołuje albo usuwa kartę z pola.
function threat({text}){
  if(/\badd\b[^.]*\bfrom your (?:Main )?Deck\b|from your Deck to your hand/i.test(text))return 'wyszukiwanie'
  if(/\b(?:Special|Normal|Tribute|Fusion|Ritual|Synchro|Xyz|Link) Summon/i.test(text))return 'przywołanie'
  if(/\b(?:destroy|banish|return|shuffle|send|take control|tribute)\b[^.]*(?:opponent controls|your opponent's|on the field|either field)/i.test(text))return 'usuwanie'
  return null
}
// Czy efekt AI jest negacją albo usuwaniem.
function replyKind({text,whole}){
  const effect=whole?text:text.split(/[:;]/).at(-1)
  if(/\bnegate\b/i.test(effect))return 'negacja'
  if(/\b(?:destroy|banish|shuffle|return|take control|send)\b/i.test(effect)&&/opponent|on the field|that card|that monster|that target/i.test(text))return 'usuwanie'
  return null
}
const blockCount=new Map()
function effects(c){
  if(!blockCount.has(c.code))blockCount.set(c.code,parsePsct(c.text||'',c.type||0).blocks.filter(b=>b.kind==='effect'||b.kind==='bullet').length)
  return blockCount.get(c.code)
}
// Wartość karty jako celu: ATK potwora, potem liczba efektów. Zakryte karty i ręka gracza są dla AI nieznane.
function worth(c){
  if(c.controller===1&&concealed(c))return 1
  const d=card(c.code)
  if(!d)return 0
  return (d.type&1?Math.max(d.attack,0):0)+effects(d)*10+2
}
// Wybór poza linią: zakończ turę, spasuj, odmów, a przy wyborze obowiązkowym weź pierwszą legalną opcję.
function fallback(m,legal){
  if(m.type===M.SELECT_IDLECMD)return m.to_ep?{label:'Koniec tury',response:{type:R.SELECT_IDLECMD,action:Idle.TO_EP,index:null}}:null
  if(pass(m))return legal.find(c=>c.response.index===null)??{label:'Pas',response:pass(m)}
  if(m.type===M.SELECT_EFFECTYN||m.type===M.SELECT_YESNO)return legal.find(c=>c.response.yes===false)??null
  return legal[0]??null
}
// Krok AI bez kart, których gracz nie widzi. Ruch kart (mv) dopisuje się po decyzji, więc maskujemy przy odczycie.
function publicEntry(e){
  // Atak, zmiana pozycji i fazy dotyczą kart odkrytych albo właśnie odkrywanych.
  if(e.meta.open)return {...e.meta,label:e.label,note:null}
  if(!e.note||e.note.k==='x')return {...e.meta,label:e.label.split(' · ')[0],note:null}
  const note=structuredClone(e.note)
  let label=e.label
  if(note.k==='t'){note.c=0;label='Ustaw · zakryta karta'}
  if(note.ids){
    const hidden=new Set()
    e.cards.forEach((c,i)=>{
      if(!c||!concealed(c))return
      const mv=(note.mv||[]).find(x=>x[0]===note.ids[i])
      // Jawna staje się karta, która trafia na pole, cmentarz lub do wygnanych, albo z talii do ręki (rywal ma prawo ją sprawdzić).
      if(!(mv&&(mv[2]&60||mv[1]===1&&mv[2]===2))||note.h===510)hidden.add(note.ids[i])
    })
    if(hidden.size){
      note.ids=note.ids.map(id=>hidden.has(id)?0:id)
      if(note.mv)note.mv=note.mv.map(x=>hidden.has(x[0])?[0,...x.slice(1)]:x)
      label=label.split(' · ')[0]+' · zakryta karta'
    }
  }
  return {...e.meta,label,note}
}


// Kto zaczyna: 'ai', 'player' albo 'random' (losowanie z ziarna, powtarzalne dla tego samego ziarna).
export function firstTurn(first,seed){
  if(first==='ai'||first==='player')return first
  let x=(seed^0x9e3779b9)>>>0
  x=Math.imul(x^x>>>16,0x85ebca6b)>>>0
  x=Math.imul(x^x>>>13,0xc2b2ae35)>>>0
  return (x^x>>>16)&1?'player':'ai'
}
// Silnik zawsze daje pierwszą turę stronie 0. Gdy zaczyna gracz, AI siada w silniku na miejscu 1, a wszystko, co wchodzi
// do treningu i z niego wychodzi, jest odbijane: w treningu AI to zawsze strona 0, gracz to strona 1.
const SIDE=new Set(['player','controller','triggering_controller','owner'])
export function mirror(x){
  if(Array.isArray(x))return x.map(mirror)
  if(x&&typeof x==='object'){
    const out={}
    for(const k in x){const v=x[k];out[k]=SIDE.has(k)&&(v===0||v===1)?1-v:mirror(v)}
    return out
  }
  return x
}
function flipView(v){
  return {over:v.over,msg:v.msg&&mirror(v.msg),hand:p=>v.hand(1-p),query:(p,location,flags)=>mirror(v.query(1-p,location,flags)),
    snapshot:(p=0)=>v.snapshot(1-p),layout:(p=0)=>v.layout(1-p),extra:(p=0)=>v.extra(1-p)}
}
// Stół: pojedynek widziany od strony 0. swap: strona 0 siedzi w silniku na drugim miejscu, więc turę 1 gra strona 1.
function openTable({sides,seed,turns,swap},onMessages){
  const [first,second]=swap?[sides[1],sides[0]]:sides
  const duel=duelSteps(first,[],{startingDrawCount:5,...(turns>1||swap?{turns}:{stopOnTurn:1}),opponentDeck:second.main,opponentExtra:second.extra,
    seed:[BigInt(seed)+1n,3n,13n,91n],onMessages:messages=>onMessages?.(swap?mirror(messages):messages)})
  return {
    next(response){
      const n=duel.next(swap&&response?mirror(response):response)
      return n.done?null:swap?flipView(n.value):n.value
    },
    close(){duel.return()}
  }
}

// Decyzje jednej strony. Mózg widzi siebie zawsze jako stronę 0 i zna tylko to, co ta strona widzi przy stole.
function createBrain({deck,library,unknown=()=>null}){
  const links=[],lines=[],tried=new Set(),plans=new Map(),replies=[],used=new Map()
  let turn=0,own=false,phase=null,current=null,reason=null,summoned=null,answered=0,linkSerial=0,extra=0,made=0
  let acts=0,swings=0,clock=0,aim=null,strike=null,focus=null
  function feed(messages){
    for(const m of messages){
      if(m.type===M.NEW_TURN){
        turn++
        own=m.player===0
        // Nowa tura: linia z poprzedniej tury jest zamknięta, a limity i próby linii liczą się od zera.
        if(current)leave('turn-end')
        if(turn>1){tried.clear();extra=made=acts=swings=0;used.clear()}
        aim=strike=focus=null
        clock=Date.now()
      }
      if(m.type===M.ATTACK)strike=m.card.controller===1?{card:m.card,target:m.target}:null
      if(m.type===M.BATTLE||m.type===M.ATTACK_DISABLED||m.type===M.DAMAGE_STEP_START)strike=null
      if(m.type===M.NEW_PHASE){phase=m.phase;summoned=null}
      if(m.type===M.CHAINING)links.push({id:++linkSerial,player:m.triggering_controller,code:m.code,location:m.triggering_location,description:m.description})
      if(m.type===M.CHAIN_END){links.length=0;focus=null}
      if((m.type===M.SUMMONING||m.type===M.SPSUMMONING||m.type===M.FLIPSUMMONING)&&m.controller===1)summoned={code:m.code}
    }
  }
  function plan(line){
    if(!plans.has(line)){
      let p=null
      try{p=compile(deck,line)}catch{}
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
      current={line,plan:p,offset:at,executed:0,end:null,turn}
      lines.push(current)
      reason=null
      return true
    }
    if(first)reason='no-line'
    return true
  }
  // Potwory na polu ze statystykami. U rywala zakryte potwory zostają bez kodu i statystyk: AI ich nie zna.
  function monsters(query,p){
    return query(p,4,0x303).map((c,sequence)=>c&&{sequence,position:c.position,...(p===1&&c.position&10?{}:{code:c.code,attack:c.attack,defense:c.defense})}).filter(Boolean)
  }
  // Polityka zapasowa AI w jego turach po turze 1: rozwijaj według rankingu solvera, atakuj, gdy to się opłaca, zakończ turę.
  // tired: limit decyzji albo czasu na turę minął, więc zostaje tylko najkrótsza droga do końca tury.
  function policy(m,legal,value,tired,online){
    const {query,snapshot}=value,move=(step,open)=>step&&{step,off:true,...(open?{open:true}:{})}
    if(m.type===M.SELECT_BATTLECMD){
      const end=m.to_ep||m.to_m2?{label:'Koniec Battle Phase',response:battle(m.to_ep?3:2,null)}:null
      const hit=tired||swings>=AI_ATTACKS?null:attackChoice(m,monsters(query,0),monsters(query,1))
      if(!hit&&(end||!m.attacks.length))return move(end,true)
      swings++
      aim=hit??{index:0,direct:true}
      return move({label:'Atak · '+name(m.attacks[aim.index].code),response:battle(1,aim.index)},true)
    }
    if(m.type===M.SELECT_IDLECMD){
      if(!tired&&phase===4){
        const mine=monsters(query,0),rivalAtk=Math.max(0,...monsters(query,1).filter(c=>c.position&1).map(c=>c.attack))
        const step=acts<AI_ACTIONS?developChoice(m,deck,used,rivalAtk,c=>kindOf(c)==='negacja'):null
        if(step){acts++;used.set(step.id,(used.get(step.id)||0)+1);return move(step)}
        // Potwór w obronie przechodzi do ataku, gdy jest silniejszy od odkrytych potworów rywala.
        const turnable=m.pos_changes.findIndex(c=>{const o=mine.find(x=>x.sequence===c.sequence);return o&&o.position&12&&o.attack>rivalAtk&&!used.has('pos:'+c.sequence)})
        if(turnable>=0){
          const c=m.pos_changes[turnable]
          used.set('pos:'+c.sequence,1)
          return move({label:'Zmień pozycję · '+name(c.code),response:idle(Idle.SELECT_POS_CHANGE,turnable)},true)
        }
        if(m.to_bp&&mine.some(c=>c.position&1&&c.attack>0))return move({label:'Battle Phase',response:idle(Idle.TO_BP,null)},true)
      }
      return move(fallback(m,legal)??(m.to_bp?{label:'Battle Phase',response:idle(Idle.TO_BP,null)}:legal[0]),true)
    }
    if(m.type===M.SELECT_CHAIN){
      if(online&&pass(m))return move(legal.find(c=>c.response.index===null))
      const hit=counter(m,legal,value)
      if(hit)return hit
      if(!tired&&links.at(-1)?.player!==1){
        // Własne efekty opcjonalne (bez negacji i usuwania, które czekają na turę rywala), według rankingu solvera.
        let best=null
        for(const c of legal){
          const src=m.selects[c.response.index]
          if(!src)continue
          const id='chain:'+src.code+':'+String(src.description??''),rank=priority(m,c)
          if(rank<=5||(used.get(id)||0)>=2||replyKind(effectText(src.code,src.location,src.description)))continue
          if(!best||rank>best.rank)best={c,id,rank}
        }
        if(best){used.set(best.id,(used.get(best.id)||0)+1);return move(best.c)}
      }
      return move(m.forced?legal[0]:legal.find(c=>c.response.index===null))
    }
    if(m.type===M.SELECT_YESNO&&Number(m.description)===31){
      const yes=!!aim?.direct
      if(yes)aim=null
      return move(legal.find(c=>c.response.yes===yes),true)
    }
    if(tired)return move(fallback(m,legal))
    if(m.type===M.SELECT_EFFECTYN||m.type===M.SELECT_OPTION||m.type===M.SELECT_YESNO)return move(legal.map(c=>[priority(m,c),c]).sort((a,b)=>b[0]-a[0])[0]?.[1])
    if(m.type===M.SELECT_CARD||m.type===M.SELECT_UNSELECT_CARD||m.type===M.SELECT_TRIBUTE){
      if(aim&&m.type===M.SELECT_CARD&&phase&0xf8){
        const want=aim.target
        aim=null
        const step=legal.find(c=>{const x=picked(m,c.response);return x.length===1&&x[0].controller===1&&x[0].location===4&&x[0].sequence===want})
        if(step)return move(step,true)
      }
      // Karty z pola i karty rywala: wartość celu. Karty z talii, ręki i Extra Decku: ranking solvera.
      const field=legal.some(c=>picked(m,c.response).some(x=>x.controller===1||x.location&12))
      if(field||m.type===M.SELECT_TRIBUTE)return aimed(m,legal)
      const b=snapshot()
      return move(legal.map(c=>[priority(m,c,b),c]).sort((a,b)=>b[0]-a[0])[0]?.[1])
    }
    if(legal[0])return move(legal[0])
    const response=unknown(m)
    return response&&{step:{label:'Pas',response},off:true,silent:true}
  }
  function decide(m,value){
    const {hand}=value
    const legal=choices(m,deck),idle=m.type===M.SELECT_IDLECMD,late=turn>1
    const tired=late&&(made>=AI_DECISIONS||Date.now()-clock>AI_MS)
    if(tired&&current)leave('limit')
    for(let n=0;n<64&&!tired;n++){
      if(!current){
        // Po zejściu z linii albo po jej ukończeniu szukamy w swobodnej decyzji kolejnej linii pasującej do reszty ręki (z limitem).
        // W późniejszych turach każda próba się liczy, a linia zaczyna się tylko w Main Phase 1.
        const more=reason==='complete'&&extra<3&&made<600
        if(idle&&(late?phase===4&&extra<3:reason?.startsWith('diverged')||more)){
          if(more||late)extra++
          adopt(m,hand(0),legal,false)
        }
        if(current)continue
        break
      }
      while(current.plan[current.offset]?.pass&&m.type!==M.SELECT_CHAIN)current.offset++
      const goal=current.plan[current.offset]
      if(!goal){
        if(!idle&&pass(m))break
        leave(idle?'complete':'diverged:'+M[m.type])
        if(idle)continue
        break
      }
      const match=legal.find(c=>key(m,c)===goal.id)
      if(match){current.offset++;current.executed++;return {step:match}}
      if(pass(m))break
      leave('diverged:'+M[m.type])
    }
    if(late)return policy(m,legal,value,tired,!!current)
    const step=fallback(m,legal)
    return step&&{step,off:true}
  }
  // Tura rywala: AI używa negacji albo usuwania na aktywację, która wyszukuje, przywołuje lub usuwa, oraz po przywołaniu potwora.
  // Zna tylko to, co jawne: kartę i efekt na łańcuchu oraz odkryte karty rywala.
  const kindOf=c=>replyKind(effectText(c.code,c.location,c.description))
  // Na co AI może teraz odpowiedzieć: ogniwo rywala na łańcuchu, zadeklarowany atak, który szkodzi AI, albo przywołanie.
  function opening({query}){
    const top=links.at(-1)
    if(top)return top.player===1&&top.id!==answered?{why:threat(effectText(top.code,top.location,top.description)),code:top.code,top}:null
    if(strike){
      const from=query(1,4,0x303)[strike.card.sequence],to=strike.target&&query(0,4,0x303)[strike.target.sequence]
      const why=attackThreat(from,strike.target?to??{position:1,attack:0}:null)
      if(why)return {why,code:from.code,attack:strike.card}
    }
    return summoned&&phase&0x104?{why:'przywołanie',code:summoned.code}:null
  }
  function use(c,kind,on){
    if(on.top)answered=on.top.id
    if(on.attack){focus=on.attack.sequence;strike=null}
    summoned=null
    replies.push({code:c.code,kind,against:on.code,why:on.why,turn})
  }
  // Okno łańcucha: negacja albo usuwanie z legalnych opcji, jeśli jest na co odpowiedzieć.
  function counter(m,legal,value){
    const on=opening(value)
    if(!on?.why)return null
    const best=replyChoice(m.selects.map(kindOf),!!on.attack)
    const step=best&&legal.find(c=>c.response.index===best.index)
    if(!step)return null
    use(m.selects[best.index],best.kind,on)
    return {step,off:true,against:on.code,why:on.why}
  }
  // Cele: najcenniejsza jawna karta rywala (przy odpowiedzi na atak sam atakujący); z własnych kart (koszt) najmniej cenna.
  function aimed(m,legal){
    const done=legal.find(c=>m.type===M.SELECT_UNSELECT_CARD&&c.response.index===null)
    const value=step=>picked(m,step.response).reduce((sum,c)=>sum+(c.controller===1?worth(c)+(c.location===4&&c.sequence===focus?1e6:0):-worth(c)),0)
    const step=done??legal.map(s=>[value(s),s]).sort((a,b)=>b[0]-a[0])[0]?.[1]
    return step?{step,off:true}:null
  }
  function react(m,value){
    if(current)leave('turn-end')
    const legal=choices(m,deck)
    const open=()=>opening(value)
    if(m.type===M.SELECT_CHAIN){
      const hit=counter(m,legal,value)
      if(hit)return hit
      if(!links.length)summoned=null
      const step=m.forced?legal[0]:legal.find(c=>c.response.index===null)
      return step&&{step,off:true}
    }
    if(m.type===M.SELECT_EFFECTYN){
      const on=open(),kind=on?.why&&kindOf(m)
      if(kind)use(m,kind,on)
      const step=legal.find(c=>c.response.yes===!!kind)
      return step&&{step,off:true,...(kind?{against:on.code,why:on.why}:{})}
    }
    if(m.type===M.SELECT_YESNO){const step=legal.find(c=>c.response.yes===false);return step&&{step,off:true}}
    if(m.type===M.SELECT_CARD||m.type===M.SELECT_UNSELECT_CARD||m.type===M.SELECT_TRIBUTE){
      const hit=aimed(m,legal)
      if(hit)return hit
    }
    if(legal[0])return {step:legal[0],off:true}
    const response=unknown(m)
    return response&&{step:{label:'Pas',response},off:true,silent:true}
  }
  return {
    feed,
    // Pierwsze pytanie silnika: ręce są rozdane. Strona, która zaczyna, wybiera linię do swojej ręki.
    open(value,starts){
      const opening=value.hand(0)
      if(opening.length!==5)return 'opening'
      return starts&&adopt(value.msg,opening,[],true)===false?'invalid-line':null
    },
    move(m,value){
      const move=own?decide(m,value):react(m,value)
      made++
      if(move&&!move.off)move.line=lines.indexOf(current)
      return move
    },
    stop(why){if(current)leave(why)},
    cursor:()=>({line:lines.indexOf(current),executed:current?.executed??null}),
    lines:()=>lines.map(l=>({line:l.line,executed:l.executed,total:l.plan.length,end:l.end,turn:l.turn})),
    first:()=>lines[0],
    reason:()=>reason,
    replies:()=>replies.map(r=>({...r}))
  }
}

// first: kto gra turę 1 ('ai' domyślnie, 'player' albo 'random' z ziarna).
// rival: zamiast gracza druga strona to drugie AI ({library}); wtedy gra nie zatrzymuje się na pytaniach do gracza.
export function createTraining({ai,player,seed,library,turns=1,first='ai',rival=null}){
  if(!Number.isSafeInteger(seed)||seed<0||seed>0xffffffff||!Array.isArray(library)||!Number.isInteger(turns)||turns<1||turns>200||!['ai','player','random'].includes(first))throw Error('invalid-settings')
  for(const deck of [ai,player])if(!Array.isArray(deck?.main)||deck.main.length<5||!Array.isArray(deck.extra))throw Error('invalid-deck')
  const main=ai.main.slice(),opponentDeck=player.main.slice()
  shuffle(main,seed)
  shuffle(opponentDeck,seed^0x12345678)
  const starter=firstTurn(first,seed),swap=starter==='player'
  const chain=[],track=stepTracker(),mine=stepTracker(),log=[],stops=[],unhandled=new Map(),lp=[8000,8000],history=[]
  let ended=false,waiting=null,asked=null,serial=0,phase=null,started=false,resume=null,issue=null,last=null,final=null
  let fault=null,turn=0,active=null,winner=null,built=null,gave=false,played=false
  function unknown(m,rival){
    const response=defaults(m)
    if(!response)return null
    const type=M[m.type]
    unhandled.set(type,(unhandled.get(type)||0)+1)
    log.push({label:'nieobsłużone: '+type+' • odpowiedź domyślna',note:null,cards:[],meta:rival?{rival:true,codes:[],phase,turn,system:true}:{line:null,phase,turn,system:true}})
    return response
  }
  const brain=createBrain({deck:ai,library,unknown:m=>unknown(m,false)})
  const other=rival&&createBrain({deck:player,library:rival.library??[],unknown:m=>unknown(m,true)})
  const setup={sides:[{...ai,main},{...player,main:opponentDeck}],seed,turns,swap}
  const table=openTable(setup,messages=>{
    track.feed(messages)
    // Drugi opis kroków liczony od strony gracza: jego podpowiedzi i jego ogniwa łańcucha.
    mine.feed(messages.map(m=>m.type===M.HINT?{...m,player:1-m.player}:m.type===M.CHAINING?{...m,triggering_controller:1-m.triggering_controller}:m))
    brain.feed(messages)
    other?.feed(mirror(messages))
    for(const m of messages){
      if(m.type===M.NEW_TURN){
        turn++
        active=m.player
        if(active===0)played=true
      }
      if(m.type===M.NEW_PHASE)phase=m.phase
      if(m.type===M.CHAINING)chain.push({player:m.triggering_controller,code:m.code})
      if(m.type===M.CHAIN_END)chain.length=0
      if(m.type===M.DAMAGE||m.type===M.PAY_LPCOST)lp[m.player]=Math.max(0,lp[m.player]-m.amount)
      if(m.type===M.RECOVER)lp[m.player]+=m.amount
      if(m.type===M.LPUPDATE&&Number.isFinite(m.lp))lp[m.player]=m.lp
      if(m.type===M.WIN)winner=m.player
    }
  })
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
  function close(){ended=true;waiting=null;resume=null;table.close()}
  function finish(problem=null,value){
    if(value&&!final)try{final={view:look(value),board:value.snapshot()}}catch{}
    close()
    issue=problem
    brain.stop(problem?'stopped':'turn-end')
    other?.stop(problem?'stopped':'turn-end')
    return {status:problem?'unsupported':'handed',issue:problem}
  }
  function note(m,step,move){
    const n=track.decide(m,step)
    if(QUIET.test(step.label))return false
    // Odmowa użycia efektu karty z ukrytej strefy nie jest widoczna dla rywala.
    if(n?.k==='y'&&!n.a&&n.c&&m.location&67)return false
    log.push({label:step.label,note:n,cards:picked(m,step.response),meta:{line:move.off?null:move.line,phase,turn}})
    return true
  }
  function ask(m,hand){
    if(pass(m)&&!m.selects.length)return pass(m)
    const legal=playerChoices(m,player)
    if(!legal.length)return unknown(m,true)
    if(legal.length===1&&![M.SELECT_CHAIN,M.SELECT_EFFECTYN,M.SELECT_YESNO,M.SELECT_IDLECMD,M.SELECT_BATTLECMD].includes(m.type))return legal[0].response
    const direct=m.type===M.SELECT_YESNO&&Number(m.description)===31
    waiting=legal.map(c=>{
      const cards=picked(m,c.response),hidden=cards.some(x=>x.controller===0&&concealed(x))
      const isPass=m.type===M.SELECT_CHAIN&&c.response.index===null
      const at=c.place?[c.place.player,c.place.location,c.place.sequence]:cards.length===1?[cards[0].controller,cards[0].location,cards[0].sequence]:null
      return {id:++serial,response:c.response,raw:c.label,hidden,pass:isPass,note:hidden||direct||c.place?null:mine.preview({...m,player:0},c),...(c.place?{zone:true}:{}),
        label:hidden?c.label.split(' · ')[0]+' · zakryta karta rywala':isPass?'Pas':direct?'Atak bezpośredni • '+(c.response.yes?'tak':'nie, wybierz cel'):c.label,
        codes:hidden?[]:cards.map(x=>x.code),...(!hidden&&cards[0]?{code:cards[0].code}:{}),...(at?{at}:{}),
        ...(m.type===M.SELECT_CHAIN&&cards[0]?{effect:String(cards[0].description)}:{})}
    })
    asked=m
    return {status:'reaction',phase,prompt:M[m.type],hand:hand(1),chain:chain.map(c=>({...c})),
      options:waiting.map(({response,raw,hidden,...o})=>o)}
  }
  // Pierwsze pytanie silnika: ręce są rozdane, strona zaczynająca wybiera linię do swojej ręki.
  function open(value){
    started=true
    const problem=brain.open(value,!swap)
    if(problem)return finish(problem,value)
    other?.open(flipView(value),swap)
  }
  function advance(response,single){
    let paused=false
    try{
      for(let n=0;n<(other?400000:2048);n++){
        if(resume){last=resume;resume=null}
        else{
          if(response!==undefined)history.push(response)
          last=table.next(response)
          if(!last)return finish('duel-ended')
        }
        if(last.over)return finish(null,last)
        const {msg:m,hand}=last
        if(!started){
          const stopped=open(last)
          if(stopped)return stopped
        }
        // Pole AI, z którym gracz zaczyna swoją pierwszą turę po turze AI.
        if(active===1&&played&&!built)built=last.snapshot()
        if(m.player===1){
          if(other){
            const move=other.move(mirror(m),flipView(last))
            if(!move)return finish(M[m.type]??'rival-prompt',last)
            response=mirror(move.step.response);continue
          }
          const reply=ask(m,hand)
          if(!reply)return finish(M[m.type]??'player-prompt',last)
          if(reply.status)return reply
          response=reply;continue
        }
        if(m.player!==0)return finish('unknown-player',last)
        // Krok kończy się przed następną decyzją AI; strefę i pozycję przywołania dogrywamy od razu.
        if(paused&&m.type!==M.SELECT_PLACE&&m.type!==M.SELECT_POSITION){resume=last;return {status:'step'}}
        const move=brain.move(m,last)
        if(!move)return finish(M[m.type]??'ai-prompt',last)
        response=move.step.response
        if(move.silent)continue
        const shown=note(m,move.step,move)
        if(shown&&move.against!=null)Object.assign(log.at(-1).meta,{against:move.against,why:move.why})
        if(shown&&move.open)log.at(-1).meta.open=true
        if(shown&&single&&active===0)paused=true
      }
      return finish('step-limit',last)
    }catch(e){fault=String(e?.stack||e);return finish('engine')}
  }
  return {
    // Rozdanie bez żadnej decyzji: pierwsze pytanie silnika czeka na step().
    begin(){
      if(ended||last)throw Error('not-ready')
      last=table.next()
      if(!last)return finish('duel-ended')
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
      const top=chain.at(-1),m=asked
      if(m.type===M.SELECT_CHAIN&&!option.pass&&active===0){
        const at=brain.cursor()
        stops.push({turn,code:option.code,against:top?.player===0?top.code:null,step:log.length,line:at.line,executed:at.executed})
      }
      const n=mine.decide({...m,player:0},{label:option.raw,response:option.response})
      if(!option.pass&&!QUIET.test(option.raw))log.push({label:option.label,note:option.hidden||option.note===null?null:n,cards:[],meta:{rival:true,codes:option.codes,phase,turn}})
      return advance(option.response,single)
    },
    // Poddanie gry przez gracza: wygrywa AI, a podsumowanie pokazuje stan z tej chwili.
    surrender(){
      if(ended||!last||last.over)throw Error('not-ready')
      winner=0;gave=true
      return finish(null,last)
    },
    close,
    // Dane dla gracza: bez ręki, talii i zakrytych kart AI.
    view:()=>ended?final?.view??null:last&&!last.over?look(last):null,
    log:()=>log.map(e=>e.meta.rival?{...e.meta,label:e.label,note:e.note}:publicEntry(e)),
    lines:()=>brain.lines(),
    stops:()=>stops.map(s=>({...s})),
    // Tura, faza i punkty życia [AI, gracz]; winner: 0 AI, 1 gracz, 2 remis, null bez rozstrzygnięcia.
    // end: surrender (poddanie), win (wynik z silnika), turn-limit (limit tur bez rozstrzygnięcia), null w trakcie gry.
    // first: kto gra turę 1; drawn: czy wynik pochodzi z losowania; active: czyja jest bieżąca tura (0 AI, 1 gracz).
    info:()=>({turn,phase,lp:lp.slice(),winner,turns,end:gave?'surrender':winner!=null?'win':ended&&!issue?'turn-limit':null,first:starter,drawn:first==='random',active}),
    // Reakcje AI w turze gracza: karta, rodzaj (negacja/usuwanie), na co i dlaczego. Wszystko to jawne aktywacje.
    replies:()=>brain.replies(),
    unhandled:()=>Object.fromEntries(unhandled),
    // Ile kart z pola AI z początku tury gracza zostało na polu po jej końcu (same liczby).
    survival(){
      if(!built||!final)return null
      const left=[...final.board.monsters,...final.board.spells],start=[...built.monsters,...built.spells]
      let kept=0
      for(const id of start){const i=left.indexOf(id);if(i>=0){left.splice(i,1);kept++}}
      return {start:start.length,kept}
    },
    // Pełne pole AI po turze, do policzenia interakcji po stronie silnika; samo nie trafia do gracza.
    board:()=>final?.board??null,
    // Pełne pole AI na początku pierwszej tury gracza po turze AI.
    built:()=>built,
    // Tylko do testów: karty AI ukryte w tej chwili (ręka i zakryte na polu). Nie do postMessage.
    peek:()=>last&&!ended&&!last.over?{hand:last.hand(0),facedown:last.snapshot().facedown}:null,
    // Tylko do testów w workerze, nie do postMessage.
    diagnostics:()=>({executed:brain.first()?.executed??0,total:brain.first()?.plan.length??0,reason:brain.first()?.end??brain.reason(),handed:ended&&!issue,issue}),
    fault:()=>fault
  }
}
