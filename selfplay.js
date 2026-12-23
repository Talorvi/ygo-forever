// Self-play: wiele pojedynków AI kontra AI równolegle (worker_threads), zapis jednej gry na wiersz JSONL poza repo.
// npm run selfplay -- --deck A.ydk [--rival B.ydk] --games N --threads T --seed S [--level fast] [--out katalog]
// Powtarzalność: tasowanie w wersji 2, tryb untimed (przeszukiwania kończy limit rozgrywek i decyzji, nie zegar),
// gra zależy tylko od ziarna i ustawień, więc wynik nie zależy od liczby wątków ani obciążenia maszyny.
// Ukryta informacja: AI gra jak w treningu (nie widzi ręki ani zakrytych kart rywala); zapis z rękami obu stron powstaje
// po fakcie z obserwatora watch i nie wraca do żadnego AI.
import {readFileSync,writeFileSync,appendFileSync,existsSync,mkdirSync,renameSync} from 'node:fs'
import {join,basename,resolve} from 'node:path'
import {homedir,availableParallelism} from 'node:os'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import {Worker,isMainThread} from 'node:worker_threads'
import {OcgMessageType as M} from 'ocgcore-wasm'
import {parse} from './cards.js'
import {createTraining} from './simulator.js'
import {freshCore} from './engine.js'
import {LEVELS} from './sim-ai.js'
import {TURN_LIMIT,libraryFor,ownLibrary} from './sim-duel.js'
import {boardRecord} from './learn.js'
import {readReport} from './report.js'

// Wersja 2 wiersza: pole pick (wybór linii w pierwszej własnej turze każdej strony). Wiersze wersji 1 raport czyta dalej (bez tabeli wyborów).
export const FORMAT=2,FORMATS=[1,2],SHUFFLE_VERSION=2
const SIDES=['a','b']
// Katalog danych aplikacji jak w desktop.js (TCG_HOME albo katalog danych użytkownika), podkatalog selfplay.
export function dataDir(env=process.env){
  return join(env.TCG_HOME||join(env.LOCALAPPDATA||env.XDG_DATA_HOME||join(homedir(),'.local','share'),'TCG-Explorer'),'selfplay')
}
export function readDeck(file){
  const deck=parse(readFileSync(file,'utf8'))
  if(deck.main.length<40)throw Error('Talia '+file+' ma '+deck.main.length+' kart w Main Decku (potrzeba co najmniej 40).')
  return {name:basename(file).replace(/\.ydk$/i,''),main:deck.main,extra:deck.extra,problems:deck.problems??[]}
}
// Lista własnych combo talii (plik listy combo JSON z aplikacji): podana jawnie albo <talia>-combos.json obok pliku YDK.
// null: brak pliku. Odcisk listy idzie do meta.json, żeby wznowienie grało na tej samej bibliotece.
export function readCombos(deckFile,file=null){
  const f=file??deckFile.replace(/\.ydk$/i,'')+'-combos.json'
  if(!existsSync(f)){if(file)throw Error('Brak pliku listy combo: '+file);return null}
  const text=readFileSync(f,'utf8')
  return {file:f,list:JSON.parse(text),hash:createHash('sha256').update(text).digest('hex').slice(0,12)}
}
// Odcisk talii: kolejność kart w pliku nie ma znaczenia (talia i tak jest tasowana).
export function deckHash(deck){
  return createHash('sha256').update(JSON.stringify([deck.main.slice().sort((x,y)=>x-y),deck.extra.slice().sort((x,y)=>x-y)])).digest('hex').slice(0,12)
}
export const firstOf=seed=>seed%2===0?'a':'b'
// Która strona gra bez korzystania z jawnej ręki rywala (scan:false): a, b, obie albo na przemian niezależnie od startu (ziarna 4k…4k+3: b, b, a, a).
export const SCAN_SIDES=['a','b','both','alt']
export function scanOffOf(side,seed){
  if(side==='alt')return Math.floor(seed/2)%2===0?'b':'a'
  return side==='both'?'ab':side
}
// Która strona gra z raportem (learned): a, b, obie albo na przemian niezależnie od startu (ziarna 4k…4k+3: a, a, b, b).
export const LEARNED_SIDES=['a','b','both','alt']
export function learnedOf(side,seed){
  if(side==='alt')return Math.floor(seed/2)%2===0?'a':'b'
  return side==='both'?'ab':side
}
// Efekt z opisu łańcucha: opis Stringid(kod, n) = kod·2^20 + n, więc n to numer efektu karty; inny opis zostaje jako tekst.
function effectOf(code,description){
  const d=BigInt(description??0)
  if(d===0n)return null
  return d>>20n===BigInt(code)?Number(d&0xfffffn):String(d)
}
const sideBoard=snap=>boardRecord(snap)
// Jedna gra: strona a = talia A (w treningu „AI”, strona 0), strona b = talia B (drugie AI). Zaczyna a przy parzystym ziarnie.
// learned: raport talii (wersja ≥ 2) dla AI (createTraining learned), learn: 1 (dodatek do oceny, etap 3) albo 2 (tabela wyboru linii),
// learnedSide: LEARNED_SIDES (strona z opcjami learned i guard); wiersz dostaje wtedy pole learned / guard. explore: {p, n} dla obu stron
// (dane do tabeli wyboru linii). guard: model ryzyka OTK (createTraining guard) po stronie learnedSide.
// scanOff: strona (SCAN_SIDES) grająca BEZ korzystania z jawnej ręki rywala (createTraining scan:false; do porównań), wiersz dostaje wtedy pole scanOff.
// scout: {a, b} modele archetypu talii A i B (scout-data.js scoutModel) dla AI drugiej strony; bez nich model powstaje z biblioteki rywala.
// Gdy któreś AI widziało jawną rękę rywala albo deklarowało nazwę, wiersz ma pole scan: liczniki i deklaracje [tura, własna tura, kod, jawne karty ręki].
export function playSelfGame({a,b,libA,libB,level='fast',seed,turns=TURN_LIMIT,reuse=true,learned=null,learnedSide='both',learn=2,explore=null,guard=false,scanOff=null,scout=null}){
  const first=firstOf(seed),lp=[8000,8000],log=[],taught=learned||guard?learnedOf(learnedSide,seed):'',blind=scanOff?scanOffOf(scanOff,seed):''
  // Raport działa tylko dla strony grającej talią, której dotyczy.
  const fits=deck=>learned&&learned.deck?.hash===deckHash(deck)?learned:null
  let hands=null,cur=null
  // Czysty silnik: gra nie zależy od gier zagranych wcześniej w tym wątku, a więc i od liczby wątków.
  freshCore()
  const close=snap=>{
    if(!cur)return
    cur.lp=lp.slice()
    if(snap)cur.board={a:sideBoard(snap(0)),b:sideBoard(snap(1))}
    log.push(cur);cur=null
  }
  const watch=(messages,snap)=>{
    for(const m of messages){
      if(m.type===M.NEW_TURN){
        hands??={a:snap(0).hand,b:snap(1).hand}
        close(snap)
        if(log.length<turns)cur={t:log.length+1,p:SIDES[m.player],plays:[],dmg:[0,0],lines:[]}
        continue
      }
      if(m.type===M.DAMAGE&&cur)cur.dmg[m.player]+=m.amount
      if(m.type===M.DAMAGE||m.type===M.PAY_LPCOST)lp[m.player]=Math.max(0,lp[m.player]-m.amount)
      if(m.type===M.RECOVER)lp[m.player]+=m.amount
      if(m.type===M.LPUPDATE&&Number.isFinite(m.lp))lp[m.player]=m.lp
      if(!cur)continue
      if(m.type===M.CHAINING)cur.plays.push([SIDES[m.triggering_controller],'a',m.code,effectOf(m.code,m.description)])
      else if(m.type===M.SUMMONING)cur.plays.push([SIDES[m.controller],'n',m.code,null])
      else if(m.type===M.SPSUMMONING)cur.plays.push([SIDES[m.controller],'s',m.code,null])
      else if(m.type===M.FLIPSUMMONING)cur.plays.push([SIDES[m.controller],'f',m.code,null])
      else if(m.type===M.SET)cur.plays.push([SIDES[m.controller],'t',m.code,null])
    }
    if(messages.some(m=>m.type===M.WIN))close(snap)
  }
  const game=createTraining({ai:a,player:b,seed,library:libA,turns,first:first==='a'?'ai':'player',shuffle:SHUFFLE_VERSION,untimed:true,level,
    rival:{library:libB,learned:taught.includes('b')?fits(b):null,learn,explore,guard:guard&&taught.includes('b'),scan:!blind.includes('b'),...(scout?.a?{scout:scout.a}:{})},watch,reuse,learned:taught.includes('a')?fits(a):null,learn,explore,guard:guard&&taught.includes('a'),
    scan:!blind.includes('a'),...(scout?.b?{scout:scout.b}:{})})
  try{
    let state=game.begin()
    if(state.status==='ready')state=game.step()
    close(null)
    const info=game.info(),stopped=state.status!=='handed'||!!state.issue
    const lineOf=(s,l)=>({s,k:l.line?.key??null,...(l.plan?{plan:1}:{}),x:l.executed,n:l.total,end:l.end??null})
    for(const [s,list] of [['a',game.lines()],['b',game.rivalLines()]])for(const l of list){
      const t=log.find(x=>x.t===l.turn)
      if(t&&l.executed>0)t.lines.push(lineOf(s,l))
    }
    // pick: ręka w chwili wyboru (h), kandydaci [klucz linii, ocena AI] (c), wybór AI (a), zagrany (k), wielkość puli (n), wybór losowy (x).
    const {ai,rival}=game.picks()
    const stats=game.stats(),said=game.scans()
    const scanOf=(s,list)=>({flips:s.scanFlips,acts:s.scanActs,declares:s.scanDeclares,sights:s.scanSights,turns:s.scanTurns,said:list.map(x=>[x.turn,x.own?1:0,x.code,x.seen])})
    const scan=[stats.ai,stats.rival].some(s=>s.scanTurns||s.scanDeclares)?{a:scanOf(stats.ai,said.ai),b:scanOf(stats.rival,said.rival)}:null
    return {v:FORMAT,seed,first,hands,winner:stopped?null:info.winner===0?'a':info.winner===1?'b':info.winner===2?'draw':null,
      end:stopped?'stopped':info.end,issue:stopped?state.issue??state.status:null,turns:Math.min(info.turn,turns),lp:{a:info.lp[0],b:info.lp[1]},log,
      pick:{a:ai,b:rival},...(learned?{learned:taught}:{}),...(guard?{guard:taught}:{}),...(explore?{explore:explore.p}:{}),...(scanOff?{scanOff:blind}:{}),...(scan?{scan}:{})}
  }finally{game.close()}
}

// Wiersze pliku: ostatni niepełny wiersz (przerwany zapis) jest pomijany i usuwany przy wznawianiu.
export function readGames(file){
  if(!existsSync(file))return []
  const out=[]
  for(const line of readFileSync(file,'utf8').split('\n')){
    if(!line.trim())continue
    try{out.push(JSON.parse(line))}catch{}
  }
  return out
}
function rewrite(file,games){
  const tmp=file+'.tmp'
  writeFileSync(tmp,games.map(g=>JSON.stringify(g)+'\n').join(''))
  renameSync(tmp,file)
}
// Katalog przebiegu: meta.json (talie, poziom, biblioteki), library-a.json / library-b.json, games.jsonl, runs.jsonl (czasy).
// learned: {hash, side} raportu użytego przez AI (osobny katalog przebiegu).
export function runName(a,b,level,learned=null,explore=null,guard=null,combos=null,scanOff=null){
  const ha=deckHash(a),hb=deckHash(b)
  return (ha===hb&&a.name===b.name?a.name+'.'+ha+'-mirror-'+level:a.name+'.'+ha+'-vs-'+b.name+'.'+hb+'-'+level)+(learned?'-learned-'+learned.hash+'-'+learned.side+(learned.learn?'-v'+learned.learn:''):'')
    +(explore?'-explore-'+explore.p+'-'+explore.n:'')+(guard?'-guard-'+guard:'')+(combos?'-own-'+[combos.a,combos.b].map(x=>x||'0').join('-'):'')+(scanOff?'-scanoff-'+scanOff:'')
}
export const reportHash=report=>createHash('sha256').update(JSON.stringify(report)).digest('hex').slice(0,12)
export function prepare({a,b,level,turns=TURN_LIMIT,dir,learned=null,explore=null,guard=null,combos=null,scanOff=null}){
  mkdirSync(dir,{recursive:true})
  const metaFile=join(dir,'meta.json')
  const meta={format:'tcg-selfplay',version:FORMAT,deck:{name:a.name,hash:deckHash(a)},rival:{name:b.name,hash:deckHash(b)},level,turns,shuffle:SHUFFLE_VERSION,...(learned?{learned}:{}),...(explore?{explore}:{}),...(guard?{guard}:{}),
    ...(combos?{combos:{a:combos.a?.hash??null,b:combos.b?.hash??null}}:{}),...(scanOff?{scanOff}:{})}
  if(existsSync(metaFile)){
    if(JSON.stringify(JSON.parse(readFileSync(metaFile,'utf8')).combos??null)!==JSON.stringify(meta.combos??null))throw Error('Katalog '+dir+' zawiera przebieg z inną listą własnych combo. Podaj inny --out.')
    const old=JSON.parse(readFileSync(metaFile,'utf8'))
    if(JSON.stringify(old.learned??null)!==JSON.stringify(meta.learned??null))throw Error('Katalog '+dir+' zawiera przebieg z innym raportem learned. Podaj inny --out.')
    if((old.guard??null)!==(meta.guard??null))throw Error('Katalog '+dir+' zawiera przebieg z innym ustawieniem guard. Podaj inny --out.')
    if((old.scanOff??null)!==(meta.scanOff??null))throw Error('Katalog '+dir+' zawiera przebieg z innym ustawieniem scan-off. Podaj inny --out.')
    if(JSON.stringify(old.explore??null)!==JSON.stringify(meta.explore??null))throw Error('Katalog '+dir+' zawiera przebieg z innym ustawieniem explore. Podaj inny --out.')
    if(old.version!==meta.version&&FORMATS.includes(old.version))throw Error('Katalog '+dir+' zawiera wiersze w starym formacie (wersja '+old.version+', obecna '+FORMAT+'): raport je czyta, ale nowe gry trzeba zapisać w innym katalogu. Podaj inny --out.')
    for(const k of ['format','version','level','turns','shuffle'])if(old[k]!==meta[k])throw Error('Katalog '+dir+' zawiera przebieg z innym ustawieniem '+k+' ('+old[k]+' zamiast '+meta[k]+'). Podaj inny --out.')
    if(old.deck.hash!==meta.deck.hash||old.rival.hash!==meta.rival.hash)throw Error('Katalog '+dir+' zawiera przebieg innych talii. Podaj inny --out.')
  }
  else writeFileSync(metaFile,JSON.stringify(meta,null,1)+'\n')
  // Biblioteka linii liczona raz i zapisana: wznowienie gra na tych samych liniach, nawet gdy solver się zmieni.
  // Własne combo talii (combos.a / combos.b z readCombos) dołączone na równi z liniami solvera; odrzucone wpisy listy wypisane raz.
  const lib=(side,deck)=>{
    const f=join(dir,'library-'+side+'.json')
    if(existsSync(f))return JSON.parse(readFileSync(f,'utf8'))
    const own=combos?.[side]?ownLibrary(deck,combos[side].list):null
    for(const s of own?.skipped??[])console.log('Lista combo ('+deck.name+'): pominięto „'+s.label+'” • '+s.reason)
    const l=libraryFor(deck,own?.lines)
    writeFileSync(f,JSON.stringify(l)+'\n')
    return l
  }
  const libA=lib('a',a),libB=deckHash(a)===deckHash(b)&&(combos?.a?.hash??null)===(combos?.b?.hash??null)?libA:lib('b',b)
  return {meta,libA,libB,file:join(dir,'games.jsonl')}
}
// Gry równolegle. seeds: lista ziaren; gry z ziarnami już zapisanymi w pliku są pomijane (wznawianie).
// Po zagraniu wszystkich ziaren plik jest sortowany po ziarnie, więc to samo polecenie daje ten sam plik bajt w bajt.
export function runGames({a,b,libA,libB,level,turns=TURN_LIMIT,seeds,threads,file,onResult,learned=null,learnedSide='both',learn=2,explore=null,guard=false,scanOff=null,scout=null}){
  const all=readGames(file),have=new Set(all.map(g=>g.seed))
  if(all.length&&existsSync(file)&&readFileSync(file,'utf8').split('\n').filter(l=>l.trim()).length!==all.length)rewrite(file,all)
  const queue=seeds.filter(s=>!have.has(s)),total=queue.length
  let done=0,stop=null,workers=[]
  const promise=new Promise((resolve,reject)=>{
    if(!total)return resolve({played:0,skipped:seeds.length,interrupted:false})
    const n=Math.max(1,Math.min(threads,total))
    let alive=n,failed=null
    const finish=()=>{
      if(--alive>0)return
      if(failed)return reject(failed)
      const interrupted=!!stop
      if(!interrupted){
        const games=readGames(file),seen=new Set()
        rewrite(file,games.filter(g=>!seen.has(g.seed)&&seen.add(g.seed)).sort((x,y)=>x.seed-y.seed))
      }
      resolve({played:done,skipped:seeds.length-total,interrupted})
    }
    for(let i=0;i<n;i++){
      const w=new Worker(new URL('./selfplay-worker.js',import.meta.url),{workerData:{a,b,libA,libB,level,turns,learned,learnedSide,learn,explore,guard,scanOff,scout}})
      workers.push(w)
      let ended=false
      const end=()=>{if(!ended){ended=true;finish()}}
      const next=()=>{
        if(stop||!queue.length){w.terminate();return}
        w.postMessage(queue.shift())
      }
      w.on('message',({seed,line})=>{
        if(stop)return
        appendFileSync(file,line+'\n')
        done++
        onResult?.({seed,done,total})
        next()
      })
      w.on('error',e=>{failed??=e;stop??='error';for(const x of workers)x.terminate()})
      w.on('exit',end)
      next()
    }
  })
  return {promise,stop(){stop??='interrupt';for(const w of workers)w.terminate()}}
}

function args(argv){
  const out={},flags=new Set(['help','guard','no-combos'])
  for(let i=0;i<argv.length;i++){
    const k=argv[i]
    if(!k.startsWith('--'))throw Error('Nieznany argument: '+k)
    const name=k.slice(2)
    if(flags.has(name)){out[name]=true;continue}
    if(i+1>=argv.length)throw Error('Brak wartości dla '+k)
    out[name]=argv[++i]
  }
  return out
}
const int=(v,name,min,max)=>{
  const n=Number(v)
  if(!Number.isSafeInteger(n)||n<min||n>max)throw Error('Nieprawidłowa wartość '+name+': '+v)
  return n
}
const clock=s=>{s=Math.max(0,Math.round(s));return s>=3600?Math.floor(s/3600)+' h '+String(Math.floor(s%3600/60)).padStart(2,'0')+' min':s>=60?Math.floor(s/60)+' min '+String(s%60).padStart(2,'0')+' s':s+' s'}
async function main(){
  const o=args(process.argv.slice(2))
  if(o['no-combos']&&(o.combos||o['rival-combos']))throw Error('Podaj --no-combos albo --combos / --rival-combos, nie oba.')
  if(o.help||!o.deck){
    console.log('Użycie: npm run selfplay -- --deck A.ydk [--rival B.ydk] [--games 100] [--threads '+Math.max(1,availableParallelism()-2)+'] [--seed 1] [--level fast|normal|deep'+(LEVELS.selfplay?'|selfplay':'')+'] [--out katalog] [--learned raport.json [--learned-mode 1|2] [--learned-side '+LEARNED_SIDES.join('|')+']] [--scan-off '+SCAN_SIDES.join('|')+'] [--guard] [--side '+LEARNED_SIDES.join('|')+'] [--explore p [--explore-n 3]] [--combos A-combos.json] [--rival-combos B-combos.json] [--no-combos]')
    process.exit(o.help?0:1)
  }
  const a=readDeck(o.deck),b=o.rival?readDeck(o.rival):a
  for(const d of new Set([a,b]))for(const p of d.problems)console.log('Uwaga ('+d.name+'):',p)
  const games=int(o.games??100,'--games',1,10_000_000),seed=int(o.seed??1,'--seed',0,0xffffffff),threads=int(o.threads??Math.max(1,availableParallelism()-2),'--threads',1,256)
  if(seed+games-1>0xffffffff)throw Error('Ziarna wychodzą poza 0…4294967295.')
  const level=o.level??'fast'
  if(!LEVELS[level])throw Error('Nieznany poziom: '+level+' (dostępne: '+Object.keys(LEVELS).join(', ')+')')
  // --learned: AI korzysta z raportu talii (wersja 2; starszy jest odrzucany z komunikatem). Domyślnie obie strony.
  // --guard: model ryzyka OTK z informacji jawnych. --side (albo --learned-side): strona z opcjami learned i guard.
  const learned=o.learned?readReport(resolve(o.learned)):null,guard=!!o.guard,learnedSide=o.side??o['learned-side']??'both'
  if(o.side&&o['learned-side'])throw Error('Podaj --side albo --learned-side, nie oba.')
  if(!LEARNED_SIDES.includes(learnedSide))throw Error('Nieznana strona --side: '+learnedSide+' (dostępne: '+LEARNED_SIDES.join(', ')+')')
  if((o.side||o['learned-side'])&&!learned&&!guard)throw Error('--side bez --learned ani --guard')
  if(learned&&learned.deck?.hash!==deckHash(a)&&learned.deck?.hash!==deckHash(b))throw Error('Raport '+o.learned+' dotyczy innej talii ('+learned.deck?.name+', '+learned.deck?.hash+').')
  // --learned-mode: 2 (domyślnie) = tabela wyboru linii z raportu w wersji 3, 1 = dodatek do oceny pola i linii (etap 3).
  const learn=o['learned-mode']==null?2:int(o['learned-mode'],'--learned-mode',1,2)
  if(o['learned-mode']&&!learned)throw Error('--learned-mode bez --learned')
  if(learned&&learn===2&&!learned.choices?.learn)throw Error('Raport '+o.learned+' nie ma tabeli wyborów linii (wersja '+learned.version+'; potrzebna 3 z gier z --explore). Użyj --learned-mode 1 albo przebuduj raport.')
  // --explore p: w pierwszej własnej turze obu stron z prawdopodobieństwem p wybór losowy spośród --explore-n najlepszych linii (tylko self-play).
  const p=o.explore==null?null:Number(o.explore)
  if(p!=null&&!(p>=0&&p<=1))throw Error('Nieprawidłowa wartość --explore: '+o.explore+' (od 0 do 1)')
  if(o['explore-n']&&p==null)throw Error('--explore-n bez --explore')
  const explore=p==null?null:{p,n:int(o['explore-n']??3,'--explore-n',1,10)}
  const tag=learned?{hash:reportHash(learned),side:learnedSide,...(learn===1?{}:{learn})}:null
  // --scan-off: strona grająca bez korzystania z jawnej ręki rywala (bez aktywacji Mind Scan i wyboru nazwy według linii rywala); do porównań.
  const scanOff=o['scan-off']??null
  if(scanOff&&!SCAN_SIDES.includes(scanOff))throw Error('Nieznana strona --scan-off: '+scanOff+' (dostępne: '+SCAN_SIDES.join(', ')+')')
  // Własne combo (domyślnie <talia>-combos.json obok YDK, jak przełącznik „AI używa własnych combo” w treningu); --no-combos wyłącza.
  const ca=o['no-combos']?null:readCombos(o.deck,o.combos??null),cb=o['no-combos']?null:readCombos(o.rival??o.deck,o['rival-combos']??(o.rival?null:o.combos??null))
  const combos=ca||cb?{a:ca,b:cb}:null
  const dir=resolve(o.out??join(dataDir(),runName(a,b,level,tag,explore,guard?learnedSide:null,combos&&{a:ca?.hash,b:cb?.hash},scanOff)))
  const {libA,libB,file}=prepare({a,b,level,dir,learned:tag,explore,guard:guard?learnedSide:null,combos,scanOff})
  for(const [d,c] of [[a,ca],[b,cb]])if(c&&(d===a||b!==a))console.log('Własne combo ('+d.name+'):',c.file)
  const seeds=Array.from({length:games},(_,i)=>seed+i)
  console.log('Self-play:',a.name,'kontra',b.name,'• poziom',LEVELS[level].name,'• ziarna',seed+'…'+(seed+games-1),'• wątki',threads,'• linie w bibliotece',libA.length+(b===a?'':' / '+libB.length))
  console.log('Plik:',file)
  const start=Date.now(),tty=process.stderr.isTTY
  let shown=0,lastLine=0
  if(learned)console.log('Raport learned:',o.learned,'• tryb',learn,'• strona',learnedSide,'•',tag.hash)
  if(guard)console.log('Guard (ryzyko OTK): strona',learnedSide)
  if(explore)console.log('Eksploracja: p',explore.p,'• spośród',explore.n,'najlepszych linii w pierwszej własnej turze')
  if(scanOff)console.log('Bez korzystania z jawnej ręki rywala (scan-off): strona',scanOff)
  const run=runGames({a,b,libA,libB,level,seeds,threads,file,learned,learnedSide,learn,explore,guard,scanOff,onResult({done,total}){
    const s=(Date.now()-start)/1000,rate=done/s*60,eta=(total-done)/(done/s)
    const bar='#'.repeat(Math.round(done/total*30)).padEnd(30,'.')
    const text='['+bar+'] '+done+'/'+total+' ('+(100*done/total).toFixed(1)+'%) • '+rate.toFixed(1)+' gier/min • ETA '+clock(eta)
    if(tty)process.stderr.write('\r'+text+'   ')
    else if(done===total||Date.now()-lastLine>30000||Math.floor(done/total*20)>shown){shown=Math.floor(done/total*20);lastLine=Date.now();console.log(text)}
  }})
  const interrupt=()=>{if(tty)process.stderr.write('\n');console.log('Przerwano (SIGINT): zapisane gry zostają, to samo polecenie wznowi przebieg od brakujących ziaren.');run.stop()}
  process.once('SIGINT',interrupt)
  process.once('SIGTERM',interrupt)
  const r=await run.promise
  if(tty)process.stderr.write('\n')
  const s=(Date.now()-start)/1000
  const runs={at:new Date().toISOString(),seeds:[seed,seed+games-1],threads,level,played:r.played,skipped:r.skipped,seconds:Math.round(s),perMinute:r.played?Number((r.played/s*60).toFixed(1)):0,interrupted:r.interrupted}
  appendFileSync(join(dir,'runs.jsonl'),JSON.stringify(runs)+'\n')
  console.log('Zagrane',r.played,'• pominięte (już w pliku)',r.skipped,'• czas',clock(s)+(r.played?' • '+runs.perMinute+' gier/min, ok. '+Math.round(runs.perMinute*60)+' na godzinę':''))
  if(r.interrupted)process.exit(130)
}
if(isMainThread&&process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))main().catch(e=>{console.error('Błąd:',e.message);process.exit(1)})
