// Dates « calendaires » (AAAA-MM-JJ) dans le fuseau de l'appareil.

const MOIS = [
  "janv.",
  "févr.",
  "mars",
  "avr.",
  "mai",
  "juin",
  "juil.",
  "août",
  "sept.",
  "oct.",
  "nov.",
  "déc.",
];

const pad = (n: number) => String(n).padStart(2, "0");

export function isoDay(d: Date = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseDay(s: string): Date {
  const [y, m, d] = s.slice(0, 10).split("-").map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1);
}

/** Nombre de jours entre aujourd'hui et `s` (positif = futur). */
export function daysFrom(s: string, now: Date = new Date()): number {
  const a = parseDay(isoDay(now)).getTime();
  return Math.round((parseDay(s).getTime() - a) / 86_400_000);
}

export function addDays(s: string, n: number): string {
  const d = parseDay(s);
  d.setDate(d.getDate() + n);
  return isoDay(d);
}

export function fmtDay(s: string | null | undefined): string {
  if (!s) return "—";
  const d = parseDay(s);
  return `${d.getDate()} ${MOIS[d.getMonth()]}`;
}

export function fmtDateTime(s: string | null | undefined): string {
  if (!s) return "—";
  const d = new Date(s);
  return `${d.getDate()} ${MOIS[d.getMonth()]} à ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function dueText(s: string, now: Date = new Date()): string {
  const n = daysFrom(s, now);
  if (n < 0) return `Dépassée de ${-n} j (${fmtDay(s)})`;
  if (n === 0) return "Aujourd'hui";
  if (n === 1) return `Demain, ${fmtDay(s)}`;
  return `Avant le ${fmtDay(s)} · dans ${n} j`;
}

export function fmtKg(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return "—";
  return `${Number(n).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} kg`;
}
