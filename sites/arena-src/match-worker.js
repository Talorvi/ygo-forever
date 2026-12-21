import {openTable,flipView,humanSide,mirror} from './human.generated.js'
import {setRuleset} from './engine.js'
import {shuffle} from './trials.js'
import {parse} from './cards.js'
let current
function match({lists,seed,first,code,ruleset='tcg'}){
 setRuleset(ruleset)
 const decks=lists.map((list,i)=>{const d=parse(list);shuffle(d.main,seed[i],2,i);return d})
 const setup={sides:decks,seed:seed[2],turns:100,swap:first===1}
 const history=[],played=[],logs=[[],[]],events=[[],[]]
 // Every seat is presented as player 1, just like the human in Training.
 function fork(seat,listen){
  let live=false
  const f=openTable(setup,ms=>{if(live)listen(seat?ms:mirror(ms))})
  try{
   let v=f.next()
   for(const a of history)v=f.next(a)
   live=true
   const map=x=>x&&!seat?flipView(x):x
   return {value:map(v),next:r=>map(f.next(seat?r:mirror(r))),close:f.close}
  }catch(e){f.close();throw e}
 }
 const sides=decks.map((d,i)=>humanSide(d,!i,cb=>fork(i,cb)))
 const table=openTable(setup,ms=>sides.forEach(s=>s.feed(ms)))
 let actor=first,over=false,result
 function advance(response){
  for(let guard=0;guard<200;guard++){
   if(response)history.push(response)
   const v=table.next(response)
   if(!v)throw Error('Brak stanu stołu')
   sides.forEach(s=>s.show(v))
   if(v.over){over=true;break}
   actor=v.msg.player
   if(actor!==0&&actor!==1)throw Error('Nieznana strona decyzji')
   const auto=sides[actor].prompt()
   if(!auto)break
   response=actor?auto:mirror(auto)
   if(guard===199)throw Error('Limit automatycznych odpowiedzi')
  }
  const views=sides.map((s,seat)=>{
    const data=s.read()
    const rows=logs[seat]
    for(const ev of data.events){
     const label=({chain:'Aktywacja',summon:'Przywołanie',attack:'Atak',set:'Ustawienie karty',draw:'Dobranie',negate:'Negacja'})[ev.t]
     if(!label)continue
     const who=ev.p??ev.at?.[0]??ev.from?.[0]
     rows.push({turn:data.info.turn,label,who,c:['summon','chain'].includes(ev.t)?ev.c||0:0})
    }
    if(rows.length>40)rows.splice(0,rows.length-40)
    data.rows=rows.slice()
    events[seat].push({step:played.length,events:data.events})
    if(events[seat].length>5)events[seat].shift()
    data.recent=events[seat].slice()
    return data
   })
  result={sides:views,actor,winner:over?(views[1].info.winner??2):null}
 }
 try{advance()}catch(e){table.close();throw e}
 return {code,ruleset,played,close:()=>table.close(),run(moves){
   for(const move of moves.slice(played.length)){
     if(over)throw Error('Koniec meczu')
     const r=sides[actor].move(move)
     played.push(JSON.stringify(move));advance(actor?r:mirror(r))
   }
   return result
 }}
}
export function update(job){
 if(!current||current.code!==job.code||current.ruleset!==(job.ruleset||'tcg')||!current.played.every((m,i)=>JSON.stringify(job.moves[i])===m)){current?.close();current=match(job)}
 return current.run(job.moves)
}
if(typeof self!=='undefined'){
 const ready=(async()=>{
   const r=await fetch('/core.bin',{cache:'force-cache'})
   if(!r.ok||!r.body)throw Error('Brak danych')
   const data=await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json()
   globalThis.database=data.db;globalThis.scripts=data.scripts;self.postMessage({ready:true})
 })().catch(()=>{self.postMessage({fatal:true})})
 self.onmessage=async({data})=>{
  try{await ready;self.postMessage({rev:data.rev,result:update(data)})}
  catch(e){current?.close();current=null;self.postMessage({rev:data.rev,invalidSet:e.invalidSet===true,error:e.message.slice(0,120)})}
 }
}
