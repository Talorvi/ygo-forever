import {readFileSync as file,writeFileSync as put} from 'node:fs'
import {gzipSync} from 'node:zlib'
const read=f=>file(f,'utf8').replaceAll('\r\n','\n')
let html=read('studio.html')
function replace(a,b,s){
 const i=html.indexOf(a),j=html.indexOf(b,i+a.length)
 if(i<0||j<0)throw Error(a)
 html=html.slice(0,i)+s+'\n'+html.slice(j)
}
replace("async function trainSend(message,follow,place){","const trainThinking=",`function trainSend(message,follow,place){onlineMove(message,place)}`)
replace("function trainExit(studio){","function trainMenu(",`function trainExit(){onlineTell('leave')}`)
replace(" el(context,'p','Ty • '+g.rival"," else if(s.status==='reaction'){",`
 el(context,'p',g.me+'  /  '+g.other,'muted')
 motionControl(context)
 if(g.over){
  el(ask,'h2',g.info.winner===2?'Remis':g.info.winner===1?'Wygrywasz!':'Wygrywa '+g.other)
  button(ask,'Wróć do pokoi',()=>onlineTell('leave'),'primary')
 }`)
replace(" }else el(ask,'h2',trainAuto?", " el(ask,'p','','muted trainstatus')",`
 }else el(ask,'h2','Decyzja gracza · '+g.other)
 if(!g.over){
  const bar=el(context,'div',null,'flex')
  context.firstChild.after(bar)
  if(trainYield){
   button(bar,'Potwierdź poddanie',()=>trainSend({op:'surrender'},true),'trainyield')
   button(bar,'Graj dalej',()=>{trainYield=false;content()},'plain')
  }else button(bar,'Poddaj się',()=>{trainYield=true;content()},'plain')
 }`)
replace(" if(!g.log.length)el(trail"," trail.scrollTop=trail.scrollHeight",`
 if(!g.log.length)el(trail,'p','Tu pojawią się zagrania obu graczy.')
 let stage0=0
 for(const [index,e] of g.log.entries()){
  if(e.turn!==stage0){stage0=e.turn;el(trail,'small','TURA '+e.turn,'manualstage')}
  const row=el(trail,'div',null,'manualstep'+(e.who===1?' trainrival':''))
  row.dataset.row=index
  el(row,'small',index+1)
  const cell=el(row,'div',null,'action step')
  el(cell,'span',(e.who===1?'Ty':e.who===0?g.other:'Stół')+' · '+e.label)
  if(e.c)button(cell,nm(e.c),()=>cardInfo(e.c),'plain')
 }`)
const start=html.indexOf('function trainCombos('),end=html.indexOf('function trainSummary(')
html=html.slice(0,start)+html.slice(start,end).replace(/\bAI\b/g,'rywal').replaceAll('RĘKA rywal','RĘKA RYWALA').replaceAll('DLA rywal','DLA RYWALA').replaceAll('LP • rywal','LP • Rywal').replaceAll('Tura rywal','Tura rywala').replaceAll('karty rywal ','karty rywala ').replaceAll('w ręce rywal','w ręce rywala').replaceAll('odpowiedzi rywal','odpowiedzi rywala')+html.slice(end)
html=html.replace("if(location.hash==='#trening')tab=TRAIN_TAB\ndecks();draw()",()=>read('bridge.js'))
 .replace("step.at.p?'Ty  /  ':'AI  /  '","step.at.p?'Ty  /  ':'Rywal  /  '")
 .replace('</style>','.brand small{display:none}header #import,header #presetsBtn,header #tabs{display:none!important}body:not(.playing) #layout{visibility:hidden}</style>')
if(!html.includes("onlineTell('loaded')"))throw Error("Bridge failed")
put(process.argv[2]+'/public/table.bin',gzipSync(html))
