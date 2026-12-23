import {boardEffects,boardEffectsShown} from './board-effects.js'
import {usesDraw,handRest} from './hand-data.js'
import {planPotential} from './plan-cards.js'
import {fieldKeys} from './studio-analysis.js'
import {isOwn,isEndLine,isWinLine,originShort} from './manual-data.js'

// Te same wyliczenia dla każdej linii biblioteki, niezależnie od pochodzenia (solver albo własne combo: ręczne, import pliku
// lub tekstu, wariant, droga do celu): interakcje, wieże i ochrona z board-effects.js (z warunkami i licznikiem aktywacji),
// klucz pola (fieldKeys ostatniego etapu), klucz ręki (karty otwarcia, 1–6), znaczniki End Phase / FTK i obrażenia.
// Liczone z zapisanych etapów przy każdym wczytaniu, więc stare zapisy dostają bieżącą ocenę bez migracji danych.
// value: opcjonalna wycena pola (evaluate.js fieldValue; poza stroną), lookup: dane kart (strona: deck.cards, Node: card).
// Bez silnika i bez DOM.
const factCache=new WeakMap()
export function lineFacts(l,lookup,value=null){
 const hit=factCache.get(l)
 if(hit&&hit.lookup===lookup&&(!value||hit.facts.value!=null))return hit.facts
 const end=l.frames.at(-1),fx=boardEffectsShown(l,lookup)
 const handInteractions=fx.interactions.filter(x=>x.zone==='ręka').length
 const potential=planPotential({...end,extra:end.extra??end.x},lookup).map(p=>({...p,label:(p.kind==='plan'?'+1 warunkowo: Cosmo Neos przez Favorite Contact':'Quick Effect z Citrinitas: '+(lookup(p.code)?.name||'#'+p.code))+(p.missing.length?' · braki: '+p.missing.join(', '):'')}))
 const facts={potential,own:isOwn(l),origin:isOwn(l)?originShort(l):'solver',interactions:fx.interactions.filter(x=>x.zone==='pole'||x.zone==='set').length,handInteractions,towers:fx.towers.length,protection:fx.protection.length,
  conditions:fx.conditions.map(c=>({id:c.id,ok:c.ok,label:c.label})),field:fieldKeys(end).join(' '),hand:lineHand(l),size:l.opening.length,
  end:isEndLine(l),win:isWinLine(l),damage:Number.isInteger(l.damage)?l.damage:0,decisions:l.picks?.length??null,
  ...(value?{value:value(end)}:{})}
 factCache.set(l,{lookup,facts})
 return facts
}
export function drawNote(line,names){
 const draws=line?.draws,board=line?.frames?.at(-1)??line?.board
 if(!Array.isArray(draws)||!draws.length||!Array.isArray(board?.hand))return ''
 if(!usesDraw(draws,board))return 'Dobiera, ale nie zależy od dobrania'
 const remaining=new Map()
 for(const id of board.hand)remaining.set(id,(remaining.get(id)||0)+1)
 const used=[]
 for(const id of draws){
  const n=remaining.get(id)||0
  if(n)remaining.set(id,n-1)
  else used.push(id)
 }
 return 'Zależna od dobrania: '+names(used)
}
// Linia przeniesiona przy scalaniu wyników z pary albo ręki 3+ kart (hand-data.js: mergeReduced): karty, bez których ją znaleziono.
export function fromNote(line,names){
 const from=line?.from?.opening,rest=Array.isArray(from)&&Array.isArray(line.opening)?handRest(from,line.opening):null
 if(!rest?.length)return ''
 return 'Znaleziona przy '+(from.length===2?'parze':'ręce')+' z '+names(rest)
}
// Linia startera złożona z kartą, która go wyszukuje (hand-lines.js: composeSeeker): „Złożona: Terraforming → Dark City”.
export function composedNote(line,names){
 const c=line?.composed
 return Number.isInteger(c?.seeker)&&Number.isInteger(c?.target)?'Złożona: '+names([c.seeker])+' → '+names([c.target]):''
}
// Klucz ręki: karty otwarcia rosnąco (ta sama ręka niezależnie od kolejności zapisu).
export function lineHand(l){return l.opening.slice().sort((a,b)=>a-b).join('-')}
// Ta sama pozycja: to samo pole z tych samych kart startowych (solver i własne combo dają wtedy jedną pozycję).
export function lineSpot(l,lookup){const f=lineFacts(l,lookup);return f.hand+'|'+f.field+(f.end?'|end':'')+(f.win?'|win':'')}
// Filtr pochodzenia: 'all' (wszystkie), 'solver', 'own'.
export function originMatch(l,mode){return mode==='own'?isOwn(l):mode==='solver'?!isOwn(l):true}
// Lista bez powtórzeń: linia solvera z tym samym polem z tych samych kart co własne combo znika, a własne combo
// dostaje znacznik twin (solver znalazł to samo). Kolejność wejściowa zostaje.
export function mergeOwn(lines,lookup){
 const own=new Map()
 for(const l of lines)if(isOwn(l)){const k=lineSpot(l,lookup);if(!own.has(k))own.set(k,l)}
 const twins=new Set(),out=[]
 for(const l of lines){
  if(!isOwn(l)&&own.has(lineSpot(l,lookup))){twins.add(own.get(lineSpot(l,lookup)));continue}
  out.push(l)
 }
 return {lines:out,twins}
}
// Ocena linii do wyboru (trening, ziarna, dopasowanie ręki): 10 × interakcje + wieże, jak w całej aplikacji.
export function lineRate(l,lookup){const f=boardEffects(l.frames.at(-1),lookup);return f.interactions.filter(x=>x.zone==='pole'||x.zone==='set').length*10+f.towers.length}
export function lineRateShown(l,lookup){const f=lineFacts(l,lookup);return f.interactions*10+f.towers}
// Najlepsze linie biblioteki zawarte w ręce (karty otwarcia ⊆ ręka, także cała ręka), od najwyżej ocenionej;
// remis: więcej kart ręki użytych, potem krótsza linia. Bez linii OTK i przez turę rywala (nie są liniami tury 1).
export function handMatches(lines,hand,lookup,max=3){
 const left=new Map()
 for(const id of hand)left.set(id,(left.get(id)||0)+1)
 const fits=l=>{const m=new Map(left);for(const id of l.opening){const n=m.get(id)||0;if(!n)return false;m.set(id,n-1)}return true}
 return lines.filter(l=>Array.isArray(l.picks)&&l.picks.length&&!l.battle&&!l.rival&&l.opening.length<=hand.length&&fits(l))
  .map(l=>({l,rate:lineRateShown(l,lookup)})).sort((a,b)=>lineFacts(b.l,lookup).interactions-lineFacts(a.l,lookup).interactions||lineFacts(b.l,lookup).towers-lineFacts(a.l,lookup).towers||lineFacts(b.l,lookup).potential.filter(p=>!p.missing.length).length-lineFacts(a.l,lookup).potential.filter(p=>!p.missing.length).length||b.l.opening.length-a.l.opening.length||a.l.picks.length-b.l.picks.length).slice(0,max)
}
