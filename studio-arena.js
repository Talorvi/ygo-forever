// Prezentacje na arenie korzystają wyłącznie z jawnych kroków i lokalnych obrazków.
const ARENA_KEY='tcg.arena.presentation'
const arenaPrefs={mode:'key',cards:{}}
try{
 const saved=JSON.parse(localStorage.getItem(ARENA_KEY)||'{}')
 if(['key','all','off'].includes(saved.mode))arenaPrefs.mode=saved.mode
 if(saved.cards&&typeof saved.cards==='object'&&!Array.isArray(saved.cards))arenaPrefs.cards=saved.cards
}catch{}
function arenaSave(){
 try{localStorage.setItem(ARENA_KEY,JSON.stringify(arenaPrefs))}catch{toast('Ustawienie prezentacji tylko w tej sesji')}
}
function arenaSettings(parent){
 const wrap=el(parent,'label','PREZENTACJE','arenaset')
 const s=select(wrap,[['key','kluczowe karty'],['all','wszystkie karty'],['off','wyłączone']],'Prezentacje kart na arenie')
 s.value=arenaPrefs.mode
 s.onchange=()=>{arenaPrefs.mode=s.value;arenaSave();motionStop()}
 s.title='W panelu karty możesz wybrać, które karty są kluczowe. Prezentacje wymagają włączonych animacji.'
}
export function arenaKey(card){
 const t=card.type
 if(t&1)return !(t&0x4000)&&((t&0x4000000?card.level>=3:t&0x800000?card.level>=4:card.level>=7)||card.attack>=2500||!!(t&0x80))
 return !!(t&(0x80000|0x100000|0x80))||/\b(Fusion Summon|Ritual Summon)\b/i.test(card.text||'')
}
// Nie powtarzaj pokazu przy rozwiązywaniu łańcucha ani przy kolejnym użyciu odkrytego czaru.
export function arenaPick(beats,before,lookup,mode,overrides={}){
 if(mode==='off')return null
 let pick=null
 for(const beat of beats)for(const step of beat.steps){
   const {k,c,at}=step
   if(!c||!at||!(k==='summon'||k==='chain'))continue
   if(k==='summon'&&(at.loc!==4||beat.steps.some(s=>s.k==='move'&&s.c===c&&s.to?.loc===4&&s.to.seq===at.seq&&(s.pos&10))))continue
   const card=lookup(c)
   if(!card||mode!=='all'&&!(overrides[c]??arenaKey(card)))continue
   if(k==='chain'){
     if(!(card.type&6)||at.loc!==8)continue
     const prev=before?.sides?.[at.p]?.s?.[at.seq]
     if(prev?.[0]===c&&!(prev[1]&10))continue
   }else if(!(card.type&1))continue
   const weight=(overrides[c]?100:0)+(k==='summon'?20:0)+(card.level||0)
   if(!pick||weight>pick.weight)pick={beat,step,card,weight}
 }
 return pick
}
export function arenaDetails(card){
 const t=card.type,lv=card.level||0,stat=n=>Number.isFinite(n)&&n>=0?String(n):'?'
 if(t&6){
   const sub=t&0x80000?'polowy':t&0x10000?'szybki':t&0x40000?'wyposażenia':t&0x80?'rytualny':t&0x20000?'ciągły':'zwykły'
   return t&2?{kind:'Czar',sub,color:'#60ffce'}:{kind:'Pułapka',sub:t&0x100000?'kontrująca':t&0x20000?'ciągła':'zwykła',color:'#ff75b1'}
 }
 const link=t&0x4000000,rank=t&0x800000
 const [kind,color]=link?['Link','#64d9ff']:rank?['Xyz','#c2adff']:t&0x2000?['Synchro','#bdf9ff']:t&64?['Fuzja','#eb94ff']:t&0x80?['Rytuał','#84acff']:['Potwór','#ffbc65']
 return {kind,color,scale:(link?'LINK–':rank?'Ranga ':'Poziom ')+lv,stars:link?0:Math.min(lv,13),rank:!!rank,atk:stat(card.attack),def:link?null:stat(card.defense)}
}
function arenaControls(side,id,card){
 const tools=el(side,'div',null,'arena-tools')
 const preview=button(tools,'Podgląd na arenie',()=>arenaPreview(id,card),'plain')
 preview.title='Pokaż prezentację tej karty'
 const choose=el(tools,'label',null,'check')
 const flag=el(choose,'input');flag.type='checkbox'
 flag.checked=arenaPrefs.cards[id]??arenaKey(card)
 choose.append(' Kluczowa karta')
 choose.title='Pokazuj tę kartę przy przywołaniu lub aktywacji na arenie. Ustawienie dotyczy obu graczy.'
 flag.onchange=()=>{
   if(flag.checked===arenaKey(card))delete arenaPrefs.cards[id]
   else arenaPrefs.cards[id]=flag.checked
   arenaSave()
 }
}
function arenaImage(frame,id,card){
 const sources=[]
 const add=(url,whole=false)=>{if(url)sources.push({url,whole})}
 add(art.illustrations.get(id))
 add(dirImage(id,['art']))
 add(photos.get(id),true)
 add(dirImage(id,['full','small']),true)
 if(art.cropped.has(id))add('/img/cropped/'+id+'.jpg')
 if(art.full.has(id))add('/img/full/'+id+'.jpg',true)
 if(art.small.has(id))add('/img/small/'+id+'.jpg',true)
 const img=el(frame,'img')
 img.alt=''
 const next=()=>{
   const src=sources.shift()
   if(!src){img.remove();return}
   img.className=src.whole?'arena-sheet'+(card.type&0x1000000?' pendulum':''):''
   img.src=src.url
 }
 img.onerror=next
 img.onload=()=>{
   if(img.naturalHeight<=img.naturalWidth*1.1)img.className=''
   frame.classList.add('loaded')
 }
 next()
}
function arenaShow(parent,step,card,ms,preview=false){
 const info=arenaDetails(card),id=step.c
 const scene=el(parent,'div',null,'arena-show')
 scene.style.setProperty('--ac',info.color)
 scene.style.setProperty('--duration',ms+'ms')
 const sky=el(scene,'div',null,'arena-sky')
 const orbit=el(sky,'div',null,'arena-orbit')
 for(let i=0;i<4;i++)el(orbit,'i')
 for(let i=0;i<22;i++){
   const ray=el(sky,'i',null,'arena-ray')
   ray.style.setProperty('--turn',i*137.5+'deg')
   ray.style.setProperty('--offset',(i%5)*.045)
   ray.style.setProperty('--reach',26+(i*11)%24+'cqmin')
 }
 const frame=el(sky,'div',null,'arena-figure')
 el(frame,'span',card.name.split(/[-\s]+/).filter(Boolean).map(s=>s[0]).slice(0,3).join(''),'arena-mark')
 arenaImage(frame,id,card)
 const title=el(scene,'div',null,'arena-title')
 const action=step.k==='chain'?'Aktywacja':step.how==='flip'?'Odkrycie':'Przywołanie'
 const detail=info.scale?'  ·  '+info.kind:step.cl?'  ·  Ogniwo '+step.cl:''
 el(title,'div',(preview?'':step.at.p?'Ty  /  ':'AI  /  ')+action+detail,'arena-type')
 const name=el(title,'div',card.name,'arena-name')
 trBind(name,id,item=>{
   name.textContent=item?.name||card.name
   name.classList.toggle('long',name.textContent.length>42)
 })
 if(info.scale){
   const stats=el(title,'div',null,'arena-stats')
   const scale=el(stats,'span',info.scale,'arena-scale')
   if(info.stars){
     const stars=el(scale,'span','★'.repeat(info.stars),info.rank?'rank':'')
     stars.setAttribute('aria-hidden','true')
   }
   for(const [key,val] of [['ATK',info.atk],['DEF',info.def]])if(val!=null){
     const pair=el(stats,'span',key)
     el(pair,'b',val)
   }
 }else el(title,'div',info.kind+' '+info.sub,'arena-class')
 el(scene,'span',preview?'Zamknij   ×':'Pomiń   ›','arena-skip')
 return scene
}
function arenaPreview(id,card){
 const dialog=el(document.body,'dialog',null,'arena-demo')
 dialog.setAttribute('aria-label','Prezentacja karty '+card.name)
 const scene=arenaShow(dialog,{c:id,k:card.type&1?'summon':'chain'},card,2100,true)
 dialog.onclick=()=>dialog.close()
 dialog.onclose=()=>dialog.remove()
 dialog.onkeydown=e=>{e.stopPropagation();if(e.key===' '||e.key==='Enter'){e.preventDefault();dialog.close()}}
 dialog.showModal()
 scene.tabIndex=0
 scene.focus()
}
