// Logique métier partagée entre la version web (React) et mobile (React Native).
// Aucune dépendance : uniquement du TypeScript pur.

export type Entry = {
  id: string;
  date: string; // AAAA-MM-JJ (date locale)
  start: string; // HH:MM
  end: string; // HH:MM (si < start : fin le lendemain)
  pause: number; // minutes
  mission: string; // entreprise utilisatrice
  note?: string;
};

export type Settings = {
  rate: number; // taux horaire brut (€)
  agency: string; // agence d'intérim
  threshold: number; // durée légale hebdo (h)
  ifm: number; // indemnité de fin de mission (%)
  iccp: number; // indemnité compensatrice de congés payés (%)
  name: string; // nom de l'intérimaire (signature du relevé)
  email: string; // e-mail de l'agence
  mission: string; // mission par défaut
};

export type Data = { entries: Entry[]; settings: Settings };

export const DEFAULT_SETTINGS: Settings = {
  rate: 12.5,
  agency: '',
  threshold: 35,
  ifm: 10,
  iccp: 10,
  name: '',
  email: '',
  mission: '',
};

export const STORAGE_KEY = 'mes-heures-interim/v1';

const pad = (n: number) => String(n).padStart(2, '0');

export const uid = () =>
  Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

// ---------- Dates (toujours en heure locale) ----------
export const toISO = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const fromISO = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};

export const today = () => toISO(new Date());

export const addDays = (iso: string, n: number) => {
  const d = fromISO(iso);
  d.setDate(d.getDate() + n);
  return toISO(d);
};

/** Lundi de la semaine contenant `iso`. */
export const weekStart = (iso: string) => {
  const d = fromISO(iso);
  const dow = (d.getDay() + 6) % 7; // 0 = lundi
  d.setDate(d.getDate() - dow);
  return toISO(d);
};

export const weekDays = (mondayIso: string) =>
  Array.from({ length: 7 }, (_, i) => addDays(mondayIso, i));

/** Numéro de semaine ISO 8601. */
export const isoWeek = (iso: string) => {
  const d = fromISO(iso);
  d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7));
  const jan4 = new Date(d.getFullYear(), 0, 4);
  return (
    1 +
    Math.round(
      ((d.getTime() - jan4.getTime()) / 864e5 - 3 + ((jan4.getDay() + 6) % 7)) / 7,
    )
  );
};

const DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const MONTHS = [
  'janvier', 'février', 'mars', 'avril', 'mai', 'juin',
  'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre',
];

export const dayName = (iso: string) => DAYS[fromISO(iso).getDay()];
export const dayShort = (iso: string) => dayName(iso).slice(0, 3);
export const dayNum = (iso: string) => fromISO(iso).getDate();
export const monthName = (m: number) => MONTHS[m];
export const fmtDate = (iso: string) => {
  const d = fromISO(iso);
  return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
};
export const fmtWeek = (mondayIso: string) => {
  const a = fromISO(mondayIso);
  const b = fromISO(addDays(mondayIso, 6));
  const left =
    a.getMonth() === b.getMonth() ? `${a.getDate()}` : `${a.getDate()} ${MONTHS[a.getMonth()].slice(0, 4)}.`;
  return `${left} – ${b.getDate()} ${MONTHS[b.getMonth()]} ${b.getFullYear()}`;
};

// ---------- Heures ----------
export const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
};

export const isValidTime = (s: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

/** Minutes travaillées pour une saisie (gère le passage de minuit). */
export const entryMinutes = (e: Pick<Entry, 'start' | 'end' | 'pause'>) => {
  if (!isValidTime(e.start) || !isValidTime(e.end)) return 0; // saisie incomplète
  let span = toMin(e.end) - toMin(e.start);
  if (span <= 0) span += 24 * 60;
  return Math.max(0, span - (e.pause || 0));
};

/** 450 -> "7h30" */
export const fmtHours = (min: number) => {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return m ? `${h}h${pad(m)}` : `${h}h`;
};

/** 450 -> "7,50" (décimal, pour la paie) */
export const fmtDecimal = (min: number) => (min / 60).toFixed(2).replace('.', ',');

export const fmtEuro = (n: number) =>
  n.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' €';

// ---------- Calculs semaine / mois ----------
export type WeekSummary = {
  monday: string;
  total: number; // minutes
  normal: number;
  ot25: number; // heures sup majorées à 25 % (36e à 43e heure)
  ot50: number; // au-delà de la 43e heure
  gross: number; // brut heures (avec majorations)
  days: number;
};

export function summarizeWeek(entries: Entry[], monday: string, s: Settings): WeekSummary {
  const days = new Set(weekDays(monday));
  const list = entries.filter(e => days.has(e.date));
  const total = list.reduce((a, e) => a + entryMinutes(e), 0);
  const th = s.threshold * 60;
  const normal = Math.min(total, th);
  const ot25 = Math.min(Math.max(total - th, 0), 8 * 60);
  const ot50 = Math.max(total - th - 8 * 60, 0);
  const rate = s.rate / 60;
  const gross = normal * rate + ot25 * rate * 1.25 + ot50 * rate * 1.5;
  return {
    monday, total, normal, ot25, ot50, gross,
    days: new Set(list.filter(e => entryMinutes(e)).map(e => e.date)).size,
  };
}

export type Pay = {
  base: number; // brut heures + majorations
  ifm: number;
  iccp: number;
  total: number;
};

export function estimatePay(gross: number, s: Settings): Pay {
  const ifm = gross * (s.ifm / 100);
  const iccp = (gross + ifm) * (s.iccp / 100);
  return { base: gross, ifm, iccp, total: gross + ifm + iccp };
}

export type MonthSummary = {
  year: number;
  month: number;
  weeks: WeekSummary[];
  total: number;
  ot: number;
  days: number;
  pay: Pay;
};

/** Résumé du mois : les semaines sont rattachées au mois de leur lundi… sauf
 * que les heures sont comptées jour par jour dans le mois (majorations
 * calculées sur la semaine complète puis proratisées). */
export function summarizeMonth(entries: Entry[], year: number, month: number, s: Settings): MonthSummary {
  const first = toISO(new Date(year, month, 1));
  const last = toISO(new Date(year, month + 1, 0));
  const inMonth = (iso: string) => iso >= first && iso <= last;
  const weeks: WeekSummary[] = [];
  let total = 0, ot = 0, gross = 0;
  const days = new Set<string>();
  for (let m = weekStart(first); m <= last; m = addDays(m, 7)) {
    const w = summarizeWeek(entries, m, s);
    const inside = entries
      .filter(e => inMonth(e.date) && e.date >= m && e.date <= addDays(m, 6))
      .reduce((a, e) => { const m = entryMinutes(e); if (m) days.add(e.date); return a + m; }, 0);
    if (!w.total) continue;
    const share = inside / w.total;
    weeks.push(w);
    total += inside;
    ot += (w.ot25 + w.ot50) * share;
    gross += w.gross * share;
  }
  return { year, month, weeks, total, ot, days: days.size, pay: estimatePay(gross, s) };
}

export const sortEntries = (list: Entry[]) =>
  [...list].sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));

const DAY_LONG = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
/** "Lundi" … "Dimanche" */
export const dayLong = (iso: string) => DAY_LONG[(fromISO(iso).getDay() + 6) % 7];
/** "14/12" */
export const fmtShort = (iso: string) => {
  const d = fromISO(iso);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
};
/** "du 14 au 20 décembre 2026" */
export const fmtWeekLong = (mondayIso: string) => {
  const a = fromISO(mondayIso);
  const b = fromISO(addDays(mondayIso, 6));
  return `du ${a.getDate()}${a.getMonth() !== b.getMonth() ? ' ' + MONTHS[a.getMonth()] : ''} au ${b.getDate()} ${MONTHS[b.getMonth()]} ${b.getFullYear()}`;
};

/** Une saisie par jour : renvoie celle du jour (ou undefined). */
export const entryOf = (entries: Entry[], date: string) => entries.find(e => e.date === date);

/** Remplace (ou crée, ou supprime si `patch` est null) la saisie d'un jour. */
export function setDay(entries: Entry[], date: string, patch: Partial<Entry> | null): Entry[] {
  const rest = entries.filter(e => e.date !== date);
  if (!patch) return rest;
  const cur = entryOf(entries, date) ?? { id: uid(), date, start: '', end: '', pause: 0, mission: '' };
  return [...rest, { ...cur, ...patch, date }];
}

/** Relevé d'heures texte (à copier ou envoyer à l'agence). */
export function weekReport(entries: Entry[], monday: string, s: Settings) {
  const w = summarizeWeek(entries, monday, s);
  const end = addDays(monday, 6);
  const L = [`Relevé d'heures – semaine ${isoWeek(monday)} (du ${fmtShort(monday)} au ${fmtShort(end)}/${fromISO(end).getFullYear()})`];
  if (s.name) L.push(`Intérimaire : ${s.name}`);
  if (s.agency) L.push(`Agence : ${s.agency}`);
  if (s.mission) L.push(`Mission : ${s.mission}`);
  L.push('');
  for (const d of weekDays(monday)) {
    const list = sortEntries(entries.filter(e => e.date === d)).filter(e => entryMinutes(e));
    if (!list.length) { L.push(`${dayLong(d)} ${fmtShort(d)} : repos`); continue; }
    for (const e of list) {
      L.push(
        `${dayLong(d)} ${fmtShort(d)} : ${e.start} – ${e.end}` +
          (e.pause ? ` (pause ${e.pause} min)` : '') +
          ` = ${fmtHours(entryMinutes(e))}` +
          (e.mission && e.mission !== s.mission ? ` – ${e.mission}` : ''),
      );
    }
  }
  L.push('', `TOTAL SEMAINE : ${fmtHours(w.total)} (${fmtDecimal(w.total)} h)`);
  if (w.ot25) L.push(`Heures sup. à 25 % : ${fmtHours(w.ot25)}`);
  if (w.ot50) L.push(`Heures sup. à 50 % : ${fmtHours(w.ot50)}`);
  if (s.name) L.push('', 'Cordialement,', s.name);
  return L.join('\n');
}

/** Lien mailto: pré-rempli avec le relevé de la semaine. */
export function mailtoUrl(entries: Entry[], monday: string, s: Settings) {
  const subject = `Relevé d'heures semaine ${isoWeek(monday)}${s.name ? ' – ' + s.name : ''}`;
  return `mailto:${encodeURIComponent(s.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(weekReport(entries, monday, s))}`;
}

export function toCSV(entries: Entry[]) {
  const esc = (v: string) => (/[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const rows = sortEntries(entries).map(e =>
    [e.date, e.start, e.end, String(e.pause), fmtDecimal(entryMinutes(e)), e.mission, e.note || '']
      .map(esc)
      .join(';'),
  );
  return ['Date;Début;Fin;Pause (min);Heures;Mission;Note', ...rows].join('\n');
}

/** Données vides pour un premier lancement. */
export const emptyData = (): Data => ({ entries: [], settings: { ...DEFAULT_SETTINGS } });

/** Lit les données enregistrées. Retire au passage l'exemple fourni par les
 * premières versions de l'app (« Agence exemple » / « Logistique Nord »). */
export function parseStored(raw: string | null): Data {
  if (!raw) return emptyData();
  const d = JSON.parse(raw) as Partial<Data>;
  const settings = { ...DEFAULT_SETTINGS, ...d.settings };
  let entries = Array.isArray(d.entries) ? d.entries : [];
  if (settings.agency === 'Agence exemple') {
    settings.agency = '';
    entries = entries.filter(
      e => !(e.mission === 'Logistique Nord' && !e.note &&
        ((e.start === '07:30' && e.pause === 60) || (e.start === '08:00' && e.pause === 45))),
    );
  }
  return { entries, settings };
}
