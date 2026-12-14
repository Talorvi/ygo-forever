import {fieldKeys,covers} from './studio-analysis.js'
import {priority} from './discovery.js'
import {OcgMessageType as M} from 'ocgcore-wasm'
const world=7293697, terror=53094821, box=8915275, rabbit=45536531, cat=72921536
const kitt=56196385, spring=19304410, nervall=14816857, fraktall=87209160
const shuraig=99726621, mouser=33781156, bear=47163170
export const titles={toon:'Perfect Toon World + potwór + ustawiony Toon Terror',link:'Tri-Brigade Shuraig the Ominous Omen'}
export function meets(profile,b){
  if(profile?.field)return covers(fieldKeys(b),profile.field)
  const visible=id=>!b.facedown.includes(id)
  if(profile==='link') return b.monsters.includes(shuraig)&&visible(shuraig)
  if(profile==='toon') return b.spells.includes(world)&&visible(world)&&b.spells.includes(terror)&&
    b.facedown.includes(terror)&&b.monsters.some(id=>[rabbit,cat,box].includes(id)&&visible(id))
  throw Error('Nieznany profil')
}
// Rank legal options only. Never synthesize a move from a card name.
export function prioritize(profile,m,options,snapshot){
  if(m.player===1) return options
  if(profile?.field){
    const board=snapshot()
    return options.map(c=>({c,value:priority(m,c,board)})).sort((a,b)=>b.value-a.value).map(x=>x.c)
  }
  const toon=profile==='toon'
  const board=m.type===M.SELECT_CARD?snapshot():null
  function rank(c){
    const {index,action,indicies,yes}=c.response
    if(m.type===M.SELECT_CHAIN){
      if(index===null) return 1
      if(m.selects[index].code===shuraig&&m.selects[index].location===16)return 10
      const code=m.selects[index].code
      if([kitt,nervall,spring,mouser].includes(code))return 5
      return 0
    }
    if(m.type===M.SELECT_EFFECTYN && [shuraig,world,26847978].includes(m.code))return m.code===shuraig&&m.location===16?Number(yes):Number(!yes)
    if(m.type===M.SELECT_OPTION)return toon?index:0
    if(m.type===M.SELECT_IDLECMD){
      const card=({0:m.summons,1:m.special_summons,4:m.spell_sets,5:m.activates})[action][index]
      const id=card.code
      if(action===4)return toon&&id===terror?120:-1
      if(action===5 && id===84211599) return -1
      if(action===5 && id===box&&card.location===4)return 0
      if(!toon&&action===1&&id===shuraig)return 150
      if(toon&&id===world)return 110
      if(toon&&id===box&&action===5)return 105
      if(toon&&id===rabbit)return 100
      if(action===1&&id===mouser)return 92
      if(toon&&action===0&&id===cat)return 97
      if(action===5&&[fraktall,kitt,nervall,57103969,81439173].includes(id))return 95
      if(action===5&&[32236916,91500017,73628505,89997728,world].includes(id))return 85
      if(action===0&&[rabbit,kitt,nervall,fraktall,cat,box].includes(id))return 75
      if(action===0)return 5
      if(action===1)return 10
      return 20
    }
    if(m.type===M.SELECT_CARD||m.type===M.SELECT_UNSELECT_CARD){
      if(index===null)return 200
      const code=(m.selects??m.select_cards)[indicies?.[0]??index]?.code
      const pref=toon?[...(board?.spells.includes(world)?[box,terror,rabbit]:[world,rabbit,box]),kitt,spring,shuraig,nervall,bear,fraktall]:
        [shuraig,kitt,nervall,fraktall,spring,bear,rabbit,world,cat]
      const i=pref.indexOf(code)
      return i<0?0:100-i
    }
    return 0
  }
  return options.filter(c=>rank(c)>=0).sort((a,b)=>rank(b)-rank(a))
}
