"use client"
import {useEffect,useRef,useState} from "react"
import {Plus,KeyRound,Copy,Check,LockKeyhole,ArrowUpFromLine,Layers,ChevronRight,Download,X,Monitor,BookOpen,Trash2,RefreshCw,Shield,DoorOpen,Swords,ChevronDown,Flame,Orbit,Crown,Skull,Feather,Shell,Zap,Hexagon,Search,Pencil,Eye} from 'lucide-react'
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
 return <dialog ref={ref} aria-label={title} onCancel={e=>{e.preventDefault();close()}} onClick={e=>{if(e.target===ref.current)close()}}><div className="pad"><div className="spread"><h2>{title}</h2><button aria-label="Zamknij" className="plain" onClick={close}><X/></button></div>{children}</div></dialog>
}
function CardDescription({code,card,count}){
 const [item,setItem]=useState(null),[original,showOriginal]=useState(false),[message,notify]=useState('')
 async function load(e){
  if(!e.currentTarget.open)return
  try{
   const r=await fetch('/api/translations',{method:'POST',headers:{'Content-Type':'application/json','x-arena':'1'},body:JSON.stringify({op:'card',lang:'pl',code:Number(code)})})
   if(!r.ok)throw Error()
   const result=await r.json()
   setItem(result.item);notify('')
  }catch{notify('Nie udało się odświeżyć tłumaczenia.')}
 }
 return <details onToggle={load}><summary>{count} × {card?.[0]||code}</summary>
 {item&&<button className="plain" onClick={()=>showOriginal(!original)}>{original?'Pokaż tłumaczenie':'Pokaż oryginał'}</button>}
 {item&&!original&&<small>ChatGPT · PL {item.review?'· do sprawdzenia':''}</small>}
 {message&&<small>{message}</small>}
 <p style={{whiteSpace:'pre-line'}}>{item&&!original?item.text:card?.[5]}</p></details>
}
function Decklist({d,cards,edit,open,remove,busy}){
 const sections=d.list.split(/#main|#extra|!side/).slice(1)
 return <><div className="row tools"><button className="gold" onClick={edit}>{d.style?<Copy/>:<Pencil/>}{d.style?'Edytuj kopię':'Edytuj'}</button><a className="btn" href={'data:text/plain;charset=utf-8,'+encodeURIComponent(d.list)} download={d.name+'.ydk'}><Download/>YDK</a>
 {!d.style&&<button className="plain red" disabled={busy} onClick={remove}><Trash2/>Usuń</button>}</div>
 <div className="row tools"><button onClick={()=>open('combo',d)}><Search/>Szukaj combo</button><button onClick={()=>open('ai',d)}><Monitor/>Trening z AI</button><button onClick={()=>open('art',d)}><Download/>Obrazki kart</button></div>
 {d.studioOnly===1&&<p className="note">Do pokojów potrzebujesz talii zgodnej z zasadami TCG. Tę listę możesz edytować i testować w Studio.</p>}
 {sections.map((s,i)=>{const ids=s.trim().split(/\s+/).filter(Boolean)
 return <section key={i}><h3>{['Main','Extra','Side'][i]} · {ids.length}</h3>
 {[...new Set(ids)].map(id=><CardDescription key={id} code={id} count={ids.filter(n=>n===id).length} card={cards[id]}/>)}</section>})}</>
}
function YdkImport({onSave,busy}){
 const [name,setName]=useState(''),[list,setList]=useState('')
 return <form onSubmit={e=>{e.preventDefault();onSave({name,list})}}>
 <label className="file"><ArrowUpFromLine/>Wczytaj plik YDK<input type="file" accept=".ydk,.txt" onChange={async e=>{const f=e.target.files?.[0];if(f){setList(await f.slice(0,17000).text());if(!name)setName(f.name.replace(/\.ydk$/i,''))}}}/></label>
 <label>Nazwa talii<input required maxLength={60} value={name} onChange={e=>setName(e.target.value)}/></label>
 <label>Lista kart w formacie YDK<textarea rows={9} required placeholder={'#main\n…\n#extra\n…\n!side'} value={list} onChange={e=>setList(e.target.value)}/></label>
 <p className="note">Format TCG • 40–60 kart w Main, do 15 w Extra i Side. Kopia pozostaje prywatna.</p>
 <div className="spread"><span/><button disabled={busy} className="gold">Zapisz w moich taliach</button></div></form>
}
function Setup({join,all,selected,nick,onStart,busy}){
 const [solo,setSolo]=useState(false)
 const options=all.map(d=><option key={d.id} value={d.id}>{d.name}</option>)
 return <form onSubmit={e=>{e.preventDefault();const p=Object.fromEntries(new FormData(e.target));onStart({...p,first:Number(p.first),op:join?'join':'create',solo})}}>
 {join&&<label>Klucz zaproszenia<input name="code" autoFocus autoComplete="off" maxLength={18} placeholder="XXXX XXXX XXXX" required/></label>}
 <label>Pseudonim przy stole<input name="nick" defaultValue={nick} maxLength={22} required/></label>
 <label>Twoja talia<select name="deck" defaultValue={selected}>{options}</select></label>
 {!join&&<><label>Kto zaczyna<select name="first"><option value="-1">Losowanie</option><option value="0">Gospodarz</option><option value="1">Gość</option></select></label>
 <label className="tick"><input type="checkbox" checked={solo} onChange={e=>setSolo(e.target.checked)}/>Próba solo • steruję obiema stronami</label>
 {solo&&<label>Talia drugiej strony<select name="second" defaultValue={all.find(d=>d.id!==selected)?.id}>{options}</select></label>}</>}
 <p className="note">{join?'Dołączaj do zaufanych osób. Komputer gospodarza przetwarza obie talie i ukryte karty.':'Twój komputer prowadzi grę. Pozostaw kartę przeglądarki otwartą. Po odświeżeniu możesz wrócić do pokoju.'}</p>
 <button className="gold wide" disabled={busy}>{join?'Dołącz do pojedynku':solo?'Rozpocznij próbę':'Utwórz pokój'}</button></form>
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
 <section className="wait"><div className="halo"><Back/></div><h2>Zaproś drugą osobę</h2><p>Przekaż klucz osobie, która ma dostęp do strony.</p>
 <h1>{format(r.code)}</h1><button className="gold" onClick={async()=>{try{await navigator.clipboard.writeText(r.code);copy(true)}catch{prompt('Skopiuj klucz',r.code)}}}>{copied?<Check/>:<Copy/>}{copied?'Skopiowano':'Kopiuj klucz'}</button>
 <p className="note">Czekam na gracza do {new Date(r.expires).toLocaleTimeString('pl',{hour:'2-digit',minute:'2-digit'})}. Pozostaw otwartą kartę.</p></section></main>
 return <div className="online">
 <iframe title="Pojedynek online" ref={frame} src="/studio.html#online"/>
 {(!ready||!r.view||error)&&<div className="loading"><h2>{error||(!ready?'Wczytuję stół…':r.owner?'Uruchamiam silnik…':'Czekam na gospodarza…')}</h2>
 {error&&<button onClick={()=>{send(true);retry()}}>Ponów</button>}
 <button onClick={exit}>Wróć do pokoi</button></div>}
 </div>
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
 function open(mode,x){
  dialog('')
  if(x)setSelection(x.id)
  intent.current={mode,id:x?.id,scope:home.scope}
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
 const all=[...presets,...home.decks],d=all.find(p=>p.id===selection&&(mine?!p.style:!p.studioOnly))||(mine&&home.decks[0])||all[0]
 function dialog(mode,x){fail('');setTarget(x);show(mode)}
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
  const w=engine.current??=new Worker('/match.js',{type:'module'})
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
 {!inside&&<><button onClick={()=>open('editor')}><Pencil/>Edytor talii</button><button onClick={()=>open('ai',d)}><Monitor/>Trening z AI</button></>}</nav>}
 <button className="plain user" onClick={()=>dialog('account')}><span>{nick[0]?.toUpperCase()}</span>{nick}<ChevronDown/></button></div></header>
 const playable=all.filter(x=>!x.studioOnly)
 const available=(mine?home.decks:playable).filter(x=>x.name.toLowerCase().includes(search.toLowerCase()))
 const err=error&&<div role="alert">{error} {!home.scope&&<button onClick={()=>location.reload()}>Odśwież</button>}</div>
 return <>{(!room||room.stage==='wait')&&header}
 {mounted&&<div className="workspace" hidden={!inside||!!room}><iframe title="TCG Explorer Studio" ref={studio} src={typeof window!=='undefined'&&location.search==='?grafiki'?'/studio.html?check#konto':'/studio.html#konto'}/></div>}
 {room?<Game onFail={fail} r={room} action={action} exit={exit} error={error} busy={busy} cards={cards} retry={()=>{fail('');if(room.job)drive(room);else location.reload()}}/>:inside?null:<main>
 {!modal&&err}
 {!mine&&<div className="hero"><div className="sky" aria-hidden="true"><div className="ring"/><Back side={1}/><Back side={2}/><Back/></div>
 <div className="content"><div className="overline"><i/>Prywatna arena <span>/</span> 1 na 1</div><h1>Pojedynek</h1>
 <p>Wybierz talię i zaproś rywala do pojedynku.</p>
 <div className="row"><button className="gold" onClick={()=>dialog('new')}><Plus/>Utwórz pokój</button><button onClick={()=>dialog('join')}><KeyRound/>Dołącz z kluczem</button></div></div></div>}
 {!mine&&home.rooms.map(r=><button className="resume" key={r.code} onClick={()=>request({op:'read',code:r.code})}><DoorOpen/>{r.solo?'Próba':r.nick.join(' — ')} · {format(r.code)}<b>{r.stage==='wait'?'Czekam na rywala':'Wznów grę'}</b><ChevronRight/></button>)}
 <div className="section"><div><div className="overline">{mine?'Twoje konto':'Biblioteka'}</div><h2>{mine?'Moje talie':'Wybierz talię'} <small>{available.length}</small></h2></div>
 <div className="row"><label className="search"><Search/><input placeholder="Szukaj talii" value={search} onChange={e=>setSearch(e.target.value)}/></label>
 <button onClick={()=>open('new')}><Plus/>Nowa talia</button><button onClick={()=>dialog('edit')}><ArrowUpFromLine/>Importuj YDK</button></div></div>
 {(!mine||available.length>0)&&<div className="quick"><b>{d.name}</b>
 <button onClick={()=>open('edit',d)}><Pencil/>{d.style?'Edytuj kopię':'Edytuj'}</button>
 <button onClick={()=>open('combo',d)}><Search/>Szukaj combo</button>
 <button onClick={()=>open('view',d)}><BookOpen/>Otwórz w Studio</button>
 <button onClick={()=>open('art',d)}><Download/>Obrazki kart</button></div>}
 <div className="grid">{available.map((x,i)=>{
 const idx=all.indexOf(x),on=d.id===x.id,ns=counts(x)
 return <article className={on?'chosen':''} key={x.id}>
 <button className="deck" aria-pressed={on} onClick={()=>setSelection(x.id)}><Emblem idx={idx}/>
 <div><h3>{x.name}</h3><span>{ns[0]} Main　{ns[1]} Extra　{ns[2]} Side</span></div>{on&&<Check className="check"/>}</button>
 <div className="spread">{x.style?<span><LockKeyhole/>Gotowa</span>:<span><Layers/>{x.studioOnly?'Tylko Studio':'Własna'}</span>}<button className="plain" onClick={()=>dialog('detail',x)}>Karty <ChevronRight/></button></div></article>
 })}</div>
 {!available.length&&<div className="empty"><Layers/><h3>{search?'Nie znaleziono talii':'Tu pojawią się Twoje talie'}</h3><p>{search?'Wpisz inną nazwę.':'Zaimportuj YDK lub zapisz własną kopię gotowej talii.'}</p></div>}
 {mine&&!!d.studioOnly&&<p className="note">Do gry online wybierz talię zgodną z TCG. Wybraną listę możesz testować z AI.</p>}
 {mine&&!d.studioOnly&&<button className="gold" onClick={()=>dialog('new')}><Plus/>Utwórz pokój</button>}
 <footer><span><LockKeyhole/>Test prywatny</span><button className="plain" onClick={()=>open('view',d)}>Studio</button><a href="/licencja.txt">Licencje</a><a href="/sources.tar.gz.bin" download="arena-source.tar.gz">Kod źródłowy</a></footer>
 </main>}
 {modal&&<Dialog title={modal==='account'?'Mój profil':modal==='edit'?'Importuj talię':modal==='detail'?target.name:modal==='join'?'Dołącz z kluczem':'Utwórz pokój'} close={()=>dialog('')}>
 {err}
 {modal==='account'?<><p>Logowanie przez ChatGPT. Tylko Ty widzisz swoją galerię. Pozostali gracze widzą Twój pseudonim.</p><form onSubmit={e=>{e.preventDefault();const n=e.target.alias.value.trim()||'Gracz';localStorage.setItem('nick.'+home.scope,n);setNick(n);dialog('')}}><label>Pseudonim na tym urządzeniu<input name="alias" defaultValue={nick} maxLength={22}/></label><button className="gold" disabled={!home.scope}>Zapisz</button></form>
 <p className="note">Talie, zapisane szkice i combo są na koncie. Pobrane grafiki oraz przebieg treningu z AI pozostają na urządzeniu. Pokoje są ważne przez 30 minut przed dołączeniem gracza i 6 godzin od ostatniego ruchu.</p></>:
 modal==='edit'?<YdkImport busy={busy} onSave={p=>request({op:'save',...p},v=>{setMine(true);setSearch('');setSelection(v.savedId)})}/>:
 modal==='detail'?<Decklist d={target} cards={cards} edit={()=>open('edit',target)} open={open} busy={busy} remove={()=>confirm('Usunąć talię i jej combo z konta?')&&request({op:'delete',id:target.id,changed:target.changed},()=>setSelection('memento'))}/>:<Setup all={playable} selected={d.studioOnly?playable[0].id:d.id} nick={nick} onStart={requestStart} join={modal==='join'} busy={busy}/>}
 </Dialog>}</>
 function requestStart(p){request(p)}
}
