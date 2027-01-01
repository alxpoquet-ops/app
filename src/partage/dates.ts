export const JOUR = 86_400_000;

// ---- Dates, toujours à l'heure de Paris
const formatJour = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit',
});
const formatHeure = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
export const dateDe = (t: number) => formatJour.format(t);
export const moisDe = (t: number) => dateDe(t).slice(0, 7);
export const heureDe = (t: number) => formatHeure.format(t);
/** Nombre de jours calendaires entre deux instants. */
export function joursEntre(a: number, b: number) {
  return Math.round((Date.parse(dateDe(b)) - Date.parse(dateDe(a))) / JOUR);
}
export const joursRestantsDeLaSemaine = (t: number) => 6 - ((new Date(dateDe(t) + 'T00:00:00Z').getUTCDay() + 6) % 7);
/** Lundi de la semaine en cours, au format AAAA-MM-JJ. */
export function semaineDe(t: number) {
  const d = new Date(dateDe(t) + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}
/** La même date, `n` jours plus tard (ou plus tôt). */
export const plusJours = (date: string, n: number) => new Date(Date.parse(date) + n * JOUR).toISOString().slice(0, 10);
/** 0 = lundi, 6 = dimanche. */
export const jourSemaine = (date: string) => (new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7;
/** Nombre de jours d'une date à l'autre. */
export const ecartJours = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / JOUR);
