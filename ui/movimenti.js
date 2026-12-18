// Schermata Movimenti (SPEC §2.12, §13): elenco del mese per giorno, ricerca e filtri; modifica, elimina e rimborso
// con lo stesso modulo della Nuova spesa. Ogni modifica si salva in una sola operazione su IndexedDB e si rilegge.
import { html, useState, useEffect } from '../vendor/preact-htm.js';
import { leggiDati, aggiornaLibro, proteggiDati } from '../dati/archivio.js';
import { oggiLocale } from '../dati/importazione.js';
import {
  FILTRI, elencoMovimenti, meseInizialeMovimenti, mesiMovimenti, categorieMovimenti, conMovimentoModificato, senzaMovimento,
} from '../engine/movimenti.js';
import { creaSpesa, nuovoId } from '../engine/spesa.js';
import { haModificheManuali } from '../engine/buste.js';
import { nomeMese, meseDi, giornoSettimana } from '../engine/calendario.js';
import { ModuloSpesa, PrimoBackup, euroConSegno, dataIt } from './spesa.js';
import { Errore, testoErrore, GENERICO } from '../engine/errori.js';

const GIORNI = ['Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato', 'Domenica'];
const giornoLungo = (iso) => `${GIORNI[giornoSettimana(iso)]} ${Number(iso.slice(8, 10))} ${nomeMese(meseDi(iso)).toLowerCase()}`;
const SENZA_FILTRI = { filtro: 'tutti', cerca: '', categoria: '' };
let ricordati = SENZA_FILTRI; // i filtri restano finché l'app è aperta (anche dopo una modifica)

function NessunDato() {
  return html`<main class="schermata"><section class="card">
    <p class="lbl">Nessun dato sul telefono</p>
    <p>Importa il file Excel per vedere i movimenti.</p>
    <a class="tasto tasto-link" href="#impostazioni">Vai a Impostazioni → Dati</a>
  </section></main>`;
}

function Riga({ r }) {
  const dettagli = [r.categoria, r.conto ?? 'da assegnare', r.manuale && 'a mano', r.modificata && 'modificata'].filter(Boolean).join(' · ');
  return html`
    <a class="movimento" href=${`#movimento/${encodeURIComponent(r.id)}`}>
      <span class="tondo-voce" aria-hidden="true">${r.iniziali}</span>
      <span class="testo">
        <span class="nome">${r.nome}</span>
        <span class="sec">${dettagli}</span>
        ${r.nota && html`<span class="sec">${r.nota}</span>`}
      </span>
      <span class=${`tnum importo ${r.rimborso ? 'pos' : 'neg'}`}>${euroConSegno(r.importo)}${r.quota != null && r.quota !== 1 ? html`<br /><small class="sec">tua quota ${euroConSegno(r.mia)}</small>` : ''}</span>
    </a>`;
}

export function Movimenti({ meseIniziale }) {
  const [stato, setStato] = useState({ caricamento: true });
  const [mese, setMese] = useState(null);
  const [filtri, setFiltri] = useState(ricordati);

  useEffect(() => {
    leggiDati().then(({ libro }) => {
      if (!libro) { setStato({ vuoto: true }); return; }
      setStato({ libro });
      setMese(mesiMovimenti(libro).includes(meseIniziale) ? meseIniziale : meseInizialeMovimenti(libro, oggiLocale()));
    }).catch((e) => setStato({ errore: testoErrore(e) ?? GENERICO }));
  }, []);

  if (stato.caricamento) return html`<main class="schermata"><p class="sec">Caricamento…</p></main>`;
  if (stato.errore) return html`<main class="schermata"><p class="avviso-errore">${stato.errore}</p></main>`;
  if (stato.vuoto) return html`<${NessunDato} />`;

  const { libro } = stato;
  const r = elencoMovimenti(libro, mese, { ...filtri, categoria: filtri.categoria || null });
  const cambia = (x) => setFiltri((f) => (ricordati = { ...f, ...x }));
  const conteggio = `${r.numero} ${r.numero === 1 ? 'movimento' : 'movimenti'}`;

  return html`
    <main class="schermata">
      <nav class="naviga-mese" aria-label="Cambia mese">
        <button type="button" aria-label="Mese precedente" disabled=${!r.precedente} onClick=${() => setMese(r.precedente)}>‹</button>
        <p><strong>${nomeMese(mese)} ${mese.slice(0, 4)}</strong><br />${r.fuoriCashFlow ? 'Prima del primo periodo: non entra nel Cash Flow' : 'Spese variabili del mese'}</p>
        <button type="button" aria-label="Mese successivo" disabled=${!r.successivo} onClick=${() => setMese(r.successivo)}>›</button>
      </nav>

      <section class="card totale-movimenti">
        <div class="riga"><span class="lbl">${r.filtrato ? 'Totale filtrato' : 'Totale del mese'}</span>
          <span class="tnum grande">${euroConSegno(r.totale)}</span></div>
        <p class="sec">${conteggio}${r.filtrato ? html` · totale del mese <span class="tnum">${euroConSegno(r.totaleMese)}</span>` : ''}</p>
      </section>

      <section class="card">
        <input class="campo" type="search" aria-label="Cerca" placeholder="Cerca voce, nota o categoria" value=${filtri.cerca}
          onInput=${(ev) => cambia({ cerca: ev.currentTarget.value })} />
        <div class="pillole" role="radiogroup" aria-label="Filtro">
          ${FILTRI.map((f) => html`
            <button type="button" role="radio" aria-checked=${filtri.filtro === f.id} class=${filtri.filtro === f.id ? 'attiva' : ''}
              onClick=${() => cambia({ filtro: f.id })}>${f.nome}</button>`)}
        </div>
        <select class="campo" aria-label="Categoria" value=${filtri.categoria} onChange=${(ev) => cambia({ categoria: ev.currentTarget.value })}>
          <option value="">Tutte le categorie</option>
          ${categorieMovimenti(libro).map((c) => html`<option value=${c}>${c}</option>`)}
        </select>
        ${r.filtrato && html`<button type="button" class="tasto secondario" onClick=${() => cambia(SENZA_FILTRI)}>Togli i filtri</button>`}
      </section>

      <a class="tasto secondario tasto-link" href="#movimento/rimborso">+ Rimborso</a>

      ${r.giorni.length === 0 && html`<section class="card"><p class="sec">Nessun movimento ${r.filtrato ? 'con questi filtri' : 'in questo mese'}.</p></section>`}
      ${r.giorni.map((g) => html`
        <section class="card giorno">
          <div class="riga intestazione-giorno"><span>${giornoLungo(g.data)}</span><span class="tnum">${euroConSegno(g.totale)}</span></div>
          ${g.righe.map((x) => html`<${Riga} key=${x.id} r=${x} />`)}
        </section>`)}
    </main>`;
}

/**
 * Modifica di un movimento (`#movimento/<id>`) o rimborso nuovo (`#movimento/rimborso`), SPEC §2.12.
 * Salva in una sola operazione, rilegge, controlla e torna all'elenco del mese del movimento.
 */
export function ModificaMovimento({ arg }) {
  const [dati, setDati] = useState(null);
  const [errore, setErrore] = useState(null);
  const [occupato, setOccupato] = useState(false);
  const [inAttesa, setInAttesa] = useState(null);   // azione in attesa della scelta sul backup (prima modifica)

  useEffect(() => { leggiDati().then(setDati, (e) => setErrore(testoErrore(e))); }, []);

  if (!dati) return html`<main class="schermata"><p class="sec">${errore ?? 'Caricamento…'}</p></main>`;
  const { libro } = dati;
  if (!libro) return html`<${NessunDato} />`;
  const rimborso = arg === 'rimborso';
  const originale = rimborso ? null : libro.movimenti.find((m) => m.id === arg);
  if (!rimborso && !originale) {
    return html`<main class="schermata"><section class="card">
      <p class="avviso-errore">Movimento non trovato: forse è stato eliminato.</p>
      <a class="tasto tasto-link" href="#movimenti">Torna ai movimenti</a>
    </section></main>`;
  }
  const oggi = oggiLocale();

  /** Salva, rilegge e controlla con `controlla(riletto, salvato)`; poi torna all'elenco del mese `mese`. */
  const salva = async ({ trasforma, controlla, mese }) => {
    setOccupato(true); setErrore(null);
    try {
      const salvato = await aggiornaLibro(trasforma);
      const { libro: riletto } = await leggiDati();
      if (!riletto || !controlla(riletto, salvato)) throw new Errore('Dopo il salvataggio la modifica non risulta: riprova.');
      await proteggiDati();
      location.hash = `#movimenti/${mese}`;
    } catch (e) { setErrore(testoErrore(e)); } finally { setOccupato(false); }
  };
  // Prima modifica fatta sul telefono: prima il backup (§2.11, §2.12).
  const chiedi = (azione) => (haModificheManuali(libro) ? salva(azione) : setInAttesa(azione));
  const uguale = (id) => (a, b) => JSON.stringify(a.movimenti.find((m) => m.id === id)) === JSON.stringify(b.movimenti.find((m) => m.id === id));

  const onSalva = (campi) => {
    const mese = meseDi(campi.data);
    if (rimborso) {
      let m;
      try { m = creaSpesa(libro, campi, { id: nuovoId(), rimborsi: true }); } catch (e) { setErrore(testoErrore(e)); return; }
      chiedi({ trasforma: (l) => ({ ...l, movimenti: [...l.movimenti, m] }), controlla: uguale(m.id), mese });
      return;
    }
    let prova;
    try { prova = conMovimentoModificato(libro, originale.id, campi, oggi); } catch (e) { setErrore(testoErrore(e)); return; }
    if (prova === libro) { location.hash = `#movimenti/${mese}`; return; } // nulla è cambiato: nulla da salvare
    chiedi({ trasforma: (l) => conMovimentoModificato(l, originale.id, campi, oggi), controlla: uguale(originale.id), mese });
  };

  const onElimina = () => {
    const nome = libro.vociVariabili.find((v) => v.id === originale.voce)?.nome ?? '';
    if (!confirm(`Eliminare ${nome} del ${dataIt(originale.data)} di ${euroConSegno(originale.importo)}?`)) return;
    chiedi({
      trasforma: (l) => senzaMovimento(l, originale.id, oggi),
      controlla: (l) => !l.movimenti.some((m) => m.id === originale.id),
      mese: meseDi(originale.data),
    });
  };

  return html`
    <main class="schermata">
      ${inAttesa && html`<${PrimoBackup} dati=${dati} indietro="Torna al movimento" onAnnulla=${() => setInAttesa(null)}
        onFatto=${() => { const a = inAttesa; setInAttesa(null); salva(a); }} />`}
      <div style=${inAttesa ? 'display:none' : 'display:contents'}>
        <${ModuloSpesa} libro=${libro} modo=${rimborso ? 'rimborso' : 'modifica'} originale=${originale}
          occupato=${occupato} errore=${errore} onSalva=${onSalva} onElimina=${rimborso ? null : onElimina} />
        <a class="tasto secondario tasto-link" href=${`#movimenti/${meseDi(originale?.data ?? oggi)}`}>Annulla</a>
      </div>
    </main>`;
}
