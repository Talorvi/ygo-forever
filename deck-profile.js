import {mkdirSync,readFileSync,writeFileSync,renameSync,lstatSync,unlinkSync} from 'node:fs'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {comboDeckKey} from './combo-store.js'
import {ComboStore} from './desktop-combos.js'

export function profileCatalog(root,id,home){
 const read=f=>JSON.parse(readFileSync(join(root,f),'utf8'))
 const deck=read('presets/index.json').decks.find(d=>d.id===id)
 if(!deck){
  if(!home||!/^mcp-[a-z0-9-]{1,60}$/.test(id))throw Error('Nieznana talia')
  const file=join(home,'builtin-decks',id+'.json')
  if(!lstatSync(file).isFile())throw Error('Nieznana talia')
  const builtin=JSON.parse(readFileSync(file,'utf8'))
  if(builtin.id!==id||typeof builtin.list!=='string')throw Error('Nieznana talia')
  const groups=builtin.list.split(/#main|#extra|!side/).slice(1).map(s=>s.trim().split(/\s+/).filter(Boolean).map(Number))
  // Ten sam widok magazynu co w aplikacji (ComboStore.list → comboView): klucz listy bez daty i warianty z datą,
  // replaces i nagrobki źródeł innych niż app oraz deleted z app.json.
  const deck={main:groups[0],extra:groups[1]},view=new ComboStore({dir:home}).list(comboDeckKey(deck),deck)
  const deleted=new Set(view.deleted),result=new Map()
  for(const entry of view.entries){
   if(deleted.has(entry.id)||entry.validation?.status==='rejected')continue
   result.set(entry.id,{key:entry.id,name:entry.line.name||entry.line.title||entry.id})
  }
  return [...result.values()]
 }
 const data=read(deck.lines)
 return [...data.own,...data.lines].map(l=>({key:l.key,name:l.title||l.opening.map(x=>data.cards[x]?.name||x).join(' + ')}))
}
export function deckProfile(home,id,patch,keys){
 if(!/^[a-z0-9-]{1,64}$/.test(id))throw Error('Niepoprawny identyfikator')
 const dir=join(home,'profiles'),file=join(dir,id+'.json')
 mkdirSync(dir,{recursive:true})
 if(!lstatSync(dir).isDirectory())throw Error('Niepoprawny katalog')
 const lock=file+'.lock'
 if(patch!==undefined)writeFileSync(lock,'',{flag:'wx'})
 try{
  let current={id,updated:0,description:'',lore:'',strategy:'',banner:'',featured:[]}
  try{
   if(!lstatSync(file).isFile())throw Error('Niepoprawny plik')
   current=JSON.parse(readFileSync(file,'utf8'))
  }catch(e){if(e.code!=='ENOENT')throw e}
  if(patch===undefined)return current
  if(!patch||typeof patch!=='object'||Array.isArray(patch)||Object.keys(patch).some(k=>!['updated','banner','description','lore','strategy','featured'].includes(k)))throw Error('Niepoprawne pola profilu')
  if(patch.updated!==current.updated)throw Error('Profil zmieniony. Wczytaj ponownie przed zapisem.')
  const p={...current,...patch,updated:Math.max(Date.now(),current.updated+1)}
  for(const key of ['description','lore','strategy'])if(typeof p[key]!=='string'||p[key].length>12000)throw Error('Maksymalnie 12 000 znaków na sekcję')
  if(typeof p.banner!=='string'||p.banner.length>320000||p.banner&&!/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(p.banner))throw Error('Nieprawidłowy lub zbyt duży baner')
  const seen=new Set()
  if(!Array.isArray(p.featured)||p.featured.length>12)throw Error('Maksymalnie 12 wyróżnień')
  p.featured=p.featured.map(x=>{
   if(!keys.has(x?.key)||seen.has(x.key)||typeof x.name!=='string'||!x.name.trim()||x.name.length>100)throw Error('Wybierz różne istniejące comba i nadaj im nazwy')
   seen.add(x.key)
   return {key:x.key,name:x.name.trim()}
  })
  const tmp=file+'.'+randomUUID()
  writeFileSync(tmp,JSON.stringify(p),{flag:'wx'})
  renameSync(tmp,file)
  return p
 }finally{if(patch!==undefined)unlinkSync(lock)}
}
