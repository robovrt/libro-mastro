// Registrazione del service worker (src/sw.js): app disponibile senza rete e avviso di versione nuova.
// Nessun dato passa di qui: solo i file dell'app.

/**
 * Registra il service worker. Quando una versione nuova è pronta chiama onNuovaVersione(aggiorna):
 * aggiorna() la attiva e ricarica la pagina. Non fa nulla se il browser non lo supporta.
 */
export function registraServiceWorker(onNuovaVersione) {
  const sw = navigator.serviceWorker;
  if (!sw) return;
  const giaControllata = !!sw.controller; // al primo avvio non serve ricaricare
  let ricaricata = false;
  sw.addEventListener('controllerchange', () => {
    if (giaControllata && !ricaricata) { ricaricata = true; location.reload(); }
  });
  sw.register('sw.js').then((reg) => {
    const pronta = () => {
      if (reg.waiting && sw.controller) onNuovaVersione(() => reg.waiting?.postMessage('aggiorna'));
    };
    pronta();
    reg.addEventListener('updatefound', () => reg.installing?.addEventListener('statechange', pronta));
    // L'app installata resta aperta a lungo: cerca aggiornamenti quando torna in primo piano.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') reg.update().catch(() => {});
    });
  }).catch(() => {});
}

/** true se l'app è già salvata sul telefono e si apre anche senza rete. */
export const disponibileSenzaRete = () => !!navigator.serviceWorker?.controller;
