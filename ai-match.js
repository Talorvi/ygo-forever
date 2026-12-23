// Mecz dwóch wersji AI: wspólna bramka dla zmian w sile gry. Te same ziarna grane dwa razy z zamienionymi stronami.
// node ai-match.js --x '{"fair":true}' --y '{"fair":false}' [--seeds 10] [--seed 9000001] [--threads 8] [--level normal] [--clock] [--pairs a:b,c:d] [--limit 600] [--out plik.jsonl]
// x i y: opcje jednej strony (SIDE: fair, reuse, level, wary, scan …); opcja, której strona nie podaje, ma wartość domyślną, nigdy tę z drugiej strony. Dodatkowo:
//   root: katalog innej wersji kodu, z której pochodzą decyzje tej strony (jej simulator.js musi eksportować createBrain); stół zostaje z tej wersji.
// Biblioteki linii: gotowe z presets/, takie jak dostaje AI w aplikacji. Bez --clock przeszukiwania kończy limit rozgrywek, więc mecz jest powtarzalny
// i mierzy jakość decyzji przy tej samej liczbie prób; z --clock liczy się też szybkość, a wynik zależy od obciążenia maszyny.
// Liczba wątków i skrót kodu, talii i bazy kart (codeHash) są częścią ustawień meczu: wznowienie po ich zmianie jest odrzucane.
// --limit: ile sekund może trwać jedna gra. Silnik potrafi utknąć w skrypcie karty; taka gra jest przerywana i jej para nie wchodzi do wyniku.
import {readFileSync,readdirSync,appendFileSync,existsSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {resolve,dirname,relative} from 'node:path'
import {pathToFileURL,fileURLToPath} from 'node:url'
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads'
import {OcgMessageType as M} from 'ocgcore-wasm'
import {card} from './cards.js'
import {readDeck} from './selfplay.js'
import {createTraining} from './simulator.js'
import {freshCore,spareCores} from './engine.js'
import {LEVELS} from './sim-ai.js'
import {matchStats} from './report.js'
import {lineRate} from './line-facts.js'
import {isBattleLine,isRivalLine,isEndLine,isWinLine} from './manual-data.js'

export const PAIRS=[['branded','branded'],['toon','branded'],['ars-magna','cyber-dragon'],['unchained','cyber-dragon'],['skull-servant','memento'],['cyber-dragon','skull-servant']]
export const MIN_PAIRS=5,MATCH_TURNS=40,GAME_SECONDS=600
// Opcje jednej strony i ich wartości domyślne. Obie strony dostają zawsze komplet, bo createTraining daje drugiemu AI brakujące opcje pierwszego.
export const SIDE={fair:true,reuse:true,wary:true,whole:true,endPhase:true,scan:true,strategy:'auto',baseline:false,previous:false,guard:false,learned:null,learn:1,explore:null}
export function sideOptions(o,level){
  const {root,...given}=o,odd=Object.keys(given).filter(k=>k!=='level'&&!Object.hasOwn(SIDE,k))
  if(odd.length)throw Error('Nieznana opcja strony: '+odd.join(', '))
  if(given.level!=null&&!LEVELS[given.level])throw Error('Nieznany poziom: '+given.level)
  return {level,...SIDE,...given}
}
const here=f=>fileURLToPath(new URL(f,import.meta.url))
export const presetDeck=id=>readDeck(here(id+'.ydk'))
export function presetLibrary(id){
  return JSON.parse(readFileSync(here('presets/'+id+'.lines.json'),'utf8')).lines
    .filter(l=>l.picks?.length&&l.opening?.length&&!isBattleLine(l)&&!isRivalLine(l))
    .map(l=>({key:l.key,opening:l.opening,picks:l.picks,score:lineRate(l,card),...(l.source?{source:l.source}:{}),...(isEndLine(l)?{end:l.end}:{}),...(isWinLine(l)?{win:true}:{})}))
}
// Skrót całej gry: wszystkie komunikaty stołu. Sąsiednie podpowiedzi (PLAYER_HINT, CARD_HINT) są sortowane: silnik zdejmuje je
// w kolejności adresów pamięci, więc ich kolejność nic nie mówi o przebiegu gry.
export function gameHash(){
  const h=createHash('md5'),text=m=>JSON.stringify(m,(k,v)=>typeof v==='bigint'?String(v):v)
  return {
    feed(messages){
      let hints=[]
      const flush=()=>{for(const x of hints.sort())h.update(x);hints=[]}
      for(const m of messages){
        if(m.type===M.PLAYER_HINT||m.type===M.CARD_HINT)hints.push(text(m))
        else{flush();h.update(text(m))}
      }
      flush()
    },
    get:()=>h.digest('hex')
  }
}
// Jedna gra. xSide: którą talią gra x ('a' to talia pierwsza z pary). Zaczyna strona a przy parzystym ziarnie, więc po zamianie stron x ma drugi start.
export function playMatchGame({pair:[a,b],seed,xSide,x,y,brains={},level='normal',clock=false,turns=MATCH_TURNS,deck=presetDeck,library=presetLibrary}){
  freshCore()
  const option=side=>({...sideOptions(side==='x'?x:y,level),...(brains[side]?{brain:brains[side]}:{})})
  const hash=gameHash(),start=Date.now(),A=xSide==='a'?'x':'y',B=A==='x'?'y':'x'
  const mine=option(A),other=option(B)
  const game=createTraining({ai:deck(a),player:deck(b),seed,library:library(a),turns,first:seed%2===0?'ai':'player',shuffle:2,untimed:!clock,...mine,
    rival:{library:library(b),...other},watch:hash.feed})
  try{
    let state=game.begin()
    if(state.status==='ready')state=game.step()
    const info=game.info(),stopped=state.status!=='handed'||!!state.issue
    const who=stopped?null:info.winner===0?A:info.winner===1?B:'draw'
    const {forks}=game.stats()
    return {pair:[a,b],seed,xSide,winner:who,turn:info.turn,...(stopped?{issue:state.issue??state.status}:{}),...(!stopped&&info.winner!==0&&info.winner!==1&&info.winner!==2?{limit:true}:{}),
      ...(forks.lost?{lost:forks.lost}:{}),hash:hash.get(),ms:Date.now()-start}
  }finally{game.close()}
}
// Skrót wszystkiego, od czego zależy przebieg gry: moduły (idąc po importach), talie i biblioteki linii, baza i skrypty kart.
export function codeHash(roots,decks){
  const h=createHash('md5'),read=new Set(),base=here('.')
  const add=(name,data)=>h.update(name+'\0').update(data).update('\0')
  function module(root,file){
    if(read.has(file)||!existsSync(file))return
    read.add(file)
    const text=readFileSync(file,'utf8')
    add(relative(root,file),text)
    for(const [,next] of text.matchAll(/(?:from|import)\s*\(?\s*['"](\.[^'"]+)['"]/g))module(root,resolve(dirname(file),next))
  }
  module(base,here('ai-match.js'))
  for(const root of roots)module(root,resolve(root,'simulator.js'))
  add('ocgcore-wasm',readFileSync(here('node_modules/ocgcore-wasm/package.json')))
  for(const id of [...new Set(decks)].sort())for(const f of [id+'.ydk','presets/'+id+'.lines.json'])if(existsSync(here(f)))add(f,readFileSync(here(f)))
  for(const dir of ['data/db','data/tcg','data/lists','data/scripts'])if(existsSync(here(dir)))for(const f of readdirSync(here(dir),{recursive:true,withFileTypes:true}).filter(f=>f.isFile()).map(f=>resolve(f.parentPath,f.name)).sort())add(relative(base,f),readFileSync(f))
  return h.digest('hex')
}
const keyOf=g=>[...g.pair,g.seed,g.xSide].join(':')
export function readMatch(file){
  if(!existsSync(file))return {setup:null,games:[]}
  const rows=readFileSync(file,'utf8').split('\n').flatMap(l=>{try{return l.trim()?[JSON.parse(l)]:[]}catch{return []}})
  return {setup:rows.find(r=>r.setup)?.setup??null,games:rows.filter(r=>r.pair)}
}
export function runMatch({pairs=PAIRS,seeds,threads,file,setup,onGame,onResume}){
  const old=readMatch(file)
  if(old.setup&&JSON.stringify(old.setup)!==JSON.stringify(setup))throw Error('Plik '+file+' zawiera mecz z innymi ustawieniami albo innego kodu ('+Object.keys({...old.setup,...setup}).filter(k=>JSON.stringify(old.setup[k])!==JSON.stringify(setup[k])).join(', ')+'). Podaj inny --out.')
  // Urwany ostatni wiersz (przerwany zapis) znika przy wznowieniu.
  writeFileSync(file,[{setup},...old.games].map(r=>JSON.stringify(r)+'\n').join(''))
  const have=new Set(old.games.map(keyOf)),jobs=[]
  for(const seed of seeds)for(const pair of pairs)for(const xSide of ['a','b'])if(!have.has(keyOf({pair,seed,xSide})))jobs.push({pair,seed,xSide})
  const total=jobs.length
  if(old.games.length)onResume?.(old.games.length)
  let done=0
  return new Promise((ok,fail)=>{
    let alive=Math.min(threads,total)
    if(!alive)return ok(readMatch(file).games)
    const workers=new Set(),save=row=>{appendFileSync(file,JSON.stringify(row)+'\n');onGame?.(row,++done,total)}
    // Czas gry liczy się od pierwszego kroku wątku (ready), więc nie obejmuje wczytania modułów.
    function start(){
      const w=new Worker(new URL(import.meta.url),{workerData:{match:true,...setup}})
      let job=null,timer=null
      const next=()=>{
        clearTimeout(timer)
        job=jobs.shift()??null
        if(!job)return w.terminate()
        const mine=job
        w.postMessage(mine)
        // Utknięta gra: wątek stoi w silniku i nie odpowie, więc zastępuje go nowy.
        timer=setTimeout(()=>{
          job=null
          w.terminate()
          save({...mine,winner:null,issue:'timeout'})
          if(jobs.length){alive++;start()}
        },(setup.limit??GAME_SECONDS)*1000)
      }
      workers.add(w)
      w.on('message',row=>{
        if(row==='ready')return next()
        if(!job)return
        save(row);next()
      })
      w.on('error',e=>{clearTimeout(timer);for(const o of workers)o.terminate();fail(e)})
      w.on('exit',()=>{clearTimeout(timer);workers.delete(w);if(--alive===0)ok(readMatch(file).games)})
    }
    for(let i=alive;i>0;i--)start()
  })
}
export function formatMatch(s,setup){
  const pct=v=>(100*v).toFixed(1)+'%',ci=r=>r.ci?pct(r.ci[0])+' … '+pct(r.ci[1]):'brak przedziału (jedna para)'
  return ['x: '+JSON.stringify(setup.x),'y: '+JSON.stringify(setup.y),'poziom '+setup.level+' • wątki '+setup.threads+' • '+(setup.clock?'z zegarem':'bez zegara'),
    ...s.pairings.map(r=>r.name.padEnd(28)+' pary '+String(r.n).padStart(4)+' • wynik x '+pct(r.mean).padStart(6)+' • 95% '+ci(r)),
    'RAZEM'.padEnd(28)+' pary '+String(s.all.n).padStart(4)+' • wynik x '+(s.all.n?pct(s.all.mean).padStart(6)+' • 95% '+ci(s.all):'brak'),
    'gry '+s.games+' • limit tur '+s.limits+' • przerwane '+s.stopped+(s.timeouts?' (w tym limit czasu gry '+s.timeouts+')':'')+' • pary bez kompletu '+s.incomplete+' • pary z różnym przebiegiem '+s.changed+' z '+s.all.n+(s.lost?' • próby bez świata planu '+s.lost:'')].join('\n')
}
function options(argv){
  const out={}
  for(let i=0;i<argv.length;i++){
    if(!argv[i].startsWith('--'))throw Error('Nieznany argument: '+argv[i])
    const k=argv[i].slice(2)
    if(k==='clock'){out.clock=true;continue}
    if(!['x','y','seeds','seed','threads','level','pairs','limit','out'].includes(k))throw Error('Nieznana opcja: --'+k)
    if(i+1>=argv.length)throw Error('Brak wartości dla --'+k)
    out[k]=argv[++i]
  }
  return out
}
const int=(v,name,min,max)=>{const n=Number(v);if(!Number.isSafeInteger(n)||n<min||n>max)throw Error('Nieprawidłowa wartość '+name+': '+v);return n}
async function main(){
  const o=options(process.argv.slice(2))
  if(!o.x||!o.y)throw Error('Podaj --x i --y (opcje obu wersji jako JSON).')
  const pairs=o.pairs?o.pairs.split(',').map(p=>p.split(':')):PAIRS,level=o.level??'normal'
  if(pairs.length<MIN_PAIRS)console.log('Uwaga: mniej niż '+MIN_PAIRS+' zestawień talii; taki wynik nie rozstrzyga o zmianie.')
  if(!LEVELS[level])throw Error('Nieznany poziom: '+level)
  const side=text=>{const v=JSON.parse(text);sideOptions(v,level);return v.root?{...v,root:resolve(v.root)}:v}
  const threads=int(o.threads??8,'--threads',1,64),from=int(o.seed??9000001,'--seed',0,0xffffffff),count=int(o.seeds??10,'--seeds',1,100000)
  const x=side(o.x),y=side(o.y),limit=int(o.limit??GAME_SECONDS,'--limit',1,86400)
  const setup={x,y,level,threads,clock:!!o.clock,limit,code:codeHash([x.root,y.root].filter(Boolean),pairs.flat())},file=resolve(o.out??'ai-match.jsonl')
  const start=Date.now()
  let last=0
  const games=await runMatch({pairs,seeds:Array.from({length:count},(_,i)=>from+i),threads,file,setup,onResume:n=>console.log('Wznowienie: '+n+' gier z pliku '+file),onGame(g,done,total){
    if(done===total||Date.now()-last>30000){last=Date.now();console.log(done+'/'+total+' gier • '+Math.round((Date.now()-start)/1000)+' s')}
  }})
  console.log(formatMatch(matchStats(games),setup)+'\nplik '+file)
}
if(!isMainThread&&workerData?.match){
  await spareCores(2)
  const brains={}
  for(const s of ['x','y'])if(workerData[s].root){
    // Decyzje z innej wersji: jej moduły czytają dane względem katalogu roboczego, ten sam co tutaj.
    const m=await import(pathToFileURL(resolve(workerData[s].root,'simulator.js')).href)
    if(!m.createBrain)throw Error(workerData[s].root+'/simulator.js nie eksportuje createBrain')
    brains[s]=m.createBrain
  }
  parentPort.on('message',job=>{
    let row
    try{row=playMatchGame({...job,...workerData,brains})}
    catch(e){row={...job,winner:null,issue:'crash',fault:String(e?.stack??e).split('\n').slice(0,3).join(' | ')}}
    parentPort.postMessage(row)
  })
  parentPort.postMessage('ready')
}else if(isMainThread&&process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))main().catch(e=>{console.error('Błąd:',e.message);process.exit(1)})
