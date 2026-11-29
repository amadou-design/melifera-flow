/**
 * Réglages partagés (matrice de validation, délais, catégories OPEX).
 * Stockés dans la table `app_settings` afin d'être identiques pour tous.
 */
import { supabase } from "@/integrations/supabase/client";

import { mergeSettings } from "./procurement";
import type { AppSettings } from "./types";

/** Clé de la Politique d'achat : « melifera » (réelle) ou « melifera-demo ». */
export const settingsKey = (demo: boolean) => (demo ? "melifera-demo" : "melifera");

export async function fetchSettings(key: string): Promise<AppSettings> {
  const { data, error } = await supabase
    .from("app_settings")
    .select("value")
    .eq("key", key)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return mergeSettings((data?.value ?? null) as Partial<AppSettings> | null);
}

export async function saveSettings(key: string, settings: AppSettings): Promise<AppSettings> {
  const { error } = await supabase
    .from("app_settings")
    .upsert({ key, value: settings as never } as never, { onConflict: "key" });
  if (error) throw new Error(error.message);
  return settings;
}
