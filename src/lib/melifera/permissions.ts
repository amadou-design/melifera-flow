/**
 * Règles de permissions MELIFERA.
 *
 * Source unique de vérité pour la navigation, les gardes de route, la
 * visibilité des requêtes et les actions autorisées. Les écrans et le magasin
 * d'état s'appuient tous sur ces fonctions afin que la protection ne soit
 * jamais uniquement visuelle.
 */
import type { AppUser, Request, RoleId } from "./types";

export type AppPath =
  | "/tableau-de-bord"
  | "/requetes"
  | "/validations"
  | "/mes-actions"
  | "/nouvelle-requete"
  | "/parametres"
  | "/requetes/corbeille";

const ROUTE_ROLES: Record<AppPath, RoleId[]> = {
  "/tableau-de-bord": ["admin", "demandeur"],
  "/requetes": ["admin", "demandeur", "validateur"],
  "/validations": ["admin"],
  "/mes-actions": ["admin", "validateur"],
  "/nouvelle-requete": ["demandeur"],
  "/parametres": ["admin"],
  "/requetes/corbeille": ["admin"],
};

export function canAccessPath(role: RoleId | null, path: AppPath): boolean {
  if (!role) return false;
  return ROUTE_ROLES[path].includes(role);
}

/** Page d'accueil autorisée pour un rôle actif donné. */
export function homePathForRole(role: RoleId | null): AppPath {
  if (role === "validateur") return "/mes-actions";
  return "/tableau-de-bord";
}

export const canAdminister = (role: RoleId | null) => role === "admin";
export const canEditOpinions = (role: RoleId | null) =>
  role === "admin" || role === "validateur";
export const canAssignOwner = (role: RoleId | null) => role === "admin";
export const canCreateRequest = (role: RoleId | null) => role === "demandeur";
/** Validation administrative (file commune) : Administrateur uniquement. */
export const canValidateAdministrative = (role: RoleId | null) => role === "admin";
/**
 * Séparation des pouvoirs : un Responsable de BU ne peut pas porter la
 * dernière autorisation financière de sa propre requête, même s'il cumule
 * le rôle Administrateur.
 */
export function canValidateRequest(
  role: RoleId | null,
  user: AppUser | null,
  request: Request,
): { ok: boolean; reason?: string } {
  if (!canValidateAdministrative(role))
    return { ok: false, reason: "Validation réservée à l'Administrateur." };
  if (user && (request.requesterId === user.id || request.requester === user.name))
    return {
      ok: false,
      reason: "Vous ne pouvez pas valider votre propre requête — un autre administrateur doit décider.",
    };
  return { ok: true };
}
/** Contrôles Finance : Administrateur ou Validateur. */
export const canReviewFinance = (role: RoleId | null) =>
  role === "admin" || role === "validateur";
/** Annulation d'une requête déjà soumise (motif obligatoire). */
export const canCancelRequest = (role: RoleId | null) => role === "admin";
/** Suppression logique et restauration : Administrateur uniquement. */
export const canDeleteRequest = (role: RoleId | null) => role === "admin";


/** File commune « À valider » — identique pour tous les administrateurs. */
export function pendingValidationRequests(requests: Request[]): Request[] {
  return requests
    .filter((r) => !r.deletedAt && !r.cancelledAt && r.status !== "brouillon" && r.validationAdministrative === "en_attente")
    .sort((a, b) => {
      const urgencyRank = { critique: 0, elevee: 1, normale: 2 } as const;
      const ua = urgencyRank[a.urgency] ?? 2;
      const ub = urgencyRank[b.urgency] ?? 2;
      if (ua !== ub) return ua - ub;
      return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    });
}


/** Une requête comporte-t-elle au moins un avis non rendu ? */
export const hasPendingOpinion = (request: Request) =>
  request.opinions.some((o) => o.value === "en_attente");

/** Requêtes qu'un utilisateur peut voir avec son rôle actif. */
export function visibleRequests(
  requests: Request[],
  user: AppUser | null,
  role: RoleId | null,
): Request[] {
  if (!user || !role) return [];
  // Les requêtes supprimées (soft delete) sont exclues de toutes les vues
  // courantes ; seules la Corbeille administrateur les affiche.
  requests = requests.filter((r) => !r.deletedAt);
  if (role === "admin") return requests;
  if (role === "validateur") {
    return requests.filter((r) => r.ownerId === user.id || hasPendingOpinion(r));
  }
  // Responsable de BU : uniquement les requêtes qu'il a lui-même créées.
  return requests.filter((r) => r.requesterId ? r.requesterId === user.id : r.requester === user.name);
}

/** Requêtes supprimées, réservées à la Corbeille administrateur. */
export function deletedRequests(requests: Request[], role: RoleId | null): Request[] {
  if (!canDeleteRequest(role)) return [];
  return requests.filter((r) => r.deletedAt);
}

export function canViewRequest(
  request: Request,
  user: AppUser | null,
  role: RoleId | null,
): boolean {
  return visibleRequests([request], user, role).length > 0;
}
