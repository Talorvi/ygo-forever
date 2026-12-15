import {card} from './cards.js'

// Wycena pola dla metody 1.3. Opiera się wyłącznie na typie karty i jej
// tekście: nie zna nazw, talii ani archetypów. Wskazówka z tekstu nie dowodzi,
// że odpowiedź da się aktywować w konkretnej sytuacji.
const FAST=/\(Quick Effect\)|during (?:either player's|your opponent's) |when your opponent|if your opponent|when an? (?:card|spell|trap|monster)[^:.]*(?:is activated|activates)/i
const NEGATE=/\bnegate\b/i
const THEIRS=/(?:cards?|monsters?|Spells?\/Traps?|Spells?|Traps?) on the field|your opponent (?:currently )?controls/i
const REMOVE=/\b(?:destroy|banish|tribute|shuffle)\b|\breturn (?:it|them|that)\b|to the hand\b|to the GY\b/i
const TRIGGER=/^\s*(?:if|when|each time)\b[^:]*:/i
const LOCK=/your opponent cannot|neither player can/i
const FROM_HAND=/discard this card|(?:send|reveal|banish) this card from your hand|activate this card from your hand|Special Summon this card from your hand/i
const FROM_GRAVE=/this card (?:from|in) your GY|while this card is in your GY/i

function sentence(s,trap){
  const fast=trap||FAST.test(s)
  let kind=null,worth=0
  const put=(k,w)=>{if(w>worth){kind=k;worth=w}}
  if(NEGATE.test(s))put('negacja',fast?3:1)
  if(THEIRS.test(s)&&REMOVE.test(s))put('usuwanie',fast?2.5:TRIGGER.test(s)?1.5:0.5)
  if(LOCK.test(s))put('ograniczenie',1)
  if(fast&&!trap)put('efekt szybki',1)
  return {fast,kind,worth,hand:FROM_HAND.test(s),grave:FROM_GRAVE.test(s)}
}
const cache=new Map()
export function traits(id){
  if(cache.has(id))return cache.get(id)
  const c=card(id)??{text:'',type:0,attack:0}
  const trap=!!(c.type&4),quickPlay=!!(c.type&2)&&!!(c.type&0x10000)
  const parts=String(c.text||'').split(/\.\s+|\n|●/).map(s=>sentence(s,trap||quickPlay))
  const top=list=>list.reduce((a,b)=>b.worth>a.worth?b:a,{worth:0,kind:null})
  const result={
    monster:!!(c.type&1),trap,quickPlay,field:!!(c.type&0x80000),
    body:0.25+0.25*Math.min(Math.max(c.attack||0,0),3000)/3000,
    // na polu liczy się najmocniejszy z efektów karty
    board:top(parts.filter(p=>!p.grave||p.hand)),
    hand:top(parts.filter(p=>p.fast&&p.hand)),
    grave:top(parts.filter(p=>p.fast&&p.grave))
  }
  cache.set(id,result)
  return result
}
import {boardEffects} from './board-effects.js'
export function interactions(b){
  return boardEffects(b,card).interactions
}
// Wartość pola: interakcje plus niewielka premia za same karty. Wyższa
// wartość nie gwarantuje silniejszej pozycji.
export function value(b){
  let total=0
  const result=boardEffects(b,card)
  for(const x of result.interactions)total+=x.worth
  total+=result.towers.length
  // Niewrażliwość częściowa lub warunkowa to pół wieży, raz na potwora.
  const guarded=new Set(result.protection.filter(x=>x.kind.startsWith('odporność')).map(x=>x.id))
  const down=b.facedown.slice()
  for(const id of b.monsters){
    const i=down.indexOf(id)
    if(i>=0){down.splice(i,1);total+=0.2}
    else total+=traits(id).body+(guarded.has(id)?0.5:0)
  }
  for(const id of b.spells){
    const i=down.indexOf(id)
    if(i>=0)down.splice(i,1)
    else total+=0.3+0.4*traits(id).field
  }
  total+=0.15*b.hand.length
  return Math.round(total*100)/100
}
