import { createFileRoute, Link } from "@tanstack/react-router";
import { RefreshCw } from "lucide-react";
import { useState } from "react";

import { DirectionTabs } from "@/components/suivi/DirectionTabs";
import { MeteoBadge, MeteoScene, METEO_TEXT } from "@/components/suivi/Meteo";
import { RequireSuivi, SuiviShell } from "@/components/suivi/SuiviShell";
import { useSuiviAuth } from "@/lib/suivi/auth";
import { dueText, fmtDay } from "@/lib/suivi/dates";
import { meteo, type MeteoCle } from "@/lib/suivi/meteo";
import { useChantiers } from "@/lib/suivi/use-chantiers";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/suivi/direction")({
  head: () => ({ meta: [
    { title: 'Direction générale — MELIFERA Suivi Projets' },
    { name: "description", content: 'Vue des chantiers, blocages et décisions attendues.' },
    { property: "og:title", content: 'Direction générale — MELIFERA Suivi Projets' },
    { property: "og:description", content: 'Vue des chantiers, blocages et décisions attendues.' },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: () => (
    <RequireSuivi role={["dg", "president"]}>
      <VueDirection />
    </RequireSuivi>
  ),
});

function VueDirection() {
  const { chantiers, error, reload } = useChantiers();
  const { role } = useSuiviAuth();
  const [filtre, setFiltre] = useState<"tous" | "attention">("tous");
  const rows = (chantiers ?? [])
    .map((c, i) => ({ c, w: meteo(c), i }))
    .sort((a, b) => a.w.rank - b.w.rank || a.c.nom.localeCompare(b.c.nom));
  const decisions = (chantiers ?? [])
    .flatMap((c) => c.blocages.filter((b) => b.statut === "ouvert").map((b) => ({ c, b })))
    .sort((a, b) => a.b.echeance_decision.localeCompare(b.b.echeance_decision));
  const shown = filtre === "attention" ? rows.filter((r) => r.w.k !== "vert") : rows;
  const counts = rows.reduce<Record<MeteoCle, number>>(
    (acc, r) => ({ ...acc, [r.w.k]: acc[r.w.k] + 1 }),
    { vert: 0, orange: 0, rouge: 0, gris: 0 },
  );

  return (
    <SuiviShell>
      <DirectionTabs />
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-extrabold md:text-[30px]">Vue d'ensemble</h1>
          <p className="text-muted-foreground">
            {rows.length} chantiers · {counts.rouge} en rouge · {counts.orange} à risque ·{" "}
            {counts.gris} à renseigner
          </p>
        </div>
        <div className="flex gap-2">
        {role === "dg" ? (
        <Link
          to="/suivi/nouveau-chantier"
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-forest px-4 text-sm font-bold text-white hover:bg-forest-dark"
        >
          + Nouveau chantier
        </Link>
        ) : null}
        <button
          type="button"
          onClick={() => void reload()}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-input bg-card px-3 text-sm font-bold"
        >
          <RefreshCw className="size-4" /> Actualiser
        </button>
        </div>
      </div>
      {error ? <p className="mb-4 rounded-xl bg-wx-bad-bg p-3 text-wx-bad">{error}</p> : null}

      <h2 className="mb-3 text-lg font-extrabold">Décisions attendues ({decisions.length})</h2>
      {decisions.length === 0 ? (
        <p className="mb-8 text-muted-foreground">Aucune décision en attente.</p>
      ) : null}
      <div
        className="mb-8 grid gap-3.5 md:grid-cols-[repeat(auto-fill,minmax(320px,1fr))]"
        data-testid="decisions-attendues"
      >
        {decisions.map(({ c, b }) => {
          const w = meteo(c);
          const over = b.echeance_decision < new Date().toISOString().slice(0, 10);
          return (
            <Link
              key={b.id}
              to="/suivi/chantiers/$id"
              params={{ id: c.id }}
              className="flex flex-col gap-2.5 rounded-2xl border border-border border-t-4 border-t-honey bg-card p-4 hover:border-forest"
            >
              <span className="flex items-center gap-3">
                <MeteoScene meteo={w} size={40} />
                <span>
                  <span className="block text-sm font-bold">{c.nom}</span>
                  <span className={cn("text-[13px] font-extrabold", METEO_TEXT[w.k])}>
                    {w.label}
                  </span>
                </span>
              </span>
              <span className="text-[17px] leading-snug font-bold">{b.decision_attendue}</span>
              <span className="text-sm">Cause : {b.cause}</span>
              <span className={cn("font-extrabold", over ? "text-wx-bad" : "text-honey-ink")}>
                {dueText(b.echeance_decision)}
              </span>
              <span className="text-sm text-muted-foreground">Demandée par {b.signale_par}</span>
              <span className="text-sm font-bold text-forest">Décider ›</span>
            </Link>
          );
        })}
      </div>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-extrabold">Tous les chantiers</h2>
        <div className="flex gap-2">
          {(["tous", "attention"] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFiltre(f)}
              className={cn(
                "min-h-[44px] rounded-full border px-4 text-sm font-semibold",
                filtre === f ? "border-forest bg-forest text-white" : "border-input bg-card",
              )}
            >
              {f === "tous" ? "Tous" : "À surveiller"}
            </button>
          ))}
        </div>
      </div>
      <div
        className="flex flex-col gap-3 md:gap-0 md:overflow-hidden md:rounded-2xl md:border md:border-border md:bg-card"
        data-testid="liste-chantiers"
      >
        <div className="hidden grid-cols-[110px_minmax(0,2fr)_minmax(0,1fr)_minmax(0,2fr)_minmax(0,1.2fr)] gap-4 border-b border-border bg-muted/40 px-5 py-3 text-xs font-bold tracking-wider text-muted-foreground uppercase md:grid">
          <span>Météo</span>
          <span>Chantier</span>
          <span>Directeur</span>
          <span>Cause</span>
          <span>Échéance</span>
        </div>
        {shown.map(({ c, w, i }) => (
          <Link
            key={c.id}
            to="/suivi/chantiers/$id"
            params={{ id: c.id }}
            className="flex flex-col gap-2.5 rounded-2xl border border-border bg-card p-4 hover:bg-forest-soft/40 md:grid md:grid-cols-[110px_minmax(0,2fr)_minmax(0,1fr)_minmax(0,2fr)_minmax(0,1.2fr)] md:items-start md:gap-4 md:rounded-none md:border-0 md:border-b md:px-5"
          >
            <MeteoBadge
              meteo={w}
              size={48}
              delay={-((i * 0.87) % 5)}
              className="items-start md:items-center"
            />
            <span>
              <span className="block font-extrabold">{c.nom}</span>
              <span className="text-sm text-muted-foreground">{c.sites.join(", ")}</span>
            </span>
            <span className="text-sm">{c.directeur.nom}</span>
            <span className="text-[14.5px]">{w.blocage?.cause ?? w.phrase}</span>
            <span className="text-sm font-semibold">
              {w.blocage
                ? w.blocage.statut === "decide"
                  ? "Décidé · levée à confirmer"
                  : dueText(w.blocage.echeance_decision)
                : c.taches.find((t) => !t.validee)
                  ? `Prochain livrable : ${fmtDay(c.taches.filter((t) => !t.validee).sort((a, b) => a.echeance.localeCompare(b.echeance))[0]!.echeance)}`
                  : "—"}
            </span>
          </Link>
        ))}
      </div>
    </SuiviShell>
  );
}
