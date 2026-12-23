// Ręce 3–6 kart bez silnika: kolejka (desktop-plan.js), strona i worker. Ręka w kolejności kart Main Decku, jak otwarcia solvera.
export const HAND_PICK_MIN=3,HAND_PICK_MAX=6,HAND_TOP=20,HAND_TOP_MAX=50
export function handOrder(main,ids,min=1,max=HAND_PICK_MAX){
 if(!Array.isArray(ids)||ids.length<min||ids.length>max)throw Error('Ręka ma od '+min+' do '+max+' kart.')
 const order=[...new Set(main)],left=main.slice()
 for(const id of ids){
   const i=left.indexOf(id)
   if(i<0)throw Error('Main Deck nie ma tylu kopii karty '+id+'.')
   left.splice(i,1)
 }
 return ids.slice().sort((a,b)=>order.indexOf(a)-order.indexOf(b))
}
// Karty ręki poza otwarciem linii albo null, gdy ręka go nie zawiera.
export function handRest(hand,opening){
 const left=hand.slice()
 for(const id of opening){
   const i=left.indexOf(id)
   if(i<0)return null
   left.splice(i,1)
 }
 return left
}
export const handContains=(hand,opening)=>Array.isArray(opening)&&!!handRest(hand,opening)
// Linia z ręki 3–6 kart (zadanie „ręka” albo „najlepsze trójki”), w odróżnieniu od otwarć solo i par.
export const isHandLine=l=>!!l?.hand&&Array.isArray(l.opening)&&l.opening.length>=3
// „Najlepsze trójki”: N najlepszych par (od najlepszej) i każda karta Main Decku jako trzecia, gdy talia ma tyle kopii.
// Ta sama trójka z dwóch par liczy się raz.
export function handTriples(main,pairs,top=HAND_TOP){
 const ids=[...new Set(main)],seen=new Set(),out=[]
 for(const pair of pairs.slice(0,top))for(const id of ids){
   let hand
   try{hand=handOrder(main,[...pair,id],3,3)}catch{continue}
   const k=hand.join()
   if(seen.has(k))continue
   seen.add(k)
   out.push(hand)
 }
 return out
}
// Zysk ręki względem najlepszej znanej linii zawartej w niej: „+1 interakcja względem pary X + Y”.
export function handGainText(gain,base,name){
 if(!gain||!base)return 'Brak znanej linii solo ani pary z tej ręki do porównania'
 const n=gain.interactions,a=Math.abs(n)
 const what=n?(n>0?'+':'−')+a+' '+(a===1?'interakcja':a%10>=2&&a%10<=4&&(a%100<12||a%100>14)?'interakcje':'interakcji'):'tyle samo interakcji'
 const v=gain.value?' (wartość pola '+(gain.value>0?'+':'−')+String(Math.abs(gain.value)).replace('.',',')+')':''
 // partial: ta linia z pozostałymi kartami ręki nie odtwarza się w całości (np. wyszukuje kartę, która jest w ręce).
 return what+v+' względem '+(base.opening.length===1?'solo ':'pary ')+base.opening.map(name).join(' + ')+(base.partial?' (ta linia nie przechodzi w całości z tą ręką)':'')
}

export function usesDraw(draws,board){
 if(!Array.isArray(draws)||!Array.isArray(board?.hand))return false
 const counts=new Map()
 for(const c of draws)counts.set(c,(counts.get(c)||0)+1)
 for(const c of board.hand)if(counts.has(c))counts.set(c,counts.get(c)-1)
 return [...counts.values()].some(n=>n>0)
}
// Porządek linii jak w solverze: najpierw bez zużytego dobrania, potem interakcje i wartość pola (najlepsza pierwsza).
export const handRank=(a,b)=>Number(a.draw)-Number(b.draw)||b.interactions-a.interactions||b.value-a.value
// Ocena linii do handRank: rate(linia) → {interactions, value}; null, gdy linia nie ma etapów albo oceny. Każda linia raz.
export function handJudge(rate){
 const rated=new Map()
 return l=>{
   if(!rated.has(l)){
     const s=Array.isArray(l?.frames)&&l.frames.length?rate(l):null
     rated.set(l,s&&Number.isFinite(s.interactions)&&Number.isFinite(s.value)?{draw:usesDraw(l.draws,l.frames.at(-1)),interactions:s.interactions,value:s.value}:null)
   }
   return rated.get(l)
 }
}
// Najlepsza ocena linii ręki: null, gdy nie ma linii; undefined, gdy którejś nie da się ocenić (wtedy nic jej nie zastępuje).
function handPeak(lines,judge){
 let top=null
 for(const l of lines){
   const s=judge(l)
   if(!s)return undefined
   if(!top||handRank(s,top)<0)top=s
 }
 return top
}
// Skrócona linia pary albo ręki 3+ kart (reduced {opening, line} z workera, hand-lines.js: handReduced) przy scalaniu wyników:
// kolejka (desktop-plan.js: reopen) i analiza na stronie. Porządek linii jak w solverze: najpierw bez zużytego dobrania, potem
// interakcje i wartość pola; rate(linia) → {interactions, value} (evaluate.js poza stroną). Najlepsza skrócona linia ręki, gdy
// jest lepsza od najlepszej linii tej ręki albo ręka nie ma linii, trafia na początek jej linii z from: {opening: ręka źródła}.
// Ręka spoza wyników (np. ręka 3+ kart z kolejki): linia dochodzi za liniami źródła. Linia źródła zostaje przy nim. Wejście
// bez zmian; wynik nie zależy od kolejności wyników na wejściu (remis: mniejsza ręka źródła, potem klucz linii).
export function mergeReduced(results,rate){
 const hand=o=>o.slice().sort((a,b)=>a-b),key=o=>hand(o).join()
 const at=new Map()
 results.forEach((r,i)=>{
   const o=r?.coverage?.opening
   if(Array.isArray(o)&&!r.coverage.manual&&!at.has(key(o)))at.set(key(o),i)
 })
 const score=handJudge(rate),order=handRank
 const ids=(a,b)=>{
   for(let i=0;i<Math.max(a.length,b.length);i++)if((a[i]??-1)!==(b[i]??-1))return (a[i]??-1)-(b[i]??-1)
   return 0
 }
 const best=new Map()
 results.forEach((r,i)=>{
   const red=r?.reduced,from=r?.coverage?.opening
   if(!Array.isArray(from)||!Array.isArray(red?.opening)||!red.opening.length||red.opening.length>=from.length)return
   const s=score(red.line)
   if(!s)return
   const c={line:red.line,from,source:i,s},k=key(red.opening),was=best.get(k)
   if(!was||(order(s,was.s)||ids(hand(from),hand(was.from))||String(red.line.key).localeCompare(String(was.line.key)))<0)best.set(k,c)
 })
 const out=results.slice()
 for(const k of [...best.keys()].sort()){
   const c=best.get(k),moved={...c.line,from:{opening:c.from.slice()}},i=at.get(k)
   if(i==null){
     out[c.source]={...out[c.source],lines:[...(out[c.source].lines||[]),moved]}
     continue
   }
   const lines=out[i].lines||[]
   const top=handPeak(lines,score)
   if(top!==undefined&&(!top||order(c.s,top)<0))out[i]={...out[i],lines:[moved,...lines]}
 }
 return out
}
// Strona nie ma evaluate.js: oceny linii przysyła worker (pole rates wyniku: klucz linii → {interactions, value}).
export function mergeReducedRates(results){
 const rated=new Map(results.flatMap(r=>Object.entries(r?.rates||{})))
 return mergeReduced(results,l=>rated.get(l.key))
}
// Drugi etap skanu otwarć (SOLVER-NOTES.md, 3b): linia startera T złożona z kartą S, która go wyszukuje (Terraforming →
// Dark City). Karty, które mogą być szukaczem, z samego tekstu (text: id → tekst karty), w kolejności otwarć solo: karta
// dodaje coś do ręki albo coś z talii rusza, a inna karta talii dodaje do ręki (A Hero Lives → Stratos). To tylko wstępny
// wybór: co karta naprawdę wyszuka, sprawdza silnik (hand-lines.js: seekerTargets). Talia bez kart dodających nie ma szukaczy.
export function seekerCards(main,text){
 const ids=[...new Set(main)],adds=new Set(ids.filter(id=>/\bto your hand\b/i.test(text(id)||'')))
 return adds.size?ids.filter(id=>/\bDeck\b/.test(text(id)||'')&&(adds.has(id)||/\bfrom your\b[^.]*(?<!Extra )\bDeck\b/i.test(text(id)))):[]
}
// Ile razy linia zagrywa Normal Summon (etykiety kroków): karta wyszukana normalnie przywołanym szukaczem już go nie ma.
export const normalSummons=labels=>labels.filter(x=>/^Normal Summon · /.test(x)).length
// Skan z drugim etapem: 0.8, 1.3 i 1.3 „do końca tury”. Bez 0.8 + 0.7, FTK, OTK i tury rywala. Zakres „pary” pokazuje tylko
// linie par (otwarcia solo to w nim punkt odniesienia bez linii), więc nie ma czego składać.
export const seekerScan=p=>(p.scope==='all'||p.scope==='solo')&&!p.dual&&!p.burn&&!p.battle&&!p.rival
// Zadania drugiego etapu po komplecie wyników skanu: dla każdego szukacza {card, own, lines}. own: ocena najlepszej linii
// szukacza po scaleniu skróconych linii (null: nie ma żadnej), lines: linie solo innych kart ściśle lepsze od own, od
// najlepszej, jako zapis {opening, picks, end?, normal, rate}; próby ogranicza dopiero seekerLine (hand-lines.js). Linii
// równych i słabszych od own nie sprawdzamy, choć szukacz zostający na polu mógłby taką linię minimalnie poprawić. Pusta
// lista: nic nie da się poprawić.
export function seekerPlan(results,seekers,rate){
 const judge=handJudge(rate),solo=new Map()
 for(const r of mergeReduced(results,rate)){
   const o=r?.coverage?.opening
   if(Array.isArray(o)&&o.length===1&&!r.coverage.manual&&!solo.has(o[0]))solo.set(o[0],r.lines||[])
 }
 const starters=[]
 for(const [card,lines] of solo){
   starters.push(...lines.filter(l=>Array.isArray(l.picks)&&l.picks.length&&!l.battle&&!l.rival&&judge(l)).map(l=>({card,l,s:judge(l)})))
 }
 starters.sort((a,b)=>handRank(a.s,b.s)||a.card-b.card||String(a.l.key).localeCompare(String(b.l.key)))
 return seekers.map(card=>{
   const own=solo.has(card)?handPeak(solo.get(card),judge):undefined
   const lines=own===undefined?[]:starters.filter(x=>x.card!==card&&(!own||handRank(x.s,own)<0))
   return {card,own:own??null,lines:lines.map(({l,s})=>({opening:l.opening,picks:l.picks,...(Number.isInteger(l.end)?{end:l.end}:{}),normal:normalSummons(l.frames.flatMap(f=>f.moves||[])),rate:s}))}
 })
}
// Złożone linie (wyniki drugiego etapu {lines: [linia], cards}) na początek linii swoich szukaczy: tylko gdy są ściśle lepsze
// od najlepszej linii szukacza albo nie ma on żadnej. Linie starterów i reszta wyników bez zmian.
export function mergeSeekers(results,found,rate){
 const judge=handJudge(rate),out=results.slice()
 for(const f of found){
   const line=f?.lines?.[0],s=line&&judge(line)
   if(!s||line.opening?.length!==1)continue
   const i=results.findIndex(r=>r?.coverage?.opening?.length===1&&!r.coverage.manual&&r.coverage.opening[0]===line.opening[0])
   if(i<0)continue
   const lines=out[i].lines||[],top=handPeak(lines,judge)
   if(top!==undefined&&(!top||handRank(s,top)<0))out[i]={...out[i],lines:[line,...lines],cards:{...out[i].cards,...f.cards}}
 }
 return out
}
// Strona: oba scalenia i zadania drugiego etapu z ocenami z workera (pole rates).
const seekerRates=(results,found=[])=>{const rated=new Map([...results,...found].flatMap(r=>Object.entries(r?.rates||{})));return l=>rated.get(l.key)}
export const seekerPlanRates=(results,seekers)=>seekerPlan(results,seekers,seekerRates(results))
export const mergeSeekersRates=(results,found)=>mergeSeekers(mergeReducedRates(results),found,seekerRates(results,found))
