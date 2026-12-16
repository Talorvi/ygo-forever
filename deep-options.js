import {OcgMessageType as M} from 'ocgcore-wasm'

// Method 1.3: which options are one choice and which positions are one
// position. Nothing here knows a card, a deck or a sequence.

const at=x=>x.code+'@'+x.location
// Two options with the same key are one choice: another copy of the card,
// another column, or the same set of cards. Another effect of one card, or
// the same card in another place, is a different choice.
export function optionKey(m,c){
  const r=c.response
  switch(m.type){
    case M.SELECT_IDLECMD:{
      const x=({5:m.activates,0:m.summons,1:m.special_summons,4:m.spell_sets})[r.action]?.[r.index]
      // Przejście do innej fazy (krok wariantu przez turę rywala: koniec tury jako opcja) to jeden wybór.
      if(!x)return 'i'+r.action
      return 'i'+r.action+':'+at(x)+(r.action===5?':'+x.description:'')
    }
    case M.SELECT_CHAIN:
      return r.index===null?'pass':'c'+at(m.selects[r.index])+':'+m.selects[r.index].description
    case M.SELECT_CARD:
    case M.SELECT_TRIBUTE:
    case M.SELECT_SUM:
      return 's'+r.indicies.map(i=>at(m.selects[i])).sort().join('+')
    case M.SELECT_UNSELECT_CARD:
      return r.index===null?'done':'u'+at(m.select_cards[r.index])
    case M.SELECT_YESNO:
    case M.SELECT_EFFECTYN:
      return r.yes?'yes':'no'
    case M.ANNOUNCE_NUMBER:
      return 'n'+m.options[r.value]
    case M.SELECT_OPTION:
      return 'o'+m.options[r.index]
    // Battle Phase: atak tą samą kartą z tym samym ATK (pole `attack` dopisuje solver) i tym samym dostępem do ataku bezpośredniego to jeden wybór.
    case M.SELECT_BATTLECMD:{
      const x=r.action===1?m.attacks[r.index]:r.action===0?m.chains[r.index]:null
      return x?'b'+r.action+':'+x.code+':'+(r.action===1?(x.attack??'')+':'+!!x.can_direct:x.description):'b'+r.action
    }
    default:
      return c.label
  }
}
// Cards are picked one at a time here, so every order of one set is offered.
// Only the order that ascends from the cards already picked is a new choice.
export function repeatsOrder(m,c){
  if(m.type!==M.SELECT_UNSELECT_CARD||c.response.index===null||!m.unselect_cards?.length)return false
  const x=m.select_cards[c.response.index]
  return m.unselect_cards.some(u=>u.code>x.code||(u.code===x.code&&u.location>x.location))
}
// One representative per choice, in the order given.
export function distinct(m,options){
  const seen=new Set()
  return options.filter(c=>{
    const key=optionKey(m,c)
    return !seen.has(key)&&seen.add(key)
  })
}
// One text per position: zones as sets (order and column do not matter), the
// offered actions and the effects used so far, whatever order led there.
// A board that keeps its monster zones (a Link whose effects depend on its arrows) keeps them in order.
export function position(board,layout,actions,used){
  const set=list=>list.filter(Boolean).map(String).sort()
  return JSON.stringify([set(board.monsters),set(board.spells),set(board.hand),set(board.grave),set(board.banished),set(board.facedown),
    set(layout.m.map(c=>c&&c.join(':'))),set(layout.s.map(c=>c&&c.join(':'))),set(layout.x),layout.d,actions.toSorted(),used.toSorted(),...(board.zones?[board.zones]:[])])
}
