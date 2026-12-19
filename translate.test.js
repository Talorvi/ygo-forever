import {test} from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import {mkdtempSync,cpSync,readFileSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Translator,TranslationCache,loadPrompt,messages,checkPart,checkParts,splitText,joinText,language,looksEnglish,
  ollamaCandidates,normalizeBase,detectOllama,pickModel,fixPolish,PROMPT_VERSION,psctJudge,sourceHash} from './translate.js'
import {psctPlan,stripMarks} from './psct-tr.js'
import {parsePsct} from './psct.js'
import {card as cardOf} from './cards.js'
import {trPsctView} from './translate-view.js'

// Zegar bez czasu ściennego: sleep tylko zapisuje, timeout() daje sygnał, który test przerywa ręcznie (fire).
function fakeClock(){
  let t=0
  const slept=[],timers=[]
  return {slept,now:()=>t,sleep:async ms=>{slept.push(ms);t+=ms},
    timeout:()=>{const c=new AbortController();timers.push(c);return c.signal},
    fire:()=>{for(const c of timers.splice(0))c.abort(new DOMException('limit czasu','TimeoutError'))}}
}
// Atrapa Ollamy (i źródła tekstów oficjalnych): reply(req, body) → {status, json} albo 'hang' (bez odpowiedzi).
async function fake(reply,{models=[{name:'m:1',size:5,capabilities:['completion','thinking']}]}={}){
  const calls=[]
  const server=http.createServer(async(req,res)=>{
    let body=''
    for await(const part of req)body+=part
    const call={method:req.method,url:req.url,headers:req.headers,body:body?JSON.parse(body):null}
    calls.push(call)
    if(req.url==='/api/tags'){res.writeHead(200,{'Content-Type':'application/json'});return res.end(JSON.stringify({models}))}
    const r=await reply(call,calls)
    if(r==='hang')return
    res.writeHead(r.status||200,{'Content-Type':'application/json'})
    res.end(typeof r.json==='string'?r.json:JSON.stringify(r.json))
  })
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
  return {base:'http://127.0.0.1:'+server.address().port,calls,chats:()=>calls.filter(c=>c.url==='/api/chat'),
    close:()=>{server.closeAllConnections();return new Promise(ok=>server.close(ok))}}
}
const answer=obj=>({json:{message:{role:'assistant',content:JSON.stringify(obj)},done:true}})
const tmp=()=>mkdtempSync(join(tmpdir(),'tcg-i18n-'))
const DRAW={code:1,name:'Pot',text:'Draw 1 card.'}

test('prompt PL: zasady, cały słownik i przykłady few-shot; inne języki: prompt ogólny bez słownika',()=>{
  const pl=loadPrompt('pl')
  assert.match(pl.system,/Graveyard \/ GY → Cmentarz/)
  assert.match(pl.system,/Special Summon → Przyzwanie Specjalne/)
  assert.match(pl.system,/\(Quick Effect\):" → "\(Szybki Efekt\):"/)
  assert.match(pl.system,/You can only use this effect of "X" once per turn\." → "Możesz użyć tego efektu "X" tylko raz na turę\."/)
  for(const t of pl.glossary.terms)assert.ok(pl.system.includes(t.en+' → '+t.pl),t.en)
  assert.equal(pl.glossary.source.url,'https://yugioh.pl/zasady')
  const m=messages(pl,{text:'Draw 1 card.'})
  assert.equal(m.length,1+2*pl.examples.length+1)
  assert.ok(pl.examples.length>=3)
  assert.deepEqual(JSON.parse(m.at(-1).content),{text:'Draw 1 card.'})
  const de=loadPrompt('de')
  assert.match(de.system,/into German/)
  assert.match(de.system,/official Konami terminology for German/)
  assert.equal(de.glossary,null)
  assert.equal(de.examples.length,0)
  assert.notEqual(de.hash,pl.hash)
})

test('przykłady few-shot same przechodzą kontrolę jakości',()=>{
  const pl=loadPrompt('pl')
  for(const e of pl.examples)assert.deepEqual(checkParts(e.input,e.output,pl.glossary),[],e.name)
})

test('kontrola jakości wykrywa zgubioną liczbę, nieprzetłumaczony termin, brak terminu i zmienioną nazwę',()=>{
  const {glossary}=loadPrompt('pl')
  const src='If this card is sent to the GY: You can add 1 Level 4 or lower "Toon" monster from your Deck to your hand.'
  assert.deepEqual(checkPart(src,'Jeśli ta karta zostanie wysłana na Cmentarz: Możesz dodać 1 potwora "Toon" Poziomu 4 lub niższego ze swojej Talii do swojej Ręki.',glossary),[])
  // Polskie cudzysłowy liczą się jak proste.
  assert.deepEqual(checkPart(src,'Jeśli ta karta zostanie wysłana na Cmentarz: Możesz dodać 1 potwora „Toon” Poziomu 4 lub niższego ze swojej Talii do swojej Ręki.',glossary),[])
  const bad=checkPart(src,'Jeśli ta karta zostanie wysłana na Graveyard: Możesz dodać 1 potwora "Tun" Poziomu lub niższego ze swojej Talii do swojej Ręki.',glossary)
  assert.ok(bad.includes('zgubiona liczba 4'),bad.join())
  assert.ok(bad.includes('zmieniona lub brakująca nazwa "Toon"'),bad.join())
  assert.ok(bad.includes('brak terminu „Cmentarz” (w oryginale: GY)'),bad.join())
  assert.ok(bad.includes('nieprzetłumaczony termin „Graveyard” (powinno być: Cmentarz)'),bad.join())
  assert.deepEqual(checkPart('Target 1 monster; destroy it.','Wybierz jako cel 1 potwora: zniszcz go.',glossary),['liczba dwukropków 1 zamiast 0','liczba średników 0 zamiast 1'])
  // Nazwa karty w cudzysłowie nie jest „nieprzetłumaczonym terminem”, a Extra Deck zostaje po angielsku.
  assert.deepEqual(checkPart('Special Summon 1 "Graveyard Guard" from your Extra Deck.','Przyzwij Specjalnie 1 "Graveyard Guard" ze swojego Extra Decku.',glossary),[])
  assert.deepEqual(checkPart('Draw 1 card.','',glossary),['pusta odpowiedź'])
  // odmiana z oboczną spółgłoską nie jest „brakiem terminu”
  assert.deepEqual(checkPart('Tribute 1 monster with the same Attribute.','Użyj jako Trybutu 1 potwora o tym samym Atrybucie.',glossary),[])
  // Bez słownika (inne języki): tylko liczby, nazwy i struktura.
  assert.deepEqual(checkPart('Draw 1 card.','Ziehe 1 Karte.'),[])
  assert.deepEqual(checkPart('Draw 1 card.','Ziehe eine Karte.'),['zgubiona liczba 1'])
})

test('Pendulum: Efekt Pendulum i efekt potwora osobno, dopisek o OCG, złożenie z polskimi nagłówkami',()=>{
  const s=splitText('[ Pendulum Effect ]\r\nA 1.\r\n----------------------------------------\r\n[ Flavor Text ]\r\nB.\r\n\r\n* The above text is unofficial and describes the card\'s functionality in the OCG.')
  assert.deepEqual(s,{pendulum:'A 1.',text:'B.',kind:'flavor',note:'ocg'})
  assert.deepEqual(splitText('Draw 1 card.'),{text:'Draw 1 card.',kind:'effect',note:null})
  assert.equal(joinText({pendulum:'X',text:'Y',kind:'effect',note:'ocg'},'pl'),
    '[ Efekt Pendulum ]\nX\n----------------------------------------\n[ Efekt Potwora ]\nY\n\n* Powyższy tekst jest nieoficjalny i opisuje działanie karty w OCG.')
  assert.equal(joinText({pendulum:'X',text:'Y',kind:'flavor'},'de'),'[ Pendulum Effect ]\nX\n----------------------------------------\n[ Flavor Text ]\nY')
})

test('zapytanie do Ollamy: temperatura 0, stały seed, schemat JSON, bez „thinking”; Pendulum w osobnym polu',async()=>{
  // część ze znacznikami PSCT; pole z jedną częścią może wrócić bez znaczników
  const o=await fake(({body})=>answer({pendulum:'⟦W1⟧Raz na turę:⟦/W1⟧ ⟦E2⟧Dobierz 1 kartę.⟦/E2⟧',text:'Dobierz 2 karty.'}))
  try{
    const t=new Translator({base:o.base,clock:fakeClock(),cacheDir:tmp()})
    const r=await t.translateCard({code:7,name:'P',text:'[ Pendulum Effect ]\nOnce per turn: Draw 1 card.\n----------------------------------------\n[ Monster Effect ]\nDraw 2 cards.'},{lang:'pl'})
    const [c]=o.chats()
    assert.equal(c.body.model,'m:1')
    assert.equal(c.body.stream,false)
    assert.equal(c.body.think,false)
    assert.deepEqual(c.body.options,{temperature:0,seed:42,num_ctx:8192})
    assert.deepEqual(c.body.format.required,['pendulum','text'])
    assert.deepEqual(JSON.parse(c.body.messages.at(-1).content),{pendulum:'⟦W1⟧Once per turn:⟦/W1⟧ ⟦E2⟧Draw 1 card.⟦/E2⟧',text:'⟦T3⟧Draw 2 cards.⟦/T3⟧'})
    assert.equal(o.chats().length,1)
    assert.equal(c.body.messages[0].role,'system')
    assert.equal(r.review,false)
    assert.deepEqual(r.parts,{pendulum:'Raz na turę: Dobierz 1 kartę.',text:'Dobierz 2 karty.'})
    assert.match(r.text,/^\[ Efekt Pendulum \]\nRaz na turę: Dobierz 1 kartę\.\n-+\n\[ Efekt Potwora \]\nDobierz 2 karty\.$/)
    assert.equal(r.official,false)
    assert.equal(r.name,'P')
    // struktura z polskimi nagłówkami Pendulum
    assert.deepEqual(r.psct.segments.filter(s=>s.text.trim()).map(s=>[s.text,s.part]),[['[ Efekt Pendulum ]',null],['Raz na turę:','condition'],['Dobierz 1 kartę.','effect'],
      ['----------------------------------------',null],['[ Efekt Potwora ]',null],['Dobierz 2 karty.',null]])
  }finally{await o.close()}
})

test('pamięć podręczna: klucz z kodu, tekstu, języka, modelu i skrótu promptu; zmiana słownika unieważnia wpis',async()=>{
  const c=new TranslationCache(tmp())
  const k={code:1,text:'a',lang:'pl',model:'m',prompt:'h'}
  assert.equal(c.key(k),c.key({...k}))
  for(const ch of [{code:2},{text:'b'},{lang:'de'},{model:'n'},{prompt:'g'}])assert.notEqual(c.key({...k,...ch}),c.key(k),JSON.stringify(ch))
  const o=await fake(()=>answer({text:'Dobierz 1 kartę.'}))
  const dir=tmp(),i18n=join(tmp(),'i18n'),cacheDir=join(dir,'translations')
  cpSync('data/i18n',i18n,{recursive:true})
  try{
    const make=()=>new Translator({base:o.base,clock:fakeClock(),cacheDir,i18nDir:i18n})
    const a=await make().translateCard(DRAW,{lang:'pl'})
    assert.equal(a.cached,false)
    const b=await make().translateCard(DRAW,{lang:'pl'})
    assert.equal(b.cached,true)
    assert.equal(b.text,'Dobierz 1 kartę.')
    assert.equal(o.chats().length,1)
    // inny tekst tej samej karty (np. errata) i inny język: nowe tłumaczenie
    await make().translateCard({...DRAW,text:'Draw 1 card. '},{lang:'pl'})
    assert.equal(o.chats().length,2)
    // zmiana słownika: nowy skrót promptu, stary wpis nie pasuje
    const g=JSON.parse(readFileSync(join(i18n,'pl-glossary.json'),'utf8'))
    g.terms.push({en:'Skip',pl:'Pomiń',src:'test'})
    writeFileSync(join(i18n,'pl-glossary.json'),JSON.stringify(g))
    const t=make()
    assert.notEqual(t.prompt('pl').hash,a.prompt)
    const d=await t.translateCard(DRAW,{lang:'pl'})
    assert.equal(d.cached,false)
    assert.equal(o.chats().length,3)
    assert.equal((await make().translateCard(DRAW,{lang:'pl'})).cached,true)
  }finally{await o.close()}
})

test('błąd kontroli jakości: jedno ponowienie z opisem błędu, potem wynik z flagą „do sprawdzenia”',async()=>{
  let n=0
  const o=await fake(()=>answer({text:n++===0?'Dobierz kartę.':'Dobierz 1 kartę.'}))
  try{
    const r=await new Translator({base:o.base,clock:fakeClock(),cacheDir:tmp()}).translateCard(DRAW,{lang:'pl'})
    assert.equal(r.review,false)
    assert.equal(r.attempts,2)
    assert.equal(r.text,'Dobierz 1 kartę.')
    const second=o.chats()[1].body.messages
    assert.equal(second.at(-2).role,'assistant')
    assert.match(second.at(-1).content,/zgubiona liczba 1/)
  }finally{await o.close()}
  const bad=await fake(()=>answer({text:'Draw kartę.'}))
  try{
    const r=await new Translator({base:bad.base,clock:fakeClock(),cacheDir:tmp()}).translateCard(DRAW,{lang:'pl'})
    assert.equal(bad.chats().length,2)
    assert.equal(r.review,true)
    assert.ok(r.problems.includes('zgubiona liczba 1'))
    assert.ok(r.problems.some(p=>/nieprzetłumaczony termin „Draw”/.test(p)),r.problems.join())
  }finally{await bad.close()}
})

test('ponowienie po błędzie serwera (HTTP 500) z odczekaniem',async()=>{
  let n=0
  const o=await fake(()=>n++===0?{status:500,json:{error:'busy'}}:answer({text:'Dobierz 1 kartę.'}))
  try{
    const clock=fakeClock()
    const r=await new Translator({base:o.base,clock,cacheDir:tmp(),backoff:1234}).translateCard(DRAW,{lang:'pl'})
    assert.equal(r.text,'Dobierz 1 kartę.')
    assert.equal(o.chats().length,2)
    assert.deepEqual(clock.slept,[1234])
  }finally{await o.close()}
  const full=await fake(()=>({status:500,json:{error:'llama-server startup failed: failed to allocate buffer'}}))
  try{
    await assert.rejects(new Translator({base:full.base,clock:fakeClock(),cacheDir:tmp()}).translateCard(DRAW,{lang:'pl'}),
      /Ollama nie mogła uruchomić modelu m:1 \(HTTP 500, prawdopodobnie brak pamięci RAM\/VRAM\)\. Zamknij inne modele albo wybierz mniejszy/)
    assert.equal(full.chats().length,2)
  }finally{await full.close()}
})

test('limit czasu: przerwane zapytanie, jedno ponowienie, potem komunikat po polsku',async()=>{
  const clock=fakeClock()
  const o=await fake(()=>{setImmediate(clock.fire);return 'hang'})
  try{
    const t=new Translator({base:o.base,clock,cacheDir:tmp(),timeout:5000,retries:1})
    await assert.rejects(t.translateCard(DRAW,{lang:'pl'}),/Ollama nie odpowiedziała w ciągu 5 s \(model m:1\)/)
    assert.equal(o.chats().length,2)
  }finally{await o.close()}
})

test('brak Ollamy albo modelu: czytelny komunikat po polsku',async()=>{
  const o=await fake(()=>answer({}))
  const base=o.base
  await o.close()
  const t=new Translator({base,clock:fakeClock(),cacheDir:tmp()})
  await assert.rejects(t.translateCard(DRAW,{lang:'pl'}),e=>/^Nie można połączyć się z Ollamą pod adresem http:\/\/127\.0\.0\.1:\d+ \(ECONNREFUSED\)\. Uruchom Ollamę/.test(e.message))
  const refuse=async()=>{throw new TypeError('fetch failed',{cause:{code:'ECONNREFUSED'}})}
  await assert.rejects(detectOllama({fetch:refuse,env:{TCG_OLLAMA_URL:'http://10.0.0.9:1234'},settings:{},readFile:()=>'Linux',clock:fakeClock()}),
    /^Error: Nie znaleziono Ollamy \(sprawdzone adresy: http:\/\/10\.0\.0\.9:1234, http:\/\/127\.0\.0\.1:11434, http:\/\/localhost:11434\)\. Uruchom Ollamę/)
  const m=await fake(()=>answer({}))
  try{
    await assert.rejects(new Translator({base:m.base,model:'brak:1',clock:fakeClock(),cacheDir:tmp()}).translateCard(DRAW,{lang:'pl'}),
      /^Error: Model „brak:1” nie jest zainstalowany w Ollamie\. Zainstalowane: m:1\./)
  }finally{await m.close()}
})

test('adres Ollamy: zmienna środowiskowa, ustawienie, OLLAMA_HOST, localhost i host Windows w WSL',async()=>{
  assert.equal(normalizeBase('0.0.0.0'),'http://127.0.0.1:11434')
  assert.equal(normalizeBase('http://host:8080/x'),'http://host:8080')
  const files={'/proc/version':'Linux 5.15 microsoft-standard-WSL2','/etc/resolv.conf':'nameserver 172.20.16.1\n',
    '/proc/net/route':'Iface\tDestination\tGateway\neth0\t00000000\t0110A8C0\t0003\neth0\t0010A8C0\t00000000\n'}
  assert.deepEqual(ollamaCandidates({env:{TCG_OLLAMA_URL:'http://a:1',OLLAMA_HOST:'0.0.0.0:11434'},settings:{ollama:'b:2'},readFile:f=>files[f]}),
    ['http://a:1','http://b:2','http://127.0.0.1:11434','http://localhost:11434','http://172.20.16.1:11434','http://192.168.16.1:11434'])
  const seen=[]
  const found=await detectOllama({env:{},settings:{},readFile:f=>files[f],clock:fakeClock(),
    fetch:async url=>{seen.push(url);if(!url.startsWith('http://172.20.16.1'))throw new TypeError('fetch failed');return new Response('{"version":"0.9"}')}})
  assert.deepEqual(found,{base:'http://172.20.16.1:11434',version:'0.9'})
  assert.equal(seen.length,3)
  assert.equal(pickModel([{name:'a',size:1},{name:'b',size:9},{name:'e',size:99,capabilities:['embedding']}]),'b')
  assert.equal(pickModel([{name:'a',size:1},{name:'b',size:9}],'a'),'a')
})

test('język: dowolny kod albo nazwa; oficjalne teksty tylko fr/de/it/pt',()=>{
  assert.deepEqual(language('polski'),{code:'pl',name:'Polish',official:false})
  assert.deepEqual(language('PL'),{code:'pl',name:'Polish',official:false})
  assert.deepEqual(language('de-DE'),{code:'de',name:'German',official:true})
  assert.deepEqual(language('Español'),{code:'es',name:'Spanish',official:false})
  assert.deepEqual(language('Esperanto'),{code:'esperanto',name:'Esperanto',official:false})
  assert.throws(()=>language(''),/Nie podano języka/)
  assert.throws(()=>language('a"\nb'),/Nieprawidłowa nazwa języka/)
  assert.equal(looksEnglish('You can only use this effect of "X" once per turn.'),true)
  assert.equal(looksEnglish('Du kannst diesen Effekt von „X“ nur einmal pro Spielzug verwenden.'),false)
})

test('tekst oficjalny (de) z YGOPRODeck: jedno zapytanie na talię, odstęp między zapytaniami; angielskie resztki tłumaczy model',async()=>{
  const ygo=await fake(({url})=>{
    if(!/^\/api\/v7\/cardinfo\.php\?id=11,12&language=de$/.test(url))return {status:400,json:{error:'x'}}
    return {json:{data:[
      {id:11,name:'Topf',desc:'Ziehe 1 Karte.'},
      {id:12,name:'Drache',desc:'…',pend_desc:'You can destroy this card, and if you do, draw 1 card. You can only use this effect once per turn.',monster_desc:'Ziehe 2 Karten.'}]}}
  })
  const o=await fake(()=>answer({pendulum:'Du kannst diese Karte zerstören, und falls du das tust, ziehe 1 Karte.'}))
  try{
    const clock=fakeClock()
    const t=new Translator({base:o.base,officialBase:ygo.base,clock,cacheDir:tmp(),gap:300})
    const cards=[{code:11,name:'Pot',text:'Draw 1 card.\n\n* The above text is unofficial and describes the card\'s functionality in the OCG.'},{code:12,name:'Dragon',text:'[ Pendulum Effect ]\nYou can destroy this card, and if you do, draw 1 card.\n----------------------------------------\n[ Monster Effect ]\nDraw 2 cards.'}]
    const [a,b]=await t.translateCards(cards,{lang:'de'})
    const q=ygo.calls.find(c=>c.url.startsWith('/api/v7'))
    assert.match(q.headers['user-agent'],/^TCG-Explorer\//)
    assert.equal(ygo.calls.filter(c=>c.url.startsWith('/api/v7')).length,1)
    assert.equal(a.official,true)
    assert.equal(a.text,'Ziehe 1 Karte.')
    assert.equal(a.model,null)
    assert.deepEqual(b.sources,{pendulum:'model',text:'official'})
    assert.equal(b.official,false)
    assert.equal(b.parts.text,'Ziehe 2 Karten.')
    assert.equal(o.chats().length,1)
    assert.deepEqual(Object.keys(JSON.parse(o.chats()[0].body.messages.at(-1).content)),['pendulum'])
    assert.match(o.chats()[0].body.messages[0].content,/into German/)
    // drugie zapytanie do źródła czeka co najmniej gap od pierwszego
    await t.officialTexts([13],'de')
    assert.deepEqual(clock.slept,[300])
  }finally{await o.close();await ygo.close()}
})

test('poprawki po modelu (pl): „ze Talii” → „z Talii”, „z swojej” → „ze swojej”, zaimki małą literą poza początkiem zdania; nazwy w cudzysłowie bez zmian',()=>{
  assert.equal(fixPolish('Dodaj 1 potwora ze Talii do swojej Ręki.'),'Dodaj 1 potwora z Talii do swojej Ręki.')
  assert.equal(fixPolish('Wyślij 1 kartę ze Cmentarza; Ze Talii też.'),'Wyślij 1 kartę z Cmentarza; Z Talii też.')
  assert.equal(fixPolish('dodaj 1 kartę z swojej Talii'),'dodaj 1 kartę ze swojej Talii')
  // „ze Strefy” jest poprawne (zbitka spółgłosek) i zostaje
  assert.equal(fixPolish('ze Strefy Potworów'),'ze Strefy Potworów')
  assert.equal(fixPolish('Jeśli Twój potwór zostanie zniszczony: wybierz jako cel 1 kartę na Twoim Cmentarzu.'),'Jeśli twój potwór zostanie zniszczony: wybierz jako cel 1 kartę na twoim Cmentarzu.')
  assert.equal(fixPolish('Twój potwór zyskuje 500 ATK. Twoja Ręka.\n● Twoje karty'),'Twój potwór zyskuje 500 ATK. Twoja Ręka.\n● Twoje karty')
  assert.equal(fixPolish('Dodaj "Ze Talii Twój" ze Talii; "Twój" Twój'),'Dodaj "Ze Talii Twój" z Talii; "Twój" twój')
  assert.equal(fixPolish('Raz na turę: Dobierz 1 kartę.'),'Raz na turę: Dobierz 1 kartę.')
  const pl=loadPrompt('pl')
  assert.equal(PROMPT_VERSION,3)
  assert.match(pl.system,/Zaimki „ty”, „twój”.*małą literą/)
})

test('model zwraca „ze Talii” i „Twojej”: poprawka trafia do wyniku i pamięci, bez ponowienia',async()=>{
  const o=await fake(()=>answer({text:'Dodaj 1 kartę ze Talii do Twojej Ręki.'}))
  try{
    const t=new Translator({base:o.base,clock:fakeClock(),cacheDir:tmp()})
    const r=await t.translateCard({code:9,name:'S',text:'Add 1 card from your Deck to your hand.'},{lang:'pl'})
    assert.equal(r.parts.text,'Dodaj 1 kartę z Talii do twojej Ręki.')
    assert.equal(o.chats().length,1)
    // inne języki bez poprawek polskich
    const d=await new Translator({base:o.base,clock:fakeClock(),cacheDir:tmp(),official:false}).translateCard({code:9,name:'S',text:'Add 1 card.'},{lang:'cs'})
    assert.equal(d.parts.text,'Dodaj 1 kartę ze Talii do Twojej Ręki.')
  }finally{await o.close()}
})

// ───── Tłumaczenie z podziałem PSCT (znaczniki ⟦W1⟧, ⟦K2⟧, ⟦E3⟧, ⟦T4⟧; wewnątrz ⟦C⟧ cel, ⟦L⟧ łącznik, ⟦O⟧ inne wyróżnienie) ─────
const SILVY_PL='⟦W1⟧Jeśli ta karta zostanie Przyzwana Normalnie lub Specjalnie:⟦/W1⟧ ⟦E2⟧Możesz dodać 1 Zaklęcie/Pułapkę "White Forest" ze swojej Talii do swojej Ręki.⟦/E2⟧\n'+
  '⟦W3⟧Jeśli ta karta jest na twoim Cmentarzu ⟦O⟧(Szybki Efekt)⟦/O⟧:⟦/W3⟧ ⟦K4⟧Możesz ⟦C⟧wybrać jako cel 1 Potwora Synchro "White Forest", którego kontrolujesz lub który jest na twoim Cmentarzu⟦/C⟧;⟦/K4⟧ '+
  '⟦E5⟧przywróć go do Extra Decku, ⟦L⟧a jeśli to zrobisz,⟦/L⟧ Przyzwij Specjalnie tę kartę, ale zaneguj jej efekty.⟦/E5⟧\n'+
  '⟦T6⟧Możesz użyć każdego efektu "Silvy of the White Forest" tylko raz na turę.⟦/T6⟧'
const silvy=()=>{const c=cardOf(98385955);return {code:c.code,name:c.name,text:c.text,type:c.type}}
// Każdy blok: rodzaj, kategorie i kolejność części segmentów z tekstem (bez powtórzeń).
const shape=r=>r.blocks.map(b=>[b.kind,b.cats.join(),r.segments.filter(s=>s.effect===b.id&&s.text.trim()).map(s=>s.part||'-').filter((p,i,a)=>p!==a[i-1]).join('>')])
const withCat=(r,k)=>r.psct.segments.filter(s=>s.cats.includes(k)).map(s=>s.text)

test('PSCT w tłumaczeniu: Silvy of the White Forest idzie do modelu ze znacznikami, wynik ma 3 bloki i te same typy segmentów co oryginał',async()=>{
  const c=silvy()
  const o=await fake(()=>answer({text:SILVY_PL}))
  try{
    const t=new Translator({base:o.base,clock:fakeClock(),cacheDir:tmp()})
    const r=await t.translateCard(c,{lang:'pl'})
    assert.equal(JSON.parse(o.chats()[0].body.messages.at(-1).content).text,
      '⟦W1⟧If this card is Normal or Special Summoned:⟦/W1⟧ ⟦E2⟧You can add 1 "White Forest" Spell/Trap from your Deck to your hand.⟦/E2⟧\n'+
      '⟦W3⟧If this card is in your GY ⟦O⟧(Quick Effect)⟦/O⟧:⟦/W3⟧ ⟦K4⟧You can ⟦C⟧target 1 "White Forest" Synchro Monster you control or in your GY⟦/C⟧;⟦/K4⟧ '+
      '⟦E5⟧return it to the Extra Deck, ⟦L⟧and if you do,⟦/L⟧ Special Summon this card, but negate its effects.⟦/E5⟧\n'+
      '⟦T6⟧You can only use each effect of "Silvy of the White Forest" once per turn.⟦/T6⟧')
    assert.equal(o.chats().length,1)
    assert.equal(r.review,false,r.problems.join('; '))
    assert.equal(r.psctFailed,undefined)
    const orig=parsePsct(c.text,c.type)
    assert.equal(r.psct.blocks.filter(b=>b.kind==='effect').length,3)
    assert.deepEqual(shape(r.psct),shape(orig))
    assert.deepEqual(shape(r.psct).map(b=>b[2]),['condition>effect','condition>cost>effect','-'])
    assert.deepEqual(withCat(r,'target'),['wybrać jako cel 1 Potwora Synchro "White Forest", którego kontrolujesz lub który jest na twoim Cmentarzu'])
    assert.deepEqual(withCat(r,'conj'),['a jeśli to zrobisz,'])
    assert.deepEqual(withCat(r,'quick'),['(Szybki Efekt)'])
    assert.deepEqual(withCat(r,'trigger'),['Jeśli ta karta zostanie Przyzwana Normalnie lub Specjalnie:'])
    assert.match(withCat(r,'hopt').join(''),/^Możesz użyć każdego efektu "Silvy of the White Forest" tylko raz na turę\.$/)
    // zwykły tekst: części bez znaczników z oryginalnymi odstępami (jeden akapit jak w oryginale)
    assert.equal(r.text,stripMarks(SILVY_PL).replaceAll('\n',' '))
    assert.equal(r.psct.segments.map(s=>s.text).join(''),r.text)
    // z pamięci podręcznej ta sama struktura, a strona ją przyjmuje
    const again=await t.translateCard(c,{lang:'pl'})
    assert.equal(again.cached,true)
    assert.deepEqual(again.psct,r.psct)
    assert.deepEqual(shape(trPsctView(t.stored(c,{lang:'pl'}))),shape(orig))
  }finally{await o.close()}
})

test('PSCT w tłumaczeniu: zgubiony, a potem zamieniony znacznik → jedno ponowienie z opisem błędu, potem zwykły tekst z flagą „do sprawdzenia”',async()=>{
  const lost=SILVY_PL.replace('⟦/E5⟧',''),swapped=SILVY_PL.replace('⟦K4⟧','⟦E4⟧').replace('⟦/K4⟧','⟦/E4⟧')
  let n=0
  const o=await fake(()=>answer({text:n++===0?lost:swapped}))
  try{
    const r=await new Translator({base:o.base,clock:fakeClock(),cacheDir:tmp()}).translateCard(silvy(),{lang:'pl'})
    assert.equal(o.chats().length,2)
    const fix=o.chats()[1].body.messages.at(-1).content
    assert.match(fix,/znaczniki PSCT: brak znacznika ⟦\/E5⟧/)
    assert.match(fix,/dokładnie tymi samymi znacznikami ⟦…⟧ w tej samej liczbie i kolejności/)
    assert.equal(r.attempts,2)
    assert.equal(r.review,true)
    assert.equal(r.psct,undefined)
    assert.equal(r.psctFailed,true)
    assert.ok(r.problems.includes('podział PSCT nie powiódł się (znacznik ⟦E4⟧ zamiast ⟦K4⟧)'),r.problems.join('; '))
    assert.equal(r.text,stripMarks(SILVY_PL).replaceAll('\n',' '))
    assert.equal(trPsctView(r),null)
  }finally{await o.close()}
  // po ponowieniu poprawne znaczniki: struktura zostaje
  let m=0
  const ok=await fake(()=>answer({text:m++===0?lost:SILVY_PL}))
  try{
    const r=await new Translator({base:ok.base,clock:fakeClock(),cacheDir:tmp()}).translateCard(silvy(),{lang:'pl'})
    assert.deepEqual([ok.chats().length,r.attempts,r.review,r.psct.blocks.length],[2,2,false,3])
  }finally{await ok.close()}
})

test('PSCT w tłumaczeniu: zgubione wyróżnienie celu → ponowienie, potem części bez tego wyróżnienia (bez flagi)',async()=>{
  const bare=SILVY_PL.replace('⟦C⟧','').replace('⟦/C⟧','')
  const o=await fake(()=>answer({text:bare}))
  try{
    const r=await new Translator({base:o.base,clock:fakeClock(),cacheDir:tmp()}).translateCard(silvy(),{lang:'pl'})
    assert.equal(o.chats().length,2)
    assert.match(o.chats()[1].body.messages.at(-1).content,/wyróżnienia w ⟦K4⟧: brak znacznika ⟦C⟧/)
    assert.equal(r.review,false,r.problems.join('; '))
    assert.deepEqual(r.psctNotes,['wyróżnienia w ⟦K4⟧: brak znacznika ⟦C⟧'])
    assert.deepEqual(withCat(r,'target'),[])
    assert.deepEqual(withCat(r,'conj'),['a jeśli to zrobisz,'])
  }finally{await o.close()}
})

test('PSCT w tłumaczeniu: przykład few-shot ze znacznikami to dokładnie podział parsera (Effect Veiler) i przechodzi kontrolę; zasady znaczników w obu promptach',()=>{
  const pl=loadPrompt('pl'),marked=pl.examples.filter(x=>x.marked)
  assert.equal(marked.length,1)
  const c=cardOf(marked[0].code),plan=psctPlan(c.text,c.type)
  assert.equal(marked[0].input.text,plan.fields.text.input)
  assert.deepEqual(psctJudge(plan,marked[0].input,marked[0].output,pl.glossary).problems,[])
  assert.match(pl.system,/⟦W1⟧…⟦\/W1⟧ warunek/)
  assert.match(loadPrompt('de').system,/⟦W1⟧…⟦\/W1⟧ activation condition/)
  assert.match(loadPrompt('de').system,/translated into German with exactly these markers/)
})

test('PSCT w tłumaczeniu: stary wpis bez struktury (poprzedni prompt) dalej się wyświetla jako zwykły tekst; wpis bieżącego promptu ma pierwszeństwo',()=>{
  const c=silvy(),t=new Translator({base:'http://127.0.0.1:9',clock:fakeClock(),cacheDir:tmp()})
  const old={code:c.code,name:c.name,lang:'pl',language:'Polish',model:'m:1',parts:{text:'Stary tekst.'},kind:'effect',note:null,text:'Stary tekst.',
    sources:{text:'model'},official:false,review:false,problems:[],attempts:1,prompt:'poprzedni'}
  t.cache.set('pl',c.code,'a'.repeat(64),{at:5,src:sourceHash(c),names:false,result:old})
  const got=t.stored(c,{lang:'pl'})
  assert.equal(got.text,'Stary tekst.')
  assert.equal(trPsctView(got),null)
  const cur={...old,text:'Nowy.',prompt:t.prompt('pl').hash,psct:{segments:[{text:'Nowy.',part:'effect',cats:[],effect:0}],blocks:[{id:0,kind:'effect',cats:[],parts:['effect']}],legacy:false,speed:null}}
  t.cache.set('pl',c.code,'b'.repeat(64),{at:1,src:sourceHash(c),names:false,result:cur})
  assert.equal(t.stored(c,{lang:'pl'}).text,'Nowy.')
  // inny tekst karty (errata): żaden wpis nie pasuje
  assert.equal(t.stored({...c,text:c.text+' '},{lang:'pl'}),null)
})

test('Eksporty używane przez ygo-ai (checkParts, fixPolish, Translator#cacheKey, TranslationCache#set) działają jak dotąd na zwykłym tekście',()=>{
  const pl=loadPrompt('pl')
  assert.deepEqual(checkParts({text:'Draw 1 card.'},{text:'Dobierz 1 kartę.'},pl.glossary),[])
  assert.deepEqual(checkParts({text:'Draw 1 card.'},{text:'Dobierz kartę.'},pl.glossary),['zgubiona liczba 1'])
  assert.equal(fixPolish('Dodaj 1 kartę ze Talii do Twojej Ręki.'),'Dodaj 1 kartę z Talii do twojej Ręki.')
  // znaczniki są przezroczyste dla zaimków: po dwukropku mała litera, na początku zdania wielka
  assert.equal(fixPolish('⟦W1⟧Raz na turę:⟦/W1⟧ ⟦E2⟧Twój potwór zyskuje 500 ATK.⟦/E2⟧ ⟦T3⟧Twoje karty.⟦/T3⟧'),
    '⟦W1⟧Raz na turę:⟦/W1⟧ ⟦E2⟧twój potwór zyskuje 500 ATK.⟦/E2⟧ ⟦T3⟧Twoje karty.⟦/T3⟧')
  const c=silvy(),t=new Translator({base:'http://127.0.0.1:9',clock:fakeClock(),cacheDir:tmp()})
  const key=t.cacheKey(c,'pl','chatgpt',pl.hash)
  assert.match(key,/^[0-9a-f]{64}$/)
  assert.equal(key,t.cacheKey({code:c.code,name:c.name,text:c.text},'pl','chatgpt',pl.hash))
  const result={code:c.code,name:c.name,lang:'pl',model:'chatgpt',parts:{text:'Tekst.'},text:'Tekst.',sources:{text:'model'},official:false,review:false,problems:[],prompt:pl.hash}
  t.cache.set('pl',c.code,key,{at:1,src:sourceHash(c),names:false,result})
  assert.equal(t.cache.get('pl',c.code,key).result.text,'Tekst.')
  // wpis zapisany przez ygo-ai (bez struktury PSCT) wyświetla się jako zwykły tekst
  assert.equal(t.stored(c,{lang:'pl'}).text,'Tekst.')
  assert.equal(trPsctView(t.stored(c,{lang:'pl'})),null)
  // zasady sprzed opisu formatu (ygo-ai pokazuje je jako „rules”) nie mówią o znacznikach
  for(const L of ['pl','de'])assert.doesNotMatch(loadPrompt(L).system.split('\n\nInput: a JSON object')[0],/⟦/)
})
