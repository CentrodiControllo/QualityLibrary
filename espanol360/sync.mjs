import {doc,runTransaction,getDocFromServer} from 'https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js';
import {mergeProgress} from './merge.mjs';
export {mergeProgress};
export function cloudProgress(db,uid,isActive){
 const ref=doc(db,'libraries',uid,'spanishProgress','espanol360');
 const check=()=>{if(!isActive())throw Error('Sessione terminata.');};
 return {async read(){check();const snap=await getDocFromServer(ref);check();return snap.exists()?snap.data().progress:null;},async write(local){check();return runTransaction(db,async tx=>{check();const snap=await tx.get(ref);check();const progress=mergeProgress(snap.exists()?snap.data().progress:{},local);tx.set(ref,{schemaVersion:1,progress});return progress;});}};
}
