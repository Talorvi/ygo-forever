// Build an online adapter from the same functions used by the training engine.
// The generated module runs only in the host's browser.
import {readFileSync,writeFileSync} from 'node:fs'
const sim=readFileSync('simulator.js','utf8').replaceAll('\r\n','\n')
const t=sim.slice(sim.indexOf('export function createTraining'))
function between(a,b){
 const i=t.indexOf(a),j=t.indexOf(b,i+1)
 if(i<0||j<0)throw Error(a)
 return t.slice(i,j)
}
const adapter=`
export function humanSide(player,flip,fork){
 ${between('const ownerOf=c=>','function unknown(')}
 function unknown(m){
  const response=defaults(m)
  if(!response)throw Error('Nieobsługiwana decyzja '+M[m.type])
  return response
 }
 function feed(batch){
  const messages=flip?mirror(batch):batch
  ${between('track.feed(messages)','    brain.feed(messages)')}
  ${between('for(const m of messages){\n      if(m.type===M.NEW_TURN)','\n  })\n  // Pole widziane')}
 }
 ${between('function look({query,hand})','  function close()')}
 const attackTargets=true
 ${between('function attackPaths(response)','  // Pierwsze pytanie silnika:')}
 let state=null,aim=null
 return {
  feed,
  show(v){last=flip?flipView(v):v;state=null},
  prompt(){
   const m=last.msg
   const target=aim&&attackReply(m,aim)
   if(target)return target
   aim=null
   const ans=ask(m,last.hand)
   if(ans?.status!=='reaction')return ans
   state=ans
  },
  move({i,target,declare,indices}){
   if(indices){
     const step=wrapAsked&&cardSetAnswer({...asked,player:0},indices)
     let copy
     try{
       if(!step)throw Error()
       copy=fork(()=>{})
       if(copy.value?.msg?.type!==asked.type)throw Error()
       copy.next(step.response)
     }catch{throw Object.assign(Error('Wybierz inny zestaw kart.'),{invalidSet:true})}
     finally{copy?.close()}
     mine.decide({...asked,player:0},step)
     return step.response
   }
   if(declare){
     const x=asked.type===M.ANNOUNCE_CARD&&declareStep(asked,declare)
     if(!x)throw Error('Nieprawidłowa deklaracja')
     return x.response
   }
   const o=waiting[i]
   if(!o)throw Error('Nieaktualne zagranie')
   if(target!=null){
    if(!o.paths?.has(target))throw Error('Niedostępny cel')
    aim={target,steps:[...o.paths.get(target)]}
   }
   mine.decide({...asked,player:0},{label:o.raw,response:o.response})
   return o.response
  },
  read(){
   const view=look(last)
   const events=motionPublic(motion.take(),1)
   const info={turn,phase,lp:lp.slice(),winner,turns:100}
   return {view,events,info,state:state||{status:'waiting',chain:chain.map(c=>({...c})),options:[]}}
  }
 }
}
export {openTable,flipView}
`
writeFileSync('human.generated.js',sim+'\n'+adapter)
