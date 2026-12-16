// Self-play: wiele pojedynków AI kontra AI równolegle (worker_threads), zapis jednej gry na wiersz JSONL poza repo.
// npm run selfplay -- --deck A.ydk [--rival B.ydk] --games N --threads T --seed S [--level fast] [--out katalog]
// Powtarzalność: tasowanie w wersji 2, tryb untimed (przeszukiwania kończy limit rozgrywek i decyzji, nie zegar),
// gra zależy tylko od ziarna i ustawień, więc wynik nie zależy od liczby wątków ani obciążenia maszyny.
// Ukryta informacja: AI gra jak w treningu (nie widzi ręki ani zakrytych kart rywala); zapis z rękami obu stron powstaje
// po fakcie z obserwatora watch i nie wraca do żadnego AI.
import {readFileSync,writeFileSync,appendFileSync,existsSync,mkdirSync,renameSync} from 'node:fs'
import {join,basename,resolve} from 'node:path'
import {homedir,availableParallelism} from 'node:os'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {Worker,isMainThread} from 'node:worker_threads'
import {OcgMessageType as M} from 'ocgcore-wasm'
import {parse,card} from './cards.js'
import {createTraining} from './simulator.js'
import {LEVELS} from './sim-ai.js'
import {TURN_LIMIT,libraryFor} from './sim-duel.js'
import {boardEffects} from './board-effects.js'
import {fieldKeys} from './studio-analysis.js'

export const FORMAT=1,SHUFFLE_VERSION=2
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
// Odcisk talii: kolejność kart w pliku nie ma znaczenia (talia i tak jest tasowana).
export function deckHash(deck){
  return createHash('sha256').update(JSON.stringify([deck.main.slice().sort((x,y)=>x-y),deck.extra.slice().sort((x,y)=>x-y)])).digest('hex').slice(0,12)
}
export const firstOf=seed=>seed%2===0?'a':'b'
// Efekt z opisu łańcucha: opis Stringid(kod, n) = kod·2^20 + n, więc n to numer efektu karty; inny opis zostaje jako tekst.
function effectOf(code,description){
  const d=BigInt(description??0)
  if(d===0n)return null
  return d>>20n===BigInt(code)?Number(d&0xfffffn):String(d)
}
function sideBoard(snap){
  const fx=boardEffects(snap,card)
  return {fk:fieldKeys(snap),ix:fx.interactions.length,tw:fx.towers.length,ic:[...new Set(fx.interactions.map(x=>x.id))],h:snap.hand.length}
}
// Jedna gra: strona a = talia A (w treningu „AI”, strona 0), strona b = talia B (drugie AI). Zaczyna a przy parzystym ziarnie.
export function playSelfGame({a,b,libA,libB,level='fast',seed,turns=TURN_LIMIT,reuse=true}){
  const first=firstOf(seed),lp=[8000,8000],log=[]
  let hands=null,cur=null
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
  const game=createTraining({ai:a,player:b,seed,library:libA,turns,first:first==='a'?'ai':'player',shuffle:SHUFFLE_VERSION,untimed:true,level,rival:{library:libB},watch,reuse})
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
    return {v:FORMAT,seed,first,hands,winner:stopped?null:info.winner===0?'a':info.winner===1?'b':info.winner===2?'draw':null,
      end:stopped?'stopped':info.end,issue:stopped?state.issue??state.status:null,turns:Math.min(info.turn,turns),lp:{a:info.lp[0],b:info.lp[1]},log}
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
export function runName(a,b,level){
  const ha=deckHash(a),hb=deckHash(b)
  return ha===hb&&a.name===b.name?a.name+'.'+ha+'-mirror-'+level:a.name+'.'+ha+'-vs-'+b.name+'.'+hb+'-'+level
}
export function prepare({a,b,level,turns=TURN_LIMIT,dir}){
  mkdirSync(dir,{recursive:true})
  const metaFile=join(dir,'meta.json')
  const meta={format:'tcg-selfplay',version:FORMAT,deck:{name:a.name,hash:deckHash(a)},rival:{name:b.name,hash:deckHash(b)},level,turns,shuffle:SHUFFLE_VERSION}
  if(existsSync(metaFile)){
    const old=JSON.parse(readFileSync(metaFile,'utf8'))
    for(const k of ['format','version','level','turns','shuffle'])if(old[k]!==meta[k])throw Error('Katalog '+dir+' zawiera przebieg z innym ustawieniem '+k+' ('+old[k]+' zamiast '+meta[k]+'). Podaj inny --out.')
    if(old.deck.hash!==meta.deck.hash||old.rival.hash!==meta.rival.hash)throw Error('Katalog '+dir+' zawiera przebieg innych talii. Podaj inny --out.')
  }
  else writeFileSync(metaFile,JSON.stringify(meta,null,1)+'\n')
  // Biblioteka linii liczona raz i zapisana: wznowienie gra na tych samych liniach, nawet gdy solver się zmieni.
  const lib=(side,deck)=>{
    const f=join(dir,'library-'+side+'.json')
    if(existsSync(f))return JSON.parse(readFileSync(f,'utf8'))
    const l=libraryFor(deck)
    writeFileSync(f,JSON.stringify(l)+'\n')
    return l
  }
  const libA=lib('a',a),libB=deckHash(a)===deckHash(b)?libA:lib('b',b)
  return {meta,libA,libB,file:join(dir,'games.jsonl')}
}
// Gry równolegle. seeds: lista ziaren; gry z ziarnami już zapisanymi w pliku są pomijane (wznawianie).
// Po zagraniu wszystkich ziaren plik jest sortowany po ziarnie, więc to samo polecenie daje ten sam plik bajt w bajt.
export function runGames({a,b,libA,libB,level,turns=TURN_LIMIT,seeds,threads,file,onResult}){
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
      const w=new Worker(new URL('./selfplay-worker.js',import.meta.url),{workerData:{a,b,libA,libB,level,turns}})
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
  const out={},flags=new Set(['help'])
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
  if(o.help||!o.deck){
    console.log('Użycie: npm run selfplay -- --deck A.ydk [--rival B.ydk] [--games 100] [--threads '+Math.max(1,availableParallelism()-2)+'] [--seed 1] [--level fast|normal|deep'+(LEVELS.selfplay?'|selfplay':'')+'] [--out katalog]')
    process.exit(o.help?0:1)
  }
  const a=readDeck(o.deck),b=o.rival?readDeck(o.rival):a
  for(const d of new Set([a,b]))for(const p of d.problems)console.log('Uwaga ('+d.name+'):',p)
  const games=int(o.games??100,'--games',1,10_000_000),seed=int(o.seed??1,'--seed',0,0xffffffff),threads=int(o.threads??Math.max(1,availableParallelism()-2),'--threads',1,256)
  if(seed+games-1>0xffffffff)throw Error('Ziarna wychodzą poza 0…4294967295.')
  const level=o.level??'fast'
  if(!LEVELS[level])throw Error('Nieznany poziom: '+level+' (dostępne: '+Object.keys(LEVELS).join(', ')+')')
  const dir=resolve(o.out??join(dataDir(),runName(a,b,level)))
  const {libA,libB,file}=prepare({a,b,level,dir})
  const seeds=Array.from({length:games},(_,i)=>seed+i)
  console.log('Self-play:',a.name,'kontra',b.name,'• poziom',LEVELS[level].name,'• ziarna',seed+'…'+(seed+games-1),'• wątki',threads,'• linie w bibliotece',libA.length+(b===a?'':' / '+libB.length))
  console.log('Plik:',file)
  const start=Date.now(),tty=process.stderr.isTTY
  let shown=0,lastLine=0
  const run=runGames({a,b,libA,libB,level,seeds,threads,file,onResult({done,total}){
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
