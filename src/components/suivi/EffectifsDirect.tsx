// Bovins présents en ce moment, relus toutes les 30 secondes et au retour
// sur l'onglet : veaux, bœufs d'engraissement et vaches laitières.
import { useCallback, useEffect, useState } from "react";

import { suiviApi } from "@/lib/suivi/api";
import { fmtDateTime } from "@/lib/suivi/dates";
import {
  CATEGORIE_COULEUR,
  CATEGORIE_PLURIEL,
  type Categorie,
  type EffectifsElevage,
} from "@/lib/suivi/elevage";

const ORDRE: Categorie[] = ["veau", "boeuf", "vache_laitiere"];
const RAFRAICHIR_MS = 30_000;

export function EffectifsDirect() {
  const [data, setData] = useState<EffectifsElevage | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const charger = useCallback(() => {
    suiviApi
      .elevageEffectifs()
      .then((d) => {
        setData(d);
        setErr(null);
      })
      .catch((e: unknown) => setErr(e instanceof Error ? e.message : String(e)));
  }, []);

  useEffect(() => {
    charger();
    const t = window.setInterval(() => {
      if (document.visibilityState === "visible") charger();
    }, RAFRAICHIR_MS);
    const retour = () => document.visibilityState === "visible" && charger();
    document.addEventListener("visibilitychange", retour);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", retour);
    };
  }, [charger]);

  const n = (c: Categorie) => data?.categories[c] ?? 0;
  const total = ORDRE.reduce((s, c) => s + n(c), 0);

  return (
    <section
      className="mt-5 rounded-2xl border border-border bg-card p-4"
      aria-label="Bovins disponibles en direct"
      data-testid="effectifs-direct"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="relative flex size-2.5" aria-hidden>
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-wx-ok opacity-60" />
          <span className="relative inline-flex size-2.5 rounded-full bg-wx-ok" />
        </span>
        <h2 className="font-extrabold">Bovins disponibles en direct</h2>
        <span className="ml-auto text-xs text-muted-foreground">
          {err
            ? `Mise à jour impossible : ${err}`
            : data
              ? `Mis à jour le ${fmtDateTime(data.a)} · toutes les 30 s`
              : "Chargement…"}
        </span>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="rounded-xl bg-forest p-3 text-white">
          <div className="text-sm font-bold opacity-90">Total</div>
          <div className="text-3xl font-extrabold" data-testid="effectif-total">
            {data ? total : "—"}
          </div>
        </div>
        {ORDRE.map((c) => (
          <div key={c} className="rounded-xl border border-border p-3">
            <div className="flex items-center gap-2 text-sm font-bold">
              <span
                className="inline-block size-2.5 rounded-full"
                style={{ background: CATEGORIE_COULEUR[c] }}
                aria-hidden
              />
              {CATEGORIE_PLURIEL[c]}
            </div>
            <div className="text-3xl font-extrabold" data-testid={`effectif-${c}`}>
              {data ? n(c) : "—"}
            </div>
          </div>
        ))}
      </div>
      {data && data.sites.length > 1 ? (
        <p className="mt-2 text-xs text-muted-foreground">
          {data.sites
            .map(
              (s) =>
                `${s.nom} : ${s.total} (${ORDRE.filter((c) => s.categories[c])
                  .map((c) => `${s.categories[c]} ${CATEGORIE_PLURIEL[c].toLowerCase()}`)
                  .join(", ")})`,
            )
            .join(" · ")}
        </p>
      ) : null}
    </section>
  );
}
