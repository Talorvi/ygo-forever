import {readFileSync,writeFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
const root=process.argv[2]||'.'
const cards=JSON.parse(gunzipSync(readFileSync(root+'/public/cards.bin')))
const data=Object.fromEntries(Object.entries(cards).map(([id,c])=>[id,createHash('sha256').update(JSON.stringify([c[0],c[5]])).digest('hex').slice(0,16)]))
writeFileSync(root+'/lib/card-sources.json',JSON.stringify(data))
