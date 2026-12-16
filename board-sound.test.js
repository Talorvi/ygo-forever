import test from 'node:test'
import assert from 'node:assert/strict'
import {SOUNDS,SOUND_KEY,SOUND_DEFAULT,SOUND_SCALE,soundCues,soundSummary,soundLength,soundLoad,soundSave,soundNotifyWanted,soundMixer} from './board-sound.js'
import {motionPlan,motionRecorder,motionSolo} from './board-motion.js'

// Atrapa AudioContext: czas tylko z pola currentTime (bez zegara ściennego), węzły zapisują start i parametry.
function fakeAudio(state='running'){
 const started=[],param=v=>({value:v,setValueAtTime(x){this.value=x},linearRampToValueAtTime(){},exponentialRampToValueAtTime(x){if(!(x>0))throw RangeError('exp ramp to 0')}})
 const node=extra=>({connect(){},disconnect(){},...extra})
 const ctx={state,currentTime:0,sampleRate:8000,destination:node(),
  createGain:()=>node({gain:param(1)}),
  createBiquadFilter:()=>node({type:'',frequency:param(0),Q:param(0)}),
  createBuffer:(ch,n)=>{const d=new Float32Array(n);return {getChannelData:()=>d}},
  createBufferSource:()=>node({buffer:null,start(t){started.push({kind:'noise',t})},stop(){}}),
  createOscillator:()=>node({type:'',frequency:param(0),start(t){started.push({kind:this.type,t,f:this.frequency.value})},stop(){}})}
 return {ctx,started}
}
const beat=(...steps)=>({steps})
const move=(from,to,how='go')=>({k:'move',c:1,from:{p:0,loc:from,seq:0},to:{p:0,loc:to,seq:0},how})

test('Dźwięki: zdarzenia planszy mapują się na brzmienia, a takt daje najwyżej dwa',()=>{
 assert.deepEqual(soundCues(beat(move(2,4),{k:'summon',how:'normal',at:{p:0,loc:4,seq:0}})),['place'])
 assert.deepEqual(soundCues(beat(move(4,16),move(4,16),{k:'summon',how:'link',at:{p:0,loc:4,seq:5}},move(64,4))),['extra'])
 for(const how of ['synchro','xyz','fusion'])assert.deepEqual(soundCues(beat({k:'summon',how})),['extra'])
 // Pięć kart naraz na cmentarz to jeden dźwięk.
 assert.deepEqual(soundCues(beat(...Array.from({length:5},()=>move(4,16,'destroy')))),['grave'])
 assert.deepEqual(soundCues(beat(move(4,32,'banish'))),['banish'])
 assert.deepEqual(soundCues(beat(move(1,2,'draw'))),['hand'])
 assert.deepEqual(soundCues(beat(move(1,2,'search'))),['hand'])
 assert.deepEqual(soundCues(beat(move(2,8,'activate'))),['activate'])
 assert.deepEqual(soundCues(beat({k:'chain',cl:1})),['activate'])
 assert.deepEqual(soundCues(beat({k:'negate',cl:1})),['negate'])
 assert.deepEqual(soundCues(beat({k:'attack',from:{p:0,loc:4,seq:0}})),['attack'])
 assert.deepEqual(soundCues(beat({k:'lp',p:1,from:8000,to:6000})),['damage'])
 assert.deepEqual(soundCues(beat({k:'lp',p:1,from:6000,to:7000})),['heal'])
 assert.deepEqual(soundCues(beat({k:'turn',p:0})),['turn'])
 assert.deepEqual(soundCues({...beat(move(1,2,'search')),shuffle:true}),['hand','shuffle'])
 // Bez dźwięku: rozwiązanie ogniwa, faza, puls stosu.
 assert.deepEqual(soundCues(beat({k:'solve',cl:1},{k:'phase',ph:8},{k:'pulse'})),[])
 assert.equal(soundCues(beat({k:'chain'},{k:'negate'},{k:'attack'},{k:'lp',from:1,to:0})).length,2)
 assert.deepEqual(soundSummary([beat(move(2,16)),beat({k:'chain'}),beat(move(1,2)),beat(move(2,32)),beat(move(2,4))]),['activate','place','banish'])
})

test('Dźwięki: brzmienia są krótkie, niskie i ciche, z łagodnym narastaniem',()=>{
 const need=['place','extra','activate','grave','banish','hand','shuffle','attack','damage','negate','turn','win','lose','right','wrong']
 for(const k of need)assert.ok(SOUNDS[k],k)
 for(const [k,s] of Object.entries(SOUNDS)){
  const len=soundLength(k)
  if(s.long)assert.ok(len>.18&&len<=.7,k+' '+len)
  else assert.ok(len>=.04&&len<=.18,k+' '+len)
  for(const l of s.layers){
   assert.ok(l.a>=.008&&l.a<l.dur,k+' narastanie')
   assert.ok(l.g>0&&l.g<=.5,k+' głośność')
   if(l.wave!=='noise')assert.ok(l.f>=80&&l.f<=550&&(!l.f1||l.f1>=80&&l.f1<=550),k+' częstotliwość')
  }
 }
 assert.ok(SOUND_DEFAULT.on&&SOUND_DEFAULT.volume>=.2&&SOUND_DEFAULT.volume<=.25)
 assert.ok(SOUND_SCALE<=.5)
})

test('Dźwięki: mikser scala powtórzenia, ogranicza głosy i budżet na sekundę',()=>{
 const {ctx,started}=fakeAudio(),mix=soundMixer(()=>ctx)
 // Pięć kart naraz na cmentarz z pięciu wywołań: jeden dźwięk.
 for(let i=0;i<5;i++)mix.play('grave',.22)
 assert.equal(started.length,SOUNDS.grave.layers.length)
 // Szybkie przewijanie: wiele różnych dźwięków w tej samej chwili, najwyżej trzy głosy naraz.
 const before=started.length
 const ok=['place','banish','hand','attack','damage','negate'].map(n=>mix.play(n,.22))
 assert.equal(ok.filter(Boolean).length,2)
 assert.ok(mix.busy()<=3)
 assert.ok(started.length>before)
 // Starty mają odstęp: dźwięki zgłoszone w tej samej chwili zaczynają się co najmniej 30 ms po sobie.
 const firsts=[...new Set(started.filter(s=>s.kind!=='noise').map(s=>Math.round(s.t*1000)))].sort((a,b)=>a-b)
 assert.ok(firsts.length>=3)
 for(let i=1;i<firsts.length;i++)assert.ok(firsts[i]-firsts[i-1]>=30,firsts.join())
 // Budżet okna: nawet rozłożone dźwięki w ciągu sekundy nie przekraczają sześciu.
 const {ctx:c2}=fakeAudio(),m2=soundMixer(()=>c2)
 let n=0
 for(let i=0;i<20;i++){c2.currentTime=i*.05;if(m2.play(i%2?'place':'hand',.2))n++}
 assert.ok(n<=6,'w sekundzie: '+n)
 c2.currentTime=5
 assert.equal(m2.play('place',.2),true)
 // Wygrana gra mimo wyczerpanego budżetu.
 const {ctx:c3}=fakeAudio(),m3=soundMixer(()=>c3,{budget:1})
 assert.equal(m3.play('place',.2),true);c3.currentTime=.3
 assert.equal(m3.play('hand',.2),false)
 assert.equal(m3.play('win',.2),true)
})

test('Dźwięki: bez kontekstu, z uśpionym kontekstem albo przy zerowej głośności nic nie gra i nic nie rzuca',()=>{
 assert.equal(soundMixer(()=>null).play('place',.2),false)
 assert.equal(soundMixer(()=>{throw Error('brak audio')}).play('place',.2),false)
 const {ctx,started}=fakeAudio('suspended')
 assert.equal(soundMixer(()=>ctx).play('place',.2),false)
 const {ctx:c2,started:s2}=fakeAudio()
 assert.equal(soundMixer(()=>c2).play('place',0),false)
 assert.equal(soundMixer(()=>c2).play('nieznany',.2),false)
 assert.equal(started.length+s2.length,0)
 const broken={...c2,createGain(){throw Error('x')}}
 assert.equal(soundMixer(()=>broken).play('place',.2),false)
})

test('Dźwięki: ustawienia zapamiętane w localStorage, z wartościami domyślnymi przy braku albo błędzie',()=>{
 const mem=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),m}}
 assert.deepEqual(soundLoad(mem()),SOUND_DEFAULT)
 assert.deepEqual(soundLoad(null),SOUND_DEFAULT)
 assert.deepEqual(soundLoad({getItem(){throw Error('zablokowane')}}),SOUND_DEFAULT)
 const s=mem()
 s.setItem(SOUND_KEY,'{zły json')
 assert.deepEqual(soundLoad(s),SOUND_DEFAULT)
 assert.equal(soundSave(s,{on:false,volume:.6,notify:false}),true)
 assert.deepEqual(soundLoad(s),{on:false,volume:.6,notify:false})
 s.setItem(SOUND_KEY,JSON.stringify({on:true,volume:7}))
 assert.deepEqual(soundLoad(s),{on:true,volume:1,notify:true})
 assert.equal(soundSave({setItem(){throw Error('pełno')}},SOUND_DEFAULT),false)
 assert.equal(soundNotifyWanted(SOUND_DEFAULT,true),true)
 assert.equal(soundNotifyWanted(SOUND_DEFAULT,false),false)
 assert.equal(soundNotifyWanted({...SOUND_DEFAULT,notify:false},true),false)
 assert.equal(soundNotifyWanted({...SOUND_DEFAULT,on:false},true),false)
})

test('Dźwięki: tasowanie talii z silnika trafia do taktu planu bez zmiany taktów animacji',()=>{
 const M={MOVE:1,SHUFFLE_DECK:32}
 const rec=motionRecorder(M)
 const frame=(hand,d)=>({m:[],s:[],hand,grave:[],banished:[],x:[],d})
 rec.feed([{type:1,card:7,from:{controller:0,location:1,sequence:0,position:0},to:{controller:0,location:2,sequence:0,position:0},reason:0},{type:32,player:0}])
 const events=rec.take()
 assert.deepEqual(events.at(-1),{t:'shuffle',p:0})
 const plan=motionPlan(motionSolo(frame([],3)),motionSolo(frame([7],2)),{events})
 assert.equal(plan.source,'events')
 assert.equal(plan.beats.length,1)
 assert.equal(plan.beats[0].shuffle,true)
 assert.deepEqual(soundCues(plan.beats[0]),['hand','shuffle'])
})
