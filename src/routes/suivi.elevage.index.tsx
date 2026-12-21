import { createFileRoute, Link } from "@tanstack/react-router";
import { BookOpen, Package, PawPrint, Scale, Wheat } from "lucide-react";
import { useEffect } from "react";

import Etable1 from "@/components/suivi/Etable1";
import { SaisiesEnAttente, SitePicker } from "@/components/suivi/ElevageUi";
import { MesSaisies } from "@/components/suivi/MesSaisies";
import { RequireSuivi, SuiviShell, useOnline } from "@/components/suivi/SuiviShell";
import { useSuiviAuth } from "@/lib/suivi/auth";
import { isoDay } from "@/lib/suivi/dates";
import {
  bovinsEtableSaisie,
  CATEGORIES,
  CATEGORIE_PLURIEL,
  SAISIE_ROLES,
  SITE_ETABLE_1,
  useElevageSaisie,
} from "@/lib/suivi/elevage";
import { usePeseeQueue } from "@/lib/suivi/queue-context";

export const Route = createFileRoute("/suivi/elevage/")({
  head: () => ({
    meta: [
      { title: "Saisie élevage — MELIFERA Suivi Projets" },
      { name: "description", content: "Aliment donné et pesées des animaux, depuis la tablette." },
      { property: "og:title", content: "Saisie élevage — MELIFERA Suivi Projets" },
      { property: "og:description", content: "Aliment donné et pesées des animaux." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  validateSearch: (s: Record<string, unknown>): { site?: string } =>
    typeof s["site"] === "string" ? { site: s["site"] } : {},
  component: () => (
    <RequireSuivi role={SAISIE_ROLES}>
      <SaisieElevage />
    </RequireSuivi>
  ),
});

function SaisieElevage() {
  const { moi } = useSuiviAuth();
  const search = Route.useSearch();
  const { data, error, fromCache, reload } = useElevageSaisie(search.site ?? null);
  const { lastSync } = usePeseeQueue();
  const online = useOnline();

  useEffect(() => {
    if (lastSync) void reload();
  }, [lastSync, reload]);
  useEffect(() => {
    if (online) void reload();
  }, [online, reload]);

  if (error)
    return (
      <SuiviShell>
        <p className="rounded-2xl border border-border bg-card p-6">{error}</p>
      </SuiviShell>
    );
  if (!data)
    return (
      <SuiviShell>
        <p className="text-muted-foreground">Chargement…</p>
      </SuiviShell>
    );

  const site = data.site;
  const bovinsEtable = bovinsEtableSaisie(data);
  const parCat = CATEGORIES.map((c) => ({
    c,
    n: data.bovins.filter((b) => b.categorie === c).length,
  })).filter((x) => x.n > 0);

  return (
    <SuiviShell>
      <p className="text-xs font-bold tracking-wider text-muted-foreground uppercase">Élevage</p>
      <h1 className="text-[30px] font-extrabold md:text-[34px]">{site.nom}</h1>
      <p className="text-muted-foreground">
        {data.bovins.length} animaux présents
        {parCat.length
          ? ` : ${parCat.map((x) => `${x.n} ${CATEGORIE_PLURIEL[x.c].toLowerCase()}`).join(", ")}`
          : ""}
        {fromCache ? " · hors connexion" : ""}
      </p>
      <SitePicker sites={data.sites} current={site.id} to="/suivi/elevage" />

      <div className="mt-5">
        <SaisiesEnAttente siteId={site.id} />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Link
          to="/suivi/elevage/aliment"
          search={{ site: site.id }}
          className="flex min-h-[120px] items-center gap-4 rounded-2xl bg-forest p-5 text-white shadow-sm hover:bg-forest-dark"
        >
          <Wheat className="size-12 shrink-0" />
          <span>
            <span className="block text-2xl font-extrabold">Donner l'aliment</span>
            <span className="text-sm opacity-85">Par enclos ou par animal</span>
          </span>
        </Link>
        <Link
          to="/suivi/elevage/pesee"
          search={{ site: site.id }}
          className="flex min-h-[120px] items-center gap-4 rounded-2xl border-2 border-forest bg-card p-5 text-forest hover:bg-forest-soft"
        >
          <Scale className="size-12 shrink-0" />
          <span>
            <span className="block text-2xl font-extrabold">Peser un animal</span>
            <span className="text-sm text-muted-foreground">Poids en kg après la pesée</span>
          </span>
        </Link>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <Link
          to="/suivi/stocks/aliment"
          search={{ site: site.id }}
          className="flex min-h-[48px] items-center gap-2 rounded-xl border border-input bg-card px-4 font-bold"
        >
          <Package className="size-5" /> Stock d'aliment
        </Link>
        {data.gestion || moi?.elevage?.lecture ? (
          <>
            <Link
              to="/suivi/elevage/registre"
              className="flex min-h-[48px] items-center gap-2 rounded-xl border border-input bg-card px-4 font-bold"
            >
              <BookOpen className="size-5" /> Registre des animaux
            </Link>
            <Link
              to="/suivi/elevage/synthese"
              className="flex min-h-[48px] items-center gap-2 rounded-xl border border-input bg-card px-4 font-bold"
            >
              <PawPrint className="size-5" /> Suivi et courbes
            </Link>
          </>
        ) : null}
      </div>

      <MesSaisies
        siteId={site.id}
        aujourdhui={isoDay()}
        saisiesDuJour={data.aujourdhui}
        toutVoirParDefaut={data.gestion}
        online={online && !fromCache}
        recharger={reload}
      />

      {site.code === SITE_ETABLE_1 ? (
        <section className="mt-8" aria-label="Plan de l'étable 1">
          <div className="overflow-hidden rounded-2xl border border-border bg-card">
            <Etable1 bovins={bovinsEtable} height="min(860px, calc(100dvh - 80px))" />
          </div>
        </section>
      ) : null}
    </SuiviShell>
  );
}
