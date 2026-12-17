import {card} from './cards.js'
import {value as boardValue,traits} from './evaluate.js'
import {boardEffects} from './board-effects.js'

// Logika AI w „Treningu z AI” bez silnika: strategie, profil talii, ocena pojedynku, plan ataków, wycena aktywacji,
// dopasowanie odpowiedzi do sytuacji i elastyczne dopasowanie zapisanych linii. Nic tutaj nie zna nazw kart,
// talii ani sekwencji: wszystko wynika z typu karty, jej statystyk i tekstu.

// Strategia to zestaw wag i progów. board: waga własnego pola (interakcje, wieże), hand: waga karty w ręce,
// damage: waga 1000 obrażeń, kill: waga zniszczonego potwora rywala, loss: waga straconego własnego, safety: waga obrony LP,
// edge: minimalny zysk planu ataków, od którego AI wchodzi do Battle Phase, blind: od jakiego ATK atakuje zakrytego potwora,
// negate / remove / guard: od jakiej wartości aktywacji, przywołania i ataku AI zużywa negację, usuwanie i odpowiedź na atak.
export const STRATEGIES={
  combo:{name:'Combo',note:'pełne pole w swojej turze, negacje trzymane na kluczowe efekty, rozbudowa pola przed atakiem',
    board:1.6,hand:0.25,damage:0.8,kill:1.1,loss:1.4,safety:1,edge:0.2,blind:1600,negate:2.5,remove:2,guard:1.5,rival:1},
  control:{name:'Kontrola',note:'oszczędne zasoby, zakrywanie pułapek, usuwanie 1 za 1, atak dopiero przy przewadze',
    board:1.1,hand:0.7,damage:0.4,kill:1.3,loss:2.2,safety:1.4,edge:0.9,blind:2000,negate:2.5,remove:1.5,guard:1.5,rival:1.2},
  aggro:{name:'Agresja / OTK',note:'szukanie zabójstwa, ataki priorytetem, handtrapy używane wcześnie',
    board:0.7,hand:0.2,damage:1.3,kill:1.2,loss:0.9,safety:0.6,edge:0,blind:1200,negate:1.5,remove:1.5,guard:2,rival:1},
  midrange:{name:'Midrange',note:'zbalansowane: rozwija pole, atakuje, gdy to się opłaca, negacje na efekty wyszukujące i usuwające',
    board:1.1,hand:0.4,damage:0.8,kill:1.1,loss:1.3,safety:1,edge:0.3,blind:1500,negate:2,remove:2,guard:1.5,rival:1},
  stun:{name:'Stun / floodgate',note:'ograniczenia i pułapki na polu ważniejsze niż potwory, atak małymi krokami, negacje na usuwanie własnych kart',
    board:1.5,hand:0.5,damage:0.6,kill:0.9,loss:1.8,safety:1.2,edge:0.5,blind:1900,negate:2.5,remove:2,guard:1.5,rival:1}
}
// Poziom trudności to wyłącznie budżet przeszukiwania: build = liczba rozgrywek jednego przeszukiwania przy budowaniu pola, ms = limit czasu
// jednego przeszukiwania (tura: 4 s + ms czasu myślenia). runs: liczba rozgrywek w wersjach odniesienia (pomiary).
export const LEVELS={fast:{name:'Szybki',runs:4,build:12,ms:1200},normal:{name:'Normalny',runs:8,build:32,ms:2500},deep:{name:'Głęboki',runs:16,build:64,ms:5000},
  // Tylko self-play z wiersza poleceń (selfplay.js, tryb untimed): mniej rozgrywek na przeszukiwanie niż Szybki; nie ma go w interfejsie.
  selfplay:{name:'Self-play',runs:2,build:6,ms:1200,cli:true}}

const TYPE={MONSTER:1,SPELL:2,TRAP:4,QUICK:0x10000,CONT:0x20000,FIELD:0x80000,EXTRA:0x4802040}
const RE={
  handtrap:/discard this card|(?:send|banish|reveal) this card from your hand|activate this card from your hand/i,
  fast:/\(Quick Effect\)|during (?:either player's|your opponent's)|when your opponent|if your opponent/i,
  lock:/neither player can|your opponent cannot|players? cannot Special Summon|cannot activate (?:cards|monster effects)/i,
  wipe:/(?:destroy|banish|return|shuffle|send) all (?:other )?(?:cards|monsters|Spells|face-up)|all (?:cards|monsters|Spells and Traps) (?:your opponent controls|on the field)/i,
  remove:/\b(?:destroy|banish|return|shuffle|tribute)\b[^.]*(?:opponent controls|on the field|your opponent's)/i,
  burn:/inflict (?:\d+ )?damage to your opponent|your opponent takes? (?:\d+ )?damage/i,
  otk:/can attack directly|attack your opponent directly|second attack|attack twice|attacks? on monsters? .* each Battle Phase|gains? ATK equal|double (?:its|the) (?:ATK|battle damage)/i,
  search:/from your (?:hand or )?Deck\b|from your Deck to your hand/i,
  extra:/\b(?:Fusion|Synchro|Xyz|Link) Summon\b|from your Extra Deck/i
}
// Profil talii z listy kart i biblioteki linii. lookup: kod → karta (type, attack, text). library: linie z {picks, score}.
export function deckProfile(deck,library=[],lookup=card){
  const main=deck.main.map(lookup).filter(Boolean),n=Math.max(1,main.length)
  const share=test=>Math.round(100*main.filter(test).length/n)/100
  const monsters=main.filter(c=>c.type&TYPE.MONSTER)
  const text=c=>String(c.text||'')
  const lines=library.filter(l=>l?.picks?.length)
  const mean=list=>list.length?list.reduce((a,b)=>a+b,0)/list.length:0
  const round=x=>Math.round(x*100)/100
  return {
    cards:main.length,extra:deck.extra.length,
    monsters:share(c=>c.type&TYPE.MONSTER),
    handtraps:share(c=>(c.type&TYPE.MONSTER&&RE.handtrap.test(text(c))&&RE.fast.test(text(c)))||(c.type&TYPE.TRAP&&/activate this card from your hand/i.test(text(c)))),
    traps:share(c=>c.type&TYPE.TRAP),
    floodgates:share(c=>RE.lock.test(text(c))&&(c.type&TYPE.MONSTER||c.type&TYPE.CONT||c.type&TYPE.FIELD)),
    removal:share(c=>RE.wipe.test(text(c))||(c.type&(TYPE.SPELL|TYPE.TRAP)&&RE.remove.test(text(c)))),
    wipes:share(c=>RE.wipe.test(text(c))),
    damage:share(c=>RE.burn.test(text(c))||RE.otk.test(text(c))),
    starters:new Set(main.filter(c=>RE.search.test(text(c))&&!(c.type&TYPE.TRAP)).map(c=>c.name)).size,
    summoners:share(c=>RE.extra.test(text(c))),
    atk:Math.round(mean(monsters.map(c=>Math.max(0,c.attack||0)))),
    lines:lines.length,
    lineLength:round(mean(lines.map(l=>l.picks.length))),
    // score linii w bibliotece to 10 × interakcje + wieże pola końcowego (studio-train.js); bez oceny linia liczy się jako 0.
    lineInteractions:round(mean(lines.map(l=>Math.floor((l.score??0)/10)))),
    lineTowers:round(mean(lines.map(l=>(l.score??0)%10)))
  }
}
// Handtrap: potwór z efektem z ręki w turze rywala albo pułapka aktywowana z ręki (ten sam test co w profilu talii).
export function isHandtrap(c){
  const t=String(c?.text||'')
  return !!c&&(!!(c.type&TYPE.MONSTER&&RE.handtrap.test(t)&&RE.fast.test(t))||!!(c.type&TYPE.TRAP&&/activate this card from your hand/i.test(t)))
}
// Dobór strategii z profilu. Zwraca punkty każdej strategii, wybraną i krótkie uzasadnienie po polsku.
export function pickStrategy(p){
  const pct=x=>Math.round(x*100)+'%'
  const extra=Math.min(1,p.extra/15)
  const scores={
    combo:1.2*extra*Math.min(1,p.summoners*4+p.starters/12)+Math.min(1,p.lineLength/30)+0.6*Math.min(1,p.lineInteractions/2)+0.3*Math.min(1,p.lineTowers),
    control:4*p.traps+3*p.removal+0.5*p.handtraps+(1-extra)*0.4,
    aggro:Math.max(0,(p.atk-1400)/700)+4*p.damage+(p.lineInteractions<0.5?0.3:0),
    stun:9*p.floodgates+1.5*p.traps
  }
  const order=Object.entries(scores).sort((a,b)=>b[1]-a[1]),[top,second]=order
  const clear=top[1]>=1.2&&top[1]-second[1]>=0.25
  const id=clear?top[0]:'midrange'
  const why={
    combo:'Extra Deck '+p.extra+' kart, '+p.starters+' starterów, linie w bibliotece średnio '+p.lineLength+' decyzji i '+p.lineInteractions+' interakcji na polu końcowym',
    control:'pułapki '+pct(p.traps)+', karty usuwające '+pct(p.removal)+', handtrapy '+pct(p.handtraps)+' talii głównej',
    aggro:'średni ATK potworów '+p.atk+', karty z obrażeniami lub atakiem bezpośrednim '+pct(p.damage)+' talii głównej',
    stun:'karty ograniczające rywala '+pct(p.floodgates)+', pułapki '+pct(p.traps)+' talii głównej'
  }
  const reason=clear?why[id]:'profil niejednoznaczny: najwyżej '+STRATEGIES[top[0]].name+' ('+top[1].toFixed(2)+') przed '+STRATEGIES[second[0]].name+' ('+second[1].toFixed(2)+'); '+why[top[0]]
  return {id,name:STRATEGIES[id].name,reason,scores:Object.fromEntries(order.map(([k,v])=>[k,Math.round(v*100)/100]))}
}

// Plan Battle Phase. attackers: [{id, attack, direct?}] (potwory, które mogą teraz zaatakować), targets: potwory rywala
// [{sequence, position, attack?, defense?}] (zakryty bez statystyk: AI go nie zna). lp: punkty życia rywala.
// Przeliczenie po wszystkich podziałach atakujących na cele (programowanie dynamiczne po zbiorach), więc kolejność wychodzi sama:
// najpierw ataki otwierające drogę, potem bezpośrednie. Zwraca kolejne ataki, obrażenia, zniszczone i stracone potwory.
export function battlePlan(attackers,targets,{lp=8000,w=STRATEGIES.midrange,mode='value'}={}){
  const A=attackers.slice(0,7),T=targets.slice(0,7),full=(1<<T.length)-1
  const fight=(a,t)=>{
    // Zakryty potwór: nieznany DEF. Atakuje go tylko potwór z ATK od progu strategii; wynik liczony jako zniszczenie bez obrażeń.
    if(t.attack==null)return a.attack>=w.blind?{kill:1,loss:0,damage:0,pain:0,blind:1}:null
    if(t.position&1){
      if(a.attack>t.attack)return {kill:1,loss:0,damage:a.attack-t.attack,pain:0}
      if(a.attack===t.attack&&a.attack>0)return {kill:1,loss:1,damage:0,pain:0}
      return null
    }
    return a.attack>t.defense?{kill:1,loss:0,damage:0,pain:0}:null
  }
  const worthOf=t=>t.attack==null?0.6:1+Math.max(t.attack,0)/2500+(t.code?traits(t.code).board.worth/2:0)
  const gain=(a,t,r)=>mode==='damage'?r.damage+(r.kill?1:0)-(r.loss?0.5:0):w.damage*r.damage/1000+(r.kill?w.kill*worthOf(t):0)-(r.loss?w.loss*(1+a.attack/2500):0)
  const memo=new Map()
  function best(used,alive){
    const k=used*128+alive
    if(memo.has(k))return memo.get(k)
    let top={score:0,damage:0,kills:0,losses:0,moves:[]}
    for(let i=0;i<A.length;i++){
      if(used>>i&1)continue
      const a=A[i]
      if(a.attack<=0)continue
      const options=[]
      if(!alive||a.direct)options.push({t:null,r:{kill:0,loss:0,damage:a.attack,pain:0},g:mode==='damage'?a.attack:w.damage*a.attack/1000,alive})
      if(!a.direct)for(let j=0;j<T.length;j++){
        if(!(alive>>j&1))continue
        const r=fight(a,T[j])
        if(r)options.push({t:T[j],r,g:gain(a,T[j],r),alive:alive&~(1<<j)})
      }
      for(const o of options){
        const rest=best(used|1<<i,o.alive)
        const score=o.g+rest.score
        if(score>top.score+1e-9)top={score,damage:o.r.damage+rest.damage,kills:o.r.kill+rest.kills,losses:o.r.loss+rest.losses,
          moves:[{id:a.id,target:o.t?o.t.sequence:null,blind:!!o.r.blind},...rest.moves]}
      }
    }
    memo.set(k,top)
    return top
  }
  const plan=best(0,full)
  // Zabójstwo liczy się tylko z pewnych obrażeń: atak w zakrytego potwora może się nie udać, więc go nie zakłada.
  const sure=plan.moves.some(m=>m.blind)?0:plan.damage
  return {...plan,lethal:lp>0&&sure>=lp}
}
// Sprawdzenie zabójstwa: jeśli plan maksymalizujący obrażenia zabija, AI atakuje wszystkim w tej kolejności; inaczej plan według wag strategii.
export function attackPlan(attackers,targets,lp,w=STRATEGIES.midrange){
  const kill=battlePlan(attackers,targets,{lp,w,mode:'damage'})
  if(kill.lethal)return {...kill,why:'zabójstwo'}
  const plan=battlePlan(attackers,targets,{lp,w})
  return {...plan,why:plan.moves.length?'przeliczenie ataków':null}
}
// Ile obrażeń rywal może zadać w swojej następnej turze potworami, które AI widzi (odkryte, liczone w pozycji ataku),
// przeciw polu AI. mine: [{position, attack, defense}]. Zakryte potwory rywala są nieznane i nie wchodzą do sumy.
export function incomingDamage(theirs,mine){
  const attackers=theirs.filter(t=>t.attack!=null&&t.attack>0).map((t,i)=>({id:i,attack:t.attack}))
  if(!attackers.length)return 0
  const walls=mine.map((c,i)=>({sequence:i,position:c.position&1?1:4,attack:c.attack,defense:c.defense}))
  return battlePlan(attackers,walls,{lp:0,mode:'damage',w:{...STRATEGIES.midrange,blind:0}}).damage
}
// Model ryzyka OTK (opcja guard) wyłącznie z informacji jawnych: ile obrażeń rywal może zadać w swojej następnej turze.
// Rywal ma odkryte potwory (znane statystyki) i rękę, której AI nie zna; z ręki po dobraniu przyjmujemy do GUARD.attackers.length nowych
// atakujących (jeden na dwie karty) o typowym ATK bossa. Każda interakcja AI na turę rywala (pole i ręka, board-effects) zatrzymuje najsilniejszego
// z nich. Potwory AI bronią się jak w incomingDamage (pozycja, ATK/DEF). Wynik: obrażenia i kara do oceny pola (zabójcze obrażenia ponad wszystko).
// s: {mine, theirs, lp, hand:[AI, rywal]} jak w duelValue; stops: liczba interakcji AI.
export const GUARD={attackers:[3000,2500,2500],w:2,lethal:2}
export function threat(s,stops=0,g=GUARD){
  const next=(s.hand?.[1]??5)+1,k=Math.min(g.attackers.length,Math.max(1,Math.ceil(next/2)))
  const unseen=g.attackers.slice(0,k).sort((x,y)=>y-x).slice(Math.max(0,Math.min(stops,k)))
  const theirs=[...s.theirs.filter(t=>t.attack!=null),...unseen.map(attack=>({attack,position:1}))]
  const damage=incomingDamage(theirs,s.mine),lp=Math.max(1,s.lp[0])
  return {damage,lethal:damage>=lp,value:damage>=lp?-(g.w+g.lethal):-g.w*damage/lp}
}
// Ocena stanu pojedynku od strony AI. s: {board (pełne własne pole z silnika), mine, theirs (potwory z pozycją i statystykami;
// zakryte rywala bez statystyk), lp:[AI, rywal], hand:[AI, rywal] (liczby), theirOpen (kody odkrytych kart rywala na polu),
// theirGrave, theirBack (liczba zakrytych S/T rywala), battle (czy w tej turze jest jeszcze Battle Phase)}.
export function duelValue(s,w=STRATEGIES.midrange){
  const parts={}
  parts.board=w.board*boardValue(s.board)
  parts.hand=w.hand*(s.hand[0]-s.hand[1])
  const fx=boardEffects({monsters:[],spells:s.theirOpen||[],hand:[],grave:s.theirGrave||[],banished:[],facedown:[]},card)
  // Pole rywala: znane potwory (ATK), znane interakcje na odkrytych kartach i liczba zakrytych kart (bez wiedzy, czym są).
  parts.rival=-w.rival*(s.theirs.reduce((sum,t)=>sum+(t.attack==null?0.4:0.5+Math.max(t.attack,0)/2500+(t.code?traits(t.code).board.worth/2:0)),0)
    +fx.interactions.reduce((sum,x)=>sum+x.worth,0)/2+0.25*(s.theirBack||0))
  parts.cards=0.3*((s.mine.length+s.board.spells.length+s.hand[0])-(s.theirs.length+(s.theirBack||0)+(s.theirOpen?.length||0)+s.hand[1]))
  parts.lp=0.35*(s.lp[0]-s.lp[1])/1000
  let after=s.theirs
  if(s.battle){
    const ready=s.mine.filter(c=>c.position&1&&c.position&5).map((c,i)=>({id:i,attack:c.attack}))
    const plan=attackPlan(ready,s.theirs,s.lp[1],w)
    parts.battle=plan.lethal?1000:plan.score
    const gone=new Set(plan.moves.filter(m=>m.target!=null&&!m.blind).map(m=>m.target))
    after=s.theirs.filter(t=>!gone.has(t.sequence))
  }
  // Obrona LP: to, co rywal zada w następnej turze potworami, które zostaną. Śmierć to kara ponad każdą inną wartość pola.
  const hit=incomingDamage(after,s.mine)
  parts.safety=hit>=s.lp[0]?-w.safety*40:-w.safety*hit/1000*0.6
  const total=Object.values(parts).reduce((a,b)=>a+b,0)
  return {total:Math.round(total*100)/100,parts,incoming:hit,danger:hit>=s.lp[0]}
}

// Wartość aktywacji rywala według tekstu efektu: im wyższa, tym bardziej opłaca się ją zatrzymać.
// ctx: {mine: ile kart ma AI na polu, first: pierwsza aktywacja rywala w tej turze, extra: karta pochodzi z Extra Decku}.
export function activationValue(text,ctx={}){
  const t=String(text||'')
  let value=1,kind='drobny efekt'
  const put=(v,k)=>{if(v>value){value=v;kind=k}}
  if(/\bdraw \d|\bdraw (?:a|one|cards)/i.test(t))put(1.5,'dobieranie')
  if(/\bSpecial Summon\b/i.test(t))put(2,'przywołanie')
  if(/\badd\b[^.]*\bfrom your (?:Main )?Deck\b|from your Deck to your hand|send \d+ [^.]*from your Deck to the GY/i.test(t))put(ctx.first?3:2,ctx.first?'wyszukiwanie startera':'wyszukiwanie')
  if(/\b(?:Fusion|Synchro|Xyz|Link) Summon\b|from your Extra Deck/i.test(t))put(3,'przywołanie z Extra Decku')
  // Usuwanie: czasownik i wskazanie pola rywala w jednym zdaniu, w dowolnej kolejności („Target 1 card your opponent controls; destroy it”).
  const hits=t.split(/\.\s+|\n/).some(s=>/\b(?:destroy|banish|return|shuffle|send|take control|tribute)\b/i.test(s)&&/opponent controls|your opponent's|on the field|either field/i.test(s))
  if(ctx.mine>0&&hits)put(3,'usuwanie karty AI')
  if(ctx.mine>0&&/negate (?:the|its|their|that) effects?|negate the effects of/i.test(t))put(2.5,'negacja karty AI')
  if(ctx.extra&&value<2.5)put(2.5,'efekt potwora z Extra Decku')
  return {value,kind}
}
// Czy tekst karty pozwala odpowiadać w turze rywala (Quick Effect, pułapka, „gdy rywal…”, „gdy karta lub efekt jest aktywowany”).
// Tani filtr przed symulacją jawnych interakcji: o legalności konkretnej odpowiedzi decyduje silnik.
export function respondsFast(c){
  const t=String(c?.text||'')
  return !!(c?.type&TYPE.TRAP)||RE.fast.test(t)||/\bwhen (?:a|an|this|that|your)\b[^.:]*\b(?:is|are|would be) (?:activated|Summoned|Normal Summoned|Special Summoned|declared)/i.test(t)
}
// Co odpowiedź AI faktycznie robi, z tekstu efektu: neguje aktywację (jakiego rodzaju kart), neguje atak, usuwa kartę z pola,
// zmienia pozycję albo tylko wyłącza efekty potwora. stopsAttack: czy potrafi zatrzymać zadeklarowany atak.
export function replyProfile(text){
  const t=String(text||''),effect=t.split(/[:;]/).at(-1)
  const negActivation=/negate (?:the|that|its) activation|negate (?:that|the) (?:effect|activated effect|card or effect)|negate (?:that|the) (?:Spell|Trap|monster)/i.test(t)
  const negAttack=/negate (?:the|that|its) attack/i.test(t)
  const negEffects=!negActivation&&!negAttack&&/\bnegate\b/i.test(effect)
  const removes=/\b(?:destroy|banish|shuffle|return|take control|send)\b/i.test(effect)&&/opponent|on the field|that card|that monster|that target|attacking monster/i.test(t)
  const stance=/change (?:it|that monster|the attacking monster|all [^.]*) to (?:face-up |face-down )?Defense Position|end the Battle Phase|cannot attack/i.test(effect)
  // Na jakie aktywacje działa negacja: sam warunek karty mówi, czy chodzi o efekt potwora, Spell czy Trap.
  const scope=negActivation?{
    monster:/monster(?:'s)? effect|card or effect|Spell\/Trap Card, or monster effect|an effect/i.test(t)||!/Spell|Trap/i.test(t),
    spell:/Spell|card or effect/i.test(t)||!/monster/i.test(t),
    trap:/Trap|card or effect/i.test(t)||!/monster/i.test(t)}:null
  return {kind:negActivation||negAttack||negEffects?'negacja':removes?'usuwanie':null,negActivation,negAttack,negEffects,removes,stance,scope,
    stopsAttack:negAttack||removes||stance}
}
// Czy odpowiedź pasuje do sytuacji. on: {attack:true} albo {link:{type}} (typ karty aktywowanej przez rywala) albo {summon:true}.
export function replyFits(profile,on){
  if(!profile?.kind)return false
  if(on.attack)return profile.stopsAttack
  if(on.summon)return profile.removes||profile.negEffects
  if(profile.negActivation){
    const type=on.link?.type||0
    return type&1?profile.scope.monster:type&2?profile.scope.spell:type&4?profile.scope.trap:true
  }
  return profile.removes||profile.negEffects
}

// Elastyczne dopasowanie zapisanej linii. plan: [{id, pass}] (klucze znaczeń kolejnych decyzji), offset: pierwszy niewykonany krok,
// keys: klucze legalnych teraz opcji, idle: czy to swobodna decyzja w Main Phase. Zwraca {index, at} (która opcja i który krok planu),
// pomijając kroki, których nie da się teraz wykonać: w swobodnej decyzji szuka najbliższej dalszej czynności linii, która jest legalna,
// a w środku czynności zagląda kilka kroków naprzód. loose: porównuje bez strefy karty (karta jest gdzie indziej niż przy nagraniu).
export const looseKey=id=>String(id).replace(/(\d+)\/([01])\/\d+\//g,'$1/$2/')
export function matchPlan(plan,offset,keys,{idle=false,idleType='',window=6}={}){
  const isIdle=g=>!g.pass&&String(g.id).startsWith(idleType+':')
  const find=(id,loose)=>loose?keys.findIndex(k=>looseKey(k)===looseKey(id)):keys.indexOf(id)
  const end=idle?plan.length:Math.min(plan.length,offset+window)
  for(const loose of [false,true]){
    for(let at=offset;at<end;at++){
      const g=plan[at]
      if(g.pass)continue
      // W swobodnej decyzji liczą się tylko czynności linii; w środku czynności nie przeskakujemy do następnej.
      if(idle&&!isIdle(g))continue
      if(!idle&&idleType&&isIdle(g)&&at>offset)break
      const index=find(g.id,loose)
      if(index>=0)return {index,at,skipped:at-offset,loose}
    }
  }
  return null
}
