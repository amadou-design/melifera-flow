/**
 * Magasin d'état applicatif.
 *
 * La source de vérité des requêtes est la base partagée Lovable Cloud
 * (`requests`). Ce module ne conserve en mémoire qu'un reflet de la base,
 * rafraîchi en temps réel. Le stockage local ne sert qu'au profil et au rôle
 * de test.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { supabase } from "@/integrations/supabase/client";

import { BUSINESS_UNITS, USERS } from "./demo-data";
import {
  canAssignOwner,
  canCancelRequest,
  canCreateRequest,
  canDeleteRequest,
  canEditOpinions,
  canReviewFinance,
  canValidateRequest,
} from "./permissions";
import {
  canClose,
  canMarkPayment,
  CIRCUITS,
  DEFAULT_SETTINGS,
  emptyProjectSteps,
  PROJECT_STEP_LABEL,
  suggestCircuit,
  validationRule,
} from "./procurement";

import {
  ConcurrentDecisionError,
  fetchRequests,
  insertRequest,
  nextReference,
  updateRequest,
} from "./requests-repo";
import { fetchSettings, saveSettings as persistSettings } from "./settings-repo";
import type {
  AppSettings,
  AppUser,
  AuditEntry,
  BusinessUnit,
  CircuitId,
  DocumentCategory,
  FinanceReview,
  OpinionValue,
  ProjectStep,
  Request,
  RoleId,
  ServiceId,
  StatusId,
} from "./types";
import { STATUS_MAP } from "./workflow";


export type MutationResult = { ok: boolean; error?: string };

interface StoreValue {
  requests: Request[];
  /** Chargement initial de la base partagée. */
  loading: boolean;
  /** Message d'erreur de chargement, le cas échéant. */
  error: string | null;
  /** Rechargement manuel (bouton « Réessayer »). */
  reload: () => Promise<void>;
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
  ) => Promise<MutationResult>;
  assignOwner: (id: string, ownerId: string | null) => Promise<MutationResult>;
  setOpinion: (
    id: string,
    service: ServiceId,
    value: OpinionValue,
    comment: string,
  ) => Promise<MutationResult>;
  /** Retourne null si le rôle actif n'est pas autorisé ou si la BU est absente. */
  createRequest: (draft: Partial<Request>) => Promise<Request | null>;
  /** Décision administrative depuis la file commune « À valider ». */
  decideValidation: (
    id: string,
    decision: "valider" | "complement" | "rejeter",
    motif?: string,
  ) => Promise<MutationResult>;
  /** Suppression définitive réservée aux brouillons (Administrateur). */
  deleteRequest: (id: string, motif?: string) => Promise<MutationResult>;
  /** Restauration depuis la Corbeille (Administrateur uniquement). */
  restoreRequest: (id: string) => Promise<MutationResult>;

  /* --- Dispositif achats / OPEX / projets --- */
  /** Réglages partagés (matrice de montants, délais, catégories OPEX). */
  settings: AppSettings;
  updateSettings: (next: AppSettings) => Promise<MutationResult>;
  /** Annulation tracée d'une requête déjà soumise — motif obligatoire. */
  cancelRequest: (id: string, motif: string) => Promise<MutationResult>;
  /** Confirmation / correction du circuit par un Administrateur. */
  setCircuit: (id: string, circuit: CircuitId) => Promise<MutationResult>;
  /** Contrôles Finance structurés. */
  setFinanceReview: (id: string, review: Omit<FinanceReview, "author" | "date">) => Promise<MutationResult>;
  /** Mise à jour d'une étape de la timeline Projet (18 étapes). */
  updateProjectStep: (
    id: string,
    stepKey: number,
    patch: Partial<Omit<ProjectStep, "key" | "history">>,
  ) => Promise<MutationResult>;
  /** Ajout d'une pièce justificative classée. */
  addDocument: (
    id: string,
    doc: { name: string; category: DocumentCategory; version?: string; comment?: string },
  ) => Promise<MutationResult>;
  removeDocument: (id: string, documentId: string) => Promise<MutationResult>;
  /** Validation a posteriori d'une urgence (régularisation documentaire). */
  regulariseUrgency: (id: string, commentaire?: string) => Promise<MutationResult>;
  /** Marque le paiement comme effectué si les validations sont terminées. */
  markPaid: (id: string) => Promise<MutationResult>;
  /** Clôture du dossier : exige une preuve de réception ou une justification. */
  closeRequest: (id: string, justification?: string) => Promise<MutationResult>;
}


const SESSION_KEY = "melifera.demo.user";
const SESSION_ROLE_KEY = "melifera.demo.role";

const StoreContext = createContext<StoreValue | null>(null);

let idSeq = 1000;
const uid = (prefix: string) => `${prefix}-${++idSeq}-${Math.random().toString(36).slice(2, 7)}`;

const errorMessage = (e: unknown) =>
  e instanceof Error ? e.message : "Erreur inattendue côté base partagée.";

export function MeliferaProvider({ children }: { children: ReactNode }) {
  const [requests, setRequests] = useState<Request[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [currentUser, setCurrentUserState] = useState<AppUser | null>(null);
  const [activeRole, setActiveRoleState] = useState<RoleId | null>(null);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const mounted = useRef(true);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const [rows, loadedSettings] = await Promise.all([
        fetchRequests(),
        fetchSettings().catch(() => DEFAULT_SETTINGS),
      ]);
      if (!mounted.current) return;
      setRequests(rows);
      setSettings(loadedSettings);
      setError(null);
    } catch (e) {
      if (!mounted.current) return;
      setError(errorMessage(e));
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, []);


  // Chargement initial + abonnement temps réel : toute soumission ou décision
  // apparaît chez les autres utilisateurs sans rechargement manuel.
  useEffect(() => {
    mounted.current = true;
    void reload();
    const channel = supabase
      .channel("melifera-requests")
      .on("postgres_changes", { event: "*", schema: "public", table: "requests" }, () => {
        void reload();
      })
      .subscribe();
    return () => {
      mounted.current = false;
      void supabase.removeChannel(channel);
    };
  }, [reload]);

  // Profil et rôle de test uniquement (jamais les requêtes).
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
    const nextRole = user
      ? role && user.roles.includes(role)
        ? role
        : (user.roles[0] ?? null)
      : null;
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
  const getBusinessUnit = useCallback((id: string) => BUSINESS_UNITS.find((b) => b.id === id), []);

  const applyLocal = useCallback((next: Request) => {
    setRequests((prev) => {
      const exists = prev.some((r) => r.id === next.id);
      return exists ? prev.map((r) => (r.id === next.id ? next : r)) : [next, ...prev];
    });
  }, []);

  const author = currentUser?.name ?? "Utilisateur de test";

  const appendAudit = (request: Request, entry: Omit<AuditEntry, "id" | "date">): AuditEntry[] => [
    ...request.audit,
    { id: uid("au"), date: new Date().toISOString(), ...entry },
  ];

  const changeStatus = useCallback<StoreValue["changeStatus"]>(
    async (id, toStatus, options = {}) => {
      const target = requests.find((r) => r.id === id);
      // Le Responsable de BU ne peut que renvoyer son propre dossier après complément.
      const allowed =
        activeRole === "admin" ||
        activeRole === "validateur" ||
        (activeRole === "demandeur" &&
          target?.requester === currentUser?.name &&
          target?.status === "complements_demandes" &&
          toStatus === "a_verifier");
      if (!allowed) return { ok: false, error: "Action refusée pour votre rôle." };
      try {
        const next = await updateRequest(id, (r) => {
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
        });
        applyLocal(next);
        return { ok: true };
      } catch (e) {
        return { ok: false, error: errorMessage(e) };
      }
    },
    [currentUser, activeRole, requests, author, applyLocal],
  );

  const decideValidation = useCallback<StoreValue["decideValidation"]>(
    async (id, decision, motif) => {
      // Séparation des pouvoirs : pas d'auto-validation de sa propre requête.
      const target = requests.find((r) => r.id === id);
      if (target) {
        const check = canValidateRequest(activeRole, currentUser, target);
        if (!check.ok) return { ok: false, error: check.reason ?? "Action refusée." };
      } else if (activeRole !== "admin") {
        return { ok: false, error: "Validation administrative réservée à l'Administrateur." };
      }
      if (decision !== "valider" && !motif?.trim())
        return { ok: false, error: "Un motif est obligatoire pour cette décision." };

      const nowIso = new Date().toISOString();
      try {
        const next = await updateRequest(
          id,
          (r) => {
            const toStatus: StatusId =
              decision === "valider"
                ? "a_verifier"
                : decision === "complement"
                  ? "complements_demandes"
                  : "rejetee_ajournee";
            const def = STATUS_MAP[toStatus];
            const label =
              decision === "valider"
                ? "Validation administrative — dossier envoyé en instruction"
                : decision === "complement"
                  ? "Validation administrative — complément demandé"
                  : "Validation administrative — requête rejetée / ajournée";
            return {
              ...r,
              status: toStatus,
              statusSince: nowIso,
              validationAdministrative:
                decision === "valider"
                  ? "validee"
                  : decision === "complement"
                    ? "complements_demandes"
                    : "rejetee",
              validatedBy: author,
              validatedAt: nowIso,
              ownerId: decision === "valider" ? resolveOwner(toStatus, r) : r.ownerId,
              nextAction: def.defaultNextAction,
              dueDate: def.targetDays
                ? new Date(Date.now() + def.targetDays * 86_400_000).toISOString()
                : null,
              blocked: false,
              ...(motif ? { decisionMotif: motif } : {}),
              audit: appendAudit(r, {
                author,
                action: label,
                fromStatus: r.status,
                toStatus,
                ...(motif ? { motif } : {}),
              }),
            };
          },
          { validationAdministrative: "en_attente" },
        );
        applyLocal(next);
        return { ok: true };
      } catch (e) {
        if (e instanceof ConcurrentDecisionError) {
          void reload();
          return {
            ok: false,
            error: "Ce dossier a déjà été traité par un autre administrateur.",
          };
        }
        return { ok: false, error: errorMessage(e) };
      }
    },
    [activeRole, currentUser, requests, author, applyLocal, reload],
  );

  const assignOwner = useCallback<StoreValue["assignOwner"]>(
    async (id, ownerId) => {
      if (!canAssignOwner(activeRole))
        return { ok: false, error: "Action réservée à l'Administrateur." };
      const owner = USERS.find((u) => u.id === ownerId);
      try {
        const next = await updateRequest(id, (r) => ({
          ...r,
          ownerId,
          audit: appendAudit(r, {
            author,
            action: owner
              ? `Affectation du dossier à ${owner.name}`
              : "Retrait du responsable du dossier",
          }),
        }));
        applyLocal(next);
        return { ok: true };
      } catch (e) {
        return { ok: false, error: errorMessage(e) };
      }
    },
    [activeRole, author, applyLocal],
  );

  const setOpinion = useCallback<StoreValue["setOpinion"]>(
    async (id, service, value, comment) => {
      if (!canEditOpinions(activeRole))
        return { ok: false, error: "Votre rôle actif ne permet pas d'enregistrer un avis." };
      try {
        const next = await updateRequest(id, (r) => ({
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
        }));
        applyLocal(next);
        return { ok: true };
      } catch (e) {
        return { ok: false, error: errorMessage(e) };
      }
    },
    [activeRole, author, applyLocal],
  );

  const createRequest = useCallback<StoreValue["createRequest"]>(
    async (draft) => {
      // Contrôle : seul le Responsable de BU crée une requête.
      if (!canCreateRequest(activeRole)) return null;
      // Aucune valeur par défaut silencieuse : le rattachement BU est obligatoire.
      if (!draft.businessUnitId) return null;
      const nowIso = new Date().toISOString();
      try {
        const reference = await nextReference();
        const request: Request = {
          id: uid("r"),
          reference,
          createdAt: nowIso,
          requesterId: currentUser?.id ?? null,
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
          status: "soumise",
          statusSince: nowIso,
          ownerId: null,
          nextAction: "Validation administrative",
          dueDate: new Date(Date.now() + 2 * 86_400_000).toISOString(),
          validationAdministrative: "en_attente",
          validatedBy: null,
          validatedAt: null,
          documents: [],
          opinions: (["technique", "finance", "achats", "juridique"] as ServiceId[]).map((s) => ({
            service: s,
            value: "en_attente" as OpinionValue,
            comment: "",
          })),
          audit: [
            {
              id: uid("au"),
              date: nowIso,
              author,
              action: "Création de la requête",
              toStatus: "brouillon",
            },
            {
              id: uid("au"),
              date: nowIso,
              author,
              action: "Soumission de la requête — en attente de validation administrative",
              toStatus: "soumise",
              fromStatus: "brouillon",
            },
          ],
          ...draft,
        } as Request;

        // Circuit, validateurs requis et échéance dérivés de la matrice de montants.
        const circuit: CircuitId =
          request.circuit ??
          suggestCircuit({
            urgence: request.urgence?.active ?? false,
            opexCategory: request.opexCategory,
            category: request.category,
            amount: request.amountTTC ?? request.amountHT ?? null,
            settings,
          });
        const rule = validationRule(settings, { ...request, circuit });
        request.circuit = circuit;
        request.requiredValidators = rule.validators;
        request.dueDate = new Date(Date.now() + rule.targetDays * 86_400_000).toISOString();
        if (circuit === "projet" && !request.projectSteps) {
          request.projectSteps = emptyProjectSteps();
        }
        if (request.urgence?.active && !request.urgence.declaredAt) {
          request.urgence = { ...request.urgence, declaredAt: nowIso, regularisedAt: null };
        }

        const created = await insertRequest(request);
        applyLocal(created);
        return created;
      } catch {
        return null;
      }
    },
    [currentUser, activeRole, author, applyLocal, settings],
  );


  const deleteRequest = useCallback<StoreValue["deleteRequest"]>(
    async (id, motif) => {
      if (!canDeleteRequest(activeRole))
        return { ok: false, error: "Suppression réservée à l'Administrateur." };
      const target = requests.find((r) => r.id === id);
      if (target && target.status !== "brouillon")
        return {
          ok: false,
          error:
            "Une requête déjà soumise ne peut pas être supprimée : utilisez « Annuler la requête » avec un motif.",
        };

      try {
        const next = await updateRequest(id, (r) => {
          if (r.deletedAt) throw new Error("Requête déjà supprimée.");
          return {
            ...r,
            deletedAt: new Date().toISOString(),
            deletedBy: author,
            audit: appendAudit(r, {
              author,
              action: "Suppression de la requête (mise à la corbeille)",
              ...(motif ? { motif } : {}),
            }),
          };
        });
        applyLocal(next);
        return { ok: true };
      } catch (e) {
        return { ok: false, error: errorMessage(e) };
      }
    },
    [activeRole, requests, author, applyLocal],

  );

  const restoreRequest = useCallback<StoreValue["restoreRequest"]>(
    async (id) => {
      if (!canDeleteRequest(activeRole))
        return { ok: false, error: "Restauration réservée à l'Administrateur." };
      try {
        const next = await updateRequest(id, (r) => {
          if (!r.deletedAt) throw new Error("Requête déjà restaurée.");
          return {
            ...r,
            deletedAt: undefined,
            deletedBy: undefined,
            audit: appendAudit(r, {
              author,
              action: "Restauration de la requête depuis la corbeille",
            }),
          };
        });
        applyLocal(next);
        return { ok: true };
      } catch (e) {
        return { ok: false, error: errorMessage(e) };
      }
    },
    [activeRole, author, applyLocal],
  );

  /* ---------------- Dispositif achats / OPEX / projets ---------------- */

  const updateSettings = useCallback<StoreValue["updateSettings"]>(
    async (next) => {
      if (activeRole !== "admin")
        return { ok: false, error: "Paramétrage réservé à l'Administrateur." };
      try {
        await persistSettings(next);
        setSettings(next);
        return { ok: true };
      } catch (e) {
        return { ok: false, error: errorMessage(e) };
      }
    },
    [activeRole],
  );

  const cancelRequest = useCallback<StoreValue["cancelRequest"]>(
    async (id, motif) => {
      if (!canCancelRequest(activeRole))
        return { ok: false, error: "Annulation réservée à l'Administrateur." };
      if (!motif.trim()) return { ok: false, error: "Le motif d'annulation est obligatoire." };
      const nowIso = new Date().toISOString();
      try {
        const next = await updateRequest(id, (r) => {
          if (r.cancelledAt) throw new Error("Requête déjà annulée.");
          return {
            ...r,
            status: "rejetee_ajournee" as StatusId,
            statusSince: nowIso,
            cancelledAt: nowIso,
            cancelledBy: author,
            cancelMotif: motif,
            nextAction: "Dossier annulé",
            audit: appendAudit(r, {
              author,
              action: "Annulation de la requête",
              motif,
              fromStatus: r.status,
              toStatus: "rejetee_ajournee",
            }),
          };
        });
        applyLocal(next);
        return { ok: true };
      } catch (e) {
        return { ok: false, error: errorMessage(e) };
      }
    },
    [activeRole, author, applyLocal],
  );

  const setCircuit = useCallback<StoreValue["setCircuit"]>(
    async (id, circuit) => {
      if (activeRole !== "admin")
        return { ok: false, error: "Seul un Administrateur peut confirmer le circuit." };
      try {
        const next = await updateRequest(id, (r) => {
          const rule = validationRule(settings, { ...r, circuit });
          return {
            ...r,
            circuit,
            circuitConfirmedBy: author,
            requiredValidators: rule.validators,
            projectSteps:
              circuit === "projet" && !r.projectSteps?.length ? emptyProjectSteps() : r.projectSteps,
            audit: appendAudit(r, {
              author,
              action: `Circuit confirmé : ${CIRCUITS[circuit].label}`,
            }),
          };
        });
        applyLocal(next);
        return { ok: true };
      } catch (e) {
        return { ok: false, error: errorMessage(e) };
      }
    },
    [activeRole, author, applyLocal, settings],
  );

  const setFinanceReview = useCallback<StoreValue["setFinanceReview"]>(
    async (id, review) => {
      if (!canReviewFinance(activeRole))
        return { ok: false, error: "Contrôles Finance réservés aux administrateurs et validateurs." };
      if (
        (review.avis === "defavorable" || review.avis === "favorable_conditions") &&
        !review.commentaire.trim()
      )
        return { ok: false, error: "Un commentaire est obligatoire pour cet avis financier." };
      const nowIso = new Date().toISOString();
      try {
        const next = await updateRequest(id, (r) => ({
          ...r,
          finance: { ...review, author, date: nowIso },
          audit: appendAudit(r, {
            author,
            action: `Avis Finance enregistré : ${review.avis.replace("_", " ")}`,
            ...(review.commentaire ? { motif: review.commentaire } : {}),
          }),
        }));
        applyLocal(next);
        return { ok: true };
      } catch (e) {
        return { ok: false, error: errorMessage(e) };
      }
    },
    [activeRole, author, applyLocal],
  );

  const updateProjectStep = useCallback<StoreValue["updateProjectStep"]>(
    async (id, stepKey, patch) => {
      if (activeRole === "demandeur")
        return { ok: false, error: "Suivi projet réservé aux administrateurs et validateurs." };
      const nowIso = new Date().toISOString();
      try {
        const next = await updateRequest(id, (r) => {
          const steps = (r.projectSteps?.length ? r.projectSteps : emptyProjectSteps()).map((s) =>
            s.key === stepKey
              ? {
                  ...s,
                  ...patch,
                  history: [
                    ...s.history,
                    {
                      date: nowIso,
                      author,
                      action: patch.status
                        ? `Étape ${stepKey} : ${patch.status}`
                        : `Étape ${stepKey} mise à jour`,
                      ...(patch.comment ? { comment: patch.comment } : {}),
                    },
                  ],
                }
              : s,
          );
          return {
            ...r,
            projectSteps: steps,
            audit: appendAudit(r, {
              author,
              action: `Étape projet ${stepKey} — ${PROJECT_STEP_LABEL[stepKey] ?? ""} mise à jour`,
            }),
          };
        });
        applyLocal(next);
        return { ok: true };
      } catch (e) {
        return { ok: false, error: errorMessage(e) };
      }
    },
    [activeRole, author, applyLocal],
  );

  const addDocument = useCallback<StoreValue["addDocument"]>(
    async (id, doc) => {
      if (!doc.name.trim()) return { ok: false, error: "Le nom du document est obligatoire." };
      const nowIso = new Date().toISOString();
      try {
        const next = await updateRequest(id, (r) => ({
          ...r,
          documents: [
            ...r.documents,
            {
              id: uid("doc"),
              name: doc.name,
              type: doc.category,
              category: doc.category,
              date: nowIso,
              author,
              ...(doc.version ? { version: doc.version } : {}),
              ...(doc.comment ? { comment: doc.comment } : {}),
            },
          ],
          audit: appendAudit(r, { author, action: `Ajout du document « ${doc.name} »` }),
        }));
        applyLocal(next);
        return { ok: true };
      } catch (e) {
        return { ok: false, error: errorMessage(e) };
      }
    },
    [author, applyLocal],
  );

  const removeDocument = useCallback<StoreValue["removeDocument"]>(
    async (id, documentId) => {
      if (activeRole === null) return { ok: false, error: "Action non autorisée." };
      try {
        const next = await updateRequest(id, (r) => {
          const doc = r.documents.find((d) => d.id === documentId);
          return {
            ...r,
            documents: r.documents.filter((d) => d.id !== documentId),
            audit: appendAudit(r, {
              author,
              action: `Suppression du document « ${doc?.name ?? documentId} »`,
            }),
          };
        });
        applyLocal(next);
        return { ok: true };
      } catch (e) {
        return { ok: false, error: errorMessage(e) };
      }
    },
    [activeRole, author, applyLocal],
  );

  const regulariseUrgency = useCallback<StoreValue["regulariseUrgency"]>(
    async (id, commentaire) => {
      if (!canReviewFinance(activeRole))
        return { ok: false, error: "Validation a posteriori réservée aux validateurs." };
      const nowIso = new Date().toISOString();
      try {
        const next = await updateRequest(id, (r) => {
          if (!r.urgence?.active) throw new Error("Cette requête n'est pas une urgence.");
          return {
            ...r,
            urgence: { ...r.urgence, regularisedAt: nowIso, regularisedBy: author },
            audit: appendAudit(r, {
              author,
              action: "Urgence régularisée (validation a posteriori)",
              ...(commentaire ? { motif: commentaire } : {}),
            }),
          };
        });
        applyLocal(next);
        return { ok: true };
      } catch (e) {
        return { ok: false, error: errorMessage(e) };
      }
    },
    [activeRole, author, applyLocal],
  );

  const markPaid = useCallback<StoreValue["markPaid"]>(
    async (id) => {
      if (activeRole === "demandeur")
        return { ok: false, error: "Le paiement est enregistré par l'Administration." };
      const target = requests.find((r) => r.id === id);
      if (target) {
        const check = canMarkPayment(target);
        if (!check.ok) return { ok: false, error: check.reason ?? "Paiement bloqué." };
      }
      const nowIso = new Date().toISOString();
      try {
        const next = await updateRequest(id, (r) => {
          const check = canMarkPayment(r);
          if (!check.ok) throw new Error(check.reason ?? "Paiement bloqué.");
          return {
            ...r,
            paidAt: nowIso,
            nextAction: "Réception / clôture",
            audit: appendAudit(r, { author, action: "Paiement marqué comme effectué" }),
          };
        });
        applyLocal(next);
        return { ok: true };
      } catch (e) {
        return { ok: false, error: errorMessage(e) };
      }
    },
    [activeRole, requests, author, applyLocal],
  );

  const closeRequest = useCallback<StoreValue["closeRequest"]>(
    async (id, justification) => {
      if (activeRole === "demandeur")
        return { ok: false, error: "La clôture est prononcée par l'Administration." };
      const nowIso = new Date().toISOString();
      try {
        const next = await updateRequest(id, (r) => {
          const candidate = justification?.trim()
            ? { ...r, closureJustification: justification.trim() }
            : r;
          const check = canClose(candidate);
          if (!check.ok) throw new Error(check.reason ?? "Clôture bloquée.");
          return {
            ...candidate,
            status: "cloturee" as StatusId,
            statusSince: nowIso,
            nextAction: "Dossier clôturé",
            audit: appendAudit(r, {
              author,
              action: "Clôture du dossier",
              fromStatus: r.status,
              toStatus: "cloturee",
              ...(justification ? { motif: justification } : {}),
            }),
          };
        });
        applyLocal(next);
        return { ok: true };
      } catch (e) {
        return { ok: false, error: errorMessage(e) };
      }
    },
    [activeRole, author, applyLocal],
  );



  const value = useMemo<StoreValue>(
    () => ({
      requests,
      loading,
      error,
      reload,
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
      createRequest,
      decideValidation,
      deleteRequest,
      restoreRequest,
      settings,
      updateSettings,
      cancelRequest,
      setCircuit,
      setFinanceReview,
      updateProjectStep,
      addDocument,
      removeDocument,
      regulariseUrgency,
      markPaid,
      closeRequest,

    }),
    [
      requests,
      loading,
      error,
      reload,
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
      createRequest,
      decideValidation,
      deleteRequest,
      restoreRequest,
      settings,
      updateSettings,
      cancelRequest,
      setCircuit,
      setFinanceReview,
      updateProjectStep,
      addDocument,
      removeDocument,
      regulariseUrgency,
      markPaid,
      closeRequest,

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
