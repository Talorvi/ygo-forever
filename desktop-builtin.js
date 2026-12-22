import {readdirSync,lstatSync,openSync,readSync,closeSync,constants} from 'node:fs'
import {join} from 'node:path'
import {comboDeckKey} from './combo-store.js'

const MAX_FILE=128*1024,MAX_LIST=64*1024
function parseYdk(text){
 const deck={main:[],extra:[],side:[]},sections=['#main','#extra','!side']
 let section=-1
 for(const raw of text.split(/\r?\n/)){
  const line=raw.trim()
  if(!line||line.startsWith('#created by'))continue
  if(line===sections[section+1]){section++;continue}
  if(section<0||!/^\d{1,9}$/.test(line)||Number(line)<1)throw Error('Nieprawidłowa lista YDK')
  deck[['main','extra','side'][section]].push(Number(line))
 }
 if(section!==2||deck.main.length<1||deck.main.length>60||deck.extra.length>15||deck.side.length>15)throw Error('Nieprawidłowa lista YDK')
 return deck
}
export function builtinList(home,store){
 const dir=join(home,'builtin-decks')
 let names
 try{names=readdirSync(dir).sort()}catch(e){if(e.code==='ENOENT')return {decks:[],warnings:[]};throw e}
 const decks=[],warnings=[]
 for(const name of names){
  if(!/^mcp-[a-z0-9-]{1,60}\.json$/.test(name))continue
  try{
   const path=join(dir,name),stat=lstatSync(path)
   if(!stat.isFile()||stat.size>MAX_FILE)throw Error('Nieprawidłowy lub zbyt duży plik')
   const fd=openSync(path,constants.O_RDONLY|(constants.O_NOFOLLOW||0))
   let text
   try{
    const buffer=Buffer.alloc(MAX_FILE+1),n=readSync(fd,buffer,0,buffer.length,0)
    if(n>MAX_FILE)throw Error('Zbyt duży plik')
    text=buffer.subarray(0,n).toString('utf8')
   }finally{closeSync(fd)}
   const row=JSON.parse(text)
   if(!row||row.id!==name.slice(0,-5)||typeof row.name!=='string'||!row.name.trim()||row.name.length>120||typeof row.list!=='string'||Buffer.byteLength(row.list)>MAX_LIST||!(typeof row.updated==='number'&&Number.isFinite(row.updated)||typeof row.updated==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(row.updated)&&Number.isFinite(Date.parse(row.updated))))throw Error('Nieprawidłowe dane talii')
   const deck=parseYdk(row.list),key=comboDeckKey(deck),view=store.list(key,deck),deleted=new Set(view.deleted)
   const lines=new Set(view.entries.filter(e=>!deleted.has(e.id)&&e.validation?.status!=='rejected').map(e=>e.id)).size
   decks.push({id:row.id,name:row.name,deck,updated:row.updated,key,lines})
  }catch(e){warnings.push({file:name,error:e.message})}
 }
 return {decks,warnings}
}
