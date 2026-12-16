import {OcgMessageType as M,OcgResponseType as R} from 'ocgcore-wasm'
import {run} from './engine.js'
import {battlePlan} from './sim-ai.js'
import {battleScenario} from './manual-data.js'
import {runRival,isRivalScenario} from './rival.js'

// Wariant „1.3 • OTK jako drugi”. Silnik zawsze zaczyna od gracza 0, więc gra jako drugi wygląda tak: tura 1 gracza
// i tura 2 rywala mijają bez zagrań (od razu End Phase, okna łańcucha pas, propozycje efektów odmowa), a linia to
// tura 3 gracza: Main Phase 1, Battle Phase, koniec na zwycięstwie albo na początku Main Phase 2. Gracz nie dobiera
// (ręka = otwarcie, jak w turze 1 innych metod); rywal ma talię vanilla bez efektów i pasuje wszystko.
export const SUMMONED_SKULL=70781052,MYSTICAL_ELF=15025844
export const RIVAL_DECK=Array(40).fill(MYSTICAL_ELF)
// Pole rywala w scenariuszu: karty położone przed startem pojedynku (engine.js `placed`), odkryte.
const FIELDS={
  empty:[],
  one:[{code:SUMMONED_SKULL,location:4,player:1,sequence:2,position:1}],
  two:[{code:SUMMONED_SKULL,location:4,player:1,sequence:2,position:1},{code:MYSTICAL_ELF,location:4,player:1,sequence:1,position:4}]
}
export const isScenario=s=>!!battleScenario(s)&&Object.hasOwn(FIELDS,s)
// Faza Main Phase 2 w komunikacie NEW_PHASE.
export const PHASE_MAIN2=0x100
const ALL=0x303
function quiet(m){
  if(m.type===M.SELECT_IDLECMD&&m.to_ep)return {type:R.SELECT_IDLECMD,action:7,index:null}
  if(m.type===M.SELECT_CHAIN&&!m.forced)return {type:R.SELECT_CHAIN,index:null}
  if(m.type===M.SELECT_CHAIN)return {type:R.SELECT_CHAIN,index:0}
  if(m.type===M.SELECT_EFFECTYN||m.type===M.SELECT_YESNO)return {type:R[M[m.type]],yes:false}
  throw Error('Tura '+(m.player?'rywala':'1')+' przed linią: nieobsłużone '+(M[m.type]??m.type))
}
// Runner o sygnaturze engine.run: decyzje tur 1 i 2 załatwia sam, `visit` dostaje pojedynek od tury 3 gracza.
export function runSecond(scenario){
  if(!isScenario(scenario))throw Error('Nieznany scenariusz pola rywala')
  return (deck,opening,visit,settings={})=>{
    let turn=0
    run(deck,opening,(m,...rest)=>m&&turn<3?quiet(m):visit(m,...rest),{...settings,opponentDeck:RIVAL_DECK,placed:FIELDS[scenario],ownDraw:0,
      onMessages(ms,snapshot,layout){
        for(const x of ms)if(x.type===M.NEW_TURN)turn++
        settings.onMessages?.(ms,snapshot,layout)
      }})
  }
}
// Linia przez turę rywala (pole `rival`): tura 1 i tura rywala według scenariusza (rival.js).
export const runnerFor=(line,options)=>isScenario(line?.battle)?runSecond(line.battle):isRivalScenario(line?.rival)?runRival(line.rival,options):run
// Potwory na polu ze statystykami: [{sequence, position, attack, defense, code}].
export function fieldMonsters(query,p){
  return query(p,4,ALL).map((c,sequence)=>c&&{sequence,position:c.position,code:c.code,attack:c.attack,defense:c.defense}).filter(Boolean)
}
// Obrażenia bitewne, które pole może zadać w Battle Phase (najlepszy podział odkrytych potworów w ataku na cele), najwyżej LP rywala.
export function attackPotential(query,lp){
  const mine=fieldMonsters(query,0).filter(c=>c.position&1&&c.attack>0).map(c=>({id:c.sequence,attack:c.attack}))
  if(!mine.length||lp<=0)return 0
  const theirs=fieldMonsters(query,1).map(c=>c.position&10?{sequence:c.sequence,position:c.position}:c)
  return Math.min(lp,battlePlan(mine,theirs,{lp,mode:'damage'}).damage)
}
// Plan ataków w SELECT_BATTLECMD: dla każdego atakującego z listy silnika ATK i planowany cel (sekwencja potwora rywala albo null = bezpośrednio).
export function attackOrder(m,query,lp){
  const mine=fieldMonsters(query,0),theirs=fieldMonsters(query,1).map(c=>c.position&10?{sequence:c.sequence,position:c.position}:c)
  const ready=m.attacks.map((c,index)=>({id:index,attack:mine.find(o=>o.sequence===c.sequence)?.attack??0,direct:!!c.can_direct&&theirs.length>0}))
  const plan=battlePlan(ready,theirs,{lp,mode:'damage'})
  return {ready,theirs,plan,first:plan.moves[0]??null}
}
// Wynik jednego ataku: zniszczenie i obrażenia (cel null = bezpośrednio).
export function fight(attack,t){
  if(!t)return {kill:false,damage:attack}
  if(t.attack==null)return {kill:true,damage:0}
  if(t.position&1)return {kill:attack>=t.attack&&attack>0,damage:Math.max(0,attack-t.attack)}
  return {kill:attack>t.defense,damage:0}
}
