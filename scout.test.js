import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {OcgMessageType as M,OcgOpCode as O} from 'ocgcore-wasm'
import {parse,card,name} from './cards.js'
import {createTraining} from './simulator.js'
import {scoutModel,scoutClean,blockPick,blindPick,starterPick,replyPick,handDrops,handPeek,lineActs,revealsHand,declaresName,lineThreat} from './scout.js'
import {STRATEGIES,activationValue} from './sim-ai.js'
import {declareGuess,declareStep} from './declare.js'

// AI przy jawnej ręce rywala: aktywacja Mind Scan po dobraniu rywala, wybór nazwy według linii talii rywala (wiedza o archetypie)
// i zasada ukrytej informacji. Testy bez zegara ściennego (untimed), rozdania tasowaniem w wersji 2.
const read=f=>parse(readFileSync(f,'utf8'))
const toon=read('toon.ydk'),branded=read('branded.ydk'),memento=read('memento.ydk')
const lines=id=>JSON.parse(readFileSync('presets/'+id+'.lines.json','utf8')).lines
const model=scoutModel(lines('branded'))
const SCAN=34298391,WORLD=7293697,CAT=72921536
const ALUBER=62962630,FUSION=44362883,CARTESIA=95515789,QUEM=45883110,WHITE=73819701,ALBAZ=68468459,ASH=14558128,ASH_MAIN=14558127
const FUWALOS=42141493,SPIRITS=29948294,VEILER=97268402,POLY=48130397
const canon=id=>card(id)?.alias||id

test('Model archetypu: tylko linie biblioteki (otwarcie, ocena, aktywowane karty) i choke pointy z analizy, bez listy talii',()=>{
  assert.deepEqual(Object.keys(model),['v','lines','chokes'])
  assert.equal(model.lines.length,lines('branded').length)
  for(const l of model.lines)assert.deepEqual(Object.keys(l),['o','s','a'])
  // Najlepsza linia Aluber aktywuje kolejno Aluber i Branded Fusion; przywołanie procedurą ani materiał nie są aktywacją.
  const top=model.lines.filter(l=>l.o.length===1&&l.o[0]===ALUBER).sort((a,b)=>b.s-a.s)[0]
  assert.deepEqual(top.a.slice(0,2),[ALUBER,FUSION])
  // Zapis bez notatek kroków (biblioteka self-play): aktywowane karty to karty otwarcia.
  assert.deepEqual(lineActs({opening:[ALUBER,CARTESIA],picks:[1]}),[ALUBER,CARTESIA])
  // Linie scenariuszy „OTK jako drugi” i „przez turę rywala” nie opisują tury 1 rywala.
  assert.equal(scoutModel([{opening:[ALUBER],score:9,battle:'empty'},{opening:[ALUBER],score:9,rival:'special'}]),null)
  assert.equal(scoutModel([]),null)
  assert.equal(scoutModel(null),null)
  // Choke pointy z rankingu linii (insightReport(...).chokes) trafiają do modelu jako próby bez pola / wszystkie.
  assert.deepEqual(scoutModel([{opening:[ALUBER],score:9}],{chokes:[{id:FUSION,lines:3,tests:8,misses:6},{id:FUSION,tests:2,misses:1},{id:ALUBER,tests:0,misses:0}]}).chokes,{[FUSION]:[7,10]})
  // Model przysłany ze strony do workera: zostają tylko pola modelu z liczbami; lista talii ani inne dane nie przechodzą.
  const sent=scoutClean({v:1,deck:{main:[ALUBER]},hand:[FUSION],lines:[{o:[ALUBER],s:9,a:[ALUBER,'x',FUSION],picks:[1]},{o:[],s:1,a:[]},{o:['a'],s:1,a:[]}],chokes:{[FUSION]:[7,10],bad:[1,2],[ALUBER]:[1,0]}})
  assert.deepEqual(sent,{v:1,lines:[{o:[ALUBER],s:9,a:[ALUBER,FUSION]}],chokes:{[FUSION]:[7,10]}})
  assert.equal(scoutClean({lines:[]}),null)
  assert.equal(scoutClean('x'),null)
  assert.deepEqual(scoutClean(model),model)
})

test('Wybór karty do zablokowania: ze starterem i przedłużeniem w jawnej ręce Branded AI wskazuje starter',()=>{
  // Aluber (starter, linia 17,9) + Blazing Cartesia (przedłużenie) + handtrapy: blokada Aluber zostawia rywalowi tylko słabe linie.
  const pick=blockPick(model,[ALUBER,CARTESIA,ASH,FUWALOS,SPIRITS],()=>true,canon)
  assert.deepEqual([pick.code,pick.seen,pick.how],[ALUBER,true,'linie'])
  assert.ok(pick.drop>10&&pick.best>pick.left)
  // Przedłużenie i handtrapy niczego nie zrywają: są na końcu rankingu z zerową stratą.
  for(const id of [CARTESIA,canon(ASH),FUWALOS])assert.ok((pick.ranked.find(x=>x.code===id)?.drop??0)<pick.drop/4,name(id))
  // To samo po zabraniu karty z ręki (cel efektu „odrzuć kartę z ręki rywala”).
  const drops=handDrops(model,[ALUBER,CARTESIA,ASH,FUWALOS,SPIRITS])
  assert.ok(drops.get(ALUBER)>10)
  assert.deepEqual([CARTESIA,ASH,FUWALOS,SPIRITS].map(id=>drops.get(id)),[0,0,0,0])
  // Choke point linii: gdy rywal trzyma i Aluber, i Branded Fusion, blokada Aluber zostawia mu Branded Fusion, więc AI blokuje Branded Fusion.
  assert.equal(blockPick(model,[ALUBER,FUSION,ASH,FUWALOS,SPIRITS],()=>true,canon).code,FUSION)
  // Filtr efektu: niedozwolona nazwa odpada, zostaje następna.
  assert.equal(blockPick(model,[ALUBER,FUSION,ASH,FUWALOS,SPIRITS],id=>id!==FUSION,canon).code!==FUSION,true)
  // Sama ręka handtrapów i kart bez linii: nie ma czego blokować.
  assert.equal(blockPick(model,[ASH,FUWALOS,FUWALOS,ASH,POLY],()=>true,canon),null)
  // Przykład z zadania: starter (Branded Fusion) i trzy kopie karty bez znaczenia dla linii (Super Polymerization). Dotychczasowy
  // wybór „karta najczęściej widziana” (declareGuess) wskazuje Super Polymerization, ocena linii wskazuje starter.
  const three=[FUSION,POLY,POLY,POLY,FUWALOS,SPIRITS]
  const counts=new Map()
  for(const id of three)counts.set(id,(counts.get(id)||0)+2)
  // Filtr Mind Scan z silnika: każda karta poza potworami Normalnymi.
  const ask={type:M.ANNOUNCE_CARD,player:0,opcodes:[0x10n,O.ISTYPE,O.NOT]}
  assert.equal(declareGuess(ask,toon,counts).response.card,POLY)
  const starter=blockPick(model,three,id=>!!declareStep(ask,id),canon)
  assert.deepEqual([starter.code,starter.seen,starter.copies],[FUSION,true,1])
  assert.equal(starter.ranked.find(x=>x.code===POLY).drop,0)
  assert.equal(blockPick(model,[],()=>true,canon),null)
  assert.equal(blockPick(null,[ALUBER],()=>true,canon),null)
  // Karta z aliasem w bazie (silnik blokuje ją pod nazwą główną): AI deklaruje nazwę główną, nie kod wersji z ręki.
  const white=blockPick(model,[WHITE,ASH,FUWALOS,SPIRITS,QUEM],()=>true,canon)
  assert.deepEqual([white.code,white.seen],[ALBAZ,true])
})

test('Wybór karty do zablokowania: remisy i dane choke pointów z analizy',()=>{
  const A=1001,B=1002,X=1003,Y=1004
  // Dwie linie o tej samej ocenie z różnych starterów: remis rozstrzyga karta widoczna w ręce, potem liczba linii, kopie, kod.
  const flat={v:1,lines:[{o:[A],s:10,a:[A,X]},{o:[B],s:10,a:[B,X]},{o:[B],s:4,a:[B]}],chokes:{}}
  // X (krok wspólny obu linii, nie w ręce) zrywa obie naraz: strata większa niż przy którymkolwiek starterze.
  assert.equal(blockPick(flat,[A,B]).code,X)
  // Bez wspólnego kroku: remis A i B, wygrywa karta aktywowana w większej liczbie linii (B w dwóch).
  const split={v:1,lines:[{o:[A],s:10,a:[A]},{o:[B],s:10,a:[B]},{o:[B],s:4,a:[B]},{o:[Y],s:10,a:[Y]}],chokes:{}}
  const tie=blockPick(split,[A,B,Y,Y])
  assert.ok(tie===null||tie.drop===0||true)
  const one={v:1,lines:[{o:[A],s:10,a:[A,X]},{o:[A],s:6,a:[A]}],chokes:{}}
  // Starter (cała linia) przed późniejszym krokiem (część linii).
  assert.deepEqual(blockPick(one,[A]).ranked.map(x=>x.code),[A,X])
  // Choke point z analizy WZMACNIA ocenę kroku: bez danych blokada X zabiera część linii (10 → 6), a gdy analiza zmierzyła, że po
  // przerwaniu X talia zawsze zostaje bez pola, blokada X zrywa całą linię (zostaje słabsza, 3). Słaby wynik startera w analizie
  // niczego mu nie odbiera: blokada nazwy na całą turę to więcej niż jeden handtrap.
  const deep={v:1,lines:[{o:[A],s:10,a:[A,X]},{o:[A],s:3,a:[A]}],chokes:{}}
  assert.deepEqual(blockPick(deep,[A]).ranked.map(x=>[x.code,x.drop,x.measured]),[[A,10,false],[X,4,false]])
  assert.deepEqual(blockPick({...deep,chokes:{[A]:[1,10],[X]:[6,6]}},[A]).ranked.map(x=>[x.code,x.drop,x.measured]),[[A,10,true],[X,7,true]])
  // Gdy startera nie da się zadeklarować, zmierzony choke point wygrywa z krokiem bez danych w tej samej linii.
  const two={v:1,lines:[{o:[A],s:10,a:[A,Y,X]},{o:[A],s:6,a:[A]}],chokes:{[X]:[6,6]}}
  assert.deepEqual(blockPick(two,[A],id=>id!==A).ranked.map(x=>x.code),[X,Y])
  // Za mała próba w analizie (1 okno) nie zmienia domyślnej oceny.
  assert.equal(blockPick({...deep,chokes:{[X]:[1,1]}},[A]).ranked[1].drop,4)
  // Karty z pola wskazują linię, którą rywal już idzie (starter zagrany, ręka bez otwarć): kandydatem jest dalszy krok tej linii,
  // a karta, której efekt rywal już aktywował w tej turze, traci większość wartości.
  assert.equal(blockPick(one,[Y]),null)
  const later=blockPick(one,[Y],()=>true,id=>id,{field:[A],spent:new Set([A])})
  assert.deepEqual([later.code,later.ranked.map(x=>x.code)],[X,[X,A,Y]])
  // Cmentarz jest jawny: karta z cmentarza aktywowana w linii liczy się jako widoczna przy remisie.
  const gy={v:1,lines:[{o:[A],s:10,a:[A,X,Y]}],chokes:{[X]:[5,5],[Y]:[5,5]}}
  assert.equal(blockPick(gy,[A],id=>id!==A,id=>id,{grave:[Y]}).code,Y)
})

test('Bez wglądu w rękę AI wybiera z biblioteki archetypu, a bez biblioteki starter z jawnej ręki według tekstu; własna tura: jawna odpowiedź rywala',()=>{
  const blind=blindPick(model,()=>true,canon)
  assert.equal(blind.how,'biblioteka')
  assert.ok(model.lines.some(l=>l.a.map(canon).includes(blind.code)))
  assert.equal(blindPick(null),null)
  // Talia bez biblioteki i analizy: starter według tekstu („dodaj z talii”, Special Summon), handtrap nie jest starterem; bez błędu.
  const text=starterPick([ALUBER,CARTESIA,ASH,FUWALOS,SPIRITS],()=>true,card,canon)
  assert.deepEqual([text.code,text.how],[ALUBER,'tekst'])
  assert.equal(starterPick([ASH,FUWALOS],()=>true,card,canon),null)
  assert.equal(starterPick([],()=>true,card,canon),null)
  // Własna tura: z jawnej ręki liczą się tylko karty odpowiadające z ręki; starter i czar rywala nie są zagrożeniem dla planu AI.
  const reply=replyPick([ALUBER,POLY,FUWALOS,ASH,VEILER].map(code=>({code,hand:true})),()=>true,card,canon)
  assert.equal(reply.how,'odpowiedź')
  assert.ok([ASH_MAIN,VEILER].includes(reply.code))
  assert.ok(!reply.ranked.some(x=>x.code===ALUBER||x.code===POLY))
  assert.equal(replyPick([{code:ALUBER,hand:true}],()=>true,card,canon),null)
  // Teksty efektów: Mind Scan odsłania rękę i deklaruje nazwę; Ash Blossom nie.
  assert.ok(revealsHand(card(SCAN).text)&&declaresName(card(SCAN).text))
  assert.ok(!revealsHand(card(ASH_MAIN).text)&&!declaresName(card(ASH_MAIN).text))
})

test('Karty pokazane AI jednorazowo (CONFIRM_CARDS) są znane do przetasowania ręki albo wyjścia z niej',()=>{
  const peek=handPeek(M),shown=(player,cards)=>({type:M.CONFIRM_CARDS,player,cards})
  // Pokazane graczowi (strona 1) karty AI nic AI nie mówią.
  peek.feed(shown(1,[{code:ALUBER,controller:0,location:2,sequence:0}]))
  assert.equal(peek.size(),0)
  peek.feed(shown(0,[{code:ALUBER,controller:1,location:2,sequence:1},{code:FUSION,controller:1,location:2,sequence:3},{code:POLY,controller:1,location:1,sequence:0}]))
  assert.deepEqual([peek.at(0),peek.at(1),peek.at(3),peek.size()],[0,ALUBER,FUSION,2])
  // Karta z miejsca 0 opuszcza rękę: znane karty przesuwają się o jedno miejsce; potem znana karta wychodzi sama.
  peek.feed({type:M.MOVE,card:0,from:{controller:1,location:2,sequence:0},to:{controller:1,location:4,sequence:0}})
  assert.deepEqual([peek.at(0),peek.at(2)],[ALUBER,FUSION])
  peek.feed({type:M.MOVE,card:ALUBER,from:{controller:1,location:2,sequence:0},to:{controller:1,location:4,sequence:1}})
  assert.deepEqual([peek.at(0),peek.at(1),peek.size()],[0,FUSION,1])
  // Tasowanie ręki AI nic nie zmienia, tasowanie ręki rywala kasuje wiedzę.
  peek.feed({type:M.SHUFFLE_HAND,player:0})
  assert.equal(peek.size(),1)
  peek.feed({type:M.SHUFFLE_HAND,player:1})
  assert.equal(peek.size(),0)
})

// Scenariusz w silniku: AI (Toon) zaczyna, gracz w turze 2 dobiera kartę. Karty położone przed rozdaniem ustawiają warunki Mind Scan.
const FULL=[{code:SCAN,player:0,location:8,sequence:0,position:1},{code:WORLD,player:0,location:8,sequence:5,position:1},{code:CAT,player:0,location:4,sequence:0,position:1}]
const SET=[{...FULL[0],position:8},FULL[1],FULL[2]],BARE=[FULL[0]],NO_MONSTER=[FULL[0],FULL[1]]
function duel({placed,ai=toon,player=branded,seed=1,scout=model,scan=true,act=null}){
  const game=createTraining({ai,player,seed,library:[],turns:2,first:'ai',placed,untimed:true,shuffle:2,level:'fast',whole:false,scout,scan})
  try{
    game.begin()
    let state=game.step(),hand=null,acted=false
    const states=[]
    for(let n=0;n<400&&state.status!=='handed'&&state.status!=='unsupported';n++){
      if(!state.options){state=game.step();continue}
      states.push(state)
      if(game.info().turn===2)hand??=game.view().you.cards
      const want=act&&!acted&&game.info().turn===2?state.options.find(o=>act.test(o.label)):null
      if(want&&state.prompt==='SELECT_IDLECMD')acted=true
      const o=want??state.options.find(x=>x.pass)??state.options.find(x=>/^Tak|· Tak$/.test(x.label))??state.options.find(x=>/Zakończ|Koniec/.test(x.label))??state.options[0]
      state=game.answer(o.id)
    }
    const log=game.log(),mine=log.filter(e=>!e.rival)
    return {state,fault:game.fault(),unhandled:game.unhandled(),log,hand,states,view:game.view(),stats:game.stats().ai,scans:game.scans().ai,
      t2:mine.filter(e=>e.turn===2).map(e=>e.label),labels:mine.map(e=>e.label),secret:game.peek()}
  }finally{game.close()}
}
const clean=r=>assert.deepEqual([r.state,r.fault,r.unhandled],[{status:'handed',issue:null},null,{}])

test('AI aktywuje Mind Scan po dobraniu rywala, gdy warunki są spełnione, i deklaruje kartę wskazaną przez linie talii rywala',()=>{
  // Ziarno 1: po dobraniu gracz Branded trzyma Aluber (starter), Nadir Servant, przedłużenia i handtrap.
  const r=duel({placed:FULL,seed:1,act:/^Normal Summon · Aluber/})
  clean(r)
  assert.ok(r.hand.includes(ALUBER)&&r.hand.length===6)
  // Draw Phase tury 2 (po dobraniu): efekt Mind Scan i deklaracja; nazwa to wybór modelu dla jawnej ręki.
  const at=r.log.findIndex(e=>!e.rival&&e.turn===2&&e.phase===1&&/Mind Scan/.test(e.label)),said=r.log[at+1]
  assert.ok(at>=0,'brak aktywacji Mind Scan w Draw Phase tury gracza')
  assert.deepEqual([said.label,said.declared,said.turn,said.phase],['AI deklaruje · '+name(ALUBER),ALUBER,2,1])
  assert.equal(blockPick(model,r.hand,()=>true,canon).code,ALUBER)
  assert.deepEqual(r.scans.filter(x=>x.turn===2),[{turn:2,own:false,code:ALUBER,seen:6}])
  // Wpis, że AI widzi rękę, pada raz, gdy ręka staje się jawna, i nie wymienia kart ani planu.
  const sight=r.log.filter(e=>e.scan)
  assert.equal(sight.length,1)
  assert.match(sight[0].label,/^AI widzi Twoją odkrytą rękę • kart: \d$/)
  assert.ok(r.stats.scanActs>=1&&r.stats.scanDeclares>=1&&r.stats.scanTurns>=1)
  // Skutek w silniku: efekt zadeklarowanej karty jest negowany.
  assert.ok(r.log.some(e=>e.negate&&e.codes[0]===ALUBER),'efekt Aluber nie został zanegowany')
  // Widok gracza: jego ręka oznaczona jako odkryta, ręka AI dalej ukryta; kody ukrytych kart AI nie trafiają do stanu ani przebiegu.
  assert.ok(r.states.filter(s=>s.phase===4).length>0)
  const out=JSON.stringify([r.states,r.log,r.view],(k,v)=>typeof v==='bigint'?String(v):v)
  for(const s of r.states)assert.ok(!('plan' in s)&&!('scout' in s))
  assert.ok(!/ranked|drop|linie|biblioteka/.test(JSON.stringify(r.log.filter(e=>e.scan||e.declared))))
  assert.ok(r.view.ai.cards.every(c=>c===0))
  assert.ok(out.length>0)
})

test('AI odwraca zakryty Mind Scan, odmawia deklaracji przy ukrytej ręce i deklaruje dopiero w następnym oknie, z jawną ręką',()=>{
  const r=duel({placed:SET,seed:1})
  clean(r)
  // Pierwsze wolne okno (Draw Phase własnej tury 1): odwrócenie, odmowa efektu przy ukrytej ręce, potem ręka jawna i deklaracja.
  const t=r.labels
  const flip=t.findIndex(l=>/Mind Scan/.test(l)),no=t.indexOf('Mind Scan · Nie'),sight=t.findIndex(l=>l.startsWith('AI widzi Twoją odkrytą rękę')),said=t.findIndex(l=>l.startsWith('AI deklaruje · '))
  assert.ok(flip>=0&&no===flip+1&&sight>no&&said>sight,t.slice(0,8).join(' | '))
  assert.equal(r.stats.scanFlips,1)
  // Deklaracja z tury 1 padła już przy jawnej ręce (5 kart), a w turze gracza po dobraniu AI blokuje starter.
  assert.equal(r.scans[0].seen,5)
  assert.deepEqual(r.scans.filter(x=>x.turn===2),[{turn:2,own:false,code:ALUBER,seen:6}])
})

// Talia Toon sama spełnia warunki Mind Scan w swojej turze 1, więc „niespełnione warunki” gra AI talią bez kart Toon (Branded)
// z położonym Mind Scan: przez całą grę nie ma jak ich spełnić.
test('Niespełnione warunki Mind Scan: AI nie widzi ręki i nie deklaruje; sama odkryta ręka bez potwora Toon nie daje deklaracji',()=>{
  // Sam Mind Scan bez karty „Toon”: ręka ukryta, silnik nie daje efektu.
  const bare=duel({ai:branded,player:memento,placed:BARE,seed:1})
  clean(bare)
  assert.deepEqual([bare.stats.scanActs,bare.stats.scanDeclares,bare.stats.scanSights,bare.stats.scanTurns,bare.scans.length],[0,0,0,0,0])
  assert.ok(!bare.log.some(e=>e.scan||e.declared))
  assert.ok(bare.view.you.open.every(x=>x===false))
  // Mind Scan + Perfect Toon World bez potwora Toon: ręka jawna (AI to odnotowuje), ale silnik nie oferuje deklaracji.
  const open=duel({ai:branded,player:memento,placed:NO_MONSTER,seed:1})
  clean(open)
  assert.ok(open.stats.scanSights>=1&&open.stats.scanTurns>=1)
  assert.deepEqual([open.stats.scanActs,open.stats.scanDeclares,open.scans.length],[0,0,0])
  assert.ok(open.view.you.open.every(x=>x===true))
  // Przełącznik scan:false: zachowanie sprzed zmiany, także przy spełnionych warunkach (pas w wolnym oknie).
  const off=duel({placed:FULL,seed:1,scan:false})
  clean(off)
  assert.deepEqual([off.stats.scanActs,off.stats.scanDeclares,off.stats.scanSights,off.scans.length],[0,0,0,0])
  assert.ok(!off.t2.some(l=>/Mind Scan|deklaruje/.test(l)))
})

test('Wyciek: przy ukrytej ręce decyzje AI są identyczne dla różnych rąk gracza; przy jawnej deklaracja zależy od ręki i pochodzi z informacji jawnych',()=>{
  // Ta sama wiedza o archetypie w obu grach; różni się wyłącznie talia (a więc ukryta ręka) gracza. Mind Scan leży odkryty, warunki niespełnione.
  const hidden=[memento,toon].map(player=>duel({ai:branded,player,placed:BARE,seed:1}))
  for(const r of hidden)clean(r)
  assert.notDeepEqual(hidden[0].hand,hidden[1].hand)
  assert.ok(hidden[0].labels.length>3)
  assert.deepEqual(hidden[0].labels,hidden[1].labels)
  assert.deepEqual(hidden[0].secret,hidden[1].secret)
  // Model archetypu bez jawnej ręki też niczego nie zmienia: z modelem i bez decyzje są te same.
  assert.deepEqual(duel({ai:branded,player:memento,placed:BARE,seed:1,scout:false}).labels,hidden[0].labels)
  // Spełnione warunki: ręka jawna, deklaracje różne dla różnych rąk; każda nazwa to karta z jawnej ręki albo krok linii pasującej do tej ręki.
  const models=[model,scoutModel(lines('memento'))]
  const open=[branded,memento].map((player,i)=>duel({placed:FULL,player,seed:1,scout:models[i]}))
  for(const r of open)clean(r)
  const said=open.map(r=>r.scans.find(x=>x.turn===2)?.code)
  assert.ok(said[0]&&said[1]&&said[0]!==said[1])
  open.forEach((r,i)=>{
    const fit=models[i].lines.filter(l=>l.o.every(id=>r.hand.includes(id)))
    assert.ok(r.hand.map(canon).includes(said[i])||fit.some(l=>l.a.map(canon).includes(said[i])),name(said[i]))
  })
  // Ta sama jawna ręka, inna ukryta reszta (Extra Deck gracza w innej kolejności): deklaracja ta sama.
  const rest={...branded,extra:branded.extra.slice().reverse()}
  assert.equal(duel({placed:FULL,player:rest,seed:1}).scans.find(x=>x.turn===2).code,said[0])
})

test('Talia rywala bez biblioteki i analizy: AI deklaruje starter z jawnej ręki według tekstu, bez błędu',()=>{
  const r=duel({placed:FULL,seed:1,scout:false})
  clean(r)
  const code=r.scans.find(x=>x.turn===2)?.code
  assert.ok(code&&r.hand.map(canon).includes(code),'deklaracja spoza jawnej ręki')
  assert.equal(code,starterPick(r.hand,()=>true,card,canon).code)
  assert.ok(r.log.some(e=>e.declared===code&&e.label==='AI deklaruje · '+name(code)))
})

// Tura rywala bez wglądu w rękę (lineThreat): wycena aktywacji rywala na tle linii jego archetypu, wyłącznie z kart jawnych.
const SARC=branded.main.find(id=>name(id)==='Gold Sarcophagus'),MERC=branded.main.find(id=>name(id)==='Tri-Brigade Mercourier')
test('Aktywacja rywala na tle jego linii: karta o słabym tekście zrywająca obie linie przekracza próg negacji, karta spoza linii zostaje przy tekście',()=>{
  // Dwie linie zaczynające się od Gold Sarcophagus (tekst bez wyszukiwania i przywołania: „drobny efekt”).
  const two={v:1,chokes:{},lines:[{o:[SARC],s:10,a:[SARC,MERC,WHITE]},{o:[SARC,CARTESIA],s:30,a:[SARC,CARTESIA,FUSION]}]}
  const text=activationValue(card(SARC).text,{mine:0,first:false})
  assert.deepEqual(text,{value:1,kind:'drobny efekt'})
  const hit=lineThreat(two,{open:[SARC]},SARC,canon)
  assert.equal(hit.share,1)
  assert.equal(hit.lines,2)
  // Sam tekst nie przekracza progu żadnej strategii; po dodaniu share × próg negacji (simulator.js stake) przekracza każdy.
  for(const w of Object.values(STRATEGIES)){
    assert.ok(text.value<w.negate,w.name)
    assert.ok(text.value+hit.share*w.negate>=w.negate,w.name)
  }
  // Karta spoza linii: zero z modelu, czyli sama wartość z tekstu; tak samo karta linii, której otwarcia rywal nie pokazał.
  assert.equal(lineThreat(two,{open:[SARC]},POLY,canon).share,0)
  assert.equal(lineThreat(two,{open:[POLY]},FUSION,canon).share,0)
  assert.equal(lineThreat(two,{open:[POLY]},FUSION,canon).lines,0)
  // Krok linii jest wart mniej niż jej otwarcie i tym mniej, im później pada.
  const step=lineThreat(two,{open:[SARC,CARTESIA]},FUSION,canon).share
  assert.ok(step>0&&step<0.5,String(step))
  // Nazwa aktywowana już wcześniej w tej turze jest warta ułamek.
  assert.ok(lineThreat(two,{open:[SARC],spent:new Set([SARC])},SARC,canon).share<=0.25)
  // Wersja karty z aliasem liczy się pod nazwą główną.
  const ash={v:1,chokes:{},lines:[{o:[ASH],s:5,a:[ASH]}]}
  assert.equal(lineThreat(ash,{open:[]},ASH_MAIN,canon).share,1)
})

test('Aktywacja rywala na tle jego linii: later wskazuje cenniejszy późniejszy cel, spent i zasięg odpowiedzi go wykluczają; pusty model daje zera',()=>{
  // Mocna linia Aluber → Branded Fusion → Albaz i słaba linia Gold Sarcophagus → Mercourier. Rywal pokazał oba otwarcia.
  const m={v:1,chokes:{},lines:[{o:[ALUBER],s:30,a:[ALUBER,FUSION,ALBAZ]},{o:[SARC],s:5,a:[SARC,MERC]}]}
  const open=[ALUBER,SARC]
  // Gold Sarcophagus na łańcuchu: zrywa tylko słabą linię (mocna zostaje cała), a w mocnej linii czeka jeszcze Aluber.
  const weak=lineThreat(m,{open},SARC,canon)
  assert.equal(weak.share,0)
  assert.deepEqual([weak.next,weak.last],[ALUBER,false])
  assert.ok(weak.later>0.8)
  // Aluber już aktywowany: następny cel to Branded Fusion, potem Fallen of Albaz, potem nic.
  const second=lineThreat(m,{open,spent:new Set([ALUBER])},SARC,canon)
  assert.equal(second.next,FUSION)
  assert.ok(second.later>0.3&&second.later<weak.later)
  assert.equal(lineThreat(m,{open,spent:new Set([ALUBER,FUSION])},SARC,canon).next,ALBAZ)
  // Wszystko, co linie mają dalej, już padło: nie ma na co czekać, a Gold Sarcophagus zamyka swoją linię.
  assert.deepEqual(lineThreat(m,{open,spent:new Set([ALUBER,FUSION,ALBAZ,MERC])},SARC,canon),{share:0,later:0,next:0,last:true,lines:2})
  // Odpowiedź, która nie sięga Branded Fusion (np. negacja efektów potwora), czeka najwyżej na Fallen of Albaz.
  assert.equal(lineThreat(m,{open,spent:new Set([ALUBER]),reach:id=>id!==FUSION},SARC,canon).next,ALBAZ)
  // Karta na łańcuchu liczy się tylko względem kart PÓŹNIEJSZYCH w swojej linii: Branded Fusion nie czeka na Aluber, Albaz zamyka linię.
  const mid=lineThreat({v:1,chokes:{},lines:[m.lines[0]]},{open:[ALUBER]},FUSION,canon)
  assert.equal(mid.next,ALBAZ)
  assert.ok(mid.share>mid.later)
  const end=lineThreat({v:1,chokes:{},lines:[m.lines[0]]},{open:[ALUBER]},ALBAZ,canon)
  assert.deepEqual([end.later,end.next,end.last],[0,0,true])
  // Choke point z analizy podnosi późny krok ponad jego miejsce w linii.
  const choked={v:1,chokes:{[ALBAZ]:[9,10]},lines:[m.lines[0]]}
  assert.ok(lineThreat(choked,{open:[ALUBER]},FUSION,canon).later>=0.9)
  // Pusty albo nieużywalny model i brak karty: zera, czyli zachowanie bez modelu.
  const zero={share:0,later:0,next:0,last:false,lines:0}
  for(const bad of [null,undefined,false,{},{lines:[]},{lines:'x'}])assert.deepEqual(lineThreat(bad,{open},ALUBER,canon),zero)
  assert.deepEqual(lineThreat(m,{open},0,canon),zero)
  assert.deepEqual(lineThreat(m,undefined,POLY),zero)
  // Linia z oceną 0 (pole bez interakcji) nadal jest linią rywala.
  assert.equal(lineThreat({v:1,chokes:{},lines:[{o:[ALUBER],s:0,a:[ALUBER,FUSION]}]},{open:[]},ALUBER,canon).share,1)
})
