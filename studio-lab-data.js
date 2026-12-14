import {stepMarkdown} from './step-notes.js'
export function tallyHands(rows){
 const n=rows.length
 if(!n)throw Error('Brak prób')
 const hits=rows.filter(r=>r.hit).length,p=hits/n,z=1.959963984540054
 const den=1+z*z/n,center=(p+z*z/(2*n))/den
 const half=z*Math.sqrt((p*(1-p)+z*z/(4*n))/n)/den
 const unknown=rows.filter(r=>!r.hit&&r.issues.length).length
 const stalled=rows.filter(r=>r.stalled).length
 return {n,hits,p,lo:Math.max(0,center-half),hi:Math.min(1,center+half),
   unknown,stalled,miss:n-hits-unknown,warnings:rows.filter(r=>r.issues.length).length}
}
export function pairedHands(a,b){
 if(!a.length||a.length!==b.length||a.some((r,i)=>r.index!==b[i].index))throw Error('Niezgodne pary prób')
 const n=a.length
 let onlyA=0,onlyB=0,both=0
 for(let i=0;i<n;i++){
   if(a[i].hit&&b[i].hit)both++
   else if(a[i].hit)onlyA++
   else if(b[i].hit)onlyB++
 }
 const delta=(onlyB-onlyA)/n
 const half=onlyA+onlyB<10?null:1.96*Math.sqrt(Math.max(0,((onlyA+onlyB)/n-delta*delta)/(n-1)))
 return {onlyA,onlyB,both,neither:n-onlyA-onlyB-both,delta,half}
}
export function cardSignals(main,rows){
 const usable=rows.filter(r=>r.hit||!r.issues.length)
 return [...new Set(main)].map(id=>{
   const withCard=[],without=[],multi=[],single=[]
   let fetched=0
   for(const r of usable){
     if(r.hit&&r.fromDeck.includes(id))fetched++
     const n=r.hand.filter(k=>k===id).length
     if(n>=2)multi.push(r)
     if(n===1)single.push(r)
     ;(n?withCard:without).push(r)
   }
   const rate=arr=>arr.length?arr.filter(r=>r.hit).length/arr.length:null
   const gap=(a,b)=>a.length&&b.length?rate(a)-rate(b):null
   const diff=gap(withCard,without),duplicate=gap(multi,single)
   const flags=[]
   if(Math.min(withCard.length,without.length)<15)flags.push('Mała próba')
   else if(diff<=-0.1)flags.push(fetched>=3?'Możliwy garnet':'Sprawdź otwarcia')
   if(Math.min(multi.length,single.length)>=10&&duplicate<=-0.1)flags.push('Sprawdź kopie')
   return {id,copies:main.filter(k=>k===id).length,n:withCard.length,withRate:rate(withCard),withoutRate:rate(without),
    diff,multiple:multi.length,duplicate,fetched,flags}
 }).sort((a,b)=>(a.diff??2)-(b.diff??2)||a.id-b.id)
}
export function labCsv(table){
 const cell=x=>{
   let value=String(x??'')
   if(typeof x==='string'&&/^[\s]*[=+@-]/.test(value))value="'"+value
   return '"'+value.replaceAll('"','""')+'"'
 }
 return '\uFEFF'+table.map(row=>row.map(cell).join(';')).join('\r\n')+'\r\n'
}
export function handCsv(study){
 const {config,rows,cards}=study
 const list=ids=>ids.map(id=>cards[id]?.name||'#'+id).join(' + ')
 const goal=config.goal
 const description=goal.type==='extra'?'Odkryty potwór z Extra Decku':goal.type==='field'?goal.keys.join(' '):list([goal.id])+(goal.set?' (zakryta)':' (odkryta)')
 return labCsv([['Wariant','Próba','Ziarno','Budżet','Cel','Ręka','Wynik','Przebiegi','Pole','Zakryte','Wybrane z talii','Decyzje','Ostrzeżenia'],
  ...rows.flatMap((set,i)=>set.map(r=>[i?'B':'A',r.index+1,config.seed,config.budget,description,list(r.hand),
   r.hit?'Potwierdzono':r.issues.length?'Niepełna próba':r.stalled?'Bez rozwinięcia':'Brak celu w limicie',
   r.runs,r.hit?list([...r.end.monsters,...r.end.spells]):'',r.hit?list(r.end.facedown):'',r.hit?list(r.fromDeck):'',
   r.moves?.map((ms,j)=>(j+1)+'. '+ms.join(' • ')).join(' → '),r.issues.join(' • ')]))])
}
export function guideRows(data){
 const rows=data.lines.filter(l=>l.frames.length>1&&l.frames.at(-1).monsters.length+l.frames.at(-1).spells.length)
 const viable=l=>l.frames.length>=3&&l.frames.some(f=>f.moves.some(m=>/^(Aktywuj|Special Summon)/.test(m)))
 const score=l=>{
   const b=l.frames.at(-1)
   return 4*Number(b.monsters.some(id=>data.deck.extra.includes(id)))+b.monsters.length+b.spells.length
 }
 const picked=new Set(),sections=[]
 function section(title,source,order,limit){
   const lines=[]
   for(const l of source.sort(order)){
     if(picked.has(l.opening.join()))continue
     lines.push(l);picked.add(l.opening.join())
     if(lines.length===limit)break
   }
   if(lines.length)sections.push({title,lines})
 }
 const short=(a,b)=>a.frames.length-b.frames.length||score(b)-score(a)
 const useful=(a,b)=>score(b)-score(a)||short(a,b)
 const developed=l=>Number(l.frames.at(-1).monsters.length+l.frames.at(-1).spells.length>=2)
 section('Krótkie otwarcia solo',rows.filter(l=>viable(l)&&l.opening.length===1),(a,b)=>developed(b)-developed(a)||short(a,b),3)
 section('Pary z możliwą synergią',rows.filter(l=>viable(l)&&l.comparison?.kind==='candidate'),useful,3)
 section('Zasoby na następną turę',rows.filter(l=>viable(l)&&l.next?.options>0),(a,b)=>b.next.options-a.next.options||short(a,b),2)
 section('Pozostałe otwarcia',rows.slice(),useful,2)
 return sections
}
export function guideText(data){
 const names=ids=>ids.map(id=>data.cards[id]?.name||'#'+id).join(' + ')||'—'
 const text=['# '+data.title,'','TCG • pierwszy gracz • Main Phase 1 • ręka minimalna','',
  'Wybór z zapisanych linii dla różnych otwarć. Liczba opcji w trzeciej turze zakłada pas przeciwnika i ustaloną kolejność talii. Pary z możliwą synergią wymagają dalszej weryfikacji.','']
 for(const section of guideRows(data)){
   text.push('## '+section.title,'')
   for(const l of section.lines){
     const f=l.frames.at(-1)
     text.push('### '+names(l.opening),'','Pole po sekwencji • '+names([...f.monsters,...f.spells]))
     if(f.facedown.length)text.push('Zakryte • '+names(f.facedown))
     text.push('')
     text.push(...stepMarkdown(l.frames.slice(0,-1),id=>data.cards[id]))
     text.push('','Ręka po combo • '+names(f.hand))
     if(l.next?.actions)text.push('Tura 3 • liczba opcji '+l.next.options+' · aktywacje • '+names(l.next.actions.effects))
     text.push('')
   }
 }
 return text.join('\n')
}
