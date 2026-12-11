import {cloudProgress,mergeProgress} from './sync.mjs';
import {readImported,validatePackage,installPackage,downloadPackage} from './import.mjs';
import {loadCourse,validateCourse,grade,recordAttempt,dueReviews,progressStore} from './engine.mjs';
const el=(tag,text='',cls='')=>{const n=document.createElement(tag);n.textContent=text;if(cls)n.className=cls;return n;};
const btn=(text,fn)=>{const n=el('button',text);n.type='button';n.onclick=fn;return n;};
export async function mountSpanish(root,uid,db,isActive=()=>root.isConnected){
 const store=progressStore(uid);let progress=store.read(),data=readImported(uid)||await loadCourse();
 if(!root.isConnected)return;
 let index=validateCourse(data),lesson=data.lezioni.find(l=>!progress.lessons[l.id])||data.lezioni[0];
 const layout=el('div','','academy-study'),nav=el('nav','','academy-outline'),stage=el('section','','academy-stage'),support=el('aside','','academy-notes');
 layout.append(nav,stage,support);root.replaceChildren(layout);
 const syncStatus=el('p','Progressi locali');syncStatus.setAttribute('aria-live','polite');root.prepend(syncStatus);
 const cloud=db?cloudProgress(db,uid,()=>root.isConnected&&isActive()):null;
 let pending=Promise.resolve();
 const sync=()=>{if(!cloud)return;pending=pending.catch(()=>{}).then(async()=>{if(!root.isConnected||!isActive())return;try{const remote=await cloud.write(progress);if(!root.isConnected||!isActive())return;progress=mergeProgress(remote,progress);store.write(progress);syncStatus.textContent='Progressi sincronizzati';}catch{syncStatus.textContent='Progressi locali · sincronizzazione non disponibile';}});};
 const save=()=>{progress.updatedAt=Date.now();try{store.write(progress);}catch{syncStatus.textContent='Salvataggio locale non riuscito';}sync();};
 if(cloud){try{const remote=await cloud.read();if(!root.isConnected||!isActive())return;if(remote){progress=mergeProgress(progress,remote);store.write(progress);}sync();}catch{syncStatus.textContent='Progressi locali · sincronizzazione non disponibile';}}
 lesson=data.lezioni.find(l=>!progress.lessons[l.id])||data.lezioni[0];
 const clear=title=>{if(globalThis.speechSynthesis) speechSynthesis.cancel();stage.replaceChildren(el('h3',title));support.replaceChildren(el('h3','Supporto'));};
 const speak=(text,rate=0.85)=>{if(!globalThis.speechSynthesis||!globalThis.SpeechSynthesisUtterance){support.append(el('p','Sintesi vocale non disponibile.'));return;}const voices=speechSynthesis.getVoices();const voice=voices.find(v=>v.lang==='es-ES')||voices.find(v=>v.lang.startsWith('es'));if(!voice){support.append(el('p','Voce spagnola non disponibile.'));return;}speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(text);u.lang=voice.lang;u.voice=voice;u.rate=rate;speechSynthesis.speak(u);};
 function practice(ids,title,complete=()=>{}){
 let pos=0;function show(){clear(title);if(pos>=ids.length){stage.append(el('p','Sessione terminata.'),btn('Torna alla lezione',daily));complete();return;}
 const e=index.esercizi.get(ids[pos]);stage.append(el('p',(pos+1)+' / '+ids.length),el('p',e.instructionIt||''),el('h4',e.prompt||'Ascolta e trascrivi.'));
 if(e.tokens)stage.append(el('p',e.tokens.join(' · ')));
 if(e.items)for(const item of e.items)stage.append(el('p',typeof item==='string'?item:item.prompt||JSON.stringify(item)));
 if(e.type==='dictation')stage.append(btn('Ascolta',()=>speak(e.audioText)));
 const input=el('textarea');input.rows=4;input.setAttribute('aria-label','Risposta');stage.append(input);
 let helped=false,finished=false;const feedback=el('div');feedback.setAttribute('aria-live','polite');
 const next=()=>{pos++;show();};const record=outcome=>{progress.reviews[e.id]=recordAttempt(progress.reviews[e.id],outcome,helped);save();};
 const reveal=()=>{if(e.type==='mixed_review'){for(const item of e.items||[]){feedback.append(el('p',item.prompt||''),el('p',(item.answers||[]).join(' / ')),el('p',item.explanationIt||''));}return;}feedback.append(el('p','Modello: '+(e.referenceAnswer||e.answers?.join(' / ')||'Valuta la risposta con i criteri indicati.')),el('p',e.explanationIt||''));for(const r of e.rubric||[])feedback.append(el('p',r));};
 stage.append(btn('Verifica',()=>{if(finished)return;const result=grade(e,input.value);feedback.replaceChildren();if(result==='empty'){feedback.append(el('p','Inserisci una risposta.'));return;}if(result==='self'){reveal();feedback.append(btn('Risposta valida',()=>{if(finished)return;finished=true;record('self-correct');next();}),btn('Da ripassare',()=>{if(finished)return;finished=true;record('self-retry');next();}));return;}record(result);feedback.append(el('p',result==='correct'?'¡Correcto!':result==='accent'?'Controlla gli accenti.':'Riprova.'));if(result==='correct'){finished=true;reveal();feedback.append(btn('Continua',next));}}),feedback);
 support.append(btn('Suggerimento',()=>{helped=true;support.append(el('p',e.hintIt||'Rileggi la consegna e pensa alla regola grammaticale.'));if(e.exampleEs)support.append(el('p',e.exampleEs));}),btn('Mostra soluzione',()=>{if(finished)return;helped=true;finished=true;record('retry');feedback.replaceChildren();reveal();feedback.append(btn('Continua',next));}));
 }show();}
 function daily(){clear('Lezione quotidiana');const select=el('select');select.setAttribute('aria-label','Scegli lezione');for(const l of data.lezioni){const o=el('option','Settimana '+l.week+' · '+l.day+' · '+l.title);o.value=l.id;select.append(o);}select.value=lesson.id;select.onchange=()=>{lesson=index.lezioni.get(select.value);daily();};stage.append(select,el('h4',lesson.title),el('p','Durata indicativa: '+lesson.minutes+' minuti'),btn('Leggi il capitolo',()=>reader(lesson.chapterId)),btn('Studia la grammatica',()=>grammar(lesson.grammarId)),btn('Vocabolario della lezione',()=>words(lesson.vocabIds)),btn('Inizia esercizi',()=>practice(lesson.coreExerciseIds||lesson.exerciseIds,lesson.title,()=>{progress.lessons[lesson.id]=true;save();})));if(lesson.extraExerciseIds?.length)stage.append(btn('Approfondimento facoltativo',()=>practice(lesson.extraExerciseIds,'Approfondimento')));}
 let readerFont=1,readerRate=.85,readerTheme='auto',readerTranslation=false;
 function reader(id){
 clear('Romanzo bilingue');const c=index.romanzo.get(id)||data.romanzo[0];
 const select=el('select');select.setAttribute('aria-label','Capitolo');
 for(const x of data.romanzo){const o=el('option',x.title);o.value=x.id;select.append(o);}
 select.value=c.id;select.onchange=()=>reader(select.value);
 const page=el('div','','spanish-reader-page'),p=el('p',c.es,'spanish-prose'),translation=el('p',c.it,'spanish-prose');
 p.lang='es';translation.lang='it';translation.hidden=!readerTranslation;
 const apply=()=>{page.dataset.readerTheme=readerTheme;p.style.fontSize=translation.style.fontSize=readerFont+'em';};
 page.append(p,translation);apply();
 const toggle=btn(readerTranslation?'Nascondi traduzione':'Mostra traduzione',()=>{readerTranslation=!readerTranslation;translation.hidden=!readerTranslation;toggle.textContent=readerTranslation?'Nascondi traduzione':'Mostra traduzione';});
 const speed=el('select');speed.setAttribute('aria-label','Velocità lettura');
 for(const rate of [.65,.85,1,1.15]){const o=el('option',rate+'×');o.value=String(rate);speed.append(o);}speed.value=String(readerRate);speed.onchange=()=>{readerRate=Number(speed.value);};
 const bookmark=btn(progress.bookmark===c.id?'Segnalibro salvato':'Salva segnalibro',()=>{progress.bookmark=c.id;save();bookmark.textContent='Segnalibro salvato';});
 const pos=data.romanzo.indexOf(c);
 stage.append(select,el('h4',c.title),toggle,page,btn('Ascolta',()=>speak(c.es,readerRate)),btn('Ferma audio',()=>globalThis.speechSynthesis?.cancel()),bookmark);
 if(pos>0)stage.append(btn('Capitolo precedente',()=>reader(data.romanzo[pos-1].id)));
 if(pos<data.romanzo.length-1)stage.append(btn('Capitolo successivo',()=>reader(data.romanzo[pos+1].id)));
 const theme=el('select');theme.setAttribute('aria-label','Tema lettura');for(const [v,t] of [['auto','Tema applicazione'],['light','Chiaro'],['dark','Scuro']]){const o=el('option',t);o.value=v;theme.append(o);}theme.value=readerTheme;theme.onchange=()=>{readerTheme=theme.value;apply();};
 support.append(el('p','Dimensione carattere'),btn('A−',()=>{readerFont=Math.max(.85,readerFont-.1);apply();}),btn('A+',()=>{readerFont=Math.min(1.8,readerFont+.1);apply();}),el('p','Tema lettura'),theme,el('p','Velocità audio'),speed,btn('Glossario',()=>words(c.glossaryIds)));
 }
 function words(ids){clear('Vocabolario');const search=el('input');search.placeholder='Cerca una parola';search.setAttribute('aria-label','Cerca vocabolo');const list=el('div');const render=()=>{list.replaceChildren();const q=search.value.toLowerCase();for(const v of data.vocaboli.filter(v=>(!ids||ids.includes(v.id))&&(v.es+' '+v.it).toLowerCase().includes(q))){const d=el('details');d.append(el('summary',v.es+' — '+v.it),el('p',v.exampleEs||''),el('p',v.exampleIt||''),btn('Salva parola',()=>{progress.savedWords=[...new Set([...progress.savedWords,v.id])];save();}));list.append(d);}};search.oninput=render;stage.append(search,list);render();}
 function grammar(id){clear('Grammatica');for(const g of data.grammatica.filter(g=>!id||g.id===id)){stage.append(el('h4',g.title),el('p',g.explanationIt,'spanish-prose'));}}
 function verbs(){clear('Coniugazioni');const select=el('select');select.setAttribute('aria-label','Verbo');for(const v of data.verbos.verbos){const o=el('option',v.es+' — '+v.it);o.value=v.id;select.append(o);}const output=el('div');const render=()=>{const v=data.verbos.verbos.find(v=>v.id===select.value);output.replaceChildren(el('p','Participio: '+v.participio+' · Gerundio: '+v.gerundio));for(const [tense,forms] of Object.entries(v.forms)){const d=el('details');d.append(el('summary',tense));forms.forEach((f,i)=>d.append(el('p',data.verbos.personas[i]+': '+f)));output.append(d);}};select.onchange=render;stage.append(select,output);render();}
 function manage(){clear('Gestione contenuti');stage.append(el('p','Importazione locale: i progressi non vengono sostituiti.'),btn('Esporta contenuti',()=>downloadPackage(data)));const file=el('input');file.type='file';file.accept='.json,application/json';file.setAttribute('aria-label','Pacchetto JSON');const preview=el('div');file.onchange=async()=>{preview.replaceChildren();try{const f=file.files[0];if(!f)return;if(f.size>10000000)throw Error('Pacchetto troppo grande.');const pkg=JSON.parse(await f.text());const next=validatePackage(pkg);preview.append(el('p',next.lezioni.length+' lezioni · '+next.esercizi.length+' esercizi · '+next.vocaboli.length+' vocaboli'),btn('Conferma importazione',()=>{try{data=installPackage(uid,pkg,data);index=validateCourse(data);lesson=index.lezioni.get(lesson.id)||data.lezioni[0];daily();}catch(e){preview.append(el('p',e.message));}}));}catch(e){preview.append(el('p',e.message));}};stage.append(file,preview);}
 nav.append(btn('Gestione contenuti',manage),btn('Sincronizza progressi',sync));
 nav.append(...[['Lezione quotidiana',daily],['Allenamento rapido',()=>practice(dueReviews(progress.reviews).filter(id=>index.esercizi.has(id)).slice(0,10).concat([]).length?dueReviews(progress.reviews).filter(id=>index.esercizi.has(id)).slice(0,10):(lesson.coreExerciseIds||lesson.exerciseIds).slice(0,5),'Allenamento rapido')],['Romanzo',()=>reader(progress.bookmark)],['Vocabolario',()=>words()],['Grammatica',()=>grammar()],['Coniugazioni',verbs],['Progressi',()=>{clear('Progressi');stage.append(el('p',Object.values(progress.lessons).filter(Boolean).length+' / '+data.lezioni.length+' lezioni completate'),el('p',dueReviews(progress.reviews).length+' esercizi da ripassare'),btn('Parole salvate',()=>words(progress.savedWords)));}]].map(([label,fn])=>btn(label,fn)));
 daily();
}
