import {readFileSync,writeFileSync} from 'node:fs'
import {probe,RAIGEKI,DUSTER} from './probe-field.js'
import {fingerprint} from './discovery.js'
import {name} from './cards.js'
const sets=JSON.parse(readFileSync('analysis.json'))
const deck=sets[0].deck
const lines=new Map()
for(const set of sets)for(const r of set.results)for(const line of r.lines){
  lines.set(r.opening.join()+'|'+fingerprint(line),{opening:r.opening,line})
}
if(sets.length>1)for(const profile of ['toon','link']){
  const ref=JSON.parse(readFileSync(profile+'-verified.json'))
  for(const r of ref.results)if(r.opening.length===1&&r.lines[0]){
    const line=r.lines[0]
    lines.set(r.opening.join()+'|'+fingerprint(line),{opening:r.opening,line})
  }
}
const fields={}
let done=0
for(const [key,{opening,line}] of lines){
  fields[key]=[RAIGEKI,DUSTER].map(spell=>{
    try{
      const test=probe(deck,opening,line,spell)
      if(test.reply){
        const control=probe(deck,opening,line,spell,false)
        if(control.status!=='resolved')throw Error('Niepełna kontrola')
        test.pass=control.after
      }
      return test
    }catch(error){return {spell,status:'error',error:error.message}}
  })
  if(++done%100===0)console.log(done,lines.size)
}
for(const spell of [RAIGEKI,DUSTER]){
  const counts={}
  for(const t of Object.values(fields).flat().filter(t=>t.spell===spell)){
    const k=t.error??(t.negated?'negated':t.reply?name(t.reply):t.status)
    counts[k]=(counts[k]??0)+1
  }
  console.log(name(spell),counts)
}
writeFileSync('fields.json',JSON.stringify(fields))
