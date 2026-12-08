// Numeri della schermata Mese (SPEC §2.5, §2.6, §13). Nessun calcolo nuovo sui dati:
// tutto viene da calcolaLibro (gli stessi numeri del file Excel), più i valori derivati del §2.5.
import { giorniDelMese, settimaneDelMese, meseDi } from './calendario.js';
import { somma } from './soldi.js';
import { quadratura } from './cashflow.js';

export const SENZA_CATEGORIA = 'Senza categoria';

/** Mese da mostrare all'apertura: quello di oggi; se il libro non lo contiene, il periodo più vicino. */
export function meseIniziale(ris, oggi) {
  const chiavi = ris.periodi.map((p) => p.chiave);
  const m = meseDi(oggi);
  if (chiavi.includes(m)) return m;
  return m < chiavi[0] ? chiavi[0] : chiavi.at(-1);
}

/** Giorni che restano nel mese, oggi compreso: tutti se il mese è futuro, 0 se è passato. */
export function giorniRimanenti(chiave, oggi) {
  const n = giorniDelMese(chiave).length;
  const m = meseDi(oggi);
  if (m < chiave) return n;
  if (m > chiave) return 0;
  return n - Number(oggi.slice(8, 10)) + 1;
}

/**
 * Riepilogo del periodo `chiave` (mese di spesa) per la schermata Mese. Importi in millesimi.
 * @param {object} libro dati del telefono
 * @param {object} ris risultato di calcolaLibro(libro)
 * @param {string} chiave mese di spesa "AAAA-MM"
 * @param {string} oggi "AAAA-MM-GG"
 */
export function riepilogoMese(libro, ris, chiave, oggi) {
  const i = ris.periodi.findIndex((p) => p.chiave === chiave);
  if (i < 0) return null;
  const p = ris.periodi[i];

  // € al giorno e % del budget speso (SPEC §2.5). Il valore al giorno si arrotonda per difetto al centesimo.
  const rimasti = giorniRimanenti(chiave, oggi);
  const alGiorno = rimasti > 0 ? Math.floor(Math.max(0, p.residuo) / rimasti / 10) * 10 : null;
  const percentuale = p.disponibile > 0 ? p.variabili / p.disponibile : null;

  // Spese variabili per settimana (settimane del file, §1.3) e media delle settimane già iniziate.
  const settimane = settimaneDelMese(chiave).map((s) => ({
    numero: s.numero, da: s.da, a: s.a,
    totale: somma(s.giorni.map((g) => ris.griglia.totaleGiorno(g))),
    futura: oggi < s.da,
  }));
  const iniziate = settimane.filter((s) => !s.futura);
  const media = iniziate.length ? Math.round(somma(iniziate.map((s) => s.totale)) / iniziate.length) : null;

  // Spese variabili per categoria (dalla voce). "Sforata" se una busta della categoria ha speso più del budget.
  const categoriaDi = new Map(libro.vociVariabili.map((v) => [v.id, v.categoria || SENZA_CATEGORIA]));
  const perCategoria = new Map();
  for (const v of libro.vociVariabili) {
    const speso = ris.griglia.voceMese(v.id, chiave);
    if (speso) perCategoria.set(categoriaDi.get(v.id), (perCategoria.get(categoriaDi.get(v.id)) ?? 0) + speso);
  }
  const sforate = new Set(p.fisse.filter((f) => f.busta && f.speso > f.budget)
    .map((f) => categoriaDi.get(libro.vociFisse.find((v) => v.id === f.voce)?.bustaDi)));
  const categorie = [...perCategoria].filter(([, t]) => t !== 0)
    .map(([nome, totale]) => ({ nome, totale, sforata: sforate.has(nome) }))
    .sort((a, b) => b.totale - a.totale || a.nome.localeCompare(b.nome));

  // Quadratura (§2.6): come la cella B111, solo per il periodo del mese di oggi.
  const totaleSaldi = somma(libro.conti.map((k) => k.saldoApertura));
  const quadra = chiave === meseDi(oggi) ? quadratura(p, totaleSaldi) : null;

  return {
    chiave, meseEntrate: p.meseEntrate,
    precedente: ris.periodi[i - 1]?.chiave ?? null, successivo: ris.periodi[i + 1]?.chiave ?? null,
    totaleEntrate: p.totaleEntrate, spese: p.spese, fondo: p.fondo,
    fisse: p.programmate + p.eseguite, eseguite: p.eseguite, programmate: p.programmate,
    disponibile: p.disponibile, variabili: p.variabili, residuo: p.residuo,
    percentuale, giorniRimanenti: rimasti, alGiorno,
    settimane, media, categorie, quadratura: quadra,
  };
}
