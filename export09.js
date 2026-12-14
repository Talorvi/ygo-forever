import {readFileSync,writeFileSync} from 'node:fs'
import {guideText,handCsv,labCsv,cardSignals,pairedHands,tallyHands} from './studio-lab-data.js'
import {parse} from './cards.js'
const seed=JSON.parse(readFileSync('studio-seed.json'))
const study=JSON.parse(readFileSync('sample09.json'))
const decks=[seed.deck,parse(study.other)]
writeFileSync('guide09.md',guideText(seed))
writeFileSync('hands09.csv',handCsv({...study,cards:seed.cards}))
const pct=x=>x==null?'':+(x*100).toFixed(2)
writeFileSync('cards09.csv',labCsv([['Wariant','Karta','Kopie','Rozdania z kartą','Cel z kartą (%)','Cel bez karty (%)','Różnica (pp.)','Wybór z talii w udanych próbach','Kilka kopii w ręce','2+ vs 1 (pp.)','Sygnały'],
 ...study.rows.flatMap((rows,i)=>cardSignals(decks[i].main,rows).map(s=>[i?'B':'A',seed.cards[s.id].name,s.copies,s.n,pct(s.withRate),pct(s.withoutRate),pct(s.diff),s.fetched,s.multiple,pct(s.duplicate),s.flags.join(' • ')]))]))
console.log(study.rows.map(tallyHands),pairedHands(...study.rows))
