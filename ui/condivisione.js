// Salvataggio del backup JSON (SPEC §6.1), usato da Impostazioni → Dati e dalla proposta del backup (§2.9).
// Chrome apre il pannello Condividi solo se la richiesta parte subito dal tocco: per questo il backup si prepara
// in anticipo (all'apertura della schermata) e "Condividi" chiama navigator.share senza attese prima.
import { useState, useEffect } from '../vendor/preact-htm.js';
import { creaBackup } from '../dati/salvataggio.js';
import { VERSIONE } from '../versione.js';
import { segnaBackup } from '../dati/archivio.js';
import { oggiLocale } from '../dati/importazione.js';

/**
 * Prepara il backup dei dati (impronta, modello in base64): da fare prima del tocco.
 * Per Condividi il file è un .txt (testo semplice): Chrome su Android rifiuta di condividere i .json
 * ("Permission denied"); il ripristino accetta entrambi.
 * @returns {Promise<{ nome: string, testo: string, file: File }>}
 */
export async function preparaBackup(dati) {
  const { nome, testo, impronta } = await creaBackup(dati, { versioneApp: VERSIONE });
  return { nome, testo, impronta, file: new File([testo], nome.replace(/\.json$/, '.txt'), { type: 'text/plain' }) };
}

/**
 * Backup pronto per i dati di adesso, rifatto quando i dati cambiano.
 * @returns {{ nome, testo, file } | null} null mentre si prepara (o se non ci sono dati)
 */
export function useBackupPronto(dati) {
  const [pronto, setPronto] = useState(null);
  useEffect(() => {
    let vivo = true;
    setPronto(null);
    if (dati?.libro) preparaBackup(dati).then((p) => { if (vivo) setPronto(p); }, () => { if (vivo) setPronto(null); });
    return () => { vivo = false; };
  }, [dati]);
  return pronto;
}

/**
 * Esiti per l'utente: { testo, tipo: 'ok' | 'attenzione', salvato } oppure null (nessun messaggio).
 * `salvato` = il backup è stato condiviso o scaricato.
 */
const ok = (testo) => ({ testo, tipo: 'ok', salvato: true });

/** Ricorda il backup salvato fuori dal telefono (§2.22). Se non riesce, il backup è comunque salvato: nessun messaggio. */
const ricorda = (pronto, modo) => segnaBackup({ data: oggiLocale(), modo, impronta: pronto.impronta }).catch(() => {});

/**
 * Condividi dice solo che è stata scelta un'app (es. OneDrive), non che il caricamento è finito: il backup condiviso
 * si ricorda solo quando l'utente conferma che è arrivato (§2.22).
 */
export const confermaBackup = (pronto) => ricorda(pronto, 'condiviso');
const attenzione = (testo, salvato = false) => ({ testo, tipo: 'attenzione', salvato });

/**
 * Scarica → cartella Download del telefono (il .json). Va chiamata nel tocco, senza attese prima.
 * @returns {{ testo, tipo, salvato }}
 */
export function scaricaBackup(pronto) {
  if (!pronto) return attenzione('Il backup è ancora in preparazione: riprova tra un attimo.');
  const url = URL.createObjectURL(new Blob([pronto.testo], { type: 'application/json' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: pronto.nome });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  ricorda(pronto, 'scaricato');
  return ok(`Backup "${pronto.nome}" salvato nella cartella Download.`);
}

/**
 * Dopo una condivisione impossibile o rifiutata: si passa a Scarica. Il download non parte da solo (Chrome può bloccare
 * un download che non nasce da un tocco): il messaggio indica il tasto "Scarica", che è sempre accanto.
 */
const passaAScarica = (perche) => attenzione(`${perche} Tocca "Scarica" per salvare il backup nella cartella Download: da lì puoi caricarlo in OneDrive.`);

/**
 * Condividi → OneDrive. Va chiamata direttamente nel tocco: navigator.share parte subito, senza attese prima.
 * Se condividere non è possibile o viene rifiutato, il messaggio indica "Scarica"; se l'utente annulla, nessun messaggio.
 * @returns {Promise<{ testo, tipo } | null>}
 */
export function condividiBackup(pronto) {
  if (!pronto) return Promise.resolve(attenzione('Il backup è ancora in preparazione: riprova tra un attimo.'));
  let puo = false;
  try { puo = typeof navigator.share === 'function' && !!navigator.canShare?.({ files: [pronto.file] }); } catch { puo = false; }
  if (!puo) return Promise.resolve(passaAScarica('Questo telefono non permette di condividere il file.'));
  let richiesta;
  try { richiesta = navigator.share({ files: [pronto.file], title: 'Backup Libro Mastro' }); } catch (e) { richiesta = Promise.reject(e); }
  return Promise.resolve(richiesta).then(
    () => ({ ...ok(`Backup "${pronto.file.name}" inviato. Controlla in OneDrive che il caricamento sia finito.`), daConfermare: true }),
    (e) => (e?.name === 'AbortError' ? null : passaAScarica('La condivisione non è riuscita.')),
  );
}
