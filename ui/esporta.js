// Esporta in Excel (SPEC §2.18): il file importato, aggiornato con i dati di adesso. Si prepara in anticipo, così
// "Condividi" parte direttamente dal tocco (come il backup, §6.1); "Scarica" lo salva nella cartella Download.
import { html, useState, useEffect } from '../vendor/preact-htm.js';
import { leggiDati } from '../dati/archivio.js';
import { oggiLocale } from '../dati/importazione.js';
import { esportaExcel } from '../excel/esporta.js';
import { testoErrore, GENERICO } from '../engine/errori.js';

const TIPO = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export function EsportaExcel() {
  const [pronto, setPronto] = useState(null);      // { nome, bytes, file }
  const [stato, setStato] = useState('prepara');   // prepara | pronto | senzaModello | errore
  const [msg, setMsg] = useState(null);
  const [avvisi, setAvvisi] = useState([]);
  useEffect(() => {
    let vivo = true;
    leggiDati().then(async ({ libro, modello }) => {
      if (!libro) { if (vivo) setStato('vuoto'); return; }
      if (!modello?.bytes) { if (vivo) setStato('senzaModello'); return; }
      const { bytes, nome, avvisi: a } = await esportaExcel(libro, modello.bytes, { oggi: oggiLocale() });
      if (vivo) { setAvvisi(a ?? []); setPronto({ nome, bytes, file: new File([bytes], nome, { type: TIPO }) }); setStato('pronto'); }
    }).catch((e) => { if (vivo) { setStato('errore'); setMsg({ testo: testoErrore(e) ?? GENERICO, tipo: 'errore' }); } });
    return () => { vivo = false; };
  }, []);
  if (stato === 'vuoto') return null;

  const scarica = () => {
    const url = URL.createObjectURL(new Blob([pronto.bytes], { type: TIPO }));
    const a = Object.assign(document.createElement('a'), { href: url, download: pronto.nome });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    setMsg({ testo: `"${pronto.nome}" salvato nella cartella Download.`, tipo: 'ok' });
  };
  const condividi = () => {
    setMsg(null);
    let puo = false;
    try { puo = typeof navigator.share === 'function' && !!navigator.canShare?.({ files: [pronto.file] }); } catch { puo = false; }
    if (!puo) { setMsg({ testo: 'Questo telefono non permette di condividere il file Excel: tocca "Scarica".', tipo: 'attenzione' }); return; }
    navigator.share({ files: [pronto.file], title: pronto.nome }).then(
      () => setMsg({ testo: `"${pronto.nome}" condiviso.`, tipo: 'ok' }),
      (e) => { if (e?.name !== 'AbortError') setMsg({ testo: 'La condivisione non è riuscita: tocca "Scarica".', tipo: 'attenzione' }); },
    );
  };
  return html`
    <section class="card">
      <p class="lbl">Esporta in Excel</p>
      <p class="sec">Il tuo file Excel aggiornato con i dati del telefono: stessi fogli, colori, spunte e formule. I saldi in colonna C sono quelli attesi a oggi. Reimportandolo non si perde nulla, purché non lo cambi in Excel.</p>
      ${stato === 'senzaModello' && html`<p class="avviso-attenzione">Per l'export serve il file Excel importato: importalo di nuovo qui sopra.</p>`}
      ${avvisi.map((a) => html`<p class="avviso-attenzione">${a}</p>`)}
      ${msg && html`<p class=${msg.tipo === 'ok' ? 'avviso-ok' : msg.tipo === 'attenzione' ? 'avviso-attenzione' : 'avviso-errore'} role="status">${msg.testo}</p>`}
      ${stato !== 'senzaModello' && html`
        <div class="tasti">
          <button type="button" class="tasto" disabled=${!pronto} onClick=${condividi}>${pronto ? 'Condividi' : 'Preparo…'}</button>
          <button type="button" class="tasto secondario" disabled=${!pronto} onClick=${scarica}>Scarica</button>
        </div>`}
    </section>`;
}
