import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";

import { DirectionTabs } from "@/components/suivi/DirectionTabs";
import { METEO_CHIP, METEO_TEXT, MeteoScene } from "@/components/suivi/Meteo";
import { RequireSuivi, SuiviShell } from "@/components/suivi/SuiviShell";
import { suiviApi, type ActiviteResponsables } from "@/lib/suivi/api";
import { fmtDay, isoDay } from "@/lib/suivi/dates";
import { meteo, type Meteo, type MeteoCle } from "@/lib/suivi/meteo";
import { activiteDe } from "@/lib/suivi/meteo-chefs";
import type { Chantier } from "@/lib/suivi/types";
import { useChantiers } from "@/lib/suivi/use-chantiers";
import { cn } from "@/lib/utils";

// Vue Président : toutes les activités de Melifera d'un coup d'œil, en
// lecture seule. Une carte par activité, avec son responsable, sa météo et
// ses chantiers ; en tête, ce qui demande l'attention.
export const Route = createFileRoute("/suivi/president")({
  head: () => ({
    meta: [
      { title: "Vue Président — MELIFERA Suivi Projets" },
      { name: "description", content: "Toutes les activités de Melifera d'un coup d'œil." },
      { property: "og:title", content: "Vue Président — MELIFERA Suivi Projets" },
      { property: "og:description", content: "Toutes les activités de Melifera d'un coup d'œil." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <RequireSuivi role={["president", "dg"]}>
      <VuePresident />
    </RequireSuivi>
  ),
});

type Ligne = { c: Chantier; w: Meteo };

const LIBELLE_COURT: Record<MeteoCle, string> = {
  vert: "dans les délais",
  orange: "à risque",
  rouge: "en retard ou bloqué",
  gris: "à renseigner",
};
const ORDRE: MeteoCle[] = ["rouge", "orange", "gris", "vert"];

function VuePresident() {
  const { chantiers, error, now } = useChantiers();
  const [activites, setActivites] = useState<ActiviteResponsables[] | null>(null);
  const [errAct, setErrAct] = useState<string | null>(null);

  useEffect(() => {
    suiviApi
      .activitesResponsables()
      .then(setActivites)
      .catch((e: unknown) => setErrAct(e instanceof Error ? e.message : String(e)));
  }, []);

  const lignes = useMemo<Ligne[]>(
    () =>
      (chantiers ?? [])
        .map((c) => ({ c, w: meteo(c, now) }))
        .sort((a, b) => a.w.rank - b.w.rank || a.c.nom.localeCompare(b.c.nom)),
    [chantiers, now],
  );

  const total = (k: MeteoCle) => lignes.filter((l) => l.w.k === k).length;
  const attention = lignes.filter((l) => l.w.k === "rouge");
  const decisions = lignes.flatMap(({ c }) =>
    c.blocages.filter((b) => b.statut === "ouvert").map((b) => ({ c, b })),
  );

  const parActivite = new Map<string, Ligne[]>();
  for (const l of lignes) {
    const id = activiteDe(l.c).id;
    parActivite.set(id, [...(parActivite.get(id) ?? []), l]);
  }
  const cartes = (activites ?? []).filter(
    (a) => a.id !== "autres" || (parActivite.get("autres")?.length ?? 0) > 0,
  );

  return (
    <SuiviShell>
      <DirectionTabs />
      <h1 className="text-[26px] font-extrabold md:text-[30px]">Vue d'ensemble de Melifera</h1>
      <p className="mt-1 text-muted-foreground">Mise à jour en direct · {fmtDay(isoDay(now))}</p>
      {error || errAct ? (
        <p className="mt-4 rounded-xl bg-wx-bad-bg p-3 text-wx-bad">{error ?? errAct}</p>
      ) : null}

      {chantiers ? (
        <section
          className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4"
          aria-label="Résumé"
          data-testid="resume-president"
        >
          {ORDRE.map((k) => (
            <div key={k} className={cn("rounded-2xl border p-4", METEO_CHIP[k])}>
              <p className="text-[34px] leading-none font-extrabold">{total(k)}</p>
              <p className="mt-1 text-sm font-bold">
                {total(k) > 1 ? "chantiers" : "chantier"} {LIBELLE_COURT[k]}
              </p>
            </div>
          ))}
        </section>
      ) : (
        <p className="mt-5 text-muted-foreground">Chargement…</p>
      )}

      {attention.length || decisions.length ? (
        <section
          className="mt-6 rounded-2xl border border-wx-bad/40 bg-card p-5"
          data-testid="attention"
        >
          <h2 className="text-lg font-extrabold">À regarder en priorité</h2>
          <ul className="mt-2">
            {attention.map(({ c, w }) => (
              <li key={c.id} className="border-t border-border py-2.5 first:border-t-0">
                <Link
                  to="/suivi/chantiers/$id"
                  params={{ id: c.id }}
                  className="font-bold underline"
                >
                  {c.nom}
                </Link>
                <span className={cn("ml-2 font-bold", METEO_TEXT[w.k])}>{w.label}</span>
                <p className="text-sm text-muted-foreground">
                  {w.phrase} · {c.directeur.nom ?? "sans directeur"}
                </p>
              </li>
            ))}
            {decisions.map(({ c, b }) => (
              <li key={b.id} className="border-t border-border py-2.5 first:border-t-0">
                <Link
                  to="/suivi/chantiers/$id"
                  params={{ id: c.id }}
                  className="font-bold underline"
                >
                  {c.nom}
                </Link>
                <span className="ml-2 font-bold text-wx-warn">Décision attendue de la DG</span>
                <p className="text-sm text-muted-foreground">
                  {b.decision_attendue} · avant le {fmtDay(b.echeance_decision)}
                  {b.echeance_decision < isoDay(now) ? " (dépassé)" : ""}
                </p>
              </li>
            ))}
          </ul>
        </section>
      ) : chantiers ? (
        <p className="mt-6 rounded-2xl border border-wx-ok/40 bg-wx-ok-bg p-4 font-bold text-wx-ok">
          Rien d'urgent : aucun chantier en retard et aucune décision en attente.
        </p>
      ) : null}

      <h2 className="mt-8 mb-3 text-lg font-extrabold">Par activité</h2>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" data-testid="activites">
        {cartes.map((a) => {
          const ls = parActivite.get(a.id) ?? [];
          const pire = ls[0]?.w;
          const noms = a.responsables.map((r) => r.nom);
          return (
            <article
              key={a.id}
              className="flex flex-col rounded-2xl border border-border bg-card p-5"
              data-testid={`activite-${a.id}`}
            >
              <header className="flex items-start gap-3">
                {pire ? (
                  <MeteoScene meteo={pire} size={56} />
                ) : (
                  <span className="flex size-14 flex-none items-center justify-center rounded-xl bg-muted text-xs text-muted-foreground">
                    —
                  </span>
                )}
                <div className="min-w-0">
                  <h3 className="text-[19px] leading-tight font-extrabold">{a.nom}</h3>
                  <p className="text-sm text-muted-foreground">{a.description}</p>
                </div>
              </header>
              <p className="mt-3 text-sm">
                <span className="text-muted-foreground">Responsable : </span>
                <b>
                  {noms.length
                    ? noms.join(", ")
                    : a.prevus.length
                      ? `${a.prevus.join(", ")} (compte à activer)`
                      : "à nommer"}
                </b>
              </p>
              {ls.length ? (
                <>
                  <p className="mt-2 flex flex-wrap gap-1.5">
                    {ORDRE.filter((k) => ls.some((l) => l.w.k === k)).map((k) => {
                      const n = ls.filter((l) => l.w.k === k).length;
                      return (
                        <span
                          key={k}
                          className={cn(
                            "rounded-lg border px-2 py-0.5 text-xs font-bold",
                            METEO_CHIP[k],
                          )}
                        >
                          {n} {LIBELLE_COURT[k]}
                        </span>
                      );
                    })}
                  </p>
                  <ul className="mt-3 flex-1">
                    {ls.map(({ c, w }) => (
                      <li key={c.id} className="border-t border-border py-2">
                        <Link
                          to="/suivi/chantiers/$id"
                          params={{ id: c.id }}
                          className="flex items-baseline justify-between gap-2"
                        >
                          <span className="font-semibold">{c.nom}</span>
                          <span
                            className={cn("text-sm font-bold whitespace-nowrap", METEO_TEXT[w.k])}
                          >
                            {w.label}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <p className="mt-3 text-sm text-muted-foreground">Aucun chantier en cours.</p>
              )}
            </article>
          );
        })}
      </div>
    </SuiviShell>
  );
}
