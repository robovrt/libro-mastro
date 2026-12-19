// Service worker: tiene una copia dell'app sul telefono, così si apre anche senza rete.
// Solo i file dell'app: i dati restano in IndexedDB e non passano mai di qui.
// - Pubblicata (HTTPS): prima la copia sul telefono, poi la rete. Una versione nuova (VERSIONE diversa)
//   si scarica da sola e diventa attiva quando si tocca "Aggiorna".
// - In locale (npm run dev): prima la rete, la copia solo se il server è spento (per provare l'offline).
// VERSIONE deve coincidere con src/versione.js e FILE con i file di src/ (verificato dai test).
const VERSIONE = '0.27.0';
const CACHE = `libro-mastro-${VERSIONE}`;
const FILE = [
  './',
  'index.html',
  'manifest.webmanifest',
  'versione.js',
  'dati/archivio.js',
  'dati/copie.js',
  'dati/importazione.js',
  'dati/pdf.js',
  'dati/impronta.js',
  'dati/salvataggio.js',
  'engine/abbonamenti.js',
  'engine/appunti.js',
  'engine/archivio.js',
  'engine/bollette.js',
  'engine/buste.js',
  'engine/calendario.js',
  'engine/cedolino.js',
  'engine/cashflow.js',
  'engine/cointestato.js',
  'engine/conti.js',
  'engine/entrate.js',
  'engine/errori.js',
  'engine/impostazioni.js',
  'engine/espressioni.js',
  'engine/estratti.js',
  'engine/mese.js',
  'engine/movimenti.js',
  'engine/obiettivi.js',
  'engine/nuovoanno.js',
  'engine/patrimonio.js',
  'engine/pdfbolletta.js',
  'engine/previsione.js',
  'engine/soldi.js',
  'engine/spesa.js',
  'engine/statistiche.js',
  'engine/vendite.js',
  'excel/archivio.js',
  'excel/bollette.js',
  'excel/celle.js',
  'excel/confronto.js',
  'excel/esporta.js',
  'excel/estratti.js',
  'excel/importa.js',
  'excel/layout.js',
  'excel/xml.js',
  'font/inter-latin.woff2',
  'font/LICENSE-inter.txt',
  'font/LICENSE-space-grotesk.txt',
  'font/space-grotesk-latin.woff2',
  'icone/icona-192.png',
  'icone/icona-512.png',
  'icone/icona-apple-180.png',
  'icone/icona-maskable-512.png',
  'ui/abbonamenti.js',
  'ui/aggiornamento.js',
  'ui/app.js',
  'ui/appunti.js',
  'ui/bollette.js',
  'ui/buste.js',
  'ui/cedolini.js',
  'ui/cointestato.js',
  'ui/condivisione.js',
  'ui/dati.js',
  'ui/entrata.js',
  'ui/estratti.js',
  'ui/esporta.js',
  'ui/icone.js',
  'ui/impostazioni.js',
  'ui/indietro.js',
  'ui/mese.js',
  'ui/movimenti.js',
  'ui/nuovo.js',
  'ui/nuovoanno.js',
  'ui/obiettivi.js',
  'ui/patrimonio.js',
  'ui/previsione.js',
  'ui/promemoria.js',
  'ui/schermate.js',
  'ui/spesa.js',
  'ui/statistiche.js',
  'ui/vendite.js',
  'ui/stile.css',
  'ui/tema.js',
  'ui/trasferimento.js',
  'vendor/LICENSE-htm.txt',
  'vendor/preact-htm.js',
  'vendor/sheetjs/LICENSE',
  'vendor/sheetjs/xlsx.mjs',
];
const IN_LOCALE = ['localhost', '127.0.0.1'].includes(self.location.hostname);

self.addEventListener('install', (e) => {
  // cache: 'reload' evita di copiare file vecchi dalla cache del browser.
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILE.map((f) => new Request(f, { cache: 'reload' })))));
  if (IN_LOCALE) self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const nome of await caches.keys()) if (nome.startsWith('libro-mastro-') && nome !== CACHE) await caches.delete(nome);
    await self.clients.claim();
  })());
});

// Dall'app, tasto "Aggiorna": la versione nuova prende il posto di quella in uso.
self.addEventListener('message', (e) => { if (e.data === 'aggiorna') self.skipWaiting(); });

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(IN_LOCALE ? primaRete(req) : primaCopia(req));
});

async function dallaCopia(req) {
  const cache = await caches.open(CACHE);
  if (req.mode === 'navigate') return (await cache.match(req, { ignoreSearch: true })) ?? cache.match('index.html');
  return cache.match(req, { ignoreSearch: true });
}

async function primaCopia(req) {
  return (await dallaCopia(req)) ?? fetch(req);
}

async function primaRete(req) {
  try {
    return await fetch(req);
  } catch {
    return (await dallaCopia(req)) ?? Response.error();
  }
}
