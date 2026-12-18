import {execFileSync} from 'node:child_process'
import {mkdirSync,existsSync} from 'node:fs'
const deps=[
  ['BabelCDB','db','bfbb635d6e2136f2726d7136a6f804a32ca4a518'],
  ['LFLists','lists','b5f54cec10de728219988a58c7cb5e24c01867dd'],
  ['CardScripts','scripts','9b20eeed2380adace71e19c728b4cbe97fb09d97']
]
for(const [repo,dir,rev] of deps){
  const cwd='data/'+dir
  mkdirSync(cwd,{recursive:true})
  // Pliki mają końce wierszy jak w źródle, także przy globalnym core.autocrlf=true.
  const git=(...args)=>execFileSync('git',['-c','core.autocrlf=false',...args],{cwd,stdio:'inherit'})
  if(!existsSync(cwd+'/.git')) git('init')
  let have=false
  try{
    execFileSync('git',['-c','core.autocrlf=false','cat-file','-e',rev],{cwd,stdio:'ignore'})
    have=true
  }catch{}
  if(!have){
    git('fetch','--depth=1','https://github.com/ProjectIgnis/'+repo,rev)
  }
  git('checkout','--detach',rev)
}
