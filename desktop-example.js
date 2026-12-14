import {Queue} from './desktop-queue.js'
import {readFileSync,writeFileSync,mkdtempSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
const q=new Queue(join(mkdtempSync(join(tmpdir(),'tcg-example-')),'queue.sqlite'))
const id=q.add({title:'Toon Tri-Brigade',ydk:readFileSync('toon.ydk','utf8'),kind:'opt',n:60,hold:200,limit:8,goal:{type:'extra'},budget:2,seed:2026,threads:2})
const timer=setInterval(()=>{
 const job=q.list()[0]
 console.log(job.state,job.count,job.total)
 if(job.state==='failed'){clearInterval(timer);q.close();throw Error(job.error)}
 if(job.state==='done'){
   const report=q.result(id)
   const {scores,chosen,rates,paired}=report.data
   console.log(scores,chosen,rates,paired)
   writeFileSync('desktop-example.json',JSON.stringify(report))
   clearInterval(timer);q.close()
 }
},3000)
