import {OcgMessageType as M} from 'ocgcore-wasm'
import {generator} from './trials.js'
import {card} from './cards.js'

// Świat planu: kopia pojedynku, w której AI układa turę, nie może zdradzać tego, czego AI nie wie przy stole. Kopia silnika niesie prawdziwą
// kolejność obu talii, prawdziwe ukryte karty rywala i prawdziwy generator losowy, więc przed pierwszą decyzją symulacji:
// 1) nieznana część własnej talii AI dostaje nowy układ: kody w stałej kolejności, potem tasowanie z ziarna, które nie zależy od prawdziwego
//    układu (dwa stoły różniące się tylko tym układem dają ten sam świat),
// 2) każda ukryta karta rywala (ręka, zakryte na polu i wygnane, talia, Extra Deck) staje się kartą bez efektów,
// 3) generator losowy silnika przeskakuje dalej, niż sięgnie bieżąca tura (monety, kości, tasowania i losowe odrzucenia).
// Karty, których położenie AI zna (knows), i karty jawne zostają na miejscu. Prawdziwy pojedynek nie jest dotykany.

// Czyste karty zastępcze: zwykły potwór, pułapka, czar pola i potwór Fusion bez efektów i archetypów. W silniku nie mają żadnego efektu.
export const BLANK={monster:10262698,trap:83968380,field:81380218,extra:6840573}
const LISTS=[1,2,32,64],SLOTS=[4,8],FLAGS=3|0x100000
const up=position=>!!(position&5)
const open=c=>up(c.position)||!!c.isPublic
// Skok generatora: więcej losowań, niż zużywa jedna tura (tasowanie talii to ok. 40), i za każdym razem inny.
const SKIP=4096
const NORMAL=0x10

// Wiedza stron o położeniu ukrytych kart, zebrana z komunikatów przy stole (strony jak w treningu). Odpowiada tylko na pytanie „czy ta strona
// wie, co tu leży”; samą kartę podaje silnik. Miejsca na listach (talia, ręka, wygnane, Extra Deck) liczone jak w silniku: ostatnie w talii to wierzch.
// sizes: na starcie [{1: karty w talii, 64: karty w Extra Decku} strony 0, strony 1].
export function cardSight(sizes=[{},{}]){
  const none=()=>[false,false]
  const lists=[0,1].map(p=>new Map(LISTS.map(l=>[l,Array.from({length:sizes[p]?.[l]??0},none)])))
  const slots=[0,1].map(()=>new Map())
  const both=[true,true]
  const get=at=>LISTS.includes(at.location)?lists[at.controller].get(at.location)[at.sequence]:slots[at.controller].get(at.location+':'+at.sequence)
  const grow=(list,n)=>{while(list.length<n)list.push(none())}
  function take(at){
    if(LISTS.includes(at.location)){
      const list=lists[at.controller].get(at.location)
      return at.sequence<list.length?list.splice(at.sequence,1)[0]:none()
    }
    const key=at.location+':'+at.sequence,had=slots[at.controller].get(key)
    slots[at.controller].delete(key)
    return had??none()
  }
  function put(at,seen){
    if(LISTS.includes(at.location)){
      const list=lists[at.controller].get(at.location)
      grow(list,at.sequence)
      list.splice(at.sequence,0,seen)
    }else if(SLOTS.includes(at.location))slots[at.controller].set(at.location+':'+at.sequence,seen)
  }
  // Kto widzi kartę w miejscu: własna ręka i pole zawsze, talia i Extra Deck nie (Extra Deck właściciel zna, ale o niego nikt nie pyta), reszta odkryta.
  const sees=at=>[0,1].map(p=>p===at.controller&&!!(at.location&46)||!(at.location&67)&&up(at.position)||!!(at.location&0x90))
  const forget=(p,location)=>{const list=lists[p].get(location);for(let i=0;i<list.length;i++)list[i]=none()}
  const mark=(at,who)=>{
    const seen=who.slice(),had=get(at)??none(),now=had.map((x,i)=>x||seen[i])
    if(LISTS.includes(at.location)){const list=lists[at.controller].get(at.location);grow(list,at.sequence+1);list[at.sequence]=now}
    else if(SLOTS.includes(at.location))slots[at.controller].set(at.location+':'+at.sequence,now)
  }
  const only=p=>[p===0,p===1]
  // Materiał pod Xyz: komunikat podaje strefę samego potwora (pole albo Extra Deck), a od karty na miejscu odróżnia go tylko overlay_sequence.
  const placed=at=>!!at.location&&!(at.location&0x80)&&at.overlay_sequence==null
  return {
    feed(messages){
      for(const m of messages){
        if(m.type===M.MOVE){
          // Karta powstała z niczego (żeton) i materiał pod Xyz nie mają miejsca na liście; oba są jawne.
          const from=placed(m.from)?m.from:null,to=placed(m.to)?m.to:null
          const before=from?sees(from):both,had=from?take(from):both
          if(to)put(to,had.map((x,i)=>x||before[i]))
        }
        else if(m.type===M.DRAW){
          const deck=lists[m.player].get(1),hand=lists[m.player].get(2)
          // Znana karta z wierzchu talii jest dalej znana w ręce.
          for(const _ of m.drawn)hand.push(deck.pop()??none())
        }
        else if(m.type===M.SHUFFLE_DECK)forget(m.player,1)
        else if(m.type===M.SHUFFLE_HAND)forget(m.player,2)
        else if(m.type===M.SHUFFLE_EXTRA)forget(m.player,64)
        else if(m.type===M.SHUFFLE_SET_CARD){
          for(const c of m.cards)for(const at of [c.from,c.to])if(at.location)slots[at.controller].delete(at.location+':'+at.sequence)
        }
        else if(m.type===M.SWAP){
          const [a,b]=[m.card1,m.card2],x=take(a),y=take(b)
          put(b,x);put(a,y)
        }
        else if(m.type===M.POS_CHANGE&&up(m.prev_position))mark(m,both)
        else if(m.type===M.CONFIRM_DECKTOP||m.type===M.CONFIRM_EXTRATOP){for(const c of m.cards)mark(c,both)}
        else if(m.type===M.CONFIRM_CARDS)for(const c of m.cards){if(c.location&&!(c.location&0x90))mark(c,only(m.player))}
        // Układanie wierzchu talii: nową kolejność zna tylko ten, kto układa.
        else if(m.type===M.SORT_CARD)for(const c of m.cards){if(c.location===1){const list=lists[c.controller].get(1);grow(list,c.sequence+1);list[c.sequence]=only(m.player)}}
        // Zamiana talii z cmentarzem kończy się tasowaniem: zostaje sama liczba kart, którą i tak podaje silnik.
        else if(m.type===M.SWAP_GRAVE_DECK){lists[m.player].set(1,[]);forget(m.player,64)}
      }
    },
    // size: liczba kart strefy według silnika. Gdy zapis jej nie zgadza się z silnikiem, strona nie zna żadnego miejsca (ostrożniej niż zgadywać).
    knows(viewer,p,location,sequence,size=null){
      if(SLOTS.includes(location))return !!slots[p].get(location+':'+sequence)?.[viewer]
      const list=lists[p].get(location)
      return !!list&&(size==null||size===list.length)&&!!list[sequence]?.[viewer]
    }
  }
}

// Zdarzenia losowe z punktu widzenia strony 0: wynik, którego świat planu nie zna. feed(komunikat) zwraca true przy dobraniu, monecie, kości,
// losowym wskazaniu, odkryciu wierzchu własnej talii i karcie, która zeszła z tego wierzchu bez wyboru AI (np. odrzucenie kart z talii).
// size: liczba kart w talii (wierzch to ostatnie miejsce); chosen: AI wybiera teraz karty z talii, więc ich ruch nie jest losem.
export function luckWatch(size,chosen=false){
  const own=at=>at.controller===0&&at.location===1
  return {
    copy:()=>luckWatch(size,chosen),
    feed(m){
      if(m.player===0&&[m.selects,m.select_cards].some(list=>list?.some(own))){chosen=true;return false}
      if(m.type===M.SELECT_IDLECMD||m.type===M.CHAIN_SOLVING||m.type===M.SHUFFLE_DECK)chosen=false
      if(m.type===M.DRAW&&m.player===0){size-=m.drawn.length;return true}
      if(m.type===M.MOVE){
        const top=own(m.from)&&m.from.sequence===size-1
        if(own(m.from))size--
        if(own(m.to))size++
        return top&&!chosen
      }
      // Talia zamieniona z cmentarzem: jej liczby komunikat nie podaje, więc wierzchu dalej nie rozpoznajemy.
      if(m.type===M.SWAP_GRAVE_DECK&&m.player===0)size=NaN
      return m.type===M.TOSS_COIN||m.type===M.TOSS_DICE||m.type===M.RANDOM_SELECTED||m.type===M.CONFIRM_DECKTOP&&m.player===0
    }
  }
}

// Kod, pod którym leży skrypt karty: inna grafika (alias o numerze bliższym niż 10, tak liczy silnik) nie ma własnego.
export function scriptCode(code){
  const alias=card(code)?.alias
  return alias&&Math.abs(alias-code)<10?alias:code
}
// Skrypt, który zamienia kopię w świat planu. query(strona, strefa, flagi): karty kopii; world: {viewer, knows(strona, strefa, miejsce, liczba),
// seed, stream, idle (swobodna decyzja: silnik nie trzyma czekających efektów ukrytych kart)}.
// Zwraca też rows [strona, strefa, miejsce, kod], do sprawdzenia w testach.
export function worldScript(query,{viewer,knows,seed,stream,idle=true}){
  const rival=1-viewer,rng=generator(seed,stream),own=[],blank=[]
  const hidden=(p,location,shown=open)=>{
    const cards=query(p,location,FLAGS),size=cards.filter(Boolean).length
    return cards.map((c,sequence)=>({c,sequence})).filter(({c,sequence})=>c&&!shown(c)&&!knows(p,location,sequence,size))
  }
  const at=hidden(viewer,1),codes=at.map(({c})=>c.code).sort((a,b)=>a-b)
  for(let i=codes.length-1;i>0;i--){const j=rng.below(i+1);[codes[i],codes[j]]=[codes[j],codes[i]]}
  // Każda karta od nowa, także ta, która wypadła na swoim miejscu: inaczej numery efektów w silniku zdradzałyby prawdziwy układ.
  at.forEach(({sequence},i)=>own.push([viewer,1,sequence,codes[i],scriptCode(codes[i]),card(codes[i])?.type&NORMAL?1:0]))
  for(const [location,code] of [[1,BLANK.monster],[2,BLANK.monster],[32,BLANK.monster],[64,BLANK.extra],[4,BLANK.monster],[8,BLANK.trap]])
    for(const {sequence} of hidden(rival,location))blank.push([rival,location,sequence,location===8&&sequence===5?BLANK.field:code])
  const list=rows=>'{'+rows.map(r=>'{'+r.join(',')+'}').join(',')+'}'
  // Recreate(kod, 11 pustych pól danych, wymiana efektów). Bez ostatniego argumentu na swoim miejscu karta zmienia kod, a gra dalej starymi efektami.
  // SetSPSummonOnce to pole samej karty, a nie efekt, więc przeżywa Recreate: bez zerowania limit „raz na turę” (np. Abominable Unchained Soul)
  // zostawałby w prawdziwym miejscu tej karty w talii i zdradzał je. Skrypt nowego kodu ustawia go od nowa.
  // Zwykły potwór nie ma skryptu i silnik pomija u niego wymianę, więc stare efekty zdejmujemy sami.
  // Inna grafika: najpierw efekty spod kodu skryptu, potem sam kod grafiki, bo kroki planu muszą nosić kody ze stołu.
  // bind: Recreate zostawia karcie klasę Lua pierwotnego kodu, a z niej skrypty czytają listy (listed_names, listed_series, materiały).
  // Metatablicy karty nie da się podmienić, więc stara klasa pyta najpierw o nową klasę tej karty. c.__index musi dalej dawać klasę (GetMetatable).
  // Karta, której efekt jest na łańcuchu, jest już jawna. Efekty kart rywala zdejmujemy tylko w swobodnej decyzji: w innym oknie silnik może
  // na nie jeszcze wskazywać.
  const lua=`local n,now=nil,{}
local function bind(c,code)
  now[c]=_G['c'..code] or setmetatable({},Card)
  local class=getmetatable(c)
  local was=rawget(class,'__index')
  if type(was)=='function' then return end
  rawset(class,'__index',function(o,k) local t=now[o] or was if k=='__index' then return t end return t[k] end)
end
local function strip(c) for _,e in ipairs({c:GetOwnEffects()}) do e:Reset() end end
for _,x in ipairs(${list(own)}) do
  local c=Duel.GetFieldCard(x[1],x[2],x[3])
  if x[6]==1 then strip(c) end
  c:SetSPSummonOnce(0)
  c:Recreate(x[5],n,n,n,n,n,n,n,n,n,n,n,true)
  if x[4]~=x[5] then c:Recreate(x[4]) end
  bind(c,x[5])
end
for _,x in ipairs(${list(blank)}) do
  local c=Duel.GetFieldCard(x[1],x[2],x[3])
  if not c:IsStatus(STATUS_CHAINING) then
    ${idle?'strip(c)':''}
    c:SetSPSummonOnce(0)
    c:Recreate(x[4])
    bind(c,x[4])
  end
end
for i=1,${SKIP+rng.below(SKIP)} do Duel.GetRandomNumber(0,1) end`
  return {lua,rows:[...own,...blank]}
}
