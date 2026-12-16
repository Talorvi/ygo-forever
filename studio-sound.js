// Ciche dźwięki planszy: przełącznik w nagłówku, głośność w menu obok niego i odblokowanie audio po pierwszym geście.
// Brzmienia, mapowanie taktów na dźwięki i mikser są w board-sound.js; tu tylko stan strony i elementy sterowania.
// Gdy przeglądarka nie ma Web Audio albo odmawia kontekstu, wszystko po cichu nic nie robi.
// ui-design: keep middot-join — „•” w podpisach to dotychczasowy ton aplikacji.
const soundStore=()=>{try{return window.localStorage}catch{return null}}
let soundPrefs=soundLoad(soundStore()),soundCtx=null,soundBroken=false
const soundMix=soundMixer(()=>soundCtx)
const soundActive=()=>soundPrefs.on&&soundPrefs.volume>0&&!soundBroken
// AudioContext powstaje i wznawia się dopiero w geście użytkownika (zasada przeglądarek), więc bez ostrzeżeń w konsoli.
function soundUnlock(){
 if(soundBroken||!soundActive())return
 try{
   if(!soundCtx){
     const Ctx=window.AudioContext||window.webkitAudioContext
     if(!Ctx){soundBroken=true;soundPaint();return}
     soundCtx=new Ctx()
   }
   if(soundCtx.state==='suspended')soundCtx.resume().catch(()=>{})
 }catch{soundBroken=true;soundPaint()}
}
for(const type of ['pointerdown','keydown'])document.addEventListener(type,soundUnlock,{capture:true,passive:true})
// Jedno wejście dla widoków: nazwa brzmienia z SOUNDS i opcjonalne opóźnienie w sekundach.
function soundCue(name,delay=0){if(soundActive())soundMix.play(name,soundPrefs.volume,delay)}
// Takt animacji w chwili, gdy warstwa go rysuje (studio-motion.js).
function soundBeat(beat){soundCues(beat).forEach((name,i)=>soundCue(name,i*.08))}
// Przejście bez animacji (animacje wyłączone, odtwarzacz linii): krótki skrót z całego planu.
function soundPlan(plan){if(plan)soundSummary(plan.beats).forEach((name,i)=>soundCue(name,i*.11))}
// Koniec zadania z kolejki analiz, gdy karta albo okno jest w tle.
function soundJobDone(){if(soundNotifyWanted(soundPrefs,document.hidden))soundCue('done')}
function soundSet(change){
 soundPrefs={...soundPrefs,...change}
 if(!soundSave(soundStore(),soundPrefs))toast('Ustawienie dźwięku tylko w tej sesji')
 soundPaint()
}
const SOUND_ICON={
 on:'M3 9h4l5-4v14l-5-4H3z M15.5 8.5a5 5 0 0 1 0 7 M18 6a8.5 8.5 0 0 1 0 12',
 off:'M3 9h4l5-4v14l-5-4H3z M16 9l5 6 M21 9l-5 6'
}
let soundParts=null
function soundPaint(){
 if(!soundParts)return
 const {toggle,path,range,value,notify,note}=soundParts,on=soundActive()
 path.setAttribute('d',on?SOUND_ICON.on:SOUND_ICON.off)
 toggle.setAttribute('aria-pressed',String(!soundPrefs.on))
 toggle.title=soundBroken?'Dźwięk niedostępny w tej przeglądarce':soundPrefs.on?'Dźwięki włączone • kliknij, aby wyciszyć':'Dźwięki wyciszone • kliknij, aby włączyć'
 toggle.setAttribute('aria-label',toggle.title)
 range.value=String(Math.round(soundPrefs.volume*100))
 value.textContent=range.value+'%'
 notify.checked=soundPrefs.notify
 note.hidden=!soundBroken
}
// Przycisk głośnika (wyciszenie jednym kliknięciem) i menu z suwakiem głośności w nagłówku.
function soundHeader(box){
 if(!box)return
 const svg=(parent,cls)=>{
   const s=document.createElementNS('http://www.w3.org/2000/svg','svg')
   s.setAttribute('viewBox','0 0 24 24');s.setAttribute('width','18');s.setAttribute('height','18');s.setAttribute('aria-hidden','true')
   s.setAttribute('fill','none');s.setAttribute('stroke','currentColor');s.setAttribute('stroke-width','1.8');s.setAttribute('stroke-linecap','round');s.setAttribute('stroke-linejoin','round')
   if(cls)s.setAttribute('class',cls)
   parent.append(s)
   const p=document.createElementNS('http://www.w3.org/2000/svg','path')
   s.append(p)
   return p
 }
 const toggle=button(box,'',()=>{soundSet({on:!soundPrefs.on});if(soundPrefs.on){soundUnlock();soundCue('place')}},'soundbtn')
 const path=svg(toggle)
 const more=button(box,'▾',()=>open(pop.hidden),'soundbtn soundmore')
 more.setAttribute('aria-label','Głośność dźwięków');more.title='Głośność dźwięków'
 more.setAttribute('aria-expanded','false');more.setAttribute('aria-controls','soundpop')
 const pop=el(box,'div',null,'soundpop')
 pop.id='soundpop';pop.hidden=true
 pop.setAttribute('role','group');pop.setAttribute('aria-label','Ustawienia dźwięku')
 const head=el(pop,'div',null,'row')
 el(head,'label','GŁOŚNOŚĆ').htmlFor='soundvol'
 const value=el(head,'span','','muted')
 const range=el(pop,'input');range.type='range';range.id='soundvol';range.min='0';range.max='100';range.step='5'
 range.oninput=()=>{soundPrefs={...soundPrefs,volume:+range.value/100};value.textContent=range.value+'%'}
 // Zapis i próbka brzmienia dopiero po puszczeniu suwaka, żeby przesuwanie nie dawało serii dźwięków.
 range.onchange=()=>{soundSet({volume:+range.value/100,on:+range.value>0?true:soundPrefs.on});soundUnlock();soundCue('place')}
 const row=el(pop,'label',null,'soundcheck')
 const notify=el(row,'input');notify.type='checkbox'
 row.append(' Cichy sygnał po zakończeniu analizy, gdy karta jest w tle')
 notify.onchange=()=>soundSet({notify:notify.checked})
 el(pop,'p','Krótkie, ciche dźwięki zagrań na planszy. Wyciszysz je przyciskiem głośnika.','muted')
 const note=el(pop,'p','Ta przeglądarka nie odtwarza dźwięku z Web Audio.','err')
 function open(show){
   pop.hidden=!show
   more.setAttribute('aria-expanded',String(show))
   if(!show)return
   // Nagłówek zawija się różnie zależnie od szerokości: menu otwiera się w tę stronę, w którą się mieści.
   const r=box.getBoundingClientRect(),w=pop.offsetWidth
   const left=r.right-w<8&&r.left+w<=window.innerWidth-8
   pop.style.left=left?'0':'';pop.style.right=left?'auto':''
   range.focus()
 }
 document.addEventListener('pointerdown',e=>{if(!pop.hidden&&!box.contains(e.target))open(false)})
 box.addEventListener('keydown',e=>{if(e.key==='Escape'&&!pop.hidden){open(false);more.focus()}})
 soundParts={toggle,path,range,value,notify,note}
 soundPaint()
}
soundHeader(document.getElementById('sound'))
