# Quality Library

Apri la [Biblioteca su GitHub Pages](https://centrodicontrollo.github.io/QualityLibrary/). La [pagina di collaudo](https://centrodicontrollo.github.io/QualityLibrary/collaudo.html) resta disponibile. L'origine prevista è `https://centrodicontrollo.github.io`.

## Collaudo

1. Apri un PDF di prova dal dispositivo e scorri le pagine. Il rendering avviene nel browser tramite PDF.js.
2. Accedi con l'utente Firebase Email/Password già configurato.
3. Scrivi il dato di prova e rileggilo dal server. Si usa il documento `prototypeChecks/{uid}`, contenente un valore fisso e un timestamp. Una nuova esecuzione aggiorna lo stesso documento.
4. Collega l'account Google dedicato. Premi **Scegli Quality Library**, poi **Scegli Documenti** e seleziona la sottocartella diretta. Seleziona un PDF di prova presente direttamente in Documenti e controlla la navigazione nel lettore.
5. Carica un file di prova non vuoto di massimo 5 MiB. Verifica nome, contenuto e impostazioni di condivisione in Il mio Drive. Il prototipo crea il file in Quality Library → Documenti, senza assegnare permessi di condivisione. Elimina manualmente il file di prova quando hai finito.
6. Esci e verifica che la pagina pulisca gli esiti e disabiliti i comandi Firestore e Drive. L'uscita scarta il token locale e non revoca il consenso Google.

## Configurazione e privacy

- Firebase richiede il provider Email/Password e le regole Firestore già predisposte per l'UID autorizzato. Il browser usa la configurazione web pubblica. Il controllo dei permessi sul database dipende dalle regole pubblicate in Firebase.
- Il client OAuth web deve autorizzare l'origine GitHub Pages. Se il consenso è in modalità Test, l'account Google deve essere abilitato come utente di test. Servono Google Picker API, Drive API e la chiave browser con restrizioni appropriate per Picker.
- Firebase e Google Drive hanno sessioni distinte. Drive usa esclusivamente lo scope `drive.file`. Il download privato usa il token OAuth nell'intestazione HTTP e passa i byte a PDF.js. Il prototipo conserva la sessione Firebase e il token Drive in memoria. I file e i loro riferimenti non vengono scritti in Firestore.
- Pubblicare questa pagina rende visibili il codice e gli identificativi web pubblici. Password, token, UID dell'utente autorizzato e client secret sono assenti dal repository.

Il prototipo conserva le due scelte di cartella in memoria e le azzera al nuovo collegamento. L'API di Google applica `drive.file` ai file selezionati o creati. Il prototipo verifica il percorso prima di aprire un PDF e invia l'ID della cartella Documenti come destinazione dell'upload.

## Verifiche effettuate

- Controllata la sintassi del modulo con Node.js.
- Simulati con servizi sostitutivi l'accesso e l'uscita, l'abilitazione dei comandi, la scrittura e la lettura Firestore, il consenso Drive, l'annullamento Picker, il corpo multipart dell'upload e la gestione HTTP 401.
- Il 6 dicembre 2026 la pagina è stata aperta su GitHub Pages. Verificati nel browser il rendering di un PDF locale di due pagine e il passaggio dalla prima alla seconda.
- Con sessione Firebase reale, verificati accesso, conferma di scrittura del dato di prova e rilettura dal server Firestore.
- Con l'account Google autorizzato nel browser, verificati consenso OAuth con `drive.file`, upload di un PDF sintetico nella radice di Il mio Drive, selezione dello stesso PDF tramite Picker, download autenticato e apertura in PDF.js.
- Con il Drive dell'account gratuito, verificati la selezione di Quality Library e della sottocartella Documenti, l'apertura di un PDF già presente, il caricamento di un PDF sintetico nella sottocartella, la riapertura dello stesso file tramite Picker e il passaggio alla seconda pagina.
- Il collaudo ha usato l'account Firebase autorizzato. Il rifiuto delle richieste di altri utenti e le impostazioni di condivisione del file caricato non sono stati verificati separatamente nella console.

[Riferimento Firebase Authentication](https://firebase.google.com/docs/auth/web/password-auth) · [Guida Google Picker](https://developers.google.com/workspace/drive/picker/guides/web-picker) · [Upload Drive](https://developers.google.com/workspace/drive/api/guides/manage-uploads) · [Esempi PDF.js](https://mozilla.github.io/pdf.js/examples/)

## Biblioteca iniziale

Accedi e configura le due cartelle Drive per la sessione. Aggiungi un PDF esistente o caricane uno in Documenti, poi salva titolo e categoria nel catalogo. Il catalogo è memorizzato in `libraries/{uid}/documents/{driveFileId}`. La Biblioteca include ricerca, preferiti, appunti, modifica dei metadati e ripresa della lettura. Academy ha una scheda in anteprima. I risultati di collaudo sopra riguardano il prototipo tecnico.

## Funzioni della Biblioteca

- Catalogo con vista elenco e copertine, categorie, sottocategorie, descrizioni, tag e ricerca.
- PDF con zoom, ricerca nel testo disponibile, segnalibri, schermo intero quando supportato, appunti e ripresa dall'ultima pagina. I PDF scansionati senza testo richiedono OCR esterno.
- Schede rapide con grassetto, titoli, formule testuali, tabelle semplici e un'immagine. Raccolte e lezioni possono collegare i documenti del catalogo.
- Academy con corsi, moduli, lezioni, link a materiali, duplicazione e riordino di moduli e lezioni, ultima lezione e avanzamento.
- Cestino recuperabile e backup JSON manuale. Il ripristino aggiunge solo elementi mancanti. Il cestino non elimina gli originali Drive e non svuota automaticamente gli elementi.
- Le cartelle Drive vengono ricordate in Firestore e riconvalidate dopo l'autorizzazione. Il token resta in memoria durante la sessione. Le copertine e le immagini delle schede sono ridimensionate e salvate in Firestore.
- È presente un manifest per l'installazione e un service worker limitato ai file pubblici dell'interfaccia. La consultazione dei PDF privati richiede connessione.

### Attività separate

Il lettore nativo di Word, Excel e video, il backup pianificato e il collaudo sui dispositivi reali restano da completare. I materiali non PDF possono essere collegati in Academy come URL. Il ripristino protegge i dati già presenti e non sovrascrive una versione più recente.

## Collaudo autenticato della versione estesa

- Verificata la presenza del PDF e dell'appunto già salvati nel catalogo precedente.
- Creati un corso, un modulo e una lezione di prova. Il riepilogo di Academy ha mostrato una lezione completata su una.
- Creata una scheda con contenuto formattato e una raccolta collegata al PDF sintetico del collaudo.
- Spostata la raccolta nel cestino e poi ripristinata. Esportato il backup JSON e reimportato lo stesso file con i record già presenti. L'app ha confermato zero nuovi inserimenti.
- Verificati la conferma di entrambe le cartelle in Google Picker, la ripresa del PDF sintetico dalla pagina 2, lo zoom al 125%, la ricerca nel testo e la navigazione a una pagina tramite segnalibro.
- Restano da verificare separatamente il ripristino di elementi mancanti, lo schermo intero, la riconnessione alle cartelle salvate e l'installabilità su dispositivi reali.

## Importazione dalla vecchia Academy

La Biblioteca può ripristinare file di corso compatibili con il backup Quality Library, inclusi esempi, esercizi, soluzioni, verifiche, tabelle e risorse. I contenuti importati rimangono nel catalogo privato Firestore. Nel corso importato, **Importa progressi da ProblemSolvingApp** legge solo ultima lezione e completamenti da un backup della vecchia app e conserva i completamenti già registrati nella nuova Academy.

### Esito migrazione Problem Solving industriale

- Importato nell'Academy privata il corso con 9 moduli, 28 lezioni, 76 domande, 7 tabelle di laboratorio e 5 gruppi di risorse. Verificata la presenza delle domande nell'esportazione da Firestore.
- Corretto il rendering del form del quiz. Verificati in locale il collegamento del form, le opzioni e il riscontro di un tentativo con risposta errata.
- Il trasferimento dei progressi storici richiede un backup della vecchia app. Il corso importato conserva lo stato iniziale a zero lezioni completate.

## Stile comune ControlRoom

Quality Library usa il bordeaux `#80334B`, la maschera delle onde del CSS ControlRoom (`f9cfae8`) e il trattamento Liquid Glass per pannelli, barra dei comandi, finestre e pulsanti. Le superfici di lettura restano più opache per il contrasto. Il tema segue la preferenza di sistema, e i browser senza gli effetti usano superfici piene. Layout, funzioni e dati sono invariati. Punto di ripristino precedente allo stile: `c493ee3`.

Verificato nel browser il caricamento del foglio di stile aggiornato, della maschera delle onde e della sfocatura, oltre alla navigazione verso Academy. A 1265 px disponibili e con viewport simulati da 768 e 360 px non è comparso scorrimento orizzontale. Il tema scuro e la resa su tablet e Fold fisici richiedono ancora un controllo visivo dedicato.

La seconda revisione riprende le tre onde, i riflessi a 119° e la sfocatura a 7 px del riferimento visivo ProblemSolvingApp (`de38089`), ricolorati in bordeaux. Le superfici principali lasciano visibile lo sfondo attraverso il vetro e le finestre mantengono maggiore opacità. Punto di ripristino precedente alla revisione: `8191c58`.

## Personalizzazione dell’interfaccia

**Personalizza** permette di cambiare colore, tema, trasparenza, dimensione del testo, arrotondamento, visibilità delle onde, riquadri della Scrivania e nomi del menu. Le modifiche sono visibili in anteprima e si salvano nel browser. **Ripristina impostazioni iniziali** ripropone il bordeaux e i valori originali, da confermare con **Salva impostazioni**. Il collegamento a Control Room apre una scheda separata.

Academy raggruppa i comandi secondari in **Gestisci modulo** e **Gestisci lezione**. I comandi di studio restano a portata di mano. Nei browser compatibili la Scrivania usa la rifrazione SVG ai bordi ripresa da ProblemSolvingApp, con il trattamento più semplice come alternativa.

### Indice di Academy

**Academy** apre una vista dedicata con indice dei moduli, lezione selezionata e appunti salvabili per lezione. **Inizia il corso** e **Riprendi** aprono direttamente il modulo e la lezione di destinazione. Su schermi stretti le colonne sono disposte in verticale.

Il menu apre una vista per volta. Scrivania, Biblioteca, Schede rapide, Raccolte, Academy e Backup e cestino hanno indirizzi separati. I vecchi collegamenti con `#catalog`, `#cards`, `#collections` e `#courses` restano utilizzabili.

### Copertine e categorie

La Biblioteca si apre a copertine e raggruppa i documenti per categoria. Le categorie di partenza sono Auditor, Problem Solving e Corsi. In aggiunta e modifica si può scegliere un nome esistente o crearne uno. Per i PDF appena catalogati la copertina viene ricavata dalla prima pagina quando disponibile. Si può usare il comando **Modifica** per generarla su un precedente PDF o per usare un'immagine propria. I documenti HTML singoli hanno un'anteprima isolata in sola lettura, con contenuto statico e immagini incorporate. I corsi che dipendono da script o file esterni possono usare il collegamento esterno in Academy.

La vista iniziale della Biblioteca mostra le categorie affiancate, con i file e le copertine impilati verticalmente dentro ciascun riquadro. L'ordine iniziale parte da Auditor e HTML. In **Personalizza → Disposizione della Biblioteca** si possono riordinare i riquadri e scegliere il numero di colonne. Per ogni nuovo documento si deve selezionare una categoria esistente, crearne una o scegliere esplicitamente **Senza categoria**. La destinazione fisica dei file è Drive → Quality Library → Documenti.

Il lettore ha i pulsanti Precedente e Successiva nella barra in alto e i pannelli Comandi e Appunti sul lato sinistro. Documento e barra laterale scorrono separatamente. Su telefoni stretti i pannelli sono fissati sotto il documento. La barra superiore della Biblioteca include l'accesso Firebase e il pulsante Esci.

## Español 360° — integrazione Academy (sviluppo, 11 dicembre 2026)

**Stato:** non pubblicato. Backup del codice: `backup-pre-espanol360-20261211`. Ramo di lavoro: `sviluppo-espanol360`.

### Scheda tecnica
Modulo integrato in Academy, accessibile con la sessione Quality Library. Contenuti statici separati dal motore nella cartella `espanol360/`: 72 lezioni, 1160 esercizi, 800 vocaboli, 12 unità grammaticali, 12 capitoli bilingui e 100 verbi con 13 tempi. Percorso A2–B1, senza garanzia di certificazione. Motore `engine.mjs`, interfaccia `ui.mjs`, importazione `import.mjs`, sincronizzazione `sync.mjs`. Progressi locali per UID; sincronizzazione predisposta su `libraries/{uid}/spanishProgress/espanol360`, soggetta alle regole Firestore effettive. I pacchetti importati e la posizione nella sessione sono locali al dispositivo.

### Manuale utente
Aprire Academy > Español 360°. Selezionare Lezione quotidiana, Allenamento rapido, Romanzo, Vocabolario, Grammatica, Coniugazioni o Progressi. Gli esercizi aperti prevedono autovalutazione. Il lettore offre traduzione, segnalibro, carattere, tema e velocità della voce; la voce dipende dal dispositivo. Su schermi stretti aprire Menu corso o Supporto. Per riprendere una sessione selezionare la stessa sequenza di esercizi.

### Manuale amministratore
Gestione contenuti permette di esportare un pacchetto JSON schemaVersion 1 e importarne uno completo dopo anteprima e conferma. Gli ID esistenti devono rimanere stabili. La copia precedente è salvata localmente; il ripristino da interfaccia non è ancora implementato. Conservare una copia esportata separata. Non pubblicare dati personali o riservati nel repository. Non cambiare le regole Firestore senza verifica dell'isolamento per UID.

### Registro e collaudo
- Contenuti originali conservati in `espanol360/originali/`; ampliamenti e correzioni linguistiche parziali nei file attivi.
- Verificati conteggi, riferimenti, duplicati e campi obbligatori; nessuna anomalia rilevata nei controlli eseguiti.
- GitHub Actions run 48832955900: test motore, sintassi e prova Chromium isolata a 1440, 720 e 390 px superati. Non equivale a collaudo integrale dell'app o a verifica su dispositivo fisico.
- Da completare: verifica ultima revisione, integrazione Academy completa, Firebase reale e regole, ripristino importazione, revisione didattica indipendente, prova offline e Fold, autorizzazione alla pubblicazione.

## Español 360° — integrazione Academy (11 dicembre 2026)

Stato: ramo di sviluppo, non pubblicato. Backup del codice: `backup-pre-espanol360-20261211`.
Modulo interno con 72 lezioni, 1160 esercizi, 800 vocaboli con esempi bilingui, 12 unità grammaticali, 12 capitoli e 100 verbi (13 tempi). Livello A2 verso B1; nessuna garanzia di certificazione.

### Architettura e amministrazione
- `espanol360/engine.mjs`: validazione, correzione, ripasso a 1/3/7/14/30 giorni, progressi locali per UID.
- `ui.mjs`: lezione, ripasso, romanzo, vocabolario, grammatica, coniugazioni e gestione contenuti.
- `import.mjs`: pacchetto completo schemaVersion 1, anteprima, esportazione e backup locale prima della sostituzione; gli ID esistenti sono preservati per i cinque archivi principali. Ripristino grafico del backup ancora da implementare.
- `sync.mjs`: sincronizzazione prevista in libraries/{uid}/spanishProgress/espanol360; autorizzazioni Firestore reali non verificate. Nessuna modifica alle regole. In caso di errore rimane il salvataggio locale.
- `workspace.mjs`, `library.css`, `sw.js`: integrazione Academy, pannelli responsive e cache statica.
- I contenuti statici sono pubblici nel repository; non inserire dati personali o aziendali. Gli import locali non sono sincronizzati.

### Manuale utente
Aprire Academy > Español 360°. Selezionare Lezione quotidiana, Allenamento rapido o Romanzo. Scegliere la lezione, consultare grammatica e vocaboli, avviare gli esercizi. Verifica controlla le risposte chiuse; per quelle aperte confrontare il modello e autovalutarsi. Suggerimento e soluzione registrano l'aiuto. Nel romanzo si può scegliere il capitolo, mostrare la traduzione, salvare il segnalibro, regolare carattere, tema e velocità della voce (se disponibile). Su schermi piccoli usare Menu corso e Supporto. La posizione della sessione interrotta è locale. In Progressi consultare completamenti e parole salvate. Sincronizza progressi riprova il collegamento cloud.

### Registro e collaudo
- Superati: controlli strutturali dei JSON, riferimenti, test Node e smoke test Chromium a 1440, 720 e 390 px (run 48832955900).
- Il test browser usa un modulo isolato e Firebase simulato, non l'intera Academy né un account reale.
- Da completare: verifica ultima revisione del codice, integrazione completa, autorizzazioni e sincronizzazione reale, ripristino import, verifica offline, prova Fold fisico, revisione linguistica completa e approvazione pubblicazione.
- Nessun dato di produzione modificato. Non unire a main senza autorizzazione.

## Assistente IA Academy
In Academy aprire Assistente IA — studio e lingue. Modalità: conversazione testuale, traduzione (lingua di destinazione selezionata), esercizi uno alla volta con correzione nelle risposte successive e tutor di studio. Livelli A1–C1, modello GPT-6 Luna. Il codice utente Firebase si copia dalla sezione per l'autorizzazione in ControlRoom (app Quality Library, modello GPT-6 Luna). Nessun accesso automatico a PDF, Drive, appunti o corsi; non inserire dati riservati. La cronologia vive unicamente in memoria ed è azzerata al cambio account, lingua, modalità o livello. Al massimo tre scambi recenti entrano nel prompt, entro un limite di 11000 byte; le traduzioni non inviano la cronologia. Una richiesta per invio, nessuna ripetizione automatica. Il feedback IA può contenere errori e non modifica il progresso o gli esercizi originali. Non include audio o voce. Test client: node academy-ai-test.mjs.
