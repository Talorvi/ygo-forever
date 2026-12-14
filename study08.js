import {readFileSync,writeFileSync} from 'node:fs'
import {rankRoutes} from './studio-probe.js'
const seed=JSON.parse(readFileSync('studio-seed.json'))
const names=ids=>ids.map(id=>seed.cards[id]?.name||String(id)).join(' + ')
const label={candidate:'Możliwa synergia',combined:'Suma',hand:'Karta w ręce',partial:'Niepełne dane',solo:'Pokrycie solo'}
const text={blocked:'Brak celu w co najmniej jednej próbie',held:'Cel po każdej próbie',closed:'Brak okna',unknown:'Niepełny test'}
function csv(file,lines){
  const cell=x=>'"'+String(x??'').replaceAll('"','""')+'"'
  writeFileSync(file,'\uFEFF'+lines.map(r=>r.map(cell).join(';')).join('\r\n')+'\r\n')
}
const moves=l=>l.frames.slice(0,-1).map((s,i)=>(i+1)+'. '+s.moves.join(' • ')).join(' → ')
csv('lines08.csv',[
 ['Otwarcie','Dodano w 0.8','Ocena pary','Etapy','Potwory','S/T','Zakryte','Sekwencja','Opcje w turze 3','Dobrania w turze 3','Ręka w turze 3','Normal Summon','Special Summon','Aktywacje','Z GY','ID linii'],
 ...seed.lines.map(l=>{
   const f=l.frames.at(-1),n=l.next
   return [names(l.opening),l.tags.includes('fresh')?'Tak':'Nie',label[l.comparison?.kind]||'',l.frames.length-1,
    names(f.monsters),names(f.spells),names(f.facedown),moves(l),n.options,names(n.draws),names(n.board.hand),names(n.actions.normal),
    names(n.actions.special),names(n.actions.effects),names(n.actions.grave),l.key]
 })
])
const chosen=seed.lines.find(l=>l.key==='8022d70b4db63f6b1bcb34314989-87209160')
const ranking=rankRoutes(seed.deck,chosen,8)
csv('ranking08.csv',[
 ['Kolejność prezentacji','Otwarcie','Wariant','Punkty / 8','Etapy','Opcje w turze 3','Handtrap','Wynik','Liczba prób','Bez celu','Niepełne dane','Maks. dobrań przeciwnika','Sekwencja'],
 ...ranking.rows.flatMap((r,i)=>{
   const route=ranking.reports[0].rows[r.index].line||chosen
   return r.results.map(t=>[i+1,names(route.opening),r.index+1,r.safe,r.steps,r.next.options,names([t.trap]),text[t.status],t.total,t.misses,t.unknown?'Tak':'Nie',t.draws,moves(route)])
 })
])
console.log(ranking.rows.map(r=>[r.index,r.safe,r.unknown,r.steps,r.results.map(t=>t.status)]))
