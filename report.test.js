// Raport talii (report.js): statystyki na sztucznym pliku przykładowym selfplay-example.jsonl (80 gier i jedna awaria; karty, zagrania i linie o ustalonych wynikach).
import test from 'node:test'
import assert from 'node:assert/strict'
import {readGames} from './selfplay.js'
import {buildReport,formatReport,wilson,verdict,rate,MIN_SAMPLE} from './report.js'

const near=(x,y,eps=1e-3)=>assert.ok(Math.abs(x-y)<eps,x+' ≠ '+y)

test('Raport talii: statystyki na sztucznym pliku przykładowym',()=>{
  const games=readGames(new URL('selfplay-example.jsonl',import.meta.url).pathname)
  assert.equal(games.length,81)
  const X=68468459,F=45883110,E=69680031,Y=1984618,R=19304410
  const r=buildReport(games,{deck:{name:'example',main:[X],extra:[]},meta:{rival:{name:'rywal'},level:'fast',shuffle:2},sides:['a']})
  assert.equal(r.format,'tcg-deck-report');assert.equal(r.version,1)
  assert.deepEqual(r.source.excluded,{crash:1,stopped:0})
  const o=r.overall
  assert.equal(o.games,80);assert.equal(o.turnLimit,1);assert.equal(o.draws,0)
  assert.deepEqual([o.first.n,o.first.wins,o.second.n,o.second.wins],[40,20,40,20])
  assert.equal(o.firstVsSecond,null)
  const decided=Array.from({length:79},(_,i)=>3+(i+1)%5)
  near(o.turns.meanDecided,decided.reduce((s,v)=>s+v,0)/79)
  near(o.turns.mean,(decided.reduce((s,v)=>s+v,0)+40)/80)
  assert.deepEqual(o.turns.distribution,{3:15,4:16,5:16,6:16,7:16})
  // Przedział Wilsona 30/40: 0,598–0,858; 10/40: 0,142–0,402 (rozłączne, więc „lepsza”).
  const x=r.handCards.find(c=>c.code===X)
  assert.deepEqual([x.with.n,x.with.wins,x.without.n,x.without.wins],[40,30,40,10])
  near(x.with.ci[0],0.5981);near(x.with.ci[1],0.8581);near(x.without.ci[0],0.1419);near(x.without.ci[1],0.4019)
  assert.equal(x.verdict,'lepsza')
  assert.equal(r.handCards.find(c=>c.code===F).verdict,'gorsza')
  // 20/40 kontra 20/40: przedziały się pokrywają, bez oceny.
  assert.equal(r.handCards.find(c=>c.code===E).verdict,null)
  // Karty w każdej ręce albo z grupą < 30: bez porównania, tylko liczba gier.
  assert.deepEqual(r.handCardsSmall.map(c=>[c.code,c.n]).sort((p,q)=>p[0]-q[0]),[[Y,80],[R,80],[19096726,20],[62962630,60]].sort((p,q)=>p[0]-q[0]))
  // Pary z obiema grupami ≥ 30: X lub F lub E lub W z Y albo R (8) oraz 62962630 z W, z E i z F (3).
  assert.equal(r.handPairs.length,11)
  assert.deepEqual(r.handPairs[0].codes.includes(X)&&r.handPairs[0].verdict,'lepsza')
  // Pierwsza własna tura jako pierwszy: zagrania w 20 z 40 gier (< 30) nie są porównywane; pierwsze zagrania w wygranych i przegranych.
  const f=r.firstTurn.first
  assert.deepEqual(f.plays,[])
  assert.equal(f.openers.won.games,20)
  assert.deepEqual(f.openers.won.top.map(t=>[t.key,t.count]),[['a:'+X+'#0',15],['n:'+F,5]])
  assert.deepEqual(f.openers.lost.top.map(t=>[t.key,t.count]),[['n:'+F,15],['a:'+X+'#0',5]])
  assert.deepEqual(f.fields.ranked,[])
  assert.deepEqual(f.fields.byInteractions.map(b=>[b.interactions,b.n,b.wins]),[[0,20,5],[2,20,15]])
  assert.deepEqual(f.fields.common.map(b=>[b.key,b.n,b.wins]),[['(puste pole)',20,5],['m'+X+'+ s'+Y+'-',20,15]])
  // Linie: z linią 30/40, bez 10/40.
  const line=r.lines.find(l=>l.key===String(X)),plan=r.lines.find(l=>l.key==='(plan bez linii z biblioteki)')
  assert.equal(line.label,'Fallen of Albaz ('+X+')')
  // Z biblioteką przebiegu linia jest podpisana kartami otwarcia.
  const named=buildReport(games,{deck:{name:'example',main:[X],extra:[]},meta:null,sides:['a'],libraries:[{key:String(X),opening:[X,Y]}]})
  assert.equal(named.lines.find(l=>l.key===String(X)).label,'Fallen of Albaz + Nadir Servant ['+X+']')
  assert.deepEqual([line.games,line.wins,line.without.n,line.without.wins,line.verdict],[40,30,40,10,'lepsza'])
  assert.deepEqual([plan.games,plan.wins,plan.verdict],[40,10,'gorsza'])
  // Lustro: dwie obserwacje na grę.
  const m=buildReport(games,{deck:{name:'example',main:[X],extra:[]},meta:null,sides:['a','b']})
  assert.equal(m.overall.observations,160);assert.equal(m.source.mirror,true)
  const text=formatReport(r)
  assert.match(text,/Wygrane jako pierwszy: 50\.0% \[\d+\.\d%–\d+\.\d%\] n=40/)
  assert.match(text,/LEPSZA/)
  assert.match(text,/średnio tur: \d+\.\d\d \(rozstrzygnięte: \d+\.\d\d, n=79\)/)
})

test('Raport talii: przedział Wilsona i ocena „lepsza” tylko przy rozłącznych przedziałach i próbie ≥ 30',()=>{
  near(wilson(0,10)[1],0.2775);assert.equal(wilson(0,10)[0],0)
  near(wilson(5,10)[0],0.2366);near(wilson(5,10)[1],0.7634)
  assert.equal(MIN_SAMPLE,30)
  assert.equal(verdict(rate(29,29),rate(0,29)),null)
  assert.equal(verdict(rate(30,30),rate(0,30)),'lepsza')
  assert.equal(verdict(rate(18,30),rate(12,30)),null)
})
