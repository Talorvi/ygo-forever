import {writeFileSync,mkdirSync} from 'node:fs'
import {spawn} from 'node:child_process'
import {availableParallelism} from 'node:os'
import {fileURLToPath} from 'node:url'
import {presetManifest,presetLoad} from './presets.js'
import {PRESET_FORMAT,PRESET_VERSION,packLine,presetSpot} from './preset-data.js'
import {analyze} from './opening-analysis.js'
import {lookup} from './studio-engine.js'
import {manualImportList} from './manual.js'
import {traps} from './interruptions.js'
import {format,card} from './cards.js'

// npm run build:presets [id…]: gotowe linie talii wbudowanych (presets/<id>.lines.json).
// Otwarcia solo, metoda 1.3 z budżetem 12 oraz zalecana metoda talii; limity w rozgrywkach, bez zegara, więc wynik jest
// ten sam przy każdym uruchomieniu. Każda talia liczy się w osobnym procesie.
export const PRESET_BUDGET=12
export const PAIR_BUDGET=48
// Rozmiar: najwyżej tyle linii na otwarcie i metodę (najlepsze według kolejności pickFields; analiza strony daje do 5).
export const PRESET_PER_OPENING=5
const methodArgs=p=>{
 const m=p.method||'deep'
 // analyze(deck,opening,budget,target,reference,dual,simulate,deep,endTurn,burn,battle,rival)
 return {deep:[false,false,null,null],end:[true,false,null,null],burn:[false,true,null,null],battle:[false,false,p.battle||'empty',null],rival:[false,false,null,p.rival||'special']}[m]
}
export function presetLines(p,{budget=PRESET_BUDGET,openings,log=()=>{}}={}){
 const {deck,combos,expected}=presetLoad(p)
 if(!methodArgs(p))throw Error(p.id+': nieznana metoda '+p.method)
 const methods=[...new Set(['deep',p.method||'deep'])]
 const solo=(openings??[...new Set(deck.main)]).map(id=>[id])
 const coverage=new Map(),lines=[],seen=new Set(),ids=new Set()
 const look=id=>card(id)
 for(const opening of solo){
  let n=0
  for(const m of methods){
   const [endTurn,burn,battle,rival]=methodArgs({...p,method:m})
   const r=analyze(deck,opening,budget,0,false,false,false,true,endTurn,burn,battle,rival)
   const k=opening.join(),c=coverage.get(k)
   if(!c)coverage.set(k,{...r.coverage,issues:[...r.coverage.issues]})
   else{c.runs+=r.coverage.runs;c.issues=[...new Set([...c.issues,...r.coverage.issues])];if(c.fields&&r.coverage.fields)c.fields=[...new Map([...c.fields,...r.coverage.fields].map(f=>[f.join(),f])).values()]}
   for(const l of r.lines.slice(0,PRESET_PER_OPENING)){
    const spot=presetSpot(l,look)
    if(seen.has(spot))continue
    seen.add(spot)
    lines.push({...l,key:opening.join('-')+'_'+n++})
   }
  }
  log(p.id+' '+card(opening[0])?.name+' · linii '+n)
 }
 // Pary wybrane do ćwiczeń. Dla każdej zapisujemy jedną sprawdzoną linię
 // zalecanej metody, opcjonalnie z konkretną kartą na polu końcowym.
 const pairs=openings?[]:p.pairs||[]
 for(const {opening,target} of pairs){
  const pool=deck.main.slice()
  if(opening.length!==2||!opening.every(id=>{
   const i=pool.indexOf(id)
   if(i<0)return false
   pool.splice(i,1)
   return true
  }))throw Error(p.id+': nieprawidłowa para '+opening)
  const r=analyze(deck,opening,PAIR_BUDGET,0,false,false,false,true,...methodArgs(p))
  const line=r.lines.find(l=>{
   const f=l.frames.at(-1)
   return !target||f.monsters.includes(target)||f.spells.includes(target)
  })
  if(!line||coverage.has(opening.join()))throw Error(p.id+': brak unikalnej linii dla '+opening)
  coverage.set(opening.join(),r.coverage)
  lines.push(line)
 }
 let own=[]
 if(combos){
  const res=manualImportList(deck,combos)
  const bad=res.results.filter(r=>!r.ok)
  if(bad.length)throw Error(p.id+': pakiet combo nie przechodzi importu • '+bad.map(r=>r.label+': '+r.reason).join(' | '))
  own=res.results.map(r=>r.line)
 }
 for(const l of [...lines,...own])for(const f of l.frames)for(const id of [...f.monsters,...f.spells,...f.hand,...f.grave,...f.banished,...(f.rival||[]).filter(Boolean).map(x=>x[0])])if(id)ids.add(id)
 return {format:PRESET_FORMAT,version:PRESET_VERSION,id:p.id,fingerprint:{deck:expected.deck,cards:expected.cards},cardFormat:format,
  settings:{budget,methods,openings:pairs.length?'solo+selected-pairs':'solo',...(pairs.length?{pairs:pairs.length,pairBudget:PAIR_BUDGET}:{}),perOpening:PRESET_PER_OPENING,...(p.battle?{battle:p.battle}:{}),...(p.rival?{rival:p.rival}:{})},
  deck,coverage:[...coverage.values()],cards:lookup([...deck.main,...deck.extra,...deck.side,...traps,...ids]),lines,own}
}
// Plik: nagłówek w jednym wierszu, potem jedna linia na wiersz (czytelne różnice w gicie).
export function presetText(file){
 const {lines,own,cards,coverage,...head}=file
 const rows=l=>l.map(x=>JSON.stringify(packLine(x))).join(',\n')
 return JSON.stringify(head).slice(0,-1)+',\n"coverage":'+JSON.stringify(coverage)+',\n"cards":'+JSON.stringify(cards)+
  ',\n"own":[\n'+rows(own)+'\n],\n"lines":[\n'+rows(lines)+'\n]}\n'
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const all=presetManifest(),one=process.argv.indexOf('--one')
 if(one>=0){
  const p=all.find(x=>x.id===process.argv[one+1])
  if(!p)throw Error('Brak talii wbudowanej '+process.argv[one+1])
  const t0=performance.now()
  const file=presetLines(p)
  mkdirSync('presets',{recursive:true})
  const text=presetText(file)
  writeFileSync(p.lines,text)
  console.log(p.id+' • '+file.lines.length+' linii solvera, '+file.own.length+' własnych combo, '+file.coverage.length+' otwarć, '+(text.length/1024).toFixed(0)+' KB, '+((performance.now()-t0)/1000).toFixed(1)+' s')
 }else{
  const want=process.argv.slice(2).filter(a=>!a.startsWith('-'))
  const todo=all.filter(p=>p.lines&&(!want.length||want.includes(p.id)))
  for(const w of want)if(!all.some(p=>p.id===w))throw Error('Brak talii wbudowanej '+w)
  let next=0,failed=0
  const run=()=>new Promise(done=>{
   const go=()=>{
    if(next>=todo.length)return done()
    const p=todo[next++]
    const child=spawn(process.execPath,[fileURLToPath(import.meta.url),'--one',p.id],{stdio:['ignore','inherit','inherit']})
    child.on('exit',code=>{if(code){failed++;console.error(p.id+': błąd ('+code+')')}go()})
   }
   go()
  })
  await Promise.all(Array.from({length:Math.max(1,Math.min(todo.length,availableParallelism()-1))},run))
  if(failed)process.exitCode=1
 }
}
