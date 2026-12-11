import {doc,runTransaction,getDocFromServer} from 'https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js';
export function mergeProgress(a={},b={}){
 const reviews={...a.reviews};
 for(const [id,r] of Object.entries(b.reviews||{})){
 const old=reviews[id];
 if(!old||(r.updatedAt||0)>(old.updatedAt||0)||((r.updatedAt||0)===(old.updatedAt||0)&&(r.attempts||0)>(old.attempts||0)))reviews[id]=r;
 }
 return {reviews,lessons:{...a.lessons,...b.lessons},savedWords:[...new Set([...(a.savedWords||[]),...(b.savedWords||[])])],bookmark:(b.updatedAt||0)>=(a.updatedAt||0)?b.bookmark??a.bookmark??null:a.bookmark??null,updatedAt:Math.max(a.updatedAt||0,b.updatedAt||0)};
}
export function cloudProgress(db,uid,isActive){
 const ref=doc(db,'libraries',uid,'spanishProgress','espanol360');
 const check=()=>{if(!isActive())throw Error('Sessione terminata.');};
 return {async read(){check();const snap=await getDocFromServer(ref);check();return snap.exists()?snap.data().progress:null;},async write(local){check();return runTransaction(db,async tx=>{check();const snap=await tx.get(ref);check();const progress=mergeProgress(snap.exists()?snap.data().progress:{},local);tx.set(ref,{schemaVersion:1,progress});return progress;});}};
}
