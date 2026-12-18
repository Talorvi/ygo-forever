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
 const all=[...library.values()].filter(d=>d!==base&&!d.edited)
 return all.find(d=>d.preset===id)||(list?all.find(d=>sameDeck(d.deck,list)):null)||null
}
function presetTiles(parent,heading=true){
 const items=presetIndex()
 if(!items.length)return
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
  button(cell,'Edytuj kopię',()=>editorPreset(p.id),'plain').title='Otwiera kopię talii „'+p.name+'” w edytorze talii; talia wbudowana się nie zmienia'
 }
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
