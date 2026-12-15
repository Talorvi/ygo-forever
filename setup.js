import {execFileSync} from 'node:child_process'
import {mkdirSync,existsSync} from 'node:fs'
const deps=[
  ['BabelCDB','db','4eb7152866260086db000741c5de3ed38d0a08d6'],
  ['LFLists','lists','038204fb665fd4b34b8c5cd4f0e9c1bd53831b16'],
  ['CardScripts','scripts','87253b31f964d3c4096ce2c1092df9589b781e0b']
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
