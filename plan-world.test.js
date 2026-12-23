// Szybkie próby AI bez podglądania: pamięć opisów kart, kopia = odtworzenie, świat planu (plan-world.js), droga zapasowa i mecz wersji.
import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,rmSync,readFileSync,writeFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {Worker} from 'node:worker_threads'
import {OcgMessageType as M} from 'ocgcore-wasm'
import {card} from './cards.js'
import {effectParsed,effectTextLimit} from './board-effects.js'
import {parsePsct} from './psct.js'
import {cardSight,luckWatch,worldScript,scriptCode,BLANK} from './plan-world.js'
import {duelSteps,twin,worldInto,spareCores,freshCore,twinStats} from './engine.js'
import {createTraining,createBrain} from './simulator.js'
import {shuffle} from './trials.js'
import {matchStats,meanCI,t975} from './report.js'
import {playMatchGame,runMatch,codeHash,sideOptions,presetDeck,presetLibrary,gameHash} from './ai-match.js'

const bigints=(k,v)=>typeof v==='bigint'?String(v):v
const ASH=14558127,ASH_ART=14558128

test('Pamięć opisów kart: ten sam wynik co parsePsct, zamrożony, z ograniczoną liczbą tekstów',()=>{
  const c=card(ASH),one=effectParsed(c.text,c.type)
  assert.deepEqual(one,parsePsct(c.text,c.type))
  assert.equal(effectParsed(c.text,c.type),one)
  const frozen=x=>x===null||typeof x!=='object'||Object.isFrozen(x)&&Object.values(x).every(frozen)
  assert.ok(frozen(one))
  // Ten sam tekst przy innym typie karty to osobny wpis.
  assert.deepEqual(effectParsed(c.text,2),parsePsct(c.text,2))
  for(let i=0;i<=effectTextLimit();i++)effectParsed('Draw '+i+' cards.',2)
  assert.notEqual(effectParsed(c.text,c.type),one)
  assert.deepEqual(effectParsed(c.text,c.type),one)
})

test('Wiedza o ukrytych kartach: znany wierzch talii przechodzi do ręki, tasowanie go kasuje, rywal widzi tylko to, co pokazano',()=>{
  const s=cardSight([{1:10,64:3},{1:10,64:3}])
  assert.equal(s.knows(0,0,1,9),false)
  s.feed([{type:M.CONFIRM_DECKTOP,player:0,cards:[{code:1,controller:0,location:1,sequence:9},{code:2,controller:0,location:1,sequence:8}]}])
  assert.deepEqual([9,8,7].map(i=>s.knows(0,0,1,i,10)),[true,true,false])
  // Lista innej długości niż w silniku: ostrożnie nic nie wiemy.
  assert.equal(s.knows(0,0,1,9,11),false)
  s.feed([{type:M.DRAW,player:0,drawn:[{code:1}]}])
  assert.equal(s.knows(1,0,2,0),true)
  assert.equal(s.knows(0,0,1,8,9),true)
  s.feed([{type:M.SHUFFLE_DECK,player:0}])
  assert.equal(s.knows(0,0,1,8,9),false)
  // Karta z ręki na spód talii: zna ją ten, kto ją odłożył.
  s.feed([{type:M.DRAW,player:1,drawn:[{code:0}]},{type:M.MOVE,card:5,from:{controller:1,location:2,sequence:0,position:10},to:{controller:1,location:1,sequence:0,position:8}}])
  assert.deepEqual([s.knows(1,1,1,0),s.knows(0,1,1,0)],[true,false])
  // Układanie wierzchu: nową kolejność zna tylko układający.
  s.feed([{type:M.CONFIRM_DECKTOP,player:1,cards:[{code:1,controller:1,location:1,sequence:9}]},{type:M.SORT_CARD,player:1,cards:[{code:1,controller:1,location:1,sequence:9}]}])
  assert.deepEqual([s.knows(1,1,1,9),s.knows(0,1,1,9)],[true,false])
  // Materiały Xyz w komunikacie „idą” do strefy potwora, ale nie zajmują miejsca w Extra Decku ani na polu.
  s.feed([{type:M.MOVE,card:7,from:{controller:0,location:4,sequence:1,position:1},to:{controller:0,location:64,sequence:2,position:1,overlay_sequence:0}}])
  s.feed([{type:M.CONFIRM_CARDS,player:1,cards:[{code:8,controller:0,location:64,sequence:1}]}])
  assert.equal(s.knows(1,0,64,1,3),true)
  // Karta zakryta na polu, pokazana rywalowi, i przetasowanie zakrytych kart.
  s.feed([{type:M.CONFIRM_CARDS,player:0,cards:[{code:5,controller:1,location:8,sequence:2}]}])
  assert.equal(s.knows(0,1,8,2),true)
  s.feed([{type:M.SHUFFLE_SET_CARD,location:8,cards:[{from:{controller:1,location:8,sequence:2},to:{controller:1,location:8,sequence:2}}]}])
  assert.equal(s.knows(0,1,8,2),false)
})

const list=(...codes)=>codes.map(code=>({code,position:8}))
test('Skrypt świata planu: nie zależy od układu nieznanych kart, zachowuje skład talii i znane miejsca',()=>{
  const deck=[ASH_ART,42141493,97268402,31531914,26236560,32274490,42141493],world=(cards,knows=()=>false)=>worldScript((p,l)=>l===1&&p===0?list(...cards):l===2&&p===1?list(ASH,ASH):[],{viewer:0,knows,seed:7,stream:1000})
  const a=world(deck)
  assert.equal(world(deck.slice().reverse()).lua,a.lua)
  assert.deepEqual(a.rows.filter(r=>r[0]===0).map(r=>r[3]).sort(),deck.slice().sort())
  assert.deepEqual(a.rows.filter(r=>r[0]===1).map(r=>r[3]),[BLANK.monster,BLANK.monster])
  // Znana karta (wierzch) zostaje; reszta dalej nie zależy od układu.
  const top=(v,p,l,i)=>p===0&&l===1&&i===6,known=(p,l,i)=>top(0,p,l,i),moved=deck.slice(0,6).reverse().concat(deck[6])
  assert.deepEqual(world(deck,known).rows.filter(r=>r[0]===0).map(r=>r[2]),[0,1,2,3,4,5])
  assert.equal(world(moved,known).lua,world(deck,known).lua)
  // Inne ziarno decyzji to inny układ.
  assert.notDeepEqual(worldScript((p,l)=>l===1&&p===0?list(...deck):[],{viewer:0,knows:()=>false,seed:7,stream:1002}).rows,a.rows.slice(0,7))
  assert.equal(scriptCode(ASH_ART),ASH)
  assert.equal(scriptCode(ASH),ASH)
})

// Pojedynek doprowadzony do pierwszej swobodnej decyzji strony zaczynającej.
function idle(main){
  const expose={},duel=duelSteps({main,extra:[]},main.slice(-5),{expose,seed:[5n,6n,7n,8n],opponentDeck:presetDeck('unchained').main,turns:1})
  let v=duel.next().value
  while(v&&!v.over&&v.msg.type!==M.SELECT_IDLECMD)v=duel.next({type:8,index:null}).value
  assert.equal(v.msg.type,M.SELECT_IDLECMD)
  return {expose,duel}
}

test('Świat planu w silniku: każda przestawiona karta ma efekty i klasę Lua swojego nowego kodu, a prawdziwy pojedynek zostaje nietknięty',async()=>{
  await spareCores(2)
  // Zwykły potwór, inna grafika i zwykłe karty obok siebie: każda z trzech dróg wymiany.
  const main=[32274490,32274490,ASH_ART,ASH,...presetDeck('toon').main.filter(c=>card(c)).slice(0,36)]
  freshCore()
  const {expose,duel}=idle(main)
  try{
    const errors=expose.errors,real=()=>JSON.stringify([0,1].flatMap(p=>[1,2].map(l=>worldQuery(p,l))),bigints)
    const worldQuery=(p,l)=>expose.core.duelQueryLocation(expose.h,{controller:p,location:l,flags:3})
    const before=real()
    const copy=twin(expose,{},{viewer:0,knows:()=>false,seed:11,stream:1000,idle:true})
    assert.ok(copy)
    copy.return()
    assert.equal(real(),before)
    // Ten sam skrypt na tym pojedynku (tu wolno: zaraz go zamykamy) i odczyt efektów z Lua.
    worldInto(expose,{viewer:0,knows:()=>false,seed:11,stream:1000,idle:true})
    assert.notEqual(real(),before)
    const out=[]
    errors.push=(...x)=>out.push(...x)
    expose.core.loadScript(expose.h,'check.lua',`for i=0,Duel.GetFieldGroupCount(0,LOCATION_DECK,0)-1 do
      local c=Duel.GetFieldCard(0,LOCATION_DECK,i) local bad=0
      for _,e in ipairs({c:GetOwnEffects()}) do local d=(e:GetDescription() or 0)>>20 if d>100000 and math.abs(d-c:GetOriginalCode())>9 then bad=bad+1 end end
      local own=_G['c'..c:GetOriginalCodeRule()]
      Debug.Message(c:GetOriginalCode()..' '..#{c:GetOwnEffects()}..' '..bad..' '..tostring(own==nil or c:GetMetatable()==own or c:GetMetatable()==_G['c'..c:GetOriginalCode()])) end`)
    delete errors.push
    const rows=out.map(x=>x.split(' '))
    assert.equal(rows.length,35)
    for(const [code,count,foreign,own] of rows){
      assert.equal(foreign,'0','obce efekty: '+code)
      assert.equal(own,'true','obca klasa: '+code)
      assert.equal(Number(count)>0,!(card(+code).type&0x10),'efekty: '+code)
    }
    // Skład talii ten sam, z grafikami włącznie (Lua podaje kod podstawowej grafiki, zapytanie silnika kod karty).
    const deck=expose.core.duelQueryLocation(expose.h,{controller:0,location:1,flags:3}).filter(Boolean).map(c=>c.code)
    assert.deepEqual(deck.sort(),main.slice(0,-5).sort())
    assert.ok(deck.includes(ASH_ART)&&deck.includes(32274490))
  }finally{duel.return()}
})

test('Nieudany świat planu: kopia nie powstaje, rdzeń wraca do puli, a pojedynek gra dalej',async()=>{
  await spareCores(2)
  freshCore()
  const {expose,duel}=idle(presetDeck('unchained').main)
  try{
    const world={viewer:0,knows(){throw Error('brak wiedzy')},seed:1,stream:1000},failed=twinStats.failed
    for(let i=0;i<4;i++)assert.equal(twin(expose,{},world),null)
    assert.equal(twinStats.failed,failed+4)
    assert.throws(()=>worldInto(expose,world))
    const copy=twin(expose)
    assert.ok(copy)
    assert.equal(copy.next().value.msg.type,M.SELECT_IDLECMD)
    copy.return()
  }finally{duel.return()}
})

function play(options={},{deck='unchained',rival='branded',seed=3,turns=2,level='fast'}={}){
  freshCore()
  const hash=gameHash(),lib=presetLibrary(deck)
  const game=createTraining({ai:presetDeck(deck),player:presetDeck(rival),seed,library:lib,turns,first:'ai',shuffle:2,untimed:true,level,rival:{library:[],...options.rival},watch:hash.feed,...options.game})
  try{
    let s=game.begin()
    if(s.status==='ready')s=game.step()
    const plan=game.trace().find(e=>e.ev==='plan'||e.ev==='win-plan')
    return {hash:hash.get(),forks:game.stats().forks,plan:JSON.stringify(plan?.plan),fault:game.fault(),status:s.status}
  }finally{game.close()}
}

test('Kopia z pamięci i odtworzenie historii dają tę samą grę',async()=>{
  await spareCores(2)
  const copy=play({game:{reuse:true}}),replay=play({game:{reuse:false}})
  assert.ok(copy.forks.copied>20&&copy.forks.replayed===0,JSON.stringify(copy.forks))
  assert.ok(replay.forks.replayed>20&&replay.forks.copied===0)
  assert.equal(replay.hash,copy.hash)
  assert.deepEqual([copy.fault,replay.fault,copy.forks.lost,replay.forks.lost],[null,null,0,0])
})

// Osobny wątek: tylko tam silnik na pewno nie ma zapasowych rdzeni (tworzy je dopiero spareCores, a tu nikt o nie nie prosi).
test('Bez zapasowych rdzeni reuse po cichu wraca do odtwarzania historii, z tą samą grą',async()=>{
  const at=f=>JSON.stringify(new URL(f,import.meta.url).href)
  const code=`import {parentPort} from 'node:worker_threads'
    const {createTraining}=await import(${at('./simulator.js')}),{presetDeck,presetLibrary,gameHash}=await import(${at('./ai-match.js')})
    const hash=gameHash(),game=createTraining({ai:presetDeck('unchained'),player:presetDeck('branded'),seed:3,library:presetLibrary('unchained'),turns:1,first:'ai',shuffle:2,untimed:true,level:'selfplay',reuse:true,rival:{library:[]},watch:hash.feed})
    let s=game.begin();if(s.status==='ready')s=game.step()
    parentPort.postMessage({hash:hash.get(),forks:game.stats().forks,fault:game.fault()})`
  const alone=await new Promise((ok,fail)=>{const w=new Worker(new URL('data:text/javascript,'+encodeURIComponent(code)));w.on('message',ok);w.on('error',fail)})
  assert.deepEqual([alone.fault,alone.forks.copied,alone.forks.lost],[null,0,0])
  assert.ok(alone.forks.replayed>0)
  await spareCores(2)
  const copy=play({game:{reuse:true}},{turns:1,level:'selfplay'})
  assert.ok(copy.forks.copied>0)
  assert.equal(copy.hash,alone.hash)
})

test('AI nie zdradza planem niczego ukrytego: inny układ jego talii i inne ukryte karty gracza dają ten sam plan',async()=>{
  await spareCores(2)
  for(const deck of ['unchained','toon']){
    const at=stack=>play({game:{reuse:true,...(stack?{stack}:{})}},{deck,turns:1,seed:2}).plan
    const base=at(null)
    assert.ok(base?.length>10)
    assert.equal(at((own)=>{const v=own.slice(0,-5);shuffle(v,99,2);v.forEach((c,i)=>own[i]=c)}),base,deck+': własna talia')
    assert.equal(at((own,rival)=>shuffle(rival,77,2)),base,deck+': karty gracza')
  }
})

// Abominable Unchained Soul ma limit „raz na turę” zapisany na samej karcie (SetSPSummonOnce), a nie w efekcie. W tym ziarnie zostawał w miejscu
// prawdziwej karty w talii i zmieniał wybór kart z talii, a z nim plan.
test('Świat planu nie zdradza miejsca karty z limitem przywołań: odwrócona talia daje ten sam plan',async()=>{
  await spareCores(2)
  const at=stack=>play({game:{reuse:true,...(stack?{stack}:{})}},{deck:'unchained',turns:1,seed:20000002,level:'selfplay'}).plan,base=at(null)
  assert.ok(base?.length>10)
  assert.equal(at(own=>own.splice(0,own.length-5,...own.slice(0,-5).reverse())),base)
})

test('Mecz wersji: identyczne wersje dają 50% i zero zmienionych par, wynik nie zależy od liczby wątków',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'ai-match-'))
  try{
    const run=(threads,file)=>runMatch({pairs:[['branded','branded'],['unchained','cyber-dragon']],seeds:[21],threads,file:join(dir,file),setup:{x:{},y:{},level:'selfplay',threads,clock:false,turns:3}})
    const one=await run(1,'a.jsonl'),two=await run(3,'b.jsonl')
    const key=g=>g.pair.join()+g.xSide,hashes=l=>l.map(g=>key(g)+g.hash).sort()
    assert.deepEqual(hashes(two),hashes(one))
    const s=matchStats(one)
    assert.deepEqual([s.all.n,s.all.mean,s.changed,s.stopped],[2,0.5,0,0])
    await assert.rejects(async()=>run(2,'a.jsonl'),/innymi ustawieniami/)
  }finally{rmSync(dir,{recursive:true,force:true})}
})

test('Statystyka meczu: para jest jednostką, przerwana gra usuwa całą parę',()=>{
  const g=(seed,xSide,winner,o={})=>({pair:['p','q'],seed,xSide,winner,hash:seed+xSide,...o})
  const s=matchStats([g(1,'a','x'),g(1,'b','x'),g(2,'a','x'),g(2,'b','y'),g(3,'a','draw',{limit:true}),g(3,'b','y'),g(4,'a',null,{issue:'crash'}),g(4,'b','x'),g(5,'a','x')])
  assert.equal(s.all.n,3)
  assert.ok(Math.abs(s.all.mean-(1+0.5+0.25)/3)<1e-12)
  assert.deepEqual([s.incomplete,s.stopped,s.limits,s.changed],[2,1,1,3])
  for(const [df,t] of [[1,12.706],[4,2.776],[5,2.571],[10,2.228],[30,2.042],[120,1.98]])assert.ok(Math.abs(t975(df)-t)<0.005,df+': '+t975(df))
  assert.equal(meanCI([1]).ci,null)
  const m=meanCI([0,1,0,1])
  assert.ok(m.ci[0]<0&&m.ci[1]>1)
})

test('Los w turze AI: dobranie, moneta, losowe wskazanie i karty z wierzchu talii bez wyboru; szukanie w talii nim nie jest',()=>{
  const from=(controller,location,sequence)=>({controller,location,sequence,position:8})
  const move=(a,b)=>({type:M.MOVE,card:1,from:a,to:b}),grave=from(0,16,0)
  const w=luckWatch(40)
  assert.equal(w.feed({type:M.DRAW,player:0,drawn:[{},{}]}),true)
  assert.equal(w.feed({type:M.DRAW,player:1,drawn:[{}]}),false)
  assert.deepEqual([M.TOSS_COIN,M.TOSS_DICE,M.RANDOM_SELECTED].map(type=>w.feed({type,player:1})),[true,true,true])
  // Odrzucenie dwóch kart z wierzchu: 38, potem 37 kart w talii.
  assert.deepEqual([move(from(0,1,37),grave),move(from(0,1,36),grave)].map(w.feed),[true,true])
  // Karta spoza wierzchu, talia gracza i karta wybrana przez AI (także wierzch).
  assert.equal(w.feed(move(from(0,1,3),grave)),false)
  assert.equal(w.feed(move(from(1,1,39),from(1,16,0))),false)
  w.feed({type:M.SELECT_CARD,player:0,selects:[from(0,1,34)]})
  assert.equal(w.feed(move(from(0,1,34),from(0,2,0))),false)
  // Kopia liczy osobno, a rozpatrywanie następnego ogniwa kończy wybór.
  const c=w.copy()
  c.feed({type:M.CHAIN_SOLVING,chain_size:1})
  assert.equal(c.feed(move(from(0,1,33),grave)),true)
  assert.equal(w.feed(move(from(0,1,33),grave)),false)
  assert.equal(w.feed({type:M.SWAP_GRAVE_DECK,player:0}),false)
  assert.equal(w.feed(move(from(0,1,32),grave)),false)
})

test('Awaria silnika w kopii: próba idzie dalej w odtworzonym pojedynku z tą samą grą, a po trzech awariach gra wraca do odtwarzania',async()=>{
  await spareCores(2)
  // Słuchacz próby dostaje swoje komunikaty, a potem udaje awarię: tak samo przerywa ją błąd WebAssembly w środku kroku.
  const breaking=times=>{
    let left=times,heard=0
    return o=>createBrain({...o,fork(listener,k){
      // Najwyżej raz na próbę: odtworzenie po awarii ma już dojść do końca.
      let once=true
      return o.fork(ms=>{
        listener?.(ms)
        if(left&&++heard%40===0&&once){once=false;left--;throw new WebAssembly.RuntimeError('unreachable')}
      },k)
    }})
  }
  const at={turns:1,level:'selfplay'},base=play({game:{reuse:true}},at)
  const two=play({game:{reuse:true,brain:breaking(2)}},at),many=play({game:{reuse:true,brain:breaking(100)}},at)
  assert.deepEqual([two.hash,two.forks.broken,two.fault],[base.hash,2,null])
  assert.ok(two.forks.copied>=base.forks.copied&&two.forks.replayed===2)
  assert.equal(many.forks.broken,3)
  assert.ok(many.forks.replayed>3&&many.fault===null)
  // Rdzenie wróciły do puli.
  assert.equal(play({game:{reuse:true}},at).forks.replayed,0)
})

// Widok gry bez kodów kart, których AI nie widzi: ukryte karty rywala w komunikatach, pytaniach i odczytach pola.
function blinded(o){
  const hid=c=>!!(c.location&65)&&!(c.position&5)||c.location===2&&!(c.position&5)||!!(c.location&44&&c.position&10),blank=c=>c&&c.controller===1&&hid(c)&&!c.isPublic?{...c,code:BLANK.monster}:c
  const feed=m=>{
    if(m.type===M.DRAW&&m.player===1)return {...m,drawn:m.drawn.map(c=>c.position&5?c:{...c,code:0})}
    if(m.type===M.MOVE&&m.to.controller===1){const h=x=>!x.location||x.controller===1&&hid(x);if(h(m.from)&&h(m.to))return {...m,card:0}}
    if(m.type===M.SET&&m.controller===1)return {...m,code:0}
    if((m.type===M.SHUFFLE_HAND||m.type===M.SHUFFLE_EXTRA)&&m.player===1)return {...m,cards:m.cards.map(()=>0)}
    if(m.type===M.CONFIRM_CARDS&&m.player===1)return {...m,cards:m.cards.map(c=>c.controller===1&&hid(c)?{...c,code:0}:c)}
    return m
  }
  const brain=createBrain(o)
  return {...brain,feed:ms=>brain.feed(ms.map(feed)),move(m,v){
    const n={...m}
    for(const k of ['selects','select_cards','unselect_cards','cards','attacks'])if(Array.isArray(n[k]))n[k]=n[k].map(blank)
    return brain.move(n,{...v,msg:n,hand:p=>p===1?v.hand(1).map(()=>0):v.hand(0),
      query:(p,l,f)=>p===1?v.query(p,l,f).map(c=>c&&hid({...c,location:l})&&!c.isPublic?{...c,code:0,attack:undefined,defense:undefined}:c):l===1?v.query(p,l,f).map(c=>c&&{...c,code:0}):v.query(p,l,f)})
  }}
}
test('Cała gra bez kodów ukrytych kart w widoku AI jest tą samą grą (druga zakryta kopia aktywowanej karty nie zmienia odpowiedzi)',async()=>{
  await spareCores(2)
  // Ziarno 407: rywal aktywuje kartę, której druga kopia leży u niego zakryta.
  for(const [deck,rival,seed] of [['unchained','cyber-dragon',407],['skull-servant','memento',604]]){
    const game=brain=>{
      freshCore()
      const hash=gameHash(),g=createTraining({ai:presetDeck(deck),player:presetDeck(rival),seed,library:presetLibrary(deck),turns:8,first:seed%2===0?'ai':'player',shuffle:2,untimed:true,level:'fast',reuse:true,brain,rival:{library:presetLibrary(rival),brain},watch:hash.feed})
      try{
        const s=g.begin()
        if(s.status==='ready')g.step()
        return [hash.get(),g.fault()]
      }finally{g.close()}
    }
    assert.deepEqual(game(blinded),game(createBrain),deck+' '+seed)
  }
})

test('Wygrana zależna od układu talii nie jest pewna: AI ogłasza ją dopiero, gdy wychodzi w każdym sprawdzanym świecie',async()=>{
  await spareCores(2)
  // Cztery części Exodii i Upstart Goblin w ręce; piąta w talii. Sześć kart talii: szansa 1 do 6, a jedna karta: pewność.
  const pieces=[33396948,44519536,8124921,7902349],last=70903634,upstart=70368879,vanilla=32274490
  const events=(seed,rest)=>{
    const g=createTraining({ai:{name:'t',main:[...rest,...pieces,upstart],extra:[]},player:presetDeck('branded'),library:[],seed,shuffle:2,level:'fast',untimed:true,turns:1,reuse:true,
      stack:own=>own.splice(0,own.length,...rest,...pieces,upstart)})
    try{
      let s=g.step()
      while(s.status==='reaction')s=g.answer(s.options.find(o=>o.pass).id)
      assert.equal(g.fault(),null)
      return g.trace()
    }finally{g.close()}
  }
  const deck=[last,vanilla,vanilla,vanilla,vanilla,vanilla]
  let lucky=0
  for(let seed=1;seed<=16;seed++){
    const t=events(seed,deck)
    assert.ok(!t.some(e=>e.ev==='win-plan'),'ziarno '+seed)
    lucky+=t.some(e=>e.ev==='gamble'&&e.won)
  }
  // Świat planu trafiał na piątą część (szczęśliwa wygrana), a mimo to żadna nie została uznana za pewną.
  assert.ok(lucky>0)
  assert.ok(events(1,[last]).some(e=>e.ev==='win-plan'))
})

test('Mecz wersji: opcja jednej strony nie przechodzi na drugą, a nieznana jest odrzucana',()=>{
  for(const [option,value] of [['scan',false],['wary',false],['endPhase',false],['whole',false],['reuse',false],['fair',false],['guard',true],['level','selfplay']])for(const xSide of ['a','b']){
    // Wystarczą opcje obu mózgów: drugi z nich przerywa grę przed jej początkiem.
    const got={},spy=side=>o=>{got[side]=o;if(got.x&&got.y)throw Error('dość');return createBrain(o)}
    assert.throws(()=>playMatchGame({pair:['branded','branded'],seed:21,xSide,x:{[option]:value},y:{},brains:{x:spy('x'),y:spy('y')},level:'fast',turns:1,library:()=>[]}),/dość/)
    const k=option==='guard'?'shield':option,base=option==='level'?'fast':option!=='guard'
    assert.deepEqual([got.x[k],got.y[k]],[value,base],option+' '+xSide)
  }
  assert.throws(()=>sideOptions({scann:false},'fast'),/scann/)
  assert.throws(()=>sideOptions({level:'x'},'fast'),/Nieznany poziom/)
})

test('Mecz wersji: gra dłuższa niż limit jest przerywana, a mecz dochodzi do końca; zmieniony kod nie wznawia starego pliku',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'ai-match-'))
  try{
    const file=join(dir,'a.jsonl'),setup={x:{},y:{},level:'deep',threads:1,clock:false,limit:0.05,code:'1'},pairs=[['branded','branded']]
    const games=await runMatch({pairs,seeds:[21],threads:1,file,setup})
    assert.deepEqual(games.map(g=>[g.xSide,g.winner,g.issue]),[['a',null,'timeout'],['b',null,'timeout']])
    const s=matchStats(games)
    assert.deepEqual([s.all.n,s.incomplete,s.timeouts],[0,1,2])
    await assert.rejects(async()=>runMatch({pairs,seeds:[21],threads:1,file,setup:{...setup,code:'2'}}),/code/)
    // Skrót kodu zależy od treści modułów innej wersji i od talii.
    mkdirSync(join(dir,'old'))
    const put=text=>writeFileSync(join(dir,'old','simulator.js'),"import './part.js'\n"+text),hash=()=>codeHash([join(dir,'old')],['branded'])
    writeFileSync(join(dir,'old','part.js'),'1')
    put('a')
    const one=hash()
    assert.equal(hash(),one)
    put('b')
    assert.notEqual(hash(),one)
    put('a');writeFileSync(join(dir,'old','part.js'),'2')
    assert.notEqual(hash(),one)
    assert.notEqual(codeHash([],['branded']),codeHash([],['toon']))
  }finally{rmSync(dir,{recursive:true,force:true})}
})

test('Arena online: adapter wycinany z simulator.js (sites/arena-src/human.mjs) dalej gra i odtwarza partię',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'arena-')),at=f=>fileURLToPath(new URL(f,import.meta.url))
  try{
    writeFileSync(join(dir,'simulator.js'),readFileSync(at('./simulator.js')))
    execFileSync(process.execPath,[at('./sites/arena-src/human.mjs')],{cwd:dir})
    // Moduły projektu zostają na miejscu, w katalogu roboczym leży tylko wygenerowany adapter.
    const place=(name,text)=>writeFileSync(join(dir,name),text.replace(/from '(\.\/[^']+|ocgcore-wasm)'/g,(all,f)=>f==='./human.generated.js'?"from './human.generated.mjs'":"from '"+(f[0]==='.'?new URL(f,import.meta.url).href:import.meta.resolve(f))+"'"))
    place('human.generated.mjs',readFileSync(join(dir,'human.generated.js'),'utf8'))
    place('match-worker.mjs',readFileSync(at('./sites/arena-src/match-worker.js'),'utf8'))
    const {update}=await import(pathToFileURL(join(dir,'match-worker.mjs')).href),deck=id=>readFileSync(at('./'+id+'.ydk'),'utf8')
    const job={code:'a',first:0,lists:[deck('cyber-dragon'),deck('branded')],seed:[2,8,7],moves:[]}
    let state=update(job)
    for(let n=0;n<80&&state.winner==null&&state.sides[0].info.turn<4;n++){
      const options=state.sides[state.actor].state.options,find=re=>options.findIndex(o=>re.test(o.label))
      assert.ok(options.length)
      job.moves.push({i:[/^(Pas|Nie$)/,/^(Atak · |Przejdź do Battle Phase)/,/Zakończ turę/].map(find).find(i=>i>=0)??0,target:null,declare:null})
      state=update(job)
    }
    assert.ok(state.sides[0].info.turn>=3)
    assert.deepEqual(update({...job,code:'b'}),state)
  }finally{rmSync(dir,{recursive:true,force:true})}
})
