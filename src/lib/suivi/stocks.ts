// Stocks d'aliment (élevage) et de viande (valorisation) : types, libellés,
// formats et validation des saisies.

export type AlerteAliment = "non_suivi" | "incoherent" | "critique" | "bas" | "ok";
export type AlerteViande = "incoherent" | "rupture" | "bas" | "vide" | "ok";

export interface LigneAliment {
  aliment_id: string;
  nom: string;
  stock_kg: number | null;
  depuis: string | null;
  base: "inventaire" | "premiere_entree" | null;
  entrees_kg: number | null;
  sorties_kg: number | null;
  conso_jour: number;
  jours_restants: number | null;
  prix_kg: number | null;
  valeur: number | null;
  derniere_entree: string | null;
  dernier_inventaire: string | null;
  alerte: AlerteAliment;
}

export interface LigneViande {
  morceau_id: string;
  nom: string;
  categorie: "boeuf" | "abats" | "volaille";
  stock_kg: number;
  depuis: string | null;
  sorties_jour: number;
  jours_restants: number | null;
  prix_kg: number | null;
  valeur: number | null;
  entrees_30j: number;
  sorties_30j: number;
  ventes_30j: number;
  dernier_inventaire: string | null;
  alerte: AlerteViande;
}

export interface MvtAliment {
  operation: string;
  type: "entree" | "inventaire";
  date: string;
  fournisseur: string;
  note: string;
  auteur: string;
  recue_le: string;
  annulee: boolean;
  annulable: boolean;
  lignes: { aliment: string; kg: number; prix_kg: number | null }[];
  montant: number | null;
}

export interface StockAliment {
  sites: { id: string; code: string; nom: string }[];
  site: { id: string; code: string; nom: string };
  saisie: boolean;
  gestion: boolean;
  aliments: { id: string; nom: string }[];
  fournisseurs: string[];
  lignes: LigneAliment[];
  mouvements: MvtAliment[];
}

export type TypeViande = "entree" | "sortie" | "inventaire";
export type MotifViande =
  "decoupe" | "achat" | "vente" | "livraison" | "perte" | "inventaire" | "autre";

export interface MvtViande {
  operation: string;
  type: TypeViande;
  motif: MotifViande;
  date: string;
  client: string;
  boucle: string | null;
  note: string;
  auteur: string;
  recue_le: string;
  annulee: boolean;
  annulable: boolean;
  kg: number;
  lignes: { morceau: string; kg: number }[];
}

export interface StockViande {
  gestion: boolean;
  sortie: boolean;
  lignes: LigneViande[];
  clients: string[];
  abattus: { boucle: string; nom: string; date: string | null }[];
  mouvements: MvtViande[];
}

export interface VueStocks {
  aliment: (LigneAliment & { site_id: string; site: string })[];
  viande: LigneViande[];
  droits: { aliment_saisie: boolean; viande_gestion: boolean; viande_sortie: boolean };
  derniers: {
    genre: "aliment" | "viande";
    type: string;
    motif: string;
    date: string;
    qui: string;
    tiers: string;
    kg: number;
    detail: string;
    recue_le: string;
  }[];
}

export const STOCK_LECTURE_ROLES = ["dg", "president", "directeur"] as const;

export const CATEGORIE_VIANDE_LABEL: Record<LigneViande["categorie"], string> = {
  boeuf: "Bœuf",
  abats: "Abats",
  volaille: "Volaille",
};

export const MOTIF_LABEL: Record<MotifViande, string> = {
  decoupe: "Découpe",
  achat: "Achat",
  vente: "Vente",
  livraison: "Livraison",
  perte: "Perte",
  inventaire: "Inventaire",
  autre: "Autre",
};

/** Libellé court et ton de l'alerte (couleurs de la météo des chefs). */
export function alerteAliment(l: Pick<LigneAliment, "alerte" | "jours_restants" | "conso_jour">): {
  label: string;
  tone: "bad" | "warn" | "ok" | "gray";
} {
  switch (l.alerte) {
    case "non_suivi":
      return { label: "Stock non saisi", tone: "gray" };
    case "incoherent":
      return { label: "À recompter", tone: "bad" };
    case "critique":
      return { label: `${fmtJours(l.jours_restants)} restants`, tone: "bad" };
    case "bas":
      return { label: `${fmtJours(l.jours_restants)} restants`, tone: "warn" };
    default:
      return l.jours_restants === null
        ? { label: l.conso_jour > 0 ? "OK" : "Pas distribué", tone: "ok" }
        : { label: `${fmtJours(l.jours_restants)} restants`, tone: "ok" };
  }
}

export function alerteViande(l: Pick<LigneViande, "alerte" | "jours_restants">): {
  label: string;
  tone: "bad" | "warn" | "ok" | "gray";
} {
  switch (l.alerte) {
    case "incoherent":
      return { label: "À recompter", tone: "bad" };
    case "rupture":
      return { label: "Rupture", tone: "bad" };
    case "bas":
      return { label: `${fmtJours(l.jours_restants)} de ventes`, tone: "warn" };
    case "vide":
      return { label: "—", tone: "gray" };
    default:
      return l.jours_restants === null
        ? { label: "OK", tone: "ok" }
        : { label: `${fmtJours(l.jours_restants)} de ventes`, tone: "ok" };
  }
}

export const TONE_CLASS: Record<"bad" | "warn" | "ok" | "gray", string> = {
  bad: "bg-wx-bad-bg text-wx-bad",
  warn: "bg-wx-warn-bg text-wx-warn",
  ok: "bg-wx-ok-bg text-wx-ok",
  gray: "bg-wx-gray-bg text-wx-gray",
};

export function fmtJours(n: number | null | undefined): string {
  if (n === null || n === undefined) return "—";
  const v = Number(n);
  if (v < 1) return "moins d'1 jour";
  const j = Math.floor(v);
  return `${j} jour${j > 1 ? "s" : ""}`;
}

export function fmtFcfa(n: number | null | undefined): string {
  if (n === null || n === undefined) return "—";
  return `${Math.round(Number(n)).toLocaleString("fr-FR")} F`;
}

/** Montant compact pour les tuiles : 1,25 M F, 450 000 F. */
export function fmtFcfaCourt(n: number | null | undefined): string {
  if (n === null || n === undefined) return "—";
  const v = Number(n);
  if (Math.abs(v) >= 1e6)
    return `${(v / 1e6).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} M F`;
  return fmtFcfa(v);
}

/** Lit un nombre saisi au clavier (virgule acceptée). Vide → null. */
export function lireNombre(s: string): number | null {
  const t = s.trim().replace(/\s/g, "").replace(",", ".");
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : Number.NaN;
}

export interface LigneSaisie {
  id: string;
  quantite: string;
  prix?: string;
}

/**
 * Vérifie les lignes d'une saisie de stock. Renvoie les lignes à envoyer ou
 * un message d'erreur. Les lignes vides sont ignorées ; pour un inventaire,
 * 0 est une valeur valable (stock épuisé).
 */
export function validerLignes(
  lignes: LigneSaisie[],
  opts: { inventaire: boolean; max: number; nom: (id: string) => string },
):
  | { ok: true; lignes: { id: string; quantite: number; prix: number | null }[] }
  | { ok: false; error: string } {
  const out: { id: string; quantite: number; prix: number | null }[] = [];
  for (const l of lignes) {
    if (!l.id || l.quantite.trim() === "") continue;
    const q = lireNombre(l.quantite);
    if (q === null || Number.isNaN(q) || q < 0 || (!opts.inventaire && q === 0))
      return { ok: false, error: `Quantité invalide pour ${opts.nom(l.id)}.` };
    if (q > opts.max)
      return { ok: false, error: `${opts.nom(l.id)} : ${q} kg, c'est trop. Vérifiez la saisie.` };
    const p = l.prix === undefined ? null : lireNombre(l.prix);
    if (p !== null && (Number.isNaN(p) || p < 0))
      return { ok: false, error: `Prix invalide pour ${opts.nom(l.id)}.` };
    out.push({ id: l.id, quantite: Math.round(q * 10) / 10, prix: p });
  }
  if (out.length === 0) return { ok: false, error: "Saisissez au moins une quantité." };
  const ids = out.map((l) => l.id);
  const doublon = ids.find((id, i) => ids.indexOf(id) !== i);
  if (doublon) return { ok: false, error: `${opts.nom(doublon)} est saisi deux fois.` };
  return { ok: true, lignes: out };
}
