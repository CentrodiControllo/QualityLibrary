import {initAcademyAI} from './academy-ai.mjs?v=1';
import {
  auth, db, registerLibrary, openCatalogPdf, clearPdf, restoreFolders,
  navigatePdf, zoomPdf, findPdfPages, makeCoverFromPdf, downloadCatalogHtml
} from './prototype.mjs?v=reader-dock-1';
import { startWorkspace, setWorkspaceUser, setWorkspaceDocuments, trashDocument, smallImage } from './workspace.mjs?v=espanol360-4';
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js';
import {
  collection, doc, getDocFromServer, onSnapshot, runTransaction, updateDoc, setDoc, serverTimestamp
} from 'https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js';

const el = (id) => document.getElementById(id);
const show = (id, message) => { el(id).textContent = message; };
const driveDialog = el('drive-dialog');
const reader = el('reader-dialog');
const editDialog = el('edit-dialog');
let items = [];
let unsubscribe;
let userId;
let chosen;
const baseCategories = ['Auditor','HTML','Problem Solving','Corsi'];
const uncategorizedOption = '__no_category__';
const newCategory = '__new_category__';
let active;
let editing;
let replacing;
let loadingReader = false;
let currentPage;
let bookmarks = [];
let searchGeneration = 0;
startWorkspace({ db, openDocument: read });
const academyAI = initAcademyAI(() => auth.currentUser);
if ('serviceWorker' in navigator) {
 let previousController = navigator.serviceWorker.controller;
 navigator.serviceWorker.addEventListener('controllerchange', () => {
   if (previousController && !document.getElementById('ql-update-notice')) {
     const notice = document.createElement('button');
     notice.id = 'ql-update-notice';
     notice.type = 'button';
     notice.textContent = 'Nuova versione disponibile — Aggiorna';
     notice.style.cssText = 'position:fixed;bottom:16px;right:16px;z-index:10000;padding:12px;background:#80334B;color:white;border:1px solid white;border-radius:12px';
     notice.onclick = () => location.reload();
     document.body.append(notice);
   }
   previousController = navigator.serviceWorker.controller;
 });
 navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then(reg => reg.update()).catch(() => {});
}

function node(tag, label, className) {
  const element = document.createElement(tag);
  if (label) element.textContent = label;
  if (className) element.className = className;
  return element;
}

function button(label, action, className) {
  const result = node('button', label, className);
  result.type = 'button';
  result.onclick = action;
  return result;
}

function timestamp(item, field) {
  return item[field]?.toMillis?.() ?? 0;
}

function ref(id) {
  return doc(db, 'libraries', userId, 'documents', id);
}

function list(target, records, empty, controls = false) {
  const container = typeof target === 'string' ? el(target) : target;
  if (!records.length) {
    container.textContent = empty;
    return;
  }
  const covers = controls && el('view-toggle').getAttribute('aria-pressed') === 'true';
  const ul = node('ul', '', covers ? 'list cover-grid' : 'list');
  for (const item of records) {
    const row = node('li');
    const open = button('', () => read(item), 'doc-open');
    if (covers) open.append(cover(item));
    const metadata = node('span', '', 'document-card-label');
    metadata.append(node('strong', item.title), node('small',
      [documentKind(item),item.subcategory].filter(Boolean).join(' · ')));
    open.append(metadata);
    row.append(open);
    if (controls) {
      const actions = node('div', '', 'actions');
      const favorite = button(item.favorite ? '★' : '☆', () => toggleFavorite(item));
      favorite.setAttribute('aria-label', 'Preferito: ' + item.title);
      favorite.setAttribute('aria-pressed', String(Boolean(item.favorite)));
      actions.append(favorite, button('Modifica', () => edit(item)), button('Cestina', () => trashDocument(item)));
      row.append(actions);
    }
    ul.append(row);
  }
  container.replaceChildren(ul);
}

function isCover(value) {
  return typeof value === 'string' && value.length <= 420000 &&
    /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(value);
}
function documentKind(item) {
  return item.mimeType === 'text/html' || /\.html?$/i.test(item.fileName || '') ? 'HTML' : 'PDF';
}
function cover(item) {
  if (isCover(item.cover)) {
    const image = node('img', '', 'cover-image');
    image.loading = 'lazy';
    image.src = item.cover;
    image.alt = '';
    return image;
  }
  const fallback = node('div', '', 'cover');
  fallback.append(node('span',documentKind(item),'cover-format'),node('strong',item.title));
  fallback.setAttribute('aria-hidden', 'true');
  return fallback;
}

function categoryKey(value) {
  return (value || '').trim().toLocaleLowerCase('it');
}

function categoryNames() {
  const values = new Map();
  for (const name of [...baseCategories,...items.map(item => item.category)].filter(Boolean)) {
    const key = categoryKey(name);
    if (key && !values.has(key)) values.set(key,name.trim());
  }
  return [...values.values()];
}

function categoryInputs(prefix, selected = '') {
  const control = el(prefix + '-category');
  const field = el(prefix + '-category-new');
  const names = categoryNames();
  const match = names.find(name => categoryKey(name) === categoryKey(selected));
  const placeholder = new Option('Scegli una categoria','');
  placeholder.disabled = true;
  control.replaceChildren(placeholder,...names.map(name => new Option(name,name)),
    new Option('＋ Nuova categoria…',newCategory),new Option('Senza categoria',uncategorizedOption));
  control.value = match || (selected ? newCategory : prefix === 'edit' ? uncategorizedOption : '');
  field.value = match ? '' : selected;
  categoryField(prefix);
}

function categoryField(prefix) {
  const creates = el(prefix + '-category').value === newCategory;
  el(prefix + '-category-new-label').hidden = !creates;
  el(prefix + '-category-new').required = creates;
}

function readCategory(prefix) {
  const selected = el(prefix + '-category').value;
  if (!selected) throw new Error('Scegli la categoria di destinazione.');
  if (selected === uncategorizedOption) return '';
  if (selected !== newCategory) return selected;
  const name = el(prefix + '-category-new').value.trim().replace(/\s+/g,' ');
  if (!name || [newCategory,uncategorizedOption].includes(name)) throw new Error('Scrivi il nome della nuova categoria.');
  return categoryNames().find(category => categoryKey(category) === categoryKey(name)) || name;
}

for (const prefix of ['document','edit']) {
  el(prefix + '-category').onchange = () => {
    categoryField(prefix);
    if (el(prefix + '-category').value === newCategory) el(prefix + '-category-new').focus();
  };
}

function renderCatalog(records, names) {
  const target = el('documents');
  if (!userId) {
    target.textContent = 'Accedi per visualizzare il catalogo.';
    return;
  }
  const query = el('search').value.trim();
  const selection = el('category-filter').value;
  const favoriteOnly = el('favorites').getAttribute('aria-pressed') === 'true';
  let savedOrder = [];
  try { savedOrder = JSON.parse(document.documentElement.dataset.catalogOrder || '[]'); }
  catch { /* Use the default order if preferences are unavailable. */ }
  const positions = new Map(savedOrder.map((name,index) => [categoryKey(name),index]));
  const ordered = [...names].sort((a,b) =>
    (positions.get(categoryKey(a)) ?? positions.size) - (positions.get(categoryKey(b)) ?? positions.size));
  const sections = selection ? [selection] : [...ordered,''];
  target.replaceChildren();
  target.classList.toggle('category-columns',!selection);
  for (const category of sections) {
    const group = records.filter(record => categoryKey(record.category) === categoryKey(category));
    if (!group.length && (!category || query || favoriteOnly)) continue;
    const section = node('section','','catalog-group');
    const header = node('div','','catalog-group-heading');
    const heading = node('h3', category || 'Senza categoria');
    const count = node('small',group.length === 1 ? '1 file' : group.length + ' file');
    header.append(heading,count);
    const content = node('div','','catalog-group-files');
    section.append(header,content);
    target.append(section);
    if (group.length) list(content,group,'',true);
    else content.append(node('p','Nessun documento in questa categoria.','category-empty'));
  }
  if (!target.childElementCount) target.textContent = 'Nessun documento da visualizzare.';
}

function render() {
  const activeItems = items.filter(item => !item.trashedAt);
  const categoryFilter = el('category-filter');
  const currentCategory = categoryFilter.value;
  const categories = categoryNames();
  document.dispatchEvent(new CustomEvent('quality-library:categories',{detail:categories}));
  categoryFilter.replaceChildren(new Option('Tutte', ''), ...categories.map(name => new Option(name, name)));
  if (categories.includes(currentCategory)) categoryFilter.value = currentCategory;
  const term = el('search').value.trim().toLocaleLowerCase('it');
  const favorites = el('favorites').getAttribute('aria-pressed') === 'true';
  const recent = [...activeItems].sort((a, b) =>
    (timestamp(b, 'openedAt') || timestamp(b, 'createdAt')) -
    (timestamp(a, 'openedAt') || timestamp(a, 'createdAt')));
  const filtered = recent.filter((item) =>
    (!favorites || item.favorite) &&
    (!categoryFilter.value || categoryKey(item.category) === categoryKey(categoryFilter.value)) &&
    [item.title, item.category, item.subcategory, item.description, item.tags, item.notes].some((value) => (value ?? '').toLocaleLowerCase('it').includes(term)));
  list('recent', recent.slice(0, 4), userId ? 'I documenti aggiunti appariranno qui.' : 'La biblioteca è privata.');
  renderCatalog(filtered,categories);

  const last = recent.find((item) => timestamp(item, 'openedAt'));
  if (!last) {
    show('resume', userId ? 'Apri un PDF dalla Biblioteca per riprendere la lettura da qui.' : 'Accedi per ritrovare i tuoi documenti.');
  } else {
    const wrap = node('div', '', 'resume');
    const thumbnail = cover(last);
    const info = node('div');
    info.append(node('h3', last.title), node('p', documentKind(last) === 'HTML' ? 'Documento HTML' : 'Ultima pagina: ' + (last.page || 1)),
      button('Riprendi lettura', () => read(last), 'primary'));
    wrap.append(thumbnail, info);
    el('resume').replaceChildren(wrap);
  }

  const notes = activeItems.filter((item) => item.notes?.trim())
    .sort((a, b) => timestamp(b, 'notesAt') - timestamp(a, 'notesAt')).slice(0, 3);
  if (!notes.length) {
    show('recent-notes', 'Gli appunti dei documenti appariranno qui.');
  } else {
    el('recent-notes').replaceChildren(...notes.map((item) => {
      const card = node('div', '', 'note');
      const excerpt = item.notes.length > 180 ? item.notes.slice(0, 180) + '…' : item.notes;
      card.append(button(item.title, () => read(item), 'doc-open'), node('p', excerpt));
      return card;
    }));
  }
}

function showDrive() {
  if (!driveDialog.open) driveDialog.show();
}

function resetSelection() {
  chosen = undefined;
  el('document-form').reset();
  el('document-form').hidden = true;
  el('category-tip').hidden = true;
  show('chosen', '');
  show('save-document', 'Salva in Biblioteca');
  show('document-status', '');
}

registerLibrary({
  onFile(item) {
    chosen = item;
    el('document-title').value = replacing?.title || item.name.replace(/\.(pdf|html?)$/i, '').slice(0,160);
    categoryInputs('document',replacing?.category || '');
    if (replacing && !replacing.category) el('document-category').value = uncategorizedOption;
    el('category-tip').hidden = item.mimeType !== 'text/html';
    el('document-form').hidden = false;
    show('chosen', replacing ? 'Documento pronto per sostituire il file di ' + replacing.title + '.' : 'Documento selezionato. Salvalo per aggiungerlo al catalogo.');
    show('document-status', '');
  },
  async onConnect() {
    const account = userId;
    if (!account) return;
    try {
      const result = await getDocFromServer(doc(db, 'libraries', account, 'settings', 'drive'));
      if (userId === account && result.exists()) await restoreFolders(result.data());
    } catch {
      if (userId === account) show('folder-status', 'Scegli di nuovo le cartelle per questo account Drive.');
    }
  },
  onFolders(folders) {
    if (!userId) return;
    const clean = item => ({ id: item.id, key: item.key || '' });
    setDoc(doc(db, 'libraries', userId, 'settings', 'drive'), {
      library: clean(folders.library), documents: clean(folders.documents)
    }).catch(() => show('document-status', 'Le cartelle sono attive, ma non è stato possibile ricordarle.'));
  },
  onPdfClosed() {
    currentPage = undefined;
    searchGeneration++;
    show('zoom-level', '100%');
    show('pdf-search-status', '');
    for (const id of ['zoom-out','zoom-in','bookmark','pdf-search-button','bookmark-list']) el(id).disabled = true;
  },
  onPage(page, zoom) {
    if (!active || !userId) return;
    const changed = currentPage !== page;
    currentPage = page;
    show('zoom-level', Math.round(100 * zoom) + '%');
    for (const id of ['zoom-out','zoom-in','bookmark','pdf-search-button','bookmark-list']) el(id).disabled = false;
    renderBookmarks();
    if (!changed) return;
    el('reader-page-scroll').scrollTo(0,0);
    updateDoc(ref(active.id), { page, openedAt: serverTimestamp() }).catch(() => {
      if (reader.open) show('notes-status', 'Non è stato possibile aggiornare l’ultima pagina.');
    });
  }
});

onAuthStateChanged(auth, (user) => {
  unsubscribe?.();
  userId = user?.uid;
  academyAI.setUser(user);
  setWorkspaceUser(userId);
  items = [];
  active = undefined;
  editing = undefined;
  replacing = undefined;
  resetSelection();
  el('search').value = '';
  el('favorites').setAttribute('aria-pressed', 'false');
  for (const id of ['search', 'manage', 'add', 'favorites', 'category-filter', 'view-toggle']) el(id).disabled = !userId;
  if (!userId) {
    for (const dialog of [driveDialog, reader, editDialog]) dialog.close();
    el('notes').value = '';
    show('library-status', '');
    show('backup-status', '');
    render();
    return;
  }
  render();
  const currentUser = userId;
  unsubscribe = onSnapshot(collection(db, 'libraries', currentUser, 'documents'), (snapshot) => {
    if (userId !== currentUser) return;
    items = snapshot.docs.map((entry) => ({ ...entry.data(), id: entry.id }));
    setWorkspaceDocuments(items);
    if (active) {
      bookmarks = items.find(item => item.id === active.id)?.bookmarks || [];
      renderBookmarks();
    }
    render();
    show('library-status', '');
  }, () => {
    if (userId === currentUser) show('library-status', 'Impossibile leggere il catalogo da Firestore.');
  });
});

el('search').oninput = render;
el('category-filter').onchange = render;
document.addEventListener('quality-library:catalog-layout',render);
el('view-toggle').onclick = () => {
  const covers = el('view-toggle').getAttribute('aria-pressed') === 'true';
  el('view-toggle').setAttribute('aria-pressed', String(!covers));
  show('view-toggle', covers ? 'Vista copertine' : 'Vista elenco');
  render();
};
el('favorites').onclick = () => {
  const pressed = el('favorites').getAttribute('aria-pressed') === 'true';
  el('favorites').setAttribute('aria-pressed', String(!pressed));
  render();
};
el('add').onclick = () => {
  if (replacing) { replacing = undefined; resetSelection(); }
  showDrive();
};
el('manage').onclick = showDrive;
el('replace-pdf').onclick = () => {
  if (!editing) return;
  resetSelection();
  replacing = editing;
  editDialog.close();
  showDrive();
  show('save-document', 'Conferma sostituzione');
  show('chosen', 'Scegli o carica il documento per sostituire il file di ' + replacing.title + '.');
};
for (const control of document.querySelectorAll('[data-close]')) {
  control.onclick = () => el(control.dataset.close).close();
}

el('document-form').onsubmit = async (event) => {
  event.preventDefault();
  const title = el('document-title').value.trim();
  if (!userId || !chosen || !title) return;
  if (!el('document-category').value) {
    show('document-status','Scegli la categoria di destinazione.');
    el('document-category').focus();
    return;
  }
  const item = chosen;
  const currentUser = userId;
  const formButton = event.submitter;
  formButton.disabled = true;
  try {
    const replacingItem = replacing;
    const documentRef = ref(replacingItem?.id || item.id);
    const category = readCategory('document');
    const mimeType = item.mimeType || 'application/pdf';
    let generated = '';
    if (mimeType === 'application/pdf' && (!replacingItem?.cover || replacingItem.coverSource === 'pdf')) {
      show('document-status', 'Preparazione della copertina…');
      try { generated = await makeCoverFromPdf(item); }
      catch { /* Il documento resta catalogabile con la copertina generica. */ }
    }
    const coverData = isCover(generated) ? { cover:generated, coverSource:'pdf' } :
      replacingItem?.coverSource === 'pdf' ? { cover:'', coverSource:'' } : {};
    if (userId !== currentUser || chosen !== item) return;
    const added = await runTransaction(db, async (transaction) => {
      const existing = await transaction.get(documentRef);
      if (replacingItem) {
        if (!existing.exists() || existing.get('trashedAt')) throw new Error('Documento non disponibile.');
        transaction.update(documentRef, {
          title, category, driveFileId: item.id, fileName: item.name, mimeType, resourceKey: item.key || '', ...coverData,
          page: 1, openedAt: null, bookmarks: []
        });
        return true;
      }
      if (existing.exists()) return false;
      transaction.set(documentRef, {
        title, category, fileName: item.name, mimeType, resourceKey: item.key || '', ...coverData,
        favorite: false, notes: '', page: 1, createdAt: serverTimestamp()
      });
      return true;
    });
    if (userId !== currentUser) return;
    if (chosen === item) { replacing = undefined; resetSelection(); }
    show('document-status', replacingItem ? 'Documento sostituito. Il file originale resta su Drive.' :
      added ? 'Documento aggiunto alla Biblioteca.' : 'Questo documento è già nella Biblioteca.');
  } catch {
    if (userId === currentUser) show('document-status', 'Salvataggio non riuscito. Riprova senza ricaricare il file.');
  } finally {
    formButton.disabled = false;
  }
};

function htmlFrame(source, title) {
  const template = document.createElement('template');
  template.innerHTML = source;
  const allowed = new Set(('article aside blockquote br caption code col colgroup dd div dl dt em figcaption figure footer h1 h2 h3 h4 h5 h6 header hr img kbd li main ol p pre section small span strong sub sup table tbody td tfoot th thead tr u ul').split(' '));
  const drop = new Set(['script','style','iframe','object','embed','link','meta','base','svg','math','template','noscript']);
  const parsed = [...template.content.querySelectorAll('*')];
  for (const element of parsed) {
    if (!template.content.contains(element)) continue;
    const tag = element.localName;
    if (drop.has(tag)) { element.remove(); continue; }
    if (!allowed.has(tag)) { element.replaceWith(...element.childNodes); continue; }
    for (const attr of [...element.attributes]) {
      const layout = ['colspan','rowspan','scope','start','alt','width','height'].includes(attr.name);
      const dataImage = tag === 'img' && attr.name === 'src' &&
        /^data:image\/(?:jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(attr.value);
      if (!layout && !dataImage) element.removeAttribute(attr.name);
    }
    if (tag === 'img' && !element.hasAttribute('src')) element.remove();
  }
  const frame = node('iframe');
  frame.title = 'Anteprima HTML di ' + title;
  frame.setAttribute('sandbox','');
  frame.referrerPolicy = 'no-referrer';
  const csp = "default-src 'none'; img-src data:; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'";
  frame.srcdoc = '<!doctype html><html lang="it"><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="' +
    csp + '"><style>body{font:16px/1.55 system-ui;margin:1.25rem;color:#261c21;background:white;overflow-wrap:anywhere}table{border-collapse:collapse;max-width:100%}td,th{border:1px solid #d5c9d0;padding:.3rem}.no{display:none}img{max-width:100%;height:auto}pre{white-space:pre-wrap}</style><body>' +
    template.innerHTML + '</body></html>';
  return frame;
}

function clearHtml() {
  el('html-preview').replaceChildren();
  el('html-preview').hidden = true;
  el('html-status').hidden = true;
  show('html-status','');
  reader.dataset.format = 'pdf';
  el('reader-page-scroll').scrollTo(0,0);
}

async function read(item) {
  if (!userId || reader.open || loadingReader) return;
  loadingReader = true;
  if (driveDialog.open) driveDialog.close();
  active = item;
  bookmarks = item.bookmarks || [];
  el('pdf-search').value = '';
  renderBookmarks();
  el('reader-title').textContent = item.title;
  el('notes').value = item.notes || '';
  show('notes-status', '');
  try {
    await clearPdf();
    if (!userId || active !== item) return;
    clearHtml();
    const file = { id:item.driveFileId || item.id, key:item.resourceKey };
    const html = documentKind(item) === 'HTML';
    reader.dataset.format = html ? 'html' : 'pdf';
    if (matchMedia('(max-width:640px)').matches) el('reader-commands').open = false;
    reader.showModal();
    if (!html) {
      await openCatalogPdf(file,item.page || 1);
      return;
    }
    el('html-status').hidden = false;
    show('html-status','Apertura del documento…');
    try {
      const content = await downloadCatalogHtml(file);
      if (!reader.open || active !== item) return;
      el('html-preview').replaceChildren(htmlFrame(content,item.title));
      el('html-preview').hidden = false;
      show('html-status','Anteprima HTML in sola lettura.');
      await updateDoc(ref(item.id), { openedAt:serverTimestamp() });
    } catch (error) {
      if (reader.open && active === item) show('html-status',error.message || 'Impossibile aprire il documento.');
    }
  } finally {
    loadingReader = false;
  }
}

reader.addEventListener('close', () => {
  active = undefined;
  clearHtml();
  el('notes').value = '';
});

el('notes-form').onsubmit = async (event) => {
  event.preventDefault();
  if (!active || !userId) return;
  const id = active.id;
  const currentUser = userId;
  try {
    await updateDoc(ref(id), { notes: el('notes').value, notesAt: serverTimestamp() });
    if (active?.id === id && userId === currentUser) show('notes-status', 'Appunti salvati.');
  } catch {
    if (active?.id === id && userId === currentUser) show('notes-status', 'Salvataggio non riuscito. Riprova.');
  }
};

async function toggleFavorite(item) {
  if (!userId) return;
  try {
    const documentRef = ref(item.id);
    await runTransaction(db, async (transaction) => {
      const current = await transaction.get(documentRef);
      if (current.exists()) transaction.update(documentRef, { favorite: !current.get('favorite') });
    });
  } catch {
    show('library-status', 'Impossibile aggiornare il preferito.');
  }
}

function edit(item) {
  editing = item;
  el('edit-title').value = item.title;
  categoryInputs('edit',item.category || '');
  el('edit-subcategory').value = item.subcategory || '';
  el('edit-description').value = item.description || '';
  el('edit-tags').value = item.tags || '';
  el('edit-cover').value = '';
  el('remove-cover').checked = false;
  el('generate-cover').checked = false;
  el('generate-cover-label').hidden = documentKind(item) !== 'PDF';
  show('edit-status', '');
  editDialog.showModal();
}

el('edit-form').onsubmit = async (event) => {
  event.preventDefault();
  const title = el('edit-title').value.trim();
  if (!title || !editing || !userId) return;
  const current = editing;
  const currentUser = userId;
  try {
    const values = {
      title, category: readCategory('edit'), subcategory: el('edit-subcategory').value.trim(),
      description: el('edit-description').value.trim(), tags: el('edit-tags').value.trim()
    };
    const file = el('edit-cover').files[0];
    const target = ref(current.id);
    if (file) {
      values.cover = await smallImage(file);
      values.coverSource = 'image';
    }
    else if (el('generate-cover').checked && documentKind(current) === 'PDF') {
      show('edit-status','Preparazione della copertina…');
      const generated = await makeCoverFromPdf({ id:current.driveFileId || current.id, key:current.resourceKey });
      if (!isCover(generated)) throw new Error('Anteprima non disponibile per questo PDF.');
      values.cover = generated;
      values.coverSource = 'pdf';
    } else if (el('remove-cover').checked) {
      values.cover = '';
      values.coverSource = '';
    }
    if (editing !== current || userId !== currentUser) return;
    await updateDoc(target, values);
    if (editing === current && userId === currentUser) editDialog.close();
  } catch {
    if (editing === current && userId === currentUser) show('edit-status', 'Modifiche non salvate. Riprova.');
  }
};

function renderBookmarks() {
  const selected = bookmarks.includes(currentPage);
  show('bookmark', selected ? 'Rimuovi segnalibro' : 'Salva segnalibro');
  el('bookmark-list').replaceChildren(new Option('Segnalibri', ''),
    ...[...bookmarks].sort((a,b) => a - b).map(page => new Option('Pagina ' + page, page)));
}
el('zoom-out').onclick = () => zoomPdf(-.25);
el('zoom-in').onclick = () => zoomPdf(.25);
el('reader-fullscreen').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await reader.requestFullscreen();
  } catch { show('pdf-search-status', 'Schermo intero non disponibile in questo browser.'); }
};
el('bookmark-list').onchange = () => {
  const page = Number(el('bookmark-list').value);
  if (page) void navigatePdf(page);
};
el('bookmark').onclick = async () => {
  if (!active || !userId || !currentPage) return;
  const page = currentPage;
  const target = ref(active.id);
  try {
    await runTransaction(db, async transaction => {
      const result = await transaction.get(target);
      if (!result.exists()) return;
      const pages = result.get('bookmarks') || [];
      if (pages.length >= 100 && !pages.includes(page)) throw new Error('Numero massimo di segnalibri raggiunto.');
      transaction.update(target, { bookmarks: pages.includes(page) ? pages.filter(value => value !== page) : [...pages,page] });
    });
  } catch (error) { show('pdf-search-status', error.message || 'Impossibile aggiornare il segnalibro.'); }
};
el('pdf-search-form').onsubmit = async event => {
  event.preventDefault();
  const term = el('pdf-search').value.trim().toLocaleLowerCase('it');
  if (!term || !currentPage) return;
  const generation = ++searchGeneration;
  show('pdf-search-status', 'Ricerca in corso…');
  try {
    const pages = await findPdfPages(term);
    if (generation !== searchGeneration || !reader.open) return;
    if (!pages.length) show('pdf-search-status', 'Nessuna corrispondenza nel testo del PDF.');
    else {
      const next = pages.find(page => page > currentPage) || pages[0];
      show('pdf-search-status', pages.length + ' pagine trovate. Risultato a pagina ' + next + '.');
      await navigatePdf(next);
    }
  } catch {
    if (generation === searchGeneration) show('pdf-search-status', 'Ricerca non riuscita.');
  }
};
