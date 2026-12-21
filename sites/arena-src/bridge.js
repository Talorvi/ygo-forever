// Loaded inside the existing Training UI. No rule decisions are made in this frame.
let onlineRev=-1,onlineSeat=-1,onlineStep=-1,onlinePlace=null
const onlineTell=(op,extra={})=>parent.postMessage({channel:'tcg-table',op,rev:onlineRev,...extra},location.origin)
function onlineMove(message,place){
 if(trainBusy||!trainGame)return
 if(message.op==='surrender'){onlineTell('resign');return}
 if(trainGame.state.status!=='reaction')return
 const pick=trainGame.state.options.findIndex(x=>x.id===message.id)
 const indices=message.op==='answerSet'?message.indicies:undefined
 if(pick===-1&&!message.code&&!indices)return
 onlinePlace=place
 trainBusy=true;trainYield=false;trainFocus=null
 v.querySelector('.dueldecision')?.close()
 for(const b of v.querySelectorAll('.manualask button'))b.disabled=true
 onlineTell('move',{pick,indices,target:message.attackTarget??null,declare:message.code??null})
}
const onlineReady=Promise.all([presetData(),fetch('/cards.bin').then(r=>new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json())])
async function onlineRender(r){
 const [sets,catalog]=await onlineReady
 if(r.rev<=onlineRev)return
 const g=r.view
 if(!g)return
 const change=onlineSeat!==r.seat
 const old=change?null:trainGame
 const prev=onlineStep
 onlineRev=r.rev;onlineSeat=r.seat;onlineStep=r.steps
 const target=onlinePlace;onlinePlace=null
 if(change){
   motionStop();motionForget();ownStop();picked=null
   const group=r.ownList.split(/#main|#extra|!side/).slice(1).map(s=>s.trim().split(/\s+/).filter(Boolean).map(Number))
   const list={main:group[0],extra:group[1],side:group[2]}
   const match=Object.values(sets).find(s=>s.lines?.deck&&['main','extra'].every(k=>[...list[k]].sort().join()===s.lines.deck[k].slice().sort().join()))
   const known=match?.lines
   const extended=Object.fromEntries(Object.entries(catalog).map(([id,[name,type,level,attack,defense,text,strings,attribute,race,link_marker]])=>[id,{code:+id,name,type,level,attack,defense,text,attribute,race,link_marker,strings:strings||[]}]))
   deck={...base,id:'arena-live',title:'Twoja talia',deck:list,cards:extended,lines:known?[...known.own,...known.lines].map(unpackLine):[]}
   trainSetup.rival=deck.id;library.set(deck.id,deck)
 }
 const human=r.nick[r.seat],other=r.nick[1-r.seat]
 const end=r.stage==='end'
 const info={...g.info,first:r.first===r.seat?'player':'ai',winner:r.winner==null?null:r.winner===2?2:r.winner===r.seat?1:0}
 const state=end?{status:'handed',options:[],chain:[]}:g.state
 if(old?.view&&r.steps>prev){
    const events=(g.recent||[]).filter(x=>x.step>prev).flatMap(x=>x.events)
    motionRequest({before:motionDuel(old.view,old.info.lp),events:events.length?events:g.events,prev:'train'+trainMoves,key:'train'+(++trainMoves)})
 }
 trainGame={...g,ruleset:r.ruleset||'tcg',state,info,over:end,me:human,other,log:g.rows||[],lines:[],replies:[],rival:human,decisionSeen:false,comboProgress:old?.comboProgress||{},comboTurn:old?.comboTurn,comboHand:old?.comboHand}
 if(state.prompt==='SELECT_IDLECMD'&&trainGame.comboTurn!==info.turn){
   trainGame.comboTurn=info.turn;trainGame.comboHand=g.view.you.cards.slice();trainGame.comboProgress={}
 }
 const inspect=state.chain?.at(-1)?.code||(change?g.view.you.cards[0]:null)
 if(inspect){picked=inspect;pickedBlock=null}
 tab=TRAIN_TAB;trainIssue=r.invalidSet?'Silnik odrzucił zestaw. Wybierz inne karty.':'';trainBusy=false;trainAuto=false;trainYield=false;trainFocus=null
 if(end){$('modal').close();if(r.winner!==2)soundCue(info.winner===1?'win':'lose',.4)}
 $('leaveTable').textContent='Wróć do pokoi'
 $('summary').replaceChildren()
 content()
 if(r.invalidSet)toast(trainIssue)
 const st=v.querySelector('.trainstatus')
 if(st)st.textContent=(r.ruleset==='genesys'?'Genesys · '+r.cap+' pkt · ':'TCG · ')+(r.solo?'Próba solo · '+human:r.owner?'Prowadzisz pokój · '+other:'Gospodarz · '+other)
 const where=duelPlace(state,target)
 if(where)motionIdle().then(()=>{if(onlineRev===r.rev&&!trainBusy)onlineMove({id:where.id})})
}
window.addEventListener('message',e=>{
 if(e.origin!==location.origin||e.source!==parent||e.data?.channel!=='tcg-parent')return
 const {room,reset}=e.data
 if(reset){trainBusy=false;onlineRev=-1}
 if(room)onlineRender(room).catch(e=>{onlineTell('fail',{message:e.message});console.error(e)})
})
onlineTell('loaded')
