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
let picker;
let pickerReady = false;
let tokenClient;
let pdf;
let pageNumber = 1;

function updateControls() {
  const loggedIn = Boolean(auth.currentUser);
  const connected = driveAccess && Date.now() < driveAccess.expiresAt;
  el('guest').hidden = loggedIn;
  el('account').hidden = !loggedIn;
  el('login').disabled = busy || loggedIn;
  for (const id of ['logout', 'write', 'read']) el(id).disabled = busy || !loggedIn;
  el('connect').disabled = busy || !loggedIn || !tokenClient;
  el('pick').disabled = busy || !loggedIn || !connected || !pickerReady;
  el('upload').disabled = busy || !loggedIn || !connected || !el('upload-file').files.length;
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
    show('drive-status', 'Autorizzazione scaduta o revocata. Ricollega Drive.');
    throw new Error('Ricollega Drive e riprova.');
  }
  if (!response.ok) throw new Error('Drive ha risposto con HTTP ' + response.status + '.');
  return response;
}

el('pick').onclick = () => run('picker-status', () => new Promise((resolve, reject) => {
  if (!driveAccess || Date.now() >= driveAccess.expiresAt) {
    reject(new Error('Ricollega Drive e riprova.'));
    return;
  }
  const api = google.picker;
  const view = new api.DocsView(api.ViewId.DOCS)
    .setMimeTypes('application/pdf')
    .setMode(api.DocsViewMode.LIST);
  picker = new api.PickerBuilder()
    .addView(view)
    .setAppId(firebaseConfig.messagingSenderId)
    .setDeveloperKey(pickerKey)
    .setOAuthToken(driveAccess.token)
    .setOrigin(location.origin)
    .setCallback(async (result) => {
      if (result.action === api.Action.CANCEL) {
        picker = undefined;
        resolve('Selezione annullata.');
      }
      if (result.action !== api.Action.PICKED) return;
      picker = undefined;
      try {
        const item = result[api.Response.DOCUMENTS][0];
        const id = item[api.Document.ID];
        const key = item.resourceKey;
        const headers = key ? { 'X-Goog-Drive-Resource-Keys': id + '/' + key } : {};
        const response = await driveRequest(
          'https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(id) + '?alt=media',
          { headers }
        );
        await openPdf(await response.arrayBuffer());
        show('pdf-status', 'PDF da Drive aperto.');
        resolve('PDF privato selezionato e scaricato con OAuth.');
      } catch (error) {
        reject(error);
      }
    }).build();
  picker.setVisible(true);
}));

el('upload-file').onchange = updateControls;
el('upload').onclick = () => run('upload-status', async () => {
  const file = el('upload-file').files[0];
  if (!file || !file.size || file.size > 5 * 1024 * 1024) {
    throw new Error('Scegli un file non vuoto di massimo 5 MiB.');
  }
  const boundary = 'quality_library_' + crypto.randomUUID();
  const mime = file.type || 'application/octet-stream';
  const body = new Blob([
    '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n',
    JSON.stringify({ name: file.name, mimeType: mime }),
    '\r\n--' + boundary + '\r\nContent-Type: ' + mime + '\r\n\r\n',
    file,
    '\r\n--' + boundary + '--\r\n'
  ]);
  const response = await driveRequest(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name',
    {
      method: 'POST',
      headers: { 'Content-Type': 'multipart/related; boundary=' + boundary },
      body
    }
  );
  const created = await response.json();
  el('upload-file').value = '';
  return 'File creato in Il mio Drive: ' + created.name;
});

async function clearPdf() {
  const previous = pdf;
  pdf = undefined;
  const canvas = el('pdf-canvas');
  canvas.hidden = true;
  canvas.width = canvas.height = 0;
  show('pdf-page', '');
  if (previous) await previous.destroy();
}

async function renderPage(number) {
  const page = await pdf.getPage(number);
  const original = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: Math.min(1.5, 1800 / Math.max(original.width, original.height)) });
  const canvas = el('pdf-canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
  pageNumber = number;
  canvas.hidden = false;
  show('pdf-page', 'Pagina ' + pageNumber + ' di ' + pdf.numPages);
}

async function openPdf(bytes) {
  await clearPdf();
  const library = await import(pdfBase + '/pdf.min.mjs');
  library.GlobalWorkerOptions.workerSrc = pdfBase + '/pdf.worker.min.mjs';
  const documentTask = library.getDocument({ data: bytes, isEvalSupported: false });
  try {
    pdf = await documentTask.promise;
    await renderPage(1);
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
