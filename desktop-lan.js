import {randomBytes,randomInt,timingSafeEqual} from 'node:crypto'
import {networkInterfaces} from 'node:os'
// Tryb sieci lokalnej (--lan / TCG_LAN=1): telefon w tej samej sieci wchodzi przez adres prywatny komputera po sparowaniu kodem.
export const PAIR_TTL=30*60*1000,SESSION_TTL=30*24*3600*1000,COOKIE='tcg_lan'
const ALPHABET='abcdefghjkmnpqrstuvwxyz23456789',MAX_TRIES=10,MAX_SESSIONS=20
const v4=ip=>{
 const m=/^(?:::ffff:)?(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/i.exec(ip||'')
 return m&&m.slice(1).every(x=>+x<256)?m.slice(1).map(Number):null
}
// Adresy prywatne IPv4 według RFC 1918.
export function privateIPv4(ip){
 const a=v4(ip)
 return !!a&&(a[0]===10||a[0]===172&&a[1]>=16&&a[1]<=31||a[0]===192&&a[1]===168)
}
export const loopback=ip=>ip==='::1'||v4(ip)?.[0]===127
// Prywatne adresy tego komputera; najpierw 192.168.x (zwykle Wi-Fi lub Ethernet), potem 10.x i 172.16–31.x (często VPN).
export function lanAddresses(list=networkInterfaces()){
 const rank=ip=>ip.startsWith('192.168.')?0:ip.startsWith('10.')?1:2
 const all=Object.values(list).flat().filter(i=>i&&(i.family==='IPv4'||i.family===4)&&!i.internal&&privateIPv4(i.address)).map(i=>i.address)
 return [...new Set(all)].sort((a,b)=>rank(a)-rank(b))
}
export function cookies(header=''){
 const out={}
 for(const part of header.split(';')){const i=part.indexOf('=');if(i>0)out[part.slice(0,i).trim()]=part.slice(i+1).trim()}
 return out
}
export class LanAccess{
 constructor({port,enabled=false,now=Date.now,addresses=lanAddresses,extra=[]}){
   Object.assign(this,{port,enabled,now,addresses,extra:extra.filter(privateIPv4)})
   this.sessions=new Map()
   if(enabled)this.renew()
 }
 hosts(){return [...new Set([...this.addresses(),...this.extra])]}
 url(){const ip=this.hosts()[0];return ip?'http://'+ip+':'+this.port:null}
 renew(){
   this.code=Array.from({length:8},()=>ALPHABET[randomInt(ALPHABET.length)]).join('')
   this.until=this.now()+PAIR_TTL;this.used=false;this.tries=0
   return this.code
 }
 state(){return this.used?'used':this.tries>=MAX_TRIES?'blocked':this.now()>=this.until?'expired':'active'}
 // 'local' • okno na tym komputerze, 'lan' • urządzenie w sieci prywatnej, null • odrzucone (obcy Host, DNS rebinding, adres publiczny).
 classify(host,remote){
   if(host==='127.0.0.1:'+this.port&&loopback(remote))return 'local'
   if(!this.enabled||!(loopback(remote)||privateIPv4(remote)))return null
   return this.hosts().some(ip=>host===ip+':'+this.port)?'lan':null
 }
 session(cookieHeader){
   const id=cookies(cookieHeader)[COOKIE],at=id&&this.sessions.get(id)
   if(!at)return false
   if(this.now()-at>SESSION_TTL){this.sessions.delete(id);return false}
   return true
 }
 // Kod jest jednorazowy, ważny PAIR_TTL i blokuje się po MAX_TRIES błędnych próbach; nowy kod tylko z okna lokalnego.
 redeem(code){
   if(this.state()!=='active')return null
   const a=Buffer.from(String(code||'').toLowerCase()),b=Buffer.from(this.code)
   if(a.length!==b.length||!timingSafeEqual(a,b)){this.tries++;return null}
   this.used=true
   const id=randomBytes(32).toString('hex')
   this.sessions.set(id,this.now())
   while(this.sessions.size>MAX_SESSIONS)this.sessions.delete(this.sessions.keys().next().value)
   return id
 }
 revoke(){this.sessions.clear()}
 cookie(id){return COOKIE+'='+id+'; HttpOnly; SameSite=Strict; Path=/; Max-Age='+SESSION_TTL/1000}
 info(){
   if(!this.enabled)return {enabled:false}
   const url=this.url()
   return {enabled:true,url,pair:url&&url+'/?pair='+this.code,code:this.code,until:this.until,state:this.state(),addresses:this.hosts(),devices:this.sessions.size}
 }
}
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c])
const shell=(title,body)=>'<!doctype html><html lang="pl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+title+'</title><link rel="icon" href="/favicon.ico">'+
 '<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0e151d;color:#dfe8ef;font:16px/1.5 system-ui,sans-serif}main{box-sizing:border-box;width:min(92vw,380px);padding:24px;border:1px solid #24323f;border-radius:12px;background:#131d27}'+
 'h1{font-size:20px;margin:0 0 8px;color:#82e8cd}p{margin:0 0 14px;color:#a9b7c4}.err{color:#ff9b9b}label{display:block;font-size:14px;margin-bottom:6px}input{box-sizing:border-box;width:100%;padding:12px;font:20px ui-monospace,monospace;letter-spacing:3px;border:1px solid #33475a;border-radius:8px;background:#0e151d;color:#fff}'+
 'button,a.btn{display:block;box-sizing:border-box;width:100%;margin-top:12px;padding:12px;border:0;border-radius:8px;background:#82e8cd;color:#0e151d;font:600 16px system-ui,sans-serif;text-align:center;text-decoration:none}</style></head><body><main>'+body+'</main></body></html>'
export function pairPage(error){
 return shell('TCG Explorer • parowanie','<h1>TCG Explorer</h1><p>To urządzenie nie jest sparowane z komputerem. Wpisz kod z panelu „Dostęp z telefonu” (zakładka Kolejka na komputerze) albo z konsoli aplikacji.</p>'+
   (error?'<p class="err" role="alert">'+esc(error)+'</p>':'')+
   '<form method="get" action="/"><label for="pair">Kod parowania</label><input id="pair" name="pair" required minlength="8" maxlength="8" autocomplete="one-time-code" autocapitalize="none" spellcheck="false" inputmode="text"><button type="submit">Sparuj</button></form>')
}
export function pairedPage(){
 return shell('TCG Explorer • sparowano','<meta http-equiv="refresh" content="0;url=/"><h1>Sparowano</h1><p>Otwieram aplikację…</p><a class="btn" href="/">Przejdź do aplikacji</a>')
}
