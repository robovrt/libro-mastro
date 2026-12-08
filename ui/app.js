// Avvio dell'app: tema, schermate con la barra in basso, copia sul telefono per l'uso senza rete.
import { html, render, useState, useEffect } from '../vendor/preact-htm.js';
import { applicaTema, seguiTelefono } from './tema.js';
import { registraServiceWorker } from './aggiornamento.js';
import { Icona } from './icone.js';
import { SCHEDE, NUOVA_SPESA, IMPOSTAZIONI, InArrivo, PaginaImpostazioni } from './schermate.js';
import { Mese } from './mese.js';
import { Spesa, eliminaSpesa } from './spesa.js';

const DURATA_ANNULLA = 10_000; // ms, SPEC §2.9

const SCHERMATE = [...SCHEDE, NUOVA_SPESA, IMPOSTAZIONI];
/** La schermata si legge dall'indirizzo (#mese, #buste, …): così il tasto Indietro del telefono funziona. */
const daIndirizzo = () => SCHERMATE.find((s) => `#${s.id}` === location.hash)?.id ?? 'mese';

function Barra({ attiva }) {
  return html`
    <nav class="barra" aria-label="Schermate">
      ${SCHEDE.map((s) => html`
        <a href=${`#${s.id}`} class=${`scheda${s.id === attiva ? ' attiva' : ''}`}
          aria-current=${s.id === attiva ? 'page' : undefined}>
          <span class="tondo">${Icona[s.id]()}</span>
          <span class="nome">${s.nome}</span>
        </a>`)}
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
  const [id, setId] = useState(daIndirizzo());
  const [aggiorna, setAggiorna] = useState(null);
  const [avviso, setAvviso] = useState(null);   // ultima spesa registrata, per "Annulla"
  const [giro, setGiro] = useState(0);          // cambia per far rileggere i dati al Mese
  const annulla = async () => {
    const a = avviso;
    setAvviso(null);
    try {
      await eliminaSpesa(a.id);
      setGiro((g) => g + 1);
    } catch (e) { alert(`Annulla non riuscito: ${e.message}`); }
  };
  useEffect(() => {
    const cambia = () => { setId(daIndirizzo()); window.scrollTo(0, 0); };
    addEventListener('hashchange', cambia);
    suNuovaVersione?.((fn) => setAggiorna(() => fn));
    return () => removeEventListener('hashchange', cambia);
  }, []);
  const schermata = SCHERMATE.find((s) => s.id === id);
  return html`
    <div class="app">
      ${id === 'mese' ? html`<${Mese} key=${giro} />` : html`
        <header class="testata">
          <h1>${schermata.titolo}</h1>
          ${id !== 'impostazioni' && html`<a class="tasto-icona" href="#impostazioni" aria-label="Impostazioni">${Icona.impostazioni()}</a>`}
        </header>
        ${id === 'spesa' ? html`<${Spesa} onRegistrata=${setAvviso} />` : html`
        <main class="schermata">
          ${id === 'impostazioni' ? html`<${PaginaImpostazioni} />` : html`<${InArrivo} scheda=${schermata} />`}
        </main>`}`}
      ${avviso ? html`<${Registrata} avviso=${avviso} onAnnulla=${annulla} onChiudi=${() => setAvviso(null)} />`
        : html`<${NuovaVersione} aggiorna=${aggiorna} />`}
      <${Barra} attiva=${id} />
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
