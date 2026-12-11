// Español 360° — independent learning engine
export const normalize = value => String(value ?? '').normalize('NFC').trim().toLocaleLowerCase('es').replace(/\s+/gu,' ');
const accentless = value => normalize(value).replace(/[áéíóú]/gu,c=>({á:'a',é:'e',í:'i',ó:'o',ú:'u'})[c]);
export function grade(exercise, response) {
  const value=normalize(response);
  if(!value) return 'empty';
  if(exercise.grading==='self'||['writing','comprehension','mixed_review'].includes(exercise.type)) return 'self';
  const answers=Array.isArray(exercise.answers)?exercise.answers:[];
  if(answers.some(a=>normalize(a)===value)) return 'correct';
  if(answers.some(a=>accentless(a)===accentless(value))) return 'accent';
  return exercise.grading==='self_or_exact'?'self':'retry';
}
export const reviewIntervals=[1,3,7,14,30];
export function recordAttempt(previous={}, outcome, helpUsed=false, now=Date.now()) {
  if(!['correct','retry','accent','self-correct','self-retry'].includes(outcome)) throw Error('Invalid outcome');
  const success=['correct','self-correct'].includes(outcome);
  const old=Number.isInteger(previous.stage)?Math.max(-1,Math.min(4,previous.stage)):-1;
  const stage=success&&!helpUsed?Math.min(old+1,4):0;
  const date=new Date(now);date.setDate(date.getDate()+reviewIntervals[stage]);
  return {stage,due:date.getTime(),attempts:(previous.attempts||0)+1,errors:(previous.errors||0)+(success?0:1),helps:(previous.helps||0)+(helpUsed?1:0),lastOutcome:outcome,updatedAt:now};
}
export function dueReviews(progress,now=Date.now()) {
  return Object.entries(progress||{}).filter(([,v])=>v.due<=now).sort((a,b)=>(b[1].errors||0)-(a[1].errors||0)||a[1].due-b[1].due).map(([id])=>id);
}
export function validateCourse(data) {
  const indexes={};
  for(const name of ['lezioni','esercizi','vocaboli','grammatica','romanzo']){
    if(!Array.isArray(data[name])||!data[name].length)throw Error('Missing '+name);
    const map=new Map();
    for(const item of data[name]){
      if(!item||typeof item.id!=='string'||!item.id.trim()||map.has(item.id))throw Error('Invalid or duplicate ID in '+name);
      map.set(item.id,item);
    }
    indexes[name]=map;
  }
  const types=new Set(['translation','cloze','comprehension','reorder','writing','dictation','mixed_review']);
  const check=(name,id)=>{if(!indexes[name].has(id))throw Error('Unknown '+name+': '+id);};
  for(const e of data.esercizi){
    if(!types.has(e.type))throw Error('Unsupported exercise '+e.id);
    if(e.vocabId)check('vocaboli',e.vocabId);
    if(e.grammarId)check('grammatica',e.grammarId);
    if(e.chapterId)check('romanzo',e.chapterId);
    if(['translation','cloze','reorder','dictation'].includes(e.type)&&(!Array.isArray(e.answers)||!e.answers.length||e.answers.some(a=>typeof a!=='string'||!a.trim())))throw Error('Missing answers '+e.id);
  }
  for(const l of data.lezioni){
    check('grammatica',l.grammarId);check('romanzo',l.chapterId);
    for(const id of l.vocabIds)check('vocaboli',id);
    for(const id of l.exerciseIds)check('esercizi',id);
    for(const id of [...(l.coreExerciseIds||[]),...(l.extraExerciseIds||[])])if(!l.exerciseIds.includes(id))throw Error('Invalid lesson exercise '+id);
  }
  for(const c of data.romanzo)for(const id of c.glossaryIds||[])check('vocaboli',id);
  return indexes;
}
export async function loadCourse(base=new URL('./',import.meta.url),fetcher=fetch){
  const names=['lezioni','esercizi','vocaboli','grammatica','romanzo','verbos'];
  const entries=await Promise.all(names.map(async name=>{const r=await fetcher(new URL(name+'.json',base));if(!r.ok)throw Error('Cannot load '+name);return [name,await r.json()];}));
  const data=Object.fromEntries(entries);validateCourse(data);return data;
}
export function progressStore(uid,storage=localStorage){
  if(typeof uid!=='string'||!uid.trim())throw Error('Authentication required');
  const key='qualitylibrary.espanol360.v1.'+encodeURIComponent(uid);
  return {read(){const raw=storage.getItem(key);return raw?JSON.parse(raw):{reviews:{},lessons:{},savedWords:[],bookmark:null};},write(value){storage.setItem(key,JSON.stringify(value));}};
}
