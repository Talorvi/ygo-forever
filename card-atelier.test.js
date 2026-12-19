import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
import {card} from './cards.js'
import {c2Face} from './card-face.js'
import {atKind,atPlace,atFrame,atMeasure,AT_NUMPAD,AT_FS,AT_MIN_FS,AT_MIN_ART,AT_CLIP,AT_OPEN,AT_H} from './card-atelier.js'

const page=id=>{const c=card(id);return {...c,race:Number(c.race)}}
const face=id=>{const c=card(id);return c2Face(page(id),{scale:[c.lscale,c.rscale],markers:c.link_marker})}
// Ramka jak w studio-card2.js (c2Fit): c2Face → atKind / atPlace / atFrame; wysokości tekstu w jednostkach karty (630 = szerokość).
function frame(id,{text=300,ptext=60,live=null,open=false,uid='t'+id}={}){
 const f=face(id),k=atKind(f,card(id).type)
 const place=open?atPlace({monster:k.monster,pend:k.pend,text,ptext,art:k.pend?AT_OPEN.pendArt:AT_OPEN.art,grow:true}):atPlace({monster:k.monster,pend:k.pend,text,ptext})
 const svg=atFrame({uid,k,name:f.name,attr:f.attr?.key,attrLabel:f.attr?.key,level:f.stat?.n,arrows:(f.foot?.arrows||[]).filter(a=>a.on).map(a=>AT_NUMPAD[a.bit]),
  scale:f.scale,atk:f.foot?.atk,def:f.foot?.def,link:f.foot?.link,category:f.type,live,...place})
 return {f,k,place,svg,all:svg.base+svg.top}
}
const count=(s,part)=>s.split(part).length-1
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

test('Atelier: potwór z efektem (Mementotlan Tatsunootoshigo) — pasek nazwy z inicjałami, ZIEMIA, 5 gwiazdek, typ i ATK / DEF',()=>{
 const {k,place,svg,all}=frame(81677154)
 assert.deepEqual(k,{base:'effect',group:'monster',monster:true,pend:false,rank:false,link:false,icon:null})
 assert.match(svg.top,/>M<\/tspan>EMENTOTLAN&#160;&#160;<tspan[^>]*>T<\/tspan>ATSUNOOTOSHIGO</)
 assert.match(svg.top,/>EARTH<\/text>/)
 assert.match(svg.top,/>地<\/text>/)
 assert.equal(count(svg.top,'fill="#7f240e"'),5)
 assert.match(svg.top,/\[&#160;BEAST&#160;\/&#160;EFEKT&#160;\]/)
 assert.match(svg.top,/ATK&#160;\/&#160;1350&#160;&#160;&#160;&#160;DEF&#160;\/&#160;1600/)
 // krótki tekst: ilustracja jak w Atelier (do 532), pole tekstu pod nią
 assert.deepEqual(place,{art:421,boxY:486,ph:0,H:880,foot:58,fit:true})
 assert.deepEqual(frame(81677154,{text:40}).place.art,532)
 ids(svg.base,'t81677154b-');ids(svg.top,'t81677154t-');safe(all)
})

test('Atelier: zaklęcie szybkie i kontrpułapka — ikona, klejnot 魔 / 罠, papier w barwie rodzaju, bez ATK / DEF',()=>{
 const spell=frame(80722024)
 assert.deepEqual([spell.k.group,spell.k.icon],['spell','quick'])
 assert.ok(spell.svg.top.includes('M5-18L-12 2H-2L-6 18 12-4H3Z'))
 assert.match(spell.svg.top,/>SPELL<\/text>/)
 assert.match(spell.svg.top,/>魔<\/text>/)
 assert.match(spell.svg.top,/\[&#160;ZAKLĘCIE&#160;SZYBKIE&#160;\]/)
 assert.ok(spell.svg.top.includes('#cde9df')&&!spell.all.includes('ATK'))
 assert.equal(spell.place.foot,30)
 const trap=frame(78114463)
 assert.deepEqual([trap.k.group,trap.k.icon],['trap','counter'])
 assert.ok(trap.svg.top.includes('M-15-3L-2-15V-8Q18-8 12 14Q8 0-2 2V9Z'))
 assert.match(trap.svg.top,/<path transform="translate\(544 69\) scale\(\.042 -\.042\)" d="[^"]+" fill="white"\/>/)
 assert.match(trap.svg.top,/\[&#160;KONTRPUŁAPKA&#160;\]/)
 assert.ok(trap.svg.top.includes('#f8d7e8')&&!trap.all.includes('ATK'))
 for(const x of [spell,trap]){ids(x.svg.top,'t'+(x===spell?80722024:78114463)+'t-');safe(x.all)}
})

test('Atelier: Xyz (ranga 8 na czarnych polach), Link (LINK–2, strzałki góra i dół, bez DEF) i Pendulum (skale 11 / 11)',()=>{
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
 assert.match(link.svg.top,/translate\(315 84\) rotate\(0\)"><path d="M0-19L27 17H-27Z"[^>]*\/><path d="M0-13L20 13H-20Z" fill="#ff301e"/)
 assert.equal(count(link.svg.top,'fill="#7f240e"')+count(link.svg.top,'fill="#16121a"'),0)
 const pend=frame(70488851,{ptext:120})
 assert.ok(pend.k.pend)
 assert.equal(pend.place.ph,144)
 assert.equal(pend.place.boxY,65+pend.place.art+144)
 assert.ok(pend.svg.base.includes('url(#t70488851b-twoTone)')&&pend.svg.top.includes('#dcf7ee'))
 assert.equal(count(pend.svg.top,'>11</text>'),2)
 assert.equal(frame(70488851,{ptext:10}).place.ph,78)
 for(const [x,id] of [[xyz,8165596],[link,67680512],[pend,70488851]]){ids(x.svg.top,'t'+id+'t-');safe(x.all)}
})

test('Atelier: karta z długim tekstem — przycięta z „Pokaż całość”, po rozwinięciu karta rośnie w dół i mieści cały tekst',()=>{
 // tekst nigdy poniżej 15 px, rozmiary od największego
 assert.ok(AT_FS.every((s,i)=>s>=AT_MIN_FS&&(!i||s<AT_FS[i-1]))&&AT_MIN_FS>=15&&AT_CLIP.fs>=AT_MIN_FS&&AT_OPEN.fs>=AT_MIN_FS)
 const long=atPlace({monster:true,pend:true,text:700,ptext:300})
 assert.equal(long.fit,false)
 const clip=atPlace({monster:true,pend:true,text:700,ptext:AT_CLIP.ph,art:AT_CLIP.pendArt})
 assert.deepEqual([clip.H,clip.fit],[AT_H,false])
 const open=frame(70488851,{text:700,ptext:300,open:true})
 assert.ok(open.place.H>AT_H)
 assert.ok(open.place.boxY+36+700+open.place.foot<=open.place.H)
 assert.match(open.svg.top,new RegExp('viewBox="0 0 630 '+open.place.H+'"'))
 // dolne elementy ramki idą za wysokością karty
 assert.ok(open.svg.top.includes('M35 '+(open.place.H-54)+'H595'))
 // granica dopasowania: ilustracja co najmniej AT_MIN_ART
 const edge=880-58-36-65-AT_MIN_ART
 assert.equal(atPlace({monster:true,pend:false,text:edge}).fit,true)
 assert.equal(atPlace({monster:true,pend:false,text:edge+1}).fit,false)
 // długa nazwa: dwa wiersze jak w Atelier
 const k=atKind({frame:'effect'}),two=atFrame({uid:'n',k,name:'Number C1000: Numeronius Numeronia the Overlord of Infinite Long Names',attr:'DARK',level:12,atk:'5000',def:'5000',category:'Fiend / Efekt',art:400,boxY:465,ph:0,H:880})
 assert.ok(two.top.includes('translate(31 42)')&&two.top.includes('translate(31 66)'))
 assert.ok(atMeasure('NUMBER C1000: NUMERONIUS NUMERONIA THE OVERLORD OF INFINITE LONG NAMES',40)>900)
})

test('Atelier: stan z silnika (ATK ▲▼ z przekreśloną wartością z bazy), znaki specjalne w nazwie i osobne identyfikatory dwóch kart',()=>{
 const up=frame(81677154,{live:{atk:[2350,1350],def:[1600,1600]}}).svg.top
 assert.match(up,/ATK&#160;\/&#160;<tspan fill="#14633a">▲2350<\/tspan><tspan font-size="19" fill="#5e4b3c" text-decoration="line-through">&#160;1350<\/tspan>/)
 assert.match(up,/DEF&#160;\/&#160;1600</)
 const down=frame(81677154,{live:{atk:[0,1350]}}).svg.top
 assert.match(down,/▼0<\/tspan>/)
 const k=atKind({frame:'effect'})
 const bad=atFrame({uid:'x"><script>',k,name:'<b onload="alert(1)">Zła & "nazwa"',attr:'FIRE',level:4,atk:'<i>',def:'1"',category:'</text><script>',art:400,boxY:465,ph:0,H:880})
 const all=bad.base+bad.top
 assert.ok(!all.includes('<script')&&!all.includes('<b ')&&!all.includes('<i>'))
 assert.ok(all.includes('&lt;</tspan>B')&&all.includes('&amp;')&&all.includes('&quot;')&&all.includes('&lt;I&gt;')===false&&all.includes('&lt;i&gt;'))
 assert.match(bad.base,/id="xscriptb-/)
 safe(all)
 const a=frame(81677154,{uid:'c2a1'}).all,b=frame(81677154,{uid:'c2a2'}).all
 const idsOf=s=>new Set([...s.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]))
 const shared=[...idsOf(a)].filter(x=>idsOf(b).has(x))
 assert.deepEqual(shared,[])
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
 assert.ok(existsSync('card-atelier.js'))
})
