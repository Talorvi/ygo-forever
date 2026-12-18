import {test} from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,copyFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {DatabaseSync} from 'node:sqlite'

const root=resolve('.')
// Atrapy repozytoriów Project Ignis z plikami LF; github.com przekierowany na nie przez url.insteadOf, więc bez sieci.
function fixture(){
  const dir=mkdtempSync(join(tmpdir(),'tcg-eol-')),src=join(dir,'src')
  const make=(repo,files)=>{
    const d=join(src,repo)
    mkdirSync(d,{recursive:true})
    for(const [f,body] of Object.entries(files)){mkdirSync(join(d,f,'..'),{recursive:true});writeFileSync(join(d,f),body)}
    const git=(...a)=>execFileSync('git',['-c','core.autocrlf=false','-c','user.name=t','-c','user.email=t@t',...a],{cwd:d,stdio:'pipe',env:{...process.env,GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null'}})
    git('init','-q');git('add','.');git('commit','-qm','x')
    return git('rev-parse','HEAD').toString().trim()
  }
  const cdb=join(dir,'cards.cdb'),db=new DatabaseSync(cdb)
  db.exec('CREATE TABLE datas(id INTEGER,ot INTEGER,type INTEGER);CREATE TABLE texts(id INTEGER,name TEXT);INSERT INTO datas VALUES(1,1,1);INSERT INTO texts VALUES(1,\'A\')')
  db.close()
  const rev={
    BabelCDB:make('BabelCDB',{'cards.cdb':readFileSync(cdb),'README.md':'# Babel\nline\n'}),
    LFLists:make('LFLists',{'0TCG.lflist.conf':'#[2026.01 TCG]\n!2026.01 TCG\n#Forbidden\n'}),
    CardScripts:make('CardScripts',{'constant.lua':'-- c\nA=1\n','utility.lua':'-- u\nB=2\n','COPYING':'GPL\nv2\n','official/c1.lua':'local s=1\nreturn s\n','pre-release/c2.lua':'local s=2\nreturn s\n'})
  }
  const config=join(dir,'gitconfig')
  writeFileSync(config,'[core]\n\tautocrlf = true\n[url "file://'+src+'/"]\n\tinsteadOf = https://github.com/ProjectIgnis/\n')
  const env={...process.env,GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:config}
  return {dir,src,rev,env}
}
const lf=(file)=>assert.ok(!readFileSync(file,'utf8').includes('\r'),file+' ma CRLF')

test('update-cards.js i setup.js zachowują LF ze źródła przy globalnym core.autocrlf=true',()=>{
  const {dir,src,rev,env}=fixture()
  try{
    // Kontrola atrapy: zwykły checkout z tym configiem daje CRLF.
    const plain=join(dir,'plain')
    execFileSync('git',['clone','-q','file://'+join(src,'CardScripts'),plain],{env,stdio:'pipe'})
    assert.ok(readFileSync(join(plain,'official/c1.lua'),'utf8').includes('\r\n'))

    const work=join(dir,'work')
    for(const d of ['db','lists','scripts'])mkdirSync(join(work,'data',d),{recursive:true})
    copyFileSync(join(root,'setup.js'),join(work,'setup.js'))
    writeFileSync(join(work,'NOTICE.txt'),'Data adds display names and TCG metadata from YGOPRODeck.\n')
    const data=Array.from({length:10000},(_,i)=>({id:100+i,name:'C'+i,misc_info:[{formats:['TCG'],tcg_date:'2000-01-01'}]}))
    writeFileSync(join(dir,'tcg.json'),JSON.stringify({version:'1',data}))
    execFileSync(process.execPath,[join(root,'update-cards.js'),'--tcg',join(dir,'tcg.json')],{cwd:work,env,stdio:'pipe'})
    for(const f of ['scripts/official/c1.lua','scripts/pre-release/c2.lua','scripts/constant.lua','scripts/COPYING','db/README.md','lists/0TCG.lflist.conf'])lf(join(work,'data',f))
    const setup=readFileSync(join(work,'setup.js'),'utf8')
    for(const [repo,r] of Object.entries(rev))assert.ok(setup.includes(r),repo)

    // setup.js (zaktualizowany powyżej na rewizje atrapy) pobiera te same rewizje do pustego data/.
    const fresh=join(dir,'fresh')
    mkdirSync(fresh)
    writeFileSync(join(fresh,'setup.js'),setup)
    execFileSync(process.execPath,['setup.js'],{cwd:fresh,env,stdio:'pipe'})
    for(const f of ['scripts/official/c1.lua','scripts/constant.lua','db/README.md','lists/0TCG.lflist.conf'])lf(join(fresh,'data',f))
  }finally{rmSync(dir,{recursive:true,force:true})}
})
