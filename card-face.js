// Nowy wygląd karty (podgląd): model karty w proporcjach karty Magic: The Gathering (63 × 88 mm) bez DOM i bez node:*.
// Testy w Node; w studio.html wklejany bez „import” i „export”. Tekst PSCT bierze z parsePsct (oryginał) albo trPsctView (tłumaczenie).
// ui-design: keep middot-join, emoji-icon — „·” to ton aplikacji, a znaki rodzajów efektów są te same co w legendzie PSCT.
import {ED_ATTRIBUTES,ED_RACES} from './deck-editor.js'
export const C2_KEY='tcg15.card2'
// Przełącznik „Nowy wygląd karty (podgląd)”: domyślnie wyłączony; wariant pola tekstu B (domyślny, jak na koncepcji karty: warunek
// pogrubiony morskim, koszt kursywą w kolorze rdzy, czynności pogrubione), A (paski i znaczniki W/K/E) albo C (tekst jednolity jak na
// druku). Zapis bez znacznika v:3 (sprzed stałego układu, domyślnie A) wraca do B; przełącznik zostaje.
export function c2Prefs(raw){
 let p={}
 try{p=JSON.parse(raw||'{}')||{}}catch{}
 return {on:p.on===true,variant:p.v===3?c2Variant(p.variant):'B'}
}
const c2Variant=v=>v==='A'||v==='C'?v:'B'
export const c2PrefsText=p=>JSON.stringify({v:3,on:p.on===true,variant:c2Variant(p.variant)})
const C2T={SPELL:2,TRAP:4,NORMAL:0x10,EFFECT:0x20,FUSION:0x40,RITUAL:0x80,SPIRIT:0x200,UNION:0x400,GEMINI:0x800,TUNER:0x1000,SYNCHRO:0x2000,TOKEN:0x4000,
 QUICK:0x10000,CONT:0x20000,EQUIP:0x40000,FIELD:0x80000,COUNTER:0x100000,FLIP:0x200000,TOON:0x400000,XYZ:0x800000,PEND:0x1000000,LINK:0x4000000}
// Kolor ramki jak na prawdziwej karcie (akcent ramki i paska nazwy, nigdy tło pod tekstem).
export function c2Frame(type=0){
 if(type&C2T.SPELL)return 'spell'
 if(type&C2T.TRAP)return 'trap'
 if(type&C2T.LINK)return 'link'
 if(type&C2T.XYZ)return 'xyz'
 if(type&C2T.SYNCHRO)return 'synchro'
 if(type&C2T.FUSION)return 'fusion'
 if(type&C2T.RITUAL)return 'ritual'
 if(type&C2T.TOKEN)return 'token'
 return type&C2T.NORMAL&&!(type&C2T.EFFECT)?'normal':'effect'
}
// Atrybut jako znak z prawdziwej karty (地 水 炎 風 光 闇 神, 魔 dla zaklęć, 罠 dla pułapek); nazwa zostaje po angielsku jak w słowniku.
const C2_ATTR={EARTH:'地',WATER:'水',FIRE:'炎',WIND:'風',LIGHT:'光',DARK:'闇',DIVINE:'神'}
const C2_SPELL=[[C2T.QUICK,'Zaklęcie Szybkie'],[C2T.CONT,'Zaklęcie Ciągłe'],[C2T.EQUIP,'Zaklęcie Wyposażenia'],[C2T.FIELD,'Zaklęcie Pola'],[C2T.RITUAL,'Zaklęcie Rytualne']]
const C2_TRAP=[[C2T.COUNTER,'Kontrpułapka'],[C2T.CONT,'Pułapka Ciągła']]
const C2_KINDS=[[C2T.FUSION,'Fuzja'],[C2T.SYNCHRO,'Synchro'],[C2T.XYZ,'Xyz'],[C2T.LINK,'Link'],[C2T.RITUAL,'Rytuał'],[C2T.PEND,'Pendulum'],[C2T.TOON,'Toon'],[C2T.SPIRIT,'Spirit'],
 [C2T.UNION,'Union'],[C2T.GEMINI,'Gemini'],[C2T.TUNER,'Tuner'],[C2T.FLIP,'Flip']]
const c2Stat=n=>Number.isFinite(n)&&n>=0?String(n):'?'
// Strzałki Link (bity link_marker) w kolejności siatki 3 × 3 od lewego górnego rogu; środek pusty.
export const C2_ARROWS=[[64,'↖','lewo-góra'],[128,'↑','góra'],[256,'↗','prawo-góra'],[8,'←','lewo'],[0,'',''],[32,'→','prawo'],[1,'↙','lewo-dół'],[2,'↓','dół'],[4,'↘','prawo-dół']]
// Printed metadata follows the text actually displayed, including original fallback.
const C2_TYPES={
 en:['Normal Spell','Quick-Play Spell','Continuous Spell','Equip Spell','Field Spell','Ritual Spell','Normal Trap','Counter Trap','Continuous Trap','Fusion','Ritual','Effect','Normal'],
 de:['Normale Zauberkarte','Schnellzauberkarte','Permanente Zauberkarte','Ausrüstungszauberkarte','Spielfeldzauberkarte','Ritualzauberkarte','Normale Falle','Konterfalle','Permanente Falle','Fusion','Ritual','Effekt','Normal'],
 fr:['Magie Normale','Magie Jeu-Rapide','Magie Continue','Magie d’Équipement','Magie de Terrain','Magie Rituelle','Piège Normal','Contre-Piège','Piège Continu','Fusion','Rituel','Effet','Normal'],
 it:['Magia Normale','Magia Rapida','Magia Continua','Magia Equipaggiamento','Magia Terreno','Magia Rituale','Trappola Normale','Contro-Trappola','Trappola Continua','Fusione','Rituale','Effetto','Normale'],
 pt:['Magia Normal','Magia Rápida','Magia Contínua','Magia de Equipamento','Magia de Campo','Magia de Ritual','Armadilha Normal','Armadilha de Resposta','Armadilha Contínua','Fusão','Ritual','Efeito','Normal'],
 es:['Magia Normal','Magia de Juego Rápido','Magia Continua','Magia de Equipo','Magia de Campo','Magia de Ritual','Trampa Normal','Trampa de Contraefecto','Trampa Continua','Fusión','Ritual','Efecto','Normal']
}
const C2_RACE_PL=['Wojownik','Mag','Wróżka','Demon','Zombie','Maszyna','Wodny','Ognisty','Skała','Skrzydlata Bestia','Roślina','Owad','Piorun','Smok','Bestia','Bestia-Wojownik','Dinozaur','Ryba','Wąż Morski','Gad','Psychiczny','Boska Bestia','Bóg Stwórca','Wyrm','Cyberse','Iluzja']
const C2_TYPE_PL=['Zaklęcie Normalne',...C2_SPELL.map(a=>a[1]),'Pułapka Normalna',...C2_TRAP.map(a=>a[1]),'Fuzja','Rytuał','Efekt','Normalny']
export function c2Language(face,lang){
 if(face.hidden)return face
 const code=lang.toLowerCase().split(/[-_]/)[0],pl=code==='pl'
 const labels=Object.hasOwn(C2_TYPES,code)?C2_TYPES[code]:C2_TYPES.en
 const type=face.type.split(' / ').map(t=>{
   const index=C2_TYPE_PL.indexOf(t)
   if(pl)return C2_RACE_PL[ED_RACES.findIndex(([,name])=>name===t)]||t
   return index<0?t:labels[index]
 }).join(' / ')
 const stat=face.stat&&{...face.stat}
 if(stat&&!pl){
  stat.label=stat.label.replace('Poziom','Level').replace('Ranga','Rank')
  stat.text=stat.text.replace('Ranga','Rank')
 }
 const attr=face.attr&&{...face.attr}
 if(attr&&!pl)attr.label=attr.key
 return {...face,stat,attr,type}
}
// Opis karty bez tekstu efektu. x: dane karty ze strony; scale: skala Pendulum [lewa, prawa] z bazy; markers: strzałki Link.
// Karta bez danych (zakryta karta rywala, karta spoza bazy) daje tylko rewers: żadnej nazwy, typu ani statystyk.
export function c2Face(x,{scale=null,markers=0}={}){
 if(!x||x.hidden||typeof x.type!=='number')return {hidden:true,label:'Karta bez danych (rewers)'}
 const t=x.type,frame=c2Frame(t),pend=!!(t&C2T.PEND)&&!(t&(C2T.SPELL|C2T.TRAP))
 const out={hidden:false,frame,pend,name:String(x.name??'')}
 if(t&C2T.SPELL||t&C2T.TRAP){
   const spell=!!(t&C2T.SPELL)
   out.attr={key:spell?'SPELL':'TRAP',glyph:spell?'魔':'罠',label:spell?'Zaklęcie':'Pułapka'}
   out.type=((spell?C2_SPELL:C2_TRAP).find(([b])=>t&b)?.[1])||(spell?'Zaklęcie Normalne':'Pułapka Normalna')
   out.stat=null;out.foot=null;out.scale=null
   return out
 }
 const attr=ED_ATTRIBUTES.find(([b])=>x.attribute&b)?.[1]
 out.attr=attr?{key:attr,glyph:C2_ATTR[attr]||'',label:attr}:null
 const race=ED_RACES.find(([b])=>Number(x.race)&b)?.[1]
 const kinds=C2_KINDS.filter(([b])=>t&b).map(k=>k[1])
 kinds.push(t&C2T.TOKEN?'Token':t&C2T.EFFECT?'Efekt':'Normalny')
 out.type=[race,...kinds].filter(Boolean).join(' / ')
 const lv=x.level||0
 out.stat=t&C2T.LINK?{kind:'link',n:lv,text:'LINK-'+lv,label:'Link Rating '+lv}:t&C2T.XYZ?{kind:'rank',n:lv,text:'Ranga '+lv,label:'Ranga '+lv}:{kind:'level',n:lv,text:'★'+lv,label:'Poziom '+lv}
 const link=!!(t&C2T.LINK)
 out.foot={atk:c2Stat(x.attack),def:link?null:c2Stat(x.defense),...(link?{link:lv,arrows:C2_ARROWS.map(([bit,glyph,where])=>({bit,glyph,where,on:!!bit&&!!(markers&bit)}))}:{})}
 const sc=Array.isArray(scale)?scale:scale==null?null:[scale,scale]
 out.scale=pend&&sc&&Number.isFinite(sc[0])?{l:sc[0],r:Number.isFinite(sc[1])?sc[1]:sc[0]}:null
 return out
}
// Limit użyć w skrócie („1× na turę · każdy efekt”): podpowiedź przy linii limitu i plakietka przy numerze w wariancie A.
export function c2Limit(text){
 const s=String(text??'')
 const count=/\bthrice\b|trzy razy/i.test(s)?3:/\btwice\b|dwa razy/i.test(s)?2:1
 const per=/\bper Duel\b|\bDuel\b|Pojedyn/i.test(s)?'na pojedynek':/\bper Chain\b|łańcuch/i.test(s)?'na łańcuch':/Battle Phase|Fazy Walki|Fazę Walki/i.test(s)?'na Battle Phase':'na turę'
 const scope=/\beach of the following effects\b|każd\w* z poniższych efekt/i.test(s)?'każdy z efektów niżej':
  /\beach (?:of the (?:above )?)?effects?\b|każd\w*(?: z)?(?: \w+)? efekt/i.test(s)?'każdy efekt':
  /\bonly use 1\b[^.]*\beffect|\btylko 1\b[^.]*\befekt|\bjednego z\b/i.test(s)?'1 z efektów':
  /\bactivate (?:1|one)\b|aktywować (?:tylko )?(?:1|jedn)/i.test(s)?'1 aktywacja':
  /\bSummon (?:1|one)\b|Przyzwać (?:tylko )?(?:1|jedn)/i.test(s)?'1 przyzwanie':
  /\bthis effect\b|\bten efekt\b|\btego efektu\b/i.test(s)?'ten efekt':''
 return {count,per,scope,text:count+'× '+per+(scope?' · '+scope:'')}
}
// Słownik kluczowych czynności (pogrubione jak na koncepcji karty): angielski oryginał i polskie tłumaczenia (odmiany z pamięci tłumaczeń:
// Przyzwij Specjalnie, zniszcz, dobierz, wygnaj, zaneguj, dodaj do ręki, wyślij, odrzuć, odłącz, wtasuj). Imiesłowy („destroyed monster”,
// „zniszczonego potwora”, „przyzwana specjalnie”) nie są czynnością, więc zostają zwykłym tekstem (w warunku i tak są pogrubione).
const C2_L=String.raw`\p{L}`
const C2_ACT=new RegExp('(?<!'+C2_L+')(?:'+[
 '(?:Special|Normal|Tribute|Fusion|Synchro|Xyz|Link|Ritual|Pendulum|Flip) Summons?','destroys?','draws?(?: [0-9]+ cards?)?','banish(?:es)?','negates?',
 'adds?(?=[^.;:]{0,80}? to (?:your|the|its owner\'s|their) hand)','sends?(?=[^.;:]{0,80}? to the (?:GY|Graveyard))','discards?','detach(?:es)?','shuffles?(?=[^.;:]{0,60}? into)',
 'przyzw(?!an|on)'+C2_L+'* specjalnie','specjalnie przyzw(?!an|on)'+C2_L+'*','zniszcz(?!on)'+C2_L+'*','dob(?:ierz|ra[ćc]|ierze|rał)'+C2_L+'*(?: [0-9]+ kart'+C2_L+'*)?','wygna(?!n)'+C2_L+'*','wyklucz(?!on)'+C2_L+'*','zaneg(?!owan)'+C2_L+'*',
 'doda(?:j|ć|c|je|ł)'+C2_L+'*(?=[^.;:]{0,80}?ręk)','wyśl'+C2_L+'*','wysła(?!n)'+C2_L+'*','odrzu(?:ć|c)'+C2_L+'*','odłącz(?!on)'+C2_L+'*','wtas(?:uj|ow)'+C2_L+'*'
].join('|')+')(?!'+C2_L+')','giu')
// Nazwy w cudzysłowie, kluczowe czynności i liczby jako osobne kawałki tekstu (wyróżnienie nazw, pogrubione czynności).
export function c2Runs(text){
 const s=String(text??''),marks=[],out=[]
 for(const m of s.matchAll(/"[^"\n]+"|„[^”\n]+”/g))marks.push([m.index,m.index+m[0].length,'name'])
 // czynność szukana w całym zdaniu („add 1 "X" … to your hand”), ale nie wewnątrz nazwy w cudzysłowie
 for(const m of s.matchAll(C2_ACT)){const a=m.index,b=a+m[0].length;if(!marks.some(([x,y])=>a<y&&b>x))marks.push([a,b,'act'])}
 marks.sort((p,q)=>p[0]-q[0])
 const plain=t=>{for(const bit of t.split(/(\d+)/))if(bit)out.push({t:bit,k:/^\d+$/.test(bit)?'num':null})}
 let at=0
 for(const [a,b,k] of marks){plain(s.slice(at,a));out.push({t:s.slice(a,b),k});at=b}
 plain(s.slice(at))
 return out
}
const C2_LIMIT_CATS=['hopt','sopt']
// Rodzaj efektu (ikona i słowo przy numerze); kategorie wyłączone w legendzie PSCT nie dają ikony.
export const C2_KIND={trigger:['↯','Wyzwalany'],quick:['⚡','Szybki'],continuous:['∞','Ciągły'],ignition:['◆','Aktywowany'],activate:['▶','Aktywacja'],summon:['▲','Przyzwanie'],materials:['▲','Materiały']}
function c2KindOf(b,spellTrap,off){
 const has=k=>b.cats.includes(k)&&!off.has(k)
 if(b.kind==='materials')return off.has('summon')?null:'materials'
 if(has('summon')&&!b.parts.length)return 'summon'
 if(has('quick'))return 'quick'
 if(has('trigger'))return 'trigger'
 if(has('continuous'))return 'continuous'
 if(b.parts.length)return spellTrap?'activate':'ignition'
 return null
}
// Tekst karty jako sekcje (Pendulum i główna) z numerowanymi efektami. r: wynik parsePsct albo trPsctView; off: kategorie wyłączone w legendzie.
// Zdania będące samym limitem („You can only use each effect… once per turn”) trafiają na dół pola tekstu jako drobna pogrubiona linia
// z pełnym zdaniem (full); gdy hopt/sopt jest wyłączone w legendzie, zostają zwykłym zdaniem. Zwraca {sections:[{key,items,limits}],speed,legacy}.
export function c2Text(r,type=0,off=new Set()){
 const spellTrap=!!(type&(C2T.SPELL|C2T.TRAP))
 const blocks=new Map((r?.blocks||[]).map(b=>[b.id,b]))
 const sections=[]
 let sec=null
 const open=key=>{sec={key,items:[],limits:[]};sections.push(sec);return sec}
 open('main')
 const items=new Map()
 let stray=0
 const groups=new Map()
 for(const s of r?.segments||[]){
   if(s.kind==='break')continue
   const id=s.effect<0?'x'+stray:s.effect
   if(!groups.has(id))groups.set(id,[])
   groups.get(id).push(s)
   if(s.effect<0&&s.text.trim())stray++
 }
 for(const [id,list] of groups){
   const text=list.map(s=>s.text).join('')
   if(!text.trim())continue
   const b=blocks.get(id)
   if(!b){sec.items.push({type:'plain',text:text.trim()});continue}
   if(b.kind==='header'){
     if(/^-{5,}$/.test(text.trim()))continue
     const key=/pendulum/i.test(text)?'pendulum':'main'
     if(key!==sec.key||sec.items.length||sec.limits.length)open(key)
     continue
   }
   if(['note','flavor','aside'].includes(b.kind)&&!b.cats.some(k=>C2_LIMIT_CATS.includes(k))){sec.items.push({type:b.kind,text:text.trim()});continue}
   const onlyLimit=b.cats.length>0&&b.cats.every(k=>C2_LIMIT_CATS.includes(k)||k==='conj')&&!b.parts.length&&b.kind!=='bullet'
   if(onlyLimit&&!b.cats.some(k=>C2_LIMIT_CATS.includes(k)&&off.has(k))){
     sec.limits.push({hard:b.cats.includes('hopt'),...c2Limit(text),full:text.trim()})
     continue
   }
   const rows=[]
   let row=null
   for(const s of list){
     const part=s.part&&!off.has(s.part)?s.part:null
     const cats=s.cats.filter(k=>!off.has(k))
     if(s.kind==='mark')continue
     const seg={text:s.text,cats,runs:c2Runs(s.text),...(s.kind==='label'?{label:true}:{})}
     if(!s.text.trim()){if(row)row.segs.push(seg);continue}
     if(!row||row.part!==part){row={part,segs:[]};rows.push(row)}
     row.segs.push(seg)
   }
   for(const x of rows){const last=x.segs.at(-1);if(last&&!last.text.trim())x.segs.pop()}
   const limitText=list.filter(s=>s.cats.some(k=>C2_LIMIT_CATS.includes(k)&&!off.has(k))).map(s=>s.text).join(' ')
   // numer zależy od rodzaju bez filtra legendy, żeby wyłączenie kategorii nie przenumerowało efektów
   const item={type:'effect',id,kind:c2KindOf(b,spellTrap,off),num:!!c2KindOf(b,spellTrap,new Set()),n:null,limit:limitText?{hard:b.cats.includes('hopt'),...c2Limit(limitText)}:null,rows,sub:[]}
   items.set(id,item)
   const parent=b.parent!=null&&items.get(b.parent)
   // punkt ● pod zdaniem-limitem („each of the following effects… once per turn”) jest samodzielnym efektem
   if(b.kind==='bullet'&&parent){
     // ten sam rodzaj co zdanie nadrzędne nie powtarza się przy każdym punkcie
     if(item.kind===parent.kind)item.kind=null
     item.bullet=true;parent.sub.push(item);continue
   }
   sec.items.push(item)
 }
 // Numer ①②③ tylko gdy sekcja ma co najmniej dwa efekty; warunki przywołania, materiały i zdania bez rodzaju efektu
 // (np. „If you control no cards, you can activate this card from your hand”) bez numeru, jak na kartach OCG.
 for(const s of sections){
   const numbered=s.items.filter(i=>i.type==='effect'&&i.num&&!['summon','materials'].includes(i.kind)&&!i.bullet)
   if(numbered.length>1)numbered.forEach((i,n)=>{i.n=n+1})
 }
 return {sections:sections.filter(s=>s.items.length||s.limits.length),speed:r?.speed||null,legacy:!!r?.legacy}
}
// Stały układ, dopasowanie czcionki i ramka: card-atelier.js (AT_BOX, atFitSize, atFrame).
