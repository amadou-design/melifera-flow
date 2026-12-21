/**
 * Session du module Suivi Projets : vrai compte Supabase par personne.
 * Les rôles (cumulables) et les sites attribués viennent de la base ; le
 * « rôle actif » ne sert qu'à choisir l'écran, les droits restent appliqués
 * côté base quel que soit l'écran.
 */
import type { Session } from "@supabase/supabase-js";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { supabase } from "@/integrations/supabase/client";

import { leverAttenteRenouvellement, suiviApi } from "./api";
import type { Moi, SuiviRole } from "./types";

interface SuiviAuthValue {
  ready: boolean;
  session: Session | null;
  moi: Moi | null;
  moiError: string | null;
  role: SuiviRole | null;
  setRole: (r: SuiviRole) => void;
  signIn: (email: string, password: string) => Promise<string | null>;
  signOut: () => Promise<void>;
  reloadMoi: () => Promise<void>;
}

const Ctx = createContext<SuiviAuthValue | null>(null);

const moiKey = (uid: string) => `melifera.suivi.moi.${uid}`;
const roleKey = (uid: string) => `melifera.suivi.role.${uid}`;

function defaultRole(roles: SuiviRole[]): SuiviRole | null {
  if (roles.includes("dg")) return "dg";
  if (roles.includes("president")) return "president";
  if (roles.includes("chef_site")) return "chef_site";
  if (roles.includes("directeur")) return "directeur";
  if (roles.includes("ouvrier")) return "ouvrier";
  return null;
}

// Copie de la dernière session, pour ouvrir l'application sans réseau quand
// le jeton d'accès a expiré (le renouvellement attend le retour du réseau).
const SESSION_HORS_LIGNE = "melifera.suivi.session-hors-ligne";

function garderSession(s: Session | null) {
  try {
    if (s) localStorage.setItem(SESSION_HORS_LIGNE, JSON.stringify(s));
    else localStorage.removeItem(SESSION_HORS_LIGNE);
  } catch {
    /* ignore */
  }
}

/** Session gardée, seulement si l'échec vient du réseau (pas d'une déconnexion). */
function sessionHorsLigne(error: { name?: string } | null | undefined): Session | null {
  const reseau =
    (typeof navigator !== "undefined" && !navigator.onLine) ||
    error?.name === "AuthRetryableFetchError";
  if (!reseau) return null;
  return readJson<Session>(SESSION_HORS_LIGNE);
}

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function SuiviAuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [moi, setMoi] = useState<Moi | null>(null);
  const [moiError, setMoiError] = useState<string | null>(null);
  const [role, setRoleState] = useState<SuiviRole | null>(null);

  const applyMoi = useCallback((uid: string, m: Moi | null) => {
    setMoi(m);
    if (!m) return;
    try {
      localStorage.setItem(moiKey(uid), JSON.stringify(m));
    } catch {
      /* ignore */
    }
    let stored: SuiviRole | null = null;
    try {
      stored = localStorage.getItem(roleKey(uid)) as SuiviRole | null;
    } catch {
      /* ignore */
    }
    setRoleState(stored && m.roles.includes(stored) ? stored : defaultRole(m.roles));
  }, []);

  const loadMoi = useCallback(
    async (s: Session | null) => {
      if (!s) {
        setMoi(null);
        setRoleState(null);
        return;
      }
      const uid = s.user.id;
      // Démarrage hors connexion : on reprend le dernier profil connu de cet appareil.
      const cached = readJson<Moi>(moiKey(uid));
      if (cached) applyMoi(uid, cached);
      try {
        let m = await suiviApi.moi();
        // Personne enregistrée à l'avance : son profil est créé à la 1re connexion.
        if (!m) {
          await suiviApi.activerCompte().catch(() => false);
          // A concurrent session callback may have activated the profile.
          // Always read it back, even when this activation returns false.
          m = await suiviApi.moi();
        }
        if (!m) {
          // Compte supprimé (ex. ancien compte de démonstration) : la session gardée par
          // le navigateur n'est plus valable. On la ferme pour revenir à la connexion.
          const { error } = await supabase.auth.getUser();
          if (error) {
            await supabase.auth.signOut({ scope: "local" });
            return;
          }
        }
        setMoiError(
          m
            ? null
            : "Ce compte n'a pas encore de profil Suivi Projets. Demandez à l'administrateur de vous attribuer un rôle.",
        );
        applyMoi(uid, m);
      } catch (e) {
        if (!cached) setMoiError(e instanceof Error ? e.message : "Profil indisponible.");
      }
    },
    [applyMoi],
  );

  useEffect(() => {
    let alive = true;
    let horsLigne = false;
    // Démarrage sans réseau : la session de l'appareil tout de suite (le
    // renouvellement du jeton, lui, attendrait le réseau de longues secondes).
    const locale =
      typeof navigator !== "undefined" && !navigator.onLine ? sessionHorsLigne(null) : null;
    if (locale) {
      horsLigne = true;
      setSession(locale);
      void loadMoi(locale);
      setReady(true);
    }
    void supabase.auth.getSession().then(async ({ data, error }) => {
      if (!alive) return;
      let s = data.session;
      if (s) {
        garderSession(s);
        horsLigne = false;
      } else {
        s = sessionHorsLigne(error);
        if (s === null && locale && !navigator.onLine) return;
        horsLigne = s !== null;
      }
      setSession(s);
      await loadMoi(s);
      if (alive) setReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      // Sans réseau, l'absence de session vient du renouvellement impossible :
      // on garde la session de l'appareil jusqu'au retour du réseau.
      if (!s && event !== "SIGNED_OUT" && (horsLigne || sessionHorsLigne(null))) return;
      if (s) {
        horsLigne = false;
        garderSession(s);
      } else if (event === "SIGNED_OUT") garderSession(null);
      setSession(s);
      if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED")
        void loadMoi(s);
    });
    // Retour du réseau : la session est renouvelée (jeton frais pour la file d'envoi).
    const onOnline = () => {
      leverAttenteRenouvellement();
      if (!horsLigne) return;
      void supabase.auth.getSession().then(({ data }) => {
        if (!alive || !data.session) return;
        horsLigne = false;
        garderSession(data.session);
        setSession(data.session);
      });
    };
    window.addEventListener("online", onOnline);
    return () => {
      alive = false;
      sub.subscription.unsubscribe();
      window.removeEventListener("online", onOnline);
    };
  }, [loadMoi]);

  const setRole = useCallback(
    (r: SuiviRole) => {
      setRoleState(r);
      if (session)
        try {
          localStorage.setItem(roleKey(session.user.id), r);
        } catch {
          /* ignore */
        }
    },
    [session],
  );

  const signIn = useCallback(
    async (email: string, password: string) => {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error)
        return error.message === "Invalid login credentials"
          ? "Adresse ou mot de passe incorrect."
          : error.message;
      garderSession(data.session);
      setSession(data.session);
      await loadMoi(data.session);
      return null;
    },
    [loadMoi],
  );

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    garderSession(null);
    setSession(null);
    setMoi(null);
    setRoleState(null);
  }, []);

  const reloadMoi = useCallback(() => loadMoi(session), [loadMoi, session]);

  const value = useMemo(
    () => ({ ready, session, moi, moiError, role, setRole, signIn, signOut, reloadMoi }),
    [ready, session, moi, moiError, role, setRole, signIn, signOut, reloadMoi],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSuiviAuth(): SuiviAuthValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useSuiviAuth doit être utilisé dans SuiviAuthProvider.");
  return v;
}

export function homeForRole(
  role: SuiviRole | null,
): "/suivi/site" | "/suivi/chantiers" | "/suivi/bu" | "/suivi/elevage" | "/suivi/connexion" {
  if (role === "chef_site") return "/suivi/site";
  if (role === "directeur") return "/suivi/chantiers";
  if (role === "dg" || role === "president") return "/suivi/bu";
  if (role === "ouvrier") return "/suivi/elevage";
  return "/suivi/connexion";
}
