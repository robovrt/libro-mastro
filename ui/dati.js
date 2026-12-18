// Impostazioni → Dati: import del file Excel, backup e ripristino (SPEC §4.1, §4.2, §6.1).
// Tutto avviene sul telefono: il file scelto viene letto qui e salvato in IndexedDB, mai inviato.
import { html, useState, useEffect, useRef } from '../vendor/preact-htm.js';
import { preparaImport, oggiLocale, perditeSostituzione, descriviPerdite, testoConfermaPerdite, controllaSostituzione } from '../dati/importazione.js';
import { leggiBackup, nomeBackup } from '../dati/salvataggio.js';
import { leggiDati, salvaDati, proteggiDati, datiProtetti, leggiCopie, leggiUltimoBackup } from '../dati/archivio.js';
import { copieOrdinate } from '../dati/copie.js';
import { condividiBackup, scaricaBackup, useBackupPronto, confermaBackup } from './condivisione.js';
import { Errore, testoErrore, GENERICO } from '../engine/errori.js';
import { improntaLibro, breve } from '../dati/impronta.js';
import { nomeMese } from '../engine/calendario.js';

const TIPI_EXCEL = '.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const TIPI_BACKUP = '.json,.txt,application/json,text/plain';
const dataIt = (iso) => (iso ? new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString('it-IT') : '');
const euro = (x) => (typeof x === 'number' ? x.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : String(x ?? ''));

/** Stato dei dati salvati sul telefono, con l'impronta calcolata sul Libro riletto. */
async function statoSalvato() {
  const { libro, modello } = await leggiDati();
  return {
    libro, modello, impronta: libro ? await improntaLibro(libro) : null, protetti: await datiProtetti(),
    copie: await leggiCopie(), ultimoBackup: await leggiUltimoBackup(),
  };
}

/**
 * Salva, rilegge e controlla che l'impronta sia quella attesa (SPEC §4.1 punto 4).
 * Prima ricontrolla sui dati appena riletti che non si cancellino spese manuali senza conferma (§2.9).
 */
async function salvaEVerifica(dati, attesa, { confermato }) {
  controllaSostituzione((await leggiDati()).libro, dati.libro, { confermato });
  await salvaDati(dati);
  const s = await statoSalvato();
  if (s.impronta !== attesa) throw new Errore('Dopo il salvataggio i dati riletti non corrispondono. Riprova; se succede ancora non usare questi dati.');
  await proteggiDati();
  return { ...s, protetti: await datiProtetti() };
}

function Impronta({ nome, valore }) {
  return html`<div class="riga"><span>${nome}</span><span class="tnum impronta">${breve(valore)}</span></div>`;
}

/** msg: { testo, errore?: true, tipo?: 'ok' | 'attenzione' } */
function Messaggio({ msg }) {
  if (!msg?.testo) return null;
  const classe = msg.errore ? 'avviso-errore' : msg.tipo === 'attenzione' ? 'avviso-attenzione' : 'avviso-ok';
  return html`<p class=${classe} role="status">${msg.testo}</p>`;
}

/** Avviso del §2.11: spese inserite a mano e modifiche alle fisse che verrebbero cancellate, backup e spunta di conferma. */
function SpesePerse({ perse, confermato, onConferma, onBackup, occupato, azione, dove = 'nel file' }) {
  if (!perse.numero) return null;
  const uno = perse.numero === 1;
  return html`
    <p class="avviso-errore">Sul telefono ${uno ? 'c\'è' : 'ci sono'} ${descriviPerdite(perse)} che non ${uno ? 'è' : 'sono'} ${dove}: ${azione} ${uno ? 'verrà cancellata' : 'verranno cancellate'}.</p>
    <button type="button" class="tasto secondario" disabled=${occupato} onClick=${onBackup}>Salva prima un backup</button>
    <label class="spunta">
      <input type="checkbox" checked=${confermato} onChange=${(ev) => onConferma(ev.currentTarget.checked)} />
      <span>Ho capito: ${testoConfermaPerdite(perse)}</span>
    </label>`;
}

function AnteprimaImport({ prova, giaDati, perse, confermato, onConfermaPerse, onConferma, onAnnulla, onBackup, occupato }) {
  const { riepilogo: r, esito, totali, impronte, libro } = prova;
  const bloccato = esito.diverse.length > 0 || esito.nonCoperte.length > 0;
  return html`
    <section class="card">
      <p class="lbl">Anteprima dell'import</p>
      <p>${libro.importazione.nomeFile}</p>
      <div class="riga"><span>Movimenti</span><span class="tnum">${r.movimenti} (${r.conNota} con nota)</span></div>
      <div class="riga"><span>Celle con somme divise</span><span class="tnum">${r.celleDivise.length}</span></div>
      <div class="riga"><span>Conti</span><span class="tnum">${libro.conti.length}</span></div>
      <div class="riga"><span>Voci e fisse</span><span class="tnum">${libro.vociVariabili.length} + ${libro.vociFisse.length}</span></div>
      ${r.vociInvestimento.length > 0 && html`<p class="sec">Voci marcate "investimento": ${r.vociInvestimento.join(', ')}. Si cambiano dalle Impostazioni (versione 0.10).</p>`}
      ${r.avvisi.map((a) => html`<p class="sec">⚠️ ${a}</p>`)}
    </section>
    <section class="card">
      <p class="lbl">Confronto con Excel</p>
      <div class="riga"><span>Celle confrontate</span><span class="tnum">${esito.confrontate.toLocaleString('it-IT')}</span></div>
      <div class="riga"><span>Differenze</span><span class=${`tnum ${bloccato ? 'neg' : 'pos'}`}>${esito.diverse.length + esito.nonCoperte.length}</span></div>
      ${esito.scritteAMano.length > 0 && html`<div class="riga"><span>Scritte a mano nel file</span><span class="tnum">${esito.scritteAMano.length}</span></div>`}
      <div class="mesi">
        ${totali.map((t) => html`<span class=${t.ok ? 'pos' : 'neg'}>${t.ok ? '✓' : '✗'} ${nomeMese(t.chiave).slice(0, 3)}</span>`)}
      </div>
      ${totali.filter((t) => !t.ok).map((t) => html`<p class="sec neg">${nomeMese(t.chiave)}: ${t.righe.filter((x) => !x.ok).map((x) => `${x.nome} Excel ${euro(x.excel)} · app ${euro(x.app)}`).join('; ')}</p>`)}
      <${Impronta} nome="A · Impronta del file" valore=${impronte.file} />
      <${Impronta} nome="B · Impronta dei dati" valore=${impronte.dati} />
      <p class="sec">Confrontale con quelle di <code>npm run confronto</code> sul Mac.</p>
    </section>
    <section class="card">
      ${bloccato && html`<p class="avviso-errore">Import fermato: i numeri non coincidono con Excel. Nessun dato è stato salvato.</p>`}
      ${!bloccato && perse.numero > 0 && html`<${SpesePerse} perse=${perse} confermato=${confermato} onConferma=${onConfermaPerse}
        onBackup=${onBackup} occupato=${occupato} azione="con l'import" />`}
      ${!bloccato && giaDati && perse.numero === 0 && html`
        <p class="avviso-attenzione">Sul telefono ci sono già dei dati: verranno sostituiti. Salva prima un backup.</p>
        <button type="button" class="tasto secondario" disabled=${occupato} onClick=${onBackup}>Salva prima un backup</button>`}
      <div class="tasti">
        <button type="button" class="tasto secondario" disabled=${occupato} onClick=${onAnnulla}>Annulla</button>
        <button type="button" class="tasto" disabled=${occupato || bloccato || (perse.numero > 0 && !confermato)} onClick=${onConferma}>Conferma</button>
      </div>
    </section>`;
}

function AnteprimaRipristino({ backup, giaDati, perse, confermato, onConfermaPerse, onConferma, onAnnulla, onBackup, occupato }) {
  return html`
    <section class="card">
      <p class="lbl">Anteprima del ripristino</p>
      ${backup.copia ? html`<div class="riga"><span>Copia automatica del</span><span class="tnum">${dataIt(backup.creato)}</span></div>` : html`
      <div class="riga"><span>Backup del</span><span class="tnum">${new Date(backup.creato).toLocaleString('it-IT')}</span></div>
      <div class="riga"><span>Creato con la versione</span><span class="tnum">${backup.versioneApp}</span></div>`}
      <div class="riga"><span>Movimenti</span><span class="tnum">${backup.libro.movimenti?.length ?? 0}</span></div>
      <div class="riga"><span>Modello per l'export</span><span>${backup.modello ? 'presente' : 'assente'}</span></div>
      <${Impronta} nome="B · Impronta dei dati" valore=${backup.impronta} />
      ${giaDati && html`<p class="avviso-attenzione">I dati attuali del telefono verranno sostituiti da quelli ${backup.copia ? 'della copia' : 'del backup'}.</p>`}
      <${SpesePerse} perse=${perse} confermato=${confermato} onConferma=${onConfermaPerse}
        onBackup=${onBackup} occupato=${occupato} azione="con il ripristino" dove=${backup.copia ? 'nella copia' : 'nel backup'} />
      <div class="tasti">
        <button type="button" class="tasto secondario" disabled=${occupato} onClick=${onAnnulla}>Annulla</button>
        <button type="button" class="tasto" disabled=${occupato || (perse.numero > 0 && !confermato)} onClick=${onConferma}>Ripristina</button>
      </div>
    </section>`;
}

/** Copie automatiche sul telefono (§2.22): la più recente per prima, con Ripristina. */
function CopieAutomatiche({ copie, occupato, onRipristina }) {
  const elenco = copieOrdinate(copie);
  return html`<section class="card">
    <p class="lbl">Copie automatiche sul telefono</p>
    <p class="sec">Prima della prima modifica di ogni giorno, e prima di ogni import o ripristino, l'app conserva una copia dei dati: le ultime 7. Servono se sbagli qualcosa; se perdi il telefono si perdono con lui, per questo serve anche il backup.</p>
    ${elenco.length === 0 ? html`<p class="sec">Ancora nessuna copia: la prima arriva con la prossima modifica.</p>` : elenco.map((c) => html`
      <div class="riga copia">
        <span>${dataIt(c.data)} <span class="sec">· ${c.motivo === 'import' ? 'prima di un import o ripristino' : 'prima delle modifiche del giorno'}</span></span>
        <button type="button" class="tasto-piccolo" disabled=${occupato} onClick=${() => onRipristina(c)}>Ripristina</button>
      </div>`)}
  </section>`;
}

export function Dati() {
  const [stato, setStato] = useState(null);       // dati salvati
  const [prova, setProva] = useState(null);       // anteprima import
  const [backup, setBackup] = useState(null);     // anteprima ripristino
  const [msg, setMsg] = useState(null);
  const [occupato, setOccupato] = useState(false);
  const [confermato, setConfermato] = useState(false); // spunta "cancella le spese inserite a mano" (§2.9)
  const sceltaExcel = useRef(null), sceltaBackup = useRef(null);

  useEffect(() => { statoSalvato().then(setStato, (e) => setMsg({ errore: true, testo: testoErrore(e) })); }, []);
  const pronto = useBackupPronto(stato); // backup preparato in anticipo: Condividi parte subito dal tocco (§6.1)

  /** Esegue un'azione mostrando l'esito; gli errori diventano un messaggio italiano, i dati restano come sono. */
  const esegui = async (azione) => {
    setOccupato(true); setMsg(null);
    try { await azione(); } catch (e) {
      const testo = testoErrore(e);
      if (testo) setMsg({ errore: true, testo });
    } finally { setOccupato(false); }
  };

  /** File scelto dal selettore di Android; l'anteprima compare in cima alla pagina. */
  const fileScelto = (gestisci) => (ev) => {
    const f = ev.currentTarget.files?.[0];
    ev.currentTarget.value = ''; // così si può scegliere di nuovo lo stesso file
    if (f) esegui(async () => { await gestisci(f); window.scrollTo(0, 0); });
  };

  const apriExcel = fileScelto(async (f) => {
    setBackup(null); setConfermato(false);
    setProva(await preparaImport(new Uint8Array(await f.arrayBuffer()), { nomeFile: f.name }));
  });

  const confermaImport = () => esegui(async () => {
    const nuovo = await salvaEVerifica({ libro: prova.libro, modello: prova.modello }, prova.impronte.dati, { confermato });
    setStato(nuovo); setProva(null);
    setMsg({ testo: `Import salvato e riletto: impronta dei dati uguale (${breve(nuovo.impronta)}). Ora salva un backup.` });
  });

  const apriBackup = fileScelto(async (f) => {
    setProva(null); setConfermato(false);
    setBackup(await leggiBackup(await f.text()));
  });

  const confermaRipristino = () => esegui(async () => {
    const nuovo = await salvaEVerifica({ libro: backup.libro, modello: backup.modello }, backup.impronta, { confermato });
    setStato(nuovo); setBackup(null);
    setMsg({ testo: `${backup.copia ? 'Copia' : 'Backup'} ripristinat${backup.copia ? 'a' : 'o'} e rilett${backup.copia ? 'a' : 'o'}: impronta dei dati uguale (${breve(nuovo.impronta)}).` });
  });

  /** Ripristino di una copia automatica (§2.22): stessa anteprima e stesse protezioni di un backup; il modello resta quello di adesso. */
  const apriCopia = (c) => esegui(async () => {
    setProva(null); setConfermato(false);
    setBackup({ copia: true, creato: c.data, libro: c.libro, modello: stato.modello, impronta: await improntaLibro(c.libro) });
    window.scrollTo(0, 0);
  });

  /** Dopo un backup salvato: aggiorna "Ultimo backup fuori dal telefono" senza rileggere. */
  const salvato = (r, modo) => {
    if (r?.salvato && !r.daConfermare && pronto) setStato((s) => ({ ...s, ultimoBackup: { data: oggiLocale(), modo, impronta: pronto.impronta } }));
    return r;
  };
  /** Condiviso: si ricorda solo quando l'utente conferma che è arrivato (§2.22). */
  const conferma = () => {
    confermaBackup(pronto);
    setStato((s) => ({ ...s, ultimoBackup: { data: oggiLocale(), modo: 'condiviso', impronta: pronto.impronta } }));
    setMsg({ testo: 'Backup salvato fuori dal telefono.' });
  };

  /** Condividi → OneDrive (navigator.share subito, nel tocco), oppure Scarica → Download (ui/condivisione.js). */
  const condividi = () => {
    const richiesta = condividiBackup(pronto);
    setOccupato(true); setMsg(null);
    richiesta.then((r) => setMsg(salvato(r, 'condiviso')), (e) => setMsg({ errore: true, testo: testoErrore(e) ?? GENERICO })).finally(() => setOccupato(false));
  };
  const scarica = () => { setMsg(salvato(scaricaBackup(pronto), 'scaricato')); };

  const libro = stato?.libro;
  return html`
    ${prova && html`<${AnteprimaImport} prova=${prova} giaDati=${!!libro} occupato=${occupato}
      perse=${perditeSostituzione(libro, prova.libro)} confermato=${confermato} onConfermaPerse=${setConfermato}
      onConferma=${confermaImport} onAnnulla=${() => setProva(null)} onBackup=${condividi} />`}
    ${backup && html`<${AnteprimaRipristino} backup=${backup} giaDati=${!!libro} occupato=${occupato}
      perse=${perditeSostituzione(libro, backup.libro)} confermato=${confermato} onConfermaPerse=${setConfermato}
      onConferma=${confermaRipristino} onAnnulla=${() => setBackup(null)} onBackup=${condividi} />`}
    <section class="card">
      <p class="lbl">Dati</p>
      ${!stato && html`<p class="sec">Lettura dei dati…</p>`}
      ${stato && !libro && html`<p>Nessun dato sul telefono. Importa il file Excel del Libro Mastro.</p>`}
      ${libro && html`
        <div class="riga"><span>Importato il</span><span class="tnum">${dataIt(libro.importazione?.data)}</span></div>
        <p class="sec nome-file">${libro.importazione?.nomeFile ?? ''}</p>
        <div class="riga"><span>Movimenti</span><span class="tnum">${libro.movimenti.length}</span></div>
        <${Impronta} nome="Impronta del file" valore=${libro.importazione?.improntaFile} />
        <${Impronta} nome="Impronta dei dati" valore=${stato.impronta} />
        <div class="riga"><span>Protetti dalla pulizia di Chrome</span>
          <span class=${stato.protetti ? 'pos' : 'sec'}>${stato.protetti ? 'Sì' : stato.protetti === false ? 'No' : '?'}</span></div>`}
      <${Messaggio} msg=${msg} />
      <button type="button" class="tasto" disabled=${occupato} onClick=${() => sceltaExcel.current.click()}>Importa il file Excel</button>
      <input ref=${sceltaExcel} type="file" accept=${TIPI_EXCEL} hidden onChange=${apriExcel} />
      ${libro && html`
        <p class="lbl spazio">Backup</p>
        <div class="tasti">
          <button type="button" class="tasto" disabled=${occupato || !pronto} onClick=${condividi}>Condividi</button>
          <button type="button" class="tasto secondario" disabled=${occupato || !pronto} onClick=${scarica}>Scarica</button>
        </div>
        ${msg?.daConfermare && html`<div class="tasti">
          <button type="button" class="tasto" onClick=${conferma}>È in OneDrive</button>
          <button type="button" class="tasto secondario" onClick=${() => setMsg(null)}>Non è arrivato</button>
        </div>`}
        <div class="riga"><span>Ultimo backup fuori dal telefono</span><span class="tnum">${stato.ultimoBackup ? `${dataIt(stato.ultimoBackup.data)} (${stato.ultimoBackup.modo})` : 'mai'}</span></div>
        <p class="sec">Condividi → OneDrive → cartella "Backup Libro Mastro" (non nella cartella del codice). Scarica → cartella Download del telefono. Il nome sarà ${nomeBackup(oggiLocale())}.</p>`}
      <button type="button" class="tasto secondario" disabled=${occupato} onClick=${() => sceltaBackup.current.click()}>Ripristina un backup</button>
      <input ref=${sceltaBackup} type="file" accept=${TIPI_BACKUP} hidden onChange=${apriBackup} />
      <p class="sec">Il backup contiene tutti i tuoi dati e il file Excel: trattalo come l'Excel.</p>
    </section>
    ${libro && html`<${CopieAutomatiche} copie=${stato.copie} occupato=${occupato} onRipristina=${apriCopia} />`}`;
}
