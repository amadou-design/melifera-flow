/**
 * Dispositif achats / OPEX / projets MELIFERA.
 *
 * Regroupe les circuits de traitement, la matrice de validation par montant
 * (configurable dans Paramètres), les 18 étapes du circuit Projet et les
 * catégories de documents. Aucune règle n'est codée en dur dans les écrans :
 * tout passe par ces fonctions.
 */
import type {
  AmountTier,
  AppSettings,
  CircuitId,
  DocumentCategory,
  ProjectStep,
  Request,
  StatusId,
  ValidatorRole,
} from "./types";

export const CIRCUITS: Record<CircuitId, { id: CircuitId; label: string; short: string; description: string }> = {
  opex: {
    id: "opex",
    label: "OPEX / Fonds de roulement",
    short: "OPEX",
    description: "Dépenses d'exploitation courantes financées sur le fonds de roulement.",
  },
  achat_courant: {
    id: "achat_courant",
    label: "Achat courant",
    short: "Achat",
    description: "Achat de biens ou de prestations hors exploitation courante.",
  },
  projet: {
    id: "projet",
    label: "Projet / Investissement / Marché structurant",
    short: "Projet",
    description: "Investissement ou marché structurant suivi en 18 étapes.",
  },
  urgence: {
    id: "urgence",
    label: "Urgence / Dérogation",
    short: "Urgence",
    description: "Circuit express : accident, grosse panne ou risque immédiat.",
  },
};

export const CIRCUIT_IDS: CircuitId[] = ["opex", "achat_courant", "projet", "urgence"];

export const VALIDATOR_LABELS: Record<ValidatorRole, string> = {
  BU: "Responsable de BU",
  RAF: "RAF / Finance",
  DG: "Direction Générale",
  PRESIDENT: "Président",
};

export const VALIDATOR_ROLES: ValidatorRole[] = ["BU", "RAF", "DG", "PRESIDENT"];

/** Catégories OPEX par défaut (modifiables dans Paramètres). */
export const DEFAULT_OPEX_CATEGORIES = [
  "Aliments bétail",
  "Achat animaux",
  "Vétérinaire / sanitaire",
  "Matières premières",
  "Consommables",
  "Emballages",
  "Carburant",
  "Transport",
  "Entretien / petites réparations",
  "Eau / électricité",
  "Commercialisation / distribution",
  "Autres OPEX",
];

/** Catégories déclenchant les champs spécifiques « achat de bétail ». */
export const LIVESTOCK_CATEGORIES = ["Achat animaux"];

/**
 * Matrice montant → validateurs requis → délai indicatif.
 * Règle opérationnelle de départ, arbitrable dans Paramètres.
 */
export const DEFAULT_TIERS: AmountTier[] = [
  { id: "t1", min: 0, max: 500_000, validators: ["BU", "RAF"], targetDays: 2 },
  { id: "t2", min: 500_001, max: 1_000_000, validators: ["BU", "RAF"], targetDays: 3 },
  { id: "t3", min: 1_000_001, max: 5_000_000, validators: ["DG", "RAF"], targetDays: 30 },
  { id: "t4", min: 5_000_001, max: 19_999_999, validators: ["DG", "PRESIDENT"], targetDays: 45 },
  { id: "t5", min: 20_000_000, max: null, validators: ["DG", "PRESIDENT"], targetDays: 60 },

];

export const DEFAULT_SETTINGS: AppSettings = {
  tiers: DEFAULT_TIERS,
  urgencyValidators: ["DG", "RAF"],
  urgencyTargetDays: 1,
  /** Délai de régularisation documentaire d'une urgence, en heures. */
  urgencyRegularisationHours: 48,
  opexCategories: DEFAULT_OPEX_CATEGORIES,
  /** Seuil au-delà duquel le circuit Projet est proposé automatiquement. */
  projectThreshold: 5_000_000,
  authorityUsers: { BU: [], RAF: [], DG: [], PRESIDENT: [] },
};

/** Fusionne des réglages partiels avec les valeurs par défaut. */
export function mergeSettings(partial: Partial<AppSettings> | null | undefined): AppSettings {
  if (!partial) return DEFAULT_SETTINGS;
  return {
    ...DEFAULT_SETTINGS,
    ...partial,
    tiers: partial.tiers?.length ? partial.tiers : DEFAULT_TIERS,
    opexCategories: partial.opexCategories?.length
      ? partial.opexCategories
      : DEFAULT_OPEX_CATEGORIES,
    authorityUsers: { ...DEFAULT_SETTINGS.authorityUsers, ...partial.authorityUsers },
  };
}

export function tierForAmount(settings: AppSettings, amount: number | null): AmountTier | null {
  if (amount === null || amount === undefined || !Number.isFinite(amount) || amount < 0) return null;
  return (
    settings.tiers.find((t) => amount >= t.min && (t.max === null || amount <= t.max)) ?? null
  );
}

export function formatTierRange(tier: AmountTier): string {
  const fmt = (v: number) => new Intl.NumberFormat("fr-FR").format(v);
  return tier.max === null
    ? `≥ ${fmt(tier.min)} FCFA`
    : `${fmt(tier.min)} à ${fmt(tier.max)} FCFA`;
}

/** Validateurs requis et délai cible pour une requête donnée. */
export function validationRule(
  settings: AppSettings,
  request: Pick<Request, "amountTTC" | "amountHT" | "circuit" | "urgence">,
): { validators: ValidatorRole[]; targetDays: number; tier: AmountTier | null } {
  const amount = request.amountTTC ?? request.amountHT ?? null;
  const tier = tierForAmount(settings, amount);
  if (request.urgence?.active || request.circuit === "urgence") {
    return {
      validators: settings.urgencyValidators,
      targetDays: settings.urgencyTargetDays,
      tier,
    };
  }
  return {
    validators: tier?.validators ?? ["BU", "RAF"],
    targetDays: tier?.targetDays ?? 3,
    tier,
  };
}

/** Circuit proposé automatiquement à la création. */
export function suggestCircuit(input: {
  urgence?: boolean;
  opexCategory?: string | undefined;
  category?: string | undefined;
  amount?: number | null;
  settings?: AppSettings;
}): CircuitId {
  const settings = input.settings ?? DEFAULT_SETTINGS;
  if (input.urgence) return "urgence";
  const amount = input.amount ?? null;
  if (input.category === "Projet" || input.category === "Investissement") return "projet";
  if (amount !== null && amount >= settings.projectThreshold) return "projet";
  if (input.opexCategory) return "opex";
  return "achat_courant";
}

/** Les 18 étapes du circuit Projet / Investissement / Marché structurant. */
export const PROJECT_STEPS: { key: number; label: string }[] = [
  { key: 1, label: "Expression et caractérisation du besoin" },
  { key: 2, label: "Étude et validation du projet" },
  { key: 3, label: "Autorisation budgétaire" },
  { key: 4, label: "Élaboration DAO / dossier de consultation" },
  { key: 5, label: "Lancement appel d'offres / consultation" },
  { key: 6, label: "Réception des offres" },
  { key: 7, label: "Dépouillement" },
  { key: 8, label: "Évaluation" },
  { key: 9, label: "Classement" },
  { key: 10, label: "Adjudication" },
  { key: 11, label: "Signature du contrat" },
  { key: 12, label: "Avance de démarrage" },
  { key: 13, label: "Exécution et suivi" },
  { key: 14, label: "Évaluation en cours d'exécution" },
  { key: 15, label: "Réception provisoire" },
  { key: 16, label: "Période de garantie" },
  { key: 17, label: "Réception définitive" },
  { key: 18, label: "Mainlevée des garanties" },
];

export const PROJECT_STEP_LABEL: Record<number, string> = Object.fromEntries(
  PROJECT_STEPS.map((s) => [s.key, s.label]),
);

export function emptyProjectSteps(): ProjectStep[] {
  return PROJECT_STEPS.map((s) => ({
    key: s.key,
    owner: "",
    startDate: null,
    targetDate: null,
    status: s.key === 1 ? "en_cours" : "a_venir",
    comment: "",
    decision: "",
    history: [],
  }));
}

export const PROJECT_STEP_STATUS_LABEL = {
  a_venir: "À venir",
  en_cours: "En cours",
  termine: "Terminée",
  rejete: "Rejetée",
  retourne: "Retournée",
} as const;

/** Statuts pertinents affichés selon le circuit (l'UI n'en montre pas plus). */
const OPEX_STATUSES: StatusId[] = [
  "brouillon",
  "soumise",
  "a_verifier",
  "complements_demandes",
  "recevable",
  "validation_budgetaire",
  "autorisee",
  "paiement_traitement",
  "cloturee",
  "rejetee_ajournee",
];

const PROJECT_STATUSES: StatusId[] = [
  "brouillon",
  "soumise",
  "a_verifier",
  "complements_demandes",
  "recevable",
  "etude_technique",
  "validation_budgetaire",
  "autorisee",
  "dossier_consultation",
  "consultation_lancee",
  "offres_recues",
  "offres_evaluation",
  "attribution_a_approuver",
  "attribuee",
  "contrat_preparation",
  "contrat_signe",
  "avance_traitement",
  "en_execution",
  "action_corrective",
  "etape_validee",
  "paiement_traitement",
  "reception_provisoire",
  "periode_garantie",
  "reserves_a_lever",
  "reception_definitive",
  "cloturee",
  "rejetee_ajournee",
];

export function statusesForCircuit(circuit: CircuitId | undefined): StatusId[] {
  if (circuit === "projet") return PROJECT_STATUSES;
  return OPEX_STATUSES;
}

export const DOCUMENT_CATEGORIES: { id: DocumentCategory; label: string }[] = [
  { id: "demande", label: "Demande" },
  { id: "devis", label: "Devis / Pro forma" },
  { id: "budget", label: "Budget" },
  { id: "technique", label: "Technique" },
  { id: "dao", label: "DAO / Consultation" },
  { id: "offres", label: "Offres" },
  { id: "evaluation", label: "Évaluation" },
  { id: "contrat", label: "Contrat" },
  { id: "execution", label: "Exécution" },
  { id: "reception", label: "Réception" },
  { id: "paiement", label: "Paiement" },
  { id: "urgence", label: "Urgence" },
  { id: "autres", label: "Autres" },
];

export const DOCUMENT_CATEGORY_LABEL: Record<DocumentCategory, string> = Object.fromEntries(
  DOCUMENT_CATEGORIES.map((c) => [c.id, c.label]),
) as Record<DocumentCategory, string>;

/** Une urgence est-elle encore à régulariser (documents / validation a posteriori) ? */
export function urgencyNeedsRegularisation(request: Request): boolean {
  if (!request.urgence?.active) return false;
  return !request.urgence.regularisedAt;
}

/** Une urgence a-t-elle dépassé le délai de régularisation configuré ? */
export function urgencyRegularisationOverdue(request: Request, settings: AppSettings): boolean {
  if (!urgencyNeedsRegularisation(request)) return false;
  const start = new Date(request.urgence?.declaredAt ?? request.createdAt).getTime();
  return Date.now() > start + settings.urgencyRegularisationHours * 3_600_000;
}


/** Le paiement est-il autorisé ? (validations obligatoires terminées) */
export function canMarkPayment(request: Request): { ok: boolean; reason?: string } {
  if (request.cancelledAt || request.deletedAt || request.status === "cloturee" || request.status === "rejetee_ajournee")
    return { ok: false, reason: "Ce dossier n'est plus actif." };
  if (request.validationAdministrative !== "validee")
    return { ok: false, reason: "La validation administrative n'est pas finalisée." };
  if (request.finance?.avis !== "favorable" && request.finance?.avis !== "favorable_conditions")
    return { ok: false, reason: "L'avis Finance n'est pas favorable." };
  if (!request.finance.budgetDisponible || !request.finance.conformiteActivite || !request.finance.absenceDoublon || !request.finance.coherencePrix || !request.finance.engagementsPris)
    return { ok: false, reason: "Les cinq contrôles Finance doivent être finalisés." };
  const required = request.requiredValidators ?? validationRule(request.policySnapshot ?? DEFAULT_SETTINGS, request).validators;
  if (required.some((authority) => !request.approvals?.some((a) => a.authority === authority && a.decision === "approuvee" && (authority === "BU" || a.userId !== request.requesterId))))
    return { ok: false, reason: "Les autorisations obligatoires de la matrice ne sont pas terminées." };
  return { ok: true };
}

/** La clôture exige une preuve de réception ou une justification écrite. */
export function canClose(request: Request): { ok: boolean; reason?: string } {
  if (request.cancelledAt || request.deletedAt || request.status === "rejetee_ajournee") return { ok: false, reason: "Ce dossier n'est plus actif." };
  const hasReception = request.documents.some((d) => d.category === "reception" && Boolean(d.dataUrl));
  if (hasReception || request.closureJustification?.trim()) return { ok: true };
  return {
    ok: false,
    reason: "Ajoutez une pièce de réception ou une justification de clôture.",
  };
}
