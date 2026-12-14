import {readFileSync,writeFileSync} from 'node:fs'
import {replay,extendSolo,search} from './search.js'
import {meets} from './profiles.js'
import assert from 'node:assert/strict'
import {name,openings} from './cards.js'
const profiles=['toon','link'].map(file=>JSON.parse(readFileSync(file+'.json')))
for(const data of profiles){
  assert.deepEqual(data.deck,profiles[0].deck)
  assert.deepEqual(data.results.map(r=>r.opening),openings(data.deck.main))
  const solo=new Map(data.results.filter(r=>r.opening.length===1&&r.lines.length).map(r=>[r.opening[0],r.lines[0]]))
  for(const r of data.results){
    if(r.lines.length||r.opening.length!==2)continue
    for(const id of new Set(r.opening)){
      if(!solo.has(id))continue
      r.runs++
      const line=extendSolo(data.deck,r.opening,data.profile,solo.get(id))
      if(line){r.lines.push(line);r.extended=true;break}
    }
    if(!r.lines.length&&r.opening.some(id=>solo.has(id))){
      const deep=search(data.deck,r.opening,{profile:data.profile,depth:128,budget:32})
      r.runs+=deep.runs
      r.cut+=deep.cut
      r.issues.push(...deep.issues)
      r.lines=deep.lines
      r.deep=true
    }
  }
  writeFileSync(data.profile+'-verified.json',JSON.stringify(data))
  for(const r of data.results) for(const line of r.lines){
    line.frames=[]
    assert.ok(meets(data.profile,line.board))
    assert.ok(replay(data.deck,r.opening,line,line.frames))
    assert.deepEqual(line.frames.at(-1).board,line.board)
    for(const frame of line.frames)for(const id of Object.values(frame.board).flat())data.names[id]=name(id)
  }
  console.log(data.profile,data.results.filter(r=>r.lines.length).length,'powtórzonych otwarć')
}
const json=JSON.stringify(profiles).replaceAll('<','\\u003c')
writeFileSync('study.html',readFileSync('template.html','utf8').replace('/*DATA*/',()=>json))
