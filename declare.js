// Deklaracje silnika: nazwa karty (ANNOUNCE_CARD z filtrem opcode), typ i atrybut.
// Nic tutaj nie zna konkretnych kart: filtr przychodzi z silnika, a lista nazw z całej bazy.
import {OcgOpCode as O,OcgResponseType as R,OcgMessageType as M} from 'ocgcore-wasm'
import {card,ids} from './cards.js'

const two=(stack,f)=>{if(stack.length>=2){const b=stack.pop(),a=stack.pop();stack.push(f(a,b))}}
const one=(stack,f)=>{if(stack.length>=1)stack.push(f(stack.pop()))}
const int=v=>BigInt.asIntN(64,v),bool=v=>v?1n:0n
// Ten sam automat stosowy co w ygopro-core (playerop.cpp, announce_card): wartości trafiają na stos, opcode je zdejmuje.
export function announceMatch(c,opcodes){
  if(!c)return false
  const s=[]
  let alias=false,token=false
  for(const op of opcodes.map(BigInt)){
    switch(op){
      case O.ADD:two(s,(a,b)=>int(a+b));break
      case O.SUB:two(s,(a,b)=>int(a-b));break
      case O.MUL:two(s,(a,b)=>int(a*b));break
      case O.DIV:two(s,(a,b)=>b?int(a/b):0n);break
      case O.AND:two(s,(a,b)=>bool(a&&b));break
      case O.OR:two(s,(a,b)=>bool(a||b));break
      case O.NEG:one(s,a=>int(-a));break
      case O.NOT:one(s,a=>bool(!a));break
      case O.BAND:two(s,(a,b)=>a&b);break
      case O.BOR:two(s,(a,b)=>a|b);break
      case O.BNOT:one(s,a=>int(~a));break
      case O.BXOR:two(s,(a,b)=>a^b);break
      case O.LSHIFT:two(s,(a,b)=>int(a<<b));break
      case O.RSHIFT:two(s,(a,b)=>int(a>>b));break
      case O.ALLOW_ALIASES:alias=true;break
      case O.ALLOW_TOKENS:token=true;break
      case O.ISCODE:one(s,a=>bool(BigInt(c.code)===a));break
      case O.ISSETCARD:one(s,a=>{
        const v=Number(a),kind=v&0xfff,sub=v&0xf000
        return bool(c.setcodes.some(x=>(x&0xfff)===kind&&(x&0xf000&sub)===sub))
      });break
      case O.ISTYPE:one(s,a=>bool(BigInt(c.type)&a));break
      case O.ISRACE:one(s,a=>bool(BigInt(c.race)&a));break
      case O.ISATTRIBUTE:one(s,a=>bool(BigInt(c.attribute)&a));break
      case O.GETCODE:s.push(BigInt(c.code));break
      case O.GETSETCARD:break
      case O.GETTYPE:s.push(BigInt(c.type));break
      case O.GETRACE:s.push(BigInt(c.race));break
      case O.GETATTRIBUTE:s.push(BigInt(c.attribute));break
      default:s.push(op)
    }
  }
  if(s.length!==1||!s[0])return false
  if(c.code===78734254||c.code===13857930)return true
  if(!alias&&c.alias)return false
  return token||(c.type&0x4001)!==0x4001
}
const label=id=>'Zadeklaruj · '+(card(id)?.name??id)
// Krok z zadeklarowaną nazwą, o ile filtr silnika ją dopuszcza.
export function declareStep(m,id){
  if(m.type!==M.ANNOUNCE_CARD||!Number.isSafeInteger(id)||id<=0||!announceMatch(card(id),m.opcodes))return null
  return {label:label(id),response:{type:R.ANNOUNCE_CARD,card:id}}
}
// W zapisie linii (picks) zadeklarowana nazwa to liczba ujemna: minus kod karty. Indeksy opcji zostają nieujemne,
// więc stare linie znaczą to samo, a nazwa nie zależy od kolejności kart w bazie.
export const declarePick=id=>-id
export const pickOk=p=>Number.isInteger(p)&&(p>=0&&p<=255||p<0&&p>=-(2**48-1))

const fold=s=>String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^a-z0-9]+/g,' ').trim()
let index=null
function names(){
  if(index)return index
  const byName=new Map()
  for(const id of ids()){
    const c=card(id)
    if(!c||!c.name)continue
    const key=fold(c.name),old=byName.get(key)
    // Ta sama nazwa pod dwoma kodami (zapowiedź i wydanie, alternatywna grafika): zostaje kod główny, wydany.
    const rank=x=>(x.alias?4:0)+(x.ot&0x100?2:0)+(x.ot&3?0:1)
    if(!old||rank(c)<rank(old.c))byName.set(key,{id,name:c.name,key,c})
  }
  index=[...byName.values()].sort((a,b)=>a.name.localeCompare(b.name,'en'))
  return index
}
// Nazwy z całej bazy dopuszczone przez filtr: najpierw zaczynające się od zapytania, potem od początku słowa, potem zawierające.
export function declareNames(opcodes,query,limit=24){
  const q=fold(query??'')
  if(!q)return []
  const words=q.split(' '),found=[[],[],[]]
  for(const e of names()){
    if(!words.every(w=>e.key.includes(w)))continue
    const rank=e.key.startsWith(q)?0:(' '+e.key).includes(' '+q)?1:2
    if(found[rank].length>=limit||!announceMatch(e.c,opcodes))continue
    found[rank].push({id:e.id,name:e.name})
    if(found[0].length>=limit)break
  }
  return found.flat().slice(0,limit)
}
// Karta o dokładnie tej nazwie (import linii po etykietach kroków).
export function declareNamed(m,text){
  const key=fold(text),e=names().find(x=>x.key===key)
  return e?declareStep(m,e.id):null
}
// Skróty dla gracza: jawne karty drugiej strony, które filtr dopuszcza; od najczęściej widzianych.
export function declareSeen(m,counts,limit=12){
  return [...counts].filter(([id])=>declareStep(m,id)).sort((a,b)=>b[1]-a[1]||a[0]-b[0]).slice(0,limit).map(([id])=>id)
}
const HAND_REPLY=/\(Quick Effect\)|during (?:either player's|your opponent's) (?:turn|Main Phase)|when your opponent activates/i
const FROM_HAND=/(?:discard|send|banish|reveal|Special Summon) this card(?: from your hand| in your hand)?|this card (?:in|from) your hand/i
// Wybór AI i solvera. counts: jawne karty rywala (kod → ile razy widziana); ukrytych kart nie czytamy.
// 1. najczęściej widziana jawna karta rywala, 2. karta z własnej talii odpowiadająca z ręki w turze rywala
// (rywal może grać te same odpowiedzi, a własnej AI i tak nie zamierza negować), 3. pierwsza dopuszczona karta własnej talii.
export function declareGuess(m,deck,counts=new Map()){
  const own=new Set([...deck.main,...deck.extra])
  const seen=declareSeen(m,counts,64).sort((a,b)=>counts.get(b)-counts.get(a)||Number(own.has(a))-Number(own.has(b)))
  if(seen.length)return declareStep(m,seen[0])
  const pool=[...new Set([...deck.main,...(deck.side??[]),...deck.extra])].filter(id=>declareStep(m,id))
  const reply=pool.find(id=>{const t=card(id).text||'';return HAND_REPLY.test(t)&&FROM_HAND.test(t)})
  const id=reply??pool[0]
  return id?declareStep(m,id):null
}

export const RACES=['Warrior','Spellcaster','Fairy','Fiend','Zombie','Machine','Aqua','Pyro','Rock','Winged Beast','Plant','Insect','Thunder','Dragon','Beast','Beast-Warrior','Dinosaur','Fish','Sea Serpent','Reptile','Psychic','Divine-Beast','Creator God','Wyrm','Cyberse','Illusion']
export const ATTRIBUTES=['EARTH','WATER','FIRE','WIND','LIGHT','DARK','DIVINE']
// Deklaracja typu albo atrybutu: przy jednej wartości lista dostępnych, przy kilku pierwszy legalny zestaw.
export function bitChoices(m){
  const race=m.type===M.ANNOUNCE_RACE,names=race?RACES:ATTRIBUTES,big=typeof m.available==='bigint',free=[]
  for(let i=0;i<names.length;i++)if(BigInt(m.available)>>BigInt(i)&1n)free.push(i)
  const value=i=>big?1n<<BigInt(i):2**i
  const make=list=>({label:(race?'Typ · ':'Atrybut · ')+list.map(i=>names[i]).join(' + '),response:{type:race?R.ANNOUNCE_RACE:R.ANNOUNCE_ATTRIB,[race?'races':'attributes']:list.map(value)}})
  if(free.length<m.count)return []
  return m.count===1?free.map(i=>make([i])):[make(free.slice(0,m.count))]
}
