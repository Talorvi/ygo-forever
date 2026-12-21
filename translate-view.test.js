import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {parse} from './cards.js'
import {createTraining} from './simulator.js'
import {trPrefs,trPrefsText,trToggleLabels,trBadge,trSecs,trDuration,trModelLabel,trPlanText,trProgress,trStatusText,trShown,trAsk,
 trDeckCodes,trOfficial,trLangValid,trLangName,TR_STANDALONE,trPsctView,trPsctLabels,TR_PSCT_PL,trProblem} from './translate-view.js'
import {psctInfo} from './psct.js'

test('Przełącznik Oryginał / Tłumaczenie: domyślnie oryginał, wybór globalny zapamiętany z językiem',()=>{
 const p=trPrefs(null)
 assert.deepEqual(p,{on:false,lang:'pl',name:'polski'})
 assert.deepEqual(trToggleLabels(p),{original:'Oryginał',translated:'Tłumaczenie (polski)'})
 const saved=trPrefsText({...p,on:true,lang:'de'})
 assert.deepEqual(trPrefs(saved),{on:true,lang:'de',name:'niemiecki'})
 assert.equal(trToggleLabels(trPrefs(saved)).translated,'Tłumaczenie (niemiecki)')
 // dowolny język z pola „inny”, uszkodzony zapis → domyślne
 assert.equal(trToggleLabels(trPrefs('{"on":true,"lang":"Esperanto"}')).translated,'Tłumaczenie (Esperanto)')
 assert.deepEqual(trPrefs('{zły json'),{on:false,lang:'pl',name:'polski'})
 assert.deepEqual(trPrefs('{"on":"tak","lang":"a\\"b"}'),{on:false,lang:'pl',name:'polski'})
 assert.equal(trLangValid(''),false);assert.equal(trLangValid('es'),true);assert.equal(trLangName('IT'),'włoski')
 assert.deepEqual(['fr','de-DE','it','pt','pl','es'].map(trOfficial),[true,true,true,true,false,false])
})

test('Oznaczenia tłumaczenia, model z czasem na kartę, plan i postęp',()=>{
 assert.equal(trBadge({official:true,sources:{text:'official'}}),'tekst oficjalny')
 assert.equal(trBadge({official:false,model:'qwen3.8:27b',sources:{text:'model'}}),'tłumaczenie maszynowe (qwen3.8:27b)')
 assert.equal(trBadge({official:false,model:'m',sources:{text:'official',pendulum:'model'}}),'tekst oficjalny + tłumaczenie maszynowe (m)')
 assert.equal(trSecs(19.1),'ok. 19 s/kartę');assert.equal(trSecs(1.8),'ok. 1,8 s/kartę');assert.equal(trSecs(null),'')
 assert.equal(trModelLabel({name:'qwen3.8:27b',params:'27.3B',secs:19.1,best:true}),'qwen3.8:27b (27.3B) · ok. 19 s/kartę · najlepsza jakość')
 assert.equal(trModelLabel({name:'qwen3.5:4b',params:'4.2B',secs:1.8,best:false}),'qwen3.5:4b (4.2B) · ok. 1,8 s/kartę · szybki, mniej dokładny')
 assert.equal(trDuration(30),'poniżej minuty');assert.equal(trDuration(855),'ok. 14 min');assert.equal(trDuration(3900),'ok. 1 h 05 min')
 assert.equal(trPlanText({total:45,cached:5,todo:40,estimate:764,official:false}),'Do przetłumaczenia: 40 z 45 kart (5 w pamięci podręcznej) · szacowany czas ok. 13 min')
 assert.equal(trPlanText({total:3,cached:3,todo:0}),'Do przetłumaczenia: 0 z 3 kart (3 w pamięci podręcznej) · wszystko gotowe')
 assert.match(trPlanText({total:3,cached:0,todo:3,estimate:57,official:true}),/tekst oficjalny Konami/)
 const run=trProgress({state:'running',done:2,total:8,elapsed:4000})
 assert.deepEqual([run.fraction,run.percent,run.eta,run.phase,run.state],[0.25,25,12000,'running','running'])
 assert.deepEqual([trProgress({state:'cancelled',done:2,total:8}).state,trProgress({state:'done',done:8,total:8}).percent],['paused',100])
 assert.match(trStatusText({state:'running',title:'Toon',lang:'pl',language:'Polish',model:'m',current:'Toon World',translated:1,cached:2}),/„Toon” · polski · m · Tłumaczę „Toon World”… · z pamięci 2 · przez model 1/)
 assert.match(trStatusText({state:'interrupted'}),/Wznów/)
 assert.deepEqual(trDeckCodes({main:[1,1,2],extra:[3],side:[2,4]}),[1,2,3,4])
})

test('Samodzielny studio.html: komunikat, że tłumaczenie działa w aplikacji z kolejką; przełącznik tylko w aplikacji',()=>{
 assert.match(TR_STANDALONE,/aplikacji z kolejką/)
 assert.match(TR_STANDALONE,/Ollamy/)
 const ui=readFileSync('studio-translate.js','utf8')
 // bez tokenu aplikacji: okno pokazuje komunikat i nie woła API; panel karty rysuje sam oryginał
 assert.match(ui,/if\(!window\.tcgToken\)\{\s*el\(c,'p',TR_STANDALONE\)/)
 assert.match(ui,/if\(!window\.tcgToken\|\|!x\?\.text\)\{original\(parent\);return\}/)
})

// Ukryta informacja: w Treningu z AI strona pyta o tłumaczenie tylko kodów z jawnych danych gry (stan, widok, przebieg, odpowiedzi).
const demo=parse(readFileSync('demo.ydk','utf8')),toon=parse(readFileSync('toon.ydk','utf8'))
test('Wyciek: tłumaczenie w Treningu z AI nie obejmuje ukrytej ręki AI, także przy próbie pobrania tłumaczeń całej talii AI',()=>{
 const mine=new Set([...toon.main,...toon.extra,...toon.side])
 let checked=0
 for(const first of ['ai','player']){
  const game=createTraining({ai:demo,player:toon,seed:7,library:[],turns:2,first})
  try{
   let state=game.begin()
   for(let n=0;n<160&&state.status!=='handed'&&state.status!=='unsupported'&&game.info().turn<=2;n++){
    const view=game.view(),log=game.log(),replies=game.replies()
    const page=JSON.stringify([state,view,log,replies],(k,x)=>typeof x==='bigint'?String(x):x)
    const shown=trShown({state,view,log,replies,cards:{}})
    const gate=id=>shown.has(id)
    const hand=game.peek()?.hand||[]
    const hidden=hand.filter((id,i)=>!view.ai.cards[i]&&!mine.has(id)&&!page.includes(String(id)))
    for(const id of hidden){
     assert.ok(!shown.has(id),'kod ukrytej karty AI '+id+' w zbiorze widocznych (krok '+n+')')
     assert.deepEqual(trAsk([id],gate),[],'zapytanie o ukrytą kartę AI '+id)
     checked++
    }
    // „wstępne pobranie” całej talii AI przez filtr: zostają tylko karty jawne
    const ask=trAsk(trDeckCodes(demo),gate)
    for(const id of hidden)assert.ok(!ask.includes(id),'talia AI: ukryta karta '+id+' w zapytaniu')
    for(const id of ask)assert.ok(page.includes(String(id)),'kod '+id+' spoza jawnych danych')
    state=state.status==='reaction'?game.answer((state.options.find(o=>o.pass)??state.options[0]).id,true):game.step(true)
   }
  }finally{game.close()}
 }
 assert.ok(checked>20,'za mało sprawdzonych ukrytych kart: '+checked)
 // strona: jedyne zapytanie o tłumaczenie dotyczy jednej pokazywanej karty; Trening nie pobiera tłumaczeń sam
 const ui=readFileSync('studio-translate.js','utf8')
 assert.deepEqual(ui.match(/'translate-get',\{[^}]*\}/g),["'translate-get',{codes:[id],lang}"])
 assert.match(ui,/trAsk\(\[id\],trAllowed\(\)\)/)
 for(const f of ['studio-train.js','studio-duel.js','studio-view.js','studio-manual.js'])assert.ok(!readFileSync(f,'utf8').includes('translate-'),f)
})

test('Widok PSCT tłumaczenia: struktura z pamięci przechodzi walidację, stary wpis i tekst oficjalny → zwykły tekst; plakietki po polsku tylko dla pl',()=>{
 const psct={segments:[{text:'Jeśli ta karta zostanie Przyzwana:',part:'condition',cats:['trigger'],effect:0},{text:' ',part:null,cats:[],effect:0},
   {text:'dobierz 1 kartę.',part:'effect',cats:[],effect:0}],blocks:[{id:0,kind:'effect',cats:['trigger'],parts:['condition','effect']}],legacy:false,speed:null}
 const v=trPsctView({psct})
 assert.deepEqual(v.blocks,psct.blocks)
 assert.deepEqual(v.segments,psct.segments)
 assert.equal(trPsctView({text:'Stary tekst.'}),null)
 assert.equal(trPsctView({official:true,text:'Ziehe 1 Karte.',sources:{text:'official'}}),null)
 assert.equal(trPsctView({psctFailed:true,text:'x'}),null)
 // uszkodzona struktura: segment nieistniejącego bloku odrzuca całość; nieznane części i kategorie znikają
 assert.equal(trPsctView({psct:{...psct,segments:[{text:'x',part:null,cats:[],effect:7}]}}),null)
 assert.deepEqual(trPsctView({psct:{...psct,segments:[{text:'x',part:'zła',cats:['trigger','<b>'],effect:0}]}}).segments[0],{text:'x',part:null,cats:['trigger'],effect:0})
 assert.equal(trPsctLabels('pl'),TR_PSCT_PL);assert.equal(trPsctLabels('pl-PL'),TR_PSCT_PL);assert.equal(trPsctLabels('de'),null)
 // każda kategoria parsera ma polską etykietę, zgodną ze słownikiem pl-glossary.json
 assert.deepEqual(Object.keys(TR_PSCT_PL.cats).sort(),psctInfo().cats.map(c=>c[0]).sort())
 const g=JSON.parse(readFileSync('data/i18n/pl-glossary.json','utf8')).terms,pl=en=>g.find(t=>t.en===en).pl
 assert.equal(TR_PSCT_PL.cats.trigger,pl('Trigger Effect'))
 assert.equal(TR_PSCT_PL.cats.quick,pl('Quick Effect'))
 assert.equal(TR_PSCT_PL.cats.continuous,pl('Continuous Effect'))
 assert.ok(TR_PSCT_PL.cats.hopt.endsWith(pl('once per turn'))&&TR_PSCT_PL.cats.sopt.endsWith(pl('once per turn')))
 assert.ok(pl('target').includes(TR_PSCT_PL.cats.target.toLowerCase()))
 assert.ok(pl('Counter Trap Cards').startsWith(TR_PSCT_PL.speed.counter.slice(0,-1)))
 // panel: tłumaczenie ze strukturą rysuje ten sam renderer PSCT co oryginał (gotowa struktura i etykiety), legenda też po polsku
 const ui=readFileSync('studio-translate.js','utf8').replaceAll('\r\n','\n'),view=readFileSync('studio-view.js','utf8')
 assert.match(ui,/const data=translated&&trPsctView\(item\)\n if\(data\)translated\(cols,data,item\.lang\|\|lang\)\n else trLines\(cols,item\.text\)/)
 assert.match(view,/r=box\.psctData\|\|parsePsct\(/)
 assert.match(view,/trCardText\(parent,id,x,p=>psctText\(p,x,used\),\(p,data,lang\)=>psctText\(p,x,used,data,trPsctLabels\(lang\)\)\)/)
 assert.match(view,/const info=psctInfo\(\),names=trPsctNames\(\)/)
 // ostrzeżenie „do sprawdzenia” nazywa części zamiast znaczników
 assert.equal(trProblem('⟦W1⟧ brak terminu „Przyzwanie” (w oryginale: Summon)'),'[warunek 1] brak terminu „Przyzwanie” (w oryginale: Summon)')
 assert.equal(trProblem('podział PSCT nie powiódł się (znacznik ⟦E4⟧ zamiast ⟦K4⟧; brak znacznika ⟦/E5⟧)'),'podział PSCT nie powiódł się (znacznik [efekt 4] zamiast [koszt 4]; brak znacznika [koniec: efekt 5])')
 assert.match(readFileSync('studio-translate.js','utf8'),/\(item\.problems\|\|\[\]\)\.map\(trProblem\)/)
})

test('Oznaczenie źródła: tłumaczenie z ygo-ai (chatgpt), dopisek o starszej wersji promptu; plan „Przetłumacz ponownie”',()=>{
 assert.equal(trBadge({official:false,model:'chatgpt',sources:{text:'model'}}),'tłumaczenie: chatgpt')
 assert.equal(trBadge({official:false,model:'chatgpt',sources:{text:'model'},stale:true}),'tłumaczenie: chatgpt · starsza wersja promptu')
 assert.equal(trBadge({official:false,model:'qwen3.8:27b',sources:{text:'model'},stale:true}),'tłumaczenie maszynowe (qwen3.8:27b) · starsza wersja promptu')
 assert.equal(trBadge({official:true,sources:{text:'official'},stale:true}),'tekst oficjalny')
 assert.equal(trPlanText({total:27,cached:27,todo:0}),'Do przetłumaczenia: 0 z 27 kart (27 w pamięci podręcznej) · wszystko gotowe')
 assert.match(trPlanText({total:27,cached:0,todo:27,estimate:540,again:true}),/^Do przetłumaczenia: 27 z 27 kart \(ponownie, także już przetłumaczone\) · szacowany czas ok\. 9 min/)
})

test('Translated choice uses its PSCT block or the whole description, never an unrelated effect',async()=>{
 const {trExcerpt}=await import('./translate-view.js')
 const item={text:'A. B.',psct:{blocks:[0,1].map(id=>({id,kind:'effect'})),segments:[{effect:0,text:'A.'},{effect:1,text:'B.'}]}}
 assert.equal(trExcerpt(item,0),'A.')
 assert.equal(trExcerpt(item,1),'B.')
 assert.equal(trExcerpt(item,2),item.text)
 assert.equal(trExcerpt({text:item.text},1),item.text)
 assert.equal(trExcerpt(null,0),'')
})
