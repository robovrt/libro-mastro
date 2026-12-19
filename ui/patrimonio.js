// Patrimonio (SPEC §2.14, §2.6, D13): quadratura di oggi col ponte, saldi attesi per conto, saldo reale,
// fisse pagate senza conto ed entrate inserite a mano. Investimenti e storico del patrimonio arrivano alla 0.8.1.
import { html, useState, useEffect } from '../vendor/preact-htm.js';
import { leggiDati, aggiornaLibro, proteggiDati } from '../dati/archivio.js';
import { oggiLocale } from '../dati/importazione.js';
import { calcolaLibro } from '../engine/cashflow.js';
import {
  saldiConti, quadraturaOggi, conSaldoReale, senzaUltimoSaldoReale, storicoSaldi, fissePagateSenzaConto, conContoFissa, chiedeSeGiaNelSaldo,
} from '../engine/conti.js';
import { ultimeEntrate, nomeTipo, entrateDaSegnare, conEntrataArrivata } from '../engine/entrate.js';
import { haModificheManuali } from '../engine/buste.js';
import { contiPersonali, contoPredefinito, premiTasto, importoDaTesto } from '../engine/spesa.js';
import { nomeMese } from '../engine/calendario.js';
import { meseIniziale } from '../engine/mese.js';
import { riepilogoPatrimonio, conValore, CAMPI, campo } from '../engine/patrimonio.js';
import { saldoCointestato, ultimiTrasferimenti, senzaCointestato, ID_COINTESTATO } from '../engine/cointestato.js';
import { formattaEuro as euro, importoDaCampo, campoDaImporto } from '../engine/soldi.js';
import { PrimoBackup, TASTI, dataIt, euroConSegno } from './spesa.js';
import { Errore, testoErrore, GENERICO } from '../engine/errori.js';

const minuscolo = (ym) => nomeMese(ym).toLowerCase();
const conSegno = (m) => (m > 0 ? `+${euro(m)}` : euroConSegno(m));
const daDove = (c) => (c.partenza.tipo === 'reale' ? `dal saldo reale del ${dataIt(c.partenza.data)}`
  : c.nuovo ? `conto aggiunto il ${dataIt(c.partenza.data)}`
  : c.partenza.data ? `dal file, import del ${dataIt(c.partenza.data)}` : 'dal file');

function Quadratura({ q }) {
  if (!q) return html`<section class="card"><p class="lbl">Quadratura di oggi</p><p class="sec">Il mese di oggi non è nel libro.</p></section>`;
  return html`
    <section class="card">
      <div class="riga"><p class="lbl">Quadratura di oggi</p>
        ${q.torna ? html`<span class="badge">✓ I conti tornano!</span>` : html`<span class="badge attenzione">Differenza: ${euro(q.differenza)}</span>`}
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
      ${conto?.tipo !== 'cointestato' && html`<a class="tasto secondario tasto-link" href=${`#importa/${encodeURIComponent(c.id)}`}>Importa movimenti</a>`}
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

/** Conto cointestato (§7.2): totale atteso, mia parte, sua parte; oppure il tasto per attivarlo. */
function Cointestato({ c }) {
  if (!c) {
    return html`<section class="card">
      <p class="lbl">Conto cointestato</p>
      <p class="sec">Se hai un conto in comune, attivalo: i versamenti diventano trasferimenti e le spese contano solo per la tua quota.</p>
      <a class="tasto secondario tasto-link" href="#cointestato">Attiva il conto cointestato</a>
    </section>`;
  }
  return html`<section class="card">
    <p class="lbl">Conto cointestato</p>
    <a class="conto" href=${`#patrimonio/${ID_COINTESTATO}`} aria-label=${`${c.nome}: saldo totale atteso ${euro(c.atteso)}. Apri`}>
      <span class="nome">${c.nome}<span class="sec">tua parte ${euro(c.mia)} · sua ${euro(c.sua)}</span></span>
      <strong class=${`tnum ${c.atteso < 0 ? 'neg' : ''}`}>${euro(c.atteso)}</strong>
    </a>
  </section>`;
}

function DettaglioCointestato({ c, conto, occupato, onSaldo, onElimina, onAnnullaAttivazione }) {
  const storico = storicoSaldi(conto);
  return html`
    <section class="card">
      <p class="lbl">${c.nome} · attivo dal ${dataIt(c.dataApertura)}</p>
      <div class="riga"><span>Tua parte</span><strong class="tnum">${euro(c.mia)}</strong></div>
      <div class="riga"><span>Sua parte</span><span class="tnum">${euro(c.sua)}</span></div>
      <p class="sec">La tua parte entra nella quadratura del Mese; quota predefinita ${Math.round(c.quota * 100)}%.</p>
    </section>
    <section class="card">
      <p class="lbl">Saldo totale</p>
      <div class="riga"><span>Partenza · ${c.partenza.tipo === 'reale' ? `saldo reale del ${dataIt(c.partenza.data)}` : `attivazione del ${dataIt(c.partenza.data)}`}</span><span class="tnum">${euro(c.partenza.saldo)}</span></div>
      ${c.voci.length === 0 ? html`<p class="sec">Nessuna registrazione dopo la partenza.</p>`
        : c.voci.map((v) => html`<div class="riga voce-conto"><span>${dataIt(v.data)} · ${v.descrizione}</span><span class=${`tnum ${v.effetto > 0 ? 'pos' : ''}`}>${conSegno(v.effetto)}</span></div>`)}
      <div class="riga totale"><span>Saldo totale atteso oggi</span><strong class="tnum">${euro(c.atteso)}</strong></div>
      <button type="button" class="tasto" disabled=${occupato} onClick=${onSaldo}>Saldo reale (totale del conto)</button>
    </section>
    ${storico.length > 0 && html`
    <section class="card">
      <p class="lbl">Saldi reali</p>
      ${storico.map((r) => html`<div class="riga"><span>${dataIt(r.data)} · <span class="tnum">${euro(r.saldo)}</span></span>
        <span class=${`tnum ${r.differenza ? 'neg' : 'sec'}`}>${r.differenza === null ? '' : r.differenza === 0 ? 'nessuna differenza' : conSegno(r.differenza)}</span></div>`)}
      ${storico[0].differenza ? html`<p class="sec">Se il saldo non torna, controlla prima i versamenti dell'altra persona: vanno registrati come trasferimenti.</p>` : ''}
      <button type="button" class="tasto secondario" disabled=${occupato} onClick=${onElimina}>Elimina l'ultimo saldo reale</button>
    </section>`}
    <button type="button" class="tasto secondario" disabled=${occupato} onClick=${onAnnullaAttivazione}>Annulla l'attivazione</button>
    <a class="tasto secondario tasto-link" href="#patrimonio">Torna a Patrimonio</a>`;
}

function Trasferimenti({ libro }) {
  const elenco = ultimiTrasferimenti(libro);
  return html`
    <section class="card">
      <div class="riga"><p class="lbl">Trasferimenti</p><a class="tasto-piccolo tasto-link aggiungi" href="#trasferimento">+ Trasferimento</a></div>
      ${elenco.length === 0 ? html`<p class="sec">Nessuno. Spostamenti di soldi tra i tuoi conti: non sono spese.</p>`
        : elenco.slice(0, 20).map((t) => html`
          <a class="riga ultima" href=${`#trasferimento/${encodeURIComponent(t.id)}`} aria-label=${`Modifica il trasferimento del ${dataIt(t.data)}`}>
            <span>${dataIt(t.data)} · ${t.nomeDa} → ${t.nomeA}</span><span class="tnum">${euro(t.importo)}</span>
          </a>`)}
    </section>`;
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

/**
 * Entrate del file non ancora arrivate quando è stato fatto l'import, e stipendi previsti all'apertura dell'anno:
 * si segnano arrivate con conto e giorno; quelle previste anche con l'importo vero (§2.13, §2.21).
 */
function DaSegnare({ libro, oggi, occupato, onArrivata }) {
  const [scelte, setScelte] = useState({});
  const elenco = entrateDaSegnare(libro, oggi);
  if (!elenco.length) return null;
  const conti = contiPersonali(libro);
  return html`
    <section class="card">
      <p class="lbl">Entrate da segnare arrivate</p>
      <p class="sec">Quando arrivano sul conto, segnale: entrano nel saldo atteso e nella quadratura di oggi.</p>
      ${elenco.map((e) => {
        const prevista = e.origine === 'prevista';
        const s = { conto: (prevista && e.contoPrevisto) || contoPredefinito(libro), data: oggi, importo: campoDaImporto(e.importo), ...scelte[e.id] };
        const cambia = (x) => setScelte({ ...scelte, [e.id]: { ...s, ...x } });
        const importo = prevista ? importoDaCampo(s.importo) : e.importo;
        const valido = Number.isInteger(importo) && importo > 0;
        const chiede = chiedeSeGiaNelSaldo(libro, s.conto, s.data);
        const nomeConto = conti.find((c) => c.id === s.conto)?.nome ?? 'questo conto';
        const segna = (giaNelSaldo) => onArrivata(e, { ...s, importo, giaNelSaldo });
        return html`
        <div class="fissa-conto">
          <div class="riga"><span class="nome">${prevista ? `${nomeTipo(e.tipo)} previsto · ${minuscolo(e.mese)}` : `${nomeTipo(e.tipo)} · entrate di ${minuscolo(e.mese)}`}</span><span class="tnum pos">+${euro(e.importo)}</span></div>
          ${prevista && html`<label class="campo-etichetta">Importo arrivato (€)<input class="campo" type="text" inputmode="decimal" value=${s.importo} onInput=${(ev) => cambia({ importo: ev.currentTarget.value })} /></label>`}
          <div class="tasti">
            <select class="campo" aria-label=${`Conto di ${nomeTipo(e.tipo)}`} value=${s.conto} onChange=${(ev) => cambia({ conto: ev.currentTarget.value })}>
              ${conti.map((c) => html`<option value=${c.id}>${c.nome}</option>`)}
            </select>
            <input class="campo" type="date" aria-label="Giorno di arrivo" value=${s.data} max=${oggi} onInput=${(ev) => cambia({ data: ev.currentTarget.value })} />
          </div>
          ${chiede ? html`
            <div class="gia-nel-saldo" role="group" aria-label="Saldo del file">
              <p class="sec">Il file è stato importato oggi: il saldo di ${nomeConto} che c'era nel file comprende già questa entrata?</p>
              <div class="due-mesi">
                <button type="button" class="tasto" disabled=${occupato || !valido} onClick=${() => segna(true)}>Sì, è già compresa</button>
                <button type="button" class="tasto secondario" disabled=${occupato || !valido} onClick=${() => segna(false)}>No, va aggiunta</button>
              </div>
            </div>`
          : html`<button type="button" class="tasto" disabled=${occupato || !valido} onClick=${() => segna(false)}>${prevista ? 'Arrivato' : 'Arrivata'}</button>`}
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

const perc = (x) => (x == null ? '–' : `${x >= 0 ? '+' : '−'}${Math.abs(x * 100).toLocaleString('it-IT', { maximumFractionDigits: 1 })}%`);
const delta = (x) => (x == null ? '–' : conSegno(x));

/** Andamento del Σ core nei mesi del libro (solo i mesi con valori). */
function Andamento({ serie, chiave }) {
  const punti = serie.map((x, i) => [i, x.core]).filter(([, v]) => v > 0);
  if (punti.length < 2) return null;
  const max = Math.max(...punti.map(([, v]) => v)), min = Math.min(...punti.map(([, v]) => v));
  const x = (i) => 4 + i * (292 / (serie.length - 1)), y = (v) => 56 - ((v - min) / ((max - min) || 1)) * 50;
  const linea = punti.map(([i, v]) => `${x(i)},${y(v)}`).join(' ');
  const scelto = serie.findIndex((s) => s.chiave === chiave);
  const v = serie[scelto]?.core;
  return html`
    <svg class="andamento" viewBox="0 0 300 60" role="img" aria-label="Andamento del Σ core nei mesi del libro">
      <polyline points=${linea} />
      ${v > 0 && html`<circle cx=${x(scelto)} cy=${y(v)} r="4" />`}
    </svg>`;
}

/** Versamenti del periodo e valori al 1° del mese (righe 76–98), con modifica dal tastierino (§2.15). */
function Investimenti({ r, occupato, onModifica }) {
  const riga = (gruppo, c, valore) => html`
    <div class="riga valore">
      <span>${c.nome}</span>
      <button type="button" class="importo-tocca tnum" disabled=${occupato} onClick=${() => onModifica(gruppo, c.id, valore)}
        aria-label=${`${c.nome}: ${valore == null ? 'non noto' : euro(valore)}. Cambia`}>${valore == null ? '?' : euro(valore)}</button>
    </div>`;
  return html`
    <section class="card">
      <p class="lbl">Versamenti del periodo</p>
      <div class="riga"><span>ETF (dal PAC spuntato)</span><span class="tnum">${euro(r.investimenti.etf)}</span></div>
      ${CAMPI.investimenti.map((c) => riga('investimenti', c, r.investimenti[c.id]))}
      <div class="riga totale"><span>Σ patrimonio investito</span><span class="tnum">${euro(r.investimenti.totale)}</span></div>
    </section>
    <section class="card">
      <p class="lbl">Patrimonio al 1° del mese</p>
      ${CAMPI.patrimonio.filter((c) => c.id !== 'btc').map((c) => riga('patrimonio', c, r.patrimonio[c.id]))}
      <div class="riga totale"><span>Σ core</span><strong class="tnum">${euro(r.patrimonio.core)}</strong></div>
      <div class="riga"><span>Δ core</span><span class=${`tnum ${r.patrimonio.deltaCore < 0 ? 'neg' : 'pos'}`}>${delta(r.patrimonio.deltaCore)} · ${perc(r.patrimonio.deltaCorePerc)}</span></div>
      <${Andamento} serie=${r.serie} chiave=${r.chiave} />
      ${riga('patrimonio', campo('patrimonio', 'btc'), r.patrimonio.btc)}
      <div class="riga"><span>Δ BTC</span><span class=${`tnum ${r.patrimonio.deltaBtc < 0 ? 'neg' : 'pos'}`}>${delta(r.patrimonio.deltaBtc)} · ${perc(r.patrimonio.deltaBtcPerc)}</span></div>
    </section>
    <section class="card">
      <p class="lbl">Anno ${r.anno.numero}</p>
      <div class="riga"><span>Σ investito nell'anno</span><span class="tnum">${euro(r.anno.totaleInvestimenti)}</span></div>
      <div class="riga"><span>Δ core nell'anno</span><span class="tnum">${delta(r.anno.deltaCore)} · ${perc(r.anno.deltaCorePerc)}</span></div>
      <div class="riga"><span>Δ BTC nell'anno</span><span class="tnum">${delta(r.anno.deltaBtc)} · ${perc(r.anno.deltaBtcPerc)}</span></div>
    </section>`;
}

/** Tastierino per un valore di investimenti o patrimonio; "Non so (?)" solo per i versamenti. */
function ModificaValore({ m, chiave, occupato, onSalva, onAnnulla }) {
  const [testo, setTesto] = useState('');
  return html`
    <section class="card importo-spesa">
      <p class="lbl">${m.c.nome}</p>
      <p class="grande tnum">${testo || '0'} €</p>
      <p class="sec">Solo per ${minuscolo(chiave)} ${chiave.slice(0, 4)} · ora <span class="tnum">${m.attuale == null ? '?' : euro(m.attuale)}</span></p>
    </section>
    <section class="tastierino" aria-label="Tastierino">
      ${TASTI.map((t) => html`<button type="button" aria-label=${t === '⌫' ? 'Cancella' : t} onClick=${() => setTesto((x) => premiTasto(x, t))}>${t}</button>`)}
    </section>
    <div class="tasti">
      <button type="button" class="tasto secondario" disabled=${occupato} onClick=${onAnnulla}>Annulla</button>
      <button type="button" class="tasto" disabled=${occupato || testo === ''} onClick=${() => onSalva(importoDaTesto(testo))}>Salva ${testo === '' ? '' : euro(importoDaTesto(testo))}</button>
    </div>
    ${m.c.ignoto && html`<button type="button" class="tasto secondario" disabled=${occupato} onClick=${() => onSalva(null)}>Non lo so ancora (?)</button>`}`;
}

export function Patrimonio({ arg }) {
  const [stato, setStato] = useState({ caricamento: true });
  const [saldo, setSaldo] = useState(false);        // tastierino del saldo reale aperto
  const [inAttesa, setInAttesa] = useState(null);   // modifica in attesa della scelta sul backup (prima modifica)
  const [errore, setErrore] = useState(null);
  const [occupato, setOccupato] = useState(false);
  const [chiave, setChiave] = useState(null);       // mese di investimenti e patrimonio
  const [valore, setValore] = useState(null);       // { gruppo, c, attuale } in modifica

  const carica = () => leggiDati().then((dati) => {
    if (!dati.libro) { setStato({ vuoto: true }); return; }
    const oggi = oggiLocale(), ris = calcolaLibro(dati.libro);
    setStato({ dati, libro: dati.libro, oggi, ris, conti: saldiConti(dati.libro, oggi, ris), q: quadraturaOggi(dati.libro, oggi, ris), coint: saldoCointestato(dati.libro, oggi) });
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
  const { libro, oggi, ris, conti, q, coint } = stato;
  const chiaveInv = chiave ?? meseIniziale(ris, oggi);
  const inv = riepilogoPatrimonio(libro, ris, chiaveInv);

  /** Salva in una sola operazione, rilegge e controlla (§2.14). */
  const salva = async ({ trasforma, controlla }) => {
    setOccupato(true); setErrore(null);
    try {
      const atteso = await aggiornaLibro(trasforma);
      const { libro: riletto } = await leggiDati();
      if (!riletto || !controlla(riletto, atteso)) throw new Errore('Dopo il salvataggio la modifica non risulta: riprova.');
      await proteggiDati();
      setSaldo(false); setValore(null);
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

  if (arg && coint && arg === coint.id) {
    const conto = libro.conti.find((k) => k.id === coint.id);
    const rilevazioni = (l) => l.conti.find((k) => k.id === coint.id)?.rilevazioni;
    if (saldo) {
      return html`<main class="schermata">
        <${SaldoReale} conto=${coint} occupato=${occupato} onAnnulla=${() => setSaldo(false)}
          onSalva=${(v) => chiedi({ trasforma: (l) => conSaldoReale(l, coint.id, v, oggi), controlla: stessi(rilevazioni) })} />
        ${errore && html`<p class="avviso-errore" role="status">${errore}</p>`}
      </main>`;
    }
    const elimina = () => {
      if (!confirm(`Eliminare il saldo reale del ${dataIt(coint.partenza.data)} di ${euro(coint.partenza.saldo)}?`)) return;
      chiedi({ trasforma: (l) => senzaUltimoSaldoReale(l, coint.id), controlla: stessi(rilevazioni) });
    };
    const annulla = () => {
      if (!confirm('Annullare l\'attivazione del conto cointestato? Si cancella anche l\'entrata "Rientro dal cointestato".')) return;
      chiedi({ trasforma: senzaCointestato, controlla: (l) => !l.conti.some((k) => k.id === coint.id) });
    };
    return html`<main class="schermata">
      ${errore && html`<p class="avviso-errore" role="status">${errore}</p>`}
      <${DettaglioCointestato} c=${coint} conto=${conto} occupato=${occupato} onSaldo=${() => { setErrore(null); setSaldo(true); }}
        onElimina=${elimina} onAnnullaAttivazione=${annulla} />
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

  if (valore) {
    return html`<main class="schermata">
      <${ModificaValore} m=${valore} chiave=${chiaveInv} occupato=${occupato} onAnnulla=${() => setValore(null)}
        onSalva=${(v) => chiedi({
          trasforma: (l) => conValore(l, chiaveInv, valore.gruppo, valore.c.id, v, oggi),
          controlla: stessi((l) => l.periodi?.[chiaveInv]),
        })} />
      ${errore && html`<p class="avviso-errore" role="status">${errore}</p>`}
    </main>`;
  }

  const assegna = (f, idConto) => chiedi({
    trasforma: (l) => conContoFissa(l, f.chiave, f.voce, idConto, oggi),
    controlla: stessi((l) => l.periodi?.[f.chiave]?.fisse?.[f.voce]),
  });

  const arrivata = (e, { conto, data, importo, giaNelSaldo }) => chiedi({
    trasforma: (l) => conEntrataArrivata(l, e.id, conto, data, oggi, importo, { giaNelSaldo }),
    controlla: stessi((l) => l.entrate.find((x) => x.id === e.id)),
  });

  return html`
    <main class="schermata">
      ${errore && html`<p class="avviso-errore" role="status">${errore}</p>`}
      <${Quadratura} q=${q} />
      <${DaSegnare} libro=${libro} oggi=${oggi} occupato=${occupato} onArrivata=${arrivata} />
      <section class="card">
        <div class="riga"><p class="lbl">Conti</p><a class="tasto-piccolo tasto-link aggiungi" href="#importa">Importa movimenti</a></div>
        ${conti.map((x) => html`
          <a class="conto" href=${`#patrimonio/${encodeURIComponent(x.id)}`} aria-label=${`${x.nome}: saldo atteso ${euro(x.atteso)}. Apri`}>
            <span class="nome">${x.nome}<span class="sec">${daDove(x)}${x.voci.length ? ` · ${x.voci.length} ${x.voci.length === 1 ? 'registrazione' : 'registrazioni'} dopo` : ''}</span></span>
            <strong class=${`tnum ${x.atteso < 0 ? 'neg' : ''}`}>${euro(x.atteso)}</strong>
          </a>`)}
      </section>
      <${Cointestato} c=${coint} />
      <${Trasferimenti} libro=${libro} />
      <${SenzaConto} libro=${libro} fisse=${fissePagateSenzaConto(libro, ris)} occupato=${occupato} onAssegna=${assegna} />
      <${Entrate} libro=${libro} />
      <h2 class="titolo-sezione">Investimenti e patrimonio</h2>
      <a class="tasto secondario tasto-link" href="#cedolini">Cedolini: importa e consulta</a>
      <nav class="naviga-mese" aria-label="Cambia mese">
        <button type="button" aria-label="Mese precedente" disabled=${!inv.precedente} onClick=${() => setChiave(inv.precedente)}>‹</button>
        <p><strong>${nomeMese(inv.chiave)} ${inv.chiave.slice(0, 4)}</strong>${inv.modificata ? html`<br />modificato il ${dataIt(inv.modificata)}` : ''}</p>
        <button type="button" aria-label="Mese successivo" disabled=${!inv.successivo} onClick=${() => setChiave(inv.successivo)}>›</button>
      </nav>
      <${Investimenti} r=${inv} occupato=${occupato}
        onModifica=${(gruppo, id, attuale) => { setErrore(null); setValore({ gruppo, c: campo(gruppo, id), attuale }); }} />
    </main>`;
}
