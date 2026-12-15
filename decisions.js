import {cardMatchesOpcode,OcgMessageType as M,OcgResponseType as R} from 'ocgcore-wasm'
import {run} from './engine.js'
import {card,name} from './cards.js'
import {declareStep,bitChoices} from './declare.js'

function* groups(n,k,start=0,picked=[]){
  if(k===0){yield picked;return}
  for(let i=start;i<=n-k;i++) yield* groups(n,k-1,i+1,[...picked,i])
}
// Opcja z zapisu linii: indeks z choices() albo, przy deklaracji nazwy, minus kod karty (declare.js).
export const optionAt=(m,options,pick)=>pick<0?(m.player?undefined:declareStep(m,-pick)??undefined):options[pick]
// want: krok z zapisu linii; jego zadeklarowana nazwa spoza talii dołącza do listy, o ile filtr silnika ją dopuszcza.
export function choices(m,deck,want){
  const type=R[M[m.type]]
  const make=(label,data)=>({label,response:{type,...data}})
  const pick=(cards,action)=>cards.map((c,index)=>make(action+' · '+name(c.code),{index}))
  if(m.player===1){
    if(m.type===M.SELECT_CHAIN&&!m.forced) return [make('Przeciwnik pasuje',{index:null})]
    return []
  }
  switch(m.type){
    case M.SELECT_IDLECMD:
      return [[m.activates,5,'Aktywuj'],[m.summons,0,'Normal Summon'],[m.special_summons,1,'Special Summon'],[m.spell_sets,4,'Ustaw']]
        .flatMap(([cards,action,label])=>cards.map((c,index)=>make(label+' · '+name(c.code),{action,index})))
    case M.SELECT_PLACE:{
      const places=[]
      for(let i=0;i<32 && places.length<m.count;i++){
        if(!(m.field_mask & (1<<i))) places.push({player:i>>4,location:(i&8)?8:4,sequence:i%8})
      }
      return [make('Strefa '+places.map(x=>x.sequence+1).join(', '),{places})]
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
      for(let k=m.min;k<=Math.min(m.max,m.selects.length);k++){
        for(const indicies of groups(m.selects.length,k)){
          out.push(make('Wybierz · '+(indicies.map(i=>name(m.selects[i].code)).join(' + ')||'pomiń'),{indicies}))
          if(out.length>=48) return out
        }
      }
      return out
    }
    default:return []
  }
}
export const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
export function replay(deck,opening,line,frames,settings){
  let i=0,ok=false
  run(deck,opening,(m,snapshot)=>{
    if(frames&&m.type===M.SELECT_IDLECMD) frames.push({offset:i,board:snapshot()})
    if(i===line.steps.length){
      ok=m.type===M.SELECT_IDLECMD && equal(snapshot(),line.board)
      return
    }
    const step=line.steps[i++]
    if(!choices(m,deck,step).some(c=>equal(c,step))) throw Error('Rozbieżność decyzji')
    return step.response
  },settings)
  return ok
}
