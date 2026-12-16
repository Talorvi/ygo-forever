import {pressure} from './pressure.js'
import {fieldTrial} from './pressure-field.js'
import {alignDecks,handTest} from './hands09.js'
import {discover} from './discovery.js'
import {mainLine,isBattleLine,battleScenario,isRivalLine,rivalScenario} from './manual-data.js'
import {parse,openings,format} from './cards.js'
import {lesson,lookup,annotate} from './studio-engine.js'
import {fieldKeys} from './studio-analysis.js'
import {pickFields} from './field-pick.js'
import {followup} from './followup.js'
import {probe,defenses,rankRoutes} from './studio-probe.js'
import {traps} from './interruptions.js'
import {resilience} from './insight.js'
import {manualState,manualLine,manualImport,manualImportList,assistedCombo,manualSteps,variantsAround,manualHand,goalLine,goalSeed} from './manual.js'
import {goalPath,GOAL_BUDGETS} from './goal.js'
import {goalNormalize,goalMatch} from './goal-data.js'
import {score,DEEP_RUNS} from './discovery.js'
import {createTraining} from './simulator.js'
import {SHUFFLE,SHUFFLES} from './trials.js'
import {STRATEGIES,LEVELS,deckProfile,pickStrategy} from './sim-ai.js'
import {boardEffects} from './board-effects.js'
import {card} from './cards.js'
import {declareNames} from './declare.js'
import {handCards,handSeeds,handScore,handGain} from './hand-lines.js'

const send=message=>self.postMessage(message)
// Wspólny komunikat postępu: {stage,done,total,early,detail}.
const progress=m=>send({type:'progress',...m})
let session,training=null
// Trening z AI: limit tur jednej gry. Po nim gra kończy się bez rozstrzygnięcia, z wyraźnym komunikatem.
const TRAIN_TURNS=40
// Trening z AI: do strony trafia tylko widok gracza. Interakcje pola liczymy tutaj z pełnego pola AI i wysyłamy samą liczbę.
function trainReport(state){
 const game=training,view=game.view(),log=game.log(),ids=new Set(),over=state.status==='handed'||state.status==='unsupported'
 for(const side of view?[view.ai,view.you]:[])for(const id of [...side.m,...side.s].filter(Boolean).map(c=>c[0]).concat(side.grave,side.banished,side.cards||[],side.x||[],side.xseen||[]))ids.add(id)
 const noted=n=>[n?.c,...(n?.ids||[]),n?.e?.[0],n?.q?.[0]]
 for(const e of log)for(const id of [...noted(e.note),...(e.codes||[]),e.against])ids.add(id)
 const replies=game.replies()
 for(const r of replies){ids.add(r.code);ids.add(r.against)}
 for(const c of state.chain||[])ids.add(c.code)
 for(const o of state.options||[])for(const id of [...o.codes,...noted(o.note)])ids.add(id)
 // Interakcje liczymy z pola, z którym gracz zaczyna swoją turę; gdy do niej nie doszło, z pola końcowego.
 const board=over?game.built()??game.board():null,fx=board&&boardEffects(board,card)
 return {type:'train',state,view,log,events:game.events(),lines:game.shown(),stops:game.stops(),info:game.info(),replies,outcome:over?{survival:game.survival(),unhandled:game.unhandled()}:null,
   summary:fx?{interactions:fx.interactions.length,towers:fx.towers.length}:null,cards:lookup([...ids].filter(Boolean))}
}
async function init(data){
 const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0))
 const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
 const {db,scripts}=await new Response(stream).json()
 globalThis.database=db
 globalThis.scripts=scripts
 send({type:'ready'})
}
// seeds: kroki znanych linii przeniesione na rękę 3–6 kart (tylko metoda 1.3, bez wariantów).
function analyze(deck,opening,budget,target,reference,dual=false,simulate=false,deep=false,endTurn=false,burn=false,battle=null,rival=null,seeds=null){
 // Metoda 1.3 zastępuje 0.8; wynik sortuje według interakcji pola. endTurn: wariant „1.3 • do końca tury”;
 // burn: wariant „1.3 • FTK / obrażenia” (ranking według zwycięstwa i obrażeń, pole rozstrzyga remisy);
 // battle: wariant „1.3 • OTK jako drugi” (scenariusz pola rywala; tura gracza jako drugiego z Battle Phase).
 if(battle!=null&&!battleScenario(battle))throw Error('Nieznany scenariusz pola rywala')
 // rival: wariant „1.3 • przez turę rywala” (scenariusz tury rywala; linia kończy się na początku tury 3).
 if(rival!=null&&!rivalScenario(rival))throw Error('Nieznany scenariusz tury rywala')
 const otk=deep&&battle?battle:null,through=deep&&rival&&!otk?rival:null
 const r=discover(deck,opening,{budget,width:4,method:deep?'deep':undefined,endTurn:deep&&endTurn&&!burn&&!otk&&!through,...(deep&&burn&&!otk&&!through?{burn:true}:{}),...(otk?{battle:otk}:{}),...(through?{rival:through}:{}),...(deep&&seeds?.length?{seeds}:{})})
 if(dual&&!deep){
   const old=discover(deck,opening,{budget,width:4,optimize:false})
   r.runs+=old.runs
   r.issues=[...new Set([...r.issues,...old.issues])]
   r.lines.push(...old.lines)
   r.lines.sort((a,b)=>b.score-a.score||a.actions-b.actions||a.steps.length-b.steps.length)
 }
 const lines=[],ids=new Set(),routes=new Map(),all=new Map()
 for(const l of r.lines){const keys=fieldKeys(l.board),k=keys.join();if(!all.has(k))all.set(k,keys)}
 // Układ da się pokazać, gdy spełnia filtr wymaganej karty i przechodzi kontrolne odtworzenie.
 const usable=({best:l})=>{
   if(target&&![...l.board.monsters,...l.board.spells].includes(target))return false
   if(routes.has(l))return !!routes.get(l)
   try{routes.set(l,lesson(deck,opening,l))}
   catch(e){routes.set(l,null);r.issues.push(e.message)}
   return !!routes.get(l)
 }
 if(!reference)for(const {best:l,boss} of pickFields(r.lines,card,{usable})){
   const route=routes.get(l)
   // Linia FTK kończy pojedynek: nie ma tury 3; linia OTK jako drugi to już nie tura 1, więc też bez „tury 3”.
   // Linia przez turę rywala kończy się już na początku tury 3: bez osobnej „tury 3”.
   if(simulate&&!route.win&&!route.battle&&!route.rival)route.next=followup(deck,route)
   // Karty rywala na etapach (linie OTK i przez turę rywala) spoza talii też trafiają do danych kart strony.
   for(const f of route.frames)for(const id of [...f.monsters,...f.spells,...f.hand,...f.grave,...f.banished,...(f.rival||[]).filter(Boolean).map(x=>x[0])])ids.add(id)
   // Pole dodane poza rankingiem: gwarantowane miejsce dla najcięższego przywołania otwarcia.
   lines.push({...route,key:opening.join('-')+'_'+lines.length,tags:[],...(boss?{boss}:{})})
 }
 const coverage={opening,runs:r.runs,issues:r.issues,stats:r.stats}
 if(opening.length===1)coverage.fields=[...all.values()]
 return {coverage,lines,cards:lookup([...ids].filter(id=>!deck.main.includes(id)&&!deck.extra.includes(id)))}
}
self.onmessage=async({data})=>{
 try{
  if(data.type==='init')return await init(data.payload)
  if(data.type==='parse'){
   const deck=parse(data.ydk)
   const all=openings(deck.main)
   session={deck,all}
   training?.close();training=null
   return send({type:'parsed',deck,cards:lookup([...Object.values(deck).flat(),...traps]),format,
    solo:all.filter(h=>h.length===1).length,total:all.length})
  }
  if(!session)throw Error('Wczytaj talię ponownie.')
  const {deck,all}=session
  // Zadania prowadzące grę dalej z Main Phase (handtrapy: presja, sondy, warianty) dostają część Main Phase linii „do końca tury”;
  // ranking dróg, obrona pola, tura 3 i linia ręczna w rankingu biorą całą linię (`full`) i liczą od pola po End Phase.
  const full=data.line
  // Linia OTK jako drugi zaczyna się w turze gracza jako drugiego: zadania liczone od tury 1 (presja, sondy, warianty, tura 3,
  // ranking dróg, obrona pola) jej nie przyjmują, a trening z AI nie bierze jej do biblioteki.
  if(isBattleLine(full)&&data.type!=='describe')throw Error('Linia OTK jako drugi: to zadanie działa tylko na liniach tury 1.')
  // Linia przez turę rywala: jej wynik to stan po turze rywala, więc zadania liczone od tury 1 jej nie przyjmują (jak OTK).
  if(isRivalLine(full)&&data.type!=='describe')throw Error('Linia przez turę rywala: to zadanie działa tylko na liniach tury 1.')
  if(Array.isArray(data.library))data.library=data.library.filter(l=>!isBattleLine(l)&&!isRivalLine(l))
  if(data.line&&typeof data.line==='object')data.line=mainLine(data.line)
  // Trening z AI dostaje linie w całości: AI odtwarza także ich decyzje End Phase.
  if(Array.isArray(data.library)&&data.type!=='train')data.library=data.library.map(mainLine)
  if(data.type==='pressure'){
    const defense=fieldTrial(deck,full,progress)
    const report=pressure(deck,data.line,data.ids,data.policy,progress)
    const ids=new Set()
    for(const g of report.groups)for(const r of g.rows)for(const f of r.result?.frames||[]){
      for(const id of [...f.monsters,...f.spells,...f.hand,...f.grave,...f.banished])ids.add(id)
    }
    return send({type:'pressure',report,defense,cards:lookup([...ids])})
  }
  if(data.type==='handSetup'){
    const other=data.other?parse(data.other):null
    session.lists=alignDecks(deck,other)
    session.config=data.config
    return send({type:'handsReady',other,cards:other?lookup(Object.values(other).flat()):{}})
  }
  if(data.type==='singleHand')return send({type:'singleHand',result:handTest(session.lists.at(-1),session.config,data.index)})
  if(data.type==='handJob'){
    const results=session.lists.map(list=>handTest(list,session.config,data.index))
    return send({type:'handResult',index:data.index,results})
  }
  if(data.type==='describe'){
    // Starsze zapisy: notatki z ponownego odtworzenia decyzji oraz opisy efektów (strN) kart talii.
    const rows=data.lines.map(l=>{try{return annotate(deck,l)}catch(e){return {issue:e.message}}})
    const strings={}
    for(const [id,c] of Object.entries(lookup([...Object.values(deck).flat(),...(data.ids||[])])))if(c.strings)strings[id]=c.strings
    return send({type:'described',rows,strings})
  }
  // Tryb „Własne combo”: stan po wyborach, zapis po kontrolnym odtworzeniu, import pliku, warianty wokół linii.
  if(data.type==='manual')return send({type:'manual',state:manualState(deck,data.hand,data.picks,data.end??null)})
  if(data.type==='manualList')return send({type:'manualList',...manualImportList(deck,data.text)})
  if(data.type==='manualText')return send({type:'manualText',...assistedCombo(deck,data.hand,data.text,data.progress)})
  if(data.type==='manualSave')return send({type:'manualSaved',...(data.text!=null?manualImport(deck,data.text):manualLine(deck,data.hand,data.picks,data.extra?{kind:'text'}:undefined,data.extra,data.end??null))})
  // Wyszukiwarka nazw przy deklaracji: nazwy z całej bazy dopuszczone przez filtr silnika (opcode jako tekst).
  if(data.type==='names'){
    if(!Array.isArray(data.opcodes)||data.opcodes.length>400||!data.opcodes.every(x=>/^\d{1,20}$/.test(x)))throw Error('Nieprawidłowy filtr deklaracji.')
    const list=declareNames(data.opcodes.map(BigInt),String(data.query??'').slice(0,80),20)
    return send({type:'names',query:data.query,list,cards:lookup(list.map(x=>x.id))})
  }
  if(data.type==='train'){
    // Strategia rozpoznana z profilu talii i jej biblioteki, do pokazania w formularzu przed grą.
    if(data.op==='profile'){
      if(!Array.isArray(data.library)||data.library.length>5000)throw Error('Nieprawidłowa biblioteka linii.')
      const profile=deckProfile(deck,data.library)
      return send({type:'trainProfile',profile,pick:pickStrategy(profile),strategies:Object.entries(STRATEGIES).map(([id,s])=>[id,s.name,s.note]),levels:Object.entries(LEVELS).filter(([,l])=>!l.cli).map(([id,l])=>[id,l.name,l.build,l.ms])})
    }
    if(data.op==='start'){
      training?.close();training=null
      if(!Array.isArray(data.library)||data.library.length>5000)throw Error('Nieprawidłowa biblioteka linii.')
      if(!Number.isSafeInteger(data.seed)||data.seed<0||data.seed>999999999)throw Error('Nieprawidłowe ziarno.')
      const player=parse(String(data.player))
      if(player.main.length<5)throw Error('Twoja talia ma mniej niż 5 kart w Main Decku.')
      const first=data.first??'ai'
      if(!['ai','player','random'].includes(first))throw Error('Nieprawidłowy wybór zaczynającego.')
      const strategy=data.strategy??'auto',level=data.level??'normal'
      if(strategy!=='auto'&&!STRATEGIES[strategy])throw Error('Nieznana strategia AI.')
      if(!LEVELS[level]||LEVELS[level].cli)throw Error('Nieznany poziom przeszukiwania.')
      // trainPlan: sygnał wysłany tuż przed planowaniem tury, żeby strona pokazała je, zanim worker zacznie liczyć.
      // Nowe gry tasują rzetelnie (wersja 2); shuffle:1 odtwarza rozdania sprzed zmiany dla tych samych ziaren.
      const version=data.shuffle??SHUFFLE
      if(!SHUFFLES.includes(version))throw Error('Nieznana wersja tasowania.')
      training=createTraining({ai:deck,player,seed:data.seed,library:data.library,turns:TRAIN_TURNS,first,strategy,level,shuffle:version,notify:m=>send({type:'trainPlan',ms:m.ms,again:!!m.again})})
      return send(trainReport(training.begin()))
    }
    if(!training)throw Error('Zacznij nową grę.')
    if(data.op==='surrender')return send(trainReport(training.surrender()))
    if(data.op==='declare')return send(trainReport(training.declare(Number(data.code),data.single===true)))
    return send(trainReport(data.op==='answer'?training.answer(data.id,data.single===true):training.step(data.single===true)))
  }
  if(data.type==='variants'){
    if(![2,6,12,24,48].includes(data.budget))throw Error('Nieznany budżet')
    return send({type:'variants',report:variantsAround(deck,data.line,{budget:data.budget},progress)})
  }
  if(data.type==='insightLine'){
    // Linia ręczna w zadaniu „Ranking linii”: odtworzona z zapisu wyborów i sprawdzona jak linie solvera.
    const {key,opening,picks,source,end}=full
    const raw=manualSteps(deck,opening,picks,Number.isInteger(end)?end:null)
    const l={...lesson(deck,opening,{...raw,score:score(raw.board)}),key,tags:['manual'],source}
    const ids=new Set(l.frames.flatMap(f=>[...f.monsters,...f.spells,...f.hand,...f.grave,...f.banished]))
    const coverage={opening,runs:0,issues:[],manual:true}
    let study
    try{
      const report=resilience(deck,l,data.options)
      l.next=report.routes[0].next
      for(const r of report.routes)for(const f of r.line?.frames||[])for(const id of [...f.monsters,...f.spells,...f.hand,...f.grave,...f.banished])ids.add(id)
      study=[report]
    }catch(e){study=[{key,issue:e.message}]}
    return send({type:'insight',coverage,lines:[l],study,cards:lookup([...ids].filter(id=>!deck.main.includes(id)&&!deck.extra.includes(id)))})
  }
  // „Szukaj drogi do celu”: jedno otwarcie, wszystkie solo albo solo i pary zawierające wskazane karty. Wynik każdego
  // otwarcia osobno (goalResult), na końcu goalDone; przerwanie to zamknięcie workera, a wyniki już wysłane zostają.
  if(data.type==='goal'){
    if(!GOAL_BUDGETS.includes(data.budget))throw Error('Nieznany budżet')
    const goal=goalNormalize(data.goal)
    let jobs
    if(data.scope==='opening')jobs=[manualHand(deck,data.opening)]
    else if(data.scope==='solo')jobs=all.filter(h=>h.length===1)
    else if(data.scope==='with'){
      if(!Array.isArray(data.cards)||!data.cards.length||data.cards.length>20||!data.cards.every(Number.isSafeInteger))throw Error('Wskaż karty otwarć.')
      jobs=all.filter(h=>h.length<=2&&h.some(id=>data.cards.includes(id)))
    }else throw Error('Nieznany zakres otwarć')
    if(!jobs.length)throw Error('Brak otwarć')
    // Linia-ziarno tylko dla jednego otwarcia: zapis wyborów dla tej samej ręki (seed) albo linia z biblioteki
    // (seedLine {opening,picks}), także z ręki zawartej w otwarciu, np. linia solo jako początek pary.
    let seed=data.scope==='opening'&&Array.isArray(data.seed)?manualSteps(deck,jobs[0],data.seed).steps:undefined
    let seeded=!!seed
    if(data.scope==='opening'&&!seed&&data.seedLine){
      if(!Array.isArray(data.seedLine.opening)||!Array.isArray(data.seedLine.picks))throw Error('Nieprawidłowa linia-ziarno.')
      seed=goalSeed(deck,jobs[0],data.seedLine)??undefined
      seeded=!!seed
    }
    // job: numer zadania nadany przez stronę, gdy otwarcia rozdziela ona między wątki; wraca w wyniku bez zmian.
    const job=Number.isSafeInteger(data.job)?{job:data.job}:{}
    const limit=data.budget*DEEP_RUNS,total=jobs.length*limit
    progress({stage:'goal',done:0,total})
    jobs.forEach((opening,i)=>{
      const at=Date.now()
      let r
      try{r=goalPath(deck,opening,goal,{budget:data.budget,seed,onRun:runs=>progress({stage:'goal',done:i*limit+Math.min(runs,limit-1),total})})}
      catch(e){
        // Błąd jednego otwarcia nie przerywa listy: wynik bez linii, z brakami stanu początkowego i komunikatem.
        const m=goalMatch({monsters:[],spells:[],grave:[],banished:[],facedown:[],hand:opening},goal,card)
        r={goal,fit:m.fit,met:m.met,total:m.total,reached:false,missing:m.missing,line:null,decisions:0,runs:0,limit,reachedAt:0,issues:[e.message]}
      }
      const issues=r.issues.slice()
      let saved=null
      if(r.line)try{saved=goalLine(deck,opening,r.line,r.goal,r.fit)}catch(e){issues.push(e.message)}
      // Otwarcie zakończone przed limitem (cel osiągnięty): reszta jego rozgrywek liczy się jako pominięta.
      progress({stage:'goal',done:(i+1)*limit,total})
      send({type:'goalResult',...job,done:i+1,total:jobs.length,result:{opening,fit:r.fit,met:r.met,total:r.total,reached:r.reached,missing:r.missing,
        decisions:r.decisions,runs:r.runs,limit:r.limit,reachedAt:r.reachedAt,ms:Date.now()-at,issues,...(seeded?{seeded:true}:{})},line:saved?.line??null,cards:saved?.cards??{}})
    })
    return send({type:'goalDone',...job,goal,total:jobs.length})
  }
  // Linie dla konkretnej ręki 1–6 kart (cała ręka jest otwarciem, bez wypełniaczy), metodą 1.3 albo 0.8. Ziarnem 1.3 są
  // znane linie z biblioteki zawarte w ręce (data.library), przeniesione na całą rękę; najlepsza z nich to punkt odniesienia zysku.
  if(data.type==='hand'){
    if(![2,6,12,24,48,96].includes(data.budget))throw Error('Nieznany budżet')
    const hand=handCards(deck,data.hand),deep=data.deep===true
    const known=handSeeds(deck,hand,Array.isArray(data.library)?data.library:[])
    const found=analyze(deck,hand,data.budget,0,false,false,data.simulate===true,deep,false,false,null,null,deep?known.seeds.map(s=>s.steps):null)
    const id=hand.join('-'),method=deep?'1.3':'0.8'
    found.lines.forEach((l,i)=>{
      l.key=id+'_h'+i
      const got=handScore(l.frames.at(-1))
      l.hand={...got,base:known.base,gain:handGain(got,known.base),budget:data.budget,method}
    })
    const best=found.lines.map(l=>l.hand).sort((a,b)=>b.interactions-a.interactions||b.value-a.value)[0]??null
    found.coverage.hand={base:known.base,known:known.known,complete:known.complete,seeds:deep?known.seeds.length:0,budget:data.budget,method,best:best&&{value:best.value,interactions:best.interactions,gain:best.gain}}
    return send({type:'handLines',...found})
  }
  if(data.type==='followup')return send({type:'next',next:followup(deck,full,progress)})
  if(data.type==='rank'){
    const ranking=rankRoutes(deck,full,data.count,progress)
    return send({type:'ranked',ranking})
  }
  if(data.type==='defense')return send({type:'defense',rows:defenses(deck,full,progress)})
  if(data.type==='probe'){
    const report=probe(deck,data.line,data.trap,progress)
    return send({type:'report',report})
  }
  const {budget,scope,target}=data
  if(![2,6,12,24,48,96].includes(budget))throw Error('Nieznany budżet')
  if(data.type==='insight'){
    const opening=all[data.index]
    if(!opening)throw Error('Brak otwarcia')
    // end: ranking na liniach metody „1.3 • do końca tury” (pole po End Phase); bez niego dotychczasowa metoda.
    const found=data.end===true?analyze(deck,opening,budget,0,false,false,false,true,true):analyze(deck,opening,budget,0,false,false,false)
    const ids=new Set()
    const study=found.lines.map(l=>{
      try{
        const report=resilience(deck,l,data.options)
        l.next=report.routes[0].next
        for(const r of report.routes)for(const f of r.line?.frames||[]){
          for(const id of [...f.monsters,...f.spells,...f.hand,...f.grave,...f.banished])ids.add(id)
        }
        return report
      }catch(e){return {key:l.key,issue:e.message}}
    })
    const extra=lookup([...ids].filter(id=>!deck.main.includes(id)&&!deck.extra.includes(id)))
    return send({type:'insight',index:data.index,coverage:found.coverage,lines:found.lines,study,cards:{...found.cards,...extra}})
  }
  if(data.type==='job'){
    const opening=all[data.index]
    if(!opening)throw Error('Brak otwarcia')
    return send({type:'result',index:data.index,...analyze(deck,opening,budget,target,scope==='pairs'&&opening.length===1,data.dual,data.simulate,data.deep===true,data.end===true,data.burn===true,data.deep===true&&data.battle!=null?data.battle:null,data.deep===true&&data.rival!=null?data.rival:null)})
  }
  if(data.type!=='go')throw Error('Nieznane zadanie')
  const jobs=all.filter(h=>scope==='all'||scope==='solo'&&h.length===1||scope==='pairs'&&h.length===2)
  if(!jobs.length)throw Error('Brak otwarć')
  let done=0
  for(const opening of jobs)send({type:'result',done:++done,total:jobs.length,...analyze(deck,opening,budget,target,false)})
  send({type:'complete'})
 }catch(e){send({type:'error',message:e.message})}
}
send({type:'loaded'})
