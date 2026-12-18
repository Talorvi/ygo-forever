import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {parse,card} from './cards.js'
import {manualState} from './manual.js'
import {arenaKey,arenaPick,arenaDetails} from './studio-arena.js'
import {motionSolo,motionLine,motionStepKind,motionAttacks,motionPlan,boardLinks,motionPublic,motionTiming,motionLinks,boardPose,boardColumn,boardShare,boardShareSeq,boardShared,boardStat,boardStats,boardStatBase,boardStatParts} from './board-motion.js'

const toon=parse(readFileSync('toon.ydk','utf8')),RABBIT=45536531
test('Arena odróżnia poziom, rangę i Link. Czary i pułapki nie mają statystyk potwora',()=>{
 const monster={type:1,level:8,attack:3000,defense:0}
 const level=arenaDetails(monster)
 assert.equal(level.scale,'Poziom 8')
 assert.equal(level.stars,8)
 assert.equal(level.def,'0')
 const xyz=arenaDetails({...monster,type:0x800001})
 assert.equal(xyz.scale,'Ranga 8')
 assert.ok(xyz.rank)
 const link=arenaDetails({...monster,type:0x4000001,level:3})
 assert.equal(link.scale,'LINK–3')
 assert.equal(link.def,null)
 assert.equal(link.stars,0)
 assert.equal(arenaDetails({type:0x80002}).sub,'polowy')
 assert.equal(arenaDetails({type:0x100004}).atk,undefined)
})
test('Arena wybiera jeden pokaz, respektuje wybór użytkownika i pomija zakryte karty',()=>{
 const small={type:1,level:2},big={type:0x800001,level:5}
 const lookup=id=>({1:small,2:big,3:{type:0x80002}})[id]
 const m={k:'summon',at:{p:1,loc:4,seq:0},c:1},boss={...m,c:2}
 const spell={k:'chain',at:{p:0,loc:8,seq:5},c:3}
 const pick=(steps,mode='key',cards={},previous=null)=>arenaPick([{steps}],{sides:[{s:{5:previous}}]},lookup,mode,cards)?.step
 assert.ok(arenaKey(big))
 assert.equal(pick([m]),undefined)
 assert.equal(pick([m],'all'),m)
 assert.equal(pick([boss],'off'),undefined)
 assert.equal(pick([boss],'key',{2:false}),undefined)
 assert.equal(pick([boss,m],'key',{1:true}),m)
 assert.equal(pick([spell,boss]),boss)
 assert.equal(pick([{...m,c:0}],'all'),undefined)
 assert.equal(pick([{k:'move',to:boss.at,pos:8,c:2},boss]),undefined)
 assert.equal(pick([spell],'key',{},[3,8]),spell)
 assert.equal(pick([spell],'key',{},[3,1]),undefined)
 assert.equal(pick([{...spell,k:'solve'}],'all'),undefined)
 assert.equal(pick([{...spell,at:{p:0,loc:16}}],'all'),undefined)
})
const kinds=plan=>plan.beats.flatMap(b=>b.steps.map(s=>s.k+(s.how?':'+s.how:'')))
test('Animacje: zdarzenia silnika z „Własnego combo” prowadzą od stanu przed do stanu po w każdym kroku linii',()=>{
 let s=manualState(toon,[RABBIT],[])
 assert.deepEqual(s.events,[])
 const seen=new Set()
 for(let i=0;i<12&&s.prompt.options.length;i++){
   const next=manualState(toon,[RABBIT],[...s.picks,s.prompt.options[0].index])
   // Ten sam stan z pełnego zapisu daje te same zdarzenia.
   assert.deepEqual(manualState(toon,[RABBIT],next.picks).events,next.events)
   const plan=motionPlan(motionSolo(s.frame),motionSolo(next.frame),{events:next.events,lookup:card})
   // source 'events': plan przeszedł kontrolę zgodności pola i ręki ze stanem po.
   assert.equal(plan.source,'events','krok '+i)
   for(const k of kinds(plan))seen.add(k)
   for(const g of motionTiming(plan.beats,1))assert.ok(g.ms>=170)
   s=next
 }
 for(const k of ['move:normal','summon:normal','move:search','move:banish','move:tribute','move:special','summon:special','chain'])assert.ok(seen.has(k),k)
})
test('Animacje: zdarzenia niezgodne ze stanem po ustępują różnicy stanów, a plan nadal opisuje ruch',()=>{
 const start=manualState(toon,[RABBIT],[])
 const next=manualState(toon,[RABBIT],[start.prompt.options.find(o=>o.label.startsWith('Normal Summon')).index])
 const before=motionSolo(start.frame),after=motionSolo(next.frame)
 const broken=next.events.filter(e=>e.t!=='move')
 const plan=motionPlan(before,after,{events:broken,notes:next.trail.map(t=>t.note),lookup:card})
 assert.equal(plan.source,'notes')
 assert.ok(kinds(plan).includes('move:normal'))
 const bare=motionPlan(before,after,{lookup:card})
 assert.equal(bare.source,'diff')
 assert.ok(bare.beats.some(b=>b.steps.some(x=>x.k==='move'&&x.c===RABBIT&&x.from.loc===2&&x.to.loc===4)))
})
test('Animacje: widz nie dostaje nazw ukrytych kart drugiej strony ani ich miejsc w ręce',()=>{
 const events=[
  {t:'move',c:111,f:[0,1,0,0],to:[0,2,3,0],r:0},
  {t:'move',c:222,f:[0,2,3,0],to:[0,8,1,10],r:0},
  {t:'set',c:222,at:[0,8,1,10]},
  {t:'move',c:333,f:[0,2,1,0],to:[0,4,2,1],r:0},
  {t:'summon',k:'n',c:333,at:[0,4,2,1]},
  {t:'draw',p:0,cards:[444]},
  {t:'move',c:555,f:[1,1,0,0],to:[1,2,0,0],r:0},
  {t:'draw',p:1,cards:[666]}
 ]
 const seen=motionPublic(events,1)
 assert.equal(seen[0].c,0)
 assert.deepEqual(seen[0].to,[0,2,-1,0])
 assert.equal(seen[1].c,0)
 assert.equal(seen[2].c,0)
 // Odkryty potwór na polu jest jawny, ale miejsce, z którego wyszedł z ręki, już nie.
 assert.equal(seen[3].c,333)
 assert.deepEqual(seen[3].f,[0,2,-1,0])
 assert.equal(seen[4].c,333)
 assert.deepEqual(seen[5].cards,[0])
 assert.equal(seen[6].c,555)
 assert.deepEqual(seen[7].cards,[666])
 assert.ok(!JSON.stringify(seen).match(/111|222|444/))
})
test('Animacje: Link Summon po osobnym wyborze strefy i odkrycie zakrytej karty S/T mają własne podpisy',()=>{
 const ALMIRAJ=60303245,side=(m,s,extra)=>({m,s,hand:[],grave:[],banished:[],extra,deck:30})
 const empty=[null,null,null,null,null,null,null]
 const before={sides:[side(empty,[[RABBIT,10],null,null,null,null,null],[ALMIRAJ])]}
 const m=empty.slice();m[5]=[ALMIRAJ,1]
 const after={sides:[side(m,[[RABBIT,1],null,null,null,null,null],[])]}
 // Materiał odszedł w poprzedniej porcji zdarzeń, tu jest już tylko wejście potwora z Extra Decku.
 const plan=motionPlan(before,after,{lookup:card,events:[
  {t:'move',c:ALMIRAJ,f:[0,64,0,10],to:[0,4,5,1],r:0},{t:'summon',k:'p',c:ALMIRAJ,at:[0,4,5,1]},
  {t:'pos',c:RABBIT,at:[0,8,0,1],prev:10}]})
 assert.equal(plan.source,'events')
 assert.deepEqual(plan.beats.map(b=>b.label),['Link Summon','Odkryj kartę'])
 assert.ok(kinds(plan).includes('summon:link'))
})
test('Animacje: limit czasu skraca i łączy takty, strzałki Link wskazują strefy tej samej strony',()=>{
 const beats=Array.from({length:60},()=>({steps:[{k:'move'}]}))
 const groups=motionTiming(beats,1,2000)
 assert.ok(groups.length<60)
 assert.equal(groups.reduce((n,g)=>n+g.beats.length,0),60)
 assert.ok(groups.reduce((n,g)=>n+g.ms,0)<=2000+groups.length)
 assert.deepEqual(motionLinks(0,5,1|4),[{d:'BL',at:'BL',to:{p:0,loc:4,seq:0}},{d:'BR',at:'BR',to:{p:0,loc:4,seq:2}}])
 assert.deepEqual(motionLinks(0,0,8),[{d:'L',at:'L',to:null}])
})
test('Plansza: bity pozycji silnika dają widok karty, poziomo leży tylko potwór w obronie',()=>{
 // Strefa potworów (4): ATK pionowo, DEF poziomo, zakryty potwór poziomo jako rewers.
 assert.deepEqual(boardPose(1,4),{down:false,def:false,cls:'',word:''})
 assert.deepEqual(boardPose(4,4),{down:false,def:true,cls:' def',word:' · w obronie'})
 assert.deepEqual(boardPose(8,4),{down:true,def:true,cls:' hiddenCard def',word:' · zakryta · w obronie'})
 assert.deepEqual(boardPose(2,4),{down:true,def:false,cls:' hiddenCard',word:' · zakryta'})
 // Zakryta karta S/T (silnik podaje 8 albo 10) i karta w ręce zostają pionowo.
 for(const pos of [8,10])assert.deepEqual(boardPose(pos,8),{down:true,def:false,cls:' hiddenCard',word:' · zakryta'})
 assert.equal(boardPose(1,8).cls,'')
 assert.equal(boardPose(4,2).def,false)
 assert.equal(boardPose().cls,'')
})
const KITT=56196385,ALMIRAJ=60303245
test('Wspólny stół: sekwencja 5 jednej strony to ta sama Extra Monster Zone co sekwencja 6 drugiej, kolumny stoją naprzeciw siebie',()=>{
 // Gracz (strona 1) u dołu: lewa EMZ to jego 5 i 6 AI, prawa to jego 6 i 5 AI.
 assert.deepEqual([boardShare(1,5),boardShare(1,6),boardShare(0,5),boardShare(0,6)],[0,1,1,0])
 for(const p of [0,1])for(const slot of [0,1])assert.equal(boardShare(p,boardShareSeq(p,slot)),slot)
 // Strefy główne AI w lustrzanym porządku; EMZ nad kolumnami 1 i 3 stołu.
 assert.deepEqual([0,1,2,3,4].map(s=>boardColumn(1,s)),[0,1,2,3,4])
 assert.deepEqual([0,1,2,3,4].map(s=>boardColumn(0,s)),[4,3,2,1,0])
 assert.deepEqual([boardColumn(1,5),boardColumn(1,6),boardColumn(0,5),boardColumn(0,6)],[1,3,3,1])
 // Każda EMZ leży nad kolumną 1 albo 3 swojej strony, czyli nad jej sekwencją 1 (dla 5) albo 3 (dla 6).
 for(const p of [0,1]){assert.equal(boardColumn(p,5),boardColumn(p,1));assert.equal(boardColumn(p,6),boardColumn(p,3))}
 const empty=()=>({m:Array(7).fill(null)}),ai=empty(),you=empty()
 ai.m[5]=[ALMIRAJ,1];you.m[5]=[KITT,4]
 assert.deepEqual(boardShared([ai,you]),[
  {slot:0,owner:1,seq:5,card:[KITT,4],keys:['0:4:6','1:4:5']},
  {slot:1,owner:0,seq:5,card:[ALMIRAJ,1],keys:['0:4:5','1:4:6']}])
 assert.deepEqual(boardShared([empty(),empty()]).map(z=>[z.owner,z.seq,z.card]),[[null,null,null],[null,null,null]])
})
test('Statystyki nad kartą: wartość zmieniona ma strzałkę i oryginał w opisie, zakryta karta nie ma niczego, Link nie ma DEF',()=>{
 const base={type:0x21,level:4,attack:1900,defense:1600,attribute:4,race:32768n}
 const row={code:1,position:1,level:3,rank:0,attribute:32,race:16n,attack:2400,defense:1000,status:1,counters:{4096:2},overlayCards:[],link:{rating:0,marker:0}}
 const st=boardStat(row,base)
 assert.deepEqual(st,{k:'lv',atk:[2400,1900],def:[1000,1600],lv:[3,4],attr:[32,4],race:[16,32768],neg:true,cnt:[[4096,2]]})
 const parts=boardStatParts(st,1)
 assert.deepEqual(parts.map(p=>p.t),['▲2400','▼1000','▼★3','≠DARK','≠Zombie','NEG','C2'])
 assert.deepEqual(parts.slice(0,3).map(p=>[p.tip,p.dir,!!p.off]),[['ATK 2400, oryginalnie 1900',1,false],['DEF 1000, oryginalnie 1600',-1,true],['Poziom 3, oryginalnie 4',-1,false]])
 // W obronie wartością „poza pozycją” jest ATK.
 assert.deepEqual(boardStatParts(st,4).slice(0,2).map(p=>!!p.off),[true,false])
 for(const pos of [2,8])assert.equal(boardStat({...row,position:pos},base),null)
 // Bez zmian: same wartości, bez strzałek; „?” na karcie nie daje oryginału do porównania.
 assert.deepEqual(boardStatParts(boardStat({...row,level:4,attribute:4,race:32768n,attack:1900,defense:1600,status:0,counters:{}},base),1).map(p=>[p.t,p.dir]),[['1900',null],['1600',null],['★4',null]])
 assert.deepEqual(boardStat({...row,status:0,counters:{},attribute:4,race:32768n,level:4},{...base,attack:-2}).atk,[2400,null])
 const link=boardStat({code:2,position:1,level:0,rank:0,attribute:4,race:1n,attack:1500,defense:0,status:0,counters:{},overlayCards:[],link:{rating:2,marker:5}},{type:0x4000021,level:2,attack:1800,defense:0,attribute:4,race:1n})
 assert.deepEqual(link,{k:'link',atk:[1500,1800],lv:[2,2]})
 assert.deepEqual(boardStatParts(link).map(p=>p.t),['▼1500','L2'])
 const xyz=boardStat({code:3,position:4,level:0,rank:4,attribute:4,race:1n,attack:2000,defense:2000,status:0,counters:{},overlayCards:[7,8],link:{rating:0,marker:0}},{type:0x800021,level:4,attack:2000,defense:2000,attribute:4,race:1n})
 assert.deepEqual(boardStatParts(xyz,4,id=>'K'+id).map(p=>p.t+'|'+p.tip).slice(2),['R4|Ranga 4','M2|Materiały Xyz: 2 (K7, K8)'])
 // Karta S/T: tylko znaczniki; karta wyposażenia wskazuje potwora, a potwór liczy wyposażenie.
 const sides=boardStats([{m:[null,{...row,status:0,counters:{}}],s:[{code:9,position:5,status:0,counters:{},equipCard:{controller:0,location:4,sequence:1,position:1}},{code:10,position:5,status:0,counters:{}},{code:11,position:10,status:0,counters:{},equipCard:{controller:0,location:4,sequence:1,position:1}}]}],()=>base)
 assert.deepEqual(sides[0].s,[{eq:[0,4,1]},null,null])
 assert.equal(sides[0].m[1].eqn,1)
 assert.deepEqual(boardStatParts(sides[0].s[0]).map(p=>p.t),['→M2'])
 // Zapis etapu linii: wartości z bazy bez wyróżnień; zakryta karta i karta S/T bez paska.
 assert.deepEqual(boardStatParts(boardStatBase(1,base)).map(p=>[p.t,p.dir]),[['1900',null],['1600',null],['★4',null]])
 assert.equal(boardStatBase(8,base),null);assert.equal(boardStatBase(1,{type:2}),null)
})
test('Odtwarzacz linii: animacja tylko o jeden etap naprzód; wstecz, skok, suwak i szybkie klikanie bez animacji',()=>{
 assert.equal(motionStepKind(3,4),'animate')
 assert.equal(motionStepKind(3,4,{gap:2400}),'animate')
 for(const [from,to,o] of [[4,3],[0,7],[7,0],[3,3],[3,4,{scrub:true}],[3,4,{gap:120}]])assert.equal(motionStepKind(from,to,o),'instant',from+'→'+to)
})
test('Odtwarzacz linii: etap z potworami rywala i LP daje atak z zapisu Battle Phase i zmianę LP rywala',()=>{
 const empty=()=>Array(7).fill(null),frame=(m,rival,lps)=>({m,s:Array(6).fill(null),hand:[],grave:[],banished:[],x:[],d:30,rival,lps})
 const mine=empty();mine[2]=[KITT,1]
 const theirs=[null,[ALMIRAJ,1],null,null,null]
 const f=frame(mine,theirs,[8000,8000]),g=frame(mine,[null,null,null,null,null],[8000,7500])
 const before=motionLine(f,true),after=motionLine(g,true)
 assert.equal(before.sides.length,2);assert.deepEqual(before.lp,[8000,8000])
 assert.deepEqual(motionLine(f).sides.length,1)
 const plan=motionPlan(before,after,{lookup:card,attacks:[{a:KITT,t:ALMIRAJ,damage:500,kill:true}]})
 assert.deepEqual(plan.beats[0].steps,[{k:'attack',from:{p:0,loc:4,seq:2},to:{p:1,loc:4,seq:1},p:0}])
 assert.ok(plan.beats.some(b=>b.steps.some(s=>s.k==='vanish'&&s.at.p===1&&s.c===ALMIRAJ)))
 assert.ok(plan.beats.some(b=>b.steps.some(s=>s.k==='lp'&&s.p===1&&s.from===8000&&s.to===7500)))
 // Atak bezpośredni: bez celu, podpis jak w treningu z AI.
 assert.deepEqual(motionAttacks(before,[{a:KITT,t:null}]).map(b=>[b.label,b.steps[0].to]),[['Atak bezpośredni',null]])
 assert.deepEqual(motionAttacks(before,[{a:12345,t:null}]),[])
})
test('Animacje: materiały Link i Xyz zbiegają się w strefę przywołania w jednym takcie, który trwa najwyżej 700 ms',()=>{
 const LINK=901,XYZ=902,A=911,B=912,lookup=id=>({[LINK]:{type:0x4000021,link_marker:0x5},[XYZ]:{type:0x800021}})[id]||{type:0x21}
 const side=(m,extra,grave=[])=>({m,s:Array(6).fill(null),hand:[],grave,banished:[],extra,deck:30})
 const field=(...xs)=>{const m=Array(7).fill(null);for(const [i,c] of xs)m[i]=[c,1];return m}
 // Link: materiały na cmentarz, potem osobna decyzja wyboru strefy (znacznik), potem przywołanie.
 const before={sides:[side(field([0,A],[1,B]),[LINK])]},after={sides:[side(field([5,LINK]),[],[A,B])]}
 const plan=motionPlan(before,after,{lookup,events:[
  {t:'mark',row:0},{t:'move',c:A,f:[0,4,0,1],to:[0,16,0,5],r:8|0x10000000},{t:'move',c:B,f:[0,4,1,1],to:[0,16,1,5],r:8|0x10000000},
  {t:'mark',row:1},{t:'move',c:LINK,f:[0,64,0,10],to:[0,4,5,1],r:0},{t:'summon',k:'p',c:LINK,at:[0,4,5,1]}]})
 assert.equal(plan.source,'events')
 assert.equal(plan.beats.length,1)
 const [beat]=plan.beats
 assert.equal(beat.label,'Link Summon')
 assert.deepEqual(beat.steps.filter(s=>s.k==='move'&&s.c!==LINK).map(s=>[s.c,s.how,s.via,s.to.loc]),[[A,'material',{p:0,loc:4,seq:5},16],[B,'material',{p:0,loc:4,seq:5},16]])
 assert.deepEqual(beat.steps.find(s=>s.k==='summon').links,[{d:'BL',at:'BL',to:{p:0,loc:4,seq:0}},{d:'BR',at:'BR',to:{p:0,loc:4,seq:2}}])
 assert.ok(motionTiming(plan.beats,1)[0].ms<=700)
 // Xyz: materiały idą pod potwora (strefa 128 z gospodarzem), bez przelotu na cmentarz.
 const xb={sides:[side(field([0,A],[1,B]),[XYZ])]},xa={sides:[side(field([2,XYZ]),[])]}
 const xyz=motionPlan(xb,xa,{lookup,events:[
  {t:'move',c:A,f:[0,4,0,1],to:[0,132,2,1],r:8|0x200000},{t:'move',c:B,f:[0,4,1,1],to:[0,132,2,1],r:8|0x200000},
  {t:'move',c:XYZ,f:[0,64,0,10],to:[0,4,2,1],r:0},{t:'summon',k:'p',c:XYZ,at:[0,4,2,1]}]})
 assert.equal(xyz.beats.length,1)
 assert.equal(xyz.beats[0].label,'Xyz Summon')
 assert.deepEqual(xyz.beats[0].steps.filter(s=>s.to?.loc===128).map(s=>s.to.host),[{p:0,loc:4,seq:2},{p:0,loc:4,seq:2}])
})
test('Strzałki Link: kierunki w układzie stołu, przez wspólną EMZ na strefy rywala, karta drugiej strony obrócona',()=>{
 const T=128,B=2,L=8,R=32,TL=64,TR=256,BL=1,BR=4
 const at=list=>list.map(l=>[l.d,l.at,l.to&&l.to.p+':'+l.to.seq])
 // Gracz pojedynku (strona 1 u dołu) w lewej EMZ (swoja 5): w górę na strefy AI (kolumny 0–2 stołu = sekwencje AI 4, 3, 2), w dół na swoje.
 assert.deepEqual(at(boardLinks(1,5,TL|T|TR|BL|B|BR,1)),[['BL','BL','1:0'],['B','B','1:1'],['BR','BR','1:2'],['TL','TL','0:4'],['T','T','0:3'],['TR','TR','0:2']])
 // Ta sama fizyczna strefa należąca do AI (jego 6): jego „dół” to góra ekranu; strzałka T wskazuje kolumnę 1 gracza.
 assert.deepEqual(at(boardLinks(0,6,T|B|L|R,1)),[['B','T','0:3'],['L','R',null],['R','L',null],['T','B','1:1']])
 // Strefa główna: T z M2 i M4 do EMZ (jako sekwencja strony u dołu), skośne z M1/M3/M5, boki do sąsiadów, brzeg stołu bez celu.
 assert.deepEqual(at(boardLinks(1,1,T|L|R,1)),[['L','L','1:0'],['R','R','1:2'],['T','T','1:5']])
 assert.deepEqual(at(boardLinks(1,4,TL|TR|R,1)),[['R','R',null],['TL','TL','1:6'],['TR','TR',null]])
 // Potwór AI w swojej strefie głównej 1 (kolumna 3 stołu): jego TL na ekranie to BR, wskazuje prawą EMZ.
 assert.deepEqual(at(boardLinks(0,1,TL|T,1)),[['TL','BR',null],['T','B','1:6']])
 // Odtwarzacz linii: gracz to strona 0 u dołu, potwory rywala jako strona 1 u góry.
 assert.deepEqual(at(boardLinks(0,6,TL|T,0)),[['TL','TL','1:2'],['T','T','1:1']])
 // Plan przywołania Link na stole pojedynku dostaje strzałki w układzie gracza u dołu.
 const LINK=901,lookup=id=>id===LINK?{type:0x4000021,link_marker:T|B}:{type:0x21}
 const side=(m,extra)=>({m,s:Array(6).fill(null),hand:[],grave:[],banished:[],extra,deck:30})
 const m=Array(7).fill(null),m2=m.slice();m2[5]=[LINK,1]
 const plan=motionPlan({sides:[side(m.slice(),[LINK]),side(m.slice(),[])]},{sides:[side(m2,[]),side(m.slice(),[])]},{lookup,events:[
  {t:'move',c:LINK,f:[0,64,0,10],to:[0,4,5,1],r:0},{t:'summon',k:'p',c:LINK,at:[0,4,5,1]}]})
 assert.deepEqual(at(plan.beats[0].steps.find(s=>s.k==='summon').links),[['B','T','0:1'],['T','B','1:3']])
})
test('Animacje z notatek: oba materiały Link zbiegają się, także wybrany wcześniej bez zapisanego ruchu',()=>{
 const LINK=901,A=911,B=912,lookup=id=>id===LINK?{type:0x4000021,link_marker:5}:{type:0x21}
 const side=(m,grave,extra)=>({m,s:Array(6).fill(null),hand:[],grave,banished:[],extra,deck:30})
 const m0=Array(7).fill(null),m1=m0.slice();m0[0]=[A,1];m0[2]=[B,1];m1[5]=[LINK,1]
 // Ruch materiałów silnik zgłasza po ostatnim wyborze, więc trafia tylko do notatki drugiego wyboru.
 const notes=[{k:'p',c:LINK,l:64},{k:'s',e:[LINK,64,-1,0,2],ids:[A],h:533},{k:'s',e:[LINK,64,-1,0,2],mv:[[B,4,16,2]],ids:[B],h:533}]
 const plan=motionPlan({sides:[side(m0,[],[LINK])]},{sides:[side(m1,[A,B],[])]},{notes,lookup})
 assert.equal(plan.source,'notes')
 assert.deepEqual(plan.beats.map(b=>b.label),['Link Summon'])
 assert.deepEqual(plan.beats[0].steps.filter(s=>s.k==='move'&&s.c!==LINK).map(s=>[s.c,s.how,s.via]).sort(),[[A,'material',{p:0,loc:4,seq:5}],[B,'material',{p:0,loc:4,seq:5}]])
})
test('Animacje z notatek: Fusion Summon efektem karty zbiera materiały z ręki i talii w strefie potwora',()=>{
 const FUS=903,SPELL=921,A=911,B=912,lookup=id=>id===FUS?{type:0x41}:id===SPELL?{type:2}:{type:0x21}
 const side=(m,hand,grave,extra,deck)=>({m,s:Array(6).fill(null),hand,grave,banished:[],extra,deck})
 const m0=Array(7).fill(null),m1=m0.slice();m1[2]=[FUS,1]
 const e=[SPELL,2,-1,1,1]
 const notes=[{k:'a',c:SPELL,l:2},{k:'s',e,ids:[FUS],h:509},{k:'s',e,ids:[A],h:511},{k:'s',e,mv:[[B,1,16,2]],ids:[B],h:511}]
 const plan=motionPlan({sides:[side(m0,[SPELL,A],[],[FUS],30)]},{sides:[side(m1,[],[SPELL,A,B],[],29)]},{notes,lookup})
 assert.equal(plan.source,'notes')
 const beat=plan.beats.find(b=>b.label==='Fusion Summon')
 assert.ok(beat,JSON.stringify(plan.beats.map(b=>b.label)))
 assert.deepEqual(beat.steps.filter(s=>s.k==='move'&&s.c!==FUS).map(s=>[s.c,s.from.loc,s.how,s.via]).sort(),[[A,2,'material',{p:0,loc:4,seq:2}],[B,1,'material',{p:0,loc:4,seq:2}]])
 assert.ok(!plan.beats.some(b=>b.steps.some(s=>s.k==='target')))
})
test('Animacje: materiały przed osobnym wyborem strefy czekają na następny plan i zbiegają się w nim do przywołania Link',()=>{
 const LINK=901,A=911,lookup=id=>id===LINK?{type:0x4000021,link_marker:2}:{type:0x21}
 const side=(m,grave,extra)=>({m,s:Array(6).fill(null),hand:[],grave,banished:[],extra,deck:30})
 const m0=Array(7).fill(null),m1=m0.slice(),m2=m0.slice();m0[0]=[A,1];m2[5]=[LINK,1]
 const s0={sides:[side(m0,[],[LINK])]},s1={sides:[side(m1,[A],[LINK])]},s2={sides:[side(m2,[A],[])]}
 // Plan 1: materiał na cmentarz, przywołania jeszcze nie ma (gracz wybiera strefę). Z hold materiał nie jest animowany.
 const first=motionPlan(s0,s1,{lookup,hold:true,events:[{t:'move',c:A,f:[0,4,0,1],to:[0,16,0,5],r:8|0x10000000}]})
 assert.deepEqual([first.source,first.beats.length,first.held.map(s=>[s.c,s.from.loc,s.to.loc])],['events',0,[[A,4,16]]])
 // Bez hold (np. „Własne combo” bez łańcucha przejść) materiał leci od razu.
 assert.equal(motionPlan(s0,s1,{lookup,events:[{t:'move',c:A,f:[0,4,0,1],to:[0,16,0,5],r:8|0x10000000}]}).beats.length,1)
 // Plan 2: po wyborze strefy materiał z poprzedniego planu zbiega się do Link Summon; licznik cmentarza startuje bez niego.
 const second=motionPlan(s1,s2,{lookup,held:first.held,events:[{t:'move',c:LINK,f:[0,64,0,10],to:[0,4,5,1],r:0},{t:'summon',k:'p',c:LINK,at:[0,4,5,1]}]})
 assert.deepEqual(second.beats.map(b=>b.label),['Link Summon'])
 assert.deepEqual(second.beats[0].steps.filter(s=>s.c===A).map(s=>[s.from,s.via]),[[{p:0,loc:4,seq:0},{p:0,loc:4,seq:5}]])
 assert.equal(second.counts['0:16'],0)
 // Następny plan bez przywołania: odłożony materiał dostaje zwykły takt na początku.
 const other=motionPlan(s1,s1,{lookup,held:first.held,events:[{t:'phase',ph:8}]})
 assert.equal(other.beats[0].steps[0].c,A)
})
