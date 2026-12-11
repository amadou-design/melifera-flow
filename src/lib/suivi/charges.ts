// Charges par catégorie (fichier « Classification des charges Melifera
// 2024-2026 »). Lecture réservée à la CEO et au Président : la base refuse
// tout autre compte. Calculs purs (regroupement par période) ici.
import type { SuiviRole } from "./types";

export type Nature = "fixe" | "variable" | "investissement" | "a_verifier";
export type Pas = "mois" | "trimestre" | "annee";

export interface CategorieCharge {
  id: string;
  libelle: string;
  nature: Nature;
  description: string;
  ordre: number;
}

export interface MoisCharge {
  categorie: string;
  /** AAAA-MM */
  mois: string;
  montant: number;
  nb: number;
}

export interface TrimestreControle {
  trimestre: string;
  /** Total des comptes 6 et 8 importés. */
  extrait: number;
  /** Total des charges du compte de résultat Odoo. */
  odoo: number;
  /** Comptes 2 (investissements), hors compte de résultat. */
  investissements: number;
}

export interface VueCharges {
  categories: CategorieCharge[];
  mois: MoisCharge[];
  trimestres?: TrimestreControle[];
  droits?: { import: boolean };
  controle: {
    lignes: number;
    doublons_possibles: { nb: number; montant: number };
    reports: { nb: number; montant: number };
    sans_date: number;
    premiere: string | null;
    derniere: string | null;
    import: string | null;
    avoirs?: { nb: number; montant: number };
    dernier_import?: { fichier: string; le: string; par: string | null } | null;
  };
}

export interface LigneCharge {
  id: string;
  annee: number;
  date: string | null;
  piece: string | null;
  libelle: string;
  montant: number;
  site: string | null;
  compte: string | null;
  partenaire?: string | null;
  analytique?: string | null;
  statut: "compte" | "doublon_possible" | "nul" | "report";
  remarque: string | null;
  commentaire: string | null;
}

/** Rôles qui ouvrent l'écran (la base vérifie en plus le droit réel). */
export const CHARGES_ROLES: SuiviRole[] = ["dg", "president"];

export const NATURES: Nature[] = ["fixe", "variable", "investissement", "a_verifier"];

export const NATURE_LABEL: Record<Nature, string> = {
  fixe: "Charges fixes",
  variable: "Charges variables",
  investissement: "Investissements",
  a_verifier: "À vérifier",
};

export const NATURE_AIDE: Record<Nature, string> = {
  fixe: "rémunérations, loyers, électricité, assurances…",
  variable: "bétail, semences, aliment, carburant, frais bancaires…",
  investissement: "installations, matériel, bâtiments, véhicules…",
  a_verifier: "écritures dont l'imputation reste à confirmer",
};

/** Palette catégorielle validée (ordre fixe), « Autres » en gris. */
export const SERIE = [
  "#257de0",
  "#f47230",
  "#00b894",
  "#f2a600",
  "#ee7fac",
  "#008a17",
  "#6a4ce2",
] as const;
export const AUTRES = "#8a8a8a";
export const MAX_COURBES = SERIE.length;

export const NATURE_COULEUR: Record<Nature, string> = {
  fixe: SERIE[0],
  variable: SERIE[1],
  investissement: SERIE[2],
  a_verifier: SERIE[6],
};

const MOIS_COURT = [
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

/** Clé de période d'un mois AAAA-MM selon le pas. */
export function cleePeriode(mois: string, pas: Pas): string {
  const [a, m] = mois.split("-").map(Number) as [number, number];
  if (pas === "annee") return String(a);
  if (pas === "trimestre") return `${a}-T${Math.ceil(m / 3)}`;
  return mois;
}

export function libellePeriode(cle: string, pas: Pas): string {
  if (pas === "annee") return cle;
  if (pas === "trimestre") {
    const [a, t] = cle.split("-T");
    return `T${t} ${a}`;
  }
  const [a, m] = cle.split("-").map(Number) as [number, number];
  return `${MOIS_COURT[m - 1]} ${String(a).slice(2)}`;
}

/** Toutes les périodes entre deux mois (inclus), sans trou. */
export function periodes(debut: string, fin: string, pas: Pas): string[] {
  const out: string[] = [];
  let [a, m] = debut.split("-").map(Number) as [number, number];
  const [af, mf] = fin.split("-").map(Number) as [number, number];
  while (a < af || (a === af && m <= mf)) {
    const c = cleePeriode(`${a}-${String(m).padStart(2, "0")}`, pas);
    if (out[out.length - 1] !== c) out.push(c);
    m += 1;
    if (m > 12) {
      m = 1;
      a += 1;
    }
  }
  return out;
}

export function anneesDisponibles(v: VueCharges): number[] {
  return [...new Set(v.mois.map((m) => Number(m.mois.slice(0, 4))))].sort();
}

/** Lignes mensuelles de l'année choisie (null = toutes). */
export function filtrerAnnee(v: VueCharges, annee: number | null): MoisCharge[] {
  return annee === null ? v.mois : v.mois.filter((m) => m.mois.startsWith(`${annee}-`));
}

/** Total par catégorie. */
export function totauxCategories(mois: MoisCharge[]): Map<string, number> {
  const t = new Map<string, number>();
  for (const m of mois) t.set(m.categorie, (t.get(m.categorie) ?? 0) + Number(m.montant));
  return t;
}

/** Total par nature. */
export function totauxNatures(v: VueCharges, mois: MoisCharge[]): Record<Nature, number> {
  const nat = new Map(v.categories.map((c) => [c.id, c.nature]));
  const out: Record<Nature, number> = { fixe: 0, variable: 0, investissement: 0, a_verifier: 0 };
  for (const m of mois) {
    const n = nat.get(m.categorie);
    if (n) out[n] += Number(m.montant);
  }
  return out;
}

/** Catégories d'une nature, de la plus lourde à la plus légère (sur toute la période). */
export function categoriesTriees(v: VueCharges, nature: Nature): CategorieCharge[] {
  const t = totauxCategories(v.mois);
  return v.categories
    .filter((c) => c.nature === nature)
    .sort((a, b) => (t.get(b.id) ?? 0) - (t.get(a.id) ?? 0) || a.ordre - b.ordre);
}

/**
 * Données de la courbe : une ligne par période, une colonne par série.
 * `series` associe chaque catégorie à sa série (une catégorie absente va
 * dans « autres » si `autres` est fourni, sinon elle est ignorée).
 */
export function donneesCourbe(
  mois: MoisCharge[],
  pas: Pas,
  serieDe: (categorie: string) => string | null,
  seriesCles: string[],
): Record<string, number | string>[] {
  if (mois.length === 0) return [];
  const tri = [...mois].sort((a, b) => a.mois.localeCompare(b.mois));
  const cles = periodes(tri[0]!.mois, tri[tri.length - 1]!.mois, pas);
  const lignes = new Map<string, Record<string, number | string>>(
    cles.map((c) => [c, Object.fromEntries([["periode", c], ...seriesCles.map((s) => [s, 0])])]),
  );
  for (const m of tri) {
    const s = serieDe(m.categorie);
    if (!s) continue;
    const l = lignes.get(cleePeriode(m.mois, pas))!;
    l[s] = Number(l[s] ?? 0) + Number(m.montant);
  }
  return [...lignes.values()];
}

/**
 * Attribue une couleur fixe aux catégories choisies : une catégorie garde
 * sa couleur quand on en ajoute ou retire une autre (la couleur suit la
 * catégorie, jamais son rang). Les emplacements libérés sont réutilisés.
 */
export function attribuerCouleurs(
  choix: string[],
  avant: Record<string, number>,
): Record<string, number> {
  const out: Record<string, number> = {};
  const pris = new Set<number>();
  for (const id of choix)
    if (avant[id] !== undefined && !pris.has(avant[id]!)) {
      out[id] = avant[id]!;
      pris.add(avant[id]!);
    }
  for (const id of choix) {
    if (out[id] !== undefined) continue;
    const libre = SERIE.findIndex((_, i) => !pris.has(i));
    if (libre < 0) continue;
    out[id] = libre;
    pris.add(libre);
  }
  return out;
}

export function fmtF(n: number | null | undefined): string {
  if (n === null || n === undefined) return "—";
  return `${Math.round(Number(n)).toLocaleString("fr-FR")} F`;
}

/** Compact : 1,25 M F ; 1,14 Md F ; 450 000 F. */
export function fmtFCourt(n: number | null | undefined): string {
  if (n === null || n === undefined) return "—";
  const v = Number(n);
  if (Math.abs(v) >= 1e9)
    return `${(v / 1e9).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} Md F`;
  if (Math.abs(v) >= 1e6)
    return `${(v / 1e6).toLocaleString("fr-FR", { maximumFractionDigits: v >= 1e8 ? 0 : 1 })} M F`;
  return fmtF(v);
}

/** Graduation de l'axe : 0, 500 k, 2 M, 1,5 Md. */
export function fmtAxe(v: number): string {
  if (v === 0) return "0";
  if (Math.abs(v) >= 1e9)
    return `${(v / 1e9).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} Md`;
  if (Math.abs(v) >= 1e6)
    return `${(v / 1e6).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} M`;
  if (Math.abs(v) >= 1e3) return `${Math.round(v / 1e3)} k`;
  return String(v);
}

export const STATUT_LABEL: Record<LigneCharge["statut"], string> = {
  compte: "",
  doublon_possible: "Doublon possible",
  nul: "Montant nul",
  report: "Report (non recompté)",
};

/** Couleur d'un emplacement de la palette (gris si hors palette). */
export function couleurSerie(slot: number | undefined): string {
  return SERIE[slot ?? 0] ?? AUTRES;
}
