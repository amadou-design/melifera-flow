// Élevage bovin : registre, alimentation, pesées et indicateurs de croissance.
// Les calculs (parts d'enclos, GMQ, indice de consommation) sont faits par la
// base (fonctions suivi_*) ; ce module ne fait que les types, les libellés,
// les validations du formulaire et le cache hors connexion.
import { useCallback, useEffect, useState } from "react";

import { suiviApi } from "./api";
import { useSuiviAuth } from "./auth";
import { daysFrom } from "./dates";
import { parseNumber } from "./pesee-rules";
import type { SuiviRole } from "./types";

/** Rôles qui ouvrent les écrans de saisie (la base vérifie ensuite le site). */
export const SAISIE_ROLES: SuiviRole[] = ["ouvrier", "chef_site", "directeur", "dg"];
/** Rôles qui ouvrent le registre et la synthèse (la base vérifie le droit élevage). */
export const LECTURE_ROLES: SuiviRole[] = ["dg", "president", "directeur"];

export type Categorie = "vache_laitiere" | "boeuf" | "veau";
export const CATEGORIES: Categorie[] = ["vache_laitiere", "boeuf", "veau"];

export const CATEGORIE_LABEL: Record<Categorie, string> = {
  vache_laitiere: "Vache laitière",
  boeuf: "Bœuf d'embouche",
  veau: "Veau",
};
export const CATEGORIE_PLURIEL: Record<Categorie, string> = {
  vache_laitiere: "Vaches laitières",
  boeuf: "Bœufs d'embouche",
  veau: "Veaux",
};
// Couleurs des séries (validées daltonisme et contraste sur fond blanc).
export const CATEGORIE_COULEUR: Record<Categorie, string> = {
  vache_laitiere: "#3B6EA8",
  boeuf: "#C0862B",
  veau: "#2E7D4F",
};

export const STATUT_LABEL: Record<string, string> = {
  present: "Présent",
  vendu: "Vendu",
  abattu: "Abattu",
  mort: "Mort",
};

export const MOMENTS = [
  { id: "matin", label: "Matin" },
  { id: "midi", label: "Midi" },
  { id: "soir", label: "Soir" },
] as const;

export function momentDuJour(d: Date = new Date()): "matin" | "midi" | "soir" {
  const h = d.getHours();
  return h < 11 ? "matin" : h < 15 ? "midi" : "soir";
}

export interface Aliment {
  id: string;
  nom: string;
}

export interface LotElevage {
  id: string;
  code: string;
  libelle: string;
  /** Étable où se trouve l'enclos (vrai nom, connu des ouvriers). */
  etable?: string;
  /** Nom affiché : « Étable · Enclos » (calculé par la base). */
  nom?: string;
  tetes: number;
}

/**
 * Enclos d'un animal : la base renvoie le nom réel (« Étable · Enclos ») ; une
 * ancienne version renvoie seulement le code (« A1 »).
 */
export const enclosAnimal = (lot: string) => (/^[\w-]{1,8}$/.test(lot) ? `Enclos ${lot}` : lot);

/** Enclos regroupés par étable (étables par ordre alphabétique, sans étable en dernier). */
export function etables<L extends Pick<LotElevage, "etable" | "libelle" | "code">>(
  lots: L[],
): [string, L[]][] {
  const m = new Map<string, L[]>();
  for (const l of lots) {
    const e = l.etable?.trim() ?? "";
    m.set(e, [...(m.get(e) ?? []), l]);
  }
  return [...m.entries()].sort(([a], [b]) =>
    a === "" ? 1 : b === "" ? -1 : a.localeCompare(b, "fr"),
  );
}

/** Nom d'un enclos tel que les ouvriers le connaissent (étable · nom), sinon son code. */
export function nomLot(l: Pick<LotElevage, "code" | "libelle" | "etable" | "nom">): string {
  if (l.nom) return l.nom;
  const nom = l.libelle?.trim() || `Enclos ${l.code}`;
  return l.etable?.trim() ? `${l.etable.trim()} · ${nom}` : nom;
}

export interface AnimalSaisie {
  id: string;
  boucle: string;
  nom: string;
  categorie: Categorie;
  lot: string | null;
  lot_id: string | null;
  dernier_poids: number | null;
  derniere_date: string | null;
  source: "entrée" | "pesée";
}

export interface SaisieDuJour {
  id: string;
  type: "ration" | "pesee";
  cible: string;
  detail: string;
  par: string | null;
  auteur: string;
  recue_le: string;
  annulee: boolean;
  annulable: boolean;
  /** Saisie faite par la personne connectée. */
  moi?: boolean;
  /** Pesée du jour que la personne peut encore corriger (jusqu'à minuit). */
  modifiable?: boolean;
  corrigee?: boolean;
  poids?: number;
  kg?: number;
}

export interface SaisiesJour {
  jour: string;
  aujourdhui: string;
  saisies: SaisieDuJour[];
}

export interface ElevageSaisie {
  sites: { id: string; code: string; nom: string; tetes: number }[];
  site: { id: string; code: string; nom: string };
  gestion: boolean;
  aliments: Aliment[];
  ouvriers: string[];
  lots: LotElevage[];
  bovins: AnimalSaisie[];
  aujourdhui: SaisieDuJour[];
}

export interface Indicateurs {
  dernier_poids: number | null;
  derniere_pesee: string | null;
  source: string | null;
  precedent_poids: number | null;
  precedente_pesee: string | null;
  gmq_recent: number | null;
  gmq_periode: number | null;
  periode_du: string | null;
  conso_periode: number | null;
  ic: number | null;
  conso_jour_7j: number | null;
  jours_nourris_7j: number;
}

export interface FicheAnimal {
  animal: {
    id: string;
    boucle: string;
    nom: string;
    categorie: Categorie;
    race: string;
    sexe: string;
    date_naissance: string | null;
    statut: string;
    date_sortie: string | null;
    note: string;
    poids_entree: number | null;
    date_entree: string | null;
    lot: string | null;
    lot_id: string | null;
    site: string;
    site_id: string;
  };
  indicateurs: Indicateurs;
  du: string;
  au: string;
  points: {
    jour: string;
    poids: number;
    source: string;
    gain: number | null;
    jours: number | null;
    gmq: number | null;
  }[];
  conso: { jour: string; kg: number; aliments: Record<string, number> }[];
  aliments: { id: string; nom: string; kg: number }[];
  distributions: {
    date: string;
    aliment: string;
    quantite: number;
    part: number;
    animaux: number;
    cible: string;
    moment: string;
    par: string;
    recue_le: string;
  }[];
}

export interface CategorieSynthese {
  categorie: Categorie;
  effectif: number;
  conso_periode: number;
  conso_tete_jour: number;
  poids_moyen: number | null;
  gmq_moyen: number | null;
  ic_moyen: number | null;
  sans_pesee_30j: number;
  en_perte: number;
  non_nourris_hier: number;
}

export interface AnimalSynthese {
  id: string;
  boucle: string;
  nom: string;
  categorie: Categorie;
  enclos: string | null;
  site: string;
  conso_periode: number;
  indicateurs: Indicateurs;
}

export interface ElevageSynthese {
  du: string;
  au: string;
  jours: number;
  categories: CategorieSynthese[];
  animaux: AnimalSynthese[];
  conso: ({ jour: string; total: number } & Record<Categorie, number>)[];
  croissance: ({ jour: string } & Record<Categorie, number | null>)[];
  aliments: { id: string; nom: string; kg: number }[];
  saisies: { aujourdhui: number; derniere: string | null };
}

export interface AnimalRegistre {
  id: string;
  site_id: string;
  boucle: string;
  nom: string;
  categorie: Categorie;
  race: string;
  sexe: string;
  date_naissance: string | null;
  lot_id: string | null;
  lot: string | null;
  poids_entree: number | null;
  date_entree: string | null;
  statut: string;
  date_sortie: string | null;
  note: string;
  dernier_poids: number | null;
  derniere_date: string | null;
}

export interface Registre {
  gestion: boolean;
  sites: { id: string; code: string; nom: string; tetes: number }[];
  lots: (LotElevage & { site_id: string })[];
  ouvriers: { site_id: string; nom: string; actif: boolean }[];
  aliments: Aliment[];
  animaux: AnimalRegistre[];
}

export interface AnimalForm {
  id: string | null;
  siteId: string;
  boucle: string;
  categorie: Categorie;
  lotId: string;
  nom: string;
  race: string;
  sexe: "" | "M" | "F";
  dateNaissance: string;
  poidsEntree: string;
  dateEntree: string;
  statut: string;
  dateSortie: string;
  note: string;
}

/** Libellé court d'un animal : boucle et nom s'il en a un. */
export const nomAnimal = (a: { boucle: string; nom?: string | null }) =>
  a.nom ? `${a.boucle} · ${a.nom}` : a.boucle;

export const fmtGmq = (g: number | null | undefined) =>
  g === null || g === undefined
    ? "—"
    : `${g > 0 ? "+" : ""}${Number(g).toLocaleString("fr-FR")} g/j`;

export const fmtIc = (ic: number | null | undefined) =>
  ic === null || ic === undefined
    ? "—"
    : Number(ic).toLocaleString("fr-FR", { maximumFractionDigits: 1 });

/** L'indice de consommation n'a de sens que pour les animaux en croissance. */
export const icPertinent = (c: Categorie) => c !== "vache_laitiere";
/** Seuls les veaux et les bœufs d'engraissement sont pesés ; les vaches laitières gardent leur aliment. */
export const estPese = (c: Categorie) => c !== "vache_laitiere";

export interface SaisieTablette {
  id: string;
  date: string;
  moment: string;
  enclos: string | null;
  categories: Categorie[];
  aliment: string;
  kg: number;
  donne_par: string;
  saisi_par: string;
  saisie_le: string;
}

export interface ElevageJournal {
  du: string;
  au: string;
  jours: number;
  saisies: SaisieTablette[];
  conso: ({ jour: string; total: number } & Record<Categorie, number>)[];
}

// ---------------------------------------------------------------------
// Formulaire « Donner l'aliment »
// ---------------------------------------------------------------------
export interface RationDraft {
  cible: "lot" | "bovin";
  lotId: string;
  boucle: string;
  aliment: string;
  quantite: string;
  date: string;
  moment: string;
  donnePar: string;
}

export type RationErrors = Partial<Record<keyof RationDraft, string>>;

export function validateRation(
  d: RationDraft,
  data: Pick<ElevageSaisie, "lots" | "bovins" | "aliments" | "site">,
  now: Date = new Date(),
): {
  errors: RationErrors;
  warning: string | null;
  quantite: number;
  tetes: number;
  label: string;
} {
  const errors: RationErrors = {};
  let tetes = 0;
  let label = "";
  const boucle = d.boucle.trim().toUpperCase();
  if (d.cible === "lot") {
    const lot = data.lots.find((l) => l.id === d.lotId);
    if (!lot) errors.lotId = "Choisissez l'enclos.";
    else if (lot.tetes === 0) errors.lotId = `${nomLot(lot)} n'a aucun animal.`;
    else {
      tetes = lot.tetes;
      label = nomLot(lot);
    }
  } else {
    const b = data.bovins.find((x) => x.boucle === boucle);
    if (!boucle) errors.boucle = "Indiquez le numéro de boucle.";
    else if (!b) errors.boucle = `Aucun animal ${boucle} à ${data.site.nom}. Vérifiez le numéro.`;
    else {
      tetes = 1;
      label = nomAnimal(b);
    }
  }
  if (!data.aliments.some((a) => a.id === d.aliment)) errors.aliment = "Choisissez l'aliment.";
  const quantite = parseNumber(d.quantite);
  if (Number.isNaN(quantite)) errors.quantite = "Indiquez la quantité en kg.";
  else if (quantite <= 0 || quantite > 5000)
    errors.quantite = "La quantité doit être comprise entre 0,1 et 5 000 kg.";
  if (!d.date) errors.date = "Indiquez la date.";
  else if (daysFrom(d.date, now) > 0) errors.date = "La date ne peut pas être dans le futur.";
  else if (daysFrom(d.date, now) < -60)
    errors.date = "La date a plus de 60 jours : vérifiez la saisie.";

  let warning: string | null = null;
  if (!errors.quantite && tetes > 0) {
    const parTete = quantite / tetes;
    if (parTete > 60)
      warning = `Cela fait ${parTete.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} kg par animal pour une seule distribution, c'est beaucoup. Vérifiez la quantité, puis confirmez si elle est juste.`;
  }
  return { errors, warning, quantite, tetes, label };
}

// ---------------------------------------------------------------------
// Données de saisie gardées sur la tablette (hors connexion)
// ---------------------------------------------------------------------
const cacheKey = (uid: string, site: string | null) =>
  `melifera.suivi.elevage.${uid}.${site ?? "defaut"}`;

export function useElevageSaisie(siteId: string | null) {
  const { session } = useSuiviAuth();
  const uid = session?.user.id ?? null;
  const [data, setData] = useState<ElevageSaisie | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!uid) return;
    setLoading(true);
    try {
      const d = await suiviApi.elevageSaisie(siteId);
      setData(d);
      setFromCache(false);
      setError(null);
      try {
        localStorage.setItem(cacheKey(uid, siteId), JSON.stringify(d));
        if (!siteId) localStorage.setItem(cacheKey(uid, d.site.id), JSON.stringify(d));
      } catch {
        /* stockage plein ou bloqué */
      }
    } catch (e) {
      let cached: ElevageSaisie | null = null;
      try {
        cached = JSON.parse(
          localStorage.getItem(cacheKey(uid, siteId)) ?? "null",
        ) as ElevageSaisie | null;
      } catch {
        /* ignore */
      }
      if (cached) {
        setData(cached);
        setFromCache(true);
        setError(null);
      } else {
        setError(e instanceof Error ? e.message : "Données indisponibles.");
      }
    } finally {
      setLoading(false);
    }
  }, [uid, siteId]);

  useEffect(() => {
    void load();
  }, [load]);

  return { data, error, fromCache, loading, reload: load };
}

// Noms des ouvriers déjà choisis sur cet appareil (proposés en premier).
const ouvrierKey = "melifera.suivi.elevage.dernier-ouvrier";
export function dernierOuvrier(): string {
  try {
    return localStorage.getItem(ouvrierKey) ?? "";
  } catch {
    return "";
  }
}
export function retenirOuvrier(nom: string): void {
  try {
    localStorage.setItem(ouvrierKey, nom);
  } catch {
    /* ignore */
  }
}

/** Bovins présents en ce moment (suivi_elevage_effectifs). */
export type EffectifsElevage = {
  a: string;
  categories: Partial<Record<Categorie, number>>;
  sites: {
    id: string;
    nom: string;
    total: number;
    categories: Partial<Record<Categorie, number>>;
  }[];
};

/** Site de l'Étable 1 (la maquette ne montre que les bovins de la ferme). */
export const SITE_ETABLE_1 = "FERME";

/** Bovins présents de la ferme, au format de la maquette Étable 1. */
export function bovinsEtableRegistre(r: Registre) {
  const ferme = r.sites.find((s) => s.code === SITE_ETABLE_1);
  if (!ferme) return [];
  const lots = new Map(r.lots.map((l) => [l.id, l]));
  return r.animaux
    .filter((a) => a.site_id === ferme.id && a.statut === "present")
    .map((a) => ({
      id: a.id,
      boucle: a.boucle,
      categorie: a.categorie,
      race: a.race,
      lot_id: a.lot_id,
      lot: a.lot,
      lot_code: a.lot_id ? (lots.get(a.lot_id)?.code ?? null) : null,
      poids: a.dernier_poids,
      date_poids: a.derniere_date,
      poids_entree: a.poids_entree,
      date_entree: a.date_entree,
    }));
}

/** Bovins présents du site de saisie, au format de la maquette Étable 1. */
export function bovinsEtableSaisie(d: Pick<ElevageSaisie, "bovins" | "lots">) {
  const lots = new Map(d.lots.map((l) => [l.id, l]));
  return d.bovins.map((b) => ({
    id: b.id,
    boucle: b.boucle,
    categorie: b.categorie,
    lot_id: b.lot_id,
    lot: b.lot,
    lot_code: b.lot_id ? (lots.get(b.lot_id)?.code ?? null) : null,
    poids: b.dernier_poids,
    date_poids: b.derniere_date,
  }));
}
