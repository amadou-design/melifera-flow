// Vue d'ensemble des BU (unités d'activité) : accueil de la CEO et du Président.
// Chaque BU est reliée au compte de son responsable ; ses chantiers sont ceux
// qu'il dirige.
import { fmtDay } from "./dates";
import { meteo, type Meteo } from "./meteo";
import type { Chantier, SuiviRole } from "./types";

export const BU_ROLES: SuiviRole[] = ["dg", "president"];

export interface BuResponsable {
  id: string;
  nom: string;
  fonction: string;
  user_id: string | null;
  /** Le responsable s'est déjà connecté (profil créé). */
  compte_actif: boolean;
}

export interface Bu {
  id: string;
  nom: string;
  description: string;
  responsable: BuResponsable | null;
}

/** Logo affiché sur la carte et la page de chaque BU. */
export function logoBu(id: string): { src: string; alt: string; w: number; h: number } {
  return id === "mflow"
    ? { src: "/brand/mflow-logo.png", alt: "MFlow", w: 288, h: 237 }
    : { src: "/brand/melifera-logo-vert.png", alt: "Melifera", w: 878, h: 166 };
}

/** Écrans de l'app rattachés à une BU, en plus de ses chantiers. */
export const BU_ECRANS: Record<string, { to: string; label: string; texte: string }[]> = {
  production: [
    {
      to: "/suivi/production",
      label: "Production",
      texte: "Objectifs, récoltes et météo du trimestre",
    },
    { to: "/suivi/elevage/synthese", label: "Élevage", texte: "Bovins en direct, aliment, pesées" },
  ],
  valorisation: [
    {
      to: "/suivi/stocks/viande",
      label: "Stock viande",
      texte: "Viande par morceau, entrées et sorties",
    },
  ],
  mflow: [{ to: "/suivi/charges", label: "Charges", texte: "Charges par catégorie, 2024 à 2026" }],
};

export interface ResumeChantiers {
  chantiers: { c: Chantier; w: Meteo }[];
  /** Météo la plus urgente des chantiers, null s'il n'y en a aucun. */
  pire: Meteo | null;
  compte: Record<Meteo["k"], number>;
}

export function chantiersDeBu(
  bu: Bu,
  chantiers: Chantier[],
  now: Date = new Date(),
): ResumeChantiers {
  const uid = bu.responsable?.user_id ?? null;
  const rows = uid
    ? chantiers
        .filter((c) => c.directeur.id === uid)
        .map((c) => ({ c, w: meteo(c, now) }))
        .sort((a, b) => a.w.rank - b.w.rank || a.c.nom.localeCompare(b.c.nom))
    : [];
  const compte = { vert: 0, orange: 0, rouge: 0, gris: 0 };
  for (const r of rows) compte[r.w.k] += 1;
  return { chantiers: rows, pire: rows[0]?.w ?? null, compte };
}

export function texteCompte(r: ResumeChantiers): string {
  const n = r.chantiers.length;
  if (n === 0) return "Aucun chantier suivi pour l'instant";
  const parts = [`${n} chantier${n > 1 ? "s" : ""}`];
  if (r.compte.rouge) parts.push(`${r.compte.rouge} en rouge`);
  if (r.compte.orange) parts.push(`${r.compte.orange} à risque`);
  if (r.compte.gris) parts.push(`${r.compte.gris} à renseigner`);
  return parts.join(" · ");
}

// --- Objectifs d'une BU (fichier de suivi des objectifs) ---------------------

export type StatutTache = "non_demarree" | "en_cours" | "terminee";
export const STATUT_LABEL: Record<StatutTache, string> = {
  non_demarree: "Non démarrée",
  en_cours: "En cours",
  terminee: "Terminée",
};

export interface TacheBu {
  id: string;
  nom: string;
  porteur: string;
  priorite: string;
  /** Délai de la tâche (absent dans le fichier d'origine). */
  echeance?: string | null;
  statut: StatutTache;
  blocage: string | null;
  maj_le: string | null;
  maj_par: string | null;
}

export interface ObjectifBu {
  id: string;
  bloc: string;
  lieu: string;
  objectif: string;
  porteur: string;
  /** Échéance retenue (objectif, sinon action). */
  echeance: string | null;
  echeance_objectif?: string | null;
  echeance_action?: string | null;
  kpi?: string;
  taches: TacheBu[];
}

export interface DetailBu {
  bu: Bu;
  droits: { modifier: boolean; vue_ensemble: boolean };
  objectifs: ObjectifBu[];
}

/** Jours avant l'objectif à partir desquels un objectif peu avancé passe à risque. */
export const OBJECTIF_ALERTE_JOURS = 30;

/**
 * Météo d'un objectif, d'après ses tâches critiques :
 *  - soleil « Atteint » : toutes les tâches terminées ;
 *  - orage « En retard » : échéance dépassée, tâches restantes ;
 *  - couvert « Bloqué » : une tâche restante a un point de blocage ;
 *  - couvert « À risque » : échéance dans moins de 30 jours et moins de la moitié faite ;
 *  - brume « À renseigner » : aucune tâche ;
 *  - soleil « Dans les délais » sinon.
 */
export function meteoObjectif(
  o: ObjectifBu,
  now: Date = new Date(),
): Meteo & { faites: number; total: number; pct: number } {
  const total = o.taches.length;
  const faites = o.taches.filter((t) => t.statut === "terminee").length;
  const pct = total ? Math.round((faites / total) * 100) : 0;
  const base = { faites, total, pct, blocage: null };
  const jours = o.echeance
    ? Math.round(
        (Date.parse(`${o.echeance}T00:00:00Z`) -
          Date.parse(`${now.toISOString().slice(0, 10)}T00:00:00Z`)) /
          86_400_000,
      )
    : null;
  const ech = o.echeance ? fmtDay(o.echeance) : null;
  const bloquee = o.taches.find((t) => t.statut !== "terminee" && t.blocage);
  const jourIso = now.toISOString().slice(0, 10);
  const tacheEnRetard = o.taches
    .filter((t) => t.statut !== "terminee" && t.echeance && t.echeance < jourIso)
    .sort((a, b) => (a.echeance ?? "").localeCompare(b.echeance ?? ""))[0];
  if (total === 0)
    return {
      ...base,
      k: "gris",
      label: "À renseigner",
      scene: "brume",
      rank: 3,
      phrase: "Aucune tâche critique.",
    };
  if (faites === total)
    return {
      ...base,
      k: "vert",
      label: "Atteint",
      scene: "soleil",
      rank: 5,
      phrase: `${faites}/${total} tâches terminées.`,
    };
  if (jours !== null && jours < 0)
    return {
      ...base,
      k: "rouge",
      label: "En retard",
      scene: "orage",
      rank: 0,
      phrase: `Échéance du ${ech} dépassée de ${-jours} j · ${total - faites} tâche${total - faites > 1 ? "s" : ""} restante${total - faites > 1 ? "s" : ""}.`,
    };
  if (tacheEnRetard)
    return {
      ...base,
      k: "orange",
      label: "Tâche en retard",
      scene: "pluie",
      rank: 1,
      phrase: `${tacheEnRetard.nom} : délai du ${fmtDay(tacheEnRetard.echeance)} dépassé.`,
    };
  if (bloquee)
    return {
      ...base,
      k: "orange",
      label: "Bloqué",
      scene: "pluie",
      rank: 1,
      phrase: `${bloquee.nom} : ${bloquee.blocage}`,
    };
  if (jours !== null && jours <= OBJECTIF_ALERTE_JOURS && pct < 50)
    return {
      ...base,
      k: "orange",
      label: "À risque",
      scene: "couvert",
      rank: 2,
      phrase: `Échéance dans ${jours} j, ${pct} % fait.`,
    };
  return {
    ...base,
    k: "vert",
    label: "Dans les délais",
    scene: "soleil",
    rank: 4,
    phrase: ech
      ? `Échéance le ${ech} · ${faites}/${total} tâches terminées.`
      : `${faites}/${total} tâches terminées.`,
  };
}

export interface ResumeObjectifs {
  objectifs: { o: ObjectifBu; w: ReturnType<typeof meteoObjectif> }[];
  pire: Meteo | null;
  compte: Record<Meteo["k"], number>;
  atteints: number;
}

export function resumeObjectifs(objectifs: ObjectifBu[], now: Date = new Date()): ResumeObjectifs {
  const rows = objectifs.map((o) => ({ o, w: meteoObjectif(o, now) }));
  const compte = { vert: 0, orange: 0, rouge: 0, gris: 0 };
  for (const r of rows) compte[r.w.k] += 1;
  const pire = [...rows].sort((a, b) => a.w.rank - b.w.rank)[0]?.w ?? null;
  return {
    objectifs: rows,
    pire,
    compte,
    atteints: rows.filter((r) => r.w.label === "Atteint").length,
  };
}

export function texteObjectifs(r: ResumeObjectifs): string {
  const n = r.objectifs.length;
  const parts = [`${n} objectif${n > 1 ? "s" : ""}`];
  if (r.compte.rouge) parts.push(`${r.compte.rouge} en retard`);
  if (r.compte.orange)
    parts.push(`${r.compte.orange} bloqué${r.compte.orange > 1 ? "s" : ""} ou à risque`);
  if (r.atteints) parts.push(`${r.atteints} atteint${r.atteints > 1 ? "s" : ""}`);
  return parts.join(" · ");
}

/** Libellé lisible d'une date ISO avec l'année (« 1 août 2026 »). */
export function dateLongue(iso: string | null | undefined): string {
  return iso ? `${fmtDay(iso)} ${iso.slice(0, 4)}` : "—";
}

export interface ComptesTaches {
  total: number;
  terminee: number;
  en_cours: number;
  non_demarree: number;
  blocages: number;
}

export function comptesTaches(objectifs: ObjectifBu[]): ComptesTaches {
  const c = { total: 0, terminee: 0, en_cours: 0, non_demarree: 0, blocages: 0 };
  for (const o of objectifs)
    for (const t of o.taches) {
      c.total += 1;
      c[t.statut] += 1;
      if (t.blocage && t.statut !== "terminee") c.blocages += 1;
    }
  return c;
}

export interface Delai {
  date: string;
  type: "objectif" | "tache";
  objectifId: string;
  libelle: string;
  lieu: string;
  enRetard: boolean;
}

/** Délais restants (objectifs non atteints, tâches non terminées), les plus proches d'abord. */
export function prochainsDelais(objectifs: ObjectifBu[], now: Date = new Date()): Delai[] {
  const jour = now.toISOString().slice(0, 10);
  const out: Delai[] = [];
  for (const o of objectifs) {
    const reste = o.taches.some((t) => t.statut !== "terminee") || o.taches.length === 0;
    if (o.echeance && reste)
      out.push({
        date: o.echeance,
        type: "objectif",
        objectifId: o.id,
        libelle: o.objectif,
        lieu: o.lieu,
        enRetard: o.echeance < jour,
      });
    for (const t of o.taches)
      if (t.echeance && t.statut !== "terminee")
        out.push({
          date: t.echeance,
          type: "tache",
          objectifId: o.id,
          libelle: t.nom,
          lieu: o.lieu,
          enRetard: t.echeance < jour,
        });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

export interface ObjectifForm {
  bloc: string;
  lieu: string;
  objectif: string;
  porteur: string;
  echeance: string;
  kpi: string;
}
export interface TacheForm {
  nom: string;
  porteur: string;
  priorite: string;
  echeance: string;
  statut: StatutTache;
  blocage: string;
}
export const PRIORITES = ["Priorité 1", "Priorité 2", "Priorité 3"];
