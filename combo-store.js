// Magazyn combo poza przeglądarką (TCG_HOME/combos): format plików, klucz talii, id linii i plan synchronizacji.
// Strona, proces desktop i MCP z ygo-ai liczą klucz tą samą funkcją, więc moduł nie ma importów, DOM, zegara ani node:*.
// Plik magazynu: combos/<klucz talii>/<źródło>.json = {app, kind:'combo-store', version:1, deck, source, updated, entries}.
// Wpis: {id, line (linia w formacie importu „Własnego combo”), source:{kind, model?}, at, description?, validation, deleted?}.
// Usunięcie w aplikacji to wpis z polem deleted w app.json; ukrywa linię o tym id ze wszystkich źródeł.
export const COMBO_STORE_VERSION=1
export const COMBO_LIMITS={fileBytes:4000000,entries:1000,lineBytes:100000,inboxBytes:2000000,inboxLines:200,description:2000,model:80,name:120}
const COMBO_FORMATS=['tcg','genesys']
// FNV-1a 64 bit po bajtach UTF-8; wynik: 16 znaków szesnastkowych.
export function comboHash(text){
 const bytes=new TextEncoder().encode(String(text))
 let h=0xcbf29ce484222325n
 for(const b of bytes)h=BigInt.asUintN(64,(h^BigInt(b))*0x100000001b3n)
 return h.toString(16).padStart(16,'0')
}
// Format talii w kluczu: TCG albo Genesys, data listy (RRRR-MM-DD, pusta dla talii bez formatu z edytora: lista domyślna aplikacji)
// i limit punktów Genesys.
export function comboRules(rules){
 const format=COMBO_FORMATS.includes(rules?.format)?rules.format:'tcg'
 const date=typeof rules?.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(rules.date)?rules.date:''
 const cap=format==='genesys'&&Number.isInteger(rules?.cap)&&rules.cap>=0?rules.cap:null
 return {format,date,cap}
}
const comboCodes=list=>(Array.isArray(list)?list:[]).map(Number).filter(n=>Number.isSafeInteger(n)&&n>0).sort((a,b)=>a-b)
// Klucz talii: „<format>-<16 hex>” z posortowanych kodów Main i Extra Decku, formatu, daty listy i limitu punktów.
// deck: {main, extra, rules?}; kolejność kart, Side Deck i nazwa nie zmieniają klucza.
export function comboDeckKey(deck){
 const r=comboRules(deck?.rules)
 return r.format+'-'+comboHash(['combo-deck/1',r.format,r.date,r.cap??'',comboCodes(deck?.main).join(','),comboCodes(deck?.extra).join(',')].join('|'))
}
export function comboKeyOk(key){return typeof key==='string'&&/^(tcg|genesys)-[0-9a-f]{16}$/.test(key)}
// Źródło to nazwa pliku w katalogu talii: małe litery, cyfry, kropka, myślnik i podkreślnik.
export function comboSourceOk(s){return typeof s==='string'&&/^[a-z0-9][a-z0-9_-]{0,39}$/.test(s)}
export function comboIdOk(id){return typeof id==='string'&&/^l-[0-9a-f]{16}$/.test(id)}
const comboClean=(s,max)=>typeof s==='string'?s.replace(/\s+/g,' ').trim().slice(0,max):''
// Opis talii w nagłówku pliku. entry: pozycja biblioteki strony ({title, preset, copyOf, deck:{main,extra}, rules, illegal})
// albo talia z pliku listy ({title, main, extra, rules?, preset?, lenient?}).
export function comboDeckInfo(entry){
 const lists=entry?.deck&&Array.isArray(entry.deck.main)?entry.deck:entry
 const rules=entry?.rules?comboRules(entry.rules):null
 const preset=typeof (entry?.preset??entry?.copyOf)==='string'&&/^[a-z0-9-]{1,40}$/.test(entry.preset??entry.copyOf)?entry.preset??entry.copyOf:null
 const r=comboRules(rules)
 return {key:comboDeckKey({main:lists?.main,extra:lists?.extra,rules}),name:comboClean(entry?.title??entry?.name,COMBO_LIMITS.name),preset,
   format:r.format,date:r.date||null,...(r.cap!=null?{cap:r.cap}:{}),lenient:!!(entry?.rules||entry?.illegal||entry?.lenient===true),
   main:(lists?.main||[]).map(Number),extra:(lists?.extra||[]).map(Number)}
}
// Opis linii od gracza albo MCP: jeden wiersz, najwyżej COMBO_LIMITS.description znaków.
export function comboDescription(s){return comboClean(s,COMBO_LIMITS.description)}
// Id linii: ręka (posortowane kody), wybory i krok End Phase. Ta sama linia z innego źródła ma to samo id.
export function comboLineId(line){
 return 'l-'+comboHash(['combo-line/1',comboCodes(line?.opening).join(','),(line?.picks||[]).join(','),Number.isInteger(line?.end)?line.end:''].join('|'))
}
const comboInts=x=>Array.isArray(x)&&x.every(Number.isSafeInteger)
// Linia w formacie importu (manual-data.js: listFile, wersja 2): tylko znane pola, sprawdzone typy i rozmiar. Błąd = wyjątek.
export function comboCheckLine(line){
 if(!line||typeof line!=='object'||Array.isArray(line))throw Error('linia nie jest obiektem')
 if(!comboInts(line.opening)||line.opening.length<1||line.opening.length>5)throw Error('nieprawidłowa ręka startowa (opening)')
 if(!comboInts(line.picks)||line.picks.length<1||line.picks.length>512)throw Error('nieprawidłowe decyzje (picks)')
 const out={}
 const name=comboClean(line.name??line.title,COMBO_LIMITS.name)
 if(name)out.name=name
 if(typeof line.key==='string')out.key=line.key.slice(0,120)
 if(typeof line.origin==='string')out.origin=line.origin.slice(0,40)
 out.opening=line.opening.slice();out.picks=line.picks.slice()
 if(line.end!=null){
   if(!Number.isInteger(line.end)||line.end<0||line.end>=line.picks.length)throw Error('nieprawidłowy krok End Phase (end)')
   out.end=line.end
   if(Number.isInteger(line.endMove)&&line.endMove>=0)out.endMove=line.endMove
 }
 if(line.win===true)out.win=true
 if(Number.isInteger(line.damage)&&line.damage>0)out.damage=line.damage
 if(line.moves!=null){
   if(!Array.isArray(line.moves)||line.moves.length>1024||!line.moves.every(x=>typeof x==='string'&&x.length<=300))throw Error('nieprawidłowe etykiety kroków (moves)')
   out.moves=line.moves.slice()
 }
 if(line.cards!=null){if(!comboInts(line.cards)||line.cards.length>200)throw Error('nieprawidłowe karty (cards)');out.cards=line.cards.slice()}
 if(line.field!=null){
   const f=line.field
   if(!f||!comboInts(f.monsters||[])||!comboInts(f.spells||[]))throw Error('nieprawidłowe pole końcowe (field)')
   out.field={monsters:(f.monsters||[]).slice(),spells:(f.spells||[]).slice()}
 }
 if(Array.isArray(line.remarks)){
   const remarks=line.remarks.slice(0,600).filter(r=>Number.isInteger(r?.[0])&&r[0]>=0&&typeof r[1]==='string'&&r[1].trim()).map(r=>[r[0],comboClean(r[1],600)])
   if(remarks.length)out.remarks=remarks
 }
 if(JSON.stringify(out).length>COMBO_LIMITS.lineBytes)throw Error('linia jest zbyt duża')
 return out
}
// Źródło wpisu: kind jak nazwa pliku (chatgpt, app, …) i opcjonalnie nazwa modelu.
export function comboSource(s,fallback='app'){
 const kind=comboSourceOk(s?.kind??s)?(s?.kind??s):fallback
 const model=typeof s?.model==='string'?s.model.trim().slice(0,COMBO_LIMITS.model):''
 return {kind,...(model&&/^[\w.:/@+-]+$/.test(model)?{model}:{})}
}
// Wpis z pliku magazynu po kontroli albo null (zły wpis nie psuje reszty pliku). Wpis usunięty może nie mieć linii.
export function comboCheckEntry(e){
 if(!e||typeof e!=='object')return null
 try{
   const deleted=typeof e.deleted==='string'?e.deleted.slice(0,40):null
   const line=e.line!=null||!deleted?comboCheckLine(e.line):null
   const id=line?comboLineId(line):e.id
   if(!comboIdOk(id))return null
   const v=e.validation&&typeof e.validation==='object'?e.validation:null
   return {id,...(line?{line}:{}),source:comboSource(e.source,'chatgpt'),at:typeof e.at==='string'?e.at.slice(0,40):null,
     ...(comboClean(e.description,COMBO_LIMITS.description)?{description:comboClean(e.description,COMBO_LIMITS.description)}:{}),
     ...(v?{validation:{ok:v.ok===true,...(typeof v.reason==='string'?{reason:v.reason.slice(0,400)}:{}),...(v.engine&&typeof v.engine==='object'?{engine:v.engine}:{}),
       ...(typeof v.ruleset==='string'?{ruleset:v.ruleset}:{}),...(v.field?{field:v.field}:{}),...(typeof v.at==='string'?{at:v.at}:{}),...(typeof v.by==='string'?{by:v.by}:{}),...(typeof v.how==='string'?{how:v.how}:{})}}:{}),
     ...(deleted?{deleted}:{})}
 }catch{return null}
}
// Plik magazynu po kontroli: nagłówek i wpisy (złe wpisy pominięte). null, gdy to nie jest plik magazynu.
export function comboCheckFile(data){
 if(!data||data.kind!=='combo-store'||data.version!==COMBO_STORE_VERSION||!Array.isArray(data.entries))return null
 const entries=[],seen=new Set()
 for(const raw of data.entries.slice(0,COMBO_LIMITS.entries)){
   const e=comboCheckEntry(raw)
   if(e&&!seen.has(e.id)){seen.add(e.id);entries.push(e)}
 }
 return {...data,entries}
}
// Pusty plik magazynu dla talii i źródła.
export function comboFile(deck,source){
 return {app:'TCG Explorer',kind:'combo-store',version:COMBO_STORE_VERSION,deck,source,updated:null,entries:[]}
}
// Linie biblioteki, które idą do magazynu jako źródło „app”: wprowadzone ręcznie, z tekstu i zaimportowane w aplikacji.
// Linie solvera, warianty i drogi do celu da się odtworzyć, a linie pobrane z magazynu (source.sync) już w nim są.
export function comboSyncable(l){return !!(l?.source&&Array.isArray(l.picks)&&['manual','import','text'].includes(l.source.kind)&&!l.source.sync)}
// Plan jednej synchronizacji talii. lines: linie biblioteki; entries: wpisy z magazynu ({...wpis, file: źródło});
// deleted: id usunięte w aplikacji; rejected: id odrzucone wcześniej w tej sesji; shipped: klucze linii z pakietu talii wbudowanej.
// fresh: wpisy do sprawdzenia w silniku i dodania; push: linie biblioteki do zapisania w magazynie (bez wpisu w żadnym źródle).
export function comboPlan({lines=[],entries=[],deleted=[],rejected=[],shipped=[]}={}){
 const gone=new Set(deleted),skip=new Set(rejected),ship=new Set(shipped)
 const local=new Set(lines.filter(l=>Array.isArray(l?.picks)&&Array.isArray(l.opening)).map(comboLineId))
 const stored=new Set([...entries.map(e=>e.id),...gone])
 const fresh=[],taken=new Set()
 let dup=0
 for(const e of entries){
   if(!e.line||e.deleted||gone.has(e.id)||skip.has(e.id)||taken.has(e.id))continue
   if(local.has(e.id)){dup++;continue}
   taken.add(e.id);fresh.push(e)
 }
 const push=[],pushed=new Set()
 for(const l of lines){
   if(!comboSyncable(l)||ship.has(l.key))continue
   const id=comboLineId(l)
   if(stored.has(id)||pushed.has(id))continue
   pushed.add(id);push.push(l)
 }
 return {fresh,push,dup}
}
// Pochodzenie linii pobranej z magazynu (pole source linii biblioteki). Linia z pliku app (inne urządzenie) zachowuje rodzaj
// sprzed zapisu (ręczna, import, tekst); inne źródła to linie z MCP (np. ChatGPT). lax: oznaczenie talii nielegalnej.
export function comboTag(source,entry,lax){
 const app=entry.file==='app'
 const was=['manual','import','text'].includes(source?.was)?source.was:'import'
 return {...source,...(app?{kind:was}:{}),sync:app?'app':'mcp',via:entry.source?.kind||entry.file,...(entry.source?.model?{model:entry.source.model}:{}),
   id:entry.id,...(entry.description?{note:entry.description}:{}),...(lax?{lax}:{})}
}
