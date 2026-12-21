import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
import {card,parse} from './cards.js'
import {parsePsct} from './psct.js'
import {c2Face,c2Text} from './card-face.js'
import {atKind,atFrame,atMeasure,atFitSize,AT_NUMPAD,AT_BOX,AT_TEXT_MAX,AT_PEND_MAX,AT_READ_PX,AT_FIT_MIN,AT_FIT_STEP,AT_W,AT_H} from './card-atelier.js'

const page=id=>{const c=card(id);return {...c,race:Number(c.race)}}
const face=id=>{const c=card(id);return c2Face(page(id),{scale:[c.lscale,c.rscale],markers:c.link_marker})}
// Ramka jak w studio-card2.js (c2Fit): c2Face → atKind → atFrame (stały układ AT_BOX, bez wysokości tekstu).
function frame(id,{live=null,uid='t'+id}={}){
 const f=face(id),k=atKind(f,card(id).type)
 const svg=atFrame({uid,k,name:f.name,attr:f.attr?.key,attrLabel:f.attr?.key,level:f.stat?.n,arrows:(f.foot?.arrows||[]).filter(a=>a.on).map(a=>AT_NUMPAD[a.bit]),
  scale:f.scale,atk:f.foot?.atk,def:f.foot?.def,link:f.foot?.link,category:f.type,live})
 return {f,k,svg,all:svg.base+svg.top}
}
const count=(s,part)=>s.split(part).length-1
const rect=b=>'<rect x="'+b.x+'" y="'+b.y+'" width="'+b.w+'" height="'+b.h+'"'
// Każdy url(#…) wskazuje gradient z tej samej warstwy, a wszystkie identyfikatory mają przedrostek karty.
function ids(svg,prefix){
 const defined=new Set([...svg.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]))
 assert.ok(defined.size>5)
 for(const id of defined)assert.ok(id.startsWith(prefix),id)
 for(const [,ref] of svg.matchAll(/url\(#([^)]+)\)/g))assert.ok(defined.has(ref),'brak '+ref)
}
// Bez obrazków (skanów kart z archiwum), odnośników, skryptów i adresów sieciowych poza przestrzenią nazw SVG.
function safe(svg){
 assert.ok(!/<image|href=|data:|<script|<foreignObject|\son\w+=/i.test(svg))
 assert.deepEqual([...svg.matchAll(/https?:\/\/[^"]+/g)].map(m=>m[0]).filter(u=>u!=='http://www.w3.org/2000/svg'),[])
}

test('Atelier: potwór z efektem (Mementotlan Tatsunootoshigo) — pasek nazwy w DM Sans, ZIEMIA, 5 gwiazdek, typ i ATK / DEF',()=>{
 const {k,svg,all}=frame(81677154)
 assert.deepEqual(k,{base:'effect',group:'monster',monster:true,pend:false,rank:false,link:false,icon:null})
 assert.match(svg.top,/class="at-name"[^>]*font-family="DM Sans, sans-serif"[^>]*font-weight="700"[^>]*>Mementotlan&#160;Tatsunootoshigo</)
 assert.match(svg.top,/>EARTH<\/text>/)
 assert.match(svg.top,/>地<\/text>/)
 assert.equal(count(svg.top,'fill="#7f240e"'),5)
 assert.match(svg.top,/\[&#160;BEAST&#160;\/&#160;EFEKT&#160;\]/)
 assert.match(svg.top,/ATK&#160;\/&#160;1350&#160;&#160;&#160;&#160;DEF&#160;\/&#160;1600/)
 // ilustracja w stałym prostokącie, gwiazdki obok typu potwora pod ilustracją
 assert.ok(svg.base.includes(rect(AT_BOX.art)+' fill="#130f14"'))
 const stars=[...svg.top.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)" r="[\d.]+" fill="#7f240e"/g)].map(m=>[+m[1],+m[2]])
 assert.ok(stars.every(([x,y])=>x>AT_W/2&&x<AT_BOX.text.x+AT_BOX.text.w&&y===AT_BOX.paper.y+16))
 ids(svg.base,'t81677154b-');ids(svg.top,'t81677154t-');safe(all)
})

test('Atelier: zaklęcie szybkie i kontrpułapka — ikona w prawym górnym rogu ilustracji, klejnot 魔 / 罠, papier w barwie rodzaju, bez ATK / DEF',()=>{
 const spell=frame(80722024)
 assert.deepEqual([spell.k.group,spell.k.icon],['spell','quick'])
 assert.ok(spell.svg.top.includes('M5-18L-12 2H-2L-6 18 12-4H3Z'))
 assert.ok(spell.svg.top.includes('<g transform="translate('+(AT_BOX.art.x+AT_BOX.art.w-36)+' '+(AT_BOX.art.y+36)+')"><circle cx="0" cy="0" r="22"'))
 assert.match(spell.svg.top,/>SPELL<\/text>/)
 assert.match(spell.svg.top,/>魔<\/text>/)
 assert.match(spell.svg.top,/\[&#160;ZAKLĘCIE&#160;SZYBKIE&#160;\]/)
 assert.ok(spell.svg.top.includes('#cde9df')&&!spell.all.includes('ATK'))
 const trap=frame(78114463)
 assert.deepEqual([trap.k.group,trap.k.icon],['trap','counter'])
 assert.ok(trap.svg.top.includes('M-15-3L-2-15V-8Q18-8 12 14Q8 0-2 2V9Z'))
 assert.match(trap.svg.top,/<path transform="translate\(544 69\) scale\(\.042 -\.042\)" d="[^"]+" fill="white"\/>/)
 assert.match(trap.svg.top,/\[&#160;KONTRPUŁAPKA&#160;\]/)
 assert.ok(trap.svg.top.includes('#f8d7e8')&&!trap.all.includes('ATK'))
 for(const x of [spell,trap]){ids(x.svg.top,'t'+(x===spell?80722024:78114463)+'t-');safe(x.all)}
})

test('Atelier: Xyz (ranga 8 na czarnych polach), Link (LINK–2, strzałki na krawędziach ilustracji) i Pendulum (skale 11 / 11 na dole ilustracji)',()=>{
 const A=AT_BOX.art
 const xyz=frame(8165596)
 assert.ok(xyz.k.rank)
 assert.equal(count(xyz.svg.top,'fill="#16121a"'),8)
 assert.equal(count(xyz.svg.top,'fill="#7f240e"'),0)
 assert.match(xyz.svg.top,/\[&#160;WARRIOR&#160;\/&#160;XYZ&#160;\/&#160;EFEKT&#160;\]/)
 const link=frame(67680512)
 assert.ok(link.k.link)
 assert.ok(link.svg.top.includes('LINK–2')&&!link.svg.top.includes('DEF&#160;/'))
 assert.equal(count(link.svg.top,'fill="#ff301e"'),2)
 assert.equal(count(link.svg.top,'fill="#2d4258"'),6)
 assert.match(link.svg.top,new RegExp('translate\\(315 '+(A.y+16)+'\\) rotate\\(0\\)"><path d="M0-19L27 17H-27Z"[^>]*/><path d="M0-13L20 13H-20Z" fill="#ff301e"'))
 // strzałki boczne na krawędziach prostokąta ilustracji
 assert.ok(link.svg.top.includes('translate('+A.x+' '+(A.y+A.h/2)+') rotate(-90)')&&link.svg.top.includes('translate('+(A.x+A.w)+' '+(A.y+A.h/2)+') rotate(90)'))
 assert.equal(count(link.svg.top,'fill="#7f240e"')+count(link.svg.top,'fill="#16121a"'),0)
 const pend=frame(70488851)
 assert.ok(pend.k.pend)
 const P=AT_BOX.pend
 assert.deepEqual([P.x,P.w,P.y+P.h],[A.x,A.w,A.y+A.h])
 assert.ok(pend.svg.top.includes(rect(P)+' fill="#dcf7ee"'))
 assert.ok(pend.svg.base.includes('url(#t70488851b-twoTone)'))
 assert.equal(count(pend.svg.top,'>11</text>'),2)
 // skala niebieska z lewej, czerwona z prawej
 assert.ok(pend.svg.top.indexOf('#185ebf')<pend.svg.top.indexOf('#c22c34'))
 for(const [x,id] of [[xyz,8165596],[link,67680512],[pend,70488851]]){ids(x.svg.top,'t'+id+'t-');safe(x.all)}
})

// Reguły CSS bloku nowego wyglądu: selektor → deklaracje (bez @media).
function cssRules(){
 const css=readFileSync('studio.css','utf8').replaceAll('\r\n','\n'),block=css.slice(css.indexOf('/* Nowy wygląd karty'))
 const flat=block.replace(/\/\*[\s\S]*?\*\//g,'')
 return [...flat.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m=>({sel:m[1].trim(),body:m[2]}))
}
const calc=(body,prop)=>{const m=new RegExp('(?:^|;)\\s*'+prop+':calc\\(([\\d.]+) \\* var\\(--u\\)\\)').exec(body);return m?Number(m[1]):null}

test('Stały układ: każdy rodzaj karty ma pasek nazwy, ilustrację, pole tekstu i stopkę w tym samym miejscu i rozmiarze (SVG i CSS, 63 : 88)',()=>{
 const B=AT_BOX
 assert.equal(AT_W/AT_H,63/88)
 // obszary w karcie, jeden pod drugim: nazwa → ilustracja → papier (linia typu) → tekst → stopka
 assert.ok(B.name.y+B.name.h<=B.art.y&&B.art.y+B.art.h<=B.paper.y&&B.paper.y+30<B.text.y&&B.text.y+B.text.h<B.foot.y&&B.foot.y+B.foot.h<=B.paper.y+B.paper.h&&B.paper.y+B.paper.h<AT_H)
 // ilustracja ok. 55 % wysokości karty; pole Pendulum wewnątrz prostokąta ilustracji, tekst Pendulum wewnątrz pola
 assert.ok(B.art.h/AT_H>.5&&B.art.h/AT_H<.6)
 assert.ok(B.pend.y>=B.art.y&&B.pend.y+B.pend.h===B.art.y+B.art.h&&B.pendText.x>B.pend.x&&B.pendText.x+B.pendText.w<B.pend.x+B.pend.w&&B.pendText.y>=B.pend.y&&B.pendText.y+B.pendText.h<=B.pend.y+B.pend.h)
 const kinds=[['normal'],['effect'],['ritual'],['fusion'],['synchro'],['xyz'],['link'],['token'],['effect',true],['xyz',true],['spell',false,0x10000],['spell',false,0x80000],['trap',false,0x100000],['trap',false,0x20000]]
 for(const [frameKind,pend,type] of kinds){
   const k=atKind({frame:frameKind,pend:!!pend},type||0)
   const svg=atFrame({uid:'g',k,name:'Karta '+frameKind,attr:'DARK',attrLabel:'DARK',level:k.link?0:k.rank?4:7,arrows:k.link?[8,2]:[],scale:pend?{l:2,r:8}:null,atk:'1000',def:'1000',link:k.link?2:null,category:'Typ'})
   const all=svg.base+svg.top,label=frameKind+(pend?'+pendulum':'')
   assert.equal(count(all,'viewBox="0 0 630 880"'),2,label)
   assert.ok(svg.base.includes(rect(B.art)+' fill="#130f14"'),label+': ilustracja')
   assert.ok(svg.top.includes(rect(B.art)+' fill="none"'),label+': obramowanie ilustracji')
   assert.ok(svg.top.includes(rect(B.name)+' fill="url(#gt-frame)"'),label+': pasek nazwy')
   assert.ok(svg.top.includes(rect(B.paper)+' fill="url(#gt-paperB)"'),label+': papier pola tekstu')
   assert.ok(svg.top.includes('<text transform="translate(34 '+(B.paper.y+24)+')'),label+': linia typu')
   assert.equal(svg.top.includes('M35 '+B.foot.y+'H595'),k.monster,label+': linia stopki')
   assert.equal(svg.top.includes(rect(B.pend)),!!pend&&k.monster,label+': pole Pendulum')
   safe(all)
 }
 // CSS: warstwy HTML w tych samych prostokątach; żadna reguła zależna od rodzaju karty, Pendulum ani wariantu nie zmienia geometrii
 const rules=cssRules(),find=sel=>rules.find(r=>r.sel===sel)?.body
 for(const [sel,b] of [['.c2-art',B.art],['.c2-tx',B.text],['.c2-px',B.pendText]])
   assert.deepEqual(['left','top','width','height'].map(p=>calc(find(sel),p)),[b.x,b.y,b.w,b.h],sel)
 // plakietki i podpowiedź „Stuknij, aby powiększyć”: prawy koniec linii typu na papierze pola tekstu
 assert.deepEqual(['right','top','height'].map(p=>calc(find('.c2-meta'),p)),[AT_W-B.text.x-B.text.w,B.paper.y+3,26])
 assert.ok(!/(?:^|;)\s*(?:position|left|top):/.test(find('.c2at .c2-hint')))
 assert.match(find('.c2at'),/aspect-ratio:630\/880;/)
 assert.match(find('.c2-tx'),/overflow:hidden/)
 const geometry=/(?:^|;)\s*(?:left|right|top|bottom|inset|width|height|aspect-ratio|--u)\s*:/
 for(const r of rules)if(/\.f-|\.pend\b|\.v-[ABC]|\.small|\.zoom\b/.test(r.sel)&&!/^\.c2zoom/.test(r.sel))assert.ok(!geometry.test(r.body),'geometria zależna od rodzaju: '+r.sel)
 for(const r of rules)assert.ok(!/overflow(?:-y)?:(?:auto|scroll)/.test(r.body)||r.sel.startsWith('.c2zoom'),'przewijanie w karcie: '+r.sel)
})

// Model wysokości tekstu do testu dopasowania (bez przeglądarki): zawijanie słów po szerokościach znaków Liberation Serif Bold
// (atMeasure, szersze niż DM Sans, więc ostrożne), interlinia 1,3 jak w CSS; akapity = efekty i zdania limitów.
function paragraphs(t){
 const out=[]
 const item=i=>{if(i.type!=='effect'){out.push(i.text);return}out.push((i.n?'00 ':'')+i.rows.map(r=>r.segs.map(s=>s.text).join('')).join(' '));i.sub.forEach(item)}
 for(const s of t.sections){s.items.forEach(item);for(const l of s.limits)out.push(l.full)}
 return out
}
function modelHeight(paras,size,width){
 let lines=0
 for(const p of paras){let w=0,n=1;for(const word of p.split(/\s+/).filter(Boolean)){const ww=atMeasure(word+' ',size);if(w>0&&w+ww>width){n++;w=ww}else w+=ww}lines+=n}
 return lines*1.3*size
}

test('Dopasowanie czcionki: wyszukiwanie binarne bez sztywnej dolnej granicy; najdłuższy tekst z 3 talii i Vidolium (984 znaki) mieści się w polu',()=>{
 // atFitSize: największy rozmiar z krokiem, przy którym treść się mieści; mało wywołań pomiaru
 let calls=0
 assert.equal(atFitSize(s=>{calls++;return s<=7.3},20),7.25)
 assert.ok(calls<=Math.ceil(Math.log2((20-AT_FIT_MIN)/AT_FIT_STEP))+3,'pomiarów: '+calls)
 assert.equal(atFitSize(()=>true,13.4),13.25)
 // nic się nie mieści: najmniejszy rozmiar (1 px), żadnego progu, przy którym tekst by się wylewał
 assert.equal(atFitSize(()=>false,20),AT_FIT_MIN)
 assert.ok(AT_FIT_MIN<=2&&AT_READ_PX>=8&&AT_READ_PX<=10)
 assert.equal(atFitSize(s=>s<=3.1,20),3)
 // najdłuższe teksty: każda karta z talii Memento, Unchained i Ars Magna; Vidolium jest najdłuższa (984 znaki, Pendulum)
 const all=[]
 for(const f of ['memento.ydk','unchained.ydk','ars-magna.ydk']){const d=parse(readFileSync(f,'utf8'));for(const id of new Set([...d.main,...d.extra,...d.side]))if(card(id)?.text)all.push(id)}
 all.sort((a,b)=>card(b).text.length-card(a).text.length)
 assert.equal(all[0],70488851)
 assert.equal(card(70488851).text.length,984)
 const longestMain=all.find(id=>!(card(id).type&0x1000000))
 const B=AT_BOX
 for(const id of [70488851,all[1],longestMain]){
   const c=card(id),t=c2Text(parsePsct(c.text,c.type),c.type)
   const main={sections:t.sections.filter(s=>s.key!=='pendulum')},pend={sections:t.sections.filter(s=>s.key==='pendulum')}
   const sizes=[]
   for(const W of [350,420,525]){
     const u=W/AT_W
     for(const [part,box,max] of [[main,B.text,AT_TEXT_MAX],[pend,B.pendText,AT_PEND_MAX]]){
       const paras=paragraphs(part)
       if(!paras.length)continue
       const width=(box.w-8)*u,height=box.h*u
       const fs=atFitSize(s=>modelHeight(paras,s,width)<=height,max*u)
       assert.ok(modelHeight(paras,fs,width)<=height,c.name+' '+W+' px: przepełnienie przy '+fs)
       assert.ok(fs===max*u||modelHeight(paras,fs+AT_FIT_STEP,width)>height,c.name+': nie największy rozmiar')
       if(part===main)sizes.push(fs)
     }
   }
   // ta sama karta większa (powiększenie 1,5 ×) ma proporcjonalnie większy tekst, ten sam układ
   assert.ok(sizes[2]/sizes[0]>1.35&&sizes[2]/sizes[0]<1.65,c.name+' '+sizes)
 }
})

test('Bez „Pokaż całość”: karta nie rośnie i nie przewija tekstu; drobny tekst daje „Stuknij, aby powiększyć” i powiększenie tej samej karty',()=>{
 const ui=readFileSync('studio-card2.js','utf8').replaceAll('\r\n','\n'),at=readFileSync('card-atelier.js','utf8'),css=readFileSync('studio.css','utf8'),html=readFileSync('studio.html','utf8')
 for(const [name,s] of [['studio-card2.js',ui],['card-atelier.js',at],['studio.css',css.slice(css.indexOf('/* Nowy wygląd karty'))]]){
   assert.ok(!/Pokaż całość|Zwiń tekst|c2more|c2open|--H\b|atPlace|AT_OPEN|AT_CLIP/.test(s),name)
 }
 const page=html.slice(html.indexOf('function c2Card('),html.indexOf('function c2Zoom('))
 assert.ok(page.length>1000&&!/Pokaż całość/.test(page))
 assert.match(ui,/atFitSize\(s=>\{card\.style\.setProperty\(prop,s\+'px'\);return box\.scrollHeight<=box\.clientHeight&&box\.scrollWidth<=box\.clientWidth\},max\)/)
 assert.match(ui,/fit\(text,'--fs',AT_TEXT_MAX\*u\),pfs=pend\?fit\(pend,'--pfs',AT_PEND_MAX\*u\):null/)
 assert.match(ui,/Math\.min\(fs,pfs\?\?fs\)<AT_READ_PX/)
 assert.match(ui,/button\(meta,'Stuknij, aby powiększyć',\(\)=>c2Zoom\(id,x,used,wrap\.c2live,card\),'c2-hint'\)/)
 // powiększenie rysuje tę samą kartę (c2Draw) z tym samym stanem z silnika, szerzej
 const zoom=ui.slice(ui.indexOf('function c2Zoom('))
 assert.match(zoom,/wrap\.c2live=live/)
 assert.match(zoom,/wrap\.trRender=\(\)=>c2Draw\(wrap,id,x,used\)/)
 assert.match(zoom,/Math\.max\(fitW,base\*1\.5\)/)
 // dopasowanie od nowa po zmianie szerokości karty i po przełączeniu Oryginał / Tłumaczenie (c2Fill → c2Fit)
 assert.match(ui,/new ResizeObserver\(/)
 assert.ok(ui.slice(ui.indexOf('function c2Fill('),ui.indexOf('function c2Item(')).trimEnd().endsWith('c2Fit(view)\n}'))
})

test('Atelier: stan z silnika (ATK ▲▼ z przekreśloną wartością z bazy), znaki specjalne w nazwie i osobne identyfikatory dwóch kart',()=>{
 const up=frame(81677154,{live:{atk:[2350,1350],def:[1600,1600]}}).svg.top
 assert.match(up,/ATK&#160;\/&#160;<tspan fill="#14633a">▲2350<\/tspan><tspan font-size="19" fill="#5e4b3c" text-decoration="line-through">&#160;1350<\/tspan>/)
 assert.match(up,/DEF&#160;\/&#160;1600</)
 const down=frame(81677154,{live:{atk:[0,1350]}}).svg.top
 assert.match(down,/▼0<\/tspan>/)
 // stan z silnika nie zmienia układu
 assert.ok(up.includes(rect(AT_BOX.paper))&&up.includes(rect(AT_BOX.art)+' fill="none"'))
 const k=atKind({frame:'effect'})
 const bad=atFrame({uid:'x"><script>',k,name:'<b onload="alert(1)">Zła & "nazwa"',attr:'FIRE',level:4,atk:'<i>',def:'1"',category:'</text><script>'})
 const all=bad.base+bad.top
 assert.ok(!all.includes('<script')&&!all.includes('<b ')&&!all.includes('<i>'))
 assert.ok(all.includes('&lt;b')&&all.includes('&amp;')&&all.includes('&quot;')&&all.includes('&lt;I&gt;')===false&&all.includes('&lt;i&gt;'))
 assert.match(bad.base,/id="xscriptb-/)
 safe(all)
 const a=frame(81677154,{uid:'c2a1'}).all,b=frame(81677154,{uid:'c2a2'}).all
 const idsOf=s=>new Set([...s.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]))
 const shared=[...idsOf(a)].filter(x=>idsOf(b).has(x))
 assert.deepEqual(shared,[])
 // Długie nazwy dzielimy na dwa wiersze.
 const two=atFrame({uid:'n',k,name:'Number C1000: Numeronius Numeronia the Overlord of Infinite Long Names',attr:'DARK',level:12,atk:'5000',def:'5000',category:'Fiend / Efekt'})
 assert.ok(two.top.includes('translate(31 41)')&&two.top.includes('translate(31 65)'))
 assert.equal(count(two.top,'class="at-name"'),4)
})

test('Atelier w pakiecie strony: moduł bez node:* i bez sieci, fonty z licencją OFL tylko jako data:, zakryta karta bez ramki',()=>{
 const build=readFileSync('studio-build.js','utf8'),tpl=readFileSync('studio-page.html','utf8')
 assert.match(build,/read\('card-atelier\.js'\)\.replaceAll\('export function','function'\)\.replaceAll\('export const','const'\)\+'\\n'\+read\('studio-card2\.js'\)/)
 assert.match(build,/'\/\*FONTS\*\/'/)
 assert.match(build,/url\(data:font\/ttf;base64,'/)
 assert.match(build,/read\('third-party\/atelier\/FONT-LICENSES\.txt'\)/)
 assert.match(tpl,/<style id="cardfonts">\/\*FONTS\*\/<\/style><\/head>/)
 for(const f of ['DMSans-400','DMSans-700','LiberationSerif-700']){
   const b=readFileSync('third-party/atelier/'+f+'.ttf')
   assert.equal(b.readUInt32BE(0),0x10000,f)
 }
 const lic=readFileSync('third-party/atelier/FONT-LICENSES.txt','utf8')
 for(const s of ['The DM Sans Project Authors','Reserved Font Name Liberation','SIL OPEN FONT LICENSE Version 1.1'])assert.ok(lic.includes(s),s)
 const notice=readFileSync('NOTICE.txt','utf8')
 assert.match(notice,/"Atelier kart"/)
 assert.match(notice,/card scans included in that archive are not used/)
 for(const f of ['card-atelier.js','studio-card2.js']){
   const js=readFileSync(f,'utf8')
   assert.ok(!/from 'node:|import\(|fetch\(|XMLHttpRequest|eval\(|new Function/.test(js),f)
   assert.deepEqual([...js.matchAll(/https?:\/\/[^"'\s]+/g)].map(m=>m[0]).filter(u=>u!=='http://www.w3.org/2000/svg'),[],f)
 }
 // zakryta karta / karta bez danych: c2Card kończy na rewersie, zanim powstanie ramka z nazwą
 const ui=readFileSync('studio-card2.js','utf8'),card2=ui.slice(ui.indexOf('function c2Card('))
 assert.ok(card2.indexOf('if(f.hidden){')<card2.indexOf('atKind('))
 assert.ok(card2.slice(0,card2.indexOf('atKind(')).includes('return {card}'))
 assert.ok(existsSync('card-atelier.js'))
})

test('Stars share the monster type row, clear of zoom and art at every Level and Rank',()=>{
 for(const frame of ['effect','xyz']){
  const k=atKind({frame},frame==='xyz'?0x800021:33)
  for(const n of [1,4,8,12,13])for(const metaW of [0,38]){
   const {top}=atFrame({uid:'stars',k,name:'Monster',category:'Dragon / Synchro / Tuner / Effect',level:n,metaW})
   const stars=[...top.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)" fill="#(?:16121a|7f240e)"/g)]
   assert.equal(stars.length,n)
   let last=AT_BOX.text.x+210
   for(const [,xx,yy,rr] of stars){
    const x=+xx,y=+yy,r=+rr
    assert.ok(x-r>last&&x+r<=596-metaW)
    assert.ok(y-r>AT_BOX.paper.y&&y+r<AT_BOX.paper.y+30)
    last=x+r
   }
  }
 }
})


test('Atelier: nazwa zachowuje pisownię, dopasowuje rozmiar i nie wchodzi na klejnot',()=>{
 const k=atKind({frame:'synchro'})
 const names=name=>atFrame({k,name,attr:'LIGHT'}).top.match(/<text class="at-name"[^>]*>.*?<\/text>/g)
 const short=names('Łowca   Żmij – XYZ')
 assert.equal(short.length,1)
 assert.match(short[0],/font-size="38".*>Łowca&#160;Żmij&#160;–&#160;XYZ</)
 assert.equal(names('Fallen of the White Dragon').length,1)
 assert.equal(names('W'.repeat(50)).length,1)
 assert.match(names('W'.repeat(50))[0],/scale\(0\.\d+ 1\)/)
 const long=names('WWWWWWWW WWWWWWWW iiiiiiiiiiiiiiiiiiiiii')
 assert.equal(long.length,2)
 assert.match(long[0],/>WWWWWWWW<\/text>/)
})
