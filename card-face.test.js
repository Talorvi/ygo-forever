import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {card,parse} from './cards.js'
import {parsePsct} from './psct.js'
import {createTraining} from './simulator.js'
import {c2Prefs,c2PrefsText,c2Face,c2Text,c2Limit,c2Runs,C2_KEY} from './card-face.js'

const page=id=>{const c=card(id);return {...c,race:Number(c.race)}}
const face=id=>{const c=card(id);return c2Face(page(id),{scale:[c.lscale,c.rscale],markers:c.link_marker})}
const view=(id,off)=>{const c=card(id);return c2Text(parsePsct(c.text,c.type),c.type,off)}
const effects=t=>t.sections.flatMap(s=>s.items.filter(i=>i.type==='effect'))
const rowText=i=>i.rows.map(r=>r.segs.map(s=>s.text).join('')).join(' ')
// Słowa tekstu z widoku karty (efekty z punktami, zwykłe zdania, pełne zdania limitów) i z oryginału bez nagłówków [ … ], kresek i znaków ●.
function words(t){
 const out=[]
 const item=i=>{if(i.type!=='effect'){out.push(i.text);return}out.push(rowText(i));i.sub.forEach(item)}
 for(const s of t.sections){s.items.forEach(item);for(const l of s.limits)out.push(l.full)}
 return out.join(' ').split(/\s+/).filter(Boolean).sort()
}
const source=text=>text.split(/\r?\n/).filter(l=>!/^\s*\[.*\]\s*$/.test(l)&&!/^-{5,}$/.test(l.trim())).join(' ').replace(/[●•]/g,' ').split(/\s+/).filter(Boolean).sort()

test('Nowy wygląd karty: przełącznik domyślnie wyłączony, wariant B (jak na koncepcji), zapis z wariantem (A / B / C), stary zapis wraca do B',()=>{
 assert.equal(C2_KEY,'tcg15.card2')
 assert.deepEqual(c2Prefs(null),{on:false,variant:'B'})
 assert.deepEqual(c2Prefs('{zły json'),{on:false,variant:'B'})
 assert.deepEqual(c2Prefs('{"on":"tak","variant":"Z","v":3}'),{on:false,variant:'B'})
 for(const v of ['A','B','C'])assert.deepEqual(c2Prefs(c2PrefsText({on:true,variant:v})),{on:true,variant:v})
 assert.deepEqual(c2Prefs('{"v":3,"on":true,"variant":"D"}'),{on:true,variant:'B'})
 // zapis sprzed stałego układu (domyślnie A, z „Pokaż całość”): przełącznik zostaje, wariant wraca do domyślnego B
 assert.deepEqual(c2Prefs('{"on":true,"variant":"A","open":true}'),{on:true,variant:'B'})
 assert.ok(!c2PrefsText({on:true,variant:'A',open:true}).includes('open'))
})

test('Nowy wygląd karty: słownik kluczowych czynności (pogrubione) po angielsku i po polsku, także przez nazwę w cudzysłowie',()=>{
 const acts=t=>c2Runs(t).filter(r=>r.k==='act').map(r=>r.t)
 assert.deepEqual(acts('During your Main Phase: You can destroy 1 "Memento" monster you control, and send any number of "Memento" monsters from your Deck to the GY.'),['destroy','send'])
 assert.deepEqual(acts('You can Special Summon this card. Draw 1 card. Add 1 "Memento" monster from your Deck to your hand. Banish this card; negate the activation.'),['Special Summon','Draw 1 card','Add','Banish','negate'])
 assert.deepEqual(acts('Możesz Przyzwać Specjalnie tę kartę. Możesz zniszczyć 1 potwora i wyślij dowolną liczbę. Dodaj 1 potwora „Memento” z Talii do ręki. Wygnaj tę kartę; zaneguj aktywację i dobierz 1 kartę.'),
  ['Przyzwać Specjalnie','zniszczyć','wyślij','Dodaj','Wygnaj','zaneguj','dobierz 1 kartę'])
 // „dodaj” bez ręki (np. ATK) i słowa zawierające czynność w środku nie są pogrubione; nazwa w cudzysłowie zostaje nazwą
 assert.deepEqual(acts('Dodaj 500 ATK. Undestroyable "Destroy Dragon" adds nothing.'),[])
 // imiesłowy nie są czynnością
 assert.deepEqual(acts('the destroyed monster was Special Summoned; suma Poziomów zniszczonego potwora, karta przyzwana specjalnie, wygnana'),[])
 // tekst nie ginie: kawałki składają się z powrotem w ten sam tekst
 const t='Jeśli ta karta zostanie zniszczona: dodaj 1 „Memento” z Talii do ręki, potem odrzuć 1 kartę.'
 assert.equal(c2Runs(t).map(r=>r.t).join(''),t)
})

test('Nowy wygląd karty: potwór z efektem (Mementotlan Tatsunootoshigo) — ramka, atrybut, ★5, typ, ATK / DEF, numerowane efekty i limit w stopce',()=>{
 const f=face(81677154)
 assert.deepEqual([f.frame,f.pend,f.name,f.attr.key,f.attr.glyph,f.stat.text,f.stat.label,f.type],['effect',false,'Mementotlan Tatsunootoshigo','EARTH','地','★5','Poziom 5','Beast / Efekt'])
 assert.deepEqual(f.foot,{atk:'1350',def:'1600'})
 const t=view(81677154),e=effects(t)
 assert.deepEqual(e.map(i=>i.n),[1,2])
 assert.deepEqual(e[1].rows.map(r=>r.part),['condition','effect'])
 assert.match(rowText(e[1]),/^During your Main Phase: You can destroy 1 "Memento" monster/)
 assert.deepEqual(t.sections[0].limits.map(l=>[l.hard,l.text]),[[true,'1× na turę · każdy efekt']])
 assert.match(t.sections[0].limits[0].full,/^You can only use each effect of "Mementotlan Tatsunootoshigo" once per turn\.$/)
 assert.deepEqual(words(t),source(card(81677154).text))
 // nazwy w cudzysłowie i liczby jako osobne kawałki
 assert.deepEqual(c2Runs('destroy 1 "Memento" monster'),[{t:'destroy',k:'act'},{t:' ',k:null},{t:'1',k:'num'},{t:' ',k:null},{t:'"Memento"',k:'name'},{t:' monster',k:null}])
 // legenda PSCT: wyłączone części i limity działają też w nowym widoku
 const off=view(81677154,new Set(['condition','hopt']))
 assert.ok(effects(off).every(i=>i.rows.every(r=>r.part!=='condition')))
 assert.equal(off.sections[0].limits.length,0)
 assert.ok(effects(off).some(i=>/once per turn/.test(rowText(i))))
})

test('Nowy wygląd karty: tłumaczenie ChatGPT ze strukturą PSCT (wpis jak w pamięci użytkownika) daje te same bloki po polsku',()=>{
 const psct={segments:[{text:'Jeśli nie kontrolujesz żadnych odkrytych potworów innych niż potwory "Memento":',part:'condition',cats:['trigger'],effect:0},{text:' ',part:null,cats:[],effect:0},
  {text:'Możesz Przyzwać Specjalnie tę kartę ze swojej Ręki.',part:'effect',cats:[],effect:0},{text:' ',part:null,cats:[],effect:0},
  {text:'Podczas swojej Fazy Głównej:',part:'condition',cats:[],effect:1},{text:' ',part:null,cats:[],effect:1},{text:'Możesz zniszczyć 1 potwora "Memento", którego kontrolujesz, ',part:'effect',cats:[],effect:1},
  {text:'i',part:'effect',cats:['conj'],effect:1},{text:' wyślij dowolną liczbę potworów "Memento" ze swojej Talii na Cmentarz.',part:'effect',cats:[],effect:1},{text:' ',part:null,cats:[],effect:1},
  {text:'Możesz użyć każdego efektu "Mementotlan Tatsunootoshigo" tylko raz na turę.',part:null,cats:['hopt'],effect:2}],
  blocks:[{id:0,kind:'effect',cats:['trigger'],parts:['condition','effect']},{id:1,kind:'effect',cats:['conj'],parts:['condition','effect']},{id:2,kind:'effect',cats:['hopt'],parts:[]}]}
 const t=c2Text(psct,card(81677154).type),e=effects(t)
 assert.deepEqual(e.map(i=>[i.n,i.kind]),[[1,'trigger'],[2,'ignition']])
 assert.deepEqual(t.sections[0].limits.map(l=>l.text),['1× na turę · każdy efekt'])
 assert.ok(e[1].rows[1].segs.some(s=>s.text==='i'&&s.cats.includes('conj')))
 assert.equal(c2Limit('Możesz aktywować tylko 1 „Memento” na turę.').text,'1× na turę · 1 aktywacja')
 assert.equal(c2Limit('You can only use this effect of "X" once per Duel.').text,'1× na pojedynek · ten efekt')
 assert.equal(c2Limit('Twice per turn').text,'2× na turę')
})

test('Nowy wygląd karty: zaklęcie, pułapka, Xyz, Link, Pendulum i karta z długim tekstem',()=>{
 // Spell: Quick-Play, bez statystyk, aktywacje jako ▶
 const spell=face(80722024)
 assert.deepEqual([spell.frame,spell.attr.glyph,spell.type,spell.stat,spell.foot],['spell','魔','Zaklęcie Szybkie',null,null])
 const st=view(80722024)
 assert.equal(st.speed,'quickplay')
 assert.ok(effects(st).every(i=>i.kind==='activate'||i.kind==null))
 assert.deepEqual(words(st),source(card(80722024).text))
 // Trap: Counter Trap, Spell Speed 3, punkty ● pod zdaniem nadrzędnym
 const trap=face(78114463),tt=view(78114463)
 assert.deepEqual([trap.frame,trap.attr.glyph,trap.type],['trap','罠','Kontrpułapka'])
 assert.equal(tt.speed,'counter')
 assert.ok(effects(tt).some(i=>i.sub.length>=2&&i.sub.every(s=>s.bullet)))
 assert.deepEqual(words(tt),source(card(78114463).text))
 // zdanie bez rodzaju efektu (aktywacja z ręki) nie dostaje numeru, więc jedyny efekt Infinite Impermanence też nie
 assert.deepEqual(effects(view(10045474)).map(i=>[i.kind,i.n]),[['activate',null],[null,null]])
 // Xyz: ranga zamiast gwiazdek, materiały bez numeru, punkty pod zdaniem-limitem numerowane jako efekty
 const xyz=face(8165596),xt=view(8165596)
 assert.deepEqual([xyz.frame,xyz.stat.text,xyz.type],['xyz','Ranga 8','Warrior / Xyz / Efekt'])
 assert.deepEqual(effects(xt).map(i=>[i.kind,i.n]),[['materials',null],['continuous',1],['quick',2],['quick',3]])
 assert.equal(xt.sections[0].limits[0].text,'1× na turę · każdy z efektów niżej')
 assert.deepEqual(words(xt),source(card(8165596).text))
 // Link: LINK-2, bez DEF, strzałki z link_marker
 const link=face(67680512)
 assert.deepEqual([link.frame,link.stat.text,link.foot.atk,link.foot.def,link.foot.link],['link','LINK-2','1800',null,2])
 assert.deepEqual(link.foot.arrows.filter(a=>a.on).map(a=>a.where),['góra','dół'])
 assert.deepEqual(words(view(67680512)),source(card(67680512).text))
 // Pendulum + długi tekst (984 znaki): osobna sekcja Pendulum ze skalą, numeracja od nowa w każdej sekcji
 const pend=face(70488851),pt=view(70488851)
 assert.deepEqual([pend.pend,pend.scale,pend.stat.text],[true,{l:11,r:11},'★12'])
 assert.deepEqual(pt.sections.map(s=>s.key),['pendulum','main'])
 assert.deepEqual(effects({sections:[pt.sections[1]]}).filter(i=>i.n).map(i=>i.n),[1,2,3])
 assert.ok(card(70488851).text.length>900)
 assert.deepEqual(words(pt),source(card(70488851).text))
 // potwór zwykły: tekst fabularny bez numeru
 const normal=c2Text(parsePsct(card(43096270).text,card(43096270).type),card(43096270).type)
 assert.deepEqual(normal.sections[0].items.map(i=>i.type),['flavor'])
 assert.equal(face(43096270).frame,'normal')
})

test('Nowy wygląd karty: każda karta z talii Memento, Unchained i Ars Magna zachowuje cały tekst',()=>{
 let n=0
 for(const f of ['memento.ydk','unchained.ydk','ars-magna.ydk']){
   const d=parse(readFileSync(f,'utf8'))
   for(const id of new Set([...d.main,...d.extra,...d.side])){
     const c=card(id)
     if(!c?.text)continue
     assert.deepEqual(words(view(id)),source(c.text),c.name)
     assert.equal(face(id).hidden,false)
     n++
   }
 }
 assert.ok(n>60,'za mało kart: '+n)
})

test('Wyciek: zakryta karta rywala w nowym wyglądzie to sam rewers bez nazwy, typu i tekstu',()=>{
 for(const x of [undefined,null,{},{hidden:true,...page(81677154)}])
   assert.deepEqual(c2Face(x),{hidden:true,label:'Karta bez danych (rewers)'})
 // Trening z AI: zakryta karta w ręce AI ma w danych strony kod 0, więc panel nie ma czego pokazać
 const demo=parse(readFileSync('demo.ydk','utf8')),toon=parse(readFileSync('toon.ydk','utf8'))
 const game=createTraining({ai:demo,player:toon,seed:7,library:[],turns:1,first:'player'})
 let checked=0
 try{
   let state=game.begin()
   for(let n=0;n<40&&state.status!=='handed'&&state.status!=='unsupported';n++){
     const v=game.view(),hand=game.peek()?.hand||[]
     v.ai.cards?.forEach((code,i)=>{
       if(code)return
       const shown=c2Face(code?page(code):undefined),json=JSON.stringify(shown)
       assert.equal(shown.hidden,true)
       if(hand[i]&&card(hand[i]))assert.ok(!json.includes(card(hand[i]).name),'nazwa ukrytej karty AI w rewersie')
       checked++
     })
     state=state.status==='reaction'?game.answer((state.options.find(o=>o.pass)??state.options[0]).id,true):game.step(true)
   }
 }finally{game.close()}
 assert.ok(checked>3,'za mało ukrytych kart: '+checked)
 // panel nowego wyglądu dostaje kod tylko z cardPanel (te same wywołania co dotąd: karty jawne)
 const ui=readFileSync('studio-card2.js','utf8'),all=['studio-view.js','studio-app.js','studio-train.js','studio-manual.js','studio-duel.js','studio-editor.js'].map(f=>readFileSync(f,'utf8')).join('\n')
 assert.deepEqual(all.match(/card2Panel\(/g),['card2Panel('])
 assert.match(all,/if\(c2Pref\.on\)return card2Panel\(parent,id,roomy,used\)/)
 assert.deepEqual(ui.match(/'translate-get'|desktopAPI\(/g),null)
 assert.match(ui,/trAsk\(\[id\],trAllowed\(\)\)/)
})

const OLD_PANEL=`function cardPanel(parent,id,roomy,used){
 parent.replaceChildren()
 const x=cardOf(id)
 el(parent,'span','KARTA · ID '+id,'tag')
 trHeading(parent,id,x)
 if(statNote)el(parent,'p',statNote,'statnote')
 const top=el(parent,'div',null,'cardtop'+(roomy?' roomy':''))
 const src=cardImage(id,true)
 const face=el(top,'div',null,'cardface tile')
 face.style.setProperty('--tile',tileKind(x)[1])
 tileFace(face,id,true)
 if(!src){el(face,'i',tileKind(x)[0]);el(face,'strong',nm(id))}
 const side=el(top,'div',null,'cardside')
 if(window.tcgToken&&!photos.has(id)&&(!art.full.has(id)||!art.cropped.has(id)&&!art.illustrations.has(id))){
   const note=el(side,'p',art.full.has(id)?'Na arenie używany jest fragment karty.':art.small.has(id)?'Podgląd z małego obrazka.':'Brak obrazka tej karty na dysku.','muted')
   button(side,art.full.has(id)?'Pobierz ilustrację na arenę':'Pobierz obrazek tej karty',e=>{e.target.disabled=true;artOne(id,note)}).title='Pobiera obrazek karty i ilustrację z YGOPRODeck na ten komputer'
 }else if(!src){
   if(tab===TRAIN_TAB)button(side,'Wczytaj grafiki z dysku',trainArt,'plain')
   else el(side,'p','Schematyczny kafelek. Grafiki wczytasz w „Obrazki kart”.','muted')
 }
 if(x)arenaControls(side,id,x)
 trCardText(parent,id,x,p=>psctText(p,x,used),(p,data,lang)=>psctText(p,x,used,data,trPsctLabels(lang)))
 psctLegend(parent)
}`
test('Przełącznik wyłączony: klasyczny panel z dynamicznym nagłówkiem, budowanie strony bez sieci i bez node:*',()=>{
 const view=readFileSync('studio-view.js','utf8').replaceAll('\r\n','\n')
 const now=view.slice(view.indexOf('function cardPanel('),view.indexOf('\n}\n',view.indexOf('function cardPanel('))+2)
 const lines=now.split('\n')
 // dokładnie dwie nowe linie: wyjście do nowego wyglądu, gdy przełącznik jest włączony, i sam przełącznik pod nagłówkiem
 assert.equal(lines[2],' if(c2Pref.on)return card2Panel(parent,id,roomy,used)')
 assert.equal(lines[5],' card2Switch(parent,id,roomy,used)')
 assert.equal(lines.filter((l,i)=>i!==2&&i!==5).join('\n'),OLD_PANEL)
 // studio.html: oba moduły w pakiecie strony, skale Pendulum z bazy; moduły bez node:* i bez zasobów z sieci
 const build=readFileSync('studio-build.js','utf8'),tpl=readFileSync('studio-page.html','utf8')
 assert.match(build,/read\('card-face\.js'\)\.replace\(\/\^import \.\*\$\/gm,''\)/)
 assert.match(build,/read\('studio-card2\.js'\)/)
 assert.match(build,/'\/\*SCALES\*\/'/)
 assert.match(tpl,/<script id="scales" type="application\/json">\/\*SCALES\*\/<\/script>/)
 for(const f of ['card-face.js','studio-card2.js']){
   const js=readFileSync(f,'utf8')
   assert.ok(!/from 'node:|import\(/.test(js),f)
   assert.ok(!/https?:\/\//.test(js),f)
 }
 const css=readFileSync('studio.css','utf8'),c2=css.slice(css.indexOf('/* Nowy wygląd karty'))
 assert.ok(c2.length>1000&&!/@import|@font-face|url\(/.test(c2))
})

test('Card type follows the displayed language, including original fallback',async()=>{
 const {c2Language}=await import('./card-face.js')
 const spell=c2Face(page(75500286)),monster=c2Face(page(73819701))
 assert.equal(c2Language(spell,'en').type,'Normal Spell')
 assert.equal(c2Language(spell,'pl').type,'Zaklęcie Normalne')
 assert.equal(c2Language(monster,'en').type,'Dragon / Effect')
 assert.equal(c2Language(monster,'pl').type,'Smok / Efekt')
 assert.equal(c2Language(spell,'fr').type,'Magie Normale')
 assert.equal(c2Language(monster,'en').stat.label,'Level 4')
})
