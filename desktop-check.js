import {readFileSync,writeFileSync} from 'node:fs'
import {alignDecks,handTest} from './hands09.js'
import {parse} from './cards.js'
import {handCsv,labCsv,tallyHands,pairedHands} from './studio-lab-data.js'
import {Worker,isMainThread,workerData,parentPort} from 'node:worker_threads'
const {data,deck}=JSON.parse(readFileSync('desktop-example.json'))
const lists=alignDecks(deck,parse(data.ydk))
const config={seed:data.seed,budget:6,goal:data.goal}
if(isMainThread){
 const rows=await Promise.all(lists.map((_,i)=>new Promise((resolve,reject)=>{
   const w=new Worker(new URL(import.meta.url),{workerData:i})
   w.once('message',resolve);w.once('error',reject)
 })))
 for(const [i,set] of rows.entries())for(const [j,r] of set.entries()){
   if(String(r.hand)!==String(data.rows[i][j].hand))throw Error('Różne ręce kontrolne')
 }
 const {cards}=JSON.parse(readFileSync('studio-seed.json'))
 writeFileSync('desktop-check.csv',handCsv({config,cards,rows}))
 writeFileSync('desktop-validation.csv',handCsv({config:{...config,budget:data.budget},cards,rows:data.rows}))
 writeFileSync('desktop-ranking.csv',labCsv([['Zmiana','Trafienia','Próby','Ostrzeżenia'],...data.scores.map(s=>[s.label,s.hits,s.n,s.issues])]))
 console.log(rows.map(tallyHands),pairedHands(...rows))
}else{
 const results=[]
 for(let i=0;i<data.hold;i++)results.push(handTest(lists[workerData],config,data.n+i))
 parentPort.postMessage(results)
}
