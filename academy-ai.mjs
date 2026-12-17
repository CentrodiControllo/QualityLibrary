import {buildPrompt,askAcademy} from './academy-ai-client.mjs?v=1';
const el=id=>document.getElementById(id);
export function initAcademyAI(getUser){
 const form=el('academy-ai-form'),log=el('academy-ai-log'),status=el('academy-ai-status'),
  input=el('academy-ai-input'),mode=el('academy-ai-mode'),language=el('academy-ai-language'),level=el('academy-ai-level'),
  send=el('academy-ai-send'),reset=el('academy-ai-reset'),start=el('academy-ai-start'),uid=el('academy-ai-uid'),copy=el('academy-ai-copy');
 let history=[],currentUid,busy=false,controller,serial=0;
 function bubble(role,text,meta=''){
   const box=document.createElement('div');box.className='academy-ai-message '+role;
   const title=document.createElement('strong');title.textContent=role==='user'?'Tu':'Assistente IA';
   const message=document.createElement('p');message.textContent=text;
   box.append(title,message);
   if(meta){const detail=document.createElement('small');detail.textContent=meta;box.append(detail);}
   log.append(box);while(log.children.length>24)log.firstElementChild.remove();
   log.scrollTop=log.scrollHeight;
 }
 function controls(){
   const enabled=Boolean(currentUid)&&!busy;
   for(const node of [mode,language,level,input,send,reset,start,copy])node.disabled=!enabled;
   start.hidden=mode.value!=='exercise';
   el('academy-ai-identity').hidden=!currentUid;
   input.placeholder=mode.value==='translation'?'Testo da tradurre':mode.value==='exercise'?'Argomento o risposta all’esercizio':mode.value==='study'?'Domanda di studio':'Scrivi un messaggio nella lingua scelta';
 }
 function clear(){
   history=[];log.replaceChildren();input.value='';status.textContent=currentUid?'Pronto. Ogni invio concorre al budget di ControlRoom.':'Accedi per utilizzare l’assistente IA.';controls();
 }
 function setUser(user){
   const next=user?.uid||undefined;
   if(next===currentUid){controls();return;}
   serial++;controller?.abort();controller=undefined;busy=false;currentUid=next;
   uid.value=currentUid||'';copy.textContent='Copia codice utente';
   clear();
 }
 async function submit(message){
   const user=getUser();
   if(busy||!currentUid||user?.uid!==currentUid)return;
   if(!navigator.onLine){status.textContent='Sei offline: serve una connessione per usare l’IA.';return;}
   let prompt;
   try{prompt=buildPrompt({mode:mode.value,language:language.value,level:level.value,message,history});}
   catch(e){status.textContent=e.message;return;}
   const n=++serial;controller=new AbortController();const attempt=controller,signal=attempt.signal;
   busy=true;controls();status.textContent='Risposta in corso…';bubble('user',message);input.value='';
   const timer=setTimeout(()=>attempt.abort(),60000);
   try{
     const answer=await askAcademy({user,prompt,signal});
     if(n!==serial||getUser()?.uid!==currentUid)return;
     const cost=answer.costNusd===null?'':('Costo stimato: $ '+(answer.costNusd/1e9).toFixed(6));
     bubble('assistant',answer.text,(answer.complete?'':'Risposta parziale. ')+cost);
     history=[...history,{role:'user',text:message},{role:'assistant',text:answer.text}].slice(-6);
     status.textContent='Risposta ricevuta.';
   }catch(e){if(n===serial)status.textContent=e.message+' Nessun nuovo invio automatico.';}
   finally{clearTimeout(timer);if(n===serial){busy=false;controller=undefined;controls();}}
 }
 form.addEventListener('submit',e=>{e.preventDefault();submit(input.value.trim());});
 start.addEventListener('click',()=>submit(input.value.trim()||'Proponimi il primo esercizio del livello scelto.'));
 reset.addEventListener('click',clear);
 for(const select of [mode,language,level])select.addEventListener('change',clear);
 copy.addEventListener('click',async()=>{
   try{await navigator.clipboard.writeText(uid.value);copy.textContent='Codice copiato';}
   catch{uid.focus();uid.select();copy.textContent='Copia il testo selezionato';}
 });
 setUser(getUser());
 return {setUser};
}
