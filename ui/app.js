// Avvio dell'app: tema, schermate con la barra in basso, copia sul telefono per l'uso senza rete.
import { html, render, useState, useEffect } from '../vendor/preact-htm.js';
import { applicaTema, seguiTelefono } from './tema.js';
import { registraServiceWorker } from './aggiornamento.js';
import { Icona } from './icone.js';
import { SCHEDE, NUOVA_SPESA, MOVIMENTO, ENTRATA, TRASFERIMENTO, COINTESTATO, APPUNTI, IMPOSTAZIONI, NUOVO_ANNO, BOLLETTE, BOLLETTA, ABBONAMENTI, ABBONAMENTO, STATISTICHE, VENDITE, OGGETTO, IMPORTA, OBIETTIVI, OBIETTIVO, CEDOLINI, InArrivo, PaginaImpostazioni } from './schermate.js';
import { Mese } from './mese.js';
import { Spesa, eliminaSpesa } from './spesa.js';
import { Buste } from './buste.js';
import { Movimenti, ModificaMovimento } from './movimenti.js';
import { Entrata } from './entrata.js';
import { Patrimonio } from './patrimonio.js';
import { Trasferimento } from './trasferimento.js';
import { AttivaCointestato } from './cointestato.js';
import { ImpostazioniLibro, SEZIONI } from './impostazioni.js';
import { Appunti } from './appunti.js';
import { NuovoAnno } from './nuovoanno.js';
import { Bollette, Bolletta } from './bollette.js';
import { Abbonamenti, Abbonamento } from './abbonamenti.js';
import { Statistiche } from './statistiche.js';
import { Vendite, Oggetto } from './vendite.js';
import { Importa } from './estratti.js';
import { Obiettivi, Obiettivo } from './obiettivi.js';
import { Cedolini } from './cedolini.js';
import { conIndietro, genitore, nuovaCronologia } from './indietro.js';
import { testoErrore, GENERICO } from '../engine/errori.js';

const DURATA_ANNULLA = 10_000; // ms, SPEC §2.9
const cronologia = nuovaCronologia(location.hash || '#mese');

const SCHERMATE = [...SCHEDE, NUOVA_SPESA, MOVIMENTO, ENTRATA, TRASFERIMENTO, COINTESTATO, APPUNTI, IMPOSTAZIONI, NUOVO_ANNO, BOLLETTE, BOLLETTA, ABBONAMENTI, ABBONAMENTO, STATISTICHE, VENDITE, OGGETTO, IMPORTA, OBIETTIVI, OBIETTIVO, CEDOLINI];
/**
 * La schermata si legge dall'indirizzo (#mese, #buste, …): così il tasto Indietro del telefono funziona.
 * #buste/AAAA-MM e #movimenti/AAAA-MM aprono un mese preciso (SPEC §2.10, §2.12);
 * #movimento/<id> apre la modifica di un movimento, #movimento/rimborso un rimborso nuovo;
 * #entrata una nuova entrata, #entrata/<id> la sua modifica; #patrimonio/<conto> il dettaglio di un conto (SPEC §2.13, §2.14).
 */
const daIndirizzo = () => {
  const [nome, ...resto] = location.hash.slice(1).split('/');
  let arg = '';
  try { arg = decodeURIComponent(resto.join('/')); } catch { /* indirizzo rovinato: nessun argomento */ }
  return { id: SCHERMATE.find((s) => s.id === nome)?.id ?? 'mese', mese: /^\d{4}-\d{2}$/.test(arg) ? arg : null, arg };
};

/** Barra in basso: Mese · Buste · "+" · Movimenti · Patrimonio (SPEC §13). Il "+" apre la Nuova spesa. */
function Barra({ attiva }) {
  const scheda = (s) => html`
    <a href=${`#${s.id}`} class=${`scheda${s.id === attiva ? ' attiva' : ''}`}
      aria-current=${s.id === attiva ? 'page' : undefined}>
      <span class="tondo">${Icona[s.id]()}</span>
      <span class="nome">${s.nome}</span>
    </a>`;
  return html`
    <nav class="barra" aria-label="Schermate">
      ${SCHEDE.slice(0, 2).map(scheda)}
      <a href="#spesa" class=${`scheda-piu${attiva === 'nuovo' ? ' attiva' : ''}`} aria-label="Nuova spesa, entrata o trasferimento">${Icona.piu()}</a>
      ${SCHEDE.slice(2).map(scheda)}
    </nav>`;
}

function NuovaVersione({ aggiorna }) {
  if (!aggiorna) return null;
  return html`
    <div class="nuova-versione" role="status">
      <span>È disponibile una versione nuova.</span>
      <button type="button" onClick=${aggiorna}>Aggiorna</button>
    </div>`;
}

/** Dopo "Registra": avviso con "Annulla" per qualche secondo (SPEC §2.9). */
function Registrata({ avviso, onAnnulla, onChiudi }) {
  useEffect(() => {
    if (!avviso) return undefined;
    const t = setTimeout(onChiudi, DURATA_ANNULLA);
    return () => clearTimeout(t);
  }, [avviso]);
  if (!avviso) return null;
  return html`
    <div class="nuova-versione" role="status">
      <span>${avviso.testo}</span>
      <button type="button" onClick=${onAnnulla}>Annulla</button>
    </div>`;
}

function App({ suNuovaVersione }) {
  const [indirizzo, setIndirizzo] = useState(daIndirizzo());
  const { id, mese, arg } = indirizzo;
  const [aggiorna, setAggiorna] = useState(null);
  const [avviso, setAvviso] = useState(null);   // ultima spesa registrata, per "Annulla"
  const [giro, setGiro] = useState(0);          // cambia per far rileggere i dati al Mese
  const annulla = async () => {
    const a = avviso;
    setAvviso(null);
    try {
      await eliminaSpesa(a.id);
      setGiro((g) => g + 1);
    } catch (e) { alert(`Annulla non riuscito. ${testoErrore(e) ?? GENERICO}`); }
  };
  useEffect(() => {
    const cambia = () => { cronologia.cambia(location.hash || '#mese'); setIndirizzo(daIndirizzo()); window.scrollTo(0, 0); };
    addEventListener('hashchange', cambia);
    suNuovaVersione?.((fn) => setAggiorna(() => fn));
    return () => removeEventListener('hashchange', cambia);
  }, []);
  const schermata = SCHERMATE.find((s) => s.id === id);
  const titolo = id === 'obiettivo' && (!arg || arg === 'nuovo') ? 'Nuovo obiettivo' : id === 'oggetto' && (!arg || arg === 'nuovo') ? 'Nuovo oggetto' : id === 'movimento' && arg === 'rimborso' ? 'Nuovo rimborso' : id === 'entrata' && arg ? 'Modifica entrata'
    : id === 'trasferimento' && arg ? 'Modifica trasferimento'
    : id === 'impostazioni' && arg ? SEZIONI.find((s) => s.id === arg.split('/')[0])?.nome ?? schermata.titolo : schermata.titolo;
  const attiva = id === 'movimento' ? 'movimenti' : id === 'spesa' ? 'nuovo' : ['entrata', 'trasferimento'].includes(id) ? (arg ? 'patrimonio' : 'nuovo')
    : id === 'cointestato' || id === 'importa' || id === 'cedolini' ? 'patrimonio' : ['appunti', 'bollette', 'bolletta', 'abbonamenti', 'abbonamento', 'statistiche', 'vendite', 'oggetto', 'obiettivi', 'obiettivo'].includes(id) ? 'mese' : id === 'nuovo-anno' ? 'impostazioni' : id;
  return html`
    <div class="app">
      ${id === 'mese' ? html`<${Mese} key=${giro} />` : html`
        <header class="testata">
          <h1>${titolo}</h1>
          <div class="azioni">
            ${conIndietro(id, arg) && html`<button type="button" class="tasto-icona" aria-label="Indietro"
              onClick=${() => { if (cronologia.puoTornare()) history.back(); else location.hash = genitore(id, arg); }}>${Icona.indietro()}</button>`}
            ${id !== 'impostazioni' && html`<a class="tasto-icona" href="#impostazioni" aria-label="Impostazioni">${Icona.impostazioni()}</a>`}
          </div>
        </header>
        ${id === 'spesa' ? html`<${Spesa} onRegistrata=${setAvviso} />`
          : id === 'buste' ? html`<${Buste} key=${mese ?? 'oggi'} chiaveIniziale=${mese} />`
          : id === 'movimenti' ? html`<${Movimenti} key=${mese ?? 'oggi'} meseIniziale=${mese} />`
          : id === 'movimento' ? html`<${ModificaMovimento} key=${arg} arg=${arg} />`
          : id === 'entrata' ? html`<${Entrata} key=${arg || 'nuova'} arg=${arg} />`
          : id === 'trasferimento' ? html`<${Trasferimento} key=${arg || 'nuovo'} arg=${arg} />`
          : id === 'cointestato' ? html`<${AttivaCointestato} />`
          : id === 'appunti' ? html`<${Appunti} />`
          : id === 'nuovo-anno' ? html`<${NuovoAnno} />`
          : id === 'bollette' ? html`<${Bollette} />`
          : id === 'abbonamenti' ? html`<${Abbonamenti} />`
          : id === 'statistiche' ? html`<${Statistiche} />`
          : id === 'vendite' ? html`<${Vendite} />`
          : id === 'obiettivi' ? html`<${Obiettivi} />`
          : id === 'cedolini' ? html`<${Cedolini} />`
          : id === 'obiettivo' ? html`<${Obiettivo} key=${arg || 'nuovo'} arg=${arg || 'nuovo'} />`
          : id === 'importa' ? html`<${Importa} key=${arg || 'tutti'} arg=${arg} />`
          : id === 'oggetto' ? html`<${Oggetto} key=${arg || 'nuovo'} arg=${arg || 'nuovo'} />`
          : id === 'abbonamento' ? html`<${Abbonamento} key=${arg || 'nuovo'} arg=${arg || 'nuovo'} />`
          : id === 'bolletta' ? html`<${Bolletta} key=${arg || 'nuova'} arg=${arg || 'nuova'} />`
          : id === 'impostazioni' && arg ? html`<${ImpostazioniLibro} key=${arg} arg=${arg} />`
          : id === 'patrimonio' ? html`<${Patrimonio} key=${arg || 'conti'} arg=${arg} />` : html`
        <main class="schermata">
          ${id === 'impostazioni' ? html`<${PaginaImpostazioni} />` : html`<${InArrivo} scheda=${schermata} />`}
        </main>`}`}
      ${avviso ? html`<${Registrata} avviso=${avviso} onAnnulla=${annulla} onChiudi=${() => setAvviso(null)} />`
        : html`<${NuovaVersione} aggiorna=${aggiorna} />`}
      <${Barra} attiva=${attiva} />
    </div>`;
}

function avvia() {
  applicaTema();
  seguiTelefono();
  const radice = document.getElementById('app');
  radice.innerHTML = '';
  render(html`<${App} suNuovaVersione=${registraServiceWorker} />`, radice);
}

if (document.getElementById('app')?.dataset.avvio === 'auto') avvia();
