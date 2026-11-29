import { useCallback, useEffect, useState } from "react";

import { suiviApi } from "./api";
import type { Chantier } from "./types";

/** Chantiers visibles par la personne connectée, rafraîchis au retour sur l'écran et chaque minute. */
export function useChantiers() {
  const [chantiers, setChantiers] = useState<Chantier[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setChantiers(await suiviApi.chantiers());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Chantiers indisponibles.");
    }
  }, []);

  useEffect(() => {
    void reload();
    const onVisible = () => {
      if (document.visibilityState === "visible") void reload();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    const t = window.setInterval(() => void reload(), 60_000);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      window.clearInterval(t);
    };
  }, [reload]);

  return { chantiers, error, reload };
}
