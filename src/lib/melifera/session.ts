/**
 * Connexion aux requêtes d'achat : un vrai compte par personne (les mêmes
 * comptes que le Suivi Projets). Le profil Achats (identifiant « u-… », rôles
 * cumulables) et l'annuaire viennent de la base, qui applique les droits.
 */
import { supabase } from "@/integrations/supabase/client";

import type { AppUser, RoleId } from "./types";

export interface AchatsMoi {
  id: string;
  nom: string;
  roles: RoleId[];
  fonction: string;
  demo: boolean;
}

/** Les comptes de démonstration ne sont proposés que dans la version de démonstration. */
export const ACHATS_DEMO = import.meta.env["VITE_SUIVI_DEMO"] === "true";
export const ACHATS_DEMO_PASSWORD = ACHATS_DEMO
  ? ((import.meta.env["VITE_SUIVI_DEMO_PASSWORD"] as string | undefined) ?? "Pilote-2026!")
  : "";
export const ACHATS_DEMO_ACCOUNTS = [
  {
    email: "dg@demo.melifera.test",
    nom: "Direction générale",
    role: "Administrateur et validateur",
  },
  { email: "moussa.sarr@demo.melifera.test", nom: "Moussa Sarr", role: "Second administrateur" },
  { email: "ibrahima.faye@demo.melifera.test", nom: "Ibrahima Faye", role: "Validateur (RAF)" },
  { email: "ousmane.ba@demo.melifera.test", nom: "Ousmane Ba", role: "Responsable de BU" },
  { email: "fatou.diallo@demo.melifera.test", nom: "Fatou Diallo", role: "Responsable de BU" },
];

export async function fetchMoi(): Promise<AchatsMoi | null> {
  const { data, error } = await supabase.rpc("achats_moi" as never);
  if (error) throw new Error(error.message);
  return (data ?? null) as AchatsMoi | null;
}

export async function fetchDirectory(): Promise<AppUser[]> {
  const { data, error } = await supabase
    .from("achats_utilisateurs" as never)
    .select("id, nom, roles, fonction")
    .order("ordre");
  if (error) throw new Error(error.message);
  return (
    (data ?? []) as unknown as { id: string; nom: string; roles: RoleId[]; fonction: string }[]
  ).map((u) => ({ id: u.id, name: u.nom, roles: u.roles, jobTitle: u.fonction }));
}

export async function signInAchats(email: string, password: string): Promise<string | null> {
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  if (!error) return null;
  if (/invalid login credentials/i.test(error.message)) return "Adresse ou mot de passe incorrect.";
  if (/email not confirmed/i.test(error.message)) return "Adresse pas encore confirmée.";
  return error.message;
}
