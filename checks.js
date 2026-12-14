// Browser-safe assertions for the serializable engine snapshots and responses.
import {equal} from './decisions.js'
const ok=(v,message)=>{if(!v)throw Error(message||'Nie można potwierdzić decyzji silnika')}
export default {
  ok,
  equal:(a,b)=>ok(a===b,'Inny typ lub liczba decyzji'),
  deepEqual:(a,b)=>ok(equal(a,b),'Rozbieżność przy odtwarzaniu sekwencji')
}
