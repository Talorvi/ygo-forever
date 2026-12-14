import {test} from 'node:test'
import assert from 'node:assert/strict'
import {etaCreate,etaStep,etaView,etaSave,etaText,etaSpan,etaElapsed,etaRate,etaLabels,etaOpenings} from './studio-eta.js'

// Symulacja puli wątków na wirtualnym zegarze. `cost(kind,index)` podaje czas
// jednostki w ms. Zwraca migawki {t,eta,done} po każdym takcie co sekundę.
function simulate({units,threads,cost,until=Infinity,state,start=0}){
 const total=units.reduce((n,u)=>n+u.count,0)
 let s=state||etaStep(etaCreate({total,threads,units}),{type:'start',now:start})
 const queue=units.flatMap(u=>Array.from({length:u.count},()=>u.kind))
 const busy=[]
 let t=start,index=s.done
 const shots=[]
 const fill=()=>{
   while(busy.length<threads&&queue.length){
     const kind=queue.shift(),key=index++
     s=etaStep(s,{type:'assign',now:t,key,kind})
     busy.push({key,end:t+cost(kind,key)})
   }
 }
 fill()
 while(busy.length&&t<until){
   const tick=t+1000
   // Zwolniony wątek od razu bierze następną jednostkę, nie czeka na takt.
   for(;;){
     const unit=busy.filter(b=>b.end<=tick).sort((a,b)=>a.end-b.end)[0]
     if(!unit)break
     busy.splice(busy.indexOf(unit),1)
     t=unit.end
     s=etaStep(s,{type:'done',now:t,key:unit.key})
     fill()
   }
   t=tick
   s=etaStep(s,{type:'tick',now:t})
   shots.push({t,...etaView(s)})
 }
 return {state:s,shots,end:t,rest:queue}
}
const within=(shot,end,share)=>Math.abs(shot.t+shot.eta-end)<=share*(end-shot.t)+2000

test('Brak danych: zamiast liczby jest „szacowanie…”',()=>{
 let s=etaStep(etaCreate({total:40,threads:4}),{type:'start',now:0})
 assert.equal(etaView(s).phase,'estimating')
 assert.equal(etaView(s).eta,null)
 assert.equal(etaLabels(etaView(s)).left,'szacowanie…')
 for(let i=0;i<8;i++)s=etaStep(s,{type:'assign',now:0,key:i})
 // Siedem ukończonych jednostek przy czterech wątkach to wciąż za mało: potrzeba dwóch tur.
 for(let i=0;i<7;i++)s=etaStep(s,{type:'done',now:1000+i,key:i})
 assert.equal(etaView(s).eta,null)
 assert.equal(etaView(s).percent,17)
 s=etaStep(s,{type:'done',now:2000,key:7})
 assert.equal(etaView(s).phase,'running')
 assert.ok(etaView(s).eta>0)
 assert.match(etaLabels(etaView(s)).text,/^20% · ukończono 8 z 40 · czas 2 s · zostało /)
})
test('Krótkie zadanie dostaje szacunek po pierwszej jednostce',()=>{
 let s=etaStep(etaCreate({total:2,gap:1e9}),{type:'start',now:0})
 s=etaStep(s,{type:'assign',now:0,key:'a'})
 s=etaStep(s,{type:'done',now:60000,key:'a'})
 assert.equal(etaView(s).eta,60000)
})
test('Nierówne jednostki: solo są szybkie, pary wolne, a ETA nie liczy się ze średniej od startu',()=>{
 const units=[{kind:'solo',count:40,weight:1},{kind:'pair',count:160,weight:1.5}]
 const cost=(kind,i)=>kind==='solo'?1000+i%3*200:9000+i%7*1500
 const {shots,end}=simulate({units,threads:4,cost})
 const at=share=>shots.find(s=>s.done>=share*200)
 // Po pierwszych parach szacunek ma trafiać w rzeczywisty koniec z dokładnością do 20%.
 for(const share of [.3,.5,.7,.9])assert.ok(within(at(share),end,.2),'ETA przy '+share)
 // Naiwny szacunek z samej średniej tuż po etapie solo myliłby się kilkukrotnie.
 const early=shots.find(s=>s.done>=44)
 const naive=early.t/early.done*(200-early.done)
 assert.ok(naive<.4*(end-early.t))
 assert.ok(within(early,end,.35))
 const last=shots.at(-1)
 assert.deepEqual([last.phase,last.percent,last.eta,last.left],['done',100,0,0])
})
test('Rodzaj bez własnych pomiarów korzysta z wagi',()=>{
 let s=etaStep(etaCreate({total:8,threads:1,units:[{kind:'hand',count:4,weight:1},{kind:'check',count:4,weight:4}]}),{type:'start',now:0})
 for(let i=0;i<4;i++){
   s=etaStep(s,{type:'assign',now:i*1000,key:i,kind:'hand'})
   s=etaStep(s,{type:'done',now:i*1000+1000,key:i})
 }
 assert.equal(etaView(s).eta,16000)
})
test('Pokazywany czas odlicza płynnie i nie skacze po każdej jednostce',()=>{
 const units=[{kind:'',count:300}]
 const {shots}=simulate({units,threads:3,cost:(k,i)=>[2000,9000,4000,15000,1000][i%5]})
 const known=shots.filter(s=>s.phase==='running')
 let jumps=0
 for(let i=1;i<known.length;i++)if(Math.abs(known[i].eta-known[i-1].eta)>5000)jumps++
 assert.ok(known.length>500)
 assert.ok(jumps<=2,'skoki: '+jumps)
 // Zaokrąglony napis zmienia się rzadko: dużo mniej zmian niż odświeżeń.
 const texts=known.map(s=>etaText(s.eta))
 assert.ok(texts.filter((x,i)=>i&&x!==texts[i-1]).length<40)
})
test('Pauza zatrzymuje zegar, a wznowienie nie zawyża czasu ani tempa',()=>{
 const units=[{kind:'',count:100}],cost=()=>4000
 const first=simulate({units,threads:2,cost,until:60000})
 const before=etaView(first.state)
 const paused=etaStep(first.state,{type:'stop',now:first.end})
 assert.equal(etaView(paused).phase,'idle')
 assert.equal(etaView(paused).elapsed,before.elapsed)
 assert.equal(Object.keys(paused.open).length,0)
 assert.equal(etaView(paused).left,100-before.done)
 assert.match(etaLabels({...etaView(paused),state:'paused'}).left,/^wstrzymane · po wznowieniu ok\. \d+ min$/)
 // Trzy godziny przerwy: takty bez pracy niczego nie doliczają.
 const idle=etaStep(paused,{type:'tick',now:first.end+3*3600e3})
 assert.equal(etaView(idle).elapsed,before.elapsed)
 const resumed=etaStep(idle,{type:'start',now:first.end+3*3600e3})
 const rest=[{kind:'',count:etaView(resumed).left}]
 const second=simulate({units:rest,threads:2,cost,state:resumed,start:first.end+3*3600e3})
 const done=etaView(second.state)
 assert.equal(done.phase,'done')
 // 100 jednostek po 4 s na 2 wątkach to 200 s pracy. Przerwana para jednostek liczona jest od nowa.
 assert.ok(done.elapsed>=200000&&done.elapsed<=206000,String(done.elapsed))
 const mid=second.shots[20]
 assert.ok(within(mid,second.end,.1))
})
test('Restart procesu: zapisany czas pracy, ukończone jednostki i tempo dają szacunek od razu',()=>{
 const cost=(kind,i)=>kind==='solo'?1500:8000+i%4*1000
 const all=etaOpenings(20,120)
 const first=simulate({units:all,threads:4,cost,until:90000})
 const saved=JSON.parse(JSON.stringify(etaSave(etaStep(first.state,{type:'stop',now:first.end}))))
 const done=first.state.done
 assert.ok(done>20&&done<120)
 const units=[{kind:'solo',count:0,weight:1},{kind:'pair',count:120-done,weight:1.5}]
 let s=etaCreate({total:120,done,active:saved.active,stats:saved.stats,threads:4,units})
 assert.equal(etaView(s).elapsed,saved.active)
 assert.equal(etaView(s).done,done)
 // Nowy proces ma inny zegar: liczy się tylko różnica od startu.
 s=etaStep(s,{type:'start',now:5})
 assert.equal(etaView(s).phase,'running')
 const second=simulate({units,threads:4,cost,state:s,start:5})
 const truth=second.end-5
 assert.ok(Math.abs(etaView(s).eta-truth)<=.2*truth,etaView(s).eta+' / '+truth)
 assert.equal(etaView(second.state).done,120)
 assert.ok(etaView(second.state).elapsed>saved.active)
})
test('Uszkodzony albo pusty zapis tempa nie psuje stanu',()=>{
 for(const stats of [null,{},{all:{ema:'x',n:2}},{kinds:{solo:null},all:{ema:-1,n:1}}]){
   const v=etaView(etaCreate({total:10,done:4,active:5000,stats}))
   assert.deepEqual([v.done,v.eta,v.elapsed,v.phase],[4,null,5000,'idle'])
 }
})
test('Uśpienie komputera nie zawyża czasu pracy ani czasu jednostki',()=>{
 let s=etaStep(etaCreate({total:10,threads:1}),{type:'start',now:0})
 for(let i=0;i<4;i++){
   s=etaStep(s,{type:'assign',now:i*2000,key:i})
   for(const now of [i*2000+1000,i*2000+2000])s=etaStep(s,{type:'tick',now})
   s=etaStep(s,{type:'done',now:i*2000+2000,key:i})
 }
 s=etaStep(s,{type:'assign',now:8000,key:4})
 s=etaStep(s,{type:'tick',now:9000})
 // Osiem godzin bez taktów, potem jednostka kończy się sekundę po wybudzeniu.
 const wake=9000+8*3600e3
 s=etaStep(s,{type:'tick',now:wake})
 s=etaStep(s,{type:'done',now:wake+1000,key:4})
 const v=etaView(s)
 assert.equal(v.elapsed,10000)
 assert.deepEqual(s.kinds[''],{ema:2000,mean:2000,n:5})
 assert.equal(v.rate,30)
 // Pokazywana wartość dochodzi do 10 s stopniowo od ostatniego taktu.
 assert.ok(Math.abs(v.eta-10000)<100,String(v.eta))
})
test('Zadanie ukończone i puste',()=>{
 let s=etaStep(etaCreate({total:1}),{type:'start',now:0})
 s=etaStep(s,{type:'assign',now:0,key:0})
 s=etaStep(s,{type:'done',now:3000,key:0})
 const v=etaView(s)
 assert.deepEqual([v.phase,v.percent,v.eta,v.fraction],['done',100,0,1])
 assert.equal(etaLabels(v).text,'100% · ukończono 1 z 1 · czas 3 s · gotowe')
 assert.equal(etaView(etaCreate({total:0})).phase,'done')
 // 99,6% to wciąż nie 100%.
 assert.equal(etaView(etaCreate({total:1000,done:996})).percent,99)
})
test('Górny limit kroków i nieznana liczba kroków',()=>{
 let s=etaStep(etaCreate({total:12,early:true,gap:1e9}),{type:'start',now:0})
 for(let i=0;i<4;i++){
   s=etaStep(s,{type:'assign',now:i*30000,key:'next'})
   s=etaStep(s,{type:'done',now:i*30000+30000,key:'next'})
 }
 // Okno zakończone przed limitem: pominięte kroki nie są pomiarami tempa.
 s=etaStep(s,{type:'skip',count:2})
 const v=etaView(s)
 assert.equal(v.done,6)
 assert.equal(s.all.n,4)
 assert.equal(etaLabels(v).text,'50% · ukończono 6 z najwyżej 12 · czas 2 min 00 s · zostało najwyżej ok. 3 min · może skończyć się wcześniej · tempo 2/min')
 let open=etaStep(etaCreate({total:null}),{type:'start',now:0})
 open=etaStep(open,{type:'done',now:1000,key:'x'})
 const u=etaView(open)
 assert.deepEqual([u.fraction,u.percent,u.done],[null,null,1])
 assert.equal(etaLabels(u).text,'ukończono 1 · czas 1 s · liczba kroków nieznana')
 // Zmiana planu w trakcie: nowa suma kroków.
 s=etaStep(s,{type:'plan',total:8})
 assert.equal(etaView(s).left,2)
})
test('Napisy dla kolejki: oczekiwanie, start, błąd',()=>{
 const v=etaView(etaCreate({total:10}))
 assert.equal(etaLabels({...v,state:'queued',startsIn:null}).left,'czeka w kolejce')
 assert.equal(etaLabels({...v,state:'queued',startsIn:0}).left,'start za mniej niż minuta')
 assert.equal(etaLabels({...v,state:'queued',startsIn:25*60000}).left,'start za ok. 25 min')
 assert.equal(etaLabels({...v,state:'failed'}).left,'zatrzymane przez błąd')
 assert.equal(etaLabels({...v,state:'paused'}).left,'wstrzymane')
})
test('Czas zaokrąglany po ludzku',()=>{
 const m=60000
 assert.deepEqual([0,44000,50000,3*m,9.4*m,12*m,58*m,80*m,119*m,3.6*60*m,14.4*60*m,47*60*m,49*60*m,120*60*m].map(etaText),
   ['mniej niż minuta','mniej niż minuta','ok. 1 min','ok. 3 min','ok. 9 min','ok. 10 min','ok. 1 godz.','ok. 1 godz. 20 min','ok. 2 godz.',
    'ok. 3 godz. 40 min','ok. 14 godz.','ok. 47 godz.','ok. 2 dni','ok. 5 dni'])
 assert.equal(etaText(null),'szacowanie…')
 assert.equal(etaSpan(24*60*m*1),'24 godz.')
 assert.deepEqual([0,59999,61000,3599000,3600000,90061000].map(etaElapsed),['0 s','59 s','1 min 01 s','59 min 59 s','1 godz. 0 min','25 godz. 1 min'])
 assert.deepEqual([0,120,14.4,2.56,.5,.02].map(etaRate),['','120/min','14/min','2,6/min','30/godz.','1,2/godz.'])
})
test('Reduktor nie zmienia stanu wejściowego',()=>{
 let s=etaStep(etaCreate({total:5,threads:2,units:[{kind:'a',count:3},{kind:'b',count:2,weight:2}]}),{type:'start',now:0})
 s=etaStep(s,{type:'assign',now:0,key:1,kind:'a'})
 const frozen=structuredClone(s)
 for(const e of [{type:'tick',now:500},{type:'done',now:900,key:1},{type:'assign',now:900,key:2,kind:'b'},{type:'skip',count:1,kind:'a'},
   {type:'stop',now:1000},{type:'start',now:2000,threads:3},{type:'plan',total:9}])etaStep(s,e)
 assert.deepEqual(s,frozen)
 assert.throws(()=>etaStep(s,{type:'inne'}))
})
