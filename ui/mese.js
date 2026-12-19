// Schermata Mese (SPEC §13): budget speso, Disponibile, € al giorno, quadratura, settimane e categorie.
// Legge i dati dal telefono (IndexedDB) e usa solo i calcoli del motore: gli stessi numeri del file Excel.
import { html, useState, useEffect } from '../vendor/preact-htm.js';
import { leggiDati } from '../dati/archivio.js';
import { oggiLocale } from '../dati/importazione.js';
import { calcolaLibro } from '../engine/cashflow.js';
import { riepilogoMese, meseIniziale } from '../engine/mese.js';
import { avvisoMeseScorso, descriviNonSpuntate } from '../engine/buste.js';
import { nomeMese, meseDi } from '../engine/calendario.js';
import { previsioneMese } from '../engine/previsione.js';
import { Previsione } from './previsione.js';
import { formattaEuro } from '../engine/soldi.js';
import { Icona } from './icone.js';
import { AvvisoNuovoAnno } from './nuovoanno.js';
import { PromemoriaBackup } from './promemoria.js';
import { RiquadroBollette } from './bollette.js';
import { RiquadroAbbonamenti } from './abbonamenti.js';
import { RiquadroVendite } from './vendite.js';
import { RiquadroObiettivi } from './obiettivi.js';
import { RiquadroStatistiche } from './statistiche.js';
import { RiquadroAppunti } from './appunti.js';
import { testoErrore, GENERICO } from '../engine/errori.js';

const euro = (m) => formattaEuro(m);
const segno = (m) => (m < 0 ? 'neg' : '');
const minuscolo = (ym) => nomeMese(ym).toLowerCase();
const titolo = (ym) => `${nomeMese(ym)} ${ym.slice(0, 4)}`;

/** Titolo del mese e impostazioni; spese, entrate e trasferimenti si aggiungono dal "+" della barra (SPEC §13). */
function Testata({ chiave }) {
  return html`
    <header class="testata">
      <h1>${chiave ? titolo(chiave) : 'Mese'}</h1>
      <div class="azioni">
        <a class="tasto-icona" href="#impostazioni" aria-label="Impostazioni">${Icona.impostazioni()}</a>
      </div>
    </header>`;
}

function Anello({ percentuale }) {
  const r = 46, giro = 2 * Math.PI * r;
  const p = percentuale ?? 0;
  const pieno = giro * Math.min(Math.max(p, 0), 1);
  return html`
    <div class=${`anello${p > 1 ? ' sforato' : ''}`} role="img" aria-label=${`Budget speso: ${Math.round(p * 100)}%`}>
      <svg viewBox="0 0 110 110" aria-hidden="true">
        <circle class="traccia" cx="55" cy="55" r=${r} />
        ${pieno > 0 && html`<circle class="pieno" cx="55" cy="55" r=${r} stroke-dasharray=${`${pieno} ${giro}`} />`}
      </svg>
      <div class="anello-testo" aria-hidden="true">
        <span class="grande">${percentuale === null ? '–' : `${Math.round(p * 100)}%`}</span>
        <span>speso</span>
      </div>
    </div>`;
}

function Principale({ r }) {
  const q = r.quadratura;
  return html`
    <section class="card principale">
      <${Anello} percentuale=${r.percentuale} />
      <div class="valori">
        <p class="lbl">Disponibile</p>
        <p class=${`grande ${segno(r.residuo)}`}>${euro(r.residuo)}</p>
        <p class="sec">${r.alGiorno === null ? 'Mese chiuso'
          : html`<strong class="tnum">${euro(r.alGiorno)}</strong> al giorno · ${r.giorniRimanenti} ${r.giorniRimanenti === 1 ? 'giorno' : 'giorni'}`}</p>
        ${q && html`<a class="tasto-link-badge" href="#patrimonio">${q.torna
          ? html`<span class="badge">✓ I conti tornano!</span>`
          : html`<span class="badge attenzione">Differenza: ${euro(q.differenza)}</span>`}</a>`}
        ${q && q.ponteEntrate !== 0 && html`<p class="sec">compresi <span class="tnum">${euro(q.ponteEntrate)}</span> già arrivati per ${minuscolo(q.meseDopo)}</p>`}
      </div>
    </section>`;
}

function Settimane({ r }) {
  const max = Math.max(...r.settimane.map((s) => s.totale), r.media ?? 0, 1);
  const alt = (v) => `${Math.max(0, v) / max * 100}%`;
  return html`
    <section class="card">
      <p class="lbl">Spese variabili per settimana</p>
      <div class="grafico">
        ${r.settimane.map((s) => html`
          <div class=${`colonna${s.futura ? ' futura' : ''}`} style=${`height:${alt(s.totale)}`}
            aria-label=${`Settimana ${s.numero}, dal ${Number(s.da.slice(8))} al ${Number(s.a.slice(8))}: ${euro(s.totale)}`}>
            <span class="importo tnum">${s.totale ? Math.round(s.totale / 1000).toLocaleString('it-IT') : ''}</span>
          </div>`)}
        ${r.media !== null && html`
          <div class="media" style=${`bottom:${alt(r.media)}`}><span class="tnum">media ${euro(r.media)}</span></div>`}
      </div>
      <div class="nomi-sett" aria-hidden="true">${r.settimane.map((s) => html`<span>S${s.numero}</span>`)}</div>
    </section>`;
}

function Categorie({ r }) {
  if (r.categorie.length === 0) return html`<section class="card"><p class="lbl">Categorie</p><p class="sec">Nessuna spesa variabile in questo mese.</p></section>`;
  const max = Math.max(...r.categorie.map((c) => c.totale), 1);
  return html`
    <section class="card">
      <p class="lbl">Categorie</p>
      ${r.categorie.map((c) => html`
        <div class=${`categoria${c.sforata ? ' sforata' : ''}`}>
          <div class="riga">
            <span>${c.nome}${c.sforata && html`<span class="etichetta-sforata">sforata</span>`}</span>
            <span class=${`tnum ${segno(c.totale)}`}>${euro(c.totale)}</span>
          </div>
          <div class="traccia-barra"><div style=${`width:${Math.max(0, c.totale) / max * 100}%`}></div></div>
        </div>`)}
    </section>`;
}

function Periodo({ r }) {
  const riga = (nome, v, cl = '') => html`<div class=${`riga ${cl}`}><span>${nome}</span><span class=${`tnum ${segno(v)}`}>${euro(v)}</span></div>`;
  return html`
    <section class="card">
      <p class="lbl">Il periodo, come nel Cash Flow</p>
      ${riga(`Entrate (con i residui di ${minuscolo(r.meseEntrate)})`, r.totaleEntrate)}
      ${r.fondo !== 0 && riga('Al Fondo Emergenze', r.fondo)}
      ${riga('Uscite fisse', r.fisse)}
      ${riga('Somma per le spese variabili', r.disponibile)}
      ${riga('Spese variabili', r.variabili)}
      ${riga('Residuo', r.residuo, 'totale')}
    </section>`;
}

export function Mese() {
  const [stato, setStato] = useState({ caricamento: true });
  const [chiave, setChiave] = useState(null);
  useEffect(() => {
    leggiDati().then(({ libro }) => {
      if (!libro) { setStato({ vuoto: true }); return; }
      const ris = calcolaLibro(libro), oggi = oggiLocale();
      setStato({ libro, ris, oggi });
      setChiave(meseIniziale(ris, oggi));
    }).catch((e) => setStato({ errore: testoErrore(e) ?? GENERICO }));
  }, []);

  if (stato.caricamento) return html`<${Testata} /><main class="schermata"><p class="sec">Caricamento…</p></main>`;
  if (stato.errore) return html`<${Testata} /><main class="schermata"><p class="avviso-errore">${stato.errore}</p></main>`;
  if (stato.vuoto) {
    return html`<${Testata} /><main class="schermata">
      <section class="card">
        <p class="lbl">Nessun dato sul telefono</p>
        <p>Importa il file Excel per vedere il mese.</p>
        <a class="tasto" href="#impostazioni" style="display:grid;place-items:center">Vai a Impostazioni → Dati</a>
      </section></main>`;
  }
  const r = riepilogoMese(stato.libro, stato.ris, chiave, stato.oggi);
  const fisse = avvisoMeseScorso(stato.libro, stato.ris, stato.oggi);   // SPEC §2.8: solo il mese scorso
  return html`
    <${Testata} chiave=${chiave} />
    <main class="schermata">
      <nav class="naviga-mese" aria-label="Cambia mese">
        <button type="button" aria-label="Mese precedente" disabled=${!r.precedente} onClick=${() => setChiave(r.precedente)}>‹</button>
        <p>Entrate di ${minuscolo(r.meseEntrate)} · spese di ${minuscolo(r.chiave)}</p>
        <button type="button" aria-label="Mese successivo" disabled=${!r.successivo} onClick=${() => setChiave(r.successivo)}>›</button>
      </nav>
      ${fisse && html`
        <p class="avviso-attenzione avviso-fisse">
          <span>${descriviNonSpuntate(fisse)}</span>
          <a class="tasto-piccolo" href=${`#buste/${fisse.chiave}`}>Vedi</a>
        </p>`}
      <${AvvisoNuovoAnno} libro=${stato.libro} oggi=${stato.oggi} />
      <${PromemoriaBackup} />
      <${Principale} r=${r} />
      ${chiave === meseDi(stato.oggi) && html`<${Previsione} p=${previsioneMese(stato.libro, stato.ris, stato.oggi)} alGiorno=${r.alGiorno} />`}
      <${Settimane} r=${r} />
      <${Categorie} r=${r} />
      <${RiquadroAppunti} libro=${stato.libro} />
      <${RiquadroBollette} libro=${stato.libro} />
      <${RiquadroAbbonamenti} libro=${stato.libro} oggi=${stato.oggi} />
      <${RiquadroObiettivi} libro=${stato.libro} oggi=${stato.oggi} />
      <${RiquadroVendite} libro=${stato.libro} oggi=${stato.oggi} />
      <${RiquadroStatistiche} libro=${stato.libro} oggi=${stato.oggi} />
      <${Periodo} r=${r} />
    </main>`;
}
