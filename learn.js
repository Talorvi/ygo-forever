// Nauka z raportu talii (report.js): zgrubny klucz pola, poprawka Benjaminiego–Hochberga i wiedza AI z raportu (opcja learned).
// Raport zawiera tylko statystyki zbiorcze z gier self-play; AI używa go wyłącznie do oceny własnego pola i własnych linii,
// więc nie dowiaduje się niczego o ukrytych kartach rywala.
import {createHash} from 'node:crypto'
import {card} from './cards.js'
import {boardEffects} from './board-effects.js'
import {fieldKeys} from './studio-analysis.js'

// Odcisk talii: kolejność kart w pliku nie ma znaczenia (talia i tak jest tasowana).
export function deckHash(deck){
  return createHash('sha256').update(JSON.stringify([deck.main.slice().sort((x,y)=>x-y),deck.extra.slice().sort((x,y)=>x-y)])).digest('hex').slice(0,12)
}
// Zapis pola jednej strony (selfplay.js): dokładne klucze pola, liczba interakcji i wież, karty z interakcjami, liczba kart w ręce.
export function boardRecord(snap,lookup=card){
  const fx=boardEffects(snap,lookup)
  return {fk:fieldKeys(snap),ix:fx.interactions.length,tw:fx.towers.length,ic:[...new Set(fx.interactions.map(x=>x.id))],h:snap.hand.length}
}
const NEGATE=/\bnegate\b/i
// Zgrubny klucz pola z zapisu pola: interakcje (0–3, 4+), wieże (0, 1+), potwory na polu (0–2, 3+), czy któraś interakcja neguje
// (negacja w turze rywala), suma bazowego ATK odkrytych potworów w przedziałach (0, <3000, <6000, 6000+).
export const ATK_BINS=[3000,6000]
export function coarseKey(rec,lookup=card){
  if(!rec)return null
  const monsters=rec.fk.filter(k=>k[0]==='m')
  const atk=monsters.filter(k=>k.endsWith('+')).reduce((s,k)=>s+Math.max(0,lookup(Number(k.slice(1,-1)))?.attack||0),0)
  const neg=(rec.ic||[]).some(id=>NEGATE.test(lookup(id)?.text||''))?1:0
  const a=atk===0?'0':atk<ATK_BINS[0]?'<'+ATK_BINS[0]:atk<ATK_BINS[1]?'<'+ATK_BINS[1]:ATK_BINS[1]+'+'
  return 'ix'+Math.min(rec.ix,4)+(rec.ix>=4?'+':'')+' tw'+Math.min(rec.tw,1)+(rec.tw>=1?'+':'')+' m'+Math.min(monsters.length,3)+(monsters.length>=3?'+':'')+' neg'+neg+' atk'+a
}
export function coarseLabel(k){
  const m=/^ix(\d\+?) tw(\d\+?) m(\d\+?) neg(\d) atk(.+)$/.exec(k)
  return m?'interakcje '+m[1]+', wieże '+m[2]+', potwory '+m[3]+(m[4]==='1'?', negacja':', bez negacji')+', ATK '+m[5]:k
}

// Test dwóch proporcji (z, dwustronny): p-wartość różnicy k1/n1 i k2/n2.
export function twoProportionP(k1,n1,k2,n2){
  if(!n1||!n2)return 1
  const p=(k1+k2)/(n1+n2),se=Math.sqrt(p*(1-p)*(1/n1+1/n2))
  if(!se)return 1
  return Math.min(1,2*(1-normal(Math.abs(k1/n1-k2/n2)/se)))
}
// Dystrybuanta rozkładu normalnego (przybliżenie Abramowitza–Stegun 7.1.26, błąd < 1,5e-7).
function normal(z){
  const t=1/(1+0.3275911*Math.abs(z)/Math.SQRT2)
  const e=1-((((1.061405429*t-1.453152027)*t+1.421413741)*t-0.284496736)*t+0.254829592)*t*Math.exp(-z*z/2)
  return z>=0?(1+e)/2:(1-e)/2
}
// Benjamini–Hochberg: p-wartości skorygowane (q) w kolejności wejścia.
export function benjaminiHochberg(ps){
  const n=ps.length,order=ps.map((p,i)=>[p,i]).sort((a,b)=>a[0]-b[0]),q=new Array(n)
  let min=1
  for(let r=n;r>=1;r--){const [p,i]=order[r-1];min=Math.min(min,p*n/r);q[i]=min}
  return q
}

// Wiedza AI z raportu (wersja 2) dla talii o danym odcisku. Estymaty ściągnięte ku średniej talii w danej roli (a priori Beta
// o sile PRIOR obserwacji), więc wpis z małą próbą prawie nic nie zmienia. Zwraca null, gdy raport dotyczy innej talii.
export const PRIOR=30,LEARN_W={field:8,next:8,line:8}
export function knowledge(report,hash){
  if(!report||report.format!=='tcg-deck-report'||report.version!==2||!report.learn)return null
  if(hash&&report.deck?.hash!==hash)return null
  const out={}
  for(const role of ['first','second']){
    const L=report.learn[role]
    if(!L)continue
    const prior=L.n?L.wins/L.n:0.5,next=L.n?L.lostNext/L.n:0
    const shrink=(k,n,m)=>(k+PRIOR*m)/(n+PRIOR)
    out[role]={prior,next,
      fields:new Map(Object.entries(L.fields).map(([k,v])=>[k,{win:shrink(v.wins,v.n,prior)-prior,next:shrink(v.lostNext,v.n,next)-next,n:v.n}])),
      lines:new Map(Object.entries(L.lines).map(([k,v])=>[k,shrink(v.wins,v.n,prior)-prior]))}
  }
  return out
}
// Dodatek do oceny pojedynku za pole końca pierwszej własnej tury: wyższa nauczona szansa wygranej i niższe ryzyko przegranej
// w następnej turze rywala. rec: zapis własnego pola (boardRecord).
export function fieldBonus(k,role,rec,lookup=card){
  const r=k?.[role],f=r?.fields.get(coarseKey(rec,lookup))
  return f?LEARN_W.field*f.win-LEARN_W.next*f.next:0
}
export function lineBonus(k,role,key){
  const v=k?.[role]?.lines.get(String(key))
  return v?LEARN_W.line*v:0
}
