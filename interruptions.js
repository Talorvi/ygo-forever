import {OcgMessageType as M,OcgResponseType as R} from 'ocgcore-wasm'
import {run} from './engine.js'
import {choices,searchChoices,equal} from './decisions.js'
import {identify,matches} from './match.js'
import {meets,prioritize} from './profiles.js'
import {name} from './cards.js'
import assert from './checks.js'
import {stepTracker} from './step-notes.js'

export const traps=[14558127,10045474,97268402,94145021,27204311,73642296,24508238,42141493]
const vanilla=[4148264,14575467,18108166,24639891,43096270,47226949,47894537,69247929,74852097,81823360,84754430,91152256,5053103]
export const opponent=(...ids)=>[...vanilla.flatMap(c=>[c,c,c]).slice(0,40-ids.length),...ids]
const skip=s=>['Pas','Przeciwnik pasuje'].includes(s.label)
const visible=s=>!skip(s)&&! /^(Strefa |Pozycja )/.test(s.label)
const pass={type:R.SELECT_CHAIN,index:null}
export function tracker(trap,second){
  const events={phase:0,chain:[],last:'Początek tury',source:null,activated:false,finished:false,draws:0}
  const settings={opponentDeck:second?opponent(trap,second):opponent(trap),onMessages(messages){
    for(const m of messages){
      if(m.type===M.NEW_PHASE)events.phase=m.phase
      if(m.type===M.CHAINING){
        events.chain.push(m.code)
        if(m.controller===1&&m.code===trap)events.activated=true
      }
      if(m.type===M.CHAIN_END){
        if(events.chain.length){
          events.last='Po łańcuchu · '+name(events.chain[0])
          events.source={kind:'after',id:events.chain[0]}
        }
        events.chain=[]
        if(events.activated)events.finished=true
      }
      if(m.type===M.SUMMONING||m.type===M.SPSUMMONING){
        events.last='Po przywołaniu · '+name(m.code)
        events.source={kind:'summon',id:m.code}
      }
      if(m.type===M.DRAW&&m.player===1&&events.activated)events.draws+=m.drawn.length
    }
  }}
  return {events,settings}
}
export function describe(e){
 if(e.chain.length)return 'Łańcuch '+e.chain.length+' · '+name(e.chain.at(-1))
 if(e.phase===1)return 'Draw Phase'
 if(e.phase===2)return 'Standby Phase'
 return e.last
}
// The same moment as describe(), as a card ID that reports can group by.
export function origin(e){
 if(e.chain.length)return {kind:'chain',id:e.chain.at(-1)}
 if(e.phase===1||e.phase===2||!e.source)return {kind:'phase',id:0}
 return e.source
}
export function prepare(deck,row){
 const {opening,line,profile}=row
 const route=identify(deck,opening,line).steps.filter(s=>!skip(s))
 return {deck,opening,line,profile,route}
}
export function windows(context,trap,second){
 const {deck,opening,line,route}=context
 const {events,settings}=tracker(trap,second)
 if(context.seed)settings.seed=context.seed
 const spots=[],path=[]
 let pos=0,done=false
 run(deck,opening,(m,snapshot)=>{
   if(pos===route.length&&m.type===M.SELECT_IDLECMD){
     assert.deepEqual(snapshot(),line.board)
     done=true
     return
   }
   if(m.player===1){
     assert.equal(m.type,M.SELECT_CHAIN)
     assert.ok(!m.forced)
     const index=m.selects.findIndex(c=>c.code===trap)
     if(index>=0)spots.push({at:path.length,pos,index,when:describe(events),step:origin(events),number:spots.length+1,chain:events.chain.slice()})
     path.push(pass)
     return pass
   }
   const opts=choices(m,deck)
   const next=opts.find(c=>matches(m,c,route[pos]))
   if(next){pos++;path.push(next.response);return next.response}
   if(m.type===M.SELECT_CHAIN&&!m.forced){path.push(pass);return pass}
   throw Error('Kontrola: '+M[m.type]+' / '+route[pos]?.label)
 },settings)
 assert.ok(done,'Nie odtworzono sekwencji kontrolnej')
 return {spots,path}
}
export function enemy(m,t){
 if(m.type===M.SELECT_CHAIN&&!m.forced)return pass
 if(m.type===M.SELECT_CARD&&m.min===1&&m.max===1){
   t.targets=m.selects.map(c=>({id:c.code,zone:c.location,slot:c.sequence}))
   assert.ok(t.targets[t.targetIndex])
   return {type:R.SELECT_CARD,indicies:[t.targetIndex]}
 }
 if(m.type===M.SELECT_PLACE||m.type===M.SELECT_POSITION){
   const response=choices({...m,player:0})[0].response
   if(response.places)for(const loc of response.places)loc.player=1-loc.player
   return response
 }
 throw Error('Decyzja przeciwnika '+M[m.type])
}
function simulate(context,trap,path,spot,targetIndex,forced,branches,check){
 const {deck,opening,profile,route}=context
 const {events,settings}=tracker(trap)
 if(context.seed)settings.seed=context.seed
 const steps=stepTracker(),watch=settings.onMessages
 settings.onMessages=ms=>{watch(ms);steps.feed(ms)}
 let pos=spot.pos,dev=false,played=false
 const t={targetIndex,targets:[],trace:[],moves:[],notes:[],hit:false,draws:0}
 run(deck,opening,(m,snapshot)=>{
   const i=t.trace.length
   if(i>=200)throw Error('Limit 200 decyzji')
   function send(response){
     if(check)assert.deepEqual(response,check[i])
     t.trace.push(response)
     return response
   }
   if(i<spot.at)return send(path[i])
   if(i===spot.at){
     assert.ok(m.player===1&&m.type===M.SELECT_CHAIN&&m.selects[spot.index].code===trap)
     t.before=snapshot()
     played=true
     return send({type:R.SELECT_CHAIN,index:spot.index})
   }
   if(m.player===1)return send(enemy(m,t))
   if(m.type===M.SELECT_IDLECMD&&events.finished){
     const b=snapshot()
     if(!t.first)t.first=b
     t.board=b
     if(meets(profile,b)){
       t.hit=true
       t.direct=!dev&&pos===route.length
       return
     }
   }
   const opts=choices(m,deck)
   if(!opts.length){
     if(m.type!==M.SELECT_IDLECMD)throw Error('Nieobsługiwana decyzja '+M[m.type])
     return
   }
   const expected=!dev&&opts.find(c=>matches(m,c,route[pos]))
   const neutral=m.type===M.SELECT_CHAIN&&!m.forced&&opts.find(skip)
   const ranked=prioritize(profile,m,searchChoices(opts).slice(),snapshot)
   let pick=expected||neutral||ranked[0]
   if(!pick)return
   if(i<forced.length){
     pick=opts.find(c=>equal(c.response,forced[i]))
     assert.ok(pick,'Rozbieżność prefiksu')
   }else if(branches){
     const used=new Set([pick.label])
     for(const other of ranked){
       if(used.has(other.label))continue
       used.add(other.label)
       if(branches.length<32)branches.push([...t.trace,other.response])
     }
   }
   if(pick===expected)pos++
   else if(pick!==neutral)dev=true
   const note=steps.decide(m,pick)
   if(visible(pick)){t.moves.push(pick.label);t.notes.push(note)}
   return send(pick.response)
 },settings)
 assert.ok(played&&events.activated&&events.finished,'Brak rozpatrzenia łańcucha')
 t.draws=events.draws
 return t
}
export function testWindow(ctx,trap,path,spot,budget=5){
 const tests=[]
 let count=1
 for(let targetIndex=0;targetIndex<count;targetIndex++){
   const queue=[[]]
   let best,runs=0
   while(queue.length&&runs<budget){
     const forced=queue.shift()
     const result=simulate(ctx,trap,path,spot,targetIndex,forced,queue)
     runs++
     if(!best||result.hit)best=result
     if(result.hit)break
   }
   count=best.targets.length||1
   const {trace,targets,hit,direct,board,draws,first,before,moves,notes}=best
   const again=simulate(ctx,trap,path,spot,targetIndex,trace,null,trace)
   assert.deepEqual(again,best)
   tests.push({...spot,target:targets[targetIndex],runs,board,draws,first,before,moves,notes,
     outcome:hit?(direct?'direct':'adapted'):'miss'})
 }
 return tests
}
export function inspect(ctx,trap,budget){
 const {spots,path}=windows(ctx,trap)
 return {trap,windows:spots.length,tests:spots.flatMap(spot=>testWindow(ctx,trap,path,spot,budget))}
}
