import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {Script as PageScript,runInNewContext} from 'node:vm'
import {ids,card,tcgIssue,tcgProblems,format,parse} from './cards.js'
import {presetManifest,presetLoad} from './presets.js'
import {unpackLine,presetMerge} from './preset-data.js'
import {isOwn} from './manual-data.js'
import {ED_SECTIONS,ED_SIZE,ED_PAGE,ED_STALE,ED_SUBTYPES,edPool,edHome,edStatus,edState,edDirty,edMarkSaved,edUndo,edRedo,edCopies,edRefusal,edAdd,edRemove,edMove,
  edClear,edReplace,edSort,edProblems,edStats,edYdkRead,edYdkText,edFileName,edSetNames,edInSet,edIndex,edQuery,edSearch,edCards,edCopyTitle,edCopyEntry,edBuiltin,
  edLineNeeds,edLineMissing,edRefit,edRefitText,edSave,edAdopt,edCheck,edLax,edMark,edMarkText,edIllegalLabel} from './deck-editor.js'
import {dfPack,dfLists,dfRules,dfFormatOf,dfChoices,dfDefault,dfPointsText} from './deck-format.js'
import {deckLabels} from './studio-analysis.js'

// Ta sama baza co w pakiecie strony (studio-build.js): każda karta z cards.js, typ potwora jako tekst.
const db={}
for(const id of ids()){const c=card(id);if(c)db[id]={...c,race:String(c.race)}}
const list=readFileSync('data/lists/0TCG.lflist.conf','utf8')
const pool=edPool(db,list)
const sets=edSetNames(readFileSync('data/scripts/archetype_setcode_constants.lua','utf8'))
const index=edIndex(pool,sets)
const limited=n=>[...list.matchAll(/^(\d+)\s+([0123])\b/gm)].filter(m=>+m[2]===n).map(m=>+m[1]).filter(id=>db[id]&&db[id].ot&2&&!(db[id].ot&0x100))
const BANNED=limited(0),ONE=limited(1),TWO=limited(2)
const presets=presetManifest(),loaded=new Map(presets.map(p=>[p.id,presetLoad(p)]))
// Karty do testów wybierane z bazy według cech, bez zależności od konkretnych kodów.
const find=(f,n=1)=>{const out=[];for(const r of index.orders.name){if(f(r.c,r)){out.push(r.id);if(out.length===n)break}}return out}
const free=(c,r)=>r.legal&&pool.limit(r.id)===3
const MAINS=find((c,r)=>free(c,r)&&!(c.type&0x4802040),30),EXTRAS=find((c,r)=>free(c,r)&&c.type&0x4802040,20)
const OCG=find(c=>!(c.ot&2)&&!(c.ot&0x100)&&!(c.type&0x4802040))[0],PRE=Object.values(db).find(c=>c.ot&0x100)?.code
// Talia 40 kart z klikania wyników: 13 różnych kart po 3 kopie i jedna pojedyncza.
function forty(){
 const s=edState()
 for(const id of MAINS.slice(0,13))for(let i=0;i<3;i++)assert.equal(edAdd(s,pool,id).ok,true)
 assert.equal(edAdd(s,pool,MAINS[13]).ok,true)
 return s
}

test('Edytor: pula TCG i lista zakazanych zgodne z cards.js dla każdej karty z bazy',()=>{
 assert.equal(pool.format,format)
 let n=0
 for(const id of ids()){assert.equal(pool.issue(id),tcgIssue(id),String(id));n++}
 assert.ok(n>10000,'kart '+n)
 assert.equal(pool.issue(1),'brak w bazie kart')
 assert.ok(BANNED.length&&ONE.length&&TWO.length)
 assert.match(pool.issue(BANNED[0]),/^zakazana na liście /)
 assert.equal(pool.limit(BANNED[0]),0);assert.equal(pool.limit(ONE[0]),1);assert.equal(pool.limit(TWO[0]),2);assert.equal(pool.limit(MAINS[0]),3)
 assert.deepEqual([edStatus(pool,BANNED[0])[0],edStatus(pool,ONE[0])[0],edStatus(pool,TWO[0])[0],edStatus(pool,MAINS[0])[0],edStatus(pool,OCG)[0]],['banned','limited','semi','free','out'])
})
test('Edytor: talia od zera, odmowa z powodem dla 4. kopii, karty zakazanej, limitowanej, spoza puli i złej sekcji',()=>{
 const s=forty()
 assert.deepEqual(edProblems(s.deck,pool),[])
 assert.deepEqual(tcgProblems(s.deck),[])
 assert.equal(s.deck.main.length,40)
 // 4. kopia
 let r=edAdd(s,pool,MAINS[0])
 assert.equal(r.ok,false);assert.match(r.reason,/najwyżej 3 kopie/);assert.ok(r.reason.includes(pool.name(MAINS[0])))
 // wspólny limit w Main + Extra + Side: 4. kopia nie wejdzie także do Side
 r=edAdd(s,pool,MAINS[0],'side')
 assert.equal(r.ok,false);assert.match(r.reason,/Main \+ Extra \+ Side/)
 // zakazana
 r=edAdd(s,pool,BANNED[0])
 assert.equal(r.ok,false);assert.match(r.reason,/zakazana na liście/);assert.ok(r.reason.includes(pool.name(BANNED[0])))
 // limit 1 i 2 z aktualnej listy
 const one=ONE.find(id=>!(db[id].type&0x4802040)),two=TWO.find(id=>!(db[id].type&0x4802040))
 assert.equal(edAdd(s,pool,one).ok,true)
 r=edAdd(s,pool,one,'side');assert.equal(r.ok,false);assert.match(r.reason,/pozwala na 1 kopię \(w talii 1\)/)
 assert.equal(edAdd(s,pool,two).ok,true);assert.equal(edAdd(s,pool,two,'side').ok,true)
 r=edAdd(s,pool,two);assert.equal(r.ok,false);assert.match(r.reason,/pozwala na 2 kopie \(w talii 2\)/)
 // poza pulą TCG
 r=edAdd(s,pool,OCG);assert.equal(r.ok,false);assert.match(r.reason,/tylko z OCG/)
 if(PRE){r=edAdd(s,pool,PRE);assert.equal(r.ok,false);assert.match(r.reason,/zapowiedź/)}
 r=edAdd(s,pool,1);assert.equal(r.ok,false);assert.match(r.reason,/brak w bazie/)
 // sekcje: potwór z Extra Decku trafia do Extra, nie wejdzie do Main, wejdzie do Side; karta z Main nie wejdzie do Extra
 assert.equal(edHome(pool,EXTRAS[0]),'extra');assert.equal(edHome(pool,MAINS[0]),'main')
 assert.deepEqual(edAdd(s,pool,EXTRAS[0]),{ok:true,section:'extra',index:0})
 r=edAdd(s,pool,EXTRAS[0],'main');assert.equal(r.ok,false);assert.match(r.reason,/Extra/)
 assert.equal(edAdd(s,pool,EXTRAS[0],'side').ok,true)
 r=edAdd(s,pool,MAINS[20],'extra');assert.equal(r.ok,false);assert.match(r.reason,/nie należy do Extra Decku/)
 // odmowy niczego nie zmieniły i nie trafiły do historii cofania
 assert.deepEqual(edProblems(s.deck,pool),[]);assert.deepEqual(tcgProblems(s.deck),[])
 assert.equal(s.past.length,40+1+2+2)
})
test('Edytor: rozmiary sekcji (Main 40–60, Extra 0–15, Side 0–15) i pełne sekcje',()=>{
 const s=edState()
 for(const id of MAINS.slice(0,20))for(let i=0;i<3;i++)assert.equal(edAdd(s,pool,id).ok,true)
 let r=edAdd(s,pool,MAINS[20]);assert.equal(r.ok,false);assert.match(r.reason,/Main Deck jest pełny \(60 kart\)/)
 for(const id of EXTRAS.slice(0,5))for(let i=0;i<3;i++)assert.equal(edAdd(s,pool,id).ok,true)
 r=edAdd(s,pool,EXTRAS[5]);assert.equal(r.ok,false);assert.match(r.reason,/Extra Deck jest pełny/)
 for(const id of MAINS.slice(20,25))for(let i=0;i<3;i++)assert.equal(edAdd(s,pool,id,'side').ok,true)
 r=edAdd(s,pool,MAINS[25],'side');assert.equal(r.ok,false);assert.match(r.reason,/Side Deck jest pełny/)
 assert.deepEqual(edProblems(s.deck,pool),[]);assert.deepEqual(tcgProblems(s.deck),[])
 assert.deepEqual(edStats(s.deck,pool).sizes,{main:60,extra:15,side:15})
 // za mała i za duża talia (import może wnieść dowolną listę)
 const small=edProblems({main:MAINS.slice(0,13).flatMap(id=>[id,id,id]),extra:[],side:[]},pool)
 assert.deepEqual(small.map(p=>[p.kind,p.section]),[['size','main']]);assert.match(small[0].text,/Main Deck: 39 kart, wymagane 40–60/)
 const big={main:MAINS.slice(0,21).flatMap(id=>[id,id,id]).slice(0,61),extra:EXTRAS.slice(0,6).flatMap(id=>[id,id,id]).slice(0,16),side:MAINS.slice(21,27).flatMap(id=>[id,id,id]).slice(0,16)}
 assert.deepEqual(edProblems(big,pool).map(p=>[p.kind,p.section]),[['size','main'],['size','extra'],['size','side']])
 assert.match(edProblems(big,pool)[1].text,/Extra Deck: 16 kart, wymagane najwyżej 15/)
 assert.deepEqual(ED_SIZE,{main:[40,60],extra:[0,15],side:[0,15]})
})
test('Edytor: lista problemów z nazwą karty i powodem; pusta dokładnie wtedy, gdy talię przyjmuje kontrola TCG z cards.js',()=>{
 const good=forty().deck
 const cases={
  banned:{...good,side:[BANNED[0]]},
  limit:{...good,main:[...good.main.slice(0,39),MAINS[0]]},
  shared:{...good,side:[MAINS[1]]},
  one:{...good,main:[...good.main.slice(0,38),ONE[0],ONE[0]]},
  pool:{...good,side:[OCG]},
  unknown:{...good,side:[1]},
  section:{...good,main:[...good.main.slice(0,39),EXTRAS[0]]},
  section2:{...good,extra:[MAINS[20]]},
 }
 const kinds={banned:'banned',limit:'limit',shared:'limit',one:db[ONE[0]].type&0x4802040?'section':'limit',pool:'pool',unknown:'unknown',section:'section',section2:'section'}
 for(const [key,deck] of Object.entries(cases)){
  const p=edProblems(deck,pool)
  assert.ok(p.length>=1,key);assert.ok(p.some(x=>x.kind===kinds[key]),key+' '+p.map(x=>x.kind))
  assert.ok(tcgProblems(deck).length>=1,key)
  for(const x of p){assert.ok(x.reason);if(x.code!=null&&x.kind!=='unknown')assert.ok(x.text.startsWith(pool.name(x.code)+' ('),x.text)}
 }
 assert.match(edProblems(cases.banned,pool)[0].text,new RegExp('zakazana na liście '+format.replace('.','\\.')))
 assert.match(edProblems(cases.shared,pool)[0].text,/najwyżej 3 kopie, w talii 4 \(Main \+ Extra \+ Side\)/)
 // Losowe zmiany (stałe ziarno) na taliach wbudowanych: wynik „bez problemów” zawsze zgodny z parse() z cards.js.
 let seed=20261217
 const rnd=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n}
 const picks=[...MAINS,...EXTRAS,...BANNED.slice(0,6),...ONE.slice(0,6),...TWO.slice(0,6),OCG,1]
 let clean=0,dirty=0
 for(const p of presets){
  const base=loaded.get(p.id).deck
  assert.deepEqual(edProblems(base,pool),[],p.id)
  for(let k=0;k<40;k++){
   const d={main:base.main.slice(),extra:base.extra.slice(),side:base.side.slice()}
   for(let j=rnd(3);j>=0;j--){
    const sec=ED_SECTIONS[rnd(3)],op=rnd(4)
    if(op===0&&d[sec].length)d[sec].splice(rnd(d[sec].length),1)
    else if(op===1)d[sec].push(picks[rnd(picks.length)])
    else if(op===2&&d[sec].length)d[sec][rnd(d[sec].length)]=picks[rnd(picks.length)]
    else if(d[sec].length)d[sec].push(d[sec][rnd(d[sec].length)])
   }
   const mine=edProblems(d,pool).length===0,theirs=tcgProblems(d).length===0
   assert.equal(mine,theirs,p.id+' '+k+' '+JSON.stringify(edProblems(d,pool).map(x=>x.text))+' / '+tcgProblems(d).join(' | '))
   mine?clean++:dirty++
  }
 }
 assert.ok(clean>20&&dirty>20,clean+' / '+dirty)
})
test('Edytor: inna grafika tej samej karty liczy się do wspólnego limitu kopii',()=>{
 const alt=Object.values(db).find(c=>c.alias&&db[c.alias]&&db[c.alias].name===c.name&&!pool.issue(c.code)&&!pool.issue(c.alias)&&pool.limit(c.code)===3&&!(c.type&0x4802040))
 assert.ok(alt)
 const s=edState()
 assert.equal(edAdd(s,pool,alt.alias).ok,true);assert.equal(edAdd(s,pool,alt.code).ok,true);assert.equal(edAdd(s,pool,alt.alias,'side').ok,true)
 assert.equal(edCopies(s.deck,pool,alt.code),3)
 assert.equal(edAdd(s,pool,alt.code).ok,false)
 const p=edProblems({main:[alt.alias,alt.alias,alt.code,alt.code],extra:[],side:[]},pool).filter(x=>x.kind==='limit')
 assert.equal(p.length,1);assert.match(p[0].text,/w talii 4/)
 // wyszukiwarka pokazuje tę kartę raz
 assert.equal(index.rows.filter(r=>r.c.name===alt.name).length,1)
})
test('Edytor: usuń, przenieś, sortuj, wyczyść; cofnij i ponów każdą zmianę',()=>{
 const s=forty()
 assert.equal(edDirty(s),true);edMarkSaved(s);assert.equal(edDirty(s),false)
 const start=JSON.stringify(s.deck)
 // usuń po indeksie i po kodzie (ostatnia kopia)
 assert.deepEqual(edRemove(s,'main',0),{ok:true,section:'main',id:MAINS[0]})
 assert.equal(s.deck.main.length,39);assert.equal(edCopies(s.deck,pool,MAINS[0]),2)
 assert.equal(edRemove(s,'main',undefined,MAINS[13]).ok,true);assert.equal(s.deck.main.includes(MAINS[13]),false)
 assert.equal(edRemove(s,'main',undefined,MAINS[13]).ok,false);assert.equal(edRemove(s,'side',0).ok,false)
 // Main → Side → Main, zmiana miejsca w sekcji
 let r=edMove(s,pool,'main',0,'side')
 assert.equal(r.ok,true);assert.deepEqual(s.deck.side,[MAINS[0]]);assert.equal(edCopies(s.deck,pool,MAINS[0]),2)
 r=edMove(s,pool,'side',0,'main',0);assert.equal(r.ok,true);assert.equal(s.deck.main[0],MAINS[0]);assert.deepEqual(s.deck.side,[])
 r=edMove(s,pool,'main',0,'main',5);assert.equal(r.ok,true);assert.equal(s.deck.main[5],MAINS[0])
 r=edMove(s,pool,'main',0,'extra');assert.equal(r.ok,false);assert.match(r.reason,/nie należy do Extra Decku/)
 assert.equal(edAdd(s,pool,EXTRAS[0]).ok,true)
 r=edMove(s,pool,'extra',0,'main');assert.equal(r.ok,false)
 assert.equal(edMove(s,pool,'extra',0,'side').ok,true);assert.equal(edMove(s,pool,'side',0,'extra').ok,true)
 assert.equal(edMove(s,pool,'main',99,'side').ok,false)
 // przeniesienie w to samo miejsce nie tworzy kroku historii
 const steps=s.past.length
 r=edMove(s,pool,'extra',0,'extra',0);assert.equal(r.ok,true);assert.equal(r.changed,false);assert.equal(s.past.length,steps)
 // sortowanie: potwory (poziom malejąco), zaklęcia, pułapki
 const mixed=edState({main:[...find((c,r)=>free(c,r)&&c.type&4,2),...find((c,r)=>free(c,r)&&c.type&2,2),...find((c,r)=>free(c,r)&&c.type&1&&!(c.type&0x4802040)&&c.level===4,2),...find((c,r)=>free(c,r)&&c.type&1&&!(c.type&0x4802040)&&c.level===8,1)],extra:[...find((c,r)=>free(c,r)&&c.type&0x4000000,1),...find((c,r)=>free(c,r)&&c.type&0x40,1)],side:[]})
 assert.equal(edSort(mixed,pool),true)
 assert.deepEqual(mixed.deck.main.map(id=>db[id].type&1?'m'+db[id].level:db[id].type&2?'s':'t'),['m8','m4','m4','s','s','t','t'])
 assert.deepEqual(mixed.deck.extra.map(id=>db[id].type&0x40?'f':'l'),['f','l'])
 assert.equal(edSort(mixed,pool),false)
 assert.equal(edUndo(mixed),true);assert.equal(db[mixed.deck.main[0]].type&4,4)
 // pełne cofnięcie do stanu zapisanego i ponowienie do końca
 const end=JSON.stringify(s.deck)
 let n=0
 while(edUndo(s)){n++;if(JSON.stringify(s.deck)===start)break}
 assert.equal(JSON.stringify(s.deck),start);assert.equal(edDirty(s),false)
 for(let i=0;i<n;i++)assert.equal(edRedo(s),true)
 assert.equal(JSON.stringify(s.deck),end);assert.equal(edRedo(s),false)
 // nowa zmiana po cofnięciu kasuje gałąź „ponów”
 edUndo(s);assert.equal(s.future.length,1);edRemove(s,'main',0);assert.equal(s.future.length,0)
 assert.deepEqual([s.deck.extra,s.deck.side],[[],[EXTRAS[0]]]);assert.equal(edClear(s,'extra'),false);assert.equal(edClear(s,'side'),true);assert.deepEqual(s.deck.side,[])
 assert.equal(edClear(s),true);assert.deepEqual(s.deck,{main:[],extra:[],side:[]})
 assert.equal(edUndo(s),true);assert.ok(s.deck.main.length>30)
 const empty=edState();assert.equal(edUndo(empty),false);assert.equal(edRedo(empty),false);assert.equal(edDirty(empty),false)
 empty.title='Nowa';assert.equal(edDirty(empty),true)
})
test('Edytor: import i eksport YDK w obie strony, nagłówek „#created by” zachowany tylko wtedy, gdy był',()=>{
 for(const p of presets){
  const text=readFileSync(p.ydk,'utf8'),r=edYdkRead(text),{deck}=loaded.get(p.id)
  assert.deepEqual(r.errors,[],p.id);assert.deepEqual(r.deck,{main:deck.main,extra:deck.extra,side:deck.side},p.id)
  const had=/^#created by/m.exec(text.replaceAll('\r',''))
  assert.equal(r.header,had?text.split(/\r?\n/).find(l=>l.startsWith('#created by')).trim():null,p.id)
  const out=edYdkText(r.deck,r.header)
  assert.equal(out.startsWith('#created by'),!!had,p.id)
  assert.deepEqual(edYdkRead(out),r,p.id)
  // eksport edytora czyta też kontrola TCG aplikacji (parse z cards.js)
  assert.deepEqual(parse(out),r.deck,p.id)
 }
 assert.ok(presets.some(p=>/^#created by/.test(readFileSync(p.ydk,'utf8'))))
 const s=forty(),text=edYdkText(s.deck,null)
 assert.equal(text.split('\n')[0],'#main');assert.ok(text.endsWith('\n'));assert.ok(text.includes('\n#extra\n!side\n'))
 assert.deepEqual(edYdkRead(text),{deck:s.deck,header:null,errors:[]})
 // CRLF, BOM, wielkość liter znaczników, komentarze i śmieci
 const odd=edYdkRead('﻿#Created by  Ktoś\r\n# uwaga\r\n#MAIN\r\n'+MAINS[0]+'\r\nabc\r\n#extra\r\n'+EXTRAS[0]+'\r\n!SIDE\r\n'+MAINS[1]+'\r\n')
 assert.deepEqual(odd.deck,{main:[MAINS[0]],extra:[EXTRAS[0]],side:[MAINS[1]]});assert.equal(odd.header,'#Created by  Ktoś')
 assert.equal(odd.errors.length,1);assert.match(odd.errors[0],/abc/)
 assert.equal(edYdkRead(String(MAINS[0])).errors.length,1)
 // import do edytora: stara talia zostaje w historii cofania
 const e=forty(),before=JSON.stringify(e.deck)
 assert.equal(edReplace(e,odd.deck,odd.header),true);assert.deepEqual(e.deck,odd.deck);assert.equal(e.header,'#Created by  Ktoś')
 assert.equal(edUndo(e),true);assert.equal(JSON.stringify(e.deck),before);assert.equal(e.header,null)
 assert.equal(edRedo(e),true);assert.deepEqual(e.deck,odd.deck);assert.equal(e.header,'#Created by  Ktoś')
 assert.equal(edFileName(' Memento: test / 1 '),'Memento test 1.ydk');assert.equal(edFileName(''),'talia.ydk')
})
test('Wyszukiwarka: cała baza w indeksie, wyniki stronicowane, bez żetonów i powtórzeń',()=>{
 assert.ok(index.size>10000,'indeks '+index.size)
 assert.ok(index.rows.every(r=>!(r.c.type&0x4000)&&r.c.type&7))
 assert.equal(new Set(index.rows.map(r=>r.id)).size,index.size)
 for(const order of Object.values(index.orders))assert.equal(order.length,index.size)
 const all=edSearch(index,{legal:false})
 assert.equal(all.total,index.size);assert.equal(all.ids.length,ED_PAGE);assert.equal(all.pages,Math.ceil(index.size/ED_PAGE))
 const legal=edSearch(index,{})
 assert.ok(legal.total<all.total&&legal.total>8000,String(legal.total))
 // strony nie nakładają się i razem dają wszystkie wyniki, każdy legalny
 const q={name:'dragon',size:25},first=edSearch(index,q),seen=[]
 for(let p=0;p<first.pages;p++){const r=edSearch(index,{...q,page:p});assert.ok(r.ids.length<=25&&r.ids.length>0);assert.equal(r.page,p);seen.push(...r.ids)}
 assert.equal(seen.length,first.total);assert.equal(new Set(seen).size,first.total)
 assert.ok(seen.every(id=>db[id].name.toLowerCase().includes('dragon')&&!pool.issue(id)))
 assert.equal(edSearch(index,{...q,page:999}).page,first.pages-1);assert.equal(edSearch(index,{...q,page:-3}).page,0)
 assert.deepEqual(edSearch(index,{name:'zzzzqqqq'}),{total:0,page:0,pages:1,ids:[]})
})
test('Wyszukiwarka: nazwa, tekst, typ i podtypy, atrybut, typ potwora, poziom, ATK / DEF, archetyp, tylko legalne w TCG, sortowanie',()=>{
 const every=(q,f,min=1)=>{
  const r=edSearch(index,{size:20000,...q})
  assert.ok(r.total>=min,JSON.stringify(q)+' '+r.total);assert.equal(r.ids.length,r.total)
  for(const id of r.ids)assert.ok(f(db[id]),JSON.stringify(q)+' '+db[id].name)
  // komplet: żadna pasująca karta z indeksu nie została pominięta
  assert.equal(index.rows.filter(x=>(q.legal===false||x.legal)&&f(x.c)).length,r.total,JSON.stringify(q))
  return r
 }
 // nazwa: fragment, bez wielkości liter, kilka słów w dowolnej kolejności
 assert.deepEqual(edSearch(index,{name:'BLUE-EYES white'}).ids,edSearch(index,{name:'blue-eyes WHITE'}).ids)
 every({name:'Blue-Eyes'},c=>c.name.toLowerCase().includes('blue-eyes'),5)
 every({name:'dragon white'},c=>/dragon/i.test(c.name)&&/white/i.test(c.name),3)
 every({text:'Draw 2 cards'},c=>c.text.toLowerCase().includes('draw 2 cards'),5)
 every({kind:'spell'},c=>!!(c.type&2),1500);every({kind:'trap'},c=>!!(c.type&4),1000);every({kind:'monster'},c=>!!(c.type&1),5000)
 every({kind:'spell',sub:['quick']},c=>c.type&2&&c.type&0x10000,100)
 every({kind:'spell',sub:['normal']},c=>c.type===2,300)
 every({kind:'trap',sub:['counter']},c=>c.type&4&&c.type&0x100000,50)
 every({kind:'trap',sub:['normal']},c=>c.type===4,300)
 every({kind:'monster',sub:['link']},c=>!!(c.type&0x4000000),200)
 every({kind:'monster',sub:['effect','tuner']},c=>c.type&0x20&&c.type&0x1000,100)
 every({kind:'monster',sub:['fusion']},c=>!!(c.type&0x40),200)
 for(const kind of Object.keys(ED_SUBTYPES))for(const [key] of ED_SUBTYPES[kind])assert.ok(edSearch(index,{kind,sub:[key]}).total>0,kind+' '+key)
 every({attribute:16},c=>c.type&1&&c.attribute&16,500)
 every({race:0x2000},c=>c.type&1&&BigInt(c.race)&0x2000n,300)
 every({attribute:32,race:2,kind:'monster',level:[4,4]},c=>c.type&1&&c.attribute&32&&BigInt(c.race)&2n&&c.level===4,20)
 every({level:[10,12]},c=>c.type&1&&c.level>=10&&c.level<=12,100)
 every({kind:'monster',sub:['xyz'],level:[4,4]},c=>c.type&0x800000&&c.level===4,50)
 every({kind:'monster',sub:['link'],level:[2,null]},c=>c.type&0x4000000&&c.level>=2,100)
 every({atk:[3000,null]},c=>c.type&1&&c.attack>=3000,100)
 every({atk:[null,0]},c=>c.type&1&&c.attack===0,100)
 every({def:[2500,3000]},c=>c.type&1&&!(c.type&0x4000000)&&c.defense>=2500&&c.defense<=3000,100)
 // archetyp (setcode)
 const memento=sets.find(s=>s.name==='Memento'),blue=sets.find(s=>s.name==='Blue Eyes')
 assert.ok(memento&&blue);assert.ok(index.sets.includes(memento))
 const m=every({set:memento.code},c=>edInSet(c,memento.code),10)
 assert.ok(loaded.get('memento').deck.main.filter(id=>edInSet(db[id],memento.code)).every(id=>m.ids.includes(id)))
 assert.ok(index.sets.length>300&&index.sets.every(s=>s.name&&Number.isInteger(s.code)))
 // tylko legalne w TCG: domyślnie włączone; wyłączone pokazuje także zakazane, OCG i zapowiedzi
 assert.equal(edQuery().legal,true)
 const ban=db[BANNED[0]].name
 assert.equal(edSearch(index,{name:ban}).ids.includes(BANNED[0]),false)
 assert.equal(edSearch(index,{name:ban,legal:false,size:500}).ids.includes(BANNED[0]),true)
 assert.equal(edSearch(index,{name:db[OCG].name}).ids.includes(OCG),false)
 assert.equal(edSearch(index,{name:db[OCG].name,legal:false,size:500}).ids.includes(OCG),true)
 assert.equal(edSearch(index,{name:db[ONE[0]].name,size:500}).ids.includes(ONE[0]),true)
 // sortowanie: nazwa rosnąco i malejąco, liczby w obie strony, karty bez wartości na końcu
 const names=r=>r.ids.map(id=>db[id].name.toLowerCase())
 const sorted=a=>a.every((x,i)=>!i||a[i-1]<=x)
 const az=edSearch(index,{name:'magician',size:5000}),za=edSearch(index,{name:'magician',size:5000,desc:true})
 assert.ok(sorted(names(az)));assert.deepEqual(za.ids,az.ids.slice().reverse())
 const up=edSearch(index,{name:'magician',sort:'atk',size:5000}),down=edSearch(index,{name:'magician',sort:'atk',desc:true,size:5000})
 assert.equal(up.total,az.total);assert.equal(down.total,az.total)
 const atk=r=>r.ids.map(id=>db[id].type&1&&db[id].attack>=0?db[id].attack:null)
 const mons=a=>a.filter(v=>v!=null)
 assert.ok(sorted(mons(atk(up))));assert.ok(sorted(mons(atk(down)).reverse()));assert.ok(mons(atk(up)).length>20)
 for(const a of [atk(up),atk(down)]){const at=a.indexOf(null);assert.ok(at>0&&a.slice(at).every(v=>v==null))}
 const lv=edSearch(index,{kind:'monster',sort:'level',desc:true,size:40});assert.equal(db[lv.ids[0]].level,Math.max(...index.rows.filter(r=>r.legal&&r.c.type&1).map(r=>r.c.level)))
 assert.ok(sorted(mons(edSearch(index,{name:'magician',sort:'def',size:5000}).ids.map(id=>db[id].type&1&&!(db[id].type&0x4000000)&&db[id].defense>=0?db[id].defense:null))))
})
// Pozycja biblioteki taka, jaką strona tworzy dla talii wbudowanej (studio-presets.js: presetFinish).
function presetEntry(id){
 const p=presets.find(x=>x.id===id),{lines}=loaded.get(id)
 return {id:'preset-'+id,title:p.name,preset:id,deck:JSON.parse(JSON.stringify(lines.deck)),cards:{...lines.cards},format:lines.cardFormat,coverage:JSON.parse(JSON.stringify(lines.coverage)),
  lines:[...lines.own,...lines.lines].map(unpackLine),budget:12,scope:'solo',deep:true}
}
test('Stary preset po ID otwiera kopię, a zapis oryginału jest zablokowany',async()=>{
 const original={...presetEntry('memento'),id:'preset-mcp-x'}
 delete original.preset
 const normal={...original,id:'user-x'},marked={...normal,preset:'memento'}
 const source=readFileSync('studio-editor.js','utf8')
 const functions=source.slice(source.indexOf('function editorOpen('),source.indexOf('function editorFile('))
 const editor={work:null,lists:null},library=new Map([[original.id,original]])
 const context={editor,library,base:null,edBuiltin,edCopyEntry,edState,editorDiscard:()=>true,editorId:()=> 'copy-x',editorTitles:()=>[],editorShow:()=>{},
  presetIndex:()=>[{id:'mcp-x',name:'MCP'}],presetData:async()=>({'mcp-x':{lines:{},ydk:'',expected:0}}),edYdkRead}
 runInNewContext(functions,context)
 assert.throws(()=>edSave(original,edState(original.deck),pool),/tylko do odczytu/)
 context.editorOpen(original)
 let copy=editor.work.target
 assert.notEqual(copy,original);assert.equal(copy.id,'copy-x');assert.equal('preset' in copy,false);assert.equal(editor.work.fresh,true)
 assert.equal(edSave(copy,edState(copy.deck),pool).entry,copy)
 context.editorOpen(normal);assert.equal(editor.work.target,normal);assert.equal(editor.work.fresh,false)
 assert.equal(edSave(normal,edState(normal.deck),pool).entry,normal)
 context.editorOpen(marked);assert.notEqual(editor.work.target,marked);assert.equal('preset' in editor.work.target,false)
 assert.throws(()=>edSave(marked,edState(marked.deck),pool),/tylko do odczytu/)
 await context.editorPreset('mcp-x')
 assert.equal(editor.work.target.copyOf,'preset-mcp-x');assert.equal(editor.work.target.id,'copy-x')
})
test('Talia wbudowana otwiera się w edytorze tylko jako kopia; oryginał i pliki presets nie zmieniają się',()=>{
 const original=presetEntry('memento'),frozen=JSON.stringify(original)
 const file=readFileSync('presets/memento.lines.json','utf8'),ydk=readFileSync('memento.ydk','utf8')
 assert.throws(()=>edSave(original,edState(original.deck),pool),/tylko do odczytu/)
 const copy=edCopyEntry(original,'kopia-1',[original.title])
 assert.equal(copy.title,'Memento (kopia)');assert.equal(copy.id,'kopia-1');assert.equal('preset' in copy,false);assert.equal(copy.copyOf,'memento')
 assert.deepEqual(copy.deck,original.deck);assert.notEqual(copy.deck.main,original.deck.main);assert.notEqual(copy.lines[0],original.lines[0])
 assert.equal(copy.lines.length,original.lines.length);assert.equal(copy.lines.filter(isOwn).length,original.lines.filter(isOwn).length)
 // edycja i zapis kopii
 const s=edState(copy.deck,{title:copy.title})
 const used=copy.lines.find(isOwn).opening[0]
 while(s.deck.main.includes(used))assert.equal(edRemove(s,'main',undefined,used).ok,true)
 for(const id of MAINS.filter(id=>!s.deck.main.includes(id)).slice(0,1))for(let i=0;i<3&&s.deck.main.length<40;i++)edAdd(s,pool,id)
 const {entry,refit}=edSave(copy,s,pool)
 assert.equal(entry,copy);assert.ok(refit.stale>0)
 assert.equal(JSON.stringify(original),frozen)
 assert.equal(readFileSync('presets/memento.lines.json','utf8'),file);assert.equal(readFileSync('memento.ydk','utf8'),ydk)
 assert.equal(edCopyTitle('Memento',['Memento (kopia)']),'Memento (kopia 2)');assert.equal(edCopyTitle('Memento (kopia)',['Memento (kopia)','Memento (kopia 2)']),'Memento (kopia 3)')
 assert.equal(edCopyTitle('',[]),'Talia (kopia)')
})
test('Po zmianie talii linie solvera i własne combo z usuniętą kartą są nieaktualne, nie skasowane; wracają, gdy karta wróci',()=>{
 for(const id of ['memento','branded']){
  const copy=edCopyEntry(presetEntry(id),'kopia-'+id),total=copy.lines.length,openings=copy.coverage.length
  const look=x=>copy.cards[x]
  // bez zmian nic nie jest nieaktualne (żetony z pola nie liczą się jako karty talii)
  let r=edSave(copy,edState(copy.deck,{title:copy.title}),pool).refit
  assert.deepEqual(r,{kept:total,stale:0,restored:0,retired:0},id);assert.equal('staleLines' in copy,false)
  for(const l of copy.lines)assert.deepEqual(edLineMissing(l,copy.deck,look),[])
  // karta używana przez część linii (własne combo, jeśli talia je ma)
  const target=(copy.lines.find(isOwn)||copy.lines[0]).opening[0]
  const users=copy.lines.filter(l=>edLineNeeds(l,look).has(target)),rest=copy.lines.filter(l=>!users.includes(l))
  assert.ok(users.length>0&&rest.length>0,id+' '+users.length+' / '+rest.length)
  const s=edState(copy.deck,{title:copy.title}),copies=s.deck.main.filter(x=>x===target).length
  while(s.deck.main.includes(target))edRemove(s,'main',undefined,target)
  const filler=MAINS.find(x=>!s.deck.main.includes(x))
  for(let i=0;i<copies;i++)assert.equal(edAdd(s,pool,filler).ok,true)
  r=edSave(copy,s,pool).refit
  assert.deepEqual(r,{kept:rest.length,stale:users.length,restored:0,retired:users.length},id)
  assert.equal(edRefitText(r),'Zachowano '+rest.length+' linii, nieaktualnych '+users.length)
  assert.deepEqual(copy.lines,rest);assert.deepEqual(copy.staleLines,users)
  assert.equal(copy.lines.length+copy.staleLines.length,total)
  for(const l of copy.staleLines){assert.equal(l.stale.reason,ED_STALE);assert.ok(l.stale.missing.some(m=>m.id===target&&m.have===0&&m.need>=1))}
  assert.ok(copy.lines.every(l=>!l.stale))
  if(id==='memento')assert.ok(copy.staleLines.some(isOwn)&&copy.staleLines.some(l=>!isOwn(l)))
  // otwarcia z usuniętą kartą też schodzą z listy i wracają
  assert.ok(copy.coverage.every(c=>!c.opening.includes(target)));assert.equal(copy.coverage.length+copy.staleCoverage.length,openings)
  // drugi zapis bez zmian niczego nie rusza
  assert.deepEqual(edSave(copy,edState(copy.deck,{title:copy.title}),pool).refit,{kept:rest.length,stale:users.length,restored:0,retired:0})
  // karta wraca w jednej kopii: wracają linie, którym jedna wystarcza
  const back=edState(copy.deck,{title:copy.title})
  edRemove(back,'main',undefined,filler);assert.equal(edAdd(back,pool,target).ok,true)
  r=edSave(copy,back,pool).refit
  const single=users.filter(l=>edLineNeeds(l,look).get(target)===1)
  assert.equal(r.restored,single.length,id);assert.equal(r.stale,users.length-single.length)
  for(const l of copy.staleLines||[])assert.deepEqual(l.stale.missing.filter(m=>m.id===target).map(m=>[m.need>1,m.have]),[[true,1]])
  // wszystkie kopie wracają: komplet linii i otwarć, żadnych znaczników
  const full=edState(copy.deck,{title:copy.title})
  while(full.deck.main.includes(filler))edRemove(full,'main',undefined,filler)
  while(full.deck.main.filter(x=>x===target).length<copies)assert.equal(edAdd(full,pool,target).ok,true)
  r=edSave(copy,full,pool).refit
  assert.equal(r.kept,total);assert.equal(r.stale,0);assert.equal('staleLines' in copy,false);assert.equal('staleCoverage' in copy,false)
  assert.equal(copy.coverage.length,openings);assert.ok(copy.lines.every(l=>!('stale' in l)))
  assert.deepEqual(new Set(copy.lines.map(l=>l.key)),new Set([...rest,...users].map(l=>l.key)))
 }
})
test('Edytor: zapis nowej talii jako pozycji biblioteki; talia z błędami tylko jako szkic',()=>{
 const s=forty();s.title='  Moja talia  '
 const {entry,refit}=edSave(null,s,pool,{id:'nowa-1'})
 assert.deepEqual(refit,{kept:0,stale:0,restored:0,retired:0})
 assert.deepEqual({id:entry.id,title:entry.title,format:entry.format,scope:entry.scope,lines:entry.lines,coverage:entry.coverage},{id:'nowa-1',title:'Moja talia',format,scope:'hands',lines:[],coverage:[]})
 assert.deepEqual(entry.deck,s.deck);assert.notEqual(entry.deck.main,s.deck.main)
 // dane kart jak z silnika (lookup): komplet dla każdej karty talii
 assert.deepEqual(Object.keys(entry.cards).map(Number).sort(),[...new Set(s.deck.main)].sort())
 const c=entry.cards[MAINS[0]];assert.equal(c.name,db[MAINS[0]].name);assert.equal(typeof c.race,'number');assert.equal(typeof c.text,'string')
 assert.deepEqual(edCards([MAINS[0],1],pool),{[MAINS[0]]:c})
 assert.throws(()=>edSave(null,s,pool),/identyfikatora/)
 // talia z błędami
 edRemove(s,'main',0)
 assert.throws(()=>edSave(null,s,pool,{id:'x'}),/nie może być zapisana jako gotowa do analizy[\s\S]*Main Deck: 39 kart/)
 assert.equal(edRefusal(s.deck,pool,BANNED[0],'side')?.includes('zakazana'),true)
 // nagłówek YDK idzie z talią
 const h=edState(forty().deck,{header:'#created by Test',title:'Z nagłówkiem'})
 assert.equal(edSave(null,h,pool,{id:'h'}).entry.header,'#created by Test')
 // znacznik talii z edytora: taka pozycja nie zostaje pozycją talii wbudowanej, nawet z identyczną listą
 assert.equal(entry.edited,true)
})
test('Moduł edytora wchodzi do strony: jedyny import (deck-format.js, wycinany w stronie), bez DOM i bez zegara',()=>{
 const src=readFileSync('deck-editor.js','utf8')
 assert.deepEqual(src.match(/^[ \t]*import\b.*$/gm),["import {dfFormat,dfCardIssue,dfLimit,dfCardPoints,dfCheck,dfLabel,dfUpcomingReason} from './deck-format.js'"])
 assert.equal(/\b(document|window|localStorage|Date\.now|performance\.now|Math\.random|require)\b/.test(src),false)
 // studio-build.js zamienia tylko „export function” i „export const”
 assert.deepEqual(src.match(/^export (?!function |const )/gm),null)
})
test('Analiza zapisanej talii dołącza linie do tej talii: własne combo, zachowane i nieaktualne linie zostają',()=>{
 const copy=edCopyEntry(presetEntry('memento'),'kopia-a'),look=x=>copy.cards[x]
 // usuń kartę startową części linii solvera i zapisz: zostają linie zachowane i nieaktualne
 const gone=copy.lines.find(l=>!isOwn(l)).opening[0]
 const s=edState(copy.deck,{title:copy.title}),n=s.deck.main.filter(x=>x===gone).length
 while(s.deck.main.includes(gone))edRemove(s,'main',undefined,gone)
 const filler=MAINS.find(x=>!s.deck.main.includes(x))
 for(let i=0;i<n;i++)edAdd(s,pool,filler)
 const {entry,refit}=edSave(copy,s,pool)
 assert.ok(refit.stale>0&&refit.kept>0)
 const kept=entry.lines.slice(),stale=entry.staleLines.slice(),own=kept.filter(isOwn).length
 // wynik analizy tej samej listy: dwie nowe linie (inne pole) i jedna już znana
 const fresh=(l,key)=>({...JSON.parse(JSON.stringify(l)),key,frames:JSON.parse(JSON.stringify(l.frames)).map((f,i,a)=>i===a.length-1?{...f,monsters:[],m:f.m.map(()=>null)}:f)})
 const solver=kept.filter(l=>!isOwn(l))
 const result={id:'wynik',title:'Wynik',deck:JSON.parse(JSON.stringify(entry.deck)),cards:{[filler]:edCards([filler],pool)[filler]},format,coverage:[{opening:[filler],runs:2,issues:[]}],
  lines:[JSON.parse(JSON.stringify(solver[0])),fresh(solver[0],'nowa-1'),fresh(solver.find(l=>l.opening.join()!==solver[0].opening.join()),'nowa-2')],budget:2,scope:'solo',threads:1,deep:true,seconds:1.5}
 const r=edAdopt(entry,result,presetMerge)
 assert.equal(r.entry,entry);assert.deepEqual(r.adopted,{added:2,skipped:1,openings:1})
 assert.equal(entry.lines.length,kept.length+2);assert.equal(entry.lines.filter(isOwn).length,own)
 for(const l of kept)assert.ok(entry.lines.includes(l))
 assert.deepEqual(entry.staleLines,stale)
 assert.deepEqual({budget:entry.budget,scope:entry.scope,deep:entry.deep,seconds:entry.seconds},{budget:2,scope:'solo',deep:true,seconds:1.5})
 assert.equal(entry.id,'kopia-a');assert.equal(entry.title,'Memento (kopia)')
 // nieaktualne linie nadal wracają, gdy karta wróci
 const back=edState(entry.deck,{title:entry.title})
 while(back.deck.main.includes(filler))edRemove(back,'main',undefined,filler)
 for(let i=0;i<n;i++)assert.equal(edAdd(back,pool,gone).ok,true)
 assert.equal(edSave(entry,back,pool).refit.restored,stale.length)
 // inna lista kart albo talia wbudowana: wynik zostaje osobną pozycją
 const other={...result,deck:{...result.deck,main:result.deck.main.slice().reverse()}}
 assert.deepEqual(edAdopt(entry,other,presetMerge),{entry:other,adopted:null})
 assert.deepEqual(edAdopt(null,result,presetMerge),{entry:result,adopted:null})
 const builtin=presetEntry('memento'),lines=builtin.lines.length
 assert.deepEqual(edAdopt(builtin,{...result,deck:builtin.deck},presetMerge).adopted,null);assert.equal(builtin.lines.length,lines)
})
test('Strona zawiera edytor talii: skrypt kompiluje się, lista TCG i baza kart w stronie dają te same limity i tę samą pulę',()=>{
 const html=readFileSync('studio.html','utf8')
 const at=html.lastIndexOf('<script>'),js=html.slice(at+8,html.indexOf('</script>',at))
 for(const name of ['editorView','editorOpen','editorPreset','editorSave','editorAdopt','editorDrag','edSearch','edProblems','edRefit','edYdkText'])assert.match(js,new RegExp('function '+name+'\\('),name)
 assert.equal(/^\s*(import|export)\b/m.test(js),false)
 assert.doesNotThrow(()=>new PageScript(js))
 assert.match(js,/const primary=\[[^\]\n]*\bED_TAB\b/);assert.match(html,/<button id="editDeck"/)
 // lista TCG ze strony
 const embedded=html.match(/<script id="lflist" type="text\/plain">([^<]*)<\/script>/)[1]
 const payload=JSON.parse(gunzipSync(Buffer.from(html.match(/<script id="payload" type="application\/octet-stream">([^<]*)<\/script>/)[1],'base64')))
 const page=edPool(payload.db,embedded)
 assert.equal(page.format,format)
 assert.equal(Object.keys(payload.db).length,Object.keys(db).length)
 for(const id of Object.keys(db)){
  assert.equal(page.limit(id),pool.limit(id),id)
  assert.equal(page.issue(id),tcgIssue(Number(id)),id)
 }
 // archetypy do filtra są w pakiecie strony
 assert.ok(edSetNames(payload.scripts['archetype_setcode_constants.lua']).some(s=>s.name==='Memento'))
 assert.equal(edIndex(page,edSetNames(payload.scripts['archetype_setcode_constants.lua'])).size,index.size)
})

// ───── Formaty talii (TCG z datą listy, Genesys) i talie nielegalne ─────
// Daty są stałe: „dziś” podaje test (dfChoices / dfDefault), moduły nie czytają zegara.
const lists=dfLists(dfPack(JSON.parse(readFileSync('data/lists/index.json','utf8')),f=>readFileSync('data/lists/'+f,'utf8')))
const poolOf=rules=>edPool(db,null,dfFormatOf(rules,lists))
const GDEF=lists.default.genesys,TDEF=lists.default.tcg
const LINKS=find((c,r)=>r.legal&&c.type&0x4000000,3)
// Talia 40 kart bez punktów Genesys i legalna w obu formatach.
function plain40(gpool){
 const ok=MAINS.filter(id=>!gpool.points(id)&&!gpool.issue(id)).slice(0,14)
 assert.equal(ok.length,14)
 const s=edState()
 for(const id of ok.slice(0,13))for(let i=0;i<3;i++)assert.equal(edAdd(s,gpool,id).ok,true)
 assert.equal(edAdd(s,gpool,ok[13]).ok,true)
 return s
}
test('Format talii: zapis i odczyt z formatem, datą i limitem; stara talia bez tych pól to TCG z domyślną listą',()=>{
 const rules={format:'genesys',date:'2026-12-04',cap:80},gpool=poolOf(rules)
 assert.deepEqual(gpool.rules,rules);assert.equal(gpool.genesys,true);assert.match(gpool.format,/Genesys \(limit 80 pkt\)/)
 const s=plain40(gpool);s.title='Genesys 80';s.rules=gpool.rules
 const {entry}=edSave(null,s,gpool,{id:'g-1'})
 assert.deepEqual(entry.rules,rules);assert.equal(entry.illegal,undefined)
 // zapis w bibliotece (IndexedDB / JSON) i ponowne otwarcie: te same zasady, bez niezapisanych zmian
 const back=JSON.parse(JSON.stringify(entry))
 assert.deepEqual(dfRules(back.rules,lists),rules)
 const again=edState(back.deck,{title:back.title,rules:dfRules(back.rules,lists)})
 assert.equal(edDirty(again),false)
 again.rules={...again.rules,cap:100};assert.equal(edDirty(again),true)
 edMarkSaved(again);assert.equal(edDirty(again),false)
 // limit 0 jest dozwolony; zły limit wraca do 100
 assert.deepEqual(dfRules({format:'genesys',date:GDEF,cap:0},lists),{format:'genesys',date:GDEF,cap:0})
 assert.deepEqual(dfRules({format:'genesys',cap:-3},lists),{format:'genesys',date:GDEF,cap:100})
 // stara talia (bez pól), nieznany format albo data: TCG / domyślna lista
 const old={id:'stara',title:'Stara',deck:s.deck,cards:{},lines:[],coverage:[]}
 assert.deepEqual(dfRules(old.rules,lists),{format:'tcg',date:TDEF})
 assert.deepEqual(dfRules({format:'ocg',date:'2001-01-01'},lists),{format:'tcg',date:TDEF})
 assert.deepEqual(dfRules({format:'tcg',date:'1999-01-01'},lists),{format:'tcg',date:TDEF})
 assert.equal(edLax(old),false);assert.equal(edLax(entry),true)
 assert.deepEqual(edMark(old),{});assert.deepEqual(edMark(entry),{rules})
 // domyślna lista TCG ma te same limity co lista silnika (0TCG.lflist.conf)
 const tpool=poolOf(null)
 for(const id of [...BANNED,...ONE,...TWO,...MAINS])assert.equal(tpool.limit(id),pool.limit(id),String(id))
})
test('Talia nielegalna: karty zakazane, spoza puli i ponad limit tylko po włączeniu; zapis tylko po potwierdzeniu, z oznaczeniem',()=>{
 const gpool=poolOf({format:'genesys',date:GDEF,cap:100}),s=plain40(gpool)
 s.rules=gpool.rules
 // domyślnie edytor odmawia; z lax (przełącznik „Pozwól na karty nielegalne”) karta wchodzi
 const r=edAdd(s,gpool,LINKS[0])
 assert.equal(r.ok,false);assert.match(r.reason,/Link, zakazany w Genesys/)
 assert.equal(edAdd(s,gpool,LINKS[0],undefined,undefined,true).ok,true)
 const tpool=poolOf({format:'tcg',date:TDEF}),t=forty()
 assert.equal(edAdd(t,tpool,BANNED[0],'side').ok,false)
 assert.equal(edAdd(t,tpool,BANNED[0],'side',undefined,true).ok,true)
 assert.equal(edAdd(t,tpool,OCG,'side',undefined,true).ok,true)
 for(let i=0;i<3;i++)edAdd(t,tpool,MAINS[0],'side',undefined,true)
 assert.equal(edCopies(t.deck,tpool,MAINS[0]),6)
 // sekcja i rozmiar nadal obowiązują
 assert.match(edAdd(t,tpool,EXTRAS[0],'main',undefined,true).reason,/Extra/)
 assert.equal(edAdd(edState(),tpool,999999999,'main',undefined,true).ok,false)
 const kinds=edProblems(t.deck,tpool).map(p=>p.kind)
 for(const k of ['banned','pool','copies'])assert.ok(kinds.includes(k),k)
 // zapis bez potwierdzenia: odmowa z listą problemów; z potwierdzeniem: oznaczenie
 assert.throws(()=>edSave(null,s,gpool,{id:'n-1'}),/Zapisz mimo to[\s\S]*Link/)
 const {entry}=edSave(null,s,gpool,{id:'n-1',title:'Nielegalna',illegal:true})
 assert.equal(entry.illegal.label,'nielegalna w Genesys ('+GDEF.split('-').reverse().join('.')+')')
 assert.equal(entry.illegal.label,'nielegalna w Genesys (21.12.2026)')
 assert.deepEqual({format:entry.illegal.format,date:entry.illegal.date,cap:entry.illegal.cap,count:entry.illegal.count},{format:'genesys',date:GDEF,cap:100,count:1})
 assert.match(entry.illegal.problems[0],/Link, zakazany w Genesys/)
 assert.equal(edMarkText(entry),'⚠ nielegalna w Genesys (21.12.2026)')
 assert.equal(edLax(entry),true);assert.deepEqual(edMark(entry).illegal,entry.illegal)
 // oznaczenie na liście talii (wybór talii w aplikacji, solverze i Treningu z AI)
 assert.equal(deckLabels([entry]).get('n-1'),'Nielegalna · ⚠ nielegalna w Genesys (21.12.2026)')
 assert.equal(deckLabels([{id:'z',title:'Zwykła',lines:[]}]).get('z'),'Zwykła')
 // talia poprawiona i zapisana ponownie traci oznaczenie
 const fix=edState(entry.deck,{title:entry.title,rules:entry.rules})
 edRemove(fix,'extra',undefined,LINKS[0])
 assert.equal(edSave(entry,fix,gpool).entry.illegal,undefined)
 // inny limit punktów jest w oznaczeniu
 const zero=poolOf({format:'genesys',date:GDEF,cap:0})
 assert.equal(edIllegalLabel(zero),'nielegalna w Genesys (21.12.2026, limit 0 pkt)')
 assert.equal(edIllegalLabel(poolOf({format:'tcg',date:'2015-04-01'})),'nielegalna w TCG (01.04.2015)')
 // silnik: talia nielegalna przechodzi tylko z lenient (edLax); karta spoza bazy i zła strefa nadal są błędem
 const text=edYdkText(t.deck)
 assert.throws(()=>parse(text),/zakazan|Limit kopii|Poza pulą/)
 assert.deepEqual(parse(text,{lenient:true}),t.deck)
 assert.throws(()=>parse('#main\n999999999\n#extra\n!side\n',{lenient:true}),/Brak karty/)
 assert.throws(()=>parse('#main\n'+EXTRAS[0]+'\n#extra\n!side\n',{lenient:true}),/Błędna strefa/)
})
test('Filtr „Tylko legalne w formacie”: według formatu i daty listy; potwory Link ukryte w Genesys',()=>{
 // karta zakazana na najnowszej liście TCG, dozwolona na starszej (wydana przed końcem jej okresu)
 const newest=poolOf({format:'tcg',date:TDEF})
 let pair=null
 for(const id of BANNED){
  if(!index.rows.some(r=>r.id===id))continue
  const e=lists.entries('tcg').slice().reverse().find(e=>e.date<TDEF&&!poolOf({format:'tcg',date:e.date}).issue(id))
  if(e){pair=[id,e.date];break}
 }
 assert.ok(pair,'karta zakazana dziś, dozwolona wcześniej')
 const [id,date]=pair,older=poolOf({format:'tcg',date})
 const q={name:db[id].name,size:500}
 assert.equal(edSearch(index,q,newest).ids.includes(id),false)
 assert.equal(edSearch(index,q,older).ids.includes(id),true)
 assert.equal(edSearch(index,{...q,legal:false},newest).ids.includes(id),true)
 assert.equal(edStatus(newest,id)[0],'banned');assert.notEqual(edStatus(older,id)[0],'banned')
 // Link: w TCG widoczny, w Genesys ukryty (i z powodem), po wyłączeniu filtra widoczny
 const g=poolOf({format:'genesys',date:GDEF}),lq={name:db[LINKS[0]].name,size:500}
 assert.equal(edSearch(index,lq,newest).ids.includes(LINKS[0]),true)
 assert.equal(edSearch(index,lq,g).ids.includes(LINKS[0]),false)
 assert.equal(edSearch(index,{...lq,legal:false},g).ids.includes(LINKS[0]),true)
 assert.deepEqual(edStatus(g,LINKS[0]),['genesys','potwór Link, zakazany w Genesys'])
 // karta wydana w TCG po okresie listy historycznej jest poza pulą tej listy
 const fresh=lists.released(),late=[...fresh].find(([code,d])=>d>='2025-01-01'&&index.rows.some(r=>r.id===code&&r.legal))
 const old=poolOf({format:'tcg',date:'2015-04-01'})
 assert.equal(old.kind(late[0]),'unreleased');assert.equal(edSearch(index,{name:db[late[0]].name,size:500},old).ids.includes(late[0]),false)
})
test('Licznik punktów Genesys: suma Main + Extra + Side, przekroczenie limitu wyraźne',()=>{
 const g=poolOf({format:'genesys',date:GDEF,cap:100})
 const scored=find((c,r)=>r.legal&&!(c.type&0x4802040)&&!g.issue(r.id)&&g.points(r.id)>=10&&g.points(r.id)<=30,1)[0]
 assert.ok(scored)
 const p=g.points(scored),s=plain40(g)
 edRemove(s,'main',0);edRemove(s,'main',0)
 for(let i=0;i<2;i++)assert.equal(edAdd(s,g,scored).ok,true)
 assert.equal(edAdd(s,g,scored,'side').ok,true)
 assert.deepEqual(edStatus(g,scored),['points',p+' pkt Genesys za kopię, do 3 kopii'])
 const check=edCheck(s.deck,g)
 assert.deepEqual({total:check.points.total,cap:check.points.cap},{total:3*p,cap:100})
 assert.deepEqual(check.points.cards,[{code:g.same(scored),name:db[scored].name,points:p,copies:3,total:3*p}])
 assert.equal(dfPointsText(check.points).text,3*p+' / 100 pkt');assert.equal(dfPointsText(check.points).over,0)
 assert.equal(check.ok,true)
 // ten sam stos przy limicie mniejszym niż suma: przekroczenie i problem „points”
 const low=poolOf({format:'genesys',date:GDEF,cap:3*p-1}),over=edCheck(s.deck,low)
 assert.deepEqual(dfPointsText(over.points),{text:3*p+' / '+(3*p-1)+' pkt',over:1,label:'Punkty Genesys: '+3*p+' z '+(3*p-1)+', ponad limit o 1'})
 assert.deepEqual(over.problems.map(x=>x.kind),['points'])
 assert.equal(dfPointsText(edCheck(s.deck,poolOf({format:'tcg',date:TDEF})).points),null)
})
test('Domyślna lista Genesys: przed 21.12.2026 z dopiskiem „obowiązuje od 21.12.2026”, potem bez niego',()=>{
 assert.equal(GDEF,'2026-12-21')
 const before=dfChoices(lists.entries('genesys'),'2026-12-18')
 assert.deepEqual(dfDefault(lists,'genesys','2026-12-18'),{date:'2026-12-21',note:'obowiązuje od 21.12.2026'})
 assert.equal(before[0].label,'2026-12-21 · obowiązuje od 21.12.2026');assert.equal(before[0].future,true)
 assert.equal(before.find(x=>x.now).date,'2026-12-04');assert.equal(before[1].label,'2026-12-04 · obowiązuje teraz')
 assert.equal(before.at(-1).date,lists.entries('genesys')[0].date)
 for(const today of ['2026-12-20'])assert.equal(dfDefault(lists,'genesys',today).note,'obowiązuje od 21.12.2026')
 for(const today of ['2026-12-21','2027-01-05']){
  const after=dfChoices(lists.entries('genesys'),today)
  assert.deepEqual(dfDefault(lists,'genesys',today),{date:'2026-12-21',note:'obowiązuje teraz'})
  assert.equal(after[0].label,'2026-12-21 · obowiązuje teraz');assert.equal(after.some(x=>x.future),false)
  assert.equal(after[1].label,'2026-12-04 · do 20.12.2026')
 }
 // TCG: najnowsza lista z października obowiązuje; historyczne z datą końca
 assert.deepEqual(dfDefault(lists,'tcg','2026-12-18'),{date:TDEF,note:'obowiązuje teraz'})
 const tcg=dfChoices(lists.entries('tcg'),'2026-12-18')
 assert.equal(tcg.length,lists.entries('tcg').length);assert.equal(tcg[0].date,TDEF)
 assert.match(tcg.at(-1).label,/^2012-03-01 · do 31\.08\.2012$/)
})
test('Strona zawiera spakowane listy formatów i moduł deck-format.js bez importów',()=>{
 const html=readFileSync('studio.html','utf8')
 const packed=JSON.parse(gunzipSync(Buffer.from(html.match(/<script id="formats" type="application\/octet-stream">([^<]*)<\/script>/)[1],'base64')))
 assert.deepEqual(packed,dfPack(JSON.parse(readFileSync('data/lists/index.json','utf8')),f=>readFileSync('data/lists/'+f,'utf8')))
 const at=html.lastIndexOf('<script>'),js=html.slice(at+8,html.indexOf('</script>',at))
 for(const name of ['dfLists','dfCheck','dfChoices','dfDefault','edLax','edMark','editorFormatBar','editorConfirm','editorSetRules'])assert.match(js,new RegExp('function '+name+'\\('),name)
 assert.equal(/^\s*(import|export)\b/m.test(js),false)
 const src=readFileSync('deck-format.js','utf8')
 assert.equal(/^\s*import\b/m.test(src),false)
 assert.equal(/\b(document|window|localStorage|Date\.now|performance\.now|Math\.random|require)\b/.test(src),false)
 assert.deepEqual(src.match(/^export (?!function |const )/gm),null)
})
