import {tcgNames} from "./tcg.js"
import {DatabaseSync} from 'node:sqlite'
import {readFileSync,readdirSync,existsSync} from 'node:fs'

// Baza główna, potem wydane dodatki jednego regionu (release-*), na końcu zapowiedzi (prerelease-*); pierwsze trafienie wygrywa.
const files=readdirSync('data/db').filter(f=>f==='cards.cdb'||(/^(pre)?release-.*\.cdb$/.test(f)&&!f.includes('rush')))
  .sort((a,b)=>(a!=='cards.cdb')-(b!=='cards.cdb')||a.startsWith('pre')-b.startsWith('pre')||a.localeCompare(b))
const sources=files.map(f=>new DatabaseSync('data/db/'+f,{readOnly:true}))
const queries=sources.map(db=>{
  const q=db.prepare('select datas.*, texts.* from datas join texts using(id) where id=?')
  q.setReadBigInts(true)
  return q
})
// Wydania TCG, których Project Ignis jeszcze nie oznaczył (update-cards.js): nazwy TCG i oficjalne kody kart z zapowiedzi.
// upcoming: zapowiedzi jeszcze niewydane w TCG (oficjalna nazwa i tekst z OCG, planowana data TCG, data OCG, oficjalny kod).
const released=existsSync('data/tcg/released.json')?JSON.parse(readFileSync('data/tcg/released.json','utf8')):{names:{},passcodes:{}}
const cache = new Map()
export function ids(){
  const all=new Set()
  for(const db of sources)for(const {id} of db.prepare('SELECT id FROM datas').iterate())all.add(id)
  for(const id of Object.keys(released.passcodes))all.add(Number(id))
  return [...all]
}
export function card(code){
  if(cache.has(code)) return cache.get(code)
  const passcode=released.passcodes[code]
  let row
  for(const q of queries)if((row=q.get(passcode?passcode[0]:code)))break
  if(!row) return null
  const {name,race,setcode} = row
  let {ot,alias,type,atk,def,level,attribute} = Object.fromEntries(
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
  const tcgName=tcgNames.get(code)??passcode?.[1]??released.names[code]
  // 0x100: zapowiedź; karta z zapowiedzi wchodzi do puli TCG tylko pod oficjalnym kodem z listy wydań.
  if(tcgName)ot=(ot|2)&~0x100
  const up=ot&0x100?released.upcoming?.[code]??{}:null
  const data = {strings,text:up?.text??row.desc??"",name:tcgName??up?.name??name,code,alias,ot,type,attack:atk,defense:link?0:def,
    link_marker:link?def:0,level:level&255,lscale:level>>>24,rscale:(level>>>16)&255,
    attribute,race,setcodes}
  // Zapowiedź: planowana premiera TCG (jeśli znana), wydanie OCG, „tylko OCG” bez zapowiedzi w TCG i oficjalny kod (punkty Genesys).
  if(up)data.upcoming={tcg:up.tcg??null,ocg:up.ocg??null,ocgOnly:!up.tcg&&!!(up.ocg||(ot&1&&!(ot&2))),...(up.code?{code:up.code}:{})}
  // Skrypt karty wydanej pod nowym kodem leży jeszcze pod kodem zapowiedzi.
  if(passcode)data.script=passcode[0]
  cache.set(code,data)
  return data
}
export const name = id=>card(id)?.name ?? String(id)
const list = readFileSync('data/lists/0TCG.lflist.conf','utf8')
export const format = list.match(/^!(.+)/m)[1].trim()
const limits = new Map([...list.matchAll(/^(\d+)\s+([0123])\b/gm)].map(m=>[+m[1],+m[2]]))
// Kontrola zbiera wszystkie problemy talii naraz i przy każdym podaje nazwę i kod karty.
// lenient: talia zapisana w edytorze z własnym formatem albo jako nielegalna (deck-editor.js: edLax) — bez kontroli puli TCG,
// listy F&L, limitu kopii i najmniejszego rozmiaru; nieczytelne wiersze, karty spoza bazy, żetony i złe strefy nadal są błędem.
export function parse(text,{lenient=false}={}){
  const deck={main:[],extra:[],side:[]}, counts=new Map(), problems=[]
  const add=p=>{if(!problems.includes(p))problems.push(p)}
  let zone
  for(const raw of text.split('\n')){
    const line=raw.trim()
    if(['#main','#extra','!side'].includes(line)){zone=line.slice(1);continue}
    if(!line || line.startsWith('#')) continue
    if(!/^\d+$/.test(line) || !zone){add('Błąd YDK: nieczytelny wiersz „'+line.slice(0,40)+'”');continue}
    const c=card(Number(line))
    if(!c){add('Brak karty w bazie kart: kod '+line+' (nowy dodatek? zaktualizuj bazę: npm run update:cards)');continue}
    const label=c.name+' ('+c.code+')'
    if(c.type&0x4000){add('Poza pulą TCG (żeton): '+label);continue}
    if(!lenient&&c.ot&0x100){add('Poza pulą TCG (zapowiedź, jeszcze niewydana): '+label);continue}
    if(!lenient&&!(c.ot&2)){add('Poza pulą TCG (karta wydana tylko w OCG): '+label);continue}
    if(zone!=='side' && Boolean(c.type&0x4802040)!==(zone==='extra')){
      add('Błędna strefa: '+label+(zone==='extra'?' nie należy do Extra Decku':' należy do Extra Decku'));continue}
    const id=c.alias||c.code
    const n=(counts.get(id)||0)+1, limit=limits.get(id)??3
    counts.set(id,n)
    if(n>limit&&!lenient){add('Limit kopii: '+label+', '+(limit===3?'najwyżej 3 kopie':'lista '+format+' pozwala na '+limit));continue}
    deck[zone].push(c.code)
  }
  if(!problems.length&&((lenient?deck.main.length<1:deck.main.length<40)||deck.main.length>60||deck.extra.length>15||deck.side.length>15))
    add('Niepoprawny rozmiar talii: Main '+deck.main.length+' (40–60), Extra '+deck.extra.length+' (do 15), Side '+deck.side.length+' (do 15)')
  if(problems.length)throw Error(problems.slice(0,12).join('\n')+(problems.length>12?'\n… i jeszcze '+(problems.length-12):''))
  return deck
}
// Powód, dla którego karta nie może grać w TCG (pula, zapowiedź, lista zakazanych), albo null.
export function tcgIssue(code){
  const c=card(code)
  if(!c)return 'brak w bazie kart'
  if(c.type&0x4000)return 'żeton, poza pulą TCG'
  // Ten sam dopisek co dfUpcomingReason w deck-format.js (pakiet workera nie ma importów cards.js).
  if(c.ot&0x100){
    const u=c.upcoming,note=u?.tcg?'premiera TCG '+u.tcg.split('-').reverse().join('.'):u?.ocgOnly?'tylko OCG':''
    return 'zapowiedź, jeszcze niewydana w TCG'+(note?' ('+note+')':'')
  }
  if(!(c.ot&2))return 'karta tylko z OCG, poza pulą TCG'
  if((limits.get(c.alias||c.code)??3)===0)return 'zakazana na liście '+format
  return null
}
// Talia jako YDK z powrotem przez parse(): pula TCG, limity kopii, lista zakazanych i rozmiar; lista problemów (pusta = zgodna).
export function tcgProblems(deck){
  try{parse(['#main',...deck.main,'#extra',...deck.extra,'!side',...(deck.side||[])].join('\n'));return []}
  catch(e){return e.message.split('\n')}
}
export function openings(main){
  const ids=[...new Set(main)]
  return [...ids.map(a=>[a]),...ids.flatMap((a,i)=>ids.slice(i)
    .filter(b=>a!==b||main.indexOf(a)!==main.lastIndexOf(a)).map(b=>[a,b]))]
}
