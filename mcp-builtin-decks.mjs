import {mkdirSync,readFileSync,writeFileSync,renameSync,lstatSync,readdirSync,openSync,closeSync,unlinkSync} from 'node:fs'
import {homedir} from 'node:os'
import {join,resolve} from 'node:path'
import {randomBytes} from 'node:crypto'

export const BUILTIN_DECK_TOOL_NAME='tcgBuiltinDecks'
export const BUILTIN_DECK_TOOL={name:BUILTIN_DECK_TOOL_NAME,description:'List or save shared built-in decks for Duel Atelier. Saved decks are synchronized to the private site. Updating a deck requires its current updated value.',inputSchema:{type:'object',properties:{action:{type:'string',enum:['list','save']},id:{type:'string',pattern:'^mcp-[a-z0-9-]{1,60}$'},name:{type:'string',minLength:1,maxLength:80},ydk:{type:'string',maxLength:16000},changed:{type:'integer',minimum:0}},required:['action'],additionalProperties:false},annotations:{readOnlyHint:false,destructiveHint:false,openWorldHint:false}}
export async function callBuiltinDecks(args){
 try{
  const home=resolve(process.env.TCG_HOME||join(process.env.XDG_DATA_HOME||join(homedir(),'.local','share'),'TCG-Explorer'))
  const dir=join(home,'builtin-decks')
  mkdirSync(dir,{recursive:true})
  if(!lstatSync(dir).isDirectory()||lstatSync(dir).isSymbolicLink())throw Error('Unsafe deck directory')
  const read=id=>JSON.parse(readFileSync(join(dir,id+'.json'),'utf8'))
  if(args.action==='list')return {content:[{type:'text',text:JSON.stringify(readdirSync(dir).filter(x=>/^mcp-[a-z0-9-]{1,60}\.json$/.test(x)).map(x=>read(x.slice(0,-5))))}]}
  if(args.action!=='save')throw Error('Use action list or save.')
  if(typeof args.id!=='string'||!/^mcp-[a-z0-9-]{1,60}$/.test(args.id))throw Error('Deck id must begin with mcp- and contain only lowercase letters, digits and hyphens.')
  if(typeof args.name!=='string'||!args.name.trim()||args.name.length>80)throw Error('Deck name must contain 1–80 characters.')
  if(typeof args.ydk!=='string'||args.ydk.length>16000)throw Error('Supply the YDK deck as text of at most 16000 characters in the ydk field.')
  const list=args.ydk.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').split('\n').map(s=>s.trim()).filter(s=>s&&!s.startsWith('#created by')).join('\n')
  if(!/^#main\n(?:\d{1,9}\n)*#extra\n(?:\d{1,9}\n)*!side(?:\n\d{1,9})*$/.test(list))throw Error('Invalid YDK format')
  const sections=list.split(/#main|#extra|!side/).slice(1).map(s=>s.trim()?s.trim().split(/\s+/):[])
  if(sections[0].length<40||sections[0].length>60||sections[1].length>15||sections[2].length>15)throw Error('Invalid deck size')
  const lock=join(dir,args.id+'.lock')
  const fd=openSync(lock,'wx',0o600)
  try{
  let old;try{const st=lstatSync(join(dir,args.id+'.json'));if(!st.isFile()||st.isSymbolicLink())throw Error('Unsafe deck file');old=read(args.id)}catch(e){if(e.code!=='ENOENT')throw e}
  if(old&&old.updated!==args.changed)throw Error('Deck changed. List decks and provide its current updated value.')
  if(!old&&args.changed!==undefined&&args.changed!==0)throw Error('Deck does not exist')
  const d={id:args.id,name:args.name.trim(),list,updated:Math.max(Date.now(),(old?.updated||0)+1)}
  const tmp=join(dir,'.'+randomBytes(16).toString('hex')+'.tmp')
  writeFileSync(tmp,JSON.stringify(d),{flag:'wx',mode:0o600});renameSync(tmp,join(dir,d.id+'.json'))
  return {content:[{type:'text',text:JSON.stringify(d)}]}
  }finally{closeSync(fd);unlinkSync(lock)}
 }catch(e){return {isError:true,content:[{type:'text',text:e.message}]}}
}
