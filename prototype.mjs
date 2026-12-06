import { initializeApp } from 'https://www.gstatic.com/firebasejs/12.6.0/firebase-app.js';
import {
  initializeAuth, inMemoryPersistence, onAuthStateChanged, signInWithEmailAndPassword, signOut
} from 'https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js';
import {
  getFirestore, doc, setDoc, getDocFromServer, serverTimestamp
} from 'https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js';

const firebaseConfig = {
    apiKey: "AIzaSyDOpdl53DZVoH3cQbk5Y-MycTOe6Ybmf6E",
    authDomain: "qualitylibrary-d26fc.firebaseapp.com",
    projectId: "qualitylibrary-d26fc",
    storageBucket: "qualitylibrary-d26fc.firebasestorage.app",
    messagingSenderId: "998246202173",
    appId: "1:998246202173:web:3fad627acb9a4aa22e6354"
  };
const pickerKey = 'AIzaSyDlQsXiRD3m7z6J1jQDc3R66GxW_zmwM0c';
const clientId = '998246202173-o3lj233bnpnbcj9a526u7ll7a1v10mbn.apps.googleusercontent.com';
const scope = 'https://www.googleapis.com/auth/drive.file';
const pdfBase = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/5.4.149';
const app = initializeApp(firebaseConfig);
const auth = initializeAuth(app, { persistence: inMemoryPersistence });
const db = getFirestore(app);
const el = (id) => document.getElementById(id);
const show = (id, message) => { el(id).textContent = message; };

let busy = false;
let driveAccess;
let libraryFolder;
let documentsFolder;
let picker;
let pickerReady = false;
let tokenClient;
let pdf;
let pageNumber = 1;
let libraryHooks;
let zoom = 1;

function updateControls() {
  const loggedIn = Boolean(auth.currentUser);
  const connected = driveAccess && Date.now() < driveAccess.expiresAt;
  el('guest').hidden = loggedIn;
  el('account').hidden = !loggedIn;
  el('login').disabled = busy || loggedIn;
  for (const id of ['logout', 'write', 'read']) el(id).disabled = busy || !loggedIn;
  el('connect').disabled = busy || !loggedIn || !tokenClient;
  const canPick = !busy && loggedIn && connected && pickerReady;
  el('select-library').disabled = !canPick;
  el('select-documents').disabled = !canPick || !libraryFolder;
  el('pick').disabled = !canPick || !documentsFolder;
  el('upload').disabled = busy || !loggedIn || !connected ||
    !documentsFolder || !el('upload-file').files.length;
  el('local-open').disabled = busy || !el('local-file').files.length;
  el('previous').disabled = busy || !pdf || pageNumber <= 1;
  el('next').disabled = busy || !pdf || pageNumber >= pdf.numPages;
}

async function run(status, task) {
  if (busy) return;
  busy = true;
  show(status, 'Operazione in corso…');
  updateControls();
  try {
    show(status, await task());
  } catch (error) {
    const code = error.code;
    const message = error instanceof Error && !code ? error.message : 'Operazione non riuscita';
    show(status, code ? message + ' (' + code + ').' : message);
  } finally {
    busy = false;
    updateControls();
  }
}

function loadScript(url) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = url;
    script.onload = resolve;
    script.onerror = () => reject(new Error('Impossibile caricare il servizio Google.'));
    document.head.append(script);
  });
}

Promise.allSettled([
  loadScript('https://accounts.google.com/gsi/client').then(() => {
    tokenClient = google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope,
      include_granted_scopes: false,
      callback(response) {
        if (!auth.currentUser) return;
        if (response.error || !response.access_token ||
            !google.accounts.oauth2.hasGrantedAllScopes(response, scope)) {
          driveAccess = undefined;
          show('drive-status', 'Autorizzazione Drive non concessa.');
        } else {
          driveAccess = {
            token: response.access_token,
            expiresAt: Date.now() + Number(response.expires_in) * 1000
          };
          const access = driveAccess;
          setTimeout(() => {
            if (driveAccess !== access) return;
            driveAccess = undefined;
            show('drive-status', 'Autorizzazione scaduta. Ricollega Drive.');
            updateControls();
          }, Math.max(0, access.expiresAt - Date.now()));
          show('drive-status', 'Drive autorizzato per questa sessione.');
          void libraryHooks?.onConnect();
        }
        busy = false;
        updateControls();
      },
      error_callback() {
        busy = false;
        show('drive-status', 'Finestra Google chiusa o bloccata. Riprova.');
        updateControls();
      }
    });
  }),
  loadScript('https://apis.google.com/js/api.js').then(() => new Promise((resolve, reject) => {
    gapi.load('picker', { callback: resolve, onerror: reject, timeout: 10000, ontimeout: reject });
  })).then(() => { pickerReady = true; })
]).then(([identity, pickerResult]) => {
  if (identity.status === 'rejected') show('drive-status', 'Google Identity Services non disponibile.');
  if (pickerResult.status === 'rejected') show('picker-status', 'Google Picker non disponibile.');
  updateControls();
});

onAuthStateChanged(auth, (user) => {
  show('auth-status', user ? 'Sessione Firebase attiva.' : 'Sessione Firebase assente.');
  updateControls();
});

el('guest').onsubmit = (event) => {
  event.preventDefault();
  const email = el('email').value;
  const password = el('password').value;
  el('password').value = '';
  void run('auth-status', async () => {
    await signInWithEmailAndPassword(auth, email, password);
    return 'Accesso Firebase riuscito.';
  });
};

el('logout').onclick = () => run('auth-status', async () => {
  await signOut(auth);
  driveAccess = undefined;
  clearFolders();
  picker?.setVisible(false);
  picker = undefined;
  el('guest').reset();
  el('upload-file').value = '';
  el('local-file').value = '';
  for (const id of ['firestore-status', 'drive-status', 'picker-status', 'upload-status', 'pdf-status']) {
    show(id, '');
  }
  await clearPdf();
  return 'Sessione chiusa.';
});

const probe = () => doc(db, 'prototypeChecks', auth.currentUser.uid);
el('write').onclick = () => run('firestore-status', async () => {
  await setDoc(probe(), { check: 'quality-library', checkedAt: serverTimestamp() });
  return 'Scrittura confermata da Firestore.';
});
el('read').onclick = () => run('firestore-status', async () => {
  const result = await getDocFromServer(probe());
  if (!result.exists()) return 'Nessun dato di prova. Esegui prima la scrittura.';
  return result.get('check') === 'quality-library'
    ? 'Lettura dal server riuscita. Valore di prova verificato.'
    : 'Documento trovato con un valore di prova diverso da quello atteso.';
});

el('connect').onclick = () => {
  if (busy || !auth.currentUser || !tokenClient) return;
  busy = true;
  driveAccess = undefined;
  clearFolders();
  show('drive-status', 'Attendo il consenso Google…');
  updateControls();
  try {
    tokenClient.requestAccessToken({ prompt: 'select_account' });
  } catch {
    busy = false;
    show('drive-status', 'Impossibile aprire la finestra Google.');
    updateControls();
  }
};

async function driveRequest(url, options = {}) {
  if (!driveAccess || Date.now() >= driveAccess.expiresAt) {
    throw new Error('Ricollega Drive e riprova.');
  }
  const headers = new Headers(options.headers);
  headers.set('Authorization', 'Bearer ' + driveAccess.token);
  const response = await fetch(url, { ...options, headers, cache: 'no-store' });
  if (response.status === 401) {
    driveAccess = undefined;
    clearFolders();
    show('drive-status', 'Autorizzazione scaduta o revocata. Ricollega Drive.');
    throw new Error('Ricollega Drive e riprova.');
  }
  if (!response.ok) throw new Error('Drive ha risposto con HTTP ' + response.status + '.');
  return response;
}

function clearFolders() {
  libraryFolder = undefined;
  documentsFolder = undefined;
  show('folder-status', '');
}

const folderMime = 'application/vnd.google-apps.folder';
const driveFiles = 'https://www.googleapis.com/drive/v3/files/';

function chooseDriveItem({ folder = false, parent } = {}) {
  const api = google.picker;
  const view = new api.DocsView(folder ? api.ViewId.FOLDERS : api.ViewId.DOCS)
    .setMimeTypes(folder ? folderMime : libraryHooks ? 'application/pdf,text/html' : 'application/pdf')
    .setMode(api.DocsViewMode.LIST);
  if (folder) view.setIncludeFolders(true).setSelectFolderEnabled(true);
  if (parent) view.setParent(parent.id);

  return new Promise((resolve) => {
    picker = new api.PickerBuilder()
      .addView(view)
      .setAppId(firebaseConfig.messagingSenderId)
      .setDeveloperKey(pickerKey)
      .setOAuthToken(driveAccess.token)
      .setOrigin(location.origin)
      .setCallback((result) => {
        if (result.action === api.Action.CANCEL) {
          picker = undefined;
          resolve(null);
        }
        if (result.action !== api.Action.PICKED) return;
        picker = undefined;
        const item = result[api.Response.DOCUMENTS]?.[0];
        resolve(item ? { id: item[api.Document.ID], key: item.resourceKey } : null);
      }).build();
    picker.setVisible(true);
  });
}

function resourceHeaders(item) {
  return item.key ? { 'X-Goog-Drive-Resource-Keys': item.id + '/' + item.key } : {};
}

async function metadata(item) {
  const response = await driveRequest(
    driveFiles + encodeURIComponent(item.id) + '?fields=name,mimeType,parents,trashed',
    { headers: resourceHeaders(item) }
  );
  return response.json();
}

el('select-library').onclick = () => run('folder-status', async () => {
  clearFolders();
  const item = await chooseDriveItem({ folder: true });
  if (!item) return 'Scelta annullata. Seleziona Quality Library per continuare.';
  const info = await metadata(item);
  if (info.trashed || info.mimeType !== folderMime || info.name !== 'Quality Library') {
    throw new Error('Scegli una cartella chiamata Quality Library.');
  }
  libraryFolder = item;
  return 'Quality Library impostata. Ora scegli la sottocartella Documenti.';
});

el('select-documents').onclick = () => run('folder-status', async () => {
  documentsFolder = undefined;
  const item = await chooseDriveItem({ folder: true, parent: libraryFolder });
  if (!item) return 'Scelta annullata. Seleziona Documenti per continuare.';
  const info = await metadata(item);
  if (info.trashed || info.mimeType !== folderMime || info.name !== 'Documenti' ||
      !info.parents?.includes(libraryFolder.id)) {
    throw new Error('Scegli Documenti direttamente dentro Quality Library.');
  }
  documentsFolder = item;
  libraryHooks?.onFolders({ library: libraryFolder, documents: documentsFolder });
  return 'Cartella attiva: Quality Library → Documenti.';
});

el('pick').onclick = () => run('picker-status', async () => {
  const item = await chooseDriveItem({ parent: documentsFolder });
  if (!item) return 'Selezione annullata.';
  const info = await validateDocument(item, Boolean(libraryHooks));
  if (libraryHooks) {
    libraryHooks.onFile({ ...item, name: info.name, mimeType: info.mimeType });
    return 'Documento pronto per essere aggiunto alla Biblioteca.';
  }
  await downloadPdf(item);
  show('pdf-status', 'PDF da Drive aperto.');
  return 'PDF privato selezionato e scaricato con OAuth.';
});

async function validateDocument(item, htmlAllowed = false) {
  if (!documentsFolder) throw new Error('Seleziona prima la cartella Documenti.');
  const info = await metadata(item);
  const supported = info.mimeType === 'application/pdf' || htmlAllowed && info.mimeType === 'text/html';
  if (info.trashed || !supported || !info.parents?.includes(documentsFolder.id)) {
    throw new Error((htmlAllowed ? 'Scegli un PDF o HTML' : 'Scegli un PDF') + ' presente direttamente in Quality Library → Documenti.');
  }
  return info;
}

async function downloadPdf(item, page = 1) {
  const response = await driveRequest(driveFiles + encodeURIComponent(item.id) + '?alt=media', {
    headers: resourceHeaders(item)
  });
  await openPdf(await response.arrayBuffer(), page);
}

export async function openCatalogPdf(item, page) {
  await run('pdf-status', async () => {
    await validateDocument(item);
    await downloadPdf(item, page);
    return 'PDF da Drive aperto.';
  });
}

export async function restoreFolders(settings) {
  const access = driveAccess;
  const initialFolder = libraryFolder;
  if (!access || !settings?.library?.id || !settings?.documents?.id) return;
  const [root, child] = await Promise.all([metadata(settings.library), metadata(settings.documents)]);
  if (driveAccess !== access || libraryFolder !== initialFolder) return;
  if (root.trashed || child.trashed || root.mimeType !== folderMime || child.mimeType !== folderMime ||
      root.name !== 'Quality Library' || child.name !== 'Documenti' || !child.parents?.includes(settings.library.id)) {
    throw new Error('La cartella salvata è cambiata.');
  }
  libraryFolder = settings.library;
  documentsFolder = settings.documents;
  show('folder-status', 'Cartella attiva: Quality Library → Documenti.');
  updateControls();
}

export async function makeCoverFromPdf(item) {
  await validateDocument(item);
  const response = await driveRequest(driveFiles + encodeURIComponent(item.id) + '?alt=media', {
    headers: resourceHeaders(item)
  });
  const library = await import(pdfBase + '/pdf.min.mjs');
  library.GlobalWorkerOptions.workerSrc = pdfBase + '/pdf.worker.min.mjs';
  const task = library.getDocument({data: await response.arrayBuffer(),isEvalSupported:false});
  try {
    const document = await task.promise;
    const page = await document.getPage(1);
    const original = page.getViewport({scale:1});
    const viewport = page.getViewport({scale:Math.min(288/original.width,370/original.height)});
    const canvas = window.document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({canvasContext:canvas.getContext('2d'),viewport}).promise;
    return canvas.toDataURL('image/webp',.78);
  } finally { await task.destroy(); }
}

export async function downloadCatalogHtml(item) {
  const info = await validateDocument(item,true);
  if (info.mimeType !== 'text/html') throw new Error('Il documento non è un file HTML.');
  const result = await driveRequest(driveFiles + encodeURIComponent(item.id) + '?alt=media',{
    headers:resourceHeaders(item)
  });
  const blob = await result.blob();
  if (blob.size > 5 * 1024 * 1024) throw new Error('Per l’anteprima scegli un HTML fino a 5 MiB.');
  return blob.text();
}

export function registerLibrary(hooks) { libraryHooks = hooks; }

export async function navigatePdf(page) {
  if (!pdf || busy || page < 1 || page > pdf.numPages) return;
  await run('pdf-status', async () => {
    await renderPage(page);
    return 'Pagina visualizzata.';
  });
}

export async function zoomPdf(step) {
  if (!pdf || busy) return;
  zoom = Math.max(.5, Math.min(2, Math.round((zoom + step) * 100) / 100));
  await navigatePdf(pageNumber);
}

export async function findPdfPages(query) {
  const current = pdf;
  const found = [];
  if (!current) return found;
  for (let number = 1; number <= current.numPages; number++) {
    if (pdf !== current) return [];
    const page = await current.getPage(number);
    const text = await page.getTextContent();
    if (text.items.map(item => item.str || '').join(' ').toLocaleLowerCase('it').includes(query)) found.push(number);
  }
  return found;
}
export { auth, db, clearPdf };

el('upload-file').onchange = updateControls;
el('upload').onclick = () => run('upload-status', async () => {
  const file = el('upload-file').files[0];
  if (!documentsFolder) throw new Error('Seleziona prima la cartella Documenti.');
  const destination = documentsFolder;
  if (!file || !file.size || file.size > 5 * 1024 * 1024) {
    throw new Error('Scegli un file non vuoto di massimo 5 MiB.');
  }
  const boundary = 'quality_library_' + crypto.randomUUID();
  const mime = libraryHooks && /\.pdf$/i.test(file.name) ? 'application/pdf' :
    libraryHooks && /\.html?$/i.test(file.name) ? 'text/html' : file.type || 'application/octet-stream';
  if (libraryHooks && !['application/pdf','text/html'].includes(mime)) throw new Error('Scegli un PDF o un file HTML.');
  const body = new Blob([
    '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n',
    JSON.stringify({ name: file.name, mimeType: mime, parents: [destination.id] }),
    '\r\n--' + boundary + '\r\nContent-Type: ' + mime + '\r\n\r\n',
    file,
    '\r\n--' + boundary + '--\r\n'
  ]);
  const response = await driveRequest(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name',
    {
      method: 'POST',
      headers: { ...resourceHeaders(destination), 'Content-Type': 'multipart/related; boundary=' + boundary },
      body
    }
  );
  const created = await response.json();
  libraryHooks?.onFile({ id: created.id, name: created.name, mimeType: mime });
  el('upload-file').value = '';
  return 'File creato in Quality Library → Documenti: ' + created.name;
});

async function clearPdf() {
  const previous = pdf;
  pdf = undefined;
  zoom = 1;
  const canvas = el('pdf-canvas');
  canvas.hidden = true;
  canvas.width = canvas.height = 0;
  show('pdf-page', '');
  canvas.classList.remove('zoomed');
  libraryHooks?.onPdfClosed();
  if (previous) await previous.destroy();
}

async function renderPage(number) {
  const page = await pdf.getPage(number);
  const original = page.getViewport({ scale: 1 });
  const canvas = el('pdf-canvas');
  const sheet = canvas.closest('.reader-sheet');
  const scale = sheet && sheet.clientWidth
    ? Math.min(sheet.clientWidth / original.width * zoom * Math.min(devicePixelRatio || 1,2),
      3000 / Math.max(original.width,original.height))
    : Math.min(1.5,1600 / Math.max(original.width,original.height)) * zoom;
  if (sheet) canvas.style.width = (zoom * 100) + '%';
  const viewport = page.getViewport({ scale });
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
  pageNumber = number;
  canvas.hidden = false;
  show('pdf-page', 'Pagina ' + pageNumber + ' di ' + pdf.numPages);
  canvas.classList.toggle('zoomed', zoom > 1);
  libraryHooks?.onPage(pageNumber, zoom);
}

async function openPdf(bytes, startPage = 1) {
  await clearPdf();
  const library = await import(pdfBase + '/pdf.min.mjs');
  library.GlobalWorkerOptions.workerSrc = pdfBase + '/pdf.worker.min.mjs';
  const documentTask = library.getDocument({ data: bytes, isEvalSupported: false });
  try {
    pdf = await documentTask.promise;
    await renderPage(Math.max(1, Math.min(startPage, pdf.numPages)));
  } catch {
    if (pdf) await clearPdf();
    else await documentTask.destroy();
    throw new Error('PDF non leggibile o protetto da password.');
  }
}

el('local-file').onchange = updateControls;
el('local-open').onclick = () => run('pdf-status', async () => {
  await openPdf(await el('local-file').files[0].arrayBuffer());
  return 'PDF locale aperto nel browser.';
});
el('previous').onclick = () => run('pdf-status', async () => {
  await renderPage(pageNumber - 1);
  return 'Pagina visualizzata.';
});
el('next').onclick = () => run('pdf-status', async () => {
  await renderPage(pageNumber + 1);
  return 'Pagina visualizzata.';
});
updateControls();
