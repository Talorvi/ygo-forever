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
const TRAIN_FREE='Zestawu nie ma wśród gotowych opcji: silnik dostanie zaznaczone karty i sprawdzi wybór.'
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
function trainReset(){clearTimeout(trainTimer);if(trainGame?.state)duelFresh();if(trainProfile?.pending)trainProfile=null;trainGame=null;trainFocus=null;trainBusy=trainAuto=trainYield=false;trainIssue=''}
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
async function trainRecognise(){
 const owner=deck
 if(trainProfile?.deck===owner||trainBusy||typeof Worker!=='function')return
 trainProfile={deck:owner,pending:true}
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
 trainPlanNote=(m.recover?'AI sprawdza, które własne combo może kontynuować…':m.again?'AI przelicza plan tury po Twojej odpowiedzi…':'AI planuje turę…')+' • do '+trainSecs(m.ms)+' myślenia'
 const s=v.querySelector('.trainstatus')
 if(s&&trainBusy&&tab===TRAIN_TAB){s.textContent=trainPlanNote;trainHead(m.recover||m.again?'AI zmienia plan…':'AI planuje turę…')}
}
// Nagłówek panelu w czasie, gdy liczy silnik: bez niego zostawałoby „Rozdanie gotowe” albo pytanie, na które gracz już odpowiedział.
function trainHead(text){
 const h=v.querySelector('.manualask>.asktitle')
 if(h)h.textContent=text
}
async function trainSend(message,follow,place){
 if(trainBusy)return
 const owner=deck,was=trainGame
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
 if(message.op==='start')window.scrollTo(0,0)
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
   motionIdle().then(()=>{if(trainAuto&&trainGame===g&&!trainBusy)trainTimer=setTimeout(()=>trainSend({op:'step',single:true}),260)})
 // Fokus zostaje tam, gdzie gracz go przeniósł, a po końcu gry trafia na wynik, żeby Spacja nie zaczęła nowego rozdania.
 }else if(follow&&(!document.activeElement||document.activeElement===document.body))v.querySelector(trainGame?.over||trainGame?.state?.status==='reaction'?'.manualask>.asktitle':'.trainfocus')?.focus({preventScroll:true})
}
const trainThinking=()=>'AI myśli… • limit '+trainLimit()+' s myślenia na turę AI'
function trainPaint(){
 if(tab!==TRAIN_TAB)return
 for(const b of v.querySelectorAll('.trainlock button:not(.trainstop,[data-chain-mode]),.trainform select'))b.disabled=true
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
 clearTimeout(trainTimer);trainAuto=false;duelQuiet=null
 // Obie strony grają na zasadach talii gracza (edRuleset: Genesys albo TCG; plik YDK to TCG).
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
 const labels=list.map(o=>o.label.split(' · ')[0])
 const actions=list.map((o,i)=>{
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
document.addEventListener('keydown',e=>{
 if(tab!==TRAIN_TAB||$('modal').open||e.ctrlKey||e.altKey||e.metaKey||e.target.closest('input,select,textarea,[contenteditable]'))return
 // P pasuje zawsze. Spacja pasuje tylko wtedy, gdy nic nie jest zaznaczone; na przycisku działa jak kliknięcie.
 const space=e.code==='Space'||e.key===' '
 if(space||e.key==='p'||e.key==='P'){
   if(space&&e.target.closest('button,summary,a,[role=button]')){if(e.repeat)e.preventDefault();return}
   if(!trainGame?.state||trainGame.over)return
   e.preventDefault()
   if(e.repeat||trainBusy)return
   // Podczas animacji, zanim gracz zobaczy pytanie, klawisz tylko ją kończy.
   if(motionRun&&!trainGame.decisionSeen)motionStop()
   else if(duelPass(trainGame.state))v.querySelector('.phaseactions .pass')?.click()
   return
 }
 if(e.repeat||v.querySelector('.dueldecision[open]'))return
 if(e.key==='Escape')v.querySelector('.duel')?.stopDrag?.()
 if(/^[1-9]$/.test(e.key)&&!trainBusy&&trainGame?.state?.status==='reaction'){
   const card=v.querySelector('.duel .rowcards [data-zone="1:2:'+(Number(e.key)-1)+'"].pick')
   if(card){e.preventDefault();card.click()}
   return
 }
 if(e.key!=='Escape')return
 const menu=v.querySelector('.duelmenu')
 if(menu){e.preventDefault();menu.dismiss()}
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
 const options=[...library.values()].filter(d=>!known.has(d.preset)).map(d=>[d.id,labels.get(d.id)])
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
function trainHome(){
 trainRecognise()
 const s=trainSetup,box=el(v,'section',null,'box inspect trainlock trainform')
 el(box,'span','DUEL ATELIER   /   TRENING','tag')
 el(box,'h2','Pojedynek z AI')
 el(box,'p','Wybierz swoją talię i przeciwnika. Każdą wbudowaną talią możesz grać po obu stronach stołu.')
 const sides=el(box,'div',null,'duelsides')
 const enemy=el(sides,'section'),player=el(sides,'section')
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
 const bar=el(box,'div',null,'flex')
 const waiting=trainProfile?.deck===deck&&!!trainProfile.pending
 button(bar,'Start',()=>trainStart(),'primary trainfocus').disabled=trainBusy||waiting||trainLoading
 el(box,'p',trainBusy?'Wczytywanie silnika i bazy kart…':waiting?'Rozpoznawanie strategii z profilu talii…':'','muted trainstatus').setAttribute('role','status')
 if(trainIssue)el(box,'p',trainIssue,'err').setAttribute('role','alert')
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
 }
 // Ręka AI: rewersy, a karty jawne według silnika jako odkryte kafelki (peek 1: efekt każe AI grać z odkrytą ręką,
 // peek 2: karta pokazana jednorazowo, „widziana” do opuszczenia ręki albo przetasowania).
 const shown=view.ai.cards||[],peek=view.ai.peek||[],bare=shown.filter(Boolean).length,forced=peek.filter(x=>x===1).length
 head(0,'RĘKA AI  ·  '+view.ai.hand+(forced?'  ·  ODKRYTA':bare?'  ·  WIDZIANE '+bare:''))
 const backs=el(area,'div',null,'foecards'+(bare?' open':''))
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
 if(forced)el(area,'p','Efekt karty każe AI grać z odkrytą ręką: widzisz jego karty, dopóki ten efekt działa.','muted handnote').setAttribute('role','status')
 const grid=el(area,'div',null,'boardgrid')
 const mark=(n,p,loc,seq)=>{
   const key=p+':'+loc+':'+seq,list=spots?.get(key)
   if(!list)return
   n.classList.add('pick')
   n.dataset.spot=key
   n.title+=' · kliknij, aby zobaczyć opcje tej karty ('+list.length+')'
   n.setAttribute('aria-label',n.title)
   n.setAttribute('aria-description','Wybierz kartę, a następnie akcję. Esc zamyka wybór.')
   if(p===1&&loc===2&&seq<9){n.setAttribute('aria-keyshortcuts',String(seq+1));n.title+=' · klawisz '+(seq+1)}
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
 const bared=(view.you.open||[]).some(Boolean)
 head(1,'TWOJA RĘKA  ·  '+view.you.cards.length+(bared?'  ·  ODKRYTA':''))
 if(bared)el(area,'p','Twoja ręka jest odkryta: efekt karty AI każe Ci grać z odkrytą ręką, więc AI widzi jej karty.','handnote bared').setAttribute('role','status')
 const hand=el(area,'div',null,'rowcards'+(bared?' bared':''))
 hand.dataset.zone='1:2'
 if(!view.you.cards.length)el(hand,'span','Brak kart w ręce','muted')
 view.you.cards.forEach((id,i)=>{const t=tile(hand,id);t.dataset.zone='1:2:'+i;mark(t,1,2,i)})
 linkArrows(area,1)
 return area
}
// Pasek stanu: numer tury, czyja tura i faza. Punkty życia stoją na stole przy rękach; bez stołu zostają w pasku.
function trainBar(parent,g){
 const i=g.info,bar=el(parent,'div',null,'trainbar')
 bar.setAttribute('role','status')
 if(g.over){
   el(bar,'strong',i.end==='surrender'?'Poddanie':i.winner!=null?'Koniec pojedynku':i.end==='turn-limit'?'Limit tur':'Gra zatrzymana')
   el(bar,'span','Tura '+Math.min(i.turn,i.turns))
 }else{
   el(bar,'strong','Tura '+i.turn+' • '+(trainMine(i.turn)?'Twoja':'AI'))
   el(bar,'span',TRAIN_PHASE[i.phase]||'początek tury')
 }
 if(g.view)return
 const lp=el(bar,'span','LP • Ty ')
 el(lp,'span',i.lp[1]).dataset.lp=1;lp.append(' · AI ');el(lp,'span',i.lp[0]).dataset.lp=0
}
function trainRow(parent,e,i){
 const row=el(parent,'div',null,'manualstep'+(e.rival?' trainrival':''))
 el(row,'small',String(i+1))
 // Negacja: co zanegowano i (gdy silnik to wskazał) czyje ogniwo zanegowało.
 if(e.negate){
   const text=el(el(row,'div',null,'action step'),'span'),who=p=>p===1?' (Ty)':' (AI)'
   text.append(e.label.split(' · ')[0]+' · ')
   button(text,nm(e.codes[0]),()=>cardInfo(e.codes[0]),'plain stepcard')
   text.append(who(e.sides[0]))
   if(e.codes[1]){text.append(' • zanegował'+(e.sides[1]===1?'eś':'o AI')+' ');button(text,nm(e.codes[1]),()=>cardInfo(e.codes[1]),'plain stepcard')}
   el(row,'span','negacja','chip').title=e.codes[1]?'Silnik zanegował to ogniwo w trakcie rozpatrywania wskazanej karty':'Silnik zanegował to ogniwo bez osobnego ogniwa negującego (np. efekt ciągły karty na polu)'
   return row
 }
 // Przebieg czytamy z perspektywy gracza: w ruchach AI karta gracza to „Twoja”, a nie „rywala”.
 const x=explainStep(e.label,e.note,trainCard,130,!e.rival),line=el(row,'div',null,'action step'),text=el(line,'span')
 const noted=e.note&&e.note.k!=='x'
 // Deklaracja nazwy przez AI jest jawna dla obu stron: wpis mówi wprost, co AI zadeklarowało.
 const said=!e.rival&&e.declared
 if(said){text.append('AI deklaruje · ');button(text,nm(said),()=>cardInfo(said),'plain stepcard').title='Pokaż kartę'}
 else if(e.rival)text.append('Ty • ')
 // Gdy zaczyna gracz, odpowiedzi AI w turze 1 też dostają przedrostek (w turze 1 AI wszystkie wpisy są jego).
 else if(e.turn>=2||trainFirst())text.append('AI • ')
 if(said){}
 else if(e.rival&&!noted&&e.codes?.length){
   text.append(e.label.split(' · ')[0]+' · ')
   e.codes.forEach((id,n)=>{if(n)text.append(' + ');button(text,nm(id),()=>cardInfo(id),'plain stepcard')})
 }else for(const p of x.parts){
   if(typeof p==='string'||!p.id){text.append(p.t??p);continue}
   button(text,p.t,()=>cardInfo(p.id,p.b),'plain stepcard').title='Pokaż kartę'
 }
 trStep(text,x,e.note)
 if(e.against){
   text.append(' • odpowiedź na ')
   button(text,nm(e.against),()=>cardInfo(e.against),'plain stepcard')
   if(e.why)text.append(' ('+e.why+')')
 }
 if(x.why)el(line,'small',x.why,'stepwhy')
 if(e.drafted)el(row,'span','plan tury • '+e.runs+' rozgrywek','chip').title='AI zaplanowało turę przeszukiwaniem od bieżącego stanu na całej ręce, zaczynając od najlepszych linii z biblioteki; liczba to sprawdzone rozgrywki. Plan jest grany od początku do końca; po Twojej odpowiedzi AI liczy go od nowa'
 else if(e.ep)el(row,'span','End Phase','chip').title='AI rozważyło w End Phase swoje efekty opcjonalne w kopiach pojedynku (Ty w nich pasujesz) i wybrało wariant z najlepszą oceną pola po turze, albo odtwarza decyzje End Phase swojej linii do końca tury. Gdy ocena nie rośnie, odmawia'
 else if(e.scan)el(row,'span','odkryta ręka','chip').title='Efekt karty AI każe Ci grać z odkrytą ręką, więc AI widzi dokładnie te karty, które gra pokazuje jako odkryte. Zakrytych kart, talii ani kart, które dopiero dobierzesz, nadal nie zna'
 else if(e.declared)el(row,'span','deklaracja','chip').title='AI zadeklarowało nazwę karty. Wybiera ją z kart, które widzi (odkryta ręka, pole, cmentarz), według tego, jak gra Twoja talia: linii z jej biblioteki i choke pointów z analizy, gdy talia je ma'
 else if(e.thought)el(row,'span','jawne karty','chip').title='AI zmieniło decyzję, bo w symulacji założyło, że użyjesz odkrytej karty w najgorszym dla niego momencie. Nie zna Twojej ręki ani zakrytych kart'
 else if(e.system)el(row,'span','domyślna odpowiedź','chip').title='Trening nie obsługuje jeszcze tego pytania silnika, więc odpowiedział najprostszą legalną odpowiedzią'
 else if(e.recap)el(row,'span','podsumowanie tury','chip').title='Liczba interakcji pochodzi z pełnego pola AI, także z kart zakrytych i z ręki; same karty pozostają ukryte. Licznik decyzji mówi, ile kroków planu tury (albo pierwszej linii) AI wykonało. Ostatnia liczba to pole końcowe najlepszej linii z biblioteki pasującej do ręki AI na początku tury'
 else if(!e.rival&&e.search&&e.line==null)el(row,'span','przeszukiwanie','chip').title='Decyzja z sekwencji znalezionej przeszukiwaniem od bieżącego stanu gry'
 else if(!e.rival&&e.line==null&&!trainMine(e.turn))el(row,'span','polityka','chip').title='Decyzja polityki AI poza linią i przeszukiwaniem: obrona, atak, zakrycie pułapki, koniec tury'
 return row
}
function trainTable(){
 const g=trainGame,s=g.state,stage=el(v,'div',null,'stage'),turn=g.info.turn,own=trainMine(turn)
 const answer=(o,place,attackTarget)=>{
   if(trainBusy||trainGame!==g)return
   // Odpowiedź z panelu też liczy się jako pokazane pytanie (duelChance).
   if(ask0&&!duelWillSkip(g))duelMeet(s,duelKey(g),duelMet)
   v.querySelector('.dueldecision')?.close()
   v.querySelector('.duel')?.stopDrag?.()
   trainFocus=null;v.querySelector('.duelmenu')?.remove()
   const single=!trainAuto&&g.single
   trainSend(o.id==null&&o.set?{op:'answerSet',indicies:o.set,single}:{op:'answer',id:o.id,single,attackTarget},true,place)
 }
 const work=el(stage,'div',null,'manualwork trainlock')
 const left=el(work,'div',null,'boardcol')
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
 trainBar(left,g)
 if(g.view){
   const on=(key,anchor)=>{
     if(trainBusy)return
     work.querySelector('.duelmenu')?.remove()
     if(multi){const c=spots.get(key)?.[0];if(c)picker?.toggle(c.pick);return}
     // Wolna strefa to jedna gotowa odpowiedź, więc kliknięcie od razu ją wysyła.
     const zone=spots.get(key)
     if(zone?.length===1&&zone[0].zone){answer(zone[0]);return}
     trainFocus=trainFocus===key?null:key;fill?.()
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
   else if(multi)el(left,'p','Karty z przerywaną ramką możesz zaznaczać i odznaczać także na planszy, potem zatwierdź wybór.','muted')
   else if(spots.size)el(left,'p',duelCommand(s)?'Przeciągnij kartę z ręki lub wybierz ją klawiszem 1–9 · Esc anuluje':'Wybierz kartę'+(duelPass(s)?' · Spacja pasuje':''),'muted')
 }
 const ask=el(work,'section',null,'box manualask')
 const context=el(ask,'details',null,'duelcontext')
 el(context,'summary','Animacje i szczegóły rozdania')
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
 if(g.over)trainSummary(ask)
 else if(s.status==='reaction'){
   if(held)el(ask,'h2',own?'Zagranie w toku…':(g.other||'AI')+' gra dalej…','asktitle').tabIndex=-1
   else{
    const about=duelAsk(g)
    el(ask,'h2',about.title,'asktitle').tabIndex=-1
    if(about.sub)el(ask,'p',about.sub,'muted asksub')
    if(about.about)trDescription(el(ask,'p',about.about,'decisioncommon'),about.card,about.block)
    if(s.chain.length){
      const chain=el(ask,'div',null,'duelchain')
      s.chain.forEach((card,i)=>{
        const label='CL'+(i+1)+' · '+(card.player?'Ty':'AI')+' · '
        if(card.code)button(chain,label+nm(card.code),()=>cardInfo(card.code),'plain')
        else el(chain,'span',label+'Zakryta karta')
      })
    }
    else if(!own&&!about.sub&&(s.prompt!=='SELECT_CHAIN'||duelPass(s)))el(ask,'p',s.prompt==='SELECT_CHAIN'?'Możesz aktywować efekt albo spasować.':'Silnik prosi o wybór do Twojego efektu.')
    const shortcuts=el(ask,'div',null,'phaseactions')
    const direct=s.options.filter(o=>o.pass||(!o.at&&['SELECT_IDLECMD','SELECT_BATTLECMD'].includes(s.prompt)&&/Phase|Zakończ turę/.test(o.label)))
    const unused=duelLeft(s,g.view?.you.m)
    for(const o of direct){
      // Koniec tury z niewykorzystanym atakiem albo Normal Summon wymaga drugiego kliknięcia.
      let sure=!unused.length||!/^Zakończ turę/.test(o.label)
      const b=button(shortcuts,o.pass?'Pas · Spacja':o.label,()=>{
        if(sure){answer(o);return}
        sure=true
        b.textContent='Zakończ mimo to';b.classList.add('trainyield')
        el(shortcuts,'p','Możesz jeszcze '+unused.join(' i ')+'.','endnote').setAttribute('role','status')
      },o.pass?'pass':'phase')
      if(o.pass){b.setAttribute('aria-keyshortcuts','Space P');duelHush(shortcuts,g,answer)}
    }
    if(own&&s.prompt==='SELECT_IDLECMD'&&g.comboHand)trainCombos(ask,library.get(trainSetup.rival),g.comboHand)
    const opts=el(ask,'div',null,'manualopts')
    const texts=s.options.map(o=>o.pass?optText(o):about.caption(o))
    // Podpis, który widać na liście: w łańcuchu sama nazwa karty, a pełny opis w podpowiedzi.
    const short=o=>s.prompt==='SELECT_CHAIN'&&o.codes.length===1&&s.options.filter(x=>x.label===o.label&&String(x.at)===String(o.at)).length===1
    const caption=o=>short(o)?duelVerb(o.label,s):texts[s.options.indexOf(o)]
    fill=focus=>{
      opts.replaceChildren()
      if(multi){
        // Zestaw z listy idzie tą samą ścieżką answer(id) co kliknięcie gotowego zestawu; zestaw spoza uciętej listy jako indeksy kart.
        picker=pickBox(opts,s,multi,s.options,{confirm:(o,set)=>answer(o||{set}),free:pickFree(multi),freeText:TRAIN_FREE,
          change:has=>{for(const t of left.querySelectorAll('.pick'))t.classList.toggle('focus',has(spots.get(t.dataset.spot)?.[0]?.pick))}})
        if(focus)opts.querySelector('.pickopt')?.focus({preventScroll:true})
        return
      }
      const list=trainFocus?spots.get(trainFocus):s.options.filter(o=>!direct.includes(o))
      for(const t of left.querySelectorAll('.pick'))t.classList.toggle('focus',t.dataset.spot===trainFocus)
      if(trainFocus){
        const row=el(opts,'div',null,'row')
        el(row,'span','Opcje wskazanej karty · '+list.length+' z '+s.options.length,'muted')
        button(row,'Pokaż wszystkie',()=>{work.querySelector('.duelmenu')?.remove();trainFocus=null;fill()},'plain')
      }
      let n=0
      const copies=new Map(duelCopies(s,list,id=>cardOf(id)?.type||0).map(([o,...x])=>[o,x]))
      sideList(opts,[...copies.keys()],(box,o)=>{
        const i=s.options.indexOf(o)
        const b=button(box,'',()=>answer(o),'manualopt'+(n++?'':' trainfocus'))
        if(o.codes.length)thumbs(b,o.codes.slice(0,4))
        // Dwie kopie tej samej karty dają ten sam opis, więc dopisujemy miejsce karty.
         const body=el(b,'span',caption(o)+duelCount(copies.get(o))+(copies.get(o)[0]>1?'':duelTwin(o,s.options,caption)))
        if(short(o))b.title=texts[i]
        const x=o.note?explainStep(o.label,o.note,trainCard,150):null
        trStep(body,x,o.note)
        const tribute=duelTribute(o)
        if(tribute)el(body,'span',tribute,'decisioneffect')
        if(o.note?.k==='o'&&x.about)trDescription(el(body,'span',x.about,'decisioneffect'),x.card||o.note.q?.[0],x.block)
        if(x?.detail.length)b.title=x.detail.join('\n')
        return b
      })
      if(focus)opts.querySelector('.manualopt')?.focus({preventScroll:true})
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
   const bar=el(ask,'div',null,'flex')
   if(trainAuto)button(bar,'Zatrzymaj',()=>{trainLeave();if(!trainBusy)content()},'trainstop trainfocus')
   else if(s.status==='ready'&&trainFirst())button(bar,'Zacznij swoją turę 1',()=>{g.single=false;trainSend({op:'step',single:false},true)},'primary trainfocus')
   else if(s.status!=='reaction'){
     button(bar,'Krok',()=>{g.single=true;trainSend({op:'step',single:true},true)},'primary trainfocus')
     button(bar,'Odtwarzaj do następnego okna',()=>{g.single=false;trainAuto=true;trainSend({op:'step',single:true})})
   }
   // Poddanie w dwóch kliknięciach, żeby nie zakończyć gry przypadkiem.
   if(trainYield){
     button(bar,'Potwierdź poddanie',()=>trainSend({op:'surrender'},true),'trainyield')
     button(bar,'Graj dalej',()=>{trainYield=false;content()},'plain')
   }else if(!trainAuto)button(bar,'Poddaj się',()=>{trainYield=true;content()},'plain')
   button(bar,'Nowa gra',()=>trainExit(false),'plain')
   el(trainYield?ask:context,'p',trainYield?'Poddanie kończy pojedynek zwycięstwem AI i pokazuje podsumowanie.':s.status!=='reaction'?'„Krok” pokazuje jedną decyzję AI. Odtwarzanie zatrzyma się, gdy dostaniesz okno reakcji z legalną odpowiedzią albo zacznie się Twoja tura.':
     own?'Prowadzisz swoją turę przez legalne opcje z silnika: przywołania, zakrywanie kart, aktywacje, zmiana pozycji, wybór strefy, Battle Phase i koniec tury. AI może odpowiedzieć na Twoje zagrania i ataki.':
     'Tura AI czeka na Twoją decyzję. Okna, w których nie masz legalnej odpowiedzi, przechodzą same.','muted')
 }
 el(ask,'p','','muted trainstatus').setAttribute('role','status')
 if(trainIssue)el(ask,'p',trainIssue,'err').setAttribute('role','alert')
 ask.append(context)
 const trail=el(work,'section',null,'box manualtrail')
 trail.setAttribute('aria-label','Przebieg pojedynku')
 el(trail,'div','PRZEBIEG  ·  '+g.log.length+' KROKÓW','tag')
 if(!g.log.length)el(trail,'p','Tu pojawią się kolejne decyzje AI i Twoje zagrania. Pasy oraz wybory strefy i pozycji są pominięte.')
 let shown=-1,stage0=0,mode=''
 el(trail,'small','STRATEGIA AI  ·  '+g.info.strategy.name.toUpperCase()+(g.info.strategy.auto?'  ·  AUTOMATYCZNIE':'  ·  WYBÓR RĘCZNY'),'manualstage')
 g.log.forEach((e,i)=>{
   if(e.turn>stage0){stage0=e.turn;shown=-1;mode='';el(trail,'small','TURA '+e.turn+'  ·  '+(trainMine(e.turn)?'TWOJA':'AI'),'manualstage')}
   // W turze AI osobny nagłówek dla linii z biblioteki, sekwencji z przeszukiwania i decyzji polityki.
   if(!e.rival&&!e.thought&&!e.recap&&!e.drafted&&!e.negate&&!trainMine(e.turn)){
     // Pojedyncza odpowiedź polityki w środku linii albo sekwencji (inny cel, odmowa efektu) nie dostaje własnego nagłówka.
     const next=g.log.slice(i+1).find(x=>!x.rival&&!x.thought&&!x.recap&&!x.drafted&&!x.negate&&x.turn===e.turn)
     const kind=x=>x.line!=null?'line'+x.line:x.search?'search':'policy'
     const now=kind(e)==='policy'&&next&&kind(next)===mode?mode:kind(e)
     if(now!==mode&&(mode||now!=='policy')){
       mode=now
       if(e.line!=null){shown=e.line;el(trail,'small',(g.lines[shown]?.plan?'PLAN TURY':'LINIA '+(shown+1))+'  ·  '+trainLabel(g.lines[shown]),'manualstage')}
       else el(trail,'small',e.search?'PRZESZUKIWANIE OD BIEŻĄCEGO STANU':'POLITYKA  ·  OBRONA, ATAK, KONIEC TURY','manualstage')
     }
   }
   trainRow(trail,e,i).dataset.row=i
 })
 trail.scrollTop=trail.scrollHeight
 if(picked==null||!cardOf(picked))picked=g.view?.you.cards[0]??deck.deck.main[0]
 const pane=el(work,'aside',null,'box cardpane')
 pane.id='cardpane'
 pane.setAttribute('aria-label','Wybrana karta')
 cardPanel(pane,picked,false,pickedBlock)
 if(g.view)motionPlay(left,motionDuel(g.view,g.info.lp),{row:motionRows(trail),cap:4000,
   banner:x=>x.k==='turn'?(x.p===1?'Twoja tura':'Tura AI'):TRAIN_PHASE[x.ph]||''})
 duelReactions(work,g,answer)
}
function trainSummary(ask){
 const g=trainGame,s=g.state,i=g.info,last=Math.min(i.turn,i.turns),played=i.turn>=2,win=i.winner
 el(ask,'h2',s.issue?'Gra zatrzymana':i.end==='surrender'?'Poddajesz pojedynek':win===1?'Wygrywasz pojedynek':win===0?'AI wygrywa pojedynek':win===2?'Remis':i.end==='turn-limit'?'Limit tur • gra bez rozstrzygnięcia':'Koniec gry','asktitle').tabIndex=-1
 if(s.issue)el(ask,'p',(TRAIN_ISSUE[s.issue]||'Silnik zadał pytanie, którego trening jeszcze nie obsługuje ('+s.issue+').')+' Gra została zatrzymana w tym miejscu, bez zgadywania odpowiedzi.','err').setAttribute('role','alert')
 else if(i.end==='surrender')el(ask,'p','Wynik • poddanie w turze '+last+', wygrywa AI.')
 else if(win!=null)el(ask,'p','Wynik • '+(win===2?'remis':i.lp[win?0:1]===0?'LP '+(win?'AI':'Twoje')+' spadły do 0':(win?'AI':'Ty')+' nie '+(win?'ma':'masz')+' już jak dobrać karty albo zadziałał inny warunek zwycięstwa')+'.')
 else if(i.end==='turn-limit')el(ask,'p','Wynik • brak. Gra doszła do limitu '+i.turns+' tur. To limit treningu, nie zasada gry.')
 const box=el(ask,'article',null,'rankcard')
 el(box,'span','PODSUMOWANIE','tag')
 if(i.end==='win'&&i.turn===1&&i.first==='ai'&&win===0)el(box,'h3','FTK • AI wygrało w pierwszej turze')
 el(box,'p','Tury • '+last+' · LP • Ty '+i.lp[1]+' · AI '+i.lp[0]+' · zaczynał'+(trainFirst()?'eś Ty':'o AI')+(i.drawn?' (losowanie)':' (wybór)'))
 // Linie z biblioteki według tur AI: ile decyzji z ilu wykonało i jak się skończyły.
 el(box,'p','Strategia AI • '+i.strategy.name+(i.strategy.auto?' (rozpoznana automatycznie) • ':' (wybrana ręcznie) • ')+i.strategy.reason)
 el(box,'h3','Plany tur i linie AI z biblioteki')
 if(!g.lines.length)el(box,'p','AI nie zagrało żadnego planu ani linii z biblioteki.')
 for(const l of g.lines)el(box,'p','Tura '+l.turn+' • '+trainLabel(l)+' • wykonano '+l.executed+' z '+l.total+' decyzji'+(l.skipped?', pominięto '+l.skipped+' niepasujących kroków':'')+' • '+(TRAIN_END[l.end]||'przerwana, plan przestał pasować do sytuacji na polu'))
 const bare=[]
 for(let t=trainOpen()+2;t<=last;t+=2)if(!g.lines.some(l=>l.turn===t))bare.push(t)
 if(bare.length)el(box,'p','Tury AI bez linii z biblioteki (przeszukiwanie i polityka) • '+bare.join(', '))
 el(box,'h3','Twoje przerwania w turach AI')
 if(!g.stops.length)el(box,'p','Brak, nie użyto żadnej odpowiedzi.')
 for(const x of g.stops)el(box,'p','Tura '+x.turn+' • '+(x.code?nm(x.code):'efekt')+(x.against?' w odpowiedzi na '+nm(x.against):'')+' • po kroku '+x.step+' przebiegu'+(x.line>=0&&x.executed!=null?', przy decyzji '+x.executed+' z '+g.lines[x.line].total+' • „'+trainLabel(g.lines[x.line])+'”':', poza linią'))
 el(box,'h3','Interakcje AI')
 if(played&&g.summary?.interactions!=null)el(box,'p','Pole AI po jego pierwszej turze • interakcje '+g.summary.interactions+(g.summary.towers?' · wieże '+g.summary.towers:'')+'. Liczba pochodzi z pełnego pola AI, także z kart zakrytych i z ręki; same karty pozostają ukryte.')
 if(played&&!g.replies.length)el(box,'p','AI nie zużyło żadnej interakcji w Twoich turach.')
 for(const r of g.replies)el(box,'p','Tura '+r.turn+' • AI zużyło '+nm(r.code)+' ('+r.kind+') w odpowiedzi na '+nm(r.against)+' • powód: '+r.why)
 const you=g.view?.you
 if(you)el(box,'p','Tobie zostało • ręka '+you.cards.length+' · potwory '+you.m.filter(Boolean).length+' · S/T '+you.s.filter(Boolean).length+' · talia '+you.deck)
 const missed=Object.entries(g.outcome?.unhandled||{})
 if(missed.length)el(box,'p','Pytania silnika z domyślną odpowiedzią • '+missed.map(([k,n])=>k+' ×'+n).join(' · '))
 el(ask,'p',s.issue?'Gra nie doszła do rozstrzygnięcia.':i.end==='turn-limit'?'Pojedynek nie jest rozstrzygnięty.':'Pojedynek jest rozstrzygnięty.').setAttribute('role','status')
 const bar=el(ask,'div',null,'flex')
 button(bar,'Powtórz to rozdanie',()=>trainStart(g.seed),'primary trainfocus')
 button(bar,'Nowe rozdanie',()=>trainStart(Math.floor(Math.random()*1e9)))
 button(bar,'Zmień ustawienia',()=>{trainReset();content()},'plain')
}
