// Attivazione del conto cointestato (SPEC §7.3 punto 2, §2.16): saldo reale totale di oggi, mia parte, quota predefinita,
// voce usata finora per il giroconto. Registra il rientro della mia parte nel periodo di oggi.
import { html, useState, useEffect } from '../vendor/preact-htm.js';
import { leggiDati, aggiornaLibro, proteggiDati } from '../dati/archivio.js';
import { oggiLocale } from '../dati/importazione.js';
import { conCointestato, ID_COINTESTATO } from '../engine/cointestato.js';
import { contoCointestato } from '../engine/spesa.js';
import { haModificheManuali } from '../engine/buste.js';
import { daEuro, formattaEuro } from '../engine/soldi.js';
import { PrimoBackup } from './spesa.js';
import { Errore, testoErrore } from '../engine/errori.js';

const euroDaCampo = (t) => (String(t).trim() === '' ? NaN : daEuro(String(t).replace(/\./g, '').replace(',', '.')));

export function AttivaCointestato() {
  const [dati, setDati] = useState(null);
  const [errore, setErrore] = useState(null);
  const [occupato, setOccupato] = useState(false);
  const [inAttesa, setInAttesa] = useState(null);
  const [nome, setNome] = useState('Conto cointestato');
  const [totale, setTotale] = useState('');
  const [mia, setMia] = useState('');
  const [quota, setQuota] = useState(50);
  const [giroconto, setGiroconto] = useState('');
  useEffect(() => { leggiDati().then(setDati, (e) => setErrore(testoErrore(e))); }, []);
  if (!dati) return html`<main class="schermata"><p class="sec">${errore ?? 'Caricamento…'}</p></main>`;
  const { libro } = dati;
  if (!libro) return html`<main class="schermata"><section class="card"><p class="lbl">Nessun dato sul telefono</p></section></main>`;
  if (contoCointestato(libro)) {
    return html`<main class="schermata"><section class="card"><p>Il conto cointestato è già attivo.</p>
      <a class="tasto tasto-link" href=${`#patrimonio/${ID_COINTESTATO}`}>Apri il cointestato</a></section></main>`;
  }
  const oggi = oggiLocale();
  const t = euroDaCampo(totale);
  const proposta = Number.isFinite(t) ? Math.round(t * quota / 100) : NaN;
  const m = mia === '' ? proposta : euroDaCampo(mia);
  const campi = { nome, saldoTotale: t, mia: m, quota: quota / 100, voceGiroconto: giroconto || null };
  let problema = null;
  try { conCointestato(libro, campi, oggi); } catch (e) { problema = testoErrore(e); }

  const salva = async () => {
    setOccupato(true); setErrore(null);
    try {
      await aggiornaLibro((l) => conCointestato(l, campi, oggi));
      const { libro: riletto } = await leggiDati();
      if (!contoCointestato(riletto ?? { conti: [] })) throw new Errore('Dopo il salvataggio il conto non risulta: riprova.');
      await proteggiDati();
      location.hash = `#patrimonio/${ID_COINTESTATO}`;
    } catch (e) { setErrore(testoErrore(e)); } finally { setOccupato(false); }
  };
  const premi = () => (haModificheManuali(libro) ? salva() : setInAttesa(true));
  if (inAttesa) {
    return html`<main class="schermata"><${PrimoBackup} dati=${dati} indietro="Torna all'attivazione" onAnnulla=${() => setInAttesa(null)}
      onFatto=${() => { setInAttesa(null); salva(); }} /></main>`;
  }
  return html`
    <main class="schermata">
      <section class="card">
        <p class="lbl">Come funziona</p>
        <p class="sec">Sul cointestato i tuoi versamenti diventano trasferimenti (non spese), le spese contano solo per la tua quota e si registrano anche i versamenti dell'altra persona. All'attivazione la tua parte del saldo torna disponibile con un'entrata "Rientro dal cointestato" nel mese di oggi, perché nei mesi passati i giroconti erano già contati come spese.</p>
      </section>
      <section class="card">
        <label class="campo-etichetta">Nome del conto
          <input class="campo" type="text" value=${nome} maxlength="60" onInput=${(ev) => setNome(ev.currentTarget.value)} /></label>
        <label class="campo-etichetta">Saldo reale totale di oggi (€)
          <input class="campo" type="text" inputmode="decimal" placeholder="es. 80,00" value=${totale} onInput=${(ev) => setTotale(ev.currentTarget.value)} /></label>
        <label class="campo-etichetta">Tua quota predefinita delle spese (%)
          <input class="campo" type="number" inputmode="numeric" min="1" max="100" value=${quota} onInput=${(ev) => setQuota(Math.min(100, Math.max(1, Number(ev.currentTarget.value) || 50)))} /></label>
        <label class="campo-etichetta">Tua parte del saldo (€)
          <input class="campo" type="text" inputmode="decimal" placeholder=${Number.isFinite(proposta) ? `proposta: ${formattaEuro(proposta)}` : 'prima scrivi il saldo totale'} value=${mia} onInput=${(ev) => setMia(ev.currentTarget.value)} /></label>
        ${Number.isFinite(t) && Number.isFinite(m) && html`<p class="sec">Sua parte: <strong class="tnum">${formattaEuro(t - m)}</strong> · rientro nel Cash Flow: <strong class="tnum">${formattaEuro(m)}</strong></p>`}
        <label class="campo-etichetta">Voce usata finora per il giroconto (facoltativa)
          <select class="campo" value=${giroconto} onChange=${(ev) => setGiroconto(ev.currentTarget.value)}>
            <option value="">Nessuna</option>
            ${[...libro.vociVariabili].sort((a, b) => a.ordine - b.ordine).map((v) => html`<option value=${v.id}>${v.nome}</option>`)}
          </select></label>
      </section>
      ${errore && html`<p class="avviso-errore" role="status">${errore}</p>`}
      ${totale !== '' && problema && html`<p class="avviso-attenzione">${problema}</p>`}
      <button type="button" class="tasto registra" disabled=${occupato || !!problema} onClick=${premi}>Attiva il conto cointestato</button>
    </main>`;
}
