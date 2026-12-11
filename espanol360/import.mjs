import {validateCourse} from './engine.mjs';
const key=uid=>'qualitylibrary.espanol360.content.v1.'+encodeURIComponent(uid);
export function validatePackage(pkg){
 if(!pkg||pkg.schemaVersion!==1||!pkg.content)throw Error('Versione del pacchetto non supportata.');
 const d=pkg.content;validateCourse(d);
 for(const [name,fields] of Object.entries({lezioni:['title','day'],vocaboli:['es','it','exampleEs','exampleIt'],grammatica:['title','explanationIt'],romanzo:['title','es','it']})){
  for(const item of d[name])for(const field of fields)if(typeof item[field]!=='string'||!item[field].trim())throw Error('Campo mancante: '+item.id+' / '+field);
 }
 if(!Array.isArray(d.verbos?.verbos)||!Array.isArray(d.verbos?.personas)||d.verbos.personas.length!==6)throw Error('Coniugazioni non valide.');
 const ids=new Set();
 for(const v of d.verbos.verbos){if(typeof v.id!=='string'||ids.has(v.id)||typeof v.es!=='string'||!v.forms||Object.values(v.forms).some(f=>!Array.isArray(f)||f.length!==6||f.some(x=>typeof x!=='string')))throw Error('Verbo non valido.');ids.add(v.id);}
 return d;
}
export function readImported(uid,storage=localStorage){const raw=storage.getItem(key(uid));return raw?validatePackage(JSON.parse(raw)):null;}
export function exportPackage(data){return {schemaVersion:1,content:data};}
export function installPackage(uid,pkg,previous,storage=localStorage){
 const data=validatePackage(pkg);
 for(const group of ['lezioni','esercizi','vocaboli','grammatica','romanzo']){
 const ids=new Set(data[group].map(x=>x.id));
 if(previous[group].some(x=>!ids.has(x.id)))throw Error('Il pacchetto elimina identificativi esistenti: '+group);
 }
 const serialized=JSON.stringify(pkg);
 storage.setItem(key(uid)+'.backup',JSON.stringify(exportPackage(previous)));
 storage.setItem(key(uid),serialized);
 return data;
}
export function downloadPackage(data){const url=URL.createObjectURL(new Blob([JSON.stringify(exportPackage(data),null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='espanol360-contenuti.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}

export function readBackup(uid,storage=localStorage){const raw=storage.getItem(key(uid)+'.backup');return raw?validatePackage(JSON.parse(raw)):null;}
export function restoreBackup(uid,current,storage=localStorage){const backup=readBackup(uid,storage);if(!backup)throw Error('Nessuna copia disponibile.');const previous=JSON.stringify(exportPackage(current));storage.setItem(key(uid),JSON.stringify(exportPackage(backup)));try{storage.setItem(key(uid)+'.backup',previous);}catch{}return backup;}
