import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {duelHasOpening,duelDropActions,duelPass,duelPlace,duelSkip,duelLeft,duelZones,duelChainTitle,duelEvent,duelChance,duelFirst,duelMeet,duelFight,duelShared,duelVerb,duelCopies} from './studio-duel.js'

test('Podpowiedź combo sprawdza każdą kopię startera i nie zmienia ręki',()=>{
 const hand=[11,12,11,14,15]
 assert.ok(duelHasOpening(hand,[12,11]))
 assert.ok(duelHasOpening(hand,[11,11]))
 for(const cards of [[12,12],[13],[],[11,11,11]])assert.equal(duelHasOpening(hand,cards),false)
 assert.deepEqual(hand,[11,12,11,14,15])
})

const pass={pass:true,id:22},respond={id:21}
const chain={status:'reaction',prompt:'SELECT_CHAIN',options:[respond,pass],chain:[{player:0}]}
test('Spacja i automatyczny pas wymagają opcji pasowania z silnika',()=>{
 assert.equal(duelPass(chain),pass)
 for(const s of [{...chain,options:[respond]},{...chain,prompt:'SELECT_EFFECTYN'},{...chain,status:'handed'},null]){
   assert.ok(!duelPass(s))
   for(const mode of ['off','auto','all'])assert.equal(duelSkip(s,mode),false)
 }
})
test('„Gdy ważne” pyta po ogniwie rywala, o wyzwolony efekt i w chwili wskazanej przez kartę',()=>{
 const mine={...chain,chain:[{player:0},{player:1}]},empty={...chain,chain:[]}
 // [stan, czy „Gdy ważne” pomija]
 for(const [s,skip] of [[chain,false],[{...chain,timing:'open'},false],[mine,true],[{...mine,timing:'hint'},true],[{...mine,timing:'hint',drew:true},false],[{...mine,timing:'open',drew:true},true],[{...mine,timing:'trigger'},false],
   [{...empty,timing:'open'},true],[{...empty,timing:'hint'},false],[{...empty,timing:'trigger'},false],[empty,false]]){
   assert.equal(duelSkip(s,'all'),false)
   // „Ignoruj” też nie odrzuca wyzwolonego efektu.
   assert.equal(duelSkip(s,'off'),s.timing!=='trigger')
   assert.equal(duelSkip(s,'auto'),skip,JSON.stringify(s))
 }
})
test('„Gdy ważne” pyta raz w Standby Phase rywala i raz w walce, ale nie przy deklaracji własnego ataku',()=>{
 const open={...chain,chain:[],timing:'open'},at=phase=>({phase,turn:4})
 assert.deepEqual([[open,at(2),false],[open,at(4),false],[open,at(2),true],[chain,at(2),false],[null,null,false]].map(x=>duelChance(...x)),['standby 4',null,null,null,null])
 assert.equal(duelSkip(open,'auto',false,true),false)
 assert.equal(duelSkip({...open,chain:[{player:1}]},'auto',false,true),true)
 for(const [mode,quiet] of [['off',false],['auto',true],['all',true]])assert.equal(duelSkip(open,mode,quiet,true),true)
 const fight=(from,to,damage)=>({...open,timing:'hint',battle:{id:1,from:[from,4,0],to:to?[1-from,4,1]:null,damage}})
 // [atak, okazja, czy „Gdy ważne” pomija]
 for(const [s,key,skip] of [[fight(1,true,false),null,true],[fight(0,true,false),null,false],[fight(1,true,true),'walka 4 moja 1',false],
   [fight(0,false,true),'walka 4 rywala 1',false],[fight(1,false,true),null,true]]){
   assert.equal(duelChance(s,at(8),s.battle.from[0]===1),key)
   assert.equal(duelSkip(s,'auto',false,duelFirst(s,key,new Map())),skip,JSON.stringify(s.battle))
 }
 // AI odpowiedziało na atak, np. przywołało potwora albo dobrało kartę: właściwa chwila znów się liczy („Torrential Tribute”, „Droll & Lock Bird”).
 for(const s of [fight(1,true,false),fight(1,true,true)]){
   const after={...s,battle:{...s.battle,reacted:true}}
   assert.equal(duelSkip(after,'auto'),false)
   assert.equal(duelSkip({...after,timing:'open'},'auto'),true)
 }
 // Karta, która działa dopiero przy deklaracji ataku („Ego Boost”): pytanie od razu, bo w Damage Step byłoby za późno.
 const only=fight(1,true,false)
 assert.equal(duelSkip({...only,battle:{...only.battle,now:true}},'auto'),false)
 // Pytanie o własny wyzwolony efekt w Standby Phase nie zużywa okazji.
 assert.equal(duelChance({...open,timing:'trigger'},at(2),false),null)
 assert.equal(duelChance({...open,prompt:'SELECT_EFFECTYN'},at(2),false),null)
})
test('Okazja liczy się raz: to samo pytanie po przerysowaniu zostaje, a w walce wraca przy nowej karcie',()=>{
 const met=new Map(),ask=(id,...labels)=>({options:labels.map((label,i)=>({id:id+i,label}))})
 assert.equal(duelFirst(ask(1,'A'),null,met),false)
 for(const key of ['standby 2','walka 2 moja 1']){
   assert.equal(duelFirst(ask(1,'A'),key,met),true)
   duelMeet(ask(1,'A'),key,met)
   assert.deepEqual([ask(1,'A'),ask(5,'A'),ask(5,'A','B')].map(s=>duelFirst(s,key,met)),[true,false,key!=='standby 2'])
 }
})
test('Tytuł przy kartach z różnych miejsc zachowuje, dokąd trafią',()=>{
 assert.equal(duelShared(['Wyślij z ręki na cmentarz','Wyślij z pola na cmentarz']),'Wyślij na cmentarz')
 assert.equal(duelShared(['Wyślij z ręki na cmentarz jako koszt','Wyślij z Extra Decku na cmentarz jako koszt']),'Wyślij na cmentarz jako koszt')
 assert.equal(duelShared(['Dodaj z Twojego cmentarza do ręki','Dodaj z cmentarza do ręki']),'Dodaj do ręki')
 assert.equal(duelShared(['Wygnaj z ręki','Wygnaj z pola']),'Wygnaj')
 assert.equal(duelShared(['Wybierz','Poświęć z pola']),'')
})
test('„Nie pytaj do końca tury” pomija opcjonalne okna, ale nie własny wyzwolony efekt ani wybór obowiązkowy',()=>{
 for(const mode of ['all','auto']){
   assert.equal(duelSkip({...chain,timing:'hint'},mode,true),true)
   assert.equal(duelSkip({...chain,timing:'trigger'},mode,true),false)
   assert.equal(duelSkip({...chain,options:[respond]},mode,true),false)
 }
})
test('Nagłówek okna łańcucha mówi, kto co aktywował, a przy pustym łańcuchu podaje fazę',()=>{
 const as={phase:'Draw Phase',foe:'AI',name:id=>'Karta '+id}
 assert.equal(duelChainTitle({...chain,chain:[{player:0,code:7}]},as),'AI aktywuje Karta 7')
 assert.equal(duelChainTitle({...chain,chain:[{player:0,code:0}]},as),'AI aktywuje zakrytą kartę')
 assert.equal(duelChainTitle({...chain,chain:[]},as),'Draw Phase: chcesz coś aktywować?')
 assert.equal(duelChainTitle({...chain,chain:[],timing:'trigger'},as),'Możesz użyć swojego efektu')
 assert.equal(duelChainTitle({...chain,options:[respond]},as),'Wybierz obowiązkowy efekt')
 const summon={t:'summon',c:9,at:[0,4,1]},attack={t:'attack',f:[0,4,2],to:null}
 assert.equal(duelChainTitle({...chain,chain:[]},{...as,event:duelEvent([{t:'chain'},summon,{t:'chainend'}])}),'AI przywołuje Karta 9')
 assert.equal(duelChainTitle({...chain,chain:[]},{...as,event:duelEvent([attack],()=>4)}),'AI atakuje: Karta 4')
 // Walka i koniec fazy: kto z kim walczy i co AI właśnie kończy.
 const empty={...chain,chain:[]},where={...as,at:x=>x[2]}
 assert.equal(duelChainTitle({...empty,battle:{from:[1,4,3],to:[0,4,0]}},where),'Twój atak: Karta 3 → zakryta karta. Chcesz coś aktywować?')
 assert.equal(duelChainTitle({...empty,battle:{from:[0,4,3],to:[1,4,5],damage:true}},where),'Damage Step: Karta 3 → Karta 5. Chcesz coś aktywować?')
 assert.equal(duelChainTitle({...empty,battle:{from:[0,4,3],to:null}},where),'AI atakuje: Karta 3 → atak bezpośredni')
 assert.equal(duelFight({from:[1,4,3],to:null},as.name,x=>x[2]),'Karta 3 → atak bezpośredni')
 assert.equal(duelChainTitle({...empty,ending:8},as),'AI kończy Main Phase i przechodzi do Battle Phase: chcesz coś aktywować?')
 assert.equal(duelChainTitle({...empty,ending:512},as),'AI kończy turę: chcesz coś aktywować?')
 // Własne przywołanie, zdarzenie sprzed zmiany fazy i brak zdarzeń nie trafiają do nagłówka.
 for(const list of [[{...summon,at:[1,4,1]}],[summon,{t:'phase',ph:512}],[],null])assert.equal(duelEvent(list),null)
 assert.equal(duelVerb('Dołącz do łańcucha · A',{...chain,chain:[]}),'Aktywuj · A')
 assert.equal(duelVerb('Dołącz do łańcucha · A',chain),'Dołącz do łańcucha · A')
})
test('Koniec tury ostrzega o ataku i Normal Summon, a bez nich nie',()=>{
 const idle=labels=>({prompt:'SELECT_IDLECMD',options:labels.map(label=>({label}))})
 assert.deepEqual(duelLeft(idle(['Normal Summon · A','Przejdź do Battle Phase','Zakończ turę (End Phase)']),[null,[5,1]]),['przywołać normalnie','zaatakować'])
 // Potwór w obronie nie atakuje.
 assert.deepEqual(duelLeft(idle(['Przejdź do Battle Phase','Zakończ turę (End Phase)']),[[5,4]]),[])
 assert.deepEqual(duelLeft(idle(['Set potwora · A','Zakończ turę (End Phase)'])),[])
 assert.deepEqual(duelLeft({prompt:'SELECT_BATTLECMD',options:[{label:'Atak · A'}]}),['zaatakować'])
 assert.deepEqual(duelLeft({prompt:'SELECT_CHAIN',options:[{label:'Atak · A'}]}),[])
})
test('Kopie z ręki, talii i Extra Decku są jedną pozycją, a na polu, w cmentarzu i u rywala osobno',()=>{
 const at=(...at)=>({label:'Wybierz · A',code:5,codes:[5],at}),s={prompt:'SELECT_CARD'}
 const count=(list,type)=>duelCopies(s,list,type).map(x=>x[1])
 assert.deepEqual(count([at(1,64,8),at(1,64,9)]),[2])
 assert.deepEqual(count([at(1,2,0),at(1,2,1),at(1,1,3)]),[2,1])
 for(const loc of [4,8,16])assert.deepEqual(count([at(1,loc,0),at(1,loc,1)]),[1,1])
 assert.deepEqual(count([at(0,2,0),at(0,2,1)]),[1,1])
 assert.deepEqual(count([at(1,64,8),at(1,64,9)],()=>0x1000000),[1,1])
 // Ta sama karta dwa razy: w łańcuchu jeden efekt zapisany podwójnie, przy przywołaniu dwa osobne sposoby.
 const twice=[at(1,64,3),at(1,64,4),at(1,64,3),at(1,64,4)],shape=prompt=>duelCopies({prompt},twice).map(x=>x.slice(1))
 assert.deepEqual(shape('SELECT_CHAIN'),[[2,0]])
 assert.deepEqual(shape('SELECT_IDLECMD'),[[2,1],[2,2]])
 assert.deepEqual(duelCopies({prompt:'SELECT_IDLECMD'},[at(1,2,0),at(1,2,1)]).map(x=>x.slice(1)),[[2,0]])
 // Wysyłana jest opcja z listy silnika.
 const list=[at(1,2,0),at(1,2,1)]
 assert.equal(duelCopies(s,list)[0][0],list[0])
})
test('O strefę pyta gracza i zwykłe zagranie, i efekt karty; efekt nie bierze strefy z przeciągnięcia',()=>{
 const zone={zone:true,at:[1,4,2],id:5}
 assert.ok(duelZones({prompt:'SELECT_PLACE'})&&duelZones({prompt:'SELECT_DISFIELD'})&&!duelZones({prompt:'SELECT_CARD'})&&!duelZones(null))
 assert.ok(!duelPlace({status:'reaction',prompt:'SELECT_DISFIELD',options:[zone]},'1:4:2'))
})
test('„Test talii”: lokalna zmienna nie przesłania funkcji goal() użytej przy dopasowanych liniach',()=>{
 const src=readFileSync('studio-lab.js','utf8'),body=src.slice(src.indexOf('function showStudy('))
 assert.match(body,/\bgoal\(l\)/)
 assert.doesNotMatch(body,/\b(?:const|let|var)\s+goal\b/)
})
test('Upuszczenie wybiera wyłącznie pasującą legalną strefę gracza',()=>{
 const target={zone:true,at:[1,4,2],id:5}
 const s={status:'reaction',prompt:'SELECT_PLACE',options:[{zone:true,at:[0,4,2]},target]}
 assert.equal(duelPlace(s,'1:4:2'),target)
 assert.ok(!duelPlace(s,'1:4:3'))
 assert.ok(!duelPlace({...s,prompt:'SELECT_CARD'},'1:4:2'))
 assert.ok(!duelPlace({...s,options:[{...target,zone:false}]},'1:4:2'))
})
test('Rozróżnienie stref potworów, S/T i Field oraz brak zagrań spoza listy',()=>{
 const summon={label:'Normal Summon · A'},set={label:'Set potwora · A'},activate={label:'Aktywuj · B'},spellSet={label:'Ustaw · B'}
 assert.deepEqual(duelDropActions(1,4,4,[summon,set]),[summon,set])
 assert.deepEqual(duelDropActions(1,4,5,[summon]),[])
 assert.deepEqual(duelDropActions(1,8,2,[activate]),[])
 assert.deepEqual(duelDropActions(2,8,2,[activate]),[activate])
 assert.deepEqual(duelDropActions(4,8,5,[spellSet]),[])
 assert.deepEqual(duelDropActions(0x80002,8,5,[activate,spellSet]),[activate,spellSet])
 assert.deepEqual(duelDropActions(0x80002,8,1,[activate]),[])
 assert.deepEqual(duelDropActions(2,8,2,[]),[])
})
