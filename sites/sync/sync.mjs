// Private one-way sync. No shell, browser or log ever receives credentials in arguments.
import {execFileSync} from 'node:child_process'
import {createHash,randomBytes} from 'node:crypto'
import {existsSync,lstatSync,readdirSync,readFileSync,writeFileSync,renameSync,statSync} from 'node:fs'
import {join,dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
const here=dirname(fileURLToPath(import.meta.url)),file=join(here,'status.json')
const digest=s=>createHash('sha256').update(s).digest('hex')
const vault=(mode,input='')=>{
 try{
  return execFileSync(join(here,'SyncCredential.exe'),[mode],{input,encoding:'utf8',windowsHide:true,stdio:'pipe'}).trim()
 }catch{throw Error('vault')}
}
async function configure(){
 if(!process.stdin.isTTY)throw Error('terminal')
 process.stdin.setRawMode(true)
 process.stdout.write('Ready for private configuration on stdin (hidden).\n')
 let line=''
 for await(const buf of process.stdin){
  line+=buf.toString()
  if(/[\r\n]/.test(line))break
  if(line.length>4096)throw Error('format')
 }
 process.stdin.setRawMode(false);process.stdin.pause()
 const {site,bearer,folder}=JSON.parse(line.trim())
 if(!/^https:\/\/[a-z0-9.-]+\.chatgpt\.site$/.test(site)||!bearer||!folder||!statSync(folder).isDirectory())throw Error('settings')
 const writer=randomBytes(32).toString('hex')
 vault('Store',JSON.stringify({site,bearer,writer}))
 if(JSON.parse(vault('Fetch')).writer!==writer)throw Error('vault')
 writeFileSync(join(here,'settings.json'),JSON.stringify({folder}))
 console.log('Configured writer hash '+digest(writer))
}
function snapshot(folder){
 const groups=new Map()
 for(const lang of readdirSync(folder)){
  if(!/^[a-z]{2}$/.test(lang))continue
  const path=join(folder,lang)
  if(!statSync(path).isDirectory())continue
  for(const name of readdirSync(path)){
   const m=/^([0-9]{1,9})-[a-f0-9]{24}\.json$/.exec(name)
   if(!m)continue
   let entry
   try{entry=JSON.parse(readFileSync(join(path,name),'utf8'))}catch{continue}
   const {at,src,result:t}=entry||{}
   if(t?.model!=='chatgpt'||t.lang!==lang||t.code!==Number(m[1])||!Number.isSafeInteger(at)||!t.text||!(/^[a-f0-9]{16}$/).test(src)||t.official)continue
   const {code,text,psct,parts,kind,note,review,problems,prompt}=t
   const item={src,at,result:{code,lang,model:'chatgpt',text,psct,parts,kind,note,review:!!review,problems,prompt}}
   const key=lang+':'+code,old=groups.get(key)
   if(!old||item.at>old.at||item.at===old.at&&!!psct&&!old.result.psct)groups.set(key,item)
  }
 }
 return [...groups.values()].sort((a,b)=>a.result.lang.localeCompare(b.result.lang)||a.result.code-b.result.code)
}
function status(data){
 writeFileSync(file+'.tmp',JSON.stringify({...data,checked:new Date().toISOString()}))
 renameSync(file+'.tmp',file)
}
async function run(){
 const test=process.argv.includes('--local-test')
 const {folder}=test?{folder:process.argv.at(-1)}:JSON.parse(readFileSync(join(here,'settings.json')))
 if(!test&&process.argv.includes('--scheduled')&&folder.startsWith('\\\\wsl.localhost\\')){
  const running=execFileSync('wsl.exe',['--list','--running','--quiet'],{windowsHide:true}).toString('utf16le')
  if(!running.split(/\s+/).includes(folder.split('\\')[3]))return
 }
 const data=snapshot(folder)
 const dir=join(dirname(folder),'profiles'),profiles=[]
 if(existsSync(dir))for(const name of readdirSync(dir)){
  if(!/^[a-z0-9-]{1,64}\.json$/.test(name)||!lstatSync(join(dir,name)).isFile())continue
  const p=JSON.parse(readFileSync(join(dir,name),'utf8'))
  if(name===p.id+'.json')profiles.push(p)
 }
 const builtinDir=join(dirname(folder),'builtin-decks'),builtins=[]
 if(existsSync(builtinDir))for(const name of readdirSync(builtinDir)){
  if(!/^mcp-[a-z0-9-]{1,60}\.json$/.test(name)||!lstatSync(join(builtinDir,name)).isFile())continue
  const d=JSON.parse(readFileSync(join(builtinDir,name),'utf8'))
  if(name===d.id+'.json')builtins.push(d)
 }
 const stamp=digest(JSON.stringify([data,profiles,builtins]))
 let state={}
 if(!test)try{state=JSON.parse(readFileSync(file))}catch{}
 if(process.argv.includes('--scheduled')&&state.ok&&state.stamp===stamp&&Date.now()-Date.parse(state.checked)<3600000)return
 const {site,bearer,writer}=test?{site:'http://127.0.0.1:49189',writer:'0'.repeat(64)}:JSON.parse(vault('Fetch'))
 if(!test&&!/^https:\/\/[a-z0-9.-]+\.chatgpt\.site$/.test(site))throw Error('site')
 const post=async data=>{
  const r=await fetch(site+'/api/translations',{method:'POST',redirect:'error',headers:{'content-type':'application/json','x-tcg-writer':writer,...(test?{}:{'OAI-Sites-Authorization':'Bearer '+bearer})},body:JSON.stringify(data),signal:AbortSignal.timeout(20000)})
  if(!r.ok||!r.headers.get('content-type')?.includes('application/json'))throw Error('http-'+r.status)
  return r.json()
 }
 let changed=0,skipped=0,verified=0,structured=0
 for(const lang of new Set(data.map(e=>e.result.lang))){
  const entries=data.filter(e=>e.result.lang===lang)
  const before=new Map((await post({op:'status',lang})).cards)
  const pending=entries.filter(e=>(before.get(e.result.code)||0)<e.at)
  for(let i=0;i<pending.length;){
   const batch=[]
   let size=0
   while(i<pending.length&&batch.length<20){
    const n=Buffer.byteLength(JSON.stringify(pending[i]))
    if(size+n>390000&&batch.length)break
    batch.push(pending[i++]);size+=n
   }
   const result=await post({op:'push',lang,entries:batch})
   changed+=result.changed;skipped+=result.skipped.length
  }
  const after=new Map((await post({op:'status',lang})).cards)
  verified+=entries.filter(e=>after.get(e.result.code)>=e.at).length
  const sample=entries.find(e=>e.result.psct&&after.get(e.result.code)===e.at)
  if(sample){
   const item=(await post({op:'card',lang,code:sample.result.code})).item
   if(item?.text!==sample.result.text||JSON.stringify(item.psct)!==JSON.stringify(sample.result.psct))throw Error('readback')
  }
  structured+=entries.filter(e=>e.result.psct&&after.get(e.result.code)===e.at).length
 }
 for(const d of builtins){
  const r=await post({op:'pushBuiltin',entries:d})
  if(JSON.stringify(r.deck)!==JSON.stringify(d))throw Error('readback')
 }
 for(const p of profiles){
  const r=await post({op:'pushProfile',code:p.id,entries:p})
  if(r.profile?.updated!==p.updated)throw Error('readback')
 }
 const result={profiles:profiles.length,builtins:builtins.length,ok:verified+skipped===data.length,total:data.length,changed,skipped,verified,structured}
 if(!test)status({...result,stamp})
 console.log(JSON.stringify(result))
 if(!result.ok)process.exitCode=1
}
try{
 if(process.argv.includes('--configure'))await configure()
 else await run()
}catch(e){
 const reason=/^(vault|site|readback|settings|terminal|format|http-[0-9]+)$/.test(e.message)?e.message:'connection-or-folder'
 if(process.argv.includes('--scheduled'))try{status({ok:false,reason})}catch{}
 console.error('Translation sync failed: '+reason)
 process.exitCode=1
}
