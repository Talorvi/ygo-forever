import {OcgMessageType as M,OcgResponseType as R,SelectIdleCMDAction as Idle} from 'ocgcore-wasm'
import {duelSteps,run,twin,worldInto} from './engine.js'
import {cardSight,luckWatch} from './plan-world.js'
import {choices,searchChoices,equal,optionAtEnd,placeAbout,choicesCut,cardSetAnswer} from './decisions.js'
import {pickSpec} from './card-pick.js'
import {declareStep,declareSeen,declareGuess} from './declare.js'
import {scoutModel,blockPick,blindPick,starterPick,replyPick,handPeek,revealsHand,declaresName,lineThreat} from './scout.js'
import {key as matchKey} from './match.js'
import {isOwn,isEndLine} from './manual-data.js'
import {shuffle,SHUFFLES,generator} from './trials.js'
import {stepTracker,stepEffect,stepDesc,stepPublic} from './step-notes.js'
import {sideCard,sideOwners,sidePrompt,sideFields,sideSuffix} from './card-side.js'
import {motionRecorder,motionPublic,boardStats,boardFlags} from './board-motion.js'
import {parsePsct} from './psct.js'
import {card,name} from './cards.js'
import {priority,deepen} from './discovery.js'
import {traits} from './evaluate.js'
import {boardEffects} from './board-effects.js'
import {knowledge,fieldBonus,lineBonus,boardRecord,choiceKnowledge,choosePick,startersOf,CHOICE_N} from './learn.js'
import {STRATEGIES,LEVELS,deckProfile,pickStrategy,attackPlan,incomingDamage,duelValue,activationValue,replyProfile,replyFits,matchPlan,respondsFast,isHandtrap,threat as otkThreat} from './sim-ai.js'

// Trening z AI. Tura 1: AI prowadzi linię z biblioteki, gracz odpowiada w oknach reakcji.
// Tury parzyste: gracz prowadzi swoją turę przez legalne opcje silnika, a AI odpowiada interakcjami.
// Kolejne tury AI: linia z biblioteki, gdy pasuje do ręki i jej pierwsza czynność jest legalna, inaczej polityka zapasowa.
// Nic tutaj nie zna kart ani talii: linia to zapis decyzji, a polityka zapasowa korzysta z rankingu opcji solvera.
const AI_DECISIONS=160,AI_ACTIONS=16,AI_ATTACKS=12,AI_MS=4000,BLIND_ATK=1500
// Linie z ręki 3–6 kart (hand-lines.js) pasują jak solo i pary, gdy ręka zawiera wszystkie ich karty; 6 = ręka jako drugi.
function fits(hand,opening){
  if(!Array.isArray(opening)||opening.length<1||opening.length>6)return false
  const left=hand.slice()
  for(const id of opening){
    const i=left.indexOf(id)
    if(i<0)return false
    left.splice(i,1)
  }
  return true
}
// Tylko wskazówka do ustalenia kolejności prób. Zwycięstwo w Battle Phase nie jest FTK.
const finishHint=l=>!l.battle&&!l.rival&&(l.win===true||l.damage>=8000)
function ranked(hand,library){
  return library.filter(l=>l?.picks?.length&&fits(hand,l.opening))
    .sort((a,b)=>Number(finishHint(b))-Number(finishHint(a))||(b.score??0)-(a.score??0)||b.opening.length-a.opening.length||Number(isOwn(b))-Number(isOwn(a)))
}
export function selectLine(hand,library){return ranked(hand,library)[0]}

// Zakryta karta rywala w kluczu decyzji to samo miejsce, bez kodu: AI jej nie zna, a w świecie planu (plan-world.js) leży tam karta zastępcza.
const unseen=list=>list?.some(c=>c.controller===1&&concealed(c))?list.map(c=>c.controller===1&&concealed(c)?{...c,code:'#'+c.sequence}:c):list
function key(m,step){
  const r=step.response
  const selects=unseen(m.selects),select_cards=unseen(m.select_cards)
  if(selects!==m.selects||select_cards!==m.select_cards)m={...m,selects,select_cards}
  // Deklaracja nazwy w planie linii to sam fakt deklaracji: nazwę AI dobiera do tego, co widzi u rywala.
  if(m.type===M.ANNOUNCE_CARD)return 'declare'
  if(r.places||r.position||r.card)return JSON.stringify(r)
  if(m.type===M.ANNOUNCE_NUMBER)return m.type+':'+String(m.options[r.value])
  return matchKey(m,step)
}

// Indeksy biblioteki mają sens wyłącznie w oryginalnym odtworzeniu, więc plan to klucze znaczeń:
// rodzaj czynności, karta, jej strefa i efekt, a przy wyborach wskazane karty.
function compile(deck,line,apart=false){
  if(!Array.isArray(line.picks)||line.picks.length>512||!line.picks.every(Number.isInteger))throw Error('invalid-line')
  // Linia do końca tury (pole end): plan to jej część Main Phase, a decyzje End Phase idą osobno (plan.tail);
  // sam krok przejścia do End Phase nie jest częścią planu, bo o końcu tury decyduje AI.
  const plan=[],tail=[],end=isEndLine(line)?line.end:-1
  let i=0,complete=false,won=false
  run(deck,line.opening,m=>{
    if(won)return
    if(!m){complete=end>=0&&i===line.picks.length;return}
    if(i===line.picks.length){complete=end<0&&m.type===M.SELECT_IDLECMD;return}
    const at=i++,step=optionAtEnd(m,choices(m,deck),line.picks[at],at===end)
    if(!step)return
    if(!m.player&&at!==end)(at>end&&end>=0?tail:plan).push({id:key(m,step),pass:m.type===M.SELECT_CHAIN&&step.response.index===null})
    return step.response
  },{apart,...(end>=0?{stopOnTurn:1}:{}),onMessages:ms=>{
    if(ms.some(x=>x.type===M.WIN&&x.player===0))won=true
  }})
  // Po zwycięstwie nie ma już SELECT_IDLECMD. Nadal wymagamy zużycia całego zapisu.
  if(won)complete=i===line.picks.length
  if(!complete||!plan.length)throw Error('invalid-line')
  if(won)plan.win=true
  if(end>=0)plan.tail=tail
  return plan
}

const QUIET=/^(Pas$|Strefa |Pozycja |Zachowaj kolejność)/
const POSITION={1:'ATK',4:'DEF',8:'zakryta DEF',2:'zakryta ATK'}
// Czy okno łańcucha to moment wskazany przez kartę gracza. Silnik liczy efekty, których podpowiedź czasu (SetHintTiming) pasuje do chwili;
// 0x7f oznacza wybór wyzwolonych efektów. 'open': można coś aktywować, ale żadna karta nie wskazuje tej chwili (np. samo wejście w fazę).
export const chainTiming=m=>m.spe_count===0x7f?'trigger':m.spe_count>0?'hint':'open'
const pass=m=>m.type===M.SELECT_CHAIN&&!m.forced?{type:R.SELECT_CHAIN,index:null}:null
// Karty wskazane przez odpowiedź, ze strefą i pozycją z komunikatu silnika.
function picked(m,r){
  if(m.type===M.SELECT_IDLECMD)return [({5:m.activates,0:m.summons,1:m.special_summons,4:m.spell_sets,3:m.monster_sets,2:m.pos_changes})[r.action]?.[r.index]].filter(Boolean)
  if(m.type===M.SELECT_BATTLECMD)return [({0:m.chains,1:m.attacks})[r.action]?.[r.index]].filter(Boolean)
  if(m.type===M.SELECT_CHAIN)return [m.selects[r.index]].filter(Boolean)
  if(m.type===M.SELECT_CARD||m.type===M.SELECT_TRIBUTE||m.type===M.SELECT_SUM)return (r.indicies||[]).map(i=>m.selects[i])
  if(m.type===M.SELECT_UNSELECT_CARD)return [m.select_cards[r.index]].filter(Boolean)
  return []
}
// Karta, której druga strona nie widzi: ręka, talia, Extra Deck albo zakryta na polu lub wśród wygnanych.
// Karta ukryta przed drugą stroną: talia, Extra Deck, ręka i zakryte karty na polu albo wśród wygnanych. Ręka przestaje być
// ukryta, gdy silnik podaje ją w pozycji odkrytej: tak sygnalizuje efekt, który każe grać z odkrytą ręką (EFFECT_PUBLIC).
const concealed=c=>!!(c.location&65)||!!(c.location&2&&!(c.position&5))||!!(c.location&44&&c.position&10)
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
// Zestawy n stref z wolnych, w kolejności pola, najwyżej limit.
function placeSets(free,n,limit=400){
  const out=[]
  const add=(from,set)=>{
    if(set.length===n){out.push(set);return}
    for(let i=from;i<=free.length-(n-set.length)&&out.length<limit;i++)add(i+1,[...set,free[i]])
  }
  add(0,[])
  return out
}
// Gracz sam wybiera strefę: dla przywoływanej lub kładzionej karty (SELECT_PLACE) i dla efektu, np. przeniesienia potwora
// (SELECT_DISFIELD). Strefa bywa częścią efektu (środkowa u „Elfnote”), więc nic nie jest tu wybierane za gracza.
// Przy kilku strefach naraz każda opcja to gotowy zestaw.
export function placeChoices(m,who=1){
  const free=freePlaces(m,who),type=R[M[m.type]]??R.SELECT_PLACE
  if(m.count!==1)return placeSets(free,m.count).map(places=>({label:'Strefa · '+places.map(p=>placeName(p,who)).join(' + '),response:{type,places}}))
  return free.map(place=>{
    // Przy karcie z warunkiem strzałek Link opis mówi, kto wskazuje strefę i ile potworów wskaże taka karta.
    const about=placeAbout(m,{response:{places:[place]}},who)
    return {label:'Strefa · '+placeName(place,who)+(about?' · '+about.slice(1).join(' · '):''),response:{type,places:[place]},place}
  })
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
  if(m.type===M.SELECT_PLACE||m.type===M.SELECT_DISFIELD)return placeChoices(m,1)
  return choices(as,deck)
}
// Komunikaty bez obsługi w warstwie decyzji: najprostsza poprawna odpowiedź, zawsze z wpisem „nieobsłużone” w przebiegu.
// SELECT_SUM trafia tu tylko wtedy, gdy decisions.js nie znalazło żadnego zestawu (zwykle wybiera gracz albo AI z listy).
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
// Zestaw o wymaganej sumie (SELECT_SUM), który oddaje najmniej wartościowe karty; przy remisie wcześniejszy, czyli z mniejszą liczbą kart.
export function sumChoice(m,legal){
  return legal.map((step,i)=>[picked(m,step.response).reduce((sum,c)=>sum+worth(c),0),i,step]).sort((a,b)=>a[0]-b[0]||a[1]-b[1])[0]?.[2]??null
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
  // codes ataku: jawni uczestnicy walki, żeby strona dostała ich nazwy (Token znika z pola i cmentarza).
  if(e.meta.open){const f=e.meta.fight;return {...e.meta,...(f?{codes:[f.a.c,f.t?.c].filter(Boolean)}:{}),label:e.label,note:null}}
  if(!e.note||e.note.k==='x')return {...e.meta,label:e.label.split(' · ')[0],note:null}
  const note=structuredClone(e.note)
  let label=e.label
  if(note.k==='t'){note.c=0;label='Ustaw · zakryta karta'}
  if(note.ids){
    const hidden=new Set()
    e.cards.forEach((c,i)=>{
      // Własną zakrytą kartę gracz zna.
      if(!c||c.controller===1&&c.location&12||!concealed(c))return
      const mv=(note.mv||[]).find(x=>x[0]===note.ids[i])
      // Jawna staje się karta, która trafia na pole, cmentarz lub do wygnanych, albo z talii do ręki (rywal ma prawo ją sprawdzić).
      if(!(mv&&!(mv[3]&8)&&(mv[2]&60||mv[1]===1&&mv[2]===2))||note.h===510)hidden.add(note.ids[i])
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
// twin(onMessages, world): kopia stołu w miejscu bieżącej decyzji (engine.js twin) albo null. world: świat planu (plan-world.js) albo null.
// arrange(world): zamienia w świat planu ten stół; tylko dla kopii odtworzonych z historii.
// apart: ten stół w zapasowym rdzeniu (engine.js duelSteps).
function openTable({sides,seed,turns,swap,placed,apart=false},onMessages){
  const [first,second]=swap?[sides[1],sides[0]]:sides,expose={},until={turns}
  const relay=listen=>(messages,snapshot)=>listen?.(swap?mirror(messages):messages,p=>snapshot(swap?1-p:p))
  const wrap=duel=>({
    next(response){
      const n=duel.next(swap&&response?mirror(response):response)
      return n.done?null:swap?flipView(n.value):n.value
    },
    close(){duel.return()}
  })
  const duel=duelSteps(first,[],{startingDrawCount:5,...until,opponentDeck:second.main,opponentExtra:second.extra,
    ...(placed?.length?{placed:placed.map(c=>({...c,player:swap?1-c.player:c.player,...(c.owner==null?{}:{owner:swap?1-c.owner:c.owner})}))}:{}),
    seed:[BigInt(seed)+1n,3n,13n,91n],onMessages:relay(onMessages),expose,apart})
  const seat=world=>world&&swap?{...world,viewer:1-world.viewer,knows:(p,...at)=>world.knows(1-p,...at)}:world
  return {...wrap(duel),arrange(world){worldInto(expose,seat(world))},
    twin(listen,world=null){const copy=twin(expose,{...until,onMessages:relay(listen)},seat(world));return copy&&wrap(copy)}}
}

// Odpowiedź za rywala w symulacji: AI nie zna jego ręki ani zakrytych kart, więc zakłada pas, zgodę na własny efekt rywala
// i pierwszą legalną opcję przy wyborze obowiązkowym. Swobodna decyzja rywala kończy symulację.
function autoRival(m){
  const skip=pass(m)
  if(skip)return skip
  if(m.type===M.SELECT_IDLECMD||m.type===M.SELECT_BATTLECMD)return null
  const legal=playerChoices(m,{main:[],extra:[]})
  if(m.type===M.SELECT_EFFECTYN)return legal.find(c=>c.response.yes)?.response
  if(m.type===M.SELECT_YESNO)return legal.find(c=>c.response.yes===(Number(m.description)===31))?.response
  return legal[0]?.response??defaults(m)
}
// Opcje łańcucha rywala, które AI widzi: aktywacje jego kart odkrytych na polu, z cmentarza i z odkrytych wygnanych.
// W kopii pojedynku ręka i zakryte karty rywala fizycznie istnieją, więc silnik je oferuje; tutaj odpadają.
export function openReplies(m){
  return (m.selects||[]).map((c,index)=>({c,index,id:[c.code,c.location,c.sequence,String(c.description??'')].join('/')})).filter(x=>x.c.controller===1&&!concealed(x.c))
}
// Symulowany rywal z jawnymi interakcjami. Zna tylko to, co widzi AI, a legalność i skutek rozstrzyga silnik: wybiera wyłącznie
// z opcji, które silnik oferuje. plan: {k, id} = użyj jawnej opcji id w odpowiedzi na k-tą aktywację AI w tej symulacji; bez planu pasuje.
// st: {k, mine (ostatnie ogniwo należy do AI), used, busy (rozpatruje własną odpowiedź), offers (okno → jawne opcje)}.
// Efekt opcjonalny karty ukrytej dostaje odmowę (AI nie wie, że taka karta istnieje); obowiązkowy wybór bierze pierwszą legalną opcję.
function openRival(m,st,plan,aim){
  if(m.type===M.SELECT_CHAIN){
    const open=openReplies(m)
    if(st.mine&&open.length&&!st.offers.has(st.k))st.offers.set(st.k,open.map(x=>({id:x.id,code:x.c.code})))
    if(plan&&!st.used&&st.mine&&st.k===plan.k){
      const hit=open.find(x=>x.id===plan.id)
      if(hit){st.used=st.busy=true;return {type:R.SELECT_CHAIN,index:hit.index}}
    }
    return m.forced?{type:R.SELECT_CHAIN,index:open[0]?.index??0}:{type:R.SELECT_CHAIN,index:null}
  }
  if(m.type===M.SELECT_IDLECMD||m.type===M.SELECT_BATTLECMD)return null
  const legal=playerChoices(m,{main:[],extra:[]})
  if(m.type===M.SELECT_EFFECTYN)return legal.find(c=>c.response.yes===!concealed(m))?.response
  if(m.type===M.SELECT_YESNO)return legal.find(c=>c.response.yes===(Number(m.description)===31))?.response
  if(st.busy&&(m.type===M.SELECT_CARD||m.type===M.SELECT_UNSELECT_CARD||m.type===M.SELECT_TRIBUTE||m.type===M.SELECT_SUM)){
    const hit=aim(m,legal)
    if(hit)return hit.response
  }
  return legal[0]?.response??defaults(m)
}
function lpFeed(lp,m){
  if(m.type===M.DAMAGE||m.type===M.PAY_LPCOST)lp[m.player]=Math.max(0,lp[m.player]-m.amount)
  else if(m.type===M.RECOVER)lp[m.player]+=m.amount
  else if(m.type===M.LPUPDATE&&Number.isFinite(m.lp))lp[m.player]=m.lp
}
const IDLE_TYPE=String(M.SELECT_IDLECMD),SIM_CHECKS=4,SEARCH_DEPTH=40,SEARCHES=2
// Odpowiedź na aktywację rywala z modelem jego linii (scout.js lineThreat). Do wartości z tekstu dochodzi share × próg negacji strategii:
// karta zrywająca wszystkie pasujące linie przekracza próg nawet przy tekście wartym 1, karta spoza linii zostaje przy wartości z tekstu.
// SAVE_MARGIN: o ile share późniejszej karty tych linii musi przewyższać bieżącą, żeby jedyna pasująca odpowiedź na nią poczekała;
// SAVE_TEXT: od tej wartości tekstu (starter, Extra Deck, usuwanie karty AI) AI nie czeka, bo sam efekt jest wart zatrzymania.
const SAVE_MARGIN=0.3,SAVE_TEXT=3
// Koszt w tekście efektu (część przed „;”): efekty odsłaniające rękę i deklaracje nazwy AI aktywuje z własnej inicjatywy tylko bez niego.
const SCOUT_COST=/\b(?:discard|pay|send|banish|tribute|detach|destroy|shuffle|return)\b/i
// Najgorszy przypadek: ile okien (aktywacji AI) i jawnych opcji w oknie sprawdza, ile innych sekwencji porównuje i od jakiej różnicy oceny zmienia decyzję.
const WARY_WINDOWS=3,WARY_OFFERS=2,WARY_BAITS=2,WARY_LINES=2,WARY_EDGE=0.1
// Budowanie pola: limit decyzji na turę, ile linii biblioteki AI porównuje w kopiach pojedynku na rundę, ile rund linii i przeszukiwań na turę,
// głębokość rozgrywki przeszukiwania i różnica oceny, przy której linia gracza ma pierwszeństwo przed lepiej ocenioną linią solvera.
// Premia dotyczy tylko porównania zagranych wariantów. Nigdy nie służy do zaliczenia zysku GAIN.
const BUILD_DECISIONS=400,LINE_SIMS=6,LINE_ROUNDS=8,LINE_COMPILES=16,BUILD_SEARCHES=6,BUILD_DEPTH=160,OWN_EDGE=1.5,GAIN=0.1
const playerLine=l=>isOwn(l)&&['manual','import','text'].includes(l.source.kind)
// Plan tury na całej ręce: jaka część limitu myślenia tury idzie na plan, jaka część tego czasu najwyżej na linie biblioteki i na cały łańcuch linii i przeszukiwań (ziarno),
// ile rozgrywek ma przeszukiwanie (krotność budżetu poziomu), jego głębokość,
// przy ilu własnych kartach na polu tura po pierwszej też zaczyna się od planu i ile kosztuje w ocenie jedna decyzja planu.
const PLAN_SHARE=0.7,PLAN_LINES=0.45,PLAN_CHAIN=1,PLAN_RUNS=2,PLAN_DEPTH=240,PLAN_FIELD=1,PLAN_STEP=0.002
// Krotność budżetu rozgrywek tam, gdzie linia z biblioteki nie prowadzi: tura bez kandydata z biblioteki i przeliczenie planu po odpowiedzi rywala.
// Głębokość i terminy bez zmian: w grze z zegarem przeszukiwanie dalej ucina termin.
const BOOST_RUNS=2
// Ile razy w turze AI przelicza plan po zdarzeniu losowym (w świecie planu wypadło co innego niż przy stole).
const REDRAWS=3
// Plan ze świata planu bywa dobry tylko dzięki jego układowi talii. Sekwencja z losem jest dlatego rozgrywana jeszcze w OTHER_WORLDS innych światach,
// a w porównaniach liczy się średnia z nich; wygraną we wszystkich sprawdza dalej, do SURE_WORLDS światów. SURE_WIN: ocena,
// od której pole daje wygraną w tej turze; wygrana tylko w części światów waży w średniej LUCKY_WIN (nieco więcej niż najlepsze pola). STEADY_LINES: ile najlepszych sekwencji AI najwyżej tak sprawdza.
const OTHER_WORLDS=3,SURE_WORLDS=6,SURE_WIN=900,LUCKY_WIN=40,STEADY_LINES=3
// End Phase własnej tury: ile czasu myślenia tury zostaje na nią po budowaniu pola, ile innych opcji jednej decyzji trafia do przeglądu,
// ile decyzji ma najwyżej jedna rozgrywka do końca tury, ile końcówek linii z biblioteki AI sprawdza i ile wariantów czeka w kolejce.
const END_PHASE=0x200,END_MS=400,END_WIDTH=8,END_DECISIONS=96,END_TAILS=3,END_QUEUE=512
// Strumienie generatora (trials.js) dla światów planu; 0 i 1 to tasowanie talii i eksploracja.
const WORLDS=1000,WORLD_STEP=1<<20
// Po tylu awariach silnika w kopii gra wraca na stałe do odtwarzania historii.
const BROKEN_COPIES=3
// Plan tury bez linii wiodącej (samo przeszukiwanie) w spisie linii.
const NO_LINE={key:null,opening:[],picks:[]}

// Decyzje jednej strony. Mózg widzi siebie zawsze jako stronę 0 i zna tylko to, co ta strona widzi przy stole.
// baseline: polityka z wersji 3edfd53 (linie od pierwszego kroku, zachłanna polityka zapasowa, reakcje z samego tekstu), do porównań.
// strategy: wagi i progi (sim-ai.js), level: budżet przeszukiwania, fork(listener, nr): kopia pojedynku w bieżącym stanie, w świecie planu (nr > 0: inny świat, do sprawdzenia planu; fair: plan po losowym wyniku jest przeliczany).
// wary: kandydackie sekwencje własnej tury oceniane jako najgorszy przypadek wobec jawnych interakcji rywala (bez tego rywal w symulacjach pasuje).
// previous: budowanie pola jak w wersji 4510f1c (pierwsza linia po ocenie z biblioteki, do 3 dogrywanych linii bez sprawdzenia, jedno przeszukiwanie
// 8 rozgrywek na 40 decyzji, limit czasu tury liczony zegarem od początku tury), do porównań.
// now: zegar w ms (domyślnie systemowy); testy wstrzykują własny, żeby symulować przerwy między decyzjami.
// whole: tura budowania pola zaczyna się od planu na całej ręce (draft); notify({kind:'plan',ms,again}): sygnał tuż przed planowaniem.
// untimed: przeszukiwania kończy tylko limit rozgrywek i decyzji, a zegar stoi (powtarzalne testy niezależne od zegara ściennego);
// wstrzyknięty now zostaje wtedy zegarem czasu myślenia (testy przerw między krokami na zegarze wirtualnym).
// reuse: skompilowane linie biblioteki wspólne dla kolejnych gier z tą samą talią (kompilacja zależy tylko od talii i linii).
const compiledLines=new WeakMap()
const compiledFor=deck=>compiledLines.get(deck)??compiledLines.set(deck,new WeakMap()).get(deck)
export function createBrain({deck,library,unknown=()=>null,baseline=false,strategy='midrange',level='normal',fork=null,wary=false,previous=false,now=Date.now,whole=false,notify=null,untimed=false,endPhase=true,reuse=false,learned=null,learn=1,explore=null,shield=false,scan=true,scout=null,fair=false}){
  if(untimed&&now===Date.now)now=()=>0
  // shield (createTraining guard; inna nazwa, bo guard to funkcja wary niżej): model ryzyka OTK z informacji jawnych (sim-ai.js threat) w ocenie pola własnej tury, a potwory przywoływane w turze bez własnej
  // Battle Phase (tura 1, Main Phase 2) stają w obronie. Pozycja jest zmieniana na styku z silnikiem (przy stole i w kopiach pojedynku),
  // więc plany i ich klucze się nie zmieniają, a kopie liczą to samo pole, które powstanie przy stole.
  if(shield&&fork){
    const raw=fork
    fork=(...a)=>{
      const f=raw(...a)
      let last=f.value
      return {value:f.value,next(r){last=f.next(last?.msg?defend(last.msg,r):r);return last},close:f.close}
    }
  }
  // learned: wiedza z raportu talii (learn.js knowledge), tylko gdy raport dotyczy tej talii; role: rola AI w tej grze (pierwszy / drugi).
  // learn 1: dodatek do oceny pola i linii (etap 3); learn 2: wybór linii w pierwszej własnej turze z tabeli (rola, cechy ręki, linia).
  const know=learned&&learn===1?knowledge(learned):null,table=learned&&learn===2?choiceKnowledge(learned):null
  // explore ({p, n, seed, stream}, tylko self-play): z prawdopodobieństwem p wybór linii w pierwszej własnej turze losowo spośród n najlepszych
  // kandydatów; los z ziarna gry, więc ta sama gra daje ten sam wybór.
  const rng=explore?.p>0?generator(explore.seed,explore.stream??0):null
  const starters=table?startersOf(library):null
  let role=null,chosen=null
  const links=[],lines=[],tried=new Set(),plans=new Map(),replies=[],used=new Map(),lp=[8000,8000],thoughts=[]
  const careful=wary&&!baseline&&!!fork
  let drafted=false,replan=false
  // drawn: plan zaliczył zdarzenie losowe (dobranie, moneta, kość, odkryty wierzch talii), którego wynik w świecie planu był inny; redraws: ile razy w tej turze.
  let drawn=false,lucky=false,redraws=0
  const fate=luckWatch(deck.main.length)
  // lineless: pierwszy plan tury nie dostał żadnego kandydata z biblioteki; countered: replan wywołało ogniwo rywala (nie rozjazd planu).
  let lineless=false,countered=false
  let bait=null
  // ending: sekwencja decyzji End Phase tej tury (z przeglądu wariantów albo z linii biblioteki); endTried: przegląd już był.
  let ending=null,endTried=false
  const w=STRATEGIES[strategy]??STRATEGIES.midrange,think=LEVELS[level]??LEVELS.normal,turnMs=baseline?AI_MS:AI_MS+think.ms
  const old=baseline||previous||!fork,cap=old?AI_DECISIONS:BUILD_DECISIONS
  // Budowanie pola zostawia część limitu myślenia tury na End Phase.
  const personal=old?[]:library.filter(l=>playerLine(l)&&l.picks?.length&&Array.isArray(l.opening))
  const finishes=old?[]:library.filter(l=>l?.picks?.length&&Array.isArray(l.opening)&&finishHint(l))
  // Starszy import może zawierać komplet decyzji bez oznaczenia wygranej.
  const unmarked=personal.filter(l=>!l.battle&&!l.rival&&!finishHint(l)&&l.win==null)
  const checkedFinishes=new Set()
  // Zostaw czas na szukanie innego wejścia po kontrze, także przy długiej pierwszej symulacji.
  const reserve=personal.length?Math.min(1400,Math.round(think.ms*0.4)+300):0
  const limit=old?turnMs:turnMs-END_MS
  let buildMs=limit-reserve
  // Liczniki do pomiaru (npm run test:duel): przeszukiwania, ile razy dały coś lepszego niż zachłanny przebieg, sprawdzenia reakcji w silniku.
  // wary*: ile razy sprawdzono najgorszy przypadek, ile kopii pojedynku to kosztowało, ile razy zmieniło to decyzję (wabienie, inna linia), czas.
  const stats={turns:0,ms:0,searches:0,better:0,runs:0,searchMs:0,played:0,checks:0,useless:0,held:0,lethal:0,defended:0,
    // saved: odpowiedzi wstrzymane, bo model linii rywala widzi później cenniejszy cel (osobno od held: wstrzymanych progiem).
    saved:0,waryChecks:0,warySims:0,waryBaits:0,warySwitches:0,waryMs:0,slowest:0,lineSims:0,lineMs:0,endChecks:0,endRuns:0,endGains:0,endMs:0,
    learnedRates:0,learnedRounds:0,learnedSwitches:0,guardRates:0,guardDefense:0,scanFlips:0,scanActs:0,scanDeclares:0,scanSights:0,scanTurns:0,
    // boosted: przeszukiwania z podwójnym budżetem rozgrywek (runsFor).
    boosted:0,
    // gambles: sekwencje z losem ocenione średnią z innych światów (steady); steadied: ile razy zmieniło to wybór.
    gambles:0,steadied:0}
  let spent=0,began=now(),lineRounds=0,linesOpen=true
  // Limit czasu tury dotyczy czasu myślenia AI (suma czasu jego decyzji w tej turze), a nie zegara: między decyzjami interfejs odtwarza
  // animacje i czeka na odpowiedzi gracza, co nie może skracać tury AI.
  const elapsed=()=>previous?now()-clock:spent+now()-began
  let turn=0,own=false,phase=null,current=null,reason=null,summoned=null,answered=0,linkSerial=0,extra=0,made=0
  let acts=0,swings=0,clock=0,aim=null,strike=null,focus=null
  let searches=0,planned=false,checks=0,theirActs=0,lastKey=null
  // Ślad decyzji własnych tur do pomiarów (ręka AI, wybrane linie, przeszukiwania, powód końca tury). Zawiera ukryte karty AI: tylko testy i pomiary.
  const trace=[],mark=(ev,x)=>{if(trace.length<4000)trace.push({turn,ev,...x})}
  // Najlepsza ocena linii biblioteki pasującej do ręki AI na początku jego tury (tura → 10 × interakcje + wieże, -1 bez linii).
  const potential=new Map()
  let dealt=-1
  // Jawne karty rywala z całej gry: aktywowane i przywołane (kod → ile razy).
  const shown=new Map(),show=code=>{if(code)shown.set(code,(shown.get(code)||0)+1)}
  // scan: AI aktywuje własne efekty odsłaniające rękę rywala i korzysta z ręki, którą silnik oznaczył jako jawną (isPublic) albo pokazał
  // AI jednorazowo (CONFIRM_CARDS, do przetasowania ręki). scout: wiedza o ARCHETYPIE talii rywala (scout.js: linie biblioteki
  // i choke pointy z analizy), nigdy o kartach tej gry. Poza tym zasada ukrytej informacji bez zmian.
  const insight=scan&&!baseline&&!previous
  const peeked=handPeek(M),scans=[],actedNow=new Set()
  // scouted: model linii rywala wycenia też jego aktywacje w jego turze (stake, counterNew), wyłącznie z kart jawnych.
  // seenNow: karty, które rywal pokazał w tej turze (aktywowane i przywołane).
  const scouted=!!scout&&!baseline&&!previous,seenNow=[]
  let sighted=false,sightTurn=0,flipping=0,flipTried=0
  // Karty ręki rywala znane AI: jawne według silnika albo pokazane AI i nieprzetasowane. Reszta ręki zostaje nieznana.
  const openHand=v=>insight?v.query(1,2).map((c,i)=>c?(c.isPublic?c.code:peeked.at(i)):0).filter(Boolean):[]
  // Nazwa do zadeklarowania; ok(kod): czy efekt ją dopuszcza. Tura rywala: karta, której blokada najbardziej psuje jego najlepszą linię
  // z jawnej ręki (bez biblioteki: starter z jawnej ręki według tekstu; bez wglądu w rękę: z samej biblioteki archetypu).
  // Własna tura: jawna karta rywala, która może odpowiedzieć na plan AI (handtrap z jawnej ręki, szybki efekt odkrytej karty).
  // Silnik przyjmuje nazwę główną karty: wersja z aliasem (inna grafika, karta liczona pod inną nazwą) jest blokowana przez nazwę główną.
  const mainName=id=>card(id)?.alias||id
  function nameChoice(value,ok){
    const hand=openHand(value)
    if(own){
      const field=[...value.query(1,4),...value.query(1,8),...value.query(1,32)].filter(c=>c&&!(c.position&10)).concat(value.query(1,16).filter(Boolean))
      return replyPick([...hand.map(code=>({code,hand:true})),...field.map(c=>({code:c.code}))],ok,card,mainName)
    }
    // Odkryte karty rywala na polu wskazują, którą linią już idzie; cmentarz jest jawny. Karty z tej gry wchodzą tu wyłącznie jako jawne.
    const up=location=>value.query(1,location).filter(c=>c&&!(c.position&10)).map(c=>c.code)
    const field=[...up(4),...up(8)],grave=value.query(1,16).filter(Boolean).map(c=>c.code)
    if(!hand.length&&!field.length)return blindPick(scout,ok,mainName)
    return blockPick(scout,hand,ok,mainName,{field,grave,spent:actedNow})??starterPick(hand,ok,card,mainName)
  }
  // Opcje strony; przy deklaracji nazwy jedna: wybór według jawnej ręki i wiedzy o archetypie (nameChoice), a gdy nic z niego nie wynika,
  // karta najczęściej widziana u rywala (pole odkryte, cmentarz, wygnane odkryte, historia aktywacji).
  // Krok bieżącej linii planu: tylko on dopuszcza opcję zapasową strefy (searchChoices), AI sama na nią nie przechodzi.
  const planStep=m=>{const s=current?.plan?.slice(current.offset).find(s=>!s.pass);return s?c=>key(m,c)===s.id:undefined}
  function options(m,value){
    if(m.type!==M.ANNOUNCE_CARD)return searchChoices(choices(m,deck),planStep(m))
    if(insight){
      const pick=nameChoice(value,id=>!!declareStep(m,id)),step=pick&&declareStep(m,pick.code)
      if(step)return [step]
    }
    const counts=new Map(shown)
    // Ręka rywala liczy się tylko wtedy, gdy silnik zgłasza jej karty jako jawne (isPublic), zakryta karta na polu tak samo.
    for(const location of [2,4,8,16,32])for(const c of value.query(1,location))if(c&&(location===16||(location===2?c.isPublic:!(c.position&10)||c.isPublic)))counts.set(c.code,(counts.get(c.code)||0)+2)
    const step=declareGuess(m,deck,counts)
    return step?[step]:choices(m,deck)
  }
  function feed(messages){
    for(const m of messages){
      if(m.type===M.NEW_TURN){
        turn++
        own=m.player===0
        if(own)stats.turns++
        if(own&&stats.turns===1)role=turn===1?'first':'second'
        spent=0;lineRounds=0;linesOpen=true
        drafted=replan=lineless=countered=drawn=false
        redraws=0
        checkedFinishes.clear()
        buildMs=limit-reserve
        ending=null;endTried=false
        // Nowa tura: linia z poprzedniej tury jest zamknięta, a limity i próby linii liczą się od zera.
        if(current)leave('turn-end')
        if(turn>1||!baseline){tried.clear();extra=made=acts=swings=0;used.clear()}
        aim=strike=focus=bait=null
        flipping=0
        actedNow.clear()
        seenNow.length=0
        searches=checks=theirActs=0
        planned=false
        clock=now()
      }
      lpFeed(lp,m)
      if(insight)peeked.feed(m)
      if(m.type===M.ATTACK)strike=m.card.controller===1?{card:m.card,target:m.target}:null
      if(m.type===M.BATTLE||m.type===M.ATTACK_DISABLED||m.type===M.DAMAGE_STEP_START)strike=null
      if(m.type===M.NEW_PHASE){phase=m.phase;summoned=null}
      if(m.type===M.CHAINING){
        // again: rywal aktywował już tę nazwę wcześniej w tej turze.
        links.push({id:++linkSerial,player:m.triggering_controller,code:m.code,location:m.triggering_location,description:m.description,size:m.chain_size,again:m.triggering_controller===1&&actedNow.has(mainName(m.code))})
        // Odpowiedź rywala w Main Phase tury AI: plan tury zostanie przeliczony przy najbliższej swobodnej decyzji.
        if(m.triggering_controller===1){theirActs++;show(m.code);seenNow.push(m.code);actedNow.add(mainName(m.code));if(own&&phase===4&&(drafted||personal.length&&current))replan=countered=true}
        // Wpis o wabieniu pojawia się dopiero, gdy karta-przynęta jest aktywowana, czyli jawna.
        else if(bait){
          if(bait.code===m.code)thoughts.push(bait.label)
          bait=null
        }
      }
      if(m.type===M.CHAIN_END){links.length=0;focus=null;flipping=0}
      // Los w turze AI: plan zna tylko układ ze swojego świata, więc po prawdziwym wyniku tura jest przeliczana przy najbliższej swobodnej decyzji.
      // Tylko w Main Phase 1: w Main Phase 2 AI nie układa planu, gra z reguł na bieżącym polu, więc nie ma czego przeliczać.
      if(fate.feed(m)&&fair&&own&&phase===4&&drafted&&(drawn||redraws<REDRAWS)){
        if(!drawn)redraws++
        replan=drawn=true
      }
      if((m.type===M.SUMMONING||m.type===M.SPSUMMONING||m.type===M.FLIPSUMMONING)&&m.controller===1){summoned={code:m.code};show(m.code);seenNow.push(m.code)}
    }
  }
  function plan(line){
    if(!plans.has(line)){
      const shared=reuse?compiledFor(deck):null
      let p=shared?.get(line)
      if(p===undefined){
        p=null
        try{p=compile(deck,line,reuse)}catch{}
        shared?.set(line,p)
      }
      plans.set(line,p)
    }
    return plans.get(line)
  }
  function leave(why){
    if(current.search){
      // Po przerwanym planie z przeszukiwania wolno szukać jeszcze raz, o ile zostały próby.
      // Nowe AI po zagranym planie gra dalej (znów linie, potem przeszukiwanie), dopóki coś poprawia ocenę; wersje odniesienia kończą po planie.
      planned=old&&(why==='complete'||searches>=SEARCHES)
      linesOpen=true
      mark('leave',{why,search:true,executed:current.executed,total:current.plan.length})
      current=null
      return
    }
    mark('leave',{why,key:current.line.key,executed:current.executed,skipped:current.skipped,total:current.plan.length})
    if(current.sated&&why==='complete'&&!current.skipped)planned=true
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
      current={line,plan:p,offset:at,executed:0,skipped:0,drift:0,end:null,turn}
      mark('line',{key:line.key,score:line.score??0,own:isOwn(line),at,total:p.length,fit:true})
      lines.push(current)
      reason=null
      return true
    }
    if(first)reason='no-line'
    return true
  }
  // Elastyczny wybór linii na niepustym polu: linia nie musi pasować do ręki ani zaczynać się od pierwszego kroku.
  // Wystarczy, że któraś jej czynność jest teraz legalna (także z kartą w innej strefie niż przy nagraniu); wcześniejsze kroki są pomijane.
  function adoptAny(m,value,legal){
    const hand=value.hand(0),b=value.snapshot(),near=new Set([...hand,...b.monsters,...b.spells,...b.grave])
    const keys=legal.map(c=>key(m,c))
    const pool=library.filter(l=>l?.picks?.length&&Array.isArray(l.opening)&&!tried.has(l))
      .map(l=>({l,fit:fits(hand,l.opening),share:l.opening.filter(id=>near.has(id)).length/Math.max(1,l.opening.length)}))
      .filter(x=>x.fit||x.share>0)
      .sort((a,b)=>Number(b.fit)-Number(a.fit)||(b.l.score??0)-(a.l.score??0)||b.share-a.share||Number(isOwn(b.l))-Number(isOwn(a.l))).slice(0,12)
    // Przy jawnych interakcjach rywala kilka pasujących linii idzie do porównania najgorszego przypadku; inaczej pierwsza pasująca, jak dotąd.
    const watch=careful&&exposed(value),hits=[]
    for(const {l} of pool){
      if(elapsed()>turnMs)break
      const p=plan(l)
      if(!p)continue
      const hit=matchPlan(p,0,keys,{idle:true,idleType:IDLE_TYPE})
      if(!hit)continue
      hits.push({l,p,at:hit.at})
      if(!watch||hits.length>WARY_LINES)break
    }
    if(!hits.length)return false
    const safe=watch?guard(value,hits.map(h=>({steps:h.p,from:h.at,h}))):null
    const {l,at}=safe?.h??hits[0],p=safe?.bait?safe.steps:safe?.h.p??hits[0].p
    tried.add(l)
    current={line:l,plan:p,offset:safe?.bait?0:at,executed:0,skipped:at,drift:0,end:null,turn}
    mark('line',{key:l.key,score:l.score??0,own:isOwn(l),at,total:p.length,fit:fits(hand,l.opening),guarded:!!safe&&safe.h!==hits[0]})
    lines.push(current)
    reason=null
    return true
  }
  // Wybór linii po wartości pola. Kandydaci: linie biblioteki, których któraś czynność jest teraz legalna (pasujące do ręki najpierw, po ocenie
  // z biblioteki, najwyżej dwie na to samo otwarcie, osobno dla własnych combo i linii solvera). Każdą AI rozgrywa w kopii pojedynku i bierze tę,
  // która daje najlepszą ocenę z preferencją dla ręcznych i importowanych linii. Linia jest grana do miejsca, w którym ocena była najwyższa, a linia, która
  // nie poprawia bieżącego stanu, odpada na tę turę. Tak samo dobierane są kolejne linie dla pozostałych kart.
  const candidates=(hand,near)=>library.filter(l=>l?.picks?.length&&Array.isArray(l.opening)&&!tried.has(l))
    .map(l=>({l,fit:fits(hand,l.opening),share:l.opening.filter(id=>near.has(id)).length/Math.max(1,l.opening.length)}))
    .filter(x=>x.fit||x.share>0)
    .sort((a,b)=>Number(!!b.l.win)-Number(!!a.l.win)||Number(b.fit)-Number(a.fit)||Number(playerLine(b.l))-Number(playerLine(a.l))||(b.l.score??0)-(a.l.score??0)||b.share-a.share||Number(isOwn(b.l))-Number(isOwn(a.l)))
  function bestLine(m,value,legal){
    const start=now(),hand=value.hand(0),b=value.snapshot(),near=new Set([...hand,...b.monsters,...b.spells,...b.grave])
    const keys=legal.map(c=>key(m,c)),base=rate(stateOf(value))
    const pool=candidates(hand,near)
    const hits=[],per=new Map()
    let owned=0,compiled=0
    for(const {l,fit} of pool){
      if(hits.length>=LINE_SIMS+Math.min(owned,3)||elapsed()>buildMs-600)break
      const mine=isOwn(l),sig=l.opening.slice().sort((x,y)=>x-y).join(',')+(mine?'o':'')
      if((per.get(sig)||0)>=2)continue
      if(!plans.has(l)&&++compiled>LINE_COMPILES)break
      const p=plan(l)
      if(!p)continue
      const hit=matchPlan(p,0,keys,{idle:true,idleType:IDLE_TYPE})
      if(!hit)continue
      per.set(sig,(per.get(sig)||0)+1)
      if(playerLine(l))owned++
      stats.lineSims++
      const sim=foresee(p,hit.at,null)
      if(sim?.won&&steady(sim.won,0,true).sure){
        current=winningPlan(sim.won,l,[l])
        lines.push(current)
        reason=null
        return true
      }
      if(!sim||sim.peak<base+GAIN||sim.peakAt<=hit.at){tried.add(l);continue}
      hits.push({l,p:p.slice(0,sim.peakAt),at:hit.at,value:sim.peak,fit,whole:p.length})
    }
    stats.lineMs+=now()-start
    if(!hits.length)return false
    learnedOrder(hits,h=>h.value+lineWorth(h.l),h=>h.value)
    let first=hits.find(h=>playerLine(h.l)&&h.value>=hits[0].value-OWN_EDGE)??hits[0],order=[first,...hits.filter(h=>h!==first)]
    if(fair){
      const top=settle(order.map(h=>({steps:h.p.slice(h.at),total:h.value,own:playerLine(h.l),h})))
      if(top.total<base+GAIN){for(const h of hits)tried.add(h.l);return false}
      if(top.cut||top.h!==first){
        first=top.cut?{...top.h,p:top.steps,at:0,value:top.total}:top.h
        order=[first,...order.filter(h=>h!==top.h)]
      }
    }
    // Jawne interakcje rywala: najlepsze linie porównane dodatkowo najgorszym przypadkiem.
    const safe=careful&&exposed(value)?guard(value,order.slice(0,WARY_LINES+1).map(h=>({steps:h.p,from:h.at,h}))):null
    const h=safe?.h??first,p=safe?.bait?safe.steps:h.p
    tried.add(h.l)
    current={line:h.l,plan:p,offset:safe?.bait?0:h.at,executed:0,skipped:h.at,drift:0,end:null,turn}
    mark('line',{key:h.l.key,score:h.l.score??0,own:isOwn(h.l),at:h.at,total:p.length,whole:h.whole,fit:h.fit,base,value:h.value,cands:hits.length,guarded:!!safe&&safe.h!==first})
    lines.push(current)
    reason=null
    return true
  }
  // Kolejny krok budowania pola: najpierw linia z biblioteki, potem przeszukiwanie od bieżącego stanu. false: nic nie poprawia oceny.
  function grow(m,value,legal){
    if(linesOpen&&lineRounds<LINE_ROUNDS&&elapsed()<buildMs-600){
      lineRounds++
      if(bestLine(m,value,legal))return true
      linesOpen=false
    }
    if(searches<BUILD_SEARCHES&&elapsed()<buildMs-400){
      const steps=search(value)
      if(steps?.length){current={search:true,plan:steps,offset:0,executed:0,skipped:0,drift:0,turn};return true}
    }
    return false
  }
  // Potwory na polu ze statystykami. U rywala zakryte potwory zostają bez kodu i statystyk: AI ich nie zna.
  function monsters(query,p){
    return query(p,4,0x303).map((c,sequence)=>c&&{sequence,position:c.position,...(p===1&&c.position&10?{}:{code:c.code,attack:c.attack,defense:c.defense})}).filter(Boolean)
  }
  // Stan pojedynku od strony AI: własne pole w całości, u rywala tylko to, co odkryte, oraz liczby kart.
  function features(v,points=lp){
    const mine=monsters(v.query,0),theirs=monsters(v.query,1),back=v.query(1,8).filter(Boolean)
    return {mine:mine.map(({position,attack,defense})=>({position,attack,defense})),theirs,lp:points.slice(),
      hand:[v.hand(0).length,v.query(1,2).filter(Boolean).length],
      theirOpen:[...theirs.filter(t=>t.code).map(t=>t.code),...back.filter(c=>!(c.position&10)).map(c=>c.code)],
      theirGrave:v.query(1,16).filter(Boolean).map(c=>c.code),theirBack:back.filter(c=>c.position&10).length,battle:turn>1&&phase===4}
  }
  // Obrona w turze bez własnej Battle Phase: potwór przywoływany odkryty staje w obronie, gdy silnik na to pozwala.
  function defend(q,r){
    if(q.type!==M.SELECT_POSITION||q.player!==0||!own||!(turn===1||phase===0x100)||!(q.positions&4)||r?.position!==1)return r
    return {...r,position:4}
  }
  const rated=new Map()
  // learned: w pierwszej własnej turze do oceny dochodzi nauczony związek zgrubnego pola z wygraną i z przegraną w następnej turze
  // rywala (z własnego pola, które AI zna w całości; nic o ukrytych kartach rywala).
  function rate(raw){
    const learn=know&&own&&stats.turns===1&&role
    const safe=shield&&own
    const b=staged(raw)
    const k=(learn?'L':'')+(safe?'G':'')+(b!==raw?'S':'')+JSON.stringify(b)
    if(!rated.has(k)){
      if(rated.size>4000)rated.clear()
      if(learn)stats.learnedRates++
      if(safe)stats.guardRates++
      rated.set(k,duelValue({...b.duel,board:b},w).total+(learn?fieldBonus(know,role,boardRecord(b)):0)+(safe?otkThreat(b.duel,boardEffects(b,card).interactions.length).value:0))
    }
    return rated.get(k)
  }
  // Pułapka aktywowana z ręki pod warunkiem pola (np. Infinite Impermanence: „If you control no cards”) jest interakcją w ręce tylko przy
  // pustym polu, a AI i tak ustawia ją zakrytą przed końcem Main Phase 1 (policyNew). Dlatego w swojej turze do Main Phase 1 włącznie ocena
  // liczy ją już jako ustawioną (stan po końcowym Set, w granicach wolnych stref S/T; strefa pola się nie liczy). Tak samo dla każdego
  // porównywanego pola i dla stanu wyjściowego, więc pasowanie nie zyskuje na tym, że karta w ręce „traci” interakcję po zagraniu linii.
  // Inne pułapki i quick-play zostają w ręce: liczenie ich jako ustawionych przestawiało przeszukiwanie w taliach, które je wyszukują (pomiar W4).
  function staged(b){
    if(!own||phase>4||!b.hand?.length)return b
    const type=id=>card(id)?.type??0,early=id=>type(id)&4&&/activate this card from your hand/i.test(card(id)?.text||'')&&traits(id).board.worth>0
    let free=5-b.spells.filter(id=>!(type(id)&0x80000)).length
    const hand=[],set=[]
    for(const id of b.hand){
      if(free>0&&early(id)){set.push(id);free--}
      else hand.push(id)
    }
    if(!set.length)return b
    return {...b,hand,spells:[...b.spells,...set],facedown:[...b.facedown,...set],...(b.duel?{duel:{...b.duel,hand:[b.duel.hand[0]-set.length,b.duel.hand[1]]}}:{})}
  }
  // Nauczona wartość linii (learned): % wygranych gier z tą linią w raporcie, ściągnięty ku średniej talii w tej roli.
  const lineWorth=l=>know&&role?lineBonus(know,role,l.key):0
  function learnedOrder(list,score,raw){
    if(!know||!role||list.length<2)return list.sort((x,y)=>raw(y)-raw(x))
    stats.learnedRounds++
    const top=list.reduce((x,y)=>raw(y)>raw(x)?y:x)
    list.sort((x,y)=>score(y)-score(x))
    if(list[0]!==top)stats.learnedSwitches++
    return list
  }
  const stateOf=v=>({...v.snapshot(),duel:features(v)})
  // Budżet rozgrywek jednego przeszukiwania: BOOST_RUNS razy więcej, gdy linia z biblioteki nie prowadzi (boost), inaczej bez zmian.
  function runsFor(runs,boost){
    if(!boost||old)return runs
    stats.boosted++
    return runs*BOOST_RUNS
  }
  // Przeszukiwanie od bieżącego stanu metodą 1.3: każda rozgrywka to kopia pojedynku odtworzona od początku z zapisanych odpowiedzi,
  // dalej grana do końca Main Phase; wynik to najlepiej ocenione pole po drodze (ocena pojedynku, nie samego pola).
  // Zwraca plan (klucze znaczeń decyzji) albo null, gdy nic nie przebija bieżącego stanu.
  // wide ({seed, from, runs, depth, ms}): przeszukiwanie planu tury; zwraca wszystkie znalezione pola do wyboru w draft.
  // from: decyzje AI odtwarzane w każdej rozgrywce przed przeszukiwaniem (szukanie od końca łańcucha); seed: pierwsza rozgrywka.
  function search(value,wide=null){
    if(!wide)searches++
    stats.searches++
    // deepen porównuje termin z zegarem systemowym, więc termin liczony jest od niego, a nie od wstrzykniętego zegara.
    const start=now(),deadline=untimed?Infinity:Date.now()+Math.max(0,wide?wide.ms:Math.min(buildMs-200-elapsed(),think.ms))
    const keysOf=new WeakMap(),base=rate(stateOf(value)),quiet={k:0,mine:false,used:false,busy:false,offers:new Map()}
    const gambles=wide?.gambles??[]
    let runs=0,greedy=null,winning=null
    const runner=(d,o,visit,settings)=>{
      runs++
      const points=lp.slice()
      let alive=true,last=null
      const path=[]
      const f=fork(ms=>{
        settings?.onMessages?.(ms)
        for(const x of ms){
          lpFeed(points,x)
          if(alive&&x.type===M.WIN&&x.player===0&&path.length)winning=path
          if(x.type===M.NEW_TURN||x.type===M.WIN)alive=false
        }
      })
      try{
        let v=f.value
        for(let i=0;i<(wide?.from?.length??0)&&v&&!v.over&&alive;){
          const q=v.msg,r=q.player===1?simRival(q,quiet):wide.from[i++].response
          if(!r)break
          if(q.player===0)path.push({id:key(q,wide.from[i-1]),pass:q.type===M.SELECT_CHAIN&&r.index===null})
          v=f.next(r)
        }
        for(let n=0;n<(old?400:1600)&&v&&!v.over&&alive;n++){
          const q=v.msg
          let r
          if(q.player===1)r=simRival(q,quiet)
          else{
            if(q.type===M.SELECT_BATTLECMD)break
            const now=v
            r=visit(q,()=>last={...now.snapshot(),duel:features(now,points)},now.extra,now.layout)
            if(r){
              const c=choices(q,deck).find(c=>equal(c.response,r))
              if(c){
                const step={id:key(q,c),pass:q.type===M.SELECT_CHAIN&&r.index===null}
                keysOf.set(r,step)
                path.push(step)
              }
            }
          }
          if(!r)break
          v=f.next(r)
        }
      }finally{f.close()}
      // Wygrana tylko w tym świecie nie kończy przeszukiwania: idzie do porównania z innymi sekwencjami.
      if(winning&&!certain(winning,gambles))winning=null
      // Pierwsza rozgrywka jest zachłanna (ranking solvera do końca): to odpowiednik samej polityki zapasowej.
      if(runs===1)greedy=last
    }
    let found
    try{
      const until=()=>!!winning
      found=wide?deepen(deck,[],{runs:wide.runs,depth:wide.depth,run:runner,outcome:rate,deadline,until,...(wide.seed?.length?{seed:wide.seed}:{})})
        :deepen(deck,[],{runs:old?think.runs:runsFor(searches>1?Math.ceil(think.build/2):think.build,lineless),depth:old?SEARCH_DEPTH:BUILD_DEPTH,run:runner,outcome:rate,deadline,until})
    }catch{found={lines:[]}}
    stats.runs+=runs
    stats.searchMs+=now()-start
    if(winning)return wide?{winning,runs}:winning
    if(wide){
      const stepsOf=l=>{const steps=l.steps.map(s=>keysOf.get(s.response));return steps.some(s=>!s)?null:steps}
      return {base,runs,deepest:found.stats?.deepest??0,issues:found.issues??[],lines:found.lines.map(l=>({steps:stepsOf(l),value:rate(l.board)})).filter(l=>l.steps)}
    }
    let best=null
    for(const l of found.lines){
      const total=rate(l.board)-0.01*l.steps.length
      if(!best||total>best.total)best={total,l}
    }
    if(best&&greedy&&best.total>rate(greedy)+0.05)stats.better++
    mark('search',{base,best:best?.total??null,greedy:greedy?rate(greedy):null,runs,ms:now()-start,steps:best?.l.steps.length??0,boards:found.lines.length,deepest:found.stats?.deepest??0})
    if((!best||best.total<base+GAIN)&&!gambles.length)return null
    const stepsOf=l=>{const steps=l.steps.map(s=>keysOf.get(s.response));return steps.some(s=>!s)?null:steps}
    let steps=best&&stepsOf(best.l)
    if(fair){
      const list=found.lines.map(l=>({l,total:rate(l.board)-0.01*l.steps.length})).filter(x=>x.total>=base+GAIN).sort((x,y)=>y.total-x.total)
        .slice(0,STEADY_LINES).map(x=>({steps:stepsOf(x.l),total:x.total})).filter(x=>x.steps)
      const top=settle(list,gambles)
      steps=top?.total>=base+GAIN?top.steps:null
    }
    if(!steps)return null
    if(!careful||!exposed(value))return steps
    // Jawne interakcje rywala: najlepsza sekwencja, jej warianty kolejności i kolejne znalezione sekwencje porównane najgorszym przypadkiem.
    const others=found.lines.filter(l=>l!==best.l&&rate(l.board)-0.01*l.steps.length>=base+0.1)
      .sort((a,b)=>rate(b.board)-0.01*b.steps.length-(rate(a.board)-0.01*a.steps.length)).slice(0,WARY_LINES).map(stepsOf).filter(Boolean)
    return guard(value,[{steps},...others.map(steps=>({steps}))]).steps
  }
  // Rywal w rozgrywkach przeszukiwania i w próbach ziaren: pasuje (z przełącznikiem wary widzi tylko jawne karty).
  const simRival=(q,st)=>careful?openRival(q,st,null):autoRival(q)
  // Próba sekwencji w jednej kopii pojedynku z zapisem. AI gra kroki tak, jak zagra je przy stole (elastyczne dopasowanie, pas w nieprzewidzianym
  // oknie, polityka przy wyborze obowiązkowym poza sekwencją), a wynik to dokładne decyzje do miejsca najwyższej oceny pojedynku:
  // choices (ziarno przeszukiwania) i keys (plan). null, gdy sekwencja nie dochodzi do swobodnej decyzji.
  // world: numer świata (0: ten, w którym AI szuka planu). luck: po drodze wypadł los; before: ocena i decyzje do najlepszego pola przed nim.
  // W świecie sprawdzającym liczy się pole po ostatnim losie, bo wcześniejszego AI już nie odzyska.
  function rehearse(steps,world=0){
    const chance=fair?fate.copy():null
    let luck=false,before=null
    const st={k:0,mine:false,used:false,busy:false,offers:new Map()},points=lp.slice(),done=[]
    let alive=true,won=false,offset=0,drift=0,peak=null,peakAt=0,at=null
    const f=fork(ms=>{for(const x of ms){
      lpFeed(points,x)
      if(x.type===M.WIN&&alive&&x.player===0)won=true
      if(x.type===M.NEW_TURN||x.type===M.WIN)alive=false
      if(chance?.feed(x)&&alive){
        if(!luck){luck=true;before={peak,keys:done.slice(0,peakAt).map(({id,pass})=>({id,pass}))}}
        if(world)peak=null
      }
    }},world)
    try{
      let v=f.value
      for(let n=0;n<1600&&v&&!v.over&&alive;n++){
        const q=v.msg
        let r
        if(q.player===1)r=simRival(q,st)
        else{
          if(q.type===M.SELECT_BATTLECMD)break
          const all=choices(q,deck),idle=q.type===M.SELECT_IDLECMD
          if(idle){
            const total=rate({...v.snapshot(),duel:features(v,points)})
            if(peak==null||total>=peak){
              const b=v.snapshot(),hand=v.hand(0)
              peak=total;peakAt=done.length
              at={keys:all.map(x=>key(q,x)),hand,near:new Set([...hand,...b.monsters,...b.spells,...b.grave])}
            }
          }
          while(steps[offset]?.pass&&q.type!==M.SELECT_CHAIN)offset++
          const goal=steps[offset],legal=searchChoices(all,x=>!!goal&&key(q,x)===goal.id)
          let c=goal&&legal.find(x=>key(q,x)===goal.id)
          if(c){offset++;drift=0}
          else if(!idle&&pass(q))c=legal.find(x=>x.response.index===null)
          else{
            const hit=goal&&matchPlan(steps,offset,legal.map(x=>key(q,x)),{idle,idleType:IDLE_TYPE})
            if(hit){offset=hit.at+1;drift=0;c=legal[hit.index]}
            else if(idle||++drift>12)break
            else{const o=offPlan(q,legal,v);c=o&&legal.find(x=>equal(x.response,o))}
          }
          if(!c)break
          done.push({c,id:key(q,c),pass:q.type===M.SELECT_CHAIN&&c.response.index===null})
          r=c.response
        }
        if(!r)break
        v=f.next(r)
      }
      // Nie skracaj wygrywającej sekwencji do lepiej ocenionego pola sprzed zadania obrażeń.
      if(won)return {won:true,keys:done.map(({id,pass})=>({id,pass})),luck,before}
      if(peak==null)return null
      const kept=done.slice(0,peakAt)
      return {luck,before,peak,at,choices:kept.map(x=>x.c),keys:kept.map(({id,pass})=>({id,pass}))}
    }catch{return null}finally{f.close()}
  }
  // Sekwencja sprawdzona poza światem, w którym powstała. total: jej ocena w tamtym świecie; won: tam wygrywa. Bez losu po drodze wynik jest ten sam
  // wszędzie (jedna próba to pokazuje). Z losem ocena to średnia z innych światów, chyba że lepiej poprzestać na polu sprzed losu (cut).
  // sure: wygrana w każdym z nich. Gdy kończy się czas tury, zostaje ocena z tego, co już sprawdzono.
  function steady(steps,total,won=false){
    const cost=PLAN_STEP*steps.length,seen=[],wins=()=>seen.every(v=>v>=SURE_WIN)
    let before=null
    if(fair)for(let k=1;(k<=OTHER_WORLDS||k<=SURE_WORLDS&&wins())&&elapsed()<turnMs-200;k++){
      const r=rehearse(steps,k)
      if(!r)continue
      if(!r.luck)break
      before??=r.before
      seen.push(r.won?Infinity:r.peak)
    }
    if(!seen.length)return {steps,total,sure:won}
    if(wins())return {steps,total,sure:true}
    stats.gambles++
    mark('gamble',{total,won,seen:seen.map(v=>Math.min(v,SURE_WIN))})
    const mean=seen.reduce((sum,v)=>sum+Math.min(v,LUCKY_WIN),0)/seen.length-cost,stop=before?.peak==null?-Infinity:before.peak-PLAN_STEP*before.keys.length
    return stop>=mean?{steps:before.keys,total:stop,sure:false,luck:true,cut:true}:{steps,total:mean,sure:false,luck:true}
  }
  // Czy wygrana jest pewna. Niepewna trafia do gambles jako zwykła sekwencja z oceną ze średniej.
  function certain(steps,gambles,extra){
    const s=steady(steps,SURE_WIN,true)
    if(!s.sure)gambles.push({...extra,steps:s.steps,total:s.total})
    return s.sure
  }
  // Wybór po sprawdzeniu w innych światach. list: sekwencje {steps, total, own (linia gracza)} od tej, którą AI zagrałoby według swojego świata;
  // gambles: niepewne wygrane, już ze średnią. Pierwsza sekwencja bez losu zamyka listę: jej ocena jest prawdziwa, a dalsze miały niższą.
  function settle(list,gambles=[]){
    let top=null
    const offer=x=>{if(!top||x.total>top.total+(top.own&&!x.own?OWN_EDGE:0))top=x}
    for(const c of list.slice(0,STEADY_LINES)){
      const s=steady(c.steps,c.total)
      offer({...c,steps:s.steps,total:s.total,cut:!!s.cut})
      if(!s.luck)break
    }
    for(const g of gambles)offer(g)
    if(list.length&&top.steps!==list[0].steps)stats.steadied++
    return top
  }
  // Plan tury na całej ręce. Ziarno: łańcuch złożony w kopiach pojedynku tak, jak AI budowałoby pole przy stole (najlepsza linia dla ręki,
  // kolejne dla pozostałych kart, każda grana do miejsca najwyższej oceny, i przeszukiwania od końca), czyli „linia + dogrywanie”.
  // Potem przeszukiwanie metodą 1.3 od bieżącego stanu z najlepszym ziarnem jako pierwszą rozgrywką, więc wynik nie jest gorszy od ziarna.
  // Ziarno z linii gracza ma pierwszeństwo przy porównywalnej ocenie, także przy wyborze wyniku. rest: zapis przerwanego planu (przeliczenie
  // po odpowiedzi rywala); jego pozostałe kroki są jednym z ziaren. Zwraca zapis planu albo null, gdy nic nie przebija bieżącego stanu.
  // Pierwsza runda linii pierwszego planu pierwszej własnej tury: zapis kandydatów (dane self-play), wybór z tabeli (learned 2)
  // albo eksploracja. pool: n najlepszych kandydatów w kolejności AI, pierwszy to wybór AI. Zwraca wybranego kandydata (albo top).
  function choose(hits,top,hand){
    const keyOf=h=>h.lead?.key==null?null:String(h.lead.key)
    const pool=top?[top,...hits.filter(h=>h!==top)].slice(0,Math.max(1,explore?.n??CHOICE_N)):[]
    let pick=top,x=0,l=0
    if(table&&pool.length>1){
      const i=choosePick(table,role,hand,pool.map(h=>({key:h.lead?.key,opening:h.lead?.opening??[]})),starters)
      if(i){pick=pool[i];l=1;stats.learnedSwitches++}
      stats.learnedRounds++
    }
    if(rng&&pool.length>1&&rng.next()/4294967296<explore.p){x=1;pick=pool[rng.below(pool.length)]}
    chosen={t:turn,h:hand.slice(),c:hits.map(h=>[keyOf(h),Math.round(h.peak*100)/100]),a:top?keyOf(top):null,k:pick?keyOf(pick):null,n:pool.length,x,...(table?{l}:{})}
    return pick
  }
  function winningPlan(steps,line=null,parts=[]){
    for(const l of parts)tried.add(l)
    mark('win-plan',{steps:steps.length,key:line?.key,plan:steps.map(s=>s.id)})
    // Gracz wciąż może odpowiedzieć. Nie zdradzaj warunku zwycięstwa ani kart w ręce.
    thoughts.push({label:'AI planuje turę na całej ręce • plan: '+steps.length+' decyzji',plan:true,runs:1})
    return {line:line??NO_LINE,plan:steps,offset:0,executed:0,skipped:0,drift:0,end:null,turn,whole:true,parts,winning:true}
  }
  // Zapis zwycięstwa jest tylko wskazówką. Trzeba jeszcze wygrać w kopii faktycznego
  // rozdania (dodatkowe karty w ręce mogły np. zabrać cel wyszukiwania z talii).
  function tryFinish(value){
    const hand=value.hand(0)
    // Po odpowiedzi przeciwnika sprawdź najpierw, czy nadal można dokończyć FTK.
    if(replan&&current?.winning){
      const rest=rehearse(current.plan.slice(current.offset))
      if(rest?.won&&steady(rest.keys,0,true).sure)return winningPlan(rest.keys,current.line,current.parts)
    }
    if(replan)checkedFinishes.clear()
    // Przy nowych kartach w ręce można przejść na FTK także w trakcie innej linii.
    for(const l of turn===1?[...finishes,...unmarked]:finishes){
      if(elapsed()>=buildMs-600)break
      if(checkedFinishes.has(l)||!fits(hand,l.opening))continue
      checkedFinishes.add(l)
      const p=plan(l)
      if(!p?.win)continue
      stats.lineSims++
      const r=rehearse(p)
      if(r?.won&&steady(r.keys,0,true).sure)return winningPlan(r.keys,l,[l])
    }
    return null
  }
  // Po kontrze starter może już nie występować w żadnej strefie AI. Szukamy więc po legalnych
  // akcjach Main Phase, także w zapisach uwzględnionych w poprzednim planie. Najpierw inna
  // linia, później kolejne wejścia do tych samych linii. Każde wejście wymaga symulacji.
  function recover(keys,base,rest,deadline){
    const hits=[],later=[]
    let runs=0
    function probe(l,p,at){
      runs++;stats.lineSims++
      const r=rehearse(p.slice(at))
      if(r?.won||r?.keys.length&&r.peak>=base+GAIN)hits.push({...r,lead:l,parts:[l],own:true,entry:at})
    }
    const pool=personal.slice().sort((a,b)=>Number(a===rest?.line)-Number(b===rest?.line)||Number(tried.has(a))-Number(tried.has(b))||(b.score??0)-(a.score??0))
    for(const l of pool.slice(0,LINE_COMPILES*2)){
      if(now()>=deadline||runs>=LINE_SIMS*2)break
      const p=plan(l)
      if(!p)continue
      const hit=matchPlan(p,0,keys,{idle:true,idleType:IDLE_TYPE})
      if(!hit)continue
      probe(l,p,hit.at)
      for(let at=hit.at+1;at<p.length;at++){
        if(String(p[at].id).startsWith(IDLE_TYPE+':')&&keys.includes(p[at].id))later.push({l,p,at})
      }
    }
    for(const {l,p,at} of later){
      if(now()>=deadline||runs>=LINE_SIMS*2)break
      probe(l,p,at)
    }
    mark('recover',{runs,hits:hits.length})
    return hits
  }
  // answered: przeliczenie po odpowiedzi rywala (podwójny budżet rozgrywek, jak przy ręce bez kandydata z biblioteki).
  function draft(m,value,legal,rest=null,again=false,answered=false){
    const start=now(),budget=Math.min(buildMs-elapsed()-500,Math.round(turnMs*PLAN_SHARE))
    if(budget<500)return null
    notify?.({kind:'plan',ms:budget,again,recover:again&&!!personal.length})
    const hand=value.hand(0),b=value.snapshot(),near=new Set([...hand,...b.monsters,...b.spells,...b.grave])
    const keys=legal.map(c=>key(m,c)),base=rate(stateOf(value)),seeds=[]
    const worth=s=>s.peak-PLAN_STEP*s.keys.length
    const add=(r,lead,parts)=>{
      if(!r?.keys.length||r.peak<base+GAIN)return null
      const s={...r,lead,parts}
      seeds.push(s)
      return s
    }
    // Wygrane, które zależą od układu talii: porównywane na końcu ze zwykłymi sekwencjami.
    const gambles=[],sure=(r,lead,parts)=>!!r?.won&&certain(r.keys,gambles,{lead,parts,own:playerLine(lead)})
    const tries=again&&personal.length?recover(keys,base,rest,start+budget*0.35):[]
    const win=tries.find(r=>sure(r,r.lead,r.parts)),retries=tries.filter(r=>!r.won)
    if(win)return winningPlan(win.keys,win.lead,win.parts)
    if(rest){
      const r=rehearse(rest.plan.slice(rest.offset)),lead=rest.line===NO_LINE||rest.search?null:rest.line
      if(sure(r,lead,rest.parts))return winningPlan(r.keys,lead,rest.parts)
      if(!r?.won)add(r,lead,rest.parts??[])
    }
    // Łańcuch jak przy stole, tylko w kopiach pojedynku. Runda linii: kandydaci dobierani do stanu po dotychczasowym łańcuchu, każdy zagrany
    // za nim w kopii. Preferencja dla linii gracza działa tylko przy wzroście oceny. Gdy żadna linia nie pomaga,
    // przeszukiwanie od końca łańcucha; jego wynik przedłuża łańcuch i wraca kolej na linie.
    let cur={keys:[],choices:[],peak:base,at:{keys,hand,near},lead:null,parts:[]},compiled=0,rounds=0,probes=0,runs=0,spare=false,boost=answered
    const spentMs=()=>now()-start
    for(let open=true;;){
      if(open&&rounds<LINE_ROUNDS){
        rounds++
        const hits=rounds===1?retries.slice():[],per=new Map()
        let owned=0
        for(const {l} of candidates(cur.at.hand,cur.at.near)){
          if(hits.length>=(rounds===1?retries.length:0)+LINE_SIMS+Math.min(owned,3)||spentMs()>budget*PLAN_LINES)break
          if(cur.parts.includes(l)||rounds===1&&tries.some(h=>h.lead===l))continue
          const own=isOwn(l),sig=l.opening.slice().sort((x,y)=>x-y).join(',')+(own?'o':'')
          if((per.get(sig)||0)>=2)continue
          if(!plans.has(l)&&++compiled>LINE_COMPILES*2)break
          const p=plan(l)
          if(!p)continue
          const hit=matchPlan(p,0,cur.at.keys,{idle:true,idleType:IDLE_TYPE})
          if(!hit)continue
          per.set(sig,(per.get(sig)||0)+1)
          if(playerLine(l))owned++
          stats.lineSims++
          const r=rehearse([...cur.keys,...p.slice(hit.at)])
          if(sure(r,cur.lead??l,[...cur.parts,l]))return winningPlan(r.keys,cur.lead??l,[...cur.parts,l])
          if(r&&!r.won&&r.keys.length>cur.keys.length&&r.peak>=cur.peak+GAIN)hits.push({...r,lead:cur.lead??l,parts:[...cur.parts,l],own:playerLine(l),entry:cur.entry})
        }
        const opening=rounds===1&&!again&&!chosen&&stats.turns===1
        if(hits.length){
          learnedOrder(hits,h=>h.peak+lineWorth(h.parts.at(-1)),h=>h.peak)
          cur=hits.find(h=>h.own&&h.peak>=hits[0].peak-OWN_EDGE)??hits[0]
          if(opening)cur=choose(hits,cur,hand)
          seeds.push(cur)
          continue
        }
        if(opening)choose([],null,hand)
        // Runda 1 bez kandydata: ani wejście w linię gracza (recover), ani linia biblioteki nie poprawia stanu.
        if(rounds===1){boost=true;if(!again)lineless=true}
        open=false
      }
      const left=budget*PLAN_CHAIN-spentMs()
      if(probes>=BUILD_SEARCHES||left<300)break
      const found=search(value,{gambles,from:cur.choices,runs:runsFor(probes?Math.ceil(think.build/2):think.build,boost),depth:BUILD_DEPTH,ms:Math.min(left,think.ms)})
      if(found.winning)return winningPlan(found.winning,cur.lead,cur.parts)
      probes++
      runs+=found.runs
      let best=null
      for(const l of found.lines){
        const total=l.value-0.01*l.steps.length
        if(!best||total>best.total)best={total,l}
      }
      // spare: łańcuch skończył się, bo ani linia, ani przeszukiwanie nic nie dodaje (a nie przez brak czasu).
      if(!best||best.total<cur.peak+GAIN){spare=found.runs>1||!found.lines.length;break}
      // Dokładne decyzje i stan po przedłużeniu: ta sama sekwencja zagrana jeszcze raz z zapisem.
      const r=rehearse([...cur.keys,...best.l.steps])
      if(sure(r,cur.lead,cur.parts))return winningPlan(r.keys,cur.lead,cur.parts)
      if(!r||r.won||r.keys.length<=cur.keys.length||r.peak<cur.peak+GAIN)break
      cur={...r,lead:cur.lead,parts:cur.parts,entry:cur.entry}
      seeds.push(cur)
      open=true
    }
    const top=list=>list.reduce((x,s)=>!x||worth(s)>=worth(x)?s:x,null)
    const lead=top(seeds),mine=top(seeds.filter(s=>playerLine(s.lead)))
    const seed=mine&&worth(mine)>=worth(lead)-OWN_EDGE?mine:lead
    // Reszta budżetu: przeszukiwanie całej tury od bieżącego stanu z łańcuchem jako pierwszą rozgrywką (rozwidlenia także w jego środku).
    const left=budget-spentMs()
    const wide=left>300?search(value,{gambles,seed:seed?.choices,runs:runsFor(think.build*PLAN_RUNS,boost),depth:Math.max(PLAN_DEPTH,(seed?.keys.length??0)+80),ms:left}):null
    if(wide?.winning)return winningPlan(wide.winning)
    const found=wide&&{...wide,runs:runs+wide.runs,lines:wide.lines.map(l=>({steps:l.steps,total:l.value-PLAN_STEP*l.steps.length}))}
    const same=l=>seed.keys.every((k,i)=>l.steps[i]?.id===k.id)
    let pick=null
    for(const l of found?.lines??[])if(!pick||l.total>pick.total)pick=l
    // Wynik, który zaczyna się całą linią gracza, wygrywa przy porównywalnej ocenie.
    if(pick&&playerLine(seed?.lead)&&!same(pick)){
      let kept={steps:seed.keys,total:worth(seed)}
      for(const l of found.lines)if(same(l)&&l.total>kept.total)kept=l
      if(kept.total>=pick.total-OWN_EDGE)pick=kept
    }
    if(seed&&(!pick||pick.total<worth(seed)))pick={steps:seed.keys,total:worth(seed)}
    if(fair&&(pick||gambles.length)){
      const others=[...(found?.lines??[]),...seeds.map(s=>({steps:s.keys,total:worth(s)}))].sort((x,y)=>y.total-x.total),seen=new Set()
      const list=(pick?[pick,...others]:others).filter(l=>{const k=l.steps.map(s=>s.id).join('|');return !seen.has(k)&&seen.add(k)})
      pick=settle(list.map(l=>({...l,own:!!seed&&playerLine(seed.lead)&&same(l)})),gambles)
    }
    let steps=pick&&pick.total>=base+GAIN?pick.steps:null
    // Jawne interakcje rywala: plan i kolejne znalezione sekwencje porównane najgorszym przypadkiem.
    if(steps&&careful&&exposed(value)){
      const others=(found?.lines??[]).filter(l=>l.steps!==steps&&l.total>=base+GAIN).sort((x,y)=>y.total-x.total).slice(0,WARY_LINES)
        .map(l=>fair?steady(l.steps,l.total):l).filter(l=>l.total>=base+GAIN)
      const safe=guard(value,[{steps},...others.map(l=>({steps:l.steps}))])
      steps=safe.steps
    }
    const from=steps&&seed&&same({steps})?seed:steps&&steps===pick.steps&&pick.lead?pick:null
    const ms=now()-start
    mark('plan',{base,seeds:seeds.length,seed:seed?worth(seed):null,seedSteps:seed?.keys.length??0,own:!!seed?.lead&&isOwn(seed.lead),joined:seed?.parts.length??0,
      best:pick?.total??null,steps:steps?.length??0,runs:found?.runs??0,deepest:found?.deepest??0,ms,again,kept:!!from,entry:from?.entry,plan:steps?.map(s=>s.id)??null,...(boost?{boost:true}:{})})
    if(!steps)return null
    for(const l of from?.parts??[])tried.add(l)
    const label=from?.entry!=null?(from.entry?'AI kontynuuje własne combo od dalszego kroku':'AI wybiera własne combo po przerwaniu'):again?lucky?'AI przelicza plan tury po losowym wyniku':'AI przelicza plan tury po Twojej odpowiedzi':'AI planuje turę na całej ręce'
    thoughts.push({label:label+' • plan: '+steps.length+' decyzji',plan:true,runs:found?.runs??runs})
    // sated: plan to cały łańcuch, który sam wyczerpał linie i przeszukiwania; po jego ukończeniu nie ma czego dogrywać.
    return {line:from?.lead??NO_LINE,plan:steps,offset:0,executed:0,skipped:0,drift:0,end:null,turn,whole:true,parts:from?.parts??[],sated:spare&&from===cur&&steps===pick.steps}
  }
  // Czy rywal ma jawną kartę (odkrytą na polu, w cmentarzu albo wśród odkrytych wygnanych), której tekst pozwala odpowiadać w turze AI.
  // To tylko tani filtr: bez takiej karty nic się nie zmienia i nic nie kosztuje. Czy odpowiedź jest legalna, mówi dopiero silnik.
  function exposed(v){
    const seen=[...v.query(1,4),...v.query(1,8),...v.query(1,32)].filter(c=>c&&!(c.position&10)).concat(v.query(1,16).filter(Boolean),v.query(1,2).filter(c=>c?.isPublic))
    return seen.some(c=>respondsFast(card(c.code)))
  }
  // Wybory rywala przy jego własnej odpowiedzi: cel najcenniejszy dla AI, koszt najtańszy dla rywala.
  function rivalAim(m,legal){
    const done=legal.find(c=>m.type===M.SELECT_UNSELECT_CARD&&c.response.index===null)
    const value=step=>picked(m,step.response).reduce((sum,c)=>sum+(c.controller===0?worth(c):-worth(c)),0)
    return done??legal.map(s=>[value(s),s]).sort((a,b)=>b[0]-a[0])[0]?.[1]??null
  }
  // Decyzja poza sekwencją w symulacji: to, co zrobiłaby polityka, bez zużywania jej liczników.
  function offPlan(q,legal,v){
    const top=rank=>legal.map(c=>[rank(c),c]).sort((a,b)=>b[0]-a[0])[0]?.[1].response
    if(q.type===M.SELECT_CHAIN)return (q.forced?legal[0]:legal.find(c=>c.response.index===null))?.response
    if(q.type===M.SELECT_YESNO&&Number(q.description)===31)return legal.find(c=>c.response.yes===false)?.response
    if(q.type===M.SELECT_EFFECTYN||q.type===M.SELECT_OPTION||q.type===M.SELECT_YESNO)return top(c=>priority(q,c))
    if(q.type===M.SELECT_CARD||q.type===M.SELECT_UNSELECT_CARD||q.type===M.SELECT_TRIBUTE||q.type===M.SELECT_SUM){
      const field=legal.some(c=>picked(q,c.response).some(x=>x.controller===1||x.location&12))
      // Poświęcenie i zestaw o wymaganej sumie: najmniej wartościowe karty.
      if(field||q.type===M.SELECT_TRIBUTE||q.type===M.SELECT_SUM)return aimed(q,legal)?.step.response
      const b=v.snapshot()
      return top(c=>priority(q,c,b))
    }
    return legal[0]?.response??defaults(q)
  }
  // Jedna kopia pojedynku: AI wykonuje sekwencję tak samo, jak zrobi to przy stole, a rywal pasuje albo używa jawnej opcji według planu.
  // Zwraca ocenę pojedynku w chwili, gdy sekwencja się kończy, aktywacje AI po kolei i jawne opcje rywala w ich oknach.
  function foresee(steps,from,plan){
    const st={k:0,mine:false,used:false,busy:false,offers:new Map()},acts=[],points=lp.slice()
    let alive=true,won=false,offset=from,drift=0,total=null,peak=null,peakAt=from
    const path=[]
    const f=fork(ms=>{
      for(const x of ms){
        lpFeed(points,x)
        if(x.type===M.WIN&&alive&&x.player===0)won=true
        if(x.type===M.NEW_TURN||x.type===M.WIN)alive=false
        if(x.type===M.CHAINING){
          st.mine=x.triggering_controller===0
          if(st.mine)acts.push({k:++st.k,code:x.code,location:x.triggering_location,description:x.description})
        }
        if(x.type===M.CHAIN_END)st.mine=st.busy=false
      }
    })
    try{
      let v=f.value
      for(let n=0;n<(old?400:1600)&&v&&!v.over&&alive;n++){
        const q=v.msg
        let r
        if(q.player===1)r=openRival(q,st,plan,rivalAim)
        else{
          if(q.type===M.SELECT_BATTLECMD)break
          const all=choices(q,deck),idle=q.type===M.SELECT_IDLECMD
          if(idle){
            total=rate({...v.snapshot(),duel:features(v,points)})
            // peak: najwyższa ocena w swobodnej decyzji po drodze i liczba kroków sekwencji wykonanych do tego miejsca.
            if(peak==null||total>=peak){peak=total;peakAt=offset}
          }
          while(steps[offset]?.pass&&q.type!==M.SELECT_CHAIN)offset++
          const goal=steps[offset],legal=searchChoices(all,x=>!!goal&&key(q,x)===goal.id),exact=goal&&legal.find(c=>key(q,c)===goal.id)
          if(exact){offset++;drift=0;r=exact.response}
          else if(!idle&&pass(q))r=pass(q)
          else{
            const hit=goal&&matchPlan(steps,offset,legal.map(c=>key(q,c)),{idle,idleType:IDLE_TYPE})
            if(hit){offset=hit.at+1;drift=0;r=legal[hit.index].response}
            else if(idle||++drift>12)break
            else r=offPlan(q,legal,v)
          }
          if(r){
            const c=legal.find(c=>equal(c.response,r))
            if(c)path.push({id:key(q,c),pass:q.type===M.SELECT_CHAIN&&r.index===null})
          }
        }
        if(!r)break
        v=f.next(r)
      }
      return total==null?null:{value:won?Number.MAX_SAFE_INTEGER:total,peak,peakAt,acts,offers:st.offers,used:st.used,won:won?path:null}
    }catch{return null}finally{f.close()}
  }
  // Najgorszy przypadek jednej sekwencji: minimum z wariantu „rywal pasuje” i wariantów „rywal używa jawnej opcji w oknie k”
  // dla okien najwyżej wycenianych aktywacji AI oraz pierwszego okna. early: ocena, gdy rywal odpowiada przy pierwszej okazji.
  function weigh(c,theirs,deadline){
    const from=c.from??0,base=foresee(c.steps,from,null)
    stats.warySims++
    if(!base)return null
    const open=base.acts.filter(a=>base.offers.has(a.k)).map(a=>{
      const d=card(a.code)||{}
      return {...a,value:activationValue(effectText(a.code,a.location,a.description).text,{mine:theirs,first:a.k===1,extra:!!(d.type&0x4802040)&&a.location===4}).value}
    })
    const windows=[...open].sort((a,b)=>b.value-a.value||a.k-b.k).slice(0,WARY_WINDOWS)
    if(open.length&&!windows.includes(open[0]))windows.push(open[0])
    const out={pass:base.value,worst:base.value,early:null,risk:null,first:base.acts[0]?.code??null,order:base.acts.map(a=>a.code).join(','),done:true}
    for(const x of windows)for(const o of base.offers.get(x.k).slice(0,WARY_OFFERS)){
      if(now()>deadline){out.done=false;return out}
      const r=foresee(c.steps,from,{k:x.k,id:o.id})
      stats.warySims++
      if(!r?.used)continue
      if(r.value<out.worst){out.worst=r.value;out.risk={code:o.code,against:x.code}}
      if(x===open[0])out.early=Math.min(out.early??Infinity,r.value)
    }
    out.early??=base.value
    return out
  }
  // Warianty kolejności tej samej sekwencji: późniejsza aktywacja przesunięta na początek. Czy to legalne i co daje, sprawdza kopia pojedynku.
  function baits(steps){
    const heads=[]
    steps.forEach((s,i)=>{if(!s.pass&&String(s.id).startsWith(IDLE_TYPE+':'))heads.push(i)})
    if(heads.length<2)return []
    const parts=heads.map((h,i)=>steps.slice(h,heads[i+1]??steps.length)),lead=steps.slice(0,heads[0]),out=[]
    for(let j=1;j<parts.length&&out.length<WARY_BAITS;j++){
      if(!String(parts[j][0].id).startsWith(IDLE_TYPE+':5:'))continue
      out.push({steps:[...lead,...parts[j],...parts.filter((_,i)=>i!==j).flat()],bait:true})
    }
    return out
  }
  // Wybór sekwencji przy jawnych interakcjach rywala. cands[0] to sekwencja, którą AI zagrałoby bez tego rozumowania.
  // Zmiana następuje tylko wtedy, gdy inna sekwencja ma lepszy najgorszy przypadek albo, przy równym, mniej traci,
  // gdy rywal odpowie przy pierwszej okazji. Wszystko w limicie czasu tury.
  function guard(v,cands){
    const start=now(),deadline=start+Math.max(0,Math.min(turnMs-200-elapsed(),Math.round(think.ms/2)))
    const theirs=v.query(1,4).filter(Boolean).length+v.query(1,8).filter(Boolean).length
    stats.waryChecks++
    let pick=cands[0]
    const first=weigh(pick,theirs,deadline)
    if(first?.done&&first.risk&&first.worst<first.pass-WARY_EDGE){
      let top=first
      const better=r=>r.worst>top.worst+WARY_EDGE||Math.abs(r.worst-top.worst)<=WARY_EDGE&&r.early>top.early+WARY_EDGE
      // Najpierw sekwencja mniej wrażliwa na jawną odpowiedź rywala.
      for(const c of cands.slice(1)){
        if(now()>deadline)break
        const r=weigh(c,theirs,deadline)
        if(r?.done&&better(r)){top=r;pick=c}
      }
      // Wpisy w przebiegu wymieniają tylko jawną kartę rywala, a kartę-przynętę dopiero po jej aktywacji (feed).
      if(pick!==cands[0]){
        stats.warySwitches++
        thoughts.push('AI zmienia linię: pierwsza wybrana jest wrażliwa na '+name(first.risk.code))
      }
      // Potem kolejność w wybranej sekwencji: inna aktywacja na początek.
      const line=top,whole=pick
      if(line.risk&&line.worst<line.pass-WARY_EDGE)for(const c of baits(whole.steps.slice(whole.from??0))){
        if(now()>deadline)break
        const r=weigh(c,theirs,deadline)
        if(r?.done&&r.first&&r.first!==line.first&&better(r)){top=r;pick={...whole,...c,from:0}}
      }
      if(pick.bait){
        stats.waryBaits++
        const kind=replyProfile((card(line.risk.code)||{}).text).kind==='negacja'?'negację':'odpowiedź'
        bait={code:top.first,label:'AI wabi '+kind+': najpierw '+name(top.first)+' (spodziewa się odpowiedzi: '+name(line.risk.code)+')'}
      }
    }
    stats.waryMs+=now()-start
    return pick
  }
  // Plan ataków na bieżące pole. ready: potwory, które mogą atakować (z komunikatu silnika albo wszystkie odkryte w ataku).
  function strikes(m,value,all){
    const mine=monsters(value.query,0),theirs=monsters(value.query,1)
    const ready=m?.attacks?m.attacks.map((c,index)=>({id:index,attack:mine.find(o=>o.sequence===c.sequence)?.attack??0,direct:!!c.can_direct&&theirs.length>0}))
      :mine.filter(c=>c.position&(all?5:1)).map(c=>({id:c.sequence,attack:c.attack}))
    return {plan:attackPlan(ready,theirs,lp[1],w),mine,theirs}
  }
  // Polityka poza linią i planem. Rozwój pola tylko wtedy, gdy przeszukiwanie nie doszło do skutku (limit czasu albo brak kopii pojedynku);
  // potem obrona (Set, pozycje), Battle Phase według przeliczonego planu i koniec tury.
  function policyNew(m,legal,value,tired,online){
    const move=(step,open)=>step&&{step,off:true,...(open?{open:true}:{})}
    if(m.type===M.SELECT_BATTLECMD){
      const end=m.to_ep||m.to_m2?{label:'Koniec Battle Phase',response:battle(m.to_ep?3:2,null)}:null
      const {plan}=tired||swings>=AI_ATTACKS||!m.attacks.length?{plan:{moves:[]}}:strikes(m,value)
      const go=plan.moves.length&&(plan.lethal||swings>0||plan.score>=w.edge)
      if(!go&&(end||!m.attacks.length))return move(end,true)
      if(plan.lethal&&!swings)stats.lethal++
      swings++
      const hit=plan.moves[0]
      aim=hit?{index:hit.id,direct:hit.target==null,target:hit.target}:{index:0,direct:true}
      return move({label:'Atak · '+name(m.attacks[aim.index].code),response:battle(1,aim.index)},true)
    }
    if(m.type===M.SELECT_IDLECMD){
      if(!tired&&phase===4){
        const {plan,mine,theirs}=strikes(null,value,true)
        const rivalAtk=Math.max(0,...theirs.filter(c=>c.position&1&&c.attack!=null).map(c=>c.attack))
        const hit=incomingDamage(theirs,mine),danger=hit>=lp[0]
        if(!planned&&acts<AI_ACTIONS){
          const step=developChoice(m,deck,used,danger?Infinity:rivalAtk,c=>kindOf(c)==='negacja')
          if(step){acts++;used.set(step.id,(used.get(step.id)||0)+1);return move(step)}
        }
        // Pułapki i quick-play z ręki idą na pole zakryte także po planie: to interakcje na turę rywala.
        if(!used.has('sets')||used.get('sets')<5){
          const i=m.spell_sets.findIndex(c=>{const d=card(c.code)||{};return d.type&4||d.type&0x10000})
          if(i>=0){used.set('sets',(used.get('sets')||0)+1);return move({label:'Ustaw · '+name(m.spell_sets[i].code),response:idle(4,i)})}
        }
        // Obrona: gdy rywal ma na polu obrażenia zabijające AI albo AI nie ma żadnego potwora przeciw jego atakującym, potwór idzie na pole zakryty.
        if(m.monster_sets.length&&!used.has('set')&&(danger||!mine.length&&theirs.some(t=>t.attack>0))){
          const i=m.monster_sets.map((c,i)=>[card(c.code)?.defense??0,i]).sort((a,b)=>b[0]-a[0])[0][1]
          used.set('set',1)
          stats.defended++
          return move({label:'Set potwora · '+name(m.monster_sets[i].code),response:idle(Idle.SELECT_MONSTER_SET,i)})
        }
        const attacking=new Set(plan.lethal||plan.score>=w.edge?plan.moves.map(x=>x.id):[])
        for(let i=0;i<m.pos_changes.length;i++){
          const c=m.pos_changes[i],o=mine.find(x=>x.sequence===c.sequence)
          if(!o||used.has('pos:'+c.sequence))continue
          // Do ataku: potwór w obronie, którego plan ataków chce użyć. Do obrony: potwór bez ataku w planie, gdy to zmniejsza obrażenia w następnej turze.
          const toAttack=o.position&4&&attacking.has(c.sequence)
          const toDefense=o.position&1&&!attacking.has(c.sequence)&&(danger||hit>=2000)&&incomingDamage(theirs,mine.map(x=>x===o?{...x,position:4}:x))<hit
          if(!toAttack&&!toDefense)continue
          used.set('pos:'+c.sequence,1)
          if(toDefense)stats.defended++
          return move({label:'Zmień pozycję · '+name(c.code),response:idle(Idle.SELECT_POS_CHANGE,i)},true)
        }
        if(m.to_bp&&plan.moves.length&&(plan.lethal||plan.score>=w.edge))return move({label:'Battle Phase',response:idle(Idle.TO_BP,null)},true)
      }
      return move(fallback(m,legal)??(m.to_bp?{label:'Battle Phase',response:idle(Idle.TO_BP,null)}:legal[0]),true)
    }
    return policy(m,legal,value,tired,online)
  }
  // Własna tura przed Main Phase 1 (Draw i Standby Phase): planu tury jeszcze nie ma, bo powstaje w pierwszej swobodnej decyzji Main Phase.
  // Gdy biblioteka ma linię dla kart AI (lined: te same linie, które plan weźmie na kandydatów), efekt opcjonalny, który silnik zaoferuje
  // także wtedy, czeka na plan: aktywowany wcześniej zabiera linii kartę (np. szybki efekt z ręki z kosztem z ręki). Bez takiej linii AI gra
  // jak dotąd. mainOffers: efekty oferowane w tej swobodnej decyzji, gdy AI teraz spasuje (kopia pojedynku; rywal pasuje, wybory obowiązkowe
  // jak w symulacjach); null, gdy kopia do niej nie dochodzi. Efekt, którego tam nie ma (tylko Draw albo Standby Phase), AI aktywuje jak dotąd.
  const offer=c=>c.code+':'+String(c.description??'')
  function lined(value){
    const b=value.snapshot(),near=new Set([...value.hand(0),...b.monsters,...b.spells,...b.grave])
    return library.some(l=>l?.picks?.length&&Array.isArray(l.opening)&&l.opening.some(id=>near.has(id)))
  }
  function mainOffers(){
    let alive=true
    const f=fork(ms=>{for(const x of ms)if(x.type===M.NEW_TURN||x.type===M.WIN)alive=false})
    try{
      let v=f.value
      for(let n=0;n<64&&v&&!v.over&&alive;n++){
        const q=v.msg
        if(q.player===0&&q.type===M.SELECT_IDLECMD)return new Set(q.activates.map(offer))
        const r=q.player===1?autoRival(q):q.type===M.SELECT_BATTLECMD?null:offPlan(q,searchChoices(choices(q,deck)),v)
        if(!r)return null
        v=f.next(r)
      }
      return null
    }catch{return null}finally{f.close()}
  }
  // Wyjątek: linia biblioteki pasująca do ręki ma tę aktywację przed swoją pierwszą czynnością Main Phase (nagrana z krokiem w Draw albo
  // Standby Phase). Plan zaczyna linię od czynności Main Phase, więc bez tego kroku jej dalsze kroki nie byłyby legalne.
  function lineOpens(m,c,src,hand){
    const id=key(m,c)
    let fresh=0
    for(const l of library){
      if(!l?.picks?.length||!Array.isArray(l.opening)||!l.opening.includes(src.code)||!fits(hand,l.opening))continue
      if(!plans.has(l)&&++fresh>LINE_COMPILES)break
      for(const g of plan(l)??[]){
        if(String(g.id).startsWith(IDLE_TYPE+':'))break
        if(!g.pass&&g.id===id)return true
      }
    }
    return false
  }
  // Polityka zapasowa z wersji 3edfd53: rozwijaj według rankingu solvera, atakuj silniejszym potworem albo w puste pole, zakończ turę.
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
        // early: okno własnej tury przed Main Phase 1 (wersje odniesienia bez zmian); later: co silnik zaoferuje w Main Phase 1
        // (null: bez linii w bibliotece albo bez Main Phase); held: efekty wstrzymane do planu tury.
        const early=!old&&own&&Number(phase)<4,held=new Set()
        let best=null,later
        for(const c of legal){
          const src=m.selects[c.response.index]
          if(!src)continue
          const id='chain:'+src.code+':'+String(src.description??''),rank=priority(m,c)
          if(rank<=5||(used.get(id)||0)>=2||replyKind(effectText(src.code,src.location,src.description)))continue
          if(best&&rank<=best.rank)continue
          if(early){
            if(later===undefined)later=lined(value)?mainOffers():null
            if(later?.has(offer(src))&&!lineOpens(m,c,src,value.hand(0))){held.add(c);mark('hold',{code:src.code,phase});continue}
          }
          best={c,id,rank}
        }
        if(best){used.set(best.id,(used.get(best.id)||0)+1);return move(best.c)}
        // Okno wymuszone: efekt obowiązkowy przed wstrzymanym opcjonalnym.
        if(m.forced&&held.size)return move(legal.find(c=>!held.has(c))??legal[0])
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
    if(m.type===M.SELECT_CARD||m.type===M.SELECT_UNSELECT_CARD||m.type===M.SELECT_TRIBUTE||m.type===M.SELECT_SUM){
      if(aim&&m.type===M.SELECT_CARD&&phase&0xf8){
        const want=aim.target
        aim=null
        const step=legal.find(c=>{const x=picked(m,c.response);return x.length===1&&x[0].controller===1&&x[0].location===4&&x[0].sequence===want})
        if(step)return move(step,true)
      }
      // Karty z pola i karty rywala: wartość celu. Karty z talii, ręki i Extra Decku: ranking solvera.
      const field=legal.some(c=>picked(m,c.response).some(x=>x.controller===1||x.location&12))
      if(field||m.type===M.SELECT_TRIBUTE||m.type===M.SELECT_SUM)return aimed(m,legal)
      const b=snapshot()
      return move(legal.map(c=>[priority(m,c,b),c]).sort((a,b)=>b[0]-a[0])[0]?.[1])
    }
    if(legal[0])return move(legal[0])
    const response=unknown(m)
    return response&&{step:{label:'Pas',response},off:true,silent:true}
  }
  function decide(m,value){
    const {hand}=value
    const legal=options(m,value),idle=m.type===M.SELECT_IDLECMD,late=turn>1
    const tired=late&&(made>=AI_DECISIONS||now()-clock>AI_MS)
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
  // End Phase własnej tury. Odmowa wszystkiego: pas w oknie łańcucha, „Nie” na efekt opcjonalny, a wybór obowiązkowy jak w symulacjach.
  function refuse(m,legal,v){
    if(pass(m))return legal.find(c=>c.response.index===null)??null
    if(m.type===M.SELECT_EFFECTYN||m.type===M.SELECT_YESNO)return legal.find(c=>c.response.yes===false)??legal[0]??null
    if(legal.length<2)return legal[0]??null
    const r=offPlan(m,legal,v)
    return (r&&legal.find(c=>equal(c.response,r)))||legal[0]
  }
  // Kolejny krok sekwencji End Phase, który jest teraz legalny. loose (końcówka linii z biblioteki): wolno pominąć kroki,
  // które nie pasują do bieżącego pytania; sekwencja z przeglądu jest odtwarzana krok po kroku.
  function endStep(seq,m,legal){
    while(seq.steps[seq.offset]?.pass&&m.type!==M.SELECT_CHAIN)seq.offset++
    const keys=legal.map(c=>key(m,c)),to=seq.loose?seq.steps.length:Math.min(seq.steps.length,seq.offset+1)
    for(let j=seq.offset;j<to;j++){
      const s=seq.steps[j]
      if(s.pass&&j>seq.offset)continue
      const i=keys.indexOf(s.id)
      if(i<0)continue
      seq.offset=j+1
      if(!s.pass)seq.hit++
      return legal[i]
    }
    return null
  }
  // Jedna rozgrywka End Phase w kopii pojedynku, do końca tury. choose(q, legal, numer decyzji, widok) wybiera opcję AI; rywal pasuje
  // (AI nie zna jego ręki ani zakrytych kart). Zwraca ocenę pojedynku po turze i decyzje AI po kolei; from: od której decyzji
  // zapisywać inne opcje do przeglądu (alts, najwyżej oceniane w rankingu solvera najpierw). null, gdy tura się nie skończyła.
  function endRun(choose,from=Infinity){
    const points=lp.slice(),st={k:0,mine:false,used:false,busy:false,offers:new Map()},done=[]
    let turned=false
    const f=fork(ms=>{for(const x of ms){lpFeed(points,x);if(x.type===M.NEW_TURN||x.type===M.WIN)turned=true}})
    try{
      let v=f.value
      for(let n=0;n<END_DECISIONS*4&&v&&!v.over&&!turned;n++){
        const q=v.msg
        let r
        if(q.player===1)r=simRival(q,st)
        else{
          if(q.type===M.SELECT_IDLECMD||q.type===M.SELECT_BATTLECMD||done.length>=END_DECISIONS)return null
          const legal=searchChoices(choices(q,deck)),c=choose(q,legal,done.length,v)
          if(!c)return null
          const pick=legal.indexOf(c)
          let alts=[]
          if(done.length>=from&&legal.length>1){
            // Kolejność: ranking solvera plus wartość wskazanych kart jako interakcji (z ręki liczona podwójnie); kopie tej samej karty raz.
            const b=v.snapshot(),seen=new Set([key(q,c)])
            const rank=x=>{try{return priority(q,x,b)+picked(q,x.response).reduce((sum,k)=>sum+2*traits(k.code).hand.worth+traits(k.code).board.worth,0)}catch{return 0}}
            alts=legal.map((x,i)=>[i,rank(x),key(q,x)]).filter(x=>!seen.has(x[2])&&seen.add(x[2])).sort((x,y)=>y[1]-x[1]||x[0]-y[0]).slice(0,END_WIDTH).map(x=>x[0])
          }
          done.push({pick,alts,id:key(q,c),pass:q.type===M.SELECT_CHAIN&&c.response.index===null})
          r=c.response
        }
        if(!r)return null
        v=f.next(r)
      }
      if(!v||!(turned||v.over))return null
      return {value:rate({...v.snapshot(),duel:features(v,points)}),done}
    }catch{return null}finally{f.close()}
  }
  // Sekwencja End Phase na tę turę. Punkt odniesienia to odmowa wszystkiego. Końcówka linii z biblioteki zagranej w tej turze (linia
  // do końca tury) jest odtwarzana, gdy jej kroki pasują i nie daje gorszej oceny niż odmowa. Potem przegląd wariantów w kopiach
  // pojedynku: kolejne odstępstwa od odmowy, najpierw pojedyncze, w limicie rozgrywek poziomu i pozostałego czasu myślenia tury.
  // Wynik przeglądu wypiera końcówkę linii dopiero przy wyraźnie lepszej ocenie. null: AI odmawia wszystkiego.
  function endDraft(tired){
    const tails=[]
    for(const rec of lines)if(rec.turn===turn)for(const l of [rec.line,...(rec.parts??[])]){
      const steps=plans.get(l)?.tail
      if(steps?.some(s=>!s.pass)&&!tails.some(t=>t.l===l))tails.push({l,steps})
    }
    const follow=t=>({steps:t.steps,offset:0,hit:0,loose:true,line:true})
    // Bez kopii pojedynku albo po limicie tury: sama końcówka pierwszej linii, bez sprawdzenia.
    if(old||tired)return tails[0]?follow(tails[0]):null
    const start=now(),left=turnMs-100-elapsed()
    const late=()=>now()-start>left
    stats.endChecks++
    const base=endRun((q,legal,i,v)=>refuse(q,legal,v),0)
    let runs=1,lead=null
    if(!base){stats.endRuns++;stats.endMs+=now()-start;return null}
    for(const t of tails.slice(0,END_TAILS)){
      if(late())break
      const seq=follow(t),r=endRun((q,legal,i,v)=>endStep(seq,q,legal)??refuse(q,legal,v))
      runs++
      if(r&&seq.hit&&r.value>=(lead??base).value)lead={...r,l:t.l}
    }
    const queue=[],grow=(prefix,r)=>{
      for(let i=prefix.length;i<r.done.length&&queue.length<END_QUEUE;i++)for(const alt of r.done[i].alts)queue.push([...r.done.slice(0,i).map(d=>d.pick),alt])
    }
    grow([],base)
    let best=base
    for(let n=1;queue.length&&n<think.build&&!late();n++){
      const prefix=queue.shift(),r=endRun((q,legal,i,v)=>i<prefix.length?legal[prefix[i]]:refuse(q,legal,v),prefix.length)
      runs++
      if(!r)continue
      if(r.value>best.value)best=r
      grow(prefix,r)
    }
    const pick=best.value>(lead?lead.value+GAIN:base.value)?best:lead??base
    stats.endRuns+=runs
    stats.endMs+=now()-start
    if(pick!==base&&pick.value>base.value)stats.endGains++
    mark('endphase',{base:base.value,best:best.value,value:pick.value,runs,kind:pick===base?'refuse':pick===lead?'line':'search',left:queue.length})
    if(pick===base)return null
    thoughts.push({label:pick===lead?'AI odtwarza decyzje End Phase swojej linii':'AI aktywuje efekty w End Phase: ocena pola po turze rośnie',end:true})
    return {steps:pick.done.map(({id,pass})=>({id,pass})),offset:0,hit:0,line:pick===lead}
  }
  // Decyzja AI w End Phase własnej tury: sekwencja z endDraft, a poza nią odmowa. Przegląd zaczyna się przy pierwszej decyzji z wyborem.
  function endMove(m,value,legal){
    if(m.type===M.SELECT_IDLECMD||m.type===M.SELECT_BATTLECMD||!legal.length)return null
    if(!endTried&&legal.length>1){
      endTried=true
      ending=endPhase?endDraft(made>=cap||elapsed()>turnMs):null
    }
    let c=null
    if(ending){
      c=endStep(ending,m,legal)
      // Nieprzewidziane okno łańcucha: pas, sekwencja zostaje. Inne pytanie niż w sekwencji: AI wraca do odmowy.
      if(!c&&!pass(m)&&legal.length>1)ending=null
    }
    const chosen=!!c
    c??=refuse(m,legal,value)
    return c&&{step:c,off:true,...(chosen?{ep:true}:{})}
  }
  // Własna tura nowego AI: linia z biblioteki dopasowana elastycznie, potem przeszukiwanie od bieżącego stanu, na końcu polityka.
  function decideNew(m,value){
    const legal=options(m,value),idle=m.type===M.SELECT_IDLECMD
    const tired=made>=cap||elapsed()>turnMs
    if(tired&&current)leave('limit')
    // End Phase: opcjonalne efekty według oceny pola po turze (wersja odniesienia previous zostaje przy polityce). Odpowiedź na ogniwo rywala
    // należy do polityki (negacje, usuwanie).
    if(phase===END_PHASE&&!previous&&links.at(-1)?.player!==1){
      const hit=endMove(m,value,legal)
      if(hit)return hit
    }
    if(idle&&phase===4&&!tired&&(replan||!current?.winning)&&
      (finishes.length||turn===1&&unmarked.length||current?.winning)){
      const next=tryFinish(value)
      if(next){
        if(current)leave('interrupted')
        replan=countered=planned=drawn=false;drafted=true;current=next;lines.push(current);reason=null
      }
    }
    // Także bez nowego łańcucha (np. inny wynik doboru) kolejna akcja może być niedostępna.
    if(personal.length&&current&&idle&&phase===4&&!replan&&!tired){
      const goal=current.plan.slice(current.offset).find(g=>!g.pass)
      if(goal&&!legal.some(c=>key(m,c)===goal.id))replan=true
    }
    // Własna tura: odwrócenie karty odsłaniającej rękę rywala i deklaracja nazwy jawnej karty, która może odpowiedzieć na plan AI.
    if(insight&&!current?.winning&&!tired&&phase!==END_PHASE){
      const look=flipAsk(m,legal,value)??(idle&&phase===4||m.type===M.SELECT_CHAIN&&!m.forced?scouting(m,legal,value):null)
      if(look)return look
    }
    // Przeliczamy dopiero po rozstrzygnięciu łańcucha. Bez lepszego planu zostaje dotychczasowy.
    if(replan&&idle&&phase===4&&!tired){
      const answered=countered
      replan=countered=false
      lucky=drawn;drawn=false
      buildMs=limit
      const next=draft(m,value,legal,(current?.whole||personal.length)?current:null,true,answered)
      if(next){
        if(current)leave('interrupted')
        planned=false
        current=next
        lines.push(current)
        reason=null
      }
    }
    for(let n=0;n<16&&!tired;n++){
      if(!current){
        if(!idle||phase!==4||planned)break
        if(!old){
          // Tura budowania pola (pierwsza własna albo z prawie pustym polem) zaczyna się od planu na całej ręce.
          if(whole&&!drafted){
            drafted=true
            const b=value.snapshot()
            if(stats.turns===1||b.monsters.length+b.spells.length<=PLAN_FIELD){
              const next=draft(m,value,legal)
              if(next){current=next;lines.push(current);reason=null;continue}
            }
          }
          // Granie do wyczerpania: kolejne linie i przeszukiwania, dopóki poprawiają ocenę i jest czas.
          if(grow(m,value,legal))continue
          planned=true
          break
        }
        if(extra<3){extra++;if(adoptAny(m,value,legal))continue}
        if(fork&&searches<SEARCHES&&elapsed()<turnMs-400){
          const steps=search(value)
          if(steps?.length){current={search:true,plan:steps,offset:0,executed:0,skipped:0,drift:0,turn};continue}
          planned=true
        }
        break
      }
      const p=current.plan
      while(p[current.offset]?.pass&&m.type!==M.SELECT_CHAIN)current.offset++
      const goal=p[current.offset]
      const exact=goal&&legal.find(c=>key(m,c)===goal.id)
      if(exact){current.offset++;current.executed++;current.drift=0;if(current.search||current.line===NO_LINE)stats.played++;return {step:exact}}
      // Okno łańcucha, którego plan nie przewiduje: pas, plan zostaje.
      if(!idle&&pass(m))break
      const hit=goal&&matchPlan(p,current.offset,legal.map(c=>key(m,c)),{idle,idleType:IDLE_TYPE})
      if(hit){
        current.skipped+=hit.at-current.offset
        current.offset=hit.at+1;current.executed++;current.drift=0
        if(current.search||current.line===NO_LINE)stats.played++
        return {step:legal[hit.index]}
      }
      if(idle){
        // Żadna dalsza czynność planu nie jest legalna: plan jest wykonany albo przestał pasować.
        leave(p.slice(current.offset).some(g=>!g.pass)?'diverged:'+M[m.type]:'complete')
        continue
      }
      // Wybór obowiązkowy poza planem (inny cel, inna strefa): odpowiada polityka, plan wraca przy następnej swobodnej decyzji.
      if(++current.drift>12)leave('diverged:'+M[m.type])
      break
    }
    return policyNew(m,legal,value,tired,!!current)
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
      if(why)return {why,code:from.code,attack:strike.card,from,to}
    }
    return summoned&&phase&0x104?{why:'przywołanie',code:summoned.code,summon:true}:null
  }
  function use(c,kind,on){
    if(on.top)answered=on.top.id
    if(on.attack){focus=on.attack.sequence;strike=null}
    summoned=null
    replies.push({code:c.code,kind,against:on.code,why:on.why,turn})
  }
  // Okno łańcucha: negacja albo usuwanie z legalnych opcji, jeśli jest na co odpowiedzieć.
  function counter(m,legal,value){
    if(!baseline)return counterNew(m,legal,value)
    const on=opening(value)
    if(!on?.why)return null
    const best=replyChoice(m.selects.map(kindOf),!!on.attack)
    const step=best&&legal.find(c=>c.response.index===best.index)
    if(!step)return null
    use(m.selects[best.index],best.kind,on)
    return {step,off:true,against:on.code,why:on.why}
  }
  // Aktywacja rywala na tle linii jego archetypu (scout.js lineThreat): jawne są karty pokazane w tej turze, odkryte pole i karta
  // na łańcuchu; ukryta ręka nie wchodzi. reach(kod): czy odpowiedź AI sięga takiej karty (do pytania o późniejszy cel). Bez modelu null.
  function lineView(on,value,reach){
    if(!scouted||!on.top)return null
    const up=location=>value.query(1,location).filter(c=>c&&!(c.position&10)).map(c=>c.code)
    const spent=new Set(actedNow)
    if(!on.top.again)spent.delete(mainName(on.top.code))
    return lineThreat(scout,{open:[...seenNow,...up(4),...up(8)],spent,reach},on.top.code,mainName)
  }
  // Negacja aktywacji sięga karty według jej typu; usuwanie i negacja efektów tylko karty, która zostaje na polu.
  // Handtrap w otwarciu linii to wypełniacz ręki: rywal nie aktywuje go w swojej turze, więc nie ma na co czekać.
  const reaches=(profile,id)=>{
    const c=card(id)||{},type=c.type||0
    if(isHandtrap(c))return false
    return profile.negActivation?replyFits(profile,{link:{type}}):!!(type&0xe0001)
  }
  // Ile warte jest to, na co AI może odpowiedzieć: aktywacja według tekstu efektu i tego, jaką część linii rywala zrywa (model scout),
  // atak według obrażeń i strat, przywołanie według potwora. text: wartość z samego tekstu.
  function stake(on,value){
    if(on.top){
      const c=card(on.top.code)||{},mine=value.query(0,4).filter(Boolean).length+value.query(0,8).filter(Boolean).length
      const v=activationValue(effectText(on.top.code,on.top.location,on.top.description).text,{mine,first:theirActs<=1,extra:!!(c.type&0x4802040)&&on.top.location===4})
      const share=lineView(on,value)?.share??0
      return share>0?{value:v.value+share*w.negate,why:share>=0.5?'kluczowa karta linii':v.kind,text:v.value}:{value:v.value,why:v.kind,text:v.value}
    }
    if(on.attack){
      const hit=on.from?.attack??0
      if(!strike?.target)return {value:hit>=lp[0]?5:hit>=2000?2.5:1.5,why:on.why}
      return {value:2+(on.to?.code?traits(on.to.code).board.worth/2:0),why:on.why}
    }
    const c=card(on.code)||{}
    return {value:c.type&0x4802040?3:(c.attack||0)>=2500?2.5:1.5,why:on.why}
  }
  // Odruchy bez zużywania interakcji: pas, odmowa pytania, cele według wartości. Używane także w symulacji odpowiedzi.
  function reflex(m,legal,willing){
    if(m.type===M.SELECT_CHAIN)return m.forced?legal[0]:legal.find(c=>c.response.index===null)
    if(m.type===M.SELECT_EFFECTYN)return legal.find(c=>c.response.yes===!!willing)
    if(m.type===M.SELECT_YESNO)return legal.find(c=>c.response.yes===false)
    if(m.type===M.SELECT_CARD||m.type===M.SELECT_UNSELECT_CARD||m.type===M.SELECT_TRIBUTE||m.type===M.SELECT_SUM)return aimed(m,legal)?.step
    return legal[0]
  }
  // Krótka symulacja w silniku: co się stanie po tej odpowiedzi. Kopia pojedynku gra do końca łańcucha (albo do końca walki przy ataku).
  function trial(response,on,aimAt){
    const seen={negated:false,stopped:false,lp:lp.slice(),done:false}
    const size=on.top?.size
    const f=fork(ms=>{
      for(const x of ms){
        lpFeed(seen.lp,x)
        if((x.type===M.CHAIN_NEGATED||x.type===M.CHAIN_DISABLED)&&(size==null||x.chain_size===size))seen.negated=true
        if(x.type===M.ATTACK_DISABLED)seen.stopped=true
        if(on.attack?x.type===M.DAMAGE_STEP_END||x.type===M.NEW_PHASE||x.type===M.NEW_TURN:x.type===M.CHAIN_END)seen.done=true
      }
    })
    const kept=focus
    // Kody na polu rywala przed odpowiedzią, z tej samej kopii co po niej: w świecie planu zakryta karta nie zdradza tu swojej nazwy.
    const codes=v=>[...v.query(1,4),...v.query(1,8)].filter(Boolean).map(c=>c.code)
    try{
      focus=aimAt
      const before=f.value&&codes(f.value)
      let v=f.value&&f.next(response)
      for(let n=0;n<80&&v&&!v.over&&!seen.done;n++){
        const q=v.msg
        const r=q.player===1?autoRival(q):reflex(q,searchChoices(choices(q,deck)),true)?.response
        if(!r)break
        v=f.next(r)
      }
      if(!v)return null
      const count=(p,location)=>v.query(p,location).filter(Boolean).length
      const field=codes(v)
      return {...seen,mine:count(0,4),theirs:field.length,field,before,over:!!v.over}
    }catch{return null}finally{focus=kept;f.close()}
  }
  // Odpowiedź nowego AI: wartość tego, na co odpowiada, musi przekroczyć próg strategii; efekt musi pasować do sytuacji
  // (tekst: co neguje albo usuwa), a gdzie to tanie, kopia pojedynku w silniku potwierdza, że odpowiedź coś zmienia.
  function counterNew(m,legal,value,ask){
    const on=opening(value)
    if(!on)return null
    const s=stake(on,value)
    on.why=s.why
    const linkType=on.top?(card(on.top.code)||{}).type||0:0
    const source=ask?[m]:m.selects
    const fitting=source.map((c,index)=>{
      const text=effectText(c.code,c.location,c.description)
      const profile=replyProfile(text.text)
      const whole=profile.kind?profile:replyProfile((card(c.code)||{}).text)
      return {c,index,profile:whole,fits:replyFits(whole,{attack:!!on.attack,summon:!!on.summon,link:{type:linkType}})}
    }).filter(x=>x.fits)
    if(!fitting.length)return null
    // Zapas odpowiedzi obniża próg, zagrożenie życia znosi go całkiem.
    const mortal=on.attack&&s.value>=5
    const order=fitting.sort((a,b)=>on.attack?Number(b.profile.negAttack||b.profile.removes)-Number(a.profile.negAttack||a.profile.removes):Number(b.profile.negActivation)-Number(a.profile.negActivation))
    for(const x of order){
      const kind=x.profile.kind
      const limit=mortal?0:(on.attack?w.guard:kind==='negacja'?w.negate:w.remove)-Math.min(1,0.5*(fitting.length-1))
      if(s.value<limit){stats.held++;continue}
      const step=ask?legal.find(c=>c.response.yes):legal.find(c=>c.response.index===x.index)
      if(!step)continue
      // Jedyna pasująca odpowiedź czeka, gdy te same linie rywala aktywują później wyraźnie cenniejszą kartę, której ta odpowiedź sięga.
      // Nie czeka przy zapasie odpowiedzi, na ostatniej aktywacji linii, gdy sam tekst efektu jest wart zatrzymania ani przy kolejnej
      // aktywacji tej samej nazwy (model nie rozróżnia efektów jednej karty); atak tu nie trafia.
      if(on.top&&fitting.length===1&&s.text<SAVE_TEXT&&!on.top.again){
        const t=lineView(on,value,id=>reaches(x.profile,id))
        if(t&&!t.last&&t.later>=t.share+SAVE_MARGIN){
          stats.saved++
          mark('save',{code:on.top.code,share:t.share,later:t.later,next:t.next})
          continue
        }
      }
      if(fork&&checks<SIM_CHECKS&&elapsed()<turnMs){
        checks++
        stats.checks++
        const before=value.query(1,4).filter(Boolean).length+value.query(1,8).filter(Boolean).length
        const aimAt=on.attack?on.attack.sequence:null
        const a=trial(step.response,on,aimAt)
        let works=true
        if(a&&on.attack){
          const idlePass=ask?legal.find(c=>c.response.yes===false):legal.find(c=>c.response.index===null)
          const b=idlePass&&trial(idlePass.response,on,aimAt)
          if(b)works=a.stopped||a.lp[0]>b.lp[0]||a.mine>b.mine||a.theirs<b.theirs
        }else if(a&&on.top){
          // Odpowiedź na aktywację ma sens, gdy ją neguje albo zdejmuje z pola kartę, która ją aktywowała.
          const same=list=>list.filter(id=>id===on.top.code).length
          works=a.negated||a.over||same(a.field)<same(a.before)
        }
        else if(a&&on.summon&&x.profile.removes)works=a.theirs<before
        if(!works){stats.useless++;continue}
      }
      use(x.c,kind,on)
      return {step,off:true,against:on.code,why:on.why}
    }
    return null
  }
  // Cele: najcenniejsza jawna karta rywala (przy odpowiedzi na atak sam atakujący); z własnych kart (koszt) najmniej cenna.
  function aimed(m,legal){
    if(m.type===M.SELECT_SUM){const step=sumChoice(m,legal);return step?{step,off:true}:null}
    const done=legal.find(c=>m.type===M.SELECT_UNSELECT_CARD&&c.response.index===null)
    const value=step=>picked(m,step.response).reduce((sum,c)=>sum+(c.controller===1?worth(c)+(c.location===4&&c.sequence===focus?1e6:0):-worth(c)),0)
    const step=done??legal.map(s=>[value(s),s]).sort((a,b)=>b[0]-a[0])[0]?.[1]
    return step?{step,off:true}:null
  }
  // Czy po tej aktywacji ręka rywala staje się jawna: kopia pojedynku gra łańcuch do końca (rywal pasuje, AI odmawia reszty).
  // Wynik zależy od własnego pola AI (warunek efektu), nie od kart rywala.
  function reveals(response){
    let done=false
    const f=fork(ms=>{for(const x of ms)if(x.type===M.CHAIN_END||x.type===M.NEW_PHASE||x.type===M.NEW_TURN||x.type===M.WIN)done=true})
    try{
      let v=f.value&&f.next(response)
      for(let n=0;n<40&&v&&!v.over&&!done;n++){
        const q=v.msg
        const r=q.player===1?autoRival(q):reflex(q,searchChoices(choices(q,deck)),false)?.response
        if(!r)break
        v=f.next(r)
      }
      return !!v&&!v.over&&v.query(1,2).some(c=>c?.isPublic)
    }catch{return false}finally{f.close()}
  }
  // Wolne okno (pusty łańcuch): AI odwraca własną zakrytą kartę, która odsłania rękę rywala, gdy kopia pojedynku potwierdza, że ręka
  // staje się jawna (jedna próba na turę), i aktywuje efekt z deklaracją nazwy, gdy ma co zablokować. Oba tylko bez kosztu w tekście efektu.
  function scouting(m,legal,value){
    if(!insight||!fork||links.length)return null
    for(const step of legal){
      const r=step.response
      if(m.type===M.SELECT_CHAIN?r.index==null:m.type!==M.SELECT_IDLECMD||r.action!==5)continue
      const c=picked(m,r)[0],d=c&&card(c.code)
      if(!d||c.controller!==0)continue
      const effect=effectText(c.code,c.location,c.description).text,head=effect.split(';')[0]
      if(SCOUT_COST.test(head.includes(':')?head.slice(head.indexOf(':')+1):head))continue
      if(c.location&8&&c.position&10){
        if(!revealsHand(d.text)||flipTried===turn||value.query(1,2).some(x=>x?.isPublic))continue
        flipTried=turn
        if(!reveals(r))continue
        flipping=c.code
        stats.scanFlips++
        return {step,off:true}
      }
      if(declaresName(effect)&&nameChoice(value,()=>true)){stats.scanActs++;return {step,off:true}}
    }
    return null
  }
  // Pytanie o efekt przy odwracaniu karty z deklaracją nazwy: zgoda tylko wtedy, gdy AI już zna rękę rywala i ma co zablokować;
  // inaczej deklaracja czeka na następne okno, w którym ręka jest jawna.
  function flipAsk(m,legal,value){
    if(!insight||m.type!==M.SELECT_EFFECTYN||!flipping||m.code!==flipping)return null
    const yes=openHand(value).length>0&&!!nameChoice(value,()=>true)
    const step=legal.find(c=>c.response.yes===yes)
    return step?{step,off:true}:null
  }
  function react(m,value){
    if(current)leave('turn-end')
    const legal=options(m,value)
    const open=()=>opening(value)
    const flip=flipAsk(m,legal,value)
    if(flip)return flip
    if(m.type===M.SELECT_CHAIN){
      const hit=counter(m,legal,value)
      if(hit)return hit
      const look=scouting(m,legal,value)
      if(look)return look
      if(!links.length)summoned=null
      const step=m.forced?legal[0]:legal.find(c=>c.response.index===null)
      return step&&{step,off:true}
    }
    if(m.type===M.SELECT_EFFECTYN){
      if(!baseline){
        const hit=counterNew(m,legal,value,true)
        if(hit)return hit
        // Własny efekt opcjonalny, który nie jest negacją ani usuwaniem (np. efekt po zniszczeniu), AI przyjmuje.
        const mineOnly=!replyProfile(effectText(m.code,m.location,m.description).text).kind
        const step=legal.find(c=>c.response.yes===mineOnly)
        return step&&{step,off:true}
      }
      const on=open(),kind=on?.why&&kindOf(m)
      if(kind)use(m,kind,on)
      const step=legal.find(c=>c.response.yes===!!kind)
      return step&&{step,off:true,...(kind?{against:on.code,why:on.why}:{})}
    }
    if(m.type===M.SELECT_YESNO){const step=legal.find(c=>c.response.yes===false);return step&&{step,off:true}}
    if(m.type===M.SELECT_CARD||m.type===M.SELECT_UNSELECT_CARD||m.type===M.SELECT_TRIBUTE||m.type===M.SELECT_SUM){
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
      if(!starts)return null
      if(old)return adopt(value.msg,opening,[],true)===false?'invalid-line':null
      // Nowe AI wybiera linię w Main Phase po wartości pola z kopii pojedynku; uszkodzony zapis najwyżej ocenianej linii nadal zatrzymuje sesję.
      const top=ranked(opening,library)[0]
      if(!top){reason='no-line';return null}
      return plan(top)?null:'invalid-line'
    },
    move(m,value){
      const start=began=now()
      if(own&&dealt!==turn){
        dealt=turn
        const hand=value.hand(0),best=Math.max(-1,...ranked(hand,library).map(l=>l.score??0))
        potential.set(turn,best)
        mark('hand',{hand,best})
      }
      if(insight){
        // Ręka rywala jawna według silnika: wpis mówi tylko, że AI ją widzi (to jawne także dla rywala), nic o planie AI.
        const seen=value.query(1,2).filter(c=>c?.isPublic).length
        if(seen&&!sighted){thoughts.push({label:'AI widzi Twoją odkrytą rękę • kart: '+seen,scan:true});stats.scanSights++}
        if(seen&&sightTurn!==turn){sightTurn=turn;stats.scanTurns++}
        sighted=seen>0
      }
      const move=own?(baseline?decide:decideNew)(m,value):react(m,value)
      if(m.type===M.ANNOUNCE_CARD&&move?.step?.response?.card){
        stats.scanDeclares++
        if(scans.length<400)scans.push({turn,own,code:move.step.response.card,seen:openHand(value).length})
      }
      if(shield&&move?.step&&m.type===M.SELECT_POSITION){
        const r=defend(m,move.step.response)
        if(r!==move.step.response){move.step={...move.step,label:'Pozycja DEF',response:r};stats.guardDefense++}
      }
      made++
      if(own&&m.type===M.SELECT_IDLECMD&&phase===4&&move?.step.response.action>=6){
        const b=value.snapshot()
        mark('end',{to:move.step.response.action,summons:m.summons.length,activates:m.activates.length,special:m.special_summons.length,sets:m.spell_sets.length,hand:value.hand(0).length,
          made,ms:spent+now()-start,tired:made>cap?'decisions':elapsed()>turnMs?'time':null,planned,searches,extra,board:b,
          ...(baseline?{}:(({plan,mine,theirs})=>({bp:!!m.to_bp,moves:plan.moves.length,gain:Math.round(plan.score*100)/100,lethal:plan.lethal,mine:mine.length,theirs:theirs.length}))(strikes(null,value,true)))})
      }
      // slowest: najdłuższa własna tura (suma czasu decyzji), do sprawdzenia limitu czasu tury w pomiarach.
      const took=now()-start
      spent+=took
      if(own){stats.ms+=took;stats.slowest=Math.max(stats.slowest,spent)}
      if(move&&!move.off){
        if(current?.search){move.line=null;move.search=true}
        else{
          move.line=lines.indexOf(current)
          // Plan tury bez linii wiodącej to sekwencja z samego przeszukiwania.
          if(current?.line===NO_LINE)move.search=true
        }
      }
      return move
    },
    stop(why){if(current)leave(why)},
    cursor:()=>({line:current?.search?-1:lines.indexOf(current),executed:current?.search?null:current?.executed??null}),
    lines:()=>lines.map(l=>({line:l.line,executed:l.executed,skipped:l.skipped,total:l.plan.length,end:l.end,turn:l.turn,...(l.whole?{plan:true}:{})})),
    // Licznik do podsumowania tury: plan tury (z przeliczeniami) albo pierwsza linia tej tury; null, gdy AI nie grało ani planu, ani linii.
    progress(t){
      const mine=lines.filter(l=>l.turn===t),drafts=mine.filter(l=>l.whole),list=drafts.length?drafts:mine.slice(0,1)
      if(!list.length)return null
      const executed=list.reduce((sum,l)=>sum+l.executed,0)
      return {plan:drafts.length>0,executed,total:executed-list.at(-1).executed+list.at(-1).plan.length,again:Math.max(0,drafts.length-1)}
    },
    first:()=>lines[0],
    reason:()=>reason,
    replies:()=>replies.map(r=>({...r})),
    // Wpisy o zmianie decyzji przez jawne interakcje rywala, od poprzedniego odczytu.
    thoughts:()=>thoughts.splice(0),
    // Deklaracje nazw tej strony: tura, czy własna, zadeklarowany kod (jawny) i ile kart ręki rywala było wtedy jawnych. Tylko pomiary.
    scans:()=>scans.map(x=>({...x})),
    trace:()=>trace.slice(),
    potential:t=>potential.get(t)??null,
    // Zapis wyboru linii w pierwszej własnej turze (self-play): ręka, kandydaci z oceną AI, wybór AI i wybór zagrany. Tylko pomiary.
    choice:()=>chosen&&{...chosen,h:chosen.h.slice(),c:chosen.c.map(x=>x.slice())},
    stats:()=>({...stats})
  }
}

// first: kto gra turę 1 ('ai' domyślnie, 'player' albo 'random' z ziarna).
// strategy: 'auto' (z profilu talii i biblioteki) albo nazwa strategii z sim-ai.js; level: budżet przeszukiwania na turę.
// baseline: AI gra polityką z wersji 3edfd53 (punkt odniesienia w pomiarach). previous: budowanie pola jak w wersji 4510f1c (drugi punkt odniesienia).
// rival: zamiast gracza druga strona to drugie AI ({library, strategy, level, baseline}); wtedy gra nie zatrzymuje się na pytaniach do gracza.
// wary (domyślnie włączone): w symulacjach własnej tury AI zakłada, że gracz użyje jawnych interakcji w najgorszym dla AI momencie (false: gracz w symulacjach pasuje, do porównań).
// placed: scenariusz startowy, karty położone w strefach przed rozdaniem [{code, player (0 AI, 1 gracz), location, sequence, position}].
// whole (domyślnie włączone): tura budowania pola zaczyna się od planu na całej ręce (false: linia, potem dogrywanie, do porównań).
// notify({kind:'plan',ms,again}): wywoływane tuż przed planowaniem tury, żeby interfejs mógł to pokazać, zanim worker zacznie liczyć.
// untimed: przeszukiwania AI kończy tylko limit rozgrywek i decyzji (testy powtarzalne niezależnie od zegara); now podany razem
// z untimed jest zegarem wirtualnym czasu myślenia (bez niego zegar stoi).
// watch(messages, snapshot): obserwator komunikatów silnika i pola (strona 0 = AI) do zapisu gry; tylko pomiary, nie postMessage.
// shuffle: wersja tasowania talii z ziarna (trials.js). 1 (domyślnie): rozdania jak dotąd, te same dla tych samych ziaren
// w testach i zapisanych pomiarach; 2: rzetelne tasowanie dla nowych treningów i pomiarów (studio-worker.js, sim-duel.js).
// reuse (włączają worker treningu i self-play): kopia pojedynku z pamięci silnika zamiast odtwarzania historii (gdy są zapasowe rdzenie,
// engine.js spareCores; bez nich i po błędzie kopii AI odtwarza historię) i skompilowane linie wspólne dla gier w tym samym wątku.
// Bez zegara (untimed) wynik gry jest ten sam, tylko szybciej.
// fair (domyślnie włączone): AI planuje w świecie, który nie zdradza kolejności jego talii, przyszłych losowań ani ukrytych kart gracza
// (plan-world.js); false: kopie wierne, tylko do porównań ze starszą wersją. rival.fair / rival.reuse: to samo dla drugiego AI.
// stack(talia AI, talia gracza): tylko testy, zmienia kolejność obu talii po tasowaniu. brain / rival.brain: tylko porównania wersji (ai-match.js),
// inna implementacja decyzji jednej strony.
// learned (domyślnie wyłączone): raport talii w wersji 2 (report.js) talii AI (zgodność talii sprawdza wywołujący, selfplay.js); AI dolicza nauczoną wartość linii przy wyborze
// linii z biblioteki i nauczoną wartość zgrubnego pola końca pierwszej własnej tury (learn.js). rival.learned: to samo dla drugiego AI.
// learn: 1 (domyślnie, dodatek do oceny z etapu 3) albo 2 (learned z raportu w wersji 3: wybór linii w pierwszej własnej turze z tabeli
// (rola, cechy ręki, linia) spośród CHOICE_N najlepszych kandydatów). explore ({p, n}, tylko self-play): z prawdopodobieństwem p wybór losowy
// spośród n najlepszych kandydatów w pierwszej własnej turze, los z ziarna gry. guard (domyślnie wyłączone): model ryzyka OTK z informacji
// jawnych w ocenie własnego pola i obrona potworami przywoływanymi w turze bez własnej Battle Phase. rival.learn / explore / guard: to samo dla drugiego AI.
// endPhase (domyślnie włączone): w End Phase własnej tury AI rozważa opcjonalne efekty i odtwarza końcówkę linii do końca tury (false: odmawia wszystkiego, do porównań).
// scan (domyślnie włączone): AI aktywuje własne efekty odsłaniające rękę gracza (np. Mind Scan, gdy spełnia warunki), korzysta z ręki oznaczonej przez silnik jako jawna
// i deklaruje nazwę karty, której blokada najbardziej psuje najlepszą linię gracza (false: zachowanie sprzed zmiany, do porównań). scout: wiedza AI o ARCHETYPIE talii
// gracza (scout.js scoutModel: linie biblioteki tej talii i choke pointy z analizy); bez niej AI wybiera starter z jawnej ręki według tekstu. Gdy drugą stroną jest AI
// i scout nie podano, model powstaje z biblioteki rywala (false: bez modelu). rival.scan / rival.scout: to samo dla drugiego AI (model talii AI).
export function createTraining({ai,player,seed,library,turns=1,first='ai',rival=null,strategy='auto',level='normal',baseline=false,previous=false,wary=true,placed=null,now=Date.now,whole=true,notify=null,untimed=false,endPhase=true,shuffle:version=1,watch=null,reuse=false,learned=null,learn=1,explore=null,guard=false,own=true,attackTargets=false,scan=true,scout=null,fair=true,stack=null,brain:mind=createBrain}){
  // own:false = „AI używa własnych combo” wyłączone: biblioteka bez własnych combo (tylko linie solvera).
  if(Array.isArray(library)&&own===false)library=library.filter(l=>!isOwn(l))
  if(Array.isArray(rival?.library)&&rival.own===false)rival={...rival,library:rival.library.filter(l=>!isOwn(l))}
  if(!Number.isSafeInteger(seed)||seed<0||seed>0xffffffff||!Array.isArray(library)||!Number.isInteger(turns)||turns<1||turns>200||!['ai','player','random'].includes(first)
    ||strategy!=='auto'&&!STRATEGIES[strategy]||!LEVELS[level]||!SHUFFLES.includes(version)||![1,2].includes(learn)||![1,2].includes(rival?.learn??1))throw Error('invalid-settings')
  for(const x of [explore,rival?.explore])if(x&&!(x.p>=0&&x.p<=1&&Number.isInteger(x.n??CHOICE_N)&&(x.n??CHOICE_N)>=1&&(x.n??CHOICE_N)<=10))throw Error('invalid-settings')
  for(const deck of [ai,player])if(!Array.isArray(deck?.main)||deck.main.length<5||!Array.isArray(deck.extra))throw Error('invalid-deck')
  const main=ai.main.slice(),opponentDeck=player.main.slice()
  // Talia gracza: w wersji 1 ziarno seed^0x12345678, w wersji 2 osobny strumień tego samego ziarna.
  if(version===1){shuffle(main,seed);shuffle(opponentDeck,seed^0x12345678)}
  else{shuffle(main,seed,version);shuffle(opponentDeck,seed,version,1)}
  stack?.(main,opponentDeck)
  const starter=firstTurn(first,seed),swap=starter==='player'
  // Właściciel karty z bieżącego stanu silnika; zakryta karta AI bez zapytania (gracz widzi tylko jej położenie).
  const ownerOf=c=>c.controller===0&&concealed(c)||!last?.query?undefined:sideOwners(last.query)(c)
  const chain=[],track=stepTracker(0,ownerOf),mine=stepTracker(1,ownerOf),motion=motionRecorder(M),log=[],stops=[],unhandled=new Map(),lp=[8000,8000],history=[]
  let ended=false,waiting=null,asked=null,wrapAsked=null,serial=0,phase=null,started=false,resume=null,issue=null,last=null,final=null
  let fault=null,turn=0,active=null,winner=null,built=null,gave=false,played=false,recap=0,solving=0
  // battle: trwający atak (miejsca, bez kodów), czy zaczął się Damage Step i czy AI coś w tej walce zrobiło (reacted); ending: dokąd AI właśnie przechodzi z fazy albo tury;
  // forced: jedyna legalna odpowiedź gracza, wysłana bez pytania; autoZone: strefa zajęta w ten sposób, do pokazania przy następnym pytaniu;
  // ready: efekty, które gracz mógł aktywować przed swoim atakiem; now w battle: jest też taki, który działa dopiero teraz;
  // drew: AI dobrało albo dodało kartę z talii od ostatniego okna łańcucha gracza (poza Draw Phase).
  let battle=null,battles=0,ending=null,forced=null,autoZone=null,drew=false,ready=new Set()
  // Karty AI, które gracz widział w tej grze przy aktywacji (kod → ile razy): skróty przy deklaracji nazwy.
  const aiShown=new Map()
  // Kody kart AI, które były w tej grze jawne dla gracza: od nich zależy, czy widok gracza może nazwać linię po kartach otwarcia.
  const aiPublic=new Set()
  // Karty Extra Decku AI, które stały się jawne: wyszły z niego odkryte na pole, na cmentarz albo do odkrytych wygnanych,
  // albo wróciły do niego z jawnego miejsca. Tylko je gracz widzi w podglądzie Extra Decku AI.
  const aiExtra=new Set()
  // Miejsca w ręce AI z kartami pokazanymi graczowi jednorazowo (CONFIRM_CARDS): karta zostaje „widziana”, dopóki nie opuści
  // ręki albo ręka nie zostanie przetasowana (SHUFFLE_HAND). Stała jawność ręki przychodzi osobno, z zapytania silnika (isPublic).
  let aiSeen=new Set()
  // Kody kart, które właśnie weszły do ręki AI w bieżącym łańcuchu: ich pokazanie (potwierdzenie wyszukanej karty) opisuje już
  // sam krok wyszukania, więc nie dostaje osobnego wpisu w przebiegu.
  const aiFresh=new Set()
  // stage: karty w strefach potworów przy ostatniej decyzji (kod, pozycja, ATK, DEF), do opisu ataku. fight: numer wpisu trwającego ataku.
  // linked: ogniwo jest właśnie aktywowane, więc zapłacone LP to jego koszt. bait: opis wabienia, który czeka na koniec łańcucha.
  // forming: potwór z Extra Decku wybrany w bieżącym ogniwie, zanim silnik zapyta o jego materiały.
  let stage=null,fight=null,lives=0,linked=false,bait=null,forming=null
  const put=(label,meta)=>log.push({label,note:null,cards:[],meta:{line:null,phase,turn,open:true,event:true,...meta}})
  // Karta w walce po stronie gracza: zakryty potwór AI bez kodu i bez statystyk.
  const fighter=x=>{
    const c=stage?.[x.controller]?.[x.sequence],down=!!(c?.position&10),own=x.controller===1
    return {p:x.controller,at:x.sequence,c:c&&(!down||own||c.isPublic)?c.code:0,pos:c?.position??0,...(c&&(!down||own)?{atk:c.attack,def:c.defense}:{})}
  }
  // Zmiana LP trafia do wpisu trwającego ataku albo dostaje własny wpis z kartą, która ją spowodowała.
  function life(p,next,kind){
    const d=next-lp[p]
    lp[p]=next
    if(!d)return
    const x={p,d,left:next,n:++lives},open=fight!=null&&battle?.damage&&!solving&&!linked&&kind==='damage'?log[fight].meta.fight:null
    if(open){(open.lp??=[]).push(x);return}
    const by=solving?chain[solving-1]:kind==='cost'?chain.at(-1):null
    put((p?'Ty':'AI')+' '+(d<0?'−':'+')+Math.abs(d)+' LP • zostaje '+next,{lp:{...x,k:kind},codes:by?[by.code]:[],...(by?{sides:[by.player]}:{})})
  }
  function unknown(m,rival){
    const response=defaults(m)
    if(!response)return null
    const type=M[m.type]
    unhandled.set(type,(unhandled.get(type)||0)+1)
    log.push({label:'nieobsłużone: '+type+' • odpowiedź domyślna',note:null,cards:[],meta:rival?{rival:true,codes:[],phase,turn,system:true}:{line:null,phase,turn,system:true}})
    return response
  }
  const setup={sides:[{...ai,main},{...player,main:opponentDeck}],seed,turns,swap,placed}
  // Co każda strona wie o położeniu ukrytych kart, z komunikatów przy stole.
  const sight=cardSight([ai,player].map(d=>({1:d.main.length,64:d.extra.length}))),forks={copied:0,replayed:0,worlds:0,lost:0,blind:0,broken:0}
  // answered: odpowiedzi każdej strony. Numer świata liczymy z własnych: liczba pytań do rywala zdradza, czy trzyma w ręce coś do zagrania.
  const answered=[0,0]
  // Świat planu strony viewer w bieżącej decyzji: ziarno z ziarna gry i numeru jej decyzji, więc wszystkie próby jednej decyzji widzą to samo,
  // a kopia i odtworzenie dają ten sam świat. k: numer świata; 0 to świat planu,
  // kolejne służą do sprawdzenia gotowego planu. null, gdy pytanie wskazuje karty z talii tej strony albo jej własny efekt
  // jest w trakcie rozpatrywania: skrypt trzyma już karty z talii, więc nie wolno ich podmienić, a z prawdziwym układem kopia by go zdradzała. AI decyduje wtedy z reguł.
  function worldOf(viewer,k=0){
    const m=last.msg,busy=!!solving&&chain[solving-1]?.player===viewer||[m.selects,m.select_cards,m.unselect_cards,m.cards].some(list=>list?.some(c=>c.location===1&&c.controller===viewer))
    if(busy)return null
    return {viewer,knows:(...at)=>sight.knows(viewer,...at),seed,stream:WORLDS+2*answered[viewer]+viewer+k*WORLD_STEP,check:k>0,idle:m.type===M.SELECT_IDLECMD}
  }
  // Kopia pojedynku w bieżącym stanie: z pamięci silnika (copy, gdy jest wolny zapasowy rdzeń) albo nowy pojedynek z tym samym ziarnem,
  // który dostaje wszystkie dotychczasowe odpowiedzi; jego koszt rośnie z długością gry. listener słyszy dopiero komunikaty po odtworzeniu.
  // world: świat planu; null daje wierną kopię, tylko dla pytań gracza (attackPaths, accepts).
  function fork(listener,world=null,copy=reuse){
    return copy&&forks.broken<BROKEN_COPIES&&copied(listener,world)||replayed(listener,world)
  }
  function replayed(listener,world,apart=false){
    forks.replayed++
    let live=false
    const again=openTable({...setup,apart},messages=>{if(live)listener?.(messages)})
    let value=again.next()
    for(const r of history){
      if(!value||value.over)break
      value=again.next(r)
    }
    // Bez świata planu AI nie symuluje wcale: gra dalej z reguł, zamiast korzystać z prawdziwego układu.
    if(world)try{again.arrange(world)}catch{forks.lost++;value=null}
    live=true
    return {value,next:r=>value&&again.next(r),close:()=>again.close()}
  }
  // Kopia z pamięci. Gdy silnik w niej padnie, ta sama próba idzie dalej w pojedynku odtworzonym z historii: dostaje odpowiedzi dane już kopii,
  // a listener nie słyszy drugi raz tego, co z niej usłyszał. Odtworzenie idzie w zapasowym rdzeniu, żeby powtórny błąd nie tknął prawdziwej gry.
  // Błąd skryptu karty i odrzucona odpowiedź to zwykły wynik próby: odtworzenie dałoby to samo.
  function copied(listener,world){
    let heard=0
    let run=table.twin(messages=>{heard++;listener?.(messages)},world)
    if(!run)return null
    forks.copied++
    const sent=[]
    let whole=true
    return {value:run.next(),close:()=>run.close(),next(r){
      try{return run.next(r)}
      catch(e){
        if(!whole||!(e instanceof WebAssembly.RuntimeError))throw e
        whole=false
        forks.broken++
        run.close()
        let skip=heard
        run=replayed(messages=>{if(skip)skip--;else listener?.(messages)},world,true)
        for(const x of sent)run.next(x)
        return run.next(r)
      }finally{if(whole)sent.push(r)}
    }}
  }
  // Kopia dla AI strony viewer (options: fair, reuse tej strony).
  const forkFor=(viewer,{fair,reuse})=>(listener,k)=>{
    const world=fair?worldOf(viewer,k):null
    if(fair&&!world){forks.blind++;return {value:null,next:()=>null,close(){}}}
    if(world)forks.worlds++
    return fork(listener,world,reuse)
  }
  const flipFork=raw=>(listener,k)=>{
    const f=raw(listener&&(ms=>listener(mirror(ms))),k)
    return {value:f.value&&flipView(f.value),next(r){const v=f.next(mirror(r));return v&&flipView(v)},close:f.close}
  }
  // Strategia: wybrana ręcznie albo rozpoznana z profilu talii i biblioteki linii.
  const choose=(deck,lines,wanted)=>{
    const auto=pickStrategy(deckProfile(deck,lines))
    return wanted&&wanted!=='auto'?{id:wanted,name:STRATEGIES[wanted].name,auto:false,reason:'wybór ręczny',found:auto.id}:{id:auto.id,name:auto.name,auto:true,reason:auto.reason,found:auto.id}
  }
  const plan=choose(ai,library,strategy),rivalPlan=rival&&choose(player,rival.library??[],rival.strategy)
  const brain=mind({deck:ai,library,unknown:m=>unknown(m,false),baseline,previous,strategy:plan.id,level,fair,fork:forkFor(0,{fair,reuse}),wary,now,whole,notify,untimed,endPhase,reuse,learned,learn,explore:explore&&{...explore,seed,stream:0},shield:!!guard,scan,scout:scout===false?null:scout??(rival?scoutModel(rival.library??[]):null)})
  const rivalFair=rival?.fair??fair,rivalReuse=rival?.reuse??reuse
  const other=rival&&(rival.brain??createBrain)({deck:player,library:rival.library??[],unknown:m=>unknown(m,true),baseline:!!rival.baseline,previous:!!rival.previous,strategy:rivalPlan.id,level:rival.level??level,fair:rivalFair,fork:flipFork(forkFor(1,{fair:rivalFair,reuse:rivalReuse})),wary:rival.wary??wary,now,whole:rival.whole??whole,untimed,endPhase:rival.endPhase??endPhase,reuse:rivalReuse,learned:rival.learned??null,learn:rival.learn??1,explore:rival.explore&&{...rival.explore,seed,stream:1},shield:!!rival.guard,scan:rival.scan??scan,scout:rival.scout===false?null:rival.scout??scoutModel(library)})
  // Wpisy AI o decyzji zmienionej przez jawne interakcje gracza: wymieniają tylko jawne karty.
  // Wpis o planie tury (plan:true) podaje tylko liczbę decyzji i liczbę sprawdzonych rozgrywek (bez czasu: przebieg jest powtarzalny).
  const drain=()=>{
    for(const t of brain.thoughts()){
      if(t.plan)log.push({label:t.label,note:null,cards:[],meta:{line:null,phase,turn,open:true,drafted:true,runs:t.runs}})
      // Wpis o odkrytej ręce gracza: sam fakt, że AI ją widzi (jawne dla obu stron), bez kart i bez planu AI.
      else if(t.scan)log.push({label:t.label,note:null,cards:[],meta:{line:null,phase,turn,open:true,thought:true,scan:true}})
      // Wpis o End Phase mówi tylko, że AI aktywuje efekty albo odtwarza końcówkę linii; karty pokazują dopiero same decyzje.
      else if(t.end)log.push({label:t.label,note:null,cards:[],meta:{line:null,phase,turn,open:true,thought:true,ep:true}})
      else{
        // Wabienie wyszłoby na jaw w chwili, gdy gracz decyduje, czy odpowiedzieć, więc jego opis czeka na koniec łańcucha.
        const e={label:t,note:null,cards:[],meta:{line:null,phase,turn,open:true,thought:true}}
        if(/^AI wabi /.test(t)&&chain.length)bait=e
        else log.push(e)
      }
    }
  }
  // Zapis pojedynku po fakcie (self-play): pełne komunikaty i pole obu stron idą tylko do obserwatora, nic nie wraca do AI.
  const table=openTable(setup,(messages,snapshot)=>{
    watch?.(messages,snapshot)
    // Przed track.feed: od tego miejsca zapis kopiuje arena online (sites/arena-src/human.mjs), a ona nie zna świata planu.
    sight.feed(messages)
    track.feed(messages)
    motion.feed(messages)
    // Drugi opis kroków liczony od strony gracza: jego podpowiedzi i jego ogniwa łańcucha.
    mine.feed(messages.map(m=>m.type===M.HINT?{...m,player:1-m.player}:m.type===M.CHAINING?{...m,triggering_controller:1-m.triggering_controller}:m))
    brain.feed(messages)
    drain()
    other?.feed(mirror(messages))
    for(const m of messages){
      if(m.type===M.NEW_TURN){
        turn++
        active=m.player
        if(active===0)played=true
      }
      if(m.type===M.NEW_PHASE){phase=m.phase;battle=null;drew=false}
      if(phase!==1&&(m.type===M.DRAW&&m.player===0||m.type===M.MOVE&&m.from.controller===0&&m.from.location===1&&m.to.controller===0&&m.to.location===2)){
        drew=true
        if(battle)battle={...battle,reacted:true}
      }
      if(battle&&(m.type===M.CHAINING&&m.triggering_controller===0||(m.type===M.SUMMONING||m.type===M.SPSUMMONING)&&m.controller===0))battle={...battle,reacted:true}
      if(m.type===M.ATTACK){
        const at=x=>[x.controller,x.location,x.sequence]
        battle={id:++battles,from:at(m.card),to:m.target?.location?at(m.target):null,damage:false}
      }
      if(m.type===M.DAMAGE_STEP_START&&battle)battle={...battle,damage:true,reacted:false}
      if(m.type===M.ATTACK){
        if(fight!=null&&log[fight].meta.phase!==phase)fight=null
        const i=log.findLastIndex(e=>e.meta.turn===turn&&/^Atak · /.test(e.label)),own=log[i]?.meta,t=m.target?.location?fighter(m.target):null
        // Nowy cel tego samego ataku (silnik pozwala go wybrać ponownie) zostaje w tym samym wpisie.
        if(fight!=null&&fight!==i)log[fight].meta.done=true
        if(own&&!own.done&&own.phase===phase){own.fight={by:m.card.controller,a:fighter(m.card),t};fight=i}
        else{put('Atak',{fight:{by:m.card.controller,a:fighter(m.card),t}});fight=log.length-1}
      }
      if(fight!=null){
        const f=log[fight].meta.fight,near=(x,at)=>x&&x.p===at.controller&&x.at===at.sequence&&at.location===4
        if(m.type===M.POS_CHANGE&&near(f.t,m)&&m.position&5){f.t.pos=m.position;f.t.c=m.code}
        if(m.type===M.BATTLE){
          f.hit=true
          Object.assign(f.a,{atk:m.card.attack,def:m.card.defense})
          if(f.t&&m.target)Object.assign(f.t,{atk:m.target.attack,def:m.target.defense,pos:m.target.position||f.t.pos})
        }
        if(m.type===M.MOVE&&m.reason&0x20)for(const x of [f.a,f.t])if(near(x,m.from)){x.dead=true;x.c||=m.card}
        if(m.type===M.ATTACK_DISABLED)f.stopped=true
      }
      if([M.DAMAGE_STEP_END,M.ATTACK_DISABLED,M.NEW_PHASE,M.NEW_TURN].includes(m.type)&&fight!=null){log[fight].meta.done=true;fight=null}
      if(m.type===M.DAMAGE_STEP_END||m.type===M.ATTACK_DISABLED)battle=null
      if([M.NEW_PHASE,M.NEW_TURN,M.CHAINING,M.SUMMONING,M.SPSUMMONING,M.ATTACK].includes(m.type))ending=null
      if(m.type===M.CHAINING){
        chain.push({player:m.triggering_controller,code:m.code})
        linked=true
        if(m.triggering_controller===0){aiShown.set(m.code,(aiShown.get(m.code)||0)+1);aiPublic.add(m.code)}
      }
      // Jawne karty AI: odkryte na polu, na cmentarzu, wśród odkrytych wygnanych albo dodane z talii do ręki.
      if((m.type===M.SUMMONING||m.type===M.SPSUMMONING||m.type===M.FLIPSUMMONING)&&m.controller===0&&m.position&5)aiPublic.add(m.code)
      if(m.type===M.POS_CHANGE&&m.controller===0&&m.position&5)aiPublic.add(m.code)
      if(m.type===M.MOVE&&m.card&&(m.from.controller===0||m.to.controller===0)){
        const to=m.to
        if(to.location&16||to.location&44&&to.position&5||m.from.controller===0&&to.controller===0&&m.from.location===1&&to.location===2)aiPublic.add(m.card)
        const open=at=>!!(at.location&16||at.location&44&&at.position&5)
        if(m.from.controller===0&&m.from.location&64&&open(to)||to.controller===0&&to.location&64&&open(m.from))aiExtra.add(m.card)
      }
      if(m.type===M.MOVE&&m.from.controller===0&&m.from.location===2&&aiSeen.size)aiSeen=new Set([...aiSeen].filter(s=>s!==m.from.sequence).map(s=>s>m.from.sequence?s-1:s))
      if(m.type===M.MOVE&&m.card&&m.to.controller===0&&m.to.location===2&&m.from.location!==2)aiFresh.add(m.card)
      if(m.type===M.SHUFFLE_HAND&&m.player===0){aiSeen.clear();aiFresh.clear()}
      if(m.type===M.CHAIN_END)aiFresh.clear()
      if(m.type===M.CONFIRM_CARDS&&m.player===1){
        const shown=m.cards.filter(c=>c.controller===0&&c.location===2&&c.code)
        for(const c of shown){aiSeen.add(c.sequence);aiPublic.add(c.code)}
        const cards=shown.filter(c=>!aiFresh.has(c.code))
        if(cards.length)log.push({label:'AI pokazuje '+(cards.length>1?'karty':'kartę')+' z ręki · '+cards.map(c=>name(c.code)).join(' + '),note:null,cards:[],meta:{line:null,phase,turn,open:true,reveal:true,codes:cards.map(c=>c.code)}})
      }
      if(m.type===M.CHAINED)linked=false
      if(m.type===M.BECOME_TARGET&&chain.length){
        const top=chain.at(-1)
        top.targets=[...(top.targets||[]),...m.cards.map(c=>({at:[c.controller,c.location,c.sequence]}))]
        // Wybory z tej aktywacji wskazały cele: w przebiegu nie mogą brzmieć jak wykonany efekt.
        for(let i=log.length-1;i>=0&&!log[i].meta.event&&'sr'.includes(log[i].note?.k||'-')&&log[i].note.e?.[4]===0&&!log[i].note.mv&&log[i].note.h!==526&&!([1,2,64].includes(log[i].note.z));i--)log[i].meta.target=true
      }
      if(m.type===M.CHAIN_SOLVING){solving=m.chain_size;linked=false;forming=null}
      if(m.type===M.CHAIN_SOLVED){solving=0;forming=null}
      // Negacja ogniwa: silnik zgłasza ją w trakcie rozpatrywania ogniwa, które neguje (np. Ash Blossom); efekt ciągły
      // (np. Mind Scan) nie ma takiego ogniwa, wtedy wpis mówi tylko, co zostało zanegowane. Obie karty są jawne (aktywowane).
      if((m.type===M.CHAIN_NEGATED||m.type===M.CHAIN_DISABLED)&&chain[m.chain_size-1]){
        const hit=chain[m.chain_size-1],by=solving&&solving!==m.chain_size?chain[solving-1]:null
        log.push({label:(m.type===M.CHAIN_NEGATED?'Aktywacja zanegowana':'Efekt zanegowany')+' · '+name(hit.code)+(by?' · przez '+name(by.code):''),note:null,cards:[],
          meta:{line:null,phase,turn,open:true,event:true,negate:true,stop:m.type===M.CHAIN_NEGATED?'activation':'effect',codes:by?[hit.code,by.code]:[hit.code],sides:by?[hit.player,by.player]:[hit.player]}})
      }
      if(m.type===M.CHAIN_END){
        chain.length=0;solving=0;linked=false
        if(bait){log.push(bait);bait=null}
      }
      if(m.type===M.DAMAGE)life(m.player,Math.max(0,lp[m.player]-m.amount),'damage')
      if(m.type===M.PAY_LPCOST)life(m.player,Math.max(0,lp[m.player]-m.amount),'cost')
      if(m.type===M.RECOVER)life(m.player,lp[m.player]+m.amount,'gain')
      if(m.type===M.LPUPDATE&&Number.isFinite(m.lp))life(m.player,m.lp,'set')
      if(m.type===M.WIN)winner=m.player
    }
  })
  // Pole widziane przez gracza: zakryte karty AI bez kodu; ręka, talia i Extra Deck AI tylko jako liczby.
  // Wyjątek zgłasza silnik: karta z isPublic (efekt typu EFFECT_PUBLIC każe rywalowi grać z odkrytą ręką i pozwala oglądać
  // jego zakryte karty) jest jawna, dopóki silnik tak ją oznacza. cards: ręka AI po miejscach (0 = ukryta), peek: 1 jawna
  // efektem, 2 pokazana jednorazowo („widziana”), 0 ukryta. you.open: które karty ręki gracza są jawne dla AI.
  function look({query,hand}){
    const side=p=>{
      const cards=location=>query(p,location).filter(Boolean)
      const secret=c=>!p&&c.position&10&&!c.isPublic
      const slots=location=>query(p,location).map(c=>c?[secret(c)?0:c.code,c.position]:null)
      const held=cards(2),peek=held.map((c,i)=>c.isPublic?1:!p&&aiSeen.has(i)?2:0)
      return {m:slots(4),s:slots(8),grave:cards(16).map(c=>c.code),banished:cards(32).map(c=>secret(c)?0:c.code),
        hand:held.length,deck:cards(1).length,extra:cards(64).length,...(p?{open:peek.map(Boolean)}:{cards:held.map((c,i)=>peek[i]?c.code:0),peek})}
    }
    // st: statystyki odkrytych kart na polu (boardStats); zakryta karta żadnej strony ich nie ma.
    const st=boardStats([0,1].map(p=>({m:query(p,4,boardFlags()),s:query(p,8,boardFlags())})),card)
    // x: własny Extra Deck gracza w kolejności silnika (indeks = numer karty w strefie 64); xseen: jawne karty Extra Decku AI.
    return {ai:{...side(0),st:st[0],xseen:[...aiExtra]},you:{...side(1),cards:hand(1),st:st[1],x:query(1,64).filter(Boolean).map(c=>c.code)}}
  }
  function close(){ended=true;waiting=null;resume=null;table.close()}
  function finish(problem=null,value){
    if(value&&!final)try{final={view:look(value),board:value.snapshot()}}catch{}
    close()
    issue=problem
    brain.stop(problem?'stopped':winner===0&&!gave?'complete':'turn-end')
    other?.stop(problem?'stopped':winner===1?'complete':'turn-end')
    return {status:problem?'unsupported':'handed',issue:problem}
  }
  // Karty w strefach potworów w chwili pytania: po odpowiedzi atakującego albo celu może już nie być na polu.
  function watchField(){if(!other&&phase>=8&&phase<=128)stage=[0,1].map(p=>last.query(p,4,boardFlags()))}
  // Potwór z Extra Decku wybrany w trakcie efektu: następne pytania o materiały dotyczą jego przywołania.
  function shape(m,response){
    const cards=solving&&m.type===M.SELECT_CARD?picked(m,response):[]
    if(cards.length===1&&cards[0].location===64)forming=cards[0].code
  }
  function note(m,step,move){
    const n=track.decide(m,step)
    if(QUIET.test(step.label))return false
    // Odmowa użycia efektu karty z ukrytej strefy nie jest widoczna dla rywala.
    if(n?.k==='y'&&!n.a&&n.c&&m.location&67)return false
    // Zadeklarowana nazwa jest jawna dla obu stron: wpis mówi wprost, co AI zadeklarowało, nic więcej o jego planie.
    const said=m.type===M.ANNOUNCE_CARD?step.response.card:0
    if(said&&chain.length)(solving?chain[solving-1]:chain.at(-1)).declared=said
    log.push({label:said?'AI deklaruje · '+name(said):step.label,note:n,cards:picked(m,step.response),meta:{line:move.off?null:move.line,phase,turn,...(move.search?{search:true}:{}),...(said?{declared:said}:{}),...(aiming(m)?{aim:true}:{})}})
    motion.mark(log.length-1)
    return true
  }
  // Wybór celu tuż po deklaracji ataku: cel jest już we wpisie ataku.
  const aiming=m=>(m.type===M.SELECT_CARD||m.type===M.SELECT_YESNO&&Number(m.description)===31)&&/^Atak · /.test(log.at(-1)?.label||'')&&!log.at(-1).meta.fight
  // Karty gracza wybrane bez pytania, bo innych nie było (koszt, materiał, cel): wpis w przebiegu, żeby nie zniknęły po cichu.
  function only(m,step){
    const cards=picked(m,step.response)
    if(QUIET.test(step.label)||!cards.length)return
    const hidden=cards.some(veiled),n=mine.decide({...m,player:0},step)
    log.push({label:hidden?step.label.split(' · ')[0]+' · zakryta karta rywala':step.label,note:hidden?null:n,cards:[],meta:{rival:true,codes:hidden?[]:cards.map(c=>c.code),phase,turn,only:true,...(aiming(m)?{aim:true}:{})}})
    shape(m,step.response)
    motion.mark(log.length-1)
  }
  // Na kopii pojedynku sprawdzamy tylko pytania o cel deklarowanego ataku.
  // Interfejs dostaje wyłącznie numery stref (również zakrytych potworów) lub 'lp'.
  function attackPaths(response){
    const paths=new Map()
    let copy,declared
    try{
      copy=fork(messages=>{
        const hit=messages.find(x=>x.type===M.ATTACK&&x.card.controller===1)
        if(hit)declared=hit.target?.location?hit.target.sequence:'lp'
      })
      if(copy.value?.msg?.type!==M.SELECT_BATTLECMD||copy.value.msg.player!==1)return paths
      let q=copy.next(response)?.msg
      const direct=declared==null&&q?.player===1&&q.type===M.SELECT_YESNO&&Number(q.description)===31
      if(direct){
        paths.set('lp',['direct'])
        q=copy.next({type:R.SELECT_YESNO,yes:false})?.msg
      }
      const prefix=direct?['direct']:[]
      if(declared!=null)paths.set(declared,prefix)
      else if(q?.player===1&&q.type===M.SELECT_CARD&&q.min===1&&q.max===1){
        for(const target of q.selects){
          if(target.controller===0&&target.location===4)paths.set(target.sequence,[...prefix,'monster'])
        }
      }
    }catch{
      // Przy niedostępnym podglądzie zostaje zwykłe menu ataku.
      paths.clear()
    }finally{copy?.close()}
    return paths
  }
  function attackReply(m,aim){
    if(m.player!==1||!aim?.steps.length)return null
    if(aim.steps[0]==='direct'&&m.type===M.SELECT_YESNO&&Number(m.description)===31){
      aim.steps.shift()
      return {type:R.SELECT_YESNO,yes:aim.target==='lp'}
    }
    if(aim.steps[0]==='monster'&&m.type===M.SELECT_CARD&&m.min===1&&m.max===1){
      const index=m.selects.findIndex(c=>c.controller===0&&c.location===4&&c.sequence===aim.target)
      if(index>=0){
        aim.steps.shift()
        return {type:R.SELECT_CARD,indicies:[index]}
      }
    }
    return null
  }
  // Zakryta karta AI w pytaniu do gracza. Przy ofiarach silnik nie podaje pozycji, więc bierzemy ją z pola.
  function veiled(x){return x.controller===0&&concealed(x.position==null?{...x,position:last.query(0,x.location)[x.sequence]?.position??0}:x)}
  // Cele ogniw łańcucha: zaraz po wskazaniu karty leżą jeszcze na swoich miejscach. Zakryta karta AI zostaje bez kodu.
  function namedTargets(){
    for(const link of chain)for(const t of link.targets||[])if(t.code==null){
      const [controller,location,sequence]=t.at,c=last.query(controller,location)[sequence]
      t.code=c&&!veiled({controller,location,sequence,position:c.position})?c.code:0
    }
  }
  const links=()=>chain.map(c=>({...c,...(c.targets?{targets:c.targets.map(t=>({...t}))}:{})}))
  function ask(m,hand){
    forced=null
    namedTargets()
    if(m.type===M.SELECT_BATTLECMD||m.type===M.SELECT_IDLECMD)battle=null
    const effectKey=c=>c.code+'/'+c.description
    if(m.type===M.SELECT_BATTLECMD)ready=new Set(m.chains.map(effectKey))
    if(pass(m)&&!m.selects.length)return pass(m)
    if(m.type===M.ANNOUNCE_CARD)return askName(m,hand)
    const legal=playerChoices(m,player)
    if(!legal.length)return unknown(m,true)
    // Jedyna odpowiedź idzie bez pytania, ale nie ofiara: gracz ma ją zobaczyć, zanim odda potwora.
    if(legal.length===1&&![M.SELECT_CHAIN,M.SELECT_EFFECTYN,M.SELECT_YESNO,M.SELECT_IDLECMD,M.SELECT_BATTLECMD,M.SELECT_TRIBUTE].includes(m.type)){
      forced=legal[0]
      if(m.type===M.SELECT_PLACE)autoZone=forced.response.places.map(p=>placeName(p,1)).join(' + ')
      return forced.response
    }
    const direct=m.type===M.SELECT_YESNO&&Number(m.description)===31
    // Wybór kart i łańcuch: każda opcja niesie stronę i miejsce swoich kart (card-side.js), a etykieta dopisek strony karty rywala.
    // Zakryta karta AI ma tylko stronę i położenie, które gracz i tak widzi na stole: bez kodu, nazwy i właściciela.
    const sided=sidePrompt(M[m.type]),owners=sideOwners(last.query)
    // Opcje i pytania efektu: opis tylko z kart, które gracz widzi; inaczej sama opcja i tekst systemowy.
    const shown=[M.SELECT_OPTION,M.SELECT_YESNO,M.SELECT_EFFECTYN].includes(m.type)?seenBy(m):null
    // Wybór kilku kart przez zaznaczanie (card-pick.js): zakryta karta AI tylko ze stroną i strefą; zatwierdzony zestaw to jedna z tych opcji.
    const multi=pickSpec(M[m.type],m,1,veiled,owners,choicesCut({...m,player:0},legal))
    const effect=m.type===M.SELECT_EFFECTYN&&m.controller===1?askedEffect(m):null
    const wrap=c=>{
      const cards=picked(m,c.response),hidden=cards.some(veiled)
      const sides=sided?cards.map(x=>sideCard(x,1,veiled(x)?undefined:owners(x))):[]
      const extra=sideSuffix(sides,cards.map(x=>veiled(x)?'zakryta karta':name(x.code)))
      const isPass=m.type===M.SELECT_CHAIN&&c.response.index===null
      const paths=attackTargets&&m.type===M.SELECT_BATTLECMD&&c.response.action===1?attackPaths(c.response):null
      // Pytanie o efekt (SELECT_EFFECTYN) dostaje miejsce swojej karty, gdy gracz ją widzi (przycisk przy karcie, także w podglądzie stosu).
      const own=m.type===M.SELECT_EFFECTYN&&m.location&&!(m.controller===0&&concealed(m))?[m.controller,m.location,m.sequence]:null
      const at=c.place?[c.place.player,c.place.location,c.place.sequence]:cards.length===1?[cards[0].controller,cards[0].location,cards[0].sequence]:own
      const seen=hidden||direct||c.place?null:mine.preview({...m,player:0},c),note=seen?.c&&effect!=null?{...seen,v:effect}:seen
      return {id:++serial,response:c.response,raw:c.label,hidden,pass:isPass,...(multi?{set:c.response.indicies}:{}),note:shown?stepPublic(note,shown):note,...(c.place?{zone:true}:{}),
        label:hidden?c.label.split(' · ')[0]+' · zakryta karta rywala'+extra.replace(/^ · rywala: .*?(?= · |$)/,''):isPass?'Pas':direct?'Atak bezpośredni • '+(c.response.yes?'tak':'nie, wybierz cel'):c.label+extra,
        codes:hidden?[]:cards.map(x=>x.code),...(!hidden&&cards[0]?{code:cards[0].code}:{}),...(at?{at}:{}),...sideFields(sides),
        ...(paths?.size?{paths,targets:[...paths.keys()]}:{}),
        ...(m.type===M.SELECT_CHAIN&&cards[0]?{effect:String(cards[0].description)}:{})}
    }
    const timing=m.type===M.SELECT_CHAIN?{timing:chainTiming(m),...(drew?{drew}:{})}:{},zone=autoZone?{autoZone}:{}
    if(m.type===M.SELECT_CHAIN)drew=false
    autoZone=null
    // Efekt może obracać zakrytego potwora AI, a silnik podaje wtedy jego kod. Warunek zależy tylko od tego, co widać na stole.
    const flips=solving&&last.query(0,4).some(c=>c&&c.position&10&&!c.isPublic)
    waiting=legal.map(wrap)
    asked=m;wrapAsked=multi?wrap:null
    return {status:'reaction',phase,prompt:M[m.type],hand:hand(1),chain:links(),...(solving?{solving}:{}),...(solving&&forming&&m.type!==M.SELECT_CHAIN?{forming}:{}),
      options:waiting.map(({response,raw,hidden,paths,...o})=>o),...(multi?{multi}:{}),...timing,...zone,
      ...(m.type===M.SELECT_PLACE&&m.place_card?{placing:m.place_card}:m.type===M.SELECT_POSITION&&m.code&&!flips?{placing:m.code}:{}),
      ...(battle?{battle:{...battle,...(m.type===M.SELECT_CHAIN&&battle.from[0]===1&&m.selects.some(c=>!ready.has(effectKey(c)))?{now:true}:{})}}:{}),...(ending!=null&&active===0?{ending}:{}),
      ...(m.type===M.SELECT_UNSELECT_CARD?{picked:{n:m.unselect_cards.length,min:m.min,max:m.max}}:{})}
  }
  // O który efekt karty pyta silnik: SELECT_EFFECTYN tego nie podaje, więc numer opisu czytamy z aktywacji na kopii pojedynku.
  function askedEffect(m){
    let copy,found=null
    try{
      copy=fork(messages=>{
        const x=messages.find(x=>x.type===M.CHAINING)
        if(x&&!found)found=x
      })
      if(copy.value?.msg?.type!==M.SELECT_EFFECTYN||copy.value.msg.code!==m.code)return null
      copy.next({type:R.SELECT_EFFECTYN,yes:true})
      return found?.code===m.code&&found.triggering_controller===1?stepDesc(found.description,m.code).d??null:null
    }catch{return null}finally{copy?.close()}
  }
  // Kody kart jawnych dla gracza: ogniwa łańcucha, jawne karty AI, wszystkie jego karty poza talią. Pytanie o efekt zakrytej
  // karty AI (SELECT_EFFECTYN) ukrywa jej kod nawet wtedy, gdy ta sama nazwa jest już jawna gdzie indziej.
  function seenBy(m){
    const v=look(last),open=new Set([...chain.map(c=>c.code),...aiPublic,...v.ai.xseen])
    for(const s of [v.ai,v.you])for(const id of [...s.m,...s.s].filter(Boolean).map(c=>c[0]).concat(s.grave,s.banished,s.cards||[],s.x||[]))if(id)open.add(id)
    const secret=m.type===M.SELECT_EFFECTYN&&m.controller===0&&concealed(m)?m.code:null
    return id=>id!==secret&&open.has(id)
  }
  // Deklaracja nazwy: gracz szuka nazwy w całej bazie (declare: filtr silnika dla wyszukiwarki), a opcje to skróty
  // do jawnych kart AI: odkrytych na polu, z cmentarza, z odkrytych wygnanych i aktywowanych wcześniej w tej grze.
  function askName(m,hand){
    // Jawna ręka AI (efekt albo karta „widziana”) też daje skróty.
    const counts=new Map(aiShown),v=look(last).ai
    for(const id of [...v.m,...v.s].filter(Boolean).map(c=>c[0]).concat(v.grave,v.banished,v.cards).filter(Boolean))counts.set(id,(counts.get(id)||0)+2)
    waiting=declareSeen(m,counts).map(id=>{
      const c=declareStep(m,id)
      return {id:++serial,response:c.response,raw:c.label,hidden:false,pass:false,note:mine.preview({...m,player:0},c),label:c.label,codes:[id],code:id}
    })
    asked=m;wrapAsked=null
    return {status:'reaction',phase,prompt:M[m.type],hand:hand(1),chain:links(),...(solving?{solving}:{}),
      options:waiting.map(({response,raw,hidden,...o})=>o),declare:{opcodes:m.opcodes.map(String)}}
  }
  // Pierwsze pytanie silnika: ręce są rozdane, strona zaczynająca wybiera linię do swojej ręki.
  function open(value){
    started=true
    const problem=brain.open(value,!swap)
    if(problem)return finish(problem,value)
    other?.open(flipView(value),swap)
  }
  // Czy silnik przyjmie odpowiedź na bieżące pytanie: próba na kopii pojedynku. Odrzucenie (RETRY) albo błąd kopii nie dotyka gry.
  function accepts(response){
    let copy
    try{
      copy=fork()
      if(copy.value?.msg?.type!==asked.type)return false
      copy.next(response)
      return true
    }catch{return false}finally{copy?.close()}
  }
  function reply(option,single,aim){
    waiting=null
    const top=chain.at(-1),m=asked
    if(m.type===M.SELECT_CHAIN&&!option.pass&&active===0){
      const at=brain.cursor()
      stops.push({turn,code:option.code,against:top?.player===0?top.code:null,step:log.length,line:at.line,executed:at.executed})
    }
    const n=mine.decide({...m,player:0},{label:option.raw,response:option.response})
    if(!option.pass&&!QUIET.test(option.raw)){
      log.push({label:option.label,note:option.hidden||option.note===null?null:n,cards:[],meta:{rival:true,codes:option.codes,phase,turn,...(aiming(m)?{aim:true}:{})}})
      motion.mark(log.length-1)
    }
    if(!option.hidden)shape(m,option.response)
    return advance(option.response,single,aim)
  }
  function advance(response,single,aim=null){
    let paused=false
    try{
      for(let n=0;n<(other?400000:2048);n++){
        if(resume){last=resume;resume=null}
        else{
          if(response!==undefined){history.push(response);answered[last.msg.player]++}
          last=table.next(response)
          if(!last)return finish('duel-ended')
        }
        if(last.over)return finish(null,last)
        const {msg:m,hand}=last
        namedTargets();watchField()
        if(!started){
          const stopped=open(last)
          if(stopped)return stopped
        }
        // Pole AI, z którym gracz zaczyna swoją pierwszą turę po turze AI.
        if(active===1&&played&&!built)built=last.snapshot()
        // Po turze AI: ile interakcji ma jego pole (liczba z pełnego pola, karty zostają ukryte) i ile dawała najlepsza linia biblioteki dla jego ręki.
        if(active===1&&played&&recap!==turn){
          recap=turn
          const known=brain.potential(turn-1)
          if(known!=null&&!baseline){
            const fx=boardEffects(last.snapshot(),card),n=fx.interactions.length
            // Licznik planu albo pierwszej linii tury: ile jej decyzji AI wykonało (same liczby).
            const done=brain.progress(turn-1)
            log.push({label:'Pole AI po turze • pole: '+n+' interakcji'+(fx.towers.length?' • wieże: '+fx.towers.length:'')
              +(done?' • '+(done.plan?'plan tury':'linia')+': wykonano '+done.executed+' z '+done.total+' decyzji'+(done.again?' (plan przeliczany: '+done.again+')':''):'')
              +' • '+(known<0?'w bibliotece nie ma linii dla tej ręki':'najlepsza znana linia dla tej ręki: '+Math.floor(known/10)),
              note:null,cards:[],meta:{line:null,phase:null,turn:turn-1,open:true,recap:true,interactions:n,known:known<0?null:Math.floor(known/10),...(done?{done}:{})}})
          }
        }
        if(aim){
          const selected=attackReply(m,aim)
          if(selected){response=selected;continue}
          aim=null
        }
        if(m.player===1){
          if(other){
            const move=other.move(mirror(m),flipView(last))
            if(!move)return finish(M[m.type]??'rival-prompt',last)
            // Drugie AI: jego decyzje trafiają do przebiegu jako strona rywala, bez opisu kroków.
            if(!move.silent&&!QUIET.test(move.step.label))log.push({label:move.step.label,note:null,cards:[],meta:{rival:true,codes:[],phase,turn,...(move.search?{search:true}:move.off?{}:{line:move.line})}})
            response=mirror(move.step.response);continue
          }
          const reply=ask(m,hand)
          if(!reply)return finish(M[m.type]??'player-prompt',last)
          if(reply.status)return reply
          if(forced)only(m,forced)
          response=reply;continue
        }
        if(m.player!==0)return finish('unknown-player',last)
        // Krok kończy się przed następną decyzją AI; strefę i pozycję przywołania dogrywamy od razu.
        if(paused&&m.type!==M.SELECT_PLACE&&m.type!==M.SELECT_POSITION){resume=last;return {status:'step'}}
        const move=brain.move(m,last)
        drain()
        if(!move)return finish(M[m.type]??'ai-prompt',last)
        response=move.step.response
        // Koniec fazy jest jawny: okno reakcji mówi wtedy, że to ostatnia chwila w tej fazie.
        if(m.type===M.SELECT_IDLECMD)ending={6:8,7:512}[response.action]??null
        else if(m.type===M.SELECT_BATTLECMD){battle=null;ending={2:256,3:512}[response.action]??null}
        if(move.silent)continue
        const shown=note(m,move.step,move)
        if(shown&&move.against!=null)Object.assign(log.at(-1).meta,{against:move.against,why:move.why})
        if(shown&&move.open)log.at(-1).meta.open=true
        if(shown&&move.ep)log.at(-1).meta.ep=true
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
    answer(id,single=false,target=undefined){
      const option=waiting?.find(o=>o.id===id)
      if(!option)throw Error('invalid-answer')
      if(target!==undefined&&!option.paths?.has(target))throw Error('Nie można zaatakować tego celu.')
      const aim=target===undefined?null:{target,steps:[...option.paths.get(target)]}
      return reply(option,single,aim)
    },
    // Zestaw kart zaznaczony przez gracza (indeksy kart pytania), także spoza listy opcji przy uciętej liście (choicesCut).
    // Zestaw z listy idzie jako ta opcja; inny dostaje odpowiedź z indeksów, którą silnik najpierw sprawdza na kopii pojedynku.
    // Odrzucony: błąd z komunikatem, a pytanie czeka dalej (gracz wybiera ponownie).
    answerSet(indicies,single=false){
      const m=asked,step=waiting&&wrapAsked&&m?cardSetAnswer({...m,player:0},indicies):null
      if(!step)throw Error('Nieprawidłowy wybór kart. Zaznacz karty ponownie.')
      const sig=step.response.indicies.join(','),listed=waiting.find(o=>o.set&&o.set.join(',')===sig)
      if(listed)return reply(listed,single,null)
      if(!accepts(step.response))throw Error('Silnik nie przyjął tego zestawu kart. Zaznacz inny zestaw i zatwierdź ponownie.')
      const option=wrapAsked(step)
      waiting.push(option)
      return reply(option,single,null)
    },
    // Nazwa wybrana przez gracza w wyszukiwarce; silnik dostaje ją tylko wtedy, gdy przechodzi przez jego filtr.
    declare(code,single=false){
      const m=asked,step=waiting&&m?.type===M.ANNOUNCE_CARD?declareStep(m,code):null
      if(!step)throw Error('invalid-answer')
      waiting=null
      const n=mine.decide({...m,player:0},step)
      log.push({label:step.label,note:n,cards:[],meta:{rival:true,codes:[code],phase,turn}})
      motion.mark(log.length-1)
      return advance(step.response,single)
    },
    // Filtr bieżącej deklaracji nazwy (null poza nią), do wyszukiwarki nazw w workerze.
    declaring:()=>waiting&&asked?.type===M.ANNOUNCE_CARD?asked.opcodes:null,
    // Poddanie gry przez gracza: wygrywa AI, a podsumowanie pokazuje stan z tej chwili.
    surrender(){
      if(ended||!last||last.over)throw Error('not-ready')
      winner=0;gave=true
      return finish(null,last)
    },
    close,
    // Dane dla gracza: bez ręki, talii i zakrytych kart AI.
    view:()=>ended?final?.view??null:last&&!last.over?look(last):null,
    // Wpis o końcu tury AI liczy interakcje także z jego ręki i zakrytych kart, więc liczby pokazuje dopiero po grze.
    log:()=>log.map(e=>e.meta.rival?{...e.meta,label:e.label,note:e.note}:e.meta.recap&&!ended?{line:null,phase:null,turn:e.meta.turn,open:true,recap:true,label:'Koniec tury AI',note:null}:publicEntry(e)),
    // Zdarzenia planszy od poprzedniego odczytu, do animacji; bez kart AI, których gracz nie widzi.
    events:()=>motionPublic(motion.take(),1),
    lines:()=>brain.lines(),
    // Spis linii w widoku gracza: klucz linii (a z nim nazwy kart otwarcia) dopiero po grze albo gdy wszystkie karty otwarcia były jawne.
    // Do tego czasu zostaje samo źródło (own: własne combo albo solver; null, gdy plan nie zaczyna się linią z biblioteki) i liczniki decyzji.
    shown:()=>brain.lines().map(({line,...l})=>{
      const open=ended||line.opening.length>0&&new Set(line.opening).size===line.opening.length&&line.opening.every(id=>aiPublic.has(id))
      return {...l,plan:!!l.plan,own:line.key==null?null:isOwn(line),key:open?line.key:null}
    }),
    stops:()=>stops.map(s=>({...s})),
    // Tura, faza i punkty życia [AI, gracz]; winner: 0 AI, 1 gracz, 2 remis, null bez rozstrzygnięcia.
    // end: surrender (poddanie), win (wynik z silnika), turn-limit (limit tur bez rozstrzygnięcia), null w trakcie gry.
    // first: kto gra turę 1; drawn: czy wynik pochodzi z losowania; active: czyja jest bieżąca tura (0 AI, 1 gracz).
    info:()=>({turn,phase,lp:lp.slice(),winner,turns,end:gave?'surrender':winner!=null?'win':ended&&!issue?'turn-limit':null,first:starter,drawn:first==='random',active,
      strategy:baseline?{id:'baseline',name:'Polityka 3edfd53',auto:false,reason:'punkt odniesienia'}:{...plan},level}),
    // Liczniki AI do pomiarów: tury, czas, przeszukiwania, sprawdzenia reakcji. rival: to samo dla drugiego AI.
    // forks: kopie z pamięci, odtworzenia, światy planu, nieudane światy (AI bez symulacji), decyzje bez możliwego świata (worldOf)
    // i awarie silnika w kopii (copied).
    stats:()=>({ai:brain.stats(),rival:other?.stats()??null,forks:{...forks}}),
    // Deklaracje nazw obu AI (tura, zadeklarowany kod, ile kart ręki rywala było jawnych). Tylko pomiary.
    scans:()=>({ai:brain.scans(),rival:other?.scans()??null}),
    rivalLines:()=>other?.lines()??[],
    // Wybór linii w pierwszej własnej turze obu stron (self-play): {ai, rival}, null, gdy strona nie planowała tury z biblioteki.
    picks:()=>({ai:brain.choice(),rival:other?.choice()??null}),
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
    // Tylko do testów i pomiarów (zawiera rękę AI). Nie do postMessage.
    trace:()=>brain.trace(),
    fault:()=>fault
  }
}
