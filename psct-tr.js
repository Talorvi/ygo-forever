// Tłumaczenie z zachowaniem PSCT (bez DOM i bez node:*). Parser PSCT dzieli oryginał na części, model dostaje tekst ze znacznikami
// ⟦W1⟧ warunek, ⟦K2⟧ koszt, ⟦E3⟧ efekt, ⟦T4⟧ tekst bez części (wewnątrz: ⟦C⟧ cel, ⟦L⟧ łącznik, ⟦O⟧ inne wyróżnienie), każdy blok
// efektu w osobnym wierszu. Odpowiedź wraca do tej samej struktury co parsePsct: bloki, typy i kategorie z oryginału, tekst z tłumaczenia.
import {parsePsct} from './psct.js'

const TAG={condition:'W',cost:'K',effect:'E'}
const MARK=/⟦(\/?)([A-Z])(\d*)⟧/g
const OCG=/^\s*\*\s*The above text is unofficial and describes the card's functionality in the OCG\.?\s*$/i
export const stripMarks=s=>String(s??'').replace(MARK,'')
const blank=s=>!String(s??'').trim()
const ink=s=>/[\p{L}\p{N}]/u.test(s)
export const squash=s=>String(s??'').replace(/\s+/g,' ').trim()

// Plan tłumaczenia: pola pendulum/text z tekstem dla modelu (input), tekstem źródłowym (plain) i częściami (units). null: tekstu nie da się oznaczyć.
export function psctPlan(text,type=0){
 const src=String(text??'')
 if(!src.trim()||/[⟦⟧]/.test(src))return null
 const r=parsePsct(src,type)
 const block=new Map(r.blocks.map(b=>[b.id,b]))
 let field=/^\s*\[\s*Pendulum Effect\s*\]/i.test(src)?null:'text'
 const items=[],units=[]
 let cur=null,gap=[]
 const flush=()=>{items.push(...gap);gap=[]}
 for(const s of r.segments){
   const b=s.effect>=0?block.get(s.effect):null
   if(b?.kind==='header'&&!blank(s.text)){
     cur=null;flush()
     const head=/Pendulum Effect/i.test(s.text)?'pendulum':/Monster Effect/i.test(s.text)?'effect':/Flavor Text/i.test(s.text)?'flavor':'sep'
     items.push({head,seg:s,field:'head'})
     field=head==='pendulum'?'pendulum':head==='sep'?'sep':'text'
     continue
   }
   if(b?.kind==='note'&&OCG.test(s.text)){cur=null;flush();items.push({head:'ocg',seg:s,field:'head'});continue}
   if(s.kind==='break'||s.kind==='mark'){cur=null;flush();items.push({raw:s,field});continue}
   if(blank(s.text)){gap.push({raw:s,field});continue}
   if(field!=='pendulum'&&field!=='text')return null
   const label=s.kind==='label'
   const key=field+'|'+s.effect+'|'+(label?'label':s.part||'-')
   if(cur&&cur.key===key){cur.atoms.push(...gap.map(g=>g.raw),s);gap=[];continue}
   flush()
   cur={n:units.length+1,key,field,block:s.effect,part:label?null:s.part||null,label,tag:label?'T':TAG[s.part]||'T',atoms:[s]}
   units.push(cur);items.push({unit:cur,field})
 }
 flush()
 for(const u of units){
   // Kategorie całej części: wspólne dla fragmentów z tekstem (sama interpunkcja ich nie zmienia); reszta to wyróżnienia w środku.
   const solid=u.atoms.filter(a=>!blank(a.text)),inked=solid.filter(a=>ink(a.text)),base=inked.length?inked:solid
   u.cats=base.reduce((acc,a)=>acc.filter(k=>a.cats.includes(k)),[...base[0].cats])
   const bits=u.atoms.map(a=>({text:a.text,key:blank(a.text)?null:a.cats.filter(k=>!u.cats.includes(k)).sort().join(',')}))
   u.spans=[]
   let inner='',open=null
   bits.forEach((x,i)=>{
     let key=x.key
     if(key==null){const next=bits.slice(i+1).find(y=>y.key!=null);key=open&&next?.key===open.key?open.key:''}
     if(open&&key!==open.key){inner+='⟦/'+open.letter+'⟧';open=null}
     if(!open&&key){
       const cats=key.split(',')
       open={key,letter:cats.includes('target')?'C':cats.includes('conj')?'L':'O'}
       u.spans.push({letter:open.letter,cats});inner+='⟦'+open.letter+'⟧'
     }
     inner+=x.text
   })
   if(open)inner+='⟦/'+open.letter+'⟧'
   u.src=u.atoms.map(a=>a.text).join('')
   u.marked='⟦'+u.tag+u.n+'⟧'+inner+'⟦/'+u.tag+u.n+'⟧'
 }
 const fields={}
 for(const f of ['pendulum','text']){
   const list=items.filter(i=>i.field===f)
   if(!list.some(i=>i.unit))continue
   let input='',plain='',outside=''
   const seps=[]
   list.forEach((it,i)=>{
     if(it.unit){input+=it.unit.marked;plain+=it.unit.src;return}
     const s=it.raw,t=s.kind==='break'?'\n':s.text
     plain+=t
     if(s.kind==='mark'){input+=t;outside+=t;return}
     const prev=list[i-1]?.unit,next=list[i+1]?.unit
     // odstęp między blokami w jednym wierszu: dla modelu nowy wiersz, w wyniku oryginalny odstęp
     if(s.kind==='break'||prev&&next&&prev.block!==next.block&&!t.includes('\n')){input+='\n';seps.push(t);return}
     input+=t
   })
   const lead=input.length-input.trimStart().length,trail=input.length-input.trimEnd().length
   const nl=s=>(s.match(/\n/g)||[]).length,cut=nl(input.slice(0,lead)),end=nl(input.slice(input.length-trail))
   fields[f]={input:input.trim(),plain:plain.trim(),seps:seps.slice(cut,seps.length-end),outside:outside.replace(/\s/g,''),units:list.filter(i=>i.unit).map(i=>i.unit)}
 }
 if(!Object.keys(fields).length)return null
 return {fields,items,units,blocks:r.blocks,legacy:r.legacy,speed:r.speed}
}

const where=f=>f==='pendulum'?' (Efekt Pendulum)':''
const name=t=>'⟦'+t+'⟧'
function differ(want,have){
 let i=0
 while(i<want.length&&want[i]===have[i])i++
 if(i>=have.length||!have.includes(want[i])&&want.includes(have[i]))return 'brak znacznika '+name(want[i])
 if(i>=want.length||!want.includes(have[i])&&have.includes(want[i]))return 'nadmiarowy znacznik '+name(have[i])
 return 'znacznik '+name(have[i])+' zamiast '+name(want[i])
}
function readUnit(u,inner,loose){
 const toks=[...inner.matchAll(MARK)]
 const text=stripMarks(inner)
 const flat={text,pieces:[{text,extra:[]}]}
 const want=u.spans.flatMap(x=>[x.letter,'/'+x.letter]),have=toks.map(t=>t[1]+t[2])
 if(want.join()!==have.join()){loose.push('wyróżnienia w '+name(u.tag+u.n)+': '+differ(want,have));return flat}
 const pieces=[]
 let pos=0
 for(let i=0;i<toks.length;i+=2){
   const a=toks[i],b=toks[i+1],t=inner.slice(a.index+a[0].length,b.index)
   if(blank(t)){loose.push('puste wyróżnienie '+name(a[2])+' w '+name(u.tag+u.n));return flat}
   if(a.index>pos)pieces.push({text:inner.slice(pos,a.index),extra:[]})
   pieces.push({text:t,extra:u.spans[i/2].cats})
   pos=b.index+b[0].length
 }
 if(pos<inner.length)pieces.push({text:inner.slice(pos),extra:[]})
 return {text,pieces}
}
// Odpowiedź modelu ze znacznikami → teksty części. fatal: części nie da się przypisać (liczba, kolejność, typ, puste, tekst poza znacznikami);
// loose: zgubione wyróżnienia celu lub łącznika w części (część zostaje, bez wyróżnienia).
export function psctRead(plan,out){
 const fatal=[],loose=[],got=new Map()
 for(const [f,F] of Object.entries(plan.fields)){
   let s=String(out?.[f]??'')
   // jedna część bez znaczników w odpowiedzi: przypisanie jest jednoznaczne
   if(F.units.length===1&&!/[⟦⟧]/.test(s)){const u=F.units[0];s='⟦'+u.tag+u.n+'⟧'+s+'⟦/'+u.tag+u.n+'⟧'}
   const toks=[...s.matchAll(MARK)]
   if((s.match(/[⟦⟧]/g)||[]).length!==toks.length*2){fatal.push('znaczniki PSCT: uszkodzony znacznik'+where(f));continue}
   const parts=toks.filter(t=>t[3])
   const want=F.units.flatMap(u=>[u.tag+u.n,'/'+u.tag+u.n]),have=parts.map(t=>t[1]+t[2]+t[3])
   if(want.join()!==have.join()){fatal.push('znaczniki PSCT: '+differ(want,have)+where(f));continue}
   let pos=0,rest=''
   for(let i=0;i<parts.length;i+=2){
     const a=parts[i],b=parts[i+1],u=F.units[i/2]
     rest+=s.slice(pos,a.index)
     got.set(u.n,readUnit(u,s.slice(a.index+a[0].length,b.index),loose))
     pos=b.index+b[0].length
   }
   rest+=s.slice(pos)
   if(stripMarks(rest).replace(/\s/g,'')!==F.outside)fatal.push('znaczniki PSCT: tekst poza znacznikami „'+squash(stripMarks(rest)).slice(0,60)+'”'+where(f))
   for(const u of F.units)if(blank(got.get(u.n)?.text))fatal.push('znaczniki PSCT: pusty segment '+name(u.tag+u.n)+where(f))
 }
 return {ok:!fatal.length,fatal,loose,got}
}
// Tekst pola z przetłumaczonych części i oryginalnych odstępów, podziałów wierszy i punktów.
export function psctFieldText(plan,read,f){
 let t=''
 for(const it of plan.items){
   if(it.field!==f)continue
   if(it.unit)t+=read.got.get(it.unit.n).text
   else t+=it.raw.kind==='break'?'\n':it.raw.text
 }
 return t.trim()
}
// Odpowiedź bez poprawnych znaczników → zwykły tekst; wiersze bloków wracają do oryginalnych odstępów, jeśli ich liczba się zgadza.
export function psctFlat(plan,f,out){
 const text=stripMarks(out).trim(),seps=plan.fields[f]?.seps||[]
 const lines=text.split('\n')
 if(lines.length!==seps.length+1)return text
 return lines.map(l=>l.trim()).reduce((acc,l,i)=>acc+(seps[i-1].includes('\n')?'\n':' ')+l)
}
// Struktura do zapisu i widoku (kształt jak parsePsct): bloki z oryginału, segmenty z typem części i kategoriami oryginału, tekst tłumaczenia.
// heads: nagłówki Pendulum i dopisek OCG w języku tłumaczenia.
export function psctBuild(plan,read,heads={}){
 const segments=[]
 for(const it of plan.items){
   if(it.head){segments.push({text:heads[it.head]??it.seg.text,part:null,cats:[],effect:it.seg.effect});continue}
   if(it.raw){segments.push({text:it.raw.text,part:null,cats:[],effect:it.raw.effect,...(it.raw.kind?{kind:it.raw.kind}:{})});continue}
   const u=it.unit
   for(const p of read.got.get(u.n).pieces)if(p.text)
     segments.push({text:p.text,part:u.part,cats:[...new Set([...u.cats,...p.extra])],effect:u.block,...(u.label?{kind:'label'}:{})})
 }
 return {segments,blocks:plan.blocks.map(b=>({...b,cats:[...b.cats],parts:[...b.parts]})),legacy:plan.legacy,speed:plan.speed}
}
