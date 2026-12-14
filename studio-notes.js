import {readFileSync,writeFileSync} from 'node:fs'
import {gzipSync,gunzipSync} from 'node:zlib'
import {annotate,lookup} from './studio-engine.js'
// node studio-notes.js  • dopisuje notatki decyzji (step-notes.js) do zapisanych linii wbudowanych przykładów,
// bez ponownego wyszukiwania. Odtwarza zapisane decyzje w silniku; reszta danych zostaje bez zmian.
function fill(data){
 let lines=0,failed=0
 const seen=new Set()
 const walk=x=>{
   if(!x||typeof x!=='object'||seen.has(x))return
   seen.add(x)
   if(Array.isArray(x.picks)&&Array.isArray(x.frames)&&Array.isArray(x.opening)){
     try{
       const r=annotate(data.deck,x)
       x.frames.forEach((f,i)=>{f.notes=r.notes[i];f.quizzes?.forEach((q,j)=>{q.notes=r.alts[i][j]})})
       lines++
     }catch(e){failed++;console.log(x.key,e.message)}
     return
   }
   for(const v of Array.isArray(x)?x:Object.values(x))walk(v)
 }
 walk(data)
 const fresh=lookup(Object.keys(data.cards).map(Number))
 for(const [id,c] of Object.entries(fresh))if(c.strings&&data.cards[id])data.cards[id].strings=c.strings
 return {lines,failed}
}
const seed=JSON.parse(readFileSync('studio-seed.json'))
console.log('studio-seed.json',fill(seed))
writeFileSync('studio-seed.json',JSON.stringify(seed))
const store='insight-example.json.gz'
const example=JSON.parse(gunzipSync(readFileSync(store)))
console.log(store,fill(example))
writeFileSync(store,gzipSync(JSON.stringify(example),{level:9}))
