import {readFileSync as file,writeFileSync as put} from 'node:fs'
import {gzipSync,gunzipSync} from 'node:zlib'
import {parse,ids,card} from './cards.js'
const dest=process.argv[2]+'/'
const write=(k,v)=>put(dest+k,typeof v==='string'||Buffer.isBuffer(v)?v:JSON.stringify(v))
const text=f=>file(f,'utf8').replaceAll('\r\n','\n')
await import('./human.mjs')
await import('./table.mjs')
const src=text('studio-build.js')
const start=src.indexOf('const out=await build('),end=src.indexOf("writeFileSync('studio.bundle")
put('arena-build.mjs',src.slice(0,src.indexOf('if(!process.argv'))+"const list=read('data/lists/0TCG.lflist.conf')\n"+src.slice(start,end).replace("'studio-worker.js'","'match-worker.js'").replace('write:false','minify:true,write:false')+"writeFileSync(process.argv[2]+'/public/match.js',out.outputFiles[0].text)")
const presets=JSON.parse(text('presets/index.json')).decks.map(({id,name,ydk,style})=>{
 const d=parse(text(ydk));return {id,name,style,list:['#main',...d.main,'#extra',...d.extra,'!side',...d.side].join('\n')}
})
write('lib/presets.json',presets)
// A room-only starter. Preserve the original preset and its Studio combo library.
const cyber=presets.find(p=>p.id==='cyber-dragon')
const sample=parse(cyber.list)
const main=sample.main.filter(id=>![42141493,14558127].includes(id)).concat(70095154,55704856,1142880,56364287,23171610,3659803)
const extra=sample.extra.filter(id=>![46724542,29301450,41739381].includes(id))
if(!extra.includes(10443957))throw Error('Update the Cyber Dragon starter for this preset')
extra.splice(extra.indexOf(10443957),1)
write('lib/starter.json',{id:'genesys-cyber',name:'Cyber Dragon · start',list:['#main',...main,'#extra',...extra,'!side'].join('\n')})
const index=JSON.parse(text('data/lists/index.json'))
const pointList=index.genesys.find(x=>x.date===index.default.genesys)
write('lib/genesys.json',{...JSON.parse(text('data/lists/'+pointList.file)),date:pointList.date})
write('lib/deck-format.js',text('deck-format.js'))
const limits=new Map([...text('data/lists/0TCG.lflist.conf').matchAll(/^(\d+)\s+([0123])\b/gm)].map(m=>[+m[1],+m[2]]))
const pool={},names={}
for(const id of ids()){
 const c=card(id)
 if(!c)continue
 if(c.ot&2&&!(c.ot&256)&&!(c.type&16384))pool[id]=[c.alias||id,limits.get(c.alias||id)??3,c.type]
 names[id]=[c.name,c.type,c.level,c.attack,c.defense,c.text,c.strings,c.attribute,Number(c.race??0),c.link_marker]
}
write('lib/legal.json',pool)
write('public/cards.bin',gzipSync(JSON.stringify(names)))
write('public/core.bin',Buffer.from(text('studio.payload'),'base64'))
write('public/studio.bin',gzipSync(text('studio.html')))
write('public/licencja.txt',text('NOTICE.txt')+'\n'+text('COPYING'))
console.log(presets.map(x=>x.name),Object.keys(pool).length)
await import('./card-sources.mjs')
