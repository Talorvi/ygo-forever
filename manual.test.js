import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {parse,name,card} from './cards.js'
import {replay,equal} from './decisions.js'
import {lesson} from './studio-engine.js'
import {deepen} from './discovery.js'
import {boardEffects} from './board-effects.js'
import {value} from './evaluate.js'
import {followup} from './followup.js'
import {reconstruct} from './studio-probe.js'
import {fieldKeys} from './studio-analysis.js'
import {openingOdds} from './insight-data.js'
import {plan} from './desktop-plan.js'
import {explainStep} from './step-notes.js'
import {drive} from './fraktall-path.js'
import {manualHand,manualState,manualUndo,manualLine,manualSteps,manualImport,manualImportList,variantsAround,MANUAL_HAND} from './manual.js'
import {listFile,lineFile,lineOrigin,isManual,manualBrief,handLeft} from './manual-data.js'

const toon=parse(readFileSync('toon.ydk','utf8')),MAGE=34314989,RABBIT=45536531
// Prowadzi linię tak jak interfejs: stan → wybór jednej z pokazanych opcji → nowy stan.
function lead(deck,hand,choose,limit=400){
 let s=manualState(deck,hand,[]),clicks=0
 for(;clicks<limit;clicks++){
   const index=choose(s)
   if(index==null)break
   assert.ok(s.prompt.options.some(o=>o.index===index),'opcja spoza listy')
   s=manualState(deck,hand,[...s.picks,index])
 }
 return {state:s,clicks}
}
const first=stages=>s=>s.stages<stages&&s.prompt.options.length?s.prompt.options[0].index:null
test('Własne combo: ręka 1–5 kart w kolejności talii, z limitem kopii',()=>{
 const [a,b,c]=[...new Set(toon.main)]
 assert.deepEqual(manualHand(toon,[c,a,b]),[a,b,c])
 assert.throws(()=>manualHand(toon,[]),/od 1 do 5/)
 assert.throws(()=>manualHand(toon,Array(MANUAL_HAND+1).fill(a)),/od 1 do 5/)
 const copies=toon.main.filter(x=>x===a).length
 assert.throws(()=>manualHand(toon,Array(copies+1).fill(a)),/kopii/)
 assert.equal(handLeft(toon.main,[a]).get(a),copies-1)
})
test('Własne combo: opcje z opisem i kartą, wybory wymuszone przechodzą same i zostają w przebiegu',()=>{
 const start=manualState(toon,[MAGE])
 assert.equal(start.prompt.idle,true)
 assert.equal(start.canEnd,false)
 assert.deepEqual(start.picks,[])
 assert.deepEqual(start.frame.hand,[MAGE])
 const act=start.prompt.options.find(o=>o.label.startsWith('Aktywuj'))
 assert.deepEqual(act.cards,[[MAGE,2,0]])
 assert.match(explainStep(act.label,act.note,card).text,/^Aktywuj z ręki · Dark-Eyes Illusionist Faceless Mage/)
 const next=manualState(toon,[MAGE],[act.index])
 // Jedno kliknięcie, a silnik sam przeszedł przez pasy, strefę i jedyny możliwy cel.
 assert.ok(next.picks.length>1)
 assert.deepEqual(next.trail.map(t=>t.forced),[false,...Array(next.picks.length-1).fill(true)])
 assert.ok(next.trail.some(t=>t.rival&&t.label==='Przeciwnik pasuje'))
 assert.ok(next.trail.some(t=>t.note?.k==='s'&&t.note.mv))
 assert.equal(next.prompt.idle,true)
 assert.equal(next.canEnd,true)
 assert.equal(next.stages,1)
 // Ten sam stan z pełnego zapisu: odtworzenie prefiksu od początku jest powtarzalne.
 assert.deepEqual(manualState(toon,[MAGE],next.picks),next)
 assert.throws(()=>manualState(toon,[MAGE],[99]),/nie ma opcji/)
})
test('Własne combo: cofnięcie o decyzję, powrót do wcześniejszego kroku i zapis po kontrolnym odtworzeniu',()=>{
 const {state}=lead(toon,[RABBIT],first(3))
 assert.ok(state.stages>=2,'linia ma co najmniej dwie swobodne decyzje')
 // Cofnięcie zdejmuje ostatni wybór gracza razem z wymuszonymi po nim.
 const back=manualState(toon,[RABBIT],manualUndo(state))
 const mine=state.trail.map((t,i)=>t.forced?-1:i).filter(i=>i>=0)
 assert.equal(back.picks.length,mine.at(-1))
 assert.deepEqual(back.trail,state.trail.slice(0,back.picks.length))
 assert.deepEqual(manualUndo(manualState(toon,[RABBIT])),[])
 // Powrót do dowolnego kroku to ten sam prefiks odtworzony od początku.
 const early=manualState(toon,[RABBIT],state.picks.slice(0,mine[1]))
 assert.deepEqual(early.trail,state.trail.slice(0,mine[1]))
 assert.throws(()=>manualLine(toon,[RABBIT],[]),/żadnej decyzji/)
 assert.throws(()=>manualLine(toon,[RABBIT],state.picks.slice(0,2)),/swobodnej decyzji/)
 const {line}=manualLine(toon,[RABBIT],state.picks)
 assert.deepEqual(line.picks,state.picks)
 assert.deepEqual(line.tags,['manual'])
 assert.equal(lineOrigin(line),'wprowadzona ręcznie')
 assert.ok(isManual(line))
 assert.match(line.key,/^45536531_m\d+-/)
 assert.equal(line.frames.length,state.stages+1)
 assert.ok(line.frames.every(f=>f.notes.length===f.moves.length))
 // Ten sam format co linie solvera: odtwarzacz, obrona pola i tura 3 czytają go bez zmian.
 const raw=manualSteps(toon,[RABBIT],line.picks)
 assert.ok(replay(toon,[RABBIT],raw))
 assert.deepEqual(reconstruct(toon,line).board,raw.board)
 assert.deepEqual(lesson(toon,[RABBIT],raw).frames,line.frames)
 assert.ok(Number.isInteger(followup(toon,line).options))
 assert.equal(manualLine(toon,[RABBIT],state.picks).line.key,line.key)
})
test('Własne combo: ręka trzech kart daje linię w tym samym formacie',()=>{
 const hand=[...new Set(toon.main)].slice(0,3)
 const {state}=lead(toon,hand,first(2))
 const {line}=manualLine(toon,hand,state.picks)
 assert.deepEqual(line.opening,manualHand(toon,hand))
 assert.equal(line.frames[0].hand.length,3)
 assert.ok(replay(toon,line.opening,manualSteps(toon,line.opening,line.picks)))
 // Szansa na rękę w pięciu kartach: dla trzech kopii jednej nazwy zgodna z wyliczeniem wprost.
 const a=toon.main.find(id=>toon.main.filter(x=>x===id).length===3)
 const n=toon.main.length,c=(x,y)=>{if(y<0||y>x)return 0;let r=1;for(let i=0;i<y;i++)r=r*(x-i)/(i+1);return r}
 assert.ok(Math.abs(openingOdds(toon.main,[a,a,a])-c(n-3,2)/c(n,5))<1e-12)
 const odds=openingOdds(toon.main,line.opening)
 assert.ok(odds>0&&odds<openingOdds(toon.main,line.opening.slice(0,2)))
})
test('Własne combo: plik linii wraca przez import z kontrolą w silniku, a zmieniony zapis jest odrzucany',()=>{
 const {state}=lead(toon,[MAGE],first(2))
 const {line}=manualLine(toon,[MAGE],state.picks)
 const file=lineFile(toon,line)
 assert.deepEqual([file.kind,file.version,file.origin],['line',1,'wprowadzona ręcznie'])
 const back=manualImport(toon,JSON.stringify(file)).line
 assert.deepEqual(back.frames,line.frames)
 assert.deepEqual(back.source,{kind:'import',from:line.key})
 assert.equal(lineOrigin(back),'zaimportowana z pliku')
 // Pełny zapis linii (jak w bibliotece) też jest przyjmowany.
 assert.deepEqual(manualImport(toon,line).line.picks,line.picks)
 assert.throws(()=>manualImport(toon,'Normal Summon Mage, potem Toon World'),/JSON/)
 assert.throws(()=>manualImport(toon,{opening:[MAGE]}),/picks/)
 assert.throws(()=>manualImport(toon,{...file,picks:file.picks.slice(0,-1)}),/swobodnej decyzji|różni się/)
 assert.throws(()=>manualImport(toon,{...file,frames:file.frames.map((f,i)=>i?f:{moves:['Normal Summon · Coś innego']})}),/różni się/)
 const other=parse(readFileSync('demo.ydk','utf8'))
 assert.throws(()=>manualImport(other,file),/kopii/)
})
test('Ziarno metody 1.3: linia gracza jest pierwszą rozgrywką, a jej decyzje są punktami rozwidlenia',()=>{
 // Linia urwana po pierwszej akcji: solver ma ją przedłużyć do lepszego pola.
 const {state}=lead(toon,[RABBIT],first(1))
 const {line}=manualLine(toon,[RABBIT],state.picks)
 const seed=manualSteps(toon,[RABBIT],line.picks)
 let calls=0
 const found=deepen(toon,[RABBIT],{budget:2,seed:seed.steps,onRun:(done,total)=>{calls++;assert.ok(done<=total)}})
 assert.deepEqual(found.issues,[])
 assert.equal(calls,found.runs)
 // Pole ziarna jest wśród wyników z dokładnie tymi krokami.
 const own=found.lines.find(l=>equal(l.board,seed.board))
 assert.deepEqual(own.steps,seed.steps)
 assert.ok(found.lines.every(l=>replay(toon,[RABBIT],l)))
 assert.ok(found.runs>1&&found.lines.length>1,'po ziarnie idą kolejne rozgrywki')
 // Bez ziarna metoda działa jak dotąd.
 assert.deepEqual(deepen(toon,[RABBIT],{budget:2}).shortcuts,[])
 const report=variantsAround(toon,line,{budget:2})
 assert.deepEqual(report.issues,[])
 assert.equal(report.source,line.key)
 assert.equal(report.base.decisions,line.picks.length)
 assert.ok(report.found.length>0,'znaleziono wariant')
 for(const f of report.found){
   assert.deepEqual(f.line.tags,['variant'])
   assert.equal(f.line.source.from,line.key)
   assert.match(lineOrigin(f.line),/wariant|krótsza/)
   const raw=manualSteps(toon,[RABBIT],f.line.picks)
   assert.ok(replay(toon,[RABBIT],raw))
   if(f.why==='better')assert.ok(value(raw.board)>report.base.value)
   else{
     assert.ok(f.decisions<report.base.decisions&&value(raw.board)>=report.base.value)
     assert.deepEqual(fieldKeys(raw.board),fieldKeys(seed.board))
   }
 }
 assert.throws(()=>variantsAround(toon,{...line,frames:[...line.frames.slice(0,-1),{...line.frames.at(-1),hand:[1]}]}),/różni się/)
})
test('Ranking linii w kolejce przyjmuje linie ręczne jako dodatkowe jednostki zadania',()=>{
 const {state}=lead(toon,[MAGE],first(1))
 const {line}=manualLine(toon,[MAGE],state.picks)
 const job={kind:'insight',scope:'solo',threads:1,budget:2,ydk:readFileSync('toon.ydk','utf8')}
 const base=plan(job)
 const brief=manualBrief([line,{...line,tags:[]},{...line,key:'x',tags:['manual'],picks:undefined}])
 assert.deepEqual(brief,[{key:line.key,opening:line.opening,picks:line.picks,source:{kind:'manual'}}])
 const p=plan({...job,manual:brief})
 assert.equal(p.total,base.total+1)
 assert.deepEqual(p.manual,brief)
 assert.equal(base.manual,undefined)
 assert.throws(()=>plan({...job,manual:[{...brief[0],opening:[1]}]}),/spoza tej talii/)
 assert.throws(()=>plan({...job,manual:[{...brief[0],picks:['x']}]}),/zapis decyzji/)
 assert.throws(()=>plan({...job,manual:[brief[0],brief[0]]}),/12 różnych/)
})
test('Wzorzec Fraktalla prowadzony przez tryb ręczny: 174 decyzje, pięć interakcji, a warianty dokładają szóstą',()=>{
 const deck=parse(readFileSync('fraktall-5JLmaw.ydk','utf8')),hand=[87209160]
 const oracle=drive(deck,hand)
 const want=lesson(deck,hand,{steps:oracle.steps,board:oracle.next.board}).picks
 assert.equal(want.length,174)
 const {state,clicks}=lead(deck,hand,s=>{
   // Wybory wymuszone silnik zrobił sam i muszą być tymi ze wzorca.
   assert.deepEqual(s.picks,want.slice(0,s.picks.length))
   return want[s.picks.length]
 })
 assert.deepEqual(state.picks,want)
 assert.ok(clicks<100,'gracz klika tylko rzeczywiste decyzje: '+clicks)
 assert.equal(state.canEnd,true)
 const {line}=manualLine(deck,hand,state.picks)
 assert.ok(replay(deck,hand,manualSteps(deck,hand,line.picks)))
 const end=line.frames.at(-1),fx=boardEffects(end,card)
 assert.deepEqual(fx.interactions.map(x=>name(x.id)).sort(),['Ancient Warriors Oath - Double Dragon Lords','Animimicat','Evil Box','Mind Scan','Toon Terror'])
 assert.equal(state.interactions,5)
 assert.equal(value(end),16.35)
 // Druga akcja po końcu wzorca jest dostępna od razu…
 assert.ok(state.prompt.options.some(o=>o.label==='Special Summon · Tri-Brigade Shuraig the Ominous Omen'))
 // …a „Szukaj wariantów” z małym budżetem znajduje z niej lepsze pole i krótszą drogę do pola wzorca.
 const report=variantsAround(deck,line,{budget:6})
 assert.deepEqual(report.issues,[])
 console.log('Fraktall ręcznie',{klikniecia:clicks,decyzje:line.picks.length,etapy:line.frames.length-1,wartosc:value(end),interakcje:fx.interactions.map(x=>name(x.id)+' ('+x.kind+')'),
   pole:[...end.monsters,...end.spells].map(name)})
 for(const f of report.found){
   const b=f.line.frames.at(-1)
   console.log('wariant',f.why,{wartosc:f.value,interakcje:f.interactions,decyzje:f.decisions,pole:[...b.monsters,...b.spells].map(name),
     dalej:f.why==='better'?manualSteps(deck,hand,f.line.picks).steps.slice(174).map(s=>s.label).filter(l=>!/^(Pas$|Przeciwnik|Strefa|Pozycja)/.test(l)):undefined})
 }
 // Bez dobierania ma pierwszeństwo, ale późniejszy wariant z użytym dobraniem nadal musi zostać znaleziony.
 const first=report.found.find(f=>f.why==='better')
 assert.ok(first&&first.line.draws.length===0)
 const best=report.found.find(f=>f.why==='better'&&f.interactions>=6&&f.value>16.35)
 assert.ok(best)
 assert.ok(best.line.frames.at(-1).monsters.includes(99726621),'drugi Shuraig na polu')
 assert.ok(report.found.some(f=>f.why==='shorter'&&f.decisions<174))
})

test('Lista v2: odtworzenie obu linii z nazwami i notatkami, odrzucenie złych decyzji oraz pola',()=>{
 const lines=[RABBIT,MAGE].map((id,i)=>{
   const {state}=lead(toon,[id],s=>s.canEnd?null:s.prompt.options[0].index)
   return manualLine(toon,[id],state.picks,undefined,{title:'Test '+i,remarks:[[0,'Uwaga '+i]]}).line
 })
 const file=listFile(toon,'Toon',lines),a=file.lines[0]
 file.lines.push({...a,picks:[254]},{...a,field:{monsters:[-1],spells:[]}},a)
 const {results}=manualImportList(toon,JSON.stringify(file))
 assert.deepEqual(results.map(r=>r.ok),[true,true,false,false,true])
 assert.match(results[2].reason,/kroku 1/)
 assert.match(results[3].reason,/pole/)
 for(const [i,l] of lines.entries()){
   const x=results[i].line
   assert.deepEqual([x.key,x.title,x.remarks,x.frames],[l.key,l.title,l.remarks,l.frames])
   assert.deepEqual(manualImportList(toon,lineFile(toon,l)).results[0].line.remarks,l.remarks)
 }
 assert.throws(()=>manualImportList(toon,{...file,version:3}),/wersj/)
})
test('Własne combo: deklaracja nazwy jest decyzją gracza, zapisuje się kodem karty i wraca przez eksport oraz import',()=>{
 // Linia z biblioteki Toon z efektem Mind Scan: dotąd silnik sam deklarował pierwszą kartę talii.
 const seed=JSON.parse(readFileSync('studio-seed.json','utf8'))
 const base=seed.lines.filter(l=>l.picks&&l.frames.some(f=>f.moves.some(m=>m.startsWith('Zadeklaruj')))).sort((a,b)=>a.picks.length-b.picks.length)[0]
 assert.ok(base,'biblioteka Toon ma linię z deklaracją nazwy')
 const raw=manualSteps(toon,base.opening,base.picks),at=raw.steps.findIndex(s=>s.label.startsWith('Zadeklaruj')),ASH=14558127,CELTIC=91152256
 assert.equal(raw.steps[at].label,'Zadeklaruj · '+name(MAGE))
 // Stara linia odtwarza się bez zmian: indeks 0 to nadal ta sama nazwa.
 assert.equal(base.picks[at],0)
 assert.ok(replay(toon,base.opening,raw))
 // Stan przed deklaracją: pytanie zostaje dla gracza, z filtrem silnika dla wyszukiwarki.
 const before=manualState(toon,base.opening,base.picks.slice(0,at))
 assert.equal(before.picks.length,at)
 assert.equal(before.prompt.title,'Deklaracja nazwy')
 assert.deepEqual(before.prompt.options.map(o=>o.label),['Zadeklaruj · '+name(MAGE)])
 assert.ok(before.prompt.declare.opcodes.length>=3&&before.prompt.declare.opcodes.every(x=>/^\d+$/.test(x)))
 assert.deepEqual(before.prompt.declare.seen,[])
 // Nazwa spoza opcji: minus kod karty. Potwór Normalny i kod spoza bazy są odrzucane.
 const after=manualState(toon,base.opening,[...before.picks,-ASH])
 const step=after.trail[at]
 assert.deepEqual([step.label,step.note.k,step.note.c,step.forced],['Zadeklaruj · '+name(ASH),'d',ASH,false])
 assert.equal(explainStep(step.label,step.note,card).text,'Zadeklaruj nazwę · '+name(ASH))
 assert.equal(after.picks[at],-ASH)
 assert.throws(()=>manualState(toon,base.opening,[...before.picks,-CELTIC]),/nie można tu zadeklarować/)
 assert.throws(()=>manualState(toon,base.opening,[...before.picks,-999999998]),/nie można tu zadeklarować/)
 assert.throws(()=>manualState(toon,base.opening,[...before.picks,1]),/nie ma opcji nr 2/)
 assert.throws(()=>manualState(toon,base.opening,[-ASH]),/nie można tu zadeklarować|nie ma opcji/)
 // Cofnięcie wraca przed deklarację, bo to decyzja gracza, a nie wybór wymuszony.
 assert.deepEqual(manualUndo(manualState(toon,base.opening,[...before.picks,-ASH].slice(0,at+1))).slice(0,at),before.picks)
 // Pełna linia z nową nazwą: zapis, plik linii, lista v2, opis kroków i ponowne odtworzenie.
 const picks=[...base.picks.slice(0,at),-ASH,...base.picks.slice(at+1)]
 const saved=manualLine(toon,base.opening,picks)
 assert.deepEqual(saved.line.picks,picks)
 assert.ok(saved.line.frames.flatMap(f=>f.moves).includes('Zadeklaruj · '+name(ASH)))
 assert.ok(saved.line.frames.flatMap(f=>f.notes).some(n=>n?.k==='d'&&n.c===ASH))
 assert.deepEqual(reconstruct(toon,saved.line).steps.map(s=>s.label),manualSteps(toon,base.opening,picks).steps.map(s=>s.label))
 const file=JSON.parse(JSON.stringify(lineFile(toon,saved.line)))
 assert.deepEqual(manualImport(toon,file).line.picks,picks)
 const list=manualImportList(toon,JSON.parse(JSON.stringify(listFile(toon,'Toon',[saved.line]))))
 assert.deepEqual(list.results.map(r=>[r.ok,r.line?.picks.includes(-ASH)]),[[true,true]])
 // Zadanie „Ranking linii” w kolejce przyjmuje taki zapis.
 assert.doesNotThrow(()=>plan({kind:'insight',scope:'solo',threads:1,budget:2,ydk:readFileSync('toon.ydk','utf8'),manual:[{key:saved.line.key,opening:base.opening,picks}]}))
 assert.ok(Number.isInteger(followup(toon,saved.line).options))
})
// Prowadzi „Własne combo” pierwszymi opcjami do stanu spełniającego warunek.
function manualUntil(d,hand,done){
 let s=manualState(d,hand)
 for(let i=0;i<40&&!done(s);i++)s=manualState(d,hand,[...s.picks,s.prompt.options[0].index])
 return s
}
test('Pytanie silnika do biernego przeciwnika: Dark Magical Curtain dostaje odmowę z treścią pytania zamiast braku obsługi',async()=>{
 const {search}=await import('./search.js')
 const ars=parse(readFileSync('ars-magna.ydk','utf8')),CURTAIN=41350417
 const r=search(ars,[CURTAIN],{budget:8})
 assert.deepEqual(r.issues,[])
 const line=r.lines.find(l=>l.steps.some(s=>s.label==='Przeciwnik odmawia'))
 assert.deepEqual(line.steps.find(s=>s.label==='Przeciwnik odmawia').response.yes,false)
 assert.ok(line.board.monsters.length>0)
 // We „Własnym combo” odmowa jest krokiem wymuszonym z pytaniem karty w opisie.
 const s=manualUntil(ars,[CURTAIN],s=>s.trail.some(t=>t.label==='Przeciwnik odmawia'))
 const step=s.trail.find(t=>t.label==='Przeciwnik odmawia')
 assert.equal(step.forced,true)
 assert.equal(step.rival,true)
 assert.deepEqual(step.note.q,[CURTAIN,1])
 assert.equal(explainStep(step.label,step.note,card).text,'Przeciwnik · Dark Magical Curtain: „Special Summon 1 DARK Spellcaster monster from your hand or Deck?” · Nie')
 assert.equal(s.issue,null)
})
test('Własne combo: zestaw o wymaganej sumie przy Ritual Summon jest wyborem gracza z opisem sumy poziomów',()=>{
 // Contract with the Abyss, Dark Master - Zorc (8), Ritual Raven (1 albo cały koszt), Jack's Knight (5), Mushroom Man (2)
 const ABYSS=69035382,ZORC=97642679,RAVEN=34334692,JACK=90876561,MUSH=14181608
 const hand=[ABYSS,ZORC,RAVEN,JACK,MUSH],d={main:[...hand,...Array(35).fill(32274490)],extra:[]}
 const s=manualUntil(d,hand,s=>!s.prompt.idle)
 assert.equal(s.prompt.title,'Wybór kart o wymaganej sumie')
 assert.equal(s.issue,null)
 assert.deepEqual(s.prompt.options.map(o=>o.label),['Wybierz · Ritual Raven (suma 8)',"Wybierz · Ritual Raven + Jack's Knight + Mushroom Man (suma 8)"])
 assert.deepEqual(s.prompt.options.map(o=>o.cards.map(c=>c[0])),[[RAVEN],[RAVEN,JACK,MUSH]])
 assert.deepEqual(s.prompt.options.map(o=>[o.note.k,o.note.sum]),[['s',8],['s',8]])
 // Strona kart (card-side.js): same własne karty z ręki, więc etykiety bez dopisku i notatki bez pola sd.
 assert.deepEqual(s.prompt.options.map(o=>[o.mine,o.sides.map(x=>[x.mine,x.place])]),[[true,[[true,'Ręka']]],[true,[[true,'Ręka'],[true,'Ręka'],[true,'Ręka']]]])
 assert.ok(s.prompt.options.every(o=>!('sd' in o.note)))
 assert.match(explainStep(s.prompt.options[1].label,s.prompt.options[1].note,card).text,/ · Ritual Raven \+ Jack's Knight \+ Mushroom Man \(suma poziomów 8\)$/)
 // Wybór trzech kart: silnik przyjmuje odpowiedź, Zorc wchodzi na pole, a zapis odtwarza się od początku.
 const end=manualUntil(d,hand,x=>x.picks.length>s.picks.length&&x.prompt.idle)
 assert.ok(end.picks.length>s.picks.length)
 const wide=manualState(d,hand,[...s.picks,1])
 const done=wide.prompt.idle?wide:manualUntil(d,hand,x=>x.prompt.idle&&x.picks.length>s.picks.length&&x.picks[s.picks.length]===1)
 assert.deepEqual(end.frame.monsters,[ZORC])
 assert.deepEqual(wide.picks.slice(0,s.picks.length+1),[...s.picks,1])
 const step=wide.trail[s.picks.length]
 assert.match(explainStep(step.label,step.note,card).text,/^Poświęć z ręki · Ritual Raven \+ Jack's Knight \+ Mushroom Man \(suma poziomów 8\)$/)
 assert.equal(step.note.mv.length,3)
 const full=manualSteps(d,wide.opening,wide.prompt.idle?wide.picks:done.picks)
 assert.ok(replay(d,wide.opening,full))
})
test('Własne combo: linia prowadzona ręcznie zapisuje się, gdy strona nie podaje nazwy ani notatek (extra: null)',()=>{
 // „Zakończ linię tutaj” wysyła do workera extra:null i źródło undefined; zapis ma dać zwykłą linię ręczną.
 const {state}=lead(toon,[RABBIT],s=>s.canEnd?null:s.prompt.options[0].index)
 const {line}=manualLine(toon,[RABBIT],state.picks,undefined,null)
 assert.deepEqual([line.source,line.title,line.remarks,line.tags],[{kind:'manual'},undefined,undefined,['manual']])
 assert.equal(line.key,manualLine(toon,[RABBIT],state.picks).line.key)
})
// Wybór kilku kart przez zaznaczanie (card-pick.js): zaznaczony zestaw to istniejąca opcja choices() z tym samym indeksem i odpowiedzią.
import {OcgMessageType as PM,OcgResponseType as PR} from 'ocgcore-wasm'
import {choices as pickChoices,choicesCut,optionAt as pickAt,cardSetPick} from './decisions.js'
import {pickKind,pickSpec,pickCheck} from './card-pick.js'
const pickOptions=(m,deck)=>pickChoices(m,deck).map((c,index)=>({index,label:c.label,set:c.response.indicies}))
const pickCard=(code,sequence,extra={})=>({code,controller:0,location:16,sequence,position:1,...extra})
test('Zaznaczanie kart: wybór 2 z 3 (zwrot do talii) daje ten sam indeks i tę samą odpowiedź co dotychczasowa opcja',()=>{
 const [a,b,c]=[...new Set(toon.main)]
 const m={type:PM.SELECT_CARD,player:0,min:2,max:2,selects:[pickCard(a,0),pickCard(b,1),pickCard(c,2)]}
 const all=pickChoices(m,toon),options=pickOptions(m,toon),spec=pickSpec('SELECT_CARD',m,0,()=>false,null,choicesCut(m,all))
 assert.equal(spec.cut,false)
 assert.deepEqual(spec.cards.map(x=>[x.code,x.mine,x.sides[0].place]),[[a,true,'Cmentarz'],[b,true,'Cmentarz'],[c,true,'Cmentarz']])
 // Kolejność kliknięć nie ma znaczenia: zaznacz trzecią i pierwszą, odznacz drugą.
 const r=pickCheck(spec,options,[2,0])
 assert.equal(r.ok,true)
 assert.equal(r.text,'Wybrano 2 z 2')
 const old=all.findIndex(x=>JSON.stringify(x.response)===JSON.stringify({type:PR.SELECT_CARD,indicies:[0,2]}))
 assert.equal(r.option.index,old)
 assert.deepEqual(all[r.option.index].response,{type:PR.SELECT_CARD,indicies:[0,2]})
 assert.deepEqual(pickAt(m,all,r.option.index),all[old])
 // Poniżej minimum i ponad maksimum „Zatwierdź” jest zablokowane, z powodem.
 for(const [set,why] of [[[],/^Kliknij karty/],[[1],/^Zaznacz jeszcze 1 kartę\./],[[0,1,2],/^Za dużo kart: najwyżej 2\. Odznacz 1 kartę\./]]){
   const x=pickCheck(spec,options,set)
   assert.deepEqual([x.ok,x.option],[false,null])
   assert.match(x.why,why)
 }
 // Pojedyncza karta zostaje jednym kliknięciem; SELECT_UNSELECT_CARD zostaje wyborem po jednej.
 assert.equal(pickKind('SELECT_CARD',{...m,min:1,max:1}),null)
 assert.equal(pickKind('SELECT_UNSELECT_CARD',m),null)
 assert.equal(pickKind('SELECT_CARD',{...m,min:1,max:3}),'card')
})
test('Zaznaczanie kart: zestaw spoza uciętej listy (48 zestawów) to komunikat, a we „Własnym combo” zapis maską jak dotąd',()=>{
 const ids=[...new Set(toon.main)].slice(0,10)
 const m={type:PM.SELECT_CARD,player:0,min:1,max:3,selects:ids.map((id,i)=>pickCard(id,i))}
 const all=pickChoices(m,toon),options=pickOptions(m,toon),spec=pickSpec('SELECT_CARD',m,0,()=>false,null,choicesCut(m,all))
 assert.equal(all.length,48)
 assert.equal(spec.cut,true)
 assert.equal(pickCheck(spec,options,[0,1]).option.index,10)
 const far=pickCheck(spec,options,[7,8,9])
 assert.deepEqual([far.ok,far.option],[false,null])
 assert.match(far.why,/pierwsze 48 zestawów/)
 const free=pickCheck(spec,options,[9,7,8],()=>true)
 assert.deepEqual([free.ok,free.option,free.set],[true,null,[7,8,9]])
 assert.deepEqual(pickAt(m,all,cardSetPick(free.set)).response,{type:PR.SELECT_CARD,indicies:[7,8,9]})
})
test('Zaznaczanie kart: SELECT_SUM przy Ritual Summon pokazuje sumę i wymaganą wartość, a stare picks odtwarzają się bez zmian',()=>{
 const ABYSS=69035382,ZORC=97642679,RAVEN=34334692,JACK=90876561,MUSH=14181608
 const hand=[ABYSS,ZORC,RAVEN,JACK,MUSH],d={main:[...hand,...Array(35).fill(32274490)],extra:[]}
 const s=manualUntil(d,hand,s=>!s.prompt.idle)
 const spec=s.prompt.multi
 assert.deepEqual([spec.kind,spec.amount,spec.atLeast,spec.cut],['sum',8,false,false])
 // Etykiety, kolejność i indeksy opcji bez zmian; dochodzą tylko indeksy kart (set).
 assert.deepEqual(s.prompt.options.map(o=>[o.index,o.label]),[[0,'Wybierz · Ritual Raven (suma 8)'],[1,"Wybierz · Ritual Raven + Jack's Knight + Mushroom Man (suma 8)"]])
 const at=id=>spec.cards.find(c=>c.code===id).i
 const short=pickCheck(spec,s.prompt.options,[at(JACK),at(MUSH)])
 assert.equal(short.ok,false)
 assert.equal(short.text,'Wybrano 2 z '+spec.min+'–'+spec.max+' · suma 7 z wymaganych 8')
 assert.equal(short.why,'Suma musi wynosić dokładnie 8.')
 const full=pickCheck(spec,s.prompt.options,[at(MUSH),at(RAVEN),at(JACK)])
 assert.equal(full.ok,true)
 assert.equal(full.option.index,1)
 assert.match(full.text,/^Wybrano 3 z .* · suma \d+–?\d* z wymaganych 8$/)
 // Zatwierdzenie zapisuje ten sam indeks co kliknięcie gotowego zestawu, więc dalszy przebieg i zapis linii są takie same.
 const viaPick=manualState(d,hand,[...s.picks,full.option.index]),viaOld=manualState(d,hand,[...s.picks,1])
 assert.deepEqual(viaPick.picks,viaOld.picks)
 assert.deepEqual(viaPick.trail.map(t=>t.label),viaOld.trail.map(t=>t.label))
 assert.deepEqual(viaPick.frame,viaOld.frame)
})
test('Zaznaczanie kart: zakryta karta rywala ma w danych wyboru tylko stronę i strefę, bez kodu i wartości',()=>{
 const SECRET=97268402,OWN=40640057
 // Perspektywa Treningu z AI: gracz to strona 1, zakryty potwór AI (strona 0) w strefie M2.
 const m={type:PM.SELECT_SUM,player:1,select_max:0,amount:8,min:1,max:2,selects_must:[],selects:[
   {code:OWN,controller:1,location:2,sequence:0,position:10,amount:4},{code:SECRET,controller:0,location:4,sequence:1,position:8,amount:4}]}
 const spec=pickSpec('SELECT_SUM',m,1,x=>x.controller===0&&x.position&10,null,false)
 assert.ok(!JSON.stringify(spec).includes(String(SECRET)))
 assert.deepEqual(spec.cards[1],{i:1,code:0,at:[0,4,1],mine:false,sides:[{mine:false,location:4,sequence:1,place:'Pole · M2'}],twin:1})
 assert.deepEqual(spec.cards[0].value,[4])
 const r=pickCheck(spec,[{label:'Wybierz · …',set:[0,1]}],[0,1])
 assert.deepEqual([r.ok,r.text],[true,'Wybrano 2 z 1–2 · suma ? z wymaganych 8'])
})
// Akcje w podglądzie stosu (pile-act.js): przycisk przy karcie to ta sama opcja z listy decyzji (ten sam indeks w picks i ta sama odpowiedź).
import {pileCards,pileVerb,notePlace} from './pile-act.js'
const pilePlace=o=>o.cards.length===1?[0,o.cards[0][1],o.cards[0][2],o.cards[0][0]]:null
const pileType=id=>card(id).type
test('Podgląd stosu: Almiraj w Extra Decku ma akcję „Przywołaj (Link)” z tym samym indeksem i tą samą odpowiedzią co opcja z listy',()=>{
 const KITT=56196385,ALMIRAJ=60303245
 const start=manualState(toon,[KITT])
 const s=manualState(toon,[KITT],[start.prompt.options.find(o=>o.label==='Normal Summon · Tri-Brigade Kitt').index])
 const cards=pileCards(s.frame.x,s.prompt.options,pilePlace,0,64,pileType)
 // Każda karta Extra Decku jest w podglądzie; przycisk ma tylko ta z legalnym przywołaniem.
 assert.deepEqual(cards.map(x=>x.id),s.frame.x)
 const live=cards.filter(x=>x.acts.length)
 assert.deepEqual(live.map(x=>[x.id,x.seq,x.acts.map(a=>a.verb)]),[[ALMIRAJ,s.frame.x.indexOf(ALMIRAJ),['Przywołaj (Link)']]])
 const listed=s.prompt.options.find(o=>o.label==='Special Summon · Salamangreat Almiraj')
 assert.equal(live[0].acts[0].option,listed)
 // Wykonanie akcji = picks += indeks tej opcji: ten sam krok i to samo pole co wybór z listy; numeracja opcji bez zmian.
 const after=manualState(toon,[KITT],[...s.picks,live[0].acts[0].option.index])
 // Dalsze wybory wymuszone (materiał) dopisują się same, jak po kliknięciu na liście.
 assert.deepEqual(after.picks.slice(0,s.picks.length+1),[...s.picks,listed.index])
 assert.equal(after.trail[s.picks.length].label,'Special Summon · Salamangreat Almiraj')
 assert.ok(after.frame.m.some(x=>x?.[0]===ALMIRAJ))
 assert.deepEqual(s.prompt.options.map(o=>o.index),s.prompt.options.map((o,i)=>i))
 // Karta bez legalnej opcji (inny stos, ta sama decyzja): bez przycisku.
 assert.deepEqual(pileCards(s.frame.grave,s.prompt.options,pilePlace,0,16,pileType).filter(x=>x.acts.length),[])
})
test('Podgląd stosu: Kitt na cmentarzu po Foolish Burial ma „Aktywuj efekt” i „Nie aktywuj” jak lista, także w treningu linii',()=>{
 const KITT=56196385,FOOLISH=81439173
 let s=manualState(toon,[FOOLISH])
 s=manualState(toon,[FOOLISH],[s.prompt.options.find(o=>o.label==='Aktywuj · Foolish Burial').index])
 s=manualState(toon,[FOOLISH],[...s.picks,s.prompt.options.find(o=>o.label==='Wybierz · Tri-Brigade Kitt').index])
 assert.deepEqual(s.prompt.options.map(o=>o.label),['Tri-Brigade Kitt · Tak','Tri-Brigade Kitt · Nie'])
 const cards=pileCards(s.frame.grave,s.prompt.options,pilePlace,0,16,pileType)
 assert.deepEqual(cards.map(x=>[x.id,x.acts.map(a=>[a.verb,a.option.index])]),s.frame.grave.map(id=>[id,id===KITT?[['Aktywuj efekt',0],['Nie aktywuj',1]]:[]]))
 assert.ok(cards.find(x=>x.id===FOOLISH).acts.length===0)
 const yes=cards.find(x=>x.id===KITT).acts[0].option
 assert.equal(yes,s.prompt.options[0])
 const viaPile=manualState(toon,[FOOLISH],[...s.picks,yes.index]),viaList=manualState(toon,[FOOLISH],[...s.picks,0])
 assert.deepEqual([viaPile.picks,viaPile.trail.map(t=>t.label),viaPile.frame],[viaList.picks,viaList.trail.map(t=>t.label),viaList.frame])
 // Trening linii: zapis ma tylko kod i strefę karty (notatka), więc akcję dostaje karta o tym kodzie w tym stosie.
 const quiz=s.prompt.options.map(o=>({label:o.label,note:o.note}))
 assert.deepEqual(pileCards(s.frame.grave,quiz,o=>notePlace(o.note),0,16,pileType).map(x=>x.acts.map(a=>a.option.label)),s.frame.grave.map(id=>id===KITT?['Tri-Brigade Kitt · Tak','Tri-Brigade Kitt · Nie']:[]))
 assert.equal(notePlace({k:'s',ids:[KITT],z:16,sd:[1]}),null)
 assert.deepEqual(['Special Summon · X','Aktywuj · X','Dołącz do łańcucha · X','Wybierz · X · z cmentarza rywala'].map(l=>pileVerb(l)),['Przywołaj specjalnie','Aktywuj efekt','Aktywuj efekt','Wybierz'])
})

// Rzeczywiste linie kolejki: picks obejmują Draw Phase, ramki zaczynają się w Main Phase.
test('Import linii z ruchami przed Main Phase zachowuje picks i sprawdza etykiety',()=>{
 const examples={"branded":{"key":"62962630-36637374_0","origin":"solver","opening":[62962630,36637374],"picks":[0,0,0,0,0,1,1,0,0,0,0,1,0,0,0,0,0,0,1,3,1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,4,0,0,0,0,0,1,0,0],"moves":["Aktywuj · Branded Fusion","Wybierz · Rindbrumm the Striking Dragon","Wybierz · Tri-Brigade Springans Kitt","Wybierz · Fallen of the White Dragon","Tri-Brigade Springans Kitt · Tak","Wybierz · Fallen of the White Dragon","Fallen of the White Dragon · Tak","Wybierz · Dogmatika Ecclesia, the Virtuous","Dogmatika Ecclesia, the Virtuous · Tak","Wybierz · Dogmatika Fleurdelis, the Knighted","Dołącz do łańcucha · Dogmatika Fleurdelis, the Knighted","Nie"],"cards":[62962630,44362883,36637374,51409648,73819701,60303688,69680031,19304410],"field":{"monsters":[51409648,60303688,62962630,69680031,73819701],"spells":[]}},"ars-magna":{"key":"97462632-2729965_0","origin":"solver","opening":[97462632,2729965],"picks":[0,1,0,0,0,0,1,0,1,1,1,0,0,0,1,0,0,0,0,0,0,0,0,1,0,0,1,0,0,1,0,0,0,0,1,0,0,0,0,0,0,0,0,1,0,0,0,0,0,0,0,0,0,0,0,1,0,0,0,0,0,5,1,0,0,0,0,0,1,0,0,0,0],"moves":["Aktywuj · Mind Shuffle","Mind Shuffle · Tak","Wybierz · Skull Archfiend of Chaos","Wybierz · Skull Archfiend of Chaos","Skull Archfiend of Chaos · Tak","Wybierz · Light and Darkness Ritual","Wybierz · Magician of Dark Chaos - Black Chaos","Aktywuj · Light and Darkness Ritual","Wybierz · Griffoh","Aktywuj · Light and Darkness Ritual","Wybierz · Magician of Dark Chaos - Black Chaos","Wybierz · Griffoh + Skull Archfiend of Chaos (suma 14)","Magician of Dark Chaos - Black Chaos · Tak","Wybierz · Light and Darkness Ritual","Special Summon · Dark Magician of Destruction","Wybierz · Magician of Dark Chaos - Black Chaos","Dark Magician of Destruction · Tak","Wybierz · Kuriboh - Multiply!","Normal Summon · Kuriboh - Multiply!","Special Summon · S:P Little Knight","Wybierz · Kuriboh - Multiply!","Wybierz · Dark Magician of Destruction","S:P Little Knight · Tak","Wybierz · Mind Shuffle"],"cards":[24749710,2729965,97462632,44001993,24088928,33599853,59400890,14965712,29301450],"field":{"monsters":[29301450],"spells":[]}}}
 const index=JSON.parse(readFileSync('presets/index.json','utf8'))
 for(const [id,line] of Object.entries(examples)){
  const entry=index.decks.find(d=>d.id===id),deck=parse(readFileSync(entry.ydk,'utf8'))
  const file={app:'TCG Explorer',kind:'lines',version:2,deck:{main:deck.main,extra:deck.extra},lines:[line]}
  const result=manualImportList(deck,file).results[0]
  assert.ok(result.ok,id+': '+result.reason)
  assert.equal(result.how,'exact')
  assert.deepEqual(result.line.picks,line.picks)
  const bad={...file,lines:[{...line,moves:['Nieprawidłowy ruch',...line.moves.slice(1)]}]}
  assert.equal(manualImportList(deck,bad).results[0].ok,false)
 }
})
