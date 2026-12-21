// Sterowanie treningiem. Silnik wyznacza opcje i miejsca, UI przekazuje ich identyfikatory.
const DUEL_MODES=[
 ['all','Wszystkie','Pytaj przy każdej dostępnej reakcji.'],
 ['auto','Auto','Pomiń opcjonalną odpowiedź na własne ostatnie ogniwo.'],
 ['off','Ignoruj','Pasuj we wszystkich opcjonalnych oknach łańcucha.']
]
let duelMode='all'
const duelCommand=s=>s.prompt==='SELECT_IDLECMD'||s.prompt==='SELECT_BATTLECMD'
export function duelPass(s){
 return s?.status==='reaction'&&s.prompt==='SELECT_CHAIN'?s.options.find(o=>o.pass):null
}
export function duelSkip(s,mode){
 return !!duelPass(s)&&(mode==='off'||mode==='auto'&&s.chain.at(-1)?.player===1)
}
// Sprawdzamy tylko dostępność starterów, bez zakładania, że AI przepuści combo.
export function duelHasOpening(hand,opening){
 const pool=hand.slice()
 for(const id of opening){
   const i=pool.indexOf(id)
   if(i<0)return false
   pool.splice(i,1)
 }
 return opening.length>0
}
function duelModes(parent,update){
 const group=el(parent,'div',null,'duelmodes')
 group.setAttribute('role','group');group.setAttribute('aria-label','Reakcje na łańcuch')
 el(group,'span','Łańcuch')
 for(const [id,title,hint] of DUEL_MODES){
   const b=button(group,title,()=>{
     duelMode=id
     for(const x of v.querySelectorAll('[data-chain-mode]'))x.setAttribute('aria-pressed',String(x.dataset.chainMode===id))
     toast(title+' · '+hint)
     update?.()
   })
   b.dataset.chainMode=id;b.title=hint;b.setAttribute('aria-description',hint)
   b.setAttribute('aria-pressed',String(id===duelMode))
 }
}
function duelEffect(o){
 const detail=o.note?explainStep(o.label,o.note,trainCard,320):null
 const id=detail?.card||o.code
 const text=detail?.detail.find(t=>t.includes('pełny tekst efektu:'))?.split('pełny tekst efektu: ').at(-1)
 return text||detail?.detail.find(t=>t.startsWith('Opis efektu')||t.startsWith('Karta nie ma'))||
   (id&&['a','y'].includes(o.note?.k)?cardOf(id)?.text:null)||detail?.why||''
}
const DUEL_ACTIONS={
 'Normal Summon':['Przywołaj normalnie','Połóż potwora odkrytego w pozycji ataku.'],
 'Special Summon':['Przywołaj specjalnie','Silnik poprosi o wymagane materiały lub pozycję, jeśli jest wybór.'],
 'Set potwora':['Ustaw w obronie','Połóż potwora zakrytego w pozycji obrony.'],
 'Ustaw':['Ustaw zakrytą','Połóż kartę na polu bez aktywowania jej efektu.'],
 'Aktywuj':['Aktywuj','']
}
// Okno ma własny cykl życia. Zamknięcie nigdy nie wysyła decyzji.
function duelDialog(work,g,options,answer,drop=null){
 if(!work.isConnected||trainBusy||trainGame!==g||$('modal').open||document.querySelector('dialog[open]'))return
 work.querySelector('.duelmenu')?.dismiss()
 const s=g.state,pass=duelPass(s)
 const dialog=el(work,'dialog',null,'dueldecision')
 dialog.setAttribute('aria-labelledby','duelquestion')
 const closeDialog=()=>{dialog.close();dialog.remove()}
 const choose=o=>{closeDialog();answer(o,drop?.zone)}
 dialog.oncancel=e=>{e.preventDefault();closeDialog()}
 const top=el(dialog,'div',null,'row')
 el(top,'span',drop?'Z ręki · '+drop.label:'Tura '+g.info.turn+'  /  '+(TRAIN_PHASE[g.info.phase]||'Pojedynek'),'tag')
 button(top,drop?'Anuluj  ×':'Pokaż stół  ×',closeDialog,'plain').title='Esc'
 const heading=drop?nm(drop.id):s.prompt==='SELECT_CHAIN'?(pass?'Odpowiadasz na zagranie?':'Wybierz obowiązkową reakcję'):
   s.multi&&s.prompt!=='SELECT_SUM'?'Zaznacz karty i zatwierdź':TRAIN_ASK[s.prompt]||({SELECT_CARD:'Wybierz kartę',SELECT_TRIBUTE:'Wybierz daninę',SELECT_OPTION:'Wybierz efekt',SELECT_UNSELECT_CARD:'Wybierz kartę lub zakończ wybór'})[s.prompt]||'Wybierz opcję'
 el(dialog,'h2',heading).id='duelquestion'
 if(s.chain.length){
   const chain=el(dialog,'div',null,'decisionchain')
   for(const [i,x] of s.chain.entries())el(chain,'div','CL'+(i+1)+' · '+(x.player?'Ty':'AI')+' · '+(x.code?nm(x.code):'Zakryta karta'))
   const last=s.chain.at(-1),text=last.code&&cardOf(last.code)?.text
   if(text){
     const d=el(chain,'details');el(d,'summary','Tekst ostatniej karty');trDescription(el(d,'p',text),last.code)
   }
 }
 const choices=options.filter(o=>!o.pass)
 // Wybór kilku kart: zaznaczanie z licznikiem zamiast listy gotowych zestawów; „Zatwierdź” wysyła jedną z tych samych opcji.
 if(s.multi&&!drop&&options===s.options){
   pickBox(dialog,s,s.multi,options,{confirm:(o,set)=>choose(o||{set}),free:pickFree(s.multi),freeText:TRAIN_FREE})
   const foot=el(dialog,'div',null,'decisionfoot')
   el(foot,'small','Esc · wróć do planszy bez wybierania')
   dialog.showModal()
   top.querySelector('button').focus({preventScroll:true})
   return
 }
 const effects=choices.map(duelEffect)
 const common=effects.length>1&&effects[0]&&effects.every(t=>t===effects[0])
 if(common){
   const x=explainStep(choices[0].label,choices[0].note,trainCard)
   trDescription(el(dialog,'p',effects[0],'decisioncommon'),x.card||choices[0].code,x.block)
 }
 const list=el(dialog,'div',null,'decisionlist')
 sideList(list,choices,(box,o)=>{
   const i=choices.indexOf(o)
   const b=button(box,'',()=>choose(o),'decisionoption')
   if(o.codes.length)thumbs(b,o.codes.slice(0,4))
   const body=el(b,'span')
   const x=o.note?explainStep(o.label,o.note,trainCard,200):null
   const twin=o.at&&choices.some(other=>other!==o&&other.label===o.label)
   const suffix=twin?' · '+(TRAIN_ZONE[o.at[1]]||'strefa')+' nr '+(o.at[2]+1):''
   const action=drop&&DUEL_ACTIONS[o.label.split(' · ')[0]]
   // Opcja efektu i pytanie: krótki tytuł (co wybierasz), pełny tekst pod spodem albo raz nad listą.
   const caption=action?action[0]:o.note?.k==='y'?((o.note.a?'Tak':'Nie')+' · '+(x.short||x.text||o.label)):o.note?.k==='o'?x.short||o.label:o.label
   el(body,'strong',caption+suffix)
   if(o.note?.k==='o'&&x.about)trDescription(el(body,'span',x.about,'decisioneffect'),x.card||o.note.q?.[0],x.block)
   else{
     const note=effects[i]||action?.[1]||((x?.text&&x.text!==caption&&o.note?.k!=='y')?x.text:'')
     if(!common&&note){
       const desc=el(body,'span',note,'decisioneffect')
       if(effects[i]&&['a','y','j','o'].includes(o.note?.k))trDescription(desc,x?.card||o.code,x?.block)
     }
   }
   if(x?.detail.length)b.title=x.detail.join('\n')
   return b
 })
 const foot=el(dialog,'div',null,'decisionfoot')
 if(pass){
   const b=button(foot,'Pas   ·   Spacja',()=>choose(pass),'pass')
   b.setAttribute('aria-keyshortcuts','Space')
   duelModes(foot,()=>{if(duelSkip(s,duelMode))choose(pass)})
 }else if(!drop)el(foot,'small','Esc · wróć do planszy bez wybierania')
 dialog.showModal()
 // Nie zaznaczaj z góry zagrania, które zatwierdziłby kolejny Enter.
 top.querySelector('button').focus({preventScroll:true})
}
function duelReactions(work,g,answer){
 const s=g.state,ask=work.querySelector('.manualask')
 const reaction=s.status==='reaction'&&!s.declare&&!duelCommand(s)&&s.prompt!=='SELECT_PLACE'&&s.options.length
 const current=()=>work.isConnected&&trainGame===g&&!trainBusy&&!trainIssue
 const skip=()=>{
   if(!current()||!duelSkip(s,duelMode)||$('modal').open)return false
   answer(duelPass(s))
   return true
 }
 if(!g.over)duelModes(work.querySelector('.trainbar'),skip)
 if(!reaction)return
 const open=()=>{g.decisionSeen=true;duelDialog(work,g,s.options,answer)}
 const toggle=button(ask,'Pokaż wybór',open,'plain decisiontoggle')
 ask.querySelector('.phaseactions').append(toggle)
 motionIdle().then(()=>{
   if(!current()||work.querySelector('.duelmenu')||g.decisionSeen)return
   if(skip())return
   open()
 })
}
// Proponowana strefa jest używana tylko w bezpośrednio następującym pytaniu SELECT_PLACE.
export function duelPlace(s,zone){
 return zone&&s?.status==='reaction'&&s.prompt==='SELECT_PLACE'&&s.options.find(o=>o.zone&&o.at?.join(':')===zone)
}
export function duelDropActions(type,loc,seq,options){
 const monster=loc===4&&seq>=0&&seq<5,spell=loc===8&&seq>=0&&seq<5,fieldZone=loc===8&&seq===5
 return options.filter(o=>{
   const action=o.label.split(' · ')[0]
   if(['Normal Summon','Special Summon','Set potwora'].includes(action))return monster
   if(!['Aktywuj','Ustaw'].includes(action))return false
   if(type&1)return monster&&action==='Aktywuj'
   return type&0x80000?fieldZone:spell
 })
}
function duelDrops(field,id,options){
 const targets=new Map(),type=cardOf(id)?.type||0
 for(const n of field.querySelectorAll('.boardgrid .slot[data-zone]')){
   const [side,loc,seq]=n.dataset.zone.split(':').map(Number)
   if(side!==1||n.classList.contains('trainback')||n.classList.contains('pile')||!Number.isInteger(seq))continue
   const allowed=duelDropActions(type,loc,seq,options)
   if(allowed.length)targets.set(n,{options:allowed,id,zone:n.dataset.zone,label:loc===4?'M'+(seq+1):seq===5?'Pole':'S/T '+(seq+1)})
 }
 return targets
}
function duelAim(work,source){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
 svg.setAttribute('class','attack-arrow')
 svg.setAttribute('aria-hidden','true')
 svg.innerHTML=`<path class="rim"/><path class="shaft"/><path class="flow"/>
   <circle class="origin" r="9"/><circle class="sight" r="17"/>
   <path class="tip" d="M 0 0 L -28 -12 L -21 0 L -28 12 Z"/>`
 work.append(svg)
 const [rim,shaft,flow,origin,sight,tip]=svg.children
 if(motionSetting()==='off')flow.style.animation='none'
 const center=node=>{
   const r=node.getBoundingClientRect()
   return [r.left+r.width/2,node.classList.contains('duellp')?r.bottom+5:r.top+r.height/2]
 }
 const draw=(e,hit)=>{
   const [x,y]=center(source),[tx,ty]=hit?center(hit):[e.clientX,e.clientY]
   const dx=tx-x,dy=ty-y,len=Math.hypot(dx,dy)
   svg.classList.toggle('locked',!!hit)
   svg.style.visibility=len<32?'hidden':'visible'
   if(len<32)return
   const bend=Math.min(48,len*.17)*Math.tanh(dx/48)
   const cx=x+dx/2+dy*bend/len,cy=y+dy/2-dx*bend/len
   const angle=Math.atan2(ty-cy,tx-cx)
   const ring=hit&&!hit.classList.contains('duellp')
   sight.style.display=ring?'':'none'
   const endX=tx-Math.cos(angle)*(ring?18:0),endY=ty-Math.sin(angle)*(ring?18:0)
   const line='M '+x+' '+y+' Q '+cx+' '+cy+' '+(endX-16*Math.cos(angle))+' '+(endY-16*Math.sin(angle))
   for(const path of [rim,shaft,flow])path.setAttribute('d',line)
   origin.setAttribute('transform',`translate(${x} ${y})`)
   sight.setAttribute('transform',`translate(${tx} ${ty})`)
   tip.setAttribute('transform',`translate(${endX} ${endY}) rotate(${angle*180/Math.PI})`)
 }
 return {draw,remove:()=>svg.remove()}
}
function duelAttackTargets(field,attack){
 const targets=new Map()
 for(const target of attack.targets){
   const node=target==='lp'?field.querySelector('[data-lp="0"]')?.closest('.duellp')
     :field.querySelector('.boardgrid .foe[data-zone="0:4:'+target+'"]')
   if(node)targets.set(node,{attack,target})
 }
 return targets
}
function duelDrag(field,work,g,spots,answer){
 const attackers=new Map()
 for(const source of field.querySelectorAll('.boardgrid .tile.pick[data-spot^="1:4:"]')){
   const attack=spots.get(source.dataset.spot)?.find(o=>o.targets?.length)
   if(!attack)continue
   attackers.set(source,attack)
   source.classList.add('aimable')
   source.title+=' · przeciągnij na cel ataku'
 }
 let drag=null,ignoreClick=false
 const stop=()=>{
   if(!drag)return
   const d=drag;drag=null
   d.ghost?.remove()
   d.source.classList.remove('dragfrom','aiming')
   for(const node of d.targets.keys())node.classList.remove('dropready','dropover','attack-ready','attack-over')
   if(d.source.hasPointerCapture(d.pointer))d.source.releasePointerCapture(d.pointer)
 }
 field.stopDrag=stop
 field.addEventListener('click',e=>{
   if(ignoreClick&&e.detail){ignoreClick=false;e.preventDefault();e.stopPropagation()}
 },true)
 field.onpointerdown=e=>{
   if(drag||trainBusy||!e.isPrimary||e.button!==0)return
   ignoreClick=false
   const source=e.target.closest('.tile.pick')
   if(!source)return
   const opts=spots.get(source.dataset.spot)
   if(!opts)return
   const attack=attackers.get(source)
   if(!attack&&!source.closest('.rowcards'))return
   const targets=attack?duelAttackTargets(field,attack):duelDrops(field,+source.dataset.id,opts)
   if(!targets.size)return
   source.setPointerCapture(e.pointerId)
   drag={source,attack,targets,pointer:e.pointerId,x:e.clientX,y:e.clientY}
 }
 field.ondragstart=e=>e.preventDefault()
 field.onpointermove=e=>{
   if(!drag||drag.pointer!==e.pointerId)return
   const d=drag
   if(!d.ghost){
     if(Math.hypot(e.clientX-d.x,e.clientY-d.y)<7)return
     motionStop()
     work.querySelector('.duelmenu')?.dismiss()
     ignoreClick=true
     if(d.attack){
       d.ghost=duelAim(work,d.source)
       d.source.classList.add('aiming')
       for(const n of d.targets.keys())n.classList.add('attack-ready')
     }else{
       const copy=d.ghost=d.source.cloneNode(true)
       copy.className='tile dragcopy'+(d.source.classList.contains('art')?' art':'')
       copy.removeAttribute('data-zone');copy.removeAttribute('data-spot');copy.removeAttribute('data-id')
       copy.setAttribute('aria-hidden','true');copy.tabIndex=-1
       copy.style.width=d.source.offsetWidth+'px'
       work.append(copy)
       d.source.classList.add('dragfrom')
       for(const n of d.targets.keys())n.classList.add('dropready')
     }
   }
   const hit=hitAt(e)
   if(d.attack)d.ghost.draw(e,hit)
   else{d.ghost.style.left=e.clientX+'px';d.ghost.style.top=e.clientY+'px'}
   for(const node of d.targets.keys())node.classList.toggle(d.attack?'attack-over':'dropover',node===hit)
 }
 const hitAt=e=>document.elementFromPoint(e.clientX,e.clientY)?.closest(drag.attack?'.attack-ready':'.dropready')
 field.onpointerup=e=>{
   if(!drag||drag.pointer!==e.pointerId)return
   const drop=drag.ghost&&drag.targets.get(hitAt(e))
   stop()
   if(!drop||trainBusy||g!==trainGame)return
   if(drop.attack)return answer(drop.attack,null,drop.target)
   // Aktywacja z ręki może być kosztem albo efektem, nie obietnicą przywołania w wybranym miejscu.
   const resolve=(o,zone)=>{
     const effectInHand=o.label.startsWith('Aktywuj · ')&&(cardOf(drop.id)?.type&1)
     answer(o,effectInHand?null:zone)
   }
   duelDialog(work,g,drop.options,resolve,drop)
 }
 field.onpointercancel=field.onlostpointercapture=e=>{if(e.pointerId===drag?.pointer)stop()}
}
