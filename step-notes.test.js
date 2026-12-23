import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {card} from './cards.js'
import {annotate} from './studio-engine.js'
import {explainStep,stepSay,stepEffect,stepTexts,stepMarkdown,stepTracker,stepPublic} from './step-notes.js'
import {OcgMessageType as M} from 'ocgcore-wasm'
import {insightGuide} from './insight-data.js'
import {guideText} from './studio-lab-data.js'
import {prepare,windows,testWindow} from './interruptions.js'
import {reconstruct} from './studio-probe.js'
import {fieldKeys} from './studio-analysis.js'

const seed=JSON.parse(readFileSync('studio-seed.json','utf8'))
const stored=id=>seed.cards[id]
const fraktall=87209160,kitt=56196385,tenki=57103969,rugal=52331012,world=7293697
// Linia „Tri-Brigade Fraktall + Fire Formation - Tenki” kończąca się na Rugal: oba kroki ze zgłoszenia.
const line=seed.lines.find(l=>l.opening.join()===fraktall+','+tenki&&l.frames.at(-1).monsters.includes(rugal))
const texts=(l,i,lookup=stored)=>stepTexts(l.frames[i].moves,l.frames[i].notes,lookup)

test('Opis decyzji: etap 0 → 1 linii Fraktall + Tenki mówi, który efekt, skąd i po co',()=>{
 assert.deepEqual(line.frames[0].moves,['Aktywuj · Tri-Brigade Fraktall','Wybierz · Tri-Brigade Kitt','Tri-Brigade Kitt · Tak','Wybierz · Tri-Brigade Fraktall'])
 assert.deepEqual(texts(line,0),[
  'Aktywuj z ręki · Tri-Brigade Fraktall: send this card from your hand or field to the GY; send 1 Level 3 or lower Beast, Beast-Warrior, or Winged Beast monster from…',
  'Wyślij z talii na cmentarz · Tri-Brigade Kitt',
  'Tri-Brigade Kitt: aktywować efekt z cmentarza (If this card is sent to the GY: send 1 "Tri-Brigade" card from your Deck to the GY, except "Tri-Brigade Kitt")? · Tak',
  'Wyślij z talii na cmentarz · Tri-Brigade Fraktall'])
 const [act,send,ask,again]=line.frames[0].moves.map((m,i)=>explainStep(m,line.frames[0].notes[i],stored))
 assert.equal(act.card,fraktall)
 assert.match(act.detail.join(' '),/pełny tekst efektu: You can send this card from your hand or field to the GY; send 1 Level 3 or lower .* from your Deck to the GY\./)
 assert.match(act.detail.join(' '),/Opis efektu w silniku: „Send 1 level 3 or lower monster to the GY”/)
 assert.equal(send.why,'efekt Tri-Brigade Fraktall')
 assert.match(send.detail.join(' '),/Ruch kart: z talii na cmentarz efektem/)
 assert.equal(ask.card,kitt)
 assert.equal(again.why,'efekt Tri-Brigade Kitt')
 // nazwa karty w wierszu prowadzi do bloku PSCT użytego efektu
 assert.deepEqual(act.parts.find(p=>p.id),{t:'Tri-Brigade Fraktall',id:fraktall,b:act.block})
 assert.notEqual(act.block,null)
})
test('Opis decyzji: etap 3 → 4 wyjaśnia liczbę, koszt i przywołanie z Extra Decku',()=>{
 assert.deepEqual(line.frames[3].moves,['Aktywuj · Tri-Brigade Fraktall','Liczba · 3','Wybierz · Tri-Brigade Fraktall + Tri-Brigade Kitt + Tri-Brigade Fraktall','Wybierz · Tri-Brigade Rugal the Silver Sheller'])
 assert.deepEqual(texts(line,3),[
  'Aktywuj z pola · Tri-Brigade Fraktall: banish any number of Beast, Beast-Warrior, and/or Winged Beast monsters in your GY; Special Summon 1 Beast, Beast-Warrior, or…',
  'Liczba kart do wygnania = Link Rating przywoływanego potwora: 3',
  'Wygnaj z cmentarza jako koszt · Tri-Brigade Fraktall + Tri-Brigade Kitt + Tri-Brigade Fraktall',
  'Special Summon z Extra Decku · Tri-Brigade Rugal the Silver Sheller'])
 const first=explainStep(line.frames[0].moves[0],line.frames[0].notes[0],stored)
 const second=explainStep(line.frames[3].moves[0],line.frames[3].notes[0],stored)
 assert.notEqual(first.block,second.block,'dwa różne efekty tej samej karty')
 assert.equal(explainStep(line.frames[3].moves[1],line.frames[3].notes[1],stored).why,'aktywacja efektu Tri-Brigade Fraktall')
 // Tenki: aktywacja karty z ręki i pytanie o opcjonalną część efektu z tekstem z bazy kart
 assert.deepEqual(texts(line,1),[
  'Aktywuj z ręki · Fire Formation - Tenki: When this card is activated: add 1 Level 4 or lower Beast-Warrior monster from your Deck to your hand',
  'Fire Formation - Tenki: „Add 1 Level 4 or lower Beast-Warrior monster from your Deck to your hand?” · Tak',
  'Dodaj z talii do ręki · Tri-Brigade Fraktall'])
 assert.deepEqual(texts(line,2),['Normal Summon z ręki · Tri-Brigade Fraktall'])
})
test('Opis decyzji: notatki w zapisie są tym, co daje ponowne odtworzenie w silniku',()=>{
 const fresh=annotate(seed.deck,line)
 assert.deepEqual(fresh.notes,line.frames.map(f=>f.notes))
 assert.deepEqual(fresh.alts,line.frames.map(f=>f.quizzes.map(q=>q.notes)))
 // baza kart silnika i karty zapisane w talii dają ten sam tekst
 for(const i of line.frames.keys())assert.deepEqual(texts(line,i,card),texts(line,i))
 // zapis bez pasującej decyzji nie dostaje zgadywanych notatek
 assert.throws(()=>annotate(seed.deck,{...line,picks:[999]}),/decyzji/)
 assert.throws(()=>annotate(seed.deck,{...line,frames:line.frames.map(f=>({...f,moves:f.moves.map(()=>'x')}))}),/różni się/)
})
test('Opis decyzji: starszy zapis bez notatek zostaje przy etykiecie',()=>{
 const x=explainStep('Aktywuj · Tri-Brigade Fraktall',undefined,stored)
 assert.equal(x.text,'Aktywuj · Tri-Brigade Fraktall')
 assert.ok(x.limited)
 assert.deepEqual(x.detail,[])
 assert.equal(explainStep('Liczba · 3',null,stored).text,'Liczba · 3')
 assert.deepEqual(stepTexts(['a','b'],undefined,stored),['a','b'])
 assert.deepEqual(stepMarkdown([{moves:['Aktywuj · X','Wybierz · Y','Wybierz · Z']},{moves:[]}],stored),['1. Aktywuj · X','   - Wybierz · Y','   - Wybierz · Z','2. —'])
})
test('Opis decyzji: niepewne dopasowanie pokazuje tylko dane z silnika',()=>{
 const twin={name:'Bliźniak',type:0x21,text:'You can discard 1 card; draw 1 card. You can discard 1 card; draw 2 cards.',strings:['Draw','Draw']}
 const look=id=>id===1?twin:id===2?{...twin,strings:undefined}:null
 const unsure=explainStep('Aktywuj · Bliźniak',{k:'a',c:1,l:4,d:3},look)
 assert.equal(unsure.block,null)
 assert.equal(unsure.text,'Aktywuj z pola · Bliźniak')
 assert.match(unsure.detail.join(' '),/Nie dopasowano pewnie/)
 // remis słów rozstrzyga kolejność efektów w tekście
 assert.equal(stepEffect(twin,{k:'a',l:4,d:1}).block.id,stepEffect(twin,{k:'a',l:4,d:0}).block.id+1)
 // efekt z innej strefy niż ta, z której silnik go aktywuje: sam opis z silnika
 const away=explainStep('Aktywuj · Bliźniak',{k:'a',c:1,l:16,d:0},look)
 assert.equal(away.block,null)
 assert.equal(away.text,'Aktywuj z cmentarza · Bliźniak • efekt „Draw”')
 // karta spoza zapisanych danych talii
 assert.equal(explainStep('Aktywuj · ?',{k:'a',c:9,l:2,d:0},look).text,'Aktywuj z ręki · #9')
 assert.equal(stepEffect(look(2),{k:'a',l:4,d:0}).string,null)
})
test('Opis decyzji: własne pytanie karty, efekt zastępujący, łańcuch i wszystkie linie Toon',()=>{
 const seen=new Set()
 let steps=0,links=0
 for(const l of seed.lines)for(const f of l.frames){
   assert.equal(f.notes.length,f.moves.length)
   for(const q of f.quizzes)assert.equal(q.notes.length,q.options.length-1)
   f.moves.forEach((m,i)=>{
     const note=f.notes[i],x=explainStep(m,note,stored)
     steps++
     assert.ok(x.text&&!x.limited,m)
     assert.ok(!/undefined|NaN|#\d/.test(x.text),x.text)
     if(note.w&&note.cl>1)links++
     if('aj'.includes(note.k)||note.k==='y'&&note.c){
       const ef=stepEffect(stored(note.c),note)
       // w tej talii każdy aktywowany efekt ma pewny blok tekstu albo jest samą aktywacją karty
       assert.ok(ef.block||ef.plain,x.text)
       seen.add(x.text.replace(/ · (Tak|Nie)$/,''))
     }
   })
 }
 assert.ok(steps>15000&&links>50)
 const has=s=>assert.ok([...seen].some(t=>t.includes(s)),s)
 has('Perfect Toon World: „Banish 1 Toon monster you control until immediately after that card/effect resolves?”')
 has('Toon Bookmark: użyć efektu zamiast zniszczenia z cmentarza (If a "Toon World(s)" you control would be destroyed')
 has('Aktywuj z ręki · Perfect Toon World • aktywacja karty')
 has('Aktywuj z pola · Perfect Toon World: Once per turn: add 1 "Toon" card')
 has('Aktywuj z ręki · Foolish Burial: Send 1 monster from your Deck to the GY')
 assert.ok([...seen].some(t=>/^Dołącz do łańcucha z cmentarza \(CL[2-9]\) · /.test(t)),'numer ogniwa przy kilku triggerach')
 assert.equal(explainStep('x',{k:'y',c:world,l:8,g:221,a:0},stored).text,'Perfect Toon World: aktywować efekt z pola? · Nie')
})
test('Opis decyzji: eksporty Markdown i odzyskana droga po handtrapie używają tych samych opisów',()=>{
 const guide=guideText({...seed,lines:[line]})
 assert.ok(guide.includes('1. Aktywuj z ręki · Tri-Brigade Fraktall: send this card from your hand or field to the GY;'))
 assert.ok(guide.includes('   - Wyślij z talii na cmentarz · Tri-Brigade Kitt'))
 assert.ok(guide.includes('   - Liczba kart do wygnania = Link Rating przywoływanego potwora: 3'))
 assert.equal(typeof insightGuide,'function')
 // Ash Blossom na pierwszy efekt Fraktalla: decyzje po przerwaniu dostają notatki z tej samej partii
 const raw=reconstruct(seed.deck,line)
 const ctx=prepare(seed.deck,{opening:line.opening,line:raw,profile:{field:fieldKeys(raw.board)}})
 const {spots,path}=windows(ctx,14558127)
 assert.ok(spots.length)
 const tests=spots.flatMap(spot=>testWindow(ctx,14558127,path,spot,2))
 const moved=tests.filter(t=>t.moves.length)
 assert.ok(moved.length)
 for(const t of moved){
   assert.equal(t.notes.length,t.moves.length)
   for(const s of stepTexts(t.moves,t.notes,card))assert.ok(s&&!/undefined/.test(s))
 }
 assert.ok(moved.some(t=>stepTexts(t.moves,t.notes,card).some(s=>/^(Aktywuj|Normal Summon) z (ręki|pola) · /.test(s))))
})
test('Opis decyzji: karty rywala i przejęte karty mają dopisek strony, własne karty i stare notatki bez zmian',()=>{
 const look=id=>({[kitt]:{name:'Tri-Brigade Kitt'},[fraktall]:{name:'Tri-Brigade Fraktall'},[world]:{name:'Perfect Toon World'}})[id]
 // Cel Evil Box (podpowiedź 507: do talii) bez ruchu kart: karta rywala wraca do talii właściciela.
 assert.equal(explainStep('x',{k:'s',ids:[kitt],sd:[1],z:16,h:507},look).text,'Zwróć z cmentarza rywala do talii rywala · Tri-Brigade Kitt')
 assert.equal(explainStep('x',{k:'s',ids:[kitt],z:16,h:507},look).text,'Zwróć z cmentarza do talii · Tri-Brigade Kitt')
 // Ruch kart (mv[4]: 1 skąd u rywala, 2 dokąd u rywala) ma pierwszeństwo przed podpowiedzią.
 assert.equal(explainStep('x',{k:'s',ids:[kitt],sd:[1],z:16,mv:[[kitt,16,1,0,3]]},look).text,'Zwróć z cmentarza rywala do talii rywala · Tri-Brigade Kitt')
 // Zestaw z obu cmentarzy: dopisek przy karcie rywala.
 assert.equal(explainStep('x',{k:'s',ids:[kitt,fraktall],sd:[0,1],z:16,h:503},look).text,'Wygnaj z cmentarza · Tri-Brigade Kitt + Tri-Brigade Fraktall (rywala)')
 // Kontroler inny niż właściciel: przejęta karta rywala (2) i własna karta u rywala (3); cel na polu bez strefy docelowej.
 assert.equal(explainStep('x',{k:'s',ids:[world],sd:[2],z:8,h:502},look).text,'Zniszcz z pola · Perfect Toon World (karta rywala)')
 assert.equal(explainStep('x',{k:'s',ids:[world],sd:[3],z:8,h:505},look).text,'Zwróć z pola rywala do ręki · Perfect Toon World (własna karta)')
})
test('Opis decyzji: ruch AI w Treningu czytany z perspektywy gracza nazywa karty gracza „Twoimi”, karty AI bez dopisku',()=>{
 const look=id=>({[kitt]:{name:'Tri-Brigade Kitt'},[fraktall]:{name:'Tri-Brigade Fraktall'},[world]:{name:'Perfect Toon World'}})[id]
 const you=note=>explainStep('x',note,look,130,true).text
 // Notatka z trackera AI: sd 1 = karta, którą kontroluje gracz (rywal AI).
 assert.equal(you({k:'s',ids:[kitt],sd:[1],z:16,h:507}),'Zwróć z Twojego cmentarza do Twojej talii · Tri-Brigade Kitt')
 assert.equal(you({k:'s',ids:[kitt],sd:[1],z:16,mv:[[kitt,16,1,0,3]]}),'Zwróć z Twojego cmentarza do Twojej talii · Tri-Brigade Kitt')
 assert.equal(you({k:'s',ids:[kitt],z:16,h:507}),'Zwróć z cmentarza do talii · Tri-Brigade Kitt')
 assert.equal(you({k:'s',ids:[kitt,fraktall],sd:[0,1],z:16,h:503}),'Wygnaj z cmentarza · Tri-Brigade Kitt + Tri-Brigade Fraktall (Twoja)')
 // Karta gracza pod kontrolą AI (2) i karta AI pod kontrolą gracza (3).
 assert.equal(you({k:'s',ids:[world],sd:[2],z:8,h:502}),'Zniszcz z pola · Perfect Toon World (Twoja karta)')
 assert.equal(you({k:'s',ids:[world],sd:[3],z:8,h:505}),'Zwróć z Twojego pola do ręki · Perfect Toon World (przejęta karta rywala)')
 // Efekt w tle zagrany przez gracza.
 assert.match(explainStep('x',{k:'s',ids:[kitt],z:16,e:[world,8,0,1,1,1]},look,130,true).why,/· Twoja karta$/)
 // Bez flagi (wpis gracza, „Własne combo”) tekst jak dotąd.
 assert.equal(explainStep('x',{k:'s',ids:[kitt],sd:[1],z:16,h:507},look).text,'Zwróć z cmentarza rywala do talii rywala · Tri-Brigade Kitt')
})
// Opis opcji efektu w oknie wyboru: notatka z preview() jak w Treningu i „Własnym combo”.
const strN=(code,n)=>(BigInt(code)<<20n)|BigInt(n)
const optionView=(code,options,lookup=card)=>{
 const t=stepTracker()
 t.feed([{type:M.CHAINING,code,triggering_location:8,triggering_controller:0,chain_size:1,description:0n}])
 const m={type:M.SELECT_OPTION,player:0,options}
 return options.map((_,index)=>explainStep('Opcja '+(index+1),t.preview(m,{label:'Opcja '+(index+1),response:{index}}),lookup,150))
}
test('Opis opcji: dwie opcje efektu z bazy kart dają dwa różne opisy i pasujące punkty tekstu karty',()=>{
 const storm=14532163,[a,b]=optionView(storm,[strN(storm,0),strN(storm,1)])
 assert.equal(a.short,'Opcja 1 · Zniszcz wszystkie potwory rywala w pozycji ataku')
 assert.equal(b.short,'Opcja 2 · Zniszcz wszystkie Spell/Trap rywala')
 assert.equal(a.about,'Destroy all Attack Position monsters your opponent controls.')
 assert.equal(b.about,'Destroy all Spells and Traps your opponent controls.')
 assert.match(a.text,/^Lightning Storm • opcja 1: „Destroy all your opponent's Attack Position monsters”$/)
 assert.equal(a.card,storm)
 // Krótki opis bez punktu w tekście karty: bez dopisywania fragmentu PSCT, ale z tekstem systemowym (aux.ToHandOrElse: 573).
 const medius=97556336,[hand,summon]=optionView(medius,[573n,strN(medius,3)])
 assert.deepEqual([hand.short,hand.about,summon.short,summon.about],['Opcja 1 · Dodaj do ręki','','Opcja 2 · Przywołaj specjalnie','Tekst karty: „Special Summon it”'])
 assert.equal(hand.text,'Medius the Pure • opcja 1: dodaj do ręki')
 // Nieznany numer systemowy: bez zgadywania.
 assert.deepEqual([optionView(medius,[9999n])[0].short,optionView(medius,[9999n])[0].detail.at(-1)],['Opcja 1','Silnik nie podał opisu tej opcji (tekst systemowy nr 9999).'])
})
test('Opis opcji: SELECT_EFFECTYN pokazuje, który efekt i co robi',()=>{
 const t=stepTracker(),m={type:M.SELECT_EFFECTYN,player:0,code:kitt,location:16,controller:0,description:221n}
 const [yes,no]=[true,false].map(v=>explainStep('Tri-Brigade Kitt · '+(v?'Tak':'Nie'),t.preview(m,{label:'Tri-Brigade Kitt · '+(v?'Tak':'Nie'),response:{yes:v}}),card,150))
 assert.equal(yes.short,'Tri-Brigade Kitt: aktywować efekt z cmentarza?')
 assert.match(yes.about,/^If this card is sent to the GY: You can send 1 "Tri-Brigade" card from your Deck to the GY/)
 assert.equal(no.about,yes.about)
 assert.match(yes.text,/· Tak$/)
})
test('Opis opcji: opcja i pytanie od zakrytej karty rywala nie zdradzają jej kodu, nazwy ani tekstu',()=>{
 const storm=14532163,name=card(storm).name,hidden=id=>id!==storm
 const t=stepTracker()
 t.feed([{type:M.CHAINING,code:storm,triggering_location:8,triggering_controller:1,chain_size:1,description:0n}])
 const m={type:M.SELECT_OPTION,player:0,options:[strN(storm,0),574n]}
 const views=[0,1].map(index=>{
  const note=stepPublic(t.preview(m,{label:'Opcja '+(index+1),response:{index}}),hidden)
  return [note,explainStep('Opcja '+(index+1),note,card,150)]
 })
 assert.deepEqual(views.map(([n,x])=>[n,x.short,x.about]),[[{k:'o',i:0},'Opcja 1',''],[{k:'o',i:1,g:574},'Opcja 2 · Wyślij na cmentarz','']])
 const yn=stepPublic(t.preview({type:M.SELECT_EFFECTYN,player:0,code:storm,location:8,controller:1,description:strN(storm,0)},{label:'x',response:{yes:true}}),hidden)
 assert.deepEqual(yn,{k:'y',a:1})
 const seen=JSON.stringify([views,yn,explainStep('Tak',yn,card)])
 for(const leak of [String(storm),name,card(storm).strings[0],'Attack Position'])assert.ok(!seen.includes(leak),'wyciek: '+leak)
 // Karta jawna (np. aktywowana w łańcuchu): notatka bez zmian.
 const open=t.preview(m,{label:'Opcja 1',response:{index:0}})
 assert.equal(stepPublic(open,()=>true),open)
})
test('Opis efektu: karta z cmentarza dostaje swój efekt, a z ręki nie dostaje efektu z cmentarza; numer efektu rozstrzyga pytanie',()=>{
 const LITMUS=8955148,KAMRA=68625623
 assert.match(stepEffect(card(LITMUS),{k:'a',c:LITMUS,l:16}).block.text,/GY/)
 assert.equal(stepEffect(card(LITMUS),{k:'a',c:LITMUS,l:2}).block,null)
 // Zniszczona na polu pyta z cmentarza: dopiero numer efektu z kopii pojedynku wskazuje właściwe zdanie.
 assert.equal(stepEffect(card(KAMRA),{k:'y',c:KAMRA,l:16,g:221}).block,null)
 // Efekt FLIP i efekt bez pewnego dopasowania nie dostają tekstu innego efektu karty.
 assert.match(stepEffect(card(3717252),{k:'y',c:3717252,l:4,g:221,v:0}).block.text,/^FLIP:/)
 assert.doesNotMatch(stepEffect(card(56920308),{k:'y',c:56920308,l:16,v:0}).block?.text||'',/^Target 1/)
 assert.match(stepEffect(card(KAMRA),{k:'y',c:KAMRA,l:16,g:221,v:1}).block.text,/^If this card on the field is destroyed/)
})

test('Napisy opcji: stałe angielskie zwroty mają polski odpowiednik, reszta zostaje w oryginale',()=>{
 assert.equal(stepSay('Special Summon it?'),'przywołaj specjalnie')
 assert.equal(stepSay('Draw 1 card?'),'dobierz kartę')
 assert.equal(stepSay('Add 1 "Cyber" Spell/Trap from your GY to your hand?'),'dodaj z cmentarza do ręki Spell/Trap „Cyber”')
 assert.equal(stepSay('Increase its Level by 1'),'zwiększ poziom o 1')
 assert.equal(stepSay('Do something unusual'),'')
})
test('Seria wyborów w jednym efekcie: ruch kart trafia do właściwej notatki, a karta położona zakryta jest oznaczona',()=>{
 const t=stepTracker(),at=(code,location,sequence)=>({code,controller:0,location,sequence})
 t.feed([{type:M.CHAINING,code:world,triggering_location:8,triggering_controller:0,chain_size:1,description:0n},{type:M.CHAINED,chain_size:1},{type:M.CHAIN_SOLVING,chain_size:1}])
 const pick=(card,h)=>t.decide({type:M.SELECT_CARD,player:0,selects:[card]},{label:'Wybierz',response:{indicies:[0]}})
 const fusion=pick(at(kitt,64,0)),material=pick(at(rugal,2,1))
 const move=(card,from,to)=>({type:M.MOVE,card,reason:0x40,from:{controller:0,...from},to:{controller:0,sequence:0,position:1,...to}})
 t.feed([move(rugal,{location:2,sequence:1},{location:16}),move(kitt,{location:64,sequence:0},{location:4,position:8})])
 assert.deepEqual(material.mv.map(x=>x.slice(0,3)),[[rugal,2,16]])
 assert.deepEqual(fusion.mv.map(x=>x.slice(0,3)),[[kitt,64,4]])
 assert.equal(fusion.mv[0][3]&8,8);assert.equal(material.mv[0][3]&8,0)
})
