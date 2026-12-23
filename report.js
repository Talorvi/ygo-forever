// Raport talii z gier self-play (selfplay.js): plik <talia>.report.json w katalogu przebiegu i podsumowanie w konsoli.
// npm run report -- --deck A.ydk [--from katalog]
// Uczciwość: przy każdej liczbie wielkość próby, przedział Wilsona 95%; porównania „z kartą / bez” tylko przy próbie ≥ 30
// w obu grupach, a „lepsza” / „gorsza” tylko wtedy, gdy przedziały się nie pokrywają. Wersja 2: każde porównanie ma p-wartość
// (test dwóch proporcji) i q po poprawce Benjaminiego–Hochberga na wszystkie porównania raportu (significant: q < 0,05),
// zgrubne pola końca pierwszej własnej tury (learn.js coarseKey) i sekcję learn z surowymi licznikami dla AI (opcja learned).
import {readFileSync,writeFileSync,existsSync,readdirSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {card} from './cards.js'
import {dataDir,readDeck,deckHash,readGames,runName} from './selfplay.js'
import {coarseKey,coarseLabel,twoProportionP,benjaminiHochberg,handFeatures,startersOf,choiceKnowledge,choiceEstimate} from './learn.js'

// Wersja 3: tabela wyborów linii w pierwszej własnej turze (choices) z gier z eksploracją. Wersję 2 nadal można wczytać (learned w trybie 1).
export const REPORT_FORMAT='tcg-deck-report',REPORT_VERSION=3,REPORT_VERSIONS=[2,3],MIN_SAMPLE=30,Z=1.96,FDR=0.05
const name=id=>card(id)?.name??String(id)
// Przedział Wilsona 95% dla k sukcesów na n prób.
export function wilson(k,n,z=Z){
  if(!n)return [0,1]
  const p=k/n,d=1+z*z/n,c=p+z*z/(2*n),h=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))
  return [Math.max(0,(c-h)/d),Math.min(1,(c+h)/d)]
}
const r4=x=>Math.round(x*1e4)/1e4
export function rate(wins,n){return {n,wins,rate:n?r4(wins/n):null,ci:wilson(wins,n).map(r4)}}
// Kwantyl 97,5% rozkładu t Studenta (rozwinięcie Cornisha–Fishera; dla 1–4 stopni swobody wartości z tablic, bo rozwinięcie tam zawodzi).
const T975=[null,12.706,4.303,3.182,2.776]
export function t975(df){
  if(df<1)return NaN
  if(T975[df])return T975[df]
  const z=1.959964,z3=z**3,z5=z**5,z7=z**7
  return z+(z3+z)/(4*df)+(5*z5+16*z3+3*z)/(96*df*df)+(3*z7+19*z5+17*z3-15*z)/(384*df**3)
}
// Średnia i przedział 95% (t Studenta). Jedna obserwacja nie daje przedziału; zerowy rozrzut daje przedział zerowej szerokości, który nic nie dowodzi.
export function meanCI(values){
  const n=values.length
  if(!n)return {n,mean:null,ci:null}
  const mean=values.reduce((x,y)=>x+y,0)/n
  if(n<2)return {n,mean,ci:null}
  const half=t975(n-1)*Math.sqrt(values.reduce((x,v)=>x+(v-mean)**2,0)/(n-1)/n)
  return {n,mean,ci:[mean-half,mean+half]}
}
// Mecz wersji x i y (ai-match.js): jednostką jest para gier z tego samego ziarna z zamienionymi stronami, bo obie gry pary dzielą układ talii.
// Wygrana 1, remis i limit tur 0,5. Para z grą przerwaną albo brakującą odpada i jest liczona osobno (incomplete, stopped).
// changed: pary, w których obie gry mają inny skrót (te same skróty: wersje zagrały identycznie, wynik pary to zawsze 0,5).
export function matchStats(games){
  const pairs=new Map(),byName=new Map()
  for(const g of games){
    const k=g.pair.join(':')+':'+g.seed
    if(!pairs.has(k))pairs.set(k,{name:g.pair.join(' – ')})
    pairs.get(k)[g.xSide]=g
  }
  const point=g=>g.winner==='x'?1:g.winner==='y'?0:0.5,all=[]
  let incomplete=0,changed=0
  for(const p of pairs.values()){
    if(!p.a?.winner||!p.b?.winner){incomplete++;continue}
    const v=(point(p.a)+point(p.b))/2
    all.push(v)
    if(p.a.hash!==p.b.hash)changed++
    if(!byName.has(p.name))byName.set(p.name,[])
    byName.get(p.name).push(v)
  }
  return {all:meanCI(all),pairings:[...byName].map(([name,v])=>({name,...meanCI(v)})),games:games.length,incomplete,changed,
    stopped:games.filter(g=>!g.winner).length,timeouts:games.filter(g=>g.issue==='timeout').length,limits:games.filter(g=>g.limit).length,lost:games.reduce((n,g)=>n+(g.lost??0),0)}
}
// „lepsza” / „gorsza” tylko przy rozłącznych przedziałach i próbie ≥ MIN_SAMPLE po obu stronach.
export function verdict(x,y){
  if(x.n<MIN_SAMPLE||y.n<MIN_SAMPLE)return null
  return x.ci[0]>y.ci[1]?'lepsza':x.ci[1]<y.ci[0]?'gorsza':null
}
// Porównanie grup: gry, w których cecha wystąpiła, i reszta. Wynik tylko przy próbie ≥ MIN_SAMPLE w obu grupach.
function split(obs,has){
  let n=0,w=0,N=0,W=0
  for(const o of obs){if(has(o)){n++;w+=o.won}else{N++;W+=o.won}}
  if(n<MIN_SAMPLE||N<MIN_SAMPLE)return null
  const x=rate(w,n),y=rate(W,N)
  return {with:x,without:y,diff:r4(x.rate-y.rate),verdict:verdict(x,y)}
}
// Klucz zagrania: a:kod#n (efekt n karty), a:kod#dN (opis spoza tekstów karty, np. systemowy), a:kod#- (bez opisu), n/s/f/t:kod.
const playKey=p=>p[1]==='a'?'a:'+p[2]+'#'+(p[3]==null?'-':typeof p[3]==='string'?'d'+p[3]:p[3]):p[1]+':'+p[2]
function playLabel(k){
  const [kind,rest]=k.split(':'),[code,eff]=rest.split('#')
  const what={a:'aktywacja',n:'Normal Summon',s:'Special Summon',f:'Flip Summon',t:'ustawienie'}[kind]
  return name(Number(code))+' • '+what+(kind==='a'?eff==='-'?'':eff.startsWith('d')?' (opis '+eff.slice(1)+')':' (efekt '+eff+')':'')
}
// Obserwacje: jedna na grę i stronę grającą badaną talią (w lustrze dwie na grę, strony a i b).
export function observations(games,sides){
  const obs=[]
  for(const g of games){
    if(g.end==='crash'||g.end==='stopped'||!g.hands)continue
    for(const s of sides){
      const own=g.log.find(t=>t.p===s),field=own?.board?.[s]??null
      // Przegrana w turze rywala tuż po własnej pierwszej turze (np. OTK drugiej strony w turze 2).
      const lostNext=own&&g.end==='win'&&(g.winner==='a'||g.winner==='b')&&g.winner!==s&&g.turns===own.t+1?1:0
      obs.push({seed:g.seed,side:s,role:g.first===s?'first':'second',won:g.winner===s?1:0,decided:g.winner==='a'||g.winner==='b',draw:g.winner==='draw',
        end:g.end,turns:g.turns,hand:g.hands[s],
        plays:own?own.plays.filter(p=>p[0]===s).map(playKey):[],
        field,coarse:field?coarseKey(field):null,lostNext,
        lines:g.log.flatMap(t=>t.lines.filter(l=>l.s===s)),pick:g.pick?.[s]??null})
    }
  }
  return obs
}
function top(map,n){return [...map].sort((x,y)=>y[1]-x[1]||String(x[0]).localeCompare(String(y[0]))).slice(0,n)}
function firstTurn(obs){
  const keys=new Set(obs.flatMap(o=>o.plays))
  const plays=[]
  for(const k of keys){const s=split(obs,o=>o.plays.includes(k));if(s)plays.push({key:k,label:playLabel(k),...s})}
  plays.sort((x,y)=>y.with.n-x.with.n||x.key.localeCompare(y.key))
  const openers=won=>{
    const group=obs.filter(o=>o.won===won),m=new Map()
    for(const o of group){const k=o.plays[0]??'(brak zagrań)';m.set(k,(m.get(k)||0)+1)}
    return {games:group.length,top:top(m,10).map(([k,count])=>({key:k,label:k==='(brak zagrań)'?k:playLabel(k),count,share:r4(count/group.length)}))}
  }
  const byKey=new Map(),byIx=new Map(),byCoarse=new Map()
  for(const o of obs){
    if(!o.field)continue
    const k=o.field.fk.join(' ')||'(puste pole)'
    const a=byKey.get(k)??byKey.set(k,{n:0,wins:0}).get(k);a.n++;a.wins+=o.won
    const c=byCoarse.get(o.coarse)??byCoarse.set(o.coarse,{n:0,wins:0,lostNext:0}).get(o.coarse);c.n++;c.wins+=o.won;c.lostNext+=o.lostNext
    const b=byIx.get(o.field.ix)??byIx.set(o.field.ix,{n:0,wins:0}).get(o.field.ix);b.n++;b.wins+=o.won
  }
  const label=k=>k==='(puste pole)'?k:k.split(' ').map(x=>name(Number(x.slice(1,-1)))+(x.endsWith('-')?' (zakryta)':'')).join(', ')
  const fields=[...byKey].map(([k,v])=>({key:k,label:label(k),...rate(v.wins,v.n)})).sort((x,y)=>y.n-x.n||x.key.localeCompare(y.key))
  // Ranking pól: tylko pola z próbą ≥ MIN_SAMPLE, kolejność po dolnej granicy przedziału (ostrożna).
  const ranked=fields.filter(f=>f.n>=MIN_SAMPLE).sort((x,y)=>y.ci[0]-x.ci[0]||y.n-x.n)
  // Porównanie pola z resztą obserwacji tej roli (tylko przy próbie ≥ MIN_SAMPLE w obu grupach).
  for(const f of ranked){const x=split(obs,o=>o.field&&(o.field.fk.join(' ')||'(puste pole)')===f.key);if(x){f.without=x.without;f.verdict=x.verdict}}
  // Zgrubne pola: każde z wygranymi, ryzykiem przegranej w następnej turze rywala i porównaniem z resztą przy próbie ≥ MIN_SAMPLE.
  const coarse=[...byCoarse].map(([k,v])=>{
    const x=split(obs,o=>o.coarse===k)
    return {key:k,label:coarseLabel(k),...rate(v.wins,v.n),lostNext:rate(v.lostNext,v.n),...(x?{without:x.without,diff:x.diff,verdict:x.verdict}:{})}
  }).sort((x,y)=>y.n-x.n||x.key.localeCompare(y.key))
  const sizes=obs.filter(o=>o.coarse).map(o=>byCoarse.get(o.coarse).n).sort((x,y)=>x-y)
  return {games:obs.length,wins:obs.reduce((s,o)=>s+o.won,0),plays,openers:{won:openers(1),lost:openers(0)},
    lostNext:rate(obs.reduce((s,o)=>s+o.lostNext,0),obs.length),
    fields:{distinct:fields.length,common:fields.slice(0,15),ranked,
      coarse,coarseDistinct:coarse.length,coarseMedianSample:sizes.length?sizes[sizes.length>>1]:0,coarseCovered:sizes.length?r4(sizes.filter(n=>n>=MIN_SAMPLE).length/sizes.length):0,byInteractions:[...byIx].sort((x,y)=>x[0]-y[0]).map(([ix,v])=>({interactions:ix,...rate(v.wins,v.n)}))}}
}
// Tabela wyborów linii w pierwszej własnej turze. Do tabeli trafiają tylko wybory losowe (pick.x = 1): przy tej samej ręce AI mogło
// zagrać każdą z puli najlepszych linii, więc różnica wygranych między liniami nie jest skutkiem samej ręki.
const PRIOR_N=30
function choiceTable(obs,libraries){
  const openings=new Map(libraries.filter(l=>l?.key!=null&&Array.isArray(l.opening)).map(l=>[String(l.key),l.opening]))
  const starters=startersOf(libraries)
  const picked=obs.filter(o=>o.pick?.x===1&&o.pick.k!=null&&o.decided)
  const learn={}
  const rows=[]
  for(const role of ['first','second']){
    const o=picked.filter(x=>x.role===role),lines={},cells={},groups={}
    for(const x of o){
      const f=handFeatures(x.pick.h,openings.get(x.pick.k)??[],starters),k=x.pick.k
      const l=lines[k]??={n:0,wins:0};l.n++;l.wins+=x.won
      const c=cells[f+'|'+k]??={n:0,wins:0};c.n++;c.wins+=x.won
      const g=groups[f]??={n:0,wins:0};g.n++;g.wins+=x.won
    }
    learn[role]={n:o.length,wins:o.reduce((s,x)=>s+x.won,0),lines,cells}
    for(const [key,c] of Object.entries(cells)){
      const [f,k]=[key.slice(0,key.indexOf('|')),key.slice(key.indexOf('|')+1)],g=groups[f]
      rows.push({role,features:f,line:k,with:rate(c.wins,c.n),without:rate(g.wins-c.wins,g.n-c.n)})
    }
  }
  const k=choiceKnowledge({format:REPORT_FORMAT,version:REPORT_VERSION,choices:{learn}})
  for(const r of rows){r.estimate=r4(choiceEstimate(k,r.role,r.features,r.line));r.diff=r.with.n&&r.without.n?r4(r.with.rate-r.without.rate):null;r.verdict=verdict(r.with,r.without)}
  rows.sort((x,y)=>x.role.localeCompare(y.role)||x.features.localeCompare(y.features)||y.with.n-x.with.n||x.line.localeCompare(y.line))
  const all=obs.filter(o=>o.pick),multi=all.filter(o=>o.pick.n>1)
  return {games:all.length,withChoice:multi.length,explored:picked.length,agree:multi.filter(o=>o.pick.k===o.pick.a).length,
    cells:rows,compared:rows.filter(r=>r.with.n>=MIN_SAMPLE&&r.without.n>=MIN_SAMPLE),learn}
}
// libraries: linie bibliotek z katalogu przebiegu (library-a.json / library-b.json), do podpisania linii kartami otwarcia.
export function buildReport(games,{deck,meta,sides,libraries=[]}){
  const all=games.length,crash=games.filter(g=>g.end==='crash').length,stopped=games.filter(g=>g.end==='stopped').length
  const obs=observations(games,sides)
  const role=r=>{const o=obs.filter(x=>x.role===r);return rate(o.reduce((s,x)=>s+x.won,0),o.length)}
  const used=games.filter(g=>g.end!=='crash'&&g.end!=='stopped'&&g.hands)
  const dist={}
  for(const g of used)if(g.winner)dist[g.turns]=(dist[g.turns]||0)+1
  const decided=used.filter(g=>g.winner==='a'||g.winner==='b')
  const overall={games:used.length,observations:obs.length,wins:obs.reduce((s,o)=>s+o.won,0),first:role('first'),second:role('second'),
    total:rate(obs.reduce((s,o)=>s+o.won,0),obs.length),
    turnLimit:used.filter(g=>g.end==='turn-limit').length,draws:used.filter(g=>g.winner==='draw').length,
    turns:{mean:used.length?r4(used.reduce((s,g)=>s+g.turns,0)/used.length):null,meanDecided:decided.length?r4(decided.reduce((s,g)=>s+g.turns,0)/decided.length):null,
      distribution:Object.fromEntries(Object.entries(dist).sort((x,y)=>x[0]-y[0]))}}
  overall.firstVsSecond=verdict(overall.first,overall.second)
  // Karty w ręce startowej: obecność co najmniej jednej kopii; pary dwóch różnych kart.
  const codes=[...new Set(obs.flatMap(o=>o.hand))].sort((x,y)=>x-y)
  const handCards=[],small=[]
  for(const c of codes){
    const s=split(obs,o=>o.hand.includes(c))
    if(s)handCards.push({code:c,name:name(c),...s})
    else small.push({code:c,name:name(c),n:obs.filter(o=>o.hand.includes(c)).length})
  }
  handCards.sort((x,y)=>y.diff-x.diff||x.code-y.code)
  const handPairs=[]
  for(let i=0;i<codes.length;i++)for(let j=i+1;j<codes.length;j++){
    const x=codes[i],y=codes[j],s=split(obs,o=>o.hand.includes(x)&&o.hand.includes(y))
    if(s)handPairs.push({codes:[x,y],names:[name(x),name(y)],...s})
  }
  handPairs.sort((p,q)=>q.diff-p.diff||p.codes[0]-q.codes[0]||p.codes[1]-q.codes[1])
  // Linie z biblioteki: gry, w których strona zaczęła linię (wykonała co najmniej jedną decyzję); plan z samego przeszukiwania osobno.
  const lineMap=new Map()
  for(const o of obs){
    const keys=new Set(o.lines.map(l=>l.k??'(plan bez linii z biblioteki)'))
    for(const k of keys){const v=lineMap.get(k)??lineMap.set(k,{n:0,wins:0,starts:0}).get(k);v.n++;v.wins+=o.won}
    for(const l of o.lines)lineMap.get(l.k??'(plan bez linii z biblioteki)').starts++
  }
  const openings=new Map(libraries.filter(l=>l?.key!=null&&Array.isArray(l.opening)).map(l=>[String(l.key),l.opening]))
  const lineLabel=k=>openings.has(k)?openings.get(k).map(name).join(' + ')+' ['+k+']':/^\d+$/.test(k)?name(Number(k))+' ('+k+')':k
  const lines=[...lineMap].map(([k,v])=>{
    const x=rate(v.wins,v.n),rest=obs.filter(o=>!o.lines.some(l=>(l.k??'(plan bez linii z biblioteki)')===k)),y=rate(rest.reduce((s,o)=>s+o.won,0),rest.length)
    return {key:k,label:lineLabel(k),games:v.n,starts:v.starts,...x,without:y,verdict:verdict(x,y)}
  }).sort((x,y)=>y.games-x.games||x.key.localeCompare(y.key))
  // Surowe liczniki dla AI (learn.js knowledge): wygrane i przegrane w następnej turze rywala według zgrubnego pola pierwszej
  // własnej tury oraz gry z linią biblioteki, osobno dla roli (pierwszy / drugi).
  const learn={}
  for(const role of ['first','second']){
    const o=obs.filter(x=>x.role===role),fields={},lines={}
    for(const x of o){
      if(x.coarse){const v=fields[x.coarse]??={n:0,wins:0,lostNext:0};v.n++;v.wins+=x.won;v.lostNext+=x.lostNext}
      for(const k of new Set(x.lines.map(l=>l.k).filter(k=>k!=null))){const v=lines[k]??={n:0,wins:0};v.n++;v.wins+=x.won}
    }
    learn[role]={n:o.length,wins:o.reduce((s,x)=>s+x.won,0),lostNext:o.reduce((s,x)=>s+x.lostNext,0),fields,lines}
  }
  const choices=choiceTable(obs,libraries)
  const report={format:REPORT_FORMAT,version:REPORT_VERSION,deck:{name:deck.name,hash:deckHash(deck)},
    source:{rival:meta?.rival??null,level:meta?.level??null,shuffle:meta?.shuffle??null,games:all,excluded:{crash,stopped},sides,mirror:sides.length===2},
    method:{interval:'Wilson 95%',minSample:MIN_SAMPLE,verdict:'lepsza/gorsza tylko gdy przedziały 95% są rozłączne',
      multiple:'p: test dwóch proporcji (z cechą / bez); q: poprawka Benjaminiego–Hochberga na wszystkie porównania raportu (karty, pary, zagrania, linie, pola); significant: q < '+FDR,
      coarse:'zgrubne pole: interakcje (0–3, 4+), wieże (0, 1+), potwory (0–2, 3+), negacja wśród interakcji, suma bazowego ATK odkrytych potworów (0, <3000, <6000, 6000+)',
      observations:sides.length===2?'lustro: dwie obserwacje na grę (obie strony), wyniki obu stron są zależne':'jedna obserwacja na grę',firstTurn:'pierwsza własna tura strony (tura 1, gdy zaczyna, tura 2, gdy gra jako druga)',
      choices:'wybór linii w pierwszej własnej turze: tylko wybory losowe (self-play z --explore) spośród najlepszych kandydatów AI; komórka = rola + cechy ręki poza kartami linii (handtrapy ht, przedłużenia ex: 0, 1, 2+) + linia; estymata ściągnięta ku linii w roli, a ta ku średniej roli (siła a priori '+PRIOR_N+' gier); porównanie z innymi wyborami w tej samej roli i przy tych samych cechach'},
    overall,handCards,handCardsSmall:small,handPairs,
    firstTurn:{first:firstTurn(obs.filter(o=>o.role==='first')),second:firstTurn(obs.filter(o=>o.role==='second'))},lines,learn,choices}
  correct(report)
  return report
}
// Wszystkie porównania raportu (wpisy z with/without albo z rate/without).
export function comparisons(r){
  const list=[...r.handCards,...r.handPairs,...r.lines.filter(x=>x.without&&x.without.n>=MIN_SAMPLE&&x.n>=MIN_SAMPLE),...(r.choices?.compared??[])]
  for(const role of ['first','second']){
    const f=r.firstTurn[role]
    list.push(...f.plays,...f.fields.ranked.filter(x=>x.without),...f.fields.coarse.filter(x=>x.without))
  }
  return list
}
// p, q (Benjamini–Hochberg na całą listę) i significant przy każdym porównaniu.
function correct(r){
  const list=comparisons(r)
  const counts=x=>x.with?[x.with.wins,x.with.n]:[x.wins,x.n]
  const ps=list.map(x=>{const [k,n]=counts(x);return twoProportionP(k,n,x.without.wins,x.without.n)})
  const qs=benjaminiHochberg(ps)
  list.forEach((x,i)=>{x.p=r4(ps[i]);x.q=r4(qs[i]);x.significant=qs[i]<FDR})
  r.method.comparisons=list.length
  r.method.significant=list.filter(x=>x.significant).length
}
const pct=x=>x==null?'-':(100*x).toFixed(1)+'%'
const ci=r=>pct(r.rate)+' ['+pct(r.ci[0])+'–'+pct(r.ci[1])+'] n='+r.n
const mark=v=>v?' ← '+v.toUpperCase():''
const sig=x=>x&&'significant' in x?' • istotne po poprawce: '+(x.significant?'tak':'nie')+' (q='+x.q.toFixed(3)+')':''
export function formatReport(r){
  const out=[],o=r.overall
  out.push('Raport talii '+r.deck.name+' ('+r.deck.hash+') • rywal '+(r.source.rival?.name??'?')+' • poziom '+r.source.level+' • gier '+o.games+(r.source.mirror?' (lustro: '+o.observations+' obserwacji, obie strony)':'')
    +(r.source.excluded.crash+r.source.excluded.stopped?' • pominięte: awarie '+r.source.excluded.crash+', zatrzymane '+r.source.excluded.stopped:''))
  out.push('Przedziały: Wilson 95%. „LEPSZA/GORSZA” tylko przy rozłącznych przedziałach i próbie ≥ '+MIN_SAMPLE+' w obu grupach.')
  out.push('Poprawka Benjaminiego–Hochberga na '+r.method.comparisons+' porównań (q < '+FDR+'): istotnych po poprawce '+r.method.significant+'.')
  out.push('','== Ogólnie ==')
  out.push('Wygrane jako pierwszy: '+ci(o.first))
  out.push('Wygrane jako drugi:    '+ci(o.second)+(o.firstVsSecond?' • pierwszy: '+o.firstVsSecond:' • przedziały się pokrywają'))
  out.push('Limit tur: '+o.turnLimit+' • remisy: '+o.draws+' • średnio tur: '+(o.turns.mean??0).toFixed(2)+' (rozstrzygnięte: '+(o.turns.meanDecided??0).toFixed(2)+', n='+Object.values(o.turns.distribution).reduce((s,v)=>s+v,0)+')')
  out.push('Tura zakończenia: '+Object.entries(o.turns.distribution).map(([t,n])=>t+': '+n).join(' • '))
  const rows=(list,f,n=8)=>list.slice(0,n).forEach(x=>out.push('  '+f(x)))
  out.push('','== Karty w ręce startowej (z kartą / bez, próba ≥ '+MIN_SAMPLE+') ==')
  if(!r.handCards.length)out.push('  za mała próba')
  rows(r.handCards,x=>x.name+': '+ci(x.with)+' / '+ci(x.without)+mark(x.verdict)+sig(x),12)
  if(r.handCards.length>12)out.push('  … i '+(r.handCards.length-12)+' więcej w pliku')
  out.push('','== Pary kart w ręce (najwyższa i najniższa różnica, próba ≥ '+MIN_SAMPLE+') ==')
  if(!r.handPairs.length)out.push('  za mała próba')
  const pairs=r.handPairs.length>10?[...r.handPairs.slice(0,5),null,...r.handPairs.slice(-5)]:r.handPairs
  for(const x of pairs)out.push(x?'  '+x.names.join(' + ')+': '+ci(x.with)+' / '+ci(x.without)+mark(x.verdict)+sig(x):'  …')
  for(const [role,label] of [['first','jako pierwszy (tura 1)'],['second','jako drugi (tura 2)']]){
    const f=r.firstTurn[role]
    out.push('','== Pierwsza własna tura '+label+' • gier '+f.games+', wygranych '+f.wins+' ==')
    out.push(' Zagrania (z zagraniem / bez):')
    if(!f.plays.length)out.push('  za mała próba')
    rows(f.plays,x=>x.label+': '+ci(x.with)+' / '+ci(x.without)+mark(x.verdict)+sig(x))
    for(const [k,t] of [['won','wygranych'],['lost','przegranych']])out.push(' Pierwsze zagranie w grach '+t+' ('+f.openers[k].games+'): '+f.openers[k].top.slice(0,4).map(x=>x.label+' '+x.count+' ('+pct(x.share)+')').join(' • '))
    out.push(' Interakcje na polu po turze: '+f.fields.byInteractions.map(x=>x.interactions+': '+ci(x)).join(' • '))
    out.push(' Pola końca tury (różnych: '+f.fields.distinct+'), próba ≥ '+MIN_SAMPLE+', po dolnej granicy przedziału:')
    if(!f.fields.ranked.length)out.push('  żadne pole nie powtórzyło się '+MIN_SAMPLE+' razy; najczęstsze: '+f.fields.common.slice(0,3).map(x=>x.label+' n='+x.n+' ('+pct(x.rate)+')').join(' • '))
    rows(f.fields.ranked,x=>x.label+': '+ci(x)+sig(x),5)
    out.push(' Przegrana w następnej turze rywala: '+ci(f.lostNext))
    out.push(' Zgrubne pola (różnych: '+f.fields.coarseDistinct+', mediana próby klucza '+f.fields.coarseMedianSample+', obserwacji w kluczach z próbą ≥ '+MIN_SAMPLE+': '+pct(f.fields.coarseCovered)+'):')
    rows(f.fields.coarse,x=>x.label+': '+ci(x)+' • przegrana w następnej turze '+pct(x.lostNext.rate)+(x.without?' / reszta '+ci(x.without)+mark(x.verdict)+sig(x):''),8)
  }
  out.push('','== Linie z biblioteki (gry z linią / bez) ==')
  rows(r.lines,x=>x.label+': użyta w '+x.games+' grach ('+x.starts+' razy) • '+ci(x)+' / '+ci(x.without)+mark(x.verdict)+sig(x),12)
  const c=r.choices
  if(c){
    out.push('','== Wybór linii w pierwszej własnej turze (tylko wybory losowe z --explore) ==')
    out.push('Obserwacji z zapisem wyboru '+c.games+', z co najmniej dwoma kandydatami '+c.withChoice+' (zagrany = wybór AI w '+c.agree+'), wyborów losowych '+c.explored+' • komórek '+c.cells.length+', porównanych (próba ≥ '+MIN_SAMPLE+') '+c.compared.length)
    if(!c.explored)out.push('  brak gier z eksploracją: tabela pusta (npm run selfplay -- --explore 1)')
    // Najpierw porównane komórki od najmniejszego q, potem reszta z próbą ≥ 10 od największej różnicy.
    const shown=[...c.compared.slice().sort((x,y)=>x.q-y.q),...c.cells.filter(x=>x.with.n>=10&&!c.compared.includes(x)&&x.diff!=null).sort((x,y)=>Math.abs(y.diff)-Math.abs(x.diff))].slice(0,12)
    for(const x of shown)out.push('  '+(x.role==='first'?'pierwszy':'drugi')+' • '+x.features+' • linia '+x.line+': '+ci(x.with)+' / inne wybory '+ci(x.without)+' • estymata '+pct(x.estimate)+mark(x.verdict)+sig(x))
  }
  return out.join('\n')
}
// Katalogi przebiegów badanej talii: --from albo przebieg lustrzany na poziomie fast w katalogu danych.
export function load(dir,deck){
  const metaFile=join(dir,'meta.json')
  if(!existsSync(metaFile))throw Error('Brak '+metaFile+' (to nie jest katalog przebiegu self-play).')
  const meta=JSON.parse(readFileSync(metaFile,'utf8')),h=deckHash(deck),sides=[]
  if(meta.deck.hash===h)sides.push('a')
  if(meta.rival.hash===h)sides.push('b')
  if(!sides.length)throw Error('Przebieg w '+dir+' nie zawiera talii '+deck.name+' ('+h+'): '+meta.deck.name+' kontra '+meta.rival.name+'.')
  const libraries=sides.flatMap(s=>{const f=join(dir,'library-'+s+'.json');return existsSync(f)?JSON.parse(readFileSync(f,'utf8')):existsSync(join(dir,'library-a.json'))?JSON.parse(readFileSync(join(dir,'library-a.json'),'utf8')):[]})
  return {meta,sides,libraries,games:readGames(join(dir,'games.jsonl'))}
}
// Raport z pliku: tylko bieżąca wersja; starszy jest odrzucany z czytelnym komunikatem (inne pola, brak poprawki i sekcji learn).
export function readReport(file){
  let r
  try{r=JSON.parse(readFileSync(file,'utf8'))}catch(e){throw Error('Nie da się odczytać raportu '+file+': '+e.message)}
  if(r?.format!==REPORT_FORMAT)throw Error('Plik '+file+' nie jest raportem talii (format '+(r?.format??'brak')+').')
  if(!REPORT_VERSIONS.includes(r.version))throw Error('Raport '+file+' ma wersję '+r.version+', a obsługiwana jest wersja '+REPORT_VERSION
    +(r.version<REPORT_VERSIONS[0]?' (stary raport: bez poprawki na wielokrotne porównania, zgrubnych pól i danych dla AI). Przebuduj go: npm run report -- --deck '+(r.deck?.name??'talia')+'.ydk':'.'))
  return r
}
const USAGE='Użycie: npm run report -- --deck A.ydk [--from katalog[,katalog2…]] [--save plik.json]'
function main(){
  const argv=process.argv.slice(2),o={}
  for(let i=0;i<argv.length;i+=2){if(!argv[i].startsWith('--')||argv[i+1]==null)throw Error(USAGE);o[argv[i].slice(2)]=argv[i+1]}
  if(!o.deck)throw Error(USAGE)
  const deck=readDeck(o.deck)
  let dirs=o.from?o.from.split(',').filter(Boolean).map(d=>resolve(d)):null
  if(!dirs){
    const dir=join(dataDir(),runName(deck,deck,'fast'))
    if(!existsSync(dir)){
      const root=dataDir(),found=existsSync(root)?readdirSync(root).filter(d=>d.startsWith(deck.name+'.'+deckHash(deck))):[]
      throw Error('Brak przebiegu '+dir+'. '+(found.length?'Przebiegi tej talii: '+found.join(', ')+' (podaj --from).':'Najpierw: npm run selfplay -- --deck '+o.deck))
    }
    dirs=[dir]
  }
  // Kilka katalogów (np. gry zwykłego AI i gry z learned): gry łączone, strony badanej talii muszą być te same.
  const runs=dirs.map(d=>load(d,deck))
  if(runs.some(x=>x.sides.join()!==runs[0].sides.join()))throw Error('Katalogi mają badaną talię po różnych stronach: podaj przebiegi tego samego rodzaju.')
  const games=runs.flatMap(x=>x.games),{meta,sides}=runs[0],libraries=runs.flatMap(x=>x.libraries)
  if(!games.length)throw Error('Brak gier w '+dirs.map(d=>join(d,'games.jsonl')).join(', '))
  const r=buildReport(games,{deck,meta,sides,libraries}),file=o.save?resolve(o.save):join(dirs[0],deck.name+'.report.json')
  if(dirs.length>1)r.source.dirs=dirs
  writeFileSync(file,JSON.stringify(r,null,1)+'\n')
  console.log(formatReport(r))
  console.log('\nZapisano:',file)
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))try{main()}catch(e){console.error('Błąd:',e.message);process.exit(1)}
