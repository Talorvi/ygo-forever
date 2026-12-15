import {parsePsct} from './psct.js'
// Treat identical copies as separate resources. Compare zones and face-down counts.
// Record face-up counts separately so a Set cannot stand in for an active card.
export function fieldKeys(board){
  const down=board.facedown.slice(),keys=[]
  for(const z of ['monsters','spells'])for(const id of board[z]){
    const i=down.indexOf(id)
    keys.push(z[0]+id+(i<0?'+':'-'))
    if(i>=0)down.splice(i,1)
  }
  return keys.sort()
}
// Ile układów pola zapisujemy dla otwarcia: FIELDS pierwszych z rankingu i do BOSS_FIELDS
// dodatkowych z ciężkim przywołaniem, którego ranking nie pokazał. Razem najwyżej FIELD_LIMIT.
export const FIELDS=3,BOSS_FIELDS=2,FIELD_LIMIT=FIELDS+BOSS_FIELDS
const heavy=new Map()
// Potwór wymagający specjalnej procedury przywołania: z Extra Decku (Fusion, Synchro, Xyz, Link), rytualny albo
// „Cannot be Normal Summoned/Set”. Waga: poziom lub ranga, Link Rating liczony podwójnie; potem ATK.
// Bez nazw kart i archetypów.
export function bossWeight(id,lookup){
  if(heavy.has(id))return heavy.get(id)
  const c=lookup(id)
  let boss=null
  if(c&&c.type&1){
    const t=c.type
    const kind=t&0x80?'ritual':t&0x40?'fusion':t&0x2000?'synchro':t&0x800000?'xyz':t&0x4000000?'link':
      parsePsct(c.text||'',t).blocks.some(b=>b.cats.includes('summon')&&/^\s*Cannot be Normal Summoned/i.test(b.text))?'special':null
    if(kind)boss={kind,w:[(kind==='link'?2:1)*(c.level||0),Math.max(c.attack||0,0)]}
  }
  heavy.set(id,boss)
  return boss
}
const heavier=(a,b)=>b.w[0]-a.w[0]||b.w[1]-a.w[1]||a.at-b.at||a.id-b.id
// Wybór układów pola dla otwarcia z linii w kolejności rankingu. `usable(group)` mówi, czy układ da się pokazać
// (filtr wymaganej karty, kontrolne odtworzenie). Najpierw `limit` pierwszych układów, jak dotąd. Potem miejsce
// dostaje najwyżej oceniony układ z odkrytym potworem specjalnej procedury, którego nie ma na żadnym wybranym polu,
// jeśli jest to najcięższy taki potwór całego wyniku albo najcięższy potwór procedury (Ritual, Fusion, Synchro,
// Xyz, Link, przywołanie tylko specjalne), której żadne wybrane pole nie pokazuje; cięższy pierwszy, najwyżej
// `boss` miejsc (pole `boss` = ID potwora). Wynik zależy tylko od kolejności linii.
export function pickFields(lines,lookup,{limit=FIELDS,boss=BOSS_FIELDS,usable=()=>true}={}){
  const layouts=new Map()
  for(const l of lines){
    const keys=fieldKeys(l.board),k=keys.join(),group=layouts.get(k)
    if(!group)layouts.set(k,{keys,best:l})
    else if(l.actions<group.best.actions||l.actions===group.best.actions&&l.steps.length<group.best.steps.length)group.best=l
  }
  const groups=[...layouts.values()],chosen=[],rest=[]
  for(const g of groups){
    if(chosen.length<limit&&usable(g))chosen.push(g)
    else rest.push(g)
  }
  const up=g=>g.keys.filter(k=>k[0]==='m'&&k.endsWith('+')).map(k=>+k.slice(1,-1))
  const seen=new Set(),bosses=[]
  groups.forEach((g,at)=>{for(const id of up(g)){
    const b=bossWeight(id,lookup)
    if(b&&!seen.has(id)){seen.add(id);bosses.push({id,...b,at})}
  }})
  bosses.sort(heavier)
  const skip=new Set()
  for(let n=0;n<boss;n++){
    const shown=new Set(chosen.flatMap(up)),kinds=new Set(bosses.filter(x=>shown.has(x.id)).map(x=>x.kind))
    const first=new Set()
    const want=bosses.find((x,i)=>{
      // Najcięższy w ogóle albo najcięższy w swojej procedurze, gdy tej procedury nie ma na wybranych polach.
      const lead=!first.has(x.kind)
      first.add(x.kind)
      return !shown.has(x.id)&&!skip.has(x.id)&&(i===0||lead&&!kinds.has(x.kind))
    })
    if(!want)break
    const g=rest.find(g=>!chosen.some(c=>c.keys===g.keys)&&up(g).includes(want.id)&&usable(g))
    if(g)chosen.push({...g,boss:want.id})
    else{skip.add(want.id);n--}
  }
  return chosen
}
export function covers(found,goal){
  const left=found.slice()
  return goal.every(k=>{
    const i=left.indexOf(k)
    if(i<0)return false
    left.splice(i,1)
    return true
  })
}
export function comparePair(line,solos){
  const {opening}=line
  if(opening.length!==2)return
  const b=line.frames.at(-1),goal=fieldKeys(b)
  const ids=[...new Set(opening)]
  if(!goal.length||ids.some(id=>!solos.has(id)))return
  const solo=ids.filter(id=>solos.get(id).fields.some(f=>covers(f,goal)))
  if(solo.length)return {kind:'solo',solo}
  if(opening.some(id=>b.hand.includes(id)))return {kind:'hand'}
  if(ids.some(id=>solos.get(id).issues.length))return {kind:'partial'}
  const [a,second]=opening.map(id=>solos.get(id).fields)
  if(a.some(x=>second.some(y=>covers([...x,...y],goal))))return {kind:'combined'}
  return {kind:'candidate'}
}
export function hints(c){
  if(!c)return []
  const s=c.text||'',out=[]
  if(/\bnegate(?:s)? (?:the |that |its |their |all |those |your |any |it\b)/i.test(s))out.push('negacja')
  if(/\b(?:destroy|banish|shuffle|return|send) (?:it\b|them\b|that |those |all |the targeted |1 card (?:on|your opponent)|1 monster (?:on|your opponent))/i.test(s))out.push('usuwanie')
  if(/your opponent (?:cannot|can only)|neither player can/i.test(s))out.push('ograniczenie')
  if(/\(Quick Effect\)|during (?:either player's|your opponent's) turn/i.test(s))out.push('efekt szybki')
  return out
}
