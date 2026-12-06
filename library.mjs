import {
  auth, db, registerLibrary, openCatalogPdf, clearPdf, restoreFolders,
  navigatePdf, zoomPdf, findPdfPages
} from './prototype.mjs';
import { startWorkspace, setWorkspaceUser, setWorkspaceDocuments, trashDocument, smallImage } from './workspace.mjs?v=academy-study-1';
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
let active;
let editing;
let replacing;
let loadingReader = false;
let currentPage;
let bookmarks = [];
let searchGeneration = 0;
startWorkspace({ db, openDocument: read });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});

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
  const container = el(target);
  if (!records.length) {
    container.textContent = empty;
    return;
  }
  const covers = target === 'documents' && el('view-toggle').getAttribute('aria-pressed') === 'true';
  const ul = node('ul', '', covers ? 'list cover-grid' : 'list');
  for (const item of records) {
    const row = node('li');
    const open = button('', () => read(item), 'doc-open');
    if (covers) open.append(cover(item));
    open.append(node('strong', item.title), node('small', [item.category, item.subcategory].filter(Boolean).join(' → ') || 'Senza categoria'));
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

function cover(item) {
  if (typeof item.cover === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(item.cover)) {
    const image = node('img', '', 'cover-image');
    image.src = item.cover;
    image.alt = '';
    return image;
  }
  const fallback = node('div', item.title, 'cover');
  fallback.setAttribute('aria-hidden', 'true');
  return fallback;
}

function render() {
  const activeItems = items.filter(item => !item.trashedAt);
  const categoryFilter = el('category-filter');
  const currentCategory = categoryFilter.value;
  const categories = [...new Set(activeItems.map(item => item.category).filter(Boolean))]
    .sort((a,b) => a.localeCompare(b, 'it'));
  categoryFilter.replaceChildren(new Option('Tutte', ''), ...categories.map(name => new Option(name, name)));
  if (categories.includes(currentCategory)) categoryFilter.value = currentCategory;
  const term = el('search').value.trim().toLocaleLowerCase('it');
  const favorites = el('favorites').getAttribute('aria-pressed') === 'true';
  const recent = [...activeItems].sort((a, b) =>
    (timestamp(b, 'openedAt') || timestamp(b, 'createdAt')) -
    (timestamp(a, 'openedAt') || timestamp(a, 'createdAt')));
  const filtered = recent.filter((item) =>
    (!favorites || item.favorite) &&
    (!categoryFilter.value || item.category === categoryFilter.value) &&
    [item.title, item.category, item.subcategory, item.description, item.tags, item.notes].some((value) => (value ?? '').toLocaleLowerCase('it').includes(term)));
  list('recent', recent.slice(0, 4), userId ? 'I documenti aggiunti appariranno qui.' : 'La biblioteca è privata.');
  list('documents', filtered, userId ? 'Nessun documento da visualizzare.' : 'Accedi per visualizzare il catalogo.', true);

  const last = recent.find((item) => timestamp(item, 'openedAt'));
  if (!last) {
    show('resume', userId ? 'Apri un PDF dalla Biblioteca per riprendere la lettura da qui.' : 'Accedi per ritrovare i tuoi documenti.');
  } else {
    const wrap = node('div', '', 'resume');
    const thumbnail = cover(last);
    const info = node('div');
    info.append(node('h3', last.title), node('p', 'Ultima pagina: ' + (last.page || 1)),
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
  show('chosen', '');
  show('save-document', 'Salva in Biblioteca');
  show('document-status', '');
}

registerLibrary({
  onFile(item) {
    chosen = item;
    el('document-title').value = replacing?.title || item.name.replace(/\.pdf$/i, '').slice(0, 160);
    el('document-category').value = replacing?.category || '';
    el('document-form').hidden = false;
    show('chosen', replacing ? 'PDF pronto per sostituire il file di ' + replacing.title + '.' : 'PDF selezionato. Salvalo per aggiungerlo al catalogo.');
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
    updateDoc(ref(active.id), { page, openedAt: serverTimestamp() }).catch(() => {
      if (reader.open) show('notes-status', 'Non è stato possibile aggiornare l’ultima pagina.');
    });
  }
});

onAuthStateChanged(auth, (user) => {
  unsubscribe?.();
  userId = user?.uid;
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
el('view-toggle').onclick = () => {
  const covers = el('view-toggle').getAttribute('aria-pressed') === 'true';
  el('view-toggle').setAttribute('aria-pressed', String(!covers));
  show('view-toggle', covers ? 'Copertine' : 'Elenco');
  render();
};
el('search').onkeydown = (event) => {
  if (event.key === 'Enter') el('catalog').scrollIntoView();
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
  show('chosen', 'Scegli o carica il PDF per sostituire il file di ' + replacing.title + '.');
};
for (const control of document.querySelectorAll('[data-close]')) {
  control.onclick = () => el(control.dataset.close).close();
}

el('document-form').onsubmit = async (event) => {
  event.preventDefault();
  const title = el('document-title').value.trim();
  if (!userId || !chosen || !title) return;
  const item = chosen;
  const currentUser = userId;
  const formButton = event.submitter;
  formButton.disabled = true;
  try {
    const replacingItem = replacing;
    const documentRef = ref(replacingItem?.id || item.id);
    const category = el('document-category').value.trim();
    const added = await runTransaction(db, async (transaction) => {
      const existing = await transaction.get(documentRef);
      if (replacingItem) {
        if (!existing.exists() || existing.get('trashedAt')) throw new Error('Documento non disponibile.');
        transaction.update(documentRef, {
          title, category, driveFileId: item.id, fileName: item.name, resourceKey: item.key || '',
          page: 1, openedAt: null, bookmarks: []
        });
        return true;
      }
      if (existing.exists()) return false;
      transaction.set(documentRef, {
        title, category, fileName: item.name, resourceKey: item.key || '',
        favorite: false, notes: '', page: 1, createdAt: serverTimestamp()
      });
      return true;
    });
    if (userId !== currentUser) return;
    if (chosen === item) { replacing = undefined; resetSelection(); }
    show('document-status', replacingItem ? 'PDF sostituito. Il file originale resta su Drive.' :
      added ? 'Documento aggiunto alla Biblioteca.' : 'Questo PDF è già nella Biblioteca.');
  } catch {
    if (userId === currentUser) show('document-status', 'Salvataggio non riuscito. Riprova senza ricaricare il file.');
  } finally {
    formButton.disabled = false;
  }
};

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
    reader.showModal();
    await openCatalogPdf({ id: item.driveFileId || item.id, key: item.resourceKey }, item.page || 1);
  } finally {
    loadingReader = false;
  }
}

reader.addEventListener('close', () => {
  active = undefined;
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
  el('edit-category').value = item.category || '';
  el('edit-subcategory').value = item.subcategory || '';
  el('edit-description').value = item.description || '';
  el('edit-tags').value = item.tags || '';
  el('edit-cover').value = '';
  el('remove-cover').checked = false;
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
      title, category: el('edit-category').value.trim(), subcategory: el('edit-subcategory').value.trim(),
      description: el('edit-description').value.trim(), tags: el('edit-tags').value.trim()
    };
    const file = el('edit-cover').files[0];
    const target = ref(current.id);
    if (file) values.cover = await smallImage(file);
    else if (el('remove-cover').checked) values.cover = '';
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
