import {OcgMessageType as M,OcgResponseType as R} from 'ocgcore-wasm'
import {run} from './engine.js'
import {choices,equal,endFeed} from './decisions.js'
import {RAIGEKI,DUSTER} from './probe-field.js'
import {opponent} from './interruptions.js'
import {reconstruct} from './studio-probe.js'
import {fieldKeys} from './studio-analysis.js'
import {retained} from './pressure.js'

// One uninterrupted opponent turn. A response is chosen by its local prompt
// index; after paying its cost all further availability comes from OCGCore.
function sequence(deck,opening,raw,order,plan){
 let cursor=0,ended=false,active=false,current=null,final
 const events=[],trace=[]
 // Linia do końca tury (raw.end): kroki obejmują już End Phase, tura rywala zaczyna się od pola po End Phase.
 const feed=raw.end!=null?endFeed(deck,raw):null
 run(deck,opening,(m,snapshot)=>{
   if(trace.length>=320)throw Error('Limit 320 decyzji')
   function send(r){trace.push(r);return r}
   if(feed&&!ended){
     const r=feed(m)
     if(r)return send(r)
     ended=true
   }
   if(!feed&&cursor<raw.steps.length){
     const step=raw.steps[cursor++]
     if(!choices(m,deck,step).some(c=>equal(c,step)))throw Error('Rozbieżność drogi do pola')
     return send(step.response)
   }
   if(!ended){
     if(m.type!==M.SELECT_IDLECMD||m.player!==0||!m.to_ep||!equal(snapshot(),raw.board))throw Error('Nie można zakończyć tury')
     ended=true
     return send({type:R.SELECT_IDLECMD,action:7,index:null})
   }
   if(m.type===M.SELECT_IDLECMD&&m.player===1){
     if(current){
       if(!current.activated||!current.resolved||current.reply&&!current.confirmed)throw Error('Niepotwierdzony łańcuch')
       current.after=snapshot()
       current=null
     }
     while(events.length<order.length){
       const spell=order[events.length],index=m.activates.findIndex(c=>c.code===spell)
       if(index<0){events.push({spell,unavailable:true,offered:[]});continue}
       current={spell,offered:[],before:snapshot(),reply:0,negated:false,disabled:false,moves:[]}
       events.push(current)
       return send({type:R.SELECT_IDLECMD,action:5,index})
     }
     final=snapshot()
     return
   }
   if(m.type===M.SELECT_CHAIN){
     if(active&&m.player===0&&!current.offered.length&&!current.reply){
       if(m.forced)throw Error('Wymuszona reakcja')
       current.offered=m.selects.map(c=>c.code)
       const index=plan[events.length-1]
       if(index!=null){
         current.reply=current.offered[index]
         if(!current.reply)throw Error('Brak reakcji z planu')
         return send({type:R.SELECT_CHAIN,index})
       }
     }
     return send({type:R.SELECT_CHAIN,index:m.forced?0:null})
   }
   if(m.type===M.SELECT_YESNO||m.type===M.SELECT_EFFECTYN)return send({type:R[M[m.type]],yes:false})
   if(m.type===M.SELECT_PLACE||m.type===M.SELECT_POSITION){
     const r=choices({...m,player:0},deck)[0].response
     if(m.player===1&&r.places)for(const loc of r.places)loc.player=1-loc.player
     return send(r)
   }
   if(m.player===0){
     const opts=choices(m,deck)
     if(opts.length){
       const choice=opts[0]
       if(current)current.moves.push(choice.label)
       return send(choice.response)
     }
   }
   throw Error('Nieobsługiwana decyzja '+M[m.type])
 },{
   opponentDeck:opponent(...order),
   onMessages(messages,snapshot){
     feed?.messages(messages,snapshot)
     if(!current)return
     for(const m of messages){
       if(m.type===M.CHAINING&&m.controller===1&&m.code===current.spell&&m.chain_size===1){
         active=true;current.activated=true
       }
       if(!active)continue
       if(m.type===M.CHAINING&&m.controller===0&&m.code===current.reply)current.confirmed=true
       if(m.type===M.CHAIN_NEGATED&&m.chain_size===1)current.negated=true
       if(m.type===M.CHAIN_DISABLED&&m.chain_size===1)current.disabled=true
       if(m.type===M.CHAIN_END){current.resolved=true;active=false}
     }
   }
 })
 if(!final||events.length!==2)throw Error('Nieukończona tura przeciwnika')
 return {events,final,trace}
}
function verify(deck,opening,raw,order,plan){
 const out=sequence(deck,opening,raw,order,plan)
 if(!equal(out,sequence(deck,opening,raw,order,plan)))throw Error('Niezgodne odtworzenie')
 return out
}
function grade(attempt,pass){
 if(attempt.unavailable)return {...attempt,protected:false}
 const keys=fieldKeys(attempt.before).filter(k=>k.startsWith(attempt.spell===RAIGEKI?'m':'s'))
 if(pass.unavailable||!equal(pass.before,attempt.before))throw Error('Inne pole kontrolne')
 const saved=retained(keys,attempt.after)-retained(keys,pass.after)
 const effect=attempt.reply&&(!pass.negated&&!pass.disabled&&(attempt.negated||attempt.disabled)||saved>0)
 return {...attempt,saved,protected:!!effect}
}
function compare(x,y){
 return y.independent-x.independent||y.stopped-x.stopped||y.kept-x.kept||
   y.final.hand.length-x.final.hand.length||x.spent-y.spent
}
function orderTest(deck,opening,raw,order,tick){
 const issues=new Set(),paths=[]
 const goal=fieldKeys(raw.board)
 let count=0
 const test=plan=>{
   count++
   try{return verify(deck,opening,raw,order,plan)}finally{tick?.()}
 }
 try{
   const base=test([])
   const options=event=>{
     if(event.offered.length>5)issues.add('Limit pięciu reakcji na zaklęcie')
     return [null,...event.offered.slice(0,5).map((_,i)=>i)]
   }
   for(const a of options(base.events[0])){
     try{
       const control=a===null?base:test([a])
       for(const b of options(control.events[1])){
         try{
           const full=b===null?control:test([a,b])
           if(!equal(control.events[0],full.events[0]))throw Error('Niezgodny pierwszy łańcuch')
           const events=[grade(full.events[0],base.events[0]),grade(full.events[1],control.events[1])]
           const protectedBy=events.filter(e=>e.protected).map(e=>e.reply)
           paths.push({events,final:full.final,kept:retained(goal,full.final),goal:goal.length,
             spent:events.filter(e=>e.reply).length,independent:new Set(protectedBy).size,stopped:protectedBy.length})
         }catch(e){issues.add(e.message)}
       }
     }catch(e){issues.add(e.message)}
   }
 }catch(e){issues.add(e.message)}
 const control=paths[0]
 const best=paths.slice().sort(compare)[0]
 const preserved=paths.slice().sort((x,y)=>y.kept-x.kept||compare(x,y))[0]
 return {order,issues:[...issues],count,control,best,preserved,verified:paths.length}
}
// Liczba prób zależy od reakcji, które zaoferuje silnik, więc `progress`
// dostaje tylko licznik ukończonych prób bez sumy.
export function fieldTrial(deck,line,progress){
 progress?.({stage:'field',done:0,total:null})
 const raw=reconstruct(deck,line)
 if(!fieldKeys(raw.board).length)throw Error('Wybierz niepuste pole')
 let done=0
 const tick=progress&&(()=>progress({stage:'field',done:++done,total:null}))
 return [[RAIGEKI,DUSTER],[DUSTER,RAIGEKI]].map(order=>orderTest(deck,line.opening,raw,order,tick))
}
