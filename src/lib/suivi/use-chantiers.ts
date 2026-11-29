import { useCallback, useEffect, useRef, useState } from "react";

import { supabase } from "@/integrations/supabase/client";

import { suiviApi } from "./api";
import type { Chantier } from "./types";

/** Tables dont un changement modifie une fiche, une barre de chef ou la météo. */
const TABLES_SUIVIES = ["suivi_points", "suivi_blocages", "suivi_taches", "suivi_chantiers"];
const POLL_MS = 20_000;

/**
 * Chantiers visibles par la personne connectée, tenus à jour sans rechargement :
 *  - en temps réel quand la base publie les changements (Supabase Realtime) ;
 *  - par relecture toutes les 20 s en filet de sécurité, et au retour sur l'écran ;
 *  - `now` avance chaque minute pour qu'une échéance critique dépassée fasse
 *    passer la météo au rouge même si personne n'a rien saisi.
 */
export function useChantiers() {
  const [chantiers, setChantiers] = useState<Chantier[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [now, setNow] = useState(() => new Date());
  const inflight = useRef<Promise<void> | null>(null);
  const again = useRef(false);

  const reload = useCallback(async (): Promise<void> => {
    // Une seule lecture à la fois ; un changement reçu pendant la lecture en relance une.
    if (inflight.current) {
      again.current = true;
      return inflight.current;
    }
    const run = (async () => {
      do {
        again.current = false;
        try {
          setChantiers(await suiviApi.chantiers());
          setError(null);
          const d = new Date();
          setUpdatedAt(d);
          setNow(d);
        } catch (e) {
          setError(e instanceof Error ? e.message : "Chantiers indisponibles.");
        }
      } while (again.current);
    })();
    inflight.current = run;
    try {
      await run;
    } finally {
      inflight.current = null;
    }
  }, []);

  useEffect(() => {
    void reload();
    const onVisible = () => {
      if (document.visibilityState === "visible") void reload();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    const poll = window.setInterval(() => {
      if (document.visibilityState === "visible") void reload();
    }, POLL_MS);
    const tick = window.setInterval(() => setNow(new Date()), 60_000);

    // Temps réel : regroupe les rafales (un point écrit aussi le journal, etc.).
    let debounce: number | undefined;
    const onChange = () => {
      window.clearTimeout(debounce);
      debounce = window.setTimeout(() => void reload(), 250);
    };
    let channel: ReturnType<typeof supabase.channel> | null = null;
    try {
      channel = supabase.channel(`suivi-chantiers-${crypto.randomUUID()}`);
      for (const table of TABLES_SUIVIES) {
        channel.on("postgres_changes", { event: "*", schema: "public", table }, onChange);
      }
      channel.subscribe();
    } catch {
      channel = null;
    }

    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      window.clearInterval(poll);
      window.clearInterval(tick);
      window.clearTimeout(debounce);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [reload]);

  return { chantiers, error, reload, updatedAt, now };
}
