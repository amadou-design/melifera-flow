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

/* ------------------------------------------------------------------ */
/* Couche « routage achat » (recommandations validées du document      */
/* d'analyse de gouvernance). Aucun seuil financier n'est codé : le    */
/* routage reste déclaratif puis confirmé par un Administrateur.       */
/* ------------------------------------------------------------------ */

export type NatureAchat = "opex" | "capex" | "intrants_vivants" | "foncier";

export type FamilleAchat =
  | "volaille_aliments"
  | "betail_vif"
  | "laitier"
  | "equipements_techniques"
  | "froid_biodigesteur"
  | "foncier"
  | "agencement_distribution"
  | "autre";

export type ParcoursAchat =
  | "direct_simplifie"
  | "consultation_acceleree"
  | "processus_complet"
  | "urgence";

export type TypeUrgence =
  | "rupture_froid"
  | "panne_biodigesteur"
  | "urgence_sanitaire"
  | "autre";

export type ValidationPosterioriStatut = "a_valider" | "validee" | "refusee";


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

export interface RequestDocument {
  id: string;
  name: string;
  type: string;
  date: string;
  author: string;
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

export interface Request {
  id: string;
  reference: string;
  createdAt: string;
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

  /* --- Classification et routage de l'achat --- */
  natureAchat: NatureAchat;
  familleAchat: FamilleAchat;
  parcoursAchat: ParcoursAchat;
  /** Tant que les seuils ne sont pas validés, aucun routage automatique par montant. */
  parcoursConfirmeParAdmin: boolean;
  parcoursConfirmePar?: string | undefined;
  parcoursConfirmeLe?: string | undefined;
  justificationParcours: string;
  /** Consultation restreinte accélérée : cible documentaire 2 à 3 fournisseurs. */
  fournisseursConsultes: string[];
  nombreFournisseurs: number | null;
  /** Urgence / gré à gré exceptionnel. */
  typeUrgence?: TypeUrgence | undefined;
  justificationUrgence?: string | undefined;
  dateAchatUrgent?: string | undefined;
  validationPosterioriStatut?: ValidationPosterioriStatut | undefined;
  /** Calculée à +72 h de la date d'achat urgent. */
  dateLimiteValidation?: string | undefined;
  validationPosterioriPar?: string | undefined;
  validationPosterioriLe?: string | undefined;
  validationPosterioriMotif?: string | undefined;
  /** Paramétrage futur : aucun montant fictif n'est saisi. */
  seuilMin?: number | null | undefined;
  seuilMax?: number | null | undefined;
  referencePolitique?: string | undefined;

  status: StatusId;
  statusSince: string;
  ownerId: string | null;
  nextAction: string;
  dueDate: string | null;
  decision?: string | undefined;
  decisionMotif?: string | undefined;
  blocked?: boolean | undefined;
  /** Suppression logique : la requête est conservée mais masquée partout. */
  deletedAt?: string | undefined;
  deletedBy?: string | undefined;
  documents: RequestDocument[];
  opinions: ServiceOpinion[];
  audit: AuditEntry[];
}
