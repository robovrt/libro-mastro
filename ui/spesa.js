// Nuova spesa (SPEC §2.9, §13): importo dal tastierino, voci frequenti, conto, data, nota.
// Salva un movimento in IndexedDB e nient'altro: i numeri del Mese li ricalcola il motore.
import { html, useState, useEffect } from '../vendor/preact-htm.js';
import { leggiDati, aggiornaLibro, proteggiDati } from '../dati/archivio.js';
import { oggiLocale } from '../dati/importazione.js';
import {
  premiTasto, importoDaTesto, vociFrequenti, contiPersonali, contoPredefinito, mesiDiSpesa, controllaSpesa,
  creaSpesa, nuovoId, conSpesa, senzaSpesa, quantoResta, ultimeSpese,
} from '../engine/spesa.js';
import { haModificheManuali } from '../engine/buste.js';
import { giorniDelMese } from '../engine/calendario.js';
import { formattaEuro } from '../engine/soldi.js';
import { condividiBackup, scaricaBackup } from './condivisione.js';

export const TASTI = ['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', '⌫'];
const dataIt = (iso) => `${Number(iso.slice(8, 10))}/${Number(iso.slice(5, 7))}`;

/** Salva la spesa, rilegge e controlla che ci sia (SPEC §2.9). */
export async function registraSpesa(movimento) {
  await aggiornaLibro((l) => conSpesa(l, movimento));
  const { libro } = await leggiDati();
  if (!libro?.movimenti.some((m) => m.id === movimento.id)) throw new Error('Dopo il salvataggio la spesa non risulta: riprova.');
  await proteggiDati();
}

/** Elimina una spesa inserita a mano (anche per "Annulla"). */
export const eliminaSpesa = (id) => aggiornaLibro((l) => senzaSpesa(l, id));

function Resta({ libro, campi }) {
  const r = quantoResta(libro, campi);
  if (!r) return html`<p class="sec">Scegli una voce</p>`;
  const testo = r.tipo === 'busta' ? `Busta ${r.nome}: restano` : 'Disponibile del mese:';
  return html`<p class="sec">${testo} <strong class=${`tnum ${r.resta < 0 ? 'neg' : ''}`}>${formattaEuro(r.resta)}</strong></p>`;
}

/** Backup proposto prima della prima modifica fatta sul telefono (SPEC §2.9, §2.10): spesa o uscita fissa. */
export function PrimoBackup({ dati, onFatto, onAnnulla, indietro = 'Torna alla spesa' }) {
  const [msg, setMsg] = useState(null);
  const salva = (fn) => async () => {
    try { await fn(dati); onFatto(); } catch (e) { if (e?.name !== 'AbortError') setMsg(e.message); }
  };
  return html`
    <section class="card">
      <p class="lbl">Prima modifica sul telefono</p>
      <p>Prima di scrivere, salva un backup dei dati di adesso. Così, se qualcosa va storto, puoi tornare indietro.</p>
      ${msg && html`<p class="avviso-errore">${msg}</p>`}
      <div class="tasti">
        <button type="button" class="tasto" onClick=${salva(condividiBackup)}>Condividi</button>
        <button type="button" class="tasto secondario" onClick=${salva(scaricaBackup)}>Scarica</button>
      </div>
      <div class="tasti">
        <button type="button" class="tasto secondario" onClick=${onAnnulla}>${indietro}</button>
        <button type="button" class="tasto secondario" onClick=${onFatto}>Continua senza backup</button>
      </div>
    </section>`;
}

function Ultime({ libro, onElimina, occupato }) {
  const ultime = ultimeSpese(libro);
  if (!ultime.length) return null;
  const nomeVoce = (id) => libro.vociVariabili.find((v) => v.id === id)?.nome ?? '?';
  return html`
    <section class="card">
      <p class="lbl">Ultime spese inserite a mano</p>
      ${ultime.map((m) => html`
        <div class="riga ultima">
          <span>${dataIt(m.data)} · ${nomeVoce(m.voce)}</span>
          <span class="tnum">${formattaEuro(m.importo)}</span>
          <button type="button" class="tasto-piccolo" disabled=${occupato} onClick=${() => onElimina(m)}>Elimina</button>
        </div>`)}
    </section>`;
}

export function Spesa({ onRegistrata }) {
  const [dati, setDati] = useState(null);
  const [testo, setTesto] = useState('');
  const [voce, setVoce] = useState(null);
  const [conto, setConto] = useState(null);
  const [data, setData] = useState(oggiLocale());
  const [nota, setNota] = useState('');
  const [errore, setErrore] = useState(null);
  const [chiediBackup, setChiediBackup] = useState(false);
  const [occupato, setOccupato] = useState(false);

  const carica = () => leggiDati().then((d) => {
    setDati(d);
    if (d.libro) setConto((c) => c ?? contoPredefinito(d.libro));
  }, (e) => setErrore(e.message));
  useEffect(() => { carica(); }, []);

  if (!dati) return html`<main class="schermata"><p class="sec">${errore ?? 'Caricamento…'}</p></main>`;
  const { libro } = dati;
  if (!libro) {
    return html`<main class="schermata"><section class="card">
      <p class="lbl">Nessun dato sul telefono</p>
      <p>Importa il file Excel prima di inserire le spese.</p>
      <a class="tasto" href="#impostazioni" style="display:grid;place-items:center">Vai a Impostazioni → Dati</a>
    </section></main>`;
  }

  const importo = importoDaTesto(testo);
  const campi = { importo, voce, conto, data, nota };
  const problemi = controllaSpesa(libro, campi);
  const frequenti = vociFrequenti(libro);
  const altre = [...libro.vociVariabili].sort((a, b) => a.ordine - b.ordine);
  const conti = contiPersonali(libro);
  const { da, a } = mesiDiSpesa(libro);

  const registra = async () => {
    setOccupato(true); setErrore(null);
    try {
      const m = creaSpesa(libro, campi, { id: nuovoId() });
      await registraSpesa(m);
      const nome = libro.vociVariabili.find((v) => v.id === m.voce)?.nome ?? '';
      onRegistrata?.({ id: m.id, testo: `Registrata: ${nome} ${formattaEuro(m.importo)}` });
      location.hash = '#mese';
    } catch (e) { setErrore(e.message); } finally { setOccupato(false); }
  };
  // Prima modifica fatta sul telefono (spesa o fissa): prima il backup (§2.9, §2.11).
  const premiRegistra = () => (haModificheManuali(libro) ? registra() : setChiediBackup(true));

  const elimina = async (m) => {
    if (!confirm(`Eliminare la spesa del ${dataIt(m.data)} di ${formattaEuro(m.importo)}?`)) return;
    setOccupato(true); setErrore(null);
    try { await eliminaSpesa(m.id); await carica(); } catch (e) { setErrore(e.message); } finally { setOccupato(false); }
  };

  if (chiediBackup) {
    return html`<main class="schermata">
      <${PrimoBackup} dati=${dati} onAnnulla=${() => setChiediBackup(false)}
        onFatto=${() => { setChiediBackup(false); registra(); }} />
    </main>`;
  }

  return html`
    <main class="schermata">
      <section class="card importo-spesa">
        <p class="lbl">Importo</p>
        <p class="grande tnum">${testo || '0'} €</p>
        <${Resta} libro=${libro} campi=${campi} />
      </section>

      <section class="card">
        <p class="lbl">Voce</p>
        <div class="voci">
          ${frequenti.map((v) => html`
            <button type="button" class=${v.id === voce ? 'scelta' : ''} aria-pressed=${v.id === voce} onClick=${() => setVoce(v.id)}>
              <span class="nome-voce">${v.nome}</span><span class="cat-voce">${v.categoria || ''}</span>
            </button>`)}
        </div>
        <select class="campo" aria-label="Altre voci" value=${voce ?? ''} onChange=${(ev) => setVoce(ev.currentTarget.value || null)}>
          <option value="">Altre voci…</option>
          ${altre.map((v) => html`<option value=${v.id}>${v.nome}${v.categoria ? ` · ${v.categoria}` : ''}</option>`)}
        </select>
      </section>

      <section class="card">
        <p class="lbl">Conto</p>
        <div class="scelte" role="radiogroup" aria-label="Conto" style=${`grid-template-columns:repeat(${Math.min(conti.length, 3)},1fr)`}>
          ${conti.map((k) => html`
            <button type="button" role="radio" aria-checked=${k.id === conto} class=${k.id === conto ? 'attiva' : ''}
              onClick=${() => setConto(k.id)}>${k.nome}</button>`)}
        </div>
        <div class="tasti">
          <label class="campo-etichetta">Data
            <input class="campo" type="date" value=${data} min=${`${da}-01`} max=${giorniDelMese(a).at(-1)}
              onInput=${(ev) => setData(ev.currentTarget.value)} />
          </label>
          <label class="campo-etichetta">Nota
            <input class="campo" type="text" value=${nota} maxlength="200" placeholder="facoltativa"
              onInput=${(ev) => setNota(ev.currentTarget.value)} />
          </label>
        </div>
      </section>

      <section class="tastierino" aria-label="Tastierino">
        ${TASTI.map((t) => html`<button type="button" aria-label=${t === '⌫' ? 'Cancella' : t} onClick=${() => setTesto((s) => premiTasto(s, t))}>${t}</button>`)}
      </section>

      ${errore && html`<p class="avviso-errore" role="status">${errore}</p>`}
      ${importo > 0 && voce && problemi.length > 0 && html`<p class="avviso-attenzione">${problemi.join(' ')}</p>`}
      <button type="button" class="tasto registra" disabled=${occupato || problemi.length > 0} onClick=${premiRegistra}>
        Registra ${importo > 0 ? formattaEuro(importo) : ''}
      </button>

      <${Ultime} libro=${libro} onElimina=${elimina} occupato=${occupato} />
    </main>`;
}
