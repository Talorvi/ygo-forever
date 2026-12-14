import {workerData,parentPort} from 'node:worker_threads'
import {discover} from './discovery.js'
parentPort.on('message',opening=>parentPort.postMessage(discover(workerData.deck,opening,workerData)))
