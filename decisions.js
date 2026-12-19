import {cardMatchesOpcode,OcgMessageType as M,OcgResponseType as R} from 'ocgcore-wasm'
import {card,name} from './cards.js'
import {declareStep,bitChoices} from './declare.js'
import {effectLinkTargets,effectPlaceMatters,effectPlaceSign,effectPlaceAbout} from './board-effects.js'
import {runnerFor} from './battle.js'
import {rivalTracker,rivalField} from './rival.js'

function* groups(n,k,start=0,picked=[]){
  if(k===0){yield picked;return}
  for(let i=start;i<=n-k;i++) yield* groups(n,k-1,i+1,[...picked,i])
}
// SELECT_SUM: parametr karty to dwie wartości po 16 bitów (druga zwykle 0), select_max=1 to tryb „co najmniej”.
export const SUM_OPTIONS=48,SUM_TRIES=20000
const sumValues=c=>{const a=c.amount&0xffff,b=c.amount>>>16;return b?[a,b]:[a]}
const total=list=>list.reduce((n,x)=>n+x,0)
// Największa suma zestawu razem z kartami obowiązkowymi (w trybie dokładnym równa wymaganej).
export const sumTotal=(m,cards)=>m.select_max?total([...(m.selects_must||[]),...cards].map(c=>Math.max(...sumValues(c)))):m.amount
// Te same warunki co w silniku: dokładna suma przy liczbie kart min–max albo próg bez zbędnej karty.
export function sumLegal(m,cards){
  const all=[...(m.selects_must||[]),...cards].map(sumValues)
  if(!all.length)return false
  if(m.select_max){
    const low=all.map(v=>Math.min(...v))
    return total(all.map(v=>Math.max(...v)))>=m.amount&&total(low)-Math.min(...low)<m.amount
  }
  if(cards.length<m.min||cards.length>m.max)return false
  let sums=new Set([0])
  for(const v of all){
    const next=new Set()
    for(const s of sums)for(const x of v)if(s+x<=m.amount)next.add(s+x)
    sums=next
  }
  return sums.has(m.amount)
}
// Ostrzeżenie solvera, gdy choices() oddało niepełną listę (cut).
export const cutIssue=m=>'Obcięty wybór: '+(M[m.type]??m.type)+' (pierwsze '+SUM_OPTIONS+' zestawów kart)'
// Zestawy w kolejności: mniej kart, potem indeksy rosnąco. Inna kopia tej samej karty z tej samej strefy to ten sam zestaw.
// Wynik ma cut=true, gdy lista jest obcięta do SUM_OPTIONS albo przegląd przerwał limit prób.
function sumChoices(m,make){
  const n=m.selects.length,out=[],seen=new Set()
  let tried=0
  for(let k=m.select_max?0:m.min;k<=(m.select_max?n:Math.min(m.max,n));k++){
    for(const indicies of groups(n,k)){
      if(++tried>SUM_TRIES){out.cut=true;return out}
      const cards=indicies.map(i=>m.selects[i])
      if(!sumLegal(m,cards))continue
      const key=cards.map(c=>[c.code,c.controller,c.location,c.amount].join('/')).sort().join('+')
      if(seen.has(key))continue
      if(out.length>=SUM_OPTIONS){out.cut=true;return out}
      seen.add(key)
      out.push(make('Wybierz · '+(cards.map(c=>name(c.code)).join(' + ')||'bez dodatkowych kart')+' (suma '+sumTotal(m,cards)+')',{indicies}))
    }
  }
  return out
}
// Wybór kart (SELECT_CARD) spoza pierwszych SUM_OPTIONS zestawów: tylko w liniach ręcznych. Solver widzi dalej tę samą listę.
// W zapisie linii (picks) to minus maska bitowa indeksów kart, więc mieści się w zakresie pickOk przy najwyżej CARD_SET_MAX kartach.
export const CARD_SET_MAX=48
const groupCount=(n,lo,hi)=>{let all=0;for(let k=lo;k<=Math.min(hi,n);k++){let c=1;for(let i=0;i<k;i++)c=c*(n-i)/(i+1);all+=Math.round(c)}return all}
// Czy lista choices() dla SELECT_CARD gracza pomija część zestawów (wtedy „Własne combo” pozwala wybrać karty po kolei).
// Czy choices() pomija część legalnych zestawów kart (SELECT_CARD ponad SUM_OPTIONS kombinacji, SELECT_TRIBUTE ucięte na 48, SELECT_SUM z cut).
export const choicesCut=(m,options)=>m.type===M.SELECT_CARD?groupCount(m.selects.length,m.min,m.max)>SUM_OPTIONS:m.type===M.SELECT_TRIBUTE?options.length>=48:!!options.cut
export const cardSetCut=m=>m.type===M.SELECT_CARD&&!m.player&&m.selects.length<=CARD_SET_MAX&&groupCount(m.selects.length,m.min,m.max)>SUM_OPTIONS
export function cardSetStep(m,indicies){
  if(m.type!==M.SELECT_CARD||m.player||!Array.isArray(indicies))return null
  const list=[...new Set(indicies)].sort((a,b)=>a-b)
  if(list.length!==indicies.length||list.length<m.min||list.length>m.max||list.some(i=>!Number.isInteger(i)||i<0||i>=Math.min(m.selects.length,CARD_SET_MAX)))return null
  return {label:'Wybierz · '+(list.map(i=>name(m.selects[i].code)).join(' + ')||'pomiń'),response:{type:R.SELECT_CARD,indicies:list}}
}
// Trening z AI: zestaw kart zaznaczony przez gracza spoza listy choices() (ucięta lista). Odpowiedź z indeksów kart i etykieta
// jak w choices(); null przy złym zapisie indeksów. Liczbę kart, sumę i daniny sprawdza silnik (simulator.js answerSet: próba na kopii).
export function cardSetAnswer(m,indicies){
  if(![M.SELECT_CARD,M.SELECT_TRIBUTE,M.SELECT_SUM].includes(m.type)||!Array.isArray(indicies)||!indicies.length)return null
  const list=[...new Set(indicies)].sort((a,b)=>a-b)
  if(list.length!==indicies.length||list.some(i=>!Number.isInteger(i)||i<0||i>=m.selects.length))return null
  const cards=list.map(i=>m.selects[i]),names=cards.map(c=>name(c.code)).join(' + ')
  const label=m.type===M.SELECT_TRIBUTE?'Poświęć · '+names:m.type===M.SELECT_SUM?'Wybierz · '+names+' (suma '+sumTotal(m,cards)+')':'Wybierz · '+names
  return {label,response:{type:R[M[m.type]],indicies:list}}
}
export const cardSetPick=indicies=>-indicies.reduce((mask,i)=>mask+2**i,0)
const maskIndices=mask=>{const out=[];for(let i=0;i<CARD_SET_MAX;i++)if(Math.floor(mask/2**i)%2)out.push(i);return mask<2**CARD_SET_MAX?out:null}
// Opcja z zapisu linii: indeks z choices() albo minus: przy deklaracji nazwy kod karty (declare.js), przy wyborze kart maska.
export const optionAt=(m,options,pick)=>pick<0?(m.player?undefined:(m.type===M.SELECT_CARD?cardSetStep(m,maskIndices(-pick)):declareStep(m,-pick))??undefined):options[pick]
// Linie „do końca tury”: przejście z Main Phase do End Phase jako krok linii. Nie ma go na liście choices(),
// więc zwykłe linie i ich zapisy się nie zmieniają; w zapisie (picks) to indeks o jeden większy niż ostatnia opcja.
// Linia z polem `end` (indeks tego kroku) kończy się wraz z turą, a jej pole to stan po End Phase.
export const END_STEP={label:'Zakończ turę (End Phase)',response:{type:R.SELECT_IDLECMD,action:7,index:null}}
export const canEnd=m=>m.type===M.SELECT_IDLECMD&&m.player===0&&!!m.to_ep
// Jak optionAt(), ale decyzję o indeksie `end` czyta jako przejście do End Phase.
export const optionAtEnd=(m,options,pick,isEnd)=>isEnd?(canEnd(m)&&pick===options.length?END_STEP:undefined):optionAt(m,options,pick)
// Linie „OTK jako drugi” (pole `battle` = scenariusz, `bp` = indeks kroku przejścia): przejście z Main Phase 1 do Battle Phase
// jako krok linii, zapisany jak krok końca tury (indeks o jeden większy niż ostatnia opcja), i opcje SELECT_BATTLECMD.
// Nie ma ich w choices(), bo z choices() korzysta też AI symulatora; linie tury 1 nigdy ich nie mają.
export const BP_STEP={label:'Przejdź do Battle Phase',response:{type:R.SELECT_IDLECMD,action:6,index:null}}
export const canBattle=m=>m.type===M.SELECT_IDLECMD&&m.player===0&&!!m.to_bp
export function battleChoices(m){
  const make=(label,action,index=null)=>({label,response:{type:R.SELECT_BATTLECMD,action,index}})
  return [...m.attacks.map((c,i)=>make('Atak · '+name(c.code),1,i)),...m.chains.map((c,i)=>make('Aktywuj · '+name(c.code),0,i)),
    ...(m.to_m2?[make('Zakończ Battle Phase',2)]:m.to_ep?[make('Zakończ turę (End Phase)',3)]:[])]
}
// choices() z opcjami Battle Phase gracza: dla linii solvera, odtwarzania i zapisu.
export const lineChoices=(m,deck,want)=>m.type===M.SELECT_BATTLECMD&&m.player===0?battleChoices(m):choices(m,deck,want)
// Krok linii o indeksie `at`: przejście (koniec tury albo Battle Phase), gdy to krok `end` / `bp` linii, inaczej zwykła opcja.
export function optionAtLine(m,options,pick,at,line){
  if(Number.isInteger(line?.bp)&&at===line.bp)return canBattle(m)&&pick===options.length?BP_STEP:undefined
  return optionAtEnd(m,options,pick,Number.isInteger(line?.end)&&at===line.end)
}
// want: krok z zapisu linii; jego zadeklarowana nazwa spoza talii dołącza do listy, o ile filtr silnika ją dopuszcza.
export function choices(m,deck,want){
  const type=R[M[m.type]]
  const make=(label,data)=>({label,response:{type,...data}})
  const pick=(cards,action)=>cards.map((c,index)=>make(action+' · '+name(c.code),{index}))
  if(m.player===1){
    if(m.type===M.SELECT_CHAIN&&!m.forced) return [make('Przeciwnik pasuje',{index:null})]
    // Bierny przeciwnik nie korzysta z propozycji efektu (np. przywołania z własnej talii przy Dark Magical Curtain).
    if(m.type===M.SELECT_YESNO||m.type===M.SELECT_EFFECTYN) return [make('Przeciwnik odmawia',{yes:false})]
    return []
  }
  switch(m.type){
    case M.SELECT_SUM:
      return sumChoices(m,make)
    case M.SELECT_IDLECMD:
      return [[m.activates,5,'Aktywuj'],[m.summons,0,'Normal Summon'],[m.special_summons,1,'Special Summon'],[m.spell_sets,4,'Ustaw']]
        .flatMap(([cards,action,label])=>cards.map((c,index)=>make(label+' · '+name(c.code),{action,index})))
    case M.SELECT_PLACE:{
      const places=[]
      for(let i=0;i<32 && places.length<m.count;i++){
        if(!(m.field_mask & (1<<i))) places.push({player:i>>4,location:(i&8)?8:4,sequence:i%8})
      }
      const out=[make('Strefa '+places.map(x=>x.sequence+1).join(', '),{places})]
      // Pierwsza wolna strefa pozostaje opcją 0 dla zgodności z zapisanymi liniami.
      const zones=m.place_zones,code=m.place_card,first=places[0]
      if(m.count!==1||!zones||!code||!first||first.player!==0||first.location!==4)return out
      if(!effectPlaceMatters(zones,code,card)){
        // Nawet bez efektu zależnego od strzałek można zablokować kolejny Link Summon.
        // Pozwól np. przywołać Fraktalla poza ostatnią strefą wskazywaną przez Ferrijit.
        // Opcja zapasowa (spare, zawsze ostatnia): legalna przy imporcie, odtwarzaniu i dla gracza, ale przeszukiwanie i AI jej nie rozgałęziają (searchChoices).
        if(first.sequence<5){
          const linked=new Set(zones.flatMap((id,i)=>id?effectLinkTargets(i,card(id)?.link_marker||0):[]))
          if(linked.has(first.sequence))for(let seq=first.sequence+1;seq<5;seq++){
            if((m.field_mask&(1<<seq))||linked.has(seq))continue
            out.push(make('Strefa '+(seq+1),{places:[{player:0,location:4,sequence:seq}]}))
            out.spare=1
            break
          }
        }
        return out
      }
      const seen=new Set([effectPlaceSign(zones,code,first.sequence,card)])
      for(let seq=first.sequence+1;seq<7;seq++){
        if(m.field_mask&(1<<seq))continue
        const sign=effectPlaceSign(zones,code,seq,card)
        if(seen.has(sign))continue
        seen.add(sign)
        out.push(make('Strefa '+(seq+1),{places:[{player:0,location:4,sequence:seq}]}))
      }
      return out
    }
    case M.SELECT_POSITION:{
      const position=[1,4,8,2].find(x=>x&m.positions)
      return [make('Pozycja '+({1:'ATK',4:'DEF',8:'zakryta DEF',2:'zakryta ATK'})[position],{position})]
    }
    case M.SELECT_CHAIN:
      return [...pick(m.selects,'Dołącz do łańcucha'),...(m.forced?[]:[make('Pas',{index:null})])]
    case M.SELECT_YESNO:
    case M.SELECT_EFFECTYN:
      return [true,false].map(yes=>make((m.code?name(m.code)+' · ':'')+(yes?'Tak':'Nie'),{yes}))
    case M.ANNOUNCE_CARD:{
      // Use one permitted name from this deck for the passive-opponent scenario (index 0 keeps recorded lines stable).
      // Any other name comes from the player or the AI as a declared step, not from this list.
      const id=[...deck.main,...deck.extra].find(id=>cardMatchesOpcode(card(id),m.opcodes))
      const other=want?.response?.card&&want.response.card!==id?declareStep(m,want.response.card):null
      return [...(id?[make('Zadeklaruj · '+name(id),{card:id})]:[]),...(other?[other]:[])]
    }
    case M.ANNOUNCE_RACE:
    case M.ANNOUNCE_ATTRIB:
      return bitChoices(m)
    case M.SELECT_TRIBUTE:{
      const out=[]
      for(let k=1;k<=Math.min(m.max,m.selects.length);k++){
        for(const indicies of groups(m.selects.length,k)){
          const value=indicies.reduce((sum,i)=>sum+m.selects[i].release_param,0)
          if(value<m.min)continue
          out.push(make('Poświęć · '+indicies.map(i=>name(m.selects[i].code)).join(' + '),{indicies}))
          if(out.length>=48)return out
        }
      }
      return out
    }
    case M.ANNOUNCE_NUMBER:
      return m.options.map((n,value)=>make("Liczba · "+n,{value})).reverse()
    case M.SORT_CARD:
    case M.SORT_CHAIN:
      return [{label:"Zachowaj kolejność",response:{type:R.SORT_CARD,order:null}}]
    case M.SELECT_OPTION:
      return m.options.map((_,index)=>make('Opcja '+(index+1),{index}))
    case M.SELECT_UNSELECT_CARD:
      return [...(m.can_finish?[make('Zatwierdź',{index:null})]:[]),...pick(m.select_cards,'Wybierz')]
    case M.SELECT_CARD:{
      const out=[]
      // Zestaw z zapisu linii ręcznej spoza listy dołącza na końcu (jak zadeklarowana nazwa).
      const withSet=list=>{const extra=want?.response?.indicies&&cardSetStep(m,want.response.indicies);if(extra&&!list.some(c=>equal(c,extra)))list.push(extra);return list}
      for(let k=m.min;k<=Math.min(m.max,m.selects.length);k++){
        for(const indicies of groups(m.selects.length,k)){
          out.push(make('Wybierz · '+(indicies.map(i=>name(m.selects[i].code)).join(' + ')||'pomiń'),{indicies}))
          if(out.length>=48) return withSet(out)
        }
      }
      return out
    }
    default:return []
  }
}
// Opis opcji wyboru strefy dla gracza (części: strefa, wskazujące ją Linki, ile wskaże karta z warunkiem strzałek);
// null, gdy strefa nie wpływa na układ wskazań. Etykieta opcji zostaje „Strefa N”, bo trafia do zapisanych linii.
export function placeAbout(m,c,who=0){
  const places=c.response?.places,p=places?.[0]
  if(m.type!==M.SELECT_PLACE||places?.length!==1||p.player!==who||p.location!==4||!m.place_zones||!m.place_card||!effectPlaceMatters(m.place_zones,m.place_card,card))return null
  return effectPlaceAbout(m.place_zones,m.place_card,p.sequence,card,name)
}
// Pole zapisane przed zapisem stref (board.zones) porównujemy bez nich.
const unzoned=x=>{const {zones,...rest}=x;return rest}
export const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b)||!!a&&!!b&&typeof a==='object'&&typeof b==='object'&&('zones' in a)!==('zones' in b)&&JSON.stringify(unzoned(a))===JSON.stringify(unzoned(b))
// Opcje przeszukiwania (solver, AI): lista choices() bez opcji zapasowych z jej końca (spare), więc indeksy reszty się nie zmieniają.
// Opcja zapasowa zostaje, gdy to krok zapisu `want` (krok linii-ziarna albo funkcja, np. krok planu AI).
export function searchChoices(options,want){
  if(!options?.spare)return options
  const n=options.length-options.spare,wanted=typeof want==='function'?want:c=>!!want&&equal(c,want)
  const out=options.filter((c,i)=>i<n||wanted(c))
  if(options.cut)out.cut=options.cut
  return out
}
// Test tury rywala dla linii do końca tury: pole po End Phase odczytane w paczce z pierwszym NEW_TURN rywala,
// tam gdzie `stopOnTurn: 1` robi ostatni odczyt w replay() i lesson().
export function turnBoard(){
  const w={board:null,feed(messages,snapshot){if(!w.board&&messages.some(m=>m.type===M.NEW_TURN&&m.player===1))w.board=snapshot()}}
  return w
}
const rivalWindow=m=>m.type===M.SELECT_CHAIN&&m.player===1&&!m.forced
const rivalPass=s=>s.label==='Przeciwnik pasuje'
const PASS={type:R.SELECT_CHAIN,index:null}
// Kroki linii do końca tury (raw z reconstruct: steps z przejściem i End Phase, board po End Phase) w teście z inną talią
// rywala. Okna rywala zależą od jego kart: krok „Przeciwnik pasuje” bez okna jest pomijany, okno bez kroku dostaje pas.
// feed(m) zwraca odpowiedź albo null, gdy linia jest odtworzona, a pole po End Phase zgadza się z zapisem;
// feed.messages trzeba podać do onMessages pojedynku.
export function endFeed(deck,raw){
  let at=0,done=false
  const turn=turnBoard()
  const feed=m=>{
    if(done)return null
    while(at<raw.steps.length&&rivalPass(raw.steps[at])&&!rivalWindow(m))at++
    if(at<raw.steps.length){
      if(rivalWindow(m)&&!rivalPass(raw.steps[at]))return PASS
      const s=raw.steps[at++]
      if(equal(s,END_STEP)?!canEnd(m):!choices(m,deck,s).some(c=>equal(c,s)))throw Error('Rozbieżność drogi do pola')
      return s.response
    }
    if(!turn.board){
      if(rivalWindow(m))return PASS
      throw Error('Nie można zakończyć tury')
    }
    if(!equal(turn.board,raw.board))throw Error('Pole po End Phase różni się od zapisu')
    done=true
    return null
  }
  feed.messages=turn.feed
  return feed
}
// Obrażenia zadane rywalowi w pojedynku: suma DAMAGE, LP rywala, pole odczytane z komunikatem WIN gracza (wariant FTK).
export function burnTracker(start=8000){
  const t={dealt:0,lp:start,won:null,feed(ms,snapshot){
    for(const m of ms){
      if(m.type===M.DAMAGE&&m.player===1){t.dealt+=m.amount;t.lp=Math.max(0,t.lp-m.amount)}
      else if(m.type===M.RECOVER&&m.player===1)t.lp+=m.amount
      else if(m.type===M.LPUPDATE&&m.player===1&&Number.isFinite(m.lp))t.lp=m.lp
      else if(m.type===M.WIN&&m.player===0&&!t.won)t.won=snapshot()
    }
  }}
  return t
}
export function replay(deck,opening,line,frames,settings){
  let i=0,ok=false
  // Linia OTK jako drugi: tury 1 i 2 bez zagrań (battle.js), krok `bp` to przejście do Battle Phase, koniec w Main Phase 2 albo zwycięstwem.
  const bp=Number.isInteger(line.bp)?line.bp:-1
  // Linia do końca tury: po kroku `end` gra toczy się w End Phase i kończy z turą (stopOnTurn).
  const end=line.end!=null
  // Linia FTK (win): kończy się zwycięstwem, pole = odczyt z komunikatem WIN; linia z `damage` ma zadać dokładnie tyle obrażeń.
  const burn=burnTracker(settings?.rivalLP),win=line.win===true
  const dealt=()=>line.damage==null||burn.dealt===line.damage
  // Linia przez turę rywala: po turze rywala także ta sama liczba usuniętych kart rywala i kart na jego polu.
  const rival=line.rival!=null?rivalTracker():null
  runnerFor(line)(deck,opening,(m,snapshot,extra,layout,query)=>{
    if(win&&burn.won){ok=i===line.steps.length&&dealt()&&equal(burn.won,line.board);return}
    if(!m){ok=end&&i===line.steps.length&&equal(snapshot(),line.board)&&(!rival||rival.removed===line.removed&&rivalField(query)===line.theirs);return}
    if(frames&&m.type===M.SELECT_IDLECMD) frames.push({offset:i,board:snapshot()})
    if(i===line.steps.length){
      ok=!end&&!win&&m.type===M.SELECT_IDLECMD && equal(snapshot(),line.board)&&dealt()
      return
    }
    const step=line.steps[i++]
    if(end&&i-1===line.end?!(canEnd(m)&&equal(step,END_STEP)):i-1===bp?!(canBattle(m)&&equal(step,BP_STEP)):!lineChoices(m,deck,step).some(c=>equal(c,step))) throw Error('Rozbieżność decyzji')
    return step.response
  },{...settings,...(end?{stopOnTurn:1}:{}),onMessages(ms,snapshot){burn.feed(ms,snapshot);rival?.feed(ms);settings?.onMessages?.(ms,snapshot)}})
  // Zwycięstwo po ostatnim kroku bez kolejnej decyzji silnika.
  if(win&&!ok&&burn.won)ok=i===line.steps.length&&dealt()&&equal(burn.won,line.board)
  return ok
}
