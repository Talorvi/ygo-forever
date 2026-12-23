import {parse,openings,name,format,card} from './cards.js'
import {pickOk} from './declare.js'
import {battleScenario,rivalScenario} from './manual-data.js'
import {comparePair,composedSolos} from './studio-analysis.js'
import {tallyHands,pairedHands} from './studio-lab-data.js'
import {insightReport,insightReason} from './insight-data.js'
import {etaOpenings,etaSeekers} from './studio-eta.js'
import {handOrder,handTriples,mergeReduced,mergeSeekers,seekerPlan,seekerCards,seekerScan,HAND_PICK_MAX,HAND_TOP,HAND_TOP_MAX} from './hand-data.js'
import {fieldValue,interactions} from './evaluate.js'
import {availableParallelism,freemem,totalmem} from 'node:os'
import {readFileSync} from 'node:fs'
import {dfCheck,dfFormat,dfPoints,dfReleased} from './deck-format.js'
export const encoder=d=>['#main',...d.main,'#extra',...d.extra,'!side',...d.side,''].join('\n')
export function machine(){
 const cpu=availableParallelism(),gb=Math.min(totalmem(),process.constrainedMemory()||Infinity)/2**30,free=Math.min(freemem(),process.availableMemory())/2**30
 const max=Math.min(cpu,24,Math.max(1,Math.floor(Math.min(gb*.65,free*.8))))
 return {cpu,gb:Math.round(gb*10)/10,max,suggested:Math.min(max,Math.max(1,cpu-2),12)}
}
function number(n,min,max){
 if(!Number.isSafeInteger(n)||n<min||n>max)throw Error('Liczba poza zakresem '+min+'–'+max)
 return n
}
export function variants(deck,limit,seed,lenient=false,genesys=null){
 const ids=[...new Set(deck.main)].sort((a,b)=>a-b),list=[]
 for(const from of ids)for(const to of ids){
   if(from===to)continue
   const main=deck.main.slice()
   main[main.indexOf(from)]=to
   const variant={...deck,main}
   try{parse(encoder(variant),{lenient})}catch{continue}
   if(genesys&&!dfCheck(variant,card,genesys).ok)continue
   list.push({from,to,label:'−1 '+name(from)+' / +1 '+name(to)})
 }
 if(!list.length)throw Error('Brak legalnych zmian o jedną kopię w Main Decku.')
 // Seeded permutation gives a repeatable subset, independent of input order.
 let x=seed^0x352ce719
 for(let i=list.length-1;i>0;i--){
   x=(Math.imul(x,1664525)+1013904223)>>>0
   const j=Math.floor(x/4294967296*(i+1))
   ;[list[i],list[j]]=[list[j],list[i]]
 }
 return {available:list.length,changes:[{label:'Oryginał'},...list.slice(0,limit)]}
}
export function changed(deck,change){
 const main=deck.main.slice()
 if(change.from)main[main.indexOf(change.from)]=change.to
 return {...deck,main}
}
// Rodzaje jednostek pracy według zakresów indeksów. Waga to wstępny stosunek
// czasu do pierwszego rodzaju, używany, zanim dany rodzaj ma własne pomiary.
export function unitGroups(p){
 if(p.kind==='opt')return [{kind:'hand',from:0,to:p.train,weight:1},
   {kind:'check',from:p.train,to:p.total,weight:2*p.checkBudget/p.budget}]
 // Ręce 3–6 kart: jeden rodzaj jednostki (jedna ręka).
 if(p.hands)return [{kind:'hand',from:0,to:p.total,weight:1}]
 // seekers: drugi etap skanu, jedna jednostka na szukacza za otwarciami (openings). Starsze zadania go nie mają.
 const found=p.seekers?p.openings:p.total
 const solo=Math.min(found,new Set(p.deck.main).size)
 const [a,b]=etaOpenings(solo,found,p.kind==='insight'?2.2:1.3)
 return [{...a,from:0,to:solo},{...b,from:solo,to:found},...(p.seekers?[{...etaSeekers(p.seekers.length,p.budget,p.deep),from:found,to:p.total}]:[])]
}
export function plan(input){
 const {kind,budget,seed,threads,scope,goal}=input
 // Talia z edytora z własnym formatem albo nielegalna (deck-editor.js: edLax, edMark): bez kontroli TCG, z oznaczeniem w wyniku.
 const lenient=input.lenient===true
 const deck=parse(input.ydk,{lenient})
 const title=String(input.title||'Talia').slice(0,100)
 number(threads,1,24)
 if(![2,6,12,24,48,96].includes(budget))throw Error('Nieprawidłowy budżet')
 const mark=lenient?markOf(input):{}
 // Tryb pojedynku z formatu talii (deck-editor.js: edRuleset) jest częścią konfiguracji zadania: Genesys liczy się na polu bez
 // Extra Monster Zone i nie miesza się z wynikami TCG tej samej listy. Konfiguracja zadania TCG bez zmian (bez pola ruleset).
 const p={deck,title,kind,budget,threads,...(lenient?{lenient:true,...mark}:{}),...(mark.rules?.format==='genesys'?{ruleset:'genesys'}:{})}
 if(kind==='scan'&&(scope==='hand'||scope==='triples'))return handPlan(p,input,deck)
 if(kind==='scan'){
   if(!['all','solo','pairs'].includes(scope))throw Error('Nieprawidłowy zakres')
   const total=openings(deck.main).filter(o=>scope!=='solo'||o.length===1).length
   // Filtr „Wymagana karta na polu” jak przy imporcie w przeglądarce: 0 albo karta tej talii.
   const target=input.target??0
   if(!Number.isSafeInteger(target)||target&&![...deck.extra,...deck.main].includes(target))throw Error('Wymagana karta spoza talii')
   // battle: wariant „1.3 • OTK jako drugi” ze scenariuszem pola rywala (tylko przy deep; wyklucza burn i end).
   if(input.battle!=null&&!battleScenario(input.battle))throw Error('Nieznany scenariusz pola rywala')
   // rival: wariant „1.3 • przez turę rywala” ze scenariuszem tury rywala (tylko przy deep; wyklucza battle, burn i end).
   if(input.rival!=null&&!rivalScenario(input.rival))throw Error('Nieznany scenariusz tury rywala')
   const method={dual:!!input.dual&&!input.deep,deep:!!input.deep,...(input.deep&&input.battle?{battle:input.battle}:input.deep&&input.rival?{rival:input.rival}:input.deep&&input.burn?{burn:true}:input.deep&&input.end?{end:true}:{})}
   // Drugi etap: szukacze (karty Main Decku, które mogą wyszukać starter) po wszystkich otwarciach. Bez nich konfiguracja jak dotąd.
   const seekers=seekerScan({scope,...method})?seekerCards(deck.main,id=>card(id)?.text):[]
   return {...p,scope,total:total+seekers.length,...(seekers.length?{openings:total,seekers}:{}),...method,simulate:!!input.simulate,...(target?{target}:{})}
 }
 if(kind==='insight'){
   if(!['all','solo'].includes(scope))throw Error('Nieprawidłowy zakres')
   const traps=input.traps??3,routes=input.routes??2,search=input.search??24
   if(![3,8].includes(traps))throw Error('Nieznany zestaw handtrapów')
   number(routes,0,4)
   if(![12,24,48].includes(search))throw Error('Nieprawidłowy budżet dróg')
   const found=openings(deck.main).filter(o=>scope==='all'||o.length===1).length
   // Linie wprowadzone ręcznie: zapis ręki i wyborów; silnik odtwarza je i sprawdza w wątku jak pozostałe.
   const manual=(input.manual||[]).map(l=>{
     if(typeof l?.key!=='string'||!l.key||l.key.length>120||!Array.isArray(l.opening)||!Array.isArray(l.picks))throw Error('Nieprawidłowa linia ręczna')
     if(l.opening.length<1||l.opening.length>5||l.opening.some(id=>!deck.main.includes(id)))throw Error('Linia ręczna spoza tej talii')
     if(!l.picks.length||l.picks.length>512||l.picks.some(x=>!pickOk(x)))throw Error('Nieprawidłowy zapis decyzji linii ręcznej')
     const kind=['manual','import'].includes(l.source?.kind)?l.source.kind:'manual'
     // end: linia do końca tury (indeks kroku przejścia do End Phase w picks).
     if(l.end!=null&&(!Number.isInteger(l.end)||l.end<0||l.end>=l.picks.length))throw Error('Nieprawidłowy krok End Phase linii ręcznej')
     if(l.draws!=null&&(!Array.isArray(l.draws)||l.draws.length>512||l.draws.some(x=>!Number.isSafeInteger(x)||x<=0)))throw Error('Nieprawidłowy zapis dobranych kart')
     return {key:l.key,opening:l.opening,picks:l.picks,source:{kind},...(l.draws?.length?{draws:l.draws.slice()}:{}),...(l.end!=null?{end:l.end}:{})}
   })
   if(manual.length>12||new Set(manual.map(l=>l.key)).size!==manual.length)throw Error('Najwyżej 12 różnych linii ręcznych w jednym zadaniu')
   return {...p,scope,total:found+manual.length,traps,routes,search,defense:input.defense!==false,...(input.end?{end:true}:{}),...(manual.length?{manual}:{})}
 }
 if(kind!=='opt')throw Error('Nieznany typ zadania')
 number(seed,0,4294967295)
 const checkBudget=input.checkBudget??budget
 if(![2,6,12,24].includes(checkBudget)||checkBudget<budget)throw Error('Budżet kontrolny musi być co najmniej równy wstępnemu')
 if(budget>24)throw Error('Maksymalnie 24 przebiegi dla pięciu kart')
 if(goal.type==='extra'&&!deck.extra.length)throw Error('Pusty Extra Deck')
 if(goal.type==='card'&&![...deck.extra,...deck.main].includes(goal.id))throw Error('Karta spoza talii')
 if(!['extra','card'].includes(goal.type))throw Error('Nieznany cel')
 const n=number(input.n,5,1000),hold=number(input.hold,10,5000)
 let genesys=null
 if(mark.rules?.format==='genesys'){
   const index=JSON.parse(readFileSync('data/lists/index.json','utf8'))
   const entry=index.genesys.find(e=>e.date===mark.rules.date)
   if(!entry)throw Error('Nieznana lista punktów Genesys: '+mark.rules.date)
   genesys=dfFormat({format:'genesys',list:dfPoints(readFileSync('data/lists/'+entry.file,'utf8')),cap:mark.rules.cap,
     until:entry.until,released:dfReleased(readFileSync('data/lists/'+index.released,'utf8'))})
 }
 const pool=variants(deck,number(input.limit,1,512),seed,lenient,genesys)
 const train=n*pool.changes.length
 return {...p,seed,n,hold,checkBudget,goal,...pool,train,total:train+hold}
}
// Linie z biblioteki strony jako ziarna i punkt odniesienia rąk: zapis ręki i wyborów (jak linie ręczne w rankingu).
const HAND_LIBRARY_MAX=120
function handLibrary(list,deck){
 if(list==null)return []
 if(!Array.isArray(list)||list.length>HAND_LIBRARY_MAX)throw Error('Najwyżej '+HAND_LIBRARY_MAX+' linii z biblioteki w zadaniu ręki')
 return list.map(l=>{
   if(typeof l?.key!=='string'||!l.key||l.key.length>120||!Array.isArray(l.opening)||!Array.isArray(l.picks))throw Error('Nieprawidłowa linia z biblioteki')
   if(l.opening.length<1||l.opening.length>5)throw Error('Nieprawidłowa linia z biblioteki')
   try{handOrder(deck.main,l.opening,1,5)}catch{throw Error('Linia z biblioteki spoza tej talii')}
   if(!l.picks.length||l.picks.length>512||l.picks.some(x=>!pickOk(x)))throw Error('Nieprawidłowy zapis decyzji linii z biblioteki')
   if(l.end!=null&&(!Number.isInteger(l.end)||l.end<0||l.end>=l.picks.length))throw Error('Nieprawidłowy krok End Phase linii z biblioteki')
   if(l.draws!=null&&(!Array.isArray(l.draws)||l.draws.length>512||l.draws.some(x=>!Number.isSafeInteger(x)||x<=0)))throw Error('Nieprawidłowy zapis dobranych kart')
   return {key:l.key,opening:l.opening,picks:l.picks,...(l.draws!=null?{draws:l.draws}:{}),...(l.end!=null?{end:l.end}:{})}
 })
}
// Zadanie „Ręka: wybierz 3–6 kart” (jedna ręka) albo „Najlepsze trójki” (N najlepszych par z biblioteki, kolejność strony = od
// najlepszej, i każda trzecia karta Main Decku). Tylko metoda 1.3 (z ziarnami z biblioteki) albo 0.8; warianty End Phase, FTK,
// OTK i przez turę rywala nie dotyczą rąk 3–6 kart.
function handPlan(p,input,deck){
 if(input.end||input.burn||input.battle!=null||input.rival!=null||input.dual)throw Error('Ręce 1–6 kart: tylko metoda 1.3 albo 0.8')
 const library=handLibrary(input.library,deck),deep=!!input.deep
 const origin=typeof input.origin==='string'&&input.origin?{origin:input.origin.slice(0,200)}:{}
 let hands,top
 if(input.scope==='hand')hands=[handOrder(deck.main,input.hand,1,HAND_PICK_MAX)]
 else{
   top=input.top??HAND_TOP
   number(top,1,HAND_TOP_MAX)
   const pairs=[],seen=new Set()
   for(const l of library)if(l.opening.length===2&&!seen.has(l.opening.join())){seen.add(l.opening.join());pairs.push(l.opening)}
   if(!pairs.length)throw Error('Brak linii par w bibliotece talii: najpierw przeszukaj pary.')
   hands=handTriples(deck.main,pairs,top)
 }
 return {...p,scope:input.scope,total:hands.length,hands,library,deep,simulate:!!input.simulate,...(top?{top}:{}),...origin}
}
// Ręce z wynikiem po zysku względem najlepszej znanej linii zawartej w ręce (interakcje, potem wartość pola).
export function tripleRanking(data){
 const gain=x=>x.gain??{interactions:-Infinity,value:-Infinity}
 return data.coverage.filter(c=>c.hand?.best).map(c=>({hand:c.opening,base:c.hand.base,value:c.hand.best.value,interactions:c.hand.best.interactions,gain:c.hand.best.gain}))
   .sort((a,b)=>gain(b).interactions-gain(a).interactions||gain(b).value-gain(a).value||b.value-a.value)
}
export function rank(p,samples){
 const scores=p.changes.map((change,id)=>({...change,id,hits:0,issues:0,n:0}))
 for(const {idx,result} of samples){
   const row=scores[Math.floor(idx/p.n)]
   row.hits+=Number(result.hit);row.issues+=Number(result.warn);row.n++
 }
 if(scores.some(s=>s.n!==p.n))throw Error('Brak prób w rankingu')
 return scores.sort((a,b)=>b.hits-a.hits||a.issues-b.issues||a.id-b.id)
}
export function optimizeReport(p,scores,tests){
 const chosen=scores.find(s=>s.id!==0)
 const rows=[tests.map(r=>r[0]),tests.map(r=>r[1])]
 const paired=pairedHands(...rows),rates=rows.map(tallyHands)
 const better=paired.half!==null&&paired.delta>paired.half&&rates.every(s=>!s.warnings)&&!chosen.issues
 return {scores,chosen,better,paired,rates,rows,ydk:encoder(changed(p.deck,chosen)),available:p.available,
   n:p.n,hold:p.hold,seed:p.seed,budget:p.budget,checkBudget:p.checkBudget,goal:p.goal}
}
// Format i oznaczenie talii nielegalnej z formularza strony: tylko znane pola, krótkie teksty.
function markOf(input){
 const r=input.rules,i=input.illegal,out={},date=d=>typeof d==='string'&&/^\d{4}-\d\d-\d\d$/.test(d)
 const rules=x=>x&&['tcg','genesys'].includes(x.format)&&date(x.date)?{format:x.format,date:x.date,...(x.format==='genesys'?{cap:Number.isSafeInteger(x.cap)&&x.cap>=0?x.cap:100}:{})}:null
 if(rules(r))out.rules=rules(r)
 if(i&&typeof i.label==='string'&&rules(i))out.illegal={...rules(i),label:i.label.slice(0,120),count:Number.isSafeInteger(i.count)?i.count:0,
  problems:(Array.isArray(i.problems)?i.problems:[]).slice(0,30).map(t=>String(t).slice(0,200))}
 return out
}
// Ocena linii jak handScore (hand-lines.js) w workerze: interakcje i wartość pola końcowego.
const lineRate=l=>{const b=l.frames.at(-1);return {value:fieldValue(b),interactions:interactions(b).length}}
// Zadania drugiego etapu skanu z zapisanych wyników otwarć, w kolejności p.seekers.
export const seekerJobs=(p,records)=>seekerPlan(records,p.seekers,lineRate)
export function reopen(id,p,rows){
 // Zapisy drugiego etapu (seeker) to nie otwarcia: ich linie dochodzą przy scalaniu.
 const records=rows.filter(r=>!r.seeker)
 const cards={}
 for(const code of new Set(Object.values(p.deck).flat())){
   const {name,attack,defense,type,level,attribute,text,race,link_marker}=card(code)
   cards[code]={name,attack,defense,type,level,attribute,text,race:Number(race??0),...(link_marker?{link_marker}:{})}
 }
 const references=records.filter(r=>r.coverage.opening.length===1&&!r.coverage.manual).map(r=>r.coverage)
 const result={id:'desktop-'+id,title:p.title,deck:p.deck,format,cards,lines:[],coverage:[],references,...(p.rules?{rules:p.rules}:{}),...(p.illegal?{illegal:p.illegal}:{}),...(p.hands?{hands:p.scope,...(p.origin?{origin:p.origin}:{})}:{}),
   budget:p.budget,scope:p.scope,dual:p.dual,deep:p.deep,...(p.end?{end:true}:{}),...(p.burn?{burn:true}:{}),...(p.battle?{battle:p.battle}:{}),...(p.rival?{rival:p.rival}:{}),threads:p.threads,simulate:p.simulate,...(p.target?{target:p.target}:{})}
 // Skrócona linia pary albo ręki trafia do krótszej ręki (hand-data.js: mergeReduced).
 // Linie złożone z szukaczem (drugi etap) dochodzą do otwarć szukaczy (hand-data.js: mergeSeekers).
 const merged=mergeSeekers(mergeReduced(records,lineRate),rows.filter(r=>r.seeker),lineRate)
 const solos=composedSolos(new Map(references.map(r=>[r.opening[0],r])),merged.flatMap(r=>r.lines||[]))
 for(const r of merged){
   if(p.scope==='pairs'&&r.coverage.opening.length===1)continue
   // Linia ręczna nie jest przeszukanym otwarciem: dochodzi do linii, nie do listy otwarć.
   if(!r.coverage.manual)result.coverage.push(r.coverage)
   Object.assign(cards,r.cards)
   for(const l of r.lines){
     l.comparison=comparePair(l,solos)
     result.lines.push(l)
   }
 }
 return result
}
// Results of the mass trial become an ordinary library deck. Other routes to
// the same field are added as lines, so the player and training can open them.
export function reopenInsight(id,p,records){
 const data=reopen(id,p,records)
 const solos=new Map(data.references.map(r=>[r.opening[0],r]))
 const {budget,scope,traps,routes,search,defense}=p
 data.insight={version:1,config:{budget,scope,traps,routes,search,defense,...(p.end?{end:true}:{})},entries:[]}
 for(const r of records)for(const s of r.study){
   const entry={key:s.key,opening:r.coverage.opening}
   data.insight.entries.push(entry)
   if(s.issue){entry.issue=s.issue;continue}
   entry.runs=s.runs
   entry.warnings=s.warnings
   entry.routes=s.routes.map(({line,next,index,...rest})=>{
     const key=index?s.key+'~'+index:s.key
     if(index){
       const alt={...line,key,tags:['alt'],next}
       alt.comparison=comparePair(alt,solos)
       data.lines.push(alt)
     }
     return {index,key,...rest}
   })
   // Names of the opponent's cards and of every card a window refers to.
   const ids=entry.routes.flatMap(r=>[...r.traps.flatMap(t=>[t.trap,...t.tests.flatMap(x=>[x.step?.id,x.target?.id])]),
     ...(Array.isArray(r.defense)?r.defense.flatMap(g=>[...g.order,...(g.best?.events.map(e=>e.reply)||[])]):[])])
   for(const code of new Set(ids)){
     const c=code&&!data.cards[code]&&card(code)
     if(c)data.cards[code]={name:c.name,attack:c.attack,defense:c.defense,type:c.type,level:c.level,attribute:c.attribute,text:c.text}
   }
 }
 return data
}
export function insightSummary(data){
 const report=insightReport(data)
 const pick=report.first
 return {ranked:report.ranked,skipped:report.skipped.length,
   first:pick?{opening:pick.row.opening.map(name),field:pick.row.field.map(name),total:pick.row.total,value:pick.value,
     reason:insightReason(data,report,pick)}:null}
}
