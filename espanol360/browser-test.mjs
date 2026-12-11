import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch({headless:true});
try{
 for(const width of [1440,390,720]){
 const page=await browser.newPage({viewport:{width,height:900}});
 await page.route('https://www.gstatic.com/firebasejs/**',r=>r.fulfill({contentType:'text/javascript',body:'export const doc=()=>{};export const runTransaction=()=>{};export const getDocFromServer=()=>{};'}));
 await page.goto('http://127.0.0.1:8080/espanol360/test-browser.html');
 await page.getByRole('heading',{name:'Lezione quotidiana'}).waitFor();
 if(width<=760)await page.getByRole('button',{name:'Menu corso',exact:true}).click();
 await page.getByRole('button',{name:'Romanzo',exact:true}).click();
 await page.getByRole('button',{name:'Mostra traduzione'}).click();
 assert.equal(await page.locator('.spanish-reader-page p[lang=it]').isVisible(),true);
 if(width<=760)await page.getByRole('button',{name:'Menu corso',exact:true}).click();
 await page.getByRole('button',{name:'Lezione quotidiana',exact:true}).click();
 await page.getByRole('button',{name:'Inizia esercizi'}).click();
 await page.getByRole('textbox',{name:'Risposta'}).fill('test');
 await page.getByRole('button',{name:'Verifica',exact:true}).click();
 assert.equal(await page.locator('.academy-stage textarea').count(),1);
 if(width<=760)await page.getByRole('button',{name:'Menu corso',exact:true}).click();
 await page.getByRole('button',{name:'Allenamento DELE B1',exact:true}).click();
 await page.getByRole('heading',{name:'Allenamento DELE B1'}).waitFor();
 assert.equal(await page.locator('.academy-stage details').count(),4);
 await page.getByText('Comprensión de lectura',{exact:true}).click();
 await page.getByRole('textbox',{name:'¿Cuándo empieza el nuevo horario?'}).fill('En abril.');
 await page.getByRole('button',{name:'Mostra modello e autovaluta'}).first().click();
 await page.getByText('¿Cuándo empieza el nuevo horario? — En abril.',{exact:true}).waitFor();
 await page.context().setOffline(true);
 if(width<=760)await page.getByRole('button',{name:'Menu corso',exact:true}).click();
 await page.getByRole('button',{name:'Romanzo',exact:true}).click();
 await page.getByRole('heading',{name:'Romanzo bilingue'}).waitFor();
 await page.getByRole('button',{name:'Salva segnalibro',exact:true}).click();
 await page.getByRole('button',{name:'Segnalibro salvato',exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('qualitylibrary.espanol360.v1.'+encodeURIComponent('synthetic-test'))||'{}').bookmark||null).catch(()=>null)===null,false);
 await page.close();
 }
}finally{await browser.close();}
