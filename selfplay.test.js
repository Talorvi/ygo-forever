// Self-play: powtarzalność (1 i 2 wątki), wznawianie, format wiersza, obserwator zapisu bez wpływu na AI.
// Bez zegara ściennego: gry w trybie untimed, porównywane są same wiersze. Krótkie gry (limit 4 tur, poziom selfplay).
import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,appendFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {readDeck,deckHash,runGames,prepare,readGames,playSelfGame,firstOf,dataDir,runName} from './selfplay.js'
import {createTraining} from './simulator.js'
import {LEVELS} from './sim-ai.js'
import {spareCores,twinStats} from './engine.js'

const deck=readDeck(new URL('branded.ydk',import.meta.url).pathname),TURNS=4,LEVEL='selfplay'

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
  assert.deepEqual(Object.keys(g),['v','seed','first','hands','winner','end','issue','turns','lp','log'])
  assert.equal(g.v,1);assert.equal(g.seed,6);assert.equal(g.first,firstOf(6));assert.equal(firstOf(6),'a');assert.equal(firstOf(7),'b')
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
