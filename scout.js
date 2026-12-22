import {isHandtrap,respondsFast,replyProfile} from './sim-ai.js'
import {lineActs,scoutModel,scoutClean} from './scout-data.js'
export {lineActs,scoutModel,scoutClean}

// Wiedza AI o talii rywala jako o ARCHETYPIE (jak człowiek znający meta) i wybory AI przy jawnej ręce rywala.
// Model (scout-data.js) powstaje z biblioteki linii talii: otwarcia, oceny pól końcowych i karty aktywowane w liniach, a gdy talia
// ma policzony ranking linii, także z jego choke pointów (insight-data.js). Nie ma w nim listy talii ani niczego o bieżącej grze: o tym, co rywal
// trzyma w ręce, mówi wyłącznie silnik (isPublic, CONFIRM_CARDS), a funkcje tutaj dostają już tylko karty jawne.
// Bez silnika, bez DOM i bez node:* (moduł trafia do workera strony).

// Efekt, który każe rywalowi grać z odkrytą ręką albo pozwala ją obejrzeć, oraz efekt z deklaracją nazwy karty.
const REVEALS=/opponent must keep (?:their|his\/her|its) hand revealed|look at your opponent's hand|your opponent (?:reveals|shows|must reveal) (?:their|his\/her) (?:entire )?hand|reveal (?:all cards in )?your opponent's hand/i
const DECLARES=/declare 1 card name/i
export const revealsHand=text=>REVEALS.test(String(text||''))
export const declaresName=text=>DECLARES.test(String(text||''))

// Jaką część linii zrywa zablokowanie karty, gdy analiza tego nie zmierzyła: karta otwarcia całość, dalszy krok tym więcej,
// im wcześniej linia go aktywuje (pierwszy krok po otwarciu większość, ostatni prawie nic).
// SPENT: karta, której efekt rywal już aktywował w tej turze (większość efektów archetypów działa raz na turę), jest warta ułamek.
const BREAK_OPENING=1,BREAK_STEP=0.8,CHOKE_MIN=2,SPENT=0.25,EPS=1e-9
const SEARCH=/\badd\b[^.]*\bfrom your (?:Main )?Deck\b|from your Deck to your hand|from your (?:hand or )?Deck\b/i
const SUMMON=/\bSpecial Summon\b/i
const FROM_HAND=/(?:discard|send|banish|reveal|Special Summon) this card(?: from your hand| in your hand)?|this card (?:in|from) your hand|activate this card from your hand/i
const same=id=>id

function fits(hand,opening){
  const left=hand.slice()
  for(const id of opening){
    const i=left.indexOf(id)
    if(i<0)return false
    left.splice(i,1)
  }
  return true
}
const usable=model=>!!model&&Array.isArray(model.lines)&&model.lines.length>0
// Linie i choke pointy pod nazwami głównymi (canon: kod → kod, pod którym silnik pozwala zadeklarować tę kartę).
function named(model,canon){
  const lines=model.lines.map(l=>({o:l.o,s:l.s,a:[...new Set(l.a.map(canon))],first:new Set(l.o.map(canon))}))
  const chokes=new Map()
  for(const [id,[m,t]] of Object.entries(model.chokes||{})){
    const k=canon(Number(id)),x=chokes.get(k)??[0,0]
    chokes.set(k,[x[0]+m,x[1]+t])
  }
  const count=new Map()
  for(const l of lines)for(const id of l.a)count.set(id,(count.get(id)||0)+1)
  return {lines,chokes,count}
}
// Część prób analizy, w których przerwanie karty zostawiło talię bez pola (choke point z rankingu linii); 0 bez danych.
function choke(known,id){
  const c=known.chokes.get(id)
  return c&&c[1]>=CHOKE_MIN?Math.max(0,Math.min(1,c[0]/c[1])):0
}
// Jaką część linii zrywa zablokowanie karty: domyślna z miejsca w linii, WZMOCNIONA choke pointem z analizy (blokada nazwy na całą
// turę zatrzymuje co najmniej tyle, ile jeden handtrap w tym oknie, więc zmierzony odsetek jest dolną granicą).
function breaks(known,line,id){
  const at=line.a.indexOf(id)
  if(at<0)return 0
  return Math.max(line.first.has(id)?BREAK_OPENING:BREAK_STEP*(1-at/line.a.length),choke(known,id))
}
const copies=(list,id)=>list.filter(x=>x===id).length
// Większa strata rywala, potem karta widoczna (ręka, pole, cmentarz), karta aktywowana w większej liczbie linii talii, mocniejszy
// choke point z analizy, liczba widocznych kopii, kod.
function order(a,b){
  return b.drop-a.drop>EPS?1:a.drop-b.drop>EPS?-1:Number(b.seen)-Number(a.seen)||b.lines-a.lines||(b.choke||0)-(a.choke||0)||b.copies-a.copies||a.code-b.code
}
// Karta, której zablokowanie najbardziej obniża najlepszą linię dostępną rywalowi z JAWNYCH kart. hand: kody kart ręki, które silnik
// oznaczył jako jawne; allowed(kod): czy efekt pozwala zadeklarować tę nazwę. field: odkryte karty rywala na polu (zagrane już karty
// otwarcia dalej wskazują, którą linią rywal idzie), grave: jego cmentarz, spent: nazwy, których efekt rywal już aktywował w tej turze.
// Kandydaci: karty widoczne w ręce i na polu oraz karty aktywowane w liniach pasujących do jawnych kart (choke point linii bywa kartą,
// którą linia dopiero wyszukuje albo której efekt pada z cmentarza). Karta bez aktywacji w liniach ma stratę 0 i nie jest wybierana.
export function blockPick(model,hand,allowed=()=>true,canon=same,{field=[],grave=[],spent=null}={}){
  const open=[...(hand||[]),...field]
  if(!usable(model)||!open.length)return null
  const known=named(model,canon),fit=known.lines.filter(l=>fits(open,l.o)),seen=open.map(canon),visible=new Set([...seen,...grave.map(canon)])
  const best=Math.max(0,...fit.map(l=>l.s))
  if(!(best>0))return null
  const ranked=[...new Set([...seen,...fit.flatMap(l=>l.a)])].filter(id=>allowed(id)).map(code=>{
    const left=Math.max(0,...fit.map(l=>l.s*(1-breaks(known,l,code))))
    return {code,drop:(best-left)*(spent?.has(code)?SPENT:1),best,left,lines:known.count.get(code)||0,seen:visible.has(code),copies:copies(seen,code),choke:choke(known,code),measured:(known.chokes.get(code)?.[1]??0)>=CHOKE_MIN}
  }).sort(order)
  return ranked[0]&&ranked[0].drop>EPS?{...ranked[0],how:'linie',ranked}:null
}
// Deklaracja bez wglądu w rękę: karta, której blokada zrywa największą część linii talii (średnio na otwarcie).
export function blindPick(model,allowed=()=>true,canon=same){
  if(!usable(model))return null
  const known=named(model,canon),per=new Map(),mass=new Map()
  for(const l of known.lines)per.set(l.o.join(),(per.get(l.o.join())||0)+1)
  for(const l of known.lines)for(const id of l.a)mass.set(id,(mass.get(id)||0)+l.s*breaks(known,l,id)/per.get(l.o.join()))
  const ranked=[...mass].filter(([id])=>allowed(id)).map(([code,drop])=>({code,drop,lines:known.count.get(code)||0,seen:false,copies:0})).sort(order)
  return ranked[0]&&ranked[0].drop>EPS?{...ranked[0],how:'biblioteka',ranked}:null
}
// Tura rywala BEZ wglądu w rękę: ile linii archetypu zrywa zatrzymanie karty, którą rywal właśnie aktywował, i czy w tych samych
// liniach czeka jeszcze cenniejszy cel. open: wyłącznie jawne karty rywala (pokazane w tej turze, odkryte pole, karta na łańcuchu),
// nigdy ukryta ręka; spent: nazwy aktywowane wcześniej w tej turze; reach(kod): czy odpowiedź AI w ogóle sięga takiej karty.
// Linia pasuje, gdy rywal pokazał choć jedną kartę jej otwarcia; liczy się częścią otwarcia, którą widać (reszta może być w ręce),
// a linia z oceną 0 (pole bez interakcji) nadal jest linią, którą rywal chce dograć (LINE_BASE).
// share: jaką część najlepszej pasującej linii zrywa ta karta (0 dla karty spoza linii), later: największy share karty, którą te
// linie aktywują PÓŹNIEJ (next: jej kod), last: karta zamyka pasującą linię. Pusty model albo brak pasujących linii: same zera.
const LINE_BASE=1
export function lineThreat(model,{open=[],spent=null,reach=null}={},code,canon=same){
  const none={share:0,later:0,next:0,last:false,lines:0}
  if(!usable(model)||!code)return none
  const known=named(model,canon),id=canon(code),seen=new Set([...open.map(canon),id])
  const fit=[]
  for(const l of known.lines){
    const hits=l.o.filter(x=>seen.has(canon(x))).length
    if(hits)fit.push({l,w:(Math.max(0,l.s)+LINE_BASE)*hits/l.o.length})
  }
  if(!fit.length)return none
  const best=Math.max(...fit.map(f=>f.w))
  const cut=x=>(best-Math.max(...fit.map(f=>f.w*(1-breaks(known,f.l,x)))))/best
  const ahead=new Set()
  let last=false
  for(const {l} of fit){
    const at=l.a.indexOf(id),rest=l.a.slice(at+1).filter(x=>x!==id&&!spent?.has(x))
    if(at>=0&&!rest.length)last=true
    for(const x of rest)if(!reach||reach(x))ahead.add(x)
  }
  let later=0,next=0
  for(const x of ahead){
    const v=cut(x)
    if(v>later+EPS){later=v;next=x}
  }
  return {share:cut(id)*(spent?.has(id)?SPENT:1),later,next,last,lines:fit.length}
}
// Zapas dla talii bez biblioteki i analizy: starter z jawnej ręki według tekstu („dodaj z talii”, Special Summon) i liczby widocznych kopii.
// Liczą się wyłącznie karty widoczne; karta odpowiadająca z ręki w turze przeciwnika (handtrap) nie jest starterem.
export function starterPick(hand,allowed=()=>true,lookup=()=>null,canon=same){
  if(!hand?.length)return null
  const seen=hand.map(canon)
  const ranked=[...new Set(seen)].filter(id=>allowed(id)).map(code=>{
    const c=lookup(code)||{},t=String(c.text||'')
    const drop=isHandtrap(c)?0:(SEARCH.test(t)?3:0)+(SUMMON.test(t)?2:0)
    return {code,drop:drop?drop+0.5*(copies(seen,code)-1):0,lines:0,seen:true,copies:copies(seen,code)}
  }).sort(order)
  return ranked[0]&&ranked[0].drop>EPS?{...ranked[0],how:'tekst',ranked}:null
}
// Własna tura AI: jawna karta rywala, która może odpowiedzieć na plan AI. cards: [{code, hand}] (hand: karta z jawnej ręki;
// inaczej odkryta na polu, w cmentarzu albo wśród wygnanych). Negacja aktywacji ponad negację efektów i usuwanie, potem reszta.
export function replyPick(cards,allowed=()=>true,lookup=()=>null,canon=same){
  const seen=new Map()
  for(const x of cards||[]){
    const code=x?.code?canon(x.code):0
    if(!code||!allowed(code))continue
    const c=lookup(code)
    if(!c||!respondsFast(c)||x.hand&&!(isHandtrap(c)||FROM_HAND.test(String(c.text||''))))continue
    const p=replyProfile(c.text),worth=p.negActivation?3:p.negEffects||p.removes?2.5:1.5
    const e=seen.get(code)??{code,worth,n:0,seen:false}
    e.n++;e.seen||=!!x.hand
    seen.set(code,e)
  }
  const ranked=[...seen.values()].map(e=>({code:e.code,drop:e.worth*(1+0.5*(e.n-1)),lines:0,seen:e.seen,copies:e.n})).sort(order)
  return ranked[0]?{...ranked[0],how:'odpowiedź',ranked}:null
}
// Ile najlepsza linia rywala traci po zabraniu mu z ręki jednej kopii karty (wybór celu efektu „odrzuć kartę z ręki rywala”).
export function handDrops(model,hand){
  const out=new Map()
  if(!usable(model)||!hand?.length)return out
  const top=h=>Math.max(0,...model.lines.filter(l=>fits(h,l.o)).map(l=>l.s))
  const best=top(hand)
  for(const id of new Set(hand)){
    const rest=hand.slice()
    rest.splice(rest.indexOf(id),1)
    out.set(id,best-top(rest))
  }
  return out
}
// Karty ręki rywala pokazane AI jednorazowo (CONFIRM_CARDS): miejsce w ręce → kod. Wiedza trwa, dopóki karta nie opuści ręki
// albo ręka nie zostanie przetasowana (SHUFFLE_HAND). types: {CONFIRM_CARDS, MOVE, SHUFFLE_HAND} z silnika; strona 0 to AI.
export function handPeek(types){
  let seen=new Map()
  return {
    feed(m){
      if(m.type===types.CONFIRM_CARDS&&m.player===0){
        for(const c of m.cards||[])if(c.controller===1&&c.location===2&&c.code)seen.set(c.sequence,c.code)
      }else if(m.type===types.MOVE&&m.from?.controller===1&&m.from.location===2&&seen.size){
        const at=m.from.sequence
        seen=new Map([...seen].filter(([s])=>s!==at).map(([s,code])=>[s>at?s-1:s,code]))
      }else if(m.type===types.SHUFFLE_HAND&&m.player===1)seen.clear()
    },
    at:sequence=>seen.get(sequence)??0,
    size:()=>seen.size
  }
}
