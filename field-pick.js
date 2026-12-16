import {parsePsct} from './psct.js'
import {fieldKeys} from './studio-analysis.js'

// Osobny moduł: studio-analysis.js trafia do strony jako zwykły skrypt, a wybór układów liczy tylko wątek roboczy.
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
    // Linie wariantu FTK (pole `damage`): to samo pole z inną liczbą obrażeń albo ze zwycięstwem to inny układ.
    // Linie przez turę rywala: to samo pole z innym wynikiem tury rywala (usunięte karty, pole rywala) to inny układ.
    const keys=fieldKeys(l.board),k=(l.damage!=null?(l.win?'win':'')+l.damage+'|':'')+(l.rival?'r'+l.removed+'/'+l.theirs+'|':'')+keys.join(),group=layouts.get(k)
    if(!group)layouts.set(k,{keys,best:l})
    // Linie do końca tury (pole `end`): to samo pole z gorszą ręką po End Phase nie wypiera lepszej linii tylko dlatego, że jest krótsze.
    else if(group.best.end!=null&&l.value<group.best.value)continue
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
