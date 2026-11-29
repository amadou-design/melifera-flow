/**
 * Magasin d'état applicatif.
 *
 * La source de vérité des requêtes est la base partagée Lovable Cloud
 * (`requests`). Ce module ne conserve en mémoire qu'un reflet de la base,
 * rafraîchi en temps réel. Chaque personne se connecte avec son compte ; la
 * base n'envoie que les requêtes qu'elle a le droit de voir. Le stockage local
 * ne sert qu'à retenir le rôle actif.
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

import type { Session } from "@supabase/supabase-js";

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
  canViewRequest,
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
  updateRequest as persistRequest,
} from "./requests-repo";
import { fetchDirectory, fetchMoi, signInAchats, type AchatsMoi } from "./session";
import { fetchSettings, saveSettings as persistSettings, settingsKey } from "./settings-repo";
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
import { canApproveAuthority, pendingAuthorities, validateFinance, validateProjectStep, validateSettings, validateSubmission, validateTransition } from "./procedure-rules";
import type { ValidatorRole } from "./types";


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
  /** Session vérifiée (false tant que la session n'est pas relue). */
  authReady: boolean;
  /** Compte connecté mais rattaché à aucun profil Achats. */
  accountWithoutProfile: boolean;
  /** Compte de démonstration : monde séparé des vraies requêtes. */
  isDemo: boolean;
  currentUser: AppUser | null;
  signIn: (email: string, password: string) => Promise<string | null>;
  signOut: () => Promise<void>;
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
  approveAuthority: (id: string, authority: ValidatorRole, decision: "approuvee" | "rejetee", comment?: string) => Promise<MutationResult>;
  amendRequest: (id: string, patch: Pick<Request, "context" | "amountHT" | "amountTTC" | "vatRate">) => Promise<MutationResult>;
  /** Suppression logique réservée aux brouillons (Administrateur). */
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
    doc: { name: string; category: DocumentCategory; version?: string; comment?: string; dataUrl?: string; projectStepKey?: number },
  ) => Promise<MutationResult>;
  removeDocument: (id: string, documentId: string) => Promise<MutationResult>;
  /** Validation a posteriori d'une urgence (régularisation documentaire). */
  regulariseUrgency: (id: string, commentaire?: string) => Promise<MutationResult>;
  /** Marque le paiement comme effectué si les validations sont terminées. */
  markPaid: (id: string) => Promise<MutationResult>;
  /** Clôture du dossier : exige une preuve de réception ou une justification. */
  closeRequest: (id: string, justification?: string) => Promise<MutationResult>;
}


const roleKey = (userId: string) => `melifera.achats.role.${userId}`;

const StoreContext = createContext<StoreValue | null>(null);

let idSeq = 1000;
const uid = (prefix: string) => `${prefix}-${++idSeq}-${Math.random().toString(36).slice(2, 7)}`;

const errorMessage = (e: unknown) =>
  e instanceof Error ? e.message : "Erreur inattendue côté base partagée.";

export function MeliferaProvider({ children }: { children: ReactNode }) {
  const [requests, setRequests] = useState<Request[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [moi, setMoi] = useState<AchatsMoi | null>(null);
  const [moiChecked, setMoiChecked] = useState(false);
  const [directory, setDirectory] = useState<AppUser[]>([]);
  const [activeRole, setActiveRoleState] = useState<RoleId | null>(null);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const mounted = useRef(true);
  const usersRef = useRef<AppUser[]>([]);
  const userId = session?.user.id ?? null;
  const key = settingsKey(Boolean(moi?.demo));

  const currentUser = useMemo<AppUser | null>(() => {
    if (!moi) return null;
    const entry = directory.find((u) => u.id === moi.id);
    return entry ?? { id: moi.id, name: moi.nom, roles: moi.roles, jobTitle: moi.fonction };
  }, [moi, directory]);

  // Session Supabase partagée avec le Suivi Projets.
  useEffect(() => {
    let alive = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (!alive) return;
      setSession(data.session);
      setAuthReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      setAuthReady(true);
    });
    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  // Profil Achats de la personne connectée (rattaché à la 1re connexion).
  useEffect(() => {
    let alive = true;
    setMoiChecked(false);
    if (!userId) {
      setMoi(null);
      setActiveRoleState(null);
      setRequests([]);
      setDirectory([]);
      setMoiChecked(true);
      return;
    }
    fetchMoi()
      .then((m) => {
        if (!alive) return;
        setMoi(m);
        let stored: RoleId | null = null;
        try {
          stored = m ? (window.localStorage.getItem(roleKey(m.id)) as RoleId | null) : null;
        } catch {
          /* stockage indisponible */
        }
        setActiveRoleState(m ? (stored && m.roles.includes(stored) ? stored : (m.roles[0] ?? null)) : null);
      })
      .catch((e: unknown) => {
        if (alive) setError(errorMessage(e));
      })
      .finally(() => {
        if (alive) setMoiChecked(true);
      });
    return () => {
      alive = false;
    };
  }, [userId]);

  const reload = useCallback(async () => {
    if (!moi) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [rows, loadedSettings, users] = await Promise.all([
        fetchRequests(),
        fetchSettings(key),
        fetchDirectory(),
      ]);
      if (!mounted.current) return;
      setRequests(rows);
      setSettings(loadedSettings);
      setDirectory(users);
      setError(null);
    } catch (e) {
      if (!mounted.current) return;
      setError(errorMessage(e));
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, [moi, key]);


  // Chargement initial + abonnement temps réel : toute soumission ou décision
  // apparaît chez les autres utilisateurs sans rechargement manuel.
  useEffect(() => {
    mounted.current = true;
    void reload();
    if (!moi) return;
    const channel = supabase
      .channel(`melifera-requests-${crypto.randomUUID()}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "requests" }, () => {
        void reload();
      })
      .subscribe();
    const settingsChannel = supabase.channel(`melifera-settings-${crypto.randomUUID()}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "app_settings", filter: `key=eq.${key}` }, () => { void reload(); })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "app_settings", filter: `key=eq.${key}` }, () => { void reload(); })
      .subscribe();
    return () => {
      mounted.current = false;
      void supabase.removeChannel(channel);
      void supabase.removeChannel(settingsChannel);
    };
  }, [reload, moi, key]);

  const signIn = useCallback((email: string, password: string) => signInAchats(email, password), []);
  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
  }, []);

  const setActiveRole = useCallback((role: RoleId) => {
    setActiveRoleState(role);
    try {
      if (moi) window.localStorage.setItem(roleKey(moi.id), role);
    } catch {
      /* stockage indisponible */
    }
  }, [moi]);

  const users = useMemo(
    () =>
      directory.map((u) => ({
        ...u,
        // Secteur : réglage de la Politique d'achat, sinon rattachement par défaut de la personne.
        businessUnitId:
          settings.userBusinessUnits?.[u.id] ||
          u.businessUnitId ||
          USERS.find((x) => x.id === u.id)?.businessUnitId,
      })),
    [directory, settings],
  );
  usersRef.current = users;

  const getRequest = useCallback((id: string) => requests.find((r) => r.id === id), [requests]);
  const getUser = useCallback(
    (id: string | null) => (id ? usersRef.current.find((u) => u.id === id) : undefined),
    [users],
  );
  const getBusinessUnit = useCallback((id: string) => (settings.businessUnits ?? BUSINESS_UNITS).find((b) => b.id === id), [settings]);

  const applyLocal = useCallback((next: Request) => {
    setRequests((prev) => {
      const exists = prev.some((r) => r.id === next.id);
      return exists ? prev.map((r) => (r.id === next.id ? next : r)) : [next, ...prev];
    });
  }, []);

  const author = currentUser?.name ?? "Utilisateur de test";

  const updateRequest: typeof persistRequest = (id, transform, guard) => persistRequest(id, (r) => {
    if (!currentUser || !activeRole || (!canViewRequest(r, currentUser, activeRole) && !(r.deletedAt && activeRole === "admin"))) throw new Error("Action refusée pour ce dossier.");
    if (r.cancelledAt) throw new Error("Ce dossier est annulé et reste en lecture seule.");
    return transform(r);
  }, guard);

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
          target?.requesterId === currentUser?.id &&
          ((target?.status === "complements_demandes" && toStatus === "a_verifier") || (target?.status === "brouillon" && toStatus === "soumise")));
      if (!allowed) return { ok: false, error: "Action refusée pour votre rôle." };
      try {
        const next = await updateRequest(id, (r) => {
          const refusal = validateTransition(r, toStatus, options.motif);
          if (refusal) throw new Error(refusal);
          if (toStatus === "soumise") { const invalid = validateSubmission(r); if (invalid) throw new Error(invalid); }
          const def = STATUS_MAP[toStatus];
          const targetDays = settings.statusTargetDays?.[toStatus] ?? validationRule(r.policySnapshot ?? settings, r).targetDays;
          const due = settings.statusTargetDays?.[toStatus] !== undefined
            ? new Date(Date.now() + targetDays * 86_400_000).toISOString()
            : r.dueDate ?? new Date(new Date(r.createdAt).getTime() + targetDays * 86_400_000).toISOString();
          const nextOwner =
            options.ownerId !== undefined ? options.ownerId : resolveOwner(toStatus, r, usersRef.current);
          return {
            ...r,
            status: toStatus,
            statusSince: new Date().toISOString(),
            ownerId: nextOwner,
            nextAction: options.nextAction || (r.circuit !== "projet" && toStatus === "autorisee" ? "Préparer le paiement" : def.defaultNextAction),
            dueDate: due,
            blocked: false,
            ...((r.status === "complements_demandes" && toStatus === "a_verifier") || toStatus === "soumise" ? { validationAdministrative: "en_attente" as const, validatedBy: null, validatedAt: null } : {}),
            ...(toStatus === "soumise" && r.requiredValidators?.includes("BU") && currentUser ? { approvals: [...(r.approvals ?? []).filter((a) => a.authority !== "BU"), { authority: "BU" as const, userId: currentUser.id, author, date: new Date().toISOString(), decision: "approuvee" as const, comment: "Visa BU à la soumission" }] } : {}),
            ...(toStatus === "autorisee" ? { authorisedAt: new Date().toISOString() } : {}),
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
    [currentUser, activeRole, requests, author, applyLocal, settings],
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
              ownerId: decision === "valider" ? resolveOwner(toStatus, r, usersRef.current) : r.ownerId,
              nextAction: def.defaultNextAction,
              dueDate: r.dueDate,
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
      const owner = usersRef.current.find((u) => u.id === ownerId);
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
      if (!draft.businessUnitId || validateSubmission(draft)) return null;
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
        request.policySnapshot = structuredClone(settings);
        request.procedureVersion = 2;
        if (request.status === "brouillon") {
          request.audit = request.audit.filter((a) => a.action === "Création de la requête");
          request.nextAction = "Compléter et soumettre la requête";
        }
        request.approvals = request.status !== "brouillon" && rule.validators.includes("BU") && currentUser ? [{ authority: "BU", userId: currentUser.id, author, date: nowIso, decision: "approuvee", comment: "Visa BU : soumission de la demande par son responsable." }] : [];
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
          if (r.status !== "brouillon") throw new Error("Suppression réservée aux brouillons.");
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
      const invalid = validateSettings(next);
      if (invalid) return { ok: false, error: invalid };
      try {
        await persistSettings(key, next);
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
          if (r.paidAt || r.status === "cloturee") throw new Error("Le circuit ne peut plus être modifié après paiement ou clôture.");
          if (circuit === "urgence" && !r.urgence?.active) throw new Error("L'urgence doit être déclarée avec les quatre informations obligatoires.");
          const rule = validationRule(settings, { ...r, circuit });
          return {
            ...r,
            circuit,
            circuitConfirmedBy: author,
            requiredValidators: rule.validators,
            policySnapshot: structuredClone(settings),
            approvals: r.approvals?.filter((a) => a.authority === "BU"),
            authorisedAt: null,
            dueDate: new Date(new Date(r.createdAt).getTime() + rule.targetDays * 86_400_000).toISOString(),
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
      const invalid = validateFinance(review);
      if (invalid) return { ok: false, error: invalid };
      const nowIso = new Date().toISOString();
      try {
        const next = await updateRequest(id, (r) => ({
          ...r,
          approvals: r.approvals?.filter((a) => a.authority === "BU"),
          authorisedAt: null,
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
      if (activeRole !== "admin" && activeRole !== "validateur")
        return { ok: false, error: "Suivi projet réservé aux administrateurs et validateurs." };
      const nowIso = new Date().toISOString();
      try {
        const next = await updateRequest(id, (r) => {
          if (r.circuit !== "projet") throw new Error("Ce dossier ne suit pas le circuit Projet.");
          const source = r.projectSteps?.length ? r.projectSteps : emptyProjectSteps();
          const invalid = validateProjectStep(source, stepKey, patch);
          if (invalid) throw new Error(invalid);
          if (stepKey === 3 && patch.status === "termine" && !canMarkPayment(r).ok) throw new Error("Finalisez les autorisations budgétaires avant de terminer cette étape.");
          const steps = source.map((s) =>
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
            projectSteps: steps.map((s) => s.key === stepKey + 1 && patch.status === "termine" && s.status === "a_venir" ? { ...s, status: "en_cours" as const, startDate: nowIso.slice(0, 10) } : s),
            nextAction: r.validationAdministrative !== "validee" ? r.nextAction : patch.status === "termine" ? (PROJECT_STEP_LABEL[stepKey + 1] ?? "Clôturer le dossier") : patch.status === "en_cours" ? (PROJECT_STEP_LABEL[stepKey] ?? r.nextAction) : r.nextAction,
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
              ...(doc.dataUrl ? { dataUrl: doc.dataUrl } : {}),
              ...(doc.projectStepKey ? { projectStepKey: doc.projectStepKey } : {}),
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
          if (activeRole !== "admin" && doc?.author !== author) throw new Error("Seul l'Administrateur ou l'auteur peut retirer ce document.");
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
          if (!r.documents.some((d) => d.category === "urgence" && d.dataUrl) || pendingAuthorities(r).length) throw new Error("Ajoutez la pièce urgence et terminez les autorisations requises.");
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
      if (activeRole !== "admin" && activeRole !== "validateur")
        return { ok: false, error: "Le paiement est enregistré par l'Administration." };
      const target = requests.find((r) => r.id === id);
      if (target) {
        const check = canMarkPayment(target);
        if (!check.ok) return { ok: false, error: check.reason ?? "Paiement bloqué." };
      }
      const nowIso = new Date().toISOString();
      try {
        const next = await updateRequest(id, (r) => {
          if (r.paidAt) throw new Error("Le paiement est déjà enregistré.");
          const check = canMarkPayment(r);
          if (!check.ok) throw new Error(check.reason ?? "Paiement bloqué.");
          return {
            ...r,
            paidAt: nowIso,
            authorisedAt: r.authorisedAt ?? nowIso,
            status: "paiement_traitement" as StatusId,
            statusSince: nowIso,
            nextAction: "Réception / clôture",
            audit: appendAudit(r, { author, action: "Paiement marqué comme effectué", fromStatus: r.status, toStatus: "paiement_traitement" }),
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
      if (activeRole !== "admin" && activeRole !== "validateur")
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



  const approveAuthority = useCallback<StoreValue["approveAuthority"]>(async (id, authority, decision, comment = "") => {
    if (decision === "rejetee" && !comment.trim()) return { ok: false, error: "Un motif est obligatoire pour refuser une autorisation." };
    try {
      const next = await updateRequest(id, (r) => {
        if (!canApproveAuthority(r, authority, currentUser, activeRole, settings)) throw new Error("Cette autorisation n'attend pas votre action ou votre autorité n'est pas configurée.");
        if (decision === "approuvee" && authority !== "BU" && (!r.finance || !["favorable", "favorable_conditions"].includes(r.finance.avis))) throw new Error("Enregistrez d'abord l'avis Finance favorable.");
        if (!currentUser) throw new Error("Profil absent.");
        const date = new Date().toISOString();
        return { ...r, approvals: [...(r.approvals ?? []).filter((a) => a.authority !== authority), { authority, userId: currentUser.id, author, date, decision, comment }], audit: appendAudit(r, { author, action: `Autorisation ${authority} : ${decision}`, ...(comment ? { motif: comment } : {}) }) };
      });
      applyLocal(next); return { ok: true };
    } catch (e) { return { ok: false, error: errorMessage(e) }; }
  }, [currentUser, activeRole, settings, author, applyLocal]);

  const amendRequest = useCallback<StoreValue["amendRequest"]>(async (id, patch) => {
    try {
      const next = await updateRequest(id, (r) => {
        if (activeRole !== "admin" && !(activeRole === "demandeur" && r.requesterId === currentUser?.id && ["brouillon", "complements_demandes"].includes(r.status))) throw new Error("Modification réservée au demandeur en brouillon ou complément et à l'Administrateur.");
        const amountChanged = patch.amountTTC !== r.amountTTC || patch.amountHT !== r.amountHT;
        if (patch.amountTTC === null || patch.amountTTC < 0) throw new Error("Montant valide obligatoire.");
        const rule = validationRule(settings, { ...r, ...patch });
        return { ...r, ...patch, ...(amountChanged ? { requiredValidators: rule.validators, policySnapshot: structuredClone(settings), approvals: [], authorisedAt: null, finance: undefined, paidAt: null, dueDate: new Date(new Date(r.createdAt).getTime() + rule.targetDays * 86_400_000).toISOString() } : {}), audit: appendAudit(r, { author, action: amountChanged ? `Montant modifié : ${r.amountTTC} → ${patch.amountTTC} FCFA ; autorisations à renouveler` : "Compléments du demandeur enregistrés" }) };
      });
      applyLocal(next); return { ok: true };
    } catch (e) { return { ok: false, error: errorMessage(e) }; }
  }, [currentUser, activeRole, settings, author, applyLocal]);

  const value = useMemo<StoreValue>(
    () => ({
      requests,
      loading,
      error,
      reload,
      users,
      businessUnits: settings.businessUnits ?? BUSINESS_UNITS,
      authReady: authReady && moiChecked,
      accountWithoutProfile: Boolean(session) && moiChecked && !moi,
      isDemo: Boolean(moi?.demo),
      currentUser,
      signIn,
      signOut,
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
      approveAuthority,
      amendRequest,

    }),
    [
      requests,
      loading,
      error,
      reload,
      users,
      authReady,
      moiChecked,
      session,
      moi,
      currentUser,
      activeRole,
      setActiveRole,
      signIn,
      signOut,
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
      approveAuthority,
      amendRequest,

    ],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

// L'annuaire ne contient que les personnes du même monde (réel ou démo).
function resolveOwner(status: StatusId, request: Request, users: AppUser[]): string | null {
  const service = STATUS_MAP[status].defaultOwnerService;
  if (service === "demandeur") {
    return (
      users.find((u) => u.id === request.requesterId)?.id ??
      users.find((u) => u.name === request.requester)?.id ??
      null
    );
  }
  if (service === "administration") {
    return users.find((u) => u.roles.includes("admin"))?.id ?? null;
  }
  // Les avis de service sont instruits par les validateurs confirmés.
  return users.find((u) => u.roles.includes("validateur"))?.id ?? null;
}

export function useMelifera(): StoreValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useMelifera doit être utilisé dans <MeliferaProvider>");
  return ctx;
}
