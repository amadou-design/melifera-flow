/**
 * Réglages partagés (matrice de validation, délais, catégories OPEX).
 * Stockés dans la table `app_settings` afin d'être identiques pour tous.
 */
import { supabase } from "@/integrations/supabase/client";

import { mergeSettings } from "./procurement";
import type { AppSettings } from "./types";

const KEY = "melifera";

export async function fetchSettings(): Promise<AppSettings> {
  const { data, error } = await supabase
    .from("app_settings")
    .select("value")
    .eq("key", KEY)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return mergeSettings((data?.value ?? null) as Partial<AppSettings> | null);
}

export async function saveSettings(settings: AppSettings): Promise<AppSettings> {
  const { error } = await supabase
    .from("app_settings")
    .upsert({ key: KEY, value: settings as never } as never, { onConflict: "key" });
  if (error) throw new Error(error.message);
  return settings;
}
