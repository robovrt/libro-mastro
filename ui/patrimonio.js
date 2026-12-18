// Patrimonio (SPEC §2.14, §2.6, D13): quadratura di oggi col ponte, saldi attesi per conto, saldo reale,
// fisse pagate senza conto ed entrate inserite a mano. Investimenti e storico del patrimonio arrivano alla 0.8.1.
import { html, useState, useEffect } from '../vendor/preact-htm.js';
import { leggiDati, aggiornaLibro, proteggiDati } from '../dati/archivio.js';
import { oggiLocale } from '../dati/importazione.js';
import { calcolaLibro } from '../engine/cashflow.js';
import {
  saldiConti, quadraturaOggi, conSaldoReale, senzaUltimoSaldoReale, storicoSaldi, fissePagateSenzaConto, conContoFissa,
} from '../engine/conti.js';
import { ultimeEntrate, nomeTipo, entrateDaSegnare, conEntrataArrivata } from '../engine/entrate.js';
import { haModificheManuali } from '../engine/buste.js';
import { contiPersonali, contoPredefinito, premiTasto, importoDaTesto } from '../engine/spesa.js';
import { nomeMese } from '../engine/calendario.js';
import { formattaEuro as euro } from '../engine/soldi.js';
import { PrimoBackup, TASTI, dataIt, euroConSegno } from './spesa.js';
import { Errore, testoErrore, GENERICO } from '../engine/errori.js';

const minuscolo = (ym) => nomeMese(ym).toLowerCase();
const conSegno = (m) => (m > 0 ? `+${euro(m)}` : euroConSegno(m));
const daDove = (c) => (c.partenza.tipo === 'reale' ? `dal saldo reale del ${dataIt(c.partenza.data)}`
  : c.partenza.data ? `dal file, import del ${dataIt(c.partenza.data)}` : 'dal file');

function Quadratura({ q }) {
  if (!q) return html`<section class="card"><p class="lbl">Quadratura di oggi</p><p class="sec">Il mese di oggi non è nel libro.</p></section>`;
  return html`
    <section class="card">
      <div class="riga"><p class="lbl">Quadratura di oggi</p>
        ${q.torna ? html`<span class="badge">✓ Conti in quadratura</span>` : html`<span class="badge attenzione">Differenza: ${euro(q.differenza)}</span>`}
      </div>
      <div class="riga"><span>Σ entrate di ${minuscolo(q.chiave)}</span><span class="tnum">${euro(q.totaleEntrate)}</span></div>
      ${q.ponteEntrate !== 0 && html`<div class="riga"><span>Entrate già arrivate per ${minuscolo(q.meseDopo)}</span><span class="tnum pos">+${euro(q.ponteEntrate)}</span></div>`}
      ${q.ponteFisse !== 0 && html`<div class="riga"><span>Fisse di ${minuscolo(q.meseDopo)} già pagate</span><span class="tnum">−${euro(q.ponteFisse)}</span></div>`}
      <div class="riga"><span>Uscite fisse eseguite</span><span class="tnum">−${euro(q.eseguite)}</span></div>
      <div class="riga"><span>Spese variabili</span><span class="tnum">−${euro(q.variabili)}</span></div>
      <div class="riga totale"><span>Σ saldi attesi dei conti</span><span class="tnum">${euro(q.totaleSaldi)}</span></div>
    </section>`;
}

/** Tastierino del saldo reale, con il segno per le carte (§2.14). */
function SaldoReale({ conto, occupato, onSalva, onAnnulla }) {
  const [testo, setTesto] = useState('');
  const [negativo, setNegativo] = useState(conto.atteso < 0);
  const saldo = (negativo ? -1 : 1) * importoDaTesto(testo);
  return html`
    <section class="card importo-spesa">
      <p class="lbl">Saldo reale di oggi</p>
      <p>${conto.nome}</p>
      <p class=${`grande tnum ${negativo ? 'neg' : ''}`}>${negativo ? '−' : ''}${testo || '0'} €</p>
      <p class="sec">Atteso <span class="tnum">${euro(conto.atteso)}</span>${testo !== '' ? html` · differenza <strong class="tnum">${conSegno(saldo - conto.atteso)}</strong>` : ''}</p>
    </section>
    <div class="scelte" role="radiogroup" aria-label="Segno del saldo" style="grid-template-columns:repeat(2,minmax(0,1fr))">
      ${[[false, 'Positivo'], [true, 'Negativo']].map(([n, nome]) => html`
        <button type="button" role="radio" aria-checked=${negativo === n} class=${negativo === n ? 'attiva' : ''} onClick=${() => setNegativo(n)}>${nome}</button>`)}
    </div>
    <section class="tastierino" aria-label="Tastierino">
      ${TASTI.map((t) => html`<button type="button" aria-label=${t === '⌫' ? 'Cancella' : t} onClick=${() => setTesto((s) => premiTasto(s, t))}>${t}</button>`)}
    </section>
    <div class="tasti">
      <button type="button" class="tasto secondario" disabled=${occupato} onClick=${onAnnulla}>Annulla</button>
      <button type="button" class="tasto" disabled=${occupato || testo === ''} onClick=${() => onSalva(saldo)}>Salva ${testo === '' ? '' : euroConSegno(saldo)}</button>
    </div>`;
}

function DettaglioConto({ c, conto, occupato, onSaldo, onElimina }) {
  const storico = storicoSaldi(conto);
  return html`
    <section class="card">
      <p class="lbl">${c.nome}</p>
      <div class="riga"><span>Partenza · ${daDove(c)}</span><span class="tnum">${euro(c.partenza.saldo)}</span></div>
      ${c.voci.length === 0 ? html`<p class="sec">Nessuna registrazione con questo conto dopo la partenza.</p>`
        : c.voci.map((v) => html`<div class="riga voce-conto"><span>${dataIt(v.data)} · ${v.descrizione}</span><span class=${`tnum ${v.effetto > 0 ? 'pos' : ''}`}>${conSegno(v.effetto)}</span></div>`)}
      ${c.future > 0 && html`<p class="sec">${c.future} ${c.future === 1 ? 'registrazione con data futura conterà' : 'registrazioni con data futura conteranno'} da quel giorno.</p>`}
      <div class="riga totale"><span>Saldo atteso oggi</span><strong class=${`tnum ${c.atteso < 0 ? 'neg' : ''}`}>${euro(c.atteso)}</strong></div>
      <button type="button" class="tasto" disabled=${occupato} onClick=${onSaldo}>Saldo reale</button>
    </section>
    ${storico.length > 0 && html`
    <section class="card">
      <p class="lbl">Saldi reali</p>
      ${storico.map((r) => html`<div class="riga"><span>${dataIt(r.data)} · <span class="tnum">${euro(r.saldo)}</span></span>
        <span class=${`tnum ${r.differenza ? 'neg' : 'sec'}`}>${r.differenza === null ? '' : r.differenza === 0 ? 'nessuna differenza' : conSegno(r.differenza)}</span></div>`)}
      <button type="button" class="tasto secondario" disabled=${occupato} onClick=${onElimina}>Elimina l'ultimo saldo reale</button>
    </section>`}
    <a class="tasto secondario tasto-link" href="#patrimonio">Torna a Patrimonio</a>`;
}

function SenzaConto({ libro, fisse, occupato, onAssegna }) {
  const [scelti, setScelti] = useState({});
  if (!fisse.length) return null;
  const conti = contiPersonali(libro);
  return html`
    <section class="card">
      <p class="lbl">Pagate senza conto</p>
      <p class="sec">Fisse spuntate prima di questa versione: scegli da quale conto sono uscite, così entrano nel saldo atteso.</p>
      ${fisse.map((f) => {
        const k = `${f.chiave}/${f.voce}`, scelto = scelti[k] ?? contoPredefinito(libro);
        return html`
        <div class="fissa-conto">
          <div class="riga"><span class="nome">${f.nome} · ${minuscolo(f.chiave)}</span><span class="tnum">${euro(f.importo)}</span></div>
          <div class="tasti">
            <select class="campo" aria-label=${`Conto di ${f.nome}`} value=${scelto} onChange=${(ev) => setScelti({ ...scelti, [k]: ev.currentTarget.value })}>
              ${conti.map((c) => html`<option value=${c.id}>${c.nome}</option>`)}
            </select>
            <button type="button" class="tasto" disabled=${occupato} onClick=${() => onAssegna(f, scelto)}>Assegna</button>
          </div>
        </div>`;
      })}
    </section>`;
}

/** Entrate del file non ancora arrivate quando è stato fatto l'import: si segnano arrivate con conto e giorno (§2.13). */
function DaSegnare({ libro, oggi, occupato, onArrivata }) {
  const [scelte, setScelte] = useState({});
  const elenco = entrateDaSegnare(libro, oggi);
  if (!elenco.length) return null;
  const conti = contiPersonali(libro);
  return html`
    <section class="card">
      <p class="lbl">Entrate del file da segnare arrivate</p>
      <p class="sec">Quando arrivano sul conto, segnale: entrano nel saldo atteso e nella quadratura di oggi.</p>
      ${elenco.map((e) => {
        const s = { conto: contoPredefinito(libro), data: oggi, ...scelte[e.id] };
        const cambia = (x) => setScelte({ ...scelte, [e.id]: { ...s, ...x } });
        return html`
        <div class="fissa-conto">
          <div class="riga"><span class="nome">${nomeTipo(e.tipo)} · entrate di ${minuscolo(e.mese)}</span><span class="tnum pos">+${euro(e.importo)}</span></div>
          <div class="tasti">
            <select class="campo" aria-label=${`Conto di ${nomeTipo(e.tipo)}`} value=${s.conto} onChange=${(ev) => cambia({ conto: ev.currentTarget.value })}>
              ${conti.map((c) => html`<option value=${c.id}>${c.nome}</option>`)}
            </select>
            <input class="campo" type="date" aria-label="Giorno di arrivo" value=${s.data} max=${oggi} onInput=${(ev) => cambia({ data: ev.currentTarget.value })} />
          </div>
          <button type="button" class="tasto" disabled=${occupato} onClick=${() => onArrivata(e, s)}>Arrivata</button>
        </div>`;
      })}
    </section>`;
}

function Entrate({ libro }) {
  const elenco = ultimeEntrate(libro);
  return html`
    <section class="card">
      <div class="riga"><p class="lbl">Entrate inserite a mano</p><a class="tasto-piccolo tasto-link aggiungi" href="#entrata">+ Entrata</a></div>
      ${elenco.length === 0 ? html`<p class="sec">Nessuna. Le registri dal "+" del Mese.</p>`
        : elenco.map((e) => html`
          <a class="riga ultima" href=${`#entrata/${encodeURIComponent(e.id)}`} aria-label=${`Modifica l'entrata del ${dataIt(e.data)}`}>
            <span>${dataIt(e.data)} · ${nomeTipo(e.tipo)} · ${minuscolo(e.mese)}</span><span class="tnum pos">+${euro(e.importo)}</span>
          </a>`)}
    </section>`;
}

export function Patrimonio({ arg }) {
  const [stato, setStato] = useState({ caricamento: true });
  const [saldo, setSaldo] = useState(false);        // tastierino del saldo reale aperto
  const [inAttesa, setInAttesa] = useState(null);   // modifica in attesa della scelta sul backup (prima modifica)
  const [errore, setErrore] = useState(null);
  const [occupato, setOccupato] = useState(false);

  const carica = () => leggiDati().then((dati) => {
    if (!dati.libro) { setStato({ vuoto: true }); return; }
    const oggi = oggiLocale(), ris = calcolaLibro(dati.libro);
    setStato({ dati, libro: dati.libro, oggi, ris, conti: saldiConti(dati.libro, oggi, ris), q: quadraturaOggi(dati.libro, oggi, ris) });
  }).catch((e) => setStato({ errore: testoErrore(e) ?? GENERICO }));
  useEffect(() => { carica(); }, []);

  if (stato.caricamento) return html`<main class="schermata"><p class="sec">Caricamento…</p></main>`;
  if (stato.errore) return html`<main class="schermata"><p class="avviso-errore">${stato.errore}</p></main>`;
  if (stato.vuoto) {
    return html`<main class="schermata"><section class="card">
      <p class="lbl">Nessun dato sul telefono</p>
      <p>Importa il file Excel per vedere i conti.</p>
      <a class="tasto tasto-link" href="#impostazioni">Vai a Impostazioni → Dati</a>
    </section></main>`;
  }
  const { libro, oggi, ris, conti, q } = stato;

  /** Salva in una sola operazione, rilegge e controlla (§2.14). */
  const salva = async ({ trasforma, controlla }) => {
    setOccupato(true); setErrore(null);
    try {
      const atteso = await aggiornaLibro(trasforma);
      const { libro: riletto } = await leggiDati();
      if (!riletto || !controlla(riletto, atteso)) throw new Errore('Dopo il salvataggio la modifica non risulta: riprova.');
      await proteggiDati();
      setSaldo(false);
      await carica();
    } catch (e) { setErrore(testoErrore(e)); await carica(); } finally { setOccupato(false); }
  };
  const chiedi = (azione) => (haModificheManuali(libro) ? salva(azione) : setInAttesa(azione));
  const stessi = (f) => (a, b) => JSON.stringify(f(a)) === JSON.stringify(f(b));

  if (inAttesa) {
    return html`<main class="schermata">
      <${PrimoBackup} dati=${stato.dati} indietro="Torna a Patrimonio" onAnnulla=${() => { setInAttesa(null); carica(); }}
        onFatto=${() => { const a = inAttesa; setInAttesa(null); salva(a); }} />
    </main>`;
  }

  const c = arg ? conti.find((x) => x.id === arg) : null;
  if (arg && !c) {
    return html`<main class="schermata"><section class="card">
      <p class="avviso-errore">Conto non trovato.</p>
      <a class="tasto tasto-link" href="#patrimonio">Torna a Patrimonio</a>
    </section></main>`;
  }
  if (c) {
    const conto = libro.conti.find((k) => k.id === c.id);
    const rilevazioni = (l) => l.conti.find((k) => k.id === c.id)?.rilevazioni;
    if (saldo) {
      return html`<main class="schermata">
        <${SaldoReale} conto=${c} occupato=${occupato} onAnnulla=${() => setSaldo(false)}
          onSalva=${(v) => chiedi({ trasforma: (l) => conSaldoReale(l, c.id, v, oggi), controlla: stessi(rilevazioni) })} />
        ${errore && html`<p class="avviso-errore" role="status">${errore}</p>`}
      </main>`;
    }
    const elimina = () => {
      if (!confirm(`Eliminare il saldo reale del ${dataIt(c.partenza.data)} di ${euro(c.partenza.saldo)}?`)) return;
      chiedi({ trasforma: (l) => senzaUltimoSaldoReale(l, c.id), controlla: stessi(rilevazioni) });
    };
    return html`<main class="schermata">
      ${errore && html`<p class="avviso-errore" role="status">${errore}</p>`}
      <${DettaglioConto} c=${c} conto=${conto} occupato=${occupato} onSaldo=${() => { setErrore(null); setSaldo(true); }} onElimina=${elimina} />
    </main>`;
  }

  const assegna = (f, idConto) => chiedi({
    trasforma: (l) => conContoFissa(l, f.chiave, f.voce, idConto, oggi),
    controlla: stessi((l) => l.periodi?.[f.chiave]?.fisse?.[f.voce]),
  });

  const arrivata = (e, { conto, data }) => chiedi({
    trasforma: (l) => conEntrataArrivata(l, e.id, conto, data, oggi),
    controlla: stessi((l) => l.entrate.find((x) => x.id === e.id)),
  });

  return html`
    <main class="schermata">
      ${errore && html`<p class="avviso-errore" role="status">${errore}</p>`}
      <${Quadratura} q=${q} />
      <${DaSegnare} libro=${libro} oggi=${oggi} occupato=${occupato} onArrivata=${arrivata} />
      <section class="card">
        <p class="lbl">Conti</p>
        ${conti.map((x) => html`
          <a class="conto" href=${`#patrimonio/${encodeURIComponent(x.id)}`} aria-label=${`${x.nome}: saldo atteso ${euro(x.atteso)}. Apri`}>
            <span class="nome">${x.nome}<span class="sec">${daDove(x)}${x.voci.length ? ` · ${x.voci.length} ${x.voci.length === 1 ? 'registrazione' : 'registrazioni'} dopo` : ''}</span></span>
            <strong class=${`tnum ${x.atteso < 0 ? 'neg' : ''}`}>${euro(x.atteso)}</strong>
          </a>`)}
      </section>
      <${SenzaConto} libro=${libro} fisse=${fissePagateSenzaConto(libro, ris)} occupato=${occupato} onAssegna=${assegna} />
      <${Entrate} libro=${libro} />
      <section class="card in-arrivo">
        <p class="lbl">In arrivo · versione 0.8.1</p>
        <p>Investimenti e storico del patrimonio, da aggiornare mese per mese.</p>
      </section>
    </main>`;
}
