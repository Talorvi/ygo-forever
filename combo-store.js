// Magazyn combo poza przeglądarką (TCG_HOME/combos): format plików, klucz talii, id linii i plan synchronizacji.
// Strona, proces desktop i MCP z ygo-ai liczą klucz tą samą funkcją, więc moduł nie ma importów, DOM, zegara ani node:*.
// Plik magazynu: combos/<klucz talii>/<źródło>.json = {app, kind:'combo-store', version:1, deck, source, updated, entries}.
// Wpis: {id, line (linia w formacie importu „Własnego combo”), source:{kind, model?}, at, description?, validation, deleted?}.
// Usunięcie w aplikacji to wpis z polem deleted w app.json; ukrywa linię o tym id ze wszystkich źródeł.
// Źródło inne niż app może swoje linie zastępować (wpis z replaces: [id, …]) i usuwać (wpis z deleted, nagrobek); działa to
// tylko na linie ze źródeł innych niż app (comboView). hand: ręka z pliku, gdy aplikacja skróciła ją do użytych kart.
export const COMBO_STORE_VERSION=1
export const COMBO_LIMITS={fileBytes:4000000,entries:1000,lineBytes:100000,inboxBytes:2000000,inboxLines:200,description:2000,model:80,name:120,replaces:50}
// Numer metody skracania ręki (manual.js: trimHand). Linia z magazynu z niższym numerem w source.trim jest skracana ponownie.
export const COMBO_TRIM=1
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
// Odcisk samej listy kart (format, Main i Extra Deck, bez daty listy i limitu punktów). Talia z pliku YDK (klucz bez daty)
// i ta sama lista zapisana w edytorze z datą mają różne klucze, ale ten sam odcisk: magazyn czyta ich linie razem.
export function comboCardsKey(deck){
 const r=comboRules(deck?.rules)
 return r.format+'-'+comboHash(['combo-cards/1',r.format,comboCodes(deck?.main).join(','),comboCodes(deck?.extra).join(',')].join('|'))
}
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
// Pole replaces wpisu: poprawne id linii bez powtórzeń i bez id samego wpisu, najwyżej COMBO_LIMITS.replaces.
export function comboReplaces(list,id){return Array.isArray(list)?[...new Set(list.filter(x=>comboIdOk(x)&&x!==id))].slice(0,COMBO_LIMITS.replaces):[]}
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
 if(line.draws!=null){
   if(!comboInts(line.draws)||line.draws.length>512||line.draws.some(x=>x<=0))throw Error('nieprawidłowe dobrane karty (draws)')
   if(line.draws.length)out.draws=line.draws.slice()
 }
 // Linia złożona z szukaczem (manual-data.js: composedField): sam opis pochodzenia, zły zapis jest pomijany.
 const by=line.composed
 if(Number.isSafeInteger(by?.seeker)&&by.seeker>0&&Number.isSafeInteger(by.target)&&by.target>0&&by.seeker!==by.target&&line.opening.includes(by.seeker))out.composed={seeker:by.seeker,target:by.target}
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
   // replaces: id linii, które ten wpis zastępuje (bez własnego); hand: ręka sprzed skrócenia (zawiera rękę linii).
   const replaces=comboReplaces(e.replaces,id)
   const hand=line&&comboInts(e.hand)&&e.hand.length<=5&&e.hand.length>line.opening.length?e.hand.slice():null
   return {id,...(line?{line}:{}),source:comboSource(e.source,'chatgpt'),at:typeof e.at==='string'?e.at.slice(0,40):null,
     ...(replaces.length?{replaces}:{}),...(hand?{hand}:{}),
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
const comboTime=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}T/.test(s)?s:''
// Widok magazynu dla talii `own` z plików źródeł: files = [{key, source, data: plik po comboCheckFile}], także z kluczy tej
// samej listy kart z inną datą listy (warianty). Zasady:
// - app.json liczy się tylko spod klucza own: jego wpisy to linie gracza, a deleted ukrywa id ze wszystkich źródeł (comboPlan);
// - wpis źródła innego niż app z deleted to nagrobek: ukrywa linię o tym id w tym samym źródle, także w wariancie talii,
//   o ile wpis nie jest młodszy od nagrobka (pole at);
// - replaces dowolnego wpisu źródła innego niż app (także nagrobka) ukrywa linie o tych id we wszystkich źródłach innych niż app;
// - nic z tego nie dotyka wpisów app.json. Ta sama linia z tego samego źródła w dwóch wariantach wychodzi raz.
// Zwraca {entries: [{...wpis, file: źródło, from?: klucz wariantu}], deleted: id usunięte w aplikacji, retired: [{id, why, by?}]}.
export function comboView(files=[],own){
 const deleted=[],tomb=new Map(),heir=new Map()
 const ordered=[...files.filter(f=>f.key===own),...files.filter(f=>f.key!==own)]
 for(const f of ordered)for(const e of f.data.entries){
   if(f.source==='app'){if(e.deleted&&f.key===own)deleted.push(e.id);continue}
   if(e.deleted){const k=f.source+'|'+e.id,t=comboTime(e.deleted)||'9';if(!(tomb.get(k)>=t))tomb.set(k,t)}
   for(const id of e.replaces||[])if(!heir.has(id))heir.set(id,e.id)
 }
 const entries=[],retired=[],seen=new Set(),out=new Set()
 const retire=(id,why,by)=>{if(!out.has(id)){out.add(id);retired.push({id,why,...(by?{by}:{})})}}
 for(const f of ordered)for(const e of f.data.entries){
   if(f.source==='app'){if(f.key===own&&!e.deleted&&e.line)entries.push({...e,file:'app'});continue}
   if(e.deleted||!e.line){retire(e.id,'deleted');continue}
   if(heir.has(e.id)){retire(e.id,'replaced',heir.get(e.id));continue}
   const t=tomb.get(f.source+'|'+e.id)
   if(t!=null&&!(comboTime(e.at)>t)){retire(e.id,'deleted');continue}
   if(seen.has(f.source+'|'+e.id))continue
   seen.add(f.source+'|'+e.id)
   entries.push({...e,file:f.source,...(f.key!==own?{from:f.key}:{})})
 }
 const live=new Set(entries.filter(e=>e.file!=='app').map(e=>e.id))
 return {entries,deleted,retired:retired.filter(r=>!live.has(r.id))}
}
// Id linii biblioteki w magazynie: linia pobrana z magazynu pamięta id swojego wpisu (jej ręka mogła zostać skrócona,
// więc id liczone z linii byłoby inne), pozostałe mają id z ręki i decyzji.
export function comboStoreId(l){return l?.source?.sync&&comboIdOk(l.source.id)?l.source.id:comboLineId(l)}
// Wszystkie id wpisów magazynu, które ta linia biblioteki reprezentuje (also: wpisy dające po skróceniu ręki tę samą linię).
export function comboStoreIds(l){return [comboStoreId(l),...(l?.source?.sync&&Array.isArray(l.source.also)?l.source.also.filter(comboIdOk):[])]}
// Linie biblioteki, które idą do magazynu jako źródło „app”: wprowadzone ręcznie, z tekstu i zaimportowane w aplikacji.
// Linie solvera, warianty i drogi do celu da się odtworzyć, a linie pobrane z magazynu (source.sync) już w nim są.
export function comboSyncable(l){return !!(l?.source&&Array.isArray(l.picks)&&['manual','import','text'].includes(l.source.kind)&&!l.source.sync)}
// Plan jednej synchronizacji talii. lines: linie biblioteki; entries: wpisy z magazynu ({...wpis, file: źródło});
// deleted: id usunięte w aplikacji; rejected: id odrzucone wcześniej w tej sesji; shipped: klucze linii z pakietu talii wbudowanej.
// fresh: wpisy do sprawdzenia w silniku i dodania; push: linie biblioteki do zapisania w magazynie (bez wpisu w żadnym źródle).
// drop: linie biblioteki pobrane wcześniej z MCP (source.sync 'mcp'), których wpisu nie ma już w źródłach innych niż app
// (zastąpiony, z nagrobkiem albo usunięty z pliku); replaced: te z nich, które mają następcę (replaces). Linie gracza
// (ręczne, z tekstu, zaimportowane w aplikacji, z innego urządzenia) nigdy tu nie trafiają. broken: źródła, których pliku
// nie dało się odczytać (wtedy nic nie jest usuwane). renew: [{entry, line}] linie z MCP w bibliotece sprzed skracania ręki
// (source.trim niższe niż trim) do ponownego sprawdzenia ze skróceniem.
export function comboPlan({lines=[],entries=[],deleted=[],rejected=[],shipped=[],broken=[],trim=0}={}){
 const gone=new Set(deleted),skip=new Set(rejected),ship=new Set(shipped)
 const playable=lines.filter(l=>Array.isArray(l?.picks)&&Array.isArray(l.opening))
 const machine=entries.filter(e=>e.file!=='app'&&e.line&&!e.deleted),live=new Set(machine.map(e=>e.id))
 const heirs=new Set(machine.flatMap(e=>e.replaces||[]))
 const mcp=playable.filter(l=>l.source?.sync==='mcp'&&comboIdOk(l.source.id))
 const drop=broken.length?[]:mcp.filter(l=>!comboStoreIds(l).some(id=>live.has(id)))
 const replaced=drop.filter(l=>comboStoreIds(l).some(id=>heirs.has(id)))
 // Linia, która znika w tej rundzie, nie zasłania wpisu o tym samym id z pliku app (linia gracza z innego urządzenia).
 const local=new Set(playable.filter(l=>!drop.includes(l)).flatMap(l=>[comboLineId(l),...comboStoreIds(l)]))
 const stored=new Set([...entries.map(e=>e.id),...gone])
 const fresh=[],taken=new Set()
 let dup=0
 for(const e of entries){
   if(!e.line||e.deleted||gone.has(e.id)||skip.has(e.id)||taken.has(e.id))continue
   if(local.has(e.id)){dup++;continue}
   taken.add(e.id);fresh.push(e)
 }
 const renew=[]
 if(trim)for(const l of mcp){
   const e=!(l.source.trim>=trim)&&!skip.has(l.source.id)&&!gone.has(l.source.id)&&machine.find(x=>x.id===l.source.id)
   if(e)renew.push({entry:e,line:l})
 }
 const push=[],pushed=new Set()
 for(const l of lines){
   if(!comboSyncable(l)||ship.has(l.key))continue
   const id=comboLineId(l)
   if(stored.has(id)||pushed.has(id))continue
   pushed.add(id);push.push(l)
 }
 return {fresh,push,dup,drop,replaced,renew}
}
// Pochodzenie linii pobranej z magazynu (pole source linii biblioteki). Linia z pliku app (inne urządzenie) zachowuje rodzaj
// sprzed zapisu (ręczna, import, tekst); inne źródła to linie z MCP (np. ChatGPT). lax: oznaczenie talii nielegalnej.
// hand: ręka sprzed skrócenia do użytych kart, z próby na tym urządzeniu (source.hand) albo z wpisu (skrócona przy skrzynce).
export function comboTag(source,entry,lax){
 const app=entry.file==='app'
 const was=['manual','import','text'].includes(source?.was)?source.was:'import'
 return {...source,...(app?{kind:was}:{}),sync:app?'app':'mcp',via:entry.source?.kind||entry.file,...(entry.source?.model?{model:entry.source.model}:{}),
   id:entry.id,...(!app&&!source?.hand&&entry.hand?{hand:entry.hand}:{}),...(entry.description?{note:entry.description}:{}),...(lax?{lax}:{})}
}
// Wpisy do sprawdzenia w silniku w jednej synchronizacji: nowe (fresh), potem linie z MCP do ponownego skrócenia ręki (renew).
// Ręka jest skracana tylko wpisom źródeł innych niż app (comboJobs(plan).map(j=>j.entry.file!=='app')).
export function comboJobs(plan){return [...plan.fresh.map(entry=>({entry})),...plan.renew]}
// Biblioteka talii po jednej synchronizacji: zmienia tablicę lines w miejscu. plan: comboPlan; results: wyniki sprawdzenia
// w silniku (manual.js: manualImportList) dla comboJobs(plan) w tej samej kolejności; lax: oznaczenie talii nielegalnej.
// - nowa linia trafia na koniec z pochodzeniem z magazynu (comboTag); linia gracza o tej samej ręce i decyzjach zostaje
//   jego linią, a wpis jest pomijany do końca sesji;
// - linia z MCP sprzed skracania ręki jest wymieniana w miejscu na wersję ze skróconą ręką; gdy dwa wpisy dają po skróceniu
//   tę samą linię, zostaje jedna i pamięta id obu (source.also);
// - linie z planu drop znikają. Linie bez source.sync 'mcp' nigdy nie są zmieniane ani usuwane.
// Zwraca {added, updated (krótsza ręka albo następca z replaces), removed, refused, rejected: id wpisów do pominięcia
// w tej sesji, swaps: [[stara linia, nowa | null]] (ulubione i otwarta linia), cards: dane kart spoza talii, changed}.
export function comboApply(lines,plan,results,lax=''){
 const signature=l=>l.opening.join()+'|'+l.picks.join()
 const rejected=[],swaps=[],cards={}
 const drop=plan.drop.filter(l=>lines.includes(l)),heirs=drop.filter(l=>plan.replaced.includes(l)).length
 for(const l of drop){lines.splice(lines.indexOf(l),1);swaps.push([l,null])}
 const seen=new Map(lines.filter(l=>Array.isArray(l?.picks)&&Array.isArray(l.opening)).map(l=>[signature(l),l]))
 let added=0,updated=0,refused=0,changed=false
 comboJobs(plan).forEach(({entry:e,line:old},i)=>{
   const x=results[i]
   if(old&&!lines.includes(old))return
   if(!x?.ok){rejected.push(e.id);if(!old)refused++;return}
   const twin=seen.get(signature(x.line))
   if(twin&&twin!==old){
     if(twin.source?.sync!=='mcp'){rejected.push(e.id);return}
     twin.source={...twin.source,also:[...new Set([...(twin.source.also||[]),e.id,...(old?.source.also||[])])].filter(id=>id!==twin.source.id)}
     if(old){lines.splice(lines.indexOf(old),1);seen.delete(signature(old));swaps.push([old,twin]);updated++}
     changed=true
     return
   }
   const line={...x.line,source:comboTag(x.line.source,e,lax)}
   Object.assign(cards,x.cards)
   if(old){
     if(old.source.also)line.source.also=old.source.also
     lines[lines.indexOf(old)]=line
     seen.delete(signature(old));swaps.push([old,line])
     if(line.opening.length<old.opening.length)updated++
   }else{lines.push(line);added++}
   seen.set(signature(line),line);changed=true
 })
 return {added,updated:updated+heirs,removed:drop.length-heirs,refused,rejected,swaps,cards,changed:changed||drop.length>0}
}
