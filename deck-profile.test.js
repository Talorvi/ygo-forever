import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,mkdirSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {deckProfile,profileCatalog} from './deck-profile.js'
import {comboFile,comboDeckInfo,comboLineId} from './combo-store.js'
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
test('Profile talii MCP korzystają z pasujących linii i zachowują kontrolę wersji',t=>{
 const home=mkdtempSync(join(tmpdir(),'deck-profile-mcp-'))
 t.after(()=>rmSync(home,{recursive:true,force:true}))
 mkdirSync(join(home,'builtin-decks'))
 writeFileSync(join(home,'builtin-decks','mcp-test.json'),JSON.stringify({id:'mcp-test',list:'#main\n123\n456\n#extra\n789\n!side'}))
 const deck=comboDeckInfo({main:[123,456],extra:[789]})
 const line={name:'Sprawdzone combo',opening:[123],picks:[0]}
 const data=comboFile(deck,'chatgpt')
 data.entries=[{id:comboLineId(line),line,source:{kind:'chatgpt'},at:Date.now(),validation:{}}]
 mkdirSync(join(home,'combos',deck.key),{recursive:true})
 writeFileSync(join(home,'combos',deck.key,'chatgpt.json'),JSON.stringify(data))
 const catalog=profileCatalog('.','mcp-test',home)
 assert.equal(catalog.length,1)
 const saved=deckProfile(home,'mcp-test',{updated:0,banner:'data:image/png;base64,YQ==',featured:[{key:catalog[0].key,name:'Główna linia'}]},new Set(catalog.map(x=>x.key)))
 assert.equal(saved.featured[0].name,'Główna linia')
 assert.throws(()=>deckProfile(home,'mcp-test',{updated:0,description:'Stara wersja'},new Set()))
})
test('Profile talii MCP: replaces, nagrobki źródeł i deleted z app.json jak w widoku magazynu',t=>{
 const home=mkdtempSync(join(tmpdir(),'deck-profile-view-'))
 t.after(()=>rmSync(home,{recursive:true,force:true}))
 mkdirSync(join(home,'builtin-decks'))
 writeFileSync(join(home,'builtin-decks','mcp-test.json'),JSON.stringify({id:'mcp-test',list:'#main\n123\n456\n#extra\n789\n!side'}))
 const own=comboDeckInfo({main:[123,456],extra:[789]}),dated=comboDeckInfo({main:[123,456],extra:[789],rules:{format:'tcg',date:'2026-01-01'}})
 const line=n=>({name:'Linia '+n,opening:[123],picks:[n]}),id=n=>comboLineId(line(n))
 const entry=(n,more={})=>({id:id(n),line:line(n),source:{kind:'chatgpt'},at:'2026-12-01T00:00:00.000Z',validation:{},...more})
 const put=(deck,source,entries)=>{
  mkdirSync(join(home,'combos',deck.key),{recursive:true})
  writeFileSync(join(home,'combos',deck.key,source+'.json'),JSON.stringify({...comboFile(deck,source),entries}))
 }
 // 0: zastąpiona przez 3 (inne źródło), 1: nagrobek chatgpt w wariancie z datą, 2: usunięta w aplikacji,
 // 4: linia app wskazana w replaces (zostaje), 6: zwykła linia.
 put(own,'chatgpt',[entry(0),entry(1),entry(2),entry(6)])
 put(dated,'chatgpt',[{id:id(1),source:{kind:'chatgpt'},at:'2026-12-02T00:00:00.000Z',deleted:'2026-12-02T00:00:00.000Z'}])
 put(own,'analiza',[entry(3,{replaces:[id(0),id(4)]})])
 put(own,'app',[entry(4,{source:{kind:'app'}}),{id:id(2),source:{kind:'app'},at:'2026-12-03T00:00:00.000Z',deleted:'2026-12-03T00:00:00.000Z'}])
 const keys=profileCatalog('.','mcp-test',home).map(x=>x.key).sort()
 assert.deepEqual(keys,[id(3),id(4),id(6)].sort())
})
