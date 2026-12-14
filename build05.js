import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import './publish-local.js'
import {name} from './cards.js'
const read=f=>readFileSync(f,'utf8').replaceAll('\r\n','\n')
const load=f=>JSON.parse(read(f+'.json'))
const study=load('consistency'),data=load('handtraps'),full=load('ash-hands')
data.full=full
const goal=p=>p==='link'?'Shuraig':'Toon Terror'
const start=r=>[goal(r.profile),name(r.opening[0])]
const quoted=s=>'"'+String(s).replaceAll('"','""')+'"'
const save=(file,rows)=>writeFileSync(file,'\ufeff'+rows.map(row=>row.map(quoted).join(';')).join('\r\n')+'\r\n')
const results=[['Cel','Starter','Handtrap','Okno','Moment','Cel odpowiedzi','Indeks celu','Wynik','Dobrania','Przebiegi']]
const ash=[['Cel','Starter','Próba','Ręka','Moment','Wynik','Przebiegi']]
const values={direct:'Bez zmiany wyborów',adapted:'Zmieniona linia',miss:'Bez wyniku'}
assert.equal(study.length,data.rows.length)
assert.equal(study.length,full.rows.length)
for(const [i,row] of data.rows.entries()){
 const sample=full.rows[i]
 assert.deepEqual(start(row),start(study[i]))
 assert.deepEqual(start(sample),start(row))
 assert.equal(sample.list.length,Math.min(full.limit,study[i].cases.filter(c=>c.status==='direct').length))
 for(const p of row.probes){
   assert.deepEqual(p.errors,[])
   assert.equal(new Set(p.tests.map(t=>t.number)).size,p.windows)
   if(!p.windows)results.push([...start(row),name(p.trap),0,'','','','Brak okna','',''])
   for(const t of p.tests)results.push([...start(row),name(p.trap),t.number,t.when,t.target?name(t.target.id):'',t.target?.slot??'',values[t.outcome],t.draws,t.runs])
 }
 for(const t of sample.list){
   assert.ok(values[t.outcome])
   ash.push([...start(row),t.n,t.hand.map(name).join(' + '),t.when,values[t.outcome],t.runs])
 }
}
save('okna.csv',results)
save('ash.csv',ash)
const html=read('explorer04.html')
 .replace('</style>',()=>read('trap-view.css')+'</style>')
 .replace('<section id="dashboard">','<section id="interruptions"></section><section id="dashboard">')
 .replace('</script></html>',()=>read('trap-view.js')+'\nsets[0].interruptions='+JSON.stringify(data).replaceAll('<','\\u003c')+';startTrapView()\n</script></html>')
assert.ok(html.includes('startTrapView()'))
writeFileSync('explorer05.html',html)
for(const profile of ['toon','link']){
 const ts=full.rows.filter(r=>r.profile===profile).flatMap(r=>r.list)
 console.log(profile,ts.length,ts.filter(t=>t.outcome!=='miss').length)
}
const ranking=[['Cel','Starter','Liczba handtrapów z co najmniej jedną próbą bez wyniku (z 7)','Fuwalos maksimum dobrań','Pełne ręce po Ash','Osiągnięty cel po Ash','Odsetek po Ash']]
for(const [i,r] of data.rows.entries()){
 const hands=full.rows[i].list
 const hit=hands.filter(t=>t.outcome!=='miss').length
 const risks=r.probes.filter(p=>p.trap!==42141493&&p.tests.some(t=>t.outcome==='miss')).length
 ranking.push([...start(r),risks,Math.max(0,...r.probes.at(-1).tests.map(t=>t.draws)),hands.length,hit,(100*hit/hands.length).toFixed(1).replace('.',',')+'%'])
}
save('ranking.csv',ranking)
