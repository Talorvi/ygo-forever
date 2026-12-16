// Cel: pole końcowe wskazane przez gracza. Dane i zgodność stanu z celem, bez silnika i bez DOM.
// Cel to {cards:[{id,zone,face,count}],monsters:N}: wymagane karty (strefa: potwory, S/T, cmentarz, wygnane, ręka
// albo dowolna; na polu odkryta, zakryta albo obojętnie; liczba kopii) i opcjonalny warunek ogólny
// „co najmniej N odkrytych potworów na polu”. Dodatkowe karty w stanie są dozwolone. Nic tutaj nie zna kart.
export const GOAL_ZONES=['monsters','spells','grave','banished','hand','any']
export const GOAL_FACES=['up','down','any']
export const GOAL_LIMIT=24,GOAL_COPIES=5,GOAL_MONSTERS=7
const GOAL_ZONE_NAMES={monsters:'potwory',spells:'S/T',grave:'cmentarz',banished:'wygnane',hand:'ręka',any:'dowolna strefa'}
const GOAL_FACE_NAMES={up:'odkryta',down:'zakryta'}
const goalOnField=zone=>zone==='monsters'||zone==='spells'
export const goalZoneName=zone=>GOAL_ZONE_NAMES[zone]
// Sprawdza cel i sprowadza go do jednej postaci: te same wymagania łączą się w jedno z sumą kopii,
// a odkrycie liczy się tylko na polu (poza polem stan gry go nie podaje).
export function goalNormalize(goal){
 const rows=new Map()
 if(!goal||!Array.isArray(goal.cards??[]))throw Error('Nieprawidłowy cel.')
 for(const r of goal.cards??[]){
   const zone=r?.zone??'any',count=r?.count??1
   if(!Number.isSafeInteger(r?.id)||r.id<=0)throw Error('Nieprawidłowa karta celu.')
   if(!GOAL_ZONES.includes(zone))throw Error('Nieznana strefa celu.')
   const face=goalOnField(zone)?r.face??'any':'any'
   if(!GOAL_FACES.includes(face))throw Error('Nieznane ułożenie karty celu.')
   if(!Number.isInteger(count)||count<1||count>GOAL_COPIES)throw Error('Liczba kopii w celu: od 1 do '+GOAL_COPIES+'.')
   const key=r.id+'|'+zone+'|'+face,old=rows.get(key)
   if(old)old.count=Math.min(GOAL_COPIES,old.count+count)
   else rows.set(key,{id:r.id,zone,face,count})
 }
 const monsters=goal.monsters??0
 if(!Number.isInteger(monsters)||monsters<0||monsters>GOAL_MONSTERS)throw Error('Liczba potworów w celu: od 0 do '+GOAL_MONSTERS+'.')
 if(rows.size>GOAL_LIMIT)throw Error('Cel ma najwyżej '+GOAL_LIMIT+' wymagań.')
 if(!rows.size&&!monsters)throw Error('Cel nie ma żadnego wymagania.')
 const rank=r=>(r.zone==='any'?2:0)+(r.face==='any'?1:0)
 const order=GOAL_ZONES
 return {cards:[...rows.values()].sort((a,b)=>rank(a)-rank(b)||order.indexOf(a.zone)-order.indexOf(b.zone)||a.id-b.id||(a.face<b.face?-1:1)),monsters}
}
// Karty stanu jako osobne zasoby: {id,zone,face}. Zakrycie przydzielamy jak fieldKeys: najpierw potworom, potem S/T.
function goalResources(board){
 const down=(board.facedown??[]).slice(),out=[]
 for(const zone of ['monsters','spells'])for(const id of board[zone]??[]){
   if(!id)continue
   const i=down.indexOf(id)
   out.push({id,zone,face:i<0?'up':'down'})
   if(i>=0)down.splice(i,1)
 }
 for(const zone of ['grave','banished','hand'])for(const id of board[zone]??[])if(id)out.push({id,zone,face:'any'})
 return out
}
// Zgodność stanu z celem. Każda wymagana kopia i warunek ogólny to jedna jednostka: fit to ułamek spełnionych,
// missing to lista braków ({id,zone,face,count,have} albo {monsters,have}). Jedna karta stanu spełnia jedno wymaganie;
// wymagania dokładniejsze (strefa i ułożenie) dobierają karty przed ogólniejszymi.
// progress dolicza część warunku ogólnego (3 z 4 potworów to 0,75 jednostki) i służy tylko przeszukiwaniu.
export function goalMatch(board,goal){
 const g=goal.cards&&Number.isInteger(goal.monsters)&&goal.cards.every(r=>r.count&&r.face&&r.zone)?goal:goalNormalize(goal)
 const pool=goalResources(board),missing=[]
 let met=0,total=0
 for(const r of g.cards){
   let have=0
   for(const c of pool){
     if(have>=r.count)break
     if(c.used||c.id!==r.id||(r.zone!=='any'&&c.zone!==r.zone)||(r.face!=='any'&&c.face!==r.face))continue
     c.used=true
     have++
   }
   total+=r.count
   met+=have
   if(have<r.count)missing.push({...r,have})
 }
 let part=0
 if(g.monsters){
   const have=pool.filter(c=>c.zone==='monsters'&&c.face==='up').length
   total++
   if(have>=g.monsters){met++;part=1}
   else{missing.push({monsters:g.monsters,have});part=have/g.monsters}
 }
 const whole=g.monsters&&part<1?met+part:met
 return {fit:total?met/total:1,met,total,progress:total?whole/total:1,reached:met===total,missing}
}
// Cel z kart pola: każda karta w swojej strefie, odkryta albo zakryta, z liczbą kopii.
export function goalFromBoard(board){
 return goalNormalize({cards:goalResources(board).filter(c=>goalOnField(c.zone)).map(c=>({id:c.id,zone:c.zone,face:c.face,count:1})),monsters:0})
}
// Opis wymagania albo braku po polsku: „Nazwa • potwory, odkryta ×2” albo „co najmniej 4 odkryte potwory na polu (są 3)”.
export function goalLabel(r,name){
 if(r.monsters!=null)return 'co najmniej '+r.monsters+' odkryt'+(r.monsters===1?'y potwór':r.monsters<5?'e potwory':'ych potworów')+' na polu'+(r.have!=null?' (jest '+r.have+')':'')
 const where=[GOAL_ZONE_NAMES[r.zone],GOAL_FACE_NAMES[r.face]].filter(Boolean).join(', ')
 return name(r.id)+' • '+where+(r.count>1?' ×'+r.count:'')+(r.have?' (jest '+r.have+')':'')
}
