// Self-play: powtarzalność (1 i 2 wątki), wznawianie, format wiersza, obserwator zapisu bez wpływu na AI.
// Bez zegara ściennego: gry w trybie untimed, porównywane są same wiersze. Krótkie gry (limit 4 tur, poziom selfplay).
import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,appendFileSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {readDeck,deckHash,runGames,prepare,readGames,playSelfGame,firstOf,dataDir,runName,learnedOf,FORMAT} from './selfplay.js'
import {buildReport} from './report.js'
import {knowledge,fieldBonus,PRIOR,LEARN_W} from './learn.js'
import {createTraining} from './simulator.js'
import {LEVELS} from './sim-ai.js'
import {spareCores,twinStats} from './engine.js'

const deck=readDeck(new URL('branded.ydk',import.meta.url).pathname),TURNS=4,LEVEL='selfplay',SEED=1

test('Self-play: te same ziarna przy 1 i 2 wątkach dają identyczny plik, przerwany przebieg wznawia się od brakujących ziaren',async()=>{
  const root=mkdtempSync(join(tmpdir(),'selfplay-test-'))
  try{
    const run=async(dir,seeds,threads)=>{
      const {libA,libB,file}=prepare({a:deck,b:deck,level:LEVEL,turns:TURNS,dir:join(root,dir)})
      const r=await runGames({a:deck,b:deck,libA,libB,level:LEVEL,turns:TURNS,seeds,threads,file}).promise
      return {r,file}
    }
    const one=await run('one',[1,2,3],1),two=await run('two',[1,2,3],2)
    assert.deepEqual(one.r,{played:3,skipped:0,interrupted:false})
    const text=readFileSync(one.file,'utf8')
    assert.equal(readFileSync(two.file,'utf8'),text)
    assert.deepEqual(readGames(one.file).map(g=>g.seed),[1,2,3])
    // Wznawianie: zapisana gra z ziarnem 2 i urwany ostatni wiersz (przerwany zapis); drugi przebieg gra tylko 1 i 3.
    const part=await run('resume',[2],1)
    appendFileSync(part.file,'{"v":1,"seed":3,"fir')
    const rest=await run('resume',[1,2,3],2)
    assert.deepEqual(rest.r,{played:2,skipped:1,interrupted:false})
    assert.equal(readFileSync(rest.file,'utf8'),text)
    // Ponowne polecenie nie gra nic i nie zmienia pliku.
    const again=await run('resume',[1,2,3],2)
    assert.deepEqual(again.r,{played:0,skipped:3,interrupted:false})
    assert.equal(readFileSync(again.file,'utf8'),text)
    // Inne ustawienia w tym samym katalogu są odrzucane (bez mieszania przebiegów).
    assert.throws(()=>prepare({a:deck,b:deck,level:'fast',turns:TURNS,dir:join(root,'one')}),/innym ustawieniem level/)
  }finally{rmSync(root,{recursive:true,force:true})}
})

test('Self-play: format wiersza gry, a obserwator zapisu nie zmienia decyzji AI',()=>{
  const lib=JSON.parse(JSON.stringify(prepare({a:deck,b:deck,level:LEVEL,turns:TURNS,dir:mkdtempSync(join(tmpdir(),'selfplay-row-'))}).libA))
  const g=playSelfGame({a:deck,b:deck,libA:lib,libB:lib,level:LEVEL,seed:6,turns:TURNS})
  assert.deepEqual(Object.keys(g),['v','seed','first','hands','winner','end','issue','turns','lp','log','pick'])
  assert.equal(g.v,2);assert.equal(FORMAT,2)
  // Wybór linii w pierwszej własnej turze: ręka, kandydaci z oceną AI, wybór AI i zagrany (bez eksploracji ten sam).
  for(const s of ['a','b']){const p=g.pick[s];if(!p)continue;assert.equal(p.k,p.a);assert.equal(p.x,0);assert.ok(p.n<=3&&p.n<=p.c.length&&Array.isArray(p.h))}assert.equal(g.seed,6);assert.equal(g.first,firstOf(6));assert.equal(firstOf(6),'a');assert.equal(firstOf(7),'b')
  for(const s of ['a','b']){assert.equal(g.hands[s].length,5);assert.ok(g.hands[s].every(id=>deck.main.includes(id)))}
  assert.ok([null,'a','b','draw'].includes(g.winner))
  assert.ok(['win','turn-limit'].includes(g.end),g.end)
  assert.equal(g.issue,null)
  assert.ok(g.log.length>=1&&g.log.length<=TURNS)
  g.log.forEach((t,i)=>{
    assert.equal(t.t,i+1)
    assert.equal(t.p,i%2===0?g.first:g.first==='a'?'b':'a')
    for(const p of t.plays){assert.ok(['a','b'].includes(p[0]));assert.ok(['a','n','s','f','t'].includes(p[1]));assert.ok(Number.isInteger(p[2]))}
    assert.equal(t.dmg.length,2);assert.equal(t.lp.length,2)
    for(const s of ['a','b']){const b=t.board[s];assert.ok(Array.isArray(b.fk)&&Number.isInteger(b.ix)&&Number.isInteger(b.tw)&&Number.isInteger(b.h))}
    for(const l of t.lines){assert.ok(['a','b'].includes(l.s));assert.ok(l.x>0&&l.x<=l.n)}
  })
  // Pierwsza tura: zagrania strony zaczynającej, a ręka startowa strony zaczynającej jest w zapisie przed jej pierwszą turą.
  assert.ok(g.log[0].plays.some(p=>p[0]===g.first))
  // Ten sam pojedynek bez obserwatora: te same linie AI obu stron, ten sam wynik i punkty życia.
  const t=createTraining({ai:deck,player:deck,seed:6,library:lib,turns:TURNS,first:'ai',shuffle:2,untimed:true,level:LEVEL,rival:{library:lib}})
  try{
    let s=t.begin();if(s.status==='ready')s=t.step()
    const info=t.info()
    assert.equal(info.winner===0?'a':info.winner===1?'b':null,g.winner)
    assert.deepEqual(info.lp,[g.lp.a,g.lp.b])
    const keys=list=>list.filter(l=>l.executed>0).map(l=>[l.turn,l.line?.key??null,l.executed,l.total])
    assert.deepEqual(keys(t.lines()),g.log.flatMap(x=>x.lines.filter(l=>l.s==='a').map(l=>[x.t,l.k,l.x,l.n])))
    assert.deepEqual(keys(t.rivalLines()),g.log.flatMap(x=>x.lines.filter(l=>l.s==='b').map(l=>[x.t,l.k,l.x,l.n])))
  }finally{t.close()}
})

test('Self-play: katalog danych, nazwa przebiegu, poziom selfplay',()=>{
  assert.equal(dataDir({TCG_HOME:'/x/y'}),'/x/y/selfplay')
  assert.equal(dataDir({XDG_DATA_HOME:'/d'}),'/d/TCG-Explorer/selfplay')
  assert.equal(runName(deck,deck,'fast'),'branded.'+deckHash(deck)+'-mirror-fast')
  assert.equal(deckHash({main:deck.main.slice().reverse(),extra:deck.extra}),deckHash(deck))
  assert.ok(LEVELS.selfplay.build<LEVELS.fast.build&&LEVELS.selfplay.runs<LEVELS.fast.runs)
  // Aplikacja (studio-worker.js) widzi tylko poziomy bez znacznika cli: Szybki, Normalny, Głęboki.
  assert.deepEqual(Object.keys(LEVELS).filter(k=>!LEVELS[k].cli),['fast','normal','deep'])
})

test('Self-play: kopia pojedynku z pamięci silnika (reuse) daje te same wiersze co odtwarzanie historii',async()=>{
  await spareCores(2)
  const lib=JSON.parse(JSON.stringify(prepare({a:deck,b:deck,level:LEVEL,turns:TURNS,dir:mkdtempSync(join(tmpdir(),'selfplay-reuse-'))}).libA))
  const row=(d,l,seed,reuse,turns=TURNS)=>JSON.stringify(playSelfGame({a:d,b:d,libA:l,libB:l,level:LEVEL,seed,turns,reuse}))
  const before=twinStats.made
  // Drugie ziarno korzysta już z linii skompilowanych w pierwszej grze.
  for(const seed of [7,8])assert.equal(row(deck,lib,seed,true),row(deck,lib,seed,false),'branded, ziarno '+seed)
  assert.ok(twinStats.made>before,'kopie z pamięci zostały użyte')
})

test('Self-play z raportem (learned): bez raportu tej talii gra jak dotąd, z raportem AI dolicza nauczoną ocenę pola',async()=>{
  await spareCores(2)
  const lib=JSON.parse(JSON.stringify(prepare({a:deck,b:deck,level:LEVEL,turns:TURNS,dir:mkdtempSync(join(tmpdir(),'selfplay-learned-'))}).libA))
  const game=(seed,more={})=>playSelfGame({a:deck,b:deck,libA:lib,libB:lib,level:LEVEL,seed,turns:TURNS,...more})
  const report=buildReport([7,8].map(seed=>game(seed)),{deck,meta:null,sides:['a','b']})
  // Raport innej talii jest pomijany: ta sama gra, w wierszu tylko pole learned.
  const plain=game(9),other=game(9,{learned:{...report,deck:{...report.deck,hash:'000000000000'}},learnedSide:'both'})
  assert.equal(other.learned,'ab')
  delete other.learned
  assert.deepEqual(other,plain)
  // Raport tej talii: obie strony liczą ocenę pola z dodatkiem z raportu w swojej pierwszej turze.
  const t=createTraining({ai:deck,player:deck,seed:9,library:lib,turns:TURNS,first:'player',shuffle:2,untimed:true,level:LEVEL,rival:{library:lib,learned:report},learned:report,reuse:true})
  try{
    let s=t.begin();if(s.status==='ready')s=t.step()
    const st=t.stats()
    assert.ok(st.ai.learnedRates>0&&st.rival.learnedRates>0,JSON.stringify([st.ai.learnedRates,st.rival.learnedRates]))
  }finally{t.close()}
  // Bez learned licznik stoi.
  const u=createTraining({ai:deck,player:deck,seed:9,library:lib,turns:2,first:'ai',shuffle:2,untimed:true,level:LEVEL,rival:{library:lib},reuse:true})
  try{let s=u.begin();if(s.status==='ready')s=u.step();assert.equal(u.stats().ai.learnedRates,0)}finally{u.close()}
  // Strona z raportem na przemian, niezależnie od tego, kto zaczyna (ziarno parzyste: a zaczyna).
  assert.deepEqual([4,5,6,7].map(s=>learnedOf('alt',s)),['a','a','b','b'])
  assert.deepEqual([4,5,6,7].map(firstOf),['a','b','a','b'])
  // Estymata ściągnięta ku średniej roli: pole z próbą 0 nie zmienia oceny, z dużą próbą zbliża się do własnej średniej.
  const k=knowledge({format:'tcg-deck-report',version:2,deck:{hash:'x'},learn:{first:{n:100,wins:40,lostNext:10,
    fields:{'ix0 tw0 m0 neg0 atk0':{n:0,wins:0,lostNext:0},'ix2 tw0 m1 neg0 atk<3000':{n:270,wins:270,lostNext:0}},lines:{}}}},'x')
  assert.equal(k.first.fields.get('ix0 tw0 m0 neg0 atk0').win,0)
  const f=k.first.fields.get('ix2 tw0 m1 neg0 atk<3000')
  assert.ok(Math.abs(f.win-((270+PRIOR*0.4)/(270+PRIOR)-0.4))<1e-9&&Math.abs(f.next-((0+PRIOR*0.1)/(270+PRIOR)-0.1))<1e-9)
  assert.ok(Math.abs(fieldBonus(k,'first',{fk:[],ix:0,tw:0,ic:[],h:0}))<1e-12)
  assert.ok(Math.abs(fieldBonus(k,'first',{fk:['m68468459+'],ix:2,tw:0,ic:[],h:0})-(LEARN_W.field*f.win-LEARN_W.next*f.next))<1e-9)
  assert.equal(knowledge(report,'000000000000'),null)
  assert.equal(knowledge({...report,version:1},null),null)
})

test('Self-play z eksploracją (--explore): wybór losowy spośród najlepszych linii z ziarna gry, bez eksploracji te same wiersze',async()=>{
  await spareCores(2)
  const root=mkdtempSync(join(tmpdir(),'selfplay-explore-'))
  try{
    const lib=JSON.parse(JSON.stringify(prepare({a:deck,b:deck,level:LEVEL,turns:2,dir:join(root,'x')}).libA))
    const game=(seed,explore=null)=>playSelfGame({a:deck,b:deck,libA:lib,libB:lib,level:LEVEL,seed,turns:2,explore})
    // p = 0: ta sama gra (poza polem explore), los nie zmienia niczego.
    const plain=game(SEED),zero=game(SEED,{p:0,n:3})
    assert.equal(zero.explore,0);delete zero.explore
    assert.deepEqual(zero,plain)
    // p = 1: strona z co najmniej dwoma kandydatami gra losowego z puli; ten sam wynik przy powtórzeniu.
    const one=game(SEED,{p:1,n:3}),again=game(SEED,{p:1,n:3})
    assert.deepEqual(one,again)
    const s=['a','b'].find(x=>one.pick[x]?.n>1)
    assert.ok(s,JSON.stringify(one.pick))
    assert.equal(one.pick[s].x,1)
    assert.ok(one.pick[s].c.slice(0,one.pick[s].n).some(c=>c[0]===one.pick[s].k))
    assert.equal(one.pick[s].a,plain.pick[s].a)
    // Katalog z wierszami starego formatu jest odrzucany z komunikatem; inny explore w tym samym katalogu też.
    const dir=join(root,'old')
    prepare({a:deck,b:deck,level:LEVEL,turns:2,dir})
    const meta=JSON.parse(readFileSync(join(dir,'meta.json'),'utf8'));meta.version=1
    writeFileSync(join(dir,'meta.json'),JSON.stringify(meta))
    assert.throws(()=>prepare({a:deck,b:deck,level:LEVEL,turns:2,dir}),/starym formacie \(wersja 1, obecna 2\)/)
    assert.throws(()=>prepare({a:deck,b:deck,level:LEVEL,turns:2,dir:join(root,'x'),explore:{p:1,n:3}}),/innym ustawieniem explore/)
    assert.throws(()=>createTraining({ai:deck,player:deck,seed:1,library:lib,explore:{p:2}}),/invalid-settings/)
  }finally{rmSync(root,{recursive:true,force:true})}
})
