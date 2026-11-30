import { createFileRoute, Link } from "@tanstack/react-router";
import { Ban, BookOpen, Package, PawPrint, Scale, Wheat } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { SaisiesEnAttente, SitePicker } from "@/components/suivi/ElevageUi";
import { RequireSuivi, SuiviShell, useOnline } from "@/components/suivi/SuiviShell";
import { suiviApi } from "@/lib/suivi/api";
import { useSuiviAuth } from "@/lib/suivi/auth";
import { fmtDateTime } from "@/lib/suivi/dates";
import { CATEGORIES, CATEGORIE_PLURIEL, SAISIE_ROLES, useElevageSaisie } from "@/lib/suivi/elevage";
import { usePeseeQueue } from "@/lib/suivi/queue-context";
import { cn } from "@/lib/utils";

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
  const [busy, setBusy] = useState<string | null>(null);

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
  const parCat = CATEGORIES.map((c) => ({
    c,
    n: data.bovins.filter((b) => b.categorie === c).length,
  })).filter((x) => x.n > 0);

  const annuler = async (id: string) => {
    setBusy(id);
    try {
      await suiviApi.annulerRation(id);
      toast.success("Distribution annulée");
      await reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Annulation impossible.");
    } finally {
      setBusy(null);
    }
  };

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

      <section className="mt-6">
        <h2 className="mb-2 text-lg font-extrabold">Saisies d'aujourd'hui</h2>
        {data.aujourdhui.length === 0 ? (
          <p className="rounded-2xl border border-border bg-card p-4 text-muted-foreground">
            Rien n'a encore été saisi aujourd'hui.
          </p>
        ) : (
          <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
            {data.aujourdhui.map((s) => (
              <li
                key={s.id}
                className={cn(
                  "flex flex-wrap items-center gap-3 px-4 py-3",
                  s.annulee && "opacity-50",
                )}
              >
                {s.type === "ration" ? (
                  <Wheat className="size-5 text-forest" />
                ) : (
                  <Scale className="size-5 text-forest" />
                )}
                <span className="min-w-0 flex-1">
                  <b>{s.cible}</b> · {s.detail}
                  {s.annulee ? " · annulée" : ""}
                  <span className="block text-xs text-muted-foreground">
                    {s.par ? `Donné par ${s.par} · ` : ""}saisi par {s.auteur},{" "}
                    {fmtDateTime(s.recue_le)}
                  </span>
                </span>
                {s.annulable ? (
                  <button
                    type="button"
                    disabled={busy === s.id}
                    onClick={() => void annuler(s.id)}
                    className="flex min-h-[40px] items-center gap-1 rounded-lg border border-border px-3 text-sm font-bold disabled:opacity-60"
                  >
                    <Ban className="size-4" /> Annuler
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </SuiviShell>
  );
}
