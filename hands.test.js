import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {homedir} from 'node:os'
import {join,resolve} from 'node:path'
import {createHash} from 'node:crypto'
import {parse,openings,name} from './cards.js'
import {discover,deepen} from './discovery.js'
import {handSeeds,handReduced,seekerPrefix,composeSeeker} from './hand-lines.js'
import {manualHand,manualSteps,manualState,manualLine,manualImportList} from './manual.js'
import {listFile} from './manual-data.js'
import {analyze} from './opening-analysis.js'
import {handOrder,handRest,handTriples,handGainText,isHandLine,usesDraw,mergeReduced,mergeReducedRates} from './hand-data.js'
import {plan,unitGroups,tripleRanking,reopen} from './desktop-plan.js'
import {interactions} from './evaluate.js'
import {selectLine} from './simulator.js'
import {drawNote,fromNote} from './line-facts.js'

const toonText=readFileSync('toon.ydk','utf8'),toon=parse(toonText)
const big=(k,v)=>typeof v==='bigint'?'n'+v:v
const same=(a,b)=>JSON.stringify(a,big)===JSON.stringify(b,big)

test('Ręka 3–6 kart: kolejność Main Decku, kopie, trójki z par, opis zysku',()=>{
  const ids=[...new Set(toon.main)]
  assert.deepEqual(handOrder(toon.main,[ids[5],ids[0],ids[3]],3,6),[ids[0],ids[3],ids[5]])
  assert.throws(()=>handOrder(toon.main,[ids[0],ids[1]],3,6),/od 3 do 6/)
  const once=ids.find(id=>toon.main.filter(x=>x===id).length===1)
  assert.throws(()=>handOrder(toon.main,[once,once,ids[0]],3,6),/kopii/)
  assert.deepEqual(handRest([1,2,2,3],[2,3]),[1,2])
  assert.equal(handRest([1,2],[3]),null)
  // Dwie pary dają wspólne trójki tylko raz; trójka nie przekracza liczby kopii.
  const pairs=[[ids[0],ids[1]],[ids[0],ids[2]]]
  const t=handTriples(toon.main,pairs,2)
  assert.equal(new Set(t.map(String)).size,t.length)
  assert.ok(t.some(h=>String(h)===String(handOrder(toon.main,[ids[0],ids[1],ids[2]]))))
  for(const h of t)assert.doesNotThrow(()=>handOrder(toon.main,h,3,3))
  assert.equal(handTriples(toon.main,pairs,1).length<t.length,true)
  const name=id=>({1:'A',2:'B'})[id]
  assert.equal(handGainText({interactions:1,value:2.5},{opening:[1,2]},name),'+1 interakcja (wartość pola +2,5) względem pary A + B')
  assert.equal(handGainText({interactions:-2,value:0},{opening:[1]},name),'−2 interakcje względem solo A')
  assert.equal(handGainText(null,null,name),'Brak znanej linii solo ani pary z tej ręki do porównania')
  assert.ok(isHandLine({opening:[1,2,3],hand:{}})&&!isHandLine({opening:[1,2],hand:{}})&&!isHandLine({opening:[1,2,3]}))
})

test('Kilka ziaren w 1.3: jedno ziarno daje to samo co dotąd, kolejne ziarna grane jako otwarte rozgrywki',()=>{
  const [a,b]=openings(toon.main).filter(o=>o.length===1).slice(0,2)
  const seedOf=o=>deepen(toon,o,{budget:1}).lines[0]?.steps
  const hand=handOrder(toon.main,[...a,...b])
  const s1=seedOf(a)
  assert.ok(s1?.length)
  // Ziarno solo na ręce dwóch kart: te same kroki (karta b zostaje w ręce, więc wybory solo są dalej legalne).
  const one=deepen(toon,hand,{budget:1,seed:s1}),list=deepen(toon,hand,{budget:1,seeds:[s1]})
  assert.ok(same(one.lines,list.lines)&&same(one.stats,list.stats)&&one.runs===list.runs)
  const plain=deepen(toon,hand,{budget:1}),empty=deepen(toon,hand,{budget:1,seeds:[]})
  assert.ok(same(plain.lines,empty.lines)&&same(plain.stats,empty.stats))
  // Dwa ziarna: obie rozgrywki zaczynają się od swoich kroków (pole na końcu każdego ziarna jest wśród znalezionych).
  const two=deepen(toon,hand,{budget:1,seeds:[s1,s1.slice(0,Math.max(1,s1.length>>1))]})
  assert.equal(two.runs,8)
  assert.ok(two.lines.some(l=>same(l.steps.slice(0,s1.length),s1)))
})

test('Zadanie ręki w workerze: linie ręki 3 kart z ziarnem pary z biblioteki, zysk względem pary, klucz ręki',async()=>{
  let out
  globalThis.self??={}
  const before=globalThis.self.postMessage
  globalThis.self.postMessage=m=>{out=m}
  try{
    await import('./studio-worker.js')
    const call=async data=>{out=null;await self.onmessage({data});if(out?.type==='error')throw Error(out.message);return out}
    await call({type:'parse',ydk:toonText})
    const all=openings(toon.main),pair=[45536531,72921536]
    const index=all.findIndex(o=>String(o)===String(pair))
    assert.ok(index>=0)
    const found=await call({type:'job',index,budget:2,scope:'all',target:0,deep:true})
    assert.ok(found.lines.length)
    const seed=found.lines[0],draw={...seed,key:'draw',draws:[99999999]},safe={...seed,key:'safe',draws:[]}
    assert.equal(handSeeds(toon,pair,[draw,safe]).base.key,'safe')
    assert.equal(handSeeds(toon,pair,[draw]).base.key,'draw')
    assert.deepEqual(handSeeds(toon,pair,[draw]).seeds[0].line.draws,draw.draws)
    const solo=[45536531],soloIndex=all.findIndex(o=>String(o)===String(solo))
    for(const deep of [false,true]){
      const ordinary=await call({type:'job',index:soloIndex,budget:2,scope:'solo',target:0,deep})
      const short=await call({type:'hand',hand:solo,budget:2,deep,library:[]})
      const {hand:metadata,...coverage}=short.coverage
      assert.deepEqual(coverage,ordinary.coverage)
      assert.deepEqual(short.lines.map(({hand,key,...line})=>line),ordinary.lines.map(({key,...line})=>line))
      assert.deepEqual(short.cards,ordinary.cards)
      assert.ok(short.lines.length)
    }
    const hand=[81439173,72921536,45536531]
    const r=await call({type:'hand',hand,budget:2,deep:true,library:found.lines})
    assert.equal(r.type,'handLines')
    assert.deepEqual(r.coverage.opening,handOrder(toon.main,hand))
    assert.ok(r.lines.length)
    const info=r.coverage.hand
    assert.deepEqual(info.base.opening,pair)
    assert.ok(info.seeds>=1&&info.method==='1.3'&&info.budget===2)
    // Linia pary przechodzi w całości z trzecią kartą w ręce: punkt odniesienia z jej odtworzenia, bez oznaczenia „częściowo”.
    assert.ok(info.complete>=1&&!info.base.partial)
    for(const [i,l] of r.lines.entries()){
      assert.equal(l.key,r.coverage.opening.join('-')+'_h'+i)
      assert.ok(isHandLine(l))
      assert.deepEqual(l.hand.gain,{interactions:l.hand.interactions-info.base.interactions,value:Math.round((l.hand.value-info.base.value)*100)/100})
    }
    // Ziarno pary: pole pary (z trzecią kartą w ręce) jest w zasięgu, więc najlepsza linia ręki nie jest gorsza od pary.
    assert.ok(info.best.interactions>=info.base.interactions)
    await assert.rejects(call({type:'hand',hand:[...hand,...hand,hand[0]],budget:2,deep:true}),/od 1 do 6/)
    await assert.rejects(call({type:'hand',hand:[...hand,...hand],budget:2,deep:true}),/kopii/)
  }finally{globalThis.self.postMessage=before}
})

test('Kolejka: zadanie „ręka” i „najlepsze trójki” (tylko 1.3 albo 0.8), ranking trójek po zysku',()=>{
  const ids=[...new Set(toon.main)]
  const line=(opening,key)=>({key,opening,picks:[0]})
  const base={kind:'scan',budget:12,threads:2,ydk:toonText,title:'Toon'}
  const p=plan({...base,scope:'hand',deep:true,hand:[ids[3],ids[0],ids[1]],library:[line([ids[0]],'a_0')],origin:'deck-1'})
  assert.equal(p.total,1)
  assert.deepEqual(p.hands,[[ids[0],ids[1],ids[3]]])
  assert.equal(p.origin,'deck-1')
  const withDraw=plan({...base,scope:'hand',hand:[ids[0]],library:[{...line([ids[0]],'draw'),draws:[ids[1]]}]})
  assert.deepEqual(withDraw.library[0].draws,[ids[1]])
  assert.throws(()=>plan({...base,scope:'hand',hand:[ids[0]],library:[{...line([ids[0]],'draw'),draws:['bad']}]}),/dobranych kart/)
  assert.deepEqual(unitGroups(p),[{kind:'hand',from:0,to:1,weight:1}])
  for(const hand of [[ids[0]],[ids[1],ids[0]]]){
    const short=plan({...base,scope:'hand',hand})
    assert.equal(short.total,1)
    assert.deepEqual(short.hands,[handOrder(toon.main,hand)])
    assert.deepEqual(unitGroups(short),[{kind:'hand',from:0,to:1,weight:1}])
  }
  assert.throws(()=>plan({...base,scope:'hand',hand:[]}),/od 1 do 6/)
  assert.throws(()=>plan({...base,scope:'hand',hand:Array(7).fill(ids[0])}),/od 1 do 6/)
  assert.throws(()=>plan({...base,scope:'hand',hand:[ids[0],ids[1],ids[2]],deep:true,end:true}),/tylko metoda 1.3 albo 0.8/)
  assert.throws(()=>plan({...base,scope:'hand',hand:[ids[0],ids[1],ids[2]],library:[{key:'x',opening:[ids[0]],picks:['z']}]}),/decyzji/)
  const t=plan({...base,scope:'triples',deep:true,top:2,library:[line([ids[0],ids[1]],'p1'),line([ids[2]],'s'),line([ids[0],ids[2]],'p2'),line([ids[3],ids[4]],'p3')]})
  assert.equal(t.top,2)
  assert.deepEqual(t.hands,handTriples(toon.main,[[ids[0],ids[1]],[ids[0],ids[2]]],2))
  assert.equal(t.total,t.hands.length)
  assert.throws(()=>plan({...base,scope:'triples',library:[line([ids[0]],'s')]}),/Brak linii par/)
  const cov=(opening,base,best)=>({opening,hand:{base,best}})
  const ranked=tripleRanking({coverage:[cov([1,2,3],{opening:[1,2]},{value:9,interactions:3,gain:{interactions:0,value:1}}),
    cov([1,2,4],{opening:[1,2]},{value:9,interactions:4,gain:{interactions:1,value:0.5}}),cov([1,2,5],null,{value:20,interactions:6,gain:null}),{opening:[1]}]})
  assert.deepEqual(ranked.map(r=>r.hand),[[1,2,4],[1,2,3],[1,2,5]])
})

test('AI: linia z ręki 3 kart zawartej w ręce AI ma pierwszeństwo przed parą przy wyższej ocenie, inaczej bez zmian',()=>{
  const pair={key:'p',opening:[1,2],picks:[0],score:5},solo={key:'s',opening:[1],picks:[0],score:3}
  const three={key:'h',opening:[1,2,3],picks:[0],score:9,hand:{}}
  assert.equal(selectLine([1,2,3,4,5],[solo,pair,three]).key,'h')
  assert.equal(selectLine([1,2,4,5,6],[solo,pair,three]).key,'p')
  assert.equal(selectLine([1,2,3,4,5],[solo,pair,{...three,score:4}]).key,'p')
  assert.equal(selectLine([1,2,3,4,5,6],[pair,{...three,opening:[1,2,3,4,5,6],score:9}]).key,'h')
  assert.equal(selectLine([1,2,3,4,5],[solo,pair]).key,'p')
})

 test('Użycie dobranej karty liczy kopie w końcowej ręce',()=>{
  assert.equal(usesDraw([1],{hand:[1]}),false)
  assert.equal(usesDraw([1],{hand:[]}),true)
  assert.equal(usesDraw([1],{hand:[1]}),false) // otwarta kopia i dobrana, jedna zużyta
  assert.equal(usesDraw([1,1],{hand:[1]}),true)
  assert.equal(usesDraw(undefined,{hand:[]}),false)
  assert.equal(usesDraw([1],{}),false)
 })

test('Pot of Greed: niewykorzystane dobrania nie obniżają rankingu 0.8 i 1.3',()=>{
 const deck=parse(readFileSync('demo.ydk','utf8')),pot=55144522,rabbit=85138716
 deck.main.push(pot)
 const cases=[
  {method:undefined,runs:3,hash:'c356352c7228da62520aaa57eda6e7a5171a4ec0d44cdc4659880caa2af66628'},
  {method:'deep',runs:24,hash:'6fcfa8723d2626f21f749194ab4418eb4044a9bacc368e9aba1dc3b4940aba6e'}
 ]
 for(const c of cases){
  const r=discover(deck,[pot,rabbit],{budget:3,width:3,method:c.method,settings:{seed:[1n,2n,3n,4n]}})
  assert.equal(r.runs,c.runs)
  assert.equal(createHash('sha256').update(JSON.stringify(r.hashes)).digest('hex'),c.hash)
  assert.ok(r.lines[0].draws.length>0&&!usesDraw(r.lines[0].draws,r.lines[0].board))
  const plain=r.lines.find(l=>!l.draws.length)
  assert.ok(plain&&r.lines[0].score>plain.score)
  const firstUsed=r.lines.findIndex(l=>usesDraw(l.draws,l.board))
  if(c.method==='deep'){
   assert.ok(firstUsed>0)
   assert.ok(r.lines.slice(firstUsed).every(l=>usesDraw(l.draws,l.board)))
  }
 }
})


test('Opis zależności od dobrania uwzględnia kopie i brak danych',()=>{
 const names=ids=>ids.map(id=>({1:'Alfa',2:'Beta'}[id]||'#'+id)).join(' + ')
 const line=(draws,hand)=>({draws,frames:[{hand}]})
 assert.equal(drawNote(line([1,1,2],[1]),names),'Zależna od dobrania: Alfa + Beta')
 assert.equal(drawNote(line([1,1],[1,1,2]),names),'Dobiera, ale nie zależy od dobrania')
 assert.equal(drawNote(line([],[]),names),'')
 assert.equal(drawNote({frames:[{hand:[]}]},names),'')
 assert.equal(drawNote({draws:[1],frames:[{}]},names),'')
 assert.equal(drawNote({draws:[2],board:{hand:[]}},names),'Zależna od dobrania: Beta')
})

test('Wynik pary i ręki 3+ kart w workerze: najlepsza linia z ręką skróconą do użytych kart (reduced)',async()=>{
  let out
  globalThis.self??={}
  const before=globalThis.self.postMessage
  globalThis.self.postMessage=m=>{out=m}
  try{
    await import('./studio-worker.js')
    const call=async data=>{out=null;await self.onmessage({data});if(out?.type==='error')throw Error(out.message);return out}
    await call({type:'parse',ydk:toonText})
    const all=openings(toon.main),index=o=>all.findIndex(x=>String(x)===String(o)),sorted=a=>a.slice().sort((x,y)=>x-y)
    // Para, w której druga karta tylko leży w ręce: skrócona linia z ręką jednej karty i tym samym polem bez tej karty w ręce.
    const pair=[34314989,8915275]
    const r=await call({type:'job',index:index(pair),budget:2,scope:'all',target:0})
    // Przebiegi, linie (z odciskami) i karty wyniku są te same co bez redukcji.
    assert.deepEqual({coverage:r.coverage,lines:r.lines,cards:r.cards},analyze(toon,pair,2,0,false))
    assert.deepEqual(r.reduced.opening,[34314989])
    const line=r.reduced.line,best=r.lines.find(l=>l.key+'~r'===line.key)
    assert.ok(best)
    assert.deepEqual(line.opening,[34314989])
    assert.deepEqual(line.tags,[])
    assert.ok(line.picks.length&&line.frames.length>1&&Number.isFinite(line.score)&&!('draws' in line))
    const a=best.frames.at(-1),b=line.frames.at(-1)
    for(const k of ['monsters','spells','grave','banished','facedown'])assert.deepEqual(sorted(b[k]),sorted(a[k]))
    assert.deepEqual(sorted(b.hand),sorted(handRest(a.hand,[8915275])))
    assert.deepEqual(handReduced(toon,pair,[best]),r.reduced)
    // Dobrana karta, która zostaje w ręce, nie przeszkadza; zużyta dobrana karta: bez reduced.
    assert.deepEqual(handReduced(toon,pair,[{...best,draws:a.hand.slice(0,1)}]),r.reduced)
    assert.equal(handReduced(toon,pair,[{...best,draws:[99999999]}]),null)
    // Linia wymagająca obu kart (żadna nie zostaje w ręce) i otwarcie solo: bez reduced.
    const both=await call({type:'job',index:index([45536531,72921536]),budget:2,scope:'all',target:0})
    assert.ok(both.lines.length&&both.lines.every(l=>!l.frames.at(-1).hand.length))
    assert.ok(!('reduced' in both))
    assert.ok(!('reduced' in await call({type:'job',index:index([34314989]),budget:2,scope:'all',target:0})))
    // Ręka 3 kart: najlepsza linia ręki (jak coverage.hand.best) skrócona do jednej karty.
    const hand=[34314989,8915275,14558127]
    const h=await call({type:'hand',hand,budget:2,deep:true,library:[]})
    assert.deepEqual(h.reduced.opening,[34314989])
    const top=h.lines.find(l=>l.key+'~r'===h.reduced.line.key)
    assert.ok(top)
    assert.deepEqual([top.hand.interactions,top.hand.value],[h.coverage.hand.best.interactions,h.coverage.hand.best.value])
    assert.deepEqual(sorted(h.reduced.line.frames.at(-1).hand),sorted(handRest(top.frames.at(-1).hand,[8915275,14558127])))
    const full=await call({type:'hand',hand:[81439173,72921536,45536531],budget:2,deep:true,library:[]})
    assert.ok(full.lines.length&&!('reduced' in full))
  }finally{globalThis.self.postMessage=before}
})

test('Scalanie wyników: skrócona linia pary albo ręki trafia do krótszej ręki (mergeReduced)',()=>{
 const A=1,B=2,C=3,D=4,rates={}
 const line=(key,opening,interactions,value,extra={})=>{rates[key]={interactions,value};return {key,opening,frames:[{hand:[]},{hand:[]}],tags:[],...extra}}
 const rate=l=>rates[l.key]
 const result=(opening,lines,reduced)=>({coverage:{opening,runs:1,issues:[]},lines,cards:{},...(reduced?{reduced}:{})})
 const moved=(l,from)=>({...l,from:{opening:from}})
 // Lepsza linia pary przechodzi na początek linii ręki 1-kartowej; linia pary zostaje przy parze, wejście bez zmian.
 const solo=result([A],[line('1_0',[A],1,2),line('1_1',[A],0,1)])
 const red=line('1-2_0~r',[A],2,3)
 const pair=result([A,B],[line('1-2_0',[A,B],2,3.5)],{opening:[A],line:red})
 const input=[solo,pair],copy=structuredClone(input)
 const out=mergeReduced(input,rate)
 assert.deepEqual(input,copy)
 assert.deepEqual(out[0].lines,[moved(red,[A,B]),...solo.lines])
 assert.equal(out[1],pair)
 // Ręka bez linii: skrócona linia zostaje jej jedyną linią.
 assert.deepEqual(mergeReduced([result([A],[]),pair],rate)[0].lines,[moved(red,[A,B])])
 // Słabsza albo równa linia nie wypiera lepszej (remis: zostaje linia ręki).
 for(const [n,v] of [[1,1.5],[0,9],[1,2]]){
   const weak=line('1-2_0~r'+n+v,[A],n,v)
   const same=mergeReduced([solo,result([A,B],pair.lines,{opening:[A],line:weak})],rate)
   assert.equal(same[0],solo)
 }
 // Linia ze zużytym dobraniem nie wypiera linii bez niego, nawet z większą liczbą interakcji; odwrotnie wypiera.
 const drawn=line('1-2_0~d',[A],5,9,{draws:[7]})
 assert.equal(mergeReduced([solo,result([A,B],pair.lines,{opening:[A],line:drawn})],rate)[0],solo)
 const greedy=result([A],[line('1_g',[A],5,9,{draws:[7]})])
 assert.deepEqual(mergeReduced([greedy,pair],rate)[0].lines,[moved(red,[A,B]),...greedy.lines])
 // Dobrana karta, która zostaje w ręce, nie jest zużyta.
 const kept=line('1-2_0~k',[A],5,9,{draws:[7],frames:[{hand:[]},{hand:[7]}]})
 assert.deepEqual(mergeReduced([solo,result([A,B],pair.lines,{opening:[A],line:kept})],rate)[0].lines[0],moved(kept,[A,B]))
 // Kolejność wyników na wejściu nie ma znaczenia: najlepsza skrócona linia ręki, remis rozstrzyga mniejsza ręka źródła.
 const tie=result([A,C],[line('1-3_0',[A,C],3,3)],{opening:[A],line:line('1-3_0~r',[A],3,3)})
 const first=result([A,B],[line('1-2_1',[A,B],3,3)],{opening:[A],line:line('1-2_1~r',[A],3,3)})
 const low=result([A,D],[line('1-4_0',[A,D],2,9)],{opening:[A],line:line('1-4_0~r',[A],2,9)})
 const hand3=result([B,C,D],[line('2-3-4_h0',[B,C,D],4,4)],{opening:[B,C],line:line('2-3-4_h0~r',[B,C],4,4)})
 const other=result([B,C,D,D],[line('2-3-4-4_h0',[B,C,D,D],4,5)],{opening:[C,B],line:line('2-3-4-4_h0~r',[C,B],4,5)})
 const all=[solo,tie,first,low,hand3,other],shape=rs=>Object.fromEntries(rs.map(r=>[r.coverage.opening.join(),r.lines]))
 const want=shape(mergeReduced(all,rate))
 assert.deepEqual(want['1'],[moved(first.reduced.line,[A,B]),...solo.lines])
 // Ręka spoza wyników (para z ręki 3+ kart): najlepsza skrócona linia dochodzi za liniami swojego źródła.
 assert.deepEqual(want['2,3,4,4'],[...other.lines,moved(other.reduced.line,[B,C,D,D])])
 assert.deepEqual(want['2,3,4'],hand3.lines)
 for(const [x,y] of [[0,5],[1,4],[2,3],[0,2],[1,5]]){
   const order=all.slice();[order[x],order[y]]=[order[y],order[x]]
   assert.deepEqual(shape(mergeReduced(order,rate)),want)
   assert.deepEqual(shape(mergeReduced(order.slice().reverse(),rate)),want)
 }
 // Bez oceny którejś linii ręki nic nie przechodzi; wynik bez reduced zostaje tym samym obiektem.
 assert.equal(mergeReduced([solo,pair],l=>l.key==='1_1'?null:rate(l))[0],solo)
 const plain=[solo,result([A,B],pair.lines)]
 assert.deepEqual(mergeReduced(plain,rate),plain)
 // Strona: oceny z pola rates wyników workera.
 const rated=[{...solo,rates:{'1_0':rates['1_0'],'1_1':rates['1_1']}},{...pair,rates:{'1-2_0':rates['1-2_0'],'1-2_0~r':rates['1-2_0~r']}}]
 assert.deepEqual(mergeReducedRates(rated)[0].lines,[moved(red,[A,B]),...solo.lines])
 assert.equal(mergeReducedRates([solo,pair])[0],solo)
 // Dopisek przy linii przeniesionej.
 const names=ids=>ids.map(id=>({1:'Alfa',2:'Beta',3:'Gamma'}[id])).join(' + ')
 assert.equal(fromNote(moved(red,[A,B]),names),'Znaleziona przy parze z Beta')
 assert.equal(fromNote(moved(red,[A,B,C]),names),'Znaleziona przy ręce z Beta + Gamma')
 assert.equal(fromNote(red,names),'')
})

test('Kolejka: reopen scala skróconą linię z zapisanych wyników (reduced po zapisie i odczycie)',()=>{
 const ids=[...new Set(toon.main)],a=ids[0],b=ids[1]
 const empty={monsters:[],spells:[],hand:[],grave:[],banished:[],facedown:[]}
 const id=[...toon.extra,...toon.main].find(x=>interactions({...empty,monsters:[x]}).length)
 assert.ok(id)
 const strong={...empty,monsters:[id]},frames=end=>[{...empty,hand:[a]},end]
 const line=(key,opening,end)=>({key,opening,frames:frames(end),picks:[],tags:[]})
 const records=JSON.parse(JSON.stringify([
   {coverage:{opening:[a],runs:1,issues:[],fields:[]},lines:[line(a+'_0',[a],empty)],cards:{}},
   {coverage:{opening:[b],runs:1,issues:[],fields:[]},lines:[],cards:{}},
   {coverage:{opening:[a,b],runs:1,issues:[]},lines:[line(a+'-'+b+'_0',[a,b],{...strong,hand:[b]})],cards:{},
    reduced:{opening:[a],line:line(a+'-'+b+'_0~r',[a],strong)}}
 ]))
 const data=reopen('x',plan({title:'Próba',ydk:toonText,kind:'scan',scope:'all',threads:1,budget:2}),records)
 assert.deepEqual(data.lines.map(l=>[l.key,l.from?.opening??null]),[[a+'-'+b+'_0~r',[a,b]],[a+'_0',null],[a+'-'+b+'_0',null]])
 assert.equal(data.coverage.length,3)
 assert.ok(!('from' in records[2].reduced.line))
 // Zakres „pary”: solo to tylko punkt odniesienia, więc linia przeniesiona do solo nie trafia do wyniku.
 const pairs=reopen('y',plan({title:'Próba',ydk:toonText,kind:'scan',scope:'pairs',threads:1,budget:2}),records)
 assert.deepEqual(pairs.lines.map(l=>l.key),[a+'-'+b+'_0'])
})

// Talie wbudowane (builtin-decks z MCP, tylko odczyt), katalog jak w mcp-builtin-decks.mjs.
const builtinDeck=id=>parse(JSON.parse(readFileSync(join(resolve(process.env.TCG_HOME||join(process.env.XDG_DATA_HOME||join(homedir(),'.local','share'),'TCG-Explorer')),'builtin-decks',id+'.json'),'utf8')).list)
test('Szukacz → starter: prefiks do karty z talii i linia startera złożona z kartą, która go wyszukuje',()=>{
 const destiny=builtinDeck('mcp-destiny-hero-manaus'),cosmo=builtinDeck('mcp-hero-cosmo-neos')
 const DC=4663194,TERRA=73628505,BIFROST=32236916,ROTA=32807846,DOOM=62542673,ECALL=213326,STRATOS=40044918
 // Linie startera z analizy combo (ręka jednej karty): Dark City → Servant → Dreadmaster → Master,
 // Doom Overlord → Dreadnought Master, Stratos → Favorite Contact z czterema materiałami.
 const city={opening:[DC],picks:[0,0,0,0,0,0,0,0,6,0,0,0,0,0,0,0,0,1,0,0,0,0,0,0,0,0,0,0,0,1,0,0,0,0,0,0,0,0,12,0,0]}
 const doom={opening:[DOOM],picks:[0,0,0,0,0,0,0,0,0,0,0,0,0,1,0,0,0,0,1,0,0,5,0,0,1,0,0,0,0,0,2,0,0,0,0,4,0,0,0,0,0,0,0,0,0,0,1,0,0,0,0,0,0,0,0,11,0,0]}
 const stratos={opening:[STRATOS],picks:[0,0,0,0,0,0,0,0,0,0,0,0,1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,6,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,0,0,0,0,0,0,0,0,0,1,0,0,1,0,0,0]}
 // Linia startera do końca tury: Dark City i przejście do End Phase (decyzje End Phase dogrywa odmowa).
 const toEnd=manualState(destiny,[DC],city.picks).prompt.toEnd,ended=manualLine(destiny,[DC],[...city.picks,toEnd],{kind:'manual'},null,city.picks.length).line
 const zones=['monsters','spells','hand','grave','banished','facedown'],sorted=b=>Object.fromEntries(zones.map(k=>[k,b[k].slice().sort((x,y)=>x-y)]))
 const minus=(list,cut)=>{
   const left=list.slice()
   for(const id of cut){const i=left.indexOf(id);assert.ok(i>=0,'brak '+name(id));left.splice(i,1)}
   return left
 }
 for(const [deck,seeker,line,label] of [[destiny,TERRA,city,'Terraforming → Dark City'],[destiny,BIFROST,city,'Bifrost → Dark City'],[destiny,ROTA,doom,'RotA → Doom Overlord'],
   [cosmo,ECALL,stratos,'E - Emergency Call → Stratos'],[cosmo,ROTA,stratos,'RotA → Stratos'],[destiny,TERRA,ended,'Terraforming → Dark City do końca tury']]){
   const target=line.opening[0],picks=seekerPrefix(deck,seeker,target)
   assert.ok(picks?.length,label)
   // Prefiks: szukacz rozwiązany, cel z talii w ręce, swobodna decyzja; wybór z talii to cel.
   const pre=manualSteps(deck,manualHand(deck,[seeker]),picks)
   assert.deepEqual(pre.board.hand,[target],label)
   assert.equal(pre.steps.filter(s=>s.label.startsWith('Wybierz · ')).at(-1).label,'Wybierz · '+name(target),label)
   const made=composeSeeker(deck,seeker,line)
   assert.ok(made,label)
   const l=made.line,end=Number.isInteger(line.end)?line.end:null
   assert.deepEqual(l.composed,{seeker,target},label)
   assert.deepEqual(l.opening,[seeker],label)
   assert.deepEqual(l.picks.slice(0,picks.length),picks,label)
   assert.ok(!l.source&&!l.draws&&l.tags.length===0&&l.key.startsWith(seeker+'_c'),label)
   assert.equal(l.end??null,end==null?null:picks.length+end,label)
   // Import listy na pełnej talii odtwarza tę samą linię.
   const back=manualImportList(deck,JSON.parse(JSON.stringify(listFile(deck,'Test',[l])))).results[0]
   assert.ok(back.ok,label+': '+back.reason)
   assert.deepEqual(back.line.picks,l.picks,label)
   // Pole końcowe jak w linii startera, poza kartami, które przeniósł prefiks (szukacz, koszt Bifrost z Extra Decku).
   const field=sorted(l.frames.at(-1)),base=sorted(manualSteps(deck,manualHand(deck,line.opening),line.picks,end).board)
   assert.deepEqual({...field,grave:minus(field.grave,pre.board.grave),banished:minus(field.banished,pre.board.banished)},base,label)
 }
 // Szukacz, który nie może wyszukać celu (Terraforming bierze tylko Field Spell, E - Emergency Call tylko Elemental HERO).
 assert.equal(seekerPrefix(destiny,TERRA,DOOM),null)
 assert.equal(composeSeeker(destiny,TERRA,doom),null)
 assert.equal(seekerPrefix(cosmo,ECALL,ROTA),null)
 // Karta spoza talii, szukacz równy celowi, linia bez decyzji.
 assert.equal(seekerPrefix(destiny,ECALL,DC),null)
 assert.equal(seekerPrefix(destiny,DC,DC),null)
 assert.equal(composeSeeker(destiny,TERRA,{opening:[DC],picks:[]}),null)
})
