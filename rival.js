import {OcgMessageType as M,OcgResponseType as R} from 'ocgcore-wasm'
import {run} from './engine.js'
import {name} from './cards.js'
import {rivalScenario} from './manual-data.js'

// Wariant „1.3 • przez turę rywala”. Tura 1 gracza jak w wariancie „do końca tury”, potem tura 2 rywala według
// scenariusza, a linia kończy się na początku tury 3 gracza. Rywal jest bierny: talia waniliowa bez efektów, w turze 1
// pasuje wszystko (jak dotąd), w swojej turze wykonuje stały skrypt (bez efektów i handtrapów). Decyzje gracza w turze
// rywala (okna łańcucha, triggery, cele) są zwykłymi decyzjami linii; decyzje rywala podejmuje runner i nie trafiają do linii.
// Gracz nie dobiera (ręka w turze 1 = otwarcie, w turze 3 brak dobrania), tak jak w wariancie OTK jako drugi.
export const ANCIENT_RULES=10667321,SUMMONED_SKULL=70781052,WARWOLF=69247929,MYSTICAL_ELF=15025844
export const RIVAL_DECK=Array(40).fill(MYSTICAL_ELF)
// Karty scenariusza w ręce rywala (położone przed startem pojedynku, obok 5 dobranych Mystical Elf):
// summon = Normal Summon Gene-Warped Warwolf (2000) i atak; special = najpierw Ancient Rules → Special Summon Summoned Skull (2500).
const HANDS={summon:[WARWOLF],special:[ANCIENT_RULES,SUMMONED_SKULL,WARWOLF]}
export const isRivalScenario=s=>!!rivalScenario(s)&&Object.hasOwn(HANDS,s)
const shown=c=>c?(c.position&1?c.attack:c.position&4?c.defense:0):0
// Atakujący z ATK `atk` niszczy potwora gracza (zakrytego rywal atakuje w ciemno).
const beats=(atk,c)=>c.position&8||c.position&2?true:c.position&1?atk>c.attack:atk>c.defense
// Decyzja rywala w jego turze: {response, label}; label (opis dla widoku) tylko przy jego zagraniach.
// Main Phase: Ancient Rules (jeśli ma), Normal Summon Warwolfa, potem Battle Phase; w Battle Phase każdy potwór atakuje
// najsilniejszego potwora gracza, którego zniszczy (przy pustym polu gracza: bezpośrednio), inaczej nie atakuje;
// Main Phase 2: End Phase. Łańcuch: pas, propozycje: odmowa, inne wybory: pierwsze karty, pierwsza wolna strefa, ATK.
// state: pamięć między decyzjami jednej tury (ATK wybranego atakującego dla wyboru celu).
export function rivalMove(m,query,state={}){
  const answer=(response,label=null)=>({response,label})
  switch(m.type){
    case M.SELECT_IDLECMD:{
      const rules=m.activates.findIndex(c=>c.code===ANCIENT_RULES)
      if(rules>=0)return answer({type:R.SELECT_IDLECMD,action:5,index:rules},'Rywal aktywuje · '+name(ANCIENT_RULES))
      const summon=m.summons.findIndex(c=>c.code===WARWOLF)
      if(summon>=0)return answer({type:R.SELECT_IDLECMD,action:0,index:summon},'Rywal: Normal Summon · '+name(WARWOLF))
      if(m.to_bp)return answer({type:R.SELECT_IDLECMD,action:6,index:null},'Rywal przechodzi do Battle Phase')
      return answer({type:R.SELECT_IDLECMD,action:7,index:null},'Rywal kończy turę (End Phase)')
    }
    case M.SELECT_BATTLECMD:{
      const mine=query(0,4,0x303).filter(Boolean),theirs=query(1,4,0x303)
      for(const [index,a] of m.attacks.entries()){
        const atk=theirs[a.sequence]?.attack??0
        state.atk=atk
        if(!mine.length)return answer({type:R.SELECT_BATTLECMD,action:1,index},'Rywal atakuje bezpośrednio · '+name(a.code))
        if(mine.some(c=>beats(atk,c)))return answer({type:R.SELECT_BATTLECMD,action:1,index},'Rywal atakuje · '+name(a.code))
      }
      return answer({type:R.SELECT_BATTLECMD,action:m.to_m2?2:3,index:null},m.to_m2?'Rywal kończy Battle Phase':'Rywal kończy turę (End Phase)')
    }
    case M.SELECT_CARD:{
      // Cel ataku: najsilniejszy potwór gracza, którego atakujący zniszczy (wybór ataku już to sprawdził).
      if(m.min===1&&m.selects.length&&m.selects.every(c=>c.controller===0&&c.location===4)){
        const mine=query(0,4,0x303),all=m.selects.map((c,i)=>({i,c}))
        const fit=all.filter(x=>mine[x.c.sequence]&&beats(state.atk??0,mine[x.c.sequence]))
        const best=(fit.length?fit:all).sort((a,b)=>shown(mine[b.c.sequence])-shown(mine[a.c.sequence])||a.i-b.i)[0]
        return answer({type:R.SELECT_CARD,indicies:[best.i]},'Cel ataku · '+name(best.c.code))
      }
      return answer({type:R.SELECT_CARD,indicies:[...Array(m.min).keys()]})
    }
    case M.SELECT_PLACE:
      for(let i=0;i<32;i++)if(!(m.field_mask&(1<<i)))return answer({type:R.SELECT_PLACE,places:[{player:(i>>4)^m.player,location:(i&8)?8:4,sequence:i%8}]})
      throw Error('Rywal: brak wolnej strefy')
    case M.SELECT_POSITION:return answer({type:R.SELECT_POSITION,position:[1,4,8,2].find(x=>x&m.positions)})
    case M.SELECT_CHAIN:return answer({type:R.SELECT_CHAIN,index:m.forced?0:null})
    case M.SELECT_EFFECTYN:case M.SELECT_YESNO:return answer({type:R[M[m.type]],yes:false})
    case M.SELECT_OPTION:return answer({type:R.SELECT_OPTION,index:0})
    case M.SELECT_TRIBUTE:return answer({type:R.SELECT_TRIBUTE,indicies:[...Array(m.min).keys()]})
    case M.SELECT_UNSELECT_CARD:return answer({type:R.SELECT_UNSELECT_CARD,index:m.can_finish?null:0})
    case M.SORT_CARD:case M.SORT_CHAIN:return answer({type:R.SORT_CARD,order:null})
    default:throw Error('Tura rywala: nieobsłużone '+(M[m.type]??m.type))
  }
}
// Runner o sygnaturze engine.run: tura 1 jak zwykle (decyzje rywala to kroki linii „Przeciwnik pasuje”), w turze 2
// decyzje rywala podejmuje rivalMove, a pojedynek kończy się w paczce z NEW_TURN tury 3 (engine `turns: 2`, ostatni
// odczyt bez decyzji: visit dostaje m = undefined). onRival(label) dostaje opisy zagrań rywala w kolejności.
export function runRival(scenario,{onRival}={}){
  if(!isRivalScenario(scenario))throw Error('Nieznany scenariusz tury rywala')
  return (deck,opening,visit,settings={})=>{
    let turn=0
    const state={}
    const {stopOnTurn,...rest}=settings
    const placed=HANDS[scenario].map(code=>({code,location:2,player:1,sequence:0,position:8}))
    run(deck,opening,(m,snapshot,extra,layout,query)=>{
      if(m&&turn===2&&m.player===1){
        const x=rivalMove(m,query,state)
        if(x.label)onRival?.(x.label)
        return x.response
      }
      return visit(m,snapshot,extra,layout,query)
    },{...rest,opponentDeck:RIVAL_DECK,placed,ownDraw:0,turns:2,onMessages(ms,snapshot,layout){
      for(const x of ms)if(x.type===M.NEW_TURN)turn++
      rest.onMessages?.(ms,snapshot,layout)
    }})
  }
}
// Licznik pojedynku: numer tury, karty rywala usunięte z pola (z jego strefy potworów albo zniszczone S/T, poza jego pole;
// Ancient Rules po rozpatrzeniu się nie liczy) i LP obu stron [gracz, rywal].
export function rivalTracker(){
  const t={turn:0,removed:0,lps:[8000,8000],feed(ms){
    for(const m of ms){
      if(m.type===M.NEW_TURN)t.turn++
      else if(m.type===M.MOVE&&m.from.controller===1&&(m.from.location===4||m.from.location===8&&m.reason&1)&&!(m.to.controller===1&&(m.to.location===4||m.to.location===8)))t.removed++
      else if((m.type===M.DAMAGE||m.type===M.PAY_LPCOST)&&(m.player===0||m.player===1))t.lps[m.player]=Math.max(0,t.lps[m.player]-m.amount)
      else if(m.type===M.RECOVER&&(m.player===0||m.player===1))t.lps[m.player]+=m.amount
      else if(m.type===M.LPUPDATE&&(m.player===0||m.player===1)&&Number.isFinite(m.lp))t.lps[m.player]=m.lp
    }
  }}
  return t
}
// Karty rywala na polu (potwory i S/T) w chwili odczytu.
export const rivalField=query=>[...query(1,4,1),...query(1,8,1)].filter(Boolean).length
// Podsumowanie linii po turze rywala: usunięte karty rywala, własne karty (pole + ręka), karty rywala na polu, LP [gracz, rywal].
export function rivalSummary(board,theirs,tracker){
  return {removed:tracker.removed,kept:board.monsters.length+board.spells.length+board.hand.length,theirs,lps:tracker.lps.slice()}
}
// Różnica zasobów po turze rywala (pierwsze kryterium rankingu linii wariantu).
export const rivalEdge=l=>l.kept-l.theirs
