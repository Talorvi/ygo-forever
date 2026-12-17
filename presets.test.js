import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {Script as PageScript} from 'node:vm'
import {presetManifest,presetLoad} from './presets.js'
import {presetStatus,presetStale,presetMerge,presetSpot,packFrames,unpackFrames,unpackLine,sameDeck,PRESET_VERSION} from './preset-data.js'
import {tcgProblems,card} from './cards.js'
import {manualSteps,manualImportList} from './manual.js'
import {replay} from './decisions.js'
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
  for(const p of all.filter(p=>p.combos)){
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
  assert.deepEqual(index.filter(p=>p.combos).map(p=>[p.id,p.combos,p.own]),[['memento',10,10],['toon-ftk',1,1]])
  const data=JSON.parse(gunzipSync(Buffer.from(html.match(/<script id="presets" type="application\/octet-stream">([^<]*)<\/script>/)[1],'base64')))
  for(const p of all)assert.deepEqual(presetStatus(data[p.id].lines,loaded.get(p.id).expected),{ok:true},p.id)
  const at=html.lastIndexOf('<script>'),js=html.slice(at+8,html.indexOf('</script>',at))
  assert.match(js,/function presetOpen\(/);assert.match(js,/function presetMerge\(/)
  assert.doesNotThrow(()=>new PageScript(js))
  assert.ok(card(24224830))
})
