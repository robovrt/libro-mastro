// Salvataggio del backup JSON (SPEC §6.1), usato da Impostazioni → Dati e dalla Nuova spesa (§2.9).
import { creaBackup } from '../dati/salvataggio.js';
import { VERSIONE } from '../versione.js';

/**
 * Condividi → OneDrive. Chrome condivide solo alcuni tipi di file: se rifiuta il .json, stesso contenuto come .txt.
 * @returns {Promise<string>} messaggio per l'utente
 */
export async function condividiBackup(dati) {
  const { nome, testo } = await creaBackup(dati, { versioneApp: VERSIONE });
  const candidati = [new File([testo], nome, { type: 'application/json' }),
    new File([testo], nome.replace(/\.json$/, '.txt'), { type: 'text/plain' })];
  const file = candidati.find((f) => navigator.canShare?.({ files: [f] }));
  if (!file) throw new Error('Questo telefono non permette di condividere il file: usa "Scarica" (cartella Download).');
  await navigator.share({ files: [file], title: 'Backup Libro Mastro' });
  return `Backup "${file.name}" condiviso. Controlla in OneDrive che il caricamento sia finito.`;
}

/** Scarica → cartella Download del telefono. @returns {Promise<string>} messaggio per l'utente */
export async function scaricaBackup(dati) {
  const { nome, testo } = await creaBackup(dati, { versioneApp: VERSIONE });
  const url = URL.createObjectURL(new Blob([testo], { type: 'application/json' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: nome });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return `Backup "${nome}" salvato nella cartella Download.`;
}
