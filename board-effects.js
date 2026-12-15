import {parsePsct} from './psct.js'

// Snapshot confirms zones, not legality, costs or the opponent's next action.
export function boardEffects(frame,lookup){
 const interactions=[],towers=[],protection=[],notes=[],used=new Set()
 const down=[...(frame.facedown||[])],sources=[]
 for(const [key,zone] of [['monsters','pole'],['spells','pole'],['hand','ręka'],['grave','GY'],['banished','wygnanie']]){
  for(const id of frame[key]||[]){
   const i=zone==='pole'?down.indexOf(id):-1
   if(i>=0)down.splice(i,1)
   const c=lookup(id)
   if(!c){notes.push({id,zone,kind:'brak danych',condition:'Pominięto kartę.'});continue}
   sources.push({id,c,zone:i<0?zone:'set',key})
  }
 }
 const field=sources.filter(x=>x.zone==='pole'),gy=sources.filter(x=>x.zone==='GY')
 const world=field.some(({c})=>c.name==='Toon World'||/name becomes "Toon World" while in the Field Zone/i.test(c.text))
 const toon=({c,zone})=>!!(c.type&0x400000)||zone==='pole'&&world&&/treated as a Toon monster while "Toon World"/i.test(c.text)
 const scan=[...field,...gy].some(toon)&&[...field,...gy].some(({c})=>(c.type&2)&&/\bToon\b/.test(c.name))
 const cat=72921536,chimera=1769875,shuraig=99726621
 const revive=gy.some(x=>x.id===chimera)&&gy.some(x=>x.id===cat)
 // „● N+:” pod „based on the number of monsters it points to”: efekt działa dopiero przy N wskazywanych potworach,
 // a wskazywać można najwyżej tyle, ile jest innych odkrytych potworów na polu (stref strzałek zrzut nie zna).
 const others=field.filter(x=>x.key==='monsters').length-1
 const pointed=(text,s)=>/number of monsters (?:it|this card) points to/i.test(text)?Number(s.match(/^\s*●\s*(\d+)\+?\s*:/)?.[1]||0):0
 const route='Chimera w GY: wygnaj ją i przywołaj Animimicat (Beast) z GY.'
 for(const {id,c,zone,key} of sources){
  const text=c.text||'',trap=!!(c.type&4),quickSpell=!!(c.type&2&&c.type&0x10000)
  const row=(kind,condition)=>({id,zone,kind,condition})
  const note=condition=>notes.push(row('poza licznikiem',condition))
  function add(kind,condition,limit=true){
   const token=(c.alias||id)+':'+kind
   if(limit&&used.has(token))return
   if(limit)used.add(token)
   interactions.push({...row(kind,condition),worth:kind==='negacja'?3:kind==='lock'?2:2.5})
  }
  if(zone==='pole'&&key==='monsters'){
   const full=/(?:^|[.\n]\s*)(?:This card is )?unaffected by (?:all |any )?(?:other )?cards?'? effects?\.(?:\s|$)/i
   if(full.test(text))towers.push(row('pełna niewrażliwość',text.match(full)[0].trim().replace(/^\.\s*/,'')))
   else for(const s of text.split(/(?<=\.)\s+|\n/)){
    if(pointed(text,s)>others)continue
    if(/unaffected by/i.test(s))protection.push(row('odporność częściowa lub warunkowa',s))
    else if(/cannot be (?:targeted|destroyed)|(?:cannot|neither player can) target this card/i.test(s))protection.push(row('ochrona',s))
   }
  }
  if(zone==='set'&&!(trap||quickSpell))continue
  if(zone==='pole'&&(quickSpell||trap&&!(c.type&0x20000)))continue
  if(id===cat){
   if(zone==='pole'||zone==='GY'&&revive){
    const path=zone==='GY'?route+' ':''
    if(world)add('usuwanie',path+'Main Phase: przy Toon World poświęć potwora rywala. Potrzebny legalny potwór z ręki lub talii wymieniający Toon World.')
    else note(path+'Bez Toon World nie poświęci potwora rywala.')
   }
   continue
  }
  if(id===chimera&&zone==='GY'){note((revive?route+' ':'')+'Samo przywołanie nie zakłóca gry.');continue}
  if(zone==='pole'&&id===shuraig){
   const enabler=field.some(x=>x.id===52331012)||sources.some(x=>x.id===40975243&&x.zone==='set')
   if(revive||enabler)add('wygnanie',(revive?route:'Rugal lub Revolt: potrzebne legalne przywołanie Beast, Beast-Warrior lub Winged Beast.')+' Po przywołaniu innego takiego potwora wygnaj kartę z pola.')
   else note('Brak rozpoznanego przywołania Beast, Beast-Warrior lub Winged Beast w turze rywala.')
   continue
  }
  if(zone==='pole'&&id===8915275){add('usuwanie z GY','Raz na turę: wybierz kartę w GY rywala i odłóż na spód talii.',false);continue}
  if(zone==='pole'&&id===65711558){add('usuwanie','Wyślij kartę z ręki lub pola do GY. Zwróć odkrytą kartę rywala do ręki.');continue}
  if(zone==='set'&&id===53094821){
   if(world&&field.some(toon))add('negacja','Toon World i potwór Toon na polu. W odpowiedzi na aktywację S/T lub efektu potwora: zaneguj i zniszcz.')
   else note('Potrzeba Toon World i potwora Toon na polu.')
   continue
  }
  if((zone==='set'||zone==='pole')&&id===34298391){
   if(scan)add('negacja','Potwór Toon i czar Toon na polu lub w GY. Zadeklaruj nazwę spoza aktywacji w tym łańcuchu. Tylko aktywowane efekty, dopóki Mind Scan jest odkryty, do końca tury.')
   else note('Potrzeba potwora Toon i czaru Toon na polu lub w GY.')
   continue
  }
  const {blocks,segments}=parsePsct(text,c.type)
  const hard=blocks.some(b=>b.cats.includes('hopt'))
  for(const block of blocks){
   const parts=segments.filter(s=>s.effect===block.id),s=parts.map(p=>p.text).join('').trim()
   const effect=parts.filter(p=>p.part==='effect').map(p=>p.text).join('')||s.split(/[:;]/).at(-1)
   const hand=/discard this card|(?:send|banish|reveal) this card from your hand/i.test(s)
   const grave=/this card (?:from|in) your GY/i.test(s),away=/while (?:this card is )?banished|this banished card/i.test(s)
   const handTrap=zone==='ręka'&&trap&&/activate this card from your hand/i.test(text)&&(!/If you control no cards/i.test(text)||!sources.some(x=>x.zone==='pole'||x.zone==='set'))
   if(zone==='ręka'?!(hand||handTrap):zone==='GY'?!grave:zone==='wygnanie'?!away:hand||grave||away)continue
   if(/during your (?:own )?(?:turn|main|end|standby|draw)|if this card is (?:sent|banished|special summoned)/i.test(s))continue
   const fast=trap||quickSpell||block.cats.includes('quick')||/opponent's (?:turn|main phase)|when (?:your opponent|an? .*activates)|if your opponent|when a monster declares/i.test(s)
   const lock=/cards cannot be added from|(?:your opponent cannot|neither player can) (?:activate|special summon|add|banish|draw|summon|attack)/i.test(effect)
   if(!fast&&!(lock&&zone==='pole'&&!/[:;]/.test(s)))continue
   if(/special summon.*(?:negate (?:its|their) effects|return it to the hand)/i.test(effect))continue
   if(/discard 1 card/i.test(s)&&!frame.hand?.length)continue
   if(zone==='pole'&&pointed(text,s)>others){note('Efekt wymaga '+pointed(text,s)+' wskazywanych potworów; innych odkrytych potworów na polu: '+others+'.');continue}
   const kind=/\bnegate\b/i.test(effect)?'negacja':lock?'lock':
    /opponent|on the field|either GY/i.test(s)&&/\b(?:destroy|banish|shuffle|return|take control|place .*bottom|send .*to the GY)\b/i.test(effect)?'usuwanie':null
   if(kind){add(kind,handTrap||/any of these effects/i.test(s)?text:s,hard||kind==='lock');break}
  }
 }
 return {interactions,towers,protection,notes}
}
