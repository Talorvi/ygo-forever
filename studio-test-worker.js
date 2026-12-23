import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {seekerPlanRates} from './hand-data.js'
const read=f=>readFileSync(f,'utf8')
const results=[]
globalThis.self={postMessage:m=>{if(m.type==='error')throw Error(m.message);results.push(m)}}
await import('./studio.bundle.mjs')
const send=data=>self.onmessage({data})
await send({type:'init',payload:read('studio.payload')})
await send({type:'parse',ydk:read('demo.ydk')})
assert.equal(results.at(-1).total,118)
await send({type:'go',scope:'all',budget:2,target:84013237})
assert.equal(results.at(-1).type,'complete')
const batch=results.filter(m=>m.type==='result')
assert.equal(batch.length,118)
const lines=batch.flatMap(m=>m.lines)
assert.ok(lines.length)
assert.ok(lines.every(l=>l.frames.at(-1).monsters.includes(84013237)))
console.log('demo',lines.length)
results.length=0
await send({type:'parse',ydk:read('toon.ydk')})
await send({type:'go',scope:'solo',budget:6})
assert.equal(results.filter(m=>m.type==='result').length,25)
console.log('toon',results.flatMap(m=>m.lines||[]).length)
results.length=0
await send({type:'parse',ydk:read('demo.ydk')})
await send({type:'job',index:0,scope:'pairs',budget:2,target:84013237})
assert.equal(results.at(-1).lines.length,0)
assert.ok(results.at(-1).coverage.fields.some(f=>f.includes('m84013237+')))
await send({type:'probe',line:lines[0],trap:14558127})
assert.equal(results.at(-1).type,'report')
assert.ok(results.at(-1).report.rows[0].tests.some(t=>t.outcome==='miss'))
console.log('test okien OK')
const seed=JSON.parse(read('studio-seed.json'))
await send({type:'parse',ydk:read('toon.ydk')})
await send({type:'defense',line:seed.lines[1]})
const defense=results.at(-1)
assert.equal(defense.type,'defense')
console.log(defense.rows.map(r=>[r.issue,r.responses?.map(a=>[a.code,a.negated,a.issue])]))
assert.ok(defense.rows.every(r=>r.responses.some(a=>a.code===53094821&&a.negated)))
console.log('Obrona pola OK')
assert.equal(seed.lines.length,1129)
assert.equal(seed.lines.filter(l=>l.tags.includes('fresh')).length,322)
assert.ok(seed.lines.every(l=>Number.isInteger(l.next.options)))
await send({type:'followup',line:seed.lines[1]})
assert.deepEqual(results.at(-1).next,seed.lines[1].next)
await send({type:'parse',ydk:read('demo.ydk')})
await send({type:'job',index:0,scope:'all',budget:2,target:84013237,dual:true,simulate:true})
const first=results.at(-1)
assert.ok(first.coverage.runs>2&&first.coverage.runs<=4)
assert.ok(first.lines[0].next.options>=0)
await send({type:'rank',line:first.lines[0],count:3})
assert.equal(results.at(-1).ranking.reports.length,3)
await send({type:'job',index:0,scope:'all',budget:2,deep:true})
const deep=results.at(-1)
assert.ok(deep.coverage.runs>2&&deep.coverage.runs<=16)
assert.ok(deep.coverage.stats.deepest>0&&deep.lines.length)
assert.deepEqual(deep.coverage.issues,[])
console.log('Strategia OK')
const example=JSON.parse(read('sample09.json'))
await send({type:'parse',ydk:read('toon.ydk')})
await send({type:'handSetup',other:example.other,config:example.config})
assert.equal(results.at(-1).type,'handsReady')
await send({type:'handJob',index:0})
assert.deepEqual(results.at(-1).results,example.rows.map(rs=>rs[0]))
console.log('Ręce A/B OK')
await send({type:'pressure',ids:[94145021,24508238],line:seed.lines[1],policy:{budget:6,cap:3}})
const stress=results.at(-1)
assert.equal(stress.type,'pressure')
assert.equal(stress.report.groups[0].rows[1].result.kept,5)
assert.equal(stress.defense[0].best.independent,1)
console.log('Podwójna reakcja i obrona pola OK')
// Linia zapisana bez notatek dostaje je z ponownego odtworzenia decyzji; zapis niezgodny z silnikiem zgłasza błąd.
const bare={opening:seed.lines[1].opening,picks:seed.lines[1].picks,frames:seed.lines[1].frames.map(f=>({moves:f.moves}))}
await send({type:'describe',lines:[bare,{...bare,picks:[999]}]})
const told=results.at(-1)
assert.equal(told.type,'described')
assert.deepEqual(told.rows[0].notes,seed.lines[1].frames.map(f=>f.notes))
assert.deepEqual(told.rows[0].alts,seed.lines[1].frames.map(f=>f.quizzes.map(q=>q.notes)))
assert.ok(told.rows[1].issue)
assert.ok(told.strings[87209160].length>=2)
console.log('Opisy decyzji OK')
// Drugi etap skanu w pakiecie strony: Fire Formation - Tenki bez własnej linii dostaje linię Tri-Brigade Fraktall.
{
 const TENKI=57103969,FRAKTALL=87209160,ids=[...new Set((await send({type:'parse',ydk:read('toon.ydk')}),results.at(-1).deck.main))]
 await send({type:'job',index:ids.indexOf(FRAKTALL),scope:'solo',budget:2})
 const starter=results.at(-1),[job]=seekerPlanRates([{coverage:{opening:[TENKI],issues:[]},lines:[],rates:{}},starter],[TENKI])
 await send({type:'seeker',index:0,...job,simulate:true})
 const made=results.at(-1)
 assert.deepEqual([made.type,made.lines.length,made.lines[0].composed,made.lines[0].opening],['seekerLines',1,{seeker:TENKI,target:FRAKTALL},[TENKI]])
 assert.ok(made.lines[0].next&&made.rates[made.lines[0].key])
 console.log('Szukacz → starter OK')
}
// Własne combo w tym samym bundlu co strona: stan po wyborze, zapis, import pliku, warianty i linia ręczna w rankingu.
await send({type:'parse',ydk:read('toon.ydk')})
await send({type:'manual',hand:[45536531],picks:[]})
let own=results.at(-1).state
assert.equal(own.prompt.idle,true)
while(own.stages<2||!own.prompt.idle){
 await send({type:'manual',hand:[45536531],picks:[...own.picks,own.prompt.options[0].index]})
 own=results.at(-1).state
}
assert.ok(own.canEnd&&own.trail.some(t=>t.forced))
// Wyszukiwarka nazw do deklaracji działa na bazie z paczki: filtr Mind Scan (bez potworów Normalnych).
const mindFilter=['16','4611687126528950272','4611686048492158976']
await send({type:'names',opcodes:mindFilter,query:'ash blossom'})
const named=results.at(-1)
assert.deepEqual(named.list[0],{id:14558127,name:'Ash Blossom & Joyous Spring'})
assert.equal(named.cards[14558127].name,'Ash Blossom & Joyous Spring')
await send({type:'names',opcodes:mindFilter,query:'celtic guardian'})
assert.deepEqual(results.at(-1).list.filter(x=>x.id===91152256),[])
await send({type:'manualSave',hand:[45536531],picks:own.picks})
const kept=results.at(-1)
assert.equal(kept.type,'manualSaved')
assert.deepEqual([kept.line.tags,kept.line.picks],[['manual'],own.picks])
await send({type:'manualSave',text:JSON.stringify({opening:kept.line.opening,picks:kept.line.picks,frames:kept.line.frames.map(f=>({moves:f.moves}))})})
assert.equal(results.at(-1).line.source.kind,'import')
await send({type:'manualList',text:JSON.stringify({kind:'lines',version:2,lines:[kept.line,null]})})
assert.deepEqual(results.at(-1).results.map(x=>x.ok),[true,false])
assert.equal(results.at(-1).results[0].line.source.trim,undefined)
// Skracanie ręki w pakiecie strony: import z trim (każda linia, plik gracza, linia po linii) i „Skróć rękę” (manualTrim).
// Ręka z jednej karty nie ma czego zdejmować: zostaje sama próba w pochodzeniu linii, zapis decyzji bez zmian.
for(const [trim,mark] of [[true,[1,1]],['file',[1,undefined]],[[false,true],[undefined,1]]]){
 await send({type:'manualList',text:JSON.stringify({kind:'lines',version:2,lines:[{opening:kept.line.opening,picks:kept.line.picks},{opening:kept.line.opening,picks:kept.line.picks,origin:'manual'}]}),trim})
 assert.deepEqual(results.at(-1).results.map(x=>[x.ok,x.line.opening,x.line.picks,x.line.source.trim,x.line.source.hand]),mark.map(m=>[true,kept.line.opening,kept.line.picks,m,undefined]),String(trim))
}
await send({type:'manualTrim',line:{opening:kept.line.opening,picks:kept.line.picks,title:'Królik',source:kept.line.source}})
assert.deepEqual([results.at(-1).type,results.at(-1).cut,results.at(-1).stuck,results.at(-1).line.source,results.at(-1).line.title,results.at(-1).line.picks],['manualTrim',0,0,{kind:'manual',trim:1},'Królik',kept.line.picks])
const assisted={type:'manualText',hand:[45536531,45536531],text:`Królik
1. Funny Dark Rabbit`}
await send(assisted)
const guide=results.at(-1).guide
assert.equal(guide.stop.why,'many')
assert.deepEqual(guide.progress.picks,[])
await send({...assisted,progress:{...guide.progress,pick:1}})
assert.equal(results.at(-1).state.picks[0],1)
assert.equal(results.at(-1).guide.progress.meta[0].how,'manual')
results.length=0
await send({type:'variants',line:kept.line,budget:2})
const around=results.at(-1)
assert.equal(around.type,'variants')
assert.ok(around.report.found.some(f=>f.why==='better'&&f.line.source.from===kept.line.key))
const ticks=results.filter(m=>m.type==='progress'&&m.stage==='variants')
assert.deepEqual([ticks[0].done,ticks.at(-1).done,ticks.at(-1).total],[0,16,16])
await send({type:'insightLine',line:{key:kept.line.key,opening:kept.line.opening,picks:kept.line.picks,source:{kind:'manual'}},options:{traps:3,routes:0,search:12,defense:false}})
const ranked=results.at(-1)
assert.equal(ranked.type,'insight')
assert.deepEqual([ranked.coverage.manual,ranked.lines[0].key,ranked.study[0].key],[true,kept.line.key,kept.line.key])
assert.equal(ranked.study[0].routes[0].traps.length,3)
console.log('Własne combo OK',around.report.found.map(f=>f.why+' '+f.value))
// Trening z AI: pełny pojedynek przez worker. Tura 1 z linii biblioteki (raz z samymi pasami, raz z pierwszą legalną odpowiedzią gracza),
// potem tury na zmianę do wyniku albo limitu tur; na koniec osobna gra zakończona poddaniem.
await send({type:'parse',ydk:read('toon.ydk')})
const trainLines=seed.lines.filter(l=>l.picks?.length).map(l=>({key:l.key,opening:l.opening,picks:l.picks}))
const trainOver=t=>['handed','unsupported'].includes(t.state.status)
for(const react of [false,true]){
  await send({type:'train',op:'start',seed:7,player:read('toon.ydk'),library:trainLines})
  let turn=results.at(-1),reacted=0,acts=0,at=0,zones=0
  assert.deepEqual([turn.type,turn.state.status,turn.view.ai.hand,turn.view.you.cards.length,turn.log.length],['train','ready',5,5,0])
  for(let n=0;n<6000&&!trainOver(turn);n++){
    if(turn.info.turn!==at){at=turn.info.turn;acts=0}
    if(turn.state.status==='reaction'){
      const list=turn.state.options,mine=turn.info.turn%2===0,idle=turn.state.prompt==='SELECT_IDLECMD'
      if(turn.state.prompt==='SELECT_PLACE'){
        // Strefę wybiera gracz: każda opcja to jedna wolna strefa z miejscem na planszy.
        assert.ok(list.length>1&&list.every(o=>o.zone&&o.at.length===3&&/^Strefa · /.test(o.label)))
        zones++
      }
      const o=mine?(idle&&acts++<6&&list.find(o=>/^(Normal Summon|Ustaw)/.test(o.label)))||list.find(o=>/Battle Phase|^Atak/.test(o.label))||list.find(o=>/Zakończ/.test(o.label))||list.find(o=>o.pass)||list.at(-1)
        :react&&!reacted&&turn.info.turn===1&&list.find(o=>!o.pass)||list.find(o=>o.pass)||list[0]
      if(!mine&&turn.state.prompt==='SELECT_CHAIN'&&!o.pass)reacted++
      await send({type:'train',op:'answer',id:o.id,single:n%2===0})
    }else await send({type:'train',op:'step',single:true})
    turn=results.at(-1)
    assert.ok(!('hand' in turn.view.ai&&Array.isArray(turn.view.ai.hand)))
    assert.ok([...turn.view.ai.m,...turn.view.ai.s].every(c=>!c||!(c[1]&10)||c[0]===0))
  }
  assert.deepEqual([turn.state.status,turn.state.issue],['handed',null])
  assert.ok(['win','turn-limit'].includes(turn.info.end)&&turn.info.turn>2&&turn.info.turns===40)
  assert.ok(turn.lines.length&&turn.lines[0].executed>0&&turn.lines.every(l=>l.turn%2===1)&&Number.isInteger(turn.summary.interactions))
  assert.equal(turn.stops.length,reacted)
  assert.ok(turn.stops.every(x=>x.turn===1))
  assert.ok(turn.log.some(e=>e.label==='Koniec tury'&&e.turn===1)&&turn.log.some(e=>e.rival&&e.turn===2&&/^Zakończ turę/.test(e.label))&&turn.log.some(e=>!e.rival&&e.turn===3))
  assert.ok(zones>0)
  assert.deepEqual(Object.keys(turn.outcome),['survival','unhandled'])
  console.log('Trening z AI',react?'z reakcją':'pas','•',turn.info.end,'tura',turn.info.turn,'zwycięzca',turn.info.winner,'LP',turn.info.lp.join('/'),'• linie',turn.lines.map(l=>'T'+l.turn+' '+l.executed+'/'+l.total).join(', '),
    '• kroki',turn.log.length,'interakcje po turze 1',turn.summary.interactions,'przerwania',turn.stops.length,'reakcje AI',turn.replies.length,'wybory strefy',zones)
}
// Profil talii i strategia do formularza, potem gra z ręcznie wybraną strategią i poziomem.
await send({type:'train',op:'profile',library:trainLines})
const recognised=results.at(-1)
assert.deepEqual([recognised.type,recognised.pick.id,recognised.strategies.map(s=>s[0]),recognised.levels.map(l=>l[0])],['trainProfile','combo',['combo','control','aggro','midrange','stun'],['fast','normal','deep']])
assert.ok(recognised.pick.reason.length>20&&recognised.profile.cards===46)
await send({type:'train',op:'start',seed:7,player:read('demo.ydk'),library:trainLines,strategy:'aggro',level:'fast'})
assert.deepEqual([results.at(-1).info.strategy.id,results.at(-1).info.strategy.auto,results.at(-1).info.level],['aggro',false,'fast'])
await assert.rejects(async()=>send({type:'train',op:'start',seed:7,player:read('demo.ydk'),library:trainLines,strategy:'x'}),/Nieznana strategia/)
console.log('Trening z AI strategia',recognised.pick.name,'•',recognised.pick.reason)
// Zaczyna gracz: tura 1 jest jego (bez Battle Phase), AI gra turę 2 i gra toczy się do końca.
for(const first of ['player','random']){
  await send({type:'train',op:'start',seed:7,player:read('demo.ydk'),library:trainLines,first})
  let turn=results.at(-1),acts=0,at=0,battle1=false
  assert.deepEqual([turn.state.status,turn.info.first,turn.info.drawn,turn.view.ai.hand,turn.view.you.cards.length],['ready','player',first==='random',5,5])
  for(let n=0;n<6000&&!trainOver(turn);n++){
    if(turn.info.turn!==at){at=turn.info.turn;acts=0}
    if(turn.state.status==='reaction'){
      const list=turn.state.options,mine=turn.info.active===1,idle=turn.state.prompt==='SELECT_IDLECMD'
      if(mine&&turn.info.turn===1&&list.some(o=>/Battle Phase/.test(o.label)))battle1=true
      const o=mine?(idle&&acts++<6&&list.find(o=>/^(Normal Summon|Ustaw)/.test(o.label)))||list.find(o=>/Battle Phase|^Atak/.test(o.label))||list.find(o=>/Zakończ/.test(o.label))||list.find(o=>o.pass)||list.at(-1)
        :list.find(o=>o.pass)||list[0]
      await send({type:'train',op:'answer',id:o.id,single:false})
    }else await send({type:'train',op:'step',single:true})
    turn=results.at(-1)
    assert.equal(turn.info.active,turn.info.turn%2?1:0)
  }
  assert.deepEqual([turn.state.status,turn.state.issue,battle1],['handed',null,false])
  assert.ok(turn.log.some(e=>e.rival&&e.turn===1)&&turn.log.some(e=>!e.rival&&e.turn===2)&&turn.lines.every(l=>l.turn%2===0))
  console.log('Trening z AI, zaczyna gracz ('+first+')','•',turn.info.end,'tura',turn.info.turn,'zwycięzca',turn.info.winner,'• linie',turn.lines.map(l=>'T'+l.turn+' '+l.executed+'/'+l.total).join(', '))
}
await send({type:'train',op:'start',seed:7,player:read('demo.ydk'),library:trainLines})
await send({type:'train',op:'step',single:false})
await send({type:'train',op:'surrender'})
const gave=results.at(-1)
assert.deepEqual([gave.state.status,gave.state.issue,gave.info.end,gave.info.winner],['handed',null,'surrender',0])
assert.ok(gave.view&&gave.outcome)
console.log('Trening z AI poddanie OK, tura',gave.info.turn)
// Wiedza o archetypie talii gracza (scout): strona wysyła model z linii talii gracza (tu wbudowana Branded), worker przepuszcza tylko
// pola modelu. AI (Toon z biblioteką wbudowaną) zaczyna, odsłania rękę gracza (Mind Scan) i po jego dobraniu deklaruje kartę z jawnej ręki.
{
  const {scoutModel}=await import('./scout-data.js')
  const packed=id=>JSON.parse(read('presets/'+id+'.lines.json')).lines
  const scout=scoutModel(packed('branded')),toonLines=packed('toon').filter(l=>l.picks?.length).map(l=>({key:l.key,opening:l.opening,picks:l.picks,score:l.score}))
  assert.ok(scout.lines.length>50&&toonLines.length>50)
  // Śmieci zamiast modelu nie przerywają gry (AI gra wtedy bez wiedzy o archetypie).
  await send({type:'train',op:'start',seed:1,player:read('branded.ydk'),library:toonLines,scout:{lines:'x',deck:[1]},first:'ai',level:'fast'})
  assert.equal(results.at(-1).state.status,'ready')
  await send({type:'train',op:'start',seed:1,player:read('branded.ydk'),library:toonLines,scout:{...scout,deck:{main:[1,2,3]},hand:[4]},first:'ai',level:'fast'})
  let turn=results.at(-1)
  for(let n=0;n<600&&!trainOver(turn);n++){
    if(turn.state.status==='reaction'){
      // Tura gracza: gdy gracz dostaje Main Phase, AI miało już swoje okno po dobraniu.
      if(turn.info.turn===2&&turn.state.prompt==='SELECT_IDLECMD')break
      const list=turn.state.options
      await send({type:'train',op:'answer',id:(list.find(o=>o.pass)??list[0]).id,single:false})
    }else await send({type:'train',op:'step',single:false})
    turn=results.at(-1)
  }
  const mine=turn.log.filter(e=>!e.rival),sight=mine.filter(e=>e.scan),said=mine.filter(e=>e.declared&&e.turn===2)
  assert.equal(turn.info.turn,2)
  assert.ok(sight.length>=1&&/^AI widzi Twoją odkrytą rękę • kart: \d$/.test(sight[0].label),'brak wpisu o odkrytej ręce')
  assert.equal(said.length,1,'AI nie zadeklarowało nazwy po dobraniu gracza')
  assert.equal(said[0].label,'AI deklaruje · '+turn.cards[said[0].declared]?.name)
  // Zadeklarowana karta jest w jawnej ręce gracza (albo jest krokiem linii z niej); ręka AI zostaje liczbą, a wpisy nie niosą planu AI.
  assert.ok(turn.view.you.cards.includes(said[0].declared)||scout.lines.some(l=>l.o.every(id=>turn.view.you.cards.includes(id))&&l.a.includes(said[0].declared)))
  assert.ok(turn.view.you.open.every(x=>x===true))
  assert.ok(Number.isInteger(turn.view.ai.hand)&&turn.view.ai.cards.every(c=>c===0))
  assert.ok(!/ranked|drop|scout/.test(JSON.stringify([sight,said])))
  await send({type:'train',op:'surrender'})
  console.log('Trening z AI: wiedza o archetypie OK •',sight[0].label,'•',said[0].label,'(tura 2, faza '+said[0].phase+')')
}
// Droga do celu: cel z pola linii solvera, jedno otwarcie i lista otwarć, postęp, linia w formacie biblioteki.
await send({type:'parse',ydk:read('toon.ydk')})
await send({type:'job',index:0,scope:'solo',budget:2,deep:true})
const goalSource=results.at(-1).lines[0],goalEnd=goalSource.frames.at(-1)
const goalCards=[...goalEnd.monsters.filter(Boolean).map(id=>({id,zone:'monsters',face:goalEnd.facedown.includes(id)?'down':'up'})),...goalEnd.spells.filter(Boolean).map(id=>({id,zone:'spells',face:goalEnd.facedown.includes(id)?'down':'up'}))]
assert.ok(goalCards.length>0)
results.length=0
await send({type:'goal',scope:'opening',opening:goalSource.opening,budget:6,goal:{cards:goalCards}})
const goalOne=results.filter(m=>m.type==='goalResult')
assert.equal(goalOne.length,1)
assert.deepEqual([results.at(-1).type,results.at(-1).total],['goalDone',1])
assert.deepEqual([goalOne[0].result.reached,goalOne[0].result.fit,goalOne[0].result.missing,goalOne[0].result.issues],[true,1,[],[]])
const goalSaved=goalOne[0].line
assert.deepEqual([goalSaved.tags,goalSaved.source.kind,goalSaved.source.fit,goalSaved.opening],[['manual'],'goal',1,goalSource.opening])
assert.equal(goalSaved.picks.length,goalOne[0].result.decisions)
for(const c of goalCards)assert.ok(goalSaved.frames.at(-1)[c.zone].includes(c.id))
const goalSteps=results.filter(m=>m.type==='progress'&&m.stage==='goal')
assert.ok(goalSteps.length>2&&goalSteps.every((m,i)=>m.total===48&&(!i||m.done>=goalSteps[i-1].done))&&goalSteps.at(-1).done===48)
// zapisana droga przechodzi przez zwykły zapis linii własnej i przez ziarno kolejnego szukania
await send({type:'manualSave',hand:goalSaved.opening,picks:goalSaved.picks,extra:null})
assert.deepEqual(results.at(-1).line.frames.at(-1).monsters,goalSaved.frames.at(-1).monsters)
results.length=0
await send({type:'goal',scope:'opening',opening:goalSource.opening,budget:2,goal:{cards:goalCards},seed:goalSaved.picks})
assert.deepEqual([results.find(m=>m.type==='goalResult').result.reached,results.find(m=>m.type==='goalResult').result.reachedAt],[true,1])
results.length=0
await send({type:'goal',scope:'solo',budget:6,goal:{cards:goalCards.slice(0,1),monsters:1}})
const goalAll=results.filter(m=>m.type==='goalResult')
assert.equal(goalAll.length,25)
assert.ok(goalAll.every(m=>m.result.reached?m.line&&!m.result.missing.length:m.result.missing.length>0),'wynik to droga albo braki')
assert.ok(goalAll.some(m=>m.result.reached),'cel osiągnięty z choć jednego otwarcia solo: '+goalAll.map(m=>m.result.met).join(''))
assert.ok(goalAll.some(m=>!m.result.reached),'są otwarcia solo bez celu')
assert.deepEqual(goalAll.map(m=>m.done),goalAll.map((_,i)=>i+1))
results.length=0
await send({type:'goal',scope:'with',cards:goalSource.opening,budget:2,goal:{monsters:1}})
const goalWith=results.filter(m=>m.type==='goalResult')
assert.ok(goalWith.length>1&&goalWith.every(m=>m.result.opening.length<=2&&m.result.opening.includes(goalSource.opening[0])))
await assert.rejects(async()=>send({type:'goal',scope:'solo',budget:3,goal:{monsters:1}}),/Nieznany budżet/)
await assert.rejects(async()=>send({type:'goal',scope:'solo',budget:2,goal:{cards:[]}}),/żadnego wymagania/)
await assert.rejects(async()=>send({type:'goal',scope:'x',budget:2,goal:{monsters:1}}),/Nieznany zakres/)
console.log('Droga do celu OK',{decyzje:goalOne[0].result.decisions,rozgrywki:goalOne[0].result.runs,solo:goalAll.filter(m=>m.result.reached).length+'/25',pary:goalWith.length})
// Wariant „1.3 • do końca tury”: linia z etapem End Phase, w którym efekt z cmentarza wyszukuje kartę.
results.length=0
await send({type:'parse',ydk:read('branded.ydk')})
const brandedDeck=results.at(-1).deck,WHITE_DRAGON=73819701,MERCOURIER=19096726
const endIndex=[...new Set(brandedDeck.main)].indexOf(WHITE_DRAGON)
assert.ok(endIndex>=0)
await send({type:'job',index:endIndex,scope:'solo',budget:2,deep:true})
assert.ok(results.at(-1).lines.length&&results.at(-1).lines.every(l=>l.end===undefined&&l.frames.every(f=>!f.phase)))
await send({type:'job',index:endIndex,scope:'solo',budget:2,deep:true,end:true,simulate:true})
const ended=results.at(-1)
assert.deepEqual(ended.coverage.issues,[])
assert.ok(ended.lines.length&&ended.lines.every(l=>Number.isInteger(l.end)&&l.frames.at(-2).phase==='end'&&l.picks.length>l.end))
const endLine=ended.lines.find(l=>l.frames.at(-1).hand.includes(MERCOURIER))
assert.ok(endLine,'efekt End Phase dodaje Tri-Brigade Mercourier do ręki')
assert.ok(!endLine.frames.at(-2).hand.includes(MERCOURIER)&&endLine.frames.at(-2).moves.length)
// tura 3 liczona z części Main Phase tej linii; opisy kroków odtwarzają całą linię razem z End Phase
assert.ok(ended.lines.every(l=>Number.isInteger(l.next.options)))
await send({type:'followup',line:endLine})
assert.deepEqual(results.at(-1).next,endLine.next)
await send({type:'describe',lines:[{opening:endLine.opening,picks:endLine.picks,end:endLine.end,frames:endLine.frames.map(f=>({moves:f.moves}))}]})
assert.deepEqual(results.at(-1).rows[0].notes,endLine.frames.map(f=>f.notes))
console.log('Do końca tury OK',{linie:ended.lines.length,etapy:endLine.frames.length-1,endPhase:endLine.frames.at(-2).moves})
// Wariant „1.3 • FTK / obrażenia” na toon-ftk.ydk: Funny Dark Rabbit + Toon Cannon Soldier zadaje 1500 (trzy poświęcenia po 500: efekt „poświęć: zadaj” idzie na końcu rozgrywki).
{
  await send({type:'parse',ydk:read('toon-ftk.ydk')})
  const ids=[...new Set(results.at(-1).deck.main)],main=results.at(-1).deck.main
  const pairs=[...ids.map(a=>[a]),...ids.flatMap((a,i)=>ids.slice(i).filter(b=>a!==b||main.indexOf(a)!==main.lastIndexOf(a)).map(b=>[a,b]))]
  const index=pairs.findIndex(o=>o.length===2&&o.includes(45536531)&&o.includes(79875176))
  assert.ok(index>=0)
  await send({type:'job',index,scope:'all',budget:12,deep:true,burn:true,simulate:true})
  const burned=results.at(-1)
  assert.deepEqual(burned.coverage.issues,[])
  assert.equal(burned.coverage.stats.damage,1500)
  // trasa niesie obrażenia tylko wtedy, gdy je zadaje
  assert.ok(burned.lines.length&&burned.lines.every(l=>(l.damage===undefined||l.damage>0)&&l.end===undefined&&!l.win))
  assert.deepEqual([burned.lines[0].damage,burned.lines[0].lp,burned.lines[0].frames.at(-1).lp],[1500,6500,6500])
  await send({type:'describe',lines:[{opening:burned.lines[0].opening,picks:burned.lines[0].picks,frames:burned.lines[0].frames.map(f=>({moves:f.moves}))}]})
  assert.deepEqual(results.at(-1).rows[0].notes,burned.lines[0].frames.map(f=>f.notes))
  console.log('FTK / obrażenia OK',{linie:burned.lines.length,obrażenia:burned.lines.map(l=>l.damage)})
  // dalsze bloki pracują na talii Branded
  await send({type:'parse',ydk:read('branded.ydk')})
}
// Wariant „1.3 • OTK jako drugi” na skull-servant.ydk: Foolish Burial solo przeciw 1 potworowi (2500 ATK w ataku) zadaje 1300 w Battle Phase.
{
  await send({type:'parse',ydk:read('skull-servant.ydk')})
  const ids=[...new Set(results.at(-1).deck.main)],index=ids.indexOf(81439173)
  assert.ok(index>=0)
  await send({type:'job',index,scope:'solo',budget:2,deep:true,battle:'one',simulate:true})
  const fought=results.at(-1)
  assert.deepEqual(fought.coverage.issues,[])
  assert.equal(fought.coverage.stats.damage,1300)
  // linia OTK nie dostaje tury 3; etap Battle Phase z atakami, LP rywala na etapach
  assert.ok(fought.lines.length&&fought.lines.every(l=>l.battle==='one'&&Number.isInteger(l.bp)&&l.next===undefined&&l.end===undefined))
  const top=fought.lines[0]
  assert.deepEqual([top.damage,top.lp,top.frames.at(-1).lp,top.frames.at(-2).phase],[1300,6700,6700,'battle'])
  assert.deepEqual(top.frames.at(-2).attacks.map(a=>a.damage),[1300])
  await send({type:'describe',lines:[{opening:top.opening,picks:top.picks,battle:top.battle,bp:top.bp,frames:top.frames.map(f=>({moves:f.moves}))}]})
  assert.deepEqual(results.at(-1).rows[0].notes,top.frames.map(f=>f.notes))
  // zadania liczone od tury 1 odmawiają linii OTK
  await assert.rejects(async()=>send({type:'followup',line:top}),/OTK jako drugi/)
  await assert.rejects(async()=>send({type:'job',index,scope:'solo',budget:2,deep:true,battle:'three'}),/scenariusz/)
  console.log('OTK jako drugi OK',{linie:fought.lines.length,obrażenia:fought.lines.map(l=>l.damage)})
  await send({type:'parse',ydk:read('branded.ydk')})
}
// Wariant „1.3 • przez turę rywala” na unchained.ydk: Dominus Impulse solo; jedna z linii trzyma kartę w ręce do tury rywala
// i neguje Ancient Rules (na polu rywala zostaje 1 karta), linie kończą się na początku tury 3 bez osobnej „tury 3”.
{
  await send({type:'parse',ydk:read('unchained.ydk')})
  const ids=[...new Set(results.at(-1).deck.main)],index=ids.indexOf(40366667)
  assert.ok(index>=0)
  await send({type:'job',index,scope:'solo',budget:2,deep:true,rival:'special',simulate:true})
  const through=results.at(-1)
  assert.deepEqual(through.coverage.issues,[])
  assert.ok(through.lines.length&&through.lines.every(l=>l.rival==='special'&&Number.isInteger(l.end)&&l.next===undefined&&Array.isArray(l.lps)&&l.frames.some(f=>f.phase==='rival')))
  const held=through.lines.find(l=>l.end===0)
  assert.ok(held)
  // karty rywala spoza talii (Summoned Skull, Gene-Warped Warwolf) mają dane do planszy
  assert.ok(through.cards[70781052]&&through.cards[69247929])
  assert.deepEqual([held.removed,held.kept,held.theirs,held.frames.at(-2).phase,held.frames.at(-2).rivalMoves[0].label],[0,0,1,'rival','Rywal aktywuje · Ancient Rules'])
  await send({type:'describe',lines:[{opening:held.opening,picks:held.picks,end:held.end,rival:held.rival,frames:held.frames.map(f=>({moves:f.moves}))}]})
  assert.deepEqual(results.at(-1).rows[0].notes,held.frames.map(f=>f.notes))
  // zadania liczone od tury 1 odmawiają linii przez turę rywala
  await assert.rejects(async()=>send({type:'followup',line:held}),/przez turę rywala/)
  await assert.rejects(async()=>send({type:'job',index,scope:'solo',budget:2,deep:true,rival:'x'}),/scenariusz/)
  console.log('Przez turę rywala OK',{linie:through.lines.length,usunięte:through.lines.map(l=>l.removed),pole_rywala:through.lines.map(l=>l.theirs)})
  await send({type:'parse',ydk:read('branded.ydk')})
}
// Trening z AI dostaje linię do końca tury w całości (z polem end): gra rusza, AI przechodzi swoją turę razem z End Phase,
// a wpisy End Phase w przebiegu należą do AI i nie odsłaniają jego ręki.
await send({type:'train',op:'start',seed:4,player:read('branded.ydk'),library:[{key:endLine.key,opening:endLine.opening,picks:endLine.picks,end:endLine.end,score:10}],level:'fast'})
{
  let turn=results.at(-1)
  assert.deepEqual([turn.state.status,turn.state.issue??null],['ready',null])
  for(let n=0;n<3000&&!trainOver(turn)&&turn.info.turn<2;n++){
    if(turn.state.status==='reaction')await send({type:'train',op:'answer',id:(turn.state.options.find(o=>o.pass)??turn.state.options[0]).id,single:false})
    else await send({type:'train',op:'step',single:false})
    turn=results.at(-1)
    assert.ok(turn.view.ai.cards.every((c,i)=>c===0||turn.view.ai.peek[i]>0))
  }
  assert.deepEqual([turn.state.issue??null,turn.info.turn],[null,2])
  const late=turn.log.filter(e=>!e.rival&&e.turn===1&&e.phase===512)
  assert.ok(late.every(e=>!e.ep||typeof e.label==='string'))
  console.log('Trening z AI, linia do końca tury OK',{endPhase:late.map(e=>e.label)})
  await send({type:'train',op:'surrender'})
}
// „Własne combo” przez End Phase: krok przejścia z workera, decyzje End Phase, koniec tury i zapis linii z polem end.
{
  const hand=endLine.opening,before=endLine.picks.slice(0,endLine.end)
  await send({type:'manual',hand,picks:before})
  const idle=results.at(-1).state
  assert.deepEqual([idle.prompt.idle,idle.prompt.toEnd,idle.end,idle.over],[true,idle.prompt.options.length,null,false])
  await send({type:'manual',hand,picks:[...idle.picks,idle.prompt.toEnd],end:idle.picks.length})
  const asked=results.at(-1).state
  assert.ok(asked.end===endLine.end&&!asked.over&&asked.canEnd&&asked.prompt.options.length>1&&asked.trail[asked.end].end)
  await send({type:'manual',hand,picks:endLine.picks,end:endLine.end})
  const over=results.at(-1).state
  assert.ok(over.over&&over.frame.hand.includes(MERCOURIER)&&!over.prompt.options.length)
  await send({type:'manualSave',hand,picks:over.picks,end:over.end,extra:null})
  const kept=results.at(-1).line
  assert.deepEqual([kept.end,kept.picks,kept.frames.at(-2).phase,kept.source.kind],[endLine.end,endLine.picks,'end','manual'])
  // Zakończenie w trakcie End Phase: reszta dogrywa się odmową.
  await send({type:'manualSave',hand,picks:asked.picks,end:asked.end,extra:null})
  const early=results.at(-1).line
  assert.ok(early.end===endLine.end&&early.frames.at(-2).phase==='end'&&!early.frames.at(-1).hand.includes(MERCOURIER))
  // Eksport listy i ponowny import zachowują End Phase.
  const {listFile}=await import('./manual-data.js')
  await send({type:'manualList',text:JSON.stringify(listFile(brandedDeck,'Branded',[kept]))})
  const back=results.at(-1).results[0]
  assert.deepEqual([back.ok,back.line.end,back.line.picks,back.line.frames.at(-2).phase],[true,kept.end,kept.picks,'end'])
  console.log('Własne combo przez End Phase OK',{decyzje:kept.picks.length,end:kept.end,endPhase:kept.frames.at(-2).moves})
  // „Ranking linii”: linia ręczna z polem end liczona od pola po End Phase (ręka z Mercourierem, obrona pola po End Phase).
  const {manualBrief}=await import('./manual-data.js')
  await send({type:'insightLine',line:manualBrief([kept])[0],options:{traps:3,routes:0,search:12,defense:true}})
  const rankedEnd=results.at(-1)
  assert.equal(rankedEnd.type,'insight')
  assert.deepEqual([rankedEnd.lines[0].end,rankedEnd.lines[0].picks],[kept.end,kept.picks])
  assert.ok(rankedEnd.lines[0].frames.at(-1).hand.includes(MERCOURIER))
  assert.ok(Array.isArray(rankedEnd.study[0].routes[0].defense)&&rankedEnd.study[0].routes[0].defense.every(g=>g.verified>0),JSON.stringify(rankedEnd.study[0].routes?.[0]?.defense))
  // Zadanie rankingu z metodą „1.3 • do końca tury”: linie otwarcia z polem end.
  await send({type:'insight',index:endIndex,budget:2,end:true,options:{traps:3,routes:0,search:12,defense:false}})
  const rankedAll=results.at(-1)
  assert.ok(rankedAll.lines.length&&rankedAll.lines.every(l=>Number.isInteger(l.end))&&rankedAll.study.every(s=>!s.issue),JSON.stringify(rankedAll.study.map(s=>s.issue)))
  console.log('Ranking linii po End Phase OK',{linie:rankedAll.lines.length,ręka:rankedEnd.lines[0].frames.at(-1).hand.length})
}
// Pary do celu: lista par ze strony (goal-data.js), otwarcia rozdawane po jednym z numerem zadania jak między wątki,
// linia-ziarno z biblioteki prowadzona w parze, przerwanie z zachowaniem wyników.
results.length=0
await send({type:'parse',ydk:read('toon.ydk')})
const {goalPairs,goalBatch,goalSummary}=await import('./goal-data.js')
const pairList=goalPairs(results.at(-1).deck.main,{mode:'with',cards:goalSource.opening})
assert.ok(pairList.length>1&&pairList.every(o=>o.length===2&&o.includes(goalSource.opening[0])))
const pairBatch=goalBatch(pairList)
for(let n=0;n<3;n++){
 const j=pairBatch.take()
 results.length=0
 await send({type:'goal',scope:'opening',opening:j.opening,budget:2,goal:{cards:goalCards},job:j.index,seedLine:{opening:goalSaved.opening,picks:goalSaved.picks}})
 const got=results.find(m=>m.type==='goalResult')
 assert.deepEqual([got.job,results.at(-1).type,results.at(-1).job,got.result.opening,got.result.seeded],[j.index,'goalDone',j.index,j.opening,true])
 assert.equal(pairBatch.put(got.job,{...got.result,line:got.line}),true)
}
const pairOpen=pairBatch.take()
pairBatch.stop()
assert.deepEqual([pairBatch.put(pairOpen.index,{}),pairBatch.take(),pairBatch.results.length],[false,null,3])
const pairSum=goalSummary(pairBatch.results)
assert.equal(pairSum.done,3)
assert.ok(pairSum.reached>=1&&pairSum.cards[0].id===goalSource.opening[0],'para z kartą linii-ziarna dochodzi do jej pola')
assert.ok(pairBatch.results.filter(r=>r.reached).every(r=>r.line.opening.length===2&&r.line.source.kind==='goal'))
// linia-ziarno z ręki, której otwarcie nie zawiera, jest pomijana; zły zapis odrzucany
results.length=0
const pairFree=pairList.find(o=>o[0]!==o[1]).filter(id=>id!==goalSource.opening[0])
await send({type:'goal',scope:'opening',opening:pairFree,budget:2,goal:{monsters:1},job:9,seedLine:{opening:goalSaved.opening,picks:goalSaved.picks}})
assert.deepEqual([results.find(m=>m.type==='goalResult').job,results.find(m=>m.type==='goalResult').result.seeded],[9,undefined])
await assert.rejects(async()=>send({type:'goal',scope:'opening',opening:pairFree,budget:2,goal:{monsters:1},seedLine:{opening:1}}),/linia-ziarno/)
console.log('Pary do celu OK',{pary:pairList.length,osiagniete:pairSum.reached+'/3',decyzje:pairBatch.results.map(r=>r.decisions)})
// Linie dla ręki 3 kart w zbudowanym pakiecie: linia z biblioteki zawarta w ręce jako ziarno i punkt odniesienia, klucz ręki.
results.length=0
const handMain=pairList.flat().concat(goalSource.opening)
const handIds=[...goalSaved.opening,...[...new Set(handMain)].filter(id=>!goalSaved.opening.includes(id)).slice(0,3-goalSaved.opening.length)]
await send({type:'hand',hand:handIds,budget:2,deep:true,library:[{key:goalSaved.key,opening:goalSaved.opening,picks:goalSaved.picks}]})
const handGot=results.at(-1)
assert.equal(handGot.type,'handLines')
assert.ok(handGot.lines.length&&handGot.lines.every((l,i)=>l.key===handGot.coverage.opening.join('-')+'_h'+i&&l.opening.length===3&&l.hand.method==='1.3'))
assert.deepEqual(handGot.coverage.hand.base.opening,goalSaved.opening)
assert.ok(handGot.coverage.hand.best.interactions>=handGot.coverage.hand.base.interactions)
console.log('Ręka 3 kart OK',{reka:handGot.coverage.opening.length,linie:handGot.lines.length,ziarna:handGot.coverage.hand.seeds,zysk:handGot.coverage.hand.best.gain})
// Genesys w zbudowanym pakiecie: parse z trybem pojedynku, Własne combo z Fusion do głównej strefy (pole bez Extra Monster Zone),
// zapis i import linii w tym trybie; ta sama talia jako TCG ma pole z 7 strefami. Trening z AI startuje na zasadach talii gracza.
{
 const POLY=24094653,CYBER=70095154,TWIN=74157028,DOUBLE=43422537,WOLF=69247929,PEARL=71594310,own=[POLY,CYBER,CYBER,CYBER,DOUBLE,WOLF,WOLF,WOLF]
 const demoMain=read('demo.ydk').split('#extra')[0].split('\n').map(x=>x.trim()).filter(x=>/^\d+$/.test(x)).map(Number)
 // Called by the Grave: zakazana w TCG, więc talia przechodzi tylko jako talia z edytora (lenient); zapis combo działa mimo to.
 const CALLED=24224830
 const text=['#main',...own,...demoMain.filter(id=>!own.includes(id)&&id!==CALLED).slice(0,32),CALLED,'#extra',TWIN,PEARL,'!side',''].join('\n')
 await assert.rejects(async()=>send({type:'parse',ydk:text}),/Called by the Grave/)
 const fusion=async ruleset=>{
  results.length=0
  await send({type:'parse',ydk:text,lenient:true,...(ruleset?{ruleset}:{})})
  let st,picks=[]
  for(let i=0;i<40;i++){
   await send({type:'manual',hand:[POLY,CYBER,CYBER],picks})
   st=results.at(-1).state
   if(st.prompt.idle&&st.frame.monsters.includes(TWIN))break
   const o=st.prompt.idle?st.prompt.options.find(x=>/Aktywuj · Polymerization/.test(x.label)):st.prompt.options[0]
   picks=[...st.picks,o.index]
  }
  assert.ok(st.frame.monsters.includes(TWIN))
  await send({type:'manualSave',hand:[POLY,CYBER,CYBER],picks:st.picks})
  const saved=results.at(-1)
  assert.equal(saved.type,'manualSaved')
  await send({type:'manualSave',text:JSON.stringify({opening:saved.line.opening,picks:saved.line.picks})})
  assert.equal(results.at(-1).type,'manualSaved')
  return {frame:st.frame,saved:saved.line,imported:results.at(-1).line}
 }
 const g=await fusion('genesys'),t=await fusion()
 assert.deepEqual(g.frame.m.map(x=>x?.[0]??null),[TWIN,null,null,null,null])
 assert.deepEqual(t.frame.m.map(x=>x?.[0]??null),[TWIN,null,null,null,null,null,null])
 for(const l of [g.saved,g.imported])assert.equal(l.frames.at(-1).m.length,5)
 assert.equal(t.saved.frames.at(-1).m.length,7)
 await assert.rejects(async()=>send({type:'parse',ydk:text,lenient:true,ruleset:'mr3'}),/Nieznany tryb pojedynku/)
 results.length=0
 await send({type:'parse',ydk:text,lenient:true,ruleset:'genesys'})
 await send({type:'train',op:'start',seed:3,player:text,lenient:true,ruleset:'genesys',library:[],first:'player',level:'fast'})
 assert.equal(results.at(-1).state.status,'ready')
 await send({type:'train',op:'surrender'})
 console.log('Genesys OK',{pole:g.frame.m.length,tcg:t.frame.m.length,import:g.imported.frames.length})
}
