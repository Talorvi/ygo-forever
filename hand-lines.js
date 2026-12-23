import {OcgMessageType as M} from 'ocgcore-wasm'
import {manualHand,manualSteps,manualLine,trimHand,loose} from './manual.js'
import {lesson} from './studio-engine.js'
import {score} from './discovery.js'
import {run} from './engine.js'
import {choices,equal,END_STEP,canEnd} from './decisions.js'
import {fieldValue,interactions} from './evaluate.js'
import {handOrder,handRest,handContains,usesDraw} from './hand-data.js'

// Linie dla ręki 1–6 kart: cała ręka jest otwarciem (wszystkie karty prawdziwe, bez wypełniaczy). 6 kart to ręka
// gracza jako drugiego, grana jak tura 1 (bez Battle Phase). Ziarnem przeszukiwania 1.3 są znane linie zawarte w ręce.
export const HAND_SEEDS=6,HAND_LIBRARY=40
export const handCards=(deck,ids)=>handOrder(deck.main,ids)
// Pole linii z pozostałymi kartami ręki w ręce: tyle dałaby znana linia, gdyby reszta ręki niczego nie zmieniała.
export function handBoard(board,rest){
 return {monsters:board.monsters,spells:board.spells,hand:[...board.hand,...rest],grave:board.grave,banished:board.banished,facedown:board.facedown}
}
export const handScore=b=>({value:fieldValue(b),interactions:interactions(b).length})
// Linia przeniesiona na całą rękę: kroki prowadzone po znaczeniu (ta sama decyzja albo ta sama etykieta, jak goalSeed),
// do pierwszego kroku, którego z tą ręką nie ma; board = pole po ostatnim kroku, gdy przeszła cała. picks: numery opcji
// choices() na tej ręce. end: indeks kroku „Zakończ turę” w own (linia do końca tury). anyOrder: wybór kilku kart pasuje
// także z inną kolejnością nazw w etykiecie (manual.js: loose), np. po innym układzie cmentarza.
function carry(deck,hand,own,end=null,anyOrder=false){
 const out=[],picks=[]
 let board=null
 run(deck,hand,(m,snapshot)=>{
   if(out.length===own.length){board=snapshot();return}
   if(!m)return
   const options=choices(m,deck)
   if(out.length===end){
     if(!canEnd(m))return
     out.push(END_STEP);picks.push(options.length)
     return END_STEP.response
   }
   const want=own[out.length],same=options.findIndex(c=>equal(c,want))
   let i=same<0?options.findIndex(c=>c.label===want.label):same
   if(i<0&&anyOrder)i=options.findIndex(c=>loose(c.label)===loose(want.label))
   if(i<0)return
   out.push(options[i]);picks.push(i)
   return options[i].response
 },end!=null?{stopOnTurn:1}:undefined)
 return {steps:out,picks,complete:out.length===own.length,board}
}
// Znane linie zawarte w ręce (także z całą ręką, np. własne combo z tymi kartami), każda przeniesiona na całą rękę. Linia, która przechodzi w całości, ma pole
// z tego odtworzenia; inna (np. wyszukuje kartę, która jest teraz w ręce) tylko pole „linia + reszta ręki” i oznaczenie partial.
// Punkt odniesienia: najlepsza linia przenoszona w całości, a gdy takiej nie ma, najlepsza z pozostałych (partial: true).
// Ziarna: do HAND_SEEDS najlepszych (najpierw przenoszone w całości), najwyżej dwie z tego samego otwarcia.
export function handSeeds(deck,hand,library,max=HAND_SEEDS){
 const known=[]
 const fit=(library||[]).filter(l=>Array.isArray(l?.opening)&&Array.isArray(l.picks)&&l.picks.length&&l.opening.length<=hand.length&&handContains(hand,l.opening))
 for(const l of fit.slice(0,HAND_LIBRARY)){
   let raw,moved
   try{raw=manualSteps(deck,manualHand(deck,l.opening),l.picks);moved=carry(deck,hand,raw.steps)}catch{continue}
   const full=moved.complete&&moved.board
   const board=full?moved.board:handBoard(raw.board,handRest(hand,l.opening))
   known.push({line:l,steps:moved.steps,complete:!!full,usesDraw:usesDraw(l.draws,board),...handScore(board)})
 }
 known.sort((a,b)=>Number(a.usesDraw)-Number(b.usesDraw)||Number(b.complete)-Number(a.complete)||b.value-a.value||b.interactions-a.interactions)
 const seeds=[],per=new Map()
 for(const k of known){
   if(seeds.length>=max)break
   const sig=k.line.opening.join()
   if(!k.steps.length||(per.get(sig)||0)>=2)continue
   per.set(sig,(per.get(sig)||0)+1)
   seeds.push(k)
 }
 const top=known[0]
 return {seeds,base:top?{key:top.line.key??null,opening:top.line.opening,value:top.value,interactions:top.interactions,...(top.complete?{}:{partial:true})}:null,known:known.length,complete:known.filter(k=>k.complete).length}
}
// Zysk ręki względem najlepszej znanej linii zawartej w niej (interakcje, potem wartość pola).
export function handGain(found,base){
 if(!base)return null
 return {interactions:found.interactions-base.interactions,value:Math.round((found.value-base.value)*100)/100}
}
// Najlepsza linia pary albo ręki (interakcje, potem wartość pola; remis: kolejność solvera) z ręką skróconą do użytych kart
// (manual.js: trimHand). {opening, line} w formacie linii wyniku, gdy coś zdjęto, a ani ta linia, ani skrócona nie zużywa
// dobranej karty; inaczej null. Scalanie wyników nie ma silnika, więc skrót liczy worker.
export function handReduced(deck,opening,lines){
 if(opening.length<2||!lines?.length)return null
 let best=null,top=null
 for(const l of lines){
   const s=l.hand??handScore(l.frames.at(-1))
   if(!top||s.interactions>top.interactions||s.interactions===top.interactions&&s.value>top.value){best=l;top=s}
 }
 // Linie OTK jako drugi i przez turę rywala: trimHand odtwarza tylko turę 1.
 if(best.battle||best.rival||usesDraw(best.draws,best.frames.at(-1)))return null
 try{
   const t=trimHand(deck,opening,manualSteps(deck,opening,best.picks,best.end??null))
   if(!t.cut.length)return null
   const {draws,...line}=lesson(deck,t.opening,{...t.raw,score:score(t.raw.board)})
   if(usesDraw(draws,line.frames.at(-1)))return null
   return {opening:t.opening,line:{...line,...(draws.length?{draws}:{}),key:best.key+'~r',tags:[]}}
 }catch{return null}
}
// Szukacz → starter (COMBO-ANALYSIS-NOTES.md, profil pkt 7): prefiks, po którym karta target z talii jest w ręce, a łańcuch
// się rozwiązał. Małe przeszukanie w głąb na ręce [seeker]: w swobodnej decyzji tylko aktywacja albo przywołanie szukacza,
// w wyborze kart z target z talii w ofercie tylko target, reszta po kolei. Każdy węzeł to odtworzenie od początku.
// maxDecisions liczy wybory z więcej niż jedną opcją, maxRuns odtworzenia. Prefiks z dobraniem karty odpada.
// Zwraca picks (numery opcji choices()) albo null.
export const SEEK_DECISIONS=8,SEEK_RUNS=100
export function seekerPrefix(deck,seeker,target,{maxDecisions=SEEK_DECISIONS,maxRuns=SEEK_RUNS}={}){
 if(seeker===target||!deck.main.includes(target))return null
 let hand
 try{hand=manualHand(deck,[seeker])}catch{return null}
 const mine=c=>c&&c.controller===0
 const probe=picks=>{
   let out=null,n=0,made=0,drew=false
   run(deck,hand,(m,snapshot)=>{
     if(drew||!m)return
     const options=choices(m,deck)
     if(n<picks.length){
       if(options.length>1)made++
       return options[picks[n++]]?.response
     }
     if(m.type===M.SELECT_IDLECMD&&picks.length&&snapshot().hand.includes(target)){out={done:true};return}
     if(options.length>1&&made>=maxDecisions||picks.length>=4*maxDecisions)return
     let next=options.map((_,i)=>i)
     if(m.type===M.SELECT_IDLECMD){
       const of=r=>({5:m.activates,0:m.summons,1:m.special_summons})[r.action]?.[r.index]
       next=next.filter(i=>{const c=of(options[i].response);return mine(c)&&c.code===seeker})
     }else if(m.type===M.SELECT_CARD&&!m.player&&m.selects.some(c=>mine(c)&&c.code===target&&c.location===1)){
       const i=options.findIndex(o=>o.response.indicies?.length&&o.response.indicies.every(j=>mine(m.selects[j])&&m.selects[j].code===target&&m.selects[j].location===1))
       next=i<0?[]:[i]
     }
     out={next}
   },{onDraw:()=>{drew=true}})
   return drew?null:out
 }
 const stack=[[]]
 for(let runs=0;stack.length&&runs<maxRuns;runs++){
   const picks=stack.pop(),r=probe(picks)
   if(r?.done)return picks
   if(r)for(const i of r.next.slice().reverse())stack.push([...picks,i])
 }
 return null
}
// Linia startera złożona z kartą, która go wyszukuje: prefiks seekerPrefix (ręka [seeker]), potem kroki linii startera,
// oba przeniesione przez carry na rękę z seeker zamiast startera (reszta otwarcia bez zmian). Starter: pierwsza karta
// otwarcia, do której jest prefiks i z którą reszta się odtwarza. Zapis jak manualLine (kontrolne odtworzenie), ale linia
// solvera: bez source i tagów, draws tylko niepuste, composed: {seeker, target}. {line, cards} albo null.
export function composeSeeker(deck,seeker,line,{maxDecisions,maxRuns}={}){
 if(!Array.isArray(line?.opening)||!Array.isArray(line.picks)||!line.picks.length||line.battle||line.rival)return null
 const end=Number.isInteger(line.end)?line.end:null
 let own
 try{own=manualSteps(deck,manualHand(deck,line.opening),line.picks,end).steps}catch{return null}
 for(const target of new Set(line.opening)){
   let hand
   try{hand=manualHand(deck,[...handRest(line.opening,[target]),seeker])}catch{continue}
   const picks=seekerPrefix(deck,seeker,target,{maxDecisions,maxRuns})
   if(!picks)continue
   try{
     const pre=manualSteps(deck,manualHand(deck,[seeker]),picks).steps,at=end==null?null:pre.length+end
     const moved=carry(deck,hand,[...pre,...own],at,true)
     if(!moved.complete)continue
     // lenient: talia solvera (także Genesys albo z edytora); kontrola TCG dotyczy zapisu własnego combo.
     const made=manualLine(deck,hand,moved.picks,undefined,undefined,at,{lenient:true})
     const {source,tags,draws,...rest}=made.line
     return {line:{...rest,key:rest.key.replace(/_m(?=\d)/,'_c'),tags:[],...(draws?.length?{draws}:{}),composed:{seeker,target}},cards:made.cards}
   }catch{continue}
 }
 return null
}
