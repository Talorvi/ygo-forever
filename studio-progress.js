// Wspólny pasek postępu z szacowanym czasem. `view` pochodzi z etaView:
// z kolejki przez API albo z progressTrack liczonego w tej karcie.
function progressBar(parent,label){
 const root=el(parent,'div',null,'prog')
 const track=el(root,'div',null,'progtrack')
 track.setAttribute('role','progressbar')
 track.setAttribute('aria-label',label)
 track.setAttribute('aria-valuemin','0')
 const fill=el(track,'span')
 const text=el(root,'div',null,'progtext')
 const parts={percent:el(text,'strong'),count:el(text,'span'),elapsed:el(text,'span'),left:el(text,'span'),rate:el(text,'span')}
 let spoken
 function show(view){
   const t=etaLabels(view),known=view.fraction!=null
   const waiting=!known&&view.phase!=='idle'
   root.className='prog'+(view.phase==='idle'?' idle':'')
   track.classList.toggle('wait',waiting)
   fill.style.width=known?(view.fraction*100).toFixed(1)+'%':''
   if(known){
     track.setAttribute('aria-valuemax',String(view.total))
     track.setAttribute('aria-valuenow',String(view.done))
   }else{
     // Bez wartości czytnik ekranu zapowiada pasek o nieokreślonym postępie.
     track.removeAttribute('aria-valuemax')
     track.removeAttribute('aria-valuenow')
   }
   // Opis dla czytnika bez sekund, żeby nie zmieniał się przy każdym odświeżeniu.
   const say=[t.percent,t.count,t.left].filter(Boolean).join(', ')
   if(say!==spoken)track.setAttribute('aria-valuetext',spoken=say)
   for(const [k,node] of Object.entries(parts)){
     if(node.textContent!==t[k])node.textContent=t[k]
     node.hidden=!t[k]
   }
 }
 return {root,show}
}
// Postęp liczony w przeglądarce. Czas i ETA prowadzi studio-eta.js, tutaj
// są tylko zegar strony i zdarzenia z workerów.
// Pula workerów: assign(key,kind) przy przydziale i done(key) po wyniku.
// Jeden worker liczący kolejno: report(m) dla komunikatów {stage,done,total,early}.
function progressTrack(parent,label,options={}){
 const bar=progressBar(parent,label)
 const now=()=>performance.now()
 let state,stage
 const paint=()=>bar.show(etaView(state))
 function reset(o){
   state=etaStep(etaCreate(o),{type:'start',now:now()})
   paint()
 }
 reset(options)
 const timer=setInterval(()=>{
   if(!bar.root.isConnected)return clearInterval(timer)
   // Karta w tle dostaje zegar rzadko, nawet raz na minutę. Dłuższa cisza to uśpienie.
   state=etaStep({...state,gap:document.hidden?90000:10000},{type:'tick',now:now()})
   paint()
 },1000)
 return {
   assign(key,kind){state=etaStep(state,{type:'assign',now:now(),key,kind})},
   done(key){state=etaStep(state,{type:'done',now:now(),key});paint()},
   report(m){
     const total=m.total??null
     if(m.stage!==stage||(total===null)!==(state.total===null)){
       stage=m.stage
       // Nowy etap ma własne kroki i tempo, ale czas analizy liczy się dalej.
       reset({total,early:m.early,active:state.active})
     }else if(total!==state.total)state=etaStep(state,{type:'plan',total,early:m.early})
     const jump=(m.done||0)-state.done
     if(jump>0){
       state=etaStep(state,{type:'done',now:now(),key:'next'})
       // Reszta skoku to kroki pominięte, np. okno zakończone przed limitem.
       if(jump>1)state=etaStep(state,{type:'skip',count:jump-1})
     }
     if(!state.open.next&&(total===null||state.done<total))state=etaStep(state,{type:'assign',now:now(),key:'next'})
     paint()
   },
   view:()=>etaView(state)
 }
}
