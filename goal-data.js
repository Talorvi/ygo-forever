import {effectLinks,effectPointsCard} from './board-effects.js'
// Cel: pole końcowe wskazane przez gracza. Dane i zgodność stanu z celem, bez silnika i bez DOM.
// Cel to {cards:[{id,zone,face,count}],monsters:N,conds?:[{id,kind:'points',n}]}: wymagane karty (strefa: potwory, S/T,
// cmentarz, wygnane, ręka albo dowolna; na polu odkryta, zakryta albo obojętnie; liczba kopii), opcjonalny warunek ogólny
// „co najmniej N odkrytych potworów na polu” i warunki kart Link „karta wskazuje co najmniej N potworów” (strefy z
// board.zones, strzałki z danych kart: lookup). Dodatkowe karty w stanie są dozwolone. Poza warunkami nic tutaj nie zna kart.
export const GOAL_ZONES=['monsters','spells','grave','banished','hand','any']
export const GOAL_FACES=['up','down','any']
export const GOAL_LIMIT=24,GOAL_COPIES=5,GOAL_MONSTERS=7,GOAL_POINTS=5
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
 if(!Array.isArray(goal.conds??[]))throw Error('Nieprawidłowe warunki celu.')
 // Warunek strzałek: ta sama karta dwa razy to jeden warunek z większym N.
 const conds=[]
 for(const c of goal.conds??[]){
   if(!Number.isSafeInteger(c?.id)||c.id<=0)throw Error('Nieprawidłowa karta warunku celu.')
   if((c.kind??'points')!=='points')throw Error('Nieznany warunek celu.')
   if(!Number.isInteger(c.n)||c.n<1||c.n>GOAL_POINTS)throw Error('Warunek celu: od 1 do '+GOAL_POINTS+' wskazywanych potworów.')
   const old=conds.find(x=>x.id===c.id)
   if(old)old.n=Math.max(old.n,c.n)
   else conds.push({id:c.id,kind:'points',n:c.n})
 }
 if(rows.size+conds.length>GOAL_LIMIT)throw Error('Cel ma najwyżej '+GOAL_LIMIT+' wymagań.')
 if(!rows.size&&!monsters&&!conds.length)throw Error('Cel nie ma żadnego wymagania.')
 const rank=r=>(r.zone==='any'?2:0)+(r.face==='any'?1:0)
 const order=GOAL_ZONES
 return {cards:[...rows.values()].sort((a,b)=>rank(a)-rank(b)||order.indexOf(a.zone)-order.indexOf(b.zone)||a.id-b.id||(a.face<b.face?-1:1)),monsters,
   ...(conds.length?{conds:conds.sort((a,b)=>a.id-b.id)}:{})}
}
// Ile potworów wskazuje najlepsza kopia karty na polu (0, gdy pole nie ma stref albo karty).
export function goalPoints(board,id,lookup){
 const links=lookup?effectLinks(board,lookup):null
 let best=0
 if(links)for(const x of links.values())if(x.id===id)best=Math.max(best,x.to)
 return best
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
// progress dolicza część warunku ogólnego (3 z 4 potworów to 0,75 jednostki) i warunków strzałek (2 z 3 wskazanych to
// 0,67 jednostki), żeby przeszukiwanie wolało zostawić potwory pod kartą niż zużyć je na materiał; służy tylko przeszukiwaniu.
// lookup(id): dane karty (strzałki Link) dla warunków conds.
export function goalMatch(board,goal,lookup){
 const g=goal.cards&&Number.isInteger(goal.monsters)&&goal.cards.every(r=>r.count&&r.face&&r.zone)&&(goal.conds??[]).every(c=>c.kind&&c.n)?goal:goalNormalize(goal)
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
 let whole=g.monsters&&part<1?met+part:met
 for(const c of g.conds??[]){
   const have=goalPoints(board,c.id,lookup)
   total++
   if(have>=c.n)met++
   else{missing.push({cond:c,have});whole+=have/c.n}
 }
 return {fit:total?met/total:1,met,total,progress:total?whole/total:1,reached:met===total,missing}
}
// Cel z kart pola: każda karta w swojej strefie, odkryta albo zakryta, z liczbą kopii, oraz (z lookup) warunek strzałek
// każdej karty Link z efektami „based on the number of monsters it points to”, tyle wskazanych, ile na tym polu.
export function goalFromBoard(board,lookup){
 const conds=[],links=lookup?effectLinks(board,lookup):null
 if(links)for(const x of links.values())if(x.to>0&&effectPointsCard(lookup(x.id)))conds.push({id:x.id,kind:'points',n:Math.min(x.to,GOAL_POINTS)})
 return goalNormalize({cards:goalResources(board).filter(c=>goalOnField(c.zone)).map(c=>({id:c.id,zone:c.zone,face:c.face,count:1})),monsters:0,conds})
}
// Opis wymagania albo braku po polsku: „Nazwa • potwory, odkryta ×2” albo „co najmniej 4 odkryte potwory na polu (są 3)”.
export function goalLabel(r,name){
 if(r.cond){
   const n=r.cond.n
   return name(r.cond.id)+' wskazuje co najmniej '+n+' '+(n===1?'potwora':n<5?'potwory':'potworów')+(r.have!=null?' (jest '+r.have+')':'')
 }
 if(r.monsters!=null)return 'co najmniej '+r.monsters+' odkryt'+(r.monsters===1?'y potwór':r.monsters<5?'e potwory':'ych potworów')+' na polu'+(r.have!=null?' (jest '+r.have+')':'')
 const where=[GOAL_ZONE_NAMES[r.zone],GOAL_FACE_NAMES[r.face]].filter(Boolean).join(', ')
 return name(r.id)+' • '+where+(r.count>1?' ×'+r.count:'')+(r.have?' (jest '+r.have+')':'')
}
// Jak blisko celu było otwarcie: spełnione jednostki plus część warunku ogólnego (3 z 4 potworów to 0,75 jednostki)
// i warunków strzałek (2 z 3 wskazanych to 0,67).
export function goalNear(r){
 if(!r||!r.total)return 0
 const part=(r.missing??[]).reduce((s,m)=>s+(m.monsters!=null?m.have/m.monsters:m.cond?m.have/m.cond.n:0),0)
 return Math.min(1,(r.met+part)/r.total)
}
// Najlepsze otwarcia solo z poprzedniego przebiegu: karty, które same doszły najbliżej celu (bez tych z zerem).
export function goalBestSolo(results,top=8){
 const best=new Map()
 for(const r of results??[]){
   if(r.opening?.length!==1)continue
   const near=goalNear(r)
   if(near>(best.get(r.opening[0])??0))best.set(r.opening[0],near)
 }
 return [...best].sort((a,b)=>b[1]-a[1]).slice(0,top).map(([id,near])=>({id,near}))
}
// Lista par dla zakresu: 'with' (pary zawierające którąś z kart `cards`), 'top' (druga karta do najlepszych solo
// z `solo`, czyli wyników poprzedniego przebiegu) albo 'all'. Para to dwie karty w kolejności Main Decku, a dwie kopie
// tej samej karty tylko wtedy, gdy Main ma ich co najmniej dwie: tak samo jak otwarcia par solvera.
// Kolejność: najpierw pary, których składowe otwarcia solo były najbliżej celu (suma, potem lepsza z dwóch);
// bez wyników solo zostaje kolejność talii.
export function goalPairs(main,{mode='all',cards=[],solo=[],top=8}={}){
 if(!['with','top','all'].includes(mode))throw Error('Nieznany zakres par.')
 const ids=[...new Set(main)],near=new Map()
 for(const r of solo??[])if(r.opening?.length===1)near.set(r.opening[0],Math.max(near.get(r.opening[0])??0,goalNear(r)))
 const pick=mode==='with'?new Set(cards.filter(id=>ids.includes(id))):mode==='top'?new Set(goalBestSolo(solo,top).map(x=>x.id)):null
 if(mode==='with'&&!pick.size)throw Error('Wskaż co najmniej jedną kartę z Main Decku.')
 const rows=[]
 ids.forEach((a,i)=>{
   for(const b of ids.slice(i)){
     if(a===b&&main.indexOf(a)===main.lastIndexOf(a))continue
     if(pick&&!pick.has(a)&&!pick.has(b))continue
     const x=near.get(a)??0,y=near.get(b)??0
     rows.push({opening:[a,b],sum:x+y,max:Math.max(x,y),i:rows.length})
   }
 })
 return rows.sort((p,q)=>q.sum-p.sum||q.max-p.max||p.i-q.i).map(r=>r.opening)
}
// Kolejka otwarć dla puli wątków. take() wydaje następne otwarcie, put() przyjmuje jego wynik, add() dokłada otwarcia
// (pary po przebiegu solo), stop() przerywa: nic więcej nie wydaje, a wyniki już przyjęte zostają.
export function goalBatch(jobs=[]){
 const list=jobs.slice(),results=[],open=new Set()
 let next=0,stopped=false
 return {
   take(){
     if(stopped||next>=list.length)return null
     open.add(next)
     return {index:next,opening:list[next++]}
   },
   put(index,result){
     if(stopped||!open.delete(index))return false
     results.push(result)
     return true
   },
   add(more){list.push(...more)},
   stop(){stopped=true;open.clear()},
   get results(){return results},
   get total(){return list.length},
   get stopped(){return stopped},
   get finished(){return !stopped&&next>=list.length&&!open.size}
 }
}
// Podsumowanie wyników: ile otwarć osiągnęło cel, które karty otwarć najczęściej w nich występują (cards)
// i których wymagań najczęściej brakowało w pozostałych (missing; klucz to wymaganie bez liczby „jest”).
export function goalSummary(results){
 const cards=new Map(),missing=new Map()
 let reached=0
 for(const r of results){
   if(r.reached){
     reached++
     for(const id of new Set(r.opening))cards.set(id,(cards.get(id)??0)+1)
   }else for(const m of r.missing??[]){
     const {have,...req}=m,k=JSON.stringify(req),old=missing.get(k)
     if(old)old.count++
     else missing.set(k,{req,count:1})
   }
 }
 return {done:results.length,reached,
   cards:[...cards].map(([id,count])=>({id,count})).sort((a,b)=>b.count-a.count||a.id-b.id),
   missing:[...missing.values()].sort((a,b)=>b.count-a.count)}
}
