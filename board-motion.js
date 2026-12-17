import {stepLabels} from './step-notes.js'
// Plan animacji planszy bez DOM: ze stanu przed, stanu po oraz zdarzeń silnika albo notatek step-notes.js.
// Wynik to takty (beats) z krokami; rysuje je studio-motion.js. Plan jest tylko opisem drogi: plansza po animacji
// zawsze pochodzi z danych stanu, więc błędny albo niepełny plan nie zmienia tego, co gracz widzi na końcu.
// Strefy jak w silniku: 1 talia, 2 ręka, 4 potwory, 8 S/T, 16 cmentarz, 32 wygnane, 64 Extra Deck, 128 materiał Xyz.
const MOTION_EXTRA=0x4802040
const MOTION_PHASES=new Set([8,256,512])
const MOTION_DIRS=[['BL',1],['B',2],['BR',4],['L',8],['R',32],['TL',64],['T',128],['TR',256]]
const MOTION_STEP={BL:[-1,-1],B:[0,-1],BR:[1,-1],L:[-1,0],R:[1,0],TL:[-1,1],T:[0,1],TR:[1,1]}
const MOTION_OPP={BL:'TR',B:'T',BR:'TL',L:'R',R:'L',TL:'BR',T:'B',TR:'BL'}
// Widok karty z bitów pozycji silnika (1 ATK odkryta, 2 ATK zakryta, 4 DEF odkryta, 8 DEF zakryta) i strefy.
// Poziomo leży tylko potwór w obronie; zakryta karta S/T ma w silniku bity obrony, ale zostaje pionowo.
export function boardPose(pos=0,loc=0){
 const down=!!(pos&10),def=(loc&0x8c)===4&&!!(pos&12)
 return {down,def,cls:(down?' hiddenCard':'')+(def?' def':''),word:(down?' · zakryta':'')+(def?' · w obronie':'')}
}
// Flagi zapytania silnika o kartę na polu: kod, pozycja, poziom, ranga, atrybut, typ potwora (race), ATK, DEF, bazowe ATK i DEF,
// karta wyposażana, materiały Xyz, liczniki, status i Link. Bez flagi TYPE (8): ocgcore-wasm 0.1.7 nie umie jej odczytać (błąd eof).
export function boardFlags(){return 0x8b4ff3}
// Statystyki odkrytej karty na polu z wiersza zapytania silnika (c) i z bazy kart (base); null dla karty zakrytej i dla karty
// S/T bez znaczników. atk, def, lv to pary [teraz, oryginał]: oryginał to wartość wydrukowana na karcie (null, gdy jest nią „?”
// albo karta nie jest w bazie potworem, jak pułapka-potwór). k: lv poziom, rank ranga, link Link Rating (wtedy bez DEF).
// attr i race są tylko wtedy, gdy różnią się od bazy. neg: efekt zanegowany (STATUS_DISABLED), cnt: liczniki [rodzaj, liczba],
// mat: materiały Xyz (kody), eq: [strona, strefa, numer] karty, którą ta karta wyposaża.
export function boardStat(c,base,loc=4){
 if(!c||c.position&10)return null
 const out={}
 if(loc===4){
  const real=!!(base&&base.type&1),printed=v=>real&&v>=0?v:null
  out.k=c.link?.rating?'link':c.rank?'rank':'lv'
  out.atk=[c.attack,printed(base?.attack)]
  if(out.k!=='link')out.def=[c.defense,printed(base?.defense)]
  out.lv=[out.k==='link'?c.link.rating:out.k==='rank'?c.rank:c.level,real&&base.level?base.level:null]
  if(real&&c.attribute&&c.attribute!==base.attribute)out.attr=[c.attribute,base.attribute]
  if(real&&c.race!=null&&Number(c.race)&&Number(c.race)!==Number(base.race))out.race=[Number(c.race),Number(base.race)]
 }
 if(c.status&1)out.neg=true
 const cnt=Object.entries(c.counters||{}).filter(x=>x[1]>0).map(x=>[Number(x[0]),x[1]])
 if(cnt.length)out.cnt=cnt
 if(c.overlayCards?.length)out.mat=c.overlayCards.slice()
 if(c.equipCard)out.eq=[c.equipCard.controller,c.equipCard.location,c.equipCard.sequence]
 return loc===4||Object.keys(out).length?out:null
}
// Statystyki stron: sides to lista {m,s} wierszy zapytania (indeks = numer strony), lookup(kod) daje kartę z bazy.
// Potwór dostaje eqn: ile odkrytych kart na polu go wyposaża.
export function boardStats(sides,lookup){
 const out=sides.map(side=>({m:side.m.map(c=>boardStat(c,c&&lookup(c.code),4)),s:side.s.map(c=>boardStat(c,c&&lookup(c.code),8))}))
 for(const side of out)for(const st of side.s)if(st?.eq){
  const t=st.eq[1]===4?out[st.eq[0]]?.m[st.eq[2]]:null
  if(t)t.eqn=(t.eqn||0)+1
 }
 return out
}
// Statystyki z samej bazy kart (zapis etapu linii nie ma wartości z silnika): bez oryginałów, więc bez wyróżnień.
export function boardStatBase(pos,base){
 if(!base||!(base.type&1)||pos&10)return null
 const link=!!(base.type&0x4000000),show=v=>v>=0?v:null
 return {k:link?'link':base.type&0x800000?'rank':'lv',atk:[show(base.attack),null],...(link?{}:{def:[show(base.defense),null]}),lv:[base.level,null],base:true}
}
const BOARD_ATTR=['EARTH','WATER','FIRE','WIND','LIGHT','DARK','DIVINE']
const BOARD_RACE=['Warrior','Spellcaster','Fairy','Fiend','Zombie','Machine','Aqua','Pyro','Rock','Winged Beast','Plant','Insect','Thunder','Dragon','Beast','Beast-Warrior','Dinosaur','Fish','Sea Serpent','Reptile','Psychic','Divine-Beast','Creator God','Wyrm','Cyberse','Illusion']
const boardBit=(names,v)=>names[31-Math.clz32(v)]||'?'
// Części paska statystyk nad kartą: t tekst, tip opis do podpowiedzi, dir 1 wyżej / -1 niżej / 0 inna zmiana (null bez zmiany),
// off: wartość bojowa, która nie liczy się w bieżącej pozycji (ATK w obronie, DEF w ataku); na wąskiej planszy chowana, gdy nie jest zmieniona.
// Zmiana ma w tekście strzałkę ▲ / ▼ albo znak ≠, więc nie rozróżnia jej sam kolor.
export function boardStatParts(st,pos=1,name=id=>String(id)){
 const parts=[]
 if(!st)return parts
 const pair=(v,word,tag,off)=>{
  const [now,was]=v,dir=was==null||now==null||now===was?null:now>was?1:-1
  parts.push({cls:tag,t:(dir?dir>0?'▲':'▼':'')+(tag==='lv'?word.s:'')+(now??'?'),tip:word.l+' '+(now??'?')+(dir?', oryginalnie '+was:''),dir,...(off?{off:true}:{})})
 }
 if(st.atk)pair(st.atk,{l:'ATK'},'atk',!!(pos&12))
 if(st.def)pair(st.def,{l:'DEF'},'def',!(pos&12))
 if(st.lv&&st.lv[0]!=null)pair(st.lv,st.k==='link'?{l:'Link Rating',s:'L'}:st.k==='rank'?{l:'Ranga',s:'R'}:{l:'Poziom',s:'★'},'lv')
 if(st.attr)parts.push({cls:'mk',t:'≠'+boardBit(BOARD_ATTR,st.attr[0]),tip:'Atrybut '+boardBit(BOARD_ATTR,st.attr[0])+', oryginalnie '+boardBit(BOARD_ATTR,st.attr[1]),dir:0})
 if(st.race)parts.push({cls:'mk',t:'≠'+boardBit(BOARD_RACE,st.race[0]),tip:'Typ '+boardBit(BOARD_RACE,st.race[0])+', oryginalnie '+boardBit(BOARD_RACE,st.race[1]),dir:0})
 if(st.neg)parts.push({cls:'mk neg',t:'NEG',tip:'Efekty zanegowane',dir:0})
 if(st.cnt){const n=st.cnt.reduce((a,x)=>a+x[1],0);parts.push({cls:'mk',t:'C'+n,tip:'Liczniki: '+n+(st.cnt.length>1?' ('+st.cnt.length+' rodzaje)':'')})}
 if(st.mat)parts.push({cls:'mk',t:'M'+st.mat.length,tip:'Materiały Xyz: '+st.mat.length+' ('+st.mat.map(name).join(', ')+')'})
 if(st.eqn)parts.push({cls:'mk',t:'E'+st.eqn,tip:'Wyposażony kartami: '+st.eqn})
 if(st.eq)parts.push({cls:'mk',t:'→'+(st.eq[1]===4?'M'+(st.eq[2]>4?'EX':st.eq[2]+1):'?'),tip:'Wyposaża potwora w strefie '+(st.eq[2]>4?'Extra Monster Zone':'M'+(st.eq[2]+1))})
 return parts
}
// Stan jednej strony: m i s to pola [karta,pozycja] albo null, hand/grave/banished/extra to listy kart (0 = karta ukryta),
// deck to liczba kart. Solo: jedna strona z zapisu etapu. Pojedynek: strona 0 to AI, strona 1 to gracz.
// Wspólny stół pojedynku widziany z miejsca gracza (strona 1 u dołu, strona 0, czyli AI, u góry i obrócona o 180°).
// Każda strona numeruje strefy od swojej lewej: kolumna strefy głównej gracza to jej sekwencja, a AI stoi w lustrzanym
// porządku (4 − sekwencja). Extra Monster Zone są dwie i wspólne: sekwencja 5 strony leży nad jej kolumną 1, sekwencja 6
// nad kolumną 3, więc sekwencja 5 jednej strony to ta sama fizyczna strefa co sekwencja 6 drugiej (potwierdzone na silniku:
// gdy rywal stoi w swojej 5, Link Summon dostaje tylko własną 5). Numery są względne do właściciela, dlatego odbijanie
// stron w simulator.js (gdy zaczyna gracz, zamieniane są tylko numery stron) niczego tu nie zmienia.
// boardColumn: kolumna 0–4 strefy potworów albo S/T na stole (lewa strona stołu = 0); EMZ dostają kolumnę 1 albo 3.
export function boardColumn(p,seq){
 if(seq>4)return boardShare(p,seq)?3:1
 return p===1?seq:4-seq
}
// boardShare: numer wspólnej EMZ (0 lewa, 1 prawa od strony gracza) dla sekwencji 5 albo 6 danej strony; boardShareSeq odwrotnie.
export function boardShare(p,seq){return p===1?seq-5:6-seq}
export function boardShareSeq(p,slot){return p===1?5+slot:6-slot}
// Dwie wspólne EMZ ze stanu stron [AI, gracz] (pola m jak w motionDuel): właściciel (0 AI, 1 gracz, null gdy wolna),
// jego sekwencja i karta [kod, pozycja]. Strefa zajęta jest pokazywana raz, u właściciela; wolna ma kotwice obu stron.
export function boardShared(sides){
 return [0,1].map(slot=>{
  const owner=[1,0].find(p=>sides[p]?.m?.[boardShareSeq(p,slot)])??null
  return {slot,owner,seq:owner==null?null:boardShareSeq(owner,slot),card:owner==null?null:sides[owner].m[boardShareSeq(owner,slot)],
   keys:[0,1].map(p=>p+':4:'+boardShareSeq(p,slot))}
 })
}
export function motionSolo(f){
 return {sides:[{m:f.m||[],s:f.s||[],hand:f.hand||[],grave:f.grave||[],banished:f.banished||[],extra:f.x||[],deck:f.d??0}]}
}
// Etap zapisanej linii (odtwarzacz): strona 0 to gracz; potwory rywala (linie OTK jako drugi i przez turę rywala) jako strona 1.
// lp: [LP gracza, LP rywala] z początku etapu (lps), a w liniach tylko z LP rywala (lp) gracz ma 0 bez zmian.
export function motionLine(f,rival=false){
 const out=motionSolo(f)
 if(rival)out.sides.push({m:(f.rival||[]).slice(),s:[],hand:[],grave:[],banished:[],extra:[],deck:0})
 if(Array.isArray(f.lps))out.lp=f.lps.slice(0,2)
 else if(Number.isFinite(f.lp))out.lp=[0,f.lp]
 return out
}
// Rodzaj przejścia odtwarzacza linii: animacja tylko przy kroku o jeden etap naprzód. Krok wstecz, skok o wiele etapów,
// przeciąganie suwaka (scrub) i szybkie klikanie (gap: ms od poprzedniego przejścia, krótszy niż fast) zmieniają planszę od razu.
export function motionStepKind(from,to,{scrub=false,gap=Infinity,fast=300}={}){
 return !scrub&&to===from+1&&gap>=fast?'animate':'instant'
}
// Ataki etapu Battle Phase z zapisu linii ({a: kod atakującego, t: kod celu albo null}): strefy ze stanu przed etapem.
export function motionAttacks(before,attacks=[]){
 const zone=(p,c)=>{const i=c?before.sides[p]?.m.findIndex(x=>x&&x[0]===c)??-1:-1;return i>=0?{p,loc:4,seq:i}:null}
 const out=[]
 for(const a of attacks){
  const from=zone(0,a.a)
  if(!from)continue
  const to=a.t?zone(1,a.t):null
  out.push({row:null,label:to?'Atak':'Atak bezpośredni',at:from,steps:[{k:'attack',from,to,p:0}]})
 }
 return out
}
export function motionDuel(view,lp){
 const side=(v,cards)=>({m:v.m,s:v.s,hand:cards||Array(v.hand).fill(0),grave:v.grave,banished:v.banished,extra:Array(v.extra).fill(0),deck:v.deck})
 return {sides:[side(view.ai),side(view.you,view.you.cards)],...(lp?{lp:lp.slice()}:{})}
}
// Zbiera z komunikatów silnika zwarte zdarzenia planszy. M: OcgMessageType (moduł nie importuje silnika).
// mark(row) wstawia znacznik decyzji: kolejne zdarzenia są jej skutkiem.
export function motionRecorder(M){
 let list=[]
 const at=x=>[x.controller,x.location,x.sequence,x.position??0]
 function feed(messages){
  for(const m of messages){
   switch(m.type){
    case M.MOVE:list.push({t:'move',c:m.card,f:at(m.from),to:at(m.to),r:m.reason});break
    case M.SUMMONING:list.push({t:'summon',k:'n',c:m.code,at:at(m)});break
    case M.SPSUMMONING:list.push({t:'summon',k:'p',c:m.code,at:at(m)});break
    case M.FLIPSUMMONING:list.push({t:'summon',k:'f',c:m.code,at:at(m)});break
    case M.SET:list.push({t:'set',c:m.code,at:at(m)});break
    case M.POS_CHANGE:list.push({t:'pos',c:m.code,at:at(m),prev:m.prev_position});break
    case M.CHAINING:list.push({t:'chain',c:m.code,at:at(m),cl:m.chain_size,p:m.triggering_controller});break
    case M.CHAIN_SOLVING:list.push({t:'solve',cl:m.chain_size});break
    case M.CHAIN_NEGATED:case M.CHAIN_DISABLED:list.push({t:'negate',cl:m.chain_size});break
    case M.CHAIN_END:list.push({t:'chainend'});break
    case M.BECOME_TARGET:list.push({t:'target',cards:m.cards.map(at)});break
    case M.DRAW:list.push({t:'draw',p:m.player,cards:m.drawn.map(c=>c.code)});break
    case M.DAMAGE:case M.PAY_LPCOST:list.push({t:'lp',p:m.player,d:-m.amount});break
    case M.RECOVER:list.push({t:'lp',p:m.player,d:m.amount});break
    case M.LPUPDATE:if(Number.isFinite(m.lp))list.push({t:'lp',p:m.player,set:m.lp});break
    case M.ATTACK:list.push({t:'attack',f:at(m.card),to:m.target&&m.target.location?at(m.target):null});break
    case M.ATTACK_DISABLED:list.push({t:'noattack'});break
    case M.NEW_TURN:list.push({t:'turn',p:m.player});break
    case M.NEW_PHASE:list.push({t:'phase',ph:m.phase});break
    case M.SHUFFLE_DECK:list.push({t:'shuffle',p:m.player});break
   }
  }
 }
 return {feed,mark:row=>list.push({t:'mark',row}),take(){const out=list;list=[];return out},reset(){list=[]}}
}
// Zdarzenia bez informacji, której widz (viewer) nie zna: karta drugiej strony zostaje nazwana dopiero,
// gdy leży odkryta na polu, na cmentarzu albo wśród odkrytych wygnanych. Ręka, talia i Extra Deck tracą też numer miejsca.
export function motionPublic(events,viewer){
 const secret=a=>a[0]!==viewer&&!(a[1]&128)&&(!!(a[1]&67)||!!(a[1]&44)&&!!(a[3]&10))
 const blur=a=>a[0]!==viewer&&a[1]&67?[a[0],a[1],-1,a[3]]:a
 return events.map(e=>{
  if(e.t==='move'){
   const c=secret(e.f)&&secret(e.to)?0:e.c
   return {...e,c,f:blur(e.f),to:blur(e.to)}
  }
  if(e.t==='set')return e.at[0]!==viewer?{...e,c:0}:e
  if(e.t==='summon'||e.t==='pos')return secret(e.at)?{...e,c:0}:e
  if(e.t==='draw')return e.p!==viewer?{...e,cards:e.cards.map(()=>0)}:e
  return e
 })
}
// Strzałki Link karty strony p w strefie potworów seq, na stole oglądanym od strony bottom (u dołu); druga strona siedzi
// naprzeciw, obrócona o 180°. Siatka stołu: rząd 0 strefy główne strony bottom (kolumna = sekwencja), rząd 1 dwie wspólne EMZ
// (kolumny 1 i 3), rząd 2 strefy główne drugiej strony (kolumna = 4 − sekwencja). d: kierunek na karcie, at: kierunek na ekranie,
// to: strefa potworów, na którą strzałka wskazuje (także strefa rywala przez EMZ; EMZ jako sekwencja strony bottom) albo null.
export function boardLinks(p,seq,marker,bottom=0){
 const mine=p===bottom,flip=mine?1:-1
 const row=seq>4?1:mine?0:2,col=seq>4?(mine?seq-5:6-seq)*2+1:mine?seq:4-seq
 const out=[]
 for(const [d,bit] of MOTION_DIRS){
  if(!(marker&bit))continue
  const x=col+MOTION_STEP[d][0]*flip,y=row+MOTION_STEP[d][1]*flip
  let to=null
  if(x>=0&&x<=4){
   if(y===0)to={p:bottom,loc:4,seq:x}
   else if(y===2)to={p:1-bottom,loc:4,seq:4-x}
   else if(y===1&&x%2)to={p:bottom,loc:4,seq:5+(x-1)/2}
  }
  out.push({d,at:mine?d:MOTION_OPP[d],to})
 }
 return out
}
// Strzałki Link w planie animacji (akcent przywołania Link): to samo co boardLinks.
export function motionLinks(p,seq,marker,bottom=0){return boardLinks(p,seq,marker,bottom)}
const motionJoin=(...xs)=>xs.filter(Boolean).join(' ')
const motionField=loc=>!!(loc&12)&&!(loc&128)
// Podpis czynności z tych samych słów co przebieg combo (STEP_ZONE i STEP_HINT ze step-notes.js).
function motionLabel(how,from,to,cost){
 const {zone,hint}=stepLabels()
 const src=zone[from&128?128:from]?.[0]||'',dst=zone[to&128?128:to]?.[1]||'',verb=n=>hint[n][0]
 const summon={normal:'Normal Summon',special:'Special Summon',link:'Link Summon',synchro:'Synchro Summon',xyz:'Xyz Summon',fusion:'Fusion Summon',ritual:'Ritual Summon',flip:'Flip Summon'}[how]
 if(summon)return how==='special'||how==='ritual'?motionJoin(summon,src):summon
 const tail=cost?'jako koszt':''
 switch(how){
  case 'set':return motionJoin(verb(510),src)
  case 'activate':return motionJoin('Aktywuj',src)
  case 'place':return motionJoin('Połóż',src,dst)
  case 'destroy':return motionJoin(verb(502),src,tail)
  case 'tribute':return motionJoin(verb(500),src,tail)
  case 'discard':return motionJoin(verb(501),src,tail)
  case 'material':case 'send':return motionJoin(verb(504),src,dst,tail)
  case 'banish':return motionJoin(verb(503),src,tail)
  case 'search':return motionJoin(verb(506),src,dst)
  case 'draw':return 'Dobierz z talii'
  case 'recover':case 'bounce':return motionJoin(verb(505),src,dst,tail)
  case 'return':return motionJoin(verb(507),src,dst,tail)
  case 'attach':return verb(578)
  case 'detach':return motionJoin(verb(519),tail)
  case 'appear':return dst
  case 'vanish':return src
  default:return motionJoin(src,dst)
 }
}
const MOTION_TINT={destroy:'destroy',tribute:'tribute',discard:'discard',banish:'banish',search:'search',draw:'search',recover:'search',bounce:'search',attach:'summon',material:'go',detach:'go'}
// Rodzaj ruchu z samych stref (bez powodu z silnika). hint: podpowiedź wyboru z notatki, flag: 1 koszt, 2 materiał.
function motionHow(from,to,pos,hint,flag){
 if(to&128)return 'attach'
 if(motionField(to)){
  if(motionField(from))return 'place'
  if(pos&10)return 'set'
  return to&8?(from===2?'activate':'place'):'special'
 }
 if(to===16){
  if(from&128)return 'detach'
  if(flag&2)return 'material'
  if(flag&4)return 'destroy'
  if(hint===502)return 'destroy'
  if(hint===500||hint===531)return 'tribute'
  if(hint===501)return 'discard'
  return 'send'
 }
 if(to===32)return 'banish'
 if(to===2)return from===1?'search':motionField(from)?'bounce':'recover'
 if(to===1||to===64)return 'return'
 return 'go'
}
function motionReason(e){
 const r=e.r,from=e.f[1],to=e.to[1]
 if(to===16&&!(from&128)){
  if(r&8)return 'material'
  if(r&1)return 'destroy'
  if(r&2)return 'tribute'
  if(r&0x4000)return 'discard'
 }
 if(to===2&&r&0x2000000)return 'draw'
 return motionHow(from,to,e.to[3],0,0)
}
const motionExtraKind=(type=0)=>type&0x4000000?'link':type&0x2000?'synchro':type&0x800000?'xyz':type&0x40?'fusion':null
function motionStart(before){
 let serial=0
 const hands=before.sides.map(s=>s.hand.map((c,i)=>({e:++serial,c,b:i,a:null})))
 const counts={}
 before.sides.forEach((s,p)=>{
  counts[p+':1']=s.deck;counts[p+':2']=s.hand.length;counts[p+':16']=s.grave.length;counts[p+':32']=s.banished.length;counts[p+':64']=s.extra.length
 })
 return {hands,counts,entity:c=>({e:++serial,c,b:null,a:null})}
}
// Końcowe miejsca w ręce: symulowana ręka musi być tą ze stanu po (te same karty); inaczej plan jest nieważny.
function motionSettle(hands,sim,after){
 for(let p=0;p<sim.length;p++){
  const want=after.sides[p].hand,have=sim[p]
  if(want.length!==have.length)return false
  const left=want.map((c,i)=>[c,i])
  const take=(c,i)=>{
   let k=left.findIndex(x=>x[1]===i&&x[0]===c)
   if(k<0)k=left.findIndex(x=>x[0]===c)
   // Ręka ukryta: liczy się tylko liczba kart.
   if(k<0)k=left.findIndex(x=>!x[0]||!c)
   if(k<0)return null
   return left.splice(k,1)[0][1]
  }
  for(const [i,ent] of have.entries()){
   const a=take(ent.c,i)
   if(a==null)return false
   ent.a=a
  }
 }
 return true
}
const motionAt=a=>({p:a[0],loc:a[1],seq:a[2]})
const motionSame=(a,b)=>a&&b&&a.p===b.p&&a.loc===b.loc&&a.seq===b.seq
// Plan ze zdarzeń silnika. Zwraca null, gdy zdarzenia nie prowadzą od stanu przed do stanu po (wtedy liczy się różnica stanów).
// held: materiały odłożone z poprzedniego planu (patrz hold niżej); dołączają do pierwszego przywołania z Extra Decku albo z ręki.
// hold: materiały na końcu planu bez przywołania (wybór strefy to następna decyzja gracza) nie są animowane tutaj, tylko oddane jako held.
function motionFromEvents(before,after,events,{lookup,open=[],phases=MOTION_PHASES,bottom=0,held=[],hold=false}){
 const start=motionStart(before),sim=start.hands.map(h=>h.slice()),all=start.hands.map(h=>h.slice())
 const pile=loc=>loc===1||loc===16||loc===32||loc===64
 // Odłożone materiały: stos celu ma je już w stanie przed (licznik cofnięty o nie, animacja doda je z powrotem), ręka nie ma już ich kart.
 let pending=held.map(s=>{
  const from={...s.from};delete from.e
  if(pile(from.loc))start.counts[from.p+':'+from.loc]=(start.counts[from.p+':'+from.loc]??0)+1
  if(pile(s.to.loc))start.counts[s.to.p+':'+s.to.loc]=(start.counts[s.to.p+':'+s.to.loc]??0)-1
  const to={...s.to};delete to.e
  return {...s,from,to,r:8}
 })
 const field=before.sides.map(s=>({4:s.m.map(x=>x?x[0]:null),8:s.s.map(x=>x?x[0]:null)}))
 const beats=[],chain=new Map(open.map(x=>[x.cl,{...x}])),lp=before.lp?before.lp.slice():null
 let row=null,beat=null,numbered=open.length>0,segment=[]
 const fresh=(key,more)=>{beat={row,key,steps:[],...more};beats.push(beat);return beat}
 const endpoint=(a,c,leaving)=>{
  const x=motionAt(a)
  if(a[1]&128){x.loc=128;x.host=a[1]&4?{p:a[0],loc:4,seq:a[2]}:null;return x}
  if(a[1]===2&&after.sides[a[0]]){
   const hand=sim[a[0]]
   if(leaving){
    let i=a[2]>=0&&hand[a[2]]&&(hand[a[2]].c===c||!c||!hand[a[2]].c)?a[2]:hand.findIndex(h=>h.c===c)
    if(i<0&&hand.length&&hand.every(h=>!h.c))i=hand.length-1
    if(i<0)return null
    x.e=hand.splice(i,1)[0].e
   }else{
    const ent=start.entity(c)
    hand.push(ent);all[a[0]].push(ent);x.e=ent.e
   }
  }
  return x
 }
 for(const e of events){
  if(e.t==='mark'){row=e.row;beat=null;continue}
  if(e.t==='move'){
   if(!e.f[1]){
    // Żeton albo karta spoza stref: pojawia się na miejscu.
    if(motionField(e.to[1])){field[e.to[0]][e.to[1]&12][e.to[2]]=e.c;fresh('appear',{label:motionLabel('appear',0,e.to[1]),at:motionAt(e.to)}).steps.push({k:'appear',c:e.c,at:motionAt(e.to),pos:e.to[3]});beat=null}
    continue
   }
   const how=motionReason(e),cost=!!(e.r&0x80)
   const from=endpoint(e.f,e.c,true),to=endpoint(e.to,e.c,false)
   if(!from||!to)return null
   if(motionField(e.f[1])&&field[e.f[0]]){
    const zone=field[e.f[0]][e.f[1]&12]
    if(zone[e.f[2]]==null)return null
    zone[e.f[2]]=null
   }
   if(motionField(e.to[1])&&field[e.to[0]])field[e.to[0]][e.to[1]&12][e.to[2]]=e.c
   const step={k:'move',c:e.c,from,to,how,pos:e.to[3],...(motionField(e.f[1])?{was:e.f[3]}:{}),tint:MOTION_TINT[how]||'go',...(cost?{cost:true}:{}),r:e.r}
   const arrival=motionField(e.to[1])&&!motionField(e.f[1])
   if(arrival){
    // Materiały tuż przed przywołaniem z Extra Decku (albo rytuałem, fuzją z efektu) zbiegają się w jego miejsce.
    // Wybór strefy między materiałami a przywołaniem to osobna decyzja, więc znacznik decyzji nie rozdziela taktu.
    const prev=beats.at(-1),merge=prev&&!prev.main&&prev.steps.length&&prev.steps.every(s=>s.k==='move'&&s.r&8)
    if(merge){
     for(const s of prev.steps){if(s.to.loc===128){if(!s.to.host)s.to.host=motionAt(e.to)}else s.via=motionAt(e.to)}
     prev.key='summon';beat=prev
    }else fresh('summon')
    if(pending.length&&(e.f[1]===64||e.f[1]===2)){
     for(const s of pending){if(s.to.loc===128)s.to.host=motionAt(e.to);else s.via=motionAt(e.to);beat.steps.push(s)}
     pending=[]
    }
    beat.steps.push(step);beat.main=step
    beat.label=motionLabel(how,e.f[1],e.to[1]);beat.at=step.to
    continue
   }
   const key=how+(cost?'c':'')+':'+e.to[0]+':'+(e.to[1]&128?128:e.to[1])
   if(!beat||beat.key!==key)fresh(key,{label:motionLabel(how,e.f[1],e.to[1],cost),at:to.loc===128?to.host:to})
   beat.steps.push(step)
   continue
  }
  if(e.t==='summon'){
   const at=motionAt(e.at),host=beats.findLast(b=>b.main&&b.main.c===e.c&&motionSame(b.main.to,at))
   const card=lookup?.(e.c)
   if(e.k==='f'){fresh('flip',{label:motionLabel('flip'),at}).steps.push({k:'pos',c:e.c,at,prev:8,pos:e.at[3],flip:true},{k:'summon',c:e.c,at,how:'flip'});beat=null;continue}
   if(!host)continue
   const mats=host.steps.filter(s=>s!==host.main),bits=mats.reduce((n,s)=>n|s.r,0)
   let how=e.k==='n'?'normal':'special'
   if(e.k==='p'){
    const kind=host.main.from.loc===64?motionExtraKind(card?.type):null
    // Wybór strefy bywa osobną decyzją, więc materiały mogły odejść w poprzedniej porcji zdarzeń: wtedy rodzaj wynika z typu karty.
    if(bits&0x10000000||kind==='link')how='link'
    else if(bits&0x80000||kind==='synchro')how='synchro'
    else if(bits&0x200000||kind==='xyz')how='xyz'
    else if(bits&0x40000)how='fusion'
    else if(bits&0x100000)how='ritual'
   }
   host.main.how=how;host.main.tint='summon'
   host.label=motionLabel(how,host.main.from.loc,4)
   const mark=card?.link_marker
   host.steps.push({k:'summon',c:e.c,at,how,...(how==='link'&&mark?{links:motionLinks(at.p,at.seq,mark,bottom)}:{})})
   if(beat===host)beat=null
   continue
  }
  if(e.t==='set'){
   const host=beats.findLast(b=>b.main&&motionSame(b.main.to,motionAt(e.at)))
   if(host){host.main.how='set';host.label=motionLabel('set',host.main.from.loc,e.at[1])}
   continue
  }
  if(e.t==='pos'){
   const at=motionAt(e.at),flip=!!(e.prev&10)&&!(e.at[3]&10)
   if(motionField(e.at[1])&&field[e.at[0]]&&flip)field[e.at[0]][e.at[1]&12][e.at[2]]=e.c
   // Zakryta karta S/T nie zmienia pozycji bitewnej: zostaje odkryta.
   fresh('pos',{label:e.at[1]&8?(flip?'Odkryj kartę':'Zakryj kartę'):stepLabels().hint[528][0]+' · '+(e.at[3]&1?'ATK':e.at[3]&4?'DEF':'zakryta'),at}).steps.push({k:'pos',c:e.c,at,prev:e.prev,pos:e.at[3],...(flip?{flip:true}:{})})
   beat=null;continue
  }
  if(e.t==='chain'){
   const at=motionAt(e.at),link={c:e.c,at,cl:e.cl,p:e.p}
   if(at.loc===2){const ent=sim[at.p]?.[at.seq]?.c===e.c?sim[at.p][at.seq]:sim[at.p]?.find(h=>h.c===e.c);if(ent)at.e=ent.e}
   chain.set(e.cl,link)
   if(e.cl>1)numbered=true
   const step={k:'chain',c:e.c,at,cl:e.cl}
   segment.push(step)
   fresh('chain',{label:motionJoin(e.cl>1?'Dołącz do łańcucha':'Aktywuj',stepLabels().zone[at.loc]?.[0]),at,chain:step}).steps.push(step)
   continue
  }
  if(e.t==='target'){
   const top=chain.get(Math.max(0,...chain.keys())),step={k:'target',from:top?top.at:null,to:e.cards.map(motionAt)}
   if(beat?.chain)beat.steps.push(step)
   else{fresh('target',{label:stepLabels().hint[551][0],at:step.to[0]}).steps.push(step);beat=null}
   continue
  }
  if(e.t==='solve'||e.t==='negate'){
   const link=chain.get(e.cl)
   if(!link)continue
   const step={k:e.t,cl:e.cl,at:link.at,c:link.c}
   segment.push(step)
   fresh(e.t,{label:e.t==='negate'?stepLabels().hint[575][0]:stepLabels().phase[1],at:link.at,cl:e.cl}).steps.push(step)
   beat=null
   if(e.t==='negate')link.off=true
   continue
  }
  if(e.t==='chainend'){
   for(const s of segment)if(numbered)s.num=true
   segment=[];chain.clear();numbered=false;beat=null
   continue
  }
  if(e.t==='draw'){
   const side=after.sides[e.p]
   if(!side)continue
   fresh('draw',{label:motionLabel('draw',1,2)})
   for(const c of e.cards){
    const to=endpoint([e.p,2,-1,0],c,false)
    beat.steps.push({k:'move',c,from:{p:e.p,loc:1,seq:0},to,how:'draw',pos:0,tint:'search'})
   }
   beat.at=beat.steps[0]?.to;beat=null
   continue
  }
  if(e.t==='lp'){
   if(!lp)continue
   const from=lp[e.p],to=Math.max(0,e.set??from+e.d)
   lp[e.p]=to
   if(from===to)continue
   if(!beat||beat.key!=='lp')fresh('lp')
   beat.steps.push({k:'lp',p:e.p,from,to})
   continue
  }
  if(e.t==='attack'){
   const from=motionAt(e.f),to=e.to?motionAt(e.to):null
   fresh('attack',{label:to?'Atak':'Atak bezpośredni',at:from}).steps.push({k:'attack',from,to,p:e.f[0]})
   beat=null;continue
  }
  if(e.t==='noattack'){fresh('stop',{label:'Atak zatrzymany'}).steps.push({k:'banner',text:'Atak zatrzymany'});beat=null;continue}
  if(e.t==='turn'){fresh('turn').steps.push({k:'turn',p:e.p});beat=null;continue}
  if(e.t==='phase'&&phases.has(e.ph)){fresh('phase').steps.push({k:'phase',ph:e.ph});beat=null}
  // Tasowanie talii nie ma własnego ruchu: znacznik na bieżącym takcie (dla dźwięku), bez zmiany animacji i czasu taktów.
  if(e.t==='shuffle'){const b=beat||beats.at(-1);if(b)b.shuffle=true}
 }
 for(const s of segment)if(numbered)s.num=true
 // Odłożone materiały bez przywołania w tym planie: zwykły takt wysłania na początku.
 if(pending.length)beats.unshift({row:null,key:'held',label:motionLabel('material',pending[0].from.loc,pending[0].to.loc),at:pending[0].to.loc===128?pending[0].to.host:pending[0].to,steps:pending})
 // Materiały na końcu planu bez przywołania (gracz wybiera jeszcze strefę): czekają na następny plan.
 const out=[]
 while(hold&&beats.length&&!beats.at(-1).main&&beats.at(-1).steps.length&&beats.at(-1).steps.every(s=>s.k==='move'&&s.r&8&&!motionField(s.to.loc)&&s.from.loc!==64))out.unshift(...beats.pop().steps)
 if(!motionSettle(all,sim,after))return null
 // Pole po zdarzeniach musi być polem ze stanu po: ta sama zajętość stref i te same znane karty.
 for(const [p,s] of after.sides.entries())for(const [loc,slots] of [[4,s.m],[8,s.s]])for(let i=0;i<Math.max(slots.length,field[p][loc].length);i++){
  const want=slots[i]||null,have=field[p][loc][i]??null
  if(!want!==(have==null))return null
  if(want&&want[0]&&have&&want[0]!==have)return null
 }
 // Rozpatrzenie pojedynczego ogniwa nie potrzebuje osobnego taktu.
 const kept=beats.filter(b=>b.steps.length&&!(b.key==='solve'&&!b.steps[0].num))
 for(const b of kept){for(const s of b.steps)delete s.r;delete b.key;delete b.main;delete b.chain}
 for(const s of out)delete s.r
 return {source:'events',beats:kept,counts:start.counts,hands:all,open:[...chain.values()].filter(x=>!x.off).map(({c,at,cl,p})=>({c,at,cl,p})),...(out.length?{held:out}:{}),...(before.lp?{lp:before.lp.slice()}:{})}
}

// Różnica dwóch stanów: karty, które zniknęły (out) i pojawiły się (in), pary tej samej karty w innej strefie
// oraz pule bez nazw (talia, ukryta ręka, ukryty Extra Deck), z których karta mogła przyjść albo do których odeszła.
function motionPairs(before,after,lookup){
 const moves=[],loose=[],turns=[]
 const start=motionStart(before),all=start.hands.map(h=>h.slice()),sim=start.hands.map(h=>h.slice())
 for(const [p,b] of before.sides.entries()){
  const a=after.sides[p]
  if(!a)continue
  const out=[],into=[]
  for(const [loc,key] of [[4,'m'],[8,'s']])for(let i=0;i<Math.max(b[key].length,a[key].length);i++){
   const x=b[key][i]||null,y=a[key][i]||null
   if(x&&y&&(x[0]===y[0]||!x[0]&&x[1]&10&&!(y[1]&10))){
    // Ta sama karta w tej samej strefie; zakryta karta bez nazwy, która leży tam odkryta, została odwrócona.
    if(x[1]!==y[1])turns.push({k:'pos',c:y[0],at:{p,loc,seq:i},prev:x[1],pos:y[1],...(x[1]&10&&!(y[1]&10)?{flip:true}:{})})
    continue
   }
   if(x)out.push({c:x[0],p,loc,seq:i,pos:x[1]})
   if(y)into.push({c:y[0],p,loc,seq:i,pos:y[1]})
  }
  const lists=[[2,'hand'],[16,'grave'],[32,'banished'],[64,'extra']]
  const pools=[],sinks=[]
  const count=(loc,n)=>{if(n>0)pools.push({p,loc,n});else if(n<0)sinks.push({p,loc,n:-n})}
  count(1,b.deck-a.deck)
  for(const [loc,key] of lists){
   const x=b[key],y=a[key]
   if(x.some(c=>!c)||y.some(c=>!c)){
    // Strefa ukryta: znamy tylko liczbę kart.
    if(x.some(c=>c)||y.some(c=>c)){
     // Lista mieszana (np. zakryte wygnane): nazwane karty porównujemy, reszta to liczba.
     const named=l=>l.filter(Boolean)
     motionList(named(x),named(y),p,loc,out,into,null)
     count(loc,x.filter(c=>!c).length-y.filter(c=>!c).length)
    }else count(loc,x.length-y.length)
    continue
   }
   motionList(x,y,p,loc,out,into,loc===2?sim[p]:null)
  }
  // Pary tej samej karty. Dwie kopie są nierozróżnialne, więc parujemy je, gdy źródła albo cele leżą w jednej strefie.
  const cls=x=>x.loc
  const ids=new Set([...out,...into].map(x=>x.c).filter(Boolean))
  for(const id of ids){
   const d=out.filter(x=>x.c===id),t=into.filter(x=>x.c===id)
   if(!d.length||!t.length)continue
   const oneFrom=d.every(x=>cls(x)===cls(d[0])),oneTo=t.every(x=>cls(x)===cls(t[0]))
   const sure=d.length===1&&t.length===1||oneFrom&&oneTo||d.length===t.length&&(oneFrom||oneTo)||d.length>t.length&&oneFrom||t.length>d.length&&oneTo
   if(!sure){for(const x of [...d,...t])x.amb=true;continue}
   for(let i=0;i<Math.min(d.length,t.length);i++){d[i].done=t[i].done=true;moves.push({c:id,from:d[i],to:t[i]})}
  }
  const extraType=c=>!!((lookup?.(c)?.type||0)&MOTION_EXTRA)
  // Ukryta ręka i ubywająca talia naraz (np. dobranie i zagranie karty): źródła karty z Main Decku nie da się wskazać.
  const murky=b.hand.some(c=>!c)&&b.deck>a.deck
  const fits=(c,loc)=>loc===64?!!c&&(!lookup||extraType(c)):murky?false:!c||!lookup||!extraType(c)
  const assign=(items,zones,make)=>{
   const want=new Map()
   for(const x of items){
    if(x.done||x.amb)continue
    const cand=zones.filter(z=>z.n>0&&fits(x.c,z.loc))
    if(cand.length!==1){if(cand.length>1)x.amb=true;continue}
    if(!want.has(cand[0]))want.set(cand[0],[])
    want.get(cand[0]).push(x)
   }
   for(const [zone,list] of want){
    if(list.length>zone.n){for(const x of list)x.amb=true;continue}
    for(const x of list){x.done=true;zone.n--;moves.push(make(x,zone))}
   }
  }
  assign(into,pools,(x,z)=>({c:x.c,from:{p,loc:z.loc,seq:0},to:x}))
  assign(out,sinks,(x,z)=>({c:x.c,from:x,to:{p,loc:z.loc,seq:0,anon:true}}))
  // Ruch bez nazwy między pulami: jedna pula straciła, jedna zyskała (np. dobranie karty przez AI).
  const src=pools.filter(z=>z.n>0),dst=sinks.filter(z=>z.n>0)
  if(src.length===1&&dst.length===1){
   const n=Math.min(src[0].n,dst[0].n)
   for(let i=0;i<n;i++)moves.push({c:0,from:{p,loc:src[0].loc,seq:0},to:{p,loc:dst[0].loc,seq:0,anon:true}})
   src[0].n-=n;dst[0].n-=n
  }
  // Materiały Xyz: karty bez celu, gdy w tej różnicy przyszedł z Extra Decku dokładnie jeden potwór Xyz.
  const xyz=moves.filter(m=>m.from.loc===64&&m.to.loc===4&&m.to.p===p&&(lookup?.(m.c)?.type||0)&0x800000)
  for(const x of out){
   if(x.done)continue
   if(!x.amb&&xyz.length===1&&x.c){x.done=true;moves.push({c:x.c,from:x,to:{p,loc:128,seq:xyz[0].to.seq,host:{p,loc:4,seq:xyz[0].to.seq}},mat:xyz[0]})}
   else loose.push({k:'vanish',c:x.c,at:x,pos:x.pos})
  }
  for(const x of into)if(!x.done)loose.push({k:'appear',c:x.c,at:x,pos:x.pos})
  for(const z of [...pools,...sinks])if(z.n>0)loose.push({k:'pulse',at:{p,loc:z.loc,seq:0}})
 }
 return {moves,loose,turns,start,all,sim}
}
// Listy tej samej strefy: wspólne karty zostają (po kolei), nadwyżka przed to odejścia, nadwyżka po to przyjścia.
function motionList(x,y,p,loc,out,into,sim){
 const left=y.map((c,i)=>[c,i]),gone=[]
 x.forEach((c,i)=>{
  const k=left.findIndex(v=>v[0]===c)
  if(k<0){out.push({c,p,loc,seq:i,...(sim?{e:sim[i].e}:{})});gone.push(i)}
  else left.splice(k,1)
 })
 for(const [c,i] of left)into.push({c,p,loc,seq:i,hand:sim?true:undefined})
 if(sim)for(const i of gone.reverse())sim.splice(i,1)
}
// Plan z różnicy stanów; notatki step-notes.js (notes) nadają ruchom kolejność, rodzaj i wiersz przebiegu combo.
function motionFromDiff(before,after,{notes,lookup,bottom=0}){
 const {moves,loose,turns,start,all,sim}=motionPairs(before,after,lookup)
 const anchor=(x,c)=>{
  const out={p:x.p,loc:x.loc,seq:x.seq}
  if(x.host)out.host=x.host
  if(x.e)out.e=x.e
  return out
 }
 const steps=moves.map(m=>{
  const from=anchor(m.from),to=anchor(m.to)
  const how=motionHow(m.from.loc,m.to.loc,m.to.pos||0,0,0)
  return {k:'move',c:m.c,from,to,how,pos:m.to.pos||0,tint:MOTION_TINT[how]||'go',src:m}
 })
 const beats=[],used=new Set()
 const label=s=>motionLabel(s.how,s.from.loc,s.to.loc,s.cost)
 const push=(row,list,extra)=>{
  const main=list.find(s=>s.k==='move'&&motionField(s.to.loc))||list[0]
  const b={row,steps:list,label:extra?.label??(main.k==='move'?label(main):''),at:extra?.at??(main.k==='move'?(main.to.loc===128?main.to.host:main.to):main.at)}
  for(const s of list)used.add(s)
  beats.push(b);return b
 }
 const free=fn=>steps.find(s=>!used.has(s)&&fn(s))
 const sameLoc=(a,b)=>a===b||motionField(a)&&motionField(b)
 const place=c=>{
  // Miejsce karty przed ruchem albo po nim, tylko gdy jest jedno.
  const spots=[]
  for(const state of [before,after])for(const [p,s] of state.sides.entries()){
   for(const [loc,slots] of [[4,s.m],[8,s.s]])slots.forEach((x,i)=>{if(x&&x[0]===c&&!spots.some(a=>a.p===p&&a.loc===loc&&a.seq===i))spots.push({p,loc,seq:i})})
  }
  return spots.length===1?spots[0]:null
 }
 const list=notes||[]
 const taken=new Set()
 list.forEach((n,j)=>{
  if(!n||taken.has(j))return
  if('npt'.includes(n.k)&&n.c){
   const s=free(x=>x.c===n.c&&motionField(x.to.loc)&&x.from.loc===n.l)||free(x=>x.c===n.c&&motionField(x.to.loc)&&!motionField(x.from.loc))
   if(!s)return
   const group=[]
   let how=n.k==='n'?'normal':n.k==='t'?'set':'special'
   if(n.k==='p'&&n.l===64){
    const kind=motionExtraKind(lookup?.(n.c)?.type)
    if(kind)how=kind
    // Materiały: późniejsze wybory w ramach procedury tego przywołania (e[4]===2) z ruchem oznaczonym jako materiał.
    list.forEach((m,i)=>{
     if(i<=j||m?.e?.[0]!==n.c||m.e?.[4]!==2)return
     // Silnik przenosi materiały dopiero po ostatnim wyborze, więc wcześniejsze wybory mają tylko karty (ids) bez ruchu.
     const mvs=m.mv?.length?m.mv.filter(mv=>mv[3]&2):(m.ids||[]).map(id=>[id,0,0,2])
     for(const mv of mvs){
      const mat=free(x=>!group.includes(x)&&x.c===mv[0]&&(mv[1]?sameLoc(x.from.loc,mv[1]):x.from.loc!==64&&!motionField(x.to.loc)))
      if(!mat)continue
      if(mat.to.loc===128)mat.to.host={p:s.to.p,loc:4,seq:s.to.seq}
      else{
       mat.via={p:s.to.p,loc:s.to.loc,seq:s.to.seq}
       if(mat.to.loc===16){mat.how='material';mat.tint='go'}
      }
      group.push(mat)
     }
     taken.add(i)
    })
    // Materiały Xyz bez własnego ruchu w notatkach (schowane pod kartą).
    for(const x of steps)if(!used.has(x)&&!group.includes(x)&&x.src.mat&&x.src.mat.to.seq===s.to.seq&&x.src.mat.c===n.c)group.push(x)
   }
   s.how=how;s.tint=how==='set'?'go':'summon'
   const mark=how==='link'?lookup?.(n.c)?.link_marker:0
   push(j,[...group,s,...(how==='set'?[]:[{k:'summon',c:n.c,at:{p:s.to.p,loc:s.to.loc,seq:s.to.seq},how,...(mark?{links:motionLinks(s.to.p,s.to.seq,mark,bottom)}:{})}])],{label:motionLabel(how,s.from.loc,s.to.loc),at:s.to})
   return
  }
  if('aj'.includes(n.k)&&n.c){
   const cl=n.w&&n.cl?n.cl:0
   const s=free(x=>x.c===n.c&&x.from.loc===n.l&&!motionField(x.from.loc))
   const text=motionJoin(n.k==='a'?'Aktywuj':'Dołącz do łańcucha',stepLabels().zone[n.l]?.[0])
   if(s&&n.l===2&&(lookup?.(n.c)?.type||0)&6){
    // Spell/Trap z ręki: karta idzie na pole albo (po rozpatrzeniu) dalej, razem z aktywacją.
    if(motionField(s.to.loc)){s.how='activate';s.tint='go'}
    push(j,[s,{k:'chain',c:n.c,at:s.to,cl,...(cl?{num:true}:{}),brief:true}],{label:text,at:s.to})
    return
   }
   const at=motionField(n.l)?place(n.c):{p:0,loc:n.l,seq:0,...(n.l===2?{e:(s?start.hands[0].find(h=>h.e===s.from.e):start.hands[0].find(h=>h.c===n.c))?.e}:{})}
   if(!at)return
   // Karta, która przy aktywacji sama opuszcza rękę, cmentarz albo wygnane, rusza się w tym samym takcie.
   const beat=push(j,[{k:'chain',c:n.c,at,cl,...(cl?{num:true}:{}),brief:true},...(s?[s]:[])],{label:text,at})
   if(s&&motionField(s.to.loc)&&!(s.pos&10)){s.tint='summon';beat.steps.push({k:'summon',c:s.c,at:{p:s.to.p,loc:s.to.loc,seq:s.to.seq},how:'special'})}
   return
  }
  // Przywołanie efektem karty (np. Fusion ze spella): wybór potwora z Extra Decku (509), potem wybory materiałów tego samego efektu
  // (511 Fusion, 512 Synchro, 513 Xyz). Ruch materiałów silnik zgłasza po ostatnim wyborze, więc wcześniejsze mają tylko ids.
  if(n.k==='s'&&n.h===509&&n.ids?.length===1&&n.e){
   const kind=motionExtraKind(lookup?.(n.ids[0])?.type),same=JSON.stringify(n.e)
   const s=kind&&free(x=>x.c===n.ids[0]&&x.from.loc===64&&motionField(x.to.loc))
   const picks=[]
   for(let i=j+1;i<list.length&&list[i]?.k==='s'&&JSON.stringify(list[i].e)===same&&[511,512,513].includes(list[i].h);i++)picks.push(i)
   if(s&&picks.length){
    const group=[],at={p:s.to.p,loc:s.to.loc,seq:s.to.seq}
    for(const i of picks){
     const m=list[i],ids=m.mv?.length?m.mv.map(mv=>mv[0]):m.ids||[]
     for(const id of ids){
      const mat=free(x=>!group.includes(x)&&x.c===id&&x.from.loc!==64&&!motionField(x.to.loc))
      if(!mat)continue
      if(mat.to.loc===128)mat.to.host=at
      else{mat.via=at;if(mat.to.loc===16){mat.how='material';mat.tint='go'}}
      group.push(mat)
     }
     taken.add(i)
    }
    s.how=kind;s.tint='summon'
    push(j,[...group,s,{k:'summon',c:s.c,at,how:kind}],{label:motionLabel(kind,64,s.to.loc),at:s.to})
    return
   }
  }
  if('sr'.includes(n.k)&&n.ids?.length){
   const group=[]
   for(const mv of n.mv||[]){
    const s=free(x=>!group.includes(x)&&x.c===mv[0]&&sameLoc(x.from.loc,mv[1])&&sameLoc(x.to.loc&128?128:x.to.loc,mv[2]&128?128:mv[2]))
     ||free(x=>!group.includes(x)&&x.c===mv[0]&&(sameLoc(x.from.loc,mv[1])||sameLoc(x.to.loc,mv[2])))
    if(!s)continue
    if(!motionField(s.to.loc)){
     s.how=motionHow(s.from.loc,s.to.loc,s.pos,n.k==='r'?500:typeof n.h==='number'?n.h:0,mv[3])
     if(s.how==='material')s.how='send'
     s.tint=MOTION_TINT[s.how]||'go'
     if(mv[3]&1)s.cost=true
    }
    group.push(s)
   }
   if(group.length){push(j,group);return}
   if(n.mv?.length)return
   // Wybór bez ruchu kart: wskazanie celu, gdy karty da się jednoznacznie znaleźć na polu.
   const to=n.ids.map(place)
   if(to.every(Boolean)){
    const from=n.e?place(n.e[0]):null
    push(j,[{k:'target',from,to}],{label:stepLabels().hint[typeof n.h==='number'&&stepLabels().hint[n.h]?n.h:551][0],at:to[0]})
   }
  }
 })
 // Ruchy bez wiersza: grupy według rodzaju, w kolejności typowej dla tury.
 const order=['draw','search','recover','bounce','normal','field','set','activate','place','material','tribute','discard','send','destroy','banish','detach','special','attach','link','synchro','xyz','fusion','return','go']
 const rest=steps.filter(s=>!used.has(s))
 for(const s of rest){
  if(!motionField(s.to.loc)||motionField(s.from.loc))continue
  // Bez notatek rodzaj przywołania z Extra Decku wynika z typu karty.
  const kind=s.from.loc===64?motionExtraKind(lookup?.(s.c)?.type):null
  if(kind){s.how=kind;s.tint='summon'}
  else if(s.how==='special'&&s.from.loc===2){s.how='field';s.tint='summon'}
  else if(s.how==='special')s.tint='summon'
 }
 for(const s of rest)if(s.to.loc===128&&s.src.mat&&!s.to.host)s.to.host={p:s.src.mat.to.p,loc:4,seq:s.src.mat.to.seq}
 for(const s of rest.filter(s=>motionExtraKind(lookup?.(s.c)?.type)&&s.from.loc===64&&motionField(s.to.loc))){
  const mats=rest.filter(x=>!used.has(x)&&x.src.mat===s.src)
  const mark=s.how==='link'?lookup?.(s.c)?.link_marker:0
  push(null,[...mats,s,{k:'summon',c:s.c,at:{p:s.to.p,loc:s.to.loc,seq:s.to.seq},how:s.how,...(mark?{links:motionLinks(s.to.p,s.to.seq,mark,bottom)}:{})}],{label:motionLabel(s.how,64,4),at:s.to})
 }
 const tail=[]
 for(const how of [...order,...new Set(rest.map(s=>s.how))]){
  const group=rest.filter(s=>!used.has(s)&&s.how===how)
  if(!group.length)continue
  const by=new Map()
  for(const s of group){const k=s.from.p+':'+s.from.loc+':'+s.to.p+':'+s.to.loc;if(!by.has(k))by.set(k,[]);by.get(k).push(s)}
  for(const g of by.values()){
   const b=push(null,g,how==='field'?{label:stepLabels().zone[4][1]}:undefined)
   if(motionField(g[0].to.loc)&&g[0].how!=='set'&&g[0].how!=='place'&&g[0].how!=='activate'&&g[0].c)for(const s of g.slice())b.steps.push({k:'summon',c:s.c,at:{p:s.to.p,loc:s.to.loc,seq:s.to.seq},how:'special'})
   tail.push(b)
  }
 }
 // Niejednoznaczne przypisanie: zwykłe pojawienie albo zniknięcie zamiast zgadywania drogi.
 if(loose.length)beats.push({row:null,label:'',at:null,steps:loose.map(x=>x.k==='pulse'?x:{k:x.k,c:x.c,at:{p:x.at.p,loc:x.at.loc,seq:x.at.seq,...(x.at.e?{e:x.at.e}:{})},pos:x.pos||0})})
 if(turns.length)beats.push({row:null,label:stepLabels().hint[528][0],at:turns[0].at,steps:turns})
 // Ręka: kolejność taktów ustala, kiedy karta przychodzi; miejsca końcowe bierzemy ze stanu po.
 const hands=all
 for(const b of beats)for(const s of b.steps){
  if(s.k==='move'){
   if(s.to.loc===2&&after.sides[s.to.p]&&!s.src.to.anon&&s.src.to.hand){const ent=start.entity(s.c);ent.a=s.src.to.seq;hands[s.to.p].push(ent);s.to.e=ent.e}
   delete s.src
  }else if(s.k==='appear'&&s.at.loc===2&&after.sides[s.at.p]&&after.sides[s.at.p].hand[s.at.seq]===s.c&&s.c){const ent=start.entity(s.c);ent.a=s.at.seq;hands[s.at.p].push(ent);s.at.e=ent.e}
 }
 for(const [p,h] of hands.entries()){
  // Karty, które zostały w ręce: te same po kolei.
  const left=after.sides[p].hand.map((c,i)=>[c,i]).filter(([,i])=>!h.some(e=>e.a===i))
  for(const ent of sim[p]){const k=left.findIndex(x=>x[0]===ent.c);if(k>=0)ent.a=left.splice(k,1)[0][1]}
 }
 return {source:notes?.some(Boolean)?'notes':'diff',beats,counts:start.counts,hands,open:[],...(before.lp?{lp:before.lp.slice()}:{})}
}
// before, after: stany z motionSolo/motionDuel. events: zdarzenia z motionRecorder (opcjonalne), notes: notatki decyzji etapu,
// lookup(id): dane karty (type, link_marker), open: ogniwa łańcucha otwarte po poprzednim planie,
// bottom: strona u dołu stołu dla strzałek Link (domyślnie gracz pojedynku, w stanie jednej strony ta strona).
export function motionPlan(before,after,options={}){
 if(!before||!after||before.sides.length!==after.sides.length)return null
 options={...options,bottom:options.bottom??(before.sides.length>1?1:0)}
 let plan=null
 if(options.events?.length){
  try{plan=motionFromEvents(before,after,options.events,options)}catch{plan=null}
 }
 if(!plan)plan=motionFromDiff(before,after,options)
 if(options.attacks?.length&&plan.source!=='events')plan.beats.unshift(...motionAttacks(before,options.attacks))
 if(before.lp&&after.lp&&plan.source!=='events'){
  const steps=before.lp.map((from,p)=>({k:'lp',p,from,to:after.lp[p]})).filter(s=>s.from!==s.to)
  if(steps.length)plan.beats.push({row:null,label:'',at:null,steps})
 }
 plan.beats=plan.beats.filter(b=>b.steps.length)
 return plan
}
// Czas taktów w ms przy danym mnożniku prędkości i limicie łącznego czasu: najpierw skraca takty, potem łączy sąsiednie.
export function motionTiming(beats,factor=1,cap=7000){
 // Przywołanie z materiałami: materiały zbiegają się, potwór wchodzi z rozbłyskiem, materiały trafiają na stos; razem 700 ms przy prędkości normalnej.
 const base=b=>b.steps.some(s=>s.k==='summon'&&['link','synchro','xyz','fusion','ritual'].includes(s.how))?700:b.steps.some(s=>s.k==='attack')?800
  :b.steps.every(s=>s.k==='turn'||s.k==='phase'||s.k==='banner')?700:b.steps.every(s=>s.k==='lp')?650:b.steps.every(s=>s.k==='solve'||s.k==='pulse')?380:b.steps.some(s=>s.k==='move'||s.k==='summon')?640:520
 let groups=beats.map(b=>[b])
 const floor=170,limit=cap*factor
 while(groups.length>1&&groups.length*floor>limit){
  // Za dużo taktów na limit: łącz sąsiednie pary.
  const next=[]
  for(let i=0;i<groups.length;i+=2)next.push(groups[i].concat(groups[i+1]||[]))
  groups=next
 }
 const raw=groups.map(g=>Math.max(...g.map(base))*factor),total=raw.reduce((a,b)=>a+b,0)
 const scale=total>limit?limit/total:1
 return groups.map((g,i)=>({beats:g,ms:Math.max(floor*Math.min(1,factor),Math.round(raw[i]*scale))}))
}
