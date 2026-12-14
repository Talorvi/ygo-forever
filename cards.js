import {tcgNames} from "./tcg.js"
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'

const db = new DatabaseSync('data/db/cards.cdb',{readOnly:true})
const query = db.prepare('select datas.*, texts.* from datas join texts using(id) where id=?')
query.setReadBigInts(true)
const cache = new Map()
export function card(code){
  if(cache.has(code)) return cache.get(code)
  const row = query.get(code)
  if(!row) return null
  const {name,race,setcode} = row
  const {ot,alias,type,atk,def,level,attribute} = Object.fromEntries(
    Object.entries(row).map(([k,v])=>[k, Number(v)]))
  const setcodes = []
  for(let i=0n;i<64n;i+=16n){
    const value = Number((setcode>>i)&65535n)
    if(value) setcodes.push(value)
  }
  const link = type & 0x4000000
  // strN: krótkie opisy efektów, na które wskazuje silnik (indeks efektu w komunikacie wyboru).
  const strings = Array.from({length:16},(_,i)=>row['str'+(i+1)]??'')
  while(strings.length&&!strings.at(-1)) strings.pop()
  const data = {strings,text:row.desc??"",name:tcgNames.get(code)??name,code,alias,ot:tcgNames.has(code)?ot|2:ot,type,attack:atk,defense:link?0:def,
    link_marker:link?def:0,level:level&255,lscale:level>>>24,rscale:(level>>>16)&255,
    attribute,race,setcodes}
  cache.set(code,data)
  return data
}
export const name = id=>card(id)?.name ?? String(id)
const list = readFileSync('data/lists/0TCG.lflist.conf','utf8')
export const format = list.match(/^!(.+)/m)[1].trim()
const limits = new Map([...list.matchAll(/^(\d+)\s+([0123])\b/gm)].map(m=>[+m[1],+m[2]]))
export function parse(text){
  const deck={main:[],extra:[],side:[]}, counts=new Map()
  let zone
  for(const raw of text.split('\n')){
    const line=raw.trim()
    if(['#main','#extra','!side'].includes(line)){zone=line.slice(1);continue}
    if(!line || line.startsWith('#')) continue
    const c=/^\d+$/.test(line) && card(Number(line))
    if(!c || !zone) throw Error('Błąd YDK lub brak karty w cards.cdb: '+line)
    if(!(c.ot&2) || (c.type&0x4000)) throw Error('Poza pulą TCG: '+c.name)
    if(zone!=='side' && Boolean(c.type&0x4802040)!==(zone==='extra'))
      throw Error('Błędna strefa: '+c.name)
    const id=c.alias||c.code
    const n=(counts.get(id)||0)+1
    if(n>(limits.get(id)??3)) throw Error('Limit kopii: '+c.name)
    counts.set(id,n)
    deck[zone].push(c.code)
  }
  if(deck.main.length<40||deck.main.length>60||deck.extra.length>15||deck.side.length>15)
    throw Error('Niepoprawny rozmiar talii')
  return deck
}
export function openings(main){
  const ids=[...new Set(main)]
  return [...ids.map(a=>[a]),...ids.flatMap((a,i)=>ids.slice(i)
    .filter(b=>a!==b||main.indexOf(a)!==main.lastIndexOf(a)).map(b=>[a,b]))]
}
