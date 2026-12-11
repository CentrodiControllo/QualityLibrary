import { mountSpanish } from './espanol360/ui.mjs';
import {
  collection, doc, getDocsFromServer, onSnapshot, runTransaction, serverTimestamp, setDoc, updateDoc
} from 'https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js';

const el = (id) => document.getElementById(id);
const types = { cards: 'Scheda', collections: 'Raccolta', courses: 'Corso' };
const groups = ['documents', 'cards', 'collections', 'courses'];
const dialog = el('workspace-dialog');
const body = el('workspace-body');
let options;
let uid;
let documents = [];
let entries = { cards: [], collections: [], courses: [] };
let subscriptions = [];
const quizResults = new Map();
const openStudy = new Map();
const noteDrafts = new Map();
const noteFeedback = new Map();

function node(tag, value = '', className = '') {
  const result = document.createElement(tag);
  result.textContent = value;
  if (className) result.className = className;
  return result;
}
function action(label, callback) {
  const button = node('button', label);
  button.type = 'button';
  button.onclick = callback;
  return button;
}
function ref(group, id) { return doc(options.db, 'libraries', uid, group, id); }
function groupRef(group) { return collection(options.db, 'libraries', uid, group); }
function status(id, text) { el(id).textContent = text; }
function readable(value) { return typeof value === 'string' ? value : ''; }

function safeUrl(value) {
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : '';
  } catch { return ''; }
}
function link(label, url) {
  const target = safeUrl(url);
  if (!target) return node('span', label);
  const a = node('a', label);
  a.href = target;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  return a;
}
function field(form, label, name, value, max, multiline = false) {
  const wrapper = node('label', label);
  const input = node(multiline ? 'textarea' : 'input');
  input.name = name;
  input.maxLength = max;
  input.value = readable(value);
  if (multiline) input.rows = 7;
  wrapper.append(input);
  form.append(wrapper);
  return input;
}
function checkbox(list, name, label, value, checked) {
  const wrapper = node('label', '', 'inline');
  const input = node('input');
  input.type = 'checkbox';
  input.name = name;
  input.value = value;
  input.checked = checked;
  wrapper.append(input, label);
  list.append(wrapper, document.createElement('br'));
}
function documentChoices(form, ids = []) {
  const set = node('fieldset');
  set.append(node('legend', 'Documenti collegati'));
  const current = documents.filter(item => !item.trashedAt);
  for (const item of current) checkbox(set, 'documents', item.title, item.id, ids.includes(item.id));
  if (!current.length) set.append(node('p', 'Aggiungi prima qualche PDF in Biblioteca.'));
  form.append(set);
}
function linkedDocuments(container, ids = []) {
  const links = node('div', '', 'row');
  for (const id of ids) {
    const item = documents.find(entry => entry.id === id && !entry.trashedAt);
    if (item) links.append(action(item.title, () => {
      if (dialog.open) dialog.close();
      options.openDocument(item);
    }));
  }
  if (links.childElementCount) container.append(links);
}
function storedImage(value) {
  return typeof value === 'string' && value.length < 430000 &&
    /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(value) ? value : '';
}
export async function smallImage(file) {
  if (!file?.size || !['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 12 * 1024 * 1024) {
    throw new Error('Scegli un’immagine JPEG, PNG o WebP fino a 12 MiB.');
  }
  const bitmap = await createImageBitmap(file);
  const canvas = node('canvas');
  const ratio = Math.min(1, 960 / Math.max(bitmap.width, bitmap.height));
  canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
  canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const data = storedImage(canvas.toDataURL('image/webp', .76));
  if (!data) throw new Error('L’immagine è troppo grande. Prova con una versione più piccola.');
  return data;
}

function formatInline(line) {
  const fragment = document.createDocumentFragment();
  for (const part of line.split(/(\*\*[^*]+\*\*|\x60[^\x60]+\x60)/g)) {
    if (part.startsWith('**') && part.endsWith('**')) fragment.append(node('strong', part.slice(2, -2)));
    else if (part.startsWith('\x60') && part.endsWith('\x60')) fragment.append(node('code', part.slice(1, -1)));
    else fragment.append(document.createTextNode(part));
  }
  return fragment;
}
function cardText(container, text) {
  let table;
  for (const line of readable(text).split('\n')) {
    if (line.startsWith('|') && line.endsWith('|')) {
      if (/^[|\s:-]+$/.test(line)) continue;
      if (!table) {
        table = node('table');
        container.append(table);
      }
      const header = !table.rows.length;
      const row = table.insertRow();
      for (const cell of line.slice(1, -1).split('|')) {
        const value = node(header ? 'th' : 'td');
        value.append(formatInline(cell.trim()));
        if (header) value.scope = 'col';
        row.append(value);
      }
      continue;
    }
    table = undefined;
    if (!line.trim()) continue;
    const heading = /^#{1,3}\s/.test(line);
    const block = node(heading ? 'h4' : 'p', '', 'workspace-text');
    block.append(formatInline(heading ? line.replace(/^#{1,3}\s/, '') : line));
    container.append(block);
  }
}
function submit(form, onSave) {
  const result = node('p');
  result.setAttribute('role', 'status');
  const save = node('button', 'Salva', 'primary');
  form.append(save, result);
  form.onsubmit = async event => {
    event.preventDefault();
    if (!uid) return;
    save.disabled = true;
    try {
      await onSave(new FormData(form));
      dialog.close();
    } catch (error) {
      result.textContent = error.message || 'Salvataggio non riuscito.';
    } finally { save.disabled = false; }
  };
}
function edit(group, item) {
  body.replaceChildren();
  status('workspace-heading', (item ? 'Modifica ' : 'Nuovo ') + types[group].toLocaleLowerCase('it'));
  const form = node('form');
  const title = field(form, 'Titolo', 'title', item?.title, 160);
  title.required = true;
  field(form, group === 'cards' ? 'Contenuto' : 'Descrizione', 'description', item?.description, 16000, true);
  let image;
  let remove;
  if (group === 'cards') {
    form.append(node('p', 'Usa **grassetto**, testo tra accenti gravi per formule e righe | colonna | colonna | per le tabelle.', 'workspace-help'));
    const imageLabel = node('label', 'Immagine');
    image = node('input');
    image.type = 'file';
    image.accept = 'image/jpeg,image/png,image/webp';
    imageLabel.append(image);
    form.append(imageLabel);
    if (item?.image) {
      const label = node('label', '', 'inline');
      remove = node('input');
      remove.type = 'checkbox';
      label.append(remove, 'Rimuovi immagine');
      form.append(label);
    }
  }
  documentChoices(form, item?.documentIds);
  submit(form, async (data) => {
    const currentUid = uid;
    const target = item ? ref(group, item.id) : doc(groupRef(group));
    const selectedTitle = title.value.trim();
    if (!selectedTitle) throw new Error('Inserisci un titolo.');
    const values = {
      title: selectedTitle, description: readable(data.get('description')).trim(),
      documentIds: data.getAll('documents'), updatedAt: serverTimestamp()
    };
    if (group === 'cards') values.image = image.files[0] ? await smallImage(image.files[0]) : remove?.checked ? '' : item?.image || '';
    if (uid !== currentUid) throw new Error('Sessione terminata.');
    await setDoc(target, values, { merge: true });
  });
  body.append(form);
  dialog.showModal();
}
async function mutateCourse(id, transform) {
  const courseRef = ref('courses', id);
  await runTransaction(options.db, async transaction => {
    const course = await transaction.get(courseRef);
    if (!course.exists() || course.get('trashedAt')) return;
    transaction.update(courseRef, { ...transform(course.data()), updatedAt: serverTimestamp() });
  });
}
function courseModules(course) { return Array.isArray(course.modules) ? course.modules : []; }
function createModule(course, module) {
  body.replaceChildren();
  status('workspace-heading', module ? 'Modifica modulo' : 'Nuovo modulo');
  const form = node('form');
  const name = field(form, 'Titolo del modulo', 'name', module?.title, 160);
  name.required = true;
  submit(form, async () => {
    const title = name.value.trim();
    if (!title) throw new Error('Inserisci un titolo.');
    const id = module?.id || crypto.randomUUID();
    await mutateCourse(course.id, current => {
      const modules = courseModules(current);
      if (!module && modules.length >= 50) throw new Error('Il corso può contenere fino a 50 moduli.');
      return { modules: module ? modules.map(entry => entry.id === id ? { ...entry, title } : entry) : [...modules, { id, title, lessons: [] }] };
    });
  });
  body.append(form);
  dialog.showModal();
}
function createLesson(course, module, lesson) {
  body.replaceChildren();
  status('workspace-heading', lesson ? 'Modifica lezione' : 'Nuova lezione');
  const form = node('form');
  const name = field(form, 'Titolo della lezione', 'name', lesson?.title, 140);
  name.required = true;
  const description = field(form, 'Appunti, esercizi e materiali', 'description', lesson?.description, 2000, true);
  const material = field(form, 'Link a video, dispensa o attestato', 'link', lesson?.url, 600);
  documentChoices(form, lesson?.documentIds);
  submit(form, async (data) => {
    const title = name.value.trim();
    const url = material.value.trim();
    if (!title) throw new Error('Inserisci un titolo.');
    if (url && !safeUrl(url)) throw new Error('Inserisci un collegamento HTTP o HTTPS.');
    const id = lesson?.id || crypto.randomUUID();
    const values = { id, title, description: description.value.trim(), url, documentIds: data.getAll('documents').slice(0, 20) };
    await mutateCourse(course.id, current => {
      const modules = courseModules(current);
      if (!lesson && modules.flatMap(entry => entry.lessons).length >= 150) throw new Error('Il corso può contenere fino a 150 lezioni.');
      return { modules: modules.map(entry => entry.id === module.id ? {
        ...entry, lessons: lesson ? entry.lessons.map(row => row.id === id ? { ...row, ...values } : row) :
          [...entry.lessons, { ...values, done: false }]
      } : entry) };
    });
  });
  body.append(form);
  dialog.showModal();
}
function moved(items, id, step) {
  const copy = [...items];
  const index = copy.findIndex(item => item.id === id);
  const next = index + step;
  if (index < 0 || next < 0 || next >= copy.length) return copy;
  [copy[index], copy[next]] = [copy[next], copy[index]];
  return copy;
}
function confirmAction(title, message, operation) {
  body.replaceChildren(node('p', message));
  status('workspace-heading', title);
  const feedback = node('p');
  feedback.setAttribute('role', 'status');
  const confirm = action('Conferma', async () => {
    confirm.disabled = true;
    try { await operation(); dialog.close(); }
    catch (error) { feedback.textContent = error.message || 'Operazione non riuscita.'; }
    finally { confirm.disabled = false; }
  });
  confirm.className = 'primary';
  body.append(confirm, feedback);
  if (!dialog.open) dialog.showModal();
}
async function perform(operation) {
  try { await operation(); }
  catch { status('library-status', 'Operazione non riuscita. Riprova.'); }
}
function moduleAction(course, module, transform) {
  return mutateCourse(course.id, current => ({ modules: courseModules(current).map(item =>
    item.id === module.id ? { ...item, lessons: transform(item.lessons) } : item) }));
}
function cloneLesson(lesson) {
  return { ...lesson, id: crypto.randomUUID(), done: false, personalNote: '' };
}
function lessonMaterials(lesson, course) {
  const panel = node('details');
  const quizKey = course.id + '/' + lesson.id;
  panel.open = quizResults.has(quizKey);
  panel.append(node('summary', 'Esempio, esercizio e verifica'));
  if (lesson.level) panel.append(node('p', 'Livello: ' + lesson.level));
  if (lesson.example) panel.append(node('h5', 'Esempio svolto'), node('p', lesson.example));
  if (lesson.lab) {
    const { caption, headings: labels, rows } = lesson.lab;
    const table = node('table');
    table.createCaption().textContent = caption;
    const heading = table.createTHead().insertRow();
    for (const label of labels) {
      const col = node('th', label);
      col.scope = 'col';
      heading.append(col);
    }
    const grid = table.createTBody();
    for (const values of rows) {
      const row = grid.insertRow();
      for (const value of values.cells) row.insertCell().textContent = value;
    }
    panel.append(table);
  }
  if (lesson.exercise) {
    const label = node('label', 'Risposta di prova');
    const answer = node('textarea');
    answer.rows = 3;
    label.append(answer);
    panel.append(node('h5', 'Esercizio'), node('p', lesson.exercise), label);
  }
  if (lesson.solution) {
    const solution = node('details');
    solution.append(node('summary', 'Mostra la soluzione'), node('p', lesson.solution));
    panel.append(solution);
  }
  if (!lesson.questions?.length) return panel;
  const form = node('form');
  form.append(node('h5', 'Verifica la lezione'));
  for (const [index, question] of lesson.questions.entries()) {
    const field = node('fieldset');
    field.append(node('legend', question.question));
    for (const [answer, label] of question.options.entries()) {
      checkbox(field, 'answer-' + index, label, String(answer), false);
      const input = field.querySelectorAll('input')[answer];
      input.type = 'radio';
      input.required = true;
    }
    form.append(field);
  }
  const feedback = node('div');
  feedback.setAttribute('role', 'status');
  feedback.textContent = quizResults.get(quizKey) || '';
  form.append(node('button', 'Controlla le risposte'), feedback);
  form.onsubmit = async event => {
    event.preventDefault();
    const data = new FormData(form);
    const results = lesson.questions.map((question,index) => ({
      correct: data.get('answer-' + index) === String(question.correct),
      explanation: question.explanation
    }));
    const count = results.filter(result => result.correct).length;
    feedback.replaceChildren(node('strong', count + ' risposte corrette su ' + results.length));
    for (const [index, result] of results.entries()) {
      feedback.append(node('p', (index + 1) + '. ' + result.explanation));
    }
    if (count !== results.length || lesson.done) return;
    quizResults.set(quizKey, count + ' risposte corrette su ' + results.length);
    try {
      await mutateCourse(course.id, current => ({
        lastLessonId: lesson.id,
        modules: courseModules(current).map(module => ({
          ...module, lessons: module.lessons.map(item => item.id === lesson.id ? { ...item, done: true } : item)
        }))
      }));
    } catch { feedback.append(node('p', 'Non è stato possibile salvare l’avanzamento.')); }
  };
  panel.append(form);
  return panel;
}

function legacyProgressControl(course) {
  const section = node('div');
  const picker = node('input');
  picker.type = 'file';
  picker.accept = '.json,application/json';
  picker.hidden = true;
  picker.onchange = async () => {
    const file = picker.files[0];
    picker.value = '';
    if (!file) return;
    try {
      if (file.size > 15 * 1024 * 1024) throw new Error('Backup troppo grande.');
      const progress = JSON.parse(await file.text()).academy;
      if (!Array.isArray(progress?.completed)) throw new Error('Nel backup manca l’avanzamento di Academy.');
      const completed = new Set(progress.completed);
      confirmAction('Importa avanzamento Academy', 'Importa solo l’ultima lezione e i completamenti. I fascicoli e gli altri dati del backup restano fuori.', () =>
        mutateCourse(course.id, current => {
          const all = courseModules(current);
          return {
            lastLessonId: all.some(entry => entry.lessons.some(lesson => lesson.id === progress.last)) ? progress.last : current.lastLessonId || '',
            modules: all.map(entry => ({ ...entry, lessons: entry.lessons.map(lesson =>
              completed.has(lesson.id) ? { ...lesson, done: true } : lesson) }))
          };
        }));
    } catch (error) { status('library-status', error.message || 'Backup non leggibile.'); }
  };
  section.append(action('Importa progressi da ProblemSolvingApp', () => picker.click()), picker);
  return section;
}

function academyMenu(label, controls) {
  const menu = node('details', '', 'academy-management');
  menu.append(node('summary', label), controls);
  return menu;
}

function indexSummary(title, detail, className) {
  const summary = node('summary', '', className);
  summary.append(node('span', title, 'academy-title'), node('small', detail, 'academy-status'));
  return summary;
}

function studyNotes(course, module, lesson) {
  const key = course.id + '/' + module.id + '/' + lesson.id;
  const form = node('form', '', 'study-notes');
  form.dataset.noteKey = key;
  const label = node('label', 'Appunti della lezione');
  const area = node('textarea');
  area.rows = 10;
  area.maxLength = 4000;
  area.value = noteDrafts.get(key) ?? lesson.personalNote ?? '';
  area.placeholder = 'Scrivi un appunto…';
  label.append(area);
  const message = node('p');
  message.setAttribute('role','status');
  message.textContent = noteFeedback.get(key) || '';
  const setFeedback = text => {
    noteFeedback.set(key,text);
    message.textContent = text;
  };
  const save = node('button','Salva appunti','primary');
  form.append(label,save,message);
  area.oninput = () => { noteDrafts.set(key,area.value); setFeedback('Modifiche da salvare.'); };
  form.onsubmit = async event => {
    event.preventDefault();
    const value = area.value;
    const account = uid;
    save.disabled = true;
    setFeedback('Salvataggio…');
    try {
      await moduleAction(course,module,items => items.map(item => item.id === lesson.id ? { ...item, personalNote: value } : item));
      if (uid !== account) return;
      if (noteDrafts.get(key) === value) noteDrafts.delete(key);
      setFeedback(noteDrafts.has(key) ? 'Modifiche da salvare.' : 'Appunti salvati.');
      const current = document.querySelectorAll('.study-notes[data-note-key]');
      for (const displayed of current) {
        if (displayed.dataset.noteKey === key) displayed.querySelector('[role=status]').textContent = noteFeedback.get(key);
      }
    } catch { if (uid === account) setFeedback('Salvataggio non riuscito. Riprova.'); }
    finally { save.disabled = false; }
  };
  return form;
}

function courseDetail(container, course, openOutline) {
  const modules = courseModules(course);
  const lessons = modules.flatMap(module => module.lessons);
  const done = lessons.filter(lesson => lesson.done).length;
  container.append(node('p', done + ' di ' + lessons.length + ' lezioni completate'));
  if (course.resources?.length) {
    const resources = node('details', '', 'workspace-detail');
    resources.append(node('summary', 'Strumenti di consultazione'));
    for (const {title, terms} of course.resources) {
      resources.append(node('h4', title));
      const list = node('dl');
      for (const {term, description} of terms) list.append(node('dt', term), node('dd', description));
      resources.append(list);
    }
    container.append(resources);
  }
  const courseActions = node('div', '', 'row academy-actions');
  if (course.legacySource === 'app-problem-solving') courseActions.append(legacyProgressControl(course));
  const last = lessons.find(lesson => lesson.id === course.lastLessonId);
  if (last) courseActions.append(action('Riprendi: ' + last.title, () => selectLesson(last.id, true)));
  else if (lessons.length) courseActions.append(action('Inizia il corso', () => selectLesson(lessons[0].id, true)));
  courseActions.append(action('Aggiungi modulo', () => createModule(course)));
  container.append(courseActions);
  if (!modules.length) {
    container.append(node('p', 'Aggiungi un modulo per organizzare le lezioni.'));
    return;
  }
  const layout = node('div', '', 'academy-study');
  const outline = node('nav', '', 'academy-outline');
  outline.setAttribute('aria-label', 'Indice del corso');
  const stage = node('section', '', 'academy-stage');
  stage.setAttribute('aria-label', 'Lezione');
  const notes = node('aside', '', 'academy-notes');
  notes.setAttribute('aria-label', 'Appunti');
  const index = new Map();
  outline.append(node('h4', 'Indice del corso'));
  stage.append(node('p','Scegli una lezione dall’indice per iniziare.'));
  notes.append(node('p','Gli appunti compaiono quando apri una lezione.'));
  layout.append(outline,stage,notes);
  container.append(layout);
  function selectLesson(id, focus) {
    const entry = index.get(id);
    if (!entry) return;
    if (focus) entry.modulePanel.open = true;
    openStudy.set(course.id,id);
    for (const [lessonId, indexed] of index) {
      if (lessonId === id) indexed.trigger.setAttribute('aria-current','location');
      else indexed.trigger.removeAttribute('aria-current');
    }
    const heading = node('h4',entry.title,'study-title');
    heading.tabIndex = -1;
    stage.replaceChildren(heading,entry.body);
    notes.replaceChildren(studyNotes(course,entry.module,entry.lesson));
    if (focus) {
      heading.focus({preventScroll:true});
      stage.scrollIntoView({block:'nearest'});
    }
  }
  for (const [moduleIndex, module] of modules.entries()) {
    const moduleKey = course.id + '/module/' + module.id;
    const block = node('details', '', 'academy-module');
    block.dataset.moduleId = module.id;
    block.dataset.outlineKey = moduleKey;
    block.setAttribute('name', 'academy-modules-' + course.id);
    block.open = openOutline.has(moduleKey);
    const moduleDone = module.lessons.filter(lesson => lesson.done).length;
    block.append(indexSummary('Modulo ' + (moduleIndex + 1) + ' · ' + module.title,
      moduleDone + ' di ' + module.lessons.length + ' completate', 'academy-module-summary'));
    const moduleBody = node('div', '', 'academy-module-body');
    if (module.reference) moduleBody.append(node('p', 'Riferimento nel manuale: ' + module.reference, 'academy-reference'));
    const mainActions = node('div', '', 'row academy-actions');
    mainActions.append(action('Aggiungi lezione', () => createLesson(course, module)));
    const controls = node('div', '', 'academy-action-grid');
    controls.append(action('Modifica modulo', () => createModule(course, module)),
      action('Duplica modulo', () => perform(() => mutateCourse(course.id, current => {
        const all = courseModules(current);
        const source = all.find(entry => entry.id === module.id);
        if (!source || all.length >= 50 || all.flatMap(entry => entry.lessons).length + source.lessons.length > 150) throw new Error();
        return { modules: [...all, { ...source, id: crypto.randomUUID(), title: source.title.slice(0, 150) + ' (copia)', lessons: source.lessons.map(cloneLesson) }] };
      }))),
      ...[-1, 1].map(step => action(step < 0 ? 'Sposta modulo su' : 'Sposta modulo giù',
        () => perform(() => mutateCourse(course.id, current => ({ modules: moved(courseModules(current), module.id, step) }))))),
      action('Elimina modulo', () => confirmAction('Elimina modulo', 'Eliminare il modulo e le sue lezioni?', () =>
        mutateCourse(course.id, current => ({ modules: courseModules(current).filter(entry => entry.id !== module.id) })))));
    const moduleActions = node('div', '', 'academy-module-actions');
    moduleActions.append(mainActions, academyMenu('Gestisci modulo', controls));
    if (!module.lessons.length) moduleBody.append(node('p', 'Questo modulo non contiene ancora lezioni.'));
    for (const [lessonIndex, lesson] of module.lessons.entries()) {
      const lessonState = lesson.done ? 'Completata' : lesson.id === course.lastLessonId ? 'Da riprendere' : 'Da fare';
      const lessonLabel = (moduleIndex + 1) + '.' + (lessonIndex + 1) + ' · ' + lesson.title;
      const trigger = action('', () => selectLesson(lesson.id,true));
      trigger.className = 'academy-lesson-trigger';
      trigger.append(node('span',lessonLabel,'academy-title'),node('small',lessonState,'academy-status'));
      const row = node('div', '', 'academy-content');
      row.append(node('p', lesson.description));
      if (lesson.questions?.length || lesson.example || lesson.lab) row.append(lessonMaterials(lesson, course));
      if (safeUrl(lesson.url)) row.append(link('Apri materiale', lesson.url));
      linkedDocuments(row, lesson.documentIds);
      const studyActions = node('div', '', 'row academy-actions');
      const lessonControls = node('div', '', 'academy-action-grid');
      const completion = action(lesson.done ? 'Segna da completare' : 'Segna completata', () => perform(() =>
        mutateCourse(course.id, current => ({
          lastLessonId: lesson.id,
          modules: courseModules(current).map(entry => entry.id === module.id ?
            { ...entry, lessons: entry.lessons.map(item => item.id === lesson.id ? { ...item, done: !item.done } : item) } : entry)
        }))));
      studyActions.append(action('Segna come ultima lezione', () => perform(() =>
          mutateCourse(course.id, () => ({ lastLessonId: lesson.id })))), completion);
      lessonControls.append(action('Modifica', () => createLesson(course, module, lesson)),
        action('Duplica', () => perform(() => mutateCourse(course.id, current => {
          const all = courseModules(current);
          if (all.flatMap(entry => entry.lessons).length >= 150) throw new Error();
          return { modules: all.map(entry => entry.id === module.id ? {
            ...entry, lessons: [...entry.lessons, cloneLesson(lesson)]
          } : entry) };
        }))),
        ...[-1, 1].map(step => action(step < 0 ? 'Sposta su' : 'Sposta giù',
          () => perform(() => moduleAction(course, module, items => moved(items, lesson.id, step))))),
        action('Elimina', () => confirmAction('Elimina lezione', 'Eliminare questa lezione?', () =>
          moduleAction(course, module, items => items.filter(item => item.id !== lesson.id)))));
      row.append(studyActions, academyMenu('Gestisci lezione', lessonControls));
      index.set(lesson.id,{title:lessonLabel,body:row,module,lesson,modulePanel:block,trigger});
      moduleBody.append(trigger);
    }
    moduleBody.append(moduleActions);
    block.append(moduleBody);
    outline.append(block);
  }
  const selected = openStudy.get(course.id);
  if (selected) selectLesson(selected,false);
}
function trash(group, item) {
  confirmAction('Sposta nel cestino', 'Il riferimento verrà spostato nel cestino. Il file originale resta su Drive.', () =>
    updateDoc(ref(group, item.id), { trashedAt: serverTimestamp() }));
}
export function trashDocument(item) { trash('documents', item); }

function renderGroup(group) {
  const container = el(group + '-list');
  const expanded = new Set([...container.querySelectorAll(':scope > details[data-id][open]')].map(entry => entry.dataset.id));
  const openOutline = new Set([...container.querySelectorAll('details[data-outline-key][open]')].map(entry => entry.dataset.outlineKey));
  const existingSpanish = group === 'courses' ? container.querySelector(':scope > details[data-id="builtin-espanol360"]') : null;
  container.replaceChildren();
  const term = el('search').value.trim().toLocaleLowerCase('it');
  const visible = entries[group].filter(item => !item.trashedAt && [item.title,item.description,
    ...courseModules(item).flatMap(module => [module.title, ...module.lessons.map(lesson => lesson.title + ' ' + lesson.description)])
  ].some(value => readable(value).toLocaleLowerCase('it').includes(term)));
  if (!visible.length) container.textContent = uid ? 'Nessun risultato in questa sezione.' : 'Accedi per visualizzare questa sezione.';
  if (group === 'courses' && uid && (!term || 'español 360° spagnolo'.includes(term))) {
    if (!visible.length) container.replaceChildren();
    if (existingSpanish && existingSpanish.dataset.account === uid) { container.append(existingSpanish); } else {
    const card = node('details', '', 'workspace-detail');
    card.dataset.account = uid;
    card.dataset.id = 'builtin-espanol360';
    card.append(indexSummary('Español 360°', '72 lezioni · A2–B1', 'academy-course-summary'));
    const host = node('div', '', 'spanish-course');
    card.append(host);
    const account = uid;
    let loaded = false;
    const start = async () => {
      if (!card.open || loaded || uid !== account) return;
      loaded = true;
      host.textContent = 'Caricamento del corso…';
      try { await mountSpanish(host, account, options.db, () => uid === account); }
      catch (error) {
        if (uid !== account || !host.isConnected) return;
        host.textContent = 'Impossibile aprire il corso: ' + error.message;
        host.append(action('Riprova', () => { loaded = false; start(); }));
      }
    };
    card.addEventListener('toggle', start);
    container.append(card);
    card.open = expanded.has(card.dataset.id);
    if (card.open) start();
    }
  }
  for (const item of visible) {
    const detail = node('details', '', 'workspace-detail');
    detail.dataset.id = item.id;
    detail.open = expanded.has(item.id);
    if (group === 'courses') {
      const modules = courseModules(item);
      const lessons = modules.flatMap(module => module.lessons);
      detail.append(indexSummary(item.title,
        (modules.length === 1 ? '1 modulo' : modules.length + ' moduli') + ' · ' +
        (lessons.length === 1 ? '1 lezione' : lessons.length + ' lezioni'), 'academy-course-summary'));
    } else detail.append(node('summary', item.title));
    if (group === 'cards') cardText(detail, item.description);
    else if (item.description) detail.append(node('p', item.description));
    if (storedImage(item.image)) {
      const img = node('img');
      img.alt = 'Immagine della scheda ' + item.title;
      img.src = item.image;
      detail.append(img);
    }
    linkedDocuments(detail, item.documentIds);
    if (group === 'courses') courseDetail(detail, item, openOutline);
    const controls = node('div', '', 'row');
    controls.append(action('Modifica', () => edit(group, item)), action('Cestina', () => trash(group, item)));
    if (group === 'courses') {
      controls.append(action('Duplica corso', () => perform(async () => {
        const modules = courseModules(item).map(module => ({
          ...module, id: crypto.randomUUID(), lessons: module.lessons.map(cloneLesson)
        }));
        await setDoc(doc(groupRef(group)), {
          title: item.title.slice(0, 150) + ' (copia)', description: item.description || '',
          documentIds: item.documentIds || [], modules, updatedAt: serverTimestamp()
        });
      })));
    }
    detail.append(controls);
    container.append(detail);
  }
}
function renderTrash() {
  const target = el('trash-list');
  const all = groups.flatMap(group => (group === 'documents' ? documents : entries[group])
    .filter(item => item.trashedAt).map(item => ({ group, item })));
  target.replaceChildren();
  if (!all.length) target.textContent = uid ? 'Il cestino è vuoto.' : 'Accedi per consultare il cestino.';
  for (const { group, item } of all) {
    const row = node('p', '', 'row');
    const date = item.trashedAt?.toDate?.();
    row.append(node('span', item.title + (date ? ' · ' + date.toLocaleDateString('it-IT') : '')),
      action('Ripristina', () => perform(() => updateDoc(ref(group, item.id), { trashedAt: null }))));
    target.append(row);
  }
}
function renderWorkspace() {
  for (const group of Object.keys(types)) renderGroup(group);
  renderTrash();
  const active = entries.courses.filter(course => !course.trashedAt);
  const latest = [...active].sort((a,b) => (b.updatedAt?.toMillis?.() || 0) - (a.updatedAt?.toMillis?.() || 0))[0];
  const lessons = latest ? courseModules(latest).flatMap(module => module.lessons) : [];
  status('academy-summary', latest ? latest.title + ' · ' + lessons.filter(lesson => lesson.done).length +
    ' di ' + lessons.length + ' lezioni completate' : uid ? 'Crea un corso per iniziare.' : 'Accedi per ritrovare i tuoi corsi.');
}
export function setWorkspaceDocuments(records) { documents = records; renderWorkspace(); }
export function setWorkspaceUser(user) {
  for (const stop of subscriptions) stop();
  subscriptions = [];
  uid = user;
  quizResults.clear();
  openStudy.clear();
  noteDrafts.clear();
  noteFeedback.clear();
  documents = [];
  entries = { cards: [], collections: [], courses: [] };
  if (!uid && dialog.open) dialog.close();
  for (const id of ['new-card','new-collection','new-course','backup-download','backup-restore']) el(id).disabled = !uid;
  renderWorkspace();
  if (!uid) return;
  for (const group of Object.keys(types)) {
    const current = uid;
    subscriptions.push(onSnapshot(groupRef(group), snapshot => {
      if (uid !== current) return;
      entries[group] = snapshot.docs.map(item => ({ ...item.data(), id: item.id }));
      renderWorkspace();
    }, () => { if (uid === current) status(group + '-list', 'Impossibile leggere i dati da Firestore.'); }));
  }
}

function encode(item) {
  const result = { ...item };
  for (const field of ['createdAt','updatedAt','notesAt','openedAt','trashedAt']) {
    if (result[field]?.toMillis) result[field] = { timestamp: result[field].toMillis() };
  }
  return result;
}
async function exportBackup() {
  const account = uid;
  const snapshots = await Promise.all(groups.map(group => getDocsFromServer(groupRef(group))));
  if (uid !== account) return;
  const datasets = Object.fromEntries(groups.map((group, index) => [group,
    snapshots[index].docs.map(entry => ({ id: entry.id, data: encode(entry.data()) }))]));
  const blob = new Blob([JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), datasets }, null, 2)],
    { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = node('a');
  a.href = url;
  a.download = 'quality-library-' + new Date().toISOString().slice(0, 10) + '.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  status('backup-status', 'Backup esportato.');
}

const idPattern = /^[A-Za-z0-9_-]{1,160}$/;
function string(value, limit) { return readable(value).slice(0, limit); }
function ids(value) { return Array.isArray(value) ? value.filter(id => typeof id === 'string' && idPattern.test(id)).slice(0, 300) : []; }
function cleanLesson(lesson) {
  const clean = {
    id: lesson.id, title: string(lesson.title, 140), description: string(lesson.description, 2000),
    personalNote: string(lesson.personalNote,4000),
    url: safeUrl(string(lesson.url, 600)), done: lesson.done === true, documentIds: ids(lesson.documentIds).slice(0, 20)
  };
  for (const field of ['level','example','exercise','solution']) {
    if (lesson[field]) clean[field] = string(lesson[field], 6000);
  }
  if (Array.isArray(lesson.questions)) clean.questions = lesson.questions.slice(0,30)
    .filter(q => q && readable(q.question) && Array.isArray(q.options) &&
      Number.isInteger(q.correct) && q.correct >= 0 && q.correct < Math.min(q.options.length,12))
    .map(q => ({ question: string(q.question,2000), options: q.options.slice(0,12).map(value => string(value,1500)),
      correct:q.correct, explanation:string(q.explanation,4000) }));
  if (Array.isArray(lesson.lab) && lesson.lab.length === 3 && Array.isArray(lesson.lab[1]) && Array.isArray(lesson.lab[2])) {
    clean.lab = { caption:string(lesson.lab[0],250), headings:lesson.lab[1].slice(0,20).map(value => string(value,250)),
      rows:lesson.lab[2].filter(Array.isArray).slice(0,100).map(row => ({ cells:row.slice(0,20).map(value => string(value,500)) })) };
  } else if (lesson.lab && Array.isArray(lesson.lab.headings) && Array.isArray(lesson.lab.rows)) {
    clean.lab = { caption:string(lesson.lab.caption,250), headings:lesson.lab.headings.slice(0,20).map(value => string(value,250)),
      rows:lesson.lab.rows.filter(row => Array.isArray(row?.cells)).slice(0,100)
        .map(row => ({ cells:row.cells.slice(0,20).map(value => string(value,500)) })) };
  }
  return clean;
}
function cleanRecord(group, raw) {
  if (!raw || typeof raw !== 'object' || !readable(raw.title).trim()) throw new Error('Backup non valido.');
  const cleaned = { title: string(raw.title, 160) };
  for (const field of ['createdAt','updatedAt','notesAt','openedAt','trashedAt']) {
    const milliseconds = raw[field]?.timestamp;
    if (Number.isFinite(milliseconds) && milliseconds >= 0 && milliseconds <= 8640000000000000) cleaned[field] = new Date(milliseconds);
  }
  if (group === 'documents') return {
    ...cleaned, category: string(raw.category, 80), subcategory: string(raw.subcategory, 80),
    description: string(raw.description, 4000), tags: string(raw.tags, 300), cover: storedImage(raw.cover), coverSource: ['pdf','image'].includes(raw.coverSource) ? raw.coverSource : '',
    driveFileId: ids([raw.driveFileId])[0] || '', mimeType: raw.mimeType === 'text/html' ? 'text/html' : '', fileName: string(raw.fileName, 500), resourceKey: string(raw.resourceKey, 200),
    notes: string(raw.notes, 12000), page: Number.isSafeInteger(raw.page) && raw.page > 0 ? raw.page : 1,
    bookmarks: Array.isArray(raw.bookmarks) ? raw.bookmarks.filter(page => Number.isSafeInteger(page) && page > 0).slice(0, 100) : [],
    favorite: raw.favorite === true
  };
  Object.assign(cleaned, { description: string(raw.description, 16000), documentIds: ids(raw.documentIds) });
  if (group === 'cards') cleaned.image = storedImage(raw.image);
  if (group === 'courses') {
    let count = 0;
    if (raw.legacySource === 'app-problem-solving') cleaned.legacySource = raw.legacySource;
    if (Array.isArray(raw.resources)) cleaned.resources = raw.resources.slice(0,20).flatMap(entry => {
      const title = Array.isArray(entry) ? entry[0] : entry?.title;
      const terms = Array.isArray(entry) ? entry[1] : entry?.terms;
      if (!readable(title) || !Array.isArray(terms)) return [];
      return [{ title: string(title,250), terms:terms.slice(0,80).flatMap(item => {
        const term = Array.isArray(item) ? item[0] : item?.term;
        const description = Array.isArray(item) ? item[1] : item?.description;
        return readable(term) ? [{ term:string(term,250), description:string(description,4000) }] : [];
      }) }];
    });
    cleaned.lastLessonId = ids([raw.lastLessonId])[0] || '';
    cleaned.modules = courseModules(raw).slice(0, 50).filter(module => ids([module?.id]).length).map(module => ({
      id: module.id, title: string(module.title, 160), reference: string(module.reference, 300),
      lessons: (Array.isArray(module.lessons) ? module.lessons : []).filter(lesson => ids([lesson?.id]).length)
        .slice(0, Math.max(0, 150 - count)).map(lesson => {
          count += 1;
          return cleanLesson(lesson);
        })
    }));
  }
  return cleaned;
}
async function chooseBackup(file) {
  if (!file || file.size > 15 * 1024 * 1024) throw new Error('Scegli un backup JSON fino a 15 MiB.');
  const parsed = JSON.parse(await file.text());
  if (parsed.version !== 1 || !parsed.datasets) throw new Error('Versione del backup non riconosciuta.');
  const records = groups.flatMap(group => {
    if (!Array.isArray(parsed.datasets[group])) throw new Error('Backup incompleto.');
    return parsed.datasets[group].map(entry => {
      if (!entry || !idPattern.test(entry.id || '')) throw new Error('Identificatore nel backup non valido.');
      return { group, id: entry.id, data: cleanRecord(group, entry.data) };
    });
  });
  if (records.length > 5000) throw new Error('Il backup contiene più di 5.000 elementi.');
  if (new Set(records.map(record => record.group + '/' + record.id)).size !== records.length) throw new Error('Il backup contiene identificatori duplicati.');
  const account = uid;
  confirmAction('Ripristina dati mancanti', 'Il backup contiene ' + records.length +
    ' elementi. Saranno aggiunti solo quelli mancanti, mantenendo i dati già presenti.', async () => {
    let added = 0;
    for (let offset = 0; offset < records.length; offset += 10) {
      if (!account || uid !== account) throw new Error('Sessione terminata. Puoi riprendere il ripristino più tardi.');
      const current = records.slice(offset, offset + 10);
      try {
        added += await runTransaction(options.db, async transaction => {
          const refs = current.map(row => ref(row.group, row.id));
          const snapshots = await Promise.all(refs.map(target => transaction.get(target)));
          let count = 0;
          for (const [index, row] of current.entries()) {
            const existing = snapshots[index];
            if (existing.exists()) {
              if (row.group !== 'courses' || row.data.legacySource !== 'app-problem-solving' ||
                  existing.get('legacySource') || existing.get('trashedAt')) continue;
              const old = courseModules(existing.data());
              const source = courseModules(row.data);
              if (old.length !== source.length || old.some((module, i) =>
                  module.id !== source[i].id || module.lessons.length !== source[i].lessons.length ||
                  module.lessons.some((lesson, j) => lesson.id !== source[i].lessons[j].id))) continue;
              transaction.update(refs[index], {
                legacySource: row.data.legacySource, resources: row.data.resources,
                modules: old.map((module,i) => ({
                  ...module, reference: source[i].reference, lessons: module.lessons.map((lesson,j) => ({
                    ...source[i].lessons[j], ...lesson
                  }))
                }))
              });
              continue;
            }
            transaction.set(refs[index], row.data);
            count++;
          }
          return count;
        });
      } catch {
        throw new Error('Ripristino interrotto dopo ' + added + ' inserimenti. Puoi riprovare con lo stesso backup.');
      }
    }
    status('backup-status', added + ' elementi ripristinati; ' + (records.length - added) + ' già presenti.');
  });
}

export function startWorkspace(config) {
  options = config;
  el('new-card').onclick = () => edit('cards');
  el('new-collection').onclick = () => edit('collections');
  el('new-course').onclick = () => edit('courses');
  el('backup-download').onclick = async () => {
    try { await exportBackup(); }
    catch { status('backup-status', 'Esportazione non riuscita.'); }
  };
  el('backup-restore').onclick = () => el('backup-file').click();
  el('backup-file').onchange = async () => {
    const file = el('backup-file').files[0];
    el('backup-file').value = '';
    if (!file) return;
    try { await chooseBackup(file); }
    catch (error) { status('backup-status', error.message || 'Backup non leggibile.'); }
  };
  el('search').addEventListener('input', renderWorkspace);
}
