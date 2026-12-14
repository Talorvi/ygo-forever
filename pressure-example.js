import {readFileSync,writeFileSync} from 'node:fs'
import {fieldTrial} from './pressure-field.js'
import {pressure} from './pressure.js'
import {labCsv} from './studio-lab-data.js'
import {trialTable,trialHeader} from './studio-pressure-data.js'
import {name} from './cards.js'
const seed=JSON.parse(readFileSync('studio-seed.json'))
const samples=[]
const rows=[trialHeader()],summary=[['Linia','Starter','Pole','Okna badane','Dwie aktywacje','Pełne pole po obu','Źródła obrony Raigeki → Duster','Źródła obrony Duster → Raigeki','Uwagi']]
const routes=seed.lines.filter(l=>l.opening.length===1||['14816857,91500017','14816857,73628505'].includes(l.opening.join()))
for(const l of routes){
 const f=l.frames.at(-1),goal=[...f.monsters,...f.spells]
 if(!goal.length)continue
 const info=[l.key,l.opening.map(name).join(' + '),goal.map(name).join(' + ')]
 try{
   const report=pressure(seed.deck,l,[94145021,24508238])
   const defense=fieldTrial(seed.deck,l)
   const tests=report.groups.flatMap(g=>g.rows)
   const both=tests.filter(r=>r.result?.played.length===2)
   const warnings=new Set([...report.groups.map(g=>g.issue),...tests.flatMap(r=>r.issues),...defense.flatMap(g=>g.issues)].filter(Boolean))
   summary.push([...info,tests.length,both.length,both.filter(r=>r.result.hit).length,...defense.map(g=>g.best?.independent),[...warnings].join(' | ')])
   samples.push({key:l.key,ids:[94145021,24508238],report,defense})
   rows.push(...trialTable(l,{report,defense},name))
 }catch(e){summary.push([...info,'','','','','',e.message])}
 console.log(summary.length-1,summary.at(-1).slice(3))
}
if(rows.some(r=>r.length!==rows[0].length))throw Error('Niepoprawna liczba kolumn')
writeFileSync('pressure-summary.csv',labCsv(summary))
writeFileSync('pressure-results.csv',labCsv(rows))
writeFileSync('pressure-samples.json',JSON.stringify(samples))
