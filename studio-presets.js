// Talie wbudowane (presets/index.json): kafle przy imporcie, wczytanie talii z gotowymi liniami i pakietem combo bez liczenia.
// Dane są w stronie (studio-build.js), więc działa to tak samo w samym studio.html i w aplikacji z kolejką.
let presetCache=null
function presetIndex(){try{return JSON.parse($('presetIndex').textContent||'[]')}catch{return []}}
async function presetData(){
 if(!presetCache){
  const bytes=Uint8Array.from(atob($('presets').textContent),s=>s.charCodeAt(0))
  presetCache=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json()
 }
 return presetCache
}
// Pozycja biblioteki z tą talią: wcześniej wczytana talia wbudowana albo talia użytkownika z identyczną listą (bez Toon tylko do odczytu
// i bez talii zapisanych w edytorze: kopia talii wbudowanej zostaje osobną talią użytkownika).
function presetHome(id,list){
 const all=[...library.values()].filter(d=>d!==base&&!d.edited&&!d.preset?.startsWith('mcp-'))
 return all.find(d=>d.preset===id)||(list?all.find(d=>sameDeck(d.deck,list)):null)||null
}
function presetTiles(parent,heading=true){
 const items=presetIndex()
 if(!items.length&&!window.tcgToken)return
 if(heading)el(parent,'h3','Talie wbudowane')
 el(parent,'p','Gotowe talie z liniami solvera i własnymi combo. Kliknięcie wczytuje talię od razu, bez liczenia; Twoje linie i combo tej talii zostają, a brakujące dochodzą.','muted')
 const grid=el(parent,'div',null,'presets')
 for(const p of items){
  const have=presetHome(p.id)
  const cell=el(grid,'div',null,'presetcell')
  const b=button(cell,'',()=>presetOpen(p.id),'preset')
  el(b,'b',p.name)
  el(b,'small',[p.style,'zalecana metoda: '+presetMethod(p)].filter(Boolean).join(' · '),'muted')
  el(b,'span',p.description)
  const facts=el(b,'span',null,'flex')
  if(p.combos)el(facts,'small','Własne combo • '+p.combos,'chip ownbadge')
  if(p.stale)el(facts,'small','Linie solvera nieaktualne','chip err').title=p.stale
  else el(facts,'small','Linie solvera • '+p.lines,'chip')
  if(have)el(facts,'small','W bibliotece','chip')
  b.title=(p.source?p.source+'\n':'')+'Plik '+p.file
  button(cell,'O talii',()=>presetProfile(p),'plain')
  button(cell,'Edytuj kopię',()=>editorPreset(p.id),'plain').title='Otwiera kopię talii „'+p.name+'” w edytorze talii; talia wbudowana się nie zmienia'
 }
 if(window.tcgToken)builtinTiles(grid)
}
async function builtinTiles(grid){
 try{
  const {decks}=await desktopAPI('builtin-list')
  for(const p of decks){
   const cell=el(grid,'div',null,'presetcell')
   const b=button(cell,'',()=>builtinOpen(p),'preset')
   el(b,'b',p.name)
   el(b,'small','MCP','muted')
   el(b,'span','Talia z MCP')
   // ui-design: keep middot-join — oznaczenie linii jak na kaflach presetów.
   el(el(b,'span',null,'flex'),'small','Linie • '+p.lines,'chip')
   button(cell,'Edytuj kopię',()=>editorOpen(builtinEntry(p)),'plain').title='Otwiera kopię talii „'+p.name+'” w edytorze talii; talia wbudowana się nie zmienia'
  }
 }catch{}
}
function builtinEntry(p){
 const id='preset-'+p.id,old=library.get(id)
 if(old&&old.builtinUpdated===p.updated)return old
 const home={id,title:p.name,preset:p.id,builtinUpdated:p.updated,deck:p.deck,cards:{},format:'',coverage:[],lines:[],budget:12,scope:'hands'}
 saveDeck(home)
 return home
}
function builtinOpen(p){
 const home=builtinEntry(p)
 close();chooseDeck(home)
}
function presetBox(){modal('Talie wbudowane');presetTiles(c,false)}
// then: co zrobić z wczytaną talią (domyślnie otworzyć ją w odtwarzaczu).
async function presetOpen(id,then){
 const p=presetIndex().find(x=>x.id===id)
 if(!p)return
 let all
 try{all=await presetData()}catch(e){modal('Talie wbudowane');el(c,'p','Nie udało się odczytać danych talii wbudowanych. '+e.message,'err');return}
 const d=all[id],status=presetStatus(d.lines,d.expected)
 if(!status.ok)return presetEngine(p,d,status.reason,then)
 const file=d.lines
 const lines=[...file.own,...file.lines].map(unpackLine)
 presetFinish(p,file.deck,{lines,coverage:file.coverage,cards:file.cards},file.cardFormat,null,then)
}
// Dołącza linie do talii z biblioteki albo tworzy nową pozycję; zapis tylko po dołączeniu.
function presetFinish(p,list,data,format,note,then){
 let home=presetHome(p.id,list),fresh=false
 if(!home){
  fresh=true
  home={id:'preset-'+p.id,title:p.name,preset:p.id,deck:list,cards:{},format,coverage:[],lines:[],budget:12,scope:'solo',...presetFlags(p)}
 }
 const r=presetMerge(home,data)
 home.preset??=p.id
 const updated=!(home.guideVersion>=GUIDE_VERSION)
 if(updated)home.guideVersion=GUIDE_VERSION
 if(fresh||updated||r.added||r.openings)saveDeck(home)
 else library.set(home.id,home)
 close()
 if(then)then(home);else chooseDeck(home)
 const what=fresh?'Wczytano talię wbudowaną „'+p.name+'”: ':'„'+home.title+'”: '
 toast(note||what+(r.added?'dodano '+r.added+' linii':'wszystkie wbudowane linie już są')+(r.skipped&&!fresh?' · pominięto '+r.skipped+' istniejących':''))
}
// Plik gotowych linii nieaktualny albo brak: talia z silnika (kontrola TCG) i pakiet combo przez zwykły import listy.
function presetEngine(p,d,reason,then){
 modal('Talia wbudowana • '+p.name)
 el(c,'p',presetStale(p.name,reason),'err')
 const info=el(c,'p','Wczytywanie silnika i bazy kart…','muted')
 let parsed
 session(d.ydk,(w,m)=>{
  parsed=m
  if(!d.combos)return done([],'')
  info.textContent='Import pakietu własnych combo…'
  w.postMessage({type:'manualList',text:d.combos})
 },(w,m)=>{
  if(m.type!=='manualList')return
  const ok=m.results.filter(r=>r.ok),bad=m.results.filter(r=>!r.ok)
  const cards={}
  for(const r of ok)Object.assign(cards,r.cards)
  done(ok.map(r=>r.line),bad.length?' · odrzucono '+bad.length+' combo: '+bad.map(r=>r.label+' ('+r.reason+')').join('; '):'',cards)
 })
 function done(lines,rejected,cards={}){
  worker?.terminate()
  c.replaceChildren()
  el(c,'p',presetStale(p.name,reason),'err')
  el(c,'p','Własne combo z pakietu: '+lines.length+rejected)
  button(c,'Otwórz talię',()=>presetFinish(p,parsed.deck,{lines,coverage:[],cards:{...parsed.cards,...cards}},parsed.format,'Wczytano talię „'+p.name+'” bez gotowych linii solvera'+(lines.length?' · własne combo: '+lines.length:''),then),'primary')
 }
}
// „Przywróć wbudowane linie”: tylko dokłada brakujące linie talii wbudowanej do bieżącej talii.
function presetFor(d){
 if(!d||d===base)return null
 return presetIndex().find(p=>d.preset===p.id)||null
}

// Formatowanie bez kopiowania atrybutów, stylów ani aktywnej zawartości do dokumentu.
function profileRich(parent,source){
 const template=document.createElement('template')
 template.innerHTML=source
 const inline=(target,s)=>{
  for(const part of s.split(/(\*\*[^*\n]+\*\*|\*[^*\n]+\*|`[^`\n]+`|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\))/g)){
   const link=part.match(/^\[(.+)\]\((https?:\/\/.+)\)$/)
   if(link){const a=el(target,'a',link[1]);a.href=link[2];a.target='_blank';a.rel='noopener noreferrer'}
   else if(part.startsWith('**')&&part.endsWith('**')&&part.length>4)el(target,'strong',part.slice(2,-2))
   else if(part.length>2&&part[0]===part.at(-1)&&['*','`'].includes(part[0]))el(target,part[0]==='*'?'em':'code',part.slice(1,-1))
   else target.append(part)
  }
 }
 function render(target,n,depth=0){
  if(depth>32)return
  if(n.nodeType===3){
   let list
   for(const [i,row] of n.data.split('\n').entries()){
    const item=/^[-*] /.test(row)
    if(item){list??=el(target,'ul');inline(el(list,'li'),row.slice(2));continue}
    if(i&&!list)el(target,'br')
    list=null
    if(/^#{1,4} /.test(row))inline(el(target,'h4'),row.replace(/^#+ /,''))
    else inline(target,row)
   }
   return
  }
  const tag=n.localName
  if(['style','script','iframe','svg','math','template','object'].includes(tag))return
  let dest=target
  if(['h2','h3','h4','p','ul','ol','li','br','strong','em','i','b','code','blockquote','u'].includes(tag))dest=el(target,tag)
  if(tag==='a'&&/^https?:\/\//i.test(n.getAttribute('href')||'')){
   dest=el(target,'a');dest.href=n.getAttribute('href');dest.target='_blank';dest.rel='noopener noreferrer'
  }
  for(const child of n.childNodes)render(dest,child,depth+1)
 }
 render(parent,template.content)
}
async function profileRead(id){
 if(window.arenaScope){
  const res=await fetch('/api/translations',{method:'POST',headers:{'content-type':'application/json','x-arena':'1'},body:JSON.stringify({op:'profile',code:id})})
  if(!res.ok)throw Error('Nie udało się pobrać profilu')
  return (await res.json()).profile||{}
 }
 return window.tcgToken?desktopAPI('profile-get',{id}):{}
}
async function presetProfile(p){
 modal(p.name)
 const root=el(c,'section',null,'deckstory')
 button(root,'← Talie wbudowane',presetBox,'plain')
 const content=el(root,'div','Wczytywanie…')
 try{
  const [info,all]=await Promise.all([profileRead(p.id),presetData()])
  const pack=all[p.id].lines,lines=[...pack.own,...pack.lines]
  content.replaceChildren()
  if(info.banner)el(content,'img',null,'storybanner').src=info.banner
  const actions=el(content,'div',null,'flex')
  button(actions,'Otwórz talię',()=>presetOpen(p.id),'primary')
  if(window.tcgLocal)button(actions,'Edytuj profil',()=>profileEdit(p,info,pack,lines))
  for(const [title,body] of [['O talii',info.description||p.description],['Lore archetypu',info.lore],['Strategia',info.strategy]]){
   if(!body?.trim())continue
   el(content,'h3',title)
   profileRich(el(content,'div'),body)
  }
  const picks=(info.featured||[]).filter(f=>lines.some(l=>l.key===f.key))
  if(picks.length)el(content,'h3','Wyróżnione comba')
  for(const f of picks){
   const src=lines.find(l=>l.key===f.key)
   const b=button(content,'',()=>presetOpen(p.id,d=>{
    const l=d.lines.find(x=>x.key===f.key)||d.lines.find(x=>x.opening.join()===src.opening.join()&&x.picks?.join()===src.picks?.join())
    chooseDeck(d)
    if(l)openLine(l);else toast('Linia nie jest już dostępna')
   }),'storyline')
   el(b,'strong',f.name+' →')
   el(b,'small',src.opening.map(id=>pack.cards[id]?.name||id).join(' + '))
  }
 }catch(e){content.textContent=e.message}
}
async function profileImage(file){
 const img=await createImageBitmap(file,{imageOrientation:'from-image'})
 try{
  const canvas=document.createElement('canvas')
  for(const width of [1440,1080,800,540]){
   const k=Math.min(1,width/img.width,width/img.height)
   canvas.width=Math.max(1,Math.round(img.width*k));canvas.height=Math.max(1,Math.round(img.height*k))
   canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height)
   const url=canvas.toDataURL('image/jpeg',.84)
   if(url.length<=320000&&url.startsWith('data:image/jpeg'))return url
  }
  throw Error()
 }finally{img.close()}
}
function profileEdit(p,info,pack,lines){
 modal('Profil • '+p.name)
 const box=el(c,'div',null,'deckstory'),fields={}
 const img=el(box,'img',null,'storybanner')
 let banner=info.banner||''
 const preview=()=>{img.hidden=!banner;if(banner)img.src=banner}
 preview()
 const file=el(el(box,'label','Baner • najlepiej 3:1 '),'input')
 file.type='file';file.accept='image/*'
 const remove=button(box,'Usuń baner',()=>{banner='';file.value='';preview()},'plain')
 file.onchange=async()=>{
  if(!file.files[0])return
  save.disabled=remove.disabled=file.disabled=true
  try{banner=await profileImage(file.files[0]);preview()}catch{toast('Nie można odczytać zdjęcia. Spróbuj JPEG, PNG lub WebP.')}
  finally{save.disabled=remove.disabled=file.disabled=false}
 }
 el(box,'p','HTML lub Markdown • **pogrubienie**, *kursywa*, nagłówki, listy i linki. Puste lore pozostanie ukryte.','muted')
 for(const [key,name] of [['description','Opis talii'],['lore','Lore archetypu'],['strategy','Strategia']]){
  const t=fields[key]=el(el(box,'label',name),'textarea')
  t.rows=4;t.maxLength=12000;t.value=info[key]||'';if(key==='description')t.placeholder=p.description
 }
 el(box,'h3','Wyróżnione comba')
 const list=el(box,'div'),options=lines.map((l,i)=>[l.key,(i+1)+'. '+(l.title||l.opening.map(id=>pack.cards[id]?.name||id).join(' + '))+' · '+l.picks.length+' decyzji'])
 function add(f){
  if(list.children.length>=12)return
  const row=el(list,'div',null,'flex')
  const s=select(row,options,'Combo'),t=el(row,'input')
  if(f)s.value=f.key
  t.placeholder='Nazwa wyróżnienia';t.maxLength=100;t.value=f?.name||''
  button(row,'Usuń',()=>row.remove(),'plain')
 }
 for(const f of info.featured||[])add(f)
 button(box,'+ Wyróżnij combo',()=>add())
 const note=el(box,'p','Zmiany trafią do wspólnej galerii przy aktywnej synchronizacji MCP.','muted')
 const save=button(box,'Zapisz profil',async()=>{
  const featured=Array.from(list.children,r=>({key:r.querySelector('select').value,name:r.querySelector('input').value.trim()}))
  const profile={updated:info.updated||0,banner,featured}
  for(const k in fields)profile[k]=fields[k].value
  save.disabled=true
  try{await desktopAPI('profile-save',{id:p.id,profile});if(box.isConnected)await presetProfile(p)}
  catch(e){note.textContent=e.message;save.disabled=false}
 },'primary')
 button(box,'Anuluj',()=>presetProfile(p),'plain')
}
