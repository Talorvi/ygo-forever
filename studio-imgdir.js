// Katalog z obrazkami kart wskazany w przeglądarce: indeks kod → File albo uchwyt pliku, bez czytania i kopiowania treści.
// Moduł nie zna DOM ani zegara: przerwę między partiami i tworzenie URL-i podaje wywołujący. Wklejany do studio.html.
// Warianty: full (cała karta), art (ilustracja bez ramki, arena i nowy wygląd karty), small (miniatura).
export const IMGDIR_FOLDERS={full:'full',cropped:'art',cards_cropped:'art',small:'small',cards_small:'small'}
const IMGDIR_NAME=/^(\d{1,9})(\.art)?\.(png|jpe?g|webp)$/i

// Ścieżka względna z nazwą wskazanego katalogu ("images/cropped/1.jpg") → {id,kind,depth,folder} albo null.
// Najbliższy folder o znanej nazwie wyznacza wariant; plik .art to zawsze ilustracja; poza znanymi folderami – cała karta.
export function imgdirClassify(path){
 const parts=String(path).split(/[\\/]+/).filter(Boolean),name=parts.pop()
 const m=IMGDIR_NAME.exec(name||'')
 if(!m||Number(m[1])<1)return null
 const id=Number(m[1]),depth=parts.length
 let folder=null
 for(let i=parts.length-1;i>=0&&!folder;i--)if(Object.hasOwn(IMGDIR_FOLDERS,parts[i].toLowerCase()))folder=parts[i].toLowerCase()
 return {id,kind:m[2]?'art':folder?IMGDIR_FOLDERS[folder]:'full',depth,folder}
}
// entries: (asynchroniczny) ciąg {path, src}; src to File albo FileSystemFileHandle.
// Co `batch` plików: progress(liczba) i await pause(), żeby strona nie zamarzła.
export async function imgdirIndex(entries,{name='',batch=500,pause=()=>Promise.resolve(),progress=()=>{},signal}={}){
 const kinds={full:new Map(),art:new Map(),small:new Map()},where=new Map(),clashed=new Set(),folders=new Set()
 let files=0,skipped=0,flat=0
 for await (const e of entries){
   if(signal?.aborted)throw signal.reason??Error('Przerwano')
   files++
   const c=imgdirClassify(e.path)
   if(!c)skipped++
   else{
     const key=c.kind+':'+c.id,old=where.get(key)
     if(c.folder)folders.add(c.folder);else flat++
     // płytszy plik wygrywa; dwa na tej samej głębokości w różnych miejscach to nazwa niejednoznaczna
     if(!old||c.depth<old){where.set(key,c.depth);clashed.delete(key);kinds[c.kind].set(c.id,e.src)}
     else if(c.depth===old)clashed.add(key)
   }
   if(files%batch===0){progress(files);await pause()}
 }
 for(const key of clashed){const [kind,id]=key.split(':');kinds[kind].delete(Number(id))}
 progress(files)
 const root=String(name).toLowerCase()
 const layout=Object.hasOwn(IMGDIR_FOLDERS,root)&&folders.size===1&&!flat?'sub':folders.size&&flat?'mixed':folders.size?'app':'flat'
 return {name,kinds,files,skipped,clash:clashed.size,broken:0,layout}
}
// Uchwyty (showDirectoryPicker) → File: getFile() nie czyta treści, a daje synchroniczne URL-e. Partiami, z postępem.
export async function imgdirResolve(index,{batch=400,pause=()=>Promise.resolve(),progress=()=>{},signal}={}){
 const todo=[]
 for(const map of Object.values(index.kinds))for(const [id,src] of map)if(typeof src?.getFile==='function')todo.push([map,id,src])
 for(let i=0;i<todo.length;i+=batch){
   if(signal?.aborted)throw signal.reason??Error('Przerwano')
   await Promise.all(todo.slice(i,i+batch).map(async([map,id,h])=>{
     try{map.set(id,await h.getFile())}catch{map.delete(id);index.broken++}
   }))
   progress(Math.min(i+batch,todo.length),todo.length)
   await pause()
 }
 return index
}
// Pierwszy dostępny plik dla karty w podanej kolejności wariantów.
export function imgdirPick(index,id,order){
 if(!index)return null
 for(const kind of order){const f=index.kinds[kind]?.get(id);if(f)return f}
 return null
}
export function imgdirStats(index){
 const k=index.kinds,cards=new Set([...k.full.keys(),...k.art.keys(),...k.small.keys()])
 return {cards:cards.size,full:k.full.size,art:k.art.size,small:k.small.size,files:index.files,skipped:index.skipped,clash:index.clash,broken:index.broken,layout:index.layout}
}
// Object URL tworzony dopiero przy pierwszym użyciu; najdawniej używane powyżej limitu są zwalniane (LRU).
export function imgdirUrls({limit=1000,create,revoke}){
 const live=new Map()
 return {
   get(file){
     let url=live.get(file)
     if(url){live.delete(file);live.set(file,url);return url}
     url=create(file);live.set(file,url)
     for(const [f,u] of live){if(live.size<=limit)break;live.delete(f);revoke(u)}
     return url
   },
   clear(){for(const u of live.values())revoke(u);live.clear()},
   get size(){return live.size}
 }
}
// Jak wybrać katalog: 'handle' (showDirectoryPicker, da się zapamiętać), 'input' (webkitdirectory, do zamknięcia strony)
// albo null – telefony i tablety zwykle nie wybierają katalogów, nawet gdy atrybut istnieje.
export function imgdirSupport({userAgent='',mobile,touch=0,picker=false,directory=false}={}){
 const phone=mobile??(/Android|iPhone|iPad|iPod|Mobile/i.test(userAgent)||/Macintosh/.test(userAgent)&&touch>1)
 if(phone)return null
 return picker?'handle':directory?'input':null
}
// Rekurencyjny spis katalogu z uchwytu (bez ukrytych folderów, do 8 poziomów).
export async function* imgdirWalk(dir,path=dir.name,depth=8){
 for await (const [name,h] of dir.entries()){
   if(h.kind==='file')yield {path:path+'/'+name,src:h}
   else if(h.kind==='directory'&&depth>0&&!name.startsWith('.'))yield* imgdirWalk(h,path+'/'+name,depth-1)
 }
}
