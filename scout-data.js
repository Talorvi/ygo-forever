// Model archetypu talii rywala: wiedza „jak ta talia gra” z jej biblioteki linii (otwarcia, oceny pól końcowych, karty aktywowane
// w liniach) i choke pointów z rankingu linii. Model NIE zawiera listy talii ani niczego o bieżącej grze: to wiedza o archetypie,
// jaką ma człowiek znający meta. O tym, co rywal trzyma w ręce, mówi wyłącznie silnik (karty jawne).
// Bez importów i bez node:*: plik trafia w całości do strony (studio-build.js) i do workera.

// Karty, których efekty linia aktywuje (notatki kroków: aktywacja, dołączenie do łańcucha, zgoda na efekt), w kolejności pierwszej
// aktywacji. Samo przywołanie albo użycie karty jako materiału nie jest aktywacją, więc blokada nazwy go nie zatrzyma.
// Zapis bez notatek: karty otwarcia.
export function lineActs(line){
  const acts=new Set()
  let noted=false
  for(const f of line.frames||[])for(const n of f.notes||[]){
    noted=true
    if(!n?.c)continue
    if(n.k==='a'||n.k==='j'||n.k==='y'&&n.a!==0)acts.add(n.c)
  }
  return noted?[...acts]:[...new Set(line.opening)]
}
// lines: biblioteka linii talii rywala ({opening, score, frames?}); rate(line): ocena pola końcowego (domyślnie score);
// chokes: choke pointy z rankingu linii talii (insightReport(...).chokes: {id, lines, tests, misses}) albo null.
// Wynik: {v, lines:[{o: otwarcie, s: ocena, a: karty aktywowane}], chokes:{kod:[próby bez pola, wszystkie próby]}} albo null.
export function scoutModel(lines,{rate=null,chokes=null}={}){
  const out={v:1,lines:[],chokes:{}}
  for(const l of Array.isArray(lines)?lines:[]){
    if(!Array.isArray(l?.opening)||!l.opening.length||l.opening.length>6||l.battle!=null||l.rival!=null)continue
    const s=Number(rate?rate(l):l.score)
    out.lines.push({o:l.opening.slice(),s:Number.isFinite(s)?s:0,a:lineActs(l)})
  }
  for(const c of Array.isArray(chokes)?chokes:[]){
    if(!c?.id||!(c.tests>0))continue
    const x=out.chokes[c.id]??=[0,0]
    x[0]+=c.misses||0;x[1]+=c.tests
  }
  return out.lines.length?out:null
}
// Model przysłany z zewnątrz (strona → worker): tylko pola modelu, same liczby, ograniczone rozmiary. Wszystko inne odpada.
export function scoutClean(model){
  if(!model||typeof model!=='object'||!Array.isArray(model.lines))return null
  const code=x=>Number.isSafeInteger(x)&&x>0,out={v:1,lines:[],chokes:{}}
  for(const l of model.lines.slice(0,5000)){
    if(!Array.isArray(l?.o)||!l.o.length||l.o.length>6||!l.o.every(code)||!Array.isArray(l.a))continue
    out.lines.push({o:l.o.slice(),s:Number.isFinite(l.s)?l.s:0,a:l.a.filter(code).slice(0,60)})
  }
  for(const [id,x] of Object.entries(model.chokes&&typeof model.chokes==='object'?model.chokes:{}).slice(0,500)){
    if(!code(Number(id))||!Array.isArray(x)||!(x[1]>0)||!(x[0]>=0))continue
    out.chokes[id]=[Math.min(x[0],x[1]),x[1]]
  }
  return out.lines.length?out:null
}
