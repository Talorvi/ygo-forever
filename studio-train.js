// Zakładka „Trening z AI” (wersja wstępna): pełny pojedynek tura po turze. AI gra swoje tury liniami z biblioteki talii
// (dopasowanymi elastycznie), przeszukiwaniem od bieżącego stanu i polityką według strategii, gracz odpowiada w oknach reakcji i prowadzi własne tury przez legalne opcje silnika.
// Silnik liczy w workerze trybu „Własne combo” (ownCall), a widok korzysta z jego kafelków, opcji i przebiegu.
// ui-design: keep middot-join, arrow-link — „·”, „•” i strzałki to dotychczasowy ton aplikacji.
const TRAIN_TAB='Trening z AI'
const TRAIN_FILE='__ydk__'
const TRAIN_END={complete:'ukończona','turn-end':'tura skończyła się przed końcem linii',stopped:'zatrzymana razem z turą',limit:'przerwana limitem decyzji albo czasu myślenia na turę AI',interrupted:'przerwana Twoją odpowiedzią, AI przeliczyło plan od bieżącego stanu'}
const TRAIN_ISSUE={'invalid-line':'Zapis wybranej linii nie odtwarza się na tej talii.',opening:'Silnik nie rozdał AI pięciu kart.','duel-ended':'Pojedynek skończył się przed końcem tury.',
 'step-limit':'Tura przekroczyła limit decyzji.',engine:'Silnik zgłosił błąd w trakcie tury.','unknown-player':'Silnik zapytał nieznanego gracza.'}
const TRAIN_PHASE={1:'Draw Phase',2:'Standby Phase',4:'Main Phase 1',8:'Battle Phase',16:'Battle Phase',32:'Battle Phase • Damage Step',64:'Battle Phase • Damage Step',128:'Battle Phase',256:'Main Phase 2',512:'End Phase'}
// Zestaw spoza uciętej listy gotowych opcji: worker buduje odpowiedź z indeksów kart, a silnik sprawdza ją na kopii pojedynku.
const TRAIN_FREE='Gra sprawdzi, czy taki zestaw jest dozwolony.'
const TRAIN_ASK={SELECT_IDLECMD:'Co zagrywasz?',SELECT_BATTLECMD:'Atakuj albo przejdź dalej',SELECT_CHAIN:'Możesz aktywować efekt albo spasować',SELECT_POSITION:'Wybierz pozycję karty',SELECT_PLACE:'Wybierz strefę na polu',SELECT_DISFIELD:'Wybierz strefę dla efektu',SELECT_YESNO:'Odpowiedz na pytanie silnika',SELECT_SUM:'Wybierz karty o wymaganej sumie',SELECT_EFFECTYN:'Czy użyć efektu?',ANNOUNCE_CARD:'Zadeklaruj nazwę karty',ANNOUNCE_RACE:'Zadeklaruj typ potwora',ANNOUNCE_ATTRIB:'Zadeklaruj atrybut',ANNOUNCE_NUMBER:'Zadeklaruj liczbę'}
const TRAIN_ZONE={1:'talia',2:'ręka',4:'strefa potworów',8:'strefa S/T',16:'cmentarz',32:'wygnane',64:'Extra Deck'}
const trainScores=new WeakMap()
// Ustawienia, które przetrwają odświeżenie strony: kto zaczyna, poziom i własne combo AI. Talie i ziarno wybiera się dla każdej gry.
const TRAIN_KEY='tcg14.train'
function trainPrefs(text){
 let x=null
 try{x=JSON.parse(text)}catch{}
 return {first:['random','player','ai'].includes(x?.first)?x.first:'random',level:['fast','normal','deep'].includes(x?.level)?x.level:'normal',own:x?.own!==false}
}
function trainRemember(){
 const {first,level,own}=trainSetup
 try{localStorage.setItem(TRAIN_KEY,JSON.stringify({first,level,own}))}catch{}
}
let trainSetup={rival:'',text:'',file:'',seed:'',strategy:'auto',...trainPrefs((()=>{try{return localStorage.getItem(TRAIN_KEY)}catch{return null}})())},trainProfile=null,trainGame=null,trainBusy=false,trainAuto=false,trainIssue='',trainTimer=null,trainFocus=null,trainYield=false,trainMoves=0
// trainPane: widoczna część pod stołem na telefonie, trainAsked: pytanie, dla którego ją ustawiono, trainMore: rozwinięte opcje gry.
// trainSummon: tura, w której zostało niewykorzystane Normal Summon.
let trainSummon=0
let trainPane='ask',trainAsked=null,trainMore=false
function trainReset(){clearTimeout(trainTimer);if(trainGame?.state)duelFresh();if(trainProfile?.pending)trainProfile=null;trainGame=null;trainFocus=null;trainBusy=trainAuto=trainYield=false;trainIssue='';trainShow()}
// Nowa gra zaczyna od decyzji, a nie od części wybranej w poprzedniej.
function trainShow(){trainSummon=0;trainPane='ask';trainAsked=null;trainMore=false}
// Pytanie, którego gracz jeszcze nie zobaczył (trwa animacja albo właśnie się pojawiło, np. drugi klik dwukliku): zamiast odpowiadać kończy animację.
const TRAIN_BLINK=250
function trainEarly(){
 const g=trainGame
 if(!g||g.over||g.state?.status!=='reaction')return false
 if(!g.decisionSeen){if(!motionRun)return false;motionStop();return true}
 return performance.now()-g.seenAt<TRAIN_BLINK
}
// Kto gra turę 1, mówi silnik (info.first): wybór gracza albo losowanie z ziarna. Tury idą potem na zmianę.
const trainFirst=()=>trainGame?.info?.first==='player'
const trainMine=turn=>turn>0&&(turn%2===1)===trainFirst()
// Pierwsza własna tura AI: 1, gdy zaczyna AI, inaczej 2.
const trainOpen=()=>trainFirst()?2:1
const TRAIN_FIRST=[['random','Losuj z ziarna'],['player','Zaczynam ja'],['ai','Zaczyna AI']]
// Strategie i poziomy przychodzą z workera razem z profilem talii; do tego czasu formularz zna tylko wybór automatyczny.
const TRAIN_LEVELS=[['fast','Szybki'],['normal','Normalny'],['deep','Głęboki']]
// Twardy limit czasu tury AI w sekundach: 4 s na decyzje plus budżet przeszukiwania wybranego poziomu.
const trainLimit=()=>{const l=trainProfile?.levels?.find(x=>x[0]===(trainGame?.info?.level||trainSetup.level));return ((4000+(l?l[3]:2500))/1000).toLocaleString('pl-PL')}
function trainRecognise(){
 if(trainProfile?.deck===deck||trainBusy||typeof Worker!=='function')return
 const known=trainProfile={deck,pending:true}
 known.done=trainRead(deck)
}
async function trainRead(owner){
 try{
   const m=await ownCall({type:'train',op:'profile',library:trainLibrary()})
   if(deck!==owner)return
   trainProfile={deck:owner,...m}
 }catch(e){if(deck===owner)trainProfile={deck:owner,failed:e.message}}
 if(deck===owner&&tab===TRAIN_TAB&&!trainGame?.state&&!trainBusy)content()
}
function trainLeave(){clearTimeout(trainTimer);trainAuto=false}
// Ocena biblioteki jest wspólna. AI uwzględnia pochodzenie po symulacji na aktualnym polu.
function trainLibrary(){
 return deck.lines.filter(l=>l.picks?.length&&l.opening?.length&&(trainSetup.own!==false||!isOwn(l))).map(l=>{
   if(!trainScores.has(l))trainScores.set(l,lineRate(l,id=>deck.cards[id]))
   return {key:l.key,opening:l.opening,picks:l.picks,score:trainScores.get(l),...(l.source?{source:l.source}:{}),...(isEndLine(l)?{end:l.end}:{}),...(isWinLine(l)&&!isBattleLine(l)?{win:true}:{})}
 })
}
// Wiedza AI o ARCHETYPIE talii gracza (scout-data.js): linie jej biblioteki (zaimportowanej albo wbudowanej) i choke pointy z rankingu
// linii, gdy talia go ma. To wiedza „jak ta talia gra”, jaką ma człowiek znający meta: model nie zawiera listy talii ani ręki gracza,
// a AI korzysta z niego tylko razem z kartami, które gra odsłania (np. ręka odkryta przez Mind Scan). Talia z pliku YDK: bez modelu.
function trainScout(d){
 if(!d?.lines?.length)return null
 let chokes=null
 try{chokes=d.insight?.entries?.length?learnReport(d).chokes:null}catch{}
 try{return scoutModel(d.lines,{rate:l=>lineRate(l,id=>d.cards[id]),chokes})}catch{return null}
}
const trainLine=key=>deck.lines.find(l=>l.key===key)
function trainName(key){
 const l=trainLine(key)
 return l?(l.title||names(l.opening))+' ('+(isOwn(l)?'własne combo · '+originShort(l):'solver')+')':'linia spoza biblioteki'
}
const trainCard=id=>id?cardOf(id):{name:'zakryta karta'}
// Plan tury na całej ręce w spisie linii: sam plan z przeszukiwania albo plan zaczynający się linią z biblioteki.
// Dopóki karty otwarcia linii nie są jawne, worker nie podaje jej klucza: zostaje źródło linii i liczniki decyzji, pełna nazwa wraca w podsumowaniu.
const trainTitle=(l,pre='linia')=>l?.key!=null?(pre==='linia'?'':pre+' ')+trainName(l.key):l?.own==null?'linia spoza biblioteki':pre+' z biblioteki ('+(l.own?'własne combo':'solver')+')'
const trainLabel=l=>l?.plan?'plan tury na całej ręce'+(l.own!=null?' • od '+trainTitle(l,'linii'):''):trainTitle(l)
const trainSecs=ms=>(Math.round(ms/100)/10).toLocaleString('pl-PL')+' s'
let trainPlanNote=''
// Worker zgłasza planowanie tury, zanim zacznie liczyć: wskaźnik mówi wprost, co się dzieje i ile to najwyżej potrwa.
function trainPlanning(m){
 trainPlanNote=(m.recover?'AI sprawdza, które własne combo może kontynuować…':m.again?'AI przelicza plan tury…':'AI planuje turę…')+' • do '+trainSecs(m.ms)+' myślenia'
 const s=v.querySelector('.trainstatus')
 if(s&&trainBusy&&tab===TRAIN_TAB){s.textContent=trainPlanNote;trainMeter(s,m.ms);trainHead(m.recover||m.again?'AI zmienia plan…':'AI planuje turę…')}
}
// Pasek pod wskaźnikiem zapełnia się przez cały dozwolony czas myślenia: AI może skończyć wcześniej.
function trainMeter(after,ms){
 v.querySelector('.trainmeter')?.remove()
 const bar=document.createElement('div')
 bar.className='progtrack trainmeter'
 bar.setAttribute('aria-hidden','true')
 el(bar,'span').style.animationDuration=Math.max(1,ms)+'ms'
 after.after(bar)
}
// Nagłówek panelu w czasie, gdy liczy silnik: bez niego zostawałoby „Rozdanie gotowe” albo pytanie, na które gracz już odpowiedział.
function trainHead(text){
 const h=v.querySelector('.manualask .asktitle')
 if(h)h.textContent=text
}
async function trainSend(message,follow,place){
 if(trainBusy)return
 const owner=deck,was=trainGame,playing=trainAuto
 motionStop()
 trainBusy=true;trainIssue='';trainYield=false;trainPlanNote='';trainPaint()
 // Podczas odtwarzania wskaźnik pojawia się dopiero, gdy AI faktycznie liczy dłużej (wybór linii, przeszukiwanie), a nie przy każdym kroku.
 const slow=trainAuto&&setTimeout(()=>{const s=v.querySelector('.trainstatus');if(s&&trainBusy&&tab===TRAIN_TAB)s.textContent=trainPlanNote||trainThinking()},300)
 try{
   const m=await ownCall({type:'train',...message})
   if(deck!==owner||trainGame!==was)return
   for(const [id,x] of Object.entries(m.cards))if(!deck.cards[id])deck.cards[id]=x
   // Animacja kroku tej samej gry: stan sprzed odpowiedzi silnika i zdarzenia w widoku gracza (bez ukrytych kart AI).
   if(was?.view&&m.view&&message.op!=='start'&&tab===TRAIN_TAB)motionRequest({before:motionDuel(was.view,was.info?.lp),events:m.events,prev:'train'+trainMoves,key:'train'+(++trainMoves)})
   else motionForget()
   trainGame={...trainGame,...m,decisionSeen:false,asking:false,over:m.state.status==='handed'||m.state.status==='unsupported'}
   if(m.state.prompt==='SELECT_IDLECMD'&&m.view&&trainGame.comboTurn!==m.info.turn){
     trainGame.comboTurn=m.info.turn
     trainGame.comboHand=m.view.you.cards.slice()
     trainGame.comboProgress={}
   }
   const inspect=m.state.chain?.at(-1)?.code||(message.op==='start'?m.view?.you.cards[0]:null)
   if(inspect){picked=inspect;pickedBlock=null}
   // Koniec pojedynku: po dźwiękach ostatniego kroku cichy akord wygranej albo przegranej (bez dźwięku przy remisie i zatrzymaniu).
   if(was?.state&&!was.over&&trainGame.over&&!m.state.issue){
     const i=trainGame.info||{}
     if(i.end==='surrender'||i.winner===0)soundCue('lose',.4)
     else if(i.winner===1)soundCue('win',.4)
   }
   if(m.state.status!=='step')trainAuto=false
 }catch(e){
   if(deck!==owner||trainGame!==was)return
   trainIssue=e.message;trainAuto=false
 }
 clearTimeout(slow)
 if(deck!==owner)return
 trainBusy=false
 if(tab!==TRAIN_TAB){trainAuto=false;return}
 content()
 if(message.op==='start'){window.scrollTo(0,0);if(!trainIssue)$('toast').hidden=true}
 // Jedyna dozwolona strefa idzie bez pytania: mówimy, która to, bo gracz mógł upuścić kartę gdzie indziej.
 const taken=!trainIssue&&message.op.startsWith('answer')&&trainGame?.state?.autoZone
 if(taken&&taken!=='Field')toast('Jedyna dozwolona strefa: '+taken)
 const target=!trainIssue&&duelPlace(trainGame?.state,place)
 if(target){
   const current=trainGame
   motionIdle().then(()=>{
     if(trainGame===current&&!trainBusy&&tab===TRAIN_TAB&&!$('modal').open)
       trainSend({op:'answer',id:target.id,single:current.single},true)
   })
   return
 }
 if(trainAuto){
   // Odtwarzanie czeka na koniec animacji kroku; „Zatrzymaj” i kliknięcia kończą ją od razu.
   const g=trainGame
   if(!document.activeElement||document.activeElement===document.body)v.querySelector('.trainstop')?.focus({preventScroll:true})
   motionIdle().then(()=>{if(trainAuto&&trainGame===g&&!trainBusy)trainTimer=setTimeout(()=>trainSend({op:'step',single:true}),260)})
 // Fokus zostaje tam, gdzie gracz go przeniósł, a po końcu gry trafia na wynik, żeby Spacja nie zaczęła nowego rozdania.
 }else if((follow||playing)&&(!document.activeElement||document.activeElement===document.body))v.querySelector(trainGame?.over||trainGame?.state?.status==='reaction'?'.manualask .asktitle':'.trainfocus')?.focus({preventScroll:true})
}
const trainThinking=()=>'AI myśli… • limit '+trainLimit()+' s myślenia na turę AI'
function trainPaint(){
 if(tab!==TRAIN_TAB)return
 for(const b of document.querySelectorAll('header .phasechip.go'))b.disabled=true
 for(const b of v.querySelectorAll('.trainlock button:not(.trainstop,.duelpanes button,.logfilter button),.trainform select'))b.disabled=true
 const s=v.querySelector('.trainstatus')
 if(s&&!trainAuto)s.textContent=!ownEngine?.ready?'Wczytywanie silnika i bazy kart…':trainGame?.state&&!trainGame.over?trainThinking():'Silnik liczy…'
 if(!trainAuto&&trainGame?.state&&!trainGame.over)trainHead(trainMine(trainGame.info.turn)?'Silnik rozpatruje zagranie…':'AI myśli…')
}
function trainStart(seed){
 const s=trainSetup,other=s.rival===TRAIN_FILE?null:library.get(s.rival)||deck
 if(s.rival===TRAIN_FILE&&!s.text.trim()){trainIssue='Wybierz plik YDK z talią gracza.';content();return}
 if(seed==null){
   const typed=s.seed.trim()
   if(typed&&!/^\d{1,9}$/.test(typed)){trainIssue='Ziarno to liczba całkowita od 0 do 999999999.';content();return}
   seed=typed?Number(typed):Math.floor(Math.random()*1e9)
 }
 clearTimeout(trainTimer);trainAuto=false;duelQuiet=null;trainShow()
 // Obie strony grają na zasadach talii gracza (edRuleset: Genesys albo TCG; plik YDK to TCG).
 if(other)try{localStorage.setItem(TRAIN_LAST,JSON.stringify([trainDeckKey(deck),trainDeckKey(other)]))}catch{}
 trainGame={seed,rival:other?other.title:s.file||'plik YDK',count:trainLibrary().length,ruleset:edRuleset(other)}
 trainSend({op:'start',seed,player:other?ydk(other.deck):s.text,...edEngine(other),library:trainLibrary(),scout:trainScout(other),first:s.first,strategy:s.strategy,level:s.level},true)
}
function trainView(){
 if(typeof Worker!=='function'){
   const box=el(v,'section',null,'box inspect')
   el(box,'h2','Trening z AI wymaga silnika w przeglądarce')
   el(box,'p','Ta przeglądarka nie uruchamia Web Workerów, więc nie da się rozegrać tury w silniku.')
   return
 }
 if(trainGame?.state)trainTable()
 else trainHome()
}
// Sterowanie stołem korzysta wyłącznie z opcji zwróconych dla bieżącego pytania.
function trainArt(){
 const own=trainSetup.rival===TRAIN_FILE?trainSetup.text:ydk((library.get(trainSetup.rival)||deck).deck)
 const ids=[...new Set((ydk(deck.deck)+'\n'+own).split(/\r?\n/).map(x=>x.trim()).filter(x=>/^\d+$/.test(x)).map(Number))]
 artDialog({duelIds:ids,aiOnly:!own.trim()})
}
function trainExit(studio){
 const leave=()=>{
   close();trainReset()
   if(studio){tab='Odtwarzacz';draw()}else content()
 }
 if(trainGame?.over)return leave()
 trainLeave()
 modal(studio?'Wrócić do Studio?':'Zacząć nową grę?')
 el(c,'p','Bieżący pojedynek zostanie zakończony. Możesz powtórzyć rozdanie z ziarnem '+trainGame.seed+'.')
 const row=el(c,'div',null,'flex')
 button(row,'Graj dalej',close,'primary').focus()
 button(row,studio?'Zakończ i wróć':'Zakończ i zmień ustawienia',leave)
}
function trainMenu(anchor,list,answer,reset){
 const menu=el(v.querySelector('.trainlock'),'div',null,'duelmenu')
 menu.setAttribute('role','group')
 menu.setAttribute('aria-label','Akcje karty')
 const id=Number(anchor.dataset.id)
 const dismiss=()=>{
   menu.remove()
   reset()
   anchor.focus({preventScroll:true})
 }
 menu.dismiss=dismiss
 const title=el(menu,'div',null,'row')
 el(title,'strong',id?nm(id):'Zakryta karta')
 button(title,'×',dismiss,'plain').setAttribute('aria-label','Zamknij akcje')
 // Atak z kilkoma celami: osobna pozycja na cel, od razu z wynikiem.
 const rows=list.flatMap(o=>{const aims=duelAims(trainGame,o);return aims.length?aims.map(aim=>({o,aim})):[{o}]})
 const labels=rows.map(x=>x.o.label.split(' · ')[0])
 const actions=rows.map(({o,aim},i)=>{
   if(aim){
     const b=button(menu,aim.target==='lp'?'Atakuj bezpośrednio':'Atakuj · '+aim.title,()=>{menu.remove();answer(o,null,aim.target)},'duelaction')
     if(aim.info)el(b,'span',aim.info,'decisioneffect')
     return b
   }
   const short=duelVerb(labels[i],trainGame.state),simple=labels.filter(x=>x===short).length===1&&o.codes.length===1&&o.codes[0]===id&&o.label===labels[i]+' · '+nm(id)
   const b=button(menu,simple?({'Normal Summon':'Przywołaj normalnie','Set potwora':'Ustaw w obronie','Ustaw':'Ustaw zakrytą'}[short]||short):duelVerb(o.label,trainGame.state),()=>{menu.remove();answer(o)},'duelaction')
   b.title=o.label
   const info=duelEffect(o)
   if(info)el(b,'span',info,'decisioneffect')
   return b
 })
 if(id)button(menu,'Czytaj kartę',()=>{dismiss();modal(nm(id));cardPanel(c,id,true)},'plain')
 const place=()=>{
   const r=anchor.getBoundingClientRect(),w=menu.offsetWidth,h=menu.offsetHeight
   menu.style.left=Math.max(8,Math.min(innerWidth-w-8,r.left+(r.width-w)/2))+'px'
   const life=anchor.closest('.rowcards')?.previousElementSibling
   const top=life?.classList.contains('duelhead')?life.getBoundingClientRect().top:r.top
   menu.style.top=Math.max(8,Math.min(innerHeight-h-8,top>h+12?top-h-8:r.top>h+12?r.top-h-8:r.bottom+8))+'px'
 }
 menu.place=place
 menu.onkeydown=e=>{
   if(!['ArrowUp','ArrowDown'].includes(e.key))return
   e.preventDefault()
   actions[(actions.indexOf(document.activeElement)+(e.key==='ArrowDown'?1:-1)+actions.length)%actions.length].focus()
 }
 place()
 actions[0]?.focus({preventScroll:true})
}
// Strzałki: w górę i w dół po opcjach w panelu, oknie i menu, a po stole do najbliższej karty w danym kierunku.
// Z pytania strzałka w lewo albo w prawo przechodzi do ręki.
function trainArrow(e){
 const way={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key]
 if(!way||e.shiftKey||!trainGame?.state||e.target.closest('.duelmenu,.manualtrail,.cardpane'))return false
 const at=document.activeElement,field=v.querySelector('.duel'),dialog=v.querySelector('.dueldecision[open]')
 const move=n=>{if(!n)return false;e.preventDefault();n.focus();n.scrollIntoView({block:'nearest'});return true}
 if(!dialog&&field?.contains(at)){
   const box=n=>{const r=n.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]},[x,y]=box(at)
   let best=null,near=Infinity
   for(const n of field.querySelectorAll('button:not(:disabled)')){
     if(n===at)continue
     const [a,b]=box(n),along=(a-x)*way[0]+(b-y)*way[1],off=Math.abs((a-x)*way[1])+Math.abs((b-y)*way[0])
     if(along<8||off>along*2.2)continue
     const d=along+off*2
     if(d<near){near=d;best=n}
   }
   if(!best)e.preventDefault()
   return move(best)
 }
 const root=dialog||v.querySelector('.manualask'),inside=root?.contains(at)
 if(!inside&&at&&at!==document.body)return false
 if(way[0]&&!dialog&&!at?.closest?.('.cardrow'))return move(field?.querySelector('.rowcards .pick')||field?.querySelector('.rowcards .tile'))
 const list=[...root?.querySelectorAll('.decisionoption,.pickopt,.rowact,.pickbar button,.decisionfoot button,.manualask .phaseactions button')||[]].filter(n=>!n.disabled&&n.offsetParent)
 if(!list.length)return false
 const i=list.indexOf(at),step=way[0]+way[1]
 // Z początku listy w górę przechodzi się na jej koniec, czyli do „Zatwierdź”, pasa albo końca tury.
 const last=['.pickbar .primary','.finish','.pass','.endturn'].map(x=>list.find(n=>n.matches(x))).find(Boolean)||list.at(-1)
 return move(i<0?step>0?list[0]:last:i+step<0?last:list[(i+step)%list.length])
}
document.addEventListener('keydown',e=>{
 if(tab!==TRAIN_TAB||$('modal').open||e.ctrlKey||e.altKey||e.metaKey||e.target.closest('input,select,textarea,[contenteditable]'))return
 // P pasuje zawsze. Spacja pasuje tylko wtedy, gdy nic nie jest zaznaczone; na przycisku działa jak kliknięcie.
 const space=e.code==='Space'||e.key===' ',letter=e.key.toLowerCase()
 // Podczas animacji strzałki i Esc też tylko ją kończą, a przytrzymany Enter nie potwierdza ostrzeżenia ani kolejnego pytania.
 if(/^(Arrow|Escape)/.test(e.key)&&motionRun&&trainGame?.state?.status==='reaction'&&!trainGame.over&&!trainGame.decisionSeen){e.preventDefault();motionStop();return}
 if(e.key==='Enter'&&e.repeat&&e.target.closest('.manualask,.duelmenu,.dueldecision')){e.preventDefault();return}
 if(space||letter==='p'){
   // Na karcie bez zagrania Spacja pasuje, tak jak mówi podpowiedź pod stołem. Kartę czyta Enter.
   const idle=trainGame?.state&&duelPass(trainGame.state)&&e.target.closest('.duel .tile:not(.pick)')
   if(space&&!idle&&e.target.closest('button,summary,a,[role=button]')){if(e.repeat)e.preventDefault();return}
   if(!trainGame?.state||trainGame.over)return
   e.preventDefault()
   if(e.repeat||trainBusy)return
   if(!trainEarly()&&duelPass(trainGame.state))v.querySelector('.phaseactions .pass')?.click()
   return
 }
 if(trainArrow(e))return
 if(e.repeat)return
 const dialog=v.querySelector('.dueldecision[open]'),asks=!trainBusy&&!trainGame?.over&&trainGame?.state?.status==='reaction'
 if(/^[1-9]$/.test(e.key)&&asks){
   // We własnej fazie cyfra to karta w ręce, a przy pytaniu opcja z tym numerem.
   // Otwarte okno i lista akcji jednej karty mają własne numery.
   const hand=!dialog&&duelCommand(trainGame.state)&&(!trainFocus||!!v.querySelector('.duelmenu'))
   const n=hand?v.querySelector('.duel .rowcards [data-zone="1:2:'+(Number(e.key)-1)+'"].pick'):(dialog||v.querySelector('.manualask'))?.querySelector('[aria-keyshortcuts="'+e.key+'"]')
   if(!n){
     if(hand&&v.querySelector('.duel .rowcards [data-zone="1:2:'+(Number(e.key)-1)+'"]'))toast('Tą kartą nie możesz teraz nic zrobić.')
     return
   }
   e.preventDefault()
   if(!trainEarly())n.click()
   return
 }
 if(dialog)return
 if(asks&&'bme'.includes(letter)){
   const n=v.querySelector('.phaseactions [aria-keyshortcuts="'+letter.toUpperCase()+'"]')
   if(n){e.preventDefault();if(!trainEarly())n.click()}
   return
 }
 if(e.key==='Escape')v.querySelector('.duel')?.stopDrag?.()
 if(e.key!=='Escape')return
 const menu=v.querySelector('.duelmenu')
 if(menu){e.preventDefault();menu.dismiss();return}
 // Z akcji jednej karty wraca do wszystkich, a ze stołu do pytania w panelu.
 const back=v.querySelector('.cardacts button'),title=v.querySelector('.manualask .asktitle')
 if(!title||!back&&!document.activeElement?.closest('.duel'))return
 e.preventDefault();back?.click();title.focus({preventScroll:true})
})
document.addEventListener('pointerdown',e=>{
 if(tab!==TRAIN_TAB)return
 const menu=v.querySelector('.duelmenu')
 if(menu&&!menu.contains(e.target)&&!e.target.closest('.pick,.manualopts'))menu.dismiss()
})
document.addEventListener('contextmenu',e=>{
 if(tab!==TRAIN_TAB||!e.target.closest('.duel,.duelmenu'))return
 const menu=v.querySelector('.duelmenu')
 if(menu){e.preventDefault();menu.dismiss()}
})
// Gra żyje tylko w pamięci strony. Pojedynek przez sieć (other: nick rywala) trzyma serwer, więc tam nie pytamy.
window.addEventListener('beforeunload',e=>{
 if(trainGame?.state&&!trainGame.over&&!trainGame.other){e.preventDefault();e.returnValue=''}
})
for(const ev of ['resize','scroll'])window.addEventListener(ev,()=>{
 if(tab===TRAIN_TAB)v.querySelector('.duelmenu')?.place()
},{passive:true})

// Wybór gracza nie zmienia aktywnej talii silnika (AI). Wbudowane talie ładujemy
// po wyborze, tak samo jak z okna importu, także przy aktualizacji ich linii.
let trainLoading=false
function trainDeckSelect(parent,label,selected,human){
 const labels=deckLabels([...library.values()])
 const items=presetIndex(),known=new Set(items.map(p=>p.id))
 // Talia Studia o nazwie wbudowanej talii dostaje dopisek, żeby na liście nie było dwóch takich samych pozycji.
 const taken=new Set(items.map(p=>p.name))
 const options=[...library.values()].filter(d=>!known.has(d.preset)).map(d=>[d.id,labels.get(d.id)+(taken.has(labels.get(d.id))?' · z biblioteki Studia':'')])
 if(human)options.push([TRAIN_FILE,'Plik YDK z dysku…'])
 const control=select(parent,options,label)
 const group=el(control,'optgroup')
 group.label='Talie wbudowane'
 for(const p of items)el(group,'option',p.name).value='preset:'+p.id
 const id=library.get(selected)?.preset
 control.value=known.has(id)?'preset:'+id:selected
 control.disabled=trainLoading
 control.onchange=async()=>{
   const value=control.value,owner=deck
   const set=d=>{
     if(tab!==TRAIN_TAB||deck!==owner||trainGame?.state)return
     if(human){
       trainSetup.rival=d?.id??TRAIN_FILE
       trainIssue=''
       decks();content()
     }else if(d){
       chooseDeck(d);tab=TRAIN_TAB;draw()
     }
   }
   if(!value.startsWith('preset:'))return set(library.get(value))
   trainLoading=true
   for(const node of v.querySelectorAll('.duelsides select,.trainfocus'))node.disabled=true
   try{await presetOpen(value.slice(7),set)}
   finally{
     trainLoading=false
     if(tab===TRAIN_TAB&&!trainGame?.state)content()
   }
 }
}
// W podglądzie korzystamy z klatek odtworzonych w silniku. Podgląd nie zmienia
// ręki w pojedynku, rywala ani linii aktualnie otwartej w Studio.
function trainCombos(parent,player,hand=null){
 if(!player)return
 const routes=player.lines.filter(l=>l.picks?.length&&l.frames?.length&&l.opening?.length)
   .filter(l=>!hand||((!l.battle||trainGame.info.turn>1)&&duelHasOpening(hand,l.opening)))
 if(!routes.length)return
 const rank=l=>l.win?0:l.opening.length===2?1:isOwn(l)?2:3
 routes.sort((a,b)=>rank(a)-rank(b))
 const name=id=>player.cards[id]?.name||nm(id)
 const title=l=>l.opening.map(name).join(' + ')
 button(parent,(hand?'Combo z ręki':'Przejrzyj combo')+' · '+routes.length,()=>{
   modal('Combo • '+player.title)
   const box=el(c,'div',null,'traincombos')
   if(hand)el(box,'small','Karty z początku Main Phase pasują do otwarcia. Pole i odpowiedzi AI mogą zmienić przebieg.','muted')
   const choice=select(box,routes.map((l,i)=>{
     const field=[...end(l).monsters,...end(l).spells].filter(Boolean)
     const goal=field.find(id=>!l.opening.includes(id))||field[0]
     const result=l.damage?l.damage+' obrażeń':goal?name(goal):''
     return [i,(i+1)+'. '+(l.win?(l.battle?'OTK':'FTK')+' · ':'')+title(l)+(result?' → '+result:'')]
   }),'Wybierz combo')
   const details=el(box,'div'),bar=el(box,'div',null,'flex')
   const progress=hand?trainGame.comboProgress:{}
   const previous=routes.findIndex(l=>l.key===progress.key)
   if(previous>=0)choice.value=String(previous)
   let index=previous>=0?progress.index:0
   const back=button(bar,'← Wstecz',()=>{index--;render()})
   const page=el(bar,'span',null,'muted')
   const next=button(bar,'Dalej →',()=>{index++;render()},'primary')
   const step=el(box,'div',null,'combostep')
   step.setAttribute('aria-live','polite')
   const render=()=>{
     const l=routes[+choice.value],last=end(l),f=l.frames[index]
     progress.key=l.key;progress.index=index
     details.replaceChildren();step.replaceChildren();step.scrollTop=0
     el(details,'h3',title(l))
     const mode=l.battle?'Drugi gracz · '+(battleScenario(l.battle)||l.battle):l.rival?'Przez turę rywala · '+(rivalScenario(l.rival)||l.rival):Number.isInteger(l.end)?'Do końca tury':'Main Phase 1'
     el(details,'p',mode+(l.damage?' · '+l.damage+' obrażeń':'')+(l.draws?.length?' · dobrano '+l.draws.map(name).join(', '):''),'muted')
     const final=[...last.monsters,...last.spells].filter(Boolean).map(name)
     el(details,'p','Pole końcowe • '+(final.join(', ')||'puste'))
     page.textContent='Etap '+(index+1)+' z '+l.frames.length
     back.disabled=index===0;next.disabled=index===l.frames.length-1
     if(!f.moves.length)el(step,'p',index===l.frames.length-1?'Koniec linii':'Przejście do następnego etapu')
     else{
       const moves=el(step,'ol')
       f.moves.forEach((move,i)=>{
         const note=f.notes?.[i],x=stepInfo(move,note,300)
         trStep(el(moves,'li',x.text||move),x,note)
       })
     }
     if(f.hand.length)el(step,'p','Ręka • '+f.hand.map(name).join(', '),'muted')
     miniBoard(step,f)
   }
   choice.onchange=()=>{index=0;render()}
   render()
   button(box,hand?'Wróć do gry':'Wróć do wyboru talii',close,'plain')
 },'traincombo')
}
// Ostatnie zestawienie talii: „Zagraj jak ostatnio”, o ile obie talie nadal są dostępne i nie są już wybrane.
const TRAIN_LAST='tcg14.trainlast'
const trainDeckKey=d=>d?.preset?'preset:'+d.preset:d?.id
function trainLast(){
 let x=null
 try{x=JSON.parse(localStorage.getItem(TRAIN_LAST))}catch{}
 if(!Array.isArray(x)||x.length!==2||x.some(k=>typeof k!=='string'))return null
 const title=k=>k.startsWith('preset:')?presetIndex().find(p=>'preset:'+p.id===k)?.name:library.get(k)?.title
 const names=x.map(title)
 if(!names.every(Boolean)||x[0]===trainDeckKey(deck)&&x[1]===trainDeckKey(library.get(trainSetup.rival)))return null
 return {keys:x,names}
}
async function trainAgain({keys}){
 const load=k=>k.startsWith('preset:')?new Promise((ok,no)=>{let hit=null;presetOpen(k.slice(7),d=>{hit=d}).then(()=>ok(hit),no)}):library.get(k)
 trainLoading=true
 for(const n of v.querySelectorAll('.trainform :is(button,select)'))n.disabled=true
 let ai=null,mine=null
 try{ai=await load(keys[0]);mine=await load(keys[1])}catch(e){toast('Nie udało się wczytać talii: '+e.message)}
 trainLoading=false
 if(tab!==TRAIN_TAB||trainGame?.state)return
 if(!ai||!mine){content();return}
 if(ai!==deck){chooseDeck(ai);tab=TRAIN_TAB}
 trainSetup.rival=mine.id
 draw()
 // Silnik najpierw kończy rozpoznawanie strategii nowej talii AI, dopiero potem może rozdać karty.
 await trainProfile?.done
 if(tab===TRAIN_TAB&&!trainGame?.state&&!trainBusy&&deck===ai&&trainSetup.rival===mine.id)trainStart()
}
function trainHome(){
 trainRecognise()
 const s=trainSetup,box=el(v,'section',null,'box inspect trainlock trainform')
 el(box,'span','DUEL ATELIER   /   TRENING','tag')
 el(box,'h2','Pojedynek z AI')
 el(box,'p','Wybierz swoją talię i przeciwnika. Każdą wbudowaną talią możesz grać po obu stronach stołu.')
 const sides=el(box,'div',null,'duelsides')
 const player=el(sides,'section'),enemy=el(sides,'section')
 const rules=el(box,'div',null,'duelrules')
 const settings=el(box,'details',null,'duelsettings')
 settings.open=!!s.expanded
 settings.ontoggle=()=>{if(settings.isConnected)s.expanded=settings.open}
 el(settings,'summary','Strategia, poziom i ziarno rozdania')
 const lines=deck.lines.filter(l=>l.picks?.length),mine=lines.filter(isOwn).length
 el(enemy,'label','TALIA AI')
 trainDeckSelect(enemy,'Talia AI',deck.id,false)
 el(enemy,'p','Linie z zapisem decyzji • '+lines.length+' · własne i importowane '+mine+' · solvera '+(lines.length-mine)+(lines.length?'':'. AI szuka ruchów w trakcie gry.'),lines.length?'muted':'err')
 el(enemy,'label','WŁASNE COMBO')
 const useOwn=el(el(enemy,'label',null,'flex trainown'),'input');useOwn.type='checkbox';useOwn.checked=s.own!==false
 useOwn.parentNode.append(' AI używa własnych combo talii'+(mine?' ('+mine+')':''))
 useOwn.setAttribute('aria-label','AI używa własnych combo talii')
 useOwn.onchange=()=>{s.own=useOwn.checked;trainRemember();trainProfile=null;content()}
 if(useOwn.checked&&mine)el(enemy,'p','AI preferuje ręczne i importowane combo. Po przerwaniu sprawdza też, czy może zacząć od dalszego kroku.','muted')
 el(player,'label','TWOJA TALIA')
 if(!s.rival||s.rival!==TRAIN_FILE&&!library.has(s.rival))s.rival=deck.id
 trainDeckSelect(player,'Twoja talia',s.rival,true)
 if(s.rival===TRAIN_FILE){
   const row=el(player,'div',null,'flex')
   const file=el(row,'input');file.type='file';file.accept='.ydk,text/plain';file.setAttribute('aria-label','Plik YDK z Twoją talią')
   file.onchange=async()=>{
     const f=file.files[0]
     if(!f)return
     if(f.size>200000){toast('Plik YDK ma najwyżej 200 KB.');return}
     try{s.text=await f.text();s.file=f.name;trainIssue='';content()}catch{toast('Nie udało się odczytać pliku.')}
   }
   el(row,'span',s.file?'Wczytano • '+s.file:'Nie wybrano pliku','muted')
 }
 const pictures=el(player,'div',null,'duelpictures')
 const mineDeck=library.get(s.rival)
 if(mineDeck){
   for(const id of [...new Set(mineDeck.deck.main)].slice(0,4))tile(pictures,id)
   trainCombos(player,mineDeck)
 }
 button(player,window.tcgToken?(s.rival===TRAIN_FILE&&!s.text?'Pobierz grafiki talii AI':'Pobierz grafiki obu talii'):'Wczytaj grafiki z dysku',trainArt,'plain')
 el(rules,'label','KTO ZACZYNA')
 const first=select(rules,TRAIN_FIRST,'Kto zaczyna pojedynek')
 first.value=s.first
 first.onchange=()=>{s.first=first.value;trainRemember()}
 el(rules,'p','Pierwszy gracz pomija dobieranie i Battle Phase w swojej pierwszej turze.','muted')
 if(edRuleset(s.rival===TRAIN_FILE?null:library.get(s.rival)||deck)==='genesys'){
   el(rules,'p','Zasady Genesys z Twojej talii dla obu stron: pole bez Extra Monster Zone i stref Pendulum.','muted')
   const off=edOffField(deck)
   if(off.length)el(rules,'p','⚠ Talia AI ma potwory Link lub Pendulum ('+off.length+': '+off.slice(0,3).map(nm).join(', ')+(off.length>3?'…':'')+'). W Genesys są zakazane, a bez Extra Monster Zone i stref Pendulum mogą nie działać. Pojedynek mimo to wystartuje.','err')
 }
 el(settings,'label','STRATEGIA AI')
 const p=trainProfile?.deck===deck?trainProfile:null
 const plan=select(settings,[['auto','Automatycznie'+(p?.pick?' (rozpoznano: '+p.pick.name+')':p?.failed?'':' (rozpoznawanie…)')],...(p?.strategies||[]).map(([id,name])=>[id,name])],'Strategia AI')
 if(s.strategy!=='auto'&&!p?.strategies?.some(x=>x[0]===s.strategy))s.strategy='auto'
 plan.value=s.strategy
 plan.onchange=()=>{s.strategy=plan.value;content()}
 const chosen=p?.strategies?.find(x=>x[0]===(s.strategy==='auto'?p.pick?.id:s.strategy))
 if(p?.pick)el(settings,'p',(s.strategy==='auto'?'Rozpoznano z profilu talii • '+p.pick.reason+'. ':'Wybór ręczny. Profil talii wskazuje: '+p.pick.name+'. ')+(chosen?chosen[1]+' • '+chosen[2]+'.':''),'muted')
 else el(settings,'p',p?.failed?'Nie udało się rozpoznać strategii ('+p.failed+'). AI rozpozna ją przy starcie gry.':'Strategia to zestaw wag i progów dobierany z profilu talii i jej biblioteki linii, bez reguł pod konkretne karty.','muted')
 el(settings,'label','POZIOM PRZESZUKIWANIA')
 const level=select(settings,TRAIN_LEVELS.map(([id,name])=>{const l=p?.levels?.find(x=>x[0]===id);return [id,name+(l?' • do '+l[2]+' rozgrywek na przeszukiwanie, limit '+((4000+l[3])/1000).toLocaleString('pl-PL')+' s myślenia na turę AI':'')]}),'Poziom przeszukiwania AI')
 level.value=s.level
 level.onchange=()=>{s.level=level.value;trainRemember()}
 el(settings,'label','ZIARNO ROZDANIA')
 const seed=el(settings,'input');seed.type='text';seed.inputMode='numeric';seed.placeholder='puste = losowe';seed.value=s.seed
 seed.className='trainseed';seed.setAttribute('aria-label','Ziarno rozdania, puste oznacza losowe')
 seed.oninput=()=>{s.seed=seed.value}
 el(settings,'p','To samo ziarno i te same talie dają te same ręce, więc rozdanie można powtórzyć.','muted')
 duelModes(box,null,true)
 const waiting=trainProfile?.deck===deck&&!!trainProfile.pending
 el(box,'p',trainBusy?'Wczytywanie silnika i bazy kart…':waiting?'Rozpoznawanie strategii z profilu talii…':'','muted trainstatus').setAttribute('role','status')
 if(trainIssue)el(box,'p',trainIssue,'err').setAttribute('role','alert')
 const bar=el(box,'div',null,'flex startbar')
 button(bar,'Start',()=>trainStart(),'primary trainfocus').disabled=trainBusy||waiting||trainLoading
 const last=trainLast()
 if(last&&!trainBusy)button(bar,'Zagraj jak ostatnio • '+last.names[1]+' kontra '+last.names[0],()=>trainAgain(last),'again').disabled=trainLoading
 const note=el(v,'details',null,'duelhelp')
 el(note,'summary','Zasady i ograniczenia wersji wstępnej')
 for(const t of ['To wersja wstępna i narzędzie treningowe. AI nie jest silnym przeciwnikiem, a zgodność z rulingami zależy od silnika i od tego, które jego pytania trening obsługuje. Pytanie bez obsługi dostaje najprostszą legalną odpowiedź z wpisem w przebiegu albo zatrzymuje grę z komunikatem.',
   'Gra toczy się do końca: LP 0, brak kart do dobrania, poddanie przyciskiem „Poddaj się” albo limit 40 tur, po którym gra kończy się bez rozstrzygnięcia. Kto zaczyna, gra turę 1 bez dobierania i bez Battle Phase.',
   'W swojej turze wybierasz z listy legalnych opcji silnika albo klikasz kartę na planszy. Gdy silnik pyta o strefę, wybierasz ją z listy albo klikasz wolną strefę z żółtą ramką. Wybór kilku kart naraz pokazuje najwyżej 48 kombinacji.',
   'Tura AI: linie z biblioteki dopasowane elastycznie (pomijają kroki, których nie da się już wykonać, mogą zacząć od środka) i sprawdzone w kopii pojedynku, potem przeszukiwanie od bieżącego stanu z oceną pojedynku (pole, LP obu stron, Twoje odkryte karty, przewaga kart, zabójstwo i obrona). AI powtarza oba kroki, dopóki coś poprawia ocenę, a na końcu gra Battle Phase według przeliczonego planu ataków. W End Phase swojej tury AI sprawdza w kopiach pojedynku swoje efekty opcjonalne (aktywować czy nie, którą kartę wskazać) i wybiera wariant z najlepszą oceną pola po turze, a gdy ocena nie rośnie, odmawia; linię „do końca tury” odtwarza razem z jej decyzjami End Phase. Limit czasu tury AI dotyczy czasu jego myślenia: animacje i czekanie na Twoją odpowiedź się do niego nie liczą.',
   'Strategia AI (Combo, Kontrola, Agresja / OTK, Midrange, Stun / floodgate) to zestaw wag i progów, bez reguł pod konkretne karty. Jest rozpoznawana z profilu talii i biblioteki linii albo wybierana ręcznie. Decyduje między innymi, kiedy AI atakuje, ile jest warta karta w ręce i od jakiej wartości Twojej aktywacji zużywa negację.',
   'W Twojej turze AI wycenia Twoją aktywację, przywołanie albo atak z tekstu karty i odpowiada dopiero powyżej progu strategii. Efekt musi pasować do sytuacji (na atak tylko taki, który go zatrzymuje), a do czterech razy na turę kopia pojedynku w silniku sprawdza, czy odpowiedź coś zmienia. Wycena pochodzi z tekstu, więc bywa błędna.',
   'Nie widzisz ręki, talii ani zakrytych kart AI, a AI nie zna Twojej ręki ani Twoich zakrytych kart, chyba że efekt karty każe którejś stronie grać z odkrytą ręką (wtedy silnik oznacza karty jako jawne i widać je, dopóki efekt działa). Extra Deck AI pokazuje tylko liczbę kart i karty już ujawnione. W symulacjach własnej tury AI zakłada, że użyjesz odkrytych kart (na polu, w cmentarzu, wśród wygnanych) w najgorszym dla niego momencie, a poza tym pasujesz; gdy to zmienia jego decyzję, w przebiegu pojawia się wpis „AI wabi negację…” albo „AI zmienia linię…”.'])el(note,'p',t)
}
// Wspólny stół: AI u góry w lustrzanym porządku (obrócone o 180°), gracz u dołu, pośrodku jeden rząd z dwiema wspólnymi
// Extra Monster Zone (boardColumn i boardShared z board-motion.js). Zakryte karty AI przychodzą z silnika bez kodu (0).
// spots: opcje gracza według miejsca karty. Kotwice stref dla warstwy animacji: strona (0 AI, 1 gracz):strefa[:numer];
// wspólna EMZ ma kotwicę właściciela (wolna: gracza) i alias drugiej strony, bo obie strony nazywają ją własną sekwencją.
// act: {run,text,title,pick} dla akcji w podglądzie stosu (pileOptions); bez act podgląd tylko zaznacza karty z opcją.
function trainBoard(parent,view,lp,spots,onSpot,act){
 const area=el(parent,'section',null,'board duel'),sides=[view.ai,view.you]
 area.setAttribute('aria-label','Stół pojedynku')
 const head=(p,text)=>{
   const row=el(area,'div',null,'row duelhead')
   el(row,'label',text)
   const life=el(row,'span',p?'LP • Ty ':'LP • AI ','duellp')
   el(life,'strong',lp[p]).dataset.lp=p
   return row
 }
 // Ręka AI: rewersy, a karty jawne według silnika jako odkryte kafelki (peek 1: efekt każe AI grać z odkrytą ręką,
 // peek 2: karta pokazana jednorazowo, „widziana” do opuszczenia ręki albo przetasowania).
 const shown=view.ai.cards||[],peek=view.ai.peek||[],bare=shown.filter(Boolean).length,forced=view.ai.hand>0&&peek.filter(x=>x===1).length===view.ai.hand
 const top=head(0,'RĘKA AI  ·  '+view.ai.hand)
 if(bare)el(top.querySelector('label'),'span',forced?'  ·  ODKRYTA':'  ·  WIDZIANE '+bare,'handflag')
 // Ręka AI mieści się w wierszu LP. Własny rząd dostaje tylko w całości odkryta, i to na komputerze: na telefonie zabrałby miejsce pytaniu.
 const wide=forced&&!matchMedia('(max-width:730px)').matches
 const backs=el(wide?area:top,'div',null,'foecards'+(wide?' open':''))
 if(!wide)top.insertBefore(backs,top.querySelector('.duellp'))
 backs.dataset.zone='0:2'
 if(bare)backs.setAttribute('aria-label','Ręka AI • kart: '+view.ai.hand+' • jawne: '+bare)
 else{backs.setAttribute('role','img');backs.setAttribute('aria-label','Ręka AI • zakryte karty: '+view.ai.hand)}
 for(let i=0;i<view.ai.hand;i++){
   if(!shown[i]){const b=el(backs,'span',null,'slot trainback foecard');if(bare)b.title='Zakryta karta w ręce AI';continue}
   const t=tile(backs,shown[i])
   t.classList.add('foeopen')
   t.title+=peek[i]===2?' · w ręce AI · widziana (AI ją pokazało)':' · w ręce AI · odkryta efektem karty'
   t.setAttribute('aria-label',t.title)
   if(peek[i]===2)el(t,'b','WIDZIANA','seen')
 }
 if(!view.ai.hand)el(backs,'span','Brak kart w ręce','muted')
 if(forced)el(area,'p','Efekt karty każe AI grać z odkrytą ręką: widzisz jego karty, dopóki ten efekt działa.','muted handnote foenote').setAttribute('role','status')
 const grid=el(area,'div',null,'boardgrid')
 const mark=(n,p,loc,seq)=>{
   const key=p+':'+loc+':'+seq,list=spots?.get(key)
   if(!list)return
   n.classList.add('pick')
   n.dataset.spot=key
   n.title+=' · kliknij, aby zobaczyć opcje tej karty ('+list.length+')'
   n.setAttribute('aria-label',n.title)
   n.setAttribute('aria-description','Wybierz kartę, a następnie akcję. Esc zamyka wybór.')
   // Przy pytaniu cyfra wybiera opcję z listy, więc karta w ręce nie podaje wtedy swojego numeru.
   if(p===1&&loc===2&&seq<9&&duelCommand(trainGame?.state)){n.setAttribute('aria-keyshortcuts',String(seq+1));n.title+=' · klawisz '+(seq+1)}
   n.onclick=()=>{if(n.dataset.id)cardInfo(Number(n.dataset.id),null,true);onSpot(key,n)}
 }
 // shared: wpis boardShared dla wspólnej EMZ. Wolna strefa jest przyciskiem tylko wtedy, gdy silnik ją teraz oferuje.
 const slot=(p,loc,seq,row,label,shared)=>{
   const data=(loc===4?sides[p].m:sides[p].s)[seq],key=p+':'+loc+':'+seq,mine=p===1
   const free=data?null:(shared?[shared.keys[1],shared.keys[0]]:[key]).find(k=>spots?.has(k))
   let n
   if(free){
     n=button(grid,label,()=>onSpot(free),'slot pick trainzone')
     n.title='Wolna strefa '+label+(shared?' (wspólna Extra Monster Zone)':mine?'':' na polu AI')+' · kliknij, aby położyć tu kartę'
     n.setAttribute('aria-label',n.title)
   }else if(!data){
     n=el(grid,'div',label,'slot')
     if(shared)n.title='Wspólna Extra Monster Zone '+(shared.slot+1)
   }else if(data[0]){
     n=tile(grid,data[0],data[1],loc)
     // Karta AI leży do góry nogami; w obronie obraca się w drugą stronę niż karta gracza.
     if(!mine){n.classList.add('foe');if(!n.classList.contains('def'))n.classList.add('turned')}
   }else{
     const flat=boardPose(data[1],loc).def,live=spots?.has(key)
     n=el(grid,live?'button':'div','SET','slot trainback foe'+(flat?' def':''));n.title='Zakryta karta AI'+(flat?' · w obronie':'')
     if(!live)n.setAttribute('role','img')
     n.setAttribute('aria-label',n.title)
   }
   if(shared){
     n.classList.add('shared')
     n.dataset.alias=shared.keys[1-p]
     if(data){
       // Potwór we wspólnej strefie jest pokazany raz: ramka w kolorze strony i znacznik właściciela.
       n.classList.add(mine?'you':'ai')
       el(n,'b',mine?'TY':'AI','side')
       n.title+=mine?' · Twój potwór w Extra Monster Zone':' · potwór AI w Extra Monster Zone'
       n.setAttribute('aria-label',n.title)
     }
   }
   if(data)mark(n,p,loc,seq)
   n.style.gridColumn=loc===8&&seq===5?(mine?1:7):boardColumn(p,seq)+2
   n.style.gridRow=row
   n.dataset.zone=key
   // Statystyki tylko dla odkrytej karty: zakryta karta AI nie ma ich w danych, a własnej zakrytej nie pokazujemy.
   if(data?.[0])statStrip(n,(loc===4?sides[p].st?.m:sides[p].st?.s)?.[seq],data[1])
 }
 // Karty stosu z legalną opcją silnika (spots: strona:strefa:numer, kod karty), z akcjami w podglądzie (act: ta sama odpowiedź
 // co na liście opcji). Zakryta karta AI (0) nie trafia do podglądu, więc nie dostaje ani akcji, ani zaznaczenia.
 const live=(p,loc,ids)=>{
   const opts=[...spots||[]].flatMap(([key,list])=>list.map(o=>({o,raw:o.raw,label:o.label,at:[...key.split(':').map(Number),o.code]})))
   const cards=pileCards(ids,opts,x=>x.at,p,loc,id=>cardOf(id)?.type||0).map(x=>({...x,acts:x.acts.map(a=>({...a,option:a.option.o}))}))
   return {cards,...act?pileOptions(cards,act):{marks:pileOptions(cards,{run:()=>{},text:()=>''}).marks},...act?.pick?{pick:act.pick}:{}}
 }
 const note=x=>x.pick?'Zaznacz karty tutaj albo na liście obok, potem zatwierdź wybór.':x.acts?.size?'Akcja przy karcie działa tak samo jak wybór tej opcji z listy obok.':null
 const stack=(p,col,row,short,title,ids)=>{
   const loc=short==='GY'?16:32,x=live(p,loc,ids),known=x.cards.map(c=>c.id),marks=x.marks
   const b=button(grid,short+'\n'+ids.length,()=>pile(title+(known.length<ids.length?' • zakryte '+(ids.length-known.length):''),known,{...x,note:note(x)}),'slot pile'+(marks.size?' live':''))
   b.title=title+' • '+ids.length+' • kliknij, aby zobaczyć karty';b.setAttribute('aria-label',b.title)
   b.style.gridColumn=col;b.style.gridRow=row
   b.dataset.zone=p+':'+loc;b.dataset.pre=short+'\n'
 }
 // Extra Deck: własny jest jawny dla gracza (karty z legalnym przywołaniem zaznaczone); Extra Deck AI jest niejawny,
 // więc podgląd pokazuje liczbę kart i tylko te karty, które AI już ujawniło w tej grze (view.ai.xseen).
 const extra=(p,col,row)=>{
   const n=sides[p].extra,x=p?live(1,64,sides[1].x||[]):{marks:new Map()},marks=x.marks,seen=sides[0].xseen||[]
   const b=button(grid,'EXTRA\n'+n,()=>p?pile('Extra Deck • Twój',sides[1].x||[],{...x,note:note(x)||(marks.size?'Zaznaczone karty silnik pozwala teraz przywołać. Wybierz przywołanie z listy opcji.':'Silnik nie pozwala teraz przywołać żadnej z tych kart.'),empty:'Extra Deck jest pusty.'})
     :pile('Extra Deck • AI • kart '+n+' • ujawnione',seen,{note:'Extra Deck AI jest niejawny: widzisz liczbę kart ('+n+') i tylko te karty, które AI już pokazało w tej grze (przywołane, na cmentarzu albo wygnane).',empty:'AI nie ujawniło jeszcze żadnej karty z Extra Decku.'}),'slot pile'+(marks.size?' live':''))
   b.title=(p?'Extra Deck • Twój • '+n+(marks.size?' • do przywołania teraz: '+marks.size:''):'Extra Deck • AI • '+n+' • ujawnione: '+seen.length)+' • kliknij, aby zobaczyć karty';b.setAttribute('aria-label',b.title)
   b.style.gridColumn=col;b.style.gridRow=row
   b.dataset.zone=p+':64';b.dataset.pre='EXTRA\n'
 }
 // Talia: sam licznik.
 const heap=(p,col,row,short,title,n,loc)=>{
   const d=el(grid,'div',short+'\n'+n,'slot pile heap')
   d.title=title+' • '+n;d.setAttribute('role','img');d.setAttribute('aria-label',d.title)
   d.style.gridColumn=col;d.style.gridRow=row
   d.dataset.zone=p+':'+loc;d.dataset.pre=short+'\n'
 }
 // Rzędy od góry: S/T AI, potwory AI, wspólne EMZ i wygnane, potwory gracza, S/T gracza. Field i Extra Deck każdej strony
 // leżą po jej lewej ręce, cmentarz, talia i wygnane po prawej, więc stosy AI stoją po przekątnej względem stosów gracza.
 const side=p=>{
   const mrow=p?4:2,srow=p?5:1,near=p?1:7,far=p?7:1,who=p?'Twoje':'AI'
   for(let j=0;j<5;j++){slot(p,4,j,mrow,'M'+(j+1));slot(p,8,j,srow,'S/T '+(j+1))}
   slot(p,8,5,mrow,'FIELD')
   extra(p,near,srow)
   heap(p,far,srow,'DECK','Talia • '+who,sides[p].deck,1)
   stack(p,far,mrow,'GY','Cmentarz • '+who,sides[p].grave)
   stack(p,far,3,'OUT','Wygnane • '+who,sides[p].banished)
 }
 side(0)
 // Genesys: bez wspólnych Extra Monster Zone (silnik ich nie tworzy), w środkowym rzędzie zostają same stosy wygnanych.
 if(trainGame?.ruleset!=='genesys')for(const z of boardShared(sides))slot(z.owner??1,4,z.seq??boardShareSeq(1,z.slot),3,'EX '+(z.slot+1),z)
 side(1)
 // Pojedyncza jawna karta (np. właśnie aktywowana z ręki) to jeszcze nie odkryta ręka.
 const open=view.you.open||[],bared=view.you.cards.length>0&&view.you.cards.every((_,i)=>open[i])
 head(1,'TWOJA RĘKA  ·  '+view.you.cards.length+(bared?'  ·  ODKRYTA DLA AI':''))
 if(bared)el(area,'p','Twoja ręka jest odkryta: AI widzi wszystkie jej karty.','handnote bared').setAttribute('role','status')
 const hand=el(area,'div',null,'rowcards'+(bared?' bared':''))
 hand.dataset.zone='1:2'
 if(!view.you.cards.length)el(hand,'span','Brak kart w ręce','muted')
 view.you.cards.forEach((id,i)=>{const t=tile(hand,id);t.dataset.zone='1:2:'+i;mark(t,1,2,i)})
 linkArrows(area,1)
 return area
}
// Pasek w nagłówku strony: numer tury, czyja tura i fazy. Punkty życia stoją na stole przy rękach; bez stołu zostają w pasku.
function trainBar(g){
 const i=g.info,head=document.querySelector('header')
 head.querySelector('.trainbar')?.remove()
 const bar=el(head,'div',null,'trainbar')
 head.insertBefore(bar,head.querySelector('.headtools'))
 const state=el(bar,'span',null,'turnstate')
 state.setAttribute('role','status')
 if(g.over){
   el(state,'strong',i.end==='surrender'?'Poddanie':i.winner!=null?'Koniec pojedynku':i.end==='turn-limit'?'Limit tur':'Gra zatrzymana')
   el(state,'span','Tura '+Math.min(i.turn,i.turns))
 }else{
   el(state,'strong','Tura '+i.turn+' • '+(trainMine(i.turn)?'Twoja':'AI'))
   el(state,'span',TRAIN_PHASE[i.phase]||'początek tury','phasename')
   duelPhaseBar(bar,g)
 }
 if(g.view)return
 const lp=el(bar,'span','LP • Ty ')
 el(lp,'span',i.lp[1]).dataset.lp=1;lp.append(' · AI ');el(lp,'span',i.lp[0]).dataset.lp=0
}
// Karta w zdaniu: przycisk z nazwą, a zakryta karta bez kodu jako tekst.
function trainCard1(text,id,hidden='zakryta karta',block){
 if(!id){text.append(hidden);return}
 button(text,nm(id),()=>cardInfo(id,block),'plain stepcard').title='Pokaż kartę'
}
function trainRow(parent,e,i){
 const kind=duelLogKind(e),part=['part','target','refuse'].includes(kind)
 const row=el(parent,'div',null,'manualstep'+(e.rival?' trainrival':'')+(part?' logpart':'')+(kind==='fight'||kind==='lp'?' logfight':''))
 row.dataset.row=i
 const line=el(row,'div',null,'action step'),text=el(line,'span')
 // Negacja: czyj efekt przepadł i (gdy silnik to wskazał) która karta go zanegowała.
 if(kind==='negate'){
   const whose=p=>p===1?'Twoja karta ':'karta AI ',what=e.stop==='activation'?'aktywacja zanegowana':'efekt zanegowany'
   text.append(e.sides[0]===1?'Twoja karta ':'Karta AI ')
   trainCard1(text,e.codes[0]);text.append(': '+what)
   if(e.codes[1]){text.append(' przez: '+whose(e.sides[1]));trainCard1(text,e.codes[1])}
   row.classList.add('logstop')
   return row
 }
 if(kind==='fight'){
   const f=e.fight,stat=x=>x.pos&5||x.atk==null?x.atk==null?'':' ('+x.atk+')':' (obrona '+x.def+')'
   text.append((f.by===1?'Ty':'AI')+' • Atak · ')
   trainCard1(text,f.a.c);text.append(stat(f.a)+' → ')
   if(f.t){trainCard1(text,f.t.c,'zakryty potwór');text.append(f.t.c?stat(f.t):'')}
   else text.append('bezpośrednio')
   const result=duelFightResult(f,e.done||trainGame?.over)
   if(result)el(line,'small',result,'logresult')
   row.classList.toggle('loghurt',!!f.lp?.some(x=>x.p===1&&x.d<0))
   return row
 }
 if(kind==='lp'){
   const x=e.lp
   text.append(duelLife(x))
   if(e.codes?.[0]){text.append(x.k==='cost'?' • koszt: ':' • przez: ');trainCard1(text,e.codes[0])}
   row.classList.toggle('loghurt',x.p===1&&x.d<0)
   return row
 }
 // Przebieg czytamy z perspektywy gracza: w ruchach AI karta gracza to „Twoja”, a nie „rywala”.
 // Zgoda na efekt wyzwalany to jego aktywacja, więc brzmi tak samo jak każda inna.
 const used=e.note?.k==='y'&&e.note.a&&e.note.c&&!e.note.g
 const x=explainStep(e.label,kind==='target'?{...e.note,aim:1}:used?{...e.note,k:'a'}:e.note,trainCard,130,!e.rival)
 const noted=e.note&&e.note.k!=='x'
 // Deklaracja nazwy przez AI jest jawna dla obu stron: wpis mówi wprost, co AI zadeklarowało.
 const said=!e.rival&&e.declared
 if(said){text.append('AI deklaruje · ');trainCard1(text,said)}
 else if(!part&&kind!=='plan')text.append(e.rival?'Ty • ':'AI • ')
 if(said){}
 else if(e.rival&&!noted&&e.codes?.length){
   text.append(e.label.split(' · ')[0]+' · ')
   e.codes.forEach((id,n)=>{if(n)text.append(' + ');trainCard1(text,id)})
 }else for(const p of x.parts){
   if(typeof p==='string'||!p.id){text.append(x.local?(p.t??p).replace('„'+x.local[0]+'”',x.local[1]):p.t??p);continue}
   trainCard1(text,p.id,'',p.b)
 }
 trStep(text,x,e.note)
 if(e.against){
   text.append(' • odpowiedź na ');trainCard1(text,e.against)
   if(e.why)text.append(' ('+e.why+')')
 }
 // Część zagrania stoi pod nim, więc jego nazwy nie trzeba powtarzać w każdym wierszu.
 if(x.why&&!part)el(line,'small',x.why,'stepwhy')
 else if(x.why)row.title=x.why
 if(e.drafted)el(row,'span','sprawdzone warianty: '+e.runs,'chip').title='AI zaplanowało turę, rozgrywając na próbę tyle wariantów od bieżącego stanu, zaczynając od najlepszych linii z biblioteki. Po Twojej odpowiedzi liczy plan od nowa'
 else if(e.scan)el(row,'span','odkryta ręka','chip').title='Efekt karty AI każe Ci grać z odkrytą ręką, więc AI widzi dokładnie te karty, które gra pokazuje jako odkryte. Zakrytych kart, talii ani kart, które dopiero dobierzesz, nadal nie zna'
 else if(e.thought)el(row,'span','jawne karty','chip').title='AI zmieniło decyzję, bo założyło, że użyjesz odkrytej karty w najgorszym dla niego momencie. Nie zna Twojej ręki ani zakrytych kart'
 else if(e.system)el(row,'span','odpowiedź automatyczna','chip').title='Trening nie obsługuje jeszcze tego pytania, więc wybrał najprostszą dozwoloną odpowiedź'
 else if(e.recap)el(row,'span','po grze','chip').title='Liczba interakcji pochodzi z pełnego pola AI, także z kart zakrytych i z ręki, dlatego w trakcie gry jej nie widać'
 return row
}
let trainFights=false
// Przebieg po turach: bieżąca i poprzednia są rozwinięte, w nagłówku bilans LP. Plany AI i odmowy efektów są pod rozwinięciem.
function trainTrail(trail,g){
 const open=g.logOpen??={},turns=[...new Set(g.log.map(e=>e.turn))],tally=new Map(duelTally(g.log).turns.map(t=>[t.turn,t]))
 const filter=el(trail,'div',null,'logfilter')
 filter.setAttribute('role','group');filter.setAttribute('aria-label','Co pokazać w przebiegu')
 const set=on=>{
   trainFights=on;trail.classList.toggle('onlyfights',on)
   for(const [i,b] of [...filter.children].entries())b.setAttribute('aria-pressed',String(!!i===on))
   trail.scrollTop=trail.scrollHeight
 }
 button(filter,'Wszystko',()=>set(false));button(filter,'Walka i LP',()=>set(true))
 for(const turn of turns){
   const list=g.log.map((e,i)=>[e,i]).filter(([e])=>e.turn===turn),kinds=list.map(([e])=>duelLogKind(e))
   const box=el(trail,'details',null,'logturn'),head=el(box,'summary'),sum=tally.get(turn)
   box.open=open[turn]??turn>=g.info.turn-1
   box.addEventListener('toggle',()=>{if(box.isConnected)open[turn]=box.open})
   el(head,'strong','Tura '+turn+' • '+(trainMine(turn)?'Twoja':'AI'))
   const plays=kinds.filter(k=>k==='play').length,fights=kinds.filter(k=>k==='fight').length
   el(head,'span',[plays?duelPlural(plays,'zagranie','zagrania','zagrań'):'',fights?duelPlural(fights,'atak','ataki','ataków'):''].filter(Boolean).join(' · '),'logcount')
   for(const p of [1,0])if(sum?.d[p])el(head,'span',(p?'Ty ':'AI ')+(sum.d[p]<0?'−':'+')+Math.abs(sum.d[p])+' LP → '+sum.lp[p],'loglp'+(p&&sum.d[p]<0?' loghurt':''))
   let fold=null
   for(const [n,[e,i]] of list.entries()){
     const kind=kinds[n]
     if(kind==='skip'||e.recap&&!g.over)continue
     if(kind!=='plan'&&kind!=='refuse'){trainRow(box,e,i);continue}
     if(!fold){fold=document.createElement('details');fold.className='logplan';el(fold,'summary',trainMine(turn)?'Pominięte efekty':'Jak AI to zaplanowało')}
     trainRow(fold,e,i)
   }
   if(fold)box.append(fold)
   if(g.over)for(const l of trainMine(turn)?[]:g.lines.filter(l=>l.turn===turn)){
     if(!fold){fold=el(box,'details',null,'logplan');el(fold,'summary','Jak AI to zaplanowało')}
     el(fold,'p',trainLabel(l)+' • '+l.executed+' z '+l.total+' decyzji','muted')
   }
 }
 set(trainFights)
}
// Co złego spotkało gracza od jego ostatniej odpowiedzi: negacja albo strata LP, jednym zdaniem nad pytaniem.
function trainNews(ask,g){
 if(g.other)return
 const e=duelNews(g.log,g.seen||0)
 // Na początku Twojej tury straty LP podaje już skrót „Po turze AI”.
 if(!e||!e.negate&&trainFresh(g))return
 const p=el(ask,'p',null,'asknews')
 if(e.negate)p.append('Twoja karta '+nm(e.codes[0])+': '+(e.stop==='activation'?'aktywacja zanegowana':'efekt zanegowany')+(e.codes[1]?' ('+nm(e.codes[1])+')':''))
 else p.append((e.fight?.lp||[e.lp]).filter(x=>x.p===1).map(x=>duelLife(x)).join(', ')+(e.fight?' • atak '+(e.fight.a.c?nm(e.fight.a.c):'zakrytego potwora'):e.codes?.[0]?' • '+nm(e.codes[0]):''))
 p.title=p.textContent
}
// Twoja tura po turze AI, jeszcze bez Twojego zagrania.
const trainFresh=g=>!g.other&&!!g.view&&g.info.turn>=2&&trainMine(g.info.turn)&&g.state.prompt==='SELECT_IDLECMD'&&!g.log.some(e=>e.rival&&e.turn===g.info.turn)
// Początek Twojej tury po turze AI: co stoi, co może przerwać i czego nie widać. Znika po pierwszym zagraniu.
function trainAfter(ask,g){
 const turn=g.info.turn
 if(!trainFresh(g))return
 const x=duelAftermath(g.view,cardOf,boardEffects),best=Math.max(-1,...x.monsters.map(m=>m.atk??-1)),down=x.down.m+x.down.s
 const lost=duelTally(g.log).turns.find(t=>t.turn===turn-1)?.d[1]||0
 const box=el(ask,'details',null,'askafter')
 box.open=!!g.afterOpen
 box.ontoggle=()=>{if(box.isConnected)g.afterOpen=box.open}
 el(box,'summary','Po turze AI: '+[lost?'Ty '+(lost<0?'−':'+')+Math.abs(lost)+' LP':'',x.monsters.length?duelPlural(x.monsters.length,'potwór','potwory','potworów')+(best>=0?' (do '+best+' ATK)':''):'brak odkrytych potworów',x.threats.length?duelPlural(x.threats.length,'karta może','karty mogą','kart może')+' przerwać':'',down?duelPlural(down,'zakryta','zakryte','zakrytych'):''].filter(Boolean).join(' · '))
 const row=(label,ids,none,more=()=>'')=>{
   const p=el(box,'p');el(p,'strong',label+' ')
   ids.forEach((id,i)=>{if(i)p.append(', ');trainCard1(p,id);p.append(more(i))})
   if(!ids.length)p.append(none)
 }
 row('Stoi:',[...x.monsters.map(m=>m.id),...x.spells],'nic odkrytego',i=>x.monsters[i]?.atk!=null?' ('+x.monsters[i].atk+')':'')
 row('Może przerwać:',x.threats.map(t=>t.id),'żadna z jawnych kart',i=>' ('+x.threats[i].kinds.join(', ')+')')
 const p=el(box,'p');el(p,'strong','Nie widać: ')
 p.append([down?duelPlural(down,'zakryta karta','zakryte karty','zakrytych kart')+' na polu':'',x.hand-x.known.length>0?duelPlural(x.hand-x.known.length,'karta','karty','kart')+' w ręce AI':''].filter(Boolean).join(', ')||'wszystko jest jawne')
}
function trainTable(){
 const g=trainGame,s=g.state,stage=el(v,'div',null,'stage'),turn=g.info.turn,own=trainMine(turn)
 const answer=(o,place,attackTarget)=>{
   if(trainBusy||trainGame!==g)return
   // Odpowiedź z panelu też liczy się jako pokazane pytanie (duelChance).
   if(ask0&&!duelWillSkip(g))duelMeet(s,duelKey(g),duelMet)
   g.seen=g.log.length
   v.querySelector('.dueldecision')?.close()
   v.querySelector('.duel')?.stopDrag?.()
   trainFocus=null;v.querySelector('.duelmenu')?.remove()
   const single=!trainAuto&&g.single
   trainSend(o.id==null&&o.set?{op:'answerSet',indicies:o.set,single}:{op:'answer',id:o.id,single,attackTarget},true,place)
 }
 const work=el(stage,'div',null,'manualwork trainlock')
 const left=el(work,'div',null,'boardcol')
 // Klik ma tę samą ochronę co klawisze (te wołają click() już po sprawdzeniu, więc nie są isTrusted).
 work.addEventListener('click',e=>{
   const hit=e.target.closest('.manualask button,.dueldecision button,.duelmenu button'+(duelCommand(s)?'':',.duel .pick'))
   if(e.isTrusted&&hit&&!hit.closest('.duelcontext,.duelchain,.rowname')&&!hit.matches('.motionskip')&&trainEarly()){e.preventDefault();e.stopPropagation()}
 },true)
 const spots=new Map(),held=duelHeld(g),ask0=!g.over&&!held&&s.status==='reaction',multi=ask0&&s.multi
 let picker=null
 // Wybór kilku kart: każda karta z pytania na planszy zaznacza się i odznacza (pick: indeks karty), zakryta karta AI tylko po strefie.
 if(multi)for(const c of multi.cards)spots.set(c.at.join(':'),[{label:'Wybierz',raw:'Wybierz',pick:c.i}])
 else if(ask0)for(const o of s.options)if(o.at){
   const key=o.at.join(':')
   if(!spots.has(key))spots.set(key,[])
   spots.get(key).push(o)
 }
 if(multi||trainFocus&&!spots.has(trainFocus))trainFocus=null
 let fill=null
 // Opis opcji na liście i przy akcji w podglądzie stosu (ten sam tekst).
 const optText=o=>o.pass?'Pas • nie reaguj':o.label.startsWith('Set potwora')?o.label:(o.note?.k==='y'?(o.note.a?'Tak • ':'Nie • '):'')+((o.note?explainStep(o.label,o.note,trainCard,150).text:null)||o.label)
 trainBar(g)
 if(g.view){
   const on=(key,anchor)=>{
     if(trainBusy)return
     const menu=work.querySelector('.duelmenu'),phone=matchMedia('(max-width:730px)').matches
     if(menu&&trainFocus===key){menu.dismiss();return}
     menu?.remove()
     if(multi){const c=spots.get(key)?.[0];if(c)picker?.toggle(c.pick);return}
     // Wolna strefa to jedna gotowa odpowiedź, więc kliknięcie od razu ją wysyła.
     const zone=spots.get(key)
     if(zone?.length===1&&zone[0].zone){answer(zone[0]);return}
     // Na telefonie karta z pytania wskazuje swoją opcję w panelu.
     const option=phone&&!duelCommand(s)&&panel.querySelector('.decisionoption[data-at="'+key+'"]')
     if(option){turnPane('ask');option.scrollIntoView({block:'nearest'});option.focus({preventScroll:true});return}
     trainFocus=trainFocus===key?null:key;fill?.()
     // Na telefonie akcje karty są w panelu tuż pod stołem, więc menu nie zasłania pola.
     if(trainFocus&&duelCommand(s)&&phone){turnPane('ask');ask.scrollTop=0;return}
     if(trainFocus&&anchor)trainMenu(anchor,zone,answer,()=>{trainFocus=null;fill?.()})
   }
   // Akcja przy karcie w podglądzie stosu: ta sama opcja i ta sama ścieżka answer(id) co klik na liście; przy wyborze kilku kart
   // zaznaczanie z tym samym licznikiem i „Zatwierdź” (wspólny stan z panelem).
   const act=ask0?{run:o=>answer(o),text:optText,title:o=>o.note?explainStep(o.label,o.note,trainCard,150).detail.join('\n'):'',
     ...(multi?{pick:{toggle:i=>picker?.toggle(i),box:(parent,change)=>pickBox(parent,s,multi,s.options,{confirm:(o,set)=>{close();answer(o||{set})},free:pickFree(multi),freeText:TRAIN_FREE,change})}}:{})}:null
   const field=trainBoard(left,g.view,g.info.lp,spots,on,act)
   // Wybór kart ma inny znak niż karty, którymi można zagrać.
   field.classList.toggle('choosing',!!ask0&&!duelCommand(s)&&!duelZones(s)&&s.prompt!=='SELECT_CHAIN')
   if(ask0&&duelCommand(s))duelDrag(field,work,g,spots,answer)
   let previewTimer
   field.onpointerover=e=>{
     const card=e.target.closest('.tile[data-id]')
     if(!card||card.contains(e.relatedTarget)||e.pointerType!=='mouse'||!matchMedia('(min-width:1031px)').matches)return
     clearTimeout(previewTimer)
     previewTimer=setTimeout(()=>{
       if(!trainFocus&&card.isConnected&&card.matches(':hover')&&!$('modal').open&&!trainBusy&&picked!==+card.dataset.id)
         cardInfo(+card.dataset.id,null,true)
     },180)
   }
   if(ask0&&duelZones(s))el(left,'p',s.options.some(o=>o.zone)?'Strefy z żółtą ramką są wolne. Kliknij strefę albo wybierz ją z listy.':'Efekt obejmuje kilka stref naraz. Wybierz zestaw z listy.','muted')
   else if(field.querySelector('.aimable'))el(left,'p','Przeciągnij potwora na podświetloną kartę lub LP rywala · Esc anuluje','muted')
   else if(multi&&field.querySelector('.pick'))el(left,'p','Karty z przerywaną ramką możesz zaznaczać i odznaczać także na planszy, potem zatwierdź wybór.','muted')
   else if(!multi&&spots.size&&!s.options.every(o=>o.note?.k==='y'))el(left,'p',duelCommand(s)?'Przeciągnij kartę z ręki lub wybierz ją klawiszem 1–9 · Esc anuluje':'Wybierz kartę'+(duelPass(s)?' · Spacja pasuje':''),'muted')
 }
 // Pytanie przewija się w środku panelu, a przyciski pasu, faz i zatwierdzania stoją stale pod nim.
 const panel=el(work,'section',null,'box manualask'),ask=el(panel,'div',null,'askbody'),below=el(panel,'div',null,'askmore'),foot=el(panel,'div',null,'phaseactions')
 panel.setAttribute('aria-label','Decyzja')
 const context=el(ask,'details',null,'duelcontext')
 context.open=trainMore||trainYield
 context.ontoggle=()=>{if(context.isConnected&&trainPane!=='more')trainMore=context.open}
 el(context,'summary','Opcje gry, animacje i szczegóły rozdania')
 el(context,'p','Ty • '+g.rival+'   /   AI • '+deck.title,'muted')
 motionControl(context)
 el(context,'span',(g.over?'KONIEC GRY':own?'TWOJA TURA '+turn:'TURA '+turn+' AI')+'  ·  WERSJA WSTĘPNA  ·  ZIARNO '+g.seed,'tag')
 el(context,'p','Strategia AI • '+g.info.strategy.name+(g.info.strategy.auto?' (rozpoznana automatycznie)':' (wybrana ręcznie)'),'muted')
 const banner=text=>el(el(context,'p',null,'trainline'),'strong',text)
 if(!g.over&&!own){
   // Linie z tej tury AI; wcześniejsze tury są w przebiegu i w podsumowaniu.
   const lines=g.lines.filter(l=>l.turn===turn),now=lines.at(-1),live=now&&!now.end
   for(const l of lines.slice(0,live?-1:undefined))el(context,'p',(l.plan?(l.end==='complete'?'AI zagrało ':'AI zeszło z planu: '):(l.end==='complete'?'AI zagrało linię: ':'AI zeszło z linii: '))+trainLabel(l)+' • po '+l.executed+' z '+l.total+' decyzji • '+(TRAIN_END[l.end]||'plan przestał pasować do sytuacji na polu'),'muted')
   if(live)banner((now.plan?'AI gra ':'AI gra linię: ')+trainLabel(now)+' • wykonano '+now.executed+' z '+now.total+' decyzji')
   else banner(lines.length?'AI gra dalej poza planem i linią: przeszukuje zagrania od bieżącego stanu, potem broni się albo atakuje i kończy turę.':(g.count?'':'Biblioteka talii AI nie ma linii z zapisem decyzji. ')+'AI zaczyna turę: planuje ją na całej ręce albo, gdy pole już stoi, dobiera linie i przeszukuje zagrania od bieżącego stanu, potem broni się albo atakuje i kończy turę.')
 }else if(!g.over){
   const used=g.replies.filter(r=>r.turn===turn)
   el(context,'p','Reakcje AI w tej turze • '+(used.length?used.map(r=>nm(r.code)+' ('+r.kind+') na '+nm(r.against)).join(' · '):'jeszcze żadnej'),'muted')
 }
 if(g.over)trainSummary(ask,foot)
 else if(s.status==='reaction'){
   if(held)el(ask,'h2',own?'Zagranie w toku…':(g.other||'AI')+' gra dalej…','asktitle').tabIndex=-1
   else{
    const about=duelAsk(g)
    trainNews(ask,g)
    const idle=s.prompt==='SELECT_BATTLECMD'&&!s.options.some(o=>o.at)
    el(ask,'h2',idle?'Żaden potwór nie może teraz atakować':about.title,'asktitle').tabIndex=-1
    if(trainIssue)el(ask,'p',trainIssue,'err').setAttribute('role','alert')
    if(about.sub)el(ask,'p',about.sub,'muted asksub')
    if(about.about)trDescription(el(ask,'p',about.about,'decisioncommon'),about.card,about.block)
    if(s.chain.length){
      const chain=el(ask,'div',null,'duelchain')
      s.chain.forEach((card,i)=>{
        const label='CL'+(i+1)+' · '+(card.player?'Ty':'AI')+' · '
        if(card.code)button(chain,label+nm(card.code),()=>cardInfo(card.code),'plain')
        else el(chain,'span',label+'Zakryta karta')
        // Ogniwa rozpatrują się od ostatniego: zaznaczone jest to, które jest teraz w toku.
        if(s.solving){
          const now=i===s.solving-1
          chain.lastChild.classList.toggle('now',now);chain.lastChild.classList.toggle('done',i>=s.solving)
          if(now)chain.lastChild.append(' · teraz')
        }
      })
    }
    else if(!own&&!about.sub&&(s.prompt!=='SELECT_CHAIN'||duelPass(s)))el(ask,'p',s.prompt==='SELECT_CHAIN'?'Możesz aktywować efekt albo spasować.':'Silnik prosi o wybór do Twojego efektu.','askhint')
    const direct=s.options.filter(o=>o.pass||duelPhaseMove(o))
    if(own&&s.prompt==='SELECT_IDLECMD')trainSummon=s.options.some(o=>/^Normal Summon · /.test(o.label))?turn:0
    const unused=duelLeft(s,g.view?.you.m,trainSummon===turn)
    for(const o of direct){
      // Koniec tury z niewykorzystanym atakiem albo Normal Summon wymaga drugiego kliknięcia.
      const move=duelPhaseMove(o)
      let sure=!unused.length||move?.to!=='EP',warned=-1e9
      const b=button(foot,o.pass?'Pas':move.text,()=>{
        // Drugi klik dwukliku nie jest potwierdzeniem.
        if(performance.now()-warned<400)return
        if(sure){answer(o);return}
        sure=true;warned=performance.now()
        turnPane('ask')
        b.textContent='Zakończ mimo to';b.classList.add('trainyield')
        el(foot,'p','Możesz jeszcze '+unused.join(' i ')+'.','endnote').setAttribute('role','status')
      },o.pass?'pass':move.to==='EP'?'phase endturn':'phase')
      if(o.pass){b.setAttribute('aria-keyshortcuts','Space P');el(b,'kbd','Spacja').setAttribute('aria-hidden','true');duelHush(foot,g,answer)}
      else{
        b.dataset.phase=move.to;b.title=o.label+' · klawisz '+move.key
        b.setAttribute('aria-keyshortcuts',move.key)
        el(b,'kbd',move.key).setAttribute('aria-hidden','true')
      }
    }
    duelFinish(foot,s,answer)
    if(own&&s.prompt==='SELECT_IDLECMD')trainAfter(ask,g)
    if(own&&s.prompt==='SELECT_IDLECMD'&&g.comboHand)trainCombos(ask,library.get(trainSetup.rival),g.comboHand)
    const opts=el(ask,'div',null,'manualopts')
    const point=key=>{trainFocus=key;fill(true)}
    fill=focus=>{
      opts.replaceChildren()
      if(multi){
        // Zestaw z listy idzie tą samą ścieżką answer(id) co kliknięcie gotowego zestawu; zestaw spoza uciętej listy jako indeksy kart.
        picker=pickBox(opts,s,multi,s.options,{confirm:(o,set)=>answer(o||{set}),free:pickFree(multi),freeText:TRAIN_FREE,
          change:has=>{for(const t of left.querySelectorAll('.pick'))t.classList.toggle('focus',has(spots.get(t.dataset.spot)?.[0]?.pick))}})
        duelNumbers(opts)
        return
      }
      for(const t of left.querySelectorAll('.pick'))t.classList.toggle('focus',t.dataset.spot===trainFocus)
      const list=trainFocus?spots.get(trainFocus):s.options.filter(o=>!direct.includes(o))
      if(!duelCommand(s)){
        // „Tak” i „Nie” stoją w stopce, żeby długi tekst efektu nie wypchnął ich poza ekran.
        const yes=s.options.length&&s.options.every(o=>o.note?.k==='y')
        if(yes)foot.querySelector('.decisionlist')?.remove()
        duelChoices(yes?foot:opts,g,s.options,o=>answer(o))
        duelNumbers(yes?foot:opts)
      }else if(trainFocus){
        // Akcje jednej karty z pełnym opisem, a dla ataku cele z wynikiem.
        const row=el(opts,'div',null,'row cardacts')
        const head=el(row,'span')
        el(head,'strong',list[0].code?nm(list[0].code):'Zakryta karta')
        el(head,'small',duelPlaceText(g,list[0]),'muted')
        button(row,'← Wszystkie karty',()=>{work.querySelector('.duelmenu')?.remove();trainFocus=null;fill()},'plain')
        const aims=list.flatMap(o=>duelAims(g,o).map(aim=>({o,aim}))),rest=list.filter(o=>!duelAims(g,o).length)
        if(aims.length){
          el(opts,'p','Wynik bez efektów kart','muted aimnote')
          const box=el(opts,'div',null,'decisionlist')
          for(const {o,aim} of aims){
            const b=button(box,'',()=>answer(o,null,aim.target),'decisionoption')
            if(aim.code){thumbs(b,[aim.code]);b.dataset.card=aim.code}
            const body=el(b,'span')
            el(body,'strong',aim.title)
            if(aim.info)el(body,'span',aim.info,'decisioneffect')
          }
        }
        if(rest.length)duelChoices(opts,g,rest,o=>answer(o))
        duelNumbers(opts)
        if(focus)opts.querySelector('.decisionoption')?.focus({preventScroll:true})
      }else{
        for(const x of duelRows(list,id=>cardOf(id)?.type||0)){
          const row=el(opts,'div',null,'cardrow')
          if(x.code){thumbs(row,[x.code]);row.dataset.card=x.code}
          const body=el(row,'span',null,'rowname'),place=duelPlaceText(g,x.list[0])
          const title=x.code?nm(x.code):'Zakryta karta'
          if(x.code)button(body,title,()=>cardInfo(x.code),'plain').title='Czytaj kartę'
          else el(body,'strong',title)
          el(body,'small',place+(x.count>1?' × '+x.count:''),'muted')
          const acts=el(row,'span',null,'rowacts'),verbs=new Map(),told=new Set()
          for(const o of x.list){const verb=duelVerb(o.label.split(' · ')[0],s).replace(/^Set potwora$/,'Ustaw');if(!verbs.has(verb))verbs.set(verb,[]);verbs.get(verb).push(o)}
          for(const [verb,os] of verbs){
            // Jedna akcja idzie od razu. Kilka efektów albo kilka celów ataku najpierw pokazuje opisy.
            const o=os[0],aims=duelAims(g,o),many=os.length>1||aims.length>1||aims[0]&&aims[0].target!=='lp'
            const b=button(acts,(verb==='Atak'?'Atakuj':verb)+(os.length>1?' ('+os.length+')':'')+(many?'…':''),()=>many?point(x.key):answer(o,null,aims[0]?.target),'rowact')
            b.title=os.map(o=>duelEffect(o)||o.label).join('\n\n')
            b.setAttribute('aria-label',(verb==='Atak'?'Atakuj':verb)+' · '+title)
            const tribute=duelTribute(o)
            if(tribute&&!told.has(tribute)){told.add(tribute);el(body,'small',tribute,'tribute')}
          }
        }
        opts.querySelector('.rowact')?.classList.add('trainfocus')
      }
    }
    fill()
    if(s.declare){
      el(ask,'p',s.options.length?'Powyżej skróty do kart AI, które były jawne w tej grze albo leżą teraz w jego odkrytej ręce. Możesz też wpisać dowolną nazwę, którą ten efekt dopuszcza.':'AI nie pokazało jeszcze żadnej karty, którą ten efekt pozwala zadeklarować. Wpisz nazwę z bazy.','muted')
      const field=declareBox(ask,s.declare.opcodes,id=>{trainFocus=null;trainSend({op:'declare',code:id,single:!trainAuto&&g.single},true)})
      if(!s.options.length)field.focus({preventScroll:true})
    }
   }
 }else el(ask,'h2',trainAuto?'AI gra…':s.status==='ready'?'Rozdanie gotowe':'AI wykonało krok','asktitle')
 // Wynik losowania albo wyboru widać przed pierwszą decyzją.
 if(!g.over&&s.status==='ready')el(el(ask,'p',null,'trainline trainfirst'),'strong',(g.info.drawn?'Losowanie z ziarna '+g.seed+' • ':'Wybór przed grą • ')+(trainFirst()?'zaczynasz Ty. Grasz turę 1 bez dobierania i bez Battle Phase, AI może odpowiadać kartami z ręki.':'zaczyna AI. Gra turę 1 bez dobierania i bez Battle Phase, Ty odpowiadasz w oknach reakcji.'))
 if(!g.over){
   const bar=foot,extra=el(context,'div',null,'flex')
   context.firstChild.after(extra)
   if(trainAuto)button(bar,'Zatrzymaj',()=>{trainLeave();if(!trainBusy)content()},'trainstop trainfocus')
   else if(s.status==='ready'&&trainFirst())button(bar,'Zacznij swoją turę 1',()=>{g.single=false;trainSend({op:'step',single:false},true)},'primary trainfocus')
   else if(s.status!=='reaction'){
     button(bar,'Krok',()=>{g.single=true;trainSend({op:'step',single:true},true)},'primary trainfocus')
     button(bar,'Odtwarzaj do następnego okna',()=>{g.single=false;trainAuto=true;trainSend({op:'step',single:true})})
   }
   // Poddanie w dwóch kliknięciach, żeby nie zakończyć gry przypadkiem.
   if(trainYield){
     button(extra,'Potwierdź poddanie',()=>trainSend({op:'surrender'},true),'trainyield')
     button(extra,'Graj dalej',()=>{trainYield=false;content()},'plain')
   }else if(!trainAuto)button(extra,'Poddaj się',()=>{trainYield=true;content()},'plain')
   button(extra,'Nowa gra',()=>trainExit(false),'plain')
   el(context,'p',trainYield?'Poddanie kończy pojedynek zwycięstwem AI i pokazuje podsumowanie.':s.status!=='reaction'?'„Krok” pokazuje jedną decyzję AI. Odtwarzanie zatrzyma się, gdy dostaniesz okno reakcji z legalną odpowiedzią albo zacznie się Twoja tura.':
     own?'Prowadzisz swoją turę przez legalne opcje z silnika: przywołania, zakrywanie kart, aktywacje, zmiana pozycji, wybór strefy, Battle Phase i koniec tury. AI może odpowiedzieć na Twoje zagrania i ataki.':
     'Tura AI czeka na Twoją decyzję. Okna, w których nie masz legalnej odpowiedzi, przechodzą same.','muted')
 }
 el(ask,'p','','muted trainstatus').setAttribute('role','status')
 if(trainIssue&&!ask.querySelector('.err'))el(ask,'p',trainIssue,'err').setAttribute('role','alert')
 ask.append(context)
 // Najazd i fokus na pozycji listy pokazują kartę obok, tak jak najazd na kartę na stole.
 const peek=e=>{const id=+e.target.closest?.('[data-card]')?.dataset.card;if(id&&id!==picked&&!trainBusy&&!$('modal').open&&matchMedia('(min-width:1031px)').matches)cardInfo(id,null,true)}
 panel.onpointerover=e=>{if(e.pointerType==='mouse'&&!motionRun)peek(e)}
 panel.addEventListener('focusin',peek)
 const trail=el(work,'section',null,'box manualtrail')
 trail.setAttribute('aria-label','Przebieg pojedynku')
 el(trail,'div','PRZEBIEG','tag')
 if(!g.log.length)el(trail,'p','Tu pojawią się kolejne decyzje AI i Twoje zagrania. Pasy oraz wybory strefy i pozycji są pominięte.')
 trainTrail(trail,g)
 trail.scrollTop=trail.scrollHeight
 if(picked==null||!cardOf(picked))picked=g.view?.you.cards[0]??deck.deck.main[0]
 const pane=el(work,'aside',null,'box cardpane')
 pane.id='cardpane'
 pane.setAttribute('aria-label','Wybrana karta')
 cardPanel(pane,picked,false,pickedBlock)
 // Telefon: pod stołem widać jedną część naraz. Nowe pytanie zawsze wraca do decyzji.
 const tabs=el(work,'div',null,'duelpanes'),names=[['ask','Decyzja'],['trail','Przebieg'],['card','Karta'],['more','Gra']]
 tabs.setAttribute('role','group');tabs.setAttribute('aria-label','Widok pod stołem')
 const turnPane=to=>{
   trainPane=to;work.dataset.pane=to
   document.body.classList.toggle('duelmore',to==='more')
   context.open=to==='more'||trainMore||trainYield
   for(const b of tabs.children)b.setAttribute('aria-pressed',String(b.dataset.pane===to))
   if(to==='trail')trail.scrollTop=trail.scrollHeight
 }
 for(const [id,name] of names)button(tabs,name,()=>turnPane(id)).dataset.pane=id
 // Pytanie wstrzymane na czas animacji jeszcze się nie liczy, a po błędzie silnika trzeba odpowiedzieć ponownie.
 if((ask0||g.over)&&trainAsked!==s||trainIssue)trainPane='ask'
 if(ask0||g.over)trainAsked=s
 turnPane(trainPane)
 work.classList.toggle('ended',!!g.over)
 if(g.view)motionPlay(left,motionDuel(g.view,g.info.lp),{row:motionRows(trail),cap:4000,
   banner:x=>x.k==='turn'?(x.p===1?'Twoja tura':'Tura AI'):TRAIN_PHASE[x.ph]||''})
 // Dopóki stół odtwarza zagranie, panel nie wyprzedza go następnym pytaniem.
 if(motionRun&&ask0&&!g.decisionSeen){
   panel.classList.add('waiting')
   const skip=button(panel,'Pokaż od razu wynik',motionStop,'motionskip')
   motionIdle().then(()=>{panel.classList.remove('waiting');skip.remove()})
 }
 trainBelow(ask,below)
 // Długi tekst efektu nad listą jest skrócony, klik go rozwija.
 if(ask.querySelector('.decisionoption+.decisionoption,.picklist'))for(const p of ask.querySelectorAll('.decisioncommon')){
   const turn=()=>p.setAttribute('aria-expanded',String(p.classList.toggle('full')))
   p.tabIndex=0;p.setAttribute('role','button');p.setAttribute('aria-expanded','false');p.title='Pokaż cały tekst albo go skróć'
   p.addEventListener('click',e=>{if(!e.target.closest('button,a'))turn()})
   p.addEventListener('keydown',e=>{if(e.target===p&&(e.key==='Enter'||e.key===' ')&&!e.repeat){e.preventDefault();turn()}})
 }
 duelReactions(work,g,answer)
}
// Znak, że pod krawędzią panelu są kolejne opcje albo dalszy tekst. Klik przewija.
function trainBelow(ask,parent){
 const b=button(parent,'',()=>ask.scrollBy({top:ask.clientHeight*.8,behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'}),'plain')
 b.tabIndex=-1
 const update=()=>{
   if(!ask.isConnected){watch.disconnect();return}
   // Pasek ma własny wiersz, więc niczego nie zasłania, a jego wysokość nie zmienia wyniku.
   const end=ask.getBoundingClientRect().bottom+parent.offsetHeight-(ask.querySelector('.pickbar')?.offsetHeight||0)
   const n=[...ask.querySelectorAll('.decisionoption,.pickopt,.cardrow')].filter(x=>{const r=x.getBoundingClientRect();return r.height&&r.top+r.height/2>end}).length
   b.textContent=n?'Jeszcze '+n+' ↓':'Więcej ↓'
   parent.hidden=!n&&ask.scrollHeight-ask.clientHeight-ask.scrollTop<28
 }
 const watch=new ResizeObserver(update)
 watch.observe(ask)
 for(const n of ask.children)watch.observe(n)
 ask.addEventListener('scroll',update,{passive:true})
}
function trainSummary(ask,foot){
 const g=trainGame,s=g.state,i=g.info,last=Math.min(i.turn,i.turns),played=i.turn>=2,win=i.winner
 el(ask,'h2',s.issue?'Gra zatrzymana':i.end==='surrender'?'Poddajesz pojedynek':win===1?'Wygrywasz pojedynek':win===0?'AI wygrywa pojedynek':win===2?'Remis':i.end==='turn-limit'?'Limit tur • gra bez rozstrzygnięcia':'Koniec gry','asktitle').tabIndex=-1
 if(s.issue)el(ask,'p',(TRAIN_ISSUE[s.issue]||'Silnik zadał pytanie, którego trening jeszcze nie obsługuje ('+s.issue+').')+' Gra została zatrzymana w tym miejscu, bez zgadywania odpowiedzi.','err').setAttribute('role','alert')
 else if(i.end==='surrender')el(ask,'p','Wynik • poddanie w turze '+last+', wygrywa AI.')
 else if(win!=null)el(ask,'p','Wynik • '+(win===2?'remis':i.lp[win?0:1]===0?(win?'LP AI':'Twoje LP')+' spadły do 0':(win?'AI':'Ty')+' nie '+(win?'ma':'masz')+' już jak dobrać karty albo zadziałał inny warunek zwycięstwa')+'.')
 else if(i.end==='turn-limit')el(ask,'p','Wynik • brak. Gra doszła do limitu '+i.turns+' tur. To limit treningu, nie zasada gry.')
 const sum=el(ask,'article',null,'rankcard endsum')
 if(i.end==='win'&&i.turn===1&&i.first==='ai'&&win===0)el(sum,'h3','FTK • AI wygrało w pierwszej turze')
 el(sum,'p','Tura '+last+' · LP: Ty '+i.lp[1]+', AI '+i.lp[0]+' · pierwszy ruch: '+(trainFirst()?'Ty':'AI')+(i.drawn?' (losowanie)':''))
 const tally=duelTally(g.log)
 for(const p of [1,0]){
   const w=tally.worst[p],e=w&&g.log[w.i]
   if(!w)continue
   const line=el(sum,'p');el(line,'strong',(p?'Twoja':'AI:')+' największa strata: ')
   line.append('−'+-w.d+' LP w turze '+w.turn)
   const id=e.fight?e.fight.a.c:e.codes?.[0]
   if(id){line.append(e.fight?' • atak: ':' • ');trainCard1(line,id)}
 }
 if(tally.turns.length){
   const table=el(sum,'table',null,'lptable'),head=el(el(table,'thead'),'tr'),body=el(table,'tbody')
   for(const h of ['LP po turze','Ty','AI'])el(head,'th',h).scope='col'
   for(const t of tally.turns){
     const row=el(body,'tr');el(row,'th',t.turn+' • '+(trainMine(t.turn)?'Twoja':'AI')).scope='row'
     for(const p of [1,0]){const cell=el(row,'td',t.lp[p]);if(t.d[p])el(cell,'small',' '+(t.d[p]<0?'−':'+')+Math.abs(t.d[p]))}
   }
 }
 const mine=g.view?.you
 if(mine){
   const list=(label,ids)=>{if(!ids.length)return;const p=el(sum,'p');el(p,'strong',label+' ');ids.forEach((id,n)=>{if(n)p.append(', ');trainCard1(p,id)})}
   list('Zostało w ręce:',mine.cards);list('Zostało zakryte:',mine.s.filter(c=>c&&c[0]&&c[1]&10).map(c=>c[0]))
 }
 const box=el(ask,'details',null,'rankcard')
 el(box,'summary','Szczegóły gry AI')
 // Linie z biblioteki według tur AI: ile decyzji z ilu wykonało i jak się skończyły.
 el(box,'p','Strategia AI • '+i.strategy.name+(i.strategy.auto?' (rozpoznana automatycznie) • ':' (wybrana ręcznie) • ')+i.strategy.reason)
 el(box,'h3','Plany tur i linie AI z biblioteki')
 if(!g.lines.length)el(box,'p','AI nie zagrało żadnego planu ani linii z biblioteki.')
 for(const l of g.lines)el(box,'p','Tura '+l.turn+' • '+trainLabel(l)+' • wykonano '+l.executed+' z '+l.total+' decyzji'+(l.skipped?', pominięto '+l.skipped+' niepasujących kroków':'')+' • '+(TRAIN_END[l.end]||'przerwana, plan przestał pasować do sytuacji na polu'))
 const bare=[]
 for(let t=trainOpen()+2;t<=last;t+=2)if(!g.lines.some(l=>l.turn===t))bare.push(t)
 if(bare.length)el(box,'p','Tury AI bez linii z biblioteki (plan ułożony na bieżąco) • '+bare.join(', '))
 el(box,'h3','Twoje przerwania w turach AI')
 if(!g.stops.length)el(box,'p','Brak, nie użyto żadnej odpowiedzi.')
 for(const x of g.stops)el(box,'p','Tura '+x.turn+' • '+(x.code?nm(x.code):'efekt')+(x.against?' w odpowiedzi na '+nm(x.against):'')+(x.line>=0&&x.executed!=null?' • przy decyzji '+x.executed+' z '+g.lines[x.line].total+' • „'+trainLabel(g.lines[x.line])+'”':' • poza linią'))
 el(box,'h3','Interakcje AI')
 if(played&&g.summary?.interactions!=null)el(box,'p','Pole AI po jego pierwszej turze • interakcje '+g.summary.interactions+(g.summary.towers?' · wieże '+g.summary.towers:'')+'. Liczba pochodzi z pełnego pola AI, także z kart zakrytych i z ręki; same karty pozostają ukryte.')
 if(played&&!g.replies.length)el(box,'p','AI nie zużyło żadnej interakcji w Twoich turach.')
 for(const r of g.replies)el(box,'p','Tura '+r.turn+' • AI zużyło '+nm(r.code)+' ('+r.kind+') w odpowiedzi na '+nm(r.against)+' • powód: '+r.why)
 const you=g.view?.you
 if(you)el(box,'p','Tobie zostało • ręka '+you.cards.length+' · potwory '+you.m.filter(Boolean).length+' · S/T '+you.s.filter(Boolean).length+' · talia '+you.deck)
 const missed=Object.entries(g.outcome?.unhandled||{})
 if(missed.length)el(box,'p','Pytania z automatyczną odpowiedzią • '+missed.map(([k,n])=>k+' ×'+n).join(' · '))
 el(ask,'p',s.issue?'Gra nie doszła do rozstrzygnięcia.':i.end==='turn-limit'?'Pojedynek nie jest rozstrzygnięty.':'Pojedynek jest rozstrzygnięty.').setAttribute('role','status')
 const bar=foot
 button(bar,'Powtórz to rozdanie',()=>trainStart(g.seed),'primary trainfocus')
 button(bar,'Nowe rozdanie',()=>trainStart(Math.floor(Math.random()*1e9)))
 button(bar,'Zmień ustawienia',()=>{trainReset();content()},'plain')
}
