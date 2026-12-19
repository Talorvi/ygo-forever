import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {crc32} from 'node:zlib'
import {runInNewContext} from 'node:vm'

// No card art or remote service is required for these checks.
function ui(fetch){
 const context={window:{arenaScope:'local'},Blob,TextEncoder,fetch,setTimeout:fn=>fn()}
 runInNewContext(readFileSync(new URL('../public/pictures.js',import.meta.url),'utf8'),context)
 return context
}

test('A transient upstream failure retries once, a rate limit stops immediately',async()=>{
 let calls=0
 const ctx=ui(async()=>++calls===1?Response.json({error:'network'},{status:502}):new Response('sample',{headers:{'Content-Type':'image/jpeg'}}))
 const signal=new AbortController().signal
 assert.equal(await (await ctx.fetchPicture('/api/art',signal)).text(),'sample')
 assert.equal(calls,2)
 ctx.fetch=async()=>{calls++;return Response.json({error:'limit'},{status:429})}
 await assert.rejects(ctx.fetchPicture('/api/art',signal),{code:'limit'})
 assert.equal(calls,3)
})

test('Archive preserves card and cropped file names, offsets and checksums',async()=>{
 const files=['123.jpg','123.art.jpg'].map(name=>({name,data:Buffer.from(name+' demo')}))
 const data=Buffer.from(await ui().pictureZip(files).arrayBuffer())
 const end=data.length-22
 assert.equal(data.readUInt32LE(end),0x06054b50)
 assert.equal(data.readUInt16LE(end+10),files.length)
 let offset=data.readUInt32LE(end+16)
 for(const f of files){
  assert.equal(data.readUInt32LE(offset),0x02014b50)
  const header=data.readUInt32LE(offset+42)
  assert.equal(data.readUInt32LE(header),0x04034b50)
  assert.equal(data.readUInt32LE(offset+16),crc32(f.data))
  assert.equal(data.toString('utf8',offset+46,offset+46+f.name.length),f.name)
  const start=header+30+f.name.length
  assert.deepEqual(data.subarray(start,start+f.data.length),f.data)
  offset+=46+f.name.length
 }
 assert.equal(offset,end)
})
