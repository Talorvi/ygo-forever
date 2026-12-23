// Treat identical copies as separate resources. Compare zones and face-down counts.
// Record face-up counts separately so a Set cannot stand in for an active card.
export function fieldKeys(board){
  const down=board.facedown.slice(),keys=[]
  for(const z of ['monsters','spells'])for(const id of board[z]){
    const i=down.indexOf(id)
    keys.push(z[0]+id+(i<0?'+':'-'))
    if(i>=0)down.splice(i,1)
  }
  return keys.sort()
}
export function covers(found,goal){
  const left=found.slice()
  return goal.every(k=>{
    const i=left.indexOf(k)
    if(i<0)return false
    left.splice(i,1)
    return true
  })
}
export function comparePair(line,solos){
  const {opening}=line
  if(opening.length!==2)return
  const b=line.frames.at(-1),goal=fieldKeys(b)
  const ids=[...new Set(opening)]
  if(!goal.length||ids.some(id=>!solos.has(id)))return
  const solo=ids.filter(id=>solos.get(id).fields.some(f=>covers(f,goal)))
  if(solo.length)return {kind:'solo',solo}
  if(opening.some(id=>b.hand.includes(id)))return {kind:'hand'}
  if(ids.some(id=>solos.get(id).issues.length))return {kind:'partial'}
  const [a,second]=opening.map(id=>solos.get(id).fields)
  if(a.some(x=>second.some(y=>covers([...x,...y],goal))))return {kind:'combined'}
  return {kind:'candidate'}
}
// Otwarcia solo do comparePair: szukacz z linią złożoną (hand-data.js: mergeSeekers) sam dochodzi też do jej pola, choć nie ma
// go w zapisie próby (coverage). Zwraca kopię z dopisanymi polami, zapisane wyniki bez zmian.
export function composedSolos(solos,lines){
  const out=new Map(solos)
  for(const l of lines){
    const r=l.composed&&l.opening.length===1&&out.get(l.opening[0])
    if(r)out.set(l.opening[0],{...r,fields:[...r.fields,fieldKeys(l.frames.at(-1))]})
  }
  return out
}
export function hints(c){
  if(!c)return []
  const s=c.text||'',out=[]
  if(/\bnegate(?:s)? (?:the |that |its |their |all |those |your |any |it\b)/i.test(s))out.push('negacja')
  if(/\b(?:destroy|banish|shuffle|return|send) (?:it\b|them\b|that |those |all |the targeted |1 card (?:on|your opponent)|1 monster (?:on|your opponent))/i.test(s))out.push('usuwanie')
  if(/your opponent (?:cannot|can only)|neither player can/i.test(s))out.push('ograniczenie')
  if(/\(Quick Effect\)|during (?:either player's|your opponent's) turn/i.test(s))out.push('efekt szybki')
  return out
}
// Etykiety talii w wyborze biblioteki: wpisy o tej samej nazwie (np. talia z importu i wynik zadania z kolejki „Otwórz linie”)
// dostają dopisek, po którym da się je odróżnić. Zwraca Map id → etykieta.
export function deckLabels(list){
 const count=new Map()
 for(const d of list)count.set(d.title,(count.get(d.title)||0)+1)
 const kind=d=>d.rival?'przez turę rywala':d.battle?'OTK jako drugi':d.burn?'FTK':d.end?'do końca tury':d.deep?'1.3':d.dual?'0.8 + 0.7':'0.8'
 const scope={all:'solo i pary',solo:'solo',pairs:'pary',triples:'trójki'}
 const tail=d=>d.id.startsWith('desktop-')?['kolejka',scope[d.scope]||d.scope,kind(d),d.budget&&'budżet '+d.budget].filter(Boolean).join(' · ')
  :d.lines?.length?'linie '+d.lines.length:'bez linii'
 // Talia zapisana w edytorze jako nielegalna: oznaczenie „⚠ nielegalna w Genesys (21.12.2026)” w każdym wyborze talii.
 const mark=d=>d.illegal?.label?' · ⚠ '+d.illegal.label:''
 return new Map(list.map(d=>[d.id,(count.get(d.title)>1?d.title+' · '+tail(d):d.title)+mark(d)]))
}
