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
  | "/mes-actions"
  | "/nouvelle-requete"
  | "/parametres";

const ROUTE_ROLES: Record<AppPath, RoleId[]> = {
  "/tableau-de-bord": ["admin", "demandeur"],
  "/requetes": ["admin", "demandeur", "validateur"],
  "/mes-actions": ["admin", "validateur"],
  "/nouvelle-requete": ["demandeur"],
  "/parametres": ["admin"],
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
  if (role === "admin") return requests;
  if (role === "validateur") {
    return requests.filter((r) => r.ownerId === user.id || hasPendingOpinion(r));
  }
  // Responsable de BU : uniquement les requêtes qu'il a lui-même créées.
  return requests.filter((r) => r.requester === user.name);
}

export function canViewRequest(
  request: Request,
  user: AppUser | null,
  role: RoleId | null,
): boolean {
  return visibleRequests([request], user, role).length > 0;
}
