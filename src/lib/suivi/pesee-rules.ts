// Validations du formulaire « Peser un bovin » (mêmes bornes que la base).
import { daysFrom, fmtDay } from "./dates";
import type { BovinSite } from "./types";

export interface PeseeDraft {
  boucle: string;
  date: string;
  poids: string;
}

export type PeseeErrors = Partial<Record<keyof PeseeDraft, string>>;

export const parseNumber = (v: string): number => {
  if (v === undefined || v === null || String(v).trim() === "") return Number.NaN;
  return Number(String(v).replace(",", ".").replace(/\s/g, ""));
};

export function validatePesee(
  draft: PeseeDraft,
  bovins: BovinSite[],
  siteNom: string,
  now: Date = new Date(),
): { errors: PeseeErrors; warning: string | null; boucle: string; poids: number } {
  const errors: PeseeErrors = {};
  const boucle = draft.boucle.trim().toUpperCase();
  const bovin = bovins.find((b) => b.boucle === boucle);
  if (!boucle) errors.boucle = "Indiquez le numéro de boucle.";
  else if (!bovin) errors.boucle = `Aucun bovin ${boucle} à ${siteNom}. Vérifiez le numéro.`;

  if (!draft.date) errors.date = "Indiquez la date de pesée.";
  else if (daysFrom(draft.date, now) > 0) errors.date = "La date ne peut pas être dans le futur.";
  else if (daysFrom(draft.date, now) < -60)
    errors.date = "La date a plus de 60 jours : vérifiez la saisie.";

  const poids = parseNumber(draft.poids);
  let warning: string | null = null;
  if (Number.isNaN(poids)) errors.poids = "Indiquez le poids en kg.";
  else if (poids < 30 || poids > 1000)
    errors.poids = "Un bovin pèse entre 30 et 1 000 kg. Vérifiez la saisie.";
  else if (bovin?.dernier_poids) {
    const pct = Math.round(((poids - bovin.dernier_poids) / bovin.dernier_poids) * 100);
    if (Math.abs(pct) > 25) {
      warning = `Écart de ${pct > 0 ? "+" : ""}${pct} % avec le dernier poids (${bovin.dernier_poids} kg le ${fmtDay(bovin.derniere_date)}). Vérifiez, puis confirmez si le poids est juste.`;
    }
  }
  return { errors, warning, boucle, poids };
}
