// Dane linii wprowadzonej ręcznie, wspólne dla strony i testów. Bez silnika i bez DOM.
// Pochodzenie linii: tags zawiera 'manual' (wprowadzona lub zaimportowana) albo 'variant' (wariant znaleziony wokół linii),
// a source opisuje szczegóły: {kind:'manual'|'import'|'text'|'variant'|'goal', from: klucz linii źródłowej, why:'better'|'shorter'};
// kind 'goal' to droga do wskazanego pola: goal (cel), fit (zgodność 0–1) i tag 'manual', więc działa jak każda linia własna.
// Pola opcjonalne linii własnej: title (nazwa nadana przez gracza), remarks [[numer pokazanego kroku, tekst]] (notatki gracza),
// a w etapach frames[i].remarks równoległe do moves. Starsze zapisy ich nie mają i działają bez zmian.
export function lineOrigin(l){
 const s=l?.source
 if(!s)return ''
 // Linia z magazynu combo (combo-store.js: comboTag): z MCP (np. ChatGPT) albo z innego urządzenia (plik app).
 if(s.sync==='mcp')return mcpOrigin(s)+(s.model?' · '+s.model:'')
 if(s.sync==='app')return lineOrigin({source:{...s,sync:null}})+' · z innego urządzenia'
 if(s.kind==='variant')return s.why==='shorter'?'krótsza droga do pola linii ręcznej':'wariant z lepszym polem'
 if(s.kind==='goal')return 'droga do wskazanego pola (cel)'
 return s.kind==='import'?'zaimportowana z pliku':s.kind==='text'?'zaimportowana z tekstu':'wprowadzona ręcznie'
}
// Krótka nazwa pochodzenia do listy combo.
function mcpOrigin(s){return s.via==='chatgpt'?'z ChatGPT (MCP)':'z MCP ('+s.via+')'}
export function originShort(l){
 if(l?.source?.sync==='mcp')return mcpOrigin(l.source)
 return ({manual:'ręczna',import:'import pliku',text:'import tekstu',variant:'wariant solvera',goal:'cel'})[l?.source?.kind]||'solver'
}
export function isOwn(l){return !!(l?.source&&l.picks)}
// Linia „do końca tury” (wariant metody 1.3): pole `end` to indeks decyzji „Zakończ turę” w picks, przedostatni etap
// (phase 'end') niesie decyzje End Phase, ostatni to pole po End Phase.
export function isEndLine(l){return Number.isInteger(l?.end)&&Array.isArray(l.picks)&&l.end<l.picks.length}
// Linia wariantu „1.3 • FTK / obrażenia”: win = zwycięstwo w turze 1 (LP rywala 0, ostatni etap to pole w chwili zwycięstwa),
// damage = obrażenia zadane rywalowi, lp na etapach = LP rywala na początku etapu.
export function isWinLine(l){return l?.win===true}
// Wariant „1.3 • OTK jako drugi”: scenariusze pola rywala (battle.js) i linia z polem `battle` (tura gracza jako drugiego,
// `bp` = indeks kroku „Przejdź do Battle Phase” w picks; etap z phase 'battle' niesie decyzje Battle Phase i `attacks`).
// Nazwa scenariusza albo null dla nieznanego (funkcja, nie stała: plik trafia też do strony jako zwykły skrypt).
export function battleScenario(id){
 const names={empty:'puste pole',one:'1 potwór',two:'2 potwory'}
 return typeof id==='string'&&Object.hasOwn(names,id)?names[id]:null
}
export function isBattleLine(l){return !!battleScenario(l?.battle)}
// Wariant „1.3 • przez turę rywala” (rival.js): scenariusz tury rywala i linia z polem `rival` (też `end`: tura 1 do końca,
// potem tura rywala; etap z phase 'rival' niesie odpowiedzi gracza i `rivalMoves` [{at, label}], ostatni etap = pole po turze
// rywala). Podsumowanie linii: removed (usunięte karty rywala), kept (pole + ręka gracza), theirs (pole rywala), lps [gracz, rywal].
export function rivalScenario(id){
 const names={summon:'Normal Summon 2000 i atak',special:'Ancient Rules → Special Summon 2500, Normal Summon 2000 i atak'}
 return typeof id==='string'&&Object.hasOwn(names,id)?names[id]:null
}
export function isRivalLine(l){return !!rivalScenario(l?.rival)}
export function rivalLabel(l){return isRivalLine(l)?'Przez turę rywala • usunięto '+(l.removed||0):null}
export function burnLabel(l){
 if(isBattleLine(l))return (isWinLine(l)?'OTK • '+(l.frames?.[0]?.lp??8000):'Obrażenia • '+(l.damage||0))+' • '+battleScenario(l.battle)
 if(isWinLine(l))return 'FTK • '+(l.frames?.[0]?.lp??8000)
 return l?.damage>0?'Obrażenia • '+l.damage:null
}
// Obrażenia zadane w etapie i (różnica LP rywala do następnego etapu); 0 bez danych.
export function stageDamage(l,i){
 const a=l?.frames?.[i]?.lp,b=l?.frames?.[i+1]?.lp
 return Number.isFinite(a)&&Number.isFinite(b)&&a>b?a-b:0
}
// Część Main Phase takiej linii w formacie zwykłej linii, dla zadań prowadzących grę dalej z Main Phase
// (handtrapy: presja, sondy, warianty). Zwykłą linię oddaje bez zmian.
export function mainLine(l){
 if(!isEndLine(l))return l
 const {end,rival,removed,kept,theirs,lps,...rest}=l
 const out={...rest,picks:l.picks.slice(0,end)}
 if(Array.isArray(l.frames)&&l.frames.length>1){
   // Etap końca Main Phase: przedostatni, a w linii przez turę rywala ten z phase 'end' (po nim etap tury rywala).
   const at=isRivalLine(l)?l.frames.findIndex(f=>f.phase==='end'):l.frames.length-2
   const {phase,...last}=l.frames[at]
   out.frames=[...l.frames.slice(0,at),{...last,moves:[],...(last.notes?{notes:[]}:{}),...(last.quizzes?{quizzes:[]}:{})}]
 }
 return out
}
function cleanText(s,max){return typeof s==='string'?s.replace(/\s+/g,' ').trim().slice(0,max):''}
// Notatki gracza: [[numer kroku, tekst]], rosnąco, bez pustych.
export function cleanRemarks(list,limit=Infinity){
 if(!Array.isArray(list))return []
 const out=[]
 for(const r of list.slice(0,600)){
   const at=r?.[0],text=cleanText(r?.[1],600)
   if(Number.isInteger(at)&&at>=0&&at<limit&&text)out.push([at,text])
 }
 return out.sort((a,b)=>a[0]-b[0])
}
// Lista własnych combo talii w jednym pliku (wersja formatu 2). Dla każdej linii: nazwa, ręka, wybory,
// etykiety pokazywanych kroków i pole końcowe do kontroli, użyte karty i notatki gracza. Resztę odtwarza silnik.
// Linia do końca tury ma dodatkowo end (indeks kroku „Zakończ turę” w picks) i endMove (ile pokazywanych kroków
// poprzedza End Phase); jej pole kontrolne to pole po End Phase. Linie bez End Phase mają zapis jak dotąd.
// Linia FTK ma win: true (pole kontrolne = pole w chwili zwycięstwa), linia z obrażeniami damage.
export function listFile(deck,title,lines){
 const known=new Set([...deck.main,...deck.extra])
 const flat=x=>[...new Set(x.filter(id=>known.has(id)))]
 return {app:'TCG Explorer',kind:'lines',version:2,deck:{title:cleanText(title,120),main:deck.main,extra:deck.extra},
   lines:lines.filter(l=>l.picks).map(l=>{
     const end=l.frames.at(-1),name=cleanText(l.title,120)
     return {key:l.key,...(name?{name}:{}),origin:l.source?.kind||'solver',opening:l.opening,picks:l.picks,...(Array.isArray(l.draws)&&l.draws.length?{draws:l.draws.slice()}:{}),...composedField(l),
       ...(isEndLine(l)?{end:l.end,endMove:l.frames.slice(0,-2).reduce((n,f)=>n+f.moves.length,0)}:{}),...burnFields(l),moves:l.frames.flatMap(f=>f.moves),
       cards:flat(l.frames.flatMap(f=>[...f.monsters,...f.spells,...f.hand,...f.grave,...f.banished]).filter(Boolean)),
       field:{monsters:end.monsters.filter(Boolean).sort((a,b)=>a-b),spells:end.spells.filter(Boolean).sort((a,b)=>a-b)},
       ...(cleanRemarks(l.remarks).length?{remarks:cleanRemarks(l.remarks)}:{})}
   })}
}
// Linia złożona z szukaczem (hand-lines.js: composeSeeker): composed {seeker, target}. Opis pochodzenia, nie decyzja, więc zły
// zapis (szukacz spoza ręki, dziwne id) jest pomijany i nie odrzuca linii.
export function composedField(l){
 const {seeker,target}=l?.composed??{},id=x=>Number.isSafeInteger(x)&&x>0
 return id(seeker)&&id(target)&&seeker!==target&&Array.isArray(l.opening)&&l.opening.includes(seeker)?{composed:{seeker,target}}:{}
}
// Pola wariantu FTK w plikach linii: win (zwycięstwo w turze 1) i damage (obrażenia rywala); import sprawdza je odtworzeniem.
function burnFields(l){return {...(isWinLine(l)?{win:true}:{}),...(Number.isInteger(l?.damage)&&l.damage>0?{damage:l.damage}:{})}}
export function isManual(l){return !!l?.tags?.includes('manual')}
// Plik linii do eksportu i importu: ręka, wybory i etykiety etapów do kontroli. Resztę odtwarza silnik.
export function lineFile(deck,l){
 // Linia do końca tury zachowuje pole end; etapy z pliku obejmują wtedy etap End Phase i pole po niej.
 return {app:'TCG Explorer',kind:'line',version:1,key:l.key,origin:lineOrigin(l)||'znaleziona przez solver',opening:l.opening,picks:l.picks,...(Array.isArray(l.draws)&&l.draws.length?{draws:l.draws.slice()}:{}),...composedField(l),
   ...(isEndLine(l)?{end:l.end}:{}),...burnFields(l),
   ...(l.title?{name:l.title}:{}),...(l.remarks?{remarks:cleanRemarks(l.remarks)}:{}),
   frames:l.frames.map(f=>({moves:f.moves})),deck:{main:deck.main,extra:deck.extra}}
}
// Własne combo talii (ręczne, import, warianty, drogi do celu) w zwartej postaci dla zadania „Ranking linii” w kolejce.
export function manualBrief(lines,limit=12){
 // Linia do końca tury idzie w całości (z `end`): ranking ocenia pole po End Phase.
 return lines.filter(l=>isOwn(l)&&(isManual(l)||l.tags?.includes('variant'))).slice(0,limit).map(l=>({key:l.key,opening:l.opening,picks:l.picks,source:l.source,...(Array.isArray(l.draws)&&l.draws.length?{draws:l.draws.slice()}:{}),...(isEndLine(l)?{end:l.end}:{})}))
}
// Liczba kopii każdej karty Main Decku wolnych po odjęciu wybranej ręki.
export function handLeft(main,hand){
 const left=new Map()
 for(const id of main)left.set(id,(left.get(id)||0)+1)
 for(const id of hand)left.set(id,(left.get(id)||0)-1)
 return left
}
// Cofnięcie o jedną decyzję gracza: znika ona i wszystkie wybory wymuszone po niej.
export function undoPicks(state){
 let i=state.trail.length-1
 while(i>=0&&state.trail[i].forced)i--
 return state.picks.slice(0,Math.max(0,i))
}
