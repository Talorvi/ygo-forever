// ui-design: keep middot-join — separators „ · ” and „ • ” are the app-wide convention for list rows.
// Linie dla ręki 3–6 kart: wybór kart, linie-ziarna z biblioteki, szukanie w przeglądarce (test 5 kart) i zapis do biblioteki.
// Ocena linii biblioteki jak w treningu: interakcje pola końcowego, potem wieże.
function handLineScore(d,l){
 const fx=boardEffects(end(l),id=>d.cards[id])
 return fx.interactions.length*10+fx.towers.length
}
// Linia biblioteki jako ziarno (zapis ręki i wyborów). Linie OTK i przez turę rywala nie są liniami tury 1.
const handSeedable=l=>Array.isArray(l?.picks)&&l.picks.length&&l.picks.length<=512&&Array.isArray(l.opening)&&l.opening.length<=5&&!isBattleLine(l)&&!isRivalLine(l)
const handBrief=l=>({key:String(l.key),opening:l.opening,picks:l.picks,...(Array.isArray(l.draws)?{draws:l.draws}:{}),...(Number.isInteger(l.end)?{end:l.end}:{})})
// Najlepsze linie biblioteki zawarte w ręce (także z całą ręką: własne combo z tymi kartami), najwyżej dwie z tego samego otwarcia.
function handSeedLines(d,hand,max=8){
 const per=new Map(),out=[]
 const fit=d.lines.filter(l=>handSeedable(l)&&l.opening.length<=hand.length&&handContains(hand,l.opening))
   .map(l=>({l,s:handLineScore(d,l)})).sort((a,b)=>Number(usesDraw(a.l.draws,end(a.l)))-Number(usesDraw(b.l.draws,end(b.l)))||b.s-a.s)
 for(const {l} of fit){
   const k=l.opening.join()
   if((per.get(k)||0)>=2)continue
   per.set(k,(per.get(k)||0)+1)
   out.push(handBrief(l))
   if(out.length>=max)break
 }
 return out
}
// Linie, którym w ręce brakuje dokładnie jednej karty, gdy inna karta ręki może ją wyszukać (hand-data.js: seekerCards):
// worker sprawdza to silnikiem i składa linię z szukaczem. Od najlepszej, po jednej na otwarcie.
function handNearLines(d,hand,max=24){
 const able=new Set(seekerCards(d.deck.main,id=>d.cards[id]?.text)),out=[],seen=new Set()
 if(!hand.some(id=>able.has(id)))return out
 const near=l=>[...new Set(l.opening)].some(t=>handRest(hand,handRest(l.opening,[t]))?.some(id=>id!==t&&able.has(id)))
 const fit=d.lines.filter(l=>handSeedable(l)&&l.opening.length<=hand.length&&!handContains(hand,l.opening)&&near(l))
   .map(l=>({l,s:handLineScore(d,l)})).sort((a,b)=>Number(usesDraw(a.l.draws,end(a.l)))-Number(usesDraw(b.l.draws,end(b.l)))||b.s-a.s)
 for(const {l} of fit){
   const k=l.opening.join()
   if(seen.has(k))continue
   seen.add(k)
   out.push(handBrief(l))
   if(out.length>=max)break
 }
 return out
}
// „Najlepsze trójki”: najlepsza linia każdej pary (od najlepszej), potem najlepsza linia każdej karty solo; limit rozmiaru żądania.
function handPairLines(d,top){
 const best=new Map()
 for(const l of d.lines){
   if(!handSeedable(l)||l.opening.length>2)continue
   const k=l.opening.join(),s=handLineScore(d,l)
   if(!best.has(k)||Number(usesDraw(l.draws,end(l)))<Number(usesDraw(best.get(k).l.draws,end(best.get(k).l)))||(usesDraw(l.draws,end(l))===usesDraw(best.get(k).l.draws,end(best.get(k).l))&&best.get(k).s<s))best.set(k,{l,s})
 }
 const all=[...best.values()].sort((a,b)=>Number(usesDraw(a.l.draws,end(a.l)))-Number(usesDraw(b.l.draws,end(b.l)))||b.s-a.s)
 const pairs=all.filter(x=>x.l.opening.length===2).slice(0,top),solos=all.filter(x=>x.l.opening.length===1)
 const out=pairs.map(x=>handBrief(x.l))
 for(const x of solos){
   const next=[...out,handBrief(x.l)]
   if(next.length>120||JSON.stringify(next).length>60000)break
   out.push(handBrief(x.l))
 }
 return {lines:out,pairs:pairs.length}
}
// Wybór kart ręki z Main Decku: licznik kopii przy każdej karcie (do liczby kopii w talii), od min do max kart.
function handPicker(parent,d,{min=HAND_PICK_MIN,max=HAND_PICK_MAX,onChange}={}){
 const counts=new Map(),limit=new Map()
 for(const id of d.deck.main)limit.set(id,(limit.get(id)||0)+1)
 const ids=[...limit.keys()].sort((a,b)=>(d.cards[a]?.name||'').localeCompare(d.cards[b]?.name||''))
 const head=el(parent,'p','','muted')
 const list=el(parent,'div',null,'handpick')
 const total=()=>[...counts.values()].reduce((s,n)=>s+n,0)
 const hand=()=>ids.flatMap(id=>Array(counts.get(id)||0).fill(id))
 const rows=new Map()
 function paint(){
   const n=total()
   head.textContent='Wybrano '+n+' z '+min+'–'+max+' kart'+(n?' • '+hand().map(id=>d.cards[id]?.name||'#'+id).join(' + '):'')
   for(const [id,r] of rows){
     const k=counts.get(id)||0
     r.count.textContent=k+' / '+limit.get(id)
     r.minus.disabled=!k
     r.plus.disabled=k>=limit.get(id)||n>=max
     r.row.classList.toggle('on',k>0)
   }
   onChange?.(hand())
 }
 for(const id of ids){
   const row=el(list,'div',null,'handpickrow')
   thumb(row,id)
   el(row,'span',d.cards[id]?.name||'#'+id)
   const minus=button(row,'−',()=>{counts.set(id,Math.max(0,(counts.get(id)||0)-1));paint()},'plain')
   minus.setAttribute('aria-label','Usuń kopię: '+(d.cards[id]?.name||id))
   const count=el(row,'b','')
   const plus=button(row,'+',()=>{counts.set(id,(counts.get(id)||0)+1);paint()},'plain')
   plus.setAttribute('aria-label','Dodaj kopię: '+(d.cards[id]?.name||id))
   rows.set(id,{row,count,minus,plus})
 }
 paint()
 return {hand,ok:()=>total()>=min&&total()<=max}
}
// Zapis linii ręki w talii. Przykładowa talia jest tylko do odczytu: linie trafiają do jej kopii „własne combo” razem z liniami
// solvera zawartymi w ręce. Wcześniejsze linie tej samej ręki (te same klucze) są zastępowane nowym wynikiem.
function handStore(d,lines,cards){
 if(d===base){
   const id='own-'+base.id
   d=library.get(id)||{id,title:base.title+' • własne combo',deck:base.deck,cards:{...base.cards},format:base.format,...edMark(base),coverage:[],lines:[],scope:'solo',budget:base.budget}
   const hand=lines[0]?.opening||[]
   const have=new Set(d.lines.map(l=>l.key))
   for(const l of base.lines)if(!have.has(l.key)&&l.opening.length<hand.length&&handContains(hand,l.opening))d.lines.push(l)
 }
 for(const [id,x] of Object.entries(cards||{}))if(!d.cards[id])d.cards[id]=x
 const keys=new Set(lines.map(l=>l.key))
 d.lines=[...d.lines.filter(l=>!keys.has(l.key)),...lines]
 saveDeck(d)
 return d
}
// Test 5 kart: „Szukaj linii dla tej ręki”. Liczy w wątku przeglądarki metodą 1.3 (ziarna z biblioteki) albo 0.8.
function handSearch(hand){
 const owner=deck
 modal('Szukaj linii dla tej ręki')
 el(c,'p',hand.map(id=>owner.cards[id]?.name||'#'+id).join(' + '))
 const grid=el(c,'div',null,'labgrid')
 const col=(label,values,initial)=>{const x=el(grid,'div');el(x,'label',label);const s=select(x,values,label);s.value=String(initial);return s}
 const method=col('Metoda',[[1,'1.3 • pogłębianie'],[0,'0.8']],1)
 const budget=col('Przebiegi',[[6,'6'],[12,'12'],[24,'24']],12)
 const seeds=handSeedLines(owner,hand),near=handNearLines(owner,hand)
 el(c,'p',seeds.length?'Ziarna z biblioteki • '+seeds.length+' najlepszych linii solo i par zawartych w tej ręce (metoda 1.3 zaczyna od nich i rozszerza je o pozostałe karty).':'Biblioteka tej talii nie ma linii solo ani par z kart tej ręki: solver zacznie od zera, a zysku nie będzie z czym porównać.','muted')
 if(near.length)el(c,'p','Szukacz w ręce • linie innych kart, które może wyszukać, spróbujemy z nim złożyć (sprawdzimy najwyżej '+near.length+').','muted')
 el(c,'p','Cała ręka jest otwarciem: wszystkie karty są prawdziwe, rywal pasuje. Jedna ręka liczy się zwykle od kilku do kilkudziesięciu sekund.','muted')
 const state=el(c,'p','','muted')
 const out=el(c,'div')
 const start=button(c,'Szukaj',()=>{
   start.disabled=true
   const t0=Date.now()
   state.textContent='Liczę… (metoda '+(+method.value?'1.3':'0.8')+', '+budget.value+' przebiegów)'
   session(owner,w=>w.postMessage({type:'hand',hand,budget:+budget.value,deep:!!+method.value,library:[...seeds,...near]}),(w,m,group)=>{
     if(m.type!=='handLines')return
     group.terminate()
     state.textContent='Gotowe w '+String(Math.round((Date.now()-t0)/100)/10).replace('.',',')+' s'
     handResults(out,owner,m)
     start.disabled=false
   })
 },'primary')
}
function handResults(out,owner,m){
 out.replaceChildren()
 const info=m.coverage.hand
 if(!m.lines.length){el(out,'p','Nie znaleziono pola z tej ręki w tym limicie.'+(m.coverage.issues.length?' • '+m.coverage.issues.slice(0,2).join(', '):''),'err');return}
 const d=handStore(owner,m.lines,m.cards)
 const name=id=>d.cards[id]?.name||'#'+id
 el(out,'p',info.base?'Najlepsza znana linia z tej ręki • '+info.base.opening.map(name).join(' + ')+' • interakcje według oceny solvera (z ręką) '+info.base.interactions:'Brak znanej linii solo ani pary z tej ręki.','muted')
 for(const l of m.lines){
   const card=el(out,'article',null,'rankcard')
   el(card,'strong',names([...end(l).monsters,...end(l).spells]))
   const note=drawNote(l,ids=>ids.map(name).join(' + '))
   if(note)el(card,'p',note,'err')
   const made=composedNote(l,ids=>ids.map(name).join(' + '))
   if(made)el(card,'p',made,'ok')
   const fx=lineFacts(l,id=>d.cards[id])
   el(card,'p','Interakcje '+fx.interactions+' na polu + '+fx.handInteractions+' w ręce · '+(l.frames.length-1)+' et. · porównanie solvera (z ręką): '+handGainText(l.hand.gain,l.hand.base,name),l.hand.gain?.interactions>0?'ok':'')
   button(card,'Odtwórz',()=>{close();if(deck!==d)chooseDeck(d);filter='Ręce 3–5';openLine(d.lines.find(x=>x.key===l.key))},'plain')
 }
 el(out,'p',d===owner?'Linie zapisano w bibliotece tej talii (filtr „Ręce 3–5”).':'Przykładowa talia jest tylko do odczytu: linie zapisano w kopii „'+d.title+'” (filtr „Ręce 3–5”).','muted')
}
