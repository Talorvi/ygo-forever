import {etaLabels,etaElapsed} from './studio-eta.js'

const kinds={insight:'Ranking linii',scan:'Otwarcia',opt:'Optymalizacja'}
export function consoleBar(fraction,width=24){
 if(fraction==null)return '['+'·'.repeat(width)+']'
 const full=Math.max(0,Math.min(width,Math.floor(fraction*width)))
 return '['+'█'.repeat(full)+'░'.repeat(width-full)+']'
}
// Jedna linia o zadaniu z listy kolejki, np.
// Toon · Ranking linii [██████░░░░] 25% · ukończono 6 z 25 · czas 1 min 05 s · zostało ok. 3 min · wątki 4
export function consoleLine(job,width=24){
 const p=job.progress
 return job.title+' · '+(kinds[job.kind]||job.kind)+' '+consoleBar(p.fraction,width)+' '+etaLabels(p).text+
   (job.active?' · wątki '+job.active:'')
}
// Pasek bieżącego zadania. W terminalu odświeża jedną linię, przy wyjściu do
// pliku dopisuje linię co `every` ms oraz przy starcie i końcu zadania.
export function reporter(queue,out=process.stdout,{every=30000,beat=1000,now=Date.now}={}){
 let id=null,last=0,drawn=false
 const tty=!!out.isTTY
 const line=text=>{
   if(!tty)return out.write(text+'\n')
   const max=Math.max(20,(out.columns||80)-1)
   out.write('\r\x1b[2K'+(text.length>max?text.slice(0,max-1)+'…':text))
   drawn=true
 }
 const flush=()=>{if(drawn){out.write('\n');drawn=false}}
 function closing(){
   const job=id&&queue.list().find(j=>j.id===id)
   id=null
   if(!job)return
   const state={done:'GOTOWE',paused:'PAUZA',failed:'BŁĄD',queued:'OCZEKUJE'}[job.state]||job.state
   line(job.title+' · '+(kinds[job.kind]||job.kind)+' · '+state+' · '+job.count+' / '+job.total+
     (job.progress.elapsed?' · czas '+etaElapsed(job.progress.elapsed):'')+(job.error?' · '+job.error:''))
   flush()
 }
 function step(){
   let job
   try{job=queue.current()}catch{return}
   if(id&&job?.id!==id)closing()
   if(!job)return
   const fresh=id!==job.id
   id=job.id
   if(!tty&&!fresh&&now()-last<every)return
   last=now()
   line(consoleLine(job))
 }
 const timer=setInterval(step,beat)
 timer.unref()
 return {step,stop(){
   clearInterval(timer)
   // Przy zamykaniu procesu baza jest już nieczynna: kończymy tylko linię.
   flush()
 }}
}
