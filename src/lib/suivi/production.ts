// Objectifs de production par site et par mois, et météo.
//
// Modèle (comme le fichier Excel des sites) : pour chaque site et chaque
// produit, une « quantité à produire » sur l'année, puis les 12 mois. Un
// mois non fixé reçoit sa part du reste (année − mois fixés, à parts
// égales). Les trimestres sont la somme de leurs mois. La cible annuelle
// de l'entreprise (DG) est facultative et comparée à la somme des sites.
//
// Météo (d'un trimestre ou de l'année à date), pour chaque produit :
//   attendu à date = objectif de chaque mois × part du mois écoulée ;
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
export interface Culture {
  id: string;
  libelle: string;
  produit_id: string | null;
  superficie_ha: number | null;
  a_confirmer: boolean;
  note: string;
}
export interface SiteProd {
  id: string;
  code: string;
  nom: string;
  activite: string;
  superficie_ha?: number | null;
  superficie_exploitee_ha?: number | null;
  superficie_disponible_ha?: number | null;
  foncier?: "" | "propriete" | "location";
  a_confirmer?: boolean;
  note?: string;
  cultures?: Culture[];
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
  if (t === 0) return "Année à date";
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
  return (
    v.objectifs.find(
      (o) => o.produit_id === produit && o.trimestre === null && o.site_id === null,
    ) ?? null
  );
}

export type ModeTrimestre = "aucun" | "sites";

/** Cible annuelle de l'entreprise (DG), facultative. */
export function cibleEntreprise(v: VueProduction, produit: string): number | null {
  const o = v.objectifs.find(
    (x) =>
      x.produit_id === produit && x.site_id === null && x.mois === null && x.trimestre === null,
  );
  return o ? n(o.quantite) : null;
}

export interface MoisPlan {
  mois: number;
  quantite: number;
  /** true : fixé ; false : part du reste de l'année. */
  fixe: boolean;
}
export interface PlanSite {
  produit_id: string;
  site_id: string;
  annuel: number;
  mois: MoisPlan[];
  /** Année − somme des mois fixés (ce qui est réparti sur les mois non fixés). */
  reste: number;
  note: string;
  maj_par: string | null;
  maj_le: string;
}

/** Plan d'un site pour un produit (null si aucune quantité à produire). */
export function planSite(v: VueProduction, produit: string, site: string): PlanSite | null {
  const lignes = v.objectifs.filter((o) => o.produit_id === produit && o.site_id === site);
  const a = lignes.find((o) => o.mois === null);
  if (!a) return null;
  const fixes = new Map(
    lignes.filter((o) => o.mois !== null).map((o) => [n(o.mois), n(o.quantite)]),
  );
  const somme = [...fixes.values()].reduce((s, q) => s + q, 0);
  const annuel = n(a.quantite);
  const reste = annuel - somme;
  const libres = 12 - fixes.size;
  const part = libres > 0 ? Math.max(0, reste) / libres : 0;
  return {
    produit_id: produit,
    site_id: site,
    annuel,
    reste,
    note: a.note,
    maj_par: a.maj_par,
    maj_le: a.maj_le,
    mois: Array.from({ length: 12 }, (_, i) => {
      const m = i + 1;
      const f = fixes.get(m);
      return { mois: m, quantite: f ?? part, fixe: f !== undefined };
    }),
  };
}

/** Tous les plans de site d'un produit. */
export function plansProduit(v: VueProduction, produit: string): PlanSite[] {
  const sites = [
    ...new Set(
      v.objectifs
        .filter((o) => o.produit_id === produit && o.site_id !== null && o.mois === null)
        .map((o) => o.site_id as string),
    ),
  ];
  return sites.flatMap((s) => {
    const p = planSite(v, produit, s);
    return p ? [p] : [];
  });
}

/** Objectif et attendu à date d'un plan sur des mois donnés. */
export function objectifSur(v: VueProduction, plan: PlanSite, mois: number[]) {
  let objectif = 0;
  let attendu = 0;
  for (const m of plan.mois) {
    if (!mois.includes(m.mois)) continue;
    objectif += m.quantite;
    attendu += m.quantite * partEcoulee(v.annee, m.mois, v.aujourdhui);
  }
  return { objectif, attendu };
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
  /** Réalisé sur des sites sans objectif sur la période. */
  horsObjectif: number;
  phrase: string;
}

export interface MeteoTrimestre {
  annee: number;
  /** 1 à 4, ou 0 pour l'année à date. */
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
  if (produit.source === "saisie" && saisies === 0 && attendu > 0)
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
  const s = q.toLocaleString("fr-FR", {
    maximumFractionDigits: unite === "têtes" || unite === "noix" ? 0 : 1,
  });
  return unite ? `${s} ${unite}` : s;
}
export function fmtPct(score: number | null): string {
  return score === null ? "—" : `${Math.round(score)} %`;
}
export function fmtHa(ha: number | null | undefined): string {
  if (ha === null || ha === undefined) return "—";
  return `${ha.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} ha`;
}

export function nomSite(v: VueProduction, id: string | null): string {
  return id === null ? "Tous sites" : (v.sites.find((s) => s.id === id)?.nom ?? "Site");
}

/** Météo d'une période : un trimestre (1 à 4) ou l'année à date (0). */
export function meteoPeriode(v: VueProduction, t: number): MeteoTrimestre {
  const mois = t === 0 ? Array.from({ length: 12 }, (_, i) => i + 1) : moisDuTrimestre(t);
  const commence = partEcoulee(v.annee, mois[0]!, v.aujourdhui) > 0;
  const produits: ProduitMeteo[] = v.produits.map((p) => {
    const plans = plansProduit(v, p.id);
    const tous = realiseSur(v, p.id, mois);
    const lignes: LigneMeteo[] = plans
      .map((pl) => {
        const r = realiseSur(v, p.id, mois, pl.site_id);
        const o = objectifSur(v, pl, mois);
        const e = evaluer(p, o.objectif, o.attendu, r.quantite, r.saisies, commence);
        return {
          site_id: pl.site_id,
          site: nomSite(v, pl.site_id),
          objectif: o.objectif,
          attendu: o.attendu,
          realise: r.quantite,
          ...e,
        };
      })
      .filter((l) => l.objectif > 0 || l.realise > 0);
    if (lignes.length === 0) {
      return {
        produit: p,
        mode: "aucun",
        objectif: null,
        attendu: 0,
        realise: tous.quantite,
        score: null,
        niveau: commence ? "sans_objectif" : "a_venir",
        lignes: [],
        horsObjectif: 0,
        phrase: "Aucun objectif fixé sur cette période.",
      };
    }
    lignes.sort((a, b) => b.objectif - a.objectif || a.site.localeCompare(b.site));
    const objectif = lignes.reduce((s, l) => s + l.objectif, 0);
    const attendu = lignes.reduce((s, l) => s + l.attendu, 0);
    const realise = tous.quantite;
    const horsObjectif = realise - lignes.reduce((s, l) => s + l.realise, 0);
    const e = evaluer(p, objectif, attendu, realise, tous.saisies, commence);
    let phrase: string;
    if (e.niveau === "a_venir") phrase = "La période n'a pas commencé.";
    else if (e.niveau === "a_renseigner") phrase = "Aucune production saisie sur cette période.";
    else
      phrase = `${fmtQte(realise, p.unite)} réalisés pour ${fmtQte(attendu, p.unite)} attendus à date (objectif ${fmtQte(objectif, p.unite)}).`;
    return {
      produit: p,
      mode: "sites",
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

export function meteoTrimestre(v: VueProduction, t: number): MeteoTrimestre {
  return meteoPeriode(v, t);
}

export interface ResumeAnnuel {
  produit: Produit;
  /** Cible annuelle de l'entreprise (DG), facultative. */
  objectif: number | null;
  /** Somme des quantités à produire des sites. */
  reparti: number;
  sites: number;
  trimestres: { t: number; total: number | null; realise: number }[];
  realise: number;
  /** Cible entreprise moins somme des sites (négatif = sites au-dessus). */
  reste: number | null;
}

export function resumeAnnuel(v: VueProduction, produit: Produit): ResumeAnnuel {
  const plans = plansProduit(v, produit.id);
  const cible = cibleEntreprise(v, produit.id);
  const trimestres = [1, 2, 3, 4].map((t) => {
    const mois = moisDuTrimestre(t);
    const total = plans.length
      ? plans.reduce((s, pl) => s + objectifSur(v, pl, mois).objectif, 0)
      : null;
    return { t, total, realise: realiseSur(v, produit.id, mois).quantite };
  });
  const reparti = plans.reduce((s, pl) => s + pl.annuel, 0);
  return {
    produit,
    objectif: cible,
    reparti,
    sites: plans.length,
    trimestres,
    realise: trimestres.reduce((s, x) => s + x.realise, 0),
    reste: cible === null ? null : cible - reparti,
  };
}

/** Surface d'un site consacrée à un produit (somme de ses cultures), null si inconnue. */
export function surfaceProduit(site: SiteProd, produit: string): number | null {
  const cs = (site.cultures ?? []).filter((c) => c.produit_id === produit);
  if (!cs.length || cs.every((c) => c.superficie_ha === null)) return null;
  return cs.reduce((s, c) => s + n(c.superficie_ha), 0);
}

export interface PartSite {
  site: SiteProd;
  surface: number | null;
  realise: number;
  objectif: number;
  partProduction: number | null;
  partSurface: number | null;
  /** Réalisé par hectare (null si surface inconnue ou nulle). */
  rendement: number | null;
  /** Objectif par hectare. */
  rendementObjectif: number | null;
  aConfirmer: boolean;
}

/**
 * Part de chaque site dans la production d'un produit (réalisé de l'année
 * à date) face à sa part de la surface consacrée à ce produit.
 */
export function partsSites(
  v: VueProduction,
  produit: string,
): { lignes: PartSite[]; totalRealise: number; totalSurface: number; surfacesInconnues: number } {
  const mois = Array.from({ length: 12 }, (_, i) => i + 1);
  const lignes0 = v.sites
    .map((site) => {
      const cultive = (site.cultures ?? []).some((c) => c.produit_id === produit);
      const pl = planSite(v, produit, site.id);
      const realise = realiseSur(v, produit, mois, site.id).quantite;
      if (!cultive && !pl && realise === 0) return null;
      return {
        site,
        surface: surfaceProduit(site, produit),
        realise,
        objectif: pl?.annuel ?? 0,
        aConfirmer: (site.cultures ?? []).some((c) => c.produit_id === produit && c.a_confirmer),
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);
  const totalRealise = lignes0.reduce((s, l) => s + l.realise, 0);
  const totalSurface = lignes0.reduce((s, l) => s + (l.surface ?? 0), 0);
  const lignes: PartSite[] = lignes0
    .map((l) => ({
      ...l,
      partProduction: totalRealise > 0 ? (l.realise / totalRealise) * 100 : null,
      partSurface: l.surface !== null && totalSurface > 0 ? (l.surface / totalSurface) * 100 : null,
      rendement: l.surface ? l.realise / l.surface : null,
      rendementObjectif: l.surface && l.objectif ? l.objectif / l.surface : null,
    }))
    .sort((a, b) => b.realise - a.realise || (b.surface ?? 0) - (a.surface ?? 0));
  return {
    lignes,
    totalRealise,
    totalSurface,
    surfacesInconnues: lignes.filter((l) => l.surface === null).length,
  };
}

/** Sites avec une surface (production agricole), et leur part de la surface exploitée. */
export function surfacesSites(v: VueProduction) {
  const sites = v.sites.filter((s) => s.superficie_ha != null || s.superficie_exploitee_ha != null);
  const exploitee = sites.reduce((s, x) => s + n(x.superficie_exploitee_ha), 0);
  const totale = sites.reduce((s, x) => s + n(x.superficie_ha ?? x.superficie_exploitee_ha), 0);
  const disponible = sites.reduce((s, x) => s + n(x.superficie_disponible_ha), 0);
  return {
    sites: sites.map((s) => ({
      site: s,
      part: exploitee > 0 ? (n(s.superficie_exploitee_ha) / exploitee) * 100 : null,
    })),
    exploitee,
    totale,
    disponible,
    location: sites
      .filter((s) => s.foncier === "location")
      .reduce((a, x) => a + n(x.superficie_exploitee_ha), 0),
  };
}

/** Produits suivis sur un site (ceux de ses cultures, dans l'ordre des produits). */
export function produitsDuSite(v: VueProduction, site: SiteProd): Produit[] {
  const ids = new Set((site.cultures ?? []).map((c) => c.produit_id).filter(Boolean));
  const avecPlan = new Set(
    v.objectifs.filter((o) => o.site_id === site.id).map((o) => o.produit_id),
  );
  return v.produits.filter((p) => ids.has(p.id) || avecPlan.has(p.id));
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

// ---------------------------------------------------------------------
// Détail d'un produit (clic sur sa carte météo)
// ---------------------------------------------------------------------
export interface PointCourbe {
  mois: number;
  /** Objectif du mois (somme des sites), null si aucun objectif fixé. */
  objectif: number | null;
  /** Réalisé du mois ; null pour un mois pas encore commencé. */
  realise: number | null;
  objectifCumul: number | null;
  realiseCumul: number | null;
}

/**
 * Courbe d'un produit sur l'année : réalisé de chaque mois face à l'objectif
 * mensuel (somme des plans des sites, ou d'un seul site), et les cumuls.
 */
export function courbeProduit(
  v: VueProduction,
  produit: string,
  site: string | null = null,
): PointCourbe[] {
  const plans = plansProduit(v, produit).filter((p) => site === null || p.site_id === site);
  let oc = 0;
  let rc = 0;
  return Array.from({ length: 12 }, (_, i) => {
    const m = i + 1;
    const objectif = plans.length ? plans.reduce((s, p) => s + p.mois[i]!.quantite, 0) : null;
    const commence = partEcoulee(v.annee, m, v.aujourdhui) > 0;
    const realise = commence ? realiseSur(v, produit, [m], site).quantite : null;
    if (objectif !== null) oc += objectif;
    if (realise !== null) rc += realise;
    return {
      mois: m,
      objectif,
      realise,
      objectifCumul: objectif === null ? null : oc,
      realiseCumul: realise === null ? null : rc,
    };
  });
}

export interface PartCirculaire {
  site: SiteProd;
  quantite: number;
  /** En % du total (0 à 100). */
  part: number;
  /** Position fixe du site dans la liste des sites (pour sa couleur). */
  rang: number;
}

/**
 * Part de chaque site dans un produit sur l'année : le réalisé à date, ou les
 * objectifs tant que rien n'est réalisé.
 */
export function partsCirculaires(
  v: VueProduction,
  produit: string,
): { base: "realise" | "objectif" | "aucune"; total: number; parts: PartCirculaire[] } {
  const tousMois = Array.from({ length: 12 }, (_, i) => i + 1);
  const realises = v.sites.map((s, rang) => ({
    site: s,
    rang,
    quantite: realiseSur(v, produit, tousMois, s.id).quantite,
  }));
  let base: "realise" | "objectif" = "realise";
  let lignes = realises;
  if (!realises.some((r) => r.quantite > 0)) {
    base = "objectif";
    lignes = v.sites.map((s, rang) => ({
      site: s,
      rang,
      quantite: planSite(v, produit, s.id)?.annuel ?? 0,
    }));
  }
  lignes = lignes.filter((l) => l.quantite > 0);
  const total = lignes.reduce((s, l) => s + l.quantite, 0);
  if (total <= 0) return { base: "aucune", total: 0, parts: [] };
  return {
    base,
    total,
    parts: lignes
      .map((l) => ({ ...l, part: (l.quantite / total) * 100 }))
      .sort((a, b) => b.quantite - a.quantite),
  };
}
