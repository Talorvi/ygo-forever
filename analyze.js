import {readFileSync,writeFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {name,format,openings} from './cards.js'
import {replay} from './decisions.js'
import {meets,titles} from './profiles.js'
import {sample} from './trials.js'
import {fingerprint} from './discovery.js'
import assert from 'node:assert/strict'
const [path='discovery.json.gz',mode='']=process.argv.slice(2)
const {results,deck,width,budget,seconds,workers}=JSON.parse(gunzipSync(readFileSync(path)))
const hands=openings(deck.main)
assert.deepEqual(results.map(r=>r.opening),hands)
const stats={budget,width,seconds,workers,starts:hands.length,runs:0,visits:0,states:0,issues:{},compared:[],trials:[]}
const names=Object.fromEntries([...deck.main,...deck.extra,...deck.side].map(id=>[id,name(id)]))
const dataset=(profile,title)=>({format,deck,profile,title,names,width,budget,auto:true,results:[],stats})
const general=dataset('auto','Analiza bez wskazanego celu')
const sets=[general],verified=new Map()
function present(r,lines){
  if(mode==='quick')return
  for(const line of lines){
    const key=r.opening.join()+'|'+fingerprint(line)
    if(!verified.has(key)){
      const frames=[],draws=[]
      assert.ok(replay(deck,r.opening,line,frames,{onDraw:cards=>draws.push(...cards.map(c=>c.code))}))
      for(const f of frames)for(const id of Object.values(f.board).flat())names[id]=name(id)
      verified.set(key,{frames,draws})
    }
    Object.assign(line,verified.get(key))
  }
}
function row(r,lines,extra={}){
  const {opening,runs,cut,issues}=r
  present(r,lines)
  return {opening,runs,cut,issues,lines,...extra}
}
for(const r of results){
  stats.runs+=r.runs;stats.visits+=r.visits;stats.states+=r.lines.length
  for(const issue of r.issues)stats.issues[issue]=(stats.issues[issue]||0)+1
  const layouts=new Set()
  const top=[]
  for(const line of r.lines){
    const {monsters,spells,facedown}=line.board
    const key=[monsters,spells,facedown].map(a=>a.slice().sort().join()).join('|')
    if(layouts.has(key))continue
    layouts.add(key)
    if(top.length<2)top.push(line)
  }
  general.results.push(row(r,top,{layouts:layouts.size}))
}
if(mode==='compare'||mode==='quick')for(const profile of ['toon','link']){
  const ref=JSON.parse(readFileSync(profile+'-verified.json'))
  assert.deepEqual(ref.deck,deck)
  assert.deepEqual(ref.results.map(r=>r.opening),hands)
  const report=dataset(profile,titles[profile])
  sets.push(report)
  const counts={profile,base:0,hit:0,exact:0,novel:0,miss:0}
  stats.compared.push(counts)
  results.forEach((r,i)=>{
    const original=ref.results[i].lines[0]
    const matching=r.lines.filter(l=>meets(profile,l.board)).sort((a,b)=>a.actions-b.actions||a.steps.length-b.steps.length)
    const exact=!!original&&r.hashes.includes(fingerprint(original))
    if(original)counts.base++
    if(exact)counts.exact++
    if(matching.length)counts[original?'hit':'novel']++
    else if(original)counts.miss++
    const status=exact?'exact':original?(matching.length?'other':'lost'):(matching.length?'new':'none')
    const lines=matching.slice(0,1)
    if(exact&&mode!=='quick'){
      assert.ok(meets(profile,original.board))
      if(!lines.some(l=>fingerprint(l)===fingerprint(original)))lines.push({...original,old:true})
    }
    const item=row(r,lines,{status})
    if(mode!=='quick'&&status==='new'){
      item.repeat=sample(deck,r.opening,lines[0],profile,10)
      if(r.opening.length===1)item.full=sample(deck,r.opening,lines[0],profile,100,true)
      stats.trials.push({profile,opening:r.opening.map(name),repeat:item.repeat,full:item.full,draws:lines[0].draws.map(name)})
    }
    report.results.push(item)
  })
}
stats.replayed=verified.size
console.log(stats)
if(mode!=='quick'){
  writeFileSync('summary.json',JSON.stringify(stats,null,2))
  const json=JSON.stringify(sets).replaceAll('<','\\u003c')
  writeFileSync('analysis.json',json)
  writeFileSync('explorer.html',readFileSync('template.html','utf8').replace('/*DATA*/',()=>json))
}
