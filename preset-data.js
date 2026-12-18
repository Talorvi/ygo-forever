import {lineSpot} from './line-facts.js'
import {isOwn} from './manual-data.js'

// Talie wbudowane (presets/index.json): plik gotowych linii, jego aktualność i dołączanie linii do talii w bibliotece.
// Strona i Node, bez silnika i bez DOM.
export const PRESET_FORMAT='tcg-preset-lines',PRESET_VERSION=1
// Metody szukania z listy „Metoda” przy imporcie YDK; zalecana metoda talii wbudowanej to jedna z nich.
export const PRESET_METHODS={deep:'1.3 • pogłębianie',end:'1.3 • do końca tury',burn:'1.3 • FTK / obrażenia',battle:'1.3 • OTK jako drugi',rival:'1.3 • przez turę rywala'}
export function presetMethod(p){return PRESET_METHODS[p?.method]||PRESET_METHODS.deep}
// Flagi pozycji biblioteki dla metody (te same co po analizie z tą metodą).
export function presetFlags(p){
 const m=p?.method
 return {deep:true,...(m==='end'?{end:true}:m==='burn'?{burn:true}:m==='battle'?{battle:p.battle||'empty'}:m==='rival'?{rival:p.rival||'special'}:{})}
}
// Zwarty zapis etapów: pierwszy etap w całości, każdy następny tylko z polami innymi niż w poprzednim (`_`: pola usunięte).
export function packFrames(frames){
 return frames.map((f,i)=>{
  if(!i)return f
  const prev=frames[i-1],out={}
  for(const k of Object.keys(f))if(JSON.stringify(f[k])!==JSON.stringify(prev[k]))out[k]=f[k]
  const gone=Object.keys(prev).filter(k=>!(k in f))
  if(gone.length)out._=gone
  return out
 })
}
export function unpackFrames(packed){
 const frames=[]
 for(const [i,p] of packed.entries()){
  if(!i){frames.push(p);continue}
  const f={...frames[i-1]}
  for(const k of p._||[])delete f[k]
  for(const k of Object.keys(p))if(k!=='_')f[k]=p[k]
  frames.push(f)
 }
 // Każdy etap dostaje własne kopie tablic (widoki mogą je sortować albo zmieniać).
 return JSON.parse(JSON.stringify(frames))
}
export const packLine=l=>({...l,frames:packFrames(l.frames)})
export const unpackLine=l=>({...l,frames:unpackFrames(l.frames)})
// Plik linii jest aktualny, gdy ma ten format i wersję oraz odcisk tej samej listy talii i tej samej bazy kart (karty talii,
// ich skrypty, skrypty wspólne, lista TCG, wersja silnika). Nieaktualny plik jest pomijany z powodem, bez błędu.
export function presetStatus(file,expected){
 if(!file||typeof file!=='object')return {ok:false,reason:'brak pliku gotowych linii'}
 if(file.format!==PRESET_FORMAT||file.version!==PRESET_VERSION)return {ok:false,reason:'inny format pliku linii (wersja '+(file.version??'?')+', aplikacja czyta '+PRESET_VERSION+')'}
 if(expected?.id&&file.id!==expected.id)return {ok:false,reason:'plik linii innej talii ('+String(file.id).slice(0,40)+')'}
 if(!file.fingerprint||file.fingerprint.deck!==expected?.deck)return {ok:false,reason:'lista talii zmieniła się od zbudowania pliku linii'}
 if(file.fingerprint.cards!==expected?.cards)return {ok:false,reason:'baza kart, skrypty albo lista TCG zmieniły się od zbudowania pliku linii'}
 if(!Array.isArray(file.lines)||!file.deck)return {ok:false,reason:'uszkodzony plik linii'}
 return {ok:true}
}
export function presetStale(name,reason){return 'Gotowe linie talii „'+name+'” są nieaktualne: '+reason+'. Pominięto je; talia i własne combo działają, linie odtworzy npm run build:presets albo nowa analiza.'}
// Ta sama pozycja: to samo pole z tych samych kart startowych, tego samego rodzaju (solver albo własne combo; scenariusz OTK
// i tury rywala osobno). Własne combo nie znika przy linii solvera z tym samym polem: widok scala je sam (mergeOwn).
export function presetSpot(l,lookup){return (isOwn(l)?'own':'solver')+'|'+lineSpot(l,lookup)+'|'+(l.battle||'')+'|'+(l.rival||'')}
// Dołącza brakujące linie, otwarcia i dane kart do talii z biblioteki; niczego nie usuwa ani nie podmienia.
// lines: linie talii wbudowanej (rozpakowane), coverage: jej otwarcia, cards: jej dane kart.
export function presetMerge(target,{lines=[],coverage=[],cards={}}){
 target.cards=target.cards||{}
 for(const [id,c] of Object.entries(cards))if(!target.cards[id])target.cards[id]=c
 target.lines=target.lines||[];target.coverage=target.coverage||[]
 const look=id=>target.cards[id]
 // Własne combo z tą samą ręką i tymi samymi wyborami to też ta sama pozycja (jak przy imporcie listy combo).
 const picks=l=>isOwn(l)?'picks|'+l.opening.join()+'|'+l.picks.join():null
 const have=new Set(target.lines.flatMap(l=>[presetSpot(l,look),picks(l)].filter(Boolean))),keys=new Set(target.lines.map(l=>String(l.key)))
 let added=0,skipped=0
 for(const l of lines){
  const spot=presetSpot(l,look)
  if(have.has(spot)||have.has(picks(l))){skipped++;continue}
  have.add(spot);if(picks(l))have.add(picks(l))
  let key=String(l.key),n=1
  while(keys.has(key))key=l.key+'~'+(n++)
  keys.add(key)
  target.lines.push(key===String(l.key)?l:{...l,key})
  added++
 }
 const opened=new Set(target.coverage.map(r=>r.opening.join()))
 let openings=0
 for(const r of coverage)if(!opened.has(r.opening.join())){opened.add(r.opening.join());target.coverage.push(r);openings++}
 return {added,skipped,openings}
}
// Pakiet poradników jest na końcu listy własnych combo. Jednorazowe uzupełnienie
// starej biblioteki nie przywraca wcześniej usuniętych linii z innych pakietów.
export const GUIDE_VERSION=2
// Liczba poradników obecnych w pierwszej paczce. Kolejne linie dopisujemy na końcu.
const firstGuides={memento:3,'toon-ftk':7,branded:3,unchained:3,'cyber-dragon':2,'skull-servant':3,toon:2,'ars-magna':2}
export function presetAddGuides(d,pkg){
 if(!pkg?.guideCount||d.edited||d.guideVersion>=GUIDE_VERSION||d.preset!==pkg.expected.id)return false
 const file=pkg.lines
 if(!presetStatus(file,pkg.expected).ok||!sameDeck(d.deck,file.deck)||!(file.own?.length>=pkg.guideCount))return false
 const previous=d.guideVersion===1?(firstGuides[d.preset]||0):0
 presetMerge(d,{lines:file.own.slice(-pkg.guideCount).slice(previous).map(unpackLine),cards:file.cards})
 d.guideVersion=GUIDE_VERSION
 return true
}
// Ta sama talia: identyczne listy Main, Extra i Side (z kolejnością; od niej zależą ręce i ziarno solvera).
export function sameDeck(a,b){
 const eq=(x,y)=>Array.isArray(x)&&Array.isArray(y)&&x.length===y.length&&x.every((v,i)=>v===y[i])
 return !!a&&!!b&&eq(a.main,b.main)&&eq(a.extra,b.extra)&&eq(a.side||[],b.side||[])
}
