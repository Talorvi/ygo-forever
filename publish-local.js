import {readFileSync,writeFileSync} from 'node:fs'
import {fingerprint} from './discovery.js'
import {name} from './cards.js'
import assert from 'node:assert/strict'
const read=f=>readFileSync(f,'utf8').replaceAll('\r\n','\n')
const data=JSON.parse(read('analysis.json'))
const fields=JSON.parse(read('fields.json'))
const study=data.length>1?JSON.parse(read('consistency.json')):[]
function attach(opening,line){
  const key=opening.join()+'|'+fingerprint(line)
  assert.ok(fields[key],key)
  line.tests=fields[key]
}
for(const set of data){
  for(const r of set.results)for(const l of r.lines)attach(r.opening,l)
  for(const id of [12580477,18144506,60303245,53094821])set.names[id]=name(id)
}
for(const item of study){
  attach(item.opening,item.line)
  item.direct=item.cases.filter(c=>c.status==='direct').length
  item.success=item.direct+item.cases.filter(c=>c.status==='alt').length
  assert.ok(item.cases.every(c=>c.status!=='error'))
}
data[0].study=study
if(study.length)data[0].random=JSON.parse(read('random-hands.json'))
const html=read('template.html')
 .replace('</style>',read('dashboard.css')+'</style>')
 .replace('<nav id="switch">','<nav id="view"></nav><section id="dashboard"></section><div id="existing"><nav id="switch">')
 .replace('</main>','</div></main>')
 .replace('const sets=Array.isArray(input)?input:[input]',s=>s+'\n'+read('dashboard.js'))
 .replace('const {board,steps}=line','const {board,steps}=line\n describeField(el,line)')
 .replace('load(sets[0])','load(sets[0])\nif(study.length)startDashboard()')
 .replace('/*DATA*/',()=>JSON.stringify(data).replaceAll('<','\\u003c'))
writeFileSync('explorer04.html',html)
const csv=['cel,starter,wersja,proby,podstawowa,alternatywna,bez_wyniku,razem']
for(const r of study){
  csv.push([r.profile,'"'+name(r.opening[0]).replaceAll('"','""')+'"',r.source,r.cases.length,r.direct,r.success-r.direct,r.cases.length-r.success,r.success].join(','))
}
writeFileSync('starters.csv',csv.join('\r\n')+'\r\n')
