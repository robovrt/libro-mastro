// Excel dell'anno (SPEC §2.31): i dati di un anno del libro in tabelle semplici, per archivio (riepilogo mese per mese,
// spese, entrate, uscite fisse, trasferimenti). Nessun file qui: righe e colonne; il file lo scrive excel/archivio.js.
// Gli importi restano in millesimi, le date in "AAAA-MM-GG": la conversione la fa chi scrive il file.
import { calcolaLibro, quotaMia } from './cashflow.js';
import { meseDi, nomeMese, annoDelPeriodo, anniDi } from './calendario.js';
import { somma } from './soldi.js';
import { nomeTipo } from './entrate.js';
import { ALTRO } from './cointestato.js';
import { Errore } from './errori.js';

const meseAnno = (ym) => `${nomeMese(ym)} ${ym.slice(0, 4)}`;

/**
 * @returns {{ nome: string, fogli: { nome: string, colonne: { titolo: string, tipo: 'testo'|'data'|'euro' }[], righe: any[][] }[] }}
 */
export function archivioAnno(libro, anno, ris = calcolaLibro(libro)) {
  if (!anniDi(libro).includes(anno)) throw new Errore(`L'anno ${anno} non è nel libro.`);
  const periodi = ris.periodi.filter((p) => annoDelPeriodo(p) === anno);
  const mesiSpesa = new Set(periodi.map((p) => p.chiave));
  const mesiEntrate = new Set(periodi.map((p) => p.meseEntrate));
  const conto = new Map([...libro.conti.map((k) => [k.id, k.nome]), [ALTRO, 'altra persona']]);
  const voceV = new Map(libro.vociVariabili.map((v) => [v.id, v]));
  const voceF = new Map(libro.vociFisse.map((v) => [v.id, v]));
  const col = (titolo, tipo = 'testo') => ({ titolo, tipo });

  const riepilogo = periodi.map((p) => [
    meseAnno(p.chiave), meseAnno(p.meseEntrate), p.totaleEntrate - p.entrate.residui, p.entrate.residui, p.totaleEntrate,
    p.fondo, p.programmate + p.eseguite, p.variabili, p.residuo,
  ]);
  riepilogo.push(['Totale anno', '', somma(periodi.map((p) => p.totaleEntrate - p.entrate.residui)), '', '',
    somma(periodi.map((p) => p.fondo)), somma(periodi.map((p) => p.programmate + p.eseguite)), somma(periodi.map((p) => p.variabili)), '']);

  const spese = libro.movimenti.filter((m) => mesiSpesa.has(meseDi(m.data)))
    .map((m, i) => [m, i]).sort((a, b) => a[0].data.localeCompare(b[0].data) || a[1] - b[1]).map(([m]) => [
      m.data, voceV.get(m.voce)?.nome ?? '?', voceV.get(m.voce)?.categoria ?? '', m.conto ? conto.get(m.conto) ?? '?' : '', quotaMia(m),
      m.quota != null ? `${m.nota ? `${m.nota} · ` : ''}quota ${+(m.quota * 100).toFixed(2)}%` : m.nota ?? '',
    ]);

  const stato = (e) => (e.data ? 'arrivata' : e.origine === 'prevista' ? 'prevista' : 'dal file');
  const entrate = libro.entrate.filter((e) => mesiEntrate.has(e.mese))
    .sort((a, b) => a.mese.localeCompare(b.mese) || (a.data ?? '').localeCompare(b.data ?? ''))
    .map((e) => [e.data ?? '', meseAnno(e.mese), nomeTipo(e.tipo), e.conto ? conto.get(e.conto) ?? '?' : '', e.importo, e.nota ?? '', stato(e)]);

  const fisse = periodi.flatMap((p) => p.fisse.filter((f) => f.importo || f.budget || f.eseguita).map((f) => {
    const v = voceF.get(f.voce), salvata = libro.periodi?.[p.chiave]?.fisse?.[f.voce] ?? {};
    return [meseAnno(p.chiave), v?.nome ?? '?', v?.categoria ?? '', f.busta ? f.budget : f.importo, f.busta ? f.speso : '',
      f.eseguita ? 'Sì' : 'No', salvata.conto ? conto.get(salvata.conto) ?? '?' : ''];
  }));

  const trasferimenti = (libro.trasferimenti ?? []).filter((t) => mesiSpesa.has(meseDi(t.data)))
    .sort((a, b) => a.data.localeCompare(b.data))
    .map((t) => [t.data, conto.get(t.da) ?? '?', conto.get(t.a) ?? '?', t.importo, t.nota ?? '']);

  return {
    nome: `Libro Mastro ${anno}`,
    fogli: [
      { nome: 'Riepilogo', colonne: [col('Mese di spesa'), col('Entrate di'), col('Entrate del mese', 'euro'), col('Residui del mese prima', 'euro'),
        col('Σ entrate', 'euro'), col('Fondo emergenze', 'euro'), col('Uscite fisse', 'euro'), col('Spese variabili', 'euro'), col('Residuo', 'euro')], righe: riepilogo },
      { nome: 'Spese', colonne: [col('Data', 'data'), col('Voce'), col('Categoria'), col('Conto'), col('Importo', 'euro'), col('Nota')], righe: spese },
      { nome: 'Entrate', colonne: [col('Data', 'data'), col('Entrate di'), col('Tipo'), col('Conto'), col('Importo', 'euro'), col('Nota'), col('Stato')], righe: entrate },
      { nome: 'Uscite fisse', colonne: [col('Mese di spesa'), col('Voce'), col('Categoria'), col('Importo o budget', 'euro'), col('Speso (buste)', 'euro'),
        col('Pagata'), col('Conto')], righe: fisse },
      { nome: 'Trasferimenti', colonne: [col('Data', 'data'), col('Da'), col('A'), col('Importo', 'euro'), col('Nota')], righe: trasferimenti },
    ],
  };
}
