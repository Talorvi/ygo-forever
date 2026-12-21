import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {deckProfile,profileCatalog} from './deck-profile.js'
test('Profile: wersjonowanie, częściowa edycja i klucze z katalogu',t=>{
 const home=mkdtempSync(join(tmpdir(),'deck-profile-'))
 t.after(()=>rmSync(home,{recursive:true,force:true}))
 const keys=new Set(profileCatalog('.','memento').map(l=>l.key))
 const save=p=>deckProfile(home,'memento',p,keys)
 const featured=[{key:[...keys][0],name:'Pierwszy ruch'}]
 const first=save({updated:0,description:'**test**',featured})
 assert.throws(()=>save({updated:0,lore:'stare'}))
 const updated=first.updated
 for(const patch of [{banner:'data:image/svg+xml;base64,YQ=='},{featured:[...featured,...featured]},{featured:[{key:'missing',name:'test'}]},{lore:'a'.repeat(12001)}])assert.throws(()=>save({updated,...patch}))
 save({updated,strategy:'Plan'})
 const info=deckProfile(home,'memento')
 assert.deepEqual(info.featured,featured)
 assert.equal(info.strategy,'Plan')
 assert.equal(info.description,'**test**')
 assert.throws(()=>deckProfile(home,'../bad'))
})
