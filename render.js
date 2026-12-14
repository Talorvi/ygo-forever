import {readFileSync,writeFileSync} from 'node:fs'
const json=readFileSync('analysis.json','utf8').replaceAll('<','\\u003c')
writeFileSync('explorer.html',readFileSync('template.html','utf8').replace('/*DATA*/',()=>json))
