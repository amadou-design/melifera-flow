// Données d'un site, gardées sur l'appareil pour fonctionner hors connexion
// (liste des boucles, derniers poids connus).
import { useCallback, useEffect, useState } from "react";

import { suiviApi } from "./api";
import { useSuiviAuth } from "./auth";
import type { SiteDetail } from "./types";

const key = (uid: string, site: string) => `melifera.suivi.site.${uid}.${site}`;

export function useSite(siteId: string | null) {
  const { session } = useSuiviAuth();
  const uid = session?.user.id ?? null;
  const [data, setData] = useState<SiteDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!uid || !siteId) return;
    setLoading(true);
    try {
      const d = await suiviApi.site(siteId);
      setData(d);
      setFromCache(false);
      setError(null);
      try {
        localStorage.setItem(key(uid, siteId), JSON.stringify(d));
      } catch {
        /* ignore */
      }
    } catch (e) {
      let cached: SiteDetail | null = null;
      try {
        cached = JSON.parse(localStorage.getItem(key(uid, siteId)) ?? "null") as SiteDetail | null;
      } catch {
        /* ignore */
      }
      if (cached) {
        setData(cached);
        setFromCache(true);
        setError(null);
      } else {
        setError(e instanceof Error ? e.message : "Site indisponible.");
      }
    } finally {
      setLoading(false);
    }
  }, [uid, siteId]);

  useEffect(() => {
    void load();
  }, [load]);

  return { data, error, fromCache, loading, reload: load };
}
