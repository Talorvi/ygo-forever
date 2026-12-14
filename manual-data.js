// Dane linii wprowadzonej ręcznie, wspólne dla strony i testów. Bez silnika i bez DOM.
// Pochodzenie linii: tags zawiera 'manual' (wprowadzona lub zaimportowana) albo 'variant' (wariant znaleziony wokół linii),
// a source opisuje szczegóły: {kind:'manual'|'import'|'variant', from: klucz linii źródłowej, why:'better'|'shorter'}.
export function lineOrigin(l){
 const s=l?.source
 if(!s)return ''
 if(s.kind==='variant')return s.why==='shorter'?'krótsza droga do pola linii ręcznej':'wariant z lepszym polem'
 return s.kind==='import'?'zaimportowana z pliku':'wprowadzona ręcznie'
}
export function isManual(l){return !!l?.tags?.includes('manual')}
// Plik linii do eksportu i importu: ręka, wybory i etykiety etapów do kontroli. Resztę odtwarza silnik.
export function lineFile(deck,l){
 return {app:'TCG Explorer',kind:'line',version:1,key:l.key,origin:lineOrigin(l)||'znaleziona przez solver',opening:l.opening,picks:l.picks,
   frames:l.frames.map(f=>({moves:f.moves})),deck:{main:deck.main,extra:deck.extra}}
}
// Linie ręczne talii w zwartej postaci dla zadania „Ranking linii” w kolejce.
export function manualBrief(lines,limit=12){
 return lines.filter(l=>isManual(l)&&l.picks).slice(0,limit).map(l=>({key:l.key,opening:l.opening,picks:l.picks,source:l.source}))
}
// Liczba kopii każdej karty Main Decku wolnych po odjęciu wybranej ręki.
export function handLeft(main,hand){
 const left=new Map()
 for(const id of main)left.set(id,(left.get(id)||0)+1)
 for(const id of hand)left.set(id,(left.get(id)||0)-1)
 return left
}
// Cofnięcie o jedną decyzję gracza: znika ona i wszystkie wybory wymuszone po niej.
export function undoPicks(state){
 let i=state.trail.length-1
 while(i>=0&&state.trail[i].forced)i--
 return state.picks.slice(0,Math.max(0,i))
}
