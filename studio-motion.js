// Animacje planszy: jedna warstwa nad planszą dla odtwarzacza, treningu, „Własnego combo” i „Treningu z AI”.
// Plan ruchów liczy board-motion.js (zdarzenia silnika, notatki kroków albo różnica stanów). Plansza pod warstwą jest od razu
// w stanie końcowym z danych; warstwa tylko zasłania zmienione strefy „duchami” kart i odsłania je na końcu albo po przerwaniu.
// Korzysta z el/select/toast ze studio-app.js oraz kafelków ze studio-view.js.
// ui-design: keep middot-join — „·” w podpisach to dotychczasowy ton aplikacji.
const MOTION_KEY='tcg13.motion'
const MOTION_SPEEDS=[['off','wyłączone'],['fast','szybko'],['normal','normalnie'],['slow','wolno']]
const MOTION_FACTOR={calm:.6,fast:.5,normal:1,slow:1.9}
const MOTION_TURN={T:0,TR:45,R:90,BR:135,B:180,BL:225,L:270,TL:315}
// Karta w obronie: obrót o 90° i pomniejszenie do szerokości strefy (to samo w studio.css: .def).
const MOTION_FLAT=.686
let motionPick=null,motionAsk=null,motionOld=null,motionRun=null,motionOpen=null,motionMarkers=null,motionKeep=null
// Ustawienie z localStorage; bez zapisu „normalnie”, a przy prefers-reduced-motion „wyłączone”.
function motionSetting(){
 const ok=x=>MOTION_SPEEDS.some(s=>s[0]===x)
 if(ok(motionPick))return motionPick
 let saved=null
 try{saved=localStorage.getItem(MOTION_KEY)}catch{}
 if(ok(saved))return saved
 return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches?'off':'normal'
}
function motionControl(parent){
 const wrap=el(parent,'label','ANIMACJE','motionset')
 const s=select(wrap,MOTION_SPEEDS,'Animacje planszy')
 s.value=motionSetting()
 s.title='Animacje ruchu kart na planszy. Kliknięcie kolejnej opcji od razu kończy trwającą animację.'
 s.onchange=()=>{
   motionPick=s.value
   try{localStorage.setItem(MOTION_KEY,s.value)}catch{toast('Ustawienie animacji tylko w tej sesji')}
   motionStop()
   for(const other of document.querySelectorAll('.motionset select'))other.value=s.value
 }
 if(parent.classList.contains('duelcontext'))arenaSettings(parent)
 return wrap
}
// Strzałki Link nie są częścią zapisu talii, więc strona dostaje je z bazy przy budowaniu.
function motionCard(id){
 const x=cardOf(id)
 if(!x)return null
 if(!motionMarkers){try{motionMarkers=JSON.parse(document.getElementById('links')?.textContent||'{}')}catch{motionMarkers={}}}
 return {type:x.type,link_marker:x.link_marker??motionMarkers[id]??0}
}
function motionRects(box){
 const base=box.getBoundingClientRect(),map=new Map()
 for(const n of box.querySelectorAll('[data-zone]')){
   const r=n.getBoundingClientRect()
   // Karta w obronie jest obrócona transformacją: kotwicą zostaje jej strefa (ten sam środek, wymiary sprzed obrotu).
   let q={x:r.left-base.left,y:r.top-base.top,w:r.width,h:r.height}
   if(n.classList.contains('def')){
     const w=r.height/MOTION_FLAT,h=r.width/MOTION_FLAT
     q={x:r.left+r.width/2-w/2-base.left,y:r.top+r.height/2-h/2-base.top,w,h}
   }
   map.set(n.dataset.zone,q)
   // Wspólna Extra Monster Zone ma dwie nazwy: sekwencję właściciela i sekwencję drugiej strony (data-alias).
   if(n.dataset.alias)map.set(n.dataset.alias,q)
 }
 return map
}
// Widok zgłasza przejście przed przerysowaniem: {before, events?, notes?, key?, prev?, stage?}.
// key i prev łączą kolejne przejścia tej samej gry, żeby numery ogniw otwartego łańcucha wróciły na karty.
function motionRequest(ask){
 // Bez animacji plan liczy się dalej, ale tylko dla dźwięków (quiet: bez warstwy i bez położeń stref).
 if(motionSetting()==='off'){motionAsk=soundActive()?{...ask,quiet:true}:null;motionOpen=null;return}
 motionAsk=ask
}
function motionForget(){motionAsk=null;motionOpen=null;motionDrop()}
// Materiały czekające na wybór strefy przywołania (warstwa zostawiona po animacji) znikają przy następnym rysowaniu albo przerwaniu.
function motionDrop(){motionKeep?.remove();motionKeep=null}
// Zgłoszone, jeszcze nienarysowane przejście (widok bierze z niego kształt stanu po).
function motionPending(){return motionAsk}
// Początek content(): kończy trwającą animację i zapamiętuje położenia stref starej planszy.
function motionBegin(){
 motionStop()
 motionDrop()
 motionOld=null
 if(!motionAsk||motionAsk.quiet)return
 const box=document.querySelector('#view .boardcol')
 if(box)motionOld=motionRects(box)
 else motionAsk=null
}
function motionStop(){motionRun?.finish()}
function motionIdle(){return motionRun?motionRun.done:Promise.resolve()}
// Podświetlanie wiersza przebiegu, który odpowiada animowanej czynności (wiersze mają data-row).
function motionRows(list){
 return row=>{
   list.querySelector('.mo-row')?.classList.remove('mo-row')
   if(row==null)return
   const n=list.querySelector('[data-row="'+row+'"]')
   if(!n?.offsetParent)return
   n.classList.add('mo-row')
   const c=list.getBoundingClientRect(),r=n.getBoundingClientRect()
   if(r.top<c.top+36||r.bottom>c.bottom-8)list.scrollTop+=r.top-c.top-64
 }
}
// Po narysowaniu planszy: box to kolumna z planszą (.boardcol), after stan końcowy (motionSolo/motionDuel).
// hooks: row(numer) podświetla wiersz przebiegu, banner(krok) daje tekst banera tury i fazy, end() po zakończeniu.
function motionPlay(box,after,hooks={}){
 const ask=motionAsk,old=motionOld
 motionAsk=motionOld=null
 if(ask?.quiet){
   try{soundPlan(motionPlan(ask.before,after,{events:ask.events,notes:ask.notes,attacks:ask.attacks,lookup:motionCard}))}catch{}
   return false
 }
 if(!ask||!old||!box)return false
 const last=ask.prev&&motionOpen?.key===ask.prev?motionOpen:null,carry=last?.links||[]
 let plan=null
 // Łańcuch przejść (key/prev): materiały bez przywołania czekają na plan po wyborze strefy (hold/held).
 try{plan=motionPlan(ask.before,after,{events:ask.events,notes:ask.notes,attacks:ask.attacks,bottom:ask.bottom,lookup:motionCard,open:carry,held:last?.held||[],hold:!!ask.key})}catch{plan=null}
 motionOpen=ask.key&&plan?{key:ask.key,links:plan.open,held:plan.held||[]}:null
 if(!plan||!plan.beats.length&&!carry.length&&!plan.held)return false
 motionRun=motionStage(box,plan,ask.before,old,hooks,carry)
 return true
}
function motionStage(box,plan,before,old,hooks,carry){
 const mode=motionSetting(),calm=mode==='calm',factor=MOTION_FACTOR[mode]||1
 const layer=document.createElement('div')
 layer.className='motion'+(calm?' calm':'')
 layer.setAttribute('aria-hidden','true')
 const now=motionRects(box),els=new Map()
 for(const n of box.querySelectorAll('[data-zone]')){els.set(n.dataset.zone,n);if(n.dataset.alias)els.set(n.dataset.alias,n)}
 box.append(layer)
 const anims=[],waits=new Map(),held=[],restore=[],occ=new Map(),hands=new Map(),badges=new Map(),counts={...plan.counts}
 let dead=false,release,caption=null
 const done=new Promise(r=>{release=r})
 const sleep=ms=>new Promise(r=>{
   if(dead)return r()
   const t=setTimeout(()=>{waits.delete(t);r()},Math.max(0,ms))
   waits.set(t,r)
 })
 const after=(ms,fn)=>sleep(ms).then(()=>{if(!dead)fn()})
 const play=(node,frames,opts)=>{
   const a=node.animate(frames,{fill:'both',easing:'cubic-bezier(.3,.7,.3,1)',...opts})
   anims.push(a)
   return a
 }
 const unit=[...now].find(([k])=>/^\d:4:\d$/.test(k))?.[1]||{w:60,h:87}
 // Napisy na duchach skalują się z szerokością strefy, jak na kafelkach planszy (tam przez cqw).
 layer.style.setProperty('--mo-w',unit.w.toFixed(1)+'px')
 const key=a=>a.p+':'+a.loc+':'+a.seq
 // Kotwica tekstowa (licznik ręki, talii albo Extra Decku AI) jest płaska: karta w połowie wielkości na jej środku.
 const fit=r=>r.h>0&&r.h<unit.h*.6?{x:r.x+r.w/2-unit.w*.25,y:r.y+r.h/2-unit.h*.25,k:.5}:{x:r.x,y:r.y,k:r.w/unit.w}
 const T=s=>'translate('+s.x.toFixed(1)+'px,'+s.y.toFixed(1)+'px) scale('+s.k.toFixed(3)+')'
 // Położenie ducha z obrotem wokół środka karty: deg to kąt (obrona ±90°, wtedy karta mieści się w szerokości strefy), fx zwęża kartę przy odkrywaniu.
 const P=(s,deg=0,fx=1)=>{
   const q=1-(1-MOTION_FLAT)*Math.min(1,Math.abs(deg)/90)
   return T(s)+' translate('+unit.w/2+'px,'+unit.h/2+'px) rotate('+deg+'deg) scale('+(q*fx).toFixed(3)+','+q.toFixed(3)+') translate('+(-unit.w/2)+'px,'+(-unit.h/2)+'px)'
 }
 // Wspólny stół pojedynku: karty strony 0 (AI) leżą do góry nogami, a w obronie obracają się w drugą stronę.
 // hooks.foe: strona obrócona (null: żadna, jak potwory rywala w odtwarzaczu linii, które stoją prosto).
 const rival=hooks.foe!==undefined?hooks.foe:before.sides.length>1?0:null
 const lean=(pos,loc,foe)=>boardPose(pos,loc).def?(foe?90:-90):0
 const tone=g=>g.classList.toggle('turned',!!g._foe&&!g._deg&&!!g._c)
 // Strzałki Link karty (node._links, studio-view.js) chowają się razem z nią.
 const hide=node=>{for(const n of [node,node._links])if(n){n.classList.add('mo-hold');held.push(n)}}
 // Duch karty: kafelek jak na planszy albo rewers, gdy karta jest ukryta (c = 0).
 function ghost(c,pos,r,loc=0,p=1){
   const g=document.createElement('div')
   if(c){
     const [kind,color]=tileKind(cardOf(c))
     g.className='tile mo-card'+(pos&10?' hiddenCard':'')
     g.style.setProperty('--tile',color)
     tileFace(g,c)
     el(g,'i',pos&10?'SET':kind);el(g,'strong',nm(c))
     g.querySelector('img')?.removeAttribute('loading')
   }else{
     g.className='slot trainback mo-card mo-back'
     g.textContent=pos&10?'SET':''
   }
   g.style.width=unit.w+'px';g.style.height=unit.h+'px'
   g._s=fit(r);g._c=c;g._pos=pos
   g._foe=rival!=null&&p===rival&&!!(loc&12)&&loc!==128
   g._deg=lean(pos,loc,g._foe)
   tone(g)
   g.style.transform=P(g._s,g._deg)
   layer.append(g)
   return g
 }
 function mark(cls,r,ms,grow=0){
   const n=document.createElement('div')
   n.className=cls
   n.style.cssText='left:'+(r.x-grow)+'px;top:'+(r.y-grow)+'px;width:'+(r.w+2*grow)+'px;height:'+(r.h+2*grow)+'px'
   n.style.setProperty('--mo-ms',Math.round(ms)+'ms')
   layer.append(n)
   if(ms)after(ms+40,()=>n.remove())
   return n
 }
 const fade=(g,ms=160)=>{play(g,[{opacity:1},{opacity:0}],{duration:ms,easing:'linear'});after(ms,()=>g.remove())}
 // Przelot ducha do prostokąta r. Tor zależy od rodzaju ruchu: łuk, prosta linia (wygnanie, odrzucenie) albo wstrząs przed zniszczeniem.
 function fly(g,r,ms,o={}){
   const a=g._s,b=fit(r),d0=g._deg||0,d1=o.deg??0
   g._s=b;g._deg=d1
   tone(g)
   const from=o.from??1,to=o.to??1
   if(calm){
     play(g,[{transform:P(a,d0),opacity:from},{transform:P(a,d0),opacity:0,offset:.45},{transform:P(b,d1),opacity:0,offset:.55},{transform:P(b,d1),opacity:to}],{duration:ms,delay:o.delay||0,easing:'linear'})
     return
   }
   const dist=Math.hypot(b.x-a.x,b.y-a.y),lift=o.straight?0:Math.min(46,dist*.16)
   const mid={x:(a.x+b.x)/2-(o.grow?unit.w*(o.grow-1)/2:0),y:(a.y+b.y)/2-lift,k:Math.max(a.k,b.k)*(o.grow||(o.straight?1:1.08))}
   const frames=[{transform:P(a,d0),opacity:from}]
   if(o.shake)for(const [at,dx] of [[.07,5],[.14,-5],[.21,4],[.28,0]])frames.push({transform:P({...a,x:a.x+dx},d0),opacity:1,offset:at})
   frames.push({transform:P(o.shrink?{...mid,k:mid.k*o.shrink}:mid,(d0+d1)/2),opacity:o.mid??1,offset:o.shake?.66:.5},{transform:P(o.end?{...b,x:b.x+unit.w*b.k*(1-o.end)/2,y:b.y+unit.h*b.k*(1-o.end)/2,k:b.k*o.end}:b,d1),opacity:to})
   play(g,frames,{duration:ms,delay:o.delay||0,...(o.ease?{easing:o.ease}:{})})
 }
 const FLY={destroy:{shake:true,mid:.9},banish:{straight:true,mid:.45,shrink:.8},discard:{straight:true,ease:'cubic-bezier(.5,0,.9,.5)'},tribute:{shrink:.8},summon:{grow:1.22}}
 function bump(zone,d){
   const n=els.get(zone)
   if(!n||n.dataset.pre==null||counts[zone]==null)return
   counts[zone]+=d
   n.textContent=n.dataset.pre+counts[zone]
 }
 const pulse=(zone,tint,ms)=>{const r=now.get(zone);if(r)mark('mo-ring t-'+tint,r,ms)}
 // Ręka gracza: wirtualny układ kart. Karty, które zostają, to prawdziwe kafelki przesuwane transformacją; reszta to duchy.
 function slotOf(H,i){
   const start=Math.floor(i/H.per)*H.per,n=Math.min(H.per,Math.max(1,H.order.length-start))
   const pad=H.center?Math.max(0,(H.r.w-n*H.w-(n-1)*H.gap)/2):0
   return {x:H.r.x+pad+(i%H.per)*(H.w+H.gap),y:H.r.y+Math.floor(i/H.per)*(H.h+H.gap),w:H.w,h:H.h}
 }
 function seat(H,item,i,ms,exact){
   const s=exact||slotOf(H,i)
   if(item.at&&Math.abs(item.at.x-s.x)<.5&&Math.abs(item.at.y-s.y)<.5)return
   if(item.node){
     const tr=r=>'translate('+(r.x-item.home.x).toFixed(1)+'px,'+(r.y-item.home.y).toFixed(1)+'px)'
     play(item.node,[{transform:tr(item.at||item.home)},{transform:tr(s)}],{duration:calm?0:ms})
   }else if(item.g)fly(item.g,s,ms,{straight:true})
   item.at=s
 }
 const layout=(H,ms)=>H.order.forEach((item,i)=>seat(H,item,i,ms))
 plan.hands.forEach((list,p)=>{
   if(!list)return
   const row=els.get(p+':2'),r=now.get(p+':2')
   if(!row||!r||!row.classList.contains('rowcards'))return
   const find=map=>[...map].find(([k])=>k.startsWith(p+':2:'))?.[1]
   const sample=find(now)||find(old),w=sample?sample.w:Math.max(62,Math.min(96,r.w*.13)),h=sample?sample.h:w*86/59
   const css=getComputedStyle(row),gap=parseFloat(css.columnGap)||8
   const H={p,r,w,h,gap,center:css.justifyContent==='center',per:Math.max(1,Math.floor((r.w+gap+.01)/(w+gap))),order:[],ent:new Map()}
   for(const e of list){
     const node=e.a!=null?els.get(p+':2:'+e.a):null
     const item={e,node:e.b!=null?node:null,home:node?now.get(p+':2:'+e.a):null,g:null,at:null}
     H.ent.set(e.e,item)
     if(e.b!=null)H.order.push(item)
     else if(node)hide(node)
   }
   H.order.sort((a,b)=>a.e.b-b.e.b)
   H.order.forEach((item,i)=>{
     if(item.node)seat(H,item,i,0)
     else{item.at=slotOf(H,i);item.g=ghost(item.e.c,0,item.at)}
   })
   hands.set(p,H)
 })
 const spot=a=>{
   if(!a)return null
   if(a.loc===128)return spot(a.host)
   if(a.loc&12)return now.get(key(a))||null
   if(a.loc===2){
     const H=hands.get(a.p),item=H&&a.e!=null?H.ent.get(a.e):null
     if(item?.at)return item.at
     // Karta ręki bez miejsca w tym planie (materiał odłożony z poprzedniego): następne wolne miejsce w ręce.
     if(H&&a.e==null)return slotOf(H,H.order.length)
   }
   return now.get(a.p+':'+a.loc)||null
 }
 // Strefy pola dotknięte planem: prawdziwa karta znika pod warstwą, a jej miejsce zajmuje duch karty sprzed ruchu.
 const touched=new Map()
 const touch=a=>{if(a&&a.loc&12&&a.loc!==128&&now.has(key(a)))touched.set(key(a),a)}
 for(const b of plan.beats)for(const s of b.steps){
   if(s.k==='move'){touch(s.from);touch(s.to)}
   else if(s.k==='appear'||s.k==='vanish'||s.k==='pos')touch(s.at)
   else if(s.k==='attack')touch(s.from)
 }
 for(const [k,a] of touched){
   const r=now.get(k),real=els.get(k)
   if(real?.classList.contains('tile')||real?.classList.contains('trainback')){
     hide(real)
     mark('mo-slot',r,0)
   }
   const was=before.sides[a.p]?.[a.loc===4?'m':'s'][a.seq]
   if(was)occ.set(k,ghost(was[0],was[1],r,a.loc,a.p))
 }
 // Liczniki stosów i punkty życia wracają na czas animacji do wartości sprzed ruchu.
 for(const zone of Object.keys(counts)){
   const n=els.get(zone)
   if(!n||n.dataset.pre==null)continue
   restore.push([n,n.textContent])
   n.textContent=n.dataset.pre+counts[zone]
 }
 const lpNode=p=>box.querySelector('[data-lp="'+p+'"]')
 if(plan.lp&&plan.beats.some(b=>b.steps.some(s=>s.k==='lp')))plan.lp.forEach((value,p)=>{
   const n=lpNode(p)
   if(n){restore.push([n,n.textContent]);n.textContent=value}
 })
 function badge(link){
   const r=spot(link.at)
   if(!r)return
   badges.get(link.cl)?.remove()
   const n=document.createElement('span')
   n.className='mo-cl';n.textContent='CL'+link.cl
   n.style.left=Math.max(0,r.x-3)+'px';n.style.top=Math.max(0,r.y-7)+'px'
   layer.append(n)
   badges.set(link.cl,n)
 }
 for(const link of carry)badge(link)
 // Materiały odłożone do następnego planu: przygaszone na swoich strefach pola, aż gracz wybierze strefę przywołania.
 const waiting=(plan.held||[]).filter(s=>s.from.loc&12&&s.from.loc!==128&&now.has(key(s.from))).map(s=>{
   const g=ghost(s.c,s.was??s.pos,now.get(key(s.from)),s.from.loc,s.from.p)
   g.classList.add('mo-wait')
   return g
 })
 function say(text,r,ms,tint){
   caption?.remove()
   const n=document.createElement('div')
   n.className='mo-cap t-'+(tint||'go');n.textContent=text
   n.style.setProperty('--mo-ms',Math.round(ms)+'ms')
   layer.append(n)
   const w=n.offsetWidth,h=n.offsetHeight,W=layer.clientWidth,Hh=layer.clientHeight
   let top=r.y+r.h+5
   if(top+h>Hh-2)top=r.y-h-5
   n.style.left=Math.max(2,Math.min(W-w-2,r.x+r.w/2-w/2))+'px'
   n.style.top=Math.max(2,top)+'px'
   caption=n
   after(ms,()=>{if(caption===n)caption=null;n.remove()})
 }
 function banner(text,ms){
   const n=document.createElement('div')
   n.className='mo-banner';n.textContent=text
   n.style.setProperty('--mo-ms',Math.round(ms)+'ms')
   layer.append(n)
   after(ms,()=>n.remove())
 }
 // Duch u źródła ruchu: stoi już na polu albo w ręce, albo wychodzi ze stosu.
 function source(s){
   const a=s.from
   if(a.loc&12&&a.loc!==128){
     const k=key(a),r=now.get(k)
     let g=occ.get(k)
     occ.delete(k)
     if(g&&s.c&&g._c!==s.c){g.remove();g=null}
     return g||(r?ghost(s.c,s.was??s.pos,r,a.loc,a.p):null)
   }
   if(a.loc===2){
     const H=hands.get(a.p),item=H&&a.e!=null?H.ent.get(a.e):null
     if(item){
       const i=H.order.indexOf(item)
       if(i>=0)H.order.splice(i,1)
       const g=item.g||(item.at?ghost(s.c,0,item.at):null)
       item.g=null
       if(g&&s.c&&g._c!==s.c){const fresh=ghost(s.c,0,item.at||{x:g._s.x,y:g._s.y,w:unit.w*g._s.k,h:0});g.remove();layout(H,180*factor);return fresh}
       layout(H,180*factor)
       if(g)return g
     }
   }
   const r=spot(a)
   if(!r)return null
   bump(a.p+':'+a.loc,-1)
   if(a.loc!==128)pulse(a.p+':'+a.loc,'go',420*factor)
   const g=ghost(s.c,a.loc===1?0:s.pos,r)
   g._fresh=true
   return g
 }
 function land(g,s,ms){
   const a=s.to,o={...FLY[s.tint==='summon'?'summon':s.how],...(g._fresh?{from:0}:{})}
   g._fresh=false
   g._foe=rival!=null&&a.p===rival&&!!(a.loc&12)&&a.loc!==128
   if(a.loc===128){
     const r=spot(a.host)
     if(r)fly(g,r,ms,{...o,to:0,end:.7})
     after(ms,()=>g.remove())
     return
   }
   if(a.loc&12){
     const k=key(a),r=now.get(k)
     if(!r){fade(g);return}
     const prev=occ.get(k)
     if(prev&&prev!==g)fade(prev)
     occ.set(k,g)
     g.classList.toggle('hiddenCard',!!(s.pos&10)&&!!s.c)
     const tag=g.querySelector('i')
     if(tag&&s.c)tag.textContent=s.pos&10?'SET':tileKind(cardOf(s.c))[0]
     if(!s.c)g.textContent=s.pos&10?'SET':''
     fly(g,r,ms,{...o,deg:lean(s.pos,a.loc,g._foe)})
     return
   }
   if(a.loc===2){
     const H=hands.get(a.p),item=H&&a.e!=null?H.ent.get(a.e):null
     if(item){
       item.g=g;item.at=null
       H.order.push(item)
       const s2=slotOf(H,H.order.length-1)
       item.at=s2
       fly(g,s2,ms,o)
       return
     }
   }
   const zone=a.p+':'+a.loc,r=now.get(zone)
   if(!r){fade(g);return}
   fly(g,r,ms,{...o,to:0,end:.82})
   after(ms*.8,()=>{bump(zone,1);pulse(zone,s.tint,460*factor)})
   after(ms,()=>g.remove())
 }
 function move(s,delay,ms,hop){
   after(delay,()=>{
     const g=source(s)
     if(!g){
       // Źródła nie ma na planszy (np. strefa bez kotwicy): karta pojawia się u celu.
       const r=spot(s.to)
       if(r&&s.to.loc&12&&s.to.loc!==128){const n=ghost(s.c,s.pos,r,s.to.loc,s.to.p);occ.get(key(s.to))?.remove();occ.set(key(s.to),n);play(n,[{opacity:0},{opacity:1}],{duration:ms*.6,easing:'linear'})}
       else if(r){bump(s.to.p+':'+s.to.loc,1);pulse(s.to.p+':'+s.to.loc,s.tint,460*factor)}
       return
     }
     if(s.tint!=='go'&&s.tint!=='summon')g.classList.add('t-'+s.tint)
     const via=s.via&&hop?spot(s.via):null
     if(via){
       const o={deg:g._deg,...(g._fresh?{from:0}:{})}
       g._fresh=false
       fly(g,{x:via.x+via.w*.15,y:via.y+via.h*.15,w:via.w*.7,h:via.h*.7},hop,o)
       after(hop,()=>land(g,s,ms-hop))
     }else land(g,s,ms)
   })
 }
 // Materiał przywołania: przelot do strefy nowego potwora i zniknięcie w niej; na cmentarz / do wygnanych trafia dopiero potem
 // (licznik stosu i pierścień w chwili settle), już bez przelotu. Do ręki albo na pole karta leci dalej zwykłą drogą.
 function gather(s,hop,settle){
   const a=s.to,zone=a.p+':'+a.loc,pile=!(a.loc&12)&&a.loc!==2
   const g=source(s),r=spot(s.via)
   if(!g||!r){if(g)land(g,s,settle);return}
   if(s.tint!=='go'&&s.tint!=='summon')g.classList.add('t-'+s.tint)
   const into={x:r.x+r.w*.2,y:r.y+r.h*.2,w:r.w*.6,h:r.h*.6},o={deg:g._deg,...(g._fresh?{from:0}:{})}
   g._fresh=false
   if(!pile){fly(g,into,hop,o);after(hop,()=>land(g,s,settle-hop));return}
   fly(g,into,hop,{...o,to:0,shrink:.9})
   after(hop,()=>g.remove())
   if(now.has(zone))after(settle,()=>{bump(zone,1);pulse(zone,s.tint==='summon'?'go':s.tint,320*factor)})
 }
 // Efekty korzystają ze współrzędnych warstwy stołu. play() i after() sprzątają też po przerwaniu ruchu.
 const duel=box.querySelector('.duel')
 const duelFx=duel&&!calm&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches
 const spotlight=duelFx&&arenaPick(plan.beats,before,cardOf,arenaPrefs.mode,arenaPrefs.cards)
 const skipScene=e=>{
   if(e.key==='Escape'&&layer.querySelector('.arena-show')){
     e.preventDefault();e.stopPropagation();motionStop()
   }
 }
 async function present(){
   const ms=Math.round(1620*factor)
   const scene=arenaShow(layer,spotlight.step,spotlight.card,ms)
   const area=duel.getBoundingClientRect(),base=layer.getBoundingClientRect()
   const top=Math.max(area.top,0),bottom=Math.min(area.bottom,window.innerHeight)
   if(bottom-top>=220){
     scene.style.top=(top-base.top)+'px'
     scene.style.height=(bottom-top)+'px'
   }
   scene.onclick=motionStop
   window.addEventListener('keydown',skipScene,true)
   await sleep(ms)
   window.removeEventListener('keydown',skipScene,true)
   scene.remove()
 }
 function sigil(r,color,ms,kind,big=false){
   const size=Math.max(42,Math.min(unit.w*2.7,Math.max(r.w,unit.w)*(big?2.55:1.9)))
   const node=mark('duel-sigil fx-'+kind,{x:r.x+r.w/2-size/2,y:r.y+r.h/2-size/2,w:size,h:size},ms)
   node.style.setProperty('--flare',color)
   const ring=el(node,'i',null,'fx-seal'),core=el(node,'i',null,'fx-core')
   const summon=kind==='summon',impact=kind==='hit'
   play(ring,[
     {transform:'scale(.16) rotate(-95deg)',opacity:0},
     {transform:'scale(.87) rotate(-18deg)',opacity:1,offset:.32},
     {transform:'scale(1) rotate(12deg)',opacity:.96,offset:.64},
     {transform:'scale(1.23) rotate(55deg)',opacity:0}
   ],{duration:ms,easing:'linear'})
   play(core,[{opacity:0,transform:'scale(.18)'},{opacity:.9,transform:'scale(.9)',offset:.23},{opacity:0,transform:'scale(1.16)'}],{duration:ms*.86})
   const n=big?20:impact?14:10
   for(let i=0;i<n;i++){
     const spark=el(node,'i',null,'fx-spark')
     const angle=i*360/n+17,rad=size*(.35+.32*((i*7)%11)/10)
     const path=(distance,scale)=>'rotate('+angle+'deg) translateX('+distance+'px) scaleX('+scale+')'
     play(spark,[{transform:path(summon?rad:0,.2),opacity:0},
       {transform:path(rad*.47,1),opacity:1,offset:.36},
       {transform:path(rad*(summon?.13:1.12),.12),opacity:0}],
       {duration:ms*.77,delay:ms*(i%4)*.045,easing:'ease-out'})
   }
   if(summon){
     const column=el(node,'i',null,'fx-column')
     play(column,[{opacity:0,transform:'scale(.3,0)'},{opacity:.86,transform:'scale(1,1)',offset:.52},{opacity:0,transform:'scale(1.15,.85)'}],{duration:ms,easing:'ease-in-out'})
     // Przy lądowaniu pierścień rozchodzi się po powierzchni pola.
     const wave=el(node,'i',null,'fx-seal')
     play(wave,[{opacity:0,transform:'scale(.15,.06)'},{opacity:1,transform:'scale(.65,.28)',offset:.25},{opacity:0,transform:'scale(1.55,.65)'}],{duration:ms*.47,delay:ms*.53,easing:'ease-out'})
   }
 }
 function strike(a,r,ms){
   const x=a.x+a.w/2,y=a.y+a.h/2,dx=r.x+r.w/2-x,dy=r.y+r.h/2-y
   const length=Math.hypot(dx,dy),angle=Math.atan2(dy,dx)
   const route=mark('duel-strike',{x,y:y-2,w:length,h:4},ms)
   route.style.transform='rotate('+angle+'rad)'
   const slash=el(route,'i')
   play(slash,[{transform:'scaleX(0)',opacity:0},{transform:'scaleX(.18)',opacity:.75,offset:.23},
     {transform:'scaleX(1)',opacity:1,offset:.49},{transform:'scaleX(1)',opacity:0}],{duration:ms*.92,easing:'linear'})
   for(const side of [-1,1]){
     const trail=el(route,'b')
     play(trail,[{transform:'translate(0,0)',opacity:0},
       {transform:'translate('+length*.26+'px,'+side*13+'px)',opacity:1,offset:.53},
       {transform:'translate('+length*.76+'px,0)',opacity:0}],{duration:ms*.46,delay:ms*.14})
   }
   after(ms*.43,()=>sigil(r,'#ff9947',ms*.56,'hit'))
 }
 function burst(s,ms){
   const r=spot(s.at)
   if(!r)return
   const color=tileKind(cardOf(s.c))[1],big=['link','synchro','xyz','fusion','ritual'].includes(s.how)
   const n=mark('mo-burst h-'+s.how+(big?' big':''),r,ms)
   n.style.setProperty('--tile',color)
   // Strzałki Link wyskakują po kolei wokół karty (kierunek na ekranie: karta drugiej strony jest obrócona).
   for(const [i,link] of (s.links||[]).entries()){
     const turn=MOTION_TURN[link.at||link.d],rad=turn*Math.PI/180
     const cx=r.x+r.w/2+Math.sin(rad)*(r.w/2+3)*(turn%90?1.02:1),cy=r.y+r.h/2-Math.cos(rad)*(r.h/2+3)*(turn%90?1.02:1)
     const arrow=mark('mo-arrow',{x:cx-7,y:cy-10,w:0,h:0},ms)
     arrow.style.setProperty('--tile',color)
     arrow.style.transform='rotate('+turn+'deg)'
     arrow.style.animationDelay=Math.round(i*ms*.06)+'ms'
     const zone=link.to&&now.get(key(link.to))
     if(zone)mark('mo-zone',zone,ms).style.setProperty('--tile',color)
   }
 }
 function position(s,ms){
   const k=key(s.at),r=now.get(k),g=occ.get(k)
   if(!r)return
   if(!g){pulse(k,'go',ms);return}
   if(calm){
     const fresh=ghost(s.c,s.pos,r,s.at.loc,s.at.p)
     occ.set(k,fresh);fade(g,ms*.4)
     play(fresh,[{opacity:0},{opacity:1}],{duration:ms*.5,easing:'linear'})
     return
   }
   if(s.flip||!!(s.prev&10)!==!!(s.pos&10)){
     // Odkrycie albo zakrycie: karta obraca się wokół pionowej osi i wraca drugą stroną.
     play(g,[{transform:P(g._s,g._deg,1)},{transform:P(g._s,g._deg,.02)}],{duration:ms*.3,easing:'ease-in'})
     after(ms*.3,()=>{
       const fresh=ghost(s.c,s.pos,r,s.at.loc,s.at.p)
       g.remove();occ.set(k,fresh)
       play(fresh,[{transform:P(fresh._s,fresh._deg,.02)},{transform:P(fresh._s,fresh._deg,1)}],{duration:ms*.35,easing:'ease-out'})
     })
     return
   }
   // Zmiana ATK/DEF: karta obraca się do nowej pozycji i w niej zostaje, jak na planszy pod warstwą.
   const d0=g._deg||0,d1=lean(s.pos,s.at.loc,g._foe)
   g._deg=d1
   after(ms*.3,()=>tone(g))
   play(g,[{transform:P(g._s,d0)},{transform:P(g._s,d1)}],{duration:ms*.6})
 }
 function attack(s,ms){
   const g=occ.get(key(s.from)),a=now.get(key(s.from))
   let r=s.to?now.get(key(s.to)):null
   if(!r){
     const n=lpNode(1-s.p),base=box.getBoundingClientRect()
     if(n){const q=n.getBoundingClientRect();r={x:q.left-base.left,y:q.top-base.top,w:q.width,h:q.height}}
   }
   if(!a)return
   mark('mo-ring t-chain',a,ms*.6)
   if(!r)return
   if(duelFx)strike(a,r,ms)
   after(ms*.45,()=>mark('mo-ring t-destroy',r,ms*.5,3))
   if(!g||calm)return
   const here=g._s,cx=r.x+r.w/2-unit.w*here.k/2,cy=r.y+r.h/2-unit.h*here.k/2
   const hit={x:here.x+(cx-here.x)*.72,y:here.y+(cy-here.y)*.72,k:here.k},back={x:here.x-(cx-here.x)*.06,y:here.y-(cy-here.y)*.06,k:here.k}
   const d=g._deg||0
   play(g,[{transform:P(here,d)},{transform:P(back,d),offset:.2},{transform:P(hit,d),offset:.5},{transform:P(here,d)}],{duration:ms*.9,easing:'cubic-bezier(.5,0,.3,1)'})
 }
 function life(s,ms){
   const n=lpNode(s.p)
   if(!n)return
   const gain=s.to>s.from,base=box.getBoundingClientRect(),q=n.getBoundingClientRect()
   n.classList.add(gain?'mo-gain':'mo-loss')
   const d=document.createElement('span')
   d.className='mo-delta'+(gain?' gain':'');d.textContent=(gain?'+':'−')+Math.abs(s.to-s.from)
   d.style.left=(q.left-base.left)+'px';d.style.top=(q.bottom-base.top+2)+'px'
   d.style.setProperty('--mo-ms',Math.round(ms)+'ms')
   layer.append(d)
   const ticks=calm?1:10
   for(let i=1;i<=ticks;i++)after(ms*.7*i/ticks,()=>{n.textContent=Math.round(s.from+(s.to-s.from)*i/ticks)})
   after(ms,()=>{n.classList.remove('mo-gain','mo-loss');d.remove()})
 }
 function run(b,ms){
   hooks.row?.(b.row??null)
   soundBeat(b)
   const moves=b.steps.filter(s=>s.k==='move'),calls=b.steps.filter(s=>s.k==='summon')
   const lead=b.steps.some(s=>s.k==='chain')&&moves.length?ms*.3:0
   // Przywołanie z materiałami: materiały zbiegają się w miejsce przywołania, potem wchodzi potwór z akcentem.
   const mats=calls.length?moves.filter(s=>s.via||s.to.loc===128):[]
   const tint=moves.find(s=>!mats.includes(s))?.tint||b.steps.find(s=>s.k==='negate')&&'negate'||b.steps.find(s=>s.k==='chain')&&'chain'||'go'
   if(b.label){const r=spot(b.at);if(r)say(b.label,r,ms,tint)}
   let landed=lead+(ms-lead)*.62
   for(const s of moves){
     if(mats.includes(s))s.to.loc===128?move(s,0,ms*.42):s.via?after(0,()=>gather(s,ms*.4,ms*.78)):move(s,0,ms*.8)
     else if(mats.length){move(s,ms*.3,ms*.4);landed=ms*.7}
     else move(s,lead,(ms-lead)*.62)
   }
   for(const s of b.steps){
     if(s.k==='summon'){
       const r=spot(s.at)
       if(duelFx&&r){
         const big=['fusion','synchro','xyz','link','ritual'].includes(s.how)
         sigil(r,big?tileKind(cardOf(s.c))[1]:'#ffd373',ms,'summon',big)
       }
       after(moves.length?landed*.92:0,()=>burst(s,Math.max(260,ms-landed)))
     }
     else if(s.k==='chain'){
       const r=spot(s.at)
       if(duelFx&&r)sigil(r,'#73f4e3',ms,'effect')
       if(r)mark('mo-ring t-chain',r,Math.max(300,lead||ms*.8),2)
       if(s.num){badge(s);if(s.brief)after(ms,()=>{badges.get(s.cl)?.remove();badges.delete(s.cl)})}
     }else if(s.k==='solve'||s.k==='negate'){
       const r=spot(s.at),n=badges.get(s.cl)
       if(r)mark(s.k==='negate'?'mo-negate':'mo-ring t-go',r,ms*.9,s.k==='negate'?0:2)
       if(n){n.classList.add(s.k==='negate'?'off':'on');after(ms*.9,()=>{n.remove();badges.delete(s.cl)})}
     }else if(s.k==='target'){
       const from=spot(s.from),svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
       svg.setAttribute('class','mo-lines');svg.style.setProperty('--mo-ms',Math.round(ms)+'ms')
       for(const t of s.to){
         const r=spot(t)
         if(!r)continue
         mark('mo-ring t-target',r,ms,3)
         if(!from)continue
         const l=document.createElementNS('http://www.w3.org/2000/svg','line')
         l.setAttribute('x1',from.x+from.w/2);l.setAttribute('y1',from.y+from.h/2);l.setAttribute('x2',r.x+r.w/2);l.setAttribute('y2',r.y+r.h/2)
         svg.append(l)
       }
       layer.append(svg)
       after(ms,()=>svg.remove())
     }else if(s.k==='pos')position(s,ms*.9)
     else if(s.k==='attack')attack(s,ms)
     else if(s.k==='lp')life(s,ms*.9)
     else if(s.k==='turn'||s.k==='phase'||s.k==='banner'){
       const text=s.text||hooks.banner?.(s)
       if(text)banner(text,ms)
     }else if(s.k==='appear'){
       const r=spot(s.at)
       if(!r)continue
       if(s.at.loc&12){
         const g=ghost(s.c,s.pos,r,s.at.loc,s.at.p),k=key(s.at)
         occ.get(k)?.remove();occ.set(k,g)
         play(g,[{opacity:0},{opacity:1}],{duration:ms*.6,easing:'linear'})
       }else if(s.at.loc===2&&hands.get(s.at.p)?.ent.get(s.at.e)){
         const H=hands.get(s.at.p),item=H.ent.get(s.at.e)
         H.order.push(item);item.at=slotOf(H,H.order.length-1);item.g=ghost(s.c,0,item.at)
         play(item.g,[{opacity:0},{opacity:1}],{duration:ms*.6,easing:'linear'})
       }else{bump(s.at.p+':'+s.at.loc,1);pulse(s.at.p+':'+s.at.loc,'go',ms*.8)}
     }else if(s.k==='vanish'){
       if(s.at.loc&12){const k=key(s.at),g=occ.get(k);occ.delete(k);if(g)fade(g,ms*.6)}
       else if(s.at.loc===2&&hands.get(s.at.p)?.ent.get(s.at.e)){
         const H=hands.get(s.at.p),item=H.ent.get(s.at.e),i=H.order.indexOf(item)
         if(i>=0)H.order.splice(i,1)
         if(item.g)fade(item.g,ms*.5)
         item.g=null;layout(H,ms*.5)
       }else{bump(s.at.p+':'+s.at.loc,-1);pulse(s.at.p+':'+s.at.loc,'go',ms*.8)}
     }else if(s.k==='pulse')pulse(s.at.p+':'+s.at.loc,'go',ms*.8)
   }
 }
 // Przerwanie z zewnątrz (stop) nie zostawia czekających materiałów; tylko naturalny koniec animacji.
 const stop=()=>finish()
 function finish(natural){
   if(dead)return
   dead=true
   for(const [t,r] of waits){clearTimeout(t);r()}
   waits.clear()
   for(const a of anims)try{a.cancel()}catch{}
   if(natural===true&&waiting.length){
     motionDrop()
     motionKeep=document.createElement('div')
     motionKeep.className='motion';motionKeep.setAttribute('aria-hidden','true')
     motionKeep.style.setProperty('--mo-w',unit.w.toFixed(1)+'px')
     motionKeep.append(...waiting)
     box.append(motionKeep)
   }
   layer.remove()
   for(const n of held)n.classList.remove('mo-hold')
   for(const [n,text] of restore){n.textContent=text;n.classList.remove('mo-gain','mo-loss')}
   hooks.row?.(null)
   if(motionRun?.finish===stop)motionRun=null
   try{hooks.end?.()}catch{}
   release()
 }
 ;(async()=>{
   // Jedna klatka na narysowanie planszy z duchami na miejscach sprzed ruchu.
   await sleep(30)
   for(const group of motionTiming(plan.beats,factor,hooks.cap||7000)){
     if(dead)return
     for(const b of group.beats)run(b,group.ms)
     const pause=group.ms+(calm?40:70*factor)
     if(spotlight&&group.beats.includes(spotlight.beat)){
       await sleep(group.ms*.55)
       if(dead)return
       await present()
     }else await sleep(pause)
   }
   if(dead)return
   // Ręka układa się w kolejności ze stanu końcowego, zanim warstwa zniknie.
   let moved=false
   for(const H of hands.values()){
     const final=[...H.ent.values()].filter(x=>x.e.a!=null&&(x.node||x.g)).sort((a,b)=>a.e.a-b.e.a)
     H.order=final
     final.forEach((item,i)=>{
       // Miejsce końcowe to położenie prawdziwego kafelka, żeby zdjęcie warstwy niczego nie przesunęło.
       const s=now.get(H.p+':2:'+item.e.a)||slotOf(H,i)
       if(!item.at||Math.abs(item.at.x-s.x)>.5||Math.abs(item.at.y-s.y)>.5)moved=true
       seat(H,item,i,170*factor,s)
     })
   }
   if(moved)await sleep(180*factor)
   finish(true)
 })().catch(error=>{finish(false);console.warn('Przerwano animację planszy',error)})
 return {finish:stop,done}
}
window.addEventListener('resize',()=>{motionStop();motionDrop()})
