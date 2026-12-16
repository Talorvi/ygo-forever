import {OcgMessageType as M,OcgResponseType as R} from 'ocgcore-wasm'
import {run} from './engine.js'
import {choices,equal,optionAtEnd,turnBoard} from './decisions.js'
import {isEndLine} from './manual-data.js'

// Return the first open Main Phase of the player's following turn.
// Never fabricate a resource estimate when the engine cannot get there.
function simulate(deck,line){
 let turn=0,ended=false,result,i=0
 const draws=[],forced=[]
 // Linia do końca tury: decyzje End Phase są w picks, więc tura 3 startuje od pola po End Phase (odczyt przy NEW_TURN rywala),
 // bez drugiego przejścia przez End Phase z odmową efektów.
 const end=isEndLine(line)?line.end:-1,after=end>=0?turnBoard():null
 run(deck,line.opening,(m,snapshot)=>{
   if(i<line.picks.length){
     const choice=optionAtEnd(m,choices(m,deck),line.picks[i],i++===end)
     if(!choice)throw Error('Nie można odtworzyć decyzji '+i)
     return choice.response
   }
   if(!ended&&after){
     if(turn!==2||!after.board||!Object.keys(after.board).every(k=>equal(after.board[k],line.frames.at(-1)[k])))throw Error('Niezgodność pola po End Phase')
     ended=true
   }
   if(!ended){
     const b=snapshot()
     if(turn!==1||m.type!==M.SELECT_IDLECMD||m.player!==0||!Object.keys(b).every(k=>equal(b[k],line.frames.at(-1)[k])))
       throw Error('Niezgodność pola końcowego')
     ended=true
   }
   if(m.type===M.SELECT_IDLECMD){
     if(turn===3&&m.player===0){
       const board=snapshot()
       const ids=cards=>[...new Set(cards.map(c=>c.code))]
       const actions={normal:ids(m.summons),special:ids(m.special_summons),effects:ids(m.activates),
         grave:ids(m.activates.filter(c=>c.location===16)),set:ids([...m.monster_sets,...m.spell_sets])}
       const starters=new Set([...actions.normal,...actions.special,...actions.effects])
       result={board,actions,options:starters.size,draws,forced}
       return
     }
     if(!m.to_ep||turn>2)throw Error('Brak przejścia do End Phase')
     return {type:R.SELECT_IDLECMD,action:7,index:null}
   }
   if(m.type===M.SELECT_CHAIN){
     if(m.forced)forced.push('Łańcuch • '+m.selects[0].code)
     return {type:R.SELECT_CHAIN,index:m.forced?0:null}
   }
   if(m.type===M.SELECT_EFFECTYN||m.type===M.SELECT_YESNO)return {type:R[M[m.type]],yes:false}
   if(m.player===0){
     const option=choices(m,deck)[0]
     if(option){
       forced.push(option.label)
       return option.response
     }
   }
   throw Error('Wymagana decyzja • '+M[m.type])
 },{onMessages(messages,snapshot){
   after?.feed(messages,snapshot)
   for(const m of messages){
     if(m.type===M.NEW_TURN){
       if(m.player!==turn%2)throw Error('Zmieniona kolejność tur')
       turn++
     }
     if(turn===3&&m.type===M.DRAW&&m.player===0)draws.push(...m.drawn.map(c=>c.code))
   }
 }})
 if(!result)throw Error('Nie osiągnięto trzeciej tury')
 return result
}
export function followup(deck,line,progress){
 try{
   progress?.({stage:'next',done:0,total:2})
   const first=simulate(deck,line)
   progress?.({stage:'next',done:1,total:2})
   if(!equal(first,simulate(deck,line)))throw Error('Nie udało się potwierdzić zasobów')
   progress?.({stage:'next',done:2,total:2})
   return first
 }catch(e){return {issue:e.message}}
}
