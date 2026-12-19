// Schermate dell'app. Mese, Nuova spesa, Buste e fisse e Movimenti sono in ui/mese.js, ui/spesa.js, ui/buste.js, ui/movimenti.js;
// Entrata e Patrimonio in ui/entrata.js e ui/patrimonio.js. InArrivo resta per le parti che arrivano più avanti (SPEC §12).
import { html, useState } from '../vendor/preact-htm.js';
import { Dati } from './dati.js';
import { TEMI, leggiScelta, salvaScelta } from './tema.js';
import { disponibileSenzaRete } from './aggiornamento.js';
import { VERSIONE } from '../versione.js';
import { IlLibro } from './impostazioni.js';
import { EsportaExcel, EsportaAnno } from './esporta.js';
import { RiquadroNuovoAnno } from './nuovoanno.js';

/** Schede della barra in basso, nell'ordine in cui compaiono (SPEC §13). */
export const SCHEDE = [
  { id: 'mese', nome: 'Mese', titolo: 'Mese', versione: '0.4', testo: 'Budget speso, disponibile, € al giorno e quadratura del mese.' },
  { id: 'buste', nome: 'Buste', titolo: 'Buste e fisse', versione: '0.6', testo: 'Budget delle buste, uscite fisse da spuntare e avviso di fine mese.' },
  { id: 'movimenti', nome: 'Movimenti', titolo: 'Movimenti', versione: '0.7', testo: 'Elenco delle spese, con ricerca e modifica.' },
  { id: 'patrimonio', nome: 'Patrimonio', titolo: 'Patrimonio', versione: '0.8', testo: 'Investimenti, storico del patrimonio e quadratura conto per conto.' },
];
/** Nuova spesa: si apre dal tasto "+" accanto al titolo del Mese, non dalla barra. */
export const NUOVA_SPESA = { id: 'spesa', titolo: 'Nuova spesa', versione: '0.5', testo: 'Inserimento veloce di una spesa: importo, voce, conto, nota.' };
/** Entrata: si apre dal "+" del Mese (nuova) o da Patrimonio (modifica) (SPEC §2.13). */
export const ENTRATA = { id: 'entrata', titolo: 'Nuova entrata' };
/** Trasferimento tra i propri conti (SPEC §2.16) e attivazione del cointestato (§7). */
export const TRASFERIMENTO = { id: 'trasferimento', titolo: 'Nuovo trasferimento' };
export const COINTESTATO = { id: 'cointestato', titolo: 'Conto cointestato' };
/** Appunti (SPEC §2.19): dal riquadro del Mese. */
export const APPUNTI = { id: 'appunti', titolo: 'Appunti' };
/** Modifica di un movimento o rimborso nuovo: si apre dalla schermata Movimenti (SPEC §2.12). */
export const MOVIMENTO = { id: 'movimento', titolo: 'Modifica movimento' };
export const IMPOSTAZIONI = { id: 'impostazioni', titolo: 'Impostazioni' };
/** Apri il nuovo anno (SPEC §2.21): da Impostazioni o dall'avviso del Mese. */
export const NUOVO_ANNO = { id: 'nuovo-anno', titolo: 'Anno nuovo' };
/** Bollette energia (SPEC §2.24): dal riquadro del Mese. */
export const BOLLETTE = { id: 'bollette', titolo: 'Bollette energia' };
export const BOLLETTA = { id: 'bolletta', titolo: 'Bolletta' };
/** Abbonamenti (SPEC §2.25): dal riquadro del Mese. */
export const ABBONAMENTI = { id: 'abbonamenti', titolo: 'Abbonamenti' };
export const ABBONAMENTO = { id: 'abbonamento', titolo: 'Abbonamento' };
/** Grafici e statistiche (SPEC §2.26): dal riquadro del Mese. */
export const STATISTICHE = { id: 'statistiche', titolo: 'Statistiche' };
/** In vendita (SPEC §2.27): dal riquadro del Mese. */
export const VENDITE = { id: 'vendite', titolo: 'In vendita' };
export const OGGETTO = { id: 'oggetto', titolo: 'Oggetto' };
/** Importa movimenti dalle app di banca e pagamenti (SPEC §2.28): da Patrimonio. */
export const IMPORTA = { id: 'importa', titolo: 'Importa movimenti' };
/** Obiettivi di risparmio (SPEC §2.30): dal riquadro del Mese. */
export const OBIETTIVI = { id: 'obiettivi', titolo: 'Obiettivi' };
export const OBIETTIVO = { id: 'obiettivo', titolo: 'Obiettivo' };
/** Cedolini (SPEC §2.33): da Patrimonio. */
export const CEDOLINI = { id: 'cedolini', titolo: 'Cedolini' };

export function InArrivo({ scheda }) {
  return html`
    <section class="card in-arrivo">
      <p class="lbl">In arrivo · versione ${scheda.versione}</p>
      <p>${scheda.testo}</p>
    </section>`;
}

export function Impostazioni() {
  const [scelta, setScelta] = useState(leggiScelta());
  const offline = disponibileSenzaRete();
  return html`
    <section class="card">
      <p class="lbl">Aspetto</p>
      <div class="scelte" role="radiogroup" aria-label="Tema">
        ${TEMI.map((t) => html`
          <button type="button" role="radio" aria-checked=${scelta === t.id} class=${scelta === t.id ? 'attiva' : ''}
            onClick=${() => setScelta(salvaScelta(t.id))}>${t.nome}</button>`)}
      </div>
    </section>
    <section class="card">
      <p class="lbl">Informazioni</p>
      <div class="riga"><span>Versione</span><span class="tnum">${VERSIONE}</span></div>
      <div class="riga"><span>Senza rete</span><span class=${offline ? 'pos' : 'sec'}>${offline ? 'Sì, app salvata sul telefono' : 'Non ancora'}</span></div>
      <p class="sec">I dati restano solo su questo telefono: nessun server, nessun tracciamento.</p>
    </section>`;
}

/** Impostazioni: prima i dati (import, backup), poi il libro (§2.17), aspetto e informazioni. */
export function PaginaImpostazioni() {
  return html`<${Dati} /><${EsportaExcel} /><${EsportaAnno} /><${RiquadroNuovoAnno} /><${IlLibro} /><${Impostazioni} />`;
}
