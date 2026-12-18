// Schermata Buste e fisse (SPEC §2.10, §2.8, §13): buste con speso/budget, uscite fisse da spuntare, importo e budget del mese.
// I numeri vengono dal motore (gli stessi del Cash Flow); ogni modifica si salva subito in IndexedDB e si rilegge.
import { html, useState, useEffect } from '../vendor/preact-htm.js';
import { leggiDati, aggiornaLibro, proteggiDati } from '../dati/archivio.js';
import { oggiLocale } from '../dati/importazione.js';
import { calcolaLibro } from '../engine/cashflow.js';
import { meseIniziale } from '../engine/mese.js';
import { riepilogoBuste, conSpunta, conImporto, conBudget, haModificheManuali, descriviNonSpuntate } from '../engine/buste.js';
import { premiTasto, importoDaTesto, contiPersonali } from '../engine/spesa.js';
import { contoPredefinitoFissa } from '../engine/conti.js';
import { nomeMese } from '../engine/calendario.js';
import { formattaEuro as euro } from '../engine/soldi.js';
import { PrimoBackup, TASTI } from './spesa.js';
import { Errore, testoErrore, GENERICO } from '../engine/errori.js';

const minuscolo = (ym) => nomeMese(ym).toLowerCase();

function NonSpuntate({ a }) {
  if (!a) return null;
  return html`<p class="avviso-attenzione">${descriviNonSpuntate(a)}<br /><span class="sec">${a.voci.map((v) => v.nome).join(', ')}</span></p>`;
}

function Busta({ b, occupato, onSpunta, onBudget }) {
  const pieno = b.budget > 0 ? Math.min(b.speso / b.budget, 1) : (b.speso > 0 ? 1 : 0);
  return html`
    <div class=${`busta${b.sforata ? ' sforata' : ''}${b.eseguita ? ' pagata' : ''}`}>
      <div class="riga">
        <span class="nome">${b.nome}${b.sforata && html`<span class="etichetta-sforata">sforata</span>`}</span>
        <button type="button" class="importo-tocca tnum" disabled=${occupato} onClick=${onBudget}
          aria-label=${`Budget di ${b.nome}: ${euro(b.budget)}. Cambia`}>${euro(b.budget)}</button>
      </div>
      <div class="traccia-barra"><div style=${`width:${Math.max(0, pieno) * 100}%`}></div></div>
      <div class="riga sec">
        <span>Speso <span class="tnum">${euro(b.speso)}</span></span>
        <span class=${`tnum ${b.resta < 0 ? 'neg' : ''}`}>${b.resta < 0 ? `oltre di ${euro(-b.resta)}` : `restano ${euro(b.resta)}`}</span>
      </div>
      <label class="spunta piccola">
        <input type="checkbox" checked=${b.eseguita} disabled=${occupato} onChange=${(ev) => onSpunta(ev.currentTarget.checked)} />
        <span>Nel Cash Flow <span class="tnum">${euro(b.importo)}</span> · eseguita</span>
      </label>
    </div>`;
}

function Fissa({ f, occupato, onSpunta, onImporto }) {
  return html`
    <div class=${`fissa${f.eseguita ? ' pagata' : ''}`}>
      <label class="spunta">
        <input type="checkbox" checked=${f.eseguita} disabled=${occupato} onChange=${(ev) => onSpunta(ev.currentTarget.checked)} />
        <span class="nome">${f.nome}</span>
      </label>
      <button type="button" class="importo-tocca tnum" disabled=${occupato} onClick=${onImporto}
        aria-label=${`Importo di ${f.nome}: ${euro(f.importo)}. Cambia`}>${f.stima ? '~ ' : ''}${euro(f.importo)}</button>
    </div>`;
}

/** Importo o budget del mese dal tastierino della Nuova spesa. */
function Modifica({ m, chiave, occupato, onSalva, onAnnulla }) {
  const [testo, setTesto] = useState('');
  return html`
    <section class="card importo-spesa">
      <p class="lbl">${m.tipo === 'budget' ? 'Budget del mese' : 'Importo del mese'}</p>
      <p>${m.nome}</p>
      <p class="grande tnum">${testo || '0'} €</p>
      <p class="sec">Solo per ${minuscolo(chiave)} ${chiave.slice(0, 4)} · ora <span class="tnum">${euro(m.attuale)}</span>${m.espressione ? ` (=${m.espressione})` : ''}</p>
    </section>
    <section class="tastierino" aria-label="Tastierino">
      ${TASTI.map((t) => html`<button type="button" aria-label=${t === '⌫' ? 'Cancella' : t} onClick=${() => setTesto((s) => premiTasto(s, t))}>${t}</button>`)}
    </section>
    <div class="tasti">
      <button type="button" class="tasto secondario" disabled=${occupato} onClick=${onAnnulla}>Annulla</button>
      <button type="button" class="tasto" disabled=${occupato || testo === ''} onClick=${() => onSalva(importoDaTesto(testo))}>
        Salva ${testo === '' ? '' : euro(importoDaTesto(testo))}
      </button>
    </div>`;
}

/** Spunta di una fissa (non busta): da quale conto è stata pagata (§2.10). */
function ContoFissa({ libro, f, occupato, onConferma, onAnnulla }) {
  const [conto, setConto] = useState(() => contoPredefinitoFissa(libro, f.voce));
  const conti = contiPersonali(libro);
  return html`
    <section class="card">
      <p class="lbl">Pagata da quale conto?</p>
      <p>${f.nome} · <span class="tnum">${euro(f.importo)}</span></p>
      <div class="scelte" role="radiogroup" aria-label="Conto" style=${`grid-template-columns:repeat(${Math.min(conti.length, 3)},minmax(0,1fr))`}>
        ${conti.map((k) => html`
          <button type="button" role="radio" aria-checked=${k.id === conto} class=${k.id === conto ? 'attiva' : ''}
            onClick=${() => setConto(k.id)}>${k.nome}</button>`)}
      </div>
      <p class="sec">Esce dal saldo atteso di quel conto da oggi.</p>
      <div class="tasti">
        <button type="button" class="tasto secondario" disabled=${occupato} onClick=${onAnnulla}>Annulla</button>
        <button type="button" class="tasto" disabled=${occupato || !conto} onClick=${() => onConferma(conto)}>Segna pagata</button>
      </div>
    </section>`;
}

export function Buste({ chiaveIniziale }) {
  const [stato, setStato] = useState({ caricamento: true });
  const [chiave, setChiave] = useState(null);
  const [modifica, setModifica] = useState(null);   // { voce, nome, tipo: 'importo'|'budget', attuale, espressione }
  const [inAttesa, setInAttesa] = useState(null);   // modifica in attesa della scelta sul backup (prima modifica)
  const [errore, setErrore] = useState(null);
  const [occupato, setOccupato] = useState(false);
  const [mostraZero, setMostraZero] = useState(false);
  const [pagata, setPagata] = useState(null);       // fissa appena spuntata: si sceglie il conto (§2.10)

  const carica = () => leggiDati().then((dati) => {
    if (!dati.libro) { setStato({ vuoto: true }); return; }
    const ris = calcolaLibro(dati.libro), oggi = oggiLocale();
    setStato({ dati, libro: dati.libro, ris, oggi });
    setChiave((c) => c ?? (ris.periodi.some((p) => p.chiave === chiaveIniziale) ? chiaveIniziale : meseIniziale(ris, oggi)));
  }).catch((e) => setStato({ errore: testoErrore(e) ?? GENERICO }));
  useEffect(() => { carica(); }, []);

  if (stato.caricamento) return html`<main class="schermata"><p class="sec">Caricamento…</p></main>`;
  if (stato.errore) return html`<main class="schermata"><p class="avviso-errore">${stato.errore}</p></main>`;
  if (stato.vuoto) {
    return html`<main class="schermata"><section class="card">
      <p class="lbl">Nessun dato sul telefono</p>
      <p>Importa il file Excel per vedere buste e uscite fisse.</p>
      <a class="tasto" href="#impostazioni" style="display:grid;place-items:center">Vai a Impostazioni → Dati</a>
    </section></main>`;
  }

  const { libro, ris, oggi } = stato;
  const r = riepilogoBuste(libro, ris, chiave, oggi);

  /** Salva in una sola operazione, rilegge e controlla che la modifica ci sia (SPEC §2.10). */
  const salva = async (trasforma) => {
    setOccupato(true); setErrore(null);
    try {
      const atteso = await aggiornaLibro(trasforma);
      const { libro: riletto } = await leggiDati();
      if (JSON.stringify(riletto?.periodi?.[chiave]) !== JSON.stringify(atteso.periodi[chiave])) {
        throw new Errore('Dopo il salvataggio la modifica non risulta: riprova.');
      }
      await proteggiDati();
      setModifica(null); setPagata(null);
      await carica();
    } catch (e) { setErrore(testoErrore(e)); await carica(); } finally { setOccupato(false); }
  };
  // Prima modifica fatta sul telefono: prima il backup (§2.10, §2.11).
  const chiedi = (trasforma) => (haModificheManuali(libro) ? salva(trasforma) : setInAttesa(() => trasforma));

  if (inAttesa) {
    return html`<main class="schermata">
      <${PrimoBackup} dati=${stato.dati} indietro="Torna alle buste" onAnnulla=${() => { setInAttesa(null); carica(); }}
        onFatto=${() => { const t = inAttesa; setInAttesa(null); salva(t); }} />
    </main>`;
  }

  if (modifica) {
    const { voce, tipo } = modifica;
    return html`<main class="schermata">
      <${Modifica} m=${modifica} chiave=${chiave} occupato=${occupato} onAnnulla=${() => setModifica(null)}
        onSalva=${(v) => chiedi((l) => (tipo === 'budget' ? conBudget : conImporto)(l, chiave, voce, v, oggi))} />
      ${errore && html`<p class="avviso-errore" role="status">${errore}</p>`}
    </main>`;
  }

  if (pagata) {
    return html`<main class="schermata">
      <${ContoFissa} libro=${libro} f=${pagata} occupato=${occupato} onAnnulla=${() => { setPagata(null); carica(); }}
        onConferma=${(conto) => chiedi((l) => conSpunta(l, chiave, pagata.voce, true, oggi, conto))} />
      ${errore && html`<p class="avviso-errore" role="status">${errore}</p>`}
    </main>`;
  }

  // Le buste si spuntano subito; le altre fisse chiedono prima il conto (§2.10).
  const spunta = (x) => (eseguita) => {
    setErrore(null);
    if (eseguita && !x.busta && contiPersonali(libro).length) setPagata(x);
    else chiedi((l) => conSpunta(l, chiave, x.voce, eseguita, oggi));
  };
  const apri = (x, tipo) => () => {
    setErrore(null);
    setModifica({ voce: x.voce, nome: x.nome, tipo, attuale: tipo === 'budget' ? x.budget : x.importo, espressione: x.espressione });
  };

  return html`
    <main class="schermata">
      <nav class="naviga-mese" aria-label="Cambia mese">
        <button type="button" aria-label="Mese precedente" disabled=${!r.precedente} onClick=${() => setChiave(r.precedente)}>‹</button>
        <p><strong>${nomeMese(r.chiave)} ${r.chiave.slice(0, 4)}</strong><br />Entrate di ${minuscolo(r.meseEntrate)} · spese di ${minuscolo(r.chiave)}</p>
        <button type="button" aria-label="Mese successivo" disabled=${!r.successivo} onClick=${() => setChiave(r.successivo)}>›</button>
      </nav>
      ${errore && html`<p class="avviso-errore" role="status">${errore}</p>`}
      <${NonSpuntate} a=${r.nonSpuntate} />

      <section class="card">
        <p class="lbl">Buste</p>
        ${r.buste.length === 0 ? html`<p class="sec">Nessuna busta con budget in questo mese.</p>`
          : r.buste.map((b) => html`<${Busta} b=${b} occupato=${occupato} onSpunta=${spunta(b)} onBudget=${apri(b, 'budget')} />`)}
      </section>

      <section class="card">
        <div class="riga"><p class="lbl">Uscite fisse</p><span class="sec tnum">${r.pagate} su ${r.daPagare} pagate</span></div>
        ${r.fisse.map((f) => html`<${Fissa} f=${f} occupato=${occupato} onSpunta=${spunta(f)} onImporto=${apri(f, 'importo')} />`)}
        ${r.aZero.length > 0 && html`
          <button type="button" class="tasto secondario" onClick=${() => setMostraZero((x) => !x)}>
            ${mostraZero ? 'Nascondi' : 'Mostra'} le ${r.aZero.length} fisse a 0 €</button>
          ${mostraZero && r.aZero.map((f) => html`<${Fissa} f=${f} occupato=${occupato} onSpunta=${spunta(f)} onImporto=${apri(f, 'importo')} />`)}`}
        <div class="riga totale"><span>Programmate</span><span class="tnum">${euro(r.programmate)}</span></div>
        <div class="riga"><span>Eseguite</span><span class="tnum">${euro(r.eseguite)}</span></div>
      </section>
    </main>`;
}
