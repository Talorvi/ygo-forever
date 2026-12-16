import {hints} from './studio-analysis.js'
import {stepTexts,stepMarkdown} from './step-notes.js'
import {isEndLine} from './manual-data.js'

// TCG Explorer 1.2 • one documented score per line. Every part is kept apart,
// an unfinished test is worth nothing, and ties end on the line key.
export function insightWeights(){return {traps:40,field:25,resources:20,length:15}}
function insNumber(x,digits=1){return x.toFixed(digits).replace('.',',')}
function insTenth(x){return Math.round(x*10)/10}
function insShare(x){return insNumber(100*x)+'%'}
// Chance that a five-card starting hand contains the opening.
export function openingOdds(main,opening){
 const n=main.length,hand=5
 const pick=(a,b)=>{
   if(b<0||b>a)return 0
   let r=1
   for(let i=0;i<b;i++)r=r*(a-i)/(i+1)
   return r
 }
 const all=pick(n,hand),none=k=>pick(n-k,hand)/all
 const copies=id=>main.filter(x=>x===id).length
 const [a,b]=opening
 if(opening.length>2){
   // Ręka ręcznej linii (3–5 kart): każda karta w co najmniej tylu kopiach, ile jest w otwarciu.
   const need=[...new Set(opening)].map(id=>[copies(id),opening.filter(x=>x===id).length])
   const ways=(i,left,pool)=>{
     if(i===need.length)return pick(pool,left)
     let sum=0
     for(let k=need[i][1];k<=Math.min(need[i][0],left);k++)sum+=pick(need[i][0],k)*ways(i+1,left-k,pool)
     return sum
   }
   return ways(0,hand,n-need.reduce((s,x)=>s+x[0],0))/all
 }
 if(opening.length===1)return 1-none(copies(a))
 if(a===b){
   const k=copies(a)
   return 1-none(k)-k*pick(n-k,hand-1)/all
 }
 return 1-none(copies(a))-none(copies(b))+none(copies(a)+copies(b))
}
// One hand trap: 1 when it has no window or the whole field came back in every
// trial, half of the recovered share once any trial failed, 0 when unfinished.
export function trapCredit(t){
 if(t.unknown)return 0
 if(t.status==='closed'||t.status==='held')return 1
 return t.total?0.5*(t.total-t.misses)/t.total:0
}
function insStepKey(test){
 const s=test.step
 return s&&s.id?s.kind+':'+s.id:'when:'+test.when
}
// Windows of one route grouped by the card or effect the opponent answered.
export function routeChokes(traps){
 const steps=new Map()
 for(const t of traps)for(const test of t.tests){
   const key=insStepKey(test)
   if(!steps.has(key))steps.set(key,{key,kind:test.step?.id?test.step.kind:'when',id:test.step?.id||0,when:test.when,
     first:test.number,tests:0,misses:0,traps:[]})
   const item=steps.get(key)
   let cell=item.traps.find(x=>x.trap===t.trap)
   if(!cell)item.traps.push(cell={trap:t.trap,tests:0,misses:0})
   item.tests++;cell.tests++
   item.first=Math.min(item.first,test.number)
   if(test.outcome==='miss'){item.misses++;cell.misses++}
 }
 return [...steps.values()].sort((a,b)=>b.misses-a.misses||b.misses*a.tests-a.misses*b.tests||a.first-b.first||(a.key<b.key?-1:1))
}
function insRoute(data,route,line){
 const w=insightWeights(),board=line.frames.at(-1),field=[...board.monsters,...board.spells]
 const count=route.traps.length
 const credit=route.traps.reduce((n,t)=>n+trapCredit(t),0)
 const unknown=route.traps.filter(t=>t.unknown).length
 const tested=route.traps.filter(t=>!t.unknown)
 // Verified in the engine: both orders of Raigeki and Harpie's Feather Duster.
 let shield=0,weak=0
 const sources=[],kept=[]
 if(Array.isArray(route.defense))for(const g of route.defense){
   if(!g.best||!g.preserved){weak=1;sources.push(null);kept.push(null);continue}
   if(g.issues.length)weak=1
   sources.push(g.best.independent);kept.push(g.preserved.kept)
   shield+=(0.5*g.best.independent/2+0.5*(g.preserved.goal?g.preserved.kept/g.preserved.goal:0))/route.defense.length
 }else weak=1
 // A wording hint only. It never replaces the engine trial above.
 const interaction=[...new Set(field)].filter(id=>hints(data.cards[id]).some(t=>t!=='efekt szybki'))
 const hand=board.hand.length
 const options=line.next&&!line.next.issue&&Number.isInteger(line.next.options)?line.next.options:null
 const stages=line.frames.length-1
 const decisions=line.frames.reduce((n,f)=>n+f.moves.length,0)
 const parts={
   traps:insTenth(w.traps*(count?credit/count:0)),
   field:insTenth(w.field*(0.5*shield+0.3*Math.min(1,field.length/5)+0.2*Math.min(1,interaction.length/2))),
   resources:insTenth(w.resources*(0.4*Math.min(1,hand/2)+0.6*(options===null?0:Math.min(1,options/6)))),
   length:insTenth(w.length*Math.max(0,Math.min(1,1-(decisions-4)/36)))
 }
 const moves=line.frames.flatMap(f=>f.moves)
 return {index:route.index,key:route.key,parts,total:insTenth(parts.traps+parts.field+parts.resources+parts.length),
   incomplete:unknown+weak+Number(options===null),
   eligible:field.length>=2&&moves.some(m=>/^(Aktywuj|Special Summon)/.test(m)),
   detail:{count,safe:route.traps.filter(t=>!t.unknown&&t.status!=='blocked').length,unknown,
     tests:tested.reduce((n,t)=>n+t.total,0),hits:tested.reduce((n,t)=>n+t.total-t.misses,0),
     draws:Math.max(0,...route.traps.map(t=>t.draws)),defended:Array.isArray(route.defense),sources,kept,goal:field.length,
     interaction,hand,options,stages,decisions},
   chokes:routeChokes(route.traps),traps:route.traps,defense:route.defense}
}
function insRouteOrder(a,b){return b.total-a.total||a.incomplete-b.incomplete||a.index-b.index}
function insRowOrder(a,b){
 return Number(b.eligible)-Number(a.eligible)||b.total-a.total||a.incomplete-b.incomplete||b.parts.traps-a.parts.traps||b.parts.field-a.parts.field||
   a.detail.decisions-b.detail.decisions||(a.id<b.id?-1:a.id>b.id?1:0)
}
export function insightReport(data){
 const lines=new Map(data.lines.map(l=>[l.key,l])),main=data.deck.main
 const rows=[],skipped=[]
 for(const entry of data.insight.entries){
   const routes=(entry.routes||[]).filter(r=>lines.has(r.key)).map(r=>insRoute(data,r,lines.get(r.key))).sort(insRouteOrder)
   if(!routes.length){skipped.push({key:entry.key,opening:entry.opening,issue:entry.issue||'Brak zapisanej linii'});continue}
   const board=lines.get(entry.key).frames.at(-1)
   rows.push({...routes[0],id:entry.opening.join('-')+'|'+entry.key,entry:entry.key,opening:entry.opening,
     field:[...board.monsters,...board.spells],facedown:board.facedown,routes,runs:entry.runs,warnings:entry.warnings,
     copies:entry.opening.map(id=>main.filter(x=>x===id).length),odds:openingOdds(main,entry.opening)})
 }
 rows.sort(insRowOrder)
 // Only developed lines get a place. The rest close the list unranked.
 const ranked=rows.filter(r=>r.eligible).length
 rows.forEach((r,i)=>{r.place=r.eligible?i+1:null})
 // Learning order: the best developed line of each opening, weighted by how
 // often the opening is drawn compared with the most common ranked opening.
 const top=Math.max(0,...rows.map(r=>r.odds)),seen=new Set(),order=[]
 const usable=rows.some(r=>r.eligible)
 for(const row of rows){
   const id=row.opening.join('-')
   if(seen.has(id)||usable&&!row.eligible)continue
   seen.add(id)
   order.push({row,value:insTenth(top?row.total*row.odds/top:0)})
 }
 order.sort((a,b)=>b.value-a.value||insRowOrder(a.row,b.row))
 order.forEach((x,i)=>{x.place=i+1})
 // Deck view: a card counts once per ranked line in which a trial after its
 // window ended without the field.
 const cards=new Map(),traps=new Map()
 for(const row of rows){
   for(const c of row.chokes){
     if(!c.id||!c.misses)continue
     if(!cards.has(c.id))cards.set(c.id,{id:c.id,lines:0,openings:new Set(),tests:0,misses:0,traps:[],kinds:[]})
     const item=cards.get(c.id)
     if(item.last!==row.id){item.lines++;item.last=row.id}
     item.openings.add(row.opening.join('-'))
     item.tests+=c.tests;item.misses+=c.misses
     if(!item.kinds.includes(c.kind))item.kinds.push(c.kind)
     for(const t of c.traps){
       if(!t.misses)continue
       let cell=item.traps.find(x=>x.trap===t.trap)
       if(!cell)item.traps.push(cell={trap:t.trap,tests:0,misses:0})
       cell.tests+=t.tests;cell.misses+=t.misses
     }
   }
   for(const t of row.traps){
     if(!traps.has(t.trap))traps.set(t.trap,{trap:t.trap,lines:0,blocked:0,held:0,closed:0,unknown:0,tests:0,misses:0})
     const item=traps.get(t.trap)
     item.lines++;item.tests+=t.total;item.misses+=t.misses
     item[t.status]++
   }
 }
 const chokes=[...cards.values()].map(({last,openings,...c})=>({...c,openings:openings.size,
   traps:c.traps.sort((a,b)=>b.misses-a.misses||a.trap-b.trap)})).sort((a,b)=>b.lines-a.lines||b.misses-a.misses||a.id-b.id)
 return {rows,skipped,order,first:order[0]||null,chokes,traps:[...traps.values()],weights:insightWeights(),config:data.insight.config,top,ranked}
}
function insName(data,id){return data.cards[id]?.name||'#'+id}
function insNames(data,ids){return ids.map(id=>insName(data,id)).join(' + ')||'—'}
export function insightStep(data,c){
 const label={chain:'W odpowiedzi na',after:'Po łańcuchu',summon:'Po przywołaniu'}[c.kind]
 return label?label+' · '+insName(data,c.id):c.when
}
export function insightConfig(config){
 return (config.scope==='all'?'solo i pary':'solo')+' · '+config.budget+' przebiegów wyszukiwania na otwarcie · '+
   (config.traps===8?'8 handtrapów':'3 handtrapy')+' · do '+config.routes+' dodatkowych dróg ('+config.search+' przebiegów) · obrona pola '+(config.defense?'tak':'nie')+
   (config.end?' · metoda 1.3 • do końca tury (pole po End Phase)':'')
}
function insDefense(row){
 const d=row.detail
 if(!d.defended)return 'obrona pola nie była badana'
 return 'źródła obrony '+d.sources.map(x=>x??'—').join(' i ')+' z 2 w obu kolejnościach zaklęć, zachowane karty '+d.kept.map(x=>x??'—').join(' i ')+' z '+d.goal
}
// Short justification, made only of numbers that are in the report.
export function insightReason(data,report,pick){
 const r=pick.row,d=r.detail,out=[]
 out.push(insNames(data,r.opening)+' • kopie '+r.copies.join(' + ')+' z '+data.deck.main.length+' kart, otwarcie w '+insShare(r.odds)+' rąk startowych.')
 out.push('Wynik '+insNumber(r.total)+' / 100 • '+(r.place?'miejsce '+r.place+' z '+report.ranked+' rozwiniętych linii':'linia bez rozwinięcia')+', wartość nauki '+insNumber(pick.value)+' (najwyższa w talii).')
 out.push('Handtrapy '+d.safe+' / '+d.count+' bez utraty pola, odzyskane próby '+d.hits+' / '+d.tests+(d.unknown?', niepełne testy '+d.unknown:'')+'.')
 const ended=isEndLine((data.lines||[]).find(l=>l.key===r.key))
 out.push((ended?'Pole po End Phase • ':'Pole • ')+insDefense(r)+'. Ręka '+(ended?'po End Phase ':'')+d.hand+', opcje w turze 3 • '+(d.options??'brak danych')+'. Długość • '+d.decisions+' decyzji w '+d.stages+' etapach.')
 const choke=r.chokes.find(c=>c.misses)
 if(choke)out.push('Najważniejszy choke point • '+insightStep(data,choke)+', bez pola w '+choke.misses+' z '+choke.tests+' prób ('+
   choke.traps.filter(t=>t.misses).map(t=>insName(data,t.trap)+' '+t.misses+'/'+t.tests).join(', ')+').')
 else out.push(d.tests?'Żadna zbadana reakcja nie zatrzymała tej linii.':'Żaden z badanych handtrapów nie miał okna w tej linii.')
 if(r.incomplete)out.push('Uwaga • '+r.incomplete+' niepełnych składników liczono jako 0 punktów.')
 return out
}
function insOutcome(t){
 return {closed:'brak okna',held:'pole odzyskane we wszystkich próbach',blocked:'linia zatrzymana',unknown:'test niepełny'}[t.status]
}
export function insightRankingTable(data,report){
 const pick=new Map(report.order.map(x=>[x.row.id,x]))
 const head=['Miejsce','Kolejność nauki','Linia','Otwarcie','Kopie','Dostępność w ręce 5 kart (%)','Pole','Wynik','Handtrapy (maks. '+report.weights.traps+')',
   'Pole (maks. '+report.weights.field+')','Zasoby (maks. '+report.weights.resources+')','Długość (maks. '+report.weights.length+')','Wartość nauki',
   'Handtrapy bez utraty pola','Badane handtrapy','Odzyskane próby','Próby','Niepełne testy handtrapów','Źródła obrony Raigeki → Duster','Źródła obrony Duster → Raigeki',
   'Karty z rozpoznaną interakcją','Ręka po combo','Opcje w turze 3','Etapy','Decyzje','Porównane drogi','Wybrana droga','Rozwinięta linia','Niepełne składniki','Najważniejszy choke point','Uwagi']
 return [head,...report.rows.map(r=>{
   const d=r.detail,choke=r.chokes.find(c=>c.misses),learn=pick.get(r.id)
   return [r.place??'',learn?.place??'',r.key,insNames(data,r.opening),r.copies.join(' + '),+(100*r.odds).toFixed(2),insNames(data,r.field),r.total,
     r.parts.traps,r.parts.field,r.parts.resources,r.parts.length,learn?.value??'',d.safe,d.count,d.hits,d.tests,d.unknown,d.sources[0]??'',d.sources[1]??'',
     d.interaction.length,d.hand,d.options??'',d.stages,d.decisions,r.routes.length,r.index?'wariant '+(r.index+1):'pierwsza znaleziona',r.eligible?'tak':'nie',r.incomplete,
     choke?insightStep(data,choke)+' • '+choke.misses+'/'+choke.tests:'',(r.warnings||[]).join(' | ')]
 })]
}
export function insightChokeTable(data,report){
 const rows=[['Zakres','Otwarcie','Linia','Krok','Karta','Linie','Otwarcia','Próby','Bez pola','Handtrap','Próby handtrapu','Bez pola po handtrapie']]
 for(const c of report.chokes){
   rows.push(['talia','','','',insName(data,c.id),c.lines,c.openings,c.tests,c.misses,'','',''])
   for(const t of c.traps)rows.push(['talia','','','',insName(data,c.id),c.lines,c.openings,c.tests,c.misses,insName(data,t.trap),t.tests,t.misses])
 }
 // Per line only the stops. Windows that held are counted in the ranking table.
 for(const r of report.rows)for(const c of r.chokes)for(const t of c.traps){
   if(!t.misses)continue
   rows.push(['linia',insNames(data,r.opening),r.key,insightStep(data,c),c.id?insName(data,c.id):'','','',c.tests,c.misses,insName(data,t.trap),t.tests,t.misses])
 }
 return rows
}
// The 0.9 guide grown into a study plan. The order comes from the report.
export function insightGuide(data,report,limit=20){
 const w=report.weights,lines=new Map(data.lines.map(l=>[l.key,l]))
 const text=['# '+data.title+' • poradnik nauki','','TCG Explorer 1.2 • TCG • pierwszy gracz • Main Phase 1'+(data.lines.some(isEndLine)?' (linie do końca tury: także End Phase)':'')+' • ręka minimalna','',
   'Zakres zadania • '+insightConfig(report.config)+'.','',
   'Wynik linii to suma czterech składników: handtrapy (maks. '+w.traps+'), obrona pola i interakcje (maks. '+w.field+'), zasoby (maks. '+w.resources+') oraz długość (maks. '+w.length+'). '+
   'Ranking zaczyna się od linii rozwiniętych, czyli z co najmniej dwiema kartami na polu oraz aktywacją lub Special Summon. '+
   'To nie jest win rate. Każdy test ma limit przebiegów, a brak odzyskanego pola w limicie nie dowodzi, że linia jest przegrana. Niepełny test daje 0 punktów.','']
 if(!report.first){text.push('Brak linii do uszeregowania.');return text.join('\n')}
 text.push('## Naucz się najpierw tej linii','','**'+insNames(data,report.first.row.opening)+' → '+insNames(data,report.first.row.field)+'**'+(isEndLine(lines.get(report.first.row.key))?' (pole po End Phase)':''),'')
 for(const s of insightReason(data,report,report.first))text.push('- '+s)
 text.push('','## Kolejność nauki','','| Nr | Otwarcie | Kopie | Dostępność | Pole | Wynik | Wartość nauki |','|---:|---|---|---:|---|---:|---:|')
 for(const x of report.order)text.push('| '+[x.place,insNames(data,x.row.opening),x.row.copies.join(' + '),insShare(x.row.odds),insNames(data,x.row.field),insNumber(x.row.total),insNumber(x.value)].join(' | ')+' |')
 text.push('','Wartość nauki = wynik × dostępność otwarcia / najwyższa dostępność w rankingu ('+insShare(report.top)+'). Dostępność to szansa na otwarcie w pięciu kartach startowych.','')
 text.push('## Choke pointy talii','')
 if(!report.chokes.length)text.push('W zbadanych oknach żadna karta nie była punktem zatrzymania.','')
 else{
   text.push('| Karta | Linie | Otwarcia | Bez pola / próby | Handtrapy |','|---|---:|---:|---:|---|')
   for(const c of report.chokes.slice(0,15))text.push('| '+[insName(data,c.id),c.lines,c.openings,c.misses+' / '+c.tests,c.traps.map(t=>insName(data,t.trap)+' '+t.misses+'/'+t.tests).join(', ')].join(' | ')+' |')
   text.push('','Karta liczy się raz w każdej linii rankingu, w której po reakcji w jej oknie co najmniej jedna próba skończyła się bez pełnego pola.','')
 }
 text.push('## Linie w kolejności nauki','')
 if(report.order.length>limit)text.push('Poniżej pierwsze '+limit+' z '+report.order.length+' otwarć. Pełna lista jest w tabeli powyżej i w pliku CSV.','')
 for(const x of report.order.slice(0,limit)){
   const r=x.row,d=r.detail,line=lines.get(r.key),f=line.frames.at(-1),ended=isEndLine(line)
   // Linia do końca tury: celem jest pole po End Phase, a pole końca Main Phase to etap pośredni.
   if(ended)text.push('### '+x.place+'. '+insNames(data,r.opening),'','Cel linii • pole po End Phase • '+insNames(data,r.field),
     'Pole na końcu Main Phase • '+insNames(data,[...line.frames.at(-2).monsters,...line.frames.at(-2).spells]))
   else text.push('### '+x.place+'. '+insNames(data,r.opening),'','Pole po sekwencji • '+insNames(data,r.field))
   if(f.facedown.length)text.push('Zakryte • '+insNames(data,f.facedown))
   text.push('Wynik '+insNumber(r.total)+' • handtrapy '+insNumber(r.parts.traps)+' · pole '+insNumber(r.parts.field)+' · zasoby '+insNumber(r.parts.resources)+' · długość '+insNumber(r.parts.length)+
     ' · dostępność '+insShare(r.odds)+' · wartość nauki '+insNumber(x.value),'')
   if(!r.eligible)text.push('Linia bez rozwinięcia. W tej talii nie znaleziono lepiej rozwiniętych linii.','')
   text.push('#### Kroki','')
   const look=id=>data.cards[id]
   text.push(...stepMarkdown(line.frames.slice(0,ended?-2:-1),look))
   if(ended){
     const stage=line.frames.at(-2)
     text.push('','#### End Phase','','Po Main Phase zakończ turę (End Phase) i rozpatrz efekty w tej kolejności:','')
     const told=stepTexts(stage.moves,stage.notes,look,160)
     if(!told.length)text.push('Brak decyzji w End Phase.')
     told.forEach((s,i)=>text.push((i+1)+'. '+s))
     text.push('','Pole po End Phase (cel linii) • '+insNames(data,r.field)+(f.facedown.length?' · zakryte • '+insNames(data,f.facedown):'')+' · ręka • '+insNames(data,f.hand))
   }
   text.push('','#### Choke pointy','')
   const stops=r.chokes.filter(c=>c.misses)
   if(!stops.length)text.push(d.tests?'Brak. Po każdej zbadanej reakcji odtworzono pełne pole.':'Brak okien dla badanych handtrapów.')
   for(const c of stops)text.push('- '+insightStep(data,c)+' • bez pola w '+c.misses+' z '+c.tests+' prób • '+c.traps.filter(t=>t.misses).map(t=>insName(data,t.trap)+' '+t.misses+'/'+t.tests).join(', '))
   text.push('','#### Po handtrapie','')
   if(ended)text.push('Handtrapy działają w Main Phase: próby dotyczą części Main Phase, a celem odzyskania jest pole na końcu Main Phase.','')
   for(const t of r.traps){
     text.push('- **'+insName(data,t.trap)+'** • '+insOutcome(t)+(t.total?' • odzyskane próby '+(t.total-t.misses)+' / '+t.total:'')+(t.draws?' • dobrania rywala do '+t.draws:''))
     for(const msg of t.issues)text.push('  - Uwaga • '+msg)
     const shown=new Set()
     for(const test of t.tests){
       const spot='#'+test.number+' '+test.when+(test.target?' → cel '+insName(data,test.target.id):'')
       if(test.outcome==='miss')text.push('  - '+spot+' • w limicie nie odzyskano pola.')
       else if(test.outcome==='direct')text.push('  - '+spot+' • graj dalej tę samą linię.')
       else{
         const path=stepTexts(test.moves,test.notes,look,110).join(' → ')
         text.push('  - '+spot+' • odzyskana droga'+(shown.has(path)?' jak wyżej.':' • '+(path||'bez dalszych decyzji')))
         shown.add(path)
       }
     }
   }
   text.push('','#### Inne drogi do tego samego pola','')
   if(r.routes.length<2)text.push('Nie znaleziono innej drogi w '+(r.runs??0)+' przebiegach.')
   for(const alt of r.routes){
     if(alt.key===r.key)continue
     const other=lines.get(alt.key),a=line.frames.flatMap(fr=>fr.moves),b=other.frames.flatMap(fr=>fr.moves)
     const at=Array.from({length:Math.max(a.length,b.length)},(_,i)=>i).find(i=>a[i]!==b[i])
     const told=(l,i)=>l.frames.flatMap(fr=>stepTexts(fr.moves,fr.notes,look,110))[i]||'koniec'
     text.push('- Wynik '+insNumber(alt.total)+' (handtrapy '+insNumber(alt.parts.traps)+', pole '+insNumber(alt.parts.field)+', zasoby '+insNumber(alt.parts.resources)+', długość '+insNumber(alt.parts.length)+') • '+
       alt.detail.decisions+' decyzji'+(at===undefined?'':' • pierwsza różnica w decyzji '+(at+1)+' • '+told(line,at)+' → '+told(other,at)))
   }
   text.push('','#### Follow-up','',(ended?'Ręka po End Phase • ':'Ręka po combo • ')+insNames(data,f.hand))
   const next=line.next
   if(next?.actions)text.push('Tura 3 • liczba opcji '+next.options+' · Normal Summon • '+insNames(data,next.actions.normal)+' · Special Summon • '+insNames(data,next.actions.special)+
     ' · aktywacje • '+insNames(data,next.actions.effects)+(next.draws.length?' · dobranie • '+insNames(data,next.draws):''))
   else text.push('Tura 3 • brak potwierdzonej symulacji'+(next?.issue?' • '+next.issue:''))
   text.push('Obrona pola • '+insDefense(r)+(d.interaction.length?' · karty z rozpoznaną interakcją • '+insNames(data,d.interaction):''),'')
 }
 return text.join('\n')+'\n'
}
