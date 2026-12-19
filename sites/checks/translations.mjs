// Run against a local D1 preview with a test-only writer key of 64 zeros.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {gunzipSync} from 'node:zlib'
const hash=s=>createHash('sha256').update(s).digest('hex')
const cards=JSON.parse(gunzipSync(readFileSync('public/cards.bin')))
const code=54550967
const src=hash(JSON.stringify([cards[code][0],cards[code][5]])).slice(0,16)
const call=async(body,service=false)=>{
 const headers={'Content-Type':'application/json',...(service?{'x-tcg-writer':'0'.repeat(64)}:
  {'x-arena':'1','oai-authenticated-user-id':'local-demo'})}
 const r=await fetch('http://127.0.0.1:49189/api/translations',{method:'POST',headers,body:JSON.stringify(body),redirect:'error'})
 return {status:r.status,...await r.json()}
}
const lang='zz'
const entry={at:Date.now(),src,result:{code,lang,model:'chatgpt',review:false,text:'fixture',psct:{blocks:[],segments:[]}}}
const request={op:'push',lang,entries:[entry]}
assert.equal((await call(request)).status,403)
assert.equal((await call(request,true)).changed,1)
assert.equal((await call(request,true)).changed,0)
entry.at--
entry.result.text='outdated'
assert.equal((await call(request,true)).changed,0)
entry.src='invalid'
assert.deepEqual((await call(request,true)).skipped,[code])
const {item}=await call({op:'card',code,lang})
assert.equal(item.text,'fixture')
assert.deepEqual(item.psct,entry.result.psct)
assert.equal((await call({op:'status',lang})).count,1)
console.log('PASS authorization, duplicates, freshness, source and PSCT')
