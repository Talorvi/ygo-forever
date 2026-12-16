// Ciche dźwięki planszy bez DOM i bez plików audio: brzmienia składane z oscylatorów i szumu Web Audio API.
// Wejściem są te same takty (beats) z board-motion.js, które rysuje warstwa animacji, więc dźwięk i ruch mają jedno źródło.
// Mikser liczy czas wyłącznie z ctx.currentTime (w testach atrapa kontekstu), ogranicza liczbę głosów i scala powtórzenia.
export const SOUND_KEY='tcg13.sound'
export const SOUND_DEFAULT={on:true,volume:.22,notify:true}
// Pełna skala suwaka daje najwyżej tyle sygnału: dźwięki mają być tłem, nie komunikatem.
export const SOUND_SCALE=.5
// Warstwa: wave sine/triangle albo noise (szum przez filtr), f i f1 częstotliwość na początku i końcu (Hz), at opóźnienie (s),
// dur długość (s), a narastanie (s), g szczytowa głośność warstwy, filter typ filtra szumu (lowpass/bandpass), q dobroć filtra.
// Tony 90–530 Hz, łagodne narastanie (≥ 8 ms) i wybrzmienie wykładnicze zamiast kliknięć.
export const SOUNDS={
 place:{label:'Położenie lub przywołanie karty',layers:[{wave:'triangle',f:220,f1:196,dur:.09,a:.01,g:.45},{wave:'noise',filter:'lowpass',f:600,dur:.045,a:.008,g:.12}]},
 extra:{label:'Przywołanie z Extra Decku',layers:[{wave:'triangle',f:196,f1:220,dur:.17,a:.02,g:.4},{wave:'sine',f:294,f1:330,dur:.16,a:.025,g:.22},{wave:'noise',filter:'lowpass',f:700,dur:.06,a:.01,g:.1}]},
 activate:{label:'Aktywacja efektu',layers:[{wave:'sine',f:330,f1:392,dur:.11,a:.015,g:.32},{wave:'sine',f:165,dur:.09,a:.015,g:.14}]},
 grave:{label:'Karta na cmentarz',layers:[{wave:'triangle',f:180,f1:120,dur:.12,a:.012,g:.42},{wave:'noise',filter:'lowpass',f:450,dur:.05,a:.008,g:.1}]},
 banish:{label:'Wygnanie',layers:[{wave:'sine',f:300,f1:210,dur:.14,a:.015,g:.28},{wave:'noise',filter:'bandpass',f:1100,q:.8,dur:.15,a:.04,g:.14}]},
 hand:{label:'Dobranie, karta do ręki',layers:[{wave:'noise',filter:'bandpass',f:1600,q:1.2,dur:.05,a:.01,g:.14},{wave:'sine',f:392,f1:440,dur:.06,a:.01,g:.2}]},
 shuffle:{label:'Tasowanie',layers:[0,.045,.09].map(at=>({wave:'noise',filter:'bandpass',f:1400,q:1,at,dur:.035,a:.008,g:.11}))},
 attack:{label:'Atak',layers:[{wave:'triangle',f:150,f1:110,dur:.14,a:.015,g:.45},{wave:'noise',filter:'lowpass',f:900,dur:.1,a:.03,g:.14}]},
 damage:{label:'Obrażenia, spadek LP',layers:[{wave:'sine',f:140,f1:90,dur:.16,a:.012,g:.5}]},
 heal:{label:'Wzrost LP',layers:[{wave:'sine',f:262,f1:330,dur:.12,a:.02,g:.26}]},
 negate:{label:'Negacja',layers:[{wave:'sine',f:247,f1:165,dur:.15,a:.012,g:.3},{wave:'sine',f:262,f1:175,dur:.15,a:.012,g:.18}]},
 turn:{label:'Początek tury',layers:[{wave:'sine',f:294,dur:.18,a:.03,g:.26},{wave:'sine',f:440,dur:.16,a:.04,g:.1}]},
 win:{label:'Wygrana',long:true,layers:[{wave:'sine',f:262,dur:.55,a:.05,g:.22},{wave:'sine',f:330,at:.06,dur:.5,a:.05,g:.18},{wave:'sine',f:392,at:.12,dur:.45,a:.05,g:.15}]},
 lose:{label:'Przegrana',long:true,layers:[{wave:'sine',f:220,f1:196,dur:.55,a:.05,g:.24},{wave:'sine',f:262,f1:233,at:.05,dur:.5,a:.05,g:.16}]},
 right:{label:'Poprawna odpowiedź',layers:[{wave:'sine',f:392,dur:.09,a:.012,g:.26},{wave:'sine',f:523,at:.05,dur:.1,a:.012,g:.2}]},
 wrong:{label:'Błędna odpowiedź',layers:[{wave:'triangle',f:196,f1:165,dur:.13,a:.015,g:.32}]},
 done:{label:'Zakończenie zadania w tle',layers:[{wave:'sine',f:330,dur:.17,a:.02,g:.24},{wave:'sine',f:494,at:.03,dur:.15,a:.02,g:.12}]}
}
// Długość brzmienia (s) od startu do końca ostatniej warstwy.
export function soundLength(name){
 const s=SOUNDS[name]
 return s?Math.max(...s.layers.map(l=>(l.at||0)+l.dur)):0
}
// Kolejność ważności: gdy takt ma kilka zdarzeń, grają najwyżej dwa najważniejsze.
const SOUND_RANK=['win','lose','extra','negate','attack','damage','activate','place','banish','grave','hand','heal','shuffle','turn','right','wrong','done']
const SOUND_BIG=new Set(['link','synchro','xyz','fusion','ritual'])
function soundMove(s){
 const to=s.to?.loc
 if(to===16)return 'grave'
 if(to===32)return 'banish'
 if(to===2)return 'hand'
 if(to===128)return 'place'
 if(to&12)return s.how==='activate'?'activate':'place'
 if(to===1||to===64)return 'hand'
 return null
}
// Dźwięki jednego taktu planu animacji (najwyżej dwa, ważniejszy pierwszy). Pięć kart naraz na cmentarz to jeden dźwięk.
export function soundCues(beat){
 const out=new Set()
 for(const s of beat?.steps||[]){
  switch(s.k){
   case 'summon':out.add(SOUND_BIG.has(s.how)?'extra':'place');break
   case 'move':{const c=soundMove(s);if(c)out.add(c);break}
   case 'appear':if(s.at?.loc&12)out.add('place');break
   case 'pos':out.add('place');break
   case 'chain':out.add('activate');break
   case 'negate':out.add('negate');break
   case 'banner':out.add('negate');break
   case 'attack':out.add('attack');break
   case 'lp':out.add(s.to<s.from?'damage':'heal');break
   case 'turn':out.add('turn');break
  }
 }
 if(beat?.shuffle)out.add('shuffle')
 // Przywołanie z Extra Decku zbiera materiały: jego pełniejszy dźwięk zastępuje położenie i odejście materiałów.
 if(out.has('extra')){out.delete('place');out.delete('grave')}
 return [...out].sort((a,b)=>SOUND_RANK.indexOf(a)-SOUND_RANK.indexOf(b)).slice(0,2)
}
// Skrót całego przejścia bez animacji (animacje wyłączone, odtwarzacz linii): najwyżej trzy różne dźwięki według ważności.
export function soundSummary(beats,max=3){
 const all=new Set()
 for(const b of beats||[])for(const c of soundCues(b))all.add(c)
 return [...all].sort((a,b)=>SOUND_RANK.indexOf(a)-SOUND_RANK.indexOf(b)).slice(0,max)
}
// Ustawienia: {on, volume 0–1, notify}. storage to localStorage albo atrapa; brak, błąd albo zły zapis daje wartości domyślne.
export function soundLoad(storage){
 let raw=null
 try{raw=JSON.parse(storage?.getItem(SOUND_KEY)||'null')}catch{raw=null}
 const x=raw&&typeof raw==='object'?raw:{}
 const volume=Number.isFinite(x.volume)?Math.max(0,Math.min(1,x.volume)):SOUND_DEFAULT.volume
 return {on:typeof x.on==='boolean'?x.on:SOUND_DEFAULT.on,volume,notify:typeof x.notify==='boolean'?x.notify:SOUND_DEFAULT.notify}
}
// Zapis; false, gdy pamięć lokalna jest niedostępna (ustawienie działa wtedy do zamknięcia strony).
export function soundSave(storage,prefs){
 try{storage.setItem(SOUND_KEY,JSON.stringify({on:!!prefs.on,volume:Math.max(0,Math.min(1,+prefs.volume||0)),notify:!!prefs.notify}));return true}catch{return false}
}
// Sygnał końca zadania z kolejki: tylko gdy strona jest w tle i użytkownik go nie wyłączył.
export function soundNotifyWanted(prefs,hidden){return !!(prefs?.on&&prefs.notify&&prefs.volume>0&&hidden)}
const SOUND_FLOOR=.0001
function soundNoise(ctx,cache){
 if(cache.noise)return cache.noise
 const n=Math.ceil(ctx.sampleRate*.2),buf=ctx.createBuffer(1,n,ctx.sampleRate),data=buf.getChannelData(0)
 // Stałe ziarno: ten sam szum przy każdym uruchomieniu.
 let x=12345
 for(let i=0;i<n;i++){x=(x*1103515245+12345)>>>0;data[i]=(x/2147483648-1)*.8}
 cache.noise=buf
 return buf
}
// Jedna warstwa: źródło → (filtr) → obwiednia → wyjście. Obwiednia zaczyna i kończy prawie od zera, więc nie ma kliknięć.
function soundLayer(ctx,out,l,t0,cache){
 const t=t0+(l.at||0),end=t+l.dur,env=ctx.createGain()
 env.gain.setValueAtTime(SOUND_FLOOR,t)
 env.gain.linearRampToValueAtTime(l.g,t+l.a)
 env.gain.exponentialRampToValueAtTime(SOUND_FLOOR,end)
 env.connect(out)
 let src
 if(l.wave==='noise'){
  src=ctx.createBufferSource()
  src.buffer=soundNoise(ctx,cache)
  const f=ctx.createBiquadFilter()
  f.type=l.filter||'lowpass';f.frequency.setValueAtTime(l.f,t);f.Q.setValueAtTime(l.q??.7,t)
  src.connect(f);f.connect(env)
 }else{
  src=ctx.createOscillator()
  src.type=l.wave
  src.frequency.setValueAtTime(l.f,t)
  if(l.f1)src.frequency.exponentialRampToValueAtTime(l.f1,end)
  src.connect(env)
 }
 src.start(t)
 src.stop(end+.03)
 src.onended=()=>{try{src.disconnect();env.disconnect()}catch{}}
}
// Mikser: getCtx() daje AudioContext (albo null, gdy jeszcze nie było gestu). Limity: voices głosów naraz,
// to samo brzmienie najwyżej raz na same s (powtórzenia się scalają), budget dźwięków na okno window s, gap s odstępu między startami.
export function soundMixer(getCtx,{voices=3,same=.12,budget=6,window:span=1,gap=.03}={}){
 let ctx=null,bus=null,recent=[]
 const cache={}
 function wire(c){
  if(ctx===c&&bus)return bus
  ctx=c;cache.noise=null;recent=[]
  const level=c.createGain(),tone=c.createBiquadFilter()
  // Łagodny filtr na wyjściu zdejmuje ostre składowe szumu i trójkąta.
  tone.type='lowpass';tone.frequency.setValueAtTime(3200,c.currentTime);tone.Q.setValueAtTime(.5,c.currentTime)
  level.connect(tone);tone.connect(c.destination)
  bus=level
  return bus
 }
 // name: klucz SOUNDS, volume: 0–1 z suwaka, delay: opóźnienie w s. Zwraca true, gdy dźwięk został zaplanowany.
 function play(name,volume,delay=0){
  const spec=SOUNDS[name]
  if(!spec||!(volume>0))return false
  let c=null
  try{c=getCtx()}catch{c=null}
  if(!c||c.state!=='running')return false
  try{
   const out=wire(c)
   let t=c.currentTime+.012+Math.max(0,delay)
   recent=recent.filter(x=>x.end>t-span)
   if(recent.some(x=>x.name===name&&Math.abs(x.t-t)<same))return false
   const last=recent.reduce((m,x)=>Math.max(m,x.t),-Infinity)
   if(t<last+gap)t=last+gap
   if(recent.filter(x=>x.end>t).length>=voices)return false
   // Wygrana i przegrana zawsze dostają głos; reszta mieści się w budżecie okna.
   if(!spec.long&&recent.filter(x=>x.t>t-span).length>=budget)return false
   out.gain.setValueAtTime(volume*SOUND_SCALE,c.currentTime)
   for(const l of spec.layers)soundLayer(c,out,l,t,cache)
   recent.push({name,t,end:t+soundLength(name)})
   return true
  }catch{return false}
 }
 return {play,busy:()=>{const now=ctx?ctx.currentTime:0;return recent.filter(x=>x.end>now).length}}
}
