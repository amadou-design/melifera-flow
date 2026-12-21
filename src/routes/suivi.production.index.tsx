import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ChartLine as LineChartIcon,
  ChevronLeft,
  ChevronRight,
  PencilLine,
  Plus,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import {
  BadgeNiveau,
  BarreObjectif,
  ChoixPeriode,
  SceneNiveau,
  texteNiveau,
} from "@/components/suivi/ProductionUi";
import { DetailProduit } from "@/components/suivi/ProductionDetail";
import { PartsSites, SurfacesSites } from "@/components/suivi/SitesProduction";
import { ProductionTabs } from "@/components/suivi/ProductionTabs";
import { RequireSuivi, SuiviShell } from "@/components/suivi/SuiviShell";
import { suiviApi } from "@/lib/suivi/api";
import { isoDay } from "@/lib/suivi/dates";
import {
  fmtPct,
  fmtQte,
  libelleTrimestre,
  meteoTrimestre,
  NIVEAU_PROD_LABEL,
  PRODUCTION_CONFIG,
  PRODUCTION_ROLES,
  resumeAnnuel,
  texteEcart,
  trimestreCourant,
  type Produit,
  type VueProduction,
} from "@/lib/suivi/production";
import { cn } from "@/lib/utils";

type Search = { annee?: number; t?: number };

export const Route = createFileRoute("/suivi/production/")({
  head: () => ({
    meta: [
      { title: "Production — MELIFERA Suivi Projets" },
      {
        name: "description",
        content:
          "Objectifs de production par site et par mois, météo, parts de production et de surface.",
      },
      { property: "og:title", content: "Production — MELIFERA Suivi Projets" },
      { property: "og:description", content: "Objectifs et météo de la production." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  validateSearch: (s: Record<string, unknown>): Search => {
    const annee = Number(s["annee"]);
    const t = Number(s["t"]);
    return {
      ...(Number.isInteger(annee) && annee >= 2020 && annee <= 2100 ? { annee } : {}),
      ...(Number.isInteger(t) && t >= 0 && t <= 4 ? { t } : {}),
    };
  },
  component: () => (
    <RequireSuivi role={[...PRODUCTION_ROLES]}>
      <Production />
    </RequireSuivi>
  ),
});

function Production() {
  const search = Route.useSearch();
  const courant = trimestreCourant(isoDay());
  const annee = search.annee ?? courant.annee;
  const trimestre = search.t ?? (annee === courant.annee ? courant.trimestre : 1);
  const [data, setData] = useState<VueProduction | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [detail, setDetail] = useState<Produit | null>(null);

  useEffect(() => {
    let alive = true;
    setData(null);
    setErr(null);
    suiviApi
      .production(annee)
      .then((d) => alive && setData(d))
      .catch((e: unknown) => alive && setErr(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
    };
  }, [annee]);

  const meteo = useMemo(() => (data ? meteoTrimestre(data, trimestre) : null), [data, trimestre]);
  const resumes = useMemo(
    () => (data ? data.produits.map((p) => resumeAnnuel(data, p)) : []),
    [data],
  );

  return (
    <SuiviShell>
      <ProductionTabs />
      <p className="text-xs font-bold tracking-wider text-muted-foreground uppercase">
        Embouche et agriculture
      </p>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-[30px] font-extrabold md:text-[34px]">Production</h1>
        {data ? (
          <div className="flex flex-wrap gap-2">
            {data.droits.saisie ? (
              <Link
                to="/suivi/production/saisie"
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-forest px-4 font-bold text-forest hover:bg-forest-soft"
              >
                <Plus className="size-4" /> Saisir la production
              </Link>
            ) : null}
            {data.droits.objectifs ? (
              <Link
                to="/suivi/production/objectifs"
                search={{ annee }}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-forest px-4 font-bold text-white hover:bg-forest-dark"
              >
                <PencilLine className="size-4" /> Objectifs par site
              </Link>
            ) : null}
          </div>
        ) : null}
      </div>
      <ChoixPeriode to="/suivi/production" annee={annee} trimestre={trimestre} courant={courant} />

      {err ? (
        <p className="mt-5 rounded-2xl border border-border bg-card p-6">
          Impossible de charger la production : {err}
        </p>
      ) : !data || !meteo ? (
        <p className="mt-5 text-muted-foreground">Chargement…</p>
      ) : (
        <>
          {/* Météo du trimestre */}
          <section className="mt-5 rounded-3xl border border-border bg-card p-5 md:p-6">
            <div className="flex items-start gap-4 md:items-center md:gap-5">
              <span className="md:hidden">
                <SceneNiveau niveau={meteo.niveau} size={64} />
              </span>
              <span className="hidden md:block">
                <SceneNiveau niveau={meteo.niveau} size={96} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-muted-foreground">
                  Météo de la production · {libelleTrimestre(trimestre)} {annee}
                </p>
                <p
                  className={cn(
                    "text-[28px] leading-tight font-extrabold",
                    texteNiveau(meteo.niveau),
                  )}
                >
                  {NIVEAU_PROD_LABEL[meteo.niveau]}
                  {meteo.score !== null ? (
                    <span className="ml-2 text-ink">{fmtPct(meteo.score)}</span>
                  ) : null}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {meteo.niveau === "a_venir"
                    ? "La période n'a pas encore commencé."
                    : meteo.score === null
                      ? meteo.produits.every((p) => p.objectif === null)
                        ? "Aucun objectif fixé sur cette période."
                        : "Pas encore de production saisie sur cette période."
                      : `Réalisé par rapport à l'attendu à date, moyenne des produits (chacun compté au plus à ${PRODUCTION_CONFIG.plafond} %). Soleil à partir de ${PRODUCTION_CONFIG.seuils.soleil} %, orage sous ${PRODUCTION_CONFIG.seuils.eclaircie} %.`}
                </p>
              </div>
            </div>
          </section>

          <DefileCartes nombre={meteo.produits.length}>
            {[...meteo.produits]
              // Les produits suivis d'abord, puis les autres (sorgho, citron…).
              .sort(
                (a, b) =>
                  Number(b.objectif !== null || b.realise > 0) -
                  Number(a.objectif !== null || a.realise > 0),
              )
              .map((p, i) => (
                <article
                  key={p.produit.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`${p.produit.nom} : voir la courbe et la part de chaque site`}
                  data-testid={`carte-${p.produit.id}`}
                  onClick={() => setDetail(p.produit)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setDetail(p.produit);
                    }
                  }}
                  className="w-[min(85vw,300px)] shrink-0 cursor-pointer snap-start rounded-2xl border border-border bg-card p-4 transition hover:border-forest hover:shadow-md focus-visible:outline-2 focus-visible:outline-forest"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="text-lg font-extrabold">{p.produit.nom}</h2>
                      <BadgeNiveau niveau={p.niveau} score={p.score} />
                    </div>
                    <SceneNiveau niveau={p.niveau} size={52} delay={i * 0.15} />
                  </div>
                  {p.objectif !== null ? (
                    <>
                      <BarreObjectif
                        objectif={p.objectif}
                        attendu={p.attendu}
                        realise={p.realise}
                        niveau={p.niveau}
                        unite={p.produit.unite}
                      />
                      <dl className="mt-3 grid grid-cols-3 gap-1 text-center text-xs">
                        <div>
                          <dt className="text-muted-foreground">Réalisé</dt>
                          <dd className="text-[15px] font-extrabold">
                            {fmtQte(p.realise, p.produit.unite)}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-muted-foreground">Attendu à date</dt>
                          <dd className="text-[15px] font-extrabold">
                            {fmtQte(p.attendu, p.produit.unite)}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-muted-foreground">
                            {trimestre === 0 ? "Objectif année" : `Objectif T${trimestre}`}
                          </dt>
                          <dd className="text-[15px] font-extrabold">
                            {fmtQte(p.objectif, p.produit.unite)}
                          </dd>
                        </div>
                      </dl>
                      {p.mode === "sites" ? (
                        <ul className="mt-3 divide-y divide-border border-t border-border text-sm">
                          {p.lignes.map((l) => (
                            <li key={l.site_id ?? "tous"} className="py-2">
                              <div className="flex items-start justify-between gap-2">
                                <span className="min-w-0 font-semibold">{l.site}</span>
                                <BadgeNiveau niveau={l.niveau} score={l.score} />
                              </div>
                              <p className="text-xs text-muted-foreground">
                                {fmtQte(l.realise, p.produit.unite)} réalisés sur{" "}
                                {fmtQte(l.objectif, p.produit.unite)}
                              </p>
                            </li>
                          ))}
                          {p.horsObjectif > 0 ? (
                            <li className="py-2 text-xs text-muted-foreground">
                              + {fmtQte(p.horsObjectif, p.produit.unite)} sur des sites sans
                              objectif
                            </li>
                          ) : null}
                        </ul>
                      ) : null}
                    </>
                  ) : (
                    <p className="mt-3 text-sm text-muted-foreground">
                      Aucun objectif sur cette période.
                      {p.realise > 0 ? ` Réalisé : ${fmtQte(p.realise, p.produit.unite)}.` : ""}
                    </p>
                  )}
                  {p.produit.source === "registre" ? (
                    <p className="mt-2 text-[11.5px] text-muted-foreground">
                      Compté depuis le registre élevage (bœufs vendus ou abattus).
                    </p>
                  ) : null}
                  <p className="mt-3 flex items-center gap-1 text-sm font-bold text-forest">
                    <LineChartIcon className="size-4" /> Courbe et part des sites
                  </p>
                </article>
              ))}
          </DefileCartes>

          {/* Objectifs de l'année */}
          <section className="mt-8">
            <h2 className="text-xl font-extrabold">Objectifs {annee}</h2>
            <p className="text-sm text-muted-foreground">
              Somme des objectifs des sites (fixés mois par mois), par trimestre.
            </p>
            {resumes.every((r) => r.sites === 0 && r.objectif === null) ? (
              <div className="mt-3 rounded-2xl border border-dashed border-border bg-card p-6 text-center">
                <p className="font-bold">Aucun objectif fixé pour {annee}.</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Le responsable production fixe la quantité à produire de chaque site, puis les
                  mois.
                </p>
              </div>
            ) : (
              <div className="mt-3 overflow-x-auto rounded-2xl border border-border bg-card">
                <table className="w-full min-w-[680px] text-sm">
                  <thead className="bg-muted/60 text-left text-xs text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2.5">Produit</th>
                      <th className="px-3 py-2.5 text-right">Objectif des sites</th>
                      {[1, 2, 3, 4].map((t) => (
                        <th
                          key={t}
                          className={cn("px-3 py-2.5 text-right", t === trimestre && "text-forest")}
                        >
                          T{t}
                        </th>
                      ))}
                      <th className="px-3 py-2.5 text-right">Réalisé</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {resumes
                      .filter((r) => r.sites > 0 || r.objectif !== null || r.realise > 0)
                      .map((r) => {
                        const ecart = texteEcart(r.reste, r.produit.unite);
                        return (
                          <tr key={r.produit.id}>
                            <td className="px-3 py-3">
                              <span className="font-bold">{r.produit.nom}</span>
                              <span className="block text-xs text-muted-foreground">
                                {r.sites} site{r.sites > 1 ? "s" : ""}
                                {r.objectif !== null
                                  ? ` · cible entreprise ${fmtQte(r.objectif, r.produit.unite)}`
                                  : ""}
                              </span>
                              {ecart && !ecart.ok ? (
                                <span className="block text-xs font-semibold text-wx-warn">
                                  {ecart.texte}
                                </span>
                              ) : null}
                            </td>
                            <td className="px-3 py-3 text-right font-extrabold">
                              {r.sites ? fmtQte(r.reparti, r.produit.unite) : "—"}
                            </td>
                            {r.trimestres.map((q) => (
                              <td
                                key={q.t}
                                className={cn(
                                  "px-3 py-3 text-right",
                                  q.t === trimestre && "bg-forest-soft/50",
                                )}
                              >
                                <span className="font-semibold">
                                  {fmtQte(q.total, r.produit.unite)}
                                </span>
                                {q.realise > 0 ? (
                                  <span className="block text-[11px] text-muted-foreground">
                                    fait {fmtQte(q.realise, r.produit.unite)}
                                  </span>
                                ) : null}
                              </td>
                            ))}
                            <td className="px-3 py-3 text-right">
                              <span className="font-extrabold">
                                {fmtQte(r.realise, r.produit.unite)}
                              </span>
                              {r.reparti ? (
                                <span className="block text-[11px] text-muted-foreground">
                                  {fmtPct((r.realise / r.reparti) * 100)} de l'année
                                </span>
                              ) : null}
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <DetailProduit data={data} produit={detail} onClose={() => setDetail(null)} />
          <PartsSites data={data} />
          <SurfacesSites data={data} />
        </>
      )}
    </SuiviShell>
  );
}

/** Cartes des produits sur une ligne qu'on fait défiler de côté (doigt, molette ou flèches). */
function DefileCartes({ nombre, children }: { nombre: number; children: ReactNode }) {
  const rail = useRef<HTMLDivElement>(null);
  const [bords, setBords] = useState({ debut: true, fin: true });
  const mesurer = useCallback(() => {
    const el = rail.current;
    if (!el) return;
    setBords({
      debut: el.scrollLeft <= 2,
      fin: el.scrollLeft + el.clientWidth >= el.scrollWidth - 2,
    });
  }, []);
  useEffect(() => {
    mesurer();
    window.addEventListener("resize", mesurer);
    return () => window.removeEventListener("resize", mesurer);
  }, [mesurer, nombre]);
  const aller = (sens: 1 | -1) => {
    const el = rail.current;
    if (el) el.scrollBy({ left: sens * Math.max(el.clientWidth * 0.8, 300), behavior: "smooth" });
  };
  const fleche =
    "absolute top-1/2 z-10 hidden size-10 -translate-y-1/2 place-items-center rounded-full border border-border bg-card shadow-md hover:border-forest md:grid";
  return (
    <div className="relative mt-4">
      {!bords.debut ? (
        <button
          type="button"
          aria-label="Produits précédents"
          onClick={() => aller(-1)}
          className={cn(fleche, "-left-3")}
        >
          <ChevronLeft className="size-5" />
        </button>
      ) : null}
      <div
        ref={rail}
        onScroll={mesurer}
        data-testid="rail-produits"
        className="flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-smooth pb-3"
      >
        {children}
      </div>
      {!bords.fin ? (
        <button
          type="button"
          aria-label="Produits suivants"
          onClick={() => aller(1)}
          className={cn(fleche, "-right-3")}
        >
          <ChevronRight className="size-5" />
        </button>
      ) : null}
    </div>
  );
}
