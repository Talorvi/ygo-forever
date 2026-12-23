// Postęp i szacowany czas do końca jako czysty reduktor. Moduł nie zna DOM
// ani zegara: każdą chwilę (ms, zegar monotoniczny) podaje wywołujący.
// Ten sam plik działa w kolejce Node i jest wklejany do studio.html.

// Stan początkowy. `units` opisuje jeszcze nieprzydzielone jednostki według
// rodzaju: [{kind,count,weight}]. `stats` to wynik etaSave z poprzedniej sesji.
export function etaCreate({total=null,done=0,active=0,threads=1,units=null,stats=null,early=false,gap=10000}={}){
 const todo={}
 for(const u of units||[{kind:'',count:total==null?0:Math.max(0,total-done)}])
   todo[u.kind||'']={count:Math.max(0,u.count),weight:u.weight>0?u.weight:1}
 const read=x=>x?.n>0&&x.ema>=0?{ema:+x.ema,mean:x.mean>=0?+x.mean:+x.ema,n:+x.n}:null
 const kinds={}
 for(const [k,x] of Object.entries(stats?.kinds||{}))if(read(x))kinds[k]=read(x)
 const all=read(stats?.all)||{ema:0,mean:0,n:0}
 return {total,done,active:Math.max(0,active||0),threads:Math.max(1,threads),early,gap,running:false,last:null,open:{},todo,kinds,all,shown:null}
}
function etaWindow(s){return Math.min(64,Math.max(32,4*s.threads))}
// Tempo to ćwierć wygładzonej średniej z ostatnich jednostek i trzy czwarte
// średniej ze wszystkich jednostek tego rodzaju. Otwarcia idą blokami o różnym
// czasie (pary z tą samą pierwszą kartą), więc sama świeża średnia myli się
// co blok: na zmierzonych zadaniach Toon dawała medianę błędu 25%, a ta
// mieszanka 16%. Część świeża zostaje, żeby szacunek reagował na obciążenie
// komputera inną pracą.
function etaPace(x){return .25*x.ema+.75*x.mean}
// Czas pracy rośnie tylko między dwoma bliskimi odczytami zegara. Dłuższa
// przerwa oznacza uśpienie komputera albo zamrożoną kartę i nie jest liczona.
function etaClock(s,now){
 if(!s.running||now==null)return
 const d=now-s.last
 if(d>0&&d<=s.gap)s.active+=d
 s.last=now
}
function etaSample(s,kind,spent,weight){
 const alpha=2/(1+etaWindow(s))
 const add=(x,value)=>{
   x.n++
   x.ema+=Math.max(1/x.n,alpha)*(value-x.ema)
   x.mean+=(value-x.mean)/x.n
 }
 add(s.kinds[kind]??={ema:0,mean:0,n:0},spent)
 add(s.all,spent/weight)
}
// Oczekiwany czas jednego wątku na jednostkę danego rodzaju. Jednostki w toku,
// które już trwają dłużej niż średnia, podnoszą szacunek o swoją nadwyżkę:
// pierwsze ukończone są zwykle tymi najkrótszymi.
function etaUnit(s,kind){
 const k=s.kinds[kind],weight=s.todo[kind]?.weight||1
 const prior=s.all.n?etaPace(s.all)*weight:null
 let base=prior
 if(k?.n>=3||k&&prior===null)base=etaPace(k)
 else if(k)base=(etaPace(k)*k.n+prior*(3-k.n))/3
 if(base===null)return null
 let sum=0
 for(const o of Object.values(s.open)){
   if(o.kind!==kind)continue
   const spent=s.active-o.at
   if(spent>base)sum+=spent-base
 }
 return base+sum/Math.max(1,k?.n||0)
}
// Ile pomiarów trzeba, żeby pokazać liczbę: dwie tury wątków, najwyżej 16
// jednostek i nie więcej niż jedna trzecia zadania.
function etaNeed(s){
 const need=Math.max(4,Math.min(2*s.threads,16))
 return s.total==null?need:Math.min(need,Math.max(1,Math.floor(s.total/3)))
}
function etaLeft(s){
 let n=Object.keys(s.open).length
 for(const t of Object.values(s.todo))n+=t.count
 return n
}
// Pozostały czas zegarowy bez wygładzania albo null, gdy brakuje danych.
function etaRaw(s){
 if(s.all.n<etaNeed(s))return null
 let work=0,longest=0
 for(const [kind,t] of Object.entries(s.todo)){
   if(!t.count)continue
   const e=etaUnit(s,kind)
   if(e===null)return null
   work+=e*t.count
 }
 for(const o of Object.values(s.open)){
   const e=etaUnit(s,o.kind)
   if(e===null)return null
   const rest=Math.max(e-(s.active-o.at),e*.1)
   work+=rest;longest=Math.max(longest,rest)
 }
 const left=etaLeft(s)
 return left?Math.max(work/Math.min(s.threads,left),longest):0
}
// Pokazywana wartość odlicza w dół i dochodzi do nowego szacunku stopniowo:
// tym wolniej, im dalej do końca (od 2 do 20 s). Skacze tylko wtedy, gdy
// szacunek zmienił się ponad dwukrotnie.
function etaSettle(s){
 const raw=etaRaw(s)
 if(raw===null){s.shown=null;return}
 const p=s.shown
 if(!p){s.shown={value:raw,at:s.active};return}
 const dt=s.active-p.at,now=Math.max(0,p.value-dt)
 const jump=!now||raw>2*now||raw<now/2
 s.shown={value:jump?raw:now+(raw-now)*(1-Math.exp(-dt/Math.min(20000,Math.max(2000,raw/10)))),at:s.active}
}
// Zdarzenia: start{now,threads?}, stop{now}, tick{now}, assign{now,key,kind?},
// done{now,key}, skip{count,kind?}, plan{total,units?,early?}.
export function etaStep(state,e){
 const s={...state,open:{...state.open},todo:{},kinds:{},all:{...state.all}}
 for(const [k,t] of Object.entries(state.todo))s.todo[k]={...t}
 for(const [k,x] of Object.entries(state.kinds))s.kinds[k]={...x}
 const kind=e.kind||''
 if(e.type==='start'){
   if(e.threads)s.threads=Math.max(1,e.threads)
   s.running=true;s.last=e.now;s.shown=null
 }else if(e.type==='stop'){
   etaClock(s,e.now)
   // Przerwane jednostki wracają do puli i zostaną policzone od nowa.
   for(const o of Object.values(s.open))if(s.todo[o.kind])s.todo[o.kind].count++
   s.open={};s.running=false;s.last=null;s.shown=null
 }else if(e.type==='tick'){
   etaClock(s,e.now);etaSettle(s)
 }else if(e.type==='assign'){
   etaClock(s,e.now)
   const t=s.todo[kind]??={count:0,weight:1}
   if(t.count>0)t.count--
   s.open[e.key]={kind,at:s.active}
 }else if(e.type==='done'){
   etaClock(s,e.now)
   const o=s.open[e.key]
   if(o){
     delete s.open[e.key]
     etaSample(s,o.kind,s.active-o.at,s.todo[o.kind]?.weight||1)
   }else if(s.todo[kind]?.count>0)s.todo[kind].count--
   s.done++
 }else if(e.type==='skip'){
   const t=s.todo[kind],n=Math.max(0,Math.min(e.count,t?t.count:0))
   if(t)t.count-=n
   s.done+=n
 }else if(e.type==='plan'){
   s.total=e.total
   if(e.early!==undefined)s.early=e.early
   if(e.units){
     s.todo={}
     for(const u of e.units)s.todo[u.kind||'']={count:Math.max(0,u.count),weight:u.weight>0?u.weight:1}
   }else{
     const t=s.todo['']??={count:0,weight:1}
     t.count=Math.max(0,e.total-s.done-Object.keys(s.open).length)
   }
 }else throw Error('Nieznane zdarzenie postępu')
 return s
}
// Odczyt dla interfejsu, API i konsoli.
// phase: done | estimating | running | idle (nie liczy: pauza albo kolejka).
export function etaView(s){
 const left=etaLeft(s)
 const finished=s.total!=null&&s.done>=s.total
 const raw=finished?0:etaRaw(s)
 const eta=finished?0:raw===null?null:s.running&&s.shown?Math.max(0,s.shown.value-(s.active-s.shown.at)):raw
 const fraction=s.total?Math.min(1,s.done/s.total):s.total===0?1:null
 return {done:s.done,total:s.total,left,fraction,
   percent:fraction===null?null:finished?100:Math.min(99,Math.floor(fraction*100)),
   elapsed:Math.round(s.active),eta:eta===null?null:Math.round(eta),
   rate:raw?Math.round(left/raw*6e6)/100:null,
   phase:finished?'done':!s.running?'idle':eta===null?'estimating':'running',
   early:!!s.early,threads:s.threads}
}
// Dane do zapisu między sesjami: czas pracy i wygładzone tempo.
// Otwarcia z jednej karty i pary jako dwa rodzaje jednostek. Para zwykle trwa
// dłużej. Waga działa tylko do pierwszych własnych pomiarów par. Na talii
// Toon para trwała średnio 1,3 raza dłużej przy samym szukaniu linii i 2,2
// raza przy rankingu linii.
export function etaOpenings(solo,total,weight=1.3){
 return [{kind:'solo',count:solo,weight:1},{kind:'pair',count:total-solo,weight}]
}
// Drugi etap skanu (hand-data.js: seekerPlan): jeden szukacz to 0,1–0,5 s niezależnie od budżetu, a otwarcie solo w metodzie
// 0.8 ok. 70 ms na przebieg (1.3: 8 rozgrywek na przebieg po ok. 30 ms). Waga działa tylko do pierwszych pomiarów tego etapu.
export function etaSeekers(count,budget,deep){
 return {kind:'seeker',count,weight:4/(budget*(deep?8:1))}
}
export function etaSave(s){
 return {active:Math.round(s.active),stats:{all:{...s.all},kinds:Object.fromEntries(Object.entries(s.kinds).map(([k,x])=>[k,{...x}]))}}
}
function etaPlural(n,one,few,many){
 const d=n%10,h=n%100
 return n===1?one:d>=2&&d<=4&&(h<12||h>14)?few:many
}
// „3 min”, „1 godz. 20 min”, „2 dni”, „mniej niż minuta”.
export function etaSpan(ms){
 if(ms<45000)return 'mniej niż minuta'
 let min=Math.round(ms/60000)
 if(min<10)return Math.max(1,min)+' min'
 if(min<180)min=Math.round(min/5)*5
 else if(min<600)min=Math.round(min/10)*10
 else min=Math.round(min/60)*60
 if(min<60)return min+' min'
 const hours=Math.floor(min/60)
 if(hours>=48){
   const days=Math.round(hours/24)
   return days+' '+etaPlural(days,'dzień','dni','dni')
 }
 return hours+' godz.'+(min%60?' '+min%60+' min':'')
}
export function etaText(ms){
 if(ms==null)return 'szacowanie…'
 return ms<45000?etaSpan(ms):'ok. '+etaSpan(ms)
}
// Czas, który upłynął: dokładny, bo sam rośnie równo.
export function etaElapsed(ms){
 const s=Math.floor(ms/1000)
 if(s<60)return s+' s'
 if(s<3600)return Math.floor(s/60)+' min '+String(s%60).padStart(2,'0')+' s'
 return Math.floor(s/3600)+' godz. '+Math.floor(s%3600/60)+' min'
}
export function etaRate(perMinute){
 if(!perMinute)return ''
 const n=x=>String(x).replace('.',',')
 if(perMinute>=10)return Math.round(perMinute)+'/min'
 if(perMinute>=1)return n(Math.round(perMinute*10)/10)+'/min'
 const hour=perMinute*60
 return (hour>=10?Math.round(hour):n(Math.round(hour*10)/10))+'/godz.'
}
// Gotowe polskie napisy paska. `view` może mieć dodatkowe pole state kolejki
// (paused, queued, failed) oraz startsIn dla zadań czekających.
export function etaLabels(view){
 const {done,total,percent,elapsed,eta,phase,early,rate}=view
 const state=view.state||(phase==='idle'?'paused':phase)
 const out={percent:percent==null?'':percent+'%',
   count:total==null?(done?'ukończono '+done:''):'ukończono '+done+' z '+(early?'najwyżej ':'')+total,
   elapsed:elapsed>0?'czas '+etaElapsed(elapsed):'',rate:rate&&state==='running'?'tempo '+etaRate(rate):'',left:''}
 if(phase==='done'||state==='done')out.left='gotowe'
 else if(state==='failed')out.left='zatrzymane przez błąd'
 else if(state==='paused')out.left='wstrzymane'+(eta!=null?' · po wznowieniu '+etaText(eta):'')
 else if(state==='queued')out.left=view.startsIn!=null?'start za '+etaText(view.startsIn):'czeka w kolejce'
 else if(total==null)out.left='liczba kroków nieznana'
 else if(eta==null)out.left='szacowanie…'
 else out.left='zostało '+(early&&eta>=45000?'najwyżej ':'')+etaText(eta)+(early?' · może skończyć się wcześniej':'')
 out.text=[out.percent,out.count,out.elapsed,out.left,out.rate].filter(Boolean).join(' · ')
 return out
}
