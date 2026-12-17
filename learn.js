// Nauka z raportu talii (report.js): zgrubny klucz pola, poprawka Benjaminiego–Hochberga i wiedza AI z raportu (opcja learned).
// Raport zawiera tylko statystyki zbiorcze z gier self-play; AI używa go wyłącznie do oceny własnego pola i własnych linii,
// więc nie dowiaduje się niczego o ukrytych kartach rywala.
import {card} from './cards.js'
import {boardEffects} from './board-effects.js'
import {fieldKeys} from './studio-analysis.js'
import {isHandtrap} from './sim-ai.js'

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

// Bez node:crypto: moduł trafia też do pakietu strony (przez simulator.js); odcisk talii liczy selfplay.js.
// Wiedza AI z raportu (wersja 2) dla talii o danym odcisku (hash pominięty: sprawdza wywołujący). Estymaty ściągnięte ku średniej talii w danej roli (a priori Beta
// o sile PRIOR obserwacji), więc wpis z małą próbą prawie nic nie zmienia. Zwraca null, gdy raport dotyczy innej talii.
export const PRIOR=30,LEARN_W={field:8,next:8,line:8}
export function knowledge(report,hash){
  if(!report||report.format!=='tcg-deck-report'||report.version<2||!report.learn)return null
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

// Wybór linii w pierwszej własnej turze (learned w wersji 2). Cechy ręki są jawne i proste: ile handtrapów i ile przedłużeń (kart, które same
// otwierają linię z biblioteki) zostaje w ręce poza kartami linii (0, 1, 2+). Rola (pierwszy / drugi) jest osobnym wymiarem tabeli.
export const CHOICE_N=3,CHOICE_MARGIN=0.02
export const startersOf=library=>new Set(library.filter(l=>l?.picks?.length&&Array.isArray(l.opening)&&l.opening.length===1).map(l=>l.opening[0]))
export function handFeatures(hand,opening,starters,lookup=card){
  const rest=hand.slice()
  for(const id of opening??[]){const i=rest.indexOf(id);if(i>=0)rest.splice(i,1)}
  let ht=0,ex=0
  for(const id of rest){if(isHandtrap(lookup(id)))ht++;else if(starters.has(id))ex++}
  return 'ht'+Math.min(ht,2)+(ht>=2?'+':'')+' ex'+Math.min(ex,2)+(ex>=2?'+':'')
}
// Tabela z raportu (sekcja choices.learn, tylko gry z wyborem losowym spośród CHOICE_N najlepszych): estymata wygranej dla (rola, cechy ręki, linia)
// ściągnięta ku estymacie linii w tej roli, a ta ku średniej roli (Beta z siłą PRIOR), więc komórka z małą próbą nie zmienia wyboru.
export function choiceKnowledge(report){
  const L=report?.format==='tcg-deck-report'&&report.version>=3?report.choices?.learn:null
  if(!L)return null
  const out={}
  for(const role of ['first','second']){
    const r=L[role]
    if(!r?.n)continue
    out[role]={mean:r.wins/r.n,lines:new Map(Object.entries(r.lines)),cells:new Map(Object.entries(r.cells))}
  }
  return out
}
export function choiceEstimate(k,role,features,key){
  const r=k?.[role]
  if(!r)return null
  const line=r.lines.get(String(key)),base=line?(line.wins+PRIOR*r.mean)/(line.n+PRIOR):r.mean
  const cell=r.cells.get(features+'|'+key)
  return cell?(cell.wins+PRIOR*base)/(cell.n+PRIOR):base
}
// pool: kandydaci w kolejności AI ({key, opening}), pierwszy to wybór AI. Zwraca indeks: inny niż 0 tylko wtedy, gdy jego estymata
// przewyższa estymatę wyboru AI o co najmniej CHOICE_MARGIN.
export function choosePick(k,role,hand,pool,starters,lookup=card){
  if(!k?.[role]||pool.length<2)return 0
  const est=pool.map(l=>choiceEstimate(k,role,handFeatures(hand,l.opening,starters,lookup),String(l.key??'')))
  let best=0
  for(let i=1;i<est.length;i++)if(est[i]>est[best])best=i
  return best&&est[best]>=est[0]+CHOICE_MARGIN?best:0
}
