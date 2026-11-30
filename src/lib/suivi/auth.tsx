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

import { suiviApi } from "./api";
import type { Moi, SuiviRole } from "./types";

/** Le sélecteur « Tester un profil » n'existe que dans la version de démonstration. */
export const SUIVI_DEMO = import.meta.env["VITE_SUIVI_DEMO"] === "true";
export const DEMO_PASSWORD = SUIVI_DEMO
  ? ((import.meta.env["VITE_SUIVI_DEMO_PASSWORD"] as string | undefined) ?? "Pilote-2026!")
  : "";

export const DEMO_ACCOUNTS = [
  {
    email: "ousmane.ba@demo.melifera.test",
    nom: "Ousmane Ba",
    role: "Chef de site Jolofira et directeur du lot B2",
  },
  {
    email: "fatou.diallo@demo.melifera.test",
    nom: "Fatou Diallo",
    role: "Cheffe de site Ngazobil",
  },
  {
    email: "ibrahima.faye@demo.melifera.test",
    nom: "Ibrahima Faye",
    role: "Directeur, engraissement des veaux V1",
  },
  {
    email: "moussa.sarr@demo.melifera.test",
    nom: "Moussa Sarr",
    role: "Directeur, chambres froides et boucherie",
  },
  {
    email: "dg@demo.melifera.test",
    nom: "Direction générale",
    role: "Vue d'ensemble et décisions",
  },
  {
    email: "president@demo.melifera.test",
    nom: "Présidence",
    role: "Vue Président, en lecture seule",
  },
];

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
  return null;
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
    void supabase.auth.getSession().then(async ({ data }) => {
      if (!alive) return;
      setSession(data.session);
      await loadMoi(data.session);
      if (alive) setReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED")
        void loadMoi(s);
    });
    return () => {
      alive = false;
      sub.subscription.unsubscribe();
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
      setSession(data.session);
      await loadMoi(data.session);
      return null;
    },
    [loadMoi],
  );

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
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
):
  | "/suivi/site"
  | "/suivi/chantiers"
  | "/suivi/direction"
  | "/suivi/president"
  | "/suivi/connexion" {
  if (role === "chef_site") return "/suivi/site";
  if (role === "directeur") return "/suivi/chantiers";
  if (role === "dg") return "/suivi/direction";
  if (role === "president") return "/suivi/president";
  return "/suivi/connexion";
}
