function el(parent,tag,text,cls){
 const node=document.createElement(tag)
 if(text!=null)node.textContent=text
 if(cls)node.className=cls
 parent.append(node)
 return node
}
function arenaImage(pic,id,x){
 if(!x.url)return
 const img=el(pic,'img',null,'arena-sheet'+(x.type&0x1000000?' pendulum':''))
 img.alt=''
 img.onload=()=>pic.classList.add('loaded')
 img.src=x.url
}
export function renderFace(host,id,data,variant,url,translation){
 const [name,type,level,attack,defense,text,strings,attribute,race,markers]=data
 const x={name,type,level,attack,defense,text,strings,attribute,race,url}
 const lang=translation?.lang||'en'
 const face=c2Language(c2Face(x,{markers,scale:scales[id]}),lang)
 c2Pref={variant}
 const view=c2Card(host,id,x,face,null)
 view.card.lang=lang
 if(translation?.name)view.title=translation.name
 const parsed=translation&&trPsctView(translation)
 if(!translation||parsed)c2Fill(view,x,null,parsed)
 else{
  el(view.text,'p',translation.text,'c2-plain')
  c2Fit(view)
 }
 return ()=>{c2Watch?.unobserve(view.card);host.replaceChildren()}
}
