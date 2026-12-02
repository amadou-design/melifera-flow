// Objectifs de production (embouche et agriculture) et météo du trimestre.
//
// Trois niveaux reliés : annuel (toute l'entreprise) → trimestriel (tous
// sites ou réparti par site) → mensuel (dans le trimestre, même site).
//
// Météo d'un trimestre, pour chaque produit :
//   attendu à date = objectif de chaque mois × part du mois écoulée
//     (sans objectifs mensuels : objectif du trimestre réparti à parts
//     égales sur ses 3 mois) ;
//   score = réalisé ÷ attendu à date × 100.
// Soleil à partir de 90 %, éclaircie de 70 % à moins de 90 %, orage sous 70 %.
// « À renseigner » : produit saisi à la main sans aucune saisie sur le
// trimestre commencé. « À venir » : trimestre pas encore commencé.
// Météo globale : moyenne des scores des produits, chacun plafonné à 100
// pour qu'un produit en avance ne cache pas un produit en retard.
import type { Meteo, MeteoCle, Scene } from "./meteo";

export const PRODUCTION_CONFIG = {
  seuils: { soleil: 90, eclaircie: 70 },
  plafond: 100,
} as const;

export type NiveauProd =
  "soleil" | "eclaircie" | "orage" | "a_renseigner" | "a_venir" | "sans_objectif";

export const NIVEAU_PROD_LABEL: Record<NiveauProd, string> = {
  soleil: "Soleil",
  eclaircie: "Éclaircie",
  orage: "Orage",
  a_renseigner: "À renseigner",
  a_venir: "À venir",
  sans_objectif: "Sans objectif",
};

const NIVEAU_SCENE: Record<NiveauProd, { scene: Scene; k: MeteoCle }> = {
  soleil: { scene: "soleil", k: "vert" },
  eclaircie: { scene: "couvert", k: "orange" },
  orage: { scene: "orage", k: "rouge" },
  a_renseigner: { scene: "brume", k: "gris" },
  a_venir: { scene: "brume", k: "gris" },
  sans_objectif: { scene: "brume", k: "gris" },
};

export function meteoDeNiveauProd(n: NiveauProd): Meteo {
  const { scene, k } = NIVEAU_SCENE[n];
  return { k, scene, label: NIVEAU_PROD_LABEL[n], rank: 0, phrase: "", blocage: null };
}

export function cleDeNiveau(n: NiveauProd): MeteoCle {
  return NIVEAU_SCENE[n].k;
}

export interface Produit {
  id: string;
  nom: string;
  unite: string;
  source: "saisie" | "registre";
}
export interface SiteProd {
  id: string;
  code: string;
  nom: string;
  activite: string;
}
export interface Objectif {
  id: string;
  produit_id: string;
  trimestre: number | null;
  mois: number | null;
  site_id: string | null;
  quantite: number;
  note: string;
  maj_le: string;
  maj_par: string | null;
}
export interface Realise {
  produit_id: string;
  site_id: string;
  mois: number;
  quantite: number;
  saisies: number;
  derniere: string;
}
export interface VueProduction {
  annee: number;
  aujourdhui: string;
  droits: { objectifs_annuels: boolean; objectifs: boolean; saisie: boolean; sites: boolean };
  produits: Produit[];
  sites: SiteProd[];
  objectifs: Objectif[];
  realise: Realise[];
}

export interface SaisieProduction {
  id: string;
  produit_id: string;
  site: string;
  site_id: string;
  date: string;
  quantite: number;
  note: string;
  auteur: string | null;
  saisie_le: string;
  annulee: boolean;
  annulable: boolean;
}
export interface EcranSaisieProduction {
  aujourdhui: string;
  produits: { id: string; nom: string; unite: string }[];
  sites: { id: string; code: string; nom: string }[];
  saisies: SaisieProduction[];
}

export const MOIS_NOMS = [
  "janvier",
  "février",
  "mars",
  "avril",
  "mai",
  "juin",
  "juillet",
  "août",
  "septembre",
  "octobre",
  "novembre",
  "décembre",
];
export const MOIS_COURTS = [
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

export function trimestreDe(mois: number): number {
  return Math.floor((mois - 1) / 3) + 1;
}
export function moisDuTrimestre(t: number): number[] {
  return [3 * t - 2, 3 * t - 1, 3 * t];
}
export function libelleTrimestre(t: number): string {
  const m = moisDuTrimestre(t);
  return `T${t} (${MOIS_COURTS[m[0]! - 1]} – ${MOIS_COURTS[m[2]! - 1]})`;
}

/** Part écoulée d'un mois à la date du jour (0 à venir, 1 terminé). */
export function partEcoulee(annee: number, mois: number, aujourdhui: string): number {
  const [y, m, d] = aujourdhui.split("-").map(Number) as [number, number, number];
  if (annee < y || (annee === y && mois < m)) return 1;
  if (annee > y || mois > m) return 0;
  const jours = new Date(Date.UTC(annee, mois, 0)).getUTCDate();
  return d / jours;
}

const n = (x: unknown) => Number(x ?? 0);

export function objectifAnnuel(v: VueProduction, produit: string): Objectif | null {
  return v.objectifs.find((o) => o.produit_id === produit && o.trimestre === null) ?? null;
}

export type ModeTrimestre = "aucun" | "global" | "sites";

export interface ObjectifsTrimestre {
  mode: ModeTrimestre;
  /** Ligne globale (mode global) ou une ligne par site (mode sites). */
  lignes: Objectif[];
  total: number | null;
}

export function objectifsTrimestre(
  v: VueProduction,
  produit: string,
  t: number,
): ObjectifsTrimestre {
  const lignes = v.objectifs.filter(
    (o) => o.produit_id === produit && o.trimestre === t && o.mois === null,
  );
  if (lignes.length === 0) return { mode: "aucun", lignes, total: null };
  const mode: ModeTrimestre = lignes.some((o) => o.site_id !== null) ? "sites" : "global";
  return { mode, lignes, total: lignes.reduce((s, o) => s + n(o.quantite), 0) };
}

export function objectifsMois(
  v: VueProduction,
  produit: string,
  t: number,
  site: string | null,
): Objectif[] {
  return v.objectifs
    .filter(
      (o) => o.produit_id === produit && o.trimestre === t && o.mois !== null && o.site_id === site,
    )
    .sort((a, b) => n(a.mois) - n(b.mois));
}

/** Réalisé d'un produit sur des mois, pour un site (ou tous si null). */
export function realiseSur(
  v: VueProduction,
  produit: string,
  mois: number[],
  site: string | null = null,
): { quantite: number; saisies: number; derniere: string | null } {
  let quantite = 0;
  let saisies = 0;
  let derniere: string | null = null;
  for (const r of v.realise) {
    if (r.produit_id !== produit || !mois.includes(r.mois)) continue;
    if (site !== null && r.site_id !== site) continue;
    quantite += n(r.quantite);
    saisies += n(r.saisies);
    if (!derniere || r.derniere > derniere) derniere = r.derniere;
  }
  return { quantite, saisies, derniere };
}

/**
 * Attendu à date pour une ligne trimestrielle (site ou global) : objectifs
 * mensuels × part écoulée ; un mois sans objectif reçoit sa part du reste.
 */
export function attenduTrimestre(
  v: VueProduction,
  produit: string,
  t: number,
  site: string | null,
  objectif: number,
): number {
  const mensuels = objectifsMois(v, produit, t, site);
  const fixes = new Map(mensuels.map((o) => [n(o.mois), n(o.quantite)]));
  const mois = moisDuTrimestre(t);
  const manquants = mois.filter((m) => !fixes.has(m));
  const reste = Math.max(0, objectif - [...fixes.values()].reduce((s, q) => s + q, 0));
  const parManquant = manquants.length ? reste / manquants.length : 0;
  return mois.reduce(
    (s, m) => s + (fixes.get(m) ?? parManquant) * partEcoulee(v.annee, m, v.aujourdhui),
    0,
  );
}

export function niveauDeScoreProd(score: number | null): NiveauProd {
  if (score === null) return "a_renseigner";
  if (score >= PRODUCTION_CONFIG.seuils.soleil) return "soleil";
  if (score >= PRODUCTION_CONFIG.seuils.eclaircie) return "eclaircie";
  return "orage";
}

export interface LigneMeteo {
  site_id: string | null;
  site: string;
  objectif: number;
  attendu: number;
  realise: number;
  score: number | null;
  niveau: NiveauProd;
}

export interface ProduitMeteo {
  produit: Produit;
  mode: ModeTrimestre;
  objectif: number | null;
  attendu: number;
  realise: number;
  score: number | null;
  niveau: NiveauProd;
  lignes: LigneMeteo[];
  /** Réalisé sur des sites sans objectif ce trimestre (mode par site). */
  horsObjectif: number;
  phrase: string;
}

export interface MeteoTrimestre {
  annee: number;
  trimestre: number;
  commence: boolean;
  produits: ProduitMeteo[];
  score: number | null;
  niveau: NiveauProd;
}

function evaluer(
  produit: Produit,
  objectif: number,
  attendu: number,
  realise: number,
  saisies: number,
  commence: boolean,
): { score: number | null; niveau: NiveauProd } {
  if (!commence) return { score: null, niveau: "a_venir" };
  if (produit.source === "saisie" && saisies === 0 && objectif > 0)
    return { score: null, niveau: "a_renseigner" };
  if (attendu <= 0)
    return objectif > 0
      ? { score: null, niveau: "a_venir" }
      : { score: null, niveau: "sans_objectif" };
  const score = (realise / attendu) * 100;
  return { score, niveau: niveauDeScoreProd(score) };
}

export function fmtQte(q: number | null | undefined, unite = ""): string {
  if (q === null || q === undefined || Number.isNaN(q)) return "—";
  const s = q.toLocaleString("fr-FR", { maximumFractionDigits: unite === "têtes" ? 0 : 1 });
  return unite ? `${s} ${unite}` : s;
}
export function fmtPct(score: number | null): string {
  return score === null ? "—" : `${Math.round(score)} %`;
}

export function meteoTrimestre(v: VueProduction, t: number): MeteoTrimestre {
  const mois = moisDuTrimestre(t);
  const commence = partEcoulee(v.annee, mois[0]!, v.aujourdhui) > 0;
  const nomSite = (id: string | null) =>
    id === null ? "Tous sites" : (v.sites.find((s) => s.id === id)?.nom ?? "Site");
  const produits: ProduitMeteo[] = v.produits.map((p) => {
    const ot = objectifsTrimestre(v, p.id, t);
    const tous = realiseSur(v, p.id, mois);
    if (ot.mode === "aucun") {
      return {
        produit: p,
        mode: ot.mode,
        objectif: null,
        attendu: 0,
        realise: tous.quantite,
        score: null,
        niveau: commence ? "sans_objectif" : "a_venir",
        lignes: [],
        horsObjectif: 0,
        phrase: "Aucun objectif fixé pour ce trimestre.",
      };
    }
    const lignes: LigneMeteo[] = ot.lignes.map((o) => {
      const r = realiseSur(v, p.id, mois, o.site_id);
      const attendu = attenduTrimestre(v, p.id, t, o.site_id, n(o.quantite));
      const e = evaluer(p, n(o.quantite), attendu, r.quantite, r.saisies, commence);
      return {
        site_id: o.site_id,
        site: nomSite(o.site_id),
        objectif: n(o.quantite),
        attendu,
        realise: r.quantite,
        ...e,
      };
    });
    lignes.sort((a, b) => a.site.localeCompare(b.site));
    const objectif = ot.total ?? 0;
    const attendu = lignes.reduce((s, l) => s + l.attendu, 0);
    const realise = tous.quantite;
    const horsObjectif =
      ot.mode === "sites" ? realise - lignes.reduce((s, l) => s + l.realise, 0) : 0;
    const e = evaluer(p, objectif, attendu, realise, tous.saisies, commence);
    let phrase: string;
    if (e.niveau === "a_venir") phrase = "Le trimestre n'a pas commencé.";
    else if (e.niveau === "a_renseigner") phrase = "Aucune production saisie sur ce trimestre.";
    else
      phrase = `${fmtQte(realise, p.unite)} réalisés pour ${fmtQte(attendu, p.unite)} attendus à date (objectif ${fmtQte(objectif, p.unite)}).`;
    return {
      produit: p,
      mode: ot.mode,
      objectif,
      attendu,
      realise,
      horsObjectif,
      lignes,
      phrase,
      ...e,
    };
  });
  const notes = produits.flatMap((p) =>
    p.score === null ? [] : [Math.min(PRODUCTION_CONFIG.plafond, p.score)],
  );
  const score = notes.length ? notes.reduce((a, b) => a + b, 0) / notes.length : null;
  const niveau: NiveauProd = !commence
    ? "a_venir"
    : score === null
      ? produits.some((p) => p.niveau === "a_renseigner")
        ? "a_renseigner"
        : "sans_objectif"
      : niveauDeScoreProd(score);
  return { annee: v.annee, trimestre: t, commence, produits, score, niveau };
}

export interface ResumeAnnuel {
  produit: Produit;
  objectif: number | null;
  /** Somme des objectifs des trimestres fixés. */
  reparti: number;
  trimestres: { t: number; mode: ModeTrimestre; total: number | null; realise: number }[];
  realise: number;
  /** Objectif annuel moins somme des trimestres (négatif = dépassement). */
  reste: number | null;
}

export function resumeAnnuel(v: VueProduction, produit: Produit): ResumeAnnuel {
  const a = objectifAnnuel(v, produit.id);
  const trimestres = [1, 2, 3, 4].map((t) => {
    const ot = objectifsTrimestre(v, produit.id, t);
    return {
      t,
      mode: ot.mode,
      total: ot.total,
      realise: realiseSur(v, produit.id, moisDuTrimestre(t)).quantite,
    };
  });
  const reparti = trimestres.reduce((s, x) => s + (x.total ?? 0), 0);
  return {
    produit,
    objectif: a ? n(a.quantite) : null,
    reparti,
    trimestres,
    realise: trimestres.reduce((s, x) => s + x.realise, 0),
    reste: a ? n(a.quantite) - reparti : null,
  };
}

/** Écart entre un objectif et la somme de ses sous-objectifs, en clair. */
export function texteEcart(
  reste: number | null,
  unite: string,
): { texte: string; ok: boolean } | null {
  if (reste === null) return null;
  const r = Math.round(reste * 100) / 100;
  if (r === 0) return { texte: "Entièrement réparti", ok: true };
  if (r > 0) return { texte: `Reste à répartir : ${fmtQte(r, unite)}`, ok: false };
  return { texte: `Dépassement : ${fmtQte(-r, unite)} de plus que l'objectif`, ok: false };
}

export function trimestreCourant(aujourdhui: string): { annee: number; trimestre: number } {
  const [y, m] = aujourdhui.split("-").map(Number) as [number, number];
  return { annee: y, trimestre: trimestreDe(m) };
}

/** Rôles qui ouvrent l'écran Production (le responsable embouche est directeur). */
export const PRODUCTION_ROLES = ["dg", "president", "directeur", "chef_site"] as const;
