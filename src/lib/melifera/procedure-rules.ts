import { canClose, canMarkPayment, DEFAULT_SETTINGS, validationRule } from "./procurement";
import type { AppSettings, AppUser, FinanceReview, ProjectStep, Request, RoleId, StatusId, ValidatorRole } from "./types";

export function validateSettings(settings: AppSettings): string | null {
  const tiers = [...settings.tiers].sort((a, b) => a.min - b.min);
  if (!tiers.length || tiers[0]?.min !== 0) return "La matrice doit commencer à zéro.";
  for (let i = 0; i < tiers.length; i++) {
    const tier = tiers[i];
    if (!tier) continue;
    if (!Number.isSafeInteger(tier.min) || tier.min < 0 || (tier.max !== null && (!Number.isSafeInteger(tier.max) || tier.max < tier.min))) return "Les montants doivent être des entiers positifs et les bornes cohérentes.";
    if (!tier.validators.length || new Set(tier.validators).size !== tier.validators.length) return "Chaque tranche exige des validateurs distincts.";
    if (!Number.isFinite(tier.targetDays) || tier.targetDays <= 0) return "Chaque délai cible doit être supérieur à zéro.";
    const following = tiers[i + 1];
    if (following && (tier.max === null || following.min !== tier.max + 1)) return "Les tranches ne doivent ni se chevaucher ni laisser de montant sans validation.";
    if (!following && tier.max !== null) return "La dernière tranche doit être sans plafond.";
  }
  if (settings.urgencyRegularisationHours <= 0 || settings.urgencyTargetDays <= 0 || settings.projectThreshold < 0 || !settings.urgencyValidators.length || !settings.opexCategories.length) return "Complétez les délais d'urgence, les validateurs, le seuil projet et les catégories OPEX.";
  if (Object.values(settings.statusTargetDays ?? {}).some((days) => days !== undefined && (!Number.isFinite(days) || days < 0))) return "Les délais de statut ne peuvent pas être négatifs.";
  return null;
}

export function validateSubmission(draft: Partial<Request>): string | null {
  if (!draft.businessUnitId || !draft.subject?.trim()) return "La BU et l'objet sont obligatoires.";
  if (draft.status === "brouillon") return null;
  const amount = draft.amountTTC ?? draft.amountHT;
  if (amount === null || amount === undefined || !Number.isFinite(amount) || amount < 0) return "Un montant total valide est obligatoire.";
  if (draft.circuit === "urgence" || draft.urgence?.active) {
    const u = draft.urgence;
    if (!u?.active || !u.motif.trim() || !u.risque.trim() || !u.justificatif.trim() || !u.autorite.trim()) return "L'urgence exige motif, risque, justificatif et autorité ayant autorisé.";
  }
  if (draft.circuit === "opex" && (!draft.opexCategory?.trim() || !draft.natureBesoin?.trim() || !draft.quantity?.trim() || draft.unitPrice === null || draft.unitPrice === undefined || !draft.costCenter?.trim() || !draft.budgetLine?.trim() || !draft.desiredDeadline)) return "Complétez catégorie OPEX, nature, quantité, prix unitaire, centre de coût, ligne budgétaire et date souhaitée.";
  return null;
}

export function pendingAuthorities(request: Request): ValidatorRole[] {
  const required = request.requiredValidators ?? validationRule(request.policySnapshot ?? DEFAULT_SETTINGS, request).validators;
  return required.filter((v) => !request.approvals?.some((a) => a.authority === v && a.decision === "approuvee"));
}

export function canApproveAuthority(request: Request, authority: ValidatorRole, user: AppUser | null, role: RoleId | null, settings: AppSettings): boolean {
  if (!user || !role || request.cancelledAt || request.deletedAt || request.validationAdministrative !== "validee" || !pendingAuthorities(request).includes(authority)) return false;
  if (authority === "BU") return request.requesterId === user.id || settings.authorityUsers.BU.includes(user.id);
  return role !== "demandeur" && request.requesterId !== user.id && settings.authorityUsers[authority].includes(user.id);
}

export function validateFinance(review: FinanceReview): string | null {
  if ((review.avis === "defavorable" || review.avis === "favorable_conditions") && !review.commentaire.trim()) return "Un commentaire est obligatoire pour cet avis financier.";
  return null;
}

export function nextStatuses(request: Request): StatusId[] {
  if (request.cancelledAt || request.deletedAt || request.status === "cloturee") return [];
  const simple: Partial<Record<StatusId, StatusId[]>> = {
    brouillon: ["soumise"], soumise: ["a_verifier"], a_verifier: ["recevable"], complements_demandes: ["a_verifier"],
    recevable: ["validation_budgetaire"], validation_budgetaire: ["autorisee"], autorisee: ["paiement_traitement"], paiement_traitement: ["cloturee"],
  };
  if (request.circuit !== "projet") return simple[request.status] ?? [];
  const sequence: StatusId[] = ["brouillon", "soumise", "a_verifier", "recevable", "etude_technique", "validation_budgetaire", "autorisee", "dossier_consultation", "consultation_lancee", "offres_recues", "offres_evaluation", "attribution_a_approuver", "attribuee", "contrat_preparation", "contrat_signe", "avance_traitement", "en_execution", "etape_validee", "paiement_traitement", "reception_provisoire", "periode_garantie", "reception_definitive", "cloturee"];
  const index = sequence.indexOf(request.status);
  const following = index < 0 ? undefined : sequence[index + 1];
  if (request.status === "complements_demandes" || request.status === "action_corrective") return ["a_verifier"];
  if (request.status === "reserves_a_lever") return ["reception_definitive"];
  return following ? [following] : [];
}

export function validateTransition(request: Request, to: StatusId, motif?: string): string | null {
  if (request.cancelledAt || request.deletedAt || request.status === "cloturee") return "Le dossier n'est plus actif.";
  if (["complements_demandes", "rejetee_ajournee", "action_corrective", "reserves_a_lever"].includes(to)) return motif?.trim() ? null : "Un motif est obligatoire pour un retour, complément, rejet ou ajournement.";
  if (!nextStatuses(request).includes(to)) return "Ce statut n'est pas accessible dans le circuit actuel.";
  if (request.validationAdministrative !== "validee" && request.status !== "brouillon" && request.status !== "complements_demandes") return "La validation administrative doit passer par la file commune.";
  if (["autorisee", "paiement_traitement", "avance_traitement"].includes(to)) {
    const check = canMarkPayment(request);
    if (!check.ok) return check.reason ?? "Autorisations incomplètes.";
  }
  if (to === "cloturee") { const check = canClose(request); if (!check.ok) return check.reason ?? "Preuve de réception manquante."; }
  return null;
}

export function validateProjectStep(steps: ProjectStep[], key: number, patch: Partial<ProjectStep>): string | null {
  if (key < 1 || key > 18 || !steps.some((s) => s.key === key)) return "Étape projet inconnue.";
  const current = steps.find((s) => s.key === key);
  const candidate = { ...current, ...patch };
  if ((patch.status === "rejete" || patch.status === "retourne") && !candidate.comment?.trim()) return "Un motif est obligatoire pour rejeter ou retourner une étape.";
  if (patch.status === "termine") {
    if (steps.some((s) => s.key < key && s.status !== "termine")) return "Terminez les étapes précédentes avant celle-ci.";
    if (!candidate.owner?.trim() || !candidate.decision?.trim()) return "Le responsable et la décision sont obligatoires pour terminer une étape.";
    if (key === 6 && candidate.details?.['admissible'] === "non" && !candidate.details?.['rejection']?.trim()) return "Le rejet d'une offre exige un motif.";
    if (key === 17 && candidate.details?.['cleared'] !== "oui") return "Les réserves doivent être levées avant la réception définitive.";
  }
  if (candidate.startDate && candidate.targetDate && candidate.targetDate < candidate.startDate) return "La date cible ne peut pas précéder la date de début.";
  return null;
}

export function awaitsUserAction(request: Request, user: AppUser, role: RoleId | null, settings: AppSettings): boolean {
  if (request.cancelledAt || request.deletedAt || ["cloturee", "rejetee_ajournee", "brouillon"].includes(request.status)) return false;
  if (request.validationAdministrative === "en_attente") return role === "admin" && request.requesterId !== user.id;
  if (request.status === "complements_demandes") return request.requesterId === user.id;
  if (pendingAuthorities(request).some((v) => canApproveAuthority(request, v, user, role, settings))) return true;
  if (request.status === "validation_budgetaire" && (!request.finance || request.finance.avis === "en_attente") && settings.authorityUsers.RAF.includes(user.id)) return true;
  return request.ownerId === user.id;
}