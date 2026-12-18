// Backup e ripristino in un file JSON (SPEC §6.1). Il backup contiene dati personali e il modello Excel:
// resta sul telefono o nelle cartelle scelte dall'utente, mai in un repository.
import { sha256, improntaLibro } from './impronta.js';
import { Errore } from '../engine/errori.js';

export const FORMATO = 'libro-mastro-backup';
export const VERSIONE_FORMATO = 1;

/** "libro-mastro-backup-AAAA-MM-GG.json" (o .txt, per la condivisione quando Chrome rifiuta il .json). */
export const nomeBackup = (data, estensione = 'json') => `${FORMATO}-${data}.${estensione}`;

const PEZZO = 0x8000;

function inBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += PEZZO) s += String.fromCharCode(...bytes.subarray(i, i + PEZZO));
  return btoa(s);
}

function daBase64(testo) {
  const s = atob(testo);
  const bytes = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
  return bytes;
}

/**
 * @param {{ libro: object, modello: { nome, data, sha256, bytes: Uint8Array } | null }} dati
 * @param {{ versioneApp: string, ora?: Date }} opzioni
 * @returns {Promise<{ nome: string, testo: string, impronta: string }>}
 */
export async function creaBackup({ libro, modello }, { versioneApp, ora = new Date() }) {
  const creato = ora.toISOString();
  const contenuto = {
    formato: FORMATO,
    versioneFormato: VERSIONE_FORMATO,
    versioneApp,
    creato,
    impronta: await improntaLibro(libro),
    libro,
    modello: modello && { nome: modello.nome, data: modello.data, sha256: await sha256(modello.bytes), base64: inBase64(modello.bytes) },
  };
  const giorno = `${ora.getFullYear()}-${String(ora.getMonth() + 1).padStart(2, '0')}-${String(ora.getDate()).padStart(2, '0')}`;
  return { nome: nomeBackup(giorno), testo: JSON.stringify(contenuto), impronta: contenuto.impronta };
}

/**
 * Legge e controlla un backup. Se qualcosa non torna lancia un errore con un messaggio chiaro
 * e non restituisce niente: i dati attuali restano come sono.
 * @returns {Promise<{ libro, modello, impronta, creato, versioneApp }>}
 */
export async function leggiBackup(testo) {
  let j;
  try { j = JSON.parse(testo); } catch { j = null; }
  if (!j || j.formato !== FORMATO || !j.libro) throw new Errore('Il file scelto non è un backup del Libro Mastro.');
  if (!(j.versioneFormato <= VERSIONE_FORMATO)) {
    throw new Errore(`Il backup è stato creato da una versione più nuova dell'app (${j.versioneApp ?? '?'}): aggiorna l'app e riprova.`);
  }
  const impronta = await improntaLibro(j.libro);
  if (impronta !== j.impronta) throw new Errore('Il backup è rovinato: l\'impronta dei dati non corrisponde. Nessun dato è stato cambiato.');
  let modello = null;
  if (j.modello) {
    let bytes;
    try { bytes = daBase64(j.modello.base64); } catch { bytes = null; }
    if (!bytes || (await sha256(bytes)) !== j.modello.sha256) {
      throw new Errore('Il backup è rovinato: il modello Excel non corrisponde alla sua impronta. Nessun dato è stato cambiato.');
    }
    modello = { nome: j.modello.nome, data: j.modello.data, sha256: j.modello.sha256, bytes };
  }
  return { libro: j.libro, modello, impronta, creato: j.creato, versioneApp: j.versioneApp };
}
