import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronRight, CloudOff, RefreshCw, Scale, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";

import { RequireSuivi, SuiviShell, useOnline } from "@/components/suivi/SuiviShell";
import { useSuiviAuth } from "@/lib/suivi/auth";
import { fmtDateTime, fmtDay, fmtKg } from "@/lib/suivi/dates";
import { usePeseeQueue } from "@/lib/suivi/queue-context";
import { useSite } from "@/lib/suivi/use-site";

export const Route = createFileRoute("/suivi/site")({
  head: () => ({ meta: [
    { title: 'Mon site — MELIFERA Suivi Projets' },
    { name: "description", content: 'Lots de bovins et dernières pesées du site attribué.' },
    { property: "og:title", content: 'Mon site — MELIFERA Suivi Projets' },
    { property: "og:description", content: 'Lots de bovins et dernières pesées du site attribué.' },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  validateSearch: (s: Record<string, unknown>): { site?: string } =>
    typeof s["site"] === "string" ? { site: s["site"] } : {},
  component: () => (
    <RequireSuivi role="chef_site">
      <MonSite />
    </RequireSuivi>
  ),
});

function MonSite() {
  const { moi } = useSuiviAuth();
  const search = Route.useSearch();
  const sites = moi?.sites ?? [];
  const site = sites.find((s) => s.id === search.site) ?? sites[0] ?? null;
  const { data, error, fromCache, reload } = useSite(site?.id ?? null);
  const { pending, syncing, flush, discard, lastSync } = usePeseeQueue();
  const online = useOnline();
  const mine = pending.filter((p) => p.siteId === site?.id);
  const waiting = mine.filter((p) => !p.refus);
  const refused = mine.filter((p) => p.refus);
  const [, setTick] = useState(0);

  // Recharge la liste après une synchronisation réussie.
  useEffect(() => {
    if (lastSync) void reload();
  }, [lastSync, reload]);
  useEffect(() => {
    if (online) void reload();
  }, [online, reload]);

  if (!site) {
    return (
      <SuiviShell>
        <p className="rounded-2xl border border-border bg-card p-6">
          Aucun site ne vous est attribué. Demandez à l'administrateur de vous rattacher à votre
          site.
        </p>
      </SuiviShell>
    );
  }

  return (
    <SuiviShell>
      <div className="mb-5">
        <p className="text-xs font-bold tracking-wider text-muted-foreground uppercase">
          {site.activite}
        </p>
        <h1 className="text-[30px] font-extrabold md:text-[34px]">{site.nom}</h1>
        {sites.length > 1 ? (
          <div className="mt-2 flex flex-wrap gap-2">
            {sites.map((s) => (
              <Link
                key={s.id}
                to="/suivi/site"
                search={{ site: s.id }}
                className={`flex min-h-[44px] items-center rounded-full border px-4 text-sm font-semibold ${s.id === site.id ? "border-forest bg-forest text-white" : "border-border bg-card"}`}
              >
                {s.nom}
              </Link>
            ))}
          </div>
        ) : null}
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[1.05fr_1fr]">
        <div className="grid gap-3">
          <Link
            to="/suivi/pesee"
            search={{ site: site.id }}
            className="flex min-h-[76px] items-center gap-4 rounded-2xl border border-border bg-card px-4 text-lg font-bold hover:border-forest hover:shadow-[0_2px_0_var(--forest)]"
          >
            <span className="flex size-12 items-center justify-center rounded-2xl bg-honey text-[#2B1D00]">
              <Scale />
            </span>
            Peser un bovin
            <ChevronRight className="ml-auto text-muted-foreground" />
          </Link>

          {waiting.length > 0 ? (
            <section
              className="rounded-2xl border border-honey bg-honey-soft p-4"
              aria-live="polite"
              data-testid="attente-sync"
            >
              <div className="flex items-center gap-2 font-extrabold text-honey-ink">
                <CloudOff className="size-5" /> En attente de synchronisation ({waiting.length})
              </div>
              <p className="mt-1 text-sm text-honey-ink">
                {online
                  ? "Envoi en cours dès que le serveur répond."
                  : "Pas de réseau : les pesées partiront automatiquement au retour de la connexion."}
              </p>
              <ul className="mt-2 divide-y divide-honey/40">
                {waiting.map((p) => (
                  <li key={p.id} className="flex justify-between py-2 text-sm font-semibold">
                    <span>
                      {p.boucle} · {fmtKg(p.poids)}
                    </span>
                    <span className="text-honey-ink">saisie {fmtDateTime(p.saisieLe)}</span>
                  </li>
                ))}
              </ul>
              {online ? (
                <button
                  type="button"
                  onClick={() => {
                    void flush().then(() => setTick((t) => t + 1));
                  }}
                  disabled={syncing}
                  className="mt-2 inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-honey-ink/40 bg-card px-3 text-sm font-bold"
                >
                  <RefreshCw className={`size-4 ${syncing ? "animate-spin" : ""}`} /> Réessayer
                  maintenant
                </button>
              ) : null}
            </section>
          ) : null}

          {refused.length > 0 ? (
            <section className="rounded-2xl border border-wx-bad/40 bg-wx-bad-bg p-4">
              <p className="font-extrabold text-wx-bad">Saisies refusées par le serveur</p>
              <ul className="mt-2 grid gap-2">
                {refused.map((p) => (
                  <li key={p.id} className="flex items-start justify-between gap-3 text-sm">
                    <span>
                      <b>
                        {p.boucle} · {fmtKg(p.poids)}
                      </b>
                      <br />
                      {p.refus}
                    </span>
                    <button
                      type="button"
                      onClick={() => discard(p.id)}
                      className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-border bg-card px-3 font-bold"
                    >
                      <Trash2 className="size-4" /> Retirer
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {data ? (
            <section className="rounded-2xl border border-border bg-card p-4">
              <p className="text-xs font-bold tracking-wider text-muted-foreground uppercase">
                Lots du site
              </p>
              <ul className="mt-2 grid gap-1">
                {data.lots.map((l) => (
                  <li key={l.id} className="flex justify-between text-sm">
                    <span className="font-semibold">{l.libelle}</span>
                    <span>{l.tetes} têtes</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>

        <section className="rounded-2xl border border-border bg-card p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-extrabold">Dernières pesées</h2>
            {fromCache ? (
              <span className="text-xs font-semibold text-muted-foreground">
                Copie hors connexion
              </span>
            ) : null}
          </div>
          {error ? <p className="mt-3 text-sm text-wx-bad">{error}</p> : null}
          {data && data.pesees.length === 0 ? (
            <p className="mt-3 text-muted-foreground">Aucune pesée enregistrée.</p>
          ) : null}
          <ul className="mt-2" data-testid="dernieres-pesees">
            {data?.pesees.map((p) => (
              <li
                key={p.id}
                className="grid grid-cols-[minmax(0,1fr)_auto] gap-1 border-t border-border py-3 first:border-t-0"
              >
                <span className="font-bold">
                  {p.boucle} · {fmtKg(p.poids_kg)}
                </span>
                <span className="text-sm text-muted-foreground">{fmtDay(p.date_pesee)}</span>
                <span className="col-span-2 text-[13px] text-muted-foreground">
                  par {p.auteur} · reçue {fmtDateTime(p.recue_le)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </SuiviShell>
  );
}
