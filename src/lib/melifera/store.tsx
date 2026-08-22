/**
 * Magasin d'état applicatif (démonstration).
 *
 * Toute mutation passe par ce module : lors du branchement d'une base
 * PostgreSQL / Supabase, il suffira de remplacer les fonctions ci-dessous par
 * des appels serveur, sans toucher aux écrans.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { BUSINESS_UNITS, DEMO_REQUESTS, USERS } from "./demo-data";
import {
  canAssignOwner,
  canConfirmParcours,
  canCreateRequest,
  canDeleteRequest,
  canEditOpinions,
  canValidateUrgence,
} from "./permissions";
import {
  PARCOURS_LABELS,
  TYPE_URGENCE_LABELS,
  VALIDATION_POSTERIORI_LABELS,
  computeDateLimiteValidation,
} from "./procurement";
import type {
  AppUser,
  AuditEntry,
  BusinessUnit,
  FamilleAchat,
  NatureAchat,
  OpinionValue,
  ParcoursAchat,
  Request,
  RoleId,
  ServiceId,
  StatusId,
  ValidationPosterioriStatut,
} from "./types";
import { STATUS_MAP } from "./workflow";


interface StoreValue {
  requests: Request[];
  users: AppUser[];
  businessUnits: BusinessUnit[];
  currentUser: AppUser | null;
  setCurrentUser: (user: AppUser | null, role?: RoleId) => void;
  /** Rôle actif de la personne connectée (une personne peut en cumuler plusieurs). */
  role: RoleId | null;
  setActiveRole: (role: RoleId) => void;
  getRequest: (id: string) => Request | undefined;
  getUser: (id: string | null) => AppUser | undefined;
  getBusinessUnit: (id: string) => BusinessUnit | undefined;
  changeStatus: (
    id: string,
    toStatus: StatusId,
    options?: {
      motif?: string | undefined;
      nextAction?: string | undefined;
      ownerId?: string | null | undefined;
      label?: string | undefined;
    },
  ) => boolean;
  assignOwner: (id: string, ownerId: string | null) => boolean;
  setOpinion: (id: string, service: ServiceId, value: OpinionValue, comment: string) => boolean;
  /** Confirmation / correction du parcours d'achat (Administrateur uniquement). */
  setPurchaseRoute: (
    id: string,
    input: {
      natureAchat: NatureAchat;
      familleAchat: FamilleAchat;
      parcoursAchat: ParcoursAchat;
      justificationParcours: string;
      confirme: boolean;
    },
  ) => boolean;
  /** Validation a posteriori d'un achat d'urgence (Validateur ou Administrateur). */
  setUrgenceValidation: (
    id: string,
    statut: Exclude<ValidationPosterioriStatut, "a_valider">,
    motif: string,
  ) => boolean;

  /** Retourne null si le rôle actif n'est pas autorisé ou si la BU est absente. */
  createRequest: (draft: Partial<Request>) => Request | null;
  /** Suppression logique (Administrateur uniquement). */
  deleteRequest: (id: string, motif?: string) => boolean;
  /** Restauration depuis la Corbeille (Administrateur uniquement). */
  restoreRequest: (id: string) => boolean;
}

const SESSION_KEY = "melifera.demo.user";
const SESSION_ROLE_KEY = "melifera.demo.role";

const StoreContext = createContext<StoreValue | null>(null);

let idSeq = 1000;
const uid = (prefix: string) => `${prefix}-${++idSeq}-${Math.random().toString(36).slice(2, 7)}`;

export function MeliferaProvider({ children }: { children: ReactNode }) {
  const [requests, setRequests] = useState<Request[]>(DEMO_REQUESTS);
  const [currentUser, setCurrentUserState] = useState<AppUser | null>(null);
  const [activeRole, setActiveRoleState] = useState<RoleId | null>(null);

  // Session de démonstration persistée localement (remplacée plus tard par une
  // authentification réelle).
  useEffect(() => {
    if (typeof window === "undefined") return;
    const stored = window.localStorage.getItem(SESSION_KEY);
    const user = stored ? USERS.find((u) => u.id === stored) : undefined;
    if (!user) return;
    setCurrentUserState(user);
    const storedRole = window.localStorage.getItem(SESSION_ROLE_KEY) as RoleId | null;
    setActiveRoleState(
      storedRole && user.roles.includes(storedRole) ? storedRole : (user.roles[0] ?? null),
    );
  }, []);

  const setCurrentUser = useCallback((user: AppUser | null, role?: RoleId) => {
    setCurrentUserState(user);
    const nextRole = user ? (role && user.roles.includes(role) ? role : (user.roles[0] ?? null)) : null;
    setActiveRoleState(nextRole);
    if (typeof window !== "undefined") {
      if (user) window.localStorage.setItem(SESSION_KEY, user.id);
      else window.localStorage.removeItem(SESSION_KEY);
      if (nextRole) window.localStorage.setItem(SESSION_ROLE_KEY, nextRole);
      else window.localStorage.removeItem(SESSION_ROLE_KEY);
    }
  }, []);

  const setActiveRole = useCallback((role: RoleId) => {
    setActiveRoleState(role);
    if (typeof window !== "undefined") window.localStorage.setItem(SESSION_ROLE_KEY, role);
  }, []);

  const getRequest = useCallback((id: string) => requests.find((r) => r.id === id), [requests]);
  const getUser = useCallback(
    (id: string | null) => (id ? USERS.find((u) => u.id === id) : undefined),
    [],
  );
  const getBusinessUnit = useCallback(
    (id: string) => BUSINESS_UNITS.find((b) => b.id === id),
    [],
  );

  const appendAudit = (request: Request, entry: Omit<AuditEntry, "id" | "date">): AuditEntry[] => [
    ...request.audit,
    { id: uid("au"), date: new Date().toISOString(), ...entry },
  ];

  const changeStatus = useCallback<StoreValue["changeStatus"]>(
    (id, toStatus, options = {}) => {
      const target = requests.find((r) => r.id === id);
      // Le Responsable de BU ne peut que renvoyer son propre dossier après complément.
      const allowed =
        activeRole === "admin" ||
        activeRole === "validateur" ||
        (activeRole === "demandeur" &&
          target?.requester === currentUser?.name &&
          target?.status === "complements_demandes" &&
          toStatus === "a_verifier");
      if (!allowed) return false;
      const author = currentUser?.name ?? "Utilisateur de démonstration";
      setRequests((prev) =>
        prev.map((r) => {
          if (r.id !== id) return r;
          const def = STATUS_MAP[toStatus];
          const due = def.targetDays
            ? new Date(Date.now() + def.targetDays * 86_400_000).toISOString()
            : null;
          const nextOwner =
            options.ownerId !== undefined ? options.ownerId : resolveOwner(toStatus, r);
          return {
            ...r,
            status: toStatus,
            statusSince: new Date().toISOString(),
            ownerId: nextOwner,
            nextAction: options.nextAction || def.defaultNextAction,
            dueDate: due,
            blocked: false,
            ...(options.motif ? { decisionMotif: options.motif } : {}),
            audit: appendAudit(r, {
              author,
              action: options.label ?? `Passage au statut « ${def.label} »`,
              fromStatus: r.status,
              toStatus,
              ...(options.motif ? { motif: options.motif } : {}),
            }),
          };
        }),
      );
      return true;
    },
    [currentUser, activeRole, requests],
  );

  const assignOwner = useCallback<StoreValue["assignOwner"]>(
    (id, ownerId) => {
      // Contrôle serveur-équivalent : seul l'Administrateur affecte un responsable.
      if (!canAssignOwner(activeRole)) return false;
      const author = currentUser?.name ?? "Utilisateur de démonstration";
      const owner = USERS.find((u) => u.id === ownerId);
      setRequests((prev) =>
        prev.map((r) =>
          r.id === id
            ? {
                ...r,
                ownerId,
                audit: appendAudit(r, {
                  author,
                  action: owner
                    ? `Affectation du dossier à ${owner.name}`
                    : "Retrait du responsable du dossier",
                }),
              }
            : r,
        ),
      );
      return true;
    },
    [currentUser, activeRole],
  );

  const setOpinion = useCallback<StoreValue["setOpinion"]>(
    (id, service, value, comment) => {
      // Contrôle serveur-équivalent : avis réservés à l'Administrateur et au Validateur.
      if (!canEditOpinions(activeRole)) return false;
      const author = currentUser?.name ?? "Utilisateur de démonstration";
      setRequests((prev) =>
        prev.map((r) =>
          r.id === id
            ? {
                ...r,
                opinions: r.opinions.map((o) =>
                  o.service === service
                    ? { ...o, value, comment, author, date: new Date().toISOString() }
                    : o,
                ),
                audit: appendAudit(r, {
                  author,
                  action: `Avis ${service} enregistré`,
                  ...(comment ? { motif: comment } : {}),
                }),
              }
            : r,
        ),
      );
      return true;
    },
    [currentUser, activeRole],
  );

  const setPurchaseRoute = useCallback<StoreValue["setPurchaseRoute"]>(
    (id, input) => {
      // Contrôle serveur-équivalent : seul l'Administrateur confirme le parcours.
      if (!canConfirmParcours(activeRole)) return false;
      if (input.confirme && input.justificationParcours.trim().length < 5) return false;
      const author = currentUser?.name ?? "Utilisateur de démonstration";
      const nowIso = new Date().toISOString();
      setRequests((prev) =>
        prev.map((r) =>
          r.id === id
            ? {
                ...r,
                natureAchat: input.natureAchat,
                familleAchat: input.familleAchat,
                parcoursAchat: input.parcoursAchat,
                justificationParcours: input.justificationParcours,
                parcoursConfirmeParAdmin: input.confirme,
                ...(input.confirme
                  ? { parcoursConfirmePar: author, parcoursConfirmeLe: nowIso }
                  : { parcoursConfirmePar: undefined, parcoursConfirmeLe: undefined }),
                audit: appendAudit(r, {
                  author,
                  action: input.confirme
                    ? `Parcours d'achat confirmé : ${PARCOURS_LABELS[input.parcoursAchat]}`
                    : `Parcours d'achat corrigé (à confirmer) : ${PARCOURS_LABELS[input.parcoursAchat]}`,
                  ...(input.justificationParcours ? { motif: input.justificationParcours } : {}),
                }),
              }
            : r,
        ),
      );
      return true;
    },
    [currentUser, activeRole],
  );

  const setUrgenceValidation = useCallback<StoreValue["setUrgenceValidation"]>(
    (id, statut, motif) => {
      // Contrôle serveur-équivalent : Validateur ou Administrateur uniquement.
      if (!canValidateUrgence(activeRole)) return false;
      if (motif.trim().length < 5) return false;
      const target = requests.find((r) => r.id === id);
      if (!target || target.parcoursAchat !== "urgence") return false;
      const author = currentUser?.name ?? "Utilisateur de démonstration";
      const nowIso = new Date().toISOString();
      setRequests((prev) =>
        prev.map((r) =>
          r.id === id
            ? {
                ...r,
                validationPosterioriStatut: statut,
                validationPosterioriPar: author,
                validationPosterioriLe: nowIso,
                validationPosterioriMotif: motif,
                audit: appendAudit(r, {
                  author,
                  action: `Validation a posteriori de l'achat d'urgence : ${VALIDATION_POSTERIORI_LABELS[statut]}`,
                  motif,
                }),
              }
            : r,
        ),
      );
      return true;
    },
    [currentUser, activeRole, requests],
  );



  const createRequest = useCallback<StoreValue["createRequest"]>(
    (draft) => {
      // Contrôle serveur-équivalent : seul le Responsable de BU crée une requête.
      if (!canCreateRequest(activeRole)) return null;
      // Aucune valeur par défaut silencieuse : le rattachement BU est obligatoire.
      if (!draft.businessUnitId) return null;
      // Classification de l'achat obligatoire, sans routage automatique par montant.
      if (!draft.natureAchat || !draft.familleAchat || !draft.parcoursAchat) return null;
      // Une procédure d'urgence exige type, justification et date d'achat.
      if (
        draft.parcoursAchat === "urgence" &&
        (!draft.typeUrgence || !draft.justificationUrgence?.trim() || !draft.dateAchatUrgent)
      ) {
        return null;
      }
      const author = currentUser?.name ?? "Utilisateur de démonstration";
      const nowIso = new Date().toISOString();
      const number = 12 + requests.filter((r) => r.reference.startsWith("REQ-2026")).length - 11;
      const urgenceFields =
        draft.parcoursAchat === "urgence" && draft.dateAchatUrgent
          ? {
              validationPosterioriStatut: "a_valider" as ValidationPosterioriStatut,
              dateLimiteValidation: computeDateLimiteValidation(draft.dateAchatUrgent),
            }
          : {};
      const request: Request = {
        id: uid("r"),
        reference: `REQ-2026-${String(12 + number).padStart(3, "0")}`,
        createdAt: nowIso,
        requester: author,
        businessUnitId: draft.businessUnitId,
        department: "",
        project: "",
        category: "Achat de biens",
        urgency: "normale",
        subject: "",
        context: "",
        objective: "",
        expectedResults: "",
        beneficiaries: "",
        specifications: "",
        quantity: "",
        location: "",
        desiredDeadline: "",
        amountHT: null,
        vatRate: 18,
        amountTTC: null,
        currency: "XOF",
        budgetAvailable: null,
        budgetLine: "",
        fundingSource: "",
        risks: "",
        natureAchat: draft.natureAchat,
        familleAchat: draft.familleAchat,
        parcoursAchat: draft.parcoursAchat,
        justificationParcours: "",
        fournisseursConsultes: [],
        nombreFournisseurs: null,
        status: "soumise",
        statusSince: nowIso,
        ownerId: null,
        nextAction: STATUS_MAP["soumise"].defaultNextAction,
        dueDate: new Date(Date.now() + 2 * 86_400_000).toISOString(),
        documents: [],
        opinions: (["technique", "finance", "achats", "juridique"] as ServiceId[]).map((s) => ({
          service: s,
          value: "en_attente" as OpinionValue,
          comment: "",
        })),
        audit: [
          { id: uid("au"), date: nowIso, author, action: "Création de la requête", toStatus: "brouillon" },
          { id: uid("au"), date: nowIso, author, action: "Soumission de la requête", toStatus: "soumise", fromStatus: "brouillon" },
        ],
        ...draft,
        ...urgenceFields,
        // Le parcours déclaré reste « à confirmer » tant qu'un Administrateur
        // ne l'a pas validé (aucun seuil financier n'est encore défini).
        parcoursConfirmeParAdmin: false,
      } as Request;
      setRequests((prev) => [request, ...prev]);
      return request;

    },
    [currentUser, requests, activeRole],
  );

  const deleteRequest = useCallback<StoreValue["deleteRequest"]>(
    (id, motif) => {
      // Contrôle serveur-équivalent : seul l'Administrateur supprime.
      if (!canDeleteRequest(activeRole)) return false;
      const author = currentUser?.name ?? "Utilisateur de démonstration";
      const target = requests.find((r) => r.id === id);
      if (!target || target.deletedAt) return false;
      setRequests((prev) =>
        prev.map((r) =>
          r.id === id
            ? {
                ...r,
                deletedAt: new Date().toISOString(),
                deletedBy: author,
                audit: appendAudit(r, {
                  author,
                  action: "Suppression de la requête (mise à la corbeille)",
                  ...(motif ? { motif } : {}),
                }),
              }
            : r,
        ),
      );
      return true;
    },
    [currentUser, activeRole, requests],
  );

  const restoreRequest = useCallback<StoreValue["restoreRequest"]>(
    (id) => {
      if (!canDeleteRequest(activeRole)) return false;
      const author = currentUser?.name ?? "Utilisateur de démonstration";
      const target = requests.find((r) => r.id === id);
      if (!target || !target.deletedAt) return false;
      setRequests((prev) =>
        prev.map((r) =>
          r.id === id
            ? {
                ...r,
                deletedAt: undefined,
                deletedBy: undefined,
                audit: appendAudit(r, {
                  author,
                  action: "Restauration de la requête depuis la corbeille",
                }),
              }
            : r,
        ),
      );
      return true;
    },
    [currentUser, activeRole, requests],
  );

  const value = useMemo<StoreValue>(
    () => ({
      requests,
      users: USERS,
      businessUnits: BUSINESS_UNITS,
      currentUser,
      setCurrentUser,
      role: activeRole,
      setActiveRole,
      getRequest,
      getUser,
      getBusinessUnit,
      changeStatus,
      assignOwner,
      setOpinion,
      setPurchaseRoute,
      setUrgenceValidation,
      createRequest,
      deleteRequest,
      restoreRequest,
    }),
    [
      requests,
      currentUser,
      activeRole,
      setActiveRole,
      setCurrentUser,
      getRequest,
      getUser,
      getBusinessUnit,
      changeStatus,
      assignOwner,
      setOpinion,
      setPurchaseRoute,
      setUrgenceValidation,
      createRequest,
      deleteRequest,
      restoreRequest,
    ],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

function resolveOwner(status: StatusId, request: Request): string | null {
  const service = STATUS_MAP[status].defaultOwnerService;
  if (service === "demandeur") {
    return USERS.find((u) => u.name === request.requester)?.id ?? null;
  }
  if (service === "administration") {
    return USERS.find((u) => u.roles.includes("admin"))?.id ?? null;
  }
  // Les avis de service sont instruits par les validateurs confirmés.
  return USERS.find((u) => u.roles.includes("validateur"))?.id ?? null;
}

export function useMelifera(): StoreValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useMelifera doit être utilisé dans <MeliferaProvider>");
  return ctx;
}
