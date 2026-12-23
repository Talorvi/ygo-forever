import {OcgMessageType as M} from 'ocgcore-wasm'
import {manualHand,manualSteps,manualLine,trimHand,loose} from './manual.js'
import {lesson} from './studio-engine.js'
import {score} from './discovery.js'
import {run} from './engine.js'
import {card} from './cards.js'
import {choices,equal,END_STEP,canEnd} from './decisions.js'
import {fieldValue,interactions} from './evaluate.js'
import {handOrder,handRest,handContains,handRank,handJudge,seekerCards,normalSummons,usesDraw} from './hand-data.js'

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
 // rate: ocena punktu odniesienia (hand-data.js: handRank), próg dla linii złożonych z szukaczem (handComposed).
 return {seeds,rate:top?{draw:top.usesDraw,interactions:top.interactions,value:top.value}:null,base:top?{key:top.line.key??null,opening:top.line.opening,value:top.value,interactions:top.interactions,...(top.complete?{}:{partial:true})}:null,known:known.length,complete:known.filter(k=>k.complete).length}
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
   return {opening:t.opening,line:{...line,...(draws.length?{draws}:{}),key:best.key+'~r',tags:[],...(best.composed&&t.opening.includes(best.composed.seeker)?{composed:best.composed}:{})}}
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
// prefixes: gotowe prefiksy z seekerTargets (karta → picks), bez szukania osobno dla każdej linii.
export function composeSeeker(deck,seeker,line,{maxDecisions,maxRuns,prefixes}={}){
 if(!Array.isArray(line?.opening)||!Array.isArray(line.picks)||!line.picks.length||line.battle||line.rival)return null
 const end=Number.isInteger(line.end)?line.end:null
 let own
 try{own=manualSteps(deck,manualHand(deck,line.opening),line.picks,end).steps}catch{return null}
 for(const target of new Set(line.opening)){
   let hand
   try{hand=manualHand(deck,[...handRest(line.opening,[target]),seeker])}catch{continue}
   const picks=prefixes?prefixes.get(target):seekerPrefix(deck,seeker,target,{maxDecisions,maxRuns})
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
// Wszystkie karty talii, które szukacz naprawdę wyszukuje, z prefiksem każdej (jak seekerPrefix, ale jedno przeszukanie na
// szukacza): Map karta → picks. Cel to każda inna karta w ręce w pierwszej swobodnej decyzji po szukaczu: ręka startowa ma
// tylko jego, więc liczy się też wyszukanie przez SELECT_UNSELECT_CARD albo bez wyboru. Przeszukanie w głąb idzie dalej
// pierwszą opcją w tym samym odtworzeniu, więc odtworzeń jest tyle, ile gałęzi, a nie węzłów. Wybór kart: jedna gałąź na
// zestaw nazw i stref, najpierw karty z wanted z talii, na końcu karty z avoid (na koszt); koniec, gdy wszystkie wanted mają
// prefiks. Limit SEEK_BRANCHES gałęzi i SEEK_DRY z rzędu bez nowego celu: przy wielu wyborach naraz dalsze cele przepadają
// (cut: true), np. materiały Fusion Destiny z talii albo zestawy Mementotlan Goblin (pomiar w SOLVER-NOTES.md, 3b).
// Dobranie i podgląd wierzchu talii (np. Pot of Prosperity) odrzucają gałąź: to układ talii, nie wyszukanie; po SEEK_LUCK
// takich gałęziach bez żadnego celu koniec. Błąd silnika kończy tylko swoją gałąź. normal: cele, do których prefiks zużywa
// Normal Summon.
export const SEEK_BRANCHES=40,SEEK_LUCK=4,SEEK_DRY=25
export function seekerTargets(deck,seeker,{wanted,avoid,maxDecisions=SEEK_DECISIONS,maxRuns=SEEK_BRANCHES,maxDry=SEEK_DRY}={}){
 const found=new Map(),normal=new Set(),need=new Set(wanted),issues=new Set(),mine=c=>c&&c.controller===0
 need.delete(seeker)
 let runs=0,luck=0,dry=0
 const stack=wanted&&!need.size?[]:[[]]
 const enough=()=>wanted&&[...need].every(id=>found.has(id))||luck>=SEEK_LUCK&&!found.size
 for(;stack.length&&runs<maxRuns&&dry<maxDry&&!enough();runs++){
   const at=stack.pop(),picks=at.slice(),was=found.size
   let n=0,made=0,lucky=false,summoned=false
   const take=(m,o)=>{if(m.type===M.SELECT_IDLECMD&&o?.response.action===0)summoned=true;return o?.response}
   try{run(deck,[seeker],(m,snapshot)=>{
     if(lucky||!m)return
     const options=choices(m,deck)
     if(n<at.length){
       if(options.length>1)made++
       return take(m,options[at[n++]])
     }
     if(m.type===M.SELECT_IDLECMD&&picks.length){
       const got=[...new Set(snapshot().hand)].filter(id=>id!==seeker&&deck.main.includes(id))
       for(const id of got){
         // Kilka dróg do tego samego celu: najpierw bez Normal Summon, potem krótsza.
         const old=found.get(id)
         if(!old||(Number(summoned)-Number(normal.has(id))||picks.length-old.length)<0){
           found.set(id,picks)
           normal[summoned?'add':'delete'](id)
         }
       }
       if(got.length)return
     }
     if(options.length>1&&made>=maxDecisions||picks.length>=4*maxDecisions)return
     let next=options.map((_,i)=>i)
     if(m.type===M.SELECT_IDLECMD){
       const of=r=>({5:m.activates,0:m.summons,1:m.special_summons})[r.action]?.[r.index]
       next=next.filter(i=>{const c=of(options[i].response);return mine(c)&&c.code===seeker})
     }else if([M.SELECT_CARD,M.SELECT_UNSELECT_CARD].includes(m.type)&&!m.player){
       const cards=i=>{const r=options[i].response;return m.type===M.SELECT_CARD?r.indicies.map(j=>m.selects[j]):r.index==null?[]:[m.select_cards[r.index]]}
       const seen=new Set(),rank=i=>{const x=cards(i);return x.some(c=>need.has(c.code)&&mine(c)&&c.location===1)?0:x.some(c=>avoid?.has(c.code))?2:1}
       next=next.filter(i=>{const k=cards(i).map(c=>[c.code,c.controller,c.location].join('/')).sort().join('+');return !seen.has(k)&&seen.add(k)})
         .map(i=>[i,rank(i)]).sort((a,b)=>a[1]-b[1]).map(([i])=>i)
     }
     if(!next.length)return
     for(const i of next.slice(1).reverse())stack.push([...picks,i])
     if(options.length>1)made++
     picks.push(next[0])
     return take(m,options[next[0]])
   },{onDraw:()=>{lucky=true},onMessages:ms=>{if(ms.some(m=>m.type===M.CONFIRM_DECKTOP))lucky=true}})}catch(e){issues.add(e.message)}
   if(lucky)luck++
   dry=found.size>was?0:dry+1
 }
 return {found,normal,runs,cut:(runs>=maxRuns||dry>=maxDry)&&stack.length>0&&!enough(),issues:[...issues]}
}
// composeSeeker z gotowym prefiksem. Prefiks bierze pierwszą legalną kartę na koszt albo efekt, a to może być jedyna kopia
// karty, której potrzebuje linia startera (Nadir Servant wysyła Fusion z Extra Decku). Gdy reszta się nie odtwarza, jedna
// ponowna próba z prefiksem, który oszczędza karty tej linii (najwyżej SEEK_SPARE gałęzi). spare: pamięć takich prefiksów.
const SEEK_SPARE=15
function composeFound(deck,seeker,target,line,found,spare){
 const make=picks=>composeSeeker(deck,seeker,line,{prefixes:new Map([[target,picks]])})
 const first=found.get(target),made=make(first)
 if(made)return made
 const key=[seeker,target,line.opening.join(),line.picks.join()].join(':')
 if(!spare.has(key)){
   let picks=null
   try{
     const b=manualSteps(deck,manualHand(deck,line.opening),line.picks,line.end??null).board,avoid=new Set([...b.monsters,...b.spells,...b.hand,...b.grave,...b.banished])
     picks=seekerTargets(deck,seeker,{wanted:[target],avoid,maxRuns:SEEK_SPARE}).found.get(target)
   }catch{}
   spare.set(key,picks&&!equal(picks,first)?picks:null)
 }
 const other=spare.get(key)
 return other?make(other):null
}
// Drugi etap skanu dla jednego szukacza (hand-data.js: seekerPlan): najlepsza linia innej karty z listy lines (od najlepszej),
// którą szukacz naprawdę wyszukuje, złożona z nim. Wynik tylko wtedy, gdy jest ściśle lepszy od own (najlepsza linia
// szukacza albo null). Najwyżej SEEKER_TRIES prób złożenia: najpierw SEEKER_LINES najlepszych linii każdego startera, a gdy
// zostają próby, jego dalsze linie; słabsze kandydatki po wyczerpaniu prób przepadają (cut: true). Linii z jedynym Normal
// Summon nie próbujemy, gdy zużywa go już prefiks (szukacz przywołany normalnie). target: wymagana karta na polu (0: dowolne).
export const SEEKER_TRIES=4,SEEKER_LINES=2
export function seekerLine(deck,seeker,lines,own=null,target=0){
 const out={line:null,cards:{},targets:0,tried:0,cut:false,issues:[]}
 if(!lines.length)return out
 const to=seekerTargets(deck,seeker,{wanted:lines.map(l=>l.opening[0])}),judge=handJudge(l=>handScore(l.frames.at(-1)))
 Object.assign(out,{targets:to.found.size,cut:to.cut,issues:to.issues})
 let best=own
 const count=new Map(),first=[],rest=[],spare=new Map()
 for(const l of lines){
   const t=l.opening[0]
   if(!to.found.has(t)||l.normal===1&&to.normal.has(t))continue
   count.set(t,(count.get(t)||0)+1)
   ;(count.get(t)>SEEKER_LINES?rest:first).push(l)
 }
 for(const l of [...first,...rest]){
   // Ocena startera nie lepsza od złożonej już linii: nie ma czego próbować.
   if(out.line&&handRank(best,l.rate)<=0)continue
   if(out.tried>=SEEKER_TRIES){out.cut=true;break}
   out.tried++
   const made=composeFound(deck,seeker,l.opening[0],l,to.found,spare),b=made?.line.frames.at(-1)
   if(!made||target&&![...b.monsters,...b.spells].includes(target))continue
   const s=judge(made.line)
   if(!best||handRank(s,best)<0){best=s;out.line=made.line;out.cards=made.cards}
 }
 return out
}
// Ręka z szukaczem S i linia biblioteki, której brakuje w ręce dokładnie jednej karty T, a S ją wyszukuje: linia złożona,
// przeniesiona na całą rękę. Bierzemy tylko linie lepsze od punktu odniesienia ręki (rate z handSeeds), każdą raz ocenioną
// z resztą ręki; najwyżej HAND_NEAR linii w kolejności biblioteki (strona daje je od najlepszej) i HAND_COMPOSED złożonych
// (każde ziarno zabiera przeszukiwaniu rozgrywkę; pomiar 0/1/2 ziaren w SOLVER-NOTES.md, 3b). Reszta kandydatek przepada.
// Zostają tylko te, które z całą ręką przechodzą do końca. cache: wyniki wspólne dla rąk jednej talii („najlepsze trójki”),
// osobne w każdym wątku: to stały koszt kilku sekund na zadanie, widoczny tylko przy najmniejszym budżecie.
// Zwraca [{steps, line, rate}] od najlepszej; line jak linie wyniku ręki (lesson na całej ręce) i composed.
export const HAND_NEAR=8,HAND_COMPOSED=2
export function handComposed(deck,hand,library,rate,cache=new Map()){
 const keep=(k,make)=>{if(!cache.has(k))cache.set(k,make());return cache.get(k)}
 const able=keep('able',()=>new Set(seekerCards(deck.main,id=>card(id)?.text))),near=[]
 if(!hand.some(id=>able.has(id)))return []
 // wanted z całej biblioteki, nie z tej ręki: cele szukacza są wtedy te same dla każdej ręki zadania i w każdym wątku.
 const wanted=[...new Set(library.flatMap(l=>Array.isArray(l?.opening)?l.opening:[]))].sort((a,b)=>a-b)
 const reach=seeker=>keep('to'+seeker+':'+wanted.join(),()=>seekerTargets(deck,seeker,{wanted})),spare=keep('spare',()=>new Map())
 for(const l of library){
   if(near.length>=HAND_NEAR)break
   if(!Array.isArray(l?.opening)||!Array.isArray(l.picks)||!l.picks.length||l.battle||l.rival||handContains(hand,l.opening))continue
   const pairs=[]
   for(const target of new Set(l.opening)){
     const left=handRest(hand,handRest(l.opening,[target]))
     if(left)for(const seeker of new Set(left))if(able.has(seeker)&&seeker!==target&&reach(seeker).found.has(target))pairs.push({seeker,target,left:handRest(left,[seeker])})
   }
   if(!pairs.length)continue
   const id=l.opening.join()+':'+l.picks.join()
   const raw=keep('raw'+id,()=>{try{const r=manualSteps(deck,manualHand(deck,l.opening),l.picks,l.end??null);return {board:r.board,normal:normalSummons(r.steps.map(s=>s.label))}}catch{return null}})
   if(!raw)continue
   for(const p of pairs){
     if(raw.normal===1&&reach(p.seeker).normal.has(p.target))continue
     const b=handBoard(raw.board,p.left),s={draw:usesDraw(l.draws,b),...handScore(b)}
     if(!rate||handRank(s,rate)<0)near.push({l,id,...p,s})
   }
 }
 near.sort((a,b)=>handRank(a.s,b.s))
 const out=[]
 for(const {l,id,seeker,target} of near.slice(0,HAND_NEAR)){
   if(out.length>=HAND_COMPOSED)break
   const found=reach(seeker).found
   const made=keep('made'+seeker+':'+target+':'+found.get(target)+':'+id,()=>{
     const c=composeFound(deck,seeker,target,l,found,spare)?.line
     return c?{opening:c.opening,steps:manualSteps(deck,c.opening,c.picks,c.end??null).steps,composed:c.composed}:null
   })
   if(!made)continue
   try{
     const moved=carry(deck,hand,made.steps,null,true)
     if(!moved.complete||!moved.board)continue
     const line={...lesson(deck,hand,{steps:moved.steps,board:moved.board,score:score(moved.board)}),tags:[],composed:made.composed}
     if(!out.some(o=>equal(o.line.picks,line.picks)))out.push({steps:moved.steps,line,rate:{draw:usesDraw(line.draws,moved.board),...handScore(moved.board)}})
   }catch{continue}
 }
 return out.sort((a,b)=>handRank(a.rate,b.rate))
}
