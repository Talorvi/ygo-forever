import {build} from 'esbuild'
import {readdirSync,readFileSync,writeFileSync,existsSync} from 'node:fs'
import {gzipSync} from 'node:zlib'
import {card,ids} from './cards.js'
import {presetManifest,presetLoad} from './presets.js'
import {presetStatus} from './preset-data.js'
import {dfPack} from './deck-format.js'
// Same output from a checkout with Windows line endings.
const read=f=>readFileSync(f,'utf8').replaceAll('\r\n','\n')
if(!process.argv.includes('--ui')){
 const db={},scripts={}
 for(const id of ids()){
   const c=card(id)
   if(c)db[id]={...c,race:String(c.race)}
 }
 // Wydane skrypty mają pierwszeństwo przed zapowiedziami o tej samej nazwie pliku.
 for(const dir of ['','pre-release/','official/'])if(existsSync('data/scripts/'+dir))for(const f of readdirSync('data/scripts/'+dir)){
   if(f.endsWith('.lua'))scripts[f]=read('data/scripts/'+dir+f)
 }
 for(const c of Object.values(db))if(c.script&&scripts['c'+c.script+'.lua'])scripts['c'+c.code+'.lua']??=scripts['c'+c.script+'.lua']
 const list=read('data/lists/0TCG.lflist.conf')
 const payload=gzipSync(JSON.stringify({db,scripts}),{level:8}).toString('base64')
 writeFileSync('studio.payload',payload)
 const out=await build({entryPoints:['studio-worker.js'],platform:'browser',format:'esm',target:'es2022',write:false,bundle:true,
  plugins:[{name:'offline',setup(b){
    b.onLoad({filter:/\/cards\.js$/},args=>{
      const original=read(args.path)
      return {contents:`export function card(id){
        const c=globalThis.database[id]
        if(!c)return null
        if(typeof c.race!=='bigint')c.race=BigInt(c.race)
        return c
      }
      const list=${JSON.stringify(list)}
      export const name=id=>card(id)?.name??String(id)
      export const ids=()=>Object.keys(globalThis.database).map(Number)
      `+original.slice(original.indexOf('export const format'))}
    })
    b.onLoad({filter:/\/engine\.js$/},args=>{
      const js=read(args.path).replace("import {readFileSync,existsSync} from 'node:fs'",'')
      return {contents:js.slice(0,js.indexOf('const scripts='))+
        'function read(file){return Object.hasOwn(globalThis.scripts,file)?globalThis.scripts[file]:null} '+js.slice(js.indexOf('const team='))}
    })
    b.onLoad({filter:/\/discovery\.js$/},args=>{
      const js=read(args.path)
      return {contents:js.slice(0,js.indexOf('import {createHash}'))+js.slice(js.indexOf('const sum=')).replaceAll('seen.add(fingerprint(line))','')}
    })
  }}]})
 writeFileSync('studio.bundle.mjs',out.outputFiles[0].text)
 console.log('Baza',Object.keys(db).length,'Skrypty',Object.keys(scripts).length)
}
if(existsSync('studio-page.html')){
 // Talie wbudowane: mały spis (kafle) jawnie, pliki talii, pakiety combo i gotowe linie skompresowane (gzip, base64).
 const presetIndex=[],presetData={}
 for(const p of presetManifest()){
   const {ydk,combos,guideCount,lines,expected}=presetLoad(p)
   const status=presetStatus(lines,expected)
   let pack=0
   try{pack=combos?(JSON.parse(combos).lines?.length??0):0}catch{}
   presetIndex.push({id:p.id,name:p.name,description:p.description,style:p.style||'',method:p.method||'deep',...(p.battle?{battle:p.battle}:{}),...(p.rival?{rival:p.rival}:{}),
     ...(p.source?{source:p.source}:{}),file:p.ydk,combos:pack,own:status.ok?lines.own.length:0,lines:status.ok?lines.lines.length:0,...(status.ok?{}:{stale:status.reason})})
   if(!status.ok)console.log('Talia wbudowana '+p.id+': '+status.reason+' (npm run build:presets)')
   presetData[p.id]={ydk,combos,guideCount,lines,expected}
 }
 const content=read('studio-page.html').replace('/*STYLE*/',()=>read('studio.css'))
 .replace('/*APP*/',()=>read('studio-eta.js').replaceAll('export function','function')+'\n'+read('studio-progress.js')+'\n'+read('studio-analysis.js').replaceAll('export function','function')+'\n'+read('studio-lab-data.js').replace(/^import .*$/gm,'').replaceAll('export function','function')+'\n'+read('studio-lab.js')+'\n'+read('desktop-ui.js')+'\n'+read('translate-view.js').replaceAll('export function','function').replaceAll('export const','const')+'\n'+read('studio-translate.js')+'\n'+read('studio-pressure-data.js').replaceAll('export function','function')+'\n'+read('studio-pressure.js')+'\n'+read('insight-data.js').replace(/^import .*$/gm,'').replaceAll('export function','function')+'\n'+read('studio-insight.js')+'\n'+read('studio-strategy.js')+'\n'+read('psct.js').replaceAll('export function','function')+'\n'+read('step-notes.js').replace(/^import .*$/gm,'').replaceAll('export function','function')+'\n'+read('studio-endboard-data.js').replace(/^import .*$/gm,'').replaceAll('export function','function')+'\n'+read('board-effects.js').replace(/^import .*$/gm,'').replaceAll('export function','function')+'\n'+read('board-motion.js').replace(/^import .*$/gm,'').replaceAll('export function','function')+'\n'+read('board-sound.js').replace(/^import .*$/gm,'').replaceAll('export function','function').replaceAll('export const','const')+'\n'+read('studio-sound.js')+'\n'+read('studio-arena.js').replaceAll('export function','function')+'\n'+read('studio-motion.js')+'\n'+read('card-side.js').replaceAll('export function','function').replaceAll('export const','const')+'\n'+read('card-pick.js').replace(/^import .*$/gm,'').replaceAll('export function','function')+'\n'+read('pile-act.js').replaceAll('export function','function')+'\n'+read('studio-imgdir.js').replace(/^export /gm,'')+'\n'+read('studio-view.js')+'\n'+read('card-face.js').replace(/^import .*$/gm,'').replaceAll('export function','function').replaceAll('export const','const')+'\n'+read('card-atelier.js').replaceAll('export function','function').replaceAll('export const','const')+'\n'+read('studio-card2.js')+'\n'+read('combo-store.js').replaceAll('export function','function').replaceAll('export const','const')+'\n'+read('manual-data.js').replaceAll('export function','function')+'\n'+'const planPotential=(()=>{'+read('plan-cards.js').replaceAll('export function','function')+';return planPotential})()'+'\n'+read('line-facts.js').replace(/^import .*$/gm,'').replaceAll('export function','function')+'\n'+read('preset-data.js').replace(/^import .*$/gm,'').replaceAll('export function','function').replaceAll('export const','const')+'\n'+read('studio-manual.js')+'\n'+read('studio-combosync.js')+'\n'+read('goal-data.js').replace(/^import .*$/gm,'').replaceAll('export function','function').replaceAll('export const','const')+'\n'+read('studio-goal.js')+'\n'+read('hand-data.js').replaceAll('export function','function').replaceAll('export const','const')+'\n'+read('studio-hands.js')+'\n'+read('scout-data.js').replaceAll('export function','function')+'\n'+read('studio-duel.js').replaceAll('export function','function')+'\n'+read('studio-train.js')+'\n'+read('deck-format.js').replaceAll('export function','function').replaceAll('export const','const')+'\n'+read('deck-editor.js').replace(/^import .*$/gm,'').replaceAll('export function','function').replaceAll('export const','const')+'\n'+read('studio-editor.js')+'\n'+read('studio-presets.js')+'\n'+read('studio-app.js'))
 .replace('/*TRIALS*/',()=>gzipSync(read('pressure-samples.json')).toString('base64'))
 .replace('/*INSIGHT*/',()=>existsSync('insight-example.json.gz')?readFileSync('insight-example.json.gz').toString('base64'):'')
 .replace('/*HANDS*/',()=>read('sample09.json').replaceAll('<','\\u003c'))
 .replace('/*SEED*/',()=>read('studio-seed.json').replaceAll('<','\\u003c'))
 // Strzałki Link z bazy (zapis talii ich nie ma): kod → znaczniki, dla kart bez link_marker w danych strony.
 .replace('/*LINKS*/',()=>JSON.stringify(Object.fromEntries(ids().map(id=>[id,card(id)]).filter(([,c])=>c&&c.type&0x4000000&&c.link_marker).map(([id,c])=>[id,c.link_marker]))))
 // Skale Pendulum z bazy dla nowego wyglądu karty (podgląd): kod → skala albo [lewa, prawa].
 .replace('/*SCALES*/',()=>JSON.stringify(Object.fromEntries(ids().map(id=>[id,card(id)]).filter(([,c])=>c&&c.type&0x1000000&&!(c.type&6)).map(([id,c])=>[id,c.lscale===c.rscale?c.lscale:[c.lscale,c.rscale]]))))
 // Fonty ramki nowego wyglądu karty (Atelier): DM Sans 400 / 700 i Liberation Serif Bold, bez zmian, SIL OFL 1.1 (third-party/atelier).
 .replace('/*FONTS*/',()=>[['DM Sans',400,'DMSans-400'],['DM Sans',700,'DMSans-700'],['Liberation Serif',700,'LiberationSerif-700']]
   .map(([family,weight,file])=>'@font-face{font-family:"'+family+'";font-weight:'+weight+';font-display:swap;src:url(data:font/ttf;base64,'+readFileSync('third-party/atelier/'+file+'.ttf').toString('base64')+') format("truetype")}').join('\n'))
 .replace('/*WORKER*/',()=>Buffer.from(read('studio.bundle.mjs')).toString('base64'))
 .replace('/*PAYLOAD*/',()=>read('studio.payload'))
 // Lista TCG dla edytora talii (ta sama, którą silnik ma w cards.js); znak < tylko w komentarzach z nazwami kart.
 .replace('/*LFLIST*/',()=>read('data/lists/0TCG.lflist.conf').replaceAll('<','‹'))
 // Listy F&L TCG z datami, punkty Genesys i daty wydań TCG dla wyboru formatu w edytorze (deck-format.js: dfPack / dfLists).
 .replace('/*FORMATS*/',()=>gzipSync(JSON.stringify(dfPack(JSON.parse(read('data/lists/index.json')),f=>read('data/lists/'+f))),{level:9}).toString('base64'))
 .replace('/*OLD*/',()=>gzipSync(read('explorer05.html')).toString('base64'))
 .replace('/*PRESETINDEX*/',()=>JSON.stringify(presetIndex).replaceAll('<','\\u003c'))
 .replace('/*PRESETS*/',()=>gzipSync(JSON.stringify(presetData),{level:9}).toString('base64'))
 .replace('/*SAMPLE*/',()=>read('demo.ydk'))
 .replace('/*LICENSE*/',()=>[read('NOTICE.txt'),read('node_modules/ocgcore-wasm/LICENSE.md'),read('data/scripts/COPYING'),read('third-party/atelier/FONT-LICENSES.txt')].join('\n').replaceAll('&','&amp;').replaceAll('<','&lt;'))
 writeFileSync('studio.html',content)
}
