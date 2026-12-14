import {readFileSync,writeFileSync} from 'node:fs'
import {probe} from './studio-probe.js'
const seed=JSON.parse(readFileSync('studio-seed.json'))
const rows=seed.lines.filter(l=>l.comparison?.kind==='candidate').sort((a,b)=>a.frames.length-b.frames.length)
const names=ids=>ids.map(id=>seed.cards[id]?.name||String(id)).join(' + ')
function csv(file,lines){
  const cell=x=>'"'+String(x??'').replaceAll('"','""')+'"'
  writeFileSync(file,'\uFEFF'+lines.map(r=>r.map(cell).join(';')).join('\r\n')+'\r\n')
}
csv('synergy07.csv',[
 ['Karta A','Karta B','Etapy','Potwory','S/T','Zakryte','Dobrania','Sekwencja','ID linii'],
 ...rows.map(l=>{
   const f=l.frames.at(-1)
   return [...l.opening.map(id=>names([id])),l.frames.length-1,names(f.monsters),names(f.spells),names(f.facedown),names(l.draws),
     l.frames.slice(0,-1).map((s,i)=>(i+1)+'. '+s.moves.join(' • ')).join(' → '),l.key]
 })
])
const selected=rows.find(l=>l.opening.join()==='14816857,81439173')
const out=[['Otwarcie','Handtrap','Wariant','Etapy','Okno','Moment','Cel','Indeks','Wynik','Dobrania przeciwnika','Ruchy po reakcji','Ścieżka kontrolna']]
for(const trap of seed.traps){
 const {rows,warnings}=probe(seed.deck,selected,trap)
 if(warnings.length)throw Error(warnings)
 for(const [i,row] of rows.entries()){
   if(row.issues.length)throw Error(row.issues)
   const line=row.line||selected
   const prefix=[names(line.opening),names([trap]),i+1,line.frames.length-1]
   const moves=line.frames.flatMap(f=>f.moves).join(' → ')
   if(!row.tests.length)out.push([...prefix,'','','','','Brak okna','','',moves])
   for(const t of row.tests)out.push([...prefix,t.number,t.when,t.target?names([t.target.id]):'',t.target?.slot,
      {direct:'Cel osiągnięty',adapted:'Cel po zmianie',miss:'Brak wyniku w limicie'}[t.outcome],t.draws,t.moves.join(' → '),moves])
 }
 console.log(names([trap]),rows.map(r=>r.tests.filter(t=>t.outcome!=='miss').length+'/'+r.tests.length))
}
csv('nervall07.csv',out)
