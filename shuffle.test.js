import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {parse} from './cards.js'
import {shuffle,deal,generator,SHUFFLE} from './trials.js'
import {createTraining} from './simulator.js'

const load=file=>parse(readFileSync(file,'utf8'))
const toon=load('toon.ydk'),branded=load('branded.ydk')
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0,16)
const N=2000

// p-wartość chi-kwadrat: Q(df/2, x/2), regularyzowana niepełna funkcja gamma.
function lgamma(z){
  const c=[0.99999999999980993,676.5203681218851,-1259.1392167224028,771.32342877765313,-176.61563921588211,12.507343278686905,-0.13857109526572012,9.9843695780195716e-6,1.5056327351493116e-7]
  z-=1;let x=c[0];for(let i=1;i<9;i++)x+=c[i]/(z+i)
  const t=z+7.5;return 0.5*Math.log(2*Math.PI)+(z+0.5)*Math.log(t)-t+Math.log(x)
}
function pChi(x,df){
  const a=df/2,y=x/2
  if(y<a+1){let s=1/a,t=s;for(let n=1;n<500;n++){t*=y/(a+n);s+=t}return 1-s*Math.exp(-y+a*Math.log(y)-lgamma(a))}
  let b=y+1-a,c=1e300,d=1/b,h=d
  for(let i=1;i<500;i++){const an=-i*(i-a);b+=2;d=1/(an*d+b);c=b+an/c;h*=d*c}
  return Math.exp(-y+a*Math.log(y)-lgamma(a))*h
}
// Rozkład kart na każdej z 5 pozycji ręki względem liczby kopii w talii; p-wartości obu ogonów (za mało i „za równo”).
function positions(main,hands){
  const copies=new Map();for(const c of main)copies.set(c,(copies.get(c)??0)+1)
  return [0,1,2,3,4].map(i=>{
    const seen=new Map();for(const h of hands)seen.set(h[i],(seen.get(h[i])??0)+1)
    let x=0;for(const [c,k] of copies){const e=hands.length*k/main.length;x+=((seen.get(c)??0)-e)**2/e}
    return pChi(x,copies.size-1)
  })
}
const common=(a,b)=>{const m=new Map();for(const x of a)m.set(x,(m.get(x)??0)+1);let o=0;for(const x of b)if(m.get(x)>0){o++;m.set(x,m.get(x)-1)}return o}
// Oczekiwana liczba wspólnych kart dwóch niezależnych rąk 5 z talii: suma po kodach E[min(X,Y)], X i Y hipergeometryczne.
function expectedCommon(main){
  const copies=new Map();for(const c of main)copies.set(c,(copies.get(c)??0)+1)
  const choose=(n,k)=>{if(k<0||k>n)return 0;let r=1;for(let i=1;i<=k;i++)r=r*(n-k+i)/i;return r}
  const n=main.length,all=choose(n,5)
  let s=0
  for(const k of copies.values()){
    const p=[0,1,2,3,4,5].map(x=>choose(k,x)*choose(n-k,5-x)/all)
    for(let x=0;x<=5;x++)for(let y=0;y<=5;y++)s+=p[x]*p[y]*Math.min(x,y)
  }
  return s
}
// Ręka treningu: silnik dobiera z końca talii i jej nie tasuje, więc ręka AI to 5 ostatnich kart, pierwsza karta = ostatnia.
const trainingHand=(main,seed,version)=>{const m=main.slice();shuffle(m,seed,version);return m.slice(-5).reverse()}
const trialHand=(main,n,version)=>deal({main},[],n,true,version).hand

for(const [name,deck] of [['toon',toon],['branded',branded]])test('Tasowanie wersji '+SHUFFLE+' ('+name+', ziarna 1–'+N+'): każda pozycja ręki zgodna z liczbą kopii (chi-kwadrat), sąsiednie ziarna nieskorelowane',()=>{
  for(const [path,dealt] of [['trening',n=>trainingHand(deck.main,n,SHUFFLE)],['trening, talia gracza',n=>{const m=deck.main.slice();shuffle(m,n,SHUFFLE,1);return m.slice(-5).reverse()}],['trials.js',n=>trialHand(deck.main,n,SHUFFLE)]]){
    const hands=Array.from({length:N},(_,i)=>dealt(i+1))
    for(const [i,p] of positions(deck.main,hands).entries()){
      assert.ok(p>0.001,path+' pozycja '+(i+1)+': p='+p)
      assert.ok(p<0.999,path+' pozycja '+(i+1)+' zbyt równa: p='+p)
    }
    let same=0,shared=0
    for(let i=1;i<N;i++){if(hands[i][0]===hands[i-1][0])same++;shared+=common(hands[i],hands[i-1])}
    const pFirst=positions(deck.main,hands)[0]
    assert.ok(pFirst>0.001)
    // Ta sama pierwsza karta u sąsiadów: oczekiwane ok. 5%, w wersji 1 treningu 99%.
    assert.ok(same/(N-1)<0.08,path+': ta sama pierwsza karta u sąsiadów '+same)
    const e=expectedCommon(deck.main),got=shared/(N-1)
    assert.ok(Math.abs(got-e)<0.06,path+': wspólnych kart sąsiadów '+got.toFixed(3)+' wobec '+e.toFixed(3))
    assert.ok(new Set(hands.map(h=>h.slice().sort((a,b)=>a-b).join())).size>N*0.94,path+': za mało różnych rąk')
  }
})

test('Tasowanie: wersja 1 bez zmian dla ziaren z zapisów, wersja 2 deterministyczna (te same karty dla ziarna na każdej maszynie)',()=>{
  const orders=(version,stream)=>[...Array.from({length:301},(_,s)=>s),0x12345678,0xffffffff,999999999,-5,Math.imul(7,0x45d9f3b)].map(s=>{const m=toon.main.slice();shuffle(m,s,version,stream);return m})
  // Wartości policzone kodem sprzed zmiany (1a83043) i nowym generatorem: .gg/learn1/gold.mjs.
  assert.equal(hash(orders()),'1ad996bf982ea60f')
  assert.equal(hash(orders(1)),'1ad996bf982ea60f')
  assert.equal(hash(orders(2)),'5f7801fa8fb1ad95')
  assert.equal(hash(orders(2,1)),'93a5eea5b310e947')
  assert.deepEqual(trainingHand(toon.main,1,2),[57103969,7293697,14558127,87209160,42141493])
  assert.deepEqual(trainingHand(toon.main,10,2),[7293697,14558127,7293697,56196385,32236916])
  assert.deepEqual(orders(2),orders(2))
  assert.throws(()=>shuffle([1,2],1,3),/invalid-shuffle/)
  assert.throws(()=>generator(1.5),/invalid-seed/)
  // Liczby z [0, n) bez obciążenia: przy n ≈ 2/3 · 2^32 zwykłe x % n dawałoby dolnej połowie przedziału 2/3 trafień zamiast 1/2.
  const g=generator(42),big=0xaaaaaaab
  let low=0;for(let i=0;i<4000;i++)if(g.below(big)<big/2)low++
  assert.ok(low>1800&&low<2200,'below: '+low)
})

test('Tasowanie: zapisane próby consistency.json (wersja 1) dają te same ręce',()=>{
  const rows=JSON.parse(readFileSync('consistency.json','utf8'))
  let checked=0
  for(const row of rows){
    const deck=row.profile==='branded'?branded:toon
    for(const c of row.cases)if(c.hand){
      assert.deepEqual(deal(deck,row.opening,c.n,true).hand,c.hand,row.opening+' n='+c.n)
      checked++
    }
  }
  assert.ok(checked>=1000,'sprawdzonych '+checked)
})

test('Trening: shuffle 1 domyślnie (rozdania jak dotąd), shuffle 2 rzetelne; ręka AI to 5 ostatnich kart talii po tasowaniu',()=>{
  const handOf=options=>{
    const game=createTraining({ai:toon,player:branded,seed:10,library:[],first:'player',...options})
    try{game.begin();return game.peek().hand.slice().sort((a,b)=>a-b)}finally{game.close()}
  }
  const sorted=h=>h.slice().sort((a,b)=>a-b)
  assert.deepEqual(handOf({}),sorted(trainingHand(toon.main,10,1)))
  assert.deepEqual(handOf({shuffle:1}),sorted(trainingHand(toon.main,10,1)))
  assert.deepEqual(handOf({shuffle:2}),sorted(trainingHand(toon.main,10,2)))
  assert.throws(()=>createTraining({ai:toon,player:branded,seed:10,library:[],shuffle:3}),/invalid-settings/)
})
