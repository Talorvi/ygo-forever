"use client"
import {useEffect,useRef,useState} from "react"
import {MoreHorizontal,List,LayoutGrid,Plus,KeyRound,Copy,Check,LockKeyhole,ArrowUpFromLine,Layers,ChevronRight,Download,X,Monitor,BookOpen,Trash2,RefreshCw,Shield,DoorOpen,Swords,ChevronDown,Flame,Orbit,Crown,Skull,Feather,Shell,Zap,Hexagon,Search,Pencil,Eye} from 'lucide-react'
import profileIndex from './profile-index.json'
import {profileRich} from './profile-rich.js'
import starter from '../lib/starter.json'
import presets from '../lib/presets.json'
const symbols=[Crown,Orbit,Flame,Feather,Zap,Skull,Shell,Hexagon]
const colors=['#73d7bd','#ffca78','#ff9273','#bc9bf2','#78baff','#c0c6d1','#fbabcb','#a7d987']
const format=s=>s?.match(/.{1,4}/g)?.join(' ')||''
const counts=d=>d.list.split(/#main|#extra|!side/).slice(1).map(s=>s.trim().split(/\s+/).filter(Boolean).length)
async function post(a){
 const r=await fetch('/api/arena',{method:'POST',headers:{'Content-Type':'application/json','x-arena':'1'},body:JSON.stringify(a)})
 if(!r.headers.get('content-type')?.includes('application/json'))throw Error('Sesja wygasła. Odśwież stronę i zaloguj się.')
 const v=await r.json()
 if(!r.ok)throw Object.assign(Error(v.error),{status:r.status})
 return v
}
function Back({side=0}){
 return <div className={'back b'+side}><svg viewBox="0 0 170 248" fill="none" stroke="currentColor">
 {[6,11,16].map(x=><rect key={x} x={x} y={x} width={170-x*2} height={248-x*2} rx="3" opacity={x===11?1:.42}/>)}
 <g transform="translate(85 124)">{Array.from({length:24},(_,i)=><path key={i} d="M0 -65 10 -30 0 -18 -10 -30Z" transform={'rotate('+15*i+')'} opacity=".65"/>)}
 {[16,37,48,53,60].map(r=><circle key={r} r={r}/>)}{[0,90,180,270].map(x=><path key={x} transform={'rotate('+x+')'} d="M0 -83 10 -11 0 0 -10 -11Z" fill="#121e2c"/>)}<path d="M0 -29 17 0 0 29 -17 0Z" fill="currentColor"/><path d="M0 -18 9 0 0 18 -9 0Z" fill="#12212e"/>
 </g>{[0,180].map(x=><path key={x} transform={'rotate('+x+' 85 124)'} d="M16 60 59 16 M111 16 154 60 M16 42 42 16 M127 16 154 42 M85 19 92 29 85 39 78 29Z"/>)}</svg></div>
}
function Emblem({idx}){
 const Icon=symbols[idx%8]
 return <div className="emblem" style={{'--tone':colors[idx%8]}}><Icon strokeWidth={1.45}/></div>
}
function Dialog({title,close,children}){
 const ref=useRef(null)
 useEffect(()=>{const d=ref.current;d.showModal();return ()=>d.close()},[])
 return <dialog ref={ref} aria-label={title} onCancel={e=>{e.preventDefault();e.stopPropagation();close()}} onClick={e=>{if(e.target===ref.current)close()}}><div className="pad"><div className="spread"><h2>{title}</h2><button aria-label="Zamknij" className="plain" onClick={close}><X/></button></div>{children}</div></dialog>
}
function useCardTranslation(code,pref,expanded){
 const [item,setItem]=useState(null),[message,notify]=useState('')
 const lang=pref.lang
 useEffect(()=>{
  let active=true
  notify('');setItem(null)
  if(!expanded||!pref.on)return
  const stop=new AbortController()
  fetch('/api/translations',{method:'POST',signal:stop.signal,headers:{'Content-Type':'application/json','x-arena':'1'},body:JSON.stringify({op:'card',lang,code:Number(code)})})
   .then(r=>{if(!r.ok)throw Error();return r.json()})
   .then(r=>{if(active){setItem(r.item?{...r.item,lang}:null);if(!r.item)notify('Brak tłumaczenia · oryginał')}})
   .catch(()=>{if(active)notify('Nie udało się odświeżyć tłumaczenia.')})
  return ()=>{active=false;stop.abort()}
 },[expanded,code,pref.on,lang])
 const shown=pref.on&&item?.lang===lang?item:null
 return [shown,message]
}
function useCardPreference(scope){
 const key=scope+':tcg15.translate'
 const read=()=>{
  try{const p=JSON.parse(localStorage.getItem(key));if(typeof p?.lang==='string')return p}catch{}
  return {lang:'pl',on:true}
 }
 const [pref,setPref]=useState(read)
 useEffect(()=>{
   function sync(e){if(e.key===key)setPref(read())}
   window.addEventListener('storage',sync)
   return ()=>window.removeEventListener('storage',sync)
 },[key])
 function toggle(){
  const next={...pref,on:!pref.on}
  setPref(next);localStorage.setItem(key,JSON.stringify(next))
 }
 return [pref,toggle]
}
function DeckActions({d,open,remove,busy,create}){
 return <div className="deckActions">
  {d.style&&<button onClick={()=>open('edit',d)}><Copy/>Edytuj kopię</button>}
  <button onClick={()=>open('combo',d)}><Search/>Szukaj combo</button>
  <button onClick={()=>open('art',d)}><Download/>Pobierz obrazki kart</button>
  <a className="btn" href={'data:text/plain;charset=utf-8,'+encodeURIComponent(d.list)} download={d.name+'.ydk'}><Download/>Eksportuj YDK</a>
  {!d.style&&!d.studioOnly&&<button onClick={create}><Swords/>Utwórz pokój</button>}
  {!d.style&&<button className="plain red" disabled={busy} onClick={remove}><Trash2/>Usuń talię</button>}
 </div>
}
function YdkImport({onSave,busy}){
 const [name,setName]=useState(''),[list,setList]=useState('')
 return <form onSubmit={e=>{e.preventDefault();onSave({name,list})}}>
 <label className="file"><ArrowUpFromLine/>Wczytaj plik YDK<input type="file" accept=".ydk,.txt" onChange={async e=>{const f=e.target.files?.[0];if(f){setList(await f.slice(0,17000).text());if(!name)setName(f.name.replace(/\.ydk$/i,''))}}}/></label>
 <label>Nazwa talii<input required maxLength={60} value={name} onChange={e=>setName(e.target.value)}/></label>
 <label>Lista kart w formacie YDK<textarea rows={9} required placeholder={'#main\n…\n#extra\n…\n!side'} value={list} onChange={e=>setList(e.target.value)}/></label>
 <p className="note">TCG lub Genesys • 40–60 kart w Main, do 15 w Extra i Side. Kopia pozostaje prywatna.</p>
 <div className="spread"><span/><button disabled={busy} className="gold">Zapisz w moich taliach</button></div></form>
}
const modeText=r=>r.ruleset==='genesys'?'Genesys · '+r.cap+' pkt · lista '+r.date:'TCG'
function Setup({join,all,selected,nick,onStart,busy,date}){
 const initial=all.find(d=>d.id===selected)
 const [solo,setSolo]=useState(false),[mode,setMode]=useState(initial?.tcg===false?'genesys':'tcg')
 const [limit,setLimit]=useState(String(initial?.tcg===false?Math.max(100,initial.points):100))
 const [key,setKey]=useState(''),[invite,setInvite]=useState(null),[notice,setNotice]=useState('')
 const code=key.toUpperCase().replace(/[-\s]/g,'')
 useEffect(()=>{
  if(!join||code.length!==12)return
  setInvite(null)
  let active=true
  post({op:'rules',code}).then(r=>{if(active)setInvite({...r,code})}).catch(e=>{if(active)setNotice(e.message)})
  return ()=>{active=false}
 },[code,join])
 const rules=join?(invite?.code===code?invite:null):{ruleset:mode,cap:limit===''?-1:Number(limit),date}
 const genesys=rules?.ruleset==='genesys'
 const eligible=rules?all.filter(d=>genesys?d.points!=null&&d.points<=rules.cap:d.tcg&&d.id!==starter.id):[]
 const chosen=eligible.find(d=>d.id===selected)||eligible[0]
 const options=eligible.map(d=><option key={d.id} value={d.id}>{d.name}{genesys?' · '+d.points+' pkt':''}</option>)
 return <form onSubmit={e=>{e.preventDefault();if(!chosen)return;const p=Object.fromEntries(new FormData(e.target));onStart({...p,...rules,first:Number(p.first),op:join?'join':'create',solo})}}>
 {join?<><label>Klucz zaproszenia<input name="code" value={key} onChange={e=>{setKey(e.target.value);setNotice('')}} autoFocus autoComplete="off" maxLength={18} placeholder="XXXX XXXX XXXX" required/></label>
 <p role="status">{notice||(rules?modeText(rules):code.length===12?'Sprawdzam format…':'Wpisz klucz, aby zobaczyć format i zgodne talie.')}</p></>:
 <><label>Format pojedynku<select value={mode} onChange={e=>setMode(e.target.value)}><option value="tcg">TCG</option><option value="genesys">Genesys</option></select></label>
 {genesys&&<><label>Limit punktów<input type="number" min="0" step="1" required value={limit} onChange={e=>setLimit(e.target.value)}/></label>
 <p className="note">Lista {date} · Punkty z Main, Extra i Side. Bez Link i Pendulum. Obaj gracze mają po pięć stref potworów.</p></>}</>}
 <label>Pseudonim przy stole<input name="nick" defaultValue={nick} maxLength={22} required/></label>
 {rules&&(chosen?<label>Twoja talia<select key={rules.ruleset+chosen.id} name="deck" defaultValue={chosen.id}>{options}</select></label>:<p role="alert">Brak zgodnej talii. {join?'Przygotuj talię w edytorze.':'Zmień limit lub przygotuj talię w edytorze.'}</p>)}
 {genesys&&initial&&chosen&&initial.id!==chosen.id&&<small>{initial.name} · {initial.points==null?'talia nie spełnia zasad Genesys':initial.points+' pkt, powyżej limitu'}. Wybierz zgodną talię z listy.</small>}
 {!join&&<><label>Kto zaczyna<select name="first"><option value="-1">Losowanie</option><option value="0">Gospodarz</option><option value="1">Gość</option></select></label>
 <label className="tick"><input type="checkbox" checked={solo} onChange={e=>setSolo(e.target.checked)}/>Próba solo • steruję obiema stronami</label>
 {solo&&chosen&&<label>Talia drugiej strony<select key={rules.ruleset+chosen.id} name="second" defaultValue={eligible.find(d=>d.id!==chosen.id)?.id||chosen.id}>{options}</select></label>}</>}
 <p className="note">{join?'Dołączaj do zaufanych osób. Komputer gospodarza przetwarza obie talie i ukryte karty.':'Twój komputer prowadzi grę. Pozostaw kartę przeglądarki otwartą. Po odświeżeniu możesz wrócić do pokoju.'}</p>
 <button className="gold wide" disabled={busy||!chosen}>{join?'Dołącz do pojedynku':solo?'Rozpocznij próbę':'Utwórz pokój'}</button></form>
}
function Game({r,action,exit,error,busy,retry,onFail}){
 const frame=useRef(null),[ready,markReady]=useState(false),[copied,copy]=useState(false)
 const send=(reset=false)=>{
  if(!r.view||r.stage==='sync')return
  const {job,...safe}=r
  frame.current?.contentWindow?.postMessage({channel:'tcg-parent',room:safe,reset},location.origin)
 }
 useEffect(()=>{
  const receive=e=>{
   if(e.origin!==location.origin||!frame.current||e.source!==frame.current.contentWindow||e.data?.channel!=='tcg-table')return
   const {op,rev,pick,indices,declare,target,message}=e.data
   if(op==='loaded'){markReady(true);send();return}
   if(op==='fail'){onFail(message);return}
   if(op==='leave'){exit();return}
   if(busy||rev!==r.rev)return
   if(op==='resign')action('resign')
   if(op==='move')action('move',{pick,indices,declare,target})
  }
  window.addEventListener('message',receive)
  if(ready)send()
  return ()=>window.removeEventListener('message',receive)
 },[r.rev,r.stage,ready,busy])
 if(r.stage==='wait')return <main className="game">
 <div className="spread"><button className="plain" onClick={exit}>‹ Powrót</button><button onClick={()=>action('close')}>Zamknij pokój</button></div>
 {error&&<div role="alert">{error}</div>}
 <section className="wait"><div className="halo"><Back/></div><h2>Zaproś drugą osobę</h2><strong>{modeText(r)}</strong><p>Przekaż klucz osobie, która ma dostęp do strony.</p>
 <h1>{format(r.code)}</h1><button className="gold" onClick={async()=>{try{await navigator.clipboard.writeText(r.code);copy(true)}catch{prompt('Skopiuj klucz',r.code)}}}>{copied?<Check/>:<Copy/>}{copied?'Skopiowano':'Kopiuj klucz'}</button>
 <p className="note">Czekam na gracza do {new Date(r.expires).toLocaleTimeString('pl',{hour:'2-digit',minute:'2-digit'})}. Pozostaw otwartą kartę.</p></section></main>
 return <div className="online">
 <iframe title="Pojedynek online" ref={frame} src="/studio.html#online"/>
 {(!ready||!r.view||error)&&<div className="loading"><h2>{error||(!ready?'Wczytuję stół…':r.owner?'Uruchamiam silnik…':'Czekam na gospodarza…')}</h2>
 {error&&<button onClick={()=>{send(true);retry()}}>Ponów</button>}
 <button onClick={exit}>Wróć do pokoi</button></div>}
 </div>
}

function ProfileSection({text}){
 const ref=useRef(null)
 useEffect(()=>{
  if(!ref.current)return
  ref.current.replaceChildren()
  profileRich(ref.current,text)
 },[text])
 if(!text?.trim())return null
 return <div ref={ref}/>
}
function GalleryFace({code,card,variant,url,shown}){
 const ref=useRef(null)
 const [failed,fail]=useState(false)
 useEffect(()=>{
  let live=true,cleanup
  fail(false)
  import('./gallery-face.js').then(({renderFace})=>{
   if(live)cleanup=renderFace(ref.current,code,card,variant,url,shown)
  }).catch(()=>{if(live)fail(true)})
  return ()=>{live=false;cleanup?.()}
 },[code,card,variant,url,shown])
 return <><div className="galleryFace zoom" ref={ref}/>{failed&&<p role="alert">Nie udało się wyświetlić ramki. Wybierz skan karty.</p>}</>
}
function GalleryCard({code,card,scope,close}){
 const [pref,toggle]=useCardPreference(scope)
 const [shown,message]=useCardTranslation(code,pref,true)
 const key=scope+':tcg15.card2'
 const [mode,setMode]=useState(()=>{
  try{
   const p=JSON.parse(localStorage.getItem(key))
   if(p?.on)return p.v===3&&['A','C'].includes(p.variant)?p.variant:'B'
  }catch{}
  return 'scan'
 })
 function changeMode(value){
  setMode(value)
  try{localStorage.setItem(key,JSON.stringify({on:value!=='scan',v:3,variant:value==='scan'?mode:value}))}catch{}
 }
 const [url,setUrl]=useState(null)
 useEffect(()=>{
  let objectUrl
  const stop=new AbortController()
  async function load(){
   const path='/api/art?kind=cards&id='+code
   const cache=await window.caches?.open('tcg-images-'+scope).catch(()=>null)
   let r=await cache?.match(path)
   if(!r){
    r=await fetch(path,{headers:{'x-arena':'1'},signal:stop.signal})
    if(!r.ok||!r.headers.get('content-type')?.startsWith('image/jpeg'))throw Error()
    cache?.put(path,r.clone()).catch(()=>{})
   }
   const blob=await r.blob()
   if(!stop.signal.aborted){objectUrl=URL.createObjectURL(blob);setUrl(objectUrl)}
  }
  load().catch(()=>{if(!stop.signal.aborted)setUrl(false)})
  return ()=>{stop.abort();if(objectUrl)URL.revokeObjectURL(objectUrl)}
 },[code,scope])
 const [name,type,level,atk,def,effect]=card||[]
 const stats=type&1?[(type&0x4000000?'Link':type&0x800000?'Ranga':'Poziom')+' '+level,'ATK '+(atk<0?'?':atk),type&0x4000000?'':'DEF '+(def<0?'?':def)].filter(Boolean).join(' · '):type&2?'Zaklęcie':type&4?'Pułapka':''
 return <Dialog title={shown?.name||name||code} close={close}>
  <div className="faceControls">
   <div role="group" aria-label="Widok karty">{[['scan','Skan'],['B','Karta'],['A','Paski W/K/E'],['C','Jak druk']].map(([value,label])=><button key={value} aria-pressed={value===mode} onClick={()=>changeMode(value)}>{label}</button>)}</div>
   <button onClick={toggle}>{pref.on?'Pokaż oryginał':'Tłumaczenie · '+pref.lang.toUpperCase()}</button>
  </div>
  {message&&<small>{message}</small>}
  {mode!=='scan'&&card?<div className="facePreview">
   <GalleryFace code={code} card={card} variant={mode} url={url} shown={shown}/>
   <details><summary>Tekst karty</summary><p lang={shown?pref.lang:'en'}>{shown?shown.text:effect}</p></details>
  </div>:<div className="inspectCard">
   {url?<img src={url} alt={name} onError={()=>setUrl(false)}/>:<small role="status">{url===null?'Wczytuję obraz…':'Obraz niedostępny'}</small>}
   <div><b>{stats}</b>
    <p lang={shown?pref.lang:'en'}>{shown?shown.text:effect}</p>
   </div>
  </div>}
  <button className="plain" onClick={close}>← Wróć do kart</button>
 </Dialog>
}
// Cache hits are immediate. Only visible cards queue requests to the artwork service.
let thumbQueue=Promise.resolve(),nextThumb=0
function requestThumbnail(path,signal){
 const task=thumbQueue.then(async()=>{
  if(signal.aborted)return
  const delay=nextThumb-Date.now()
  if(delay>0)await new Promise(resolve=>setTimeout(resolve,delay))
  if(signal.aborted)return
  nextThumb=Date.now()+450
  const response=await fetch(path,{headers:{'x-arena':'1'},signal})
  if(response.status===429)nextThumb=Date.now()+60000
  if(response.ok&&response.headers.get('content-type')?.startsWith('image/jpeg'))return response
 })
 thumbQueue=task.catch(()=>{})
 return task
}
function CardThumbnail({id,scope,name,count,inspect}){
 const ref=useRef(null)
 const [src,setSrc]=useState(null)
 useEffect(()=>{
  let objectUrl
  const controller=new AbortController(),signal=controller.signal
  async function load(){
   const cache=await window.caches?.open('tcg-images-'+scope).catch(()=>null)
   const path='/api/art?kind=cards_small&id='+id
   let response=await cache?.match(path)||await cache?.match('/api/art?kind=cards&id='+id)
   if(!response){
    response=await requestThumbnail(path,signal)
    if(!response)return
    cache?.put(path,response.clone()).catch(()=>{})
   }
   const blob=await response.blob()
   if(!signal.aborted){objectUrl=URL.createObjectURL(blob);setSrc(objectUrl)}
  }
  const observer=new IntersectionObserver(entries=>{
   if(entries.some(entry=>entry.isIntersecting)){
    observer.disconnect()
    load().catch(()=>{})
   }
  },{root:ref.current.closest('[role=tabpanel],.ownCards'),rootMargin:'0px 0px 60px'})
  observer.observe(ref.current)
  return ()=>{observer.disconnect();controller.abort();if(objectUrl)URL.revokeObjectURL(objectUrl)}
 },[id,scope])
 return <button ref={ref} title={name} aria-label={count+' × '+name} onClick={()=>inspect(id)}>
  {src?<img src={src} alt="" onError={()=>setSrc(null)}/>:<span>{name}</span>}
  <b>{count}×</b>
 </button>
}
function ProfileCards({deck,cards,inspect,scope}){
 const key=scope+':gallery.cardLayout'
 const [grid,setGrid]=useState(()=>{try{return localStorage.getItem(key)==='grid'}catch{return false}})
 function switchLayout(next){
  setGrid(next)
  try{localStorage.setItem(key,next?'grid':'list')}catch{}
 }
 const [part,choose]=useState(0),[query,search]=useState('')
 const groups=deck.list.split(/#main|#extra|!side/).slice(1).map(s=>s.trim().split(/\s+/).filter(Boolean))
 const ids=groups[part]||[]
 const results=[...new Set(ids)].filter(id=>(cards[id]?.[0]||id).toLowerCase().includes(query.trim().toLowerCase()))
 return <div className="profileCards">
  <div className="cardFilters">
   <div role="group" aria-label="Część talii">{groups.map((g,i)=><button key={i} disabled={!g.length} aria-pressed={i===part} onClick={()=>{choose(i);search('')}}>{['Main','Extra','Side'][i]} {g.length}</button>)}</div>
   <input type="search" aria-label="Szukaj w składzie" placeholder="Szukaj karty…" value={query} onChange={e=>search(e.target.value)}/>
   <div role="group" className="layoutPicker" aria-label="Widok składu">
    <button aria-pressed={!grid} aria-label="Lista" title="Lista" onClick={()=>switchLayout(false)}><List size={17}/><span>Lista</span></button>
    <button aria-pressed={grid} aria-label="Siatka" title="Siatka" onClick={()=>switchLayout(true)}><LayoutGrid size={17}/><span>Siatka</span></button>
   </div>
  </div>
  <div className={grid?'cardGrid':'cardRows'}>{results.map(id=>{
   const count=ids.filter(n=>n===id).length,name=cards[id]?.[0]||id
   return grid?<CardThumbnail key={id} id={id} scope={scope} name={name} count={count} inspect={inspect}/>:<button key={id} onClick={()=>inspect(id)}><b>{count}×</b><span>{name}</span><ChevronRight size={15}/></button>
  })}</div>
  {!results.length&&<p role="status">Brak kart w tej części talii.</p>}
 </div>
}
function ProfileTabs({startCards,scope,info,meta,lines,play,deck,cards,inspect}){
 const [active,select]=useState(()=>startCards?null:0)
 const buttons=useRef([])
 const tabs=[
  ['O talii',info.description?.trim()||meta?.description],
  ['Strategia',info.strategy],
  ['Lore',info.lore],
  ['Comba',null],['Karty',null]
 ].filter(([label,text])=>label==='Comba'?lines.length:label==='Karty'||text?.trim())
 const current=active??tabs.length-1
 function navigate(e){
  const next=({ArrowLeft:(current+tabs.length-1)%tabs.length,ArrowRight:(current+1)%tabs.length,Home:0,End:tabs.length-1})[e.key]
  if(typeof next!=='number')return
  e.preventDefault()
  select(next)
  buttons.current[next].focus()
 }
 return <div className="storyTabs">
  <div role="tablist" aria-label="Profil talii" onKeyDown={navigate}>
   {tabs.map(([label],i)=><button key={label} ref={b=>{buttons.current[i]=b}} role="tab" id={'story-tab-'+i} aria-controls={'story-panel-'+i} aria-selected={current===i} tabIndex={current===i?0:-1} onClick={()=>select(i)}>{label}</button>)}
  </div>
  {tabs.map(([label,text],i)=><section key={label} role="tabpanel" hidden={current!==i} id={'story-panel-'+i} aria-labelledby={'story-tab-'+i} tabIndex={0}>
   {current===i&&(label==='Karty'?<ProfileCards scope={scope} deck={deck} cards={cards} inspect={inspect}/>:text?<ProfileSection text={text}/>:lines.map(f=><button key={f.key} title="Odtwórz w Studio" onClick={()=>play(f.key)}><span>{f.name}<small>{meta.lines[f.key]}</small></span><ChevronRight size={18}/></button>))}
  </section>)}
 </div>
}
function DeckProfile({deck,open,cards,scope,startCards,tools}){
 const [code,inspect]=useState(null)
 const [info,set]=useState(null),[attempt,retry]=useState(0)
 useEffect(()=>{
  if(!deck.style){set({});return}
  const controller=new AbortController()
  set(null)
  readProfile(deck.id,controller.signal).then(set).catch(()=>{if(!controller.signal.aborted)set(false)})
  return ()=>controller.abort()
 },[deck.id,attempt])
 const meta=deck.style?profileIndex[deck.id]:null
 const lines=info?.featured?.filter(f=>Object.hasOwn(meta?.lines||{},f.key))||[]
 return <><div className="galleryStory">
  {info===null?<p role="status">Wczytuję profil…</p>:<>
   {info===false&&<p role="alert">Brak połączenia z profilem. <button onClick={()=>retry(n=>n+1)}>Ponów</button></p>}
   {info.banner&&<img alt="" src={info.banner}/>}
   {deck.style?<ProfileTabs startCards={startCards} scope={scope} deck={deck} cards={cards} inspect={inspect} info={info||{}} meta={meta} lines={lines} play={key=>open('featured',deck,key)}/>:
    <div className="ownCards"><ProfileCards scope={scope} deck={deck} cards={cards} inspect={inspect}/></div>}
  </>}
  <div className="profileBar">
   <button className="gold" onClick={()=>open('view',deck)}><BookOpen/>Otwórz w Studio</button>
   <button onClick={()=>open('ai',deck)}><Monitor/>Trening z AI</button>
   <button aria-label="Narzędzia talii" title="Narzędzia talii" onClick={tools}><MoreHorizontal/></button>
  </div>
 </div>{code&&<GalleryCard code={code} card={cards[code]} scope={scope} close={()=>inspect(null)}/>}</>
}
async function readProfile(code,signal){
 const r=await fetch('/api/translations',{signal,method:'POST',headers:{'content-type':'application/json','x-arena':'1'},body:JSON.stringify({op:'profile',code})})
 if(!r.ok)throw Error('Profil niedostępny')
 return (await r.json()).profile||{}
}
function DeckBanner({id}){
 const [banner,set]=useState('')
 useEffect(()=>{
  let live=true
  readProfile(id).then(r=>{if(live)set(r.banner)}).catch(()=>{})
  return ()=>{live=false}
 },[id])
 return banner?<img className="deckBanner" alt="" src={banner}/>:null
}
export default function Arena(){
 const [home,setHome]=useState({decks:[],rooms:[]}),[room,setRoom]=useState(null),[cards,setCards]=useState({}),[selection,setSelection]=useState('memento'),[mine,setMine]=useState(false),[modal,show]=useState(''),[target,setTarget]=useState(null),[error,fail]=useState(''),[busy,wait]=useState(false),[nick,setNick]=useState('Gracz'),[search,setSearch]=useState('')
 const engine=useRef(),locked=useRef(false),job=useRef(''),active=useRef('')
 const studio=useRef(null),ready=useRef(false),intent=useRef(null)
 const [mounted,mount]=useState(false),[inside,enter]=useState(false)
 function sendStudio(){
  if(ready.current&&intent.current){
   studio.current?.contentWindow?.postMessage({channel:'open-studio',...intent.current},location.origin)
   intent.current=null
  }
 }
 function open(mode,x,lineKey){
  dialog('')
  if(x)setSelection(x.id)
  intent.current={mode,id:x?.id,scope:home.scope,lineKey}
  mount(true);enter(true)
  history.replaceState(null,'','#studio')
  sendStudio()
 }
 function back(toMine,id){
  enter(false);setMine(toMine);setSearch('');dialog('')
  if(id)setSelection(id)
  history.replaceState(null,'',toMine?'#talie':location.pathname)
  post({op:'home',scope:home.scope}).then(apply).catch(e=>fail(e.message))
 }
 useEffect(()=>{
  function receive(e){
   if(e.origin!==location.origin||!studio.current||e.source!==studio.current.contentWindow||e.data?.channel!=='studio-account')return
   const {op,id,scope}=e.data
   if(scope!==home.scope){location.reload();return}
   if(op==='ready'){ready.current=true;sendStudio()}
   if(op==='saved'){
    if(id)setSelection(id)
    post({op:'home',scope}).then(apply).catch(e=>fail(e.message))
   }
   if(op==='arena'||op==='gallery')back(op==='gallery',id)
  }
  window.addEventListener('message',receive)
  return ()=>window.removeEventListener('message',receive)
 },[home.scope])
 const withRules=p=>({...p,...home.builtins?.find(b=>b.id===p.id)})
 const all=[...presets.map(withRules),...(home.shared||[]),...home.decks],d=all.find(p=>p.id===selection&&(mine?!p.style:!!p.style))||(mine&&home.decks[0])||all[0]
 function dialog(mode,x){fail('');if(x)setSelection(x.id);setTarget(x);show(mode)}
 function apply(v){
  if(v.same||v.closed)return
  if(v.decks){setHome(v);setNick(localStorage.getItem('nick.'+v.scope)||'Gracz');return}
  if(active.current&&active.current!==v.code)return
  active.current=v.code
  history.replaceState(null,'','#'+v.code)
  setRoom(old=>old&&old.code===v.code&&old.rev>v.rev?old:v)
 }
 async function request(p,then){
  if(locked.current)return
  locked.current=true;wait(true);fail('')
  try{
   const v=await post({...p,scope:home.scope})
   if(p.nick&&home.scope){localStorage.setItem('nick.'+home.scope,p.nick);setNick(p.nick)}
   apply(v);show('');then?.(v)
  }catch(e){fail(e.message);if(e.status===409&&room)post({op:'read',code:room.code}).then(apply).catch(()=>{})}
  finally{locked.current=false;wait(false)}
 }
 function stop(){active.current='';job.current='';engine.current?.terminate();engine.current=null;history.replaceState(null,'',location.pathname);setRoom(null);show('');fail('')}
 function exit(){if(room.owner&&!['end','wait'].includes(room.stage)&&!confirm('Powrót wstrzyma silnik. Wznów grę z listy pokojów.'))return;stop();request({op:'home'})}
 function action(op,extra={}){request({op,code:room.code,rev:room.rev,...extra},v=>{if(v.closed){stop();post({op:'home'}).then(apply).catch(e=>fail(e.message))}})}
 useEffect(()=>{
  let ok=true
  post({op:'home'}).then(async v=>{
   if(!ok)return
   apply(v)
   const code=location.hash.slice(1)
   if(code==='talie')setMine(true)
   if(code==='studio')open('resume')
   if(code==='obrazki')open('art',presets[0])
   if(code&&v.rooms.some(r=>r.code===code)){const r=await post({op:'read',code});if(ok)apply(r)}
  }).catch(e=>ok&&fail(e.message))
  fetch('/cards.bin').then(r=>new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json()).then(c=>ok&&setCards(c)).catch(()=>ok&&fail('Odśwież stronę, aby wczytać nazwy kart.'))
  return ()=>{ok=false;engine.current?.terminate();engine.current=null;job.current=''}
 },[])
 useEffect(()=>{
  if(!room||room.stage==='end'||room.job)return
  const code=room.code
  let pending=false,live=true
  const timer=setInterval(async()=>{
   if(!live||pending||locked.current)return
   pending=true
   try{const v=await post({op:'read',code,rev:room.rev});if(live&&active.current===code){apply(v);if(!v.same)fail('')}}catch(e){if(live){fail(e.message);if(e.status===404)clearInterval(timer)}}finally{pending=false}
  },room.stage==='wait'?2100:1000)
  return ()=>{clearInterval(timer);live=false}
 },[room])
 function drive(r){
  if(!r.job||job.current===r.code+':'+r.rev)return
  job.current=r.code+':'+r.rev
  const w=engine.current??=new Worker('/match.js?genesys=1',{type:'module'})
  const problem=e=>{if(w===engine.current){job.current='';w.terminate();engine.current=null;fail(e)}}
  w.onerror=()=>problem('Błąd ładowania silnika.')
  w.onmessage=async({data})=>{
   if(w!==engine.current)return
   if(data.fatal)return problem('Nie udało się wczytać bazy kart.')
   if(data.ready){w.ready=true;w.postMessage(r.job);return}
   if(data.rev!==r.rev)return
   if(data.invalidSet&&r.job.moves.at(-1)?.indices){
    try{const v=await post({op:'rejectSet',code:r.code,rev:r.rev});if(active.current===r.code)apply(v)}
    catch(e){problem(e.message)}
    return
   }
   if(data.error)return problem(data.error)
   try{const v=await post({op:'result',code:r.code,rev:r.rev,result:data.result});if(active.current===r.code){fail('');apply(v)}}catch(e){
    problem(e.message)
    if(e.status===409)post({op:'read',code:r.code}).then(v=>{if(active.current===r.code)apply(v)}).catch(()=>{})
   }
  }
  if(w.ready)w.postMessage(r.job)
 }
 useEffect(()=>{if(room?.job)drive(room)},[room])
 const header=<header className={inside?'compact':''}><div className="nav"><a className="brand" href="/"><img src="/favicon.svg" alt="" width="34"/>TCG <b>Explorer</b></a>{!room&&<nav>
 <button className={!inside&&!mine?'current':''} onClick={()=>back(false)}><Swords/>Arena</button>
 <button className={!inside&&mine?'current':''} onClick={()=>back(true)}><Layers/>Moje talie</button>
 <button className={inside?'current':''} onClick={()=>mounted?open('resume'):open('view',d)}><BookOpen/>Studio</button>
 {!inside&&<><button onClick={()=>open('editor')}><Pencil/>Edytor talii</button></>}</nav>}
 <button className="plain user" onClick={()=>dialog('account')}><span>{nick[0]?.toUpperCase()}</span>{nick}<ChevronDown/></button></div></header>
 const playable=all.filter(x=>!x.studioOnly)
 const available=(mine?home.decks:all.filter(x=>x.style)).filter(x=>x.name.toLowerCase().includes(search.toLowerCase()))
 const err=error&&<div role="alert">{error} {!home.scope&&<button onClick={()=>location.reload()}>Odśwież</button>}</div>
 return <>{(!room||room.stage==='wait')&&header}
 {mounted&&<div className="workspace" hidden={!inside||!!room}><iframe title="TCG Explorer Studio" ref={studio} src={typeof window!=='undefined'&&location.search==='?grafiki'?'/studio.html?check#konto':'/studio.html#konto'}/></div>}
 {room?<Game onFail={fail} r={room} action={action} exit={exit} error={error} busy={busy} cards={cards} retry={()=>{fail('');if(room.job)drive(room);else location.reload()}}/>:inside?null:<main>
 {!modal&&err}
 {!mine&&<div className="hero"><div className="sky" aria-hidden="true"><div className="ring"/><Back side={1}/><Back side={2}/><Back/></div>
 <div className="content"><div className="overline"><i/>Arena prywatna</div><h1>Pojedynek 1 na 1</h1>
 <div className="row"><button className="gold" onClick={()=>dialog('new')}><Plus/>Utwórz pokój</button><button onClick={()=>dialog('join')}><KeyRound/>Dołącz z kluczem</button></div></div></div>}
 {!mine&&home.rooms.map(r=><button className="resume" key={r.code} onClick={()=>request({op:'read',code:r.code})}><DoorOpen/>{r.solo?'Próba':r.nick.join(' — ')} · {format(r.code)} · {modeText(r)}<b>{r.stage==='wait'?'Czekam na rywala':'Wznów grę'}</b><ChevronRight/></button>)}
 <div className="section libraryHead"><div><h2>{mine?'Moje talie':'Gotowe talie'} <small>{available.length}</small></h2></div>
 <div className="row"><label className="search"><Search/><input aria-label="Szukaj talii" placeholder="Szukaj talii" value={search} onChange={e=>setSearch(e.target.value)}/></label>
 {mine&&<><button className="gold" onClick={()=>open('new')}><Plus/>Nowa talia</button><button onClick={()=>dialog('edit')}><ArrowUpFromLine/>Importuj YDK</button></>}</div></div>
 <div className="grid libraryGrid">{available.map(x=>{
 const ns=counts(x)
 return <article key={x.id}>
 <button className="deck libraryDeck" onClick={()=>dialog('profile',x)} aria-label={(x.style?'O talii ':'Karty talii ')+x.name}>
 {x.style&&<DeckBanner id={x.id}/>}
 <span className="deckSummary">{!x.style&&<Emblem idx={all.indexOf(x)}/>}<span><strong>{x.name}</strong><small>{ns[0]} Main · {ns[1]} Extra{ns[2]?' · '+ns[2]+' Side':''}{x.studioOnly?' · Tylko Studio':''}</small></span><ChevronRight/></span>
 </button>
 <div className="deckLinks">
 {x.style?<button className="plain" onClick={()=>dialog('cards',x)}><Layers/>Karty</button>:<button className="plain" onClick={()=>open('edit',x)}><Pencil/>Edytuj</button>}
 <button className="plain" onClick={()=>open('ai',x)}><Monitor/>Trening z AI</button>
 <button className="plain" title="Narzędzia talii" aria-label={'Narzędzia talii '+x.name} onClick={()=>dialog('tools',x)}><MoreHorizontal/></button>
 </div></article>
 })}</div>
 {!available.length&&<div className="empty"><Layers/><h3>{search?'Nie znaleziono talii':'Tu pojawią się Twoje talie'}</h3><p>{search?'Wpisz inną nazwę.':'Zaimportuj YDK lub zapisz własną kopię gotowej talii.'}</p></div>}
 <footer><a href="/licencja.txt">Licencje</a><a href="/sources.tar.gz.bin" download="arena-source.tar.gz">Kod źródłowy</a></footer>
 </main>}
 {modal&&<Dialog title={modal==='account'?'Mój profil':modal==='edit'?'Importuj talię':modal==='tools'||modal==='cards'||modal==='profile'?target.name:modal==='join'?'Dołącz z kluczem':'Utwórz pokój'} close={()=>dialog('')}>
 {err}
 {modal==='profile'||modal==='cards'?<DeckProfile startCards={modal==='cards'} tools={()=>dialog('tools',target)} cards={cards} scope={home.scope} deck={target} open={open}/>:modal==='account'?<><p>Logowanie przez ChatGPT. Tylko Ty widzisz swoją galerię. Pozostali gracze widzą Twój pseudonim.</p><form onSubmit={e=>{e.preventDefault();const n=e.target.alias.value.trim()||'Gracz';localStorage.setItem('nick.'+home.scope,n);setNick(n);dialog('')}}><label>Pseudonim na tym urządzeniu<input name="alias" defaultValue={nick} maxLength={22}/></label><button className="gold" disabled={!home.scope}>Zapisz</button></form>
 <p className="note">Talie, zapisane szkice i combo są na koncie. Pobrane grafiki oraz przebieg treningu z AI pozostają na urządzeniu. Pokoje są ważne przez 30 minut przed dołączeniem gracza i 6 godzin od ostatniego ruchu.</p></>:
 modal==='edit'?<YdkImport busy={busy} onSave={p=>request({op:'save',...p},v=>{setMine(true);setSearch('');setSelection(v.savedId)})}/>:
 modal==='tools'?<DeckActions d={target} create={()=>{setSelection(target.id);dialog('new')}} open={open} busy={busy} remove={()=>confirm('Usunąć talię i jej combo z konta?')&&request({op:'delete',id:target.id,changed:target.changed},()=>setSelection('memento'))}/>:<Setup date={home.genesysDate} all={[...playable,withRules(starter)]} selected={d.studioOnly?playable[0].id:d.id} nick={nick} onStart={requestStart} join={modal==='join'} busy={busy}/>}
 </Dialog>}</>
 function requestStart(p){request(p)}
}
