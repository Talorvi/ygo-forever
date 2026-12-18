// Aktualizacja przypiętych danych Project Ignis w data/ oraz listy wydań TCG w data/tcg/released.json.
//   node update-cards.js                 najnowsze rewizje z GitHuba + YGOPRODeck
//   node update-cards.js --from <dir>    gotowe klony BabelCDB, LFLists, CardScripts w <dir> (bez sieci)
//   node update-cards.js --tcg <plik>    zapisana odpowiedź cardinfo.php?misc=yes zamiast pobierania
import {execFileSync} from 'node:child_process'
import {mkdtempSync,rmSync,readdirSync,copyFileSync,cpSync,readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
const arg=name=>{const i=process.argv.indexOf(name);return i<0?null:process.argv[i+1]}
const from=arg('--from'),tcgFile=arg('--tcg')
const API='https://db.ygoprodeck.com/api/v7/'
const repos=['BabelCDB','LFLists','CardScripts']
const setup=readFileSync('setup.js','utf8')
const before=Object.fromEntries(repos.map(r=>[r,setup.match(new RegExp("'"+r+"','\\w+','([0-9a-f]{40})'"))[1]]))
// Pliki mają końce wierszy jak w źródle, także przy globalnym core.autocrlf=true.
const git=(cwd,...args)=>execFileSync('git',['-c','core.autocrlf=false',...args],{cwd,encoding:'utf8',stdio:['ignore','pipe','inherit']}).trim()
const temp=from?null:mkdtempSync(join(tmpdir(),'tcg-cards-'))
// Bazy używane przez program: główna, wydane dodatki jednego regionu i zapowiedzi; bez Rush, Speed i kart nieoficjalnych.
const wanted=f=>f==='cards.cdb'||(/^(pre)?release-.*\.cdb$/.test(f)&&!f.includes('rush'))
try{
  const after={}
  for(const repo of repos){
    const dir=join(from??temp,repo)
    if(!from){
      mkdirSync(dir)
      git(dir,'init','-q')
      git(dir,'fetch','-q','--depth=1','https://github.com/ProjectIgnis/'+repo,'HEAD')
      git(dir,'checkout','-q','--detach','FETCH_HEAD')
    }
    after[repo]=git(dir,'rev-parse','HEAD')
    console.log(repo,before[repo].slice(0,7),'→',after[repo].slice(0,7))
  }
  const src=repo=>join(from??temp,repo)
  // Najpierw wszystko sprawdzamy w źródle, dopiero potem podmieniamy pliki w data/.
  const dbs=readdirSync(src('BabelCDB')).filter(wanted)
  if(!dbs.includes('cards.cdb'))throw Error('Brak cards.cdb w BabelCDB')
  for(const f of ['constant.lua','utility.lua','COPYING'])if(!existsSync(join(src('CardScripts'),f)))throw Error('Brak '+f+' w CardScripts')
  const list=readFileSync(join(src('LFLists'),'0TCG.lflist.conf'),'utf8')
  if(!/^!.+TCG/m.test(list))throw Error('Nieczytelna lista 0TCG.lflist.conf')
  const released=await tcgReleases(src('BabelCDB'),dbs)

  for(const f of readdirSync('data/db'))if(f.endsWith('.cdb'))rmSync(join('data/db',f))
  for(const f of [...dbs,'README.md'])copyFileSync(join(src('BabelCDB'),f),join('data/db',f))
  writeFileSync('data/lists/0TCG.lflist.conf',list)
  for(const f of readdirSync('data/scripts'))if(f.endsWith('.lua'))rmSync(join('data/scripts',f))
  for(const f of readdirSync(src('CardScripts')))if(f.endsWith('.lua')||f==='COPYING'||f==='README.md')copyFileSync(join(src('CardScripts'),f),join('data/scripts',f))
  for(const d of ['official','pre-release']){
    rmSync(join('data/scripts',d),{recursive:true,force:true})
    cpSync(join(src('CardScripts'),d),join('data/scripts',d),{recursive:true,filter:p=>!p.includes('.git')})
  }
  mkdirSync('data/tcg',{recursive:true})
  writeFileSync('data/tcg/released.json',JSON.stringify(released,null,1)+'\n')

  let text=setup
  for(const repo of repos)text=text.replace(before[repo],after[repo])
  writeFileSync('setup.js',text)
  const format=list.match(/^!(.+)/m)[1].trim()
  const block=['Card data revisions (written by update-cards.js on '+released.generated+'):',
    ...repos.map(r=>r+' '+after[r]+(after[r]===before[r]?' (unchanged)':' (previously '+before[r]+')')),
    'Forbidden & Limited list: '+format+' (data/lists/0TCG.lflist.conf)',
    'TCG release dates and English names for cards that the Project Ignis data still marks as OCG-only or pre-release:',
    'YGOPRODeck API '+API+' database version '+released.version+' ('+released.updated+'), stored in data/tcg/released.json.'].join('\n')
  // Plik zachowuje swoje końce wierszy (checkout z autocrlf ma CRLF).
  const raw=readFileSync('NOTICE.txt','utf8'),eol=raw.includes('\r\n')?'\r\n':'\n',notice=raw.replaceAll('\r\n','\n')
  const mark=/Card data revisions \(written by update-cards\.js[^]*?released\.json\.\n/
  const place=/(adds display names and TCG metadata[^\n]*\n)/
  if(!mark.test(notice)&&!place.test(notice))throw Error('NOTICE.txt: brak miejsca na rewizje')
  writeFileSync('NOTICE.txt',(mark.test(notice)?notice.replace(mark,()=>block+'\n'):notice.replace(place,m=>m+block+'\n')).replaceAll('\n',eol))
  console.log('Bazy',dbs.join(' '))
  console.log('Lista',format,'· wydane w TCG mimo flagi OCG:',Object.keys(released.names).length,'· kody z zapowiedzi:',Object.keys(released.passcodes).length,'· opisane zapowiedzi:',Object.keys(released.upcoming).length)
  console.log('Teraz: npm run build:desktop && npm test')
}finally{
  if(temp)rmSync(temp,{recursive:true,force:true})
}

// Project Ignis oznacza kartę jako TCG dopiero po przeniesieniu do cards.cdb, zwykle długo po premierze.
// Datę wydania TCG, angielską nazwę i oficjalny kod kart z zapowiedzi bierzemy więc z YGOPRODeck.
async function tcgReleases(dir,dbs){
  const get=async path=>{
    const r=await fetch(API+path,{signal:AbortSignal.timeout(150000)})
    if(!r.ok)throw Error('YGOPRODeck '+path+': HTTP '+r.status)
    return r.json()
  }
  const all=tcgFile?JSON.parse(readFileSync(tcgFile,'utf8')):await get('cardinfo.php?misc=yes')
  const ver=tcgFile&&all.version?all.version:(await get('checkDBVer.php'))[0]
  const today=new Date().toISOString().slice(0,10)
  const out=c=>{
    const m=c.misc_info?.[0]
    return m?.formats?.includes('TCG')&&m.tcg_date&&m.tcg_date<=today
  }
  const byId=new Map(),byName=new Map(),anyName=new Map()
  // beta_name: nazwa z zapowiedzi, pod którą Project Ignis trzyma kartę, gdy oficjalna angielska nazwa jest inna.
  const beta=c=>c.misc_info?.[0]?.beta_name?.toLowerCase()
  for(const c of all.data){
    if(beta(c)&&!anyName.has(beta(c)))anyName.set(beta(c),c)
    if(!out(c))continue
    byId.set(c.id,c)
    byName.set(c.name.toLowerCase(),c)
  }
  for(const c of all.data)if(out(c)&&beta(c)&&!byName.has(beta(c)))byName.set(beta(c),c)
  for(const c of all.data)anyName.set(c.name.toLowerCase(),c)
  if(byId.size<10000)throw Error('Niepełna odpowiedź YGOPRODeck: '+byId.size+' kart TCG')
  const names={},passcodes={},upcoming={},known=new Set()
  // Ta sama kolejność co w cards.js: baza główna, potem wydane dodatki, potem zapowiedzi.
  const order=[...dbs].sort((a,b)=>(a!=='cards.cdb')-(b!=='cards.cdb')||a.startsWith('pre')-b.startsWith('pre')||a.localeCompare(b))
  for(const f of order){
    const db=new DatabaseSync(join(dir,f),{readOnly:true})
    for(const r of db.prepare('SELECT datas.id,ot,type,name FROM datas JOIN texts USING(id)').all()){
      if(known.has(r.id)||r.type&0x4000)continue
      known.add(r.id)
      if(r.ot&0x100){
        const c=byName.get(r.name.toLowerCase())
        if(c&&c.id!==r.id&&!known.has(c.id)){passcodes[c.id]=[r.id,c.name];continue}
        // Zapowiedź jeszcze niewydana w TCG: oficjalna angielska nazwa i tekst (z wydania OCG), planowana data TCG, data OCG
        // i oficjalny kod. Karta bez oficjalnej nazwy zostaje pod nazwą z bazy Project Ignis.
        const u=anyName.get(r.name.toLowerCase()),m=u?.misc_info?.[0]
        if(!u)continue
        const e={}
        if(u.name!==r.name){e.name=u.name;if(u.desc)e.text=u.desc}
        if(m?.tcg_date&&m.tcg_date>today)e.tcg=m.tcg_date
        if(m?.ocg_date)e.ocg=m.ocg_date
        if(u.id!==r.id&&u.id<1e8)e.code=u.id
        if(Object.keys(e).length)upcoming[r.id]=e
      }else if(!(r.ot&2)&&byId.has(r.id))names[r.id]=byId.get(r.id).name
    }
    db.close()
  }
  return {source:API+'cardinfo.php?misc=yes',version:ver.database_version??ver,updated:ver.last_update??'',generated:today,names,passcodes,upcoming}
}
