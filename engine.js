import createCore,{OcgDuelMode as D,OcgMessageType as M,OcgProcessResult as P,OcgCoreInternal} from 'ocgcore-wasm'
import {readFileSync,existsSync} from 'node:fs'
import {card,name} from './cards.js'
import {effectLayout} from './board-effects.js'
// Pamięć silnika tworzona tutaj, żeby dało się ją skopiować do zapasowego rdzenia (kopia pojedynku bez odtwarzania historii).
const PAGES=256,MAX_PAGES=32768
const memory=new WebAssembly.Memory({initial:PAGES,maximum:MAX_PAGES})
const lib=await createCore({sync:true,wasmMemory:memory})
// Zapasowe rdzenie: osobne instancje silnika. twin() kopiuje do wolnego rdzenia całą pamięć głównego, więc pojedynek w kopii
// ma dokładnie stan oryginału (silnik nie ma kopiowania stanu, a odtworzenie historii kosztuje tym więcej, im dłuższa gra).
const spares=[]
// Liczniki kopii: made (z pamięci), busy (brak wolnego rdzenia: odtworzenie historii), bytes (skopiowane bajty).
export const twinStats={made:0,busy:0,bytes:0}
export async function spareCores(n){
  while(spares.length<n){
    const mem=new WebAssembly.Memory({initial:PAGES,maximum:MAX_PAGES})
    spares.push({core:await createCore({sync:true,wasmMemory:mem}),memory:mem,busy:false})
  }
  return spares.length
}
function copyInto(spare){
  const src=new Uint8Array(memory.buffer)
  if(spare.memory.buffer.byteLength<src.length){
    // Wzrost pamięci od środka (malloc), żeby rdzeń odświeżył swoje widoki pamięci; zawartość i tak zostaje nadpisana.
    const m=spare.core[OcgCoreInternal].module,p=m._malloc(src.length-spare.memory.buffer.byteLength+65536)
    if(p)m._free(p)
    if(spare.memory.buffer.byteLength<src.length)return false
  }
  const dst=new Uint8Array(spare.memory.buffer)
  dst.set(src)
  if(dst.length>src.length)dst.fill(0,src.length)
  return true
}
const scripts=new Map()
function read(file){
  if(!/^[\w.]+\.lua$/.test(file)) return null
  if(!scripts.has(file)){
    const id=/^c(\d+)\.lua$/.exec(file)?.[1]
    // Skrypt karty: wydane, potem zapowiedzi; karta wydana pod nowym kodem ma skrypt pod kodem zapowiedzi.
    const paths=id?['official/'+file,'pre-release/'+file,'pre-release/c'+card(Number(id))?.script+'.lua']:[file]
    const path=paths.map(p=>'data/scripts/'+p).find(existsSync)
    scripts.set(file,path?readFileSync(path,'utf8'):null)
  }
  return scripts.get(file)
}
const team={startingDrawCount:0,drawCountPerTurn:1,startingLP:8000}
// Błąd ze skryptu karty (np. niedokończony skrypt zapowiedzi): nazwa i kod karty przed komunikatem Lua.
export function scriptError(msg){
  const id=/\bc(\d+)\.lua\b/.exec(String(msg))?.[1],c=id&&card(Number(id))
  if(!c)return String(msg)
  return 'Błąd skryptu karty „'+c.name+'” ('+id+')'+(c.ot&0x100?', zapowiedź: skrypt Project Ignis może być jeszcze niedokończony':'')+': '+msg
}
// Zasady pojedynku. Genesys: „oryginalny układ pola, bez Extra Monster Zone i stref Pendulum”, reszta zasad jak w TCG
// (yugioh-card.com/en/genesys), więc to Master Rule z TCG bez flag PZONE i EMZONE; Extra Deck idzie do głównych stref potworów.
const TCG_FLAGS=D.MODE_MR5|D.TCG_SEGOC_NONPUBLIC|D.TCG_SEGOC_FIRSTTRIGGER
export const DUEL_FLAGS={tcg:TCG_FLAGS,genesys:TCG_FLAGS&~(D.PZONE|D.EMZONE)}
// Tryb bieżący (worker ustawia go przed każdym zadaniem według talii); settings.ruleset nadpisuje go dla jednego pojedynku.
let ruleset='tcg'
export function setRuleset(r='tcg'){
  if(!Object.hasOwn(DUEL_FLAGS,r))throw Error('Nieznany tryb pojedynku: '+r)
  const was=ruleset
  ruleset=r
  return was
}
export const currentRuleset=()=>ruleset
export function run(deck,opening,visit,settings){
  const duel=duelSteps(deck,opening,settings)
  try{
    for(let next=duel.next();!next.done;){
      const {msg,snapshot,extra,layout}=next.value
      const response=visit(msg,snapshot,extra,layout,next.value.query)
      if(!response)return
      next=duel.next(response)
    }
  }finally{duel.return()}
}
// rivalLP: LP rywala na starcie (domyślnie 8000; inne tylko w testach wariantu FTK).
// ownDraw: ile kart gracz dobiera na turę (wariant „OTK jako drugi”: 0, ręka w jego turze = samo otwarcie).
export function* duelSteps(deck,opening,{startingDrawCount=0,stopOnTurn,turns,opponentExtra=[],seed=[1n,2n,3n,4n],onDraw,onMessages,opponentSpell,opponentDeck,placed,rivalLP,ownDraw,expose,ruleset:mode=ruleset}={}){
  const errors=[]
  if(!Object.hasOwn(DUEL_FLAGS,mode))throw Error('Nieznany tryb pojedynku: '+mode)
  const h=lib.createDuel({team1:{...team,startingDrawCount,...(ownDraw!=null?{drawCountPerTurn:ownDraw}:{})},team2:{...team,startingDrawCount:5,...(rivalLP?{startingLP:rivalLP}:{})},
    flags:DUEL_FLAGS[mode],
    seed,cardReader:card,scriptReader:read,
    errorHandler:(type,msg)=>errors.push(msg)})
  if(!h) throw Error('createDuel')
  if(expose){expose.h=h;expose.id=h[Object.getOwnPropertySymbols(h)[0]];expose.ruleset=mode}
  try{
    for(const f of ['constant.lua','utility.lua'])
      if(!lib.loadScript(h,f,read(f))) throw Error(errors.join('\n')||f)
    const add=(code,location,player=0)=>lib.duelNewCard(h,{code,location,team:player,
      duelist:0,controller:player,sequence:0,position:8})
    const rest=deck.main.slice()
    for(const id of opening){
      const i=rest.indexOf(id)
      if(i<0) throw Error('Brak kopii '+name(id))
      rest.splice(i,1)
    }
    rest.forEach(id=>add(id,1))
    deck.extra.forEach(id=>add(id,64))
    opening.forEach(id=>add(id,2))
    ;(opponentDeck??deck.main).forEach(id=>add(id,1,1))
    opponentExtra.forEach(id=>add(id,64,1))
    if(opponentSpell)add(opponentSpell,1,1)
    // Scenariusz startowy treningu: karty położone od razu w strefie (odkryty potwór, zakryta pułapka).
    // owner: właściciel inny niż kontroler (np. przejęty potwór); bez niego karta należy do strony, po której leży.
    for(const c of placed??[])lib.duelNewCard(h,{code:c.code,location:c.location,team:c.owner??c.player,duelist:0,controller:c.player,sequence:c.sequence??0,position:c.position??1})
    lib.startDuel(h)
    yield* drive(lib,h,errors,{stopOnTurn,turns,onDraw,onMessages,mode},{i:0,turn:0,pending:null},expose)
  }finally{
    if(expose)expose.at=expose.h=null
    lib.destroyDuel(h)
  }
}
// p: strona, której pole czytamy (domyślnie pierwsza); trening sadza AI także na drugim miejscu.
// Genesys: pole bez Extra Monster Zone, więc rząd potworów w layout() ma 5 stref (silnik zwraca 7, dwie zawsze puste).
function viewOf(lib,h,mode='tcg'){
  const zone=(location,flags=1,p=0)=>lib.duelQueryLocation(h,{controller:p,location,flags}).filter(Boolean)
  const snapshot=(p=0)=>{
    const slots=lib.duelQueryLocation(h,{controller:p,location:4,flags:3}),monsters=slots.filter(Boolean), spells=zone(8,3,p)
    const ids=cards=>cards.map(c=>c.code)
    const board={monsters:ids(monsters),spells:ids(spells),hand:ids(zone(2,1,p)),grave:ids(zone(16,1,p)),
      banished:ids(zone(32,1,p)),facedown:ids([...monsters,...spells].filter(c=>c.position&10))}
    // Strefy potworów tylko przy karcie z warunkiem strzałek Link (board-effects.js); inne pola bez zmian.
    const zones=effectLayout(slots,card)
    if(zones)board.zones=zones
    return board
  }
  const layout=(p=0)=>{
    const slots=location=>lib.duelQueryLocation(h,{controller:p,location,flags:3})
      .map(c=>c?[c.code,c.position]:null)
    return {m:mode==='genesys'?slots(4).slice(0,5):slots(4),s:slots(8),x:zone(64,1,p).map(c=>c.code),d:zone(1,1,p).length}
  }
  const query=(controller,location,flags=3)=>{
    const cards=lib.duelQueryLocation(h,{controller,location,flags})
    // OCGCore reports two unused slots even with EMZONE disabled.
    return mode==='genesys'&&location===4?cards.slice(0,5):cards
  }
  const hand=controller=>query(controller,2).filter(Boolean).map(c=>c.code)
  return {zone,snapshot,layout,query,hand}
}
// Przebieg pojedynku: decyzje do odpowiedzi. st: {i (licznik przebiegów), turn, pending (decyzja czekająca w kopii)}.
// expose (tylko oryginał): przy każdej decyzji opis stanu do twin(), który zwraca kopię pojedynku w tym samym miejscu.
function* drive(lib,h,errors,{stopOnTurn,turns,onDraw,onMessages,mode},st,expose){
  const {zone,snapshot,layout,query,hand}=viewOf(lib,h,mode)
  let hint=0
  for(;st.i<(turns?200000:5000);st.i++){
    let msg
    if(st.pending){msg=st.pending;st.pending=null}
    else{
      const state=lib.duelProcess(h)
      const messages=lib.duelGetMessage(h)
      onMessages?.(messages,snapshot,layout)
      for(const m of messages)if(m.type===M.HINT&&m.hint_type===3)hint=Number(m.hint)
      if(onDraw)for(const m of messages)if(m.type===M.DRAW&&m.player===0)onDraw(m.drawn)
      if(errors.length) throw Error(scriptError(errors[0]))
      if(messages.some(m=>m.type===M.RETRY)) throw Error('RETRY')
      // Tura przeszła na wskazanego gracza: ostatni odczyt pola przed zamknięciem pojedynku.
      if(stopOnTurn!=null&&messages.some(m=>m.type===M.NEW_TURN&&m.player===stopOnTurn)){yield {over:true,snapshot,hand,query,layout};return}
      // Trening: pojedynek trwa wskazaną liczbę tur albo do rozstrzygnięcia (komunikat WIN); ostatni odczyt pola przed zamknięciem.
      if(turns){
        st.turn+=messages.filter(m=>m.type===M.NEW_TURN).length
        if(st.turn>turns||state===P.END||messages.some(m=>m.type===M.WIN)){yield {over:true,snapshot,hand,query,layout};return}
      }
      if(state===P.END) return
      if(state===P.CONTINUE) continue
      msg=messages.at(-1)
      if(!msg) throw Error('Brak decyzji')
      // Wybór strefy: karta z podpowiedzi silnika (HINT_SELECTMSG z jej kodem) i strefy potworów wybierającego (decisions.js).
      if(msg.type===M.SELECT_PLACE&&card(hint)){msg.place_card=hint;msg.place_zones=query(msg.player,4,1).map(c=>c?c.code:0)}
    }
    if(expose)expose.at={msg:structuredClone(msg),i:st.i,turn:st.turn}
    const response=yield {msg,snapshot,extra:(p=0)=>zone(64,1,p).map(c=>c.code),layout,hand,query}
    if(expose)expose.at=null
    if(!response) return
    lib.duelSetResponse(h,response)
    hint=0
  }
  throw Error('Limit przetwarzania')
}
// Kopia pojedynku w miejscu bieżącej decyzji oryginału (expose z duelSteps): wolny zapasowy rdzeń dostaje całą pamięć głównego,
// a przebieg zaczyna od tej samej decyzji. null, gdy oryginał nie czeka na decyzję albo nie ma wolnego rdzenia (wtedy odtworzenie historii).
export function twin(expose,{stopOnTurn,turns,onDraw,onMessages}={}){
  if(!expose?.at||!expose.h)return null
  const spare=spares.find(s=>!s.busy)
  if(!spare){if(spares.length)twinStats.busy++;return null}
  if(!copyInto(spare))return null
  twinStats.made++;twinStats.bytes+=memory.buffer.byteLength
  spare.busy=true
  const errors=[],{callback}=expose.id,callbacks=spare.core[OcgCoreInternal].callbacks
  callbacks.set(callback,{cardReader:card,scriptReader:read,errorHandler:(type,msg)=>errors.push(msg)})
  const st={i:expose.at.i,turn:expose.at.turn,pending:structuredClone(expose.at.msg)}
  return (function*(){
    try{yield* drive(spare.core,expose.h,errors,{stopOnTurn,turns,onDraw,onMessages,mode:expose.ruleset},st,null)}
    finally{callbacks.delete(callback);spare.busy=false}
  })()
}
