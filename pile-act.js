// Akcje przy kartach w podglądzie stosu (cmentarz, wygnane, Extra Deck): te same opcje silnika co na liście decyzji,
// więc klik daje tę samą odpowiedź i ten sam indeks w picks. Moduł bez DOM, silnika i node:* (strona dołącza go jak card-pick.js).
const PROCS=[[0x4000000,'Link'],[0x800000,'Xyz'],[0x2000,'Synchro'],[0x40,'Fusion'],[0x80,'Ritual']]
// Krótka nazwa akcji z etykiety opcji (decisions.js; w Treningu z dopiskiem strony). type: typ karty (procedura przywołania z Extra Decku).
export function pileVerb(label,type=0){
 const text=String(label),head=text.split(' · ')[0]
 if(/ · Tak( · |$)/.test(text))return 'Aktywuj efekt'
 if(/ · Nie( · |$)/.test(text))return 'Nie aktywuj'
 if(head==='Special Summon'){const how=PROCS.find(([bit])=>type&bit);return how?'Przywołaj ('+how[1]+')':'Przywołaj specjalnie'}
 return {'Aktywuj':'Aktywuj efekt','Dołącz do łańcucha':'Aktywuj efekt','Normal Summon':'Przywołaj normalnie','Ustaw':'Ustaw','Set potwora':'Ustaw w obronie',
   'Wybierz':'Wybierz','Poświęć':'Poświęć','Atak':'Atakuj'}[head]||head
}
// Karty stosu do podglądu: ids w kolejności silnika (numer w strefie), 0 = karta zakryta dla gracza — pomijana, bez akcji.
// place(o): [strona, strefa, numer albo null (dowolna kopia), kod albo nic] jednej karty opcji; inna karta pod tym numerem nie dostaje akcji.
// Wynik: [{id, seq, acts:[{option, verb}]}] w kolejności opcji z listy decyzji (indeks opcji się nie zmienia).
export function pileCards(ids,options,place,side,zone,typeOf){
 const at=(options||[]).map(o=>[o,place(o)]).filter(([,p])=>p&&p[0]===side&&p[1]===zone)
 return (ids||[]).map((id,seq)=>({id,seq})).filter(x=>x.id).map(x=>({...x,
   acts:at.filter(([,p])=>(p[2]==null||p[2]===x.seq)&&(!p[3]||p[3]===x.id)&&(p[2]!=null||p[3]===x.id)).map(([option])=>({option,verb:pileVerb(option.raw??option.label,typeOf?.(x.id)??0)}))}))
}
// Miejsce karty z notatki opcji (trening linii: zapis bez numeru w strefie): karta efektu, przywołania albo jedna wybrana karta.
export function notePlace(note){
 if(!note)return null
 if('apjyn'.includes(note.k)&&note.c&&note.l)return [0,note.l,null,note.c]
 if('sr'.includes(note.k)&&note.ids?.length===1&&note.z&&!note.sd?.[0])return [0,note.z,null,note.ids[0]]
 return null
}
