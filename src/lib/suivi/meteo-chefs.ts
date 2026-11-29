// Météo des chefs de chantier (vue Direction).
//
// Un « chef de chantier » est le directeur désigné sur la fiche chantier.
// La météo de chaque chantier vient de `meteo()` (mêmes règles que la fiche) ;
// ce module ne fait que l'agréger par chef puis pour toute l'entreprise.
//
// Convention du pilote, centralisée ici pour être ajustée après le pilote :
//  - score d'un chantier : vert = 100, orange = 50, rouge = 0 ; gris exclu ;
//  - score d'un chef : moyenne de ses chantiers actifs renseignés ;
//  - météo globale : moyenne des scores des chefs renseignés (même poids) ;
//  - soleil à partir de 75, éclaircie de 40 à moins de 75, orage sous 40.
// Une alerte critique est gardée à part, quel que soit le score.
import { fmtDay, isoDay } from "./dates";
import { meteo, type Meteo, type MeteoCle, type Scene } from "./meteo";
import type { Chantier } from "./types";

export const METEO_CHEFS_CONFIG = {
  points: { vert: 100, orange: 50, rouge: 0 } satisfies Record<Exclude<MeteoCle, "gris">, number>,
  seuils: { soleil: 75, eclaircie: 40 },
} as const;

export type MeteoChefsConfig = {
  points: Record<Exclude<MeteoCle, "gris">, number>;
  seuils: { soleil: number; eclaircie: number };
};

export type Niveau = "soleil" | "eclaircie" | "orage" | "a_renseigner";

export const NIVEAU_LABEL: Record<Niveau, string> = {
  soleil: "Soleil",
  eclaircie: "Éclaircie",
  orage: "Orage",
  a_renseigner: "À renseigner",
};

/** Correspondance avec les scènes animées validées dans la maquette. */
const NIVEAU_SCENE: Record<Niveau, { scene: Scene; k: MeteoCle }> = {
  soleil: { scene: "soleil", k: "vert" },
  eclaircie: { scene: "couvert", k: "orange" },
  orage: { scene: "orage", k: "rouge" },
  a_renseigner: { scene: "brume", k: "gris" },
};

export const SEGMENT_LABEL: Record<MeteoCle, string> = {
  vert: "Dans les délais",
  orange: "À risque",
  rouge: "Bloqués ou en retard",
  gris: "À renseigner",
};

/** Ordre des segments dans la barre. */
export const SEGMENTS: MeteoCle[] = ["vert", "orange", "rouge", "gris"];

export function niveauDeScore(
  score: number | null,
  cfg: MeteoChefsConfig = METEO_CHEFS_CONFIG,
): Niveau {
  if (score === null) return "a_renseigner";
  if (score >= cfg.seuils.soleil) return "soleil";
  if (score >= cfg.seuils.eclaircie) return "eclaircie";
  return "orage";
}

/** Objet compatible avec <MeteoScene> pour afficher un niveau agrégé. */
export function meteoDeNiveau(n: Niveau): Meteo {
  const { scene, k } = NIVEAU_SCENE[n];
  return { k, scene, label: NIVEAU_LABEL[n], rank: 0, phrase: "", blocage: null };
}

export function fmtScore(score: number | null): string {
  if (score === null) return "—";
  return score.toLocaleString("fr-FR", { maximumFractionDigits: 1 });
}

/** Un chantier dont toutes les grandes tâches sont validées est terminé. */
export function estActif(c: Pick<Chantier, "taches">): boolean {
  return c.taches.length === 0 || c.taches.some((t) => !t.validee);
}

export interface AlerteCritique {
  chantierId: string;
  chantier: string;
  chefId: string | null;
  chef: string;
  statut: string;
  cause: string;
  action: string;
}

export interface ChantierMeteo {
  c: Chantier;
  w: Meteo;
  alerte: AlerteCritique | null;
}

export interface ChefMeteo {
  id: string | null;
  nom: string;
  chantiers: ChantierMeteo[];
  counts: Record<MeteoCle, number>;
  renseignes: number;
  total: number;
  score: number | null;
  niveau: Niveau;
  alertes: AlerteCritique[];
}

export interface SyntheseMeteo {
  chefs: ChefMeteo[];
  /** Grandes zones (sites), même calcul que les chefs. */
  zones: ChefMeteo[];
  /** Chefs désignés (hors « Sans chef désigné »). */
  nbChefs: number;
  nbChefsRenseignes: number;
  nbChantiers: number;
  score: number | null;
  niveau: Niveau;
  alertes: AlerteCritique[];
}

const SANS_CHEF = "Sans chef désigné";
const SANS_SITE = "Sans site";

/**
 * Un chantier rouge est critique s'il est en retard sur un livrable critique,
 * si son blocage ouvert est critique, ou s'il lui reste un livrable critique.
 */
function alerteCritique(c: Chantier, w: Meteo, now: Date): AlerteCritique | null {
  if (w.k !== "rouge") return null;
  const enRetard = w.label.startsWith("En retard");
  const resteCritique = c.taches.some((t) => t.critique && !t.validee);
  if (!enRetard && !w.blocage?.critique && !resteCritique) return null;
  const chef = c.directeur.nom ?? SANS_CHEF;
  let action: string;
  const b = w.blocage;
  if (b && b.statut === "ouvert") {
    const due = b.echeance_decision < isoDay(now) ? "attendue depuis le" : "attendue avant le";
    action = `Décision de la DG ${due} ${fmtDay(b.echeance_decision)} : ${b.decision_attendue}`;
  } else if (b && b.statut === "decide") {
    action = `Décision rendue (« ${b.decision ?? ""} ») : ${chef} doit confirmer la levée du blocage.`;
  } else if (enRetard) {
    const t = c.taches
      .filter((x) => x.critique && !x.validee)
      .sort((a, z) => a.echeance.localeCompare(z.echeance))[0];
    action = `Faire valider « ${t?.livrable || t?.nom || "le livrable"} » ou fixer une nouvelle échéance avec ${chef}.`;
  } else {
    action = `Faire le point avec ${chef} sur ce qui bloque.`;
  }
  return {
    chantierId: c.id,
    chantier: c.nom,
    chefId: c.directeur.id,
    chef,
    statut: w.label,
    cause: b?.cause || w.phrase || "Cause non précisée",
    action,
  };
}

export function moyenne(valeurs: number[]): number | null {
  if (valeurs.length === 0) return null;
  return valeurs.reduce((a, b) => a + b, 0) / valeurs.length;
}

type Cle = { id: string | null; nom: string };

/**
 * Regroupe les chantiers actifs (par chef, par zone…) et calcule pour chaque
 * groupe la répartition, la moyenne des chantiers renseignés et les alertes.
 * Un chantier rattaché à plusieurs groupes compte dans chacun.
 */
function regrouper(
  chantiers: Chantier[],
  now: Date,
  cfg: MeteoChefsConfig,
  cles: (c: Chantier) => Cle[],
): ChefMeteo[] {
  const groupes = new Map<string, ChefMeteo>();
  for (const c of chantiers) {
    if (!estActif(c)) continue;
    const w = meteo(c, now);
    const alerte = alerteCritique(c, w, now);
    for (const k of cles(c)) {
      const key = k.id ?? "";
      let g = groupes.get(key);
      if (!g) {
        g = {
          id: k.id,
          nom: k.nom,
          chantiers: [],
          counts: { vert: 0, orange: 0, rouge: 0, gris: 0 },
          renseignes: 0,
          total: 0,
          score: null,
          niveau: "a_renseigner",
          alertes: [],
        };
        groupes.set(key, g);
      }
      g.chantiers.push({ c, w, alerte });
      g.counts[w.k] += 1;
      g.total += 1;
      if (alerte) g.alertes.push(alerte);
    }
  }

  const liste = [...groupes.values()];
  for (const g of liste) {
    const notes = g.chantiers
      .filter((x) => x.w.k !== "gris")
      .map((x) => cfg.points[x.w.k as Exclude<MeteoCle, "gris">]);
    g.renseignes = notes.length;
    g.score = moyenne(notes);
    g.niveau = niveauDeScore(g.score, cfg);
    g.chantiers.sort((a, b) => a.w.rank - b.w.rank || a.c.nom.localeCompare(b.c.nom));
  }

  // En tête : groupes avec un chantier critique rouge, puis score le plus bas,
  // puis groupes sans aucun chantier renseigné ; « sans chef / sans site » en dernier.
  liste.sort(
    (a, b) =>
      Number(a.id === null) - Number(b.id === null) ||
      b.alertes.length - a.alertes.length ||
      (a.score ?? Infinity) - (b.score ?? Infinity) ||
      a.nom.localeCompare(b.nom),
  );
  return liste;
}

export function syntheseMeteo(
  chantiers: Chantier[],
  now: Date = new Date(),
  cfg: MeteoChefsConfig = METEO_CHEFS_CONFIG,
): SyntheseMeteo {
  const chefs = regrouper(chantiers, now, cfg, (c) => [
    { id: c.directeur.id, nom: c.directeur.nom ?? SANS_CHEF },
  ]);
  // Grandes zones = sites de rattachement du chantier.
  const zones = regrouper(chantiers, now, cfg, (c) =>
    c.sites.length ? c.sites.map((s) => ({ id: s, nom: s })) : [{ id: null, nom: SANS_SITE }],
  );

  const designes = chefs.filter((c) => c.id !== null);
  const scores = designes.flatMap((c) => (c.score === null ? [] : [c.score]));
  const score = moyenne(scores);
  return {
    chefs,
    zones,
    nbChefs: designes.length,
    nbChefsRenseignes: scores.length,
    nbChantiers: chefs.reduce((n, c) => n + c.total, 0),
    score,
    niveau: niveauDeScore(score, cfg),
    alertes: chefs.flatMap((c) => c.alertes),
  };
}

/** Détail lisible du calcul d'un chef, pour l'explication au toucher. */
export function explicationChef(
  chef: Pick<ChefMeteo, "counts" | "renseignes" | "total" | "score" | "niveau">,
  cfg: MeteoChefsConfig = METEO_CHEFS_CONFIG,
): string {
  const exclus = chef.counts.gris
    ? ` ${chef.counts.gris} chantier${chef.counts.gris > 1 ? "s" : ""} à renseigner exclu${chef.counts.gris > 1 ? "s" : ""} de la moyenne.`
    : "";
  if (chef.score === null) {
    return `Aucun chantier renseigné sur ${chef.total} : pas de moyenne.${exclus}`;
  }
  const termes = (["vert", "orange", "rouge"] as const)
    .filter((k) => chef.counts[k] > 0)
    .map((k) => `${chef.counts[k]} × ${cfg.points[k]} (${SEGMENT_LABEL[k].toLowerCase()})`);
  const somme = (["vert", "orange", "rouge"] as const).reduce(
    (s, k) => s + chef.counts[k] * cfg.points[k],
    0,
  );
  return `${termes.join(" + ")} = ${fmtScore(somme)}, divisé par ${chef.renseignes} chantier${chef.renseignes > 1 ? "s" : ""} renseigné${chef.renseignes > 1 ? "s" : ""} = ${fmtScore(chef.score)}, soit ${NIVEAU_LABEL[chef.niveau]} (${seuilTexte(chef.niveau, cfg)}).${exclus}`;
}

export function seuilTexte(n: Niveau, cfg: MeteoChefsConfig = METEO_CHEFS_CONFIG): string {
  switch (n) {
    case "soleil":
      return `à partir de ${cfg.seuils.soleil}`;
    case "eclaircie":
      return `de ${cfg.seuils.eclaircie} à moins de ${cfg.seuils.soleil}`;
    case "orage":
      return `sous ${cfg.seuils.eclaircie}`;
    default:
      return "aucun chantier renseigné";
  }
}

export function couverture(renseignes: number, total: number): string {
  return `${renseignes} chantier${renseignes > 1 ? "s" : ""} renseigné${renseignes > 1 ? "s" : ""} sur ${total}`;
}
