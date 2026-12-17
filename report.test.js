// Raport talii (report.js): statystyki na sztucznym pliku przykładowym selfplay-example.jsonl (80 gier i jedna awaria; karty, zagrania i linie o ustalonych wynikach).
import test from 'node:test'
import assert from 'node:assert/strict'
import {readGames} from './selfplay.js'
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {buildReport,formatReport,wilson,verdict,rate,MIN_SAMPLE,readReport,comparisons} from './report.js'
import {coarseKey,benjaminiHochberg,twoProportionP,handFeatures,choiceKnowledge,choosePick,choiceEstimate,startersOf,PRIOR} from './learn.js'

const near=(x,y,eps=1e-3)=>assert.ok(Math.abs(x-y)<eps,x+' ≠ '+y)

test('Raport talii: statystyki na sztucznym pliku przykładowym',()=>{
  const games=readGames(new URL('selfplay-example.jsonl',import.meta.url).pathname)
  assert.equal(games.length,81)
  const X=68468459,F=45883110,E=69680031,Y=1984618,R=19304410
  const r=buildReport(games,{deck:{name:'example',main:[X],extra:[]},meta:{rival:{name:'rywal'},level:'fast',shuffle:2},sides:['a']})
  assert.equal(r.format,'tcg-deck-report');assert.equal(r.version,3)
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

test('Raport talii w wersji 2: zgrubne pola, poprawka Benjaminiego–Hochberga i dane dla AI',()=>{
  const games=readGames(new URL('selfplay-example.jsonl',import.meta.url).pathname)
  const X=68468459,Y=1984618
  const r=buildReport(games,{deck:{name:'example',main:[X],extra:[]},meta:null,sides:['a']})
  // Zgrubny klucz: interakcje, wieże, potwory, negacja wśród interakcji, suma bazowego ATK odkrytych potworów (Fallen of Albaz 1800).
  assert.equal(coarseKey({fk:['m'+X+'+','s'+Y+'-'],ix:2,tw:0,ic:[],h:3}),'ix2 tw0 m1 neg0 atk<3000')
  assert.equal(coarseKey({fk:[],ix:6,tw:2,ic:[],h:0}),'ix4+ tw1+ m0 neg0 atk0')
  // Benjamini–Hochberg: q = min po większych rangach z p·n/ranga.
  const q=benjaminiHochberg([0.01,0.04,0.03,0.2])
  assert.deepEqual(q.map(x=>Math.round(x*1e4)/1e4),[0.04,0.0533,0.0533,0.2])
  assert.ok(twoProportionP(30,40,10,40)<0.001)
  assert.ok(twoProportionP(20,40,20,40)>0.999)
  // Każde porównanie ma p, q i significant; liczba porównań w method.
  const list=comparisons(r)
  assert.equal(r.method.comparisons,list.length)
  assert.ok(list.length>0&&list.every(x=>typeof x.p==='number'&&typeof x.q==='number'&&typeof x.significant==='boolean'&&x.q>=x.p))
  assert.equal(r.method.significant,list.filter(x=>x.significant).length)
  // Karta X: 30/40 kontra 10/40 jest istotna także po poprawce.
  assert.equal(r.handCards.find(c=>c.code===X).significant,true)
  // Zgrubne pola pierwszej tury: każda obserwacja z polem w dokładnie jednym kluczu; dane dla AI zgodne z porównaniami.
  for(const role of ['first','second']){
    const f=r.firstTurn[role],L=r.learn[role]
    assert.equal(f.fields.coarse.reduce((s,c)=>s+c.n,0),f.fields.byInteractions.reduce((s,c)=>s+c.n,0))
    assert.equal(L.n,f.games);assert.equal(L.wins,f.wins)
    assert.equal(Object.values(L.fields).reduce((s,v)=>s+v.n,0),f.fields.coarse.reduce((s,c)=>s+c.n,0))
    for(const c of f.fields.coarse)assert.deepEqual([L.fields[c.key].n,L.fields[c.key].wins,L.fields[c.key].lostNext],[c.n,c.wins,c.lostNext.wins])
  }
  // Linia X: w obu rolach razem 40 gier z linią, 30 wygranych (jak w porównaniu linii).
  const lx=['first','second'].map(role=>r.learn[role].lines[String(X)]??{n:0,wins:0})
  assert.deepEqual([lx[0].n+lx[1].n,lx[0].wins+lx[1].wins],[40,30])
  assert.match(formatReport(r),/istotne po poprawce: tak/)
  assert.match(formatReport(r),/Poprawka Benjaminiego–Hochberga na \d+ porównań/)
  // Plik raportu: wersje 3 i 2 czytane, wersja 1 odrzucana z komunikatem, jak przebudować.
  const dir=mkdtempSync(join(tmpdir(),'report-v-'))
  try{
    writeFileSync(join(dir,'v3.json'),JSON.stringify(r))
    assert.equal(readReport(join(dir,'v3.json')).version,3)
    writeFileSync(join(dir,'v2.json'),JSON.stringify({...r,version:2,choices:undefined}))
    assert.equal(readReport(join(dir,'v2.json')).version,2)
    writeFileSync(join(dir,'v1.json'),JSON.stringify({format:'tcg-deck-report',version:1,deck:{name:'branded'}}))
    assert.throws(()=>readReport(join(dir,'v1.json')),/wersję 1.*Przebuduj go: npm run report -- --deck branded\.ydk/)
    writeFileSync(join(dir,'x.json'),'{"a":1}')
    assert.throws(()=>readReport(join(dir,'x.json')),/nie jest raportem talii/)
  }finally{rmSync(dir,{recursive:true,force:true})}
})

test('Raport talii w wersji 3: tabela wyborów linii w pierwszej turze (tylko wybory losowe), estymata ściągnięta ku średniej, wybór AI z tabeli',()=>{
  // Sztuczne gry: ręka z kartami obu linii; linia A (otwarcie X) wygrywa 30 z 40 losowych wyborów, linia B (otwarcie F) 10 z 40.
  // Gry bez losowego wyboru (x = 0) nie trafiają do tabeli, nawet gdy wygrywa w nich zawsze B.
  const X=68468459,F=45883110,Y=1984618,ASH=14558127
  const lib=[{key:'A',opening:[X],picks:[0]},{key:'B',opening:[F],picks:[0]}]
  const games=[]
  const game=(seed,k,won,x)=>({v:2,seed,first:'a',hands:{a:[X,F,Y,Y,Y]},winner:won?'a':'b',end:'win',turns:5,lp:{a:8000,b:0},
    log:[{t:1,p:'a',plays:[],dmg:[0,0],lp:[8000,8000],board:{a:{fk:[],ix:0,tw:0,ic:[],h:3},b:{fk:[],ix:0,tw:0,ic:[],h:5}},lines:[]}],
    pick:{a:{t:1,h:[X,F,Y,Y,Y],c:[['B',5],['A',4.5]],a:'B',k,n:2,x}}})
  for(let i=0;i<40;i++)games.push(game(i,'A',i<30,1))
  for(let i=0;i<40;i++)games.push(game(100+i,'B',i<10,1))
  for(let i=0;i<20;i++)games.push(game(200+i,'B',true,0))
  const r=buildReport(games,{deck:{name:'example',main:[X],extra:[]},meta:null,sides:['a'],libraries:lib})
  const c=r.choices
  assert.deepEqual([c.games,c.withChoice,c.explored,c.agree],[100,100,80,60])
  // Cechy ręki poza kartami linii: przy A zostaje F (przedłużenie: sama otwiera linię B), przy B zostaje X; Y nie otwiera linii.
  const starters=startersOf(lib)
  assert.equal(handFeatures([X,F,Y,Y,Y],[X],starters),'ht0 ex1')
  assert.equal(handFeatures([X,F,ASH,ASH,Y],[],starters),'ht2+ ex2+')
  const a=c.cells.find(x=>x.line==='A'),b=c.cells.find(x=>x.line==='B')
  assert.deepEqual([a.role,a.features,a.with.n,a.with.wins,a.without.n,a.without.wins],['first','ht0 ex1',40,30,40,10])
  assert.equal(a.verdict,'lepsza');assert.equal(b.verdict,'gorsza')
  // Porównania komórek są w poprawce Benjaminiego–Hochberga całego raportu.
  assert.ok(comparisons(r).includes(a)&&typeof a.q==='number'&&a.significant===true)
  // Estymata: komórka ściągnięta ku linii, linia ku średniej roli (40/80) z siłą PRIOR.
  const line=(30+PRIOR*0.5)/(40+PRIOR)
  near(a.estimate,(30+PRIOR*line)/(40+PRIOR),1e-4)
  const k=choiceKnowledge(r)
  near(choiceEstimate(k,'first','ht0 ex1','A'),a.estimate,1e-4)
  // Nieznana komórka: estymata linii; nieznana linia: średnia roli.
  near(choiceEstimate(k,'first','ht2+ ex0','A'),line)
  near(choiceEstimate(k,'first','ht0 ex1','Z'),0.5)
  // Wybór: AI stawia B wyżej, tabela przestawia na A; przy odwrotnej kolejności zostaje wybór AI.
  assert.equal(choosePick(k,'first',[X,F,Y,Y,Y],lib.slice().reverse(),starters),1)
  assert.equal(choosePick(k,'first',[X,F,Y,Y,Y],lib,starters),0)
  assert.equal(choosePick(k,'second',[X,F,Y,Y,Y],lib.slice().reverse(),starters),0)
  assert.equal(choiceKnowledge({...r,version:2}),null)
  assert.match(formatReport(r),/Wybór linii w pierwszej własnej turze[\s\S]*wyborów losowych 80/)
  // Wiersze wersji 1 (bez pola pick) nadal dają raport z pustą tabelą.
  const old=buildReport(readGames(new URL('selfplay-example.jsonl',import.meta.url).pathname),{deck:{name:'example',main:[X],extra:[]},meta:null,sides:['a']})
  assert.deepEqual([old.choices.games,old.choices.explored,old.choices.cells.length],[0,0,0])
})
