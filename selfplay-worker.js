// Wątek self-play: dostaje ziarno, gra jedną grę (selfplay.js playSelfGame) i odsyła gotowy wiersz JSONL.
import {parentPort,workerData} from 'node:worker_threads'
import {playSelfGame,FORMAT} from './selfplay.js'
import {spareCores} from './engine.js'

// Zapasowe rdzenie silnika na kopie pojedynku (simulator.js reuse); bez nich gra odtwarza historię, z tym samym wynikiem.
await spareCores(2)

parentPort.on('message',seed=>{
  let line
  try{line=JSON.stringify(playSelfGame({...workerData,seed}))}
  catch(e){line=JSON.stringify({v:FORMAT,seed,end:'crash',issue:'crash',fault:String(e?.message??e).split('\n')[0],winner:null})}
  parentPort.postMessage({seed,line})
})
