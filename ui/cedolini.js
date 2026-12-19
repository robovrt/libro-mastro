// Cedolini (SPEC §2.33): importa il PDF del cedolino, controlla stipendio, fondo pensione e buoni pasto, storico per anno.
// Schermata #cedolini, da Patrimonio (Investimenti e patrimonio).
import { html, useState, useEffect } from '../vendor/preact-htm.js';
import { leggiDati } from '../dati/archivio.js';
import { oggiLocale } from '../dati/importazione.js';
import { testoPdf } from '../dati/pdf.js';
import {
  datiCedolino, conCedolino, senzaCedolino, cedolinoUguale, confrontoStipendio, confrontoBuoni, riepilogoCedolini,
  valoreBuono, conValoreBuono,
} from '../engine/cedolino.js';
import { periodiDi, nomeMese, giorniDelMese } from '../engine/calendario.js';
import { mesiPerData } from '../engine/entrate.js';
import { contiPersonali } from '../engine/spesa.js';
import { formattaEuro as euro, importoDaCampo, campoDaImporto } from '../engine/soldi.js';
import { useSalva } from './abbonamenti.js';
import { Errore, testoErrore } from '../engine/errori.js';

const meseAnno = (ym) => `${nomeMese(ym)} ${ym.slice(0, 4)}`;
const perc = (x) => `${x.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
const riga = (t, v, cls = '') => html`<div class="riga"><span>${t}</span><span class=${`tnum ${cls}`}>${v}</span></div>`;

export function Cedolini() {
  const [dati, setDati] = useState(null);
  const carica = () => leggiDati().then(setDati, (e) => s.setErrore(testoErrore(e)));
  const s = useSalva(carica);
  useEffect(() => { carica(); }, []);
  const [letto, setLetto] = useState(null);          // dati del cedolino appena letto
  const [leggendo, setLeggendo] = useState(false);
  const [investimenti, setInvestimenti] = useState(true);
  const [buoni, setBuoni] = useState({ registra: true, valore: null, conto: null });
  if (!dati) return html`<main class="schermata"><p class="sec">${s.errore ?? 'Caricamento…'}</p></main>`;
  const { libro } = dati;
  if (!libro) return html`<main class="schermata"><section class="card"><p>Importa prima il file Excel.</p><a class="tasto tasto-link" href="#impostazioni">Vai a Impostazioni → Dati</a></section></main>`;
  if (s.inAttesa) return s.backup(dati, 'Torna ai cedolini');
  const oggi = oggiLocale();

  const leggi = async (ev) => {
    const f = ev.currentTarget.files?.[0];
    ev.currentTarget.value = '';
    if (!f) return;
    setLeggendo(true); setLetto(null); s.setErrore(null);
    try {
      const d = datiCedolino(await testoPdf(await f.arrayBuffer()));
      if (!d.mese || !d.netto) throw new Errore('In questo PDF non trovo il mese e il netto del cedolino.');
      setLetto(d); setInvestimenti(true); setBuoni({ registra: true, valore: null, conto: null });
    } catch (e) { s.setErrore(testoErrore(e)); } finally { setLeggendo(false); }
  };

  let scheda = null;
  if (letto) {
    const doppio = cedolinoUguale(libro, letto);
    const nelLibro = periodiDi(libro).some((p) => p.chiave === letto.mese);
    const st = confrontoStipendio(libro, letto);
    const valore = buoni.valore != null ? importoDaCampo(buoni.valore) : valoreBuono(libro);
    const bu = confrontoBuoni(libro, letto, valore);
    const contoBuoni = buoni.conto ?? bu.conto;
    // giorno dell'entrata dei buoni: oggi se il mese del cedolino lo permette, altrimenti l'ultimo giorno di quel mese
    const giornoBuoni = mesiPerData(libro, oggi).includes(letto.mese) ? oggi : giorniDelMese(letto.mese).at(-1);
    const buoniPossibili = mesiPerData(libro, giornoBuoni).includes(letto.mese);
    const registraBuoni = buoniPossibili && !!letto.buoni && !bu.uguale && buoni.registra && Number.isInteger(valore) && valore > 0;
    const fondo = letto.fondoDip || letto.fondoDatore;
    const salva = () => s.chiedi(libro, (l) => {
      let x = conCedolino(l, letto, { oggi, investimenti: investimenti && nelLibro, buoni: registraBuoni ? { valore, conto: contoBuoni, data: giornoBuoni } : null });
      if (letto.buoni && Number.isInteger(valore) && valore > 0 && valore !== valoreBuono(l)) x = conValoreBuono(x, valore);
      return x;
    }, null, `Cedolino di ${meseAnno(letto.mese).toLowerCase()} salvato.`);
    scheda = html`<section class="card">
      <p class="lbl">Cedolino di ${meseAnno(letto.mese).toLowerCase()}</p>
      ${doppio && html`<p class="avviso-ok">✓ Questo cedolino è salvato.</p>`}
      ${riga('Netto in busta', euro(letto.netto), 'pos')}
      ${letto.lordo != null && riga('Lordo', euro(letto.lordo))}
      ${letto.ritenute != null && riga('Trattenute', `−${euro(letto.ritenute)}`)}
      ${letto.irpef != null && riga('di cui IRPEF', euro(letto.irpef), 'sec')}
      ${letto.previdenza != null && riga('di cui previdenza', euro(letto.previdenza), 'sec')}
      <p class=${st.uguale ? 'avviso-ok' : 'avviso-attenzione'}>${st.uguale ? `✓ Lo stipendio delle entrate di ${nomeMese(letto.mese).toLowerCase()} è giusto.`
        : st.stipendi.length ? `Lo stipendio delle entrate di ${nomeMese(letto.mese).toLowerCase()} nel libro è ${st.stipendi.map((x) => euro(x.importo)).join(' + ')}: il netto è ${euro(letto.netto)}.`
          : `Nelle entrate di ${nomeMese(letto.mese).toLowerCase()} non c'è ancora uno stipendio.`}</p>

      ${fondo && html`<p class="lbl">Fondo pensione</p>
        ${riga(`Tuo${letto.aliquotaDip != null ? ` (${perc(letto.aliquotaDip)})` : ''}`, euro(letto.fondoDip ?? 0))}
        ${letto.fondoDipMese != null && letto.fondoDip !== letto.fondoDipMese && html`<p class="sec">Compresi ${euro(letto.fondoDip - letto.fondoDipMese)} di arretrati di altri mesi.</p>`}
        ${riga(`Dell'ente${letto.aliquotaDatore != null ? ` (${perc(letto.aliquotaDatore)})` : ''}`, euro(letto.fondoDatore ?? 0))}
        ${letto.imponibileFondo != null && riga('Sulla retribuzione utile di', euro(letto.imponibileFondo), 'sec')}
        ${letto.fondoOk === true && html`<p class="avviso-ok">✓ Il contributo del mese corrisponde alla percentuale.</p>`}
        ${letto.fondoOk === false && html`<p class="avviso-attenzione">Il contributo del mese (${euro(letto.fondoDipMese)}) non è il ${perc(letto.aliquotaDip)} della retribuzione utile (${euro(letto.fondoAtteso)}): chiedi all'ufficio stipendi.</p>`}
        ${nelLibro ? html`<label class="spunta"><input type="checkbox" checked=${investimenti} onChange=${(ev) => setInvestimenti(ev.currentTarget.checked)} />
          <span>Scrivi fondo pensione e contributo dell'ente negli investimenti di ${nomeMese(letto.mese).toLowerCase()}</span></label>`
          : html`<p class="sec">Il mese non è nel libro: il cedolino resta solo nello storico.</p>`}`}

      ${letto.buoni > 0 && html`<p class="lbl">Buoni pasto</p>
        ${riga('Buoni nel cedolino', String(letto.buoni))}
        ${!buoniPossibili ? html`<p class="sec">Il mese non è nel libro: i buoni restano solo nello storico.</p>` : bu.uguale ? html`<p class="avviso-ok">✓ Nelle entrate di ${nomeMese(letto.mese).toLowerCase()} ci sono già ${euro(bu.atteso)} di buoni pasto.</p>` : html`
          <div class="tasti">
            <label class="campo-etichetta">Valore di un buono (€)<input class="campo" type="text" inputmode="decimal" placeholder="es. 7"
              value=${buoni.valore ?? campoDaImporto(valoreBuono(libro))} onInput=${(ev) => setBuoni({ ...buoni, valore: ev.currentTarget.value })} /></label>
            <label class="campo-etichetta">Conto<select class="campo" value=${contoBuoni} onChange=${(ev) => setBuoni({ ...buoni, conto: ev.currentTarget.value })}>
              ${contiPersonali(libro).map((k) => html`<option value=${k.id}>${k.nome}</option>`)}</select></label>
          </div>
          ${bu.entrate.length > 0 && html`<p class="sec">Nelle entrate del mese ci sono già ${bu.entrate.map((x) => euro(x.importo)).join(' + ')} di buoni pasto.</p>`}
          <label class="spunta"><input type="checkbox" checked=${buoni.registra} onChange=${(ev) => setBuoni({ ...buoni, registra: ev.currentTarget.checked })} />
            <span>Registra l'entrata: ${letto.buoni} × ${Number.isInteger(valore) && valore > 0 ? euro(valore) : '…'} = ${Number.isInteger(valore) && valore > 0 ? euro(letto.buoni * valore) : '…'}</span></label>`}`}
      ${!doppio && html`<button type="button" class="tasto" disabled=${s.occupato || (buoniPossibili && letto.buoni > 0 && !bu.uguale && buoni.registra && !(Number.isInteger(valore) && valore > 0))} onClick=${salva}>Salva il cedolino</button>`}
      <button type="button" class="tasto secondario" onClick=${() => setLetto(null)}>${doppio ? 'Chiudi' : 'Annulla'}</button>
    </section>`;
  }

  const anni = riepilogoCedolini(libro);
  return html`<main class="schermata">
    ${s.messaggi}
    <section class="card">
      <p class="lbl">Importa un cedolino</p>
      <p class="sec">Scegli il PDF del cedolino: l'app legge netto, trattenute, fondo pensione e buoni pasto, li confronta con il libro e li salva.</p>
      <label class=${`tasto ${letto ? 'secondario' : ''} tasto-link`}>${leggendo ? 'Leggo il PDF…' : 'Scegli il PDF del cedolino'}
        <input type="file" class="nascosto" accept="application/pdf,.pdf" onChange=${leggi} /></label>
    </section>
    ${scheda}
    ${anni.length === 0 && !letto && html`<p class="sec">Nessun cedolino salvato.</p>`}
    ${anni.map((a) => html`<section class="card">
      <p class="lbl">${a.anno}</p>
      ${riga('Netto', euro(a.totali.netto), 'pos')}
      ${riga('Lordo', euro(a.totali.lordo))}
      ${riga('IRPEF', euro(a.totali.irpef))}
      ${riga('Previdenza', euro(a.totali.previdenza))}
      ${riga('Fondo pensione (tuo + ente)', `${euro(a.totali.fondoDip)} + ${euro(a.totali.fondoDatore)}`)}
      ${a.cedolini.map((c) => html`<div class="riga voce-conto">
        <span>${nomeMese(c.mese)}${c.aliquotaDip != null ? ` · fondo ${perc(c.aliquotaDip)}` : ''}</span>
        <span class="destra-riga"><span class="tnum">${euro(c.netto)}</span>
          <button type="button" class="tasto-x" aria-label=${`Elimina il cedolino di ${nomeMese(c.mese)}`} disabled=${s.occupato}
            onClick=${() => confirm(`Eliminare il cedolino di ${meseAnno(c.mese).toLowerCase()}? Gli investimenti del mese restano come sono.`)
              && s.chiedi(libro, (l) => senzaCedolino(l, c.id), null, 'Cedolino eliminato.')}>×</button></span>
      </div>`)}
    </section>`)}
  </main>`;
}
