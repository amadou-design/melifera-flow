// Météo d'un chantier, d'après les règles validées sur la maquette :
//  - rouge « En retard » : un livrable critique non validé a dépassé son échéance ;
//  - gris « À renseigner » : aucun point depuis plus de N jours (10 par défaut) ;
//  - rouge « Bloqué » / orange « À risque » : selon le dernier point ;
//  - orange tant qu'un blocage n'est pas levé par le directeur (une décision de
//    la DG ne lève pas le blocage) ;
//  - vert « Dans les délais » sinon.
import { daysFrom, fmtDay } from "./dates";
import type { Blocage, Chantier, Tache } from "./types";

export type MeteoCle = "vert" | "orange" | "rouge" | "gris";
export type Scene = "soleil" | "couvert" | "pluie" | "orage" | "brume";

export interface Meteo {
  k: MeteoCle;
  label: string;
  scene: Scene;
  /** Plus petit = plus urgent (tri de la vue Direction). */
  rank: number;
  phrase: string;
  blocage: Blocage | null;
}

export const STALE_DAYS_DEFAULT = 10;

export function blocageOuvert(c: Pick<Chantier, "blocages">): Blocage | null {
  return c.blocages.find((b) => b.statut !== "leve") ?? null;
}

export function prochaineTache(c: Pick<Chantier, "taches">): Tache | null {
  return (
    [...c.taches]
      .filter((t) => !t.validee)
      .sort((a, b) => a.echeance.localeCompare(b.echeance))[0] ?? null
  );
}

export function avancement(c: Pick<Chantier, "taches">): {
  done: number;
  total: number;
  pct: number;
} {
  const done = c.taches.filter((t) => t.validee).length;
  const total = c.taches.length;
  return { done, total, pct: total ? Math.round((done / total) * 100) : 0 };
}

export function meteo(
  c: Pick<Chantier, "taches" | "points" | "blocages">,
  now: Date = new Date(),
  staleDays = STALE_DAYS_DEFAULT,
): Meteo {
  const blk = blocageOuvert(c);
  const late = c.taches
    .filter((t) => t.critique && !t.validee && daysFrom(t.echeance, now) < 0)
    .sort((a, b) => a.echeance.localeCompare(b.echeance))[0];
  const p = c.points[0];
  const age = p ? -daysFrom(p.date, now) : null;

  if (late) {
    const days = -daysFrom(late.echeance, now);
    let phrase = `« ${late.livrable || late.nom} », attendu le ${fmtDay(late.echeance)}, n'est pas validé (${days} j de retard).`;
    if (blk) phrase += ` Blocage : ${blk.cause}`;
    return {
      k: "rouge",
      label: `En retard de ${days} ${days > 1 ? "jours" : "jour"}`,
      scene: "pluie",
      rank: 0,
      phrase,
      blocage: blk,
    };
  }
  if (!p || (age !== null && age > staleDays)) {
    let phrase = p
      ? `Dernier point il y a ${age} jours, au-delà du délai de ${staleDays} jours.`
      : "Aucun point enregistré.";
    if (blk) phrase += ` Blocage connu : ${blk.cause}`;
    return { k: "gris", label: "À renseigner", scene: "brume", rank: 2, phrase, blocage: blk };
  }
  // Un point « menacé/bloqué » ne compte plus si son blocage a été levé depuis.
  const leveDepuis = !blk && c.blocages.some((b) => b.leve_le && b.leve_le > p.cree_le);
  if (p.tenable === "rouge" && !leveDepuis) {
    return {
      k: "rouge",
      label: "Bloqué",
      scene: "orage",
      rank: 0,
      phrase: blk?.cause || p.bloque,
      blocage: blk,
    };
  }
  if (p.tenable === "orange" && !leveDepuis) {
    return {
      k: "orange",
      label: "À risque",
      scene: "couvert",
      rank: 1,
      phrase: blk?.cause || p.bloque,
      blocage: blk,
    };
  }
  if (blk) {
    const phrase =
      blk.statut === "decide"
        ? `Décision rendue, blocage pas encore levé : ${blk.cause}`
        : `Blocage pas encore levé : ${blk.cause}`;
    return { k: "orange", label: "À risque", scene: "couvert", rank: 1, phrase, blocage: blk };
  }
  const n = prochaineTache(c);
  return {
    k: "vert",
    label: "Dans les délais",
    scene: "soleil",
    rank: 3,
    phrase: n
      ? `Point du ${fmtDay(p.date)} : « ${n.livrable || n.nom} » prévu le ${fmtDay(n.echeance)}.`
      : "Tous les livrables sont validés.",
    blocage: null,
  };
}
