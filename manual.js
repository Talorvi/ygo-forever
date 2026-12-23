import {OcgMessageType as M} from 'ocgcore-wasm'
import {run} from './engine.js'
import {choices,equal,replay,optionAt,optionAtEnd,END_STEP,canEnd as canTurn,placeAbout,burnTracker,cardSetCut,cardSetStep,choicesCut,CARD_SET_MAX} from './decisions.js'
import {pickSpec} from './card-pick.js'
import {pickOk,declareNamed,declareSeen} from './declare.js'
import {lesson,lookup} from './studio-engine.js'
import {stepTracker} from './step-notes.js'
import {sideCard,sideOwners,sidePrompt,sideFields,sideSuffix} from './card-side.js'
import {motionRecorder,boardStats,boardFlags} from './board-motion.js'
import {score,deepen} from './discovery.js'
import {value as boardValue} from './evaluate.js'
import {boardEffects} from './board-effects.js'
import {card,name,tcgIssue,tcgProblems,format} from './cards.js'
import {fieldKeys} from './studio-analysis.js'
import {undoPicks,cleanRemarks,composedField} from './manual-data.js'
import {parseComboText,cardMatcher,comboSteps,stepChoice,stepMatches} from './combo-text.js'
import {COMBO_TRIM} from './combo-store.js'

// Tryb „Własne combo”. Linię prowadzi gracz: stan to ręka startowa i lista
// wyborów (indeksy opcji z choices(), jak `picks` w zapisie linii). Każdy stan
// powstaje przez odtworzenie całego prefiksu w silniku od początku, na tym
// samym układzie talii i ziarnie co linie solvera. Nic tutaj nie zna kart.
export const MANUAL_HAND=5,MANUAL_STEPS=512
const TITLES={[M.SELECT_IDLECMD]:'Main Phase 1 • swobodna decyzja',[M.SELECT_CHAIN]:'Łańcuch • dołącz efekt albo spasuj',
 [M.SELECT_EFFECTYN]:'Pytanie o efekt',[M.SELECT_YESNO]:'Pytanie silnika',[M.SELECT_CARD]:'Wybór kart',[M.SELECT_UNSELECT_CARD]:'Wybór kart po jednej',
 [M.SELECT_TRIBUTE]:'Poświęcenie',[M.SELECT_SUM]:'Wybór kart o wymaganej sumie',[M.ANNOUNCE_NUMBER]:'Deklaracja liczby',[M.SELECT_OPTION]:'Wybór opcji efektu',[M.ANNOUNCE_CARD]:'Deklaracja nazwy',[M.ANNOUNCE_RACE]:'Deklaracja typu',[M.ANNOUNCE_ATTRIB]:'Deklaracja atrybutu',[M.SELECT_PLACE]:'Wybór strefy'}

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
 if(!Array.isArray(picks)||picks.length>MANUAL_STEPS||picks.some(p=>!pickOk(p)))throw Error('Nieprawidłowy zapis decyzji.')
}
// Karty, których dotyczy opcja: [ID, strefa, numer w strefie]. Pusta lista, gdy opcja nie wskazuje karty.
function optionCards(m,r){
 const at=c=>c&&c.controller===0?[c.code,c.location,c.sequence]:null
 let list=[]
 if(m.type===M.SELECT_IDLECMD)list=[({5:m.activates,0:m.summons,1:m.special_summons,4:m.spell_sets})[r.action]?.[r.index]]
 else if(m.type===M.SELECT_CHAIN)list=[m.selects[r.index]]
 else if(m.type===M.SELECT_EFFECTYN)list=[m]
 else if(m.type===M.SELECT_CARD||m.type===M.SELECT_TRIBUTE||m.type===M.SELECT_SUM)list=r.indicies.map(i=>m.selects[i])
 else if(m.type===M.SELECT_UNSELECT_CARD)list=[m.select_cards[r.index]]
 return list.map(at).filter(Boolean)
}
// Etykieta opcji z dopiskiem strony karty rywala oraz pola mine i sides (card-side.js); karta rywala w ręce, talii,
// Extra Decku albo zakryta nie dostaje nazwy w dopisku (sama strona i miejsce).
function optionSides(m,c,owners){
 const base=placeAbout(m,c)?.join(' · ')??c.label
 if(!sidePrompt(M[m.type])||m.player)return {label:base}
 const list=pickedCards(m,c.response),sides=list.map(x=>sideCard(x,0,owners(x)))
 return {label:base+sideSuffix(sides,list.map(x=>hiddenFoe(x)?'zakryta karta':name(x.code))),...sideFields(sides)}
}
// Karta rywala, której gracz nie widzi: ręka, talia, Extra Deck albo zakryta (jak w optionSides).
const hiddenFoe=x=>x.controller!==0&&!!(x.location&65||x.location&2&&!(x.position&5)||x.location&44&&x.position&10)
function pickedCards(m,r){
 if(m.type===M.SELECT_CHAIN)return [m.selects[r.index]].filter(Boolean)
 if(m.type===M.SELECT_CARD||m.type===M.SELECT_TRIBUTE||m.type===M.SELECT_SUM)return (r.indicies||[]).map(i=>m.selects[i]).filter(Boolean)
 if(m.type===M.SELECT_UNSELECT_CARD)return [m.select_cards[r.index]].filter(Boolean)
 return []
}
// Wybór domykający End Phase bez decyzji gracza: pas, odmowa efektu, pierwsza opcja wyboru obowiązkowego.
function closing(m,options){
 if(m.type===M.SELECT_CHAIN&&!m.forced)return options.find(c=>c.response.index===null)
 if(m.type===M.SELECT_EFFECTYN||m.type===M.SELECT_YESNO)return options.find(c=>c.response.yes===false)??options[0]
 return options[0]
}
const endOf=(picks,end)=>{
 if(end==null)return null
 if(!Number.isInteger(end)||end<0||end>=picks.length)throw Error('Nieprawidłowy zapis decyzji.')
 return end
}
// Odtwarza `picks`, potem sam przechodzi przez wybory wymuszone (jedna opcja poza swobodną decyzją)
// i zatrzymuje się na pierwszej decyzji gracza. Zwraca planszę, opcje z notatkami step-notes i przebieg.
// end: indeks decyzji „Zakończ turę (End Phase)” w picks (krok END_STEP); po nim gracz klika decyzje End Phase,
// a koniec tury (prompt.over) to pole po End Phase. prompt.toEnd: wybór, którym ten krok zapisuje się w picks.
export function manualState(deck,hand,picks=[],end=null){
 const opening=manualHand(deck,hand)
 checkPicks(picks)
 end=endOf(picks,end)
 // Właściciel karty z bieżącego zapytania silnika (strona kart w notatkach i opcjach).
 let ask=null
 const track=stepTracker(0,c=>ask?.(c)),motion=motionRecorder(M),done=[],trail=[],ids=new Set(),burn=burnTracker()
 let frame=null,prompt=null,issue=null,stages=0,stats=null
 run(deck,opening,(m,snapshot,extra,layout,query)=>{
   ask=sideOwners(query)
   // LP rywala spadły do 0: linia kończy się zwycięstwem (FTK), pole = odczyt z komunikatem WIN.
   if(burn.won){
     if(!prompt){frame={...layout(),...burn.won};stats=boardStats([{m:query(0,4,boardFlags()),s:query(0,8,boardFlags())}],card)[0]
       prompt={type:null,idle:false,over:true,win:true,title:'Zwycięstwo w turze 1 • LP rywala 0',min:null,max:null,toEnd:null,options:[]}}
     return
   }
   if(!m){
     // Koniec tury po End Phase: pole, z którym zaczyna się tura rywala.
     frame={...layout(),...snapshot()}
     stats=boardStats([{m:query(0,4,boardFlags()),s:query(0,8,boardFlags())}],card)[0]
     prompt={type:null,idle:false,over:true,title:'Koniec tury • pole po End Phase',min:null,max:null,toEnd:null,options:[]}
     return
   }
   const options=choices(m,deck),idle=m.type===M.SELECT_IDLECMD
   const n=done.length,late=end!=null&&n>end
   let index=picks[n]
   const declare=m.type===M.ANNOUNCE_CARD&&!m.player
   if(index===undefined&&!idle&&!declare&&options.length===1&&n<MANUAL_STEPS)index=0
   if(index!==undefined){
     const turn=end===n,step=optionAtEnd(m,options,index,turn)
     if(!step)throw Error(turn?'Decyzja '+(n+1)+': w tym miejscu nie można zakończyć tury.':index<0?'Decyzja '+(n+1)+(m.type===M.SELECT_CARD?': tego zestawu kart nie można tu wybrać.':': tej nazwy karty nie można tu zadeklarować.'):'Decyzja '+(n+1)+' nie ma opcji nr '+(index+1)+'.')
     // forced: jedyna możliwość; stage: numer swobodnej decyzji, od której liczy się etap linii.
     // end: krok przejścia do End Phase; late: decyzja w End Phase.
     trail.push({label:step.label,note:turn?null:track.decide(m,step),forced:!idle&&!declare&&options.length===1,idle,stage:stages,...(m.player?{rival:true}:{}),...(turn?{end:true}:{}),...(late?{late:true}:{})})
     if(idle)stages++
     // Zdarzenia planszy do animacji: skutki ostatniej niewymuszonej decyzji i wyborów wymuszonych po niej,
     // żeby ten sam stan z pełnego zapisu dawał te same zdarzenia.
     if(idle||declare||options.length!==1)motion.reset()
     motion.mark(n)
     done.push(index)
     return step.response
   }
   frame={...layout(),...snapshot()}
   // Bieżące statystyki kart na polu (ATK, poziom, znaczniki) idą osobno, żeby zapis etapu linii został bez zmian.
   stats=boardStats([{m:query(0,4,boardFlags()),s:query(0,8,boardFlags())}],card)[0]
   if(!options.length&&!idle)issue='Silnik pyta o decyzję, której aplikacja nie obsługuje ('+(M[m.type]??m.type)+'). Cofnij ostatni wybór.'
   else if(n>=MANUAL_STEPS)issue='Limit '+MANUAL_STEPS+' decyzji w jednej linii.'
   const multi=issue||m.player?null:pickSpec(M[m.type],m,0,hiddenFoe,ask,choicesCut(m,options))
   prompt={type:m.type,idle,title:(late?'End Phase • ':'')+(TITLES[m.type]||'Decyzja silnika'),
     min:m.min??null,max:m.max??null,
     toEnd:end==null&&!issue&&stages>0&&canTurn(m)?options.length:null,
     // Deklaracja nazwy: filtr silnika dla wyszukiwarki i jawne karty drugiej strony jako skróty.
     ...(declare&&!issue?{declare:{opcodes:m.opcodes.map(String),seen:declareSeen(m,seenCounts(snapshot(1)))}}:{}),
     // Lista zestawów kart obcięta do SUM_OPTIONS: karty do wyboru po kolei (zapis: cardSetPick z decisions.js).
     ...(!issue&&cardSetCut(m)?{cardSet:{min:m.min,max:m.max,cards:m.selects.map(c=>[c.code,c.location,c.sequence,c.controller])}}:{}),
     // Wybór kilku kart przez zaznaczanie (card-pick.js): karty ze stroną i miejscem, a każda opcja z indeksami swoich kart (set).
     ...(multi?{multi}:{}),
     options:issue?[]:options.map((c,index)=>({index,...optionSides(m,c,ask),note:track.preview(m,c),cards:optionCards(m,c.response),...(multi?{set:c.response.indicies}:{})}))}
 },{onMessages:(ms,snapshot)=>{track.feed(ms);motion.feed(ms);burn.feed(ms,snapshot)},...(end!=null?{stopOnTurn:1}:{})})
 if(!frame&&burn.won)frame={...burn.won,m:[],s:[],x:[],d:0},prompt={type:null,idle:false,over:true,win:true,title:'Zwycięstwo w turze 1 • LP rywala 0',min:null,max:null,toEnd:null,options:[]}
 if(!frame)throw Error('Silnik zakończył rozgrywkę przed kolejną decyzją.')
 for(const key of ['monsters','spells','hand','grave','banished','x'])for(const id of frame[key])ids.add(id)
 for(const t of trail)for(const id of [t.note?.c,...(t.note?.ids||[]),t.note?.e?.[0],t.note?.q?.[0]])if(id)ids.add(id)
 for(const o of prompt.options)for(const id of [o.note?.c,...(o.note?.ids||[]),o.note?.e?.[0],o.note?.q?.[0]])if(id)ids.add(id)
 const known=new Set([...deck.main,...deck.extra])
 return {opening,picks:done,trail,frame,stats,prompt,issue,stages,events:done.length?motion.take():[],
   // Zakończyć można w swobodnej decyzji Main Phase 1, po co najmniej jednej akcji, albo po przejściu do End Phase
   // (w jej trakcie reszta decyzji dogrywa się odmową, a linia kończy się z turą).
   canEnd:end!=null||!!prompt.win||prompt.idle&&stages>0,end,over:!!prompt.over,
   // Obrażenia rywala w linii (wariant FTK): tylko gdy padły, żeby stan zwykłych linii się nie zmieniał.
   ...(burn.dealt?{damage:burn.dealt,lp:burn.lp}:{}),...(prompt.win?{win:true}:{}),
   value:boardValue(frame),interactions:boardEffects(frame,card).interactions.length,
   cards:lookup([...ids].filter(id=>!known.has(id)))}
}
// Jawne karty drugiej strony: odkryte na polu, cmentarz i wygnane (bez zakrytych).
function seenCounts(b){
 const hidden=b.facedown.slice(),counts=new Map()
 for(const id of [...b.monsters,...b.spells,...b.grave,...b.banished]){
   const i=hidden.indexOf(id)
   if(i>=0){hidden.splice(i,1);continue}
   counts.set(id,(counts.get(id)||0)+1)
 }
 return counts
}
export {undoPicks as manualUndo}
// Kroki i pole z zapisu wyborów. Linia musi kończyć się w swobodnej decyzji, a linia do końca tury (end: indeks kroku
// „Zakończ turę” w picks) razem z turą: pole to stan po End Phase. finish: brakujące decyzje End Phase dogrywa odmowa.
export function manualSteps(deck,opening,picks,end=null,finish=false,onMain){
 checkPicks(picks)
 end=endOf(picks,end)
 const steps=[],burn=burnTracker()
 let board,main=false
 run(deck,opening,(m,snapshot)=>{
   if(m?.type===M.SELECT_IDLECMD&&!main){main=true;onMain?.(steps.length)}
   // Zwycięstwo (LP rywala 0) kończy linię; dalsze wybory w zapisie byłyby po końcu pojedynku.
   if(burn.won){
     if(steps.length<picks.length)throw Error('Linia wygrywa przed decyzją '+(steps.length+1)+'.')
     board=burn.won
     return
   }
   if(!m){
     if(end!=null&&steps.length>=picks.length)board=snapshot()
     return
   }
   if(steps.length>=picks.length){
     if(end==null){
       if(m.type!==M.SELECT_IDLECMD)throw Error('Linia nie kończy się w swobodnej decyzji Main Phase 1.')
       board=snapshot()
       return
     }
     const step=finish&&steps.length<MANUAL_STEPS?closing(m,choices(m,deck)):null
     if(!step)throw Error('Linia do końca tury nie dochodzi do końca End Phase.')
     steps.push(step)
     return step.response
   }
   const step=optionAtEnd(m,choices(m,deck),picks[steps.length],end===steps.length)
   if(!step)throw Error('Decyzja '+(steps.length+1)+' nie jest legalna w silniku.')
   steps.push(step)
   return step.response
 },{...(end!=null?{stopOnTurn:1}:{}),onMessages:(ms,snapshot)=>burn.feed(ms,snapshot)})
 const win=!!burn.won&&steps.length===picks.length&&end==null
 if(win)board=burn.won
 if(!board)throw Error('Silnik zakończył rozgrywkę przed końcem linii.')
 return {steps,board,...(end!=null?{end}:{}),...(burn.dealt?{damage:burn.dealt}:{}),...(win?{win:true}:{})}
}
const hash=picks=>{
 let h=2166136261
 for(const p of picks)h=Math.imul(h^(p+1),16777619)>>>0
 return h.toString(36)
}
// Zapis w formacie linii solvera (lesson) po kontrolnym odtworzeniu od początku.
// source: {kind:'manual'|'import'|'variant', ...}. Klucz zależy tylko od ręki i wyborów.
// extra: title (nazwa gracza), remarks [[numer pokazanego kroku, tekst]] albo marks [[numer decyzji, tekst]].
const shown=s=>!/^(Pas$|Przeciwnik pasuje|Strefa |Pozycja )/.test(s.label)
function record(deck,opening,raw,tag,source,extra){
 // Strona wysyła extra:null, gdy linia nie ma nazwy ani notatek (prowadzona ręcznie bez importu tekstu).
 extra??={}
 if(!replay(deck,opening,raw))throw Error('Kontrolne odtworzenie dało inne pole.')
 const at=[]
 let total=0
 const route=lesson(deck,opening,{...raw,score:score(raw.board)},{},(m,step)=>{at.push(total);if(shown(step))total++})
 // Krok przejścia do End Phase nie ma własnego wiersza: notatka przy nim przechodzi do pierwszego kroku End Phase.
 if(raw.end!=null)at.splice(raw.end,0,at[raw.end]??total)
 // Notatka przy decyzji bez własnego wiersza (pas, strefa) przechodzi do najbliższego pokazanego kroku.
 const said=new Map()
 const notes=[...cleanRemarks(extra.remarks,total),...cleanRemarks(extra.marks,at.length).map(([i,t])=>[Math.min(at[i],total-1),t])].sort((a,b)=>a[0]-b[0])
 for(const [i,t] of notes)said.set(i,said.has(i)?(said.get(i)+' / '+t).slice(0,600):t)
 let first=0
 for(const f of route.frames){
   const row=f.moves.map((_,j)=>said.get(first+j)??null)
   if(row.some(Boolean))f.remarks=row
   first+=f.moves.length
 }
 const title=typeof extra.title==='string'?extra.title.replace(/\s+/g,' ').trim().slice(0,120):''
 Object.assign(route,title?{title}:null,said.size?{remarks:[...said]}:null)
 const ids=new Set(route.frames.flatMap(f=>[...f.monsters,...f.spells,...f.hand,...f.grave,...f.banished]))
 const known=new Set([...deck.main,...deck.extra])
 return {line:{...route,key:opening.join('-')+'_'+tag+route.picks.length+'-'+hash(route.picks),tags:[source.kind==='variant'?'variant':'manual'],source},
   cards:lookup([...ids].filter(id=>!known.has(id)))}
}
// Etykieta bez kolejności kart: „Wybierz · A + B” i „Wybierz · B + A” to ten sam wybór (kolejność zależy od układu talii).
export const loose=label=>{const x=/^(.*? · )(.+)$/.exec(label||'');return x?x[1]+x[2].split(' + ').sort().join(' + '):label}
// Te same kroki z krótszej ręki. Karta zdjęta z ręki wraca do talii, więc numery opcji się przesuwają i znikają pytania
// o łańcuch z jej efektem: każdy krok zapisu jest szukany po etykiecie, a przy kilku opcjach o tej samej etykiecie (kopie
// karty) po numerze wśród nich (raw.nth; first: zawsze pierwsza). Pas, strefa albo pozycja, o które silnik już nie pyta,
// są pomijane, a nowe takie pytanie dostaje pierwszą ukrytą opcję. Zestaw kart spoza obciętej listy opcji jest składany
// z nazw w etykiecie, deklaracja nazwy idzie po nazwie.
// null, gdy któregoś pokazywanego kroku nie da się zagrać albo linia nie kończy się tak samo.
function namedSet(m,label){
 if(m.type!==M.SELECT_CARD||m.player||!/^Wybierz · /.test(label||''))return null
 const taken=new Set()
 for(const n of label.slice(10).split(' + ')){
   const i=m.selects.findIndex((c,i)=>i<CARD_SET_MAX&&!taken.has(i)&&name(c.code)===n)
   if(i<0)return null
   taken.add(i)
 }
 return cardSetStep(m,[...taken])
}
function retrace(deck,opening,raw,first=false){
 const want=raw.steps,steps=[],nth=[],burn=burnTracker()
 let board,j=0,end=null,won=false
 run(deck,opening,(m,snapshot)=>{
   if(burn.won){if(j===want.length){board=burn.won;won=true}return}
   if(!m){if(raw.end!=null&&j===want.length)board=snapshot();return}
   if(steps.length>=MANUAL_STEPS)return
   const options=choices(m,deck)
   for(;;){
     if(j===want.length){if(raw.end==null&&m.type===M.SELECT_IDLECMD)board=snapshot();return}
     const w=want[j]
     let step=null,k=0
     if(raw.end===j){if(canTurn(m)){step=END_STEP;end=steps.length}}
     else{
       let same=options.filter(c=>c.label===w.label)
       if(!same.length)same=options.filter(c=>loose(c.label)===loose(w.label))
       k=first?0:Math.min(raw.nth?.[j]??0,same.length-1)
       step=same[k]??namedSet(m,w.label)??(m.type===M.ANNOUNCE_CARD&&!m.player&&/^Zadeklaruj · /.test(w.label??'')?declareNamed(m,w.label.slice(13)):null)
       if(!same.length)k=0
     }
     if(step)j++
     else if(raw.end!==j&&!shown(w)){j++;continue}
     else{step=options.find(c=>!shown(c));k=0}
     if(!step)return
     steps.push(step);nth.push(k)
     return step.response
   }
 },{...(raw.end!=null?{stopOnTurn:1}:{}),onMessages:(ms,snapshot)=>burn.feed(ms,snapshot)})
 if(!board&&burn.won&&j===want.length){board=burn.won;won=true}
 if(!board||j!==want.length||won!==!!raw.win||(burn.dealt||0)!==(raw.damage||0))return null
 return {steps,nth,board,...(end!=null?{end}:{}),...(burn.dealt?{damage:burn.dealt}:{}),...(won?{win:true}:{})}
}
// Numer wybranej opcji wśród opcji o tej samej etykiecie, dla każdego kroku zapisu (0, gdy etykieta jest jedna).
function sameLabelOrder(deck,opening,raw){
 const nth=[]
 run(deck,opening,m=>{
   const step=raw.steps[nth.length]
   if(!m||!step)return
   nth.push(raw.end===nth.length?0:Math.max(0,choices(m,deck,step).filter(c=>c.label===step.label).findIndex(c=>equal(c,step))))
   return step.response
 },raw.end!=null?{stopOnTurn:1}:undefined)
 return nth
}
const sortedIds=ids=>ids.slice().sort((a,b)=>a-b)
// Najkrótsza ręka, z którą linia odtwarza się identycznie: te same pokazywane kroki w tej samej kolejności, to samo pole,
// cmentarz, wygnane i zakryte karty, a w ręce zostaje to samo bez zdjętej karty (albo to samo, gdy linia sama dobiera
// tę kartę z talii). Kandydaci: karty otwarcia, które leżą
// w ręce do końca linii. Zdejmowane po jednej, każda próba to pełne odtworzenie w silniku; nieudane wracają do kolejki,
// dopóki coś ubywa. Zwraca {opening, raw, cut: zdjęte karty, stuck: karty z ręki końcowej, bez których linia się nie odtwarza}.
export function trimHand(deck,opening,raw){
 const left=raw.board.hand.slice(),same=(a,b)=>equal(sortedIds(a),sortedIds(b))
 let pending=opening.filter(id=>{const i=left.indexOf(id);if(i<0)return false;left.splice(i,1);return true})
 let cur={opening,raw:pending.length&&opening.length>1?{...raw,nth:sameLabelOrder(deck,opening,raw)}:raw}
 const cut=[],fits=(n,b,hand)=>!!n&&['monsters','spells','grave','banished','facedown'].every(k=>same(n[k],b[k]))&&(same(n.hand,hand)||same(n.hand,b.hand))&&equal(n.zones??null,b.zones??null)
 for(let progress=true;progress&&pending.length&&cur.opening.length>1;){
   progress=false
   const failed=[]
   for(const id of pending){
     if(cur.opening.length<2){failed.push(id);continue}
     const at=cur.opening.indexOf(id),rest=cur.opening.slice(0,at).concat(cur.opening.slice(at+1))
     const b=cur.raw.board,hand=b.hand.slice()
     hand.splice(hand.indexOf(id),1)
     let next=null
     for(const first of [false,true]){
       try{next=retrace(deck,rest,cur.raw,first)}catch{next=null}
       if(fits(next?.board,b,hand))break
       next=null
     }
     if(next){cur={opening:rest,raw:next};cut.push(id);progress=true}
     else failed.push(id)
   }
   pending=failed
 }
 // Ręka jednej karty nie ma czego zdejmować: karta, która w niej zostaje, nie jest nieudaną próbą.
 const {nth,...out}=cur.raw
 return {opening:cur.opening,raw:out,cut,stuck:cur.opening.length>1?pending:[]}
}
// Pochodzenie linii po próbie skrócenia ręki: hand = ręka z pliku (gdy została skrócona), stuck = ile kart z ręki końcowej
// zostało w otwarciu, bo bez nich linia się nie odtwarza (linia z pełną ręką i oznaczeniem). trim: numer metody (COMBO_TRIM).
function trimmed(deck,opening,raw){
 let t
 try{t=trimHand(deck,opening,raw)}catch{t={opening,raw,cut:[],stuck:opening.filter(id=>raw.board.hand.includes(id))}}
 return {opening:t.opening,raw:t.raw,meta:{trim:COMBO_TRIM,...(t.cut.length?{hand:opening.slice()}:{}),...(t.stuck.length?{stuck:t.stuck.length}:{})}}
}
// Ta sama linia z innej ręki (dłuższej albo krótszej: te same pokazywane kroki), zapisana jak import; null, gdy się nie da.
// line: {opening, picks, end?}; pole końcowe może się różnić (sprawdza je wołający).
export function manualCarry(deck,line,hand,source={kind:'import'},extra){
 const from=manualHand(deck,line.opening),opening=manualHand(deck,hand)
 const raw=manualSteps(deck,from,line.picks,Number.isInteger(line.end)?line.end:null)
 const next=retrace(deck,opening,{...raw,nth:sameLabelOrder(deck,from,raw)})
 if(!next)return null
 const {nth,...out}=next
 return record(deck,opening,out,'m',source,extra)
}
// Linia biblioteki z ręką skróconą do użytych kart („Skróć rękę” we „Własnym combo”): rodzaj, nazwa i notatki zostają.
export function manualTrim(deck,line,mode){
 ownDeck(deck,mode)
 const opening=manualHand(deck,line.opening),end=Number.isInteger(line.end)?line.end:null
 const t=trimmed(deck,opening,manualSteps(deck,opening,line.picks,end))
 const {hand,stuck,trim,...source}=line.source||{kind:'manual'}
 return {...record(deck,t.opening,t.raw,'m',{...source,...t.meta},{title:line.title,remarks:line.remarks}),cut:opening.length-t.opening.length,stuck:t.meta.stuck||0}
}
// Własne combo zapisujemy i importujemy tylko dla talii zgodnej z TCG (pula, limity kopii, lista zakazanych, rozmiar).
export function tcgDeck(deck){
 const problems=tcgProblems(deck)
 if(problems.length)throw Object.assign(Error('Talia nie przechodzi kontroli TCG (lista '+format+'), więc własnego combo nie można zapisać ani zaimportować: '+problems.slice(0,3).join('; ')+(problems.length>3?' i '+(problems.length-3)+' innych':'')+'.'),{code:'tcg'})
}
// mode.lenient: talia z edytora z formatem albo oznaczona jako nielegalna (deck-editor.js: edEngine). Edytor sprawdził ją według
// jej formatu (deck-format.js: dfCheck), a problemy zostały oznaczeniem talii, więc własne combo gra ją jak solver i trening.
// Pozostałe talie (plik YDK, talie wbudowane) przechodzą kontrolę TCG.
export function ownDeck(deck,mode){
 if(!mode?.lenient)tcgDeck(deck)
}
// end: indeks kroku „Zakończ turę” w picks; linia przerwana w trakcie End Phase jest dogrywana odmową do końca tury.
// mode.trim: ręka skracana do użytych kart (import z tekstu); linia prowadzona ręcznie zostaje z ręką gracza.
export function manualLine(deck,hand,picks,source={kind:'manual'},extra,end=null,mode){
 ownDeck(deck,mode)
 const opening=manualHand(deck,hand)
 if(!picks.length)throw Error('Linia nie ma żadnej decyzji.')
 const raw=manualSteps(deck,opening,picks,end,true)
 if(!mode?.trim)return record(deck,opening,raw,'m',source,extra)
 const t=trimmed(deck,opening,raw)
 // Notatki importu z tekstu są przypięte do numerów decyzji, a te po skróceniu ręki mogą się przesunąć.
 return record(deck,t.opening,t.raw,'m',{...source,...t.meta},t.meta.hand&&extra?.marks?{...extra,marks:remark(raw,t.raw,extra.marks)}:extra)
}
// Notatki [[numer decyzji, tekst]] przeniesione na zapis po skróceniu ręki: decyzja → numer pokazywanego kroku → decyzja.
function remark(from,to,marks){
 const index=raw=>{const at=[];raw.steps.forEach((s,i)=>{if(shown(s)&&i!==raw.end)at.push(i)});return at}
 const a=index(from),b=index(to)
 return cleanRemarks(marks,from.steps.length).map(([i,t])=>{const k=a.findIndex(x=>x>=i);return [b[k<0?b.length-1:k]??0,t]})
}
// Oznaczenie linii złożonej z pliku (composed): tylko gdy szukacz jest w ręce linii, a wyszukiwana karta w tej talii.
const composedFrom=(deck,line,data)=>deck.main.includes(data.composed?.target)?composedField({opening:line.opening,composed:data.composed}):{}
// Import pliku linii (lineFile z manual-data.js albo pełny zapis linii): wszystko sprawdza silnik na bieżącej talii.
export function manualImport(deck,text,mode){
 ownDeck(deck,mode)
 let data
 try{data=typeof text==='string'?JSON.parse(text):text}catch{throw Error('To nie jest plik JSON linii z Duel Atelier.')}
 if(Array.isArray(data?.lines))data=data.lines[0]
 if(!data||!Array.isArray(data.opening)||!Array.isArray(data.picks))throw Error('Plik nie zawiera ręki startowej (opening) i decyzji (picks).')
 if(!data.opening.every(Number.isInteger))throw Error('Nieprawidłowa ręka startowa.')
 const opening=manualHand(deck,data.opening)
 if(!data.picks.length)throw Error('Linia nie ma żadnej decyzji.')
 if(data.end!=null&&!Number.isInteger(data.end))throw Error('Nieprawidłowy zapis kroku End Phase (end).')
 const raw=manualSteps(deck,opening,data.picks,data.end??null)
 burnCheck(raw,data)
 // Etykiety z pliku (albo etapy pełnego zapisu) muszą zgadzać się z tym, co pokazuje silnik dla tej talii.
 if(Array.isArray(data.labels)){
   const i=raw.steps.findIndex((s,i)=>s.label!==data.labels[i])
   if(i>=0||data.labels.length!==raw.steps.length)throw Error('Decyzja '+((i<0?raw.steps.length:i)+1)+' znaczy w tej talii coś innego niż w pliku ('+(raw.steps[i]?.label??'koniec')+' zamiast '+(data.labels[i]??'koniec')+').')
 }
 const out=record(deck,opening,raw,'m',{kind:'import',...(typeof data.key==='string'?{from:data.key.slice(0,120)}:{})},{title:data.name??data.title,remarks:data.remarks})
 Object.assign(out.line,composedFrom(deck,out.line,data))
 if(Array.isArray(data.frames)&&!data.labels){
   const same=data.frames.length===out.line.frames.length&&out.line.frames.every((f,i)=>equal(f.moves,data.frames[i].moves))
   if(!same)throw Error('Zapis linii różni się od odtworzenia w silniku dla tej talii.')
 }
 return out
}

// Plik z polami wariantu FTK (win, damage) musi dawać w silniku to samo zwycięstwo i tyle samo obrażeń.
function burnCheck(raw,data){
 if(data.win===true&&!raw.win)throw Object.assign(Error('Plik opisuje linię wygrywającą w turze 1, a odtworzenie w tej talii nie kończy się zwycięstwem.'),{code:'illegal'})
 if(Number.isInteger(data.damage)&&(raw.damage??0)!==data.damage)throw Object.assign(Error('Plik podaje '+data.damage+' obrażeń, a odtworzenie w tej talii zadaje '+(raw.damage??0)+'.'),{code:'illegal'})
}
// Prowadzi `steps` znaczeniowo: ten sam wybór albo wybór o tej samej etykiecie (inna kolumna, inny indeks).
// Linia wygrywająca kończy się na komunikacie WIN (pole z WIN, win: true).
function follow(deck,opening,steps){
 const out=[],burn=burnTracker()
 let board,won=false
 run(deck,opening,(m,snapshot)=>{
   if(burn.won){
     if(out.length===steps.length){board=burn.won;won=true}
     return
   }
   if(out.length===steps.length){
     if(m.type===M.SELECT_IDLECMD)board=snapshot()
     return
   }
   const want=steps[out.length],options=choices(m,deck)
   const step=options.find(c=>equal(c,want))??options.find(c=>c.label===want.label)
   if(!step)return
   out.push(step)
   return step.response
 },{onMessages:(ms,snapshot)=>burn.feed(ms,snapshot)})
 if(!board&&burn.won&&out.length===steps.length){board=burn.won;won=true}
 return board&&out.length===steps.length?{steps:out,board,...(burn.dealt?{damage:burn.dealt}:{}),...(won?{win:true}:{})}:null
}
// „Szukaj wariantów wokół tej linii”: metoda 1.3 zaczyna od decyzji linii jako najlepszej znanej
// rozgrywki. Zwraca linie z polem wyżej ocenionym (evaluate.js, czyli interakcje i wieże z
// board-effects.js) oraz krótsze drogi do tego samego pola, każdą po kontrolnym odtworzeniu.
export function variantsAround(deck,line,{budget=6,better=3,shorter=2}={},progress){
 const {opening}=line
 const seed=manualSteps(deck,opening,line.picks)
 if(!Object.keys(seed.board).every(k=>equal(seed.board[k],line.frames.at(-1)[k])))throw Error('Pole kontrolne różni się od zapisu linii.')
 // Linia z obrażeniami (wariant FTK): szukanie w tym wariancie; lepsza = zwycięstwo, potem więcej obrażeń;
 // krótsza = ten sam wynik (zwycięstwo albo tyle samo obrażeń) w mniej decyzjach.
 if(seed.win||seed.damage)return burnVariants(deck,line,seed,{budget,better,shorter},progress)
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
   if(n>=better)break
   if(l.value<=base)continue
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

function burnVariants(deck,line,seed,{budget,better,shorter},progress){
 const {opening}=line,rank=l=>(l.win?1e6:0)+(l.damage??0),base=rank(seed)
 progress?.({stage:'variants',done:0,total:budget*8})
 const found=deepen(deck,opening,{budget,burn:true,seed:seed.steps,onRun:(done,total)=>progress?.({stage:'variants',done,total})})
 const issues=new Set(found.issues),out=[],seen=new Set([JSON.stringify(line.picks)])
 const info=raw=>({damage:raw.damage??0,...(raw.win?{win:true}:{}),value:boardValue(raw.board),interactions:boardEffects(raw.board,card).interactions.length,towers:boardEffects(raw.board,card).towers.length,decisions:raw.steps.length})
 function add(raw,why){
   try{
     const {line:l,cards}=record(deck,opening,raw,'v',{kind:'variant',from:line.key,why})
     const id=JSON.stringify(l.picks)
     if(seen.has(id))return false
     seen.add(id)
     out.push({why,line:l,cards,...info(raw)})
     return true
   }catch(e){issues.add(e.message);return false}
 }
 // (a) wyższy wynik, jeden na wynik (linie wariantu są już ustawione według zwycięstwa i obrażeń)
 const results=new Set([base])
 let n=0
 for(const l of found.lines){
   if(n>=better)break
   if(rank(l)<=base)continue
   if(results.has(rank(l)))continue
   results.add(rank(l))
   if(add(l,'better'))n++
 }
 // (b) ten sam wynik krócej: linie wariantu i powroty na pozycję linii źródłowej
 const short=found.lines.filter(l=>rank(l)===base&&l.steps.length<seed.steps.length)
 for(const s of found.shortcuts){
   const raw=follow(deck,opening,[...s.steps,...seed.steps.slice(s.at)])
   if(raw&&rank(raw)===base&&raw.steps.length<seed.steps.length)short.push(raw)
 }
 short.sort((a,b)=>a.steps.length-b.steps.length)
 const lengths=new Set()
 n=0
 for(const raw of short){
   if(n>=shorter)break
   if(lengths.has(raw.steps.length))continue
   if(add(raw,'shorter')){n++;lengths.add(raw.steps.length)}
 }
 return {source:line.key,runs:found.runs,stats:found.stats,issues:[...issues],base:info(seed),found:out}
}

// Lista combo w jednym pliku (listFile, wersja 2), a także pojedynczy plik linii lub tablica linii.
// Każda linia osobno: kontrola kart, odtworzenie w silniku, wynik {ok,line,cards,how} albo {ok:false,code,reason}.
export const LIST_VERSION=2
const refuse=(code,reason)=>Object.assign(Error(reason),{code})
const sorted=ids=>ids.filter(Boolean).sort((a,b)=>a-b)
// Odtwarza linię po znaczeniu, gdy indeksy opcji się przesunęły: kolejne etykiety pokazywanych kroków muszą
// być legalne, a pasy, strefy i pozycje silnik podaje sam. `hint` to wybory z pliku, używane, dopóki pasują.
// endMove: ile pokazywanych kroków poprzedza End Phase (linia do końca tury); wtedy linia kończy się z turą.
function followMoves(deck,opening,moves,hint,endMove=null){
 const steps=[]
 let board,k=0,aligned=true,fail=null,end=null
 run(deck,opening,(m,snapshot)=>{
   if(!m){
     if(end!=null&&k===moves.length)board=snapshot()
     return
   }
   const options=choices(m,deck)
   if(endMove!=null&&end==null&&k===endMove&&m.type===M.SELECT_IDLECMD){
     if(!canTurn(m)||steps.length>=MANUAL_STEPS){fail=steps.length+1;return}
     end=steps.length;aligned=false
     steps.push(END_STEP)
     return END_STEP.response
   }
   if(endMove==null&&k===moves.length&&m.type===M.SELECT_IDLECMD){board=snapshot();return}
   const h=aligned&&hint[steps.length]!==undefined?optionAt(m,options,hint[steps.length]):null
   let step=h&&(!shown(h)||h.label===moves[k])?h:null
   if(!step){
     aligned=false
     step=options.find(c=>shown(c)&&c.label===moves[k])??(m.type===M.ANNOUNCE_CARD&&!m.player&&/^Zadeklaruj · /.test(moves[k]??'')?declareNamed(m,moves[k].slice(13)):null)??options.find(c=>!shown(c))
   }
   if(!step||steps.length>=MANUAL_STEPS){fail=steps.length+1;return}
   if(shown(step))k++
   steps.push(step)
   return step.response
 },endMove!=null?{stopOnTurn:1}:undefined)
 if(!board)throw refuse('illegal','decyzja nielegalna w kroku '+(fail??steps.length+1)+(moves[k]?' • plik oczekuje „'+moves[k]+'”':endMove!=null?' • linia nie kończy się z turą':' • linia nie kończy się w swobodnej decyzji'))
 return {steps,board,...(end!=null?{end}:{})}
}
function importEntry(deck,e,fileDeck,mode){
 if(!e||!Array.isArray(e.opening)||!Array.isArray(e.picks)||!e.opening.every(Number.isInteger))throw refuse('format','brak ręki startowej (opening) lub decyzji (picks)')
 if(!e.picks.length)throw refuse('format','linia nie ma żadnej decyzji')
 checkPicks(e.picks)
 if(e.end!=null&&!(Number.isInteger(e.end)&&e.end>=0&&e.end<e.picks.length))throw refuse('format','nieprawidłowy zapis kroku End Phase (end)')
 const have=new Set([...deck.main,...deck.extra])
 const used=[...new Set([...e.opening,...(Array.isArray(e.cards)?e.cards.filter(Number.isInteger):[])])]
 // Karta niezgodna z TCG (zakazana, spoza puli, zapowiedź) odrzuca linię z nazwą karty i powodem, zanim cokolwiek gra silnik.
 // Talia z edytora (mode.lenient) gra według swojego formatu: linia może użyć tylko kart tej talii (niżej: brak karty w talii).
 const banned=mode?.lenient?[]:used.map(id=>[id,tcgIssue(id)]).filter(x=>x[1])
 if(banned.length)throw refuse('tcg','karta niezgodna z TCG • '+banned.slice(0,4).map(([id,why])=>(card(id)?.name??'#'+id)+' ('+why+')').join(', ')+(banned.length>4?' i '+(banned.length-4)+' innych':''))
 if(e.labels||(!e.moves&&e.frames))return {...manualImport(deck,e,mode),how:'exact'}
 const missing=used.filter(id=>!have.has(id))
 if(missing.length){
   const other=e.opening.every(id=>!have.has(id))||missing.length*2>=used.length
   const names=missing.slice(0,4).map(id=>card(id)?.name??'#'+id).join(', ')+(missing.length>4?' i '+(missing.length-4)+' innych':'')
   throw refuse(other?'deck':'card',other?'inna talia • brak '+missing.length+' z '+used.length+' użytych kart ('+names+')':'brak karty w talii • '+names)
 }
 let opening
 try{opening=manualHand(deck,e.opening)}catch(err){throw refuse('card','brak karty w talii • '+err.message)}
 const moves=Array.isArray(e.moves)?e.moves:Array.isArray(e.frames)?e.frames.flatMap(f=>f?.moves||[]):null
 const differs=fileDeck&&!(equal(fileDeck.main,deck.main)&&equal(fileDeck.extra,deck.extra))
 let raw,how='exact',main=Infinity
 try{
   try{raw=manualSteps(deck,opening,e.picks,e.end??null,false,i=>{main=i})}catch(err){throw refuse('illegal',err.message.replace(/^Decyzja (\d+) nie jest legalna w silniku\.$/,'decyzja nielegalna w kroku $1'))}
   if(moves){
     // Krok przejścia do End Phase nie jest pokazywanym krokiem zapisu.
     const mine=raw.steps.filter((s,i)=>i>=main&&shown(s)&&i!==raw.end),i=mine.findIndex((s,i)=>s.label!==moves[i])
     if(i>=0||mine.length!==moves.length){
       const j=i<0?Math.min(mine.length,moves.length):i
       throw refuse('illegal','decyzja nielegalna w kroku '+(mine[j]?raw.steps.indexOf(mine[j])+1:raw.steps.length)+' • w tej talii znaczy „'+(mine[j]?.label??'koniec')+'”, w pliku „'+(moves[j]??'koniec')+'”')
     }
   }
 }catch(err){
   if(!differs||!e.field||!moves?.length||!moves.every(x=>typeof x==='string')||e.end!=null&&!Number.isInteger(e.endMove))throw err
   // Lista talii różni się od tej z pliku albo wybory są przesunięte: próba po etykietach, przyjęta tylko z tym samym polem.
   try{raw=followMoves(deck,opening,moves,e.picks,e.end!=null?e.endMove:null)}catch(again){throw refuse(again.code||'illegal',again.message+(differs?' • lista talii różni się od tej z pliku':''))}
   how='adapted'
 }
 burnCheck(raw,e)
 const f=e.field
 if(f&&!(equal(sorted(raw.board.monsters),sorted(f.monsters||[]))&&equal(sorted(raw.board.spells),sorted(f.spells||[]))))throw refuse('illegal','po odtworzeniu w tej talii powstaje inne pole końcowe niż w pliku')
 const was=['manual','import','text','variant'].includes(e.origin)?e.origin:undefined
 // mode.trim: true = ręka zawsze skracana do użytych kart (linia z magazynu combo, źródło inne niż app), 'file' = plik
 // wczytany we „Własnym combo”: bez linii, które gracz prowadził sam (origin manual) i linii solvera, wariantów i dróg do celu.
 const cut=mode?.trim===true||mode?.trim==='file'&&!['manual','solver','variant','goal'].includes(e.origin)?trimmed(deck,opening,raw):null
 const out=record(deck,cut?.opening??opening,cut?.raw??raw,'m',{kind:'import',...(typeof e.key==='string'?{from:e.key.slice(0,120)}:{}),...(was?{was}:{}),...cut?.meta},{title:e.name??e.title,remarks:e.remarks})
 Object.assign(out.line,composedFrom(deck,out.line,e))
 return {...out,how}
}
export function manualImportList(deck,text,mode){
 ownDeck(deck,mode)
 let data
 try{data=typeof text==='string'?JSON.parse(text):text}catch{throw Error('To nie jest plik JSON z Duel Atelier. Listę spisaną tekstem wklej w polu „Lista tekstowa od gracza”.')}
 if(!data||typeof data!=='object')throw Error('Plik nie zawiera linii.')
 if(Number(data.version)>LIST_VERSION)throw Error('Plik ma wersję formatu '+data.version+', a ta aplikacja czyta wersje do '+LIST_VERSION+'.')
 if(data.kind==='lines'&&(data.version!==LIST_VERSION||!Array.isArray(data.lines)))throw Error('Nieprawidłowy format listy combo.')
 const entries=Array.isArray(data)?data:Array.isArray(data.lines)?data.lines:[data]
 if(!entries.length)throw Error('Plik nie zawiera żadnej linii.')
 if(entries.length>500)throw Error('Plik ma więcej niż 500 linii.')
 const results=entries.map((e,i)=>{
   const name=typeof (e?.name??e?.title)==='string'?String(e.name??e.title).slice(0,120):''
   const label=name||(Array.isArray(e?.opening)&&e.opening.length<=5&&e.opening.every(Number.isInteger)?e.opening.map(id=>card(id)?.name??'#'+id).join(' + '):'linia '+(i+1))
   // mode.trim może być tablicą: osobna decyzja dla każdej linii pliku (synchronizacja: tylko wpisy źródeł innych niż app).
   const one=Array.isArray(mode?.trim)?{...mode,trim:mode.trim[i]===true}:mode
   try{return {ok:true,label,...importEntry(deck,e,data.deck??e?.deck,one)}}
   catch(err){return {ok:false,label,code:err.code||'illegal',reason:err.message}}
 })
 return {version:Number(data.version)||1,title:typeof data.deck?.title==='string'?data.deck.title.slice(0,120):'',results}
}

// Import wspomagany listy tekstowej. `texts` to kroki jednego combo. Silnik prowadzi linię, a przy każdej
// decyzji wybiera opcję, gdy dokładnie jedna pasuje do bieżącego kroku tekstu (albo do następnego, wtedy
// wskaźnik kroku się przesuwa). meta[i] = {how,step}: forced jedyna możliwość, text dopasowanie do tekstu,
// default pas lub zatwierdzenie bez wzmianki w tekście (tylko przy autoPass), manual wybór gracza.
// Zatrzymuje się, gdy pasuje kilka opcji albo żadna; `pick` to wybór gracza w miejscu zatrzymania.
// end: indeks kroku „Zakończ turę” w picks. Krok tekstu ze słowami „End Phase” (albo „koniec tury”) przechodzi do End Phase,
// gdy żadna opcja Main Phase do niego nie pasuje; gracz może też wybrać przejście ręcznie (pick = liczba opcji).
const END_TEXT=/\bend phase\b|\bkoniec tury\b|zako[nń]cz(?:enie|yć)? tur/i
export function textDrive(deck,hand,texts,{picks=[],meta=[],cur=0,pick,auto=true,autoPass=true,end=null}={}){
 const opening=manualHand(deck,hand)
 checkPicks(picks)
 let ended=endOf(picks,end)
 if(!Array.isArray(texts)||!texts.length||texts.length>120)throw Error('Combo z tekstu ma od 1 do 120 kroków.')
 const matcher=cardMatcher([...new Set([...deck.main,...deck.extra])].map(id=>({id,name:card(id)?.name})))
 const steps=comboSteps(texts.map(t=>String(t).slice(0,300)),matcher)
 const last=steps.length-1,used=steps.map(()=>new Set()),done=[],marks=[],track=stepTracker()
 let at=Math.max(0,Math.min(last,cur|0)),stop=null,manual=pick
 if(picks.length)at=0
 // Następny krok z rozpoznaną kartą; kroki bez kart (komentarze) są pomijane.
 const ahead=()=>{for(let i=at+1;i<=last&&i<=at+3;i++)if(steps[i].mentions.length)return i;return -1}
 run(deck,opening,(m,snapshot)=>{
   if(!m){stop={why:'end',options:[]};return}
   const options=choices(m,deck),idle=m.type===M.SELECT_IDLECMD,n=done.length
   const take=(index,how)=>{
     const turn=ended===n,step=optionAtEnd(m,options,index,turn)
     if(!step)throw Error('Decyzja '+(n+1)+' nie ma opcji nr '+(index+1)+'.')
     if(how!=='forced')used[at].add(step.label)
     if(!turn)track.decide(m,step)
     done.push(index);marks.push({how,step:at})
     return step.response
   }
   if(n>=MANUAL_STEPS){stop={why:'limit',options:[]};return}
   if(n<picks.length){
     const known=meta[n]
     if(known&&Number.isInteger(known.step)&&known.step>=at&&known.step<=last)at=known.step
     return take(picks[n],['forced','text','default','manual'].includes(known?.how)?known.how:'manual')
   }
   // Wskaźnik kroku ustawiony przez gracza obowiązuje od pierwszej nowej decyzji.
   if(n===picks.length&&picks.length)at=Math.max(0,Math.min(last,cur|0))
   if(!idle&&options.length===1)return take(0,'forced')
   const view=options.map((c,index)=>({index,label:c.label,note:track.preview(m,c)}))
   if(manual!=null&&manual===options.length&&idle&&ended==null&&canTurn(m)){
     manual=null;ended=n
     // Dalsze decyzje należą do kroku tekstu o End Phase, jeśli tekst taki ma.
     const to=steps.findIndex((s,i)=>i>=at&&END_TEXT.test(s.text))
     if(to>=0)at=to
     return take(options.length,'manual')
   }
   if(manual!=null){
     const o=view[manual],next=ahead()
     manual=null
     if(o&&next>=0&&!stepMatches(steps[at],o)&&stepMatches(steps[next],o))at=next
     return take(o?o.index:-1,'manual')
   }
   if(!auto){stop={why:'paused',options:[]};return}
   const next=ahead(),r=stepChoice(steps[at],next<0?null:steps[next],view,used[at],used[next])
   if(r?.index!=null){
     if(r.next)at=next
     return take(r.index,'text')
   }
   if(r){stop={why:'many',options:r.many,...(r.next?{next}:{})};return}
   // Tekst przechodzi do End Phase: bieżący krok mówi o End Phase albo jest już zagrany, a mówi o niej następny.
   const toEnd=END_TEXT.test(steps[at].text)?at:at<last&&(used[at].size||!steps[at].mentions.length)&&END_TEXT.test(steps[at+1].text)?at+1:-1
   if(idle&&ended==null&&n>0&&toEnd>=0&&canTurn(m)){
     at=toEnd;ended=n
     return take(options.length,'text')
   }
   // Gracze nie zapisują pasów ani zatwierdzeń: bez wzmianki w tekście przyjmujemy je domyślnie.
   const out=m.type===M.SELECT_CHAIN?options.findIndex(c=>c.label==='Pas'):m.type===M.SELECT_UNSELECT_CARD?options.findIndex(c=>c.label==='Zatwierdź'):-1
   if(autoPass&&out>=0)return take(out,'default')
   stop={why:idle&&at>=last&&used[at].size?'end':'none',options:[]}
 },{onMessages:ms=>track.feed(ms),stopOnTurn:1})
 const count=how=>marks.filter(x=>x.how===how).length
 return {picks:done,meta:marks,cur:at,end:ended,stop:stop||{why:'none',options:[]},steps:steps.map(s=>({text:s.text,cards:[...new Set(s.mentions.flatMap(x=>x.ids))]})),
   stats:{decisions:done.length,forced:count('forced'),text:count('text'),defaults:count('default'),manual:count('manual')},
   state:manualState(deck,opening,done,ended)}
}
// Notatki z kroków tekstu: tekst kroku staje przy pierwszej decyzji, którą mu przypisano; kroki bez decyzji dołączają do następnego.
export function textMarks(texts,meta){
 const first=new Map()
 meta.forEach((x,i)=>{if(!first.has(x.step))first.set(x.step,i)})
 const out=[]
 let wait=[]
 texts.forEach((t,i)=>{
   wait.push((i+1)+'. '+t)
   if(first.has(i)){out.push([first.get(i),wait.join(' / ')]);wait=[]}
 })
 return out
}

export function assistedCombo(deck,hand,text,progress){
 const combos=parseComboText(text)
 if(combos.length!==1)throw Error('Wklej jedno combo z numerowanymi krokami.')
 const {name,steps}=combos[0]
 const {picks,meta,cur,stop,state,end}=textDrive(deck,hand,steps,progress)
 return {state,guide:{text,name,step:steps[stop.next??cur],stop,progress:{picks,meta,cur,...(end!=null?{end}:{})},marks:textMarks(steps,meta)}}
}

// Droga do wskazanego pola (goal.js) w formacie linii biblioteki, po kontrolnym odtworzeniu jak każda linia własna.
// Pochodzenie „cel”: source {kind:'goal',goal,fit}; tag 'manual', więc działa w odtwarzaczu, treningu i jako linia dla AI.
export function goalLine(deck,opening,raw,goal,fit){
 return record(deck,opening,raw,'g',{kind:'goal',goal,fit})
}
// Linia-ziarno z biblioteki ({opening,picks}) dla otwarcia szukania drogi do celu. To samo otwarcie: kroki linii wprost.
// Otwarcie zawierające rękę linii (para z jej kartą): kroki prowadzone po znaczeniu, dopóki pasują (ta sama decyzja
// albo ta sama etykieta). null, gdy otwarcie nie zawiera ręki linii albo nie pasuje żaden krok.
export function goalSeed(deck,opening,line){
 const own=manualHand(deck,line?.opening),left=opening.slice()
 for(const id of own){
   const i=left.indexOf(id)
   if(i<0)return null
   left.splice(i,1)
 }
 const steps=manualSteps(deck,own,line.picks).steps
 if(!left.length)return steps
 const out=[]
 run(deck,opening,m=>{
   if(out.length===steps.length)return
   const want=steps[out.length],options=choices(m,deck)
   const step=options.find(c=>equal(c,want))??options.find(c=>c.label===want.label)
   if(!step)return
   out.push(step)
   return step.response
 })
 return out.length?out:null
}
