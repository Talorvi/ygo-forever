const CITRINITAS=37279096,CONTACT=75047173,COSMO=90050480,NEOS=89943723
const LINK=0x4000000

// view uses boardEffects' code arrays; lookup resolves those codes like its second argument.
export function planPotential(view={},lookup=view.lookup){
 const resolve=typeof lookup==='function'?lookup:()=>null
 const down=[...(view.facedown||[])]
 const field={}
 for(const zone of ['monsters','spells'])field[zone]=(view[zone]||[]).map(code=>{
  const i=down.indexOf(code),set=i!==-1
  if(set)down.splice(i,1)
  return {code,set,card:resolve(code)}
 })
 const out=[]
 const monsters=field.monsters.filter(x=>!x.set)
 if(monsters.some(x=>x.code===CITRINITAS)&&monsters.some(x=>x.card&&(x.card.type&LINK)&&/Power Patron/i.test(x.card.name||''))){
  for(const {code,card} of monsters){
   if(!card||!/Ars Magna/i.test(card.name||''))continue
   for(const sentence of (card.text||'').split(/(?<=\.)\s+|\n+/)){
    if(!/[:;]/.test(sentence)||/During your Main Phase|Quick Effect|once per opponent's turn/i.test(sentence))continue
    if(/this card (?:from|is (?:sent |added )?(?:to|in)) (?:your |the )?(?:hand|GY|graveyard|banished|banishment|extra deck)|while this card is banished/i.test(sentence))continue
    out.push({code,kind:'granted',text:sentence.trim(),sure:false,missing:[]})
   }
  }
 }
 if(field.spells.some(x=>x.code===CONTACT&&x.set)){
  const zones=['hand','monsters','spells','grave','banished']
  const complete=zones.every(z=>Array.isArray(view[z]))&&Array.isArray(view.extra)&&Array.isArray(view.facedown)
  const ids=zones.flatMap(z=>view[z]||[])
  const cards=ids.map(code=>({code,card:resolve(code)}))
  const unknown=!complete||cards.some(x=>!x.card)
  const neos=cards.some(x=>x.code===NEOS||x.card?.name==='Elemental HERO Neos')
  const spacians=cards.filter(x=>/Neo-Spacian/i.test(x.card?.name||''))
  const attrs=new Set(spacians.map(x=>Number(x.card.attribute)).filter(x=>Number.isInteger(x)&&x>0&&(x&(x-1))===0))
  const missing=[]
  if(unknown||spacians.some(x=>!Number(x.card.attribute)))missing.push('nieznane')
  else{
   if(!neos)missing.push('Elemental HERO Neos')
   if(attrs.size<3)missing.push('3 różne atrybuty Neo-Spacian')
  }
  if(!Array.isArray(view.extra)){if(!missing.includes('nieznane'))missing.push('nieznane')}
  else if(!view.extra.includes(COSMO))missing.push('Elemental HERO Cosmo Neos w Extra Decku')
  out.push({code:CONTACT,kind:'plan',text:'Cosmo Neos w turze rywala',sure:false,missing})
 }
 return out
}
