import {parsePsct} from './psct.js'

// Warunki zależne od stanu pola (etap „efekty warunkowe”): strzałki Link (ile potworów wskazuje karta, ile jest z nią
// wzajemnie zlinkowanych) i „if/while you control …” przy efektach liczonych jako interakcja.
// Strzałki: numer strefy potworów (0–4 główne, 5–6 dodatkowe) → numery własnych stref, na które wskazuje karta.
export function effectLinkTargets(seq,marker){
 const out=[],add=(bit,to)=>{if(marker&bit&&to!=null)out.push(to)}
 if(seq<5){
  add(8,seq>0?seq-1:null);add(32,seq<4?seq+1:null)
  add(64,seq===2?5:seq===4?6:null);add(128,seq===1?5:seq===3?6:null);add(256,seq===0?5:seq===2?6:null)
 }else{const mid=seq===5?1:3;add(1,mid-1);add(2,mid);add(4,mid+1)}
 return out
}
const EFFECT_POINTS=/number of monsters (?:it|this card) points to/i
// Link, którego efekty zależą od liczby wskazywanych potworów (Mediclius): warunek „wskazuje N” może być celem.
export function effectPointsCard(c){return !!c&&!!(c.type&0x4000000)&&EFFECT_POINTS.test(c.text||'')}
const EFFECT_LAYOUT=/number of monsters (?:it|this card) points to|\bco-linked\b|while this card points to/i
// Karta, przy której liczy się układ stref: Link z warunkiem „wskazuje N potworów” albo „co-linked”.
export function effectLayoutCard(c){return !!c&&!!(c.type&0x4000000)&&EFFECT_LAYOUT.test(c.text||'')}
// Układ stref potworów do zapisu w polu (board.zones: kod albo 0 na każdą z 7 stref), tylko gdy na polu stoi odkryta
// karta z takim warunkiem; inne pola zostają bez zmian (te same odciski linii).
export function effectLayout(slots,lookup){
 if(!slots.some(c=>c&&!(c.position&10)&&effectLayoutCard(lookup(c.code))))return null
 return slots.map(c=>c?c.code:0)
}
const effectMarks=(zones,lookup)=>zones.map(id=>{const c=id?lookup(id):null;return c&&c.type&0x4000000?c.link_marker||0:0})
// Wybór strefy (SELECT_PLACE): czy przy tym układzie stref (7 kodów albo 0) i karcie `code` liczy się strefa, czyli
// stawiamy kartę z warunkiem strzałek albo taka karta już stoi na polu.
export function effectPlaceMatters(zones,code,lookup){
 return effectLayoutCard(lookup(code))||zones.some(id=>id&&effectLayoutCard(lookup(id)))
}
// Układ po postawieniu karty code w strefie seq: dla każdej karty z warunkiem strzałek ile potworów wskazuje (to), ilu jest
// z nią wzajemnie zlinkowanych (co; tylko u kart z efektem „co-linked”) i ile wskazywanych stref zostaje wolnych (free).
function effectPlaceState(zones,code,seq,lookup){
 const z=zones.slice(0,7);z[seq]=code
 const marks=effectMarks(z,lookup),out=[]
 z.forEach((id,s)=>{
  if(!id||!effectLayoutCard(lookup(id)))return
  const to=effectLinkTargets(s,marks[s])
  const co=/co-linked/i.test(lookup(id).text||'')?to.filter(t=>marks[t]&&effectLinkTargets(t,marks[t]).includes(s)).length:0
  out.push({id,to:to.filter(t=>z[t]).length,co,free:to.filter(t=>!z[t]).length})
 })
 return out
}
// Podpis układu: ten sam podpis = strefy równoważne.
export function effectPlaceSign(zones,code,seq,lookup){
 return effectPlaceState(zones,code,seq,lookup).map(x=>[x.id,x.to,x.co,x.free].join(':')).sort().join('|')
}
// Ocena strefy dla kolejności opcji solvera: wskazywane i wzajemnie zlinkowane potwory, trochę za wolne wskazywane strefy.
export function effectPlaceValue(zones,code,seq,lookup){
 return effectPlaceState(zones,code,seq,lookup).reduce((n,x)=>n+x.to+x.co+0.25*x.free,0)
}
const effectMonsters=n=>n===1?'1 potwora':n>=2&&n<=4?n+' potwory':n+' potworów'
// Czytelny opis strefy do wyboru (lista części): która to strefa, które Linki ją wskazują i ile potworów wskaże każda karta z warunkiem strzałek.
export function effectPlaceAbout(zones,code,seq,lookup,name){
 const z=zones.slice(0,7);z[seq]=code
 const marks=effectMarks(z,lookup)
 const by=z.map((id,s)=>id&&s!==seq&&marks[s]&&effectLinkTargets(s,marks[s]).includes(seq)?name(id):null).filter(Boolean)
 const parts=['Strefa '+(seq>4?'Extra Monster Zone '+(seq===5?'lewa':'prawa'):'potworów '+(seq+1)),by.length?'wskazywana przez '+by.join(', '):'niewskazywana przez Link']
 z.forEach((id,s)=>{
  if(!id||!effectLayoutCard(lookup(id)))return
  const to=effectLinkTargets(s,marks[s]),co=to.filter(t=>marks[t]&&effectLinkTargets(t,marks[t]).includes(s)).length
  parts.push(name(id)+' wskaże '+effectMonsters(to.filter(t=>z[t]).length)+(/\bco-linked\b/i.test(lookup(id).text||'')?', wzajemnie zlinkowane: '+co:''))
 })
 return parts
}
// Strzałki potworów pola: numer potwora w frame.monsters → {seq,to (ile potworów wskazuje),max (ile stref wskazuje),co (ilu
// wzajemnie zlinkowanych)}. Strefy z board.zones albo z układu etapu odtwarzacza (frame.m); null, gdy ich nie znamy.
export function effectLinks(frame,lookup){
 const zones=frame.zones??(Array.isArray(frame.m)?frame.m.map(x=>x?x[0]:0):null)
 if(!zones)return null
 const codes=zones.filter(Boolean),mons=frame.monsters||[]
 if(codes.length!==mons.length||codes.some((x,i)=>x!==mons[i]))return null
 const marks=zones.map(id=>{
  if(!id)return 0
  const c=lookup(id)
  return !c?null:c.type&0x4000000?c.link_marker??null:0
 })
 if(marks.some(m=>m==null))return null
 const out=new Map()
 let n=0
 zones.forEach((id,seq)=>{
  if(!id)return
  const to=marks[seq]?effectLinkTargets(seq,marks[seq]):[]
  out.set(n++,{seq,id,max:to.length,to:to.filter(s=>zones[s]).length,co:to.filter(s=>marks[s]&&effectLinkTargets(s,marks[s]).includes(seq)).length})
 })
 return out
}
const EFFECT_KINDS={Link:0x4000000,Fusion:0x40,Synchro:0x2000,Xyz:0x800000,Ritual:0x80,Pendulum:0x1000000,Tuner:0x1000,Effect:0x20,Normal:0x10}
const EFFECT_ATTRS=['EARTH','WATER','FIRE','WIND','LIGHT','DARK','DIVINE']
const EFFECT_RACES=['Warrior','Spellcaster','Fairy','Fiend','Zombie','Machine','Aqua','Pyro','Rock','Winged Beast','Plant','Insect','Thunder','Dragon','Beast','Beast-Warrior','Dinosaur','Fish','Sea Serpent','Reptile','Psychic','Divine-Beast','Creator God','Wyrm','Cyberse','Illusion']
// Warunek „if/while/and you control a|another|N <opis> monster” albo „N or more different Monster Types on your field” w zdaniu
// efektu, sprawdzony na odkrytych potworach pola (mine: [{c,at}]). null: brak warunku albo opis, którego nie umiemy sprawdzić.
export function effectControl(s,mine,self){
 const types=s.match(/(\d+) or more different Monster Types on your field/i)
 if(types){
  if(mine.some(x=>x.c.race==null))return null
  const have=new Set(mine.map(x=>Number(x.c.race))).size,need=Number(types[1])
  return {kind:'skład pola',ok:have>=need,have,need,label:'różne Typy potworów '+have+'/'+need}
 }
 const m=s.match(/\b(?:if|while|and) you control (an?|another|\d+) ((?:(?:"[^"]+"|[\w-]+) )*?)(monsters?)(?:\(s\))?((?: that mentions "[^"]+" as material)?)/i)
 if(!m)return null
 const tests=[]
 for(const t of m[2].match(/"[^"]+"|Link-\d+ or higher|Winged Beast|Sea Serpent|Creator God|[\w-]+/g)||[]){
  if(t[0]==='"'){const q=t.slice(1,-1);tests.push(c=>(c.name||'').includes(q))}
  else if(/^Link-\d+ or higher$/.test(t)){const n=Number(t.match(/\d+/)[0]);tests.push(c=>!!(c.type&0x4000000)&&c.level>=n)}
  else if(EFFECT_KINDS[t])tests.push(c=>!!(c.type&EFFECT_KINDS[t]))
  else if(EFFECT_ATTRS.includes(t)){const b=1<<EFFECT_ATTRS.indexOf(t);tests.push(c=>!!(c.attribute&b))}
  else if(EFFECT_RACES.includes(t)){
   if(mine.some(x=>x.c.race==null))return null
   const b=2**EFFECT_RACES.indexOf(t)
   tests.push(c=>!!(Number(c.race)&b))
  }else return null
 }
 const mention=m[4].match(/"([^"]+)"/)?.[1]
 if(mention)tests.push(c=>(c.text||'').includes('"'+mention+'"'))
 const need=/^\d+$/.test(m[1])?Number(m[1]):1
 const have=mine.filter(x=>!(m[1]==='another'&&x.at===self)&&tests.every(f=>f(x.c))).length
 return {kind:'kontrola',ok:have>=need,have,need,label:'kontrolujesz '+(m[1]==='another'?'innego ':'')+(m[2]+m[3]+m[4]).trim()+' '+Math.min(have,need)+'/'+need}
}

// Efekt z celem „target 1 "<nazwa>" you control”: działa tylko, gdy kontrolujesz odkrytą kartę o tej nazwie (cytat z „monster(s)”
// to archetyp: nazwa zawiera cytat). Liczba aktywacji: „up to twice / N times per turn” = N; „once per Chain” z kosztem
// „<cel> loses exactly X ATK” = suma ⌊ATK celu / X⌋ po kontrolowanych celach (ATK z bazy: zapis pola nie ma bieżącego ATK).
// null: zdanie bez takiego celu (efekty innych kart liczone jak dotąd).
const EFFECT_TARGET=/\btarget (\d+|an?) "([^"]+)"( monsters?)?(?: you control| on your field)/i
export function effectTarget(s,mine){
 const m=s.match(EFFECT_TARGET)
 if(!m)return null
 const q=m[2],kin=!!m[3],need=/^\d+$/.test(m[1])?Number(m[1]):1
 const hits=mine.filter(x=>kin?(x.c.name||'').includes(q):x.c.name===q)
 const per=s.match(/up to (twice|three times|(\d+) times) per turn/i)
 const cost=s.match(/loses exactly (\d+) ATK/i)
 let uses=1,why='raz'
 if(per){uses=per[2]?Number(per[2]):per[1].toLowerCase()==='twice'?2:3;why='do '+uses+' razy na turę'}
 else if(cost&&/once per Chain/i.test(s)&&!/once per turn/i.test(s)){
  const step=Number(cost[1])
  uses=step>0?hits.reduce((n,x)=>n+Math.floor(Math.max(0,x.c.attack||0)/step),0):1
  why='raz na łańcuch, cel traci po '+step+' ATK'
 }
 const ok=hits.length>=need&&uses>0
 return {kind:'kontrola celu',ok,have:hits.length,need,uses:ok?uses:0,why,name:q}
}
export function effectTimes(n,kind){
 const nouns={negacja:['negacja','negacje','negacji'],usuwanie:['usunięcie','usunięcia','usunięć']}[kind]||['aktywacja','aktywacje','aktywacji']
 return n+' '+(n===1?nouns[0]:n%10>=2&&n%10<=4&&(n%100<10||n%100>=20)?nouns[1]:nouns[2])
}

// Pamięć rozebranych tekstów kart: wynik zależy tylko od tekstu i typu, a ta sama karta wraca w tysiącach pól jednej tury AI.
// Zamrożony, bo jest wspólny dla wszystkich wywołań. Limit chroni przed tekstami spoza bazy; talie jednej gry mają ich najwyżej kilkaset.
const effectTexts=new Map(),EFFECT_TEXTS=4000
export function effectTextLimit(){return EFFECT_TEXTS}
const effectFreeze=x=>{for(const v of Object.values(x))if(v&&typeof v==='object')effectFreeze(v);return Object.freeze(x)}
export function effectParsed(text,type){
 let types=effectTexts.get(text)
 if(!types){
  if(effectTexts.size>=EFFECT_TEXTS)effectTexts.clear()
  effectTexts.set(text,types=new Map())
 }
 let parsed=types.get(type)
 if(!parsed)types.set(type,parsed=effectFreeze(parsePsct(text,type)))
 return parsed
}
// Snapshot confirms zones, not legality, costs or the opponent's next action.
export function boardEffects(frame,lookup){
 const interactions=[],towers=[],protection=[],notes=[],conditions=[],used=new Set()
 const down=[...(frame.facedown||[])],sources=[]
 for(const [key,zone] of [['monsters','pole'],['spells','pole'],['hand','ręka'],['grave','GY'],['banished','wygnanie']]){
  ;(frame[key]||[]).forEach((id,at)=>{
   const i=zone==='pole'?down.indexOf(id):-1
   if(i>=0)down.splice(i,1)
   const c=lookup(id)
   if(!c){notes.push({id,zone,kind:'brak danych',condition:'Pominięto kartę.'});return}
   sources.push({id,c,zone:i<0?zone:'set',key,at})
  })
 }
 const field=sources.filter(x=>x.zone==='pole'),gy=sources.filter(x=>x.zone==='GY')
 const world=field.some(({c})=>c.name==='Toon World'||/name becomes "Toon World" while in the Field Zone/i.test(c.text))
 const toon=({c,zone})=>!!(c.type&0x400000)||zone==='pole'&&world&&/treated as a Toon monster while "Toon World"/i.test(c.text)
 const scan=[...field,...gy].some(toon)&&[...field,...gy].some(({c})=>(c.type&2)&&/\bToon\b/.test(c.name))
 const cat=72921536,chimera=1769875,shuraig=99726621
 const revive=gy.some(x=>x.id===chimera)&&gy.some(x=>x.id===cat)
 // „● N+:” pod „based on the number of monsters it points to”: efekt działa dopiero przy N wskazywanych potworach,
 // Liczba wskazywanych potworów ze stref (effectLinks); bez stref najwyżej tyle, ile jest innych odkrytych potworów na polu.
 const others=field.filter(x=>x.key==='monsters').length-1
 const links=effectLinks(frame,lookup)
 const mine=field.filter(x=>x.key==='monsters').map(({c,at})=>({c,at}))
 const POINTS=/number of monsters (?:it|this card) points to/i
 const pointed=(text,s)=>POINTS.test(text)?Number(s.match(/^\s*●\s*(\d+)\+?\s*:/)?.[1]||0):0
 const route='Chimera w GY: wygnaj ją i przywołaj Animimicat (Beast) z GY.'
 for(const {id,c,zone,key,at} of sources){
  const text=c.text||'',trap=!!(c.type&4),quickSpell=!!(c.type&2&&c.type&0x10000)
  const row=(kind,condition)=>({id,zone,kind,condition})
  const note=condition=>notes.push(row('poza licznikiem',condition))
  const link=zone==='pole'&&key==='monsters'&&links?links.get(at):null
  const points=link?link.to:others
  const cond=x=>{if(!conditions.some(y=>y.id===id&&y.at===at&&y.zone===zone&&y.label===x.label))conditions.push({id,zone,at,...x})}
  if(zone==='pole'&&key==='monsters'&&POINTS.test(text)){
   const need=Math.max(0,...[...text.matchAll(/●\s*(\d+)\+?\s*:/g)].map(x=>Number(x[1])))
   if(need)cond({kind:'wskazuje',ok:points>=need,have:Math.min(points,need),need,exact:!!link,
    label:'wskazuje '+(link?'':'≤')+Math.min(points,need)+'/'+need+' potworów'+(link?'':' (strefy nieznane)')})
  }
  function add(kind,condition,limit=true){
   const token=(c.alias||id)+':'+kind
   if(limit&&used.has(token))return
   if(limit)used.add(token)
   interactions.push({...row(kind,condition),worth:kind==='negacja'?3:kind==='lock'?2:2.5})
  }
  // Kolejne aktywacje tego samego efektu (licznik z effectTarget): osobne interakcje za połowę wagi pierwszej.
  function again(kind,condition,n){
   for(let i=1;i<n;i++)interactions.push({...row(kind,condition),worth:(kind==='negacja'?3:kind==='lock'?2:2.5)/2,repeat:i+1})
  }
  if(zone==='pole'&&key==='monsters'){
   const full=/(?:^|[.\n]\s*)(?:This card is )?unaffected by (?:all |any )?(?:other )?cards?'? effects?\.(?:\s|$)/i
   if(full.test(text))towers.push(row('pełna niewrażliwość',text.match(full)[0].trim().replace(/^\.\s*/,'')))
   else for(const s of text.split(/(?<=\.)\s+|\n/)){
    if(pointed(text,s)>points)continue
    if(/unaffected by/i.test(s))protection.push(row('odporność częściowa lub warunkowa',s))
    else if(/cannot be (?:targeted|destroyed)|(?:cannot|neither player can) target this card/i.test(s))protection.push(row('ochrona',s))
   }
  }
  if(zone==='set'&&!(trap||quickSpell))continue
  if(zone==='pole'&&(quickSpell||trap&&!(c.type&0x20000)))continue
  if(id===cat){
   if(zone==='pole'||zone==='GY'&&revive){
    const path=zone==='GY'?route+' ':''
    if(world)add('usuwanie',path+'Main Phase: przy Toon World poświęć potwora rywala. Potrzebny legalny potwór z ręki lub talii wymieniający Toon World.')
    else note(path+'Bez Toon World nie poświęci potwora rywala.')
   }
   continue
  }
  if(id===chimera&&zone==='GY'){note((revive?route+' ':'')+'Samo przywołanie nie zakłóca gry.');continue}
  if(zone==='pole'&&id===shuraig){
   const enabler=field.some(x=>x.id===52331012)||sources.some(x=>x.id===40975243&&x.zone==='set')
   if(revive||enabler)add('wygnanie',(revive?route:'Rugal lub Revolt: potrzebne legalne przywołanie Beast, Beast-Warrior lub Winged Beast.')+' Po przywołaniu innego takiego potwora wygnaj kartę z pola.')
   else note('Brak rozpoznanego przywołania Beast, Beast-Warrior lub Winged Beast w turze rywala.')
   continue
  }
  if(zone==='pole'&&id===8915275){add('usuwanie z GY','Raz na turę: wybierz kartę w GY rywala i odłóż na spód talii.',false);continue}
  if(zone==='pole'&&id===65711558){add('usuwanie','Wyślij kartę z ręki lub pola do GY. Zwróć odkrytą kartę rywala do ręki.');continue}
  if(zone==='set'&&id===53094821){
   if(world&&field.some(toon))add('negacja','Toon World i potwór Toon na polu. W odpowiedzi na aktywację S/T lub efektu potwora: zaneguj i zniszcz.')
   else note('Potrzeba Toon World i potwora Toon na polu.')
   continue
  }
  if((zone==='set'||zone==='pole')&&id===34298391){
   if(scan)add('negacja','Potwór Toon i czar Toon na polu lub w GY. Zadeklaruj nazwę spoza aktywacji w tym łańcuchu. Tylko aktywowane efekty, dopóki Mind Scan jest odkryty, do końca tury.')
   else note('Potrzeba potwora Toon i czaru Toon na polu lub w GY.')
   continue
  }
  const {blocks,segments}=effectParsed(text,c.type)
  const hard=blocks.some(b=>b.cats.includes('hopt'))
  for(const block of blocks){
   const parts=segments.filter(s=>s.effect===block.id),s=parts.map(p=>p.text).join('').trim()
   const effect=parts.filter(p=>p.part==='effect').map(p=>p.text).join('')||s.split(/[:;]/).at(-1)
   const hand=/discard this card|(?:send|banish|reveal) this card from your hand/i.test(s)
   const grave=/this card (?:from|in) your GY/i.test(s),away=/while (?:this card is )?banished|this banished card/i.test(s)
   const handTrap=zone==='ręka'&&trap&&/activate this card from your hand/i.test(text)&&(!/If you control no cards/i.test(text)||!sources.some(x=>x.zone==='pole'||x.zone==='set'))
   if(zone==='ręka'?!(hand||handTrap):zone==='GY'?!grave:zone==='wygnanie'?!away:hand||grave||away)continue
   if(/during your (?:own )?(?:turn|main|end|standby|draw)|if this card is (?:sent|banished|special summoned)/i.test(s))continue
   const fast=trap||quickSpell||block.cats.includes('quick')||/opponent's (?:turn|main phase)|when (?:your opponent|an? .*activates)|if your opponent|when a monster declares/i.test(s)
   const lock=/cards cannot be added from|(?:your opponent cannot|neither player can) (?:activate|special summon|add|banish|draw|summon|attack)/i.test(effect)
   if(!fast&&!(lock&&zone==='pole'&&!/[:;]/.test(s)))continue
   if(/special summon.*(?:negate (?:its|their) effects|return it to the hand)/i.test(effect))continue
   if(/discard 1 card/i.test(s)&&!frame.hand?.length)continue
   if(zone==='pole'&&pointed(text,s)>points){note('Efekt wymaga '+pointed(text,s)+' wskazywanych potworów; '+(link?'karta wskazuje: '+points:'innych odkrytych potworów na polu: '+others)+'.');continue}
   const kind=/\bnegate\b/i.test(effect)?'negacja':lock?'lock':
    /opponent|on the field|either GY/i.test(s)&&/\b(?:destroy|banish|shuffle|return|take control|place .*bottom|send .*to the GY)\b/i.test(effect)?'usuwanie':null
   if(kind){
    // „up to the number of monsters co-linked to this card”: bez wzajemnego linku efekt nic nie zrobi.
    if(link&&/co-linked to this card/i.test(s)){
     cond({kind:'co-link',ok:link.co>0,have:link.co,need:1,exact:true,label:'wzajemnie zlinkowane: '+link.co})
     if(!link.co){note('Efekt działa na tyle kart, ile potworów jest wzajemnie zlinkowanych z tą kartą; teraz 0.');continue}
    }
    // Tylko karty na polu: ręka (np. Tri-Brigade Mercourier) zostaje liczona jak dotąd, na niej stoją linie End Phase.
    const need=zone==='pole'?effectControl(s,mine,key==='monsters'?at:-1):null
    if(need){
     cond({...need,exact:true})
     if(!need.ok){note('Warunek niespełniony: '+need.label+'.');continue}
    }
    // „target 1 "X" you control”: bez odkrytej X efekt nic nie zrobi; z nią tyle aktywacji, ile pozwala tekst i pole.
    const aim=zone==='pole'||zone==='set'?effectTarget(s,mine):null
    if(aim){
     cond({kind:aim.kind,ok:aim.ok,have:aim.have,need:aim.need,uses:aim.uses,exact:true,
      label:aim.name+(aim.have?' na polu':' — brak na polu')+' · '+(aim.ok?'do ':'')+effectTimes(aim.uses,kind)+(aim.ok?' ('+aim.why+')':'')})
     if(!aim.ok){note('Warunek niespełniony: efekt wymaga odkrytej karty „'+aim.name+'” na Twoim polu; teraz 0 aktywacji.');continue}
    }
    const said=handTrap||/any of these effects/i.test(s)?text:s,before=interactions.length
    add(kind,said,hard||kind==='lock')
    if(aim&&aim.uses>1&&interactions.length>before)again(kind,said,aim.uses)
    break
   }
  }
 }
 return {interactions,towers,protection,notes,conditions}
}

// Wyłącznie prezentacja: bez metadanych zachowujemy historyczne oszacowanie.
export function boardEffectsShown(line,lookup){
 const frame=line.frames.at(-1),fx=boardEffects(frame,lookup),stats=line.endStats
 if(!stats)return fx
 const id=90579153,slots=frame.m||[],values=stats.m||[]
 const matches=slots.map((slot,i)=>slot?.[0]===id&&!(slot[1]&10)?values[i]?.atk:null).filter(Boolean)
 const ok=matches.some(a=>Number.isFinite(a[0])&&Number.isFinite(a[1])&&a[0]!==a[1])
 if(!ok&&fx.interactions.some(x=>x.id===id&&x.zone==='pole')){
  fx.interactions=fx.interactions.filter(x=>x.id!==id||x.zone!=='pole')
  fx.notes.push({id,zone:'pole',kind:'poza licznikiem',condition:'Dystopia wymaga bieżącego ATK różnego od oryginalnego; brak potwierdzenia w statystykach końcowych.'})
 }
 return fx
}
