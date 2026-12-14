export function trialTable(line,{report,defense},name){
 const p=report.policy
 const orderName=order=>order.map(name).join(' → ')
 const rows=[]
 const add=(...cols)=>rows.push([line.key,line.opening.map(name).join(' + '),...cols])
 for(const g of report.groups){
   const config=[p.budget,p.cap,p.second,p.last?'ostatni':'pierwszy',p.sameChain?'tak':'nie']
   const prefix=['combo',orderName(g.order),...config]
   if(!g.rows.length)add(...prefix,g.windows,...Array(8).fill(''),g.issue||'Brak okna')
   for(const r of g.rows){
     const x=r.result
     add(...prefix,g.windows,r.number,r.when,r.runs,x?.played.length,x?.kept,x?.goal,
       x?.draws,x?.log.join(' | '),r.issues.join(' | '))
   }
 }
 for(const g of defense){
   for(const [label,x] of [['bez reakcji',g.control],['obrona',g.best],['najwięcej kart',g.preserved]]){
     const moves=x?.events.map(e=>name(e.spell)+' → '+(e.unavailable?'niedostępne':e.reply?
       name(e.reply)+(e.negated?' (negacja)':e.disabled?' (efekt wyłączony)':'')+' • różnica '+e.saved:'pas')).join(' | ')
     add(label,orderName(g.order),'','','','','','','','',g.verified,x?.independent,x?.kept,x?.goal,'',moves,g.issues.join(' | '))
     if(!x)break
   }
 }
 return rows
}
export function trialHeader(){
 return ['Linia','Otwarcie','Próba','Kolejność','Budżet','Limit okien','Kolejne okno','Cel','Wspólny łańcuch dozwolony','Dostępne okna','Okno','Moment','Przebiegi / warianty obrony','Aktywacje rywala / źródła obrony','Zgodne karty','Cel pola','Dobrania rywala','Przebieg','Uwagi']
}
