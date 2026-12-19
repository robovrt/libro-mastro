// Importa movimenti (SPEC §2.28): file esportato dall'app della banca o di pagamento → proposte riga per riga → conferma.
// Schermata #importa (o #importa/<idConto>, dal dettaglio di un conto in Patrimonio).
import { html, useState, useEffect } from '../vendor/preact-htm.js';
import { leggiDati } from '../dati/archivio.js';
import { oggiLocale } from '../dati/importazione.js';
import { proponiImport, conImport, contaProposte } from '../engine/estratti.js';
import { estrattoDaFile } from '../excel/estratti.js';
import { contiPersonali, contoPredefinito } from '../engine/spesa.js';
import { TIPI, nomeTipo } from '../engine/entrate.js';
import { formattaEuro as euro } from '../engine/soldi.js';
import { nomeMese } from '../engine/calendario.js';
import { useSalva } from './abbonamenti.js';
import { testoErrore } from '../engine/errori.js';

const dataIt = (iso) => `${Number(iso.slice(8, 10))}/${Number(iso.slice(5, 7))}`;
const conSegno = (x) => `${x > 0 ? '+' : '−'}${euro(Math.abs(x))}`;
const DA_MOSTRARE = (a) => !['registrata', 'importata', 'fuori'].includes(a);

/** Le scelte possibili per una riga: dipendono dal segno e da cosa l'app ha riconosciuto. */
function azioni(r) {
  const p = r.proposta;
  const extra = p.azione === 'correggi' ? [['correggi', `Correggi la spesa da ${euro(p.vecchio)}`]]
    : p.azione === 'arrivata' ? [['arrivata', `Arrivata: ${nomeTipo(p.tipo).toLowerCase()} di ${nomeMese(p.mese).toLowerCase()}`]] : [];
  return [...extra, ...(r.importo < 0
    ? [['spesa', 'Spesa'], ['trasferimento', 'Trasferimento verso…'], ['salta', 'Salta']]
    : [['entrata', 'Entrata'], ['rimborso', 'Rimborso di una spesa'], ['trasferimento', 'Trasferimento da…'], ['salta', 'Salta']])];
}

function Riga({ r, s, libro, conto, onCambia }) {
  const voci = [...libro.vociVariabili].sort((x, y) => x.nome.localeCompare(y.nome, 'it'));
  const altri = contiPersonali(libro).filter((k) => k.id !== conto);
  const p = r.proposta;
  const cambia = (x) => onCambia({ ...s, ...x });
  return html`<div class="fissa-conto riga-import">
    <div class="riga"><span class="nome">${dataIt(r.data)} · ${r.descrizione}</span><span class=${`tnum ${r.importo > 0 ? 'pos' : ''}`}>${conSegno(r.importo)}</span></div>
    ${p.prima && s.azione === 'salta' && html`<p class="sec">Prima dell'ultimo import del file: di solito è già nei saldi.</p>`}
    ${p.imparata && s.azione === p.azione && html`<p class="sec">Come l'ultima volta.</p>`}
    <div class="tasti">
      <select class="campo" aria-label="Cosa fare" value=${s.azione} onChange=${(ev) => {
        const azione = ev.currentTarget.value;
        cambia(azione === p.azione ? { ...p } : { azione, voce: s.voce ?? null, tipo: s.tipo ?? 'extra', conto: s.conto ?? null });
      }}>${azioni(r).map(([id, nome]) => html`<option value=${id}>${nome}</option>`)}</select>
      ${(s.azione === 'spesa' || s.azione === 'rimborso') && html`<select class="campo" aria-label="Voce" value=${s.voce ?? ''} onChange=${(ev) => cambia({ voce: ev.currentTarget.value || null })}>
        <option value="">Scegli la voce…</option>${voci.map((v) => html`<option value=${v.id}>${v.nome}</option>`)}</select>`}
      ${s.azione === 'entrata' && html`<select class="campo" aria-label="Tipo di entrata" value=${s.tipo ?? 'extra'} onChange=${(ev) => cambia({ tipo: ev.currentTarget.value })}>
        ${TIPI.map((t) => html`<option value=${t.id}>${t.nome}</option>`)}</select>`}
      ${s.azione === 'trasferimento' && html`<select class="campo" aria-label="Altro conto" value=${s.conto ?? ''} onChange=${(ev) => cambia({ conto: ev.currentTarget.value || null })}>
        <option value="">Scegli il conto…</option>${altri.map((k) => html`<option value=${k.id}>${k.nome}</option>`)}</select>`}
    </div>
  </div>`;
}

const completa = (s) => !((s.azione === 'spesa' || s.azione === 'rimborso') && !s.voce) && !(s.azione === 'trasferimento' && !s.conto);

export function Importa({ arg }) {
  const [dati, setDati] = useState(null);
  const carica = () => leggiDati().then(setDati, (e) => s.setErrore(testoErrore(e)));
  const s = useSalva(carica);
  useEffect(() => { carica(); }, []);
  const [conto, setConto] = useState(null);
  const [file, setFile] = useState(null);            // { nome, estratto }
  const [scelte, setScelte] = useState(null);
  const [leggendo, setLeggendo] = useState(false);
  if (!dati) return html`<main class="schermata"><p class="sec">${s.errore ?? 'Caricamento…'}</p></main>`;
  const { libro } = dati;
  if (!libro) return html`<main class="schermata"><section class="card"><p>Importa prima il file Excel.</p><a class="tasto tasto-link" href="#impostazioni">Vai a Impostazioni → Dati</a></section></main>`;
  if (s.inAttesa) return s.backup(dati, 'Torna all\'import');
  const conti = contiPersonali(libro);
  const idConto = conto ?? (conti.some((k) => k.id === arg) ? arg : contoPredefinito(libro));
  const oggi = oggiLocale();
  let proposte = null, erroreProposte = null;
  if (file) { try { proposte = proponiImport(libro, idConto, file.estratto); } catch (e) { erroreProposte = testoErrore(e); } }
  const scelteAttuali = proposte ? proposte.map((r, i) => scelte?.[i] ?? r.proposta) : [];
  const n = proposte ? contaProposte(proposte) : null;
  const daFare = proposte ? proposte.map((r, i) => [r, i]).filter(([r]) => DA_MOSTRARE(r.proposta.azione)) : [];
  const pronte = daFare.every(([, i]) => completa(scelteAttuali[i]));
  const cheCrea = daFare.filter(([, i]) => scelteAttuali[i].azione !== 'salta').length;
  const ultimoSaldo = file?.estratto.righe.find((r) => r.saldo != null) ?? null;

  const scegli = async (ev) => {
    const f = ev.currentTarget.files?.[0];
    ev.currentTarget.value = '';
    if (!f) return;
    setLeggendo(true); s.setErrore(null); setFile(null); setScelte(null);
    try { setFile({ nome: f.name, estratto: estrattoDaFile(await f.arrayBuffer(), f.name) }); } catch (e) { s.setErrore(testoErrore(e)); } finally { setLeggendo(false); }
  };
  const conferma = () => s.chiedi(libro, (l) => conImport(l, idConto, proponiImport(l, idConto, file.estratto), scelteAttuali, oggi).libro,
    `#patrimonio/${encodeURIComponent(idConto)}`);

  return html`<main class="schermata">
    ${s.messaggi}
    <section class="card">
      <p class="lbl">Importa movimenti</p>
      <p class="sec">Esporta i movimenti dall'app della banca o di pagamento (Excel o CSV, non PDF) e sceglilo qui. Le spese già registrate vengono riconosciute e saltate.</p>
      <label class="campo-etichetta">Conto del file<select class="campo" value=${idConto} onChange=${(ev) => { setConto(ev.currentTarget.value); setScelte(null); }}>
        ${conti.map((k) => html`<option value=${k.id}>${k.nome}</option>`)}</select></label>
      <label class=${`tasto ${file ? 'secondario' : ''} tasto-link`}>${leggendo ? 'Un momento…' : file ? 'Scegli un altro file' : 'Scegli il file'}
        <input type="file" class="nascosto" accept=".xlsx,.xls,.csv,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange=${scegli} /></label>
      ${file && html`<p class="sec">${file.nome}</p>`}
    </section>
    ${erroreProposte && html`<p class="avviso-errore" role="status">${erroreProposte}</p>`}
    ${proposte && html`<section class="card">
      <p class="lbl">Nel file</p>
      <div class="riga totale"><span>Movimenti nel file</span><span class="tnum">${n.totale}</span></div>
      <div class="riga"><span>Già registrati</span><span class="tnum">${n.registrate}</span></div>
      ${n.importate > 0 && html`<div class="riga"><span>Già importati</span><span class="tnum">${n.importate}</span></div>`}
      ${n.fuori > 0 && html`<div class="riga"><span>Fuori dal libro</span><span class="tnum">${n.fuori}</span></div>`}
      <div class="riga"><span>Da decidere</span><span class="tnum">${n.daDecidere}</span></div>
      ${file.estratto.scartate > 0 && html`<p class="sec">${file.estratto.scartate} ${file.estratto.scartate === 1 ? 'riga esclusa' : 'righe escluse'} (annullate, in altra valuta o di altri prodotti).</p>`}
    </section>
    ${daFare.length > 0 && html`<section class="card">
      <p class="lbl">Da decidere</p>
      ${daFare.map(([r, i]) => html`<${Riga} key=${r.impronta} r=${r} s=${scelteAttuali[i]} libro=${libro} conto=${idConto}
        onCambia=${(x) => { const nuove = [...scelteAttuali]; nuove[i] = x; setScelte(nuove); }} />`)}
    </section>`}
    ${n.registrate > 0 && html`<details class="card"><summary class="lbl">Già registrati (${n.registrate})</summary>
      ${proposte.filter((r) => r.proposta.azione === 'registrata').map((r) => html`<div class="riga voce-conto"><span>${dataIt(r.data)} · ${r.descrizione}</span><span class="tnum sec">${conSegno(r.importo)}</span></div>`)}
    </details>`}
    ${ultimoSaldo && html`<p class="sec">Nel file il saldo dopo l'ultimo movimento è ${euro(ultimoSaldo.saldo)}: dopo l'import puoi confrontarlo con «Saldo reale».</p>`}
    <button type="button" class="tasto" disabled=${s.occupato || !pronte || daFare.length === 0} onClick=${conferma}>
      ${!pronte ? 'Scegli voce o conto dove manca' : daFare.length === 0 ? 'Niente di nuovo da importare' : cheCrea === 0 ? 'Conferma (niente da registrare)' : `Conferma: ${cheCrea} ${cheCrea === 1 ? 'registrazione' : 'registrazioni'}`}</button>`}
  </main>`;
}
