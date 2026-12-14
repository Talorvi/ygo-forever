import {parentPort,workerData} from 'node:worker_threads'
import {search} from './search.js'
parentPort.on('message',opening=>parentPort.postMessage(search(workerData.deck,opening,workerData)))
