// Types métier MELIFERA Requêtes.
// Cette couche est volontairement indépendante de la source de données
// afin de pouvoir brancher PostgreSQL / Supabase ultérieurement.

export type RoleId = "admin" | "demandeur" | "validateur";

export interface Role {
  id: RoleId;
  label: string;
  description: string;
}

export type PhaseId = 1 | 2 | 3 | 4 | 5;

export type StatusId =
  // Phase 1
  | "brouillon"
  | "soumise"
  | "a_verifier"
  | "complements_demandes"
  | "recevable"
  | "etude_technique"
  | "validation_budgetaire"
  | "autorisee"
  | "rejetee_ajournee"
  // Phase 2
  | "dossier_consultation"
  | "consultation_lancee"
  | "offres_recues"
  // Phase 3
  | "offres_evaluation"
  | "attribution_a_approuver"
  | "attribuee"
  | "contrat_preparation"
  | "contrat_signe"
  | "avance_traitement"
  // Phase 4
  | "en_execution"
  | "action_corrective"
  | "etape_validee"
  | "paiement_traitement"
  // Phase 5
  | "reception_provisoire"
  | "periode_garantie"
  | "reserves_a_lever"
  | "reception_definitive"
  | "cloturee";

export type StatusTone = "neutre" | "encours" | "attention" | "succes" | "critique";

export interface StatusDefinition {
  id: StatusId;
  label: string;
  phase: PhaseId;
  tone: StatusTone;
  /** Prochaine action type par défaut, proposée à l'administrateur. */
  defaultNextAction: string;
  /** Délai cible en jours — à valider par MELIFERA. */
  targetDays: number;
  /** Rôle métier normalement responsable — à valider par MELIFERA. */
  defaultOwnerService: ServiceId | "demandeur" | "administration";
  /** Statuts atteignables par validation explicite. */
  next: StatusId[];
}

export type ServiceId = "technique" | "finance" | "achats" | "juridique";

export type Urgency = "normale" | "elevee" | "critique";

export interface BusinessUnit {
  id: string;
  code: string;
  name: string;
  responsible: string;
}

export interface AppUser {
  id: string;
  name: string;
  /** Une personne peut cumuler plusieurs rôles (ex. Administrateur + Validateur). */
  roles: RoleId[];
  jobTitle: string;
  businessUnitId?: string | undefined;
  service?: ServiceId | undefined;
}

export type DocumentCategory =
  | "demande"
  | "devis"
  | "budget"
  | "technique"
  | "dao"
  | "offres"
  | "evaluation"
  | "contrat"
  | "execution"
  | "reception"
  | "paiement"
  | "urgence"
  | "autres";

export interface RequestDocument {
  id: string;
  name: string;
  type: string;
  date: string;
  author: string;
  category?: DocumentCategory | undefined;
  version?: string | undefined;
  comment?: string | undefined;
  /** Contenu réel de la pièce, partagé avec le dossier. */
  dataUrl?: string | undefined;
  projectStepKey?: number | undefined;
}


export type OpinionValue = "favorable" | "favorable_reserves" | "defavorable" | "en_attente";

export interface ServiceOpinion {
  service: ServiceId;
  value: OpinionValue;
  comment: string;
  author?: string | undefined;
  date?: string | undefined;
}

export interface AuditEntry {
  id: string;
  date: string;
  author: string;
  action: string;
  fromStatus?: StatusId | undefined;
  toStatus?: StatusId | undefined;
  motif?: string | undefined;
}

/**
 * État de la validation administrative (file commune des administrateurs).
 * Une requête sort de la file dès la première décision finalisée.
 */
export type ValidationAdministrative =
  | "en_attente"
  | "validee"
  | "complements_demandes"
  | "rejetee";

export interface Request {
  id: string;
  reference: string;
  createdAt: string;
  /** Identifiant du profil demandeur (mode test : profil sélectionné). */
  requesterId: string | null;
  requester: string;
  businessUnitId: string;
  department: string;

  project: string;
  category: string;
  urgency: Urgency;
  subject: string;
  context: string;
  objective: string;
  expectedResults: string;
  beneficiaries: string;
  specifications: string;
  quantity: string;
  location: string;
  desiredDeadline: string;
  amountHT: number | null;
  vatRate: number | null;
  amountTTC: number | null;
  currency: string;
  budgetAvailable: boolean | null;
  budgetLine: string;
  fundingSource: string;
  risks: string;
  status: StatusId;
  statusSince: string;
  ownerId: string | null;
  nextAction: string;
  dueDate: string | null;
  /** File commune de validation administrative. */
  validationAdministrative: ValidationAdministrative;
  validatedBy?: string | null | undefined;
  validatedAt?: string | null | undefined;

  decision?: string | undefined;
  decisionMotif?: string | undefined;
  blocked?: boolean | undefined;
  /** Suppression logique : la requête est conservée mais masquée partout. */
  deletedAt?: string | undefined;
  deletedBy?: string | undefined;

  /* --- Dispositif achats / OPEX / projets --- */
  /** Circuit de traitement (proposé automatiquement, confirmable par l'admin). */
  circuit?: CircuitId | undefined;
  circuitConfirmedBy?: string | null | undefined;
  /** Catégorie OPEX (aliments bétail, carburant, …). */
  opexCategory?: string | undefined;
  natureBesoin?: string | undefined;
  unitPrice?: number | null | undefined;
  supplier?: string | undefined;
  costCenter?: string | undefined;
  livestock?: LivestockDetails | undefined;
  urgence?: UrgencyDetails | undefined;
  finance?: FinanceReview | undefined;
  projectSteps?: ProjectStep[] | undefined;
  /** Validateurs requis calculés par la matrice de montants. */
  requiredValidators?: ValidatorRole[] | undefined;
  /** Annulation d'une requête déjà soumise (jamais de suppression silencieuse). */
  cancelledAt?: string | null | undefined;
  cancelledBy?: string | null | undefined;
  cancelMotif?: string | undefined;
  /** Justification de clôture lorsqu'aucune pièce de réception n'existe. */
  closureJustification?: string | undefined;
  paidAt?: string | null | undefined;
  procedureVersion?: number | undefined;
  approvals?: AuthorityApproval[] | undefined;
  authorisedAt?: string | null | undefined;
  policySnapshot?: AppSettings | undefined;
  revision?: number | undefined;

  documents: RequestDocument[];
  opinions: ServiceOpinion[];
  audit: AuditEntry[];
}


/* ------------------------------------------------------------------ */
/* Dispositif achats / OPEX / projets                                  */
/* ------------------------------------------------------------------ */

/** Circuit de traitement d'une requête. */
export type CircuitId = "opex" | "achat_courant" | "projet" | "urgence";

/** Autorités de validation utilisées par la matrice de montants. */
export type ValidatorRole = "BU" | "RAF" | "DG" | "PRESIDENT";

export interface AmountTier {
  id: string;
  min: number;
  /** null = pas de plafond. */
  max: number | null;
  validators: ValidatorRole[];
  /** Délai indicatif en jours. */
  targetDays: number;
}

export interface AppSettings {
  tiers: AmountTier[];
  urgencyValidators: ValidatorRole[];
  urgencyTargetDays: number;
  /** Délai de régularisation documentaire d'une urgence, en heures. */
  urgencyRegularisationHours: number;
  opexCategories: string[];
  /** Montant à partir duquel le circuit Projet est proposé. */
  projectThreshold: number;
  /** Délai initial de la première tranche : non fixé par le manuel. */
  authorityUsers: Record<ValidatorRole, string[]>;
  businessUnits?: BusinessUnit[] | undefined;
  userBusinessUnits?: Record<string, string> | undefined;
  statusTargetDays?: Partial<Record<StatusId, number>> | undefined;
}

export interface AuthorityApproval {
  authority: ValidatorRole;
  userId: string;
  author: string;
  date: string;
  decision: "approuvee" | "rejetee";
  comment: string;
}

export type FinanceOpinionValue =
  | "favorable"
  | "favorable_conditions"
  | "defavorable"
  | "en_attente";

/** Contrôles Finance structurés (cases à cocher + avis motivé). */
export interface FinanceReview {
  budgetDisponible: boolean;
  conformiteActivite: boolean;
  absenceDoublon: boolean;
  coherencePrix: boolean;
  engagementsPris: boolean;
  avis: FinanceOpinionValue;
  commentaire: string;
  author?: string | undefined;
  date?: string | undefined;
}

/** Champs spécifiques à un achat de bétail. */
export interface LivestockDetails {
  animalCount: string;
  weight: string;
  healthStatus: string;
  pricePerHead: string;
  pricePerKg: string;
  origin: string;
  sanitaryDocuments: string;
}

/** Urgence / dérogation. */
export interface UrgencyDetails {
  active: boolean;
  motif: string;
  risque: string;
  justificatif: string;
  autorite: string;
  declaredAt?: string | undefined;
  /** Date de régularisation documentaire (validation a posteriori). */
  regularisedAt?: string | null | undefined;
  regularisedBy?: string | null | undefined;
}

export type ProjectStepStatus = "a_venir" | "en_cours" | "termine" | "rejete" | "retourne";

export interface ProjectStepHistoryEntry {
  date: string;
  author: string;
  action: string;
}

export interface ProjectStep {
  key: number;
  owner: string;
  startDate: string | null;
  targetDate: string | null;
  status: ProjectStepStatus;
  comment: string;
  decision: string;
  history: ProjectStepHistoryEntry[];
  documentIds?: string[] | undefined;
  /** Champs métier du dossier correspondant à cette étape. */
  details?: Record<string, string> | undefined;
}
