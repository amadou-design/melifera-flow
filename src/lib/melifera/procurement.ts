/**
 * Couche « routage achat » MELIFERA.
 *
 * Traduction des recommandations validées du document d'analyse de la
 * gouvernance des achats, investissements et projets.
 *
 * IMPORTANT : le document ne fournit ni montants de seuil ni intitulés
 * détaillés des 18 étapes du processus complet. Rien n'est inventé ici :
 * les informations manquantes portent la mention « À valider » ou
 * « À confirmer », et aucun routage automatique par montant n'est appliqué.
 */
import type {
  FamilleAchat,
  NatureAchat,
  ParcoursAchat,
  Request,
  TypeUrgence,
  ValidationPosterioriStatut,
} from "./types";

export const NATURE_LABELS: Record<NatureAchat, string> = {
  opex: "OPEX",
  capex: "CAPEX",
  intrants_vivants: "Intrants vivants",
  foncier: "Foncier",
};

export const FAMILLE_LABELS: Record<FamilleAchat, string> = {
  volaille_aliments: "Volaille & aliments",
  betail_vif: "Bétail vif",
  laitier: "Laitier",
  equipements_techniques: "Équipements techniques",
  froid_biodigesteur: "Froid & biodigesteur",
  foncier: "Foncier",
  agencement_distribution: "Agencement & distribution",
  autre: "Autre",
};

export const PARCOURS_LABELS: Record<ParcoursAchat, string> = {
  direct_simplifie: "Achat direct / comparatif simplifié",
  consultation_acceleree: "Consultation restreinte accélérée",
  processus_complet: "Processus complet / CAPEX stratégique",
  urgence: "Procédure d'urgence / gré à gré exceptionnel",
};

export const TYPE_URGENCE_LABELS: Record<TypeUrgence, string> = {
  rupture_froid: "Rupture de la chaîne du froid",
  panne_biodigesteur: "Panne de biodigesteur",
  urgence_sanitaire: "Urgence sanitaire ou vétérinaire",
  autre: "Autre motif exceptionnel documenté",
};

export const VALIDATION_POSTERIORI_LABELS: Record<ValidationPosterioriStatut, string> = {
  a_valider: "À valider",
  validee: "Validée",
  refusee: "Refusée",
};

export interface ParcoursDefinition {
  id: ParcoursAchat;
  label: string;
  /** Aide au choix affichée dans le formulaire. */
  usage: string;
  /** Règle documentaire connue ; jamais un seuil inventé. */
  regle: string;
  seuil: string;
  /** Délai cible documentaire, quand il est connu. */
  delaiCible: string;
  delaiCibleMinJours?: number;
  delaiCibleMaxJours?: number;
}

export const PARCOURS: ParcoursDefinition[] = [
  {
    id: "direct_simplifie",
    label: PARCOURS_LABELS.direct_simplifie,
    usage: "Intrants récurrents, produits périssables, achats courants.",
    regle: "Comparatif simplifié documenté.",
    seuil: "À valider",
    delaiCible: "À valider",
  },
  {
    id: "consultation_acceleree",
    label: PARCOURS_LABELS.consultation_acceleree,
    usage: "Matériel courant ou montant intermédiaire, 2 à 3 fournisseurs, 4 à 8 jours.",
    regle: "Cible documentaire : 2 à 3 fournisseurs consultés.",
    seuil: "À valider",
    delaiCible: "4 à 8 jours",
    delaiCibleMinJours: 4,
    delaiCibleMaxJours: 8,
  },
  {
    id: "processus_complet",
    label: PARCOURS_LABELS.processus_complet,
    usage: "CAPEX stratégique.",
    regle: "Structure générale existante conservée ; détail des 18 étapes à confirmer.",
    seuil: "À valider",
    delaiCible: "À valider",
  },
  {
    id: "urgence",
    label: PARCOURS_LABELS.urgence,
    usage:
      "Uniquement rupture de la chaîne du froid, panne de biodigesteur, urgence sanitaire/vétérinaire ou motif exceptionnel documenté.",
    regle: "Gré à gré exceptionnel, validation a posteriori sous 24 à 72 h.",
    seuil: "Sans objet",
    delaiCible: "Validation a posteriori sous 72 h",
  },
];

export const PARCOURS_MAP: Record<ParcoursAchat, ParcoursDefinition> = PARCOURS.reduce(
  (acc, p) => ({ ...acc, [p.id]: p }),
  {} as Record<ParcoursAchat, ParcoursDefinition>,
);

/** Orientations par périmètre — recommandations à valider, jamais automatisées. */
export const PLAYBOOKS: { perimetre: string; orientation: string }[] = [
  { perimetre: "Volaille / UAB", orientation: "Parcours rapide recommandé." },
  { perimetre: "Bétail vif", orientation: "Décision opportuniste rapide." },
  { perimetre: "Laitier pilote", orientation: "Formalisme proportionné." },
  { perimetre: "Foncier", orientation: "Filière juridique / notariale dédiée à définir." },
  {
    perimetre: "Froid / biodigesteur",
    orientation: "Processus technique aligné sur la mise en service.",
  },
  { perimetre: "Distribution", orientation: "Processus allégé recommandé." },
  { perimetre: "CAPEX", orientation: "Arbitrage de portefeuille à prévoir." },
];

/** Données manquantes à collecter avant tout paramétrage automatique. */
export const DONNEES_MANQUANTES: string[] = [
  "Seuils de délégation financière par niveau de validation.",
  "Délais historiques constatés par parcours et par phase.",
  "Volume annuel par nature d'achat : CAPEX, OPEX, intrants vivants.",
];

export const AVERTISSEMENT_SEUILS =
  "Les seuils de délégation financière ne sont pas encore validés. Aucun routage automatique par montant.";

export const URGENCE_DELAI_HEURES = 72;
export const URGENCE_ALERTE_HEURES = 24;

const HOUR = 3_600_000;

/** Date limite de validation a posteriori : achat urgent + 72 h. */
export function computeDateLimiteValidation(dateAchatUrgent: string): string {
  return new Date(new Date(dateAchatUrgent).getTime() + URGENCE_DELAI_HEURES * HOUR).toISOString();
}

/** Heures restantes avant la date limite (négatif si dépassée). */
export function heuresRestantes(dateLimite?: string | null): number | null {
  if (!dateLimite) return null;
  return (new Date(dateLimite).getTime() - Date.now()) / HOUR;
}

export function formatCompteARebours(dateLimite?: string | null): string {
  const h = heuresRestantes(dateLimite);
  if (h === null) return "Date limite à renseigner";
  if (h <= 0) return `Délai de 72 h dépassé de ${Math.floor(-h)} h`;
  return `${Math.floor(h)} h restantes sur 72 h`;
}

/** Urgence dont la validation a posteriori est encore attendue. */
export function isUrgenceAValider(r: Request): boolean {
  return r.parcoursAchat === "urgence" && (r.validationPosterioriStatut ?? "a_valider") === "a_valider";
}

/** Alerte renforcée : moins de 24 h restantes, ou délai dépassé. */
export function isUrgenceAlerteRenforcee(r: Request): boolean {
  if (!isUrgenceAValider(r)) return false;
  const h = heuresRestantes(r.dateLimiteValidation);
  return h === null || h <= URGENCE_ALERTE_HEURES;
}

/** Consultation accélérée dont l'ancienneté dépasse le délai cible haut (8 j). */
export function isConsultationHorsDelai(r: Request): boolean {
  if (r.parcoursAchat !== "consultation_acceleree") return false;
  const max = PARCOURS_MAP.consultation_acceleree.delaiCibleMaxJours ?? 8;
  const jours = (Date.now() - new Date(r.createdAt).getTime()) / 86_400_000;
  return jours > max;
}

export function isParcoursNonConfirme(r: Request): boolean {
  return !r.parcoursConfirmeParAdmin;
}

/** Nombre de fournisseurs consultés, valeur saisie ou déduite de la liste. */
export function nombreFournisseursEffectif(r: Request): number {
  return r.nombreFournisseurs ?? r.fournisseursConsultes.length;
}
