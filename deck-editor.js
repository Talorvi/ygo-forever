// Edytor talii: stan talii (Main / Extra / Side), kontrola TCG na żywo, wyszukiwarka po całej bazie kart, YDK oraz
// dopasowanie zapisanych linii do zmienionej talii. Strona i Node, bez DOM i bez silnika (testy: deck-editor.test.js).
// Zasady są te same co w cards.js (parse, tcgIssue): pula kart TCG, lista zakazanych i limitowanych, wspólny limit kopii
// w Main + Extra + Side, rozmiary 40–60 / 0–15 / 0–15, potwory Fusion / Synchro / Xyz / Link tylko w Extra Decku.
// Z formatem (edPool z fmt) kontrola idzie przez deck-format.js: lista TCG z wybranej daty albo Genesys (punkty, bez Link i Pendulum).
// Jedyny import (deck-format.js) studio-build.js wycina, bo w stronie oba moduły są w jednym skrypcie.
import {dfFormat,dfCardIssue,dfLimit,dfCardPoints,dfCheck,dfLabel,dfUpcomingReason} from './deck-format.js'
export const ED_SECTIONS=['main','extra','side']
export const ED_SIZE={main:[40,60],extra:[0,15],side:[0,15]}
export const ED_LABEL={main:'Main Deck',extra:'Extra Deck',side:'Side Deck'}
const ED_EXTRA=0x4802040,ED_TOKEN=0x4000
export const ED_ATTRIBUTES=[[1,'EARTH'],[2,'WATER'],[4,'FIRE'],[8,'WIND'],[16,'LIGHT'],[32,'DARK'],[64,'DIVINE']]
export const ED_RACES=['Warrior','Spellcaster','Fairy','Fiend','Zombie','Machine','Aqua','Pyro','Rock','Winged Beast','Plant','Insect','Thunder','Dragon','Beast','Beast-Warrior','Dinosaur','Fish','Sea Serpent','Reptile','Psychic','Divine-Beast','Creator God','Wyrm','Cyberse','Illusion'].map((name,i)=>[2**i,name])
// Rodzaj karty i podtypy: [klucz, etykieta, bit typu] (dla „normal” zaklęć i pułapek: brak bitów podtypu).
export const ED_KINDS=[['monster','Potwór',1],['spell','Zaklęcie',2],['trap','Pułapka',4]]
export const ED_SUBTYPES={
 monster:[['normal','Normal',0x10],['effect','Effect',0x20],['ritual','Ritual',0x80],['fusion','Fusion',0x40],['synchro','Synchro',0x2000],['xyz','Xyz',0x800000],['link','Link',0x4000000],['pendulum','Pendulum',0x1000000],['tuner','Tuner',0x1000],['flip','Flip',0x200000],['toon','Toon',0x400000],['spirit','Spirit',0x200],['union','Union',0x400],['gemini','Gemini',0x800]],
 spell:[['normal','Normal',0],['quick','Quick-Play',0x10000],['continuous','Continuous',0x20000],['equip','Equip',0x40000],['field','Field',0x80000],['ritual','Ritual',0x80]],
 trap:[['normal','Normal',0],['continuous','Continuous',0x20000],['counter','Counter',0x100000]]
}
const ED_PLAIN=0x10000|0x20000|0x40000|0x80000|0x100000|0x80
export const ED_SORTS=[['name','Nazwa'],['level','Poziom / ranga / Link'],['atk','ATK'],['def','DEF']]

// ───── Pula kart ─────
// db: kod → karta (jak w pakiecie strony: name, text, type, attack, defense, level, attribute, race, setcodes, ot, alias);
// list: treść pliku lflist (pierwszy wiersz „!nazwa”, potem „kod limit”).
export function edPool(db,list,fmt){
 if(fmt)return edFormatPool(db,dfFormat(fmt))
 const format=(/^!(.+)/m.exec(list||'')?.[1]||'TCG').trim()
 const limits=new Map([...(list||'').matchAll(/^(\d+)\s+([0123])\b/gm)].map(m=>[+m[1],+m[2]]))
 const card=id=>db[id]||null
 const same=id=>{const c=card(id);return c?c.alias||c.code||+id:+id}
 const limit=id=>limits.get(same(id))??3
 // Powód, dla którego karta nie może grać w TCG (jak tcgIssue w cards.js), albo null.
 const issue=id=>{
  const c=card(id)
  if(!c)return 'brak w bazie kart'
  if(c.type&ED_TOKEN)return 'żeton, poza pulą TCG'
  if(c.ot&0x100)return dfUpcomingReason(c)
  if(!(c.ot&2))return 'karta tylko z OCG, poza pulą TCG'
  if(limit(id)===0)return 'zakazana na liście '+format
  return null
 }
 return {db,format,card,same,limit,issue,kind:id=>{const i=issue(id);return i?i.startsWith('zakazana')?'banned':i.startsWith('zapowiedź')?'upcoming':'pool':null},points:()=>null,name:id=>card(id)?.name||'#'+id}
}
// Pula według formatu z deck-format.js (dfFormat): TCG z listy z daty albo Genesys. rules: zasady zapisywane z talią.
function edFormatPool(db,f){
 const card=id=>db[id]||null
 const same=id=>{const c=card(id);return c?c.alias||c.code||+id:+id}
 const found=new Map()
 const look=id=>{
  id=+id
  if(!found.has(id))found.set(id,dfCardIssue(card(id),same(id),f))
  return found.get(id)
 }
 const rules={format:f.format,date:f.date,...(f.genesys?{cap:f.cap}:{})}
 return {db,format:f.name,fmt:f,rules,genesys:f.genesys,cap:f.cap,card,same,limit:id=>dfLimit(same(id),f),issue:id=>look(id)?.reason||null,kind:id=>look(id)?.kind||null,
  points:id=>dfCardPoints(same(id),id,f,card(id)),name:id=>card(id)?.name||'#'+id}
}
export function edIsExtra(c){return !!(c&&c.type&ED_EXTRA)}
// Sekcja, do której karta trafia po kliknięciu w wynikach.
export function edHome(pool,id){return edIsExtra(pool.card(id))?'extra':'main'}
// Status na liście TCG do podglądu karty: [klucz, opis].
// W Genesys: potwory Link i Pendulum ['genesys', powód], karty z punktami ['points', opis], pozostałe ['free', opis].
export function edStatus(pool,id){
 const issue=pool.issue(id)
 if(issue){const k=pool.kind(id);return [k==='banned'?'banned':k==='genesys'?'genesys':'out',issue]}
 if(pool.genesys){const p=pool.points(id);return p?['points',p+' pkt Genesys za kopię, do 3 kopii']:['free','0 pkt Genesys, do 3 kopii']}
 const n=pool.limit(id)
 return n===1?['limited','limit 1 kopii na liście '+pool.format]:n===2?['semi','limit 2 kopii na liście '+pool.format]:['free','bez ograniczeń, do 3 kopii']
}

// ───── Stan talii z cofaniem ─────
const edLists=d=>({main:[...(d?.main||[])].map(Number),extra:[...(d?.extra||[])].map(Number),side:[...(d?.side||[])].map(Number)})
const edSnap=d=>JSON.stringify([d.main,d.extra,d.side])
// rules: format, data listy i limit punktów talii; zmiana zasad też jest niezapisaną zmianą.
export function edState(deck,{header=null,title='',rules=null}={}){
 const d=edLists(deck)
 return {deck:d,header,title,rules,past:[],future:[],saved:edSnap(d),savedTitle:title,savedRules:JSON.stringify(rules)}
}
export function edDirty(s){return edSnap(s.deck)!==s.saved||s.title!==s.savedTitle||JSON.stringify(s.rules??null)!==(s.savedRules??'null')}
export function edMarkSaved(s){s.saved=edSnap(s.deck);s.savedTitle=s.title;s.savedRules=JSON.stringify(s.rules??null)}
const ED_HISTORY=200
// Krok historii to para [talia, nagłówek YDK]: cofnięcie importu przywraca też poprzedni nagłówek.
function edCommit(s,next){
 if(edSnap(next)===edSnap(s.deck))return false
 s.past.push([s.deck,s.header])
 if(s.past.length>ED_HISTORY)s.past.shift()
 s.future=[]
 s.deck=next
 return true
}
export function edUndo(s){
 if(!s.past.length)return false
 s.future.push([s.deck,s.header]);[s.deck,s.header]=s.past.pop()
 return true
}
export function edRedo(s){
 if(!s.future.length)return false
 s.past.push([s.deck,s.header]);[s.deck,s.header]=s.future.pop()
 return true
}
// Liczba kopii karty (wszystkie grafiki tej samej karty razem) w Main + Extra + Side.
export function edCopies(deck,pool,id){
 const key=pool.same(id)
 let n=0
 for(const sec of ED_SECTIONS)for(const x of deck[sec])if(pool.same(x)===key)n++
 return n
}
// Czy karta może wejść do sekcji: null albo powód odmowy. moving: karta jest przenoszona, więc limit kopii już ją obejmuje.
// lax: talia może być nielegalna (karty spoza puli, zakazane i ponad limit wchodzą); sekcja i rozmiar nadal obowiązują.
export function edRefusal(deck,pool,id,section,moving=false,lax=false){
 const c=pool.card(id),name=pool.name(id)
 const issue=pool.issue(id)
 if(issue&&(!lax||!c))return name+': '+issue
 if(section!=='side'&&edIsExtra(c)!==(section==='extra'))return name+': '+(edIsExtra(c)?'potwór z Extra Decku, pasuje tylko do Extra albo Side':'ta karta nie należy do Extra Decku')
 if(!moving&&!lax){
  const have=edCopies(deck,pool,id),limit=pool.limit(id)
  if(have>=limit)return name+': '+(limit===3?'najwyżej 3 kopie w Main + Extra + Side':'lista '+pool.format+' pozwala na '+limit+(limit===1?' kopię':' kopie'))+' (w talii '+have+')'
 }
 if(deck[section].length>=ED_SIZE[section][1])return ED_LABEL[section]+' jest pełny ('+ED_SIZE[section][1]+' kart)'
 return null
}
// Dodaje kartę; section domyślnie według rodzaju karty. Zwraca {ok,section} albo {ok:false,reason}.
export function edAdd(s,pool,id,section,index,lax=false){
 id=Number(id)
 section=section||edHome(pool,id)
 if(!ED_SECTIONS.includes(section))return {ok:false,reason:'Nieznana sekcja talii'}
 const reason=edRefusal(s.deck,pool,id,section,false,lax)
 if(reason)return {ok:false,reason}
 const next=edLists(s.deck),at=Number.isInteger(index)?Math.max(0,Math.min(index,next[section].length)):next[section].length
 next[section].splice(at,0,id)
 edCommit(s,next)
 return {ok:true,section,index:at}
}
// Usuwa kartę z pozycji; bez indeksu ostatnią kopię tego kodu w sekcji.
export function edRemove(s,section,index,id){
 const list=s.deck[section]
 if(!list)return {ok:false,reason:'Nieznana sekcja talii'}
 const at=Number.isInteger(index)?index:list.lastIndexOf(Number(id))
 if(at<0||at>=list.length)return {ok:false,reason:'Tej karty nie ma w sekcji '+ED_LABEL[section]}
 const next=edLists(s.deck),[gone]=next[section].splice(at,1)
 edCommit(s,next)
 return {ok:true,section,id:gone}
}
// Przenosi kartę między sekcjami albo zmienia jej miejsce w sekcji.
export function edMove(s,pool,from,index,to,at,lax=false){
 const list=s.deck[from]
 if(!list||!s.deck[to])return {ok:false,reason:'Nieznana sekcja talii'}
 if(!(index>=0&&index<list.length))return {ok:false,reason:'Tej karty nie ma w sekcji '+ED_LABEL[from]}
 const id=list[index],next=edLists(s.deck)
 next[from].splice(index,1)
 if(from!==to){
  const reason=edRefusal(next,pool,id,to,true,lax)
  if(reason)return {ok:false,reason}
 }
 const spot=Number.isInteger(at)?Math.max(0,Math.min(at,next[to].length)):next[to].length
 next[to].splice(spot,0,id)
 return {ok:true,changed:edCommit(s,next),section:to,index:spot,id}
}
export function edClear(s,section){
 const next=edLists(s.deck)
 for(const sec of section?[section]:ED_SECTIONS)next[sec]=[]
 return edCommit(s,next)
}
// Podmienia całą talię (import YDK do edytora); poprzednia zostaje w historii cofania.
export function edReplace(s,deck,header){
 const changed=edCommit(s,edLists(deck))
 if(header!==undefined)s.header=header
 return changed
}
// Kolejność jak w edytorach talii: potwory (poziom malejąco, ATK malejąco), zaklęcia, pułapki; w Extra Fusion, Synchro, Xyz, Link.
function edRank(c){
 if(!c)return [9,0,0,0]
 const t=c.type
 if(t&ED_EXTRA)return [t&0x40?0:t&0x2000?1:t&0x800000?2:3,-c.level,-c.attack,0]
 if(t&1)return [0,-c.level,-c.attack,-c.defense]
 const sub=t&ED_PLAIN
 return [t&2?1:2,sub,0,0]
}
export function edCompare(pool){
 return (a,b)=>{
  const x=edRank(pool.card(a)),y=edRank(pool.card(b))
  for(let i=0;i<4;i++)if(x[i]!==y[i])return x[i]-y[i]
  return pool.name(a).localeCompare(pool.name(b),'en')||a-b
 }
}
export function edSort(s,pool,section){
 const next=edLists(s.deck),cmp=edCompare(pool)
 for(const sec of section?[section]:ED_SECTIONS)next[sec].sort(cmp)
 return edCommit(s,next)
}

// ───── Kontrola TCG ─────
// Lista problemów talii: {kind,section,code,name,reason,text}. Pusta lista = talia gotowa do analizy.
// kind: unknown | pool | upcoming | banned | limit | section | size.
// Pula z formatem: lista z deck-format.js (dfCheck), także kind unreleased | genesys | copies | points.
export function edProblems(deck,pool){
 if(pool.fmt)return dfCheck(deck,pool.card,pool.fmt).problems
 const out=[],seen=new Set()
 const add=(kind,section,code,reason)=>{
  const key=kind+'|'+(kind==='limit'?pool.same(code):code)+'|'+(kind==='limit'?'':section)
  if(seen.has(key))return
  seen.add(key)
  const name=code==null?null:pool.name(code)
  out.push({kind,section,code:code??null,name,reason,text:(name?name+(pool.card(code)?' ('+code+')':'')+': ':'')+reason})
 }
 const counts=new Map()
 for(const section of ED_SECTIONS)for(const id of deck[section]){
  const c=pool.card(id)
  if(!c){add('unknown',section,id,'brak w bazie kart (kod '+id+')');continue}
  const issue=pool.issue(id),kind=issue&&pool.kind(id)
  // Zapowiedź w talii nielegalnej liczy się dalej jak zwykła karta (sekcja, limit kopii).
  if(issue){add(kind==='banned'||kind==='upcoming'?kind:'pool',section,id,issue);if(kind!=='upcoming')continue}
  if(section!=='side'&&edIsExtra(c)!==(section==='extra'))add('section',section,id,section==='extra'?'nie należy do Extra Decku':'potwór z Extra Decku leży w Main Decku')
  const key=pool.same(id)
  counts.set(key,(counts.get(key)||0)+1)
 }
 for(const [key,n] of counts){
  const limit=pool.limit(key)
  if(n>limit)add('limit',null,key,(limit===3?'najwyżej 3 kopie':'lista '+pool.format+' pozwala na '+limit)+', w talii '+n+' (Main + Extra + Side)')
 }
 for(const section of ED_SECTIONS){
  const n=deck[section].length,[min,max]=ED_SIZE[section]
  if(n<min||n>max)add('size',section,null,ED_LABEL[section]+': '+n+' kart, wymagane '+(min?min+'–'+max:'najwyżej '+max))
 }
 return out
}
// Pełny wynik kontroli formatu (problemy i punkty Genesys); pula bez formatu: problemy jak edProblems, bez punktów.
export function edCheck(deck,pool){
 if(pool.fmt)return dfCheck(deck,pool.card,pool.fmt)
 const problems=edProblems(deck,pool)
 return {format:'tcg',name:pool.format,ok:!problems.length,problems,points:null}
}
// Liczniki do nagłówków sekcji i statystyk: rodzaje kart w Main, rodzaje potworów w Extra, krzywa poziomów potworów z Main.
export function edStats(deck,pool){
 const main={monsters:0,spells:0,traps:0,other:0},extra={fusion:0,synchro:0,xyz:0,link:0,other:0},levels=Array(13).fill(0)
 for(const id of deck.main){
  const c=pool.card(id),t=c?.type||0
  if(t&1){main.monsters++;levels[Math.max(0,Math.min(12,c.level||0))]++}
  else if(t&2)main.spells++
  else if(t&4)main.traps++
  else main.other++
 }
 for(const id of deck.extra){
  const t=pool.card(id)?.type||0
  extra[t&0x40?'fusion':t&0x2000?'synchro':t&0x800000?'xyz':t&0x4000000?'link':'other']++
 }
 return {main,extra,levels,sizes:{main:deck.main.length,extra:deck.extra.length,side:deck.side.length}}
}

// ───── YDK ─────
// Czyta każdy plik YDK bez odrzucania: nieczytelne wiersze trafiają do errors, karty do sekcji (kontrola TCG osobno).
// header: wiersz „#created by …”, jeśli plik go miał (eksport go zachowa).
export function edYdkRead(text){
 const deck={main:[],extra:[],side:[]},errors=[]
 let zone=null,header=null
 for(const raw of String(text||'').replace(/^﻿/,'').split(/\r?\n/)){
  const line=raw.trim()
  if(!line)continue
  const low=line.toLowerCase()
  if(low==='#main'){zone='main';continue}
  if(low==='#extra'){zone='extra';continue}
  if(low==='!side'){zone='side';continue}
  if(line.startsWith('#')){if(header==null&&/^#\s*created by\b/i.test(line))header=line;continue}
  if(!/^\d{1,10}$/.test(line)||!zone){if(errors.length<12)errors.push('Nieczytelny wiersz „'+line.slice(0,40)+'”');continue}
  deck[zone].push(Number(line))
 }
 return {deck,header,errors}
}
export function edYdkText(deck,header){
 return [...(header?[header]:[]),'#main',...deck.main,'#extra',...deck.extra,'!side',...(deck.side||[])].join('\n')+'\n'
}
// Nazwa pliku z nazwy talii (bez znaków niedozwolonych w systemach plików).
export function edFileName(title){return (String(title||'').replace(/[\\/:*?"<>|\u0000-\u001f]/g,' ').replace(/\s+/g,' ').trim().slice(0,80)||'talia')+'.ydk'}

// ───── Wyszukiwarka ─────
// Archetypy z archetype_setcode_constants.lua (SET_NAZWA = 0x…): [{code,name}].
export function edSetNames(lua){
 const out=[]
 for(const m of String(lua||'').matchAll(/^\s*SET_([A-Z0-9_]+)\s*=\s*(0x[0-9a-fA-F]+|\d+)/gm)){
  const name=m[1].split('_').filter(Boolean).map((w,i)=>i&&['OF','THE','AND','TO','IN','FOR'].includes(w)?w.toLowerCase():w[0]+w.slice(1).toLowerCase()).join(' ')
  out.push({code:Number(m[2]),name})
 }
 return out
}
// Karta należy do archetypu: te same 12 bitów archetypu i wszystkie bity podarchetypu.
export function edInSet(c,set){return (c.setcodes||[]).some(x=>(x&0xfff)===(set&0xfff)&&(x&set)===set)}
// Indeks całej bazy: jeden wiersz na kartę (bez żetonów i bez drugich grafik tej samej karty), z gotowymi polami do filtrów
// i z kolejnością każdego sortowania policzoną raz. Szukanie to jedno przejście po tablicy, bez sortowania wyników.
export function edIndex(pool,sets=[]){
 const rows=[]
 for(const key of Object.keys(pool.db)){
  const c=pool.db[key],id=c.code??Number(key)
  if(!c||c.type&ED_TOKEN||!(c.type&7))continue
  const first=c.alias&&pool.db[c.alias]
  if(first&&first.name===c.name)continue
  rows.push({id,c,name:c.name.toLowerCase(),text:(c.text||'').toLowerCase(),legal:!pool.issue(id),race:Number(c.race||0)})
 }
 const name=(a,b)=>a.name<b.name?-1:a.name>b.name?1:a.id-b.id
 const num=f=>(a,b)=>{
  const x=f(a.c),y=f(b.c)
  // Zaklęcia, pułapki i „?” zawsze na końcu, także przy kolejności malejącej.
  return (x==null)-(y==null)||(x==null?0:x-y)||name(a,b)
 }
 const stat=v=>v==null||v<0?null:v
 const mon=(c,v)=>c.type&1?stat(v):null
 const orders={name:rows.slice().sort(name),level:rows.slice().sort(num(c=>mon(c,c.level))),atk:rows.slice().sort(num(c=>mon(c,c.attack))),def:rows.slice().sort(num(c=>c.type&0x4000000?null:mon(c,c.defense)))}
 const used=sets.filter(s=>rows.some(r=>edInSet(r.c,s.code))).sort((a,b)=>a.name.localeCompare(b.name,'en'))
 return {rows,orders,sets:used,size:rows.length}
}
export const ED_PAGE=48
export function edQuery(q={}){
 return {name:'',text:'',kind:'',sub:[],attribute:0,race:0,level:[null,null],atk:[null,null],def:[null,null],set:0,legal:true,sort:'name',desc:false,page:0,size:ED_PAGE,...q}
}
const edRange=(v,[min,max])=>(min==null||min==='')&&(max==null||max==='')?true:v!=null&&v>=0&&(min==null||min===''||v>=+min)&&(max==null||max===''||v<=+max)
function edMatcher(q,pool){
 const name=q.name.trim().toLowerCase(),text=q.text.trim().toLowerCase()
 const kind=ED_KINDS.find(k=>k[0]===q.kind),subs=kind?ED_SUBTYPES[kind[0]].filter(s=>q.sub.includes(s[0])):[]
 const stats=[q.level,q.atk,q.def].some(r=>r.some(v=>v!=null&&v!==''))
 const words=name.split(/\s+/).filter(Boolean)
 return r=>{
  const c=r.c,t=c.type
  if(q.legal&&(pool?!!pool.issue(r.id):!r.legal))return false
  if(kind&&!(t&kind[2]))return false
  for(const [,,bit] of subs)if(bit?!(t&bit):t&ED_PLAIN)return false
  if(q.attribute&&!(t&1&&c.attribute&q.attribute))return false
  if(q.race&&!(t&1&&r.race&q.race))return false
  if(stats){
   if(!(t&1))return false
   if(!edRange(c.level,q.level)||!edRange(c.attack,q.atk))return false
   if(!edRange(t&0x4000000?null:c.defense,q.def))return false
  }
  if(q.set&&!edInSet(c,q.set))return false
  for(const w of words)if(!r.name.includes(w))return false
  if(text&&!r.text.includes(text))return false
  return true
 }
}
// Wynik: {total,page,pages,ids}; strona jest przycinana do zakresu. pool: „tylko legalne” według formatu tej puli (inaczej puli indeksu).
export function edSearch(index,query,pool){
 const q=edQuery(query),match=edMatcher(q,pool)
 const order=index.orders[q.sort]||index.orders.name,size=Math.max(1,q.size|0)
 const hits=[]
 // Przy kolejności malejącej wiersze bez wartości (zaklęcia, „?”) zostają na końcu.
 if(q.desc&&q.sort!=='name'){
  const tail=[]
  for(let i=order.length-1;i>=0;i--){const r=order[i];if(match(r))(edSortValue(r.c,q.sort)==null?tail:hits).push(r.id)}
  tail.reverse();hits.push(...tail)
 }else if(q.desc)for(let i=order.length-1;i>=0;i--){if(match(order[i]))hits.push(order[i].id)}
 else for(const r of order)if(match(r))hits.push(r.id)
 const pages=Math.max(1,Math.ceil(hits.length/size)),page=Math.max(0,Math.min(q.page|0,pages-1))
 return {total:hits.length,page,pages,ids:hits.slice(page*size,page*size+size)}
}
function edSortValue(c,sort){
 if(!(c.type&1))return null
 const v=sort==='level'?c.level:sort==='atk'?c.attack:c.type&0x4000000?null:c.defense
 return v==null||v<0?null:v
}

// ───── Pozycja biblioteki i linie po zmianie talii ─────
// Dane kart w kształcie pozycji biblioteki (jak lookup() silnika).
export function edCards(ids,pool){
 const cards={}
 for(const id of new Set(ids)){
  const c=pool.card(id)
  if(!c)continue
  const {name,attack,defense,type,level,attribute,text,strings,race,link_marker}=c
  cards[id]={name,attack,defense,type,level,attribute,text,...(strings?.length?{strings}:{}),race:Number(race??0),...(link_marker?{link_marker}:{})}
 }
 return cards
}
// Nazwa kopii: „Memento (kopia)”, potem „(kopia 2)”…, bez powtórzeń wśród zajętych nazw.
export function edCopyTitle(title,taken=[]){
 const base=String(title||'Talia').replace(/\s*\(kopia(?: \d+)?\)\s*$/,'').trim()||'Talia',have=new Set(taken)
 for(let n=1;;n++){
  const t=(base+' (kopia'+(n>1?' '+n:'')+')')
  if(!have.has(t))return t.length>80?t.slice(t.length-80):t
 }
}
// Kopia pozycji biblioteki do edycji: nowy identyfikator, bez powiązania z talią wbudowaną, własne kopie list i linii.
// Oryginał (także talia wbudowana) nie dzieli z kopią żadnej tablicy.
export function edBuiltin(entry){return !!entry?.preset||typeof entry?.id==='string'&&entry.id.startsWith('preset-')}
export function edCopyEntry(entry,id,taken=[]){
 const {preset,...rest}=JSON.parse(JSON.stringify(entry))
 return {...rest,id,title:edCopyTitle(entry.title,taken),deck:edLists(rest.deck),copyOf:entry.preset||entry.id}
}
// Karty, których linia potrzebuje z talii: największa liczba kopii naraz w ręce, na polu, na cmentarzu i wśród wygnanych
// w którymkolwiek etapie (plus ręka startowa). Żetony i karty rywala nie pochodzą z talii.
export function edLineNeeds(line,lookup){
 const need=new Map()
 const raise=ids=>{
  const n=new Map()
  for(const id of ids)if(id)n.set(id,(n.get(id)||0)+1)
  for(const [id,k] of n)if(k>(need.get(id)||0))need.set(id,k)
 }
 raise(line.opening||[])
 for(const f of line.frames||[]){
  raise([...(f.m||[]).filter(Boolean).map(x=>x[0]),...(f.s||[]).filter(Boolean).map(x=>x[0]),...(f.hand||[]),...(f.grave||[]),...(f.banished||[])])
 }
 for(const id of [...need.keys()])if((lookup?.(id)?.type||0)&ED_TOKEN)need.delete(id)
 return need
}
// Czego linii brakuje w talii: [{id,need,have}] (pusta lista = linia pasuje do talii). Side Deck nie gra w turze 1.
export function edLineMissing(line,deck,lookup){
 const have=new Map()
 for(const id of [...deck.main,...deck.extra])have.set(id,(have.get(id)||0)+1)
 const out=[]
 for(const [id,need] of edLineNeeds(line,lookup))if((have.get(id)||0)<need)out.push({id,need,have:have.get(id)||0})
 return out
}
export const ED_STALE='nieaktualne po zmianie talii'
// Po zmianie listy talii: linie (solvera i własne combo), którym brakuje kart, przechodzą z entry.lines do entry.staleLines
// z opisem braków; wracają, gdy karty wrócą. Tak samo otwarcia (coverage). Niczego nie kasuje. Reszta aplikacji czyta tylko
// entry.lines, więc linie nieaktualne nie biorą udziału w szukaniu, rankingu ani w bibliotece AI.
export function edRefit(entry,lookup){
 const look=lookup||(id=>entry.cards?.[id])
 const lines=[],stale=[]
 let back=0,gone=0
 const was=new Set(entry.staleLines||[])
 for(const l of [...(entry.lines||[]),...(entry.staleLines||[])]){
  const missing=edLineMissing(l,entry.deck,look)
  if(missing.length){
   l.stale={reason:ED_STALE,missing}
   stale.push(l)
   if(!was.has(l))gone++
  }else{
   delete l.stale
   lines.push(l)
   if(was.has(l))back++
  }
 }
 const cover=[],staleCover=[]
 const pool=new Map()
 for(const id of entry.deck.main)pool.set(id,(pool.get(id)||0)+1)
 for(const r of [...(entry.coverage||[]),...(entry.staleCoverage||[])]){
  const n=new Map()
  for(const id of r.opening||[])n.set(id,(n.get(id)||0)+1)
  ;([...n].every(([id,k])=>(pool.get(id)||0)>=k)?cover:staleCover).push(r)
 }
 entry.lines=lines;entry.coverage=cover
 if(stale.length)entry.staleLines=stale;else delete entry.staleLines
 if(staleCover.length)entry.staleCoverage=staleCover;else delete entry.staleCoverage
 return {kept:lines.length,stale:stale.length,restored:back,retired:gone}
}
export function edRefitText(r){
 return 'Zachowano '+r.kept+' linii, nieaktualnych '+r.stale+(r.restored?' · wróciło '+r.restored:'')
}
// Oznaczenie talii nielegalnej: „nielegalna w Genesys (21.12.2026)”; pula bez formatu: nazwa listy.
export function edIllegalLabel(pool){return 'nielegalna w '+(pool.rules?dfLabel(pool.rules):pool.format)}
// Zapis talii z edytora do pozycji biblioteki. entry: edytowana pozycja albo null (nowa talia; wtedy id jest wymagane).
// Zwraca {entry,refit}. Zmienia tylko podaną pozycję; talie wbudowane trafiają tu wyłącznie jako kopie (edCopyEntry).
// Talia z problemami tylko z illegal:true (wyraźne potwierdzenie „Zapisz mimo to”): dostaje entry.illegal z oznaczeniem i listą problemów.
// Pula z formatem zapisuje entry.rules (format, data listy, limit punktów).
export function edSave(entry,state,pool,{id,title,illegal=false}={}){
 if(edBuiltin(entry))throw Error('Talia wbudowana jest tylko do odczytu: zapisz ją jako kopię.')
 const problems=edProblems(state.deck,pool)
 if(problems.length&&!illegal)throw Error('Talia ma błędy i nie może być zapisana jako gotowa do analizy bez potwierdzenia „Zapisz mimo to”:\n'+problems.slice(0,8).map(p=>p.text).join('\n'))
 const deck=edLists(state.deck)
 const out=entry||{id,title:'',deck,cards:{},format:pool.format,coverage:[],lines:[],scope:'hands'}
 if(!out.id)throw Error('Brak identyfikatora talii')
 out.title=String(title??state.title??out.title).trim().slice(0,80)||out.title||'Nowa talia'
 out.deck=deck
 out.format=pool.format
 if(pool.rules)out.rules={...pool.rules};else delete out.rules
 if(problems.length)out.illegal={...(pool.rules||{format:'tcg'}),label:edIllegalLabel(pool),count:problems.length,problems:problems.slice(0,30).map(p=>p.text)}
 else delete out.illegal
 out.cards={...(out.cards||{}),...edCards([...deck.main,...deck.extra,...deck.side],pool)}
 if(state.header)out.header=state.header;else delete out.header
 // Talia z edytora nie staje się pozycją talii wbudowanej, nawet gdy ma identyczną listę (studio-presets.js: presetHome).
 out.edited=true
 const refit=edRefit(out)
 // Bez linii talia zachowuje się jak świeżo zaimportowana (test 5 kart, analiza z listy „Zarządzaj”).
 if(!out.lines.length&&!out.scope)out.scope='hands'
 return {entry:out,refit}
}
// Talia z zasadami spoza domyślnej kontroli TCG (zapisana w edytorze z formatem albo nielegalna): silnik czyta ją bez kontroli
// puli, listy F&L i rozmiaru (cards.js: parse z lenient). Ta sama talia w solverze, Treningu z AI, teście rąk i kolejce.
export function edLax(entry){return !!(entry?.rules||entry?.illegal)}
// Pola formatu i oznaczenia do przeniesienia na talię pochodną (wynik analizy, własne combo, kolejka).
export function edMark(entry){return {...(entry?.rules?{rules:{...entry.rules}}:{}),...(entry?.illegal?{illegal:{...entry.illegal}}:{})}}
// Tryb pojedynku talii (engine.js: DUEL_FLAGS): Genesys gra na polu bez Extra Monster Zone i stref Pendulum, każda inna talia jak w TCG.
export function edRuleset(entry){return entry?.rules?.format==='genesys'?'genesys':'tcg'}
// Pola wiadomości dla workera silnika (parse, start Treningu z AI): lenient (edLax) i tryb pojedynku; puste dla zwykłej talii TCG.
export function edEngine(entry){return {...(edLax(entry)?{lenient:true}:{}),...(edRuleset(entry)==='genesys'?{ruleset:'genesys'}:{})}}
// Potwory Link i Pendulum z Main i Extra Decku (typ z entry.cards): ostrzeżenie, gdy talia gra na zasadach Genesys (Trening z AI).
export function edOffField(entry){
 const type=id=>entry?.cards?.[id]?.type??0
 return [...new Set([...(entry?.deck?.main||[]),...(entry?.deck?.extra||[])])].filter(id=>type(id)&(0x4000000|0x1000000))
}
// Klucz wyników talii: lista kart, a w Genesys także tryb (wyniki TCG i Genesys tej samej listy się nie łączą); klucz TCG jak dotąd.
export function edRunKey(entry){
 const cards=ED_SECTIONS.map(k=>(entry?.deck?.[k]||[]).join(',')).join('|')
 return edRuleset(entry)==='tcg'?cards:cards+'|'+edRuleset(entry)
}
// Etykieta oznaczenia do list talii (pusta dla talii legalnej).
export function edMarkText(entry){return entry?.illegal?.label?'⚠ '+entry.illegal.label:''}
const ED_RUN=['budget','scope','target','threads','dual','deep','end','burn','battle','rival','simulate','references','seconds']
// Wynik nowej analizy tej samej listy kart w tym samym trybie pojedynku (edRunKey) dołącza do zapisanej talii zamiast tworzyć drugą pozycję: własne combo oraz linie
// zachowane i nieaktualne zostają, nowe linie i otwarcia dochodzą (merge: presetMerge z preset-data.js), a ustawienia
// analizy są z nowego wyniku. Inna lista kart albo talia wbudowana: wynik zostaje osobną pozycją.
export function edAdopt(target,result,merge){
 if(!target||target===result||target.preset||edRunKey(target)!==edRunKey(result))return {entry:result,adopted:null}
 const adopted=merge(target,{lines:result.lines,coverage:result.coverage,cards:result.cards})
 for(const k of ED_RUN)if(k in result)target[k]=result[k];else delete target[k]
 return {entry:target,adopted}
}
