import { auth, db, registerLibrary, openCatalogPdf, clearPdf } from './prototype.mjs';
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js';
import {
  collection, doc, onSnapshot, runTransaction, updateDoc, serverTimestamp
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
let loadingReader = false;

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
  const ul = node('ul', '', 'list');
  for (const item of records) {
    const row = node('li');
    const open = button('', () => read(item), 'doc-open');
    open.append(node('strong', item.title), node('small', item.category || 'Senza categoria'));
    row.append(open);
    if (controls) {
      const actions = node('div', '', 'actions');
      const favorite = button(item.favorite ? '★' : '☆', () => toggleFavorite(item));
      favorite.setAttribute('aria-label', 'Preferito: ' + item.title);
      favorite.setAttribute('aria-pressed', String(Boolean(item.favorite)));
      actions.append(favorite, button('Modifica', () => edit(item)));
      row.append(actions);
    }
    ul.append(row);
  }
  container.replaceChildren(ul);
}

function render() {
  const term = el('search').value.trim().toLocaleLowerCase('it');
  const favorites = el('favorites').getAttribute('aria-pressed') === 'true';
  const recent = [...items].sort((a, b) =>
    (timestamp(b, 'openedAt') || timestamp(b, 'createdAt')) -
    (timestamp(a, 'openedAt') || timestamp(a, 'createdAt')));
  const filtered = recent.filter((item) =>
    (!favorites || item.favorite) &&
    [item.title, item.category, item.notes].some((value) => (value ?? '').toLocaleLowerCase('it').includes(term)));
  list('recent', recent.slice(0, 4), userId ? 'I documenti aggiunti appariranno qui.' : 'La biblioteca è privata.');
  list('documents', filtered, userId ? 'Nessun documento da visualizzare.' : 'Accedi per visualizzare il catalogo.', true);

  const last = recent.find((item) => timestamp(item, 'openedAt'));
  if (!last) {
    show('resume', userId ? 'Apri un PDF dalla Biblioteca per riprendere la lettura da qui.' : 'Accedi per ritrovare i tuoi documenti.');
  } else {
    const wrap = node('div', '', 'resume');
    const cover = node('div', last.title, 'cover');
    cover.setAttribute('aria-hidden', 'true');
    const info = node('div');
    info.append(node('h3', last.title), node('p', 'Ultima pagina: ' + (last.page || 1)),
      button('Riprendi lettura', () => read(last), 'primary'));
    wrap.append(cover, info);
    el('resume').replaceChildren(wrap);
  }

  const notes = items.filter((item) => item.notes?.trim())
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
  show('document-status', '');
}

registerLibrary({
  onFile(item) {
    chosen = item;
    el('document-title').value = item.name.replace(/\.pdf$/i, '').slice(0, 160);
    el('document-form').hidden = false;
    show('chosen', 'PDF selezionato. Salvalo per aggiungerlo al catalogo.');
    show('document-status', '');
  },
  onPage(page) {
    if (!active || !userId) return;
    updateDoc(ref(active.id), { page, openedAt: serverTimestamp() }).catch(() => {
      if (reader.open) show('notes-status', 'Non è stato possibile aggiornare l’ultima pagina.');
    });
  }
});

onAuthStateChanged(auth, (user) => {
  unsubscribe?.();
  userId = user?.uid;
  items = [];
  active = undefined;
  editing = undefined;
  resetSelection();
  el('search').value = '';
  el('favorites').setAttribute('aria-pressed', 'false');
  for (const id of ['search', 'manage', 'add', 'favorites']) el(id).disabled = !userId;
  if (!userId) {
    for (const dialog of [driveDialog, reader, editDialog]) dialog.close();
    el('notes').value = '';
    show('library-status', '');
    render();
    return;
  }
  render();
  const currentUser = userId;
  unsubscribe = onSnapshot(collection(db, 'libraries', currentUser, 'documents'), (snapshot) => {
    if (userId !== currentUser) return;
    items = snapshot.docs.map((entry) => ({ ...entry.data(), id: entry.id }));
    render();
    show('library-status', '');
  }, () => {
    if (userId === currentUser) show('library-status', 'Impossibile leggere il catalogo da Firestore.');
  });
});

el('search').oninput = render;
el('search').onkeydown = (event) => {
  if (event.key === 'Enter') el('catalog').scrollIntoView();
};
el('favorites').onclick = () => {
  const pressed = el('favorites').getAttribute('aria-pressed') === 'true';
  el('favorites').setAttribute('aria-pressed', String(!pressed));
  render();
};
el('add').onclick = showDrive;
el('manage').onclick = showDrive;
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
    const documentRef = ref(item.id);
    const category = el('document-category').value.trim();
    const added = await runTransaction(db, async (transaction) => {
      if ((await transaction.get(documentRef)).exists()) return false;
      transaction.set(documentRef, {
        title, category, fileName: item.name, resourceKey: item.key || '',
        favorite: false, notes: '', page: 1, createdAt: serverTimestamp()
      });
      return true;
    });
    if (userId !== currentUser) return;
    if (chosen === item) resetSelection();
    show('document-status', added ? 'Documento aggiunto alla Biblioteca.' : 'Questo PDF è già nella Biblioteca.');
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
  el('reader-title').textContent = item.title;
  el('notes').value = item.notes || '';
  show('notes-status', '');
  try {
    await clearPdf();
    if (!userId || active !== item) return;
    reader.showModal();
    await openCatalogPdf({ id: item.id, key: item.resourceKey }, item.page || 1);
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
    await updateDoc(ref(current.id), { title, category: el('edit-category').value.trim() });
    if (editing === current && userId === currentUser) editDialog.close();
  } catch {
    if (editing === current && userId === currentUser) show('edit-status', 'Modifiche non salvate. Riprova.');
  }
};
