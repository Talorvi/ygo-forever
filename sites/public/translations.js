// The site reads saved translations. It never invokes a local model or sends a hand to the server.
async function siteTranslations(data){
 const r=await fetch('/api/translations',{method:'POST',headers:{'Content-Type':'application/json','x-arena':'1'},body:JSON.stringify(data)})
 if(!r.ok)throw Error('Brak połączenia z biblioteką tłumaczeń.')
 return r.json()
}
const siteRequests=new Map()
trFetch=async function(id,lang){
 if(!trAsk([id],trAllowed()).length)return null
 const key=lang+':'+id
 if(trMemo.has(key))return trMemo.get(key)
 if(!siteRequests.has(key)){
  siteRequests.set(key,siteTranslations({op:'card',code:Number(id),lang}).then(({item})=>{
   if(item)trMemo.set(key,item)
   return item
  }).finally(()=>siteRequests.delete(key)))
 }
 return siteRequests.get(key)
}
let siteLangVersion=''
async function refreshTranslations(force=false){
 const lang=trPref.lang
 const info=await siteTranslations({op:'status',lang})
 if(trPref.lang!==lang)return info
 const version=JSON.stringify(info.cards)
 if(force||siteLangVersion&&version!==siteLangVersion){
  trMemo.clear();trMissing.clear()
  if(trPref.on)trSet(true,lang)
 }
 siteLangVersion=version
 return info
}
trDialog=async function(title,d){
 modal('Tłumaczenia z ChatGPT')
 el(c,'p',title)
 const bar=el(c,'div',null,'flex')
 const language=select(bar,TR_LANGS,'Język tłumaczenia')
 language.value=trPref.lang
 const enabled=el(bar,'label',null,'check'),toggle=el(enabled,'input')
 toggle.type='checkbox';toggle.checked=trPref.on;enabled.append(' Pokaż tłumaczenia')
 const note=el(c,'p','','muted')
 note.setAttribute('role','status')
 const status=async()=>{
  note.textContent='Sprawdzam dostępne tłumaczenia…'
  try{
   const info=await refreshTranslations(true)
   if(info.lang!==language.value)return
   const ids=new Set(info.cards.map(([id])=>id)),list=trDeckCodes(d)
   note.textContent='W talii · '+list.filter(id=>ids.has(+id)).length+' / '+list.length+' kart z tłumaczeniem. W bibliotece · '+info.count+(info.updated?' · ostatni zapis '+new Date(info.updated).toLocaleString('pl-PL'):'')
  }catch(e){note.textContent=e.message}
 }
 toggle.onchange=()=>trSet(toggle.checked,language.value)
 language.onchange=()=>{trSet(true,language.value);toggle.checked=true;status()}
 button(c,'Odśwież tłumaczenia',status,'primary')
 el(c,'p','Komputer z MCP przesyła zapisane tłumaczenia do tej witryny. Jeśli karta nie ma tłumaczenia, zobaczysz jej oryginalny opis.','muted')
 await status()
}
const pollTranslations=()=>{
 if(!document.hidden&&trPref.on)refreshTranslations().catch(()=>{})
}
pollTranslations()
setInterval(pollTranslations,60000)
document.addEventListener('visibilitychange',pollTranslations)
