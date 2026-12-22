import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {Script as PageScript} from 'node:vm'
import {presetManifest,presetLoad} from './presets.js'
import {presetAddGuides} from './preset-data.js'
import {presetStatus,presetStale,presetMerge,presetSpot,packFrames,unpackFrames,unpackLine,sameDeck,PRESET_VERSION} from './preset-data.js'
import {tcgProblems,card} from './cards.js'
import {manualSteps,manualImportList} from './manual.js'
import {replay,choices,searchChoices,optionAtEnd,equal} from './decisions.js'
import {run} from './engine.js'
import {deepen} from './discovery.js'
import {annotate} from './studio-engine.js'
import {isOwn} from './manual-data.js'

const all=presetManifest(),loaded=new Map(all.map(p=>[p.id,presetLoad(p)]))
test('Talie wbudowane: manifest, kontrola TCG talii i aktualne pliki linii',()=>{
  assert.deepEqual(all.map(p=>p.id),['memento','toon-ftk','branded','unchained','cyber-dragon','skull-servant','toon','ars-magna'])
  for(const p of all){
    const {ydk,deck,lines,expected}=loaded.get(p.id)
    assert.deepEqual(tcgProblems(deck),[],p.id)
    // Nagłówek „#created by …” z pliku talii zostaje (talia wbudowana to ten sam plik).
    if(/^#created by/.test(ydk))assert.match(readFileSync(p.ydk,'utf8'),/^#created by/)
    assert.deepEqual(presetStatus(lines,expected),{ok:true},p.id)
    assert.ok(sameDeck(lines.deck,deck),p.id)
    assert.ok(lines.lines.length>=20,p.id+' linii '+lines.lines.length)
    assert.ok(lines.lines.every(l=>!isOwn(l)&&l.picks.length),p.id)
    // Każda linia na innej pozycji (to samo pole z tych samych kart: jedna linia).
    const look=id=>lines.cards[id]
    const own=lines.own.map(unpackLine),solver=lines.lines.map(unpackLine)
    assert.equal(new Set([...own,...solver].map(l=>presetSpot(l,look))).size,own.length+solver.length,p.id)
    assert.equal(new Set(solver.map(l=>l.key)).size,solver.length)
  }
  // Rozmiar danych w repozytorium: kilka MB łącznie.
  const size=all.reduce((n,p)=>n+readFileSync(p.lines).length,0)
  assert.ok(size<5e6,'presets '+size)
})
test('Talie wbudowane: pakiety combo przechodzą kontrolę TCG i import, każda linia odtwarza się (replay)',()=>{
  for(const p of all.filter(p=>p.combos||p.guides)){
    const {deck,combos,lines}=loaded.get(p.id),list=JSON.parse(combos)
    for(const e of list.lines){
      const raw=manualSteps(deck,e.opening,e.picks,e.end??null)
      assert.ok(replay(deck,e.opening,{...raw,...(e.win?{win:true}:{}),...(e.damage?{damage:e.damage}:{})}),p.id+' '+e.name)
    }
    const r=manualImportList(deck,combos).results
    assert.ok(r.every(x=>x.ok),p.id+' '+r.filter(x=>!x.ok).map(x=>x.reason).join('; '))
    // Gotowe własne combo w pliku linii to te same linie co z importu pakietu (znaczek „Własne”: source import).
    assert.deepEqual(lines.own.map(l=>[l.opening,l.picks,l.source.kind]),list.lines.map(e=>[e.opening,e.picks,'import']))
  }
  // Pakiet z kartą zakazaną w TCG jest odrzucany tak samo jak przy imporcie (Called by the Grave).
  const {deck,combos}=loaded.get('memento'),bad=JSON.parse(combos)
  bad.lines[0]={...bad.lines[0],cards:[...bad.lines[0].cards,24224830]}
  const r=manualImportList(deck,bad).results
  assert.equal(r[0].ok,false);assert.equal(r[0].code,'tcg')
})
test('Poradniki mają źródła, a dziewięć wariantów FTK kończy się zwycięstwem',()=>{
 const packs=[...loaded.values()]
 assert.deepEqual(packs.map(p=>p.guideCount),[3,10,7,6,6,7,8,5])
 for(const {lines,guideCount} of packs)for(const l of lines.own.slice(-guideCount)){
  assert.ok(l.title)
  assert.match(l.remarks[0][1],/https:\/\//)
 }
 const toon=loaded.get('toon-ftk').lines.own.slice(-10)
 assert.equal(toon.filter(l=>l.win&&l.damage===8000).length,9)
 assert.equal(toon.filter(l=>!l.win&&l.damage===5000).length,1)
})
test('Poradnik Toon z drugą strefą potworów importuje się i odtwarza, a przeszukiwanie nie rozgałęzia się na tę strefę',()=>{
 const {deck,combos}=loaded.get('toon'),pack=JSON.parse(combos)
 const e=pack.lines.find(e=>e.name==='Rabbit → Shuraig, Double Dragon Lords i Terror')
 const r=manualImportList(deck,JSON.stringify({...pack,lines:[e]})).results
 assert.ok(r[0].ok,r[0].reason)
 const raw=manualSteps(deck,e.opening,e.picks,e.end)
 assert.ok(replay(deck,e.opening,raw))
 // Decyzja 154: strefa poza strzałką Linka to opcja zapasowa (ostatnia) z choices().
 const at=153,zone=raw.steps[at]
 let options,i=0
 run(deck,e.opening,m=>{
  if(!m||options)return
  const list=choices(m,deck)
  if(i===at){options=list;return}
  return optionAtEnd(m,list,e.picks[i],i++===e.end).response
 })
 assert.equal(options.length,2);assert.equal(options.spare,1);assert.equal(e.picks[at],1)
 assert.ok(equal(options[1],zone))
 assert.deepEqual(searchChoices(options),[options[0]])
 assert.deepEqual([...searchChoices(options,zone)],[...options])
 // Ziarno do tej decyzji: dalej solver gra pierwszą wolną strefę, bez gałęzi na zapasową.
 const prefix=raw.steps.slice(0,at),before=deepen(deck,e.opening,{budget:1,seed:prefix})
 assert.deepEqual(before.issues,[])
 const through=before.lines.filter(l=>l.steps.length>at&&prefix.every((s,k)=>equal(s,l.steps[k])))
 assert.ok(through.length)
 assert.ok(through.every(l=>equal(l.steps[at],options[0])))
 // Cały poradnik jako ziarno odtwarza się w przeszukiwaniu razem z wyborem strefy zapasowej.
 const seeded=deepen(deck,e.opening,{budget:1,seed:raw.steps,endTurn:true})
 assert.deepEqual(seeded.issues,[])
 assert.ok(seeded.lines.some(l=>l.steps.length===raw.steps.length&&l.steps.every((s,k)=>equal(s,raw.steps[k]))))
})
test('Zapisana talia dostaje tylko nowe poradniki, raz, z zachowaniem własnych zmian',()=>{
 const pkg=loaded.get('memento'),{lines:file}=pkg
 const mine={...unpackLine(file.own.at(-1)),title:'Moja nazwa'}
 const d={preset:'memento',deck:file.deck,lines:[mine]}
 assert.equal(presetAddGuides({...d,edited:true},pkg),false)
 assert.equal(presetAddGuides({...d,deck:loaded.get('branded').deck},pkg),false)
 assert.equal(presetAddGuides({...d},{...pkg,lines:null}),false)
 assert.equal(presetAddGuides(d,pkg),true)
 assert.equal(d.lines.length,pkg.guideCount)
 assert.equal(d.lines[0],mine)
 d.lines.pop()
 assert.equal(presetAddGuides(d,pkg),false)
 assert.equal(d.lines.length,pkg.guideCount-1)
})
test('Aktualizacja z pierwszej paczki poradników zachowuje usunięcia i dodaje tylko drugą paczkę',()=>{
 const pkg=loaded.get('toon'),{lines:file}=pkg
 const d={preset:'toon',deck:file.deck,guideVersion:1,lines:[unpackLine(file.own[0])]}
 assert.ok(presetAddGuides(d,pkg))
 assert.deepEqual(d.lines.map(l=>l.key),file.own.filter((_,i)=>i!==1).map(l=>l.key))
 assert.equal(presetAddGuides(d,pkg),false)
})
test('Wszystkie wybrane pary odtwarzają się od pierwszego ruchu do zapisanego pola',()=>{
 for(const p of all){
  const {deck,lines}=loaded.get(p.id)
  const pairs=lines.lines.filter(l=>l.opening.length===2).map(unpackLine)
  assert.ok(pairs.length>=4,p.id)
  assert.deepEqual(pairs.map(l=>l.opening),p.pairs.map(o=>o.opening))
  for(const [i,l] of pairs.entries()){
   assert.doesNotThrow(()=>annotate(deck,l),p.id+' '+l.key)
   const target=p.pairs[i].target,last=l.frames.at(-1)
   if(target)assert.ok([...last.monsters,...last.spells].includes(target),p.id)
   if(p.method==='battle')assert.equal(l.battle,p.battle)
   if(p.method==='rival')assert.equal(l.rival,p.rival)
  }
 }
})
test('Talie wbudowane: próbka linii solvera każdej talii odtwarza się w silniku z zapisanych decyzji',()=>{
  for(const p of all){
    const {deck,lines}=loaded.get(p.id)
    const sample=[lines.lines[0],lines.lines.at(-1),lines.lines.reduce((a,b)=>b.picks.length>a.picks.length?b:a)].map(unpackLine)
    for(const l of sample)assert.doesNotThrow(()=>annotate(deck,l),p.id+' '+l.key)
  }
})
test('Talie wbudowane: zwarty zapis etapów odtwarza te same etapy',()=>{
  const {lines}=loaded.get('toon-ftk')
  for(const l of [...lines.own,...lines.lines.slice(0,5)]){
    const full=unpackFrames(l.frames)
    assert.deepEqual(unpackFrames(packFrames(full)),full)
    assert.ok(JSON.stringify(packFrames(full)).length<=JSON.stringify(full).length)
  }
})
test('Talie wbudowane: wczytanie dwa razy nie duplikuje linii, niczego nie usuwa i dokłada tylko brakujące',()=>{
  const {lines:file}=loaded.get('memento')
  const data=()=>({lines:[...file.own,...file.lines].map(unpackLine),coverage:file.coverage,cards:file.cards})
  const entry={id:'x',deck:file.deck,cards:{},coverage:[],lines:[]}
  const first=presetMerge(entry,data())
  assert.equal(first.added,file.own.length+file.lines.length)
  const n=entry.lines.length,cov=entry.coverage.length
  assert.deepEqual(presetMerge(entry,data()),{added:0,skipped:n,openings:0})
  assert.equal(entry.lines.length,n);assert.equal(entry.coverage.length,cov)
  // Talia użytkownika: własna linia (zaimportowane wcześniej combo z innym kluczem) i jedna linia solvera; przywrócenie dokłada resztę.
  const mine={...unpackLine(file.own[0]),key:'moje-combo'},solver=unpackLine(file.lines[3])
  const user={id:'u',deck:file.deck,cards:{...file.cards},coverage:[file.coverage[0]],lines:[mine,solver]}
  const r=presetMerge(user,data())
  assert.equal(r.added,n-2);assert.equal(r.skipped,2)
  assert.equal(user.lines.length,n)
  assert.equal(user.lines[0],mine);assert.equal(user.lines[1],solver)
  assert.equal(user.lines.filter(isOwn).length,file.own.length)
  assert.equal(presetMerge(user,data()).added,0)
})
test('Talie wbudowane: nieaktualny plik linii jest pomijany z komunikatem',()=>{
  const {lines,expected}=loaded.get('branded')
  const stale=presetStatus({...lines,fingerprint:{...lines.fingerprint,cards:'0'}},expected)
  assert.equal(stale.ok,false);assert.match(stale.reason,/baza kart/)
  assert.match(presetStatus({...lines,fingerprint:{...lines.fingerprint,deck:'0'}},expected).reason,/lista talii/)
  assert.match(presetStatus({...lines,version:PRESET_VERSION+1},expected).reason,/format/)
  assert.match(presetStatus(null,expected).reason,/brak pliku/)
  assert.match(presetStatus(lines,{...expected,id:'memento'}).reason,/innej talii/)
  assert.match(presetStale('Branded',stale.reason),/Gotowe linie talii „Branded” są nieaktualne: baza kart.*Pominięto/)
})
test('Talie wbudowane: strona zawiera kafle i dane, skrypt kompiluje się, każdy plik linii jest aktualny',()=>{
  const html=readFileSync('studio.html','utf8')
  const index=JSON.parse(html.match(/<script id="presetIndex" type="application\/json">([^<]*)<\/script>/)[1])
  assert.deepEqual(index.map(p=>p.id),all.map(p=>p.id))
  assert.ok(index.every(p=>!p.stale&&p.lines>0))
  assert.deepEqual(index.map(p=>p.combos),[13,11,7,6,6,7,8,5])
  assert.ok(index.every(p=>p.combos===p.own))
  const data=JSON.parse(gunzipSync(Buffer.from(html.match(/<script id="presets" type="application\/octet-stream">([^<]*)<\/script>/)[1],'base64')))
  for(const p of all){
    const pkg=loaded.get(p.id)
    assert.deepEqual(presetStatus(data[p.id].lines,pkg.expected),{ok:true},p.id)
    assert.equal(data[p.id].guideCount,pkg.guideCount)
    assert.deepEqual(data[p.id].lines.own,pkg.lines.own)
  }
  const at=html.lastIndexOf('<script>'),js=html.slice(at+8,html.indexOf('</script>',at))
  assert.match(js,/function presetOpen\(/);assert.match(js,/function presetMerge\(/)
  assert.doesNotThrow(()=>new PageScript(js))
  assert.ok(card(24224830))
})

test('Talie MCP: kafle, otwieranie i odświeżanie bez starej analizy',async()=>{
 const source=readFileSync('studio-presets.js','utf8')
 const {runInNewContext}=await import('node:vm')
 const entry={id:'mcp-test',name:'Talia MCP',deck:{main:[1],extra:[],side:[]},updated:1,lines:2}
 const make=token=>{
  const library=new Map(),calls=[],base={},window={tcgToken:token}
  const el=(parent,tag,text,cls)=>{const n={tag,text,cls,children:[]};parent.children.push(n);return n}
  const button=(parent,text,fn,cls)=>Object.assign(el(parent,'button',text,cls),{click:fn})
  const context={window,library,base,el,button,$:()=>({textContent:JSON.stringify([{id:'toon',name:'Toon',lines:3}])}),
   desktopAPI:async action=>{calls.push(action);return {decks:[entry]}},presetMethod:()=>'',sameDeck:()=>false,
   saveDeck:d=>library.set(d.id,d),close:()=>{},chooseDeck:d=>calls.push(d),editorOpen:()=>{},editorPreset:()=>{}}
  runInNewContext(source,context)
  return {context,library,calls}
 }
 const parent={children:[]},yes=make('token')
 yes.context.presetTiles(parent)
 await new Promise(resolve=>setImmediate(resolve))
 const grid=parent.children.at(-1)
 assert.equal(grid.children.length,2)
 assert.equal(grid.children[0].children[0].children[0].text,'Toon')
 assert.equal(grid.children[1].children[0].children[1].text,'MCP')
 assert.equal(grid.children[1].children[0].children[3].children[0].text,'Linie • 2')
 grid.children[1].children[0].click()
 const first=yes.library.get('preset-mcp-test')
 assert.equal(first.preset,'mcp-test');assert.equal(first.deck.main[0],1)
 first.lines.push({key:'stare'});first.coverage.push({});first.cards[1]={}
 entry.updated=2;entry.deck={main:[2],extra:[],side:[]}
 grid.children[1].children[0].click()
 const next=yes.library.get('preset-mcp-test')
 assert.notEqual(next,first);assert.equal(next.deck.main[0],2);assert.equal(next.lines.length,0);assert.equal(next.coverage.length,0);assert.equal(Object.keys(next.cards).length,0)
 assert.equal(yes.context.builtinEntry(entry),next)
 yes.context.sameDeck=()=>true
 assert.equal(yes.context.presetHome('toon',entry.deck),null)
 const no=make(''),standalone={children:[]};no.context.presetTiles(standalone)
 await new Promise(resolve=>setImmediate(resolve))
 assert.equal(standalone.children.at(-1).children.length,1);assert.equal(no.calls.length,0)
 const bad=make('token'),failed={children:[]};bad.context.desktopAPI=async()=>{throw Error('offline')}
 bad.context.presetTiles(failed);await new Promise(resolve=>setImmediate(resolve))
 assert.equal(failed.children.at(-1).children.length,1)
})
