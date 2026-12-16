// Heurystyczny parser PSCT (Problem-Solving Card Text): tekst + typ karty → segmenty z kategoriami.
// Bez DOM i bez zależności. Zdanie, którego nie umiemy sklasyfikować, zostaje bez części i bez kategorii.
const T={SPELL:2,TRAP:4,NORMAL:0x10,EFFECT:0x20,FUSION:0x40,RITUAL:0x80,SYNCHRO:0x2000,QUICK:0x10000,CONT:0x20000,EQUIP:0x40000,FIELD:0x80000,COUNTER:0x100000,XYZ:0x800000,PEND:0x1000000,LINK:0x4000000}
export function psctInfo(){
 return {
  parts:[
   ['condition','Warunek','W','Część przed dwukropkiem: kiedy i w jakiej sytuacji można aktywować efekt. Dwukropek oznacza, że efekt zaczyna łańcuch.'],
   ['cost','Koszt','K','Część przed średnikiem: to, co robisz przy aktywacji (koszt, wybór celu). Dzieje się od razu i nie wraca po negacji.'],
   ['effect','Efekt','E','Część po dwukropku lub średniku: to, co dzieje się przy rozpatrzeniu efektu.']],
  cats:[
   ['conj','Spójnik kolejności','⇢','„and”, „and if you do”, „also”, „then”, „also, after that” decydują, czy czynności dzieją się jednocześnie, czy po kolei, i czy druga zależy od pierwszej.'],
   ['hopt','Hard once per turn','①','Limit związany z nazwą karty, np. „You can only use this effect of … once per turn” albo „You can only activate 1 … per turn”. Druga kopia nie da kolejnego użycia. Obejmuje też limity na Duel, Chain i Battle Phase.'],
   ['sopt','Soft once per turn','◔','Samo „Once per turn:” (albo per Chain, Duel, Battle Phase) bez nazwy karty. Limit dotyczy tej kopii na polu, więc druga kopia lub ponowne przywołanie daje nowe użycie.'],
   ['restrict','Ograniczenie / lock','⛔','Ograniczenie nakładane na gracza: „you cannot … for the rest of this turn”, „the turn you activate…”, „cannot … except …”.'],
   ['summon','Warunek przywołania','▲','Jak wolno przywołać kartę: „Cannot be Normal Summoned/Set”, „Must be Special Summoned by…”, „Must first be…”, linia materiałów potwora z Extra Decku.'],
   ['continuous','Efekt ciągły','∞','Zdanie bez dwukropka i średnika: działa bez aktywacji i nie zaczyna łańcucha.'],
   ['target','Cel','◎','Słowo „target” i wskazywany cel. Cel wybierasz przy aktywacji, więc rywal widzi go przed odpowiedzią.'],
   ['quick','Quick Effect','⚡','„(Quick Effect)” lub „During either player’s turn”: efekt o Spell Speed 2, do użycia także w turze rywala i w odpowiedzi w łańcuchu.'],
   ['trigger','Trigger Effect','↯','„If …:” lub „When …:” opisujące zdarzenie: efekt aktywujesz po tym zdarzeniu.'],
   ['timing','When… you can','⚠','Opcjonalny efekt „When …: You can”. Jeśli zdarzenie nie było ostatnią rzeczą, która się wydarzyła, efekt może przepaść (missed timing).']]}
}
function scan(s){
 // q: zawartość cudzysłowów zamaskowana, p: dodatkowo zawartość nawiasów. Długość bez zmian.
 const even=(s.match(/"/g)||[]).length%2===0
 let q='',p='',quoted=false,depth=0
 for(let i=0;i<s.length;i++){
   const ch=s[i]
   if(ch==='"'&&even){quoted=!quoted;q+=ch;p+=ch}
   else if(quoted){q+='q';p+='q'}
   else if(ch==='('){depth++;q+=ch;p+=depth>1?'p':ch}
   else if(ch===')'&&depth){depth--;q+=ch;p+=depth?'p':ch}
   else{q+=ch;p+=depth?'p':ch}
 }
 return {q,p}
}
const SHORT=/(?:^|[\s(])(?:[A-Z]|vs|etc|No|Lv|Mr|Mrs|Dr|St|Jr|e\.g|i\.e)$/
function sentences(q,p){
 const out=[]
 let from=0
 while(from<p.length&&/\s/.test(p[from]))from++
 for(let i=from;i<p.length;i++){
   const stop='.!?'.includes(p[i])||p[i]===')'&&q[i-1]==='.'
   if(!stop)continue
   if(p[i]==='.'&&SHORT.test(p.slice(from,i)))continue
   const rest=p.slice(i+1),gap=rest.match(/^\s*/)[0].length
   if(rest.length>gap&&(!gap||!/[A-Z"(●•①-⑳]/.test(rest[gap])))continue
   out.push([from,i+1])
   from=i+1+gap;i=from-1
 }
 if(from<p.length)out.push([from,p.trimEnd().length])
 return out.filter(([a,b])=>b>a)
}
const all=(re,s)=>[...s.matchAll(re)].map(m=>[m.index,m.index+m[0].length])
const overlaps=(a,list)=>list.some(b=>a[0]<b[1]&&b[0]<a[1])
const SUMMON=[/^Cannot be (?:Normal|Special|Tribute|Flip|Fusion|Synchro|Xyz|Link|Ritual|Pendulum) Summoned/,/^Cannot be (?:Normal Summoned\/)?Set\b/,/^Must (?:first )?be (?:either )?(?:Normal|Special|Tribute|Fusion|Synchro|Xyz|Link|Ritual|Pendulum) Summoned/,
 /^This card (?:can only|cannot|can) be (?:Normal|Special|Tribute|Ritual|Fusion|Synchro|Xyz|Link) Summoned/,/^You can (?:also )?(?:Normal |Special |Tribute |Ritual |Fusion |Synchro |Xyz |Link )?Summon this card\b/,
 /^To (?:Normal|Special|Tribute|Ritual|Fusion|Synchro|Xyz|Link) Summon this card\b/,/^For this card's (?:Fusion|Synchro|Xyz|Link|Ritual) Summon\b/,/^Requires? \d+ Tributes?\b/,
 /\bSpecial Summon this card \(from (?:your|the|either) [^)]*\)/]
const LOCK=[/^(?:You|Your opponent|Neither player|Both players|Each player) (?:cannot|can only)\b/,/^(?:This card |It )?[Cc]annot (?:attack|be used as|declare|be Tributed)\b/]
const FOLLOW=/^(?:It|They|That|Those|Then|If you do|If it does|Also|After that|Otherwise|This turn|Until|When this effect resolves)\b/
const ACT=/^(?:Add|Send|Destroy|Special Summon|Normal Summon|Fusion Summon|Ritual Summon|Synchro Summon|Xyz Summon|Link Summon|Draw|Target|Banish|Negate|Excavate|Return|Shuffle|Set|Take|Look|Reveal|Discard|Tribute|Change|Equip|Place|Pay|Apply|Declare|Each player|Both players|Inflict|Gain|Roll|Toss|Select|Choose|Detach|Attach|Move|Switch|Halve|Double|Remove|Flip)\b/
const OLD=/\b(?:removed? from play|side of the field|Graveyard|successfully|Spell or Trap Cards?|Monster Card Zone)\b|-Type\b/
const OLDSTART=/^(?:When|If|Once per turn,|FLIP|During|Each time|At the|You can (?:Tribute|discard|pay|remove|send|banish|offer))\b/
const STATE=/^If (?:(?:you|your opponent|either player|neither player|both players) (?:control|controls|have|has)\b|there (?:is|are)\b|(?:this card|it) is in\b)/
const EVENT=/^(?:If|When|Each time|At the (?:start|end) of|During (?:the|each|your|your opponent's) (?:End|Standby|Draw) Phase)\b/
function tagSpans(q,ranges,lead){
 // Kategorie wewnątrz zdania. ranges: [from,to,part] części aktywowanego efektu.
 const tags=[]
 const hard=[],soft=[]
 for(const m of q.matchAll(/\b(?:but )?you can only (?:use|activate|apply|gain|(?:\w+ )?Summon) [^.;:()]*?\b(?:once|twice|thrice) (?:per|during|while|each) [^.;:()]*|\bYou can only (?:activate|use|control|(?:\w+ )?Summon) (?:1|one) [^.;:(),]*?\bper turn\b|\b(?:This effect|Each effect|This card's effect) can (?:only be|be) (?:used|activated) (?:only )?once [^.;:()]*/gi)){
   const span=[m.index,m.index+m[0].length]
   ;(/"/.test(m[0])||/ (?:1|one) /.test(m[0])&&/per turn$/i.test(m[0])?hard:soft).push(span)
 }
 for(const span of all(/\b(?:once|twice|thrice) per (?:turn|Chain|Duel|Battle Phase)\b/gi,q))if(!overlaps(span,hard)&&!overlaps(span,soft))soft.push(span)
 for(const s of hard)tags.push([...s,'hopt'])
 for(const s of soft)tags.push([...s,'sopt'])
 const limits=[...hard,...soft]
 const locks=[]
 for(const re of [/\b(?:you|your opponent|neither player|both players|each player|they|players) (?:cannot|can only|can also only)\b[^.;:]*?(?:for the rest of th(?:is|e) (?:turn|Duel)|the turn you activate[^.,;:]*|until the end of [^.,;:]*?turn|this turn\b)(?:, except [^.;:]*)?/gi,
   /\bfor the rest of th(?:is|e) (?:turn|Duel)[^.;:]*?\b(?:cannot|can only)\b[^.;:]*/gi,/\bneither player can\b[^.;:]*/gi,/\b(?:you|your opponent) cannot\b[^.;:]*?, except [^.;:]*/gi])
   for(const span of all(re,q))if(!overlaps(span,limits)&&!overlaps(span,locks))locks.push(span)
 for(const s of locks)tags.push([...s,'restrict'])
 for(const m of q.matchAll(/\btarget(?:ing)? (?:(?:up to|exactly|a total of|any number of) )?(?:\d+|an?|that|the|those|all|both|your|their|this)\b[^;:.]*?(?=;|:|\.|, then\b|, and if\b|, also\b|$)/gi)){
   if(/\battacks?\b/i.test(m[0])||/\b(?:cannot|must) $/i.test(q.slice(0,m.index)))continue
   tags.push([m.index,m.index+m[0].length,'target'])
 }
 for(const s of all(/\b(?:that|those|the|both|either|first|second|same) targets?\b|\bthe targeted (?:monster|card)s?\b/gi,q))if(!tags.some(t=>t[2]==='target'&&overlaps(s,[t])))tags.push([...s,'target'])
 for(const s of all(/\(Quick Effect\)|\bduring either player's (?:turn|\w+ (?:Phase|Step))/gi,q))tags.push([...s,'quick'])
 // Spójniki tylko w koszcie i efekcie, poza limitami użycia.
 const zones=ranges.filter(r=>r[2]!=='condition')
 const inside=s=>zones.some(z=>s[0]>=z[0]&&s[1]<=z[1])&&!overlaps(s,limits)
 const joins=[]
 for(const re of [/\balso,? after that\b,?/gi,/\band if (?:you do|it does)\b,?/gi,/(?<![a-z] )\bthen\b,?/gi,/(?<=, )also\b,?|\balso,/gi,
   /\band(?= (?:destroy|draw|discard|banish|send|add|return|shuffle|negate|inflict|gain|take|place|change|equip|reveal|excavate|tribute|detach|attach|set|special summon)\b)/gi])
   for(const s of all(re,q))if(inside(s)&&!overlaps(s,joins))joins.push(s)
 for(const s of joins)tags.push([...s,'conj'])
 const cond=ranges.find(r=>r[2]==='condition')
 if(cond&&lead.trigger){
   const text=q.slice(cond[0],cond[1]).replace(/^Once per (?:turn|Chain|Duel|Battle Phase),? /,'')
   const fast=tags.some(t=>t[2]==='quick')
   if(!fast&&EVENT.test(text)&&!STATE.test(text)&&!/^When this card is activated/.test(text)){
     tags.push([cond[0],cond[1],'trigger'])
     if(/^When\b/.test(text)&&/^\s*You can\b/.test(q.slice(cond[1])))tags.push([cond[0],cond[1],'timing'])
   }
 }
 return tags
}
function pieces(text,ranges,tags){
 // Tnie zdanie w każdym miejscu zmiany części lub kategorii.
 const cuts=new Set([0,text.length])
 for(const [a,b] of [...ranges,...tags]){cuts.add(a);cuts.add(b)}
 const at=[...cuts].filter(x=>x>=0&&x<=text.length).sort((a,b)=>a-b),out=[]
 for(let i=0;i<at.length-1;i++){
   const a=at[i],b=at[i+1]
   const part=ranges.find(r=>a>=r[0]&&b<=r[1])?.[2]||null
   const cats=[...new Set(tags.filter(t=>a>=t[0]&&b<=t[1]).map(t=>t[2]))]
   const raw=text.slice(a,b),body=raw.trimStart(),pad=raw.length-body.length
   if(pad)out.push({text:raw.slice(0,pad),part:null,cats:[]})
   if(body)out.push({text:body,part,cats})
 }
 return out
}
export function parsePsct(text,type=0){
 text=String(text??'')
 const segments=[],blocks=[]
 const spell=type&T.SPELL,trap=type&T.TRAP
 const oneShot=spell&&!(type&(T.CONT|T.EQUIP|T.FIELD))||trap&&!(type&T.CONT)
 const extra=!spell&&!trap&&type&(T.FUSION|T.SYNCHRO|T.XYZ|T.LINK)
 const whole=scan(text).p
 const marked=/[:;]/.test(whole.replace(/^\[.*\]$/gm,''))
 const legacy=!marked&&!(type&T.NORMAL&&!(type&T.PEND))&&OLD.test(text)
 const speed=trap?(type&T.COUNTER?'counter':'trap'):spell&&type&T.QUICK?'quickplay':null
 let section=type&T.NORMAL&&!(type&T.PEND)&&!spell&&!trap?'flavor':'main',first=true,colonSeen=false
 let open=null // ostatnie zdanie, do którego mogą należeć punkty ●
 const block=(kind,parent)=>{blocks.push({id:blocks.length,kind,cats:[],parts:[],...(parent==null?{}:{parent})});return blocks.length-1}
 const push=(id,list)=>{
   for(const s of list){
     segments.push({...s,effect:id})
     if(id<0)continue
     const b=blocks[id]
     for(const k of s.cats)if(!b.cats.includes(k))b.cats.push(k)
     if(s.part&&!b.parts.includes(s.part))b.parts.push(s.part)
   }
 }
 const plain=(kind,str)=>push(block(kind),[{text:str,part:null,cats:[]}])
 function sentence(str,q,p,id,lineStart){
   // Zwraca opis zdania; segmenty trafiają do bloku id albo nowego.
   const aside=/^\(.*\)$/.test(str.trim())
   let colon=-1,semi=-1
   if(!aside){
     for(let i=0;i<p.length;i++)if(p[i]===':'&&(i+1===p.length||p[i+1]===' ')){colon=i;break}
     semi=p.indexOf(';',colon+1)
   }
   const ranges=[]
   if(colon>=0)ranges.push([0,colon+1,'condition'])
   if(semi>=0)ranges.push([colon+1,semi+1,'cost'])
   const activated=colon>=0||semi>=0
   const tail=Math.max(colon,semi)+1
   if(activated&&str.slice(tail).trim())ranges.push([tail,str.length,'effect'])
   let kind='effect',join=false
   const lead={trigger:!trap&&!(oneShot&&!colonSeen)}
   if(colon>=0)colonSeen=true
   let tags
   if(activated)tags=tagSpans(q,ranges,lead)
   else{
     tags=tagSpans(q,[[0,str.length,'effect']],lead)
     const limit=tags.filter(t=>t[2]==='hopt'||t[2]==='sopt').reduce((n,t)=>n+t[1]-t[0],0)
     const follows=id!=null&&open?.activated&&!lineStart
     const old=legacy&&OLDSTART.test(str)&&/,/.test(p)
     if(aside){join=id!=null;kind='aside';tags=tags.filter(t=>t[2]==='hopt'||t[2]==='sopt')}
     else if(limit>str.length*.6){join=id!=null&&/\bthis effect\b/i.test(q)&&!lineStart;tags=tags.filter(t=>t[2]==='hopt'||t[2]==='sopt')}
     else if(SUMMON.some(re=>re.test(q))){tags=[[0,str.length,'summon']]}
     else if(LOCK.some(re=>re.test(q))||tags.some(t=>t[2]==='restrict'&&t[1]-t[0]>str.length*.8)){tags=tags.filter(t=>t[2]!=='restrict'&&t[2]!=='conj');tags.push([0,str.length,'restrict'])}
     else if(follows&&(FOLLOW.test(str)||/\bthis effect\b/i.test(q))){
       join=true
       if(FOLLOW.test(str))ranges.push([0,str.length,'effect'])
       else tags=tags.filter(t=>t[2]!=='conj')
     }
     else if(old){
       tags=tags.filter(t=>t[2]!=='conj')
       const m=p.match(/^When\b[^.]*?, you can\b/)
       if(m)tags.push([0,m[0].length,'trigger'],[0,m[0].length,'timing'])
     }
     else if(oneShot){
       if(ACT.test(str)&&!/^Activate\b/.test(str))ranges.push([0,str.length,'effect'])
       else tags=tags.filter(t=>t[2]!=='conj')
     }
     else if(/^Activate (?:this card|only)\b/.test(str))tags=tags.filter(t=>t[2]!=='conj')
     else if(section==='main'||section==='pendulum'){tags=tags.filter(t=>t[2]!=='conj');tags.push([0,str.length,'continuous'])}
   }
   const target=join?id:block(kind)
   push(target,pieces(str,ranges,tags))
   return {id:target,activated:activated||ranges.some(r=>r[2]==='effect'),ended:semi>=0&&!str.slice(semi+1).trim()||colon>=0&&!str.slice(colon+1).trim(),
     lists:/\b(?:these|the following|following)\b/i.test(colon>=0?q.slice(colon):q)?'body':/\b(?:these|the following)\b/i.test(q)?'condition':null,continuous:tags.some(t=>t[2]==='continuous')}
 }
 for(const line of text.split(/(\r?\n)/)){
   if(!line)continue
   if(/^\r?\n$/.test(line)){push(-1,[{text:line,part:null,cats:[],kind:'break'}]);continue}
   const trimmed=line.trim()
   if(!trimmed){push(-1,[{text:line,part:null,cats:[]}]);continue}
   const head=trimmed.match(/^\[\s*(Pendulum Effect|Monster Effect|Flavor Text)\s*\]$/i)
   if(head){
     section=/pendulum/i.test(head[1])?'pendulum':/flavor/i.test(head[1])?'flavor':type&T.NORMAL?'flavor':'main'
     first=true;open=null;plain('header',line);continue
   }
   if(/^-{5,}$/.test(trimmed)){plain('header',line);open=null;continue}
   if(/^\*/.test(trimmed)){plain('note',line);continue}
   if(section==='flavor'){plain('flavor',line);continue}
   const {q,p}=scan(line)
   const dot=trimmed.match(/^(?:●|•|[①-⑳])\s*/)
   if(dot){
     const at=line.indexOf(dot[0])+dot[0].length,body=line.slice(at)
     const id=block('bullet',open?.id)
     push(id,[{text:line.slice(0,at),part:null,cats:[],kind:'mark'}])
     const {q:bq,p:bp}=scan(body)
     const role=open?.lists==='condition'?'condition':open?.activated&&(open.lists||open.ended)?'effect':open?.continuous&&open.lists?'continuous':null
     const colon=[...bp].findIndex((ch,i)=>ch===':'&&(i+1===bp.length||bp[i+1]===' '))
     if(colon>=0&&colon<26&&!/^(?:If|When|During|Once|You|At|Each|\()/.test(body)){
       push(id,[{text:body.slice(0,colon+1),part:null,cats:[],kind:'label'}])
       const rest=body.slice(colon+1)
       push(id,pieces(rest,role&&role!=='continuous'?[[0,rest.length,role]]:[],role==='continuous'?[[0,rest.length,'continuous']]:[]))
     }else if(colon>=0||bp.includes(';')){
       const keep=open
       const r=sentence(body,bq,bp,null,true)
       // sentence() otworzyło własny blok; przenieś jego segmenty do punktu
       for(const s of segments)if(s.effect===r.id)s.effect=id
       Object.assign(blocks[id],{cats:[...new Set([...blocks[id].cats,...blocks[r.id].cats])],parts:[...new Set([...blocks[id].parts,...blocks[r.id].parts])]})
       blocks[r.id].kind='merged';open=keep
     }else{
       const tags=tagSpans(bq,role==='effect'?[[0,body.length,'effect']]:[],{trigger:false}).filter(t=>role==='effect'||t[2]!=='conj')
       if(role==='continuous')tags.push([0,body.length,'continuous'])
       push(id,pieces(body,role&&role!=='continuous'?[[0,body.length,role]]:[],tags))
     }
     continue
   }
   if(extra&&first&&section==='main'&&!/[:;]/.test(p)&&!/\.\s/.test(p.trim())&&!/^\(/.test(trimmed)){
     // Pierwsza linia potwora z Extra Decku to materiały.
     first=false
     push(block('materials'),pieces(line,[],[[line.length-line.trimStart().length,line.trimEnd().length,'summon']]))
     continue
   }
   if(!/^\(/.test(trimmed))first=false
   let at=0,id=null,lineStart=true
   for(const [a,b] of sentences(q,p)){
     if(a>at)push(id??-1,[{text:line.slice(at,a),part:null,cats:[]}])
     const r=sentence(line.slice(a,b),q.slice(a,b),p.slice(a,b),id,lineStart)
     if(blocks[r.id].kind!=='aside')open=r
     id=r.id;at=b;lineStart=false
   }
   if(at<line.length)push(id??-1,[{text:line.slice(at),part:null,cats:[]}])
 }
 return {segments,blocks:blocks.filter(b=>b.kind!=='merged'),legacy,speed}
}
// Źródło obrażeń rywala w tekście karty (wariant „1.3 • FTK / obrażenia”), null gdy go nie ma:
// {kind:'activate', fuel:'normal'|'spell'|'trap', amount}: „Each time a Normal Spell Card is activated, inflict N damage to your opponent”;
// {kind:'tribute', amount, once}: efekt z kosztem „Tribute 1 monster” zadający N obrażeń rywalowi (once: z limitem użyć).
export function burnSource(text,type=0){
 const t=String(text??'').replace(/\s+/g,' ')
 const each=t.match(/Each time (?:a|an|you activate a|you activate an) ?(Normal Spell|Spell|Trap)(?: Card)?(?: is activated)?, inflict (\d+) damage to your opponent/i)
 if(each)return {kind:'activate',fuel:each[1].toLowerCase()==='normal spell'?'normal':each[1].toLowerCase(),amount:Number(each[2])}
 const {segments,blocks}=parsePsct(text,type)
 for(const b of blocks){
   const part=p=>segments.filter(s=>s.effect===b.id&&s.part===p).map(s=>s.text).join(' ')
   const dmg=part('effect').match(/inflict (\d+) damage to your opponent/i)
   if(dmg&&/\bTribute (?:1|one) monster\b/i.test(part('cost')))return {kind:'tribute',amount:Number(dmg[1]),once:b.cats.includes('hopt')||b.cats.includes('sopt')}
 }
 return null
}
