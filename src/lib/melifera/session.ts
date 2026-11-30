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
