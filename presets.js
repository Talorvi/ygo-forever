import {readFileSync,existsSync,readdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {parse,card} from './cards.js'

// Talie wbudowane w Node: manifest presets/index.json, pliki talii i odciski, z którymi porównuje się plik gotowych linii.
const read=f=>readFileSync(f,'utf8').replaceAll('\r\n','\n')
const sha=x=>createHash('sha256').update(typeof x==='string'?x:JSON.stringify(x)).digest('hex').slice(0,32)
const ID=/^[a-z0-9][a-z0-9-]{0,39}$/
export function presetManifest(file='presets/index.json'){
 const m=JSON.parse(read(file))
 if(m.version!==1||!Array.isArray(m.decks))throw Error('presets/index.json: oczekiwano {version:1, decks:[…]}')
 const ids=new Set()
 for(const p of m.decks){
  if(!ID.test(p.id||'')||ids.has(p.id))throw Error('presets/index.json: nieprawidłowe albo powtórzone id „'+p.id+'”')
  ids.add(p.id)
  for(const k of ['name','description','ydk'])if(typeof p[k]!=='string'||!p[k])throw Error('presets/index.json: '+p.id+' bez pola '+k)
  for(const k of ['ydk','combos','guides','lines'])if(p[k]!=null&&(typeof p[k]!=='string'||!p[k]||p[k].includes('..')||p[k].startsWith('/')))throw Error('presets/index.json: '+p.id+' nieprawidłowa ścieżka '+k)
 }
 return m.decks
}
// Odcisk listy talii (z kolejnością kart: od niej zależą ręce i ziarno solvera).
export const deckPrint=deck=>sha({main:deck.main,extra:deck.extra,side:deck.side||[]})
let scripts
function scriptFiles(){
 if(scripts)return scripts
 scripts=new Map()
 // Ta sama kolejność co w studio-build.js: wydane skrypty nadpisują zapowiedzi o tej samej nazwie.
 for(const dir of ['','pre-release/','official/'])if(existsSync('data/scripts/'+dir))for(const f of readdirSync('data/scripts/'+dir))if(f.endsWith('.lua'))scripts.set(f,'data/scripts/'+dir+f)
 return scripts
}
// Odcisk bazy kart dla talii: dane i skrypty kart talii, wspólne skrypty silnika (bez skryptów kart), lista TCG, wersja silnika.
export function cardsPrint(deck){
 const files=scriptFiles()
 const ids=[...new Set([...deck.main,...deck.extra,...(deck.side||[])])].sort((a,b)=>a-b)
 const h=createHash('sha256')
 h.update(JSON.parse(read('node_modules/ocgcore-wasm/package.json')).version)
 h.update(read('data/lists/0TCG.lflist.conf'))
 for(const id of ids){
  const c=card(id)
  h.update(JSON.stringify({...c,race:String(c?.race)}))
  const f=files.get('c'+id+'.lua')??(c?.script?files.get('c'+c.script+'.lua'):null)
  if(f)h.update(read(f))
 }
 for(const [name,f] of [...files].filter(([n])=>!/^c\d+\.lua$/.test(n)).sort(([a],[b])=>a<b?-1:1)){h.update(name);h.update(read(f))}
 return h.digest('hex').slice(0,32)
}
// Talia wbudowana z plikami: tekst YDK, talia po kontroli TCG (parse), pakiet combo (tekst) i plik linii (obiekt albo null).
export function presetLoad(p){
 const ydk=read(p.ydk),deck=parse(ydk)
 let combos=p.combos?read(p.combos):null,guideCount=0
 if(p.guides){
  const guides=JSON.parse(read(p.guides))
  guideCount=guides.lines.length
  const pack=combos?JSON.parse(combos):null
  if(pack){
   for(const k of ['main','extra'])if(JSON.stringify(pack.deck[k])!==JSON.stringify(guides.deck[k]))throw Error(p.id+' – pakiety combo mają różne listy kart')
   guides.lines.unshift(...pack.lines)
  }
  combos=JSON.stringify(guides)
 }
 const lines=p.lines&&existsSync(p.lines)?JSON.parse(read(p.lines)):null
 return {ydk,deck,combos,guideCount,lines,expected:{id:p.id,deck:deckPrint(deck),cards:cardsPrint(deck)}}
}
