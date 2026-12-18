// Promemoria del backup fuori dal telefono, nel Mese (SPEC §2.22).
import { html, useState, useEffect } from '../vendor/preact-htm.js';
import { leggiDati, leggiUltimoBackup } from '../dati/archivio.js';
import { oggiLocale } from '../dati/importazione.js';
import { improntaLibro } from '../dati/impronta.js';
import { haModificheManuali } from '../engine/buste.js';
import { promemoriaBackup, testoPromemoria } from '../dati/copie.js';
import { condividiBackup, scaricaBackup, useBackupPronto, confermaBackup } from './condivisione.js';
import { GENERICO } from '../engine/errori.js';

/** Riquadro con Condividi e Scarica quando ci sono dati del telefono non salvati da 7 giorni o più (o mai). */
export function PromemoriaBackup() {
  const [stato, setStato] = useState(null);   // { dati, promemoria }
  const [esito, setEsito] = useState(null);
  useEffect(() => {
    let vivo = true;
    (async () => {
      const dati = await leggiDati();
      if (!dati.libro) return;
      const promemoria = promemoriaBackup({
        ultimo: await leggiUltimoBackup(), impronta: await improntaLibro(dati.libro), oggi: oggiLocale(), haModifiche: haModificheManuali(dati.libro),
      });
      if (vivo && promemoria) setStato({ dati, promemoria });
    })().catch(() => {});   // il promemoria non deve mai fermare il Mese
    return () => { vivo = false; };
  }, []);
  const pronto = useBackupPronto(stato?.dati ?? null);
  if (!stato) return null;
  if (esito?.confermato || (esito?.salvato && !esito.daConfermare)) return html`<p class="avviso-ok" role="status">${esito.testo}</p>`;
  if (esito?.daConfermare) {
    return html`<section class="card promemoria-backup">
      <p class="lbl">Backup</p>
      <p>Il backup è arrivato in OneDrive? Controlla che il caricamento sia finito, poi conferma.</p>
      <div class="tasti">
        <button type="button" class="tasto" onClick=${() => { confermaBackup(pronto); setEsito({ confermato: true, testo: 'Backup salvato fuori dal telefono.' }); }}>Sì, è salvato</button>
        <button type="button" class="tasto secondario" onClick=${() => setEsito(null)}>No, riprova</button>
      </div>
    </section>`;
  }
  const condividi = () => { setEsito(null); condividiBackup(pronto).then(setEsito, () => setEsito({ testo: GENERICO, tipo: 'errore' })); };
  return html`<section class="card promemoria-backup">
    <p class="lbl">Backup</p>
    <p>${testoPromemoria(stato.promemoria)}</p>
    ${esito && html`<p class=${esito.tipo === 'attenzione' ? 'avviso-attenzione' : 'avviso-errore'} role="status">${esito.testo}</p>`}
    <div class="tasti">
      <button type="button" class="tasto" disabled=${!pronto} onClick=${condividi}>Condividi</button>
      <button type="button" class="tasto secondario" disabled=${!pronto} onClick=${() => setEsito(scaricaBackup(pronto))}>Scarica</button>
    </div>
  </section>`;
}
