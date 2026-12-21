// Tłumaczenia po stronie strony: czyste funkcje bez DOM i bez node:* (testy w Node; w studio.html wklejane bez „export”).
export const TR_KEY='tcg15.translate'
export const TR_OFFICIAL=['fr','de','it','pt']
export const TR_LANGS=[['pl','polski'],['de','niemiecki'],['fr','francuski'],['it','włoski'],['pt','portugalski'],['es','hiszpański'],
 ['uk','ukraiński'],['cs','czeski'],['sk','słowacki'],['ru','rosyjski'],['nl','niderlandzki'],['sv','szwedzki'],['tr','turecki'],
 ['hu','węgierski'],['ro','rumuński'],['lt','litewski'],['ja','japoński'],['ko','koreański'],['zh','chiński']]
export const TR_STANDALONE='Tłumaczenie talii działa w aplikacji z kolejką (Duel Atelier uruchomiony przez Start.cmd, Start.sh albo npm run desktop), '+
 'bo korzysta z lokalnej Ollamy przez proces Node. Ten samodzielny plik studio.html nie ma do niej dostępu.'
const clean=s=>String(s??'').trim()
// Kod albo nazwa języka z pola „inny”: krótki tekst bez znaków sterujących.
export function trLangValid(s){const t=clean(s);return t.length>0&&t.length<=40&&!/[\n\r"\\{}<>]/.test(t)}
export function trLangName(lang){
 const t=clean(lang),hit=TR_LANGS.find(([k])=>k===t.toLowerCase())
 return hit?hit[1]:t
}
export const trOfficial=lang=>TR_OFFICIAL.includes(clean(lang).toLowerCase().split(/[-_]/)[0])
// Wybór „Oryginał / Tłumaczenie” jest globalny i zapamiętany (localStorage); na: czy pokazywać tłumaczenie, lang: język.
export function trPrefs(raw){
 let p={}
 try{p=JSON.parse(raw||'{}')||{}}catch{}
 const lang=trLangValid(p.lang)?clean(p.lang):'pl'
 return {on:p.on===true,lang,name:trLangName(lang)}
}
export const trPrefsText=p=>JSON.stringify({on:!!p.on,lang:p.lang})
export function trToggleLabels(p){return {original:'Oryginał',translated:'Tłumaczenie ('+trLangName(p.lang)+')'}}
const dec=n=>String(n).replace('.',',')
export function trSecs(secs){
 if(!(secs>0))return ''
 return 'ok. '+(secs<10?dec(Math.round(secs*10)/10):Math.round(secs))+' s/kartę'
}
export function trDuration(sec){
 if(sec==null)return ''
 if(sec<60)return 'poniżej minuty'
 const m=Math.round(sec/60)
 return m<60?'ok. '+m+' min':'ok. '+Math.floor(m/60)+' h '+String(m%60).padStart(2,'0')+' min'
}
// Model w liście: domyślnie najlepszy jakościowo (największy); mniejsze jako szybkie, mniej dokładne.
export function trModelLabel(m){
 return m.name+(m.params?' ('+m.params+')':'')+(trSecs(m.secs)?' · '+trSecs(m.secs):'')+(m.best?' · najlepsza jakość':' · szybki, mniej dokładny')
}
// Tłumaczenia zapisane poza Ollamą (narzędzie translateCards z ygo-ai): oznaczane nazwą źródła, nie jako model Ollamy.
export const TR_EXTERNAL=['chatgpt']
// Oznaczenie tłumaczenia przy tekście karty; stale: wpis sprzed bieżącej wersji promptu.
export function trBadge(item){
 if(!item)return ''
 const src=Object.values(item.sources||{})
 if(item.official)return 'tekst oficjalny'
 const who=TR_EXTERNAL.includes(item.model)?'tłumaczenie: '+item.model:'tłumaczenie maszynowe ('+item.model+')'
 return (src.includes('official')?'tekst oficjalny + ':'')+who+(item.stale?' · starsza wersja promptu':'')
}
export function trPlanText(plan){
 const lead='Do przetłumaczenia: '+plan.todo+' z '+plan.total+' kart'+(plan.again?' (ponownie, także już przetłumaczone)':plan.cached?' ('+plan.cached+' w pamięci podręcznej)':'')
 if(!plan.todo)return lead+' · wszystko gotowe'
 const time=plan.estimate!=null?' · szacowany czas '+trDuration(plan.estimate):''
 return lead+time+(plan.official?' · część kart dostanie tekst oficjalny Konami bez modelu, więc może pójść szybciej':'')
}
// Widok paska postępu (zgodny z etaLabels): elapsed i eta w ms.
export function trProgress(s){
 const total=s.total||0,done=s.done||0,fraction=total?Math.min(1,done/total):null
 const eta=s.state==='running'&&done&&s.elapsed?Math.round(s.elapsed/done*(total-done)):null
 const state={running:'running',done:'done',failed:'failed',cancelled:'paused',interrupted:'paused'}[s.state]||'paused'
 return {done,total,fraction,percent:fraction==null?null:s.state==='done'?100:Math.min(99,Math.floor(fraction*100)),elapsed:s.elapsed||0,eta,
   rate:null,phase:s.state==='done'?'done':s.state==='running'?(eta==null?'estimating':'running'):'idle',state}
}
export function trStatusText(s){
 if(!s||s.state==='idle')return ''
 const head=(s.title?'„'+s.title+'” · ':'')+(s.lang?trLangName(s.lang):s.language||'')+(s.model?' · '+s.model:'')
 const counts=[s.cached&&'z pamięci '+s.cached,s.official&&'tekst oficjalny '+s.official,s.translated&&'przez model '+s.translated,s.review&&'do sprawdzenia '+s.review].filter(Boolean).join(' · ')
 const what={running:'Tłumaczę'+(s.current?' „'+s.current+'”':'')+'…',done:'Gotowe.',cancelled:'Anulowano. Przetłumaczone karty zostały w pamięci; „Wznów” dokończy resztę.',
   interrupted:'Przerwane (zamknięto proces). „Wznów” dokończy resztę z pamięci podręcznej.',failed:'Błąd: '+(s.error||'nieznany')}[s.state]||''
 return [head,what,counts].filter(Boolean).join(' · ')
}
export function trDeckCodes(d){return [...new Set([...(d?.main||[]),...(d?.extra||[]),...(d?.side||[])].map(Number).filter(n=>n>0))]}
// Ukryta informacja w Treningu z AI: tłumaczenie tylko dla kodów, które strona już dostała w jawnych danych gry
// (stan, widok, przebieg, odpowiedzi AI). Zakryta karta AI nie ma tam kodu, więc nie da się o nią zapytać.
export function trShown(game){
 const out=new Set()
 const walk=x=>{
   if(typeof x==='number'){if(Number.isSafeInteger(x)&&x>0)out.add(x);return}
   if(Array.isArray(x)){for(const y of x)walk(y);return}
   if(x&&typeof x==='object')for(const y of Object.values(x))walk(y)
 }
 if(game)for(const k of ['state','view','log','replies'])walk(game[k])
 return out
}
// Plakietki PSCT w trybie tłumaczenia na polski (terminy z data/i18n/pl-glossary.json); dla innych języków etykiety bez zmian (null).
export const TR_PSCT_PL={cats:{trigger:'Efekt Wyzwalany',quick:'Szybki Efekt',target:'Cel',hopt:'Twarde raz na turę',sopt:'Miękkie raz na turę',
 continuous:'Efekt Ciągły',summon:'Warunek Przyzwania',restrict:'Ograniczenie',timing:'Gdy… możesz',conj:'Spójnik kolejności'},
 speed:{trap:'Pułapka',counter:'Kontrpułapka',quickplay:'Zaklęcie Szybkie'}}
export function trPsctLabels(lang){return clean(lang).toLowerCase().split(/[-_]/)[0]==='pl'?TR_PSCT_PL:null}
const TR_PSCT_CATS=['conj','hopt','sopt','restrict','summon','continuous','target','quick','trigger','timing'],TR_PSCT_PARTS=['condition','cost','effect']
// Struktura PSCT tłumaczenia z pamięci (kształt jak parsePsct: bloki i segmenty z typem z oryginału, tekst tłumaczenia).
// null, gdy jej brak (stare wpisy, tekst oficjalny, nieudany podział) albo jest uszkodzona: wtedy panel pokazuje zwykły tekst.
export function trPsctView(item){
 const p=item?.psct
 if(!p||typeof p!=='object'||!Array.isArray(p.segments)||!Array.isArray(p.blocks))return null
 const cats=list=>Array.isArray(list)?[...new Set(list.filter(k=>TR_PSCT_CATS.includes(k)))]:[]
 const blocks=[],ids=new Set()
 for(const b of p.blocks){
   if(!b||!Number.isSafeInteger(b.id)||b.id<0||typeof b.kind!=='string'||!/^[a-z]{1,12}$/.test(b.kind))return null
   ids.add(b.id)
   blocks.push({id:b.id,kind:b.kind,cats:cats(b.cats),parts:Array.isArray(b.parts)?b.parts.filter(x=>TR_PSCT_PARTS.includes(x)):[],...(Number.isSafeInteger(b.parent)?{parent:b.parent}:{})})
 }
 const segments=[]
 for(const s of p.segments){
   if(!s||typeof s.text!=='string'||!Number.isSafeInteger(s.effect)||s.effect>=0&&!ids.has(s.effect))return null
   segments.push({text:s.text,part:TR_PSCT_PARTS.includes(s.part)?s.part:null,cats:cats(s.cats),effect:s.effect,...(['break','mark','label'].includes(s.kind)?{kind:s.kind}:{})})
 }
 if(!segments.some(s=>s.text.trim()))return null
 return {segments,blocks,legacy:p.legacy===true,speed:['trap','counter','quickplay'].includes(p.speed)?p.speed:null}
}
// Problem kontroli jakości do pokazania: znacznik części (⟦K4⟧, dla modelu) jako nazwa części z numerem.
const TR_PART_NAMES={W:'warunek',K:'koszt',E:'efekt',T:'tekst',C:'cel',L:'łącznik',O:'wyróżnienie'}
export function trProblem(p){return String(p??'').replace(/⟦(\/?)([A-Z])(\d*)⟧/g,(m,end,k,n)=>'['+(end?'koniec: ':'')+(TR_PART_NAMES[k]||k)+(n?' '+n:'')+']')}
// Kody do zapytania o tłumaczenie: tylko pokazywana karta i tylko gdy filtr widoczności ją dopuszcza (bez wstępnego pobierania talii).
export function trAsk(ids,allowed){return [...new Set(ids.map(Number))].filter(id=>id>0&&(!allowed||allowed(id)))}

// Match the original PSCT block by id. Do not guess from a sentence position.
export function trExcerpt(item,block){
 if(!item?.text)return ''
 const view=block==null?null:trPsctView(item)
 const text=view?.segments.filter(s=>s.effect===block&&s.kind!=='mark').map(s=>s.text).join('').trim()
 return text||item.text
}
export const TR_PSCT_EN={cats:{conj:'Conjunction',hopt:'Hard once per turn',sopt:'Soft once per turn',restrict:'Restriction',summon:'Summoning condition',continuous:'Continuous Effect',target:'Target',quick:'Quick Effect',trigger:'Trigger Effect',timing:'When… you can'},
 speed:{trap:'Trap Card',counter:'Counter Trap',quickplay:'Quick-Play Spell'}}
