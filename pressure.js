import {OcgMessageType as M,OcgResponseType as R} from 'ocgcore-wasm'
import {run} from './engine.js'
import {choices,searchChoices,equal} from './decisions.js'
import {name} from './cards.js'
import {matches} from './match.js'
import {traps,tracker,prepare,windows,describe,enemy} from './interruptions.js'
import {fieldKeys} from './studio-analysis.js'
import {prioritize} from './profiles.js'
import {score} from './discovery.js'
import {reconstruct} from './studio-probe.js'

const ignored=c=>['Pas','Przeciwnik pasuje'].includes(c.label)
const visible=c=>!ignored(c)&&! /^(Strefa |Pozycja )/.test(c.label)
export function retained(goal,board){
 const rest=fieldKeys(board)
 let count=0
 for(const key of goal){
   const i=rest.indexOf(key)
   if(i>=0){count++;rest.splice(i,1)}
 }
 return count
}
function better(a,b){
 return !b||a.kept>b.kept||a.kept===b.kept&&(
   a.hit?a.length<b.length:a.score>b.score||a.score===b.score&&a.length<b.length)
}
// Run a policy in a single duel. Prefixes constrain the player's choices.
// The second opponent card can be played only when the engine offers it.
function execute(ctx,order,spot,path,policy,prefix,queue,limit=220){
 const {deck,opening,profile,route}=ctx
 const {events,settings}=tracker(...order)
 const chainEvents=settings.onMessages
 let resolved=0,chain=0,lastOwner=null
 const actual=[],played=[],trace=[],log=[],frames=[],best=[]
 settings.onMessages=messages=>{
   chainEvents(messages)
   for(const m of messages){
     if(m.type===M.CHAINING)lastOwner=m.controller
     if(m.type===M.CHAINING&&m.controller===1&&order.includes(m.code))actual.push(m.code)
     if(m.type===M.CHAIN_END){resolved=actual.length;chain++;lastOwner=null}
   }
 }
 let pos=0,changed=false,secondSeen=0
 run(deck,opening,(m,snapshot,extra,layout)=>{
   const i=trace.length
   const send=response=>{
     if(i<prefix.length&&!equal(prefix[i],response))throw Error('Zmiana odpowiedzi w prefiksie')
     trace.push(response)
     return response
   }
   if(m.type===M.SELECT_IDLECMD&&m.player===0){
     const board=snapshot()
     frames.push({...layout(),...board,offset:log.length})
     if(resolved&&resolved===played.length){
       if(!equal(actual,played.map(p=>p.id)))throw Error('Rozbieżność aktywacji')
       const kept=retained(profile.field,board)
       const item={length:i,kept,goal:profile.field.length,hit:kept===profile.field.length,
         score:score(board),draws:events.draws,changed,played:played.map(p=>({...p})),board,
         log:log.slice(),frames:frames.slice(),trace:trace.slice()}
       if(better(item,best[resolved]))best[resolved]=item
       if(item.hit||i===limit)return
     }
   }
   if(i>=limit)throw Error('Limit decyzji w próbie')
   if(i<spot.at){
     if(m.player===0){
       const choice=choices(m,deck,{response:path[i]}).find(c=>equal(c.response,path[i]))
       if(!choice)throw Error('Nie można potwierdzić ruchu startowego')
       if(visible(choice))log.push(choice.label)
     }
     return send(path[i])
   }
   if(m.player===1){
     if(m.type===M.SELECT_CHAIN&&!m.forced){
       const index=m.selects.findIndex(c=>c.code===order[played.length])
       const secondAllowed=(resolved>0||policy.sameChain)&&
         !(lastOwner===1&&[14558127,73642296].includes(order[1]))
       if(index>=0&&(played.length===0||secondAllowed&&++secondSeen===policy.second)){
         const id=order[played.length]
         if(!played.length){
           if(i!==spot.at||index!==spot.index)throw Error('Brak pierwszej reakcji')
           pos=spot.pos
         }
         const entry={id,when:describe(events),chain,at:log.length}
         played.push(entry)
         log.push('Rywal • '+name(id)+' · '+entry.when)
         return send({type:R.SELECT_CHAIN,index})
       }
       if(i===spot.at)throw Error('Brak wybranego okna')
       return send({type:R.SELECT_CHAIN,index:null})
     }
     const pick={targetIndex:policy.last&&m.selects?.length?m.selects.length-1:0}
     const response=enemy(m,pick)
     if(pick.targets){
       const target=pick.targets[pick.targetIndex]
       played.at(-1).target=target
       log.push('Cel rywala • '+name(target.id)+' ['+target.slot+']')
     }
     return send(response)
   }
   if(!played.length)throw Error('Przesunięte okno')
   const opts=choices(m,deck)
   if(!opts.length){
     if(m.type===M.SELECT_IDLECMD)return
     throw Error('Nieobsługiwana decyzja '+M[m.type])
   }
   const expected=!changed&&opts.find(c=>matches(m,c,route[pos]))
   const neutral=m.type===M.SELECT_CHAIN&&!m.forced&&opts.find(ignored)
   const ranked=prioritize(profile,m,searchChoices(opts).slice(),snapshot)
   let pick=expected||neutral||ranked[0]
   if(i<prefix.length){
     pick=opts.find(c=>equal(c.response,prefix[i]))
     if(!pick)throw Error('Nielegalny prefiks')
   }else if(queue){
     const seen=new Set([pick.label])
     for(const alt of ranked){
       if(queue.length>=64)break
       if(seen.has(alt.label))continue
       seen.add(alt.label)
       queue.push([...trace,alt.response])
     }
   }
   if(pick===expected)pos++
   else if(pick!==neutral)changed=true
   if(visible(pick))log.push(pick.label)
   return send(pick.response)
 },settings)
 return best
}
function explore(ctx,order,spot,path,policy,tick){
 const queue=[[]],best=[],issues=new Set()
 let runs=0
 while(queue.length&&runs<policy.budget){
   const prefix=queue.shift()
   runs++
   try{
     const options=execute(ctx,order,spot,path,policy,prefix,queue)
     for(const n of [1,2])if(options[n]&&better(options[n],best[n]))best[n]=options[n]
     if(best[2]?.hit)break
   }catch(e){issues.add(e.message)}
   tick?.(runs)
 }
 const outcomes=[]
 for(const n of [2,1]){
   const item=best[n]
   if(!item)continue
   // A prefix ending before a later second interruption is not a separate
   // one-card outcome. Only retain it if no complete two-card result exists.
   if(n===1&&outcomes.length)break
   try{
     const repeat=execute(ctx,order,spot,path,policy,item.trace,null,item.length)[n]
     if(!equal(item,repeat))throw Error('Niezgodność podczas ponownego odtworzenia')
     const {trace,...verified}=item
     outcomes.push(verified)
   }catch(e){issues.add(e.message)}
 }
 return {number:spot.number,when:spot.when,runs,issues:[...issues],result:outcomes[0]||null}
}
export function pressure(deck,line,ids,{budget=6,second=1,last=false,sameChain=false,cap=3}={},notify){
 if(!Array.isArray(ids)||ids.length!==2||new Set(ids).size!==2||!ids.every(id=>traps.includes(id)))throw Error('Wybierz dwie różne karty')
 if(![2,6,12,24].includes(budget)||![1,2,3].includes(second)||![1,3,6].includes(cap))throw Error('Błędny zakres prób')
 const original=reconstruct(deck,line)
 const field=fieldKeys(original.board)
 if(!field.length)throw Error('Wybierz niepuste pole')
 const ctx=prepare(deck,{opening:line.opening,line:original,profile:{field}})
 // Najpierw okna obu kolejności: pasek zna wtedy górny limit przebiegów.
 // Okno kończy się wcześniej, gdy pole wróci przed wyczerpaniem budżetu.
 const plans=[ids,ids.slice().reverse()].map(order=>{
   const group={order,rows:[]}
   try{
     const {spots,path}=windows(ctx,...order)
     group.windows=spots.length
     return {group,path,spots:spots.slice(0,cap)}
   }catch(e){
     group.issue=e.message
     return {group,spots:[]}
   }
 })
 const total=plans.reduce((n,g)=>n+g.spots.length*budget,0)
 let base=0
 const report=(done,order,spot,count)=>notify?.({stage:'trial',done,total,early:true,detail:{order,number:spot.number,total:count}})
 for(const {group,path,spots} of plans){
   const {order}=group
   try{
     for(const spot of spots){
       report(base,order,spot,spots.length)
       group.rows.push(explore(ctx,order,spot,path,{budget,second,last,sameChain},runs=>{
         if(runs<budget)report(base+runs,order,spot,spots.length)
       }))
       base+=budget
     }
   }catch(e){group.issue=e.message}
 }
 notify?.({stage:'trial',done:total,total,early:true})
 return {groups:plans.map(g=>g.group),policy:{budget,second,last,sameChain,cap}}
}
