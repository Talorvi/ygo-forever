import {OcgMessageType as M} from 'ocgcore-wasm'
import {run} from './engine.js'
import {choices,equal,replay} from './decisions.js'
import {lesson,lookup} from './studio-engine.js'
import {stepTracker} from './step-notes.js'
import {score,deepen} from './discovery.js'
import {value as boardValue} from './evaluate.js'
import {boardEffects} from './board-effects.js'
import {card} from './cards.js'
import {fieldKeys} from './studio-analysis.js'
import {undoPicks} from './manual-data.js'

// Tryb „Własne combo”. Linię prowadzi gracz: stan to ręka startowa i lista
// wyborów (indeksy opcji z choices(), jak `picks` w zapisie linii). Każdy stan
// powstaje przez odtworzenie całego prefiksu w silniku od początku, na tym
// samym układzie talii i ziarnie co linie solvera. Nic tutaj nie zna kart.
export const MANUAL_HAND=5,MANUAL_STEPS=512
const TITLES={[M.SELECT_IDLECMD]:'Main Phase 1 • swobodna decyzja',[M.SELECT_CHAIN]:'Łańcuch • dołącz efekt albo spasuj',
 [M.SELECT_EFFECTYN]:'Pytanie o efekt',[M.SELECT_YESNO]:'Pytanie silnika',[M.SELECT_CARD]:'Wybór kart',[M.SELECT_UNSELECT_CARD]:'Wybór kart po jednej',
 [M.SELECT_TRIBUTE]:'Poświęcenie',[M.ANNOUNCE_NUMBER]:'Deklaracja liczby',[M.SELECT_OPTION]:'Wybór opcji efektu',[M.ANNOUNCE_CARD]:'Deklaracja nazwy'}

// Ręka w kolejności kart Main Decku, żeby otwarcie miało ten sam zapis co otwarcia solvera.
export function manualHand(deck,ids){
 if(!Array.isArray(ids)||ids.length<1||ids.length>MANUAL_HAND)throw Error('Ręka startowa ma od 1 do '+MANUAL_HAND+' kart.')
 const order=[...new Set(deck.main)],left=deck.main.slice()
 for(const id of ids){
   const i=left.indexOf(id)
   if(i<0)throw Error('Main Deck nie ma tylu kopii karty '+(card(id)?.name??id)+'.')
   left.splice(i,1)
 }
 return ids.slice().sort((a,b)=>order.indexOf(a)-order.indexOf(b))
}
function checkPicks(picks){
 if(!Array.isArray(picks)||picks.length>MANUAL_STEPS||picks.some(p=>!Number.isInteger(p)||p<0||p>255))throw Error('Nieprawidłowy zapis decyzji.')
}
// Karty, których dotyczy opcja: [ID, strefa, numer w strefie]. Pusta lista, gdy opcja nie wskazuje karty.
function optionCards(m,r){
 const at=c=>c&&c.controller===0?[c.code,c.location,c.sequence]:null
 let list=[]
 if(m.type===M.SELECT_IDLECMD)list=[({5:m.activates,0:m.summons,1:m.special_summons,4:m.spell_sets})[r.action]?.[r.index]]
 else if(m.type===M.SELECT_CHAIN)list=[m.selects[r.index]]
 else if(m.type===M.SELECT_EFFECTYN)list=[m]
 else if(m.type===M.SELECT_CARD||m.type===M.SELECT_TRIBUTE)list=r.indicies.map(i=>m.selects[i])
 else if(m.type===M.SELECT_UNSELECT_CARD)list=[m.select_cards[r.index]]
 return list.map(at).filter(Boolean)
}
// Odtwarza `picks`, potem sam przechodzi przez wybory wymuszone (jedna opcja poza swobodną decyzją)
// i zatrzymuje się na pierwszej decyzji gracza. Zwraca planszę, opcje z notatkami step-notes i przebieg.
export function manualState(deck,hand,picks=[]){
 const opening=manualHand(deck,hand)
 checkPicks(picks)
 const track=stepTracker(),done=[],trail=[],ids=new Set()
 let frame=null,prompt=null,issue=null,stages=0
 run(deck,opening,(m,snapshot,extra,layout)=>{
   const options=choices(m,deck),idle=m.type===M.SELECT_IDLECMD
   const n=done.length
   let index=picks[n]
   if(index===undefined&&!idle&&options.length===1&&n<MANUAL_STEPS)index=0
   if(index!==undefined){
     const step=options[index]
     if(!step)throw Error('Decyzja '+(n+1)+' nie ma opcji nr '+(index+1)+'.')
     // forced: jedyna możliwość; stage: numer swobodnej decyzji, od której liczy się etap linii.
     trail.push({label:step.label,note:track.decide(m,step),forced:!idle&&options.length===1,idle,stage:stages,...(m.player?{rival:true}:{})})
     if(idle)stages++
     done.push(index)
     return step.response
   }
   frame={...layout(),...snapshot()}
   if(!options.length&&!idle)issue='Silnik pyta o decyzję, której aplikacja nie obsługuje ('+(M[m.type]??m.type)+'). Cofnij ostatni wybór.'
   else if(n>=MANUAL_STEPS)issue='Limit '+MANUAL_STEPS+' decyzji w jednej linii.'
   prompt={type:m.type,idle,title:TITLES[m.type]||'Decyzja silnika',
     min:m.min??null,max:m.max??null,
     options:issue?[]:options.map((c,index)=>({index,label:c.label,note:track.preview(m,c),cards:optionCards(m,c.response)}))}
 },{onMessages:ms=>track.feed(ms)})
 if(!frame)throw Error('Silnik zakończył rozgrywkę przed kolejną decyzją.')
 for(const key of ['monsters','spells','hand','grave','banished','x'])for(const id of frame[key])ids.add(id)
 for(const t of trail)for(const id of [t.note?.c,...(t.note?.ids||[]),t.note?.e?.[0],t.note?.q?.[0]])if(id)ids.add(id)
 for(const o of prompt.options)for(const id of [o.note?.c,...(o.note?.ids||[]),o.note?.e?.[0],o.note?.q?.[0]])if(id)ids.add(id)
 const known=new Set([...deck.main,...deck.extra])
 return {opening,picks:done,trail,frame,prompt,issue,stages,
   // Zakończyć można tylko w swobodnej decyzji Main Phase 1, po co najmniej jednej akcji.
   canEnd:prompt.idle&&stages>0,
   value:boardValue(frame),interactions:boardEffects(frame,card).interactions.length,
   cards:lookup([...ids].filter(id=>!known.has(id)))}
}
export {undoPicks as manualUndo}
// Kroki i pole z zapisu wyborów. Linia musi kończyć się w swobodnej decyzji.
export function manualSteps(deck,opening,picks){
 checkPicks(picks)
 const steps=[]
 let board
 run(deck,opening,(m,snapshot)=>{
   if(steps.length===picks.length){
     if(m.type!==M.SELECT_IDLECMD)throw Error('Linia nie kończy się w swobodnej decyzji Main Phase 1.')
     board=snapshot()
     return
   }
   const step=choices(m,deck)[picks[steps.length]]
   if(!step)throw Error('Decyzja '+(steps.length+1)+' nie jest legalna w silniku.')
   steps.push(step)
   return step.response
 })
 if(!board)throw Error('Silnik zakończył rozgrywkę przed końcem linii.')
 return {steps,board}
}
const hash=picks=>{
 let h=2166136261
 for(const p of picks)h=Math.imul(h^(p+1),16777619)>>>0
 return h.toString(36)
}
// Zapis w formacie linii solvera (lesson) po kontrolnym odtworzeniu od początku.
// source: {kind:'manual'|'import'|'variant', ...}. Klucz zależy tylko od ręki i wyborów.
function record(deck,opening,raw,tag,source){
 if(!replay(deck,opening,raw))throw Error('Kontrolne odtworzenie dało inne pole.')
 const route=lesson(deck,opening,{...raw,score:score(raw.board)})
 const ids=new Set(route.frames.flatMap(f=>[...f.monsters,...f.spells,...f.hand,...f.grave,...f.banished]))
 const known=new Set([...deck.main,...deck.extra])
 return {line:{...route,key:opening.join('-')+'_'+tag+route.picks.length+'-'+hash(route.picks),tags:[source.kind==='variant'?'variant':'manual'],source},
   cards:lookup([...ids].filter(id=>!known.has(id)))}
}
export function manualLine(deck,hand,picks,source={kind:'manual'}){
 const opening=manualHand(deck,hand)
 if(!picks.length)throw Error('Linia nie ma żadnej decyzji.')
 return record(deck,opening,manualSteps(deck,opening,picks),'m',source)
}
// Import pliku linii (lineFile z manual-data.js albo pełny zapis linii): wszystko sprawdza silnik na bieżącej talii.
export function manualImport(deck,text){
 let data
 try{data=typeof text==='string'?JSON.parse(text):text}catch{throw Error('To nie jest plik JSON linii z TCG Explorera.')}
 if(Array.isArray(data?.lines))data=data.lines[0]
 if(!data||!Array.isArray(data.opening)||!Array.isArray(data.picks))throw Error('Plik nie zawiera ręki startowej (opening) i decyzji (picks).')
 if(!data.opening.every(Number.isInteger))throw Error('Nieprawidłowa ręka startowa.')
 const opening=manualHand(deck,data.opening)
 const raw=manualSteps(deck,opening,data.picks)
 // Etykiety z pliku (albo etapy pełnego zapisu) muszą zgadzać się z tym, co pokazuje silnik dla tej talii.
 if(Array.isArray(data.labels)){
   const i=raw.steps.findIndex((s,i)=>s.label!==data.labels[i])
   if(i>=0||data.labels.length!==raw.steps.length)throw Error('Decyzja '+((i<0?raw.steps.length:i)+1)+' znaczy w tej talii coś innego niż w pliku ('+(raw.steps[i]?.label??'koniec')+' zamiast '+(data.labels[i]??'koniec')+').')
 }
 const out=record(deck,opening,raw,'m',{kind:'import',...(typeof data.key==='string'?{from:data.key.slice(0,120)}:{})})
 if(Array.isArray(data.frames)&&!data.labels){
   const same=data.frames.length===out.line.frames.length&&out.line.frames.every((f,i)=>equal(f.moves,data.frames[i].moves))
   if(!same)throw Error('Zapis linii różni się od odtworzenia w silniku dla tej talii.')
 }
 return out
}

// Prowadzi `steps` znaczeniowo: ten sam wybór albo wybór o tej samej etykiecie (inna kolumna, inny indeks).
function follow(deck,opening,steps){
 const out=[]
 let board
 run(deck,opening,(m,snapshot)=>{
   if(out.length===steps.length){
     if(m.type===M.SELECT_IDLECMD)board=snapshot()
     return
   }
   const want=steps[out.length],options=choices(m,deck)
   const step=options.find(c=>equal(c,want))??options.find(c=>c.label===want.label)
   if(!step)return
   out.push(step)
   return step.response
 })
 return board&&out.length===steps.length?{steps:out,board}:null
}
// „Szukaj wariantów wokół tej linii”: metoda 1.3 zaczyna od decyzji linii jako najlepszej znanej
// rozgrywki. Zwraca linie z polem wyżej ocenionym (evaluate.js, czyli interakcje i wieże z
// board-effects.js) oraz krótsze drogi do tego samego pola, każdą po kontrolnym odtworzeniu.
export function variantsAround(deck,line,{budget=6,better=3,shorter=2}={},progress){
 const {opening}=line
 const seed=manualSteps(deck,opening,line.picks)
 if(!Object.keys(seed.board).every(k=>equal(seed.board[k],line.frames.at(-1)[k])))throw Error('Pole kontrolne różni się od zapisu linii.')
 const field=fieldKeys(seed.board),base=boardValue(seed.board)
 const count=b=>{const r=boardEffects(b,card);return {interactions:r.interactions.length,towers:r.towers.length}}
 progress?.({stage:'variants',done:0,total:budget*8})
 const found=deepen(deck,opening,{budget,seed:seed.steps,onRun:(done,total)=>progress?.({stage:'variants',done,total})})
 const issues=new Set(found.issues),out=[],seen=new Set([JSON.stringify(line.picks)])
 function add(raw,why){
   try{
     const {line:l,cards}=record(deck,opening,raw,'v',{kind:'variant',from:line.key,why})
     const id=JSON.stringify(l.picks)
     if(seen.has(id))return false
     seen.add(id)
     out.push({why,line:l,cards,value:boardValue(raw.board),...count(raw.board),decisions:raw.steps.length})
     return true
   }catch(e){issues.add(e.message);return false}
 }
 // (a) lepsze pola, najwyżej jedno na układ pola, od najwyżej ocenionego
 const fields=new Set([field.join()])
 let n=0
 for(const l of found.lines){
   if(n>=better||l.value<=base)break
   const k=fieldKeys(l.board).join()
   if(fields.has(k))continue
   fields.add(k)
   if(add(l,'better'))n++
 }
 // (b) krótsze drogi: to samo pole znalezione krócej albo wcześniejszy powrót na pozycję linii źródłowej
 const short=[]
 for(const l of found.lines)if(l.steps.length<seed.steps.length&&equal(fieldKeys(l.board),field))short.push(l)
 for(const s of found.shortcuts){
   const raw=follow(deck,opening,[...s.steps,...seed.steps.slice(s.at)])
   if(raw&&raw.steps.length<seed.steps.length&&equal(fieldKeys(raw.board),field))short.push(raw)
 }
 // Krótsza droga nie może kosztować oceny pola (inna ręka lub cmentarz); jedna linia na długość.
 short.sort((a,b)=>a.steps.length-b.steps.length)
 const lengths=new Set()
 n=0
 for(const raw of short){
   if(n>=shorter)break
   if(boardValue(raw.board)<base||lengths.has(raw.steps.length))continue
   if(add(raw,'shorter')){n++;lengths.add(raw.steps.length)}
 }
 return {source:line.key,runs:found.runs,stats:found.stats,issues:[...issues],
   base:{value:base,...count(seed.board),decisions:seed.steps.length},found:out}
}
