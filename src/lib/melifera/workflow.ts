import type {
  OpinionValue,
  PhaseId,
  Request,
  ServiceId,
  StatusDefinition,
  StatusId,
  Urgency,
} from "./types";

export const PHASES: Record<PhaseId, { id: PhaseId; label: string; short: string }> = {
  1: { id: 1, label: "Phase 1 — Définition et validation du besoin", short: "Définition" },
  2: { id: 2, label: "Phase 2 — Préparation et consultation", short: "Consultation" },
  3: { id: 3, label: "Phase 3 — Évaluation et contractualisation", short: "Contractualisation" },
  4: { id: 4, label: "Phase 4 — Exécution et paiement", short: "Exécution" },
  5: { id: 5, label: "Phase 5 — Réception et clôture", short: "Clôture" },
};

export const PHASE_IDS: PhaseId[] = [1, 2, 3, 4, 5];

const d = (
  id: StatusId,
  label: string,
  phase: PhaseId,
  tone: StatusDefinition["tone"],
  defaultNextAction: string,
  targetDays: number,
  defaultOwnerService: StatusDefinition["defaultOwnerService"],
  next: StatusId[],
): StatusDefinition => ({
  id,
  label,
  phase,
  tone,
  defaultNextAction,
  targetDays,
  defaultOwnerService,
  next,
});

export const STATUSES: StatusDefinition[] = [
  d("brouillon", "Brouillon", 1, "neutre", "Compléter et soumettre la requête", 5, "demandeur", [
    "soumise",
  ]),
  d("soumise", "Soumise", 1, "encours", "Accuser réception et affecter un instructeur", 2, "administration", [
    "a_verifier",
    "rejetee_ajournee",
  ]),
  d("a_verifier", "À vérifier", 1, "encours", "Vérifier la complétude du dossier", 3, "administration", [
    "complements_demandes",
    "recevable",
    "rejetee_ajournee",
  ]),
  d(
    "complements_demandes",
    "Compléments demandés",
    1,
    "attention",
    "Transmettre les pièces manquantes",
    5,
    "demandeur",
    ["a_verifier", "rejetee_ajournee"],
  ),
  d("recevable", "Recevable", 1, "encours", "Lancer l'étude technique", 3, "administration", [
    "etude_technique",
    "rejetee_ajournee",
  ]),
  d("etude_technique", "En étude technique", 1, "encours", "Rendre l'avis technique", 7, "technique", [
    "validation_budgetaire",
    "complements_demandes",
    "rejetee_ajournee",
  ]),
  d(
    "validation_budgetaire",
    "En validation budgétaire",
    1,
    "encours",
    "Confirmer la disponibilité budgétaire",
    5,
    "finance",
    ["autorisee", "complements_demandes", "rejetee_ajournee"],
  ),
  d("autorisee", "Autorisée", 1, "succes", "Préparer le dossier de consultation", 5, "achats", [
    "dossier_consultation",
  ]),
  d("rejetee_ajournee", "Rejetée / Ajournée", 1, "critique", "Aucune action — dossier clos", 0, "administration", [
    "a_verifier",
  ]),

  d(
    "dossier_consultation",
    "Dossier de consultation en préparation",
    2,
    "encours",
    "Finaliser le dossier de consultation",
    10,
    "achats",
    ["consultation_lancee"],
  ),
  d("consultation_lancee", "Consultation lancée", 2, "encours", "Suivre la remise des offres", 15, "achats", [
    "offres_recues",
  ]),
  d("offres_recues", "Offres reçues", 2, "encours", "Ouvrir et enregistrer les offres", 5, "achats", [
    "offres_evaluation",
  ]),

  d("offres_evaluation", "Offres en évaluation", 3, "encours", "Produire le rapport d'évaluation", 10, "technique", [
    "attribution_a_approuver",
  ]),
  d(
    "attribution_a_approuver",
    "Attribution à approuver",
    3,
    "attention",
    "Approuver la proposition d'attribution",
    5,
    "administration",
    ["attribuee", "rejetee_ajournee"],
  ),
  d("attribuee", "Attribuée", 3, "succes", "Notifier le titulaire", 3, "achats", ["contrat_preparation"]),
  d("contrat_preparation", "Contrat en préparation", 3, "encours", "Rédiger et viser le contrat", 10, "juridique", [
    "contrat_signe",
  ]),
  d("contrat_signe", "Contrat signé", 3, "succes", "Traiter l'avance de démarrage", 5, "finance", [
    "avance_traitement",
  ]),
  d("avance_traitement", "Avance en traitement", 3, "encours", "Verser l'avance et lancer l'exécution", 7, "finance", [
    "en_execution",
  ]),

  d("en_execution", "En exécution", 4, "encours", "Suivre l'avancement des livrables", 20, "technique", [
    "etape_validee",
    "action_corrective",
  ]),
  d(
    "action_corrective",
    "Action corrective demandée",
    4,
    "attention",
    "Lever les non-conformités constatées",
    10,
    "technique",
    ["en_execution"],
  ),
  d("etape_validee", "Étape validée", 4, "succes", "Engager le paiement de l'étape", 5, "finance", [
    "paiement_traitement",
  ]),
  d("paiement_traitement", "Paiement en traitement", 4, "encours", "Exécuter le paiement", 10, "finance", [
    "en_execution",
    "reception_provisoire",
  ]),

  d(
    "reception_provisoire",
    "Réception provisoire",
    5,
    "encours",
    "Prononcer la réception provisoire",
    7,
    "technique",
    ["periode_garantie", "reserves_a_lever"],
  ),
  d("periode_garantie", "En période de garantie", 5, "encours", "Suivre la période de garantie", 30, "technique", [
    "reserves_a_lever",
    "reception_definitive",
  ]),
  d("reserves_a_lever", "Réserves à lever", 5, "attention", "Lever les réserves formulées", 10, "technique", [
    "reception_definitive",
  ]),
  d("reception_definitive", "Réception définitive", 5, "succes", "Constituer le dossier de clôture", 7, "administration", [
    "cloturee",
  ]),
  d("cloturee", "Clôturée", 5, "succes", "Aucune action — dossier clôturé", 0, "administration", []),
];

export const STATUS_MAP: Record<StatusId, StatusDefinition> = Object.fromEntries(
  STATUSES.map((s) => [s.id, s]),
) as Record<StatusId, StatusDefinition>;

export const SERVICES: Record<ServiceId, string> = {
  technique: "Technique",
  finance: "Finance / Contrôle de gestion",
  achats: "Achats",
  juridique: "Juridique",
};

export const OPINION_LABELS: Record<OpinionValue, string> = {
  favorable: "Favorable",
  favorable_reserves: "Favorable sous réserves",
  defavorable: "Défavorable",
  en_attente: "En attente",
};

export const URGENCY_LABELS: Record<Urgency, string> = {
  normale: "Normale",
  elevee: "Élevée",
  critique: "Critique",
};

export const CATEGORIES = [
  "Financement",
  "Achat de biens",
  "Prestation de services",
  "Investissement",
  "Projet",
] as const;

/** Statuts considérés comme clos. */
export const CLOSED_STATUSES: StatusId[] = ["cloturee", "rejetee_ajournee"];

/** Statuts qui traduisent un blocage nécessitant une intervention. */
export const BLOCKING_STATUSES: StatusId[] = [
  "complements_demandes",
  "action_corrective",
  "reserves_a_lever",
  "attribution_a_approuver",
];

export function daysBetween(from: string | Date, to: string | Date = new Date()): number {
  const a = new Date(from).getTime();
  const b = new Date(to).getTime();
  return Math.floor((b - a) / 86_400_000);
}

export function isOverdue(request: Request): boolean {
  if (CLOSED_STATUSES.includes(request.status)) return false;
  if (!request.dueDate) return false;
  return new Date(request.dueDate).getTime() < Date.now();
}

export function isBlocked(request: Request): boolean {
  if (CLOSED_STATUSES.includes(request.status)) return false;
  return Boolean(request.blocked) || BLOCKING_STATUSES.includes(request.status);
}

export function ageInStatus(request: Request): number {
  return Math.max(0, daysBetween(request.statusSince));
}

export function formatDate(value?: string | null): string {
  if (!value) return "—";
  return new Date(value).toLocaleDateString("fr-FR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function formatDateTime(value?: string | null): string {
  if (!value) return "—";
  return new Date(value).toLocaleString("fr-FR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatAmount(value: number | null, currency = "XOF"): string {
  if (value === null || value === undefined) return "Donnée manquante";
  return `${new Intl.NumberFormat("fr-FR").format(value)} ${currency}`;
}
