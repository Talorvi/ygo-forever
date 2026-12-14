import {followup} from './followup.js'
import {gunzipSync} from 'node:zlib'
import {fieldKeys,comparePair} from './studio-analysis.js'
import {readFileSync,writeFileSync} from 'node:fs'
import {lesson,lookup} from './studio-engine.js'
import {fingerprint} from './discovery.js'
import {format} from './cards.js'
const read=f=>JSON.parse(readFileSync(f+'.json'))
const sets=read('analysis'),{deck}=sets[0],traps=read('handtraps')
const seed={id:'toon',title:'Toon Tri-Brigade',deck,format,lines:[],coverage:sets[0].results.map(r=>({opening:r.opening,issues:r.issues,runs:r.runs})),cards:lookup([...Object.values(deck).flat(),...traps.traps,27204312]),traps:traps.traps}
const cache=new Map()
function add(o,l,tag){
 const key=o.join()+'|'+fingerprint(l)
 if(!cache.has(key)){
   const row={...lesson(deck,o,l),key:fingerprint(l).slice(0,20)+o.join('-'),tags:[]}
   cache.set(key,row)
   seed.lines.push(row)
 }
 const row=cache.get(key)
 if(tag&&!row.tags.includes(tag))row.tags.push(tag)
 return row
}
for(const [i,r] of read('consistency').entries()){
 const row=add(r.opening,r.line,r.profile)
 row.probes=traps.rows[i].probes
}
for(const s of sets)for(const r of s.results)for(const l of r.lines)add(r.opening,l,s.profile==='auto'?null:s.profile)
const raw=JSON.parse(gunzipSync(readFileSync('discovery.json.gz')))
if(JSON.stringify(raw.deck)!==JSON.stringify(seed.deck))throw Error('Niezgodność talii referencyjnej')
seed.budget=raw.budget
const current=JSON.parse(gunzipSync(readFileSync('discovery08.json.gz')))
if(JSON.stringify(current.deck)!==JSON.stringify(seed.deck)||current.budget!==raw.budget)throw Error('Niezgodność danych 0.8')
const layout=l=>fieldKeys(l.board).join()
const known=new Set(seed.lines.map(l=>l.opening.join()+'|'+fieldKeys(l.frames.at(-1)).join()))
for(const [i,r] of current.results.entries()){
 const before=raw.results[i]
 if(before.opening.join()!==r.opening.join())throw Error('Niezgodność kolejności otwarć')
 const past=new Set(before.lines.map(layout)),now=new Map()
 for(const l of r.lines){
   const key=layout(l)
   if(!now.has(key)||now.get(key).actions>l.actions)now.set(key,l)
 }
 const extra=[...now.keys()].filter(k=>!past.has(k))
 const missing=[...past].filter(k=>!now.has(k))
 seed.coverage[i]={opening:r.opening,issues:r.issues,runs:r.runs,stats:r.stats,before:past.size,after:now.size,gained:extra.length,lost:missing.length}
 for(const k of extra){
   if(k&&!known.has(r.opening.join()+'|'+k))add(r.opening,now.get(k),'fresh')
 }
}
const solos=new Map()
for(const {opening,lines,issues} of raw.results.filter(r=>r.opening.length===1)){
  solos.set(opening[0],{opening,fields:lines.map(l=>fieldKeys(l.board)),issues})
}
for(const r of current.results.filter(x=>x.opening.length===1)){
 const ref=solos.get(r.opening[0])
 ref.fields.push(...r.lines.map(l=>fieldKeys(l.board)))
 ref.issues.push(...r.issues)
}
for(const l of seed.lines)if(l.opening.length===1)solos.get(l.opening[0]).fields.push(fieldKeys(l.frames.at(-1)))
seed.references=[...solos.values()]
for(const l of seed.lines)l.comparison=comparePair(l,solos)
for(const l of seed.lines)l.next=followup(deck,l)
console.log(seed.lines.length,'Tura 3',seed.lines.filter(l=>!l.next.issue).length)
writeFileSync('studio-seed.json',JSON.stringify(seed))
