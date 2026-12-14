import {execFileSync} from 'node:child_process'
import {mkdirSync,existsSync} from 'node:fs'
const deps=[
  ['BabelCDB','db','59c0a67a6b774af3bd43e506d31ab6946c01124e'],
  ['LFLists','lists','038204fb665fd4b34b8c5cd4f0e9c1bd53831b16'],
  ['CardScripts','scripts','35c181d29d86d0cb9b457069ba466c88dab3d20f']
]
for(const [repo,dir,rev] of deps){
  const cwd='data/'+dir
  mkdirSync(cwd,{recursive:true})
  const git=(...args)=>execFileSync('git',args,{cwd,stdio:'inherit'})
  if(!existsSync(cwd+'/.git')) git('init')
  let have=false
  try{
    execFileSync('git',['cat-file','-e',rev],{cwd,stdio:'ignore'})
    have=true
  }catch{}
  if(!have){
    git('fetch','--depth=1','https://github.com/ProjectIgnis/'+repo,rev)
  }
  git('checkout','--detach',rev)
}
