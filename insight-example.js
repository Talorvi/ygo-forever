import {readFileSync,writeFileSync,mkdtempSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {gzipSync,gunzipSync} from 'node:zlib'
import {insightReport,insightGuide,insightRankingTable,insightChokeTable,insightReason} from './insight-data.js'
import {labCsv} from './studio-lab-data.js'
// node insight-example.js [wątki]   • the whole job for toon.ydk, then the reports
// node insight-example.js --export  • the reports again from the stored result
const store='insight-example.json.gz'
function publish(data){
 const report=insightReport(data)
 writeFileSync('Toon/Toon-1.2-ranking.csv',labCsv(insightRankingTable(data,report)))
 writeFileSync('Toon/Toon-1.2-choke-pointy.csv',labCsv(insightChokeTable(data,report)))
 writeFileSync('Toon/Toon-1.2-poradnik.md',insightGuide(data,report,20))
 const name=id=>data.cards[id].name
 console.log('Linie',report.rows.length,'bez testu',report.skipped.length,'otwarcia w kolejności nauki',report.order.length)
 console.log(insightReason(data,report,report.first).join('\n'))
 console.log(report.order.slice(0,5).map(x=>x.place+'. '+x.row.opening.map(name).join(' + ')+' • '+x.row.total+' • '+x.value).join('\n'))
 console.log(report.chokes.slice(0,5).map(c=>name(c.id)+' • linie '+c.lines+' • '+c.misses+' / '+c.tests).join('\n'))
}
if(process.argv.includes('--export'))publish(JSON.parse(gunzipSync(readFileSync(store))))
else{
 const {Queue}=await import('./desktop-queue.js')
 const {machine}=await import('./desktop-plan.js')
 const q=new Queue(join(mkdtempSync(join(tmpdir(),'tcg-insight-')),'queue.sqlite'))
 const id=q.add({title:'Toon Tri-Brigade • ranking 1.2',ydk:readFileSync('toon.ydk','utf8'),kind:'insight',scope:'all',
   budget:12,traps:8,routes:2,search:24,threads:Number(process.argv[2])||machine().suggested})
 const started=Date.now()
 const timer=setInterval(()=>{
   const job=q.list()[0]
   console.log(job.state,job.count,job.total,Math.round((Date.now()-started)/1000)+' s')
   if(job.state==='failed'){clearInterval(timer);q.close();throw Error(job.error)}
   if(job.state!=='done')return
   clearInterval(timer)
   const {data}=q.result(id)
   q.close()
   data.id='toon-12'
   writeFileSync(store,gzipSync(JSON.stringify(data),{level:9}))
   console.log('Jednostki',job.count,'linie',job.lines,'ostrzeżenia',job.warnings)
   publish(data)
 },15000)
}
