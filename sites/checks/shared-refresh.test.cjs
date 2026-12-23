const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const vm=require('node:vm')
test('Odświeżenie wspólnej talii zachowuje linie lub odkłada poprzedni skład',async()=>{
 const source=fs.readFileSync('sites/public/account.js','utf8')
 const body=source.slice(source.indexOf(" if(typeof id==='string'&&id.startsWith('mcp-')){"),source.indexOf(' if(!d&&presetIndex()',source.indexOf(" if(typeof id==='string'&&id.startsWith('mcp-')){")))
 const saved=[]
 const context={id:'mcp-test',accountPost:async()=>({shared:[{id:'mcp-test',name:'Test',list:'ydk',updated:2}]}),
  editorLoad:async()=>({pool:{format:'tcg'}}),edYdkRead:()=>({deck:{main:[1],extra:[],side:[]}}),edCards:()=>({}),
  sameDeck:(a,b)=>a.main[0]===b.main[0],accountLocal:x=>saved.push(x),crypto:{randomUUID:()=> 'archiwum'}}
 const f=vm.runInNewContext('(async function(d){'+body+';return d})',context)
 const original={id:'preset-mcp-test',preset:'mcp-test',title:'Test',builtinUpdated:1,deck:{main:[1],extra:[],side:[]},lines:[{key:'moja'}],coverage:[{opening:[1]}],scope:'all',cards:{}}
 const same=await f(original)
 assert.equal(same.lines[0].key,'moja')
 assert.equal(same.coverage.length,1)
 saved.length=0
 const changed=await f({...original,deck:{main:[2],extra:[],side:[]}})
 assert.equal(saved[0].lines[0].key,'moja')
 assert.equal(saved[0].id,'archive-archiwum')
 assert.equal(changed.lines.length,0)
})
