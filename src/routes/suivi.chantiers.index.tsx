import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronRight, Gavel } from "lucide-react";

import { MeteoBadge } from "@/components/suivi/Meteo";
import { RequireSuivi, SuiviShell } from "@/components/suivi/SuiviShell";
import { useSuiviAuth } from "@/lib/suivi/auth";
import { dueText, fmtDateTime, fmtDay } from "@/lib/suivi/dates";
import { avancement, meteo, prochaineTache } from "@/lib/suivi/meteo";
import type { Chantier } from "@/lib/suivi/types";
import { useChantiers } from "@/lib/suivi/use-chantiers";

export const Route = createFileRoute("/suivi/chantiers/")({
  head: () => ({ meta: [
    { title: 'Mes chantiers — MELIFERA Suivi Projets' },
    { name: "description", content: 'Avancement des chantiers dirigés et décisions reçues.' },
    { property: "og:title", content: 'Mes chantiers — MELIFERA Suivi Projets' },
    { property: "og:description", content: 'Avancement des chantiers dirigés et décisions reçues.' },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: () => (
    <RequireSuivi role="directeur">
      <MesChantiers />
    </RequireSuivi>
  ),
});

function MesChantiers() {
  const { moi } = useSuiviAuth();
  const { chantiers, error } = useChantiers();
  // Les chantiers que je dirige, puis ceux où je suis responsable d'une grande tâche.
  const mesTaches = (c: Chantier) =>
    c.taches.filter((t) => moi && t.responsable_id === moi.id && !t.validee);
  const mine = (chantiers ?? []).filter(
    (c) => c.directeur.id === moi?.id || c.taches.some((t) => moi && t.responsable_id === moi.id),
  );
  const decisions = mine.filter((c) => c.directeur.id === moi?.id).flatMap((c) =>
    c.blocages.filter((b) => b.statut === "decide").map((b) => ({ c, b })),
  );

  return (
    <SuiviShell>
      <h1 className="mb-1 text-[28px] font-extrabold">Mes chantiers</h1>
      <p className="mb-5 text-muted-foreground">
        Mettez à jour l'avancement, faites le point, signalez un blocage et suivez les décisions
        de la Direction générale.
      </p>
      {error ? <p className="mb-4 rounded-xl bg-wx-bad-bg p-3 text-wx-bad">{error}</p> : null}

      {decisions.length > 0 ? (
        <section
          className="mb-6 grid gap-3"
          aria-label="Décisions reçues"
          data-testid="decisions-recues"
        >
          {decisions.map(({ c, b }) => (
            <Link
              key={b.id}
              to="/suivi/chantiers/$id"
              params={{ id: c.id }}
              className="flex flex-col gap-1.5 rounded-2xl border border-honey bg-honey-soft p-4"
            >
              <span className="flex items-center gap-2 text-sm font-extrabold text-honey-ink">
                <Gavel className="size-4" /> Décision de la DG reçue · {fmtDateTime(b.decide_le)}
              </span>
              <span className="font-bold">{c.nom}</span>
              <span>« {b.decision} »</span>
              <span className="text-sm font-bold text-forest">
                Confirmer quand le blocage est levé ›
              </span>
            </Link>
          ))}
        </section>
      ) : null}

      {chantiers && mine.length === 0 ? (
        <p className="rounded-2xl border border-border bg-card p-6">
          Aucun chantier pour l'instant. Dès que la Direction générale vous nomme directeur d'un
          chantier, ou qu'un directeur vous confie une grande tâche, il apparaît ici.
        </p>
      ) : null}

      <div className="grid gap-3">
        {mine.map((c, i) => {
          const w = meteo(c);
          const pr = avancement(c);
          const n = prochaineTache(c);
          return (
            <Link
              key={c.id}
              to="/suivi/chantiers/$id"
              params={{ id: c.id }}
              className="flex items-start gap-4 rounded-2xl border border-border bg-card p-4 hover:border-forest"
              data-testid="carte-chantier"
            >
              <MeteoBadge meteo={w} size={52} delay={-((i * 0.87) % 5)} />
              <span className="min-w-0 flex-1">
                <span className="block text-[17px] leading-snug font-extrabold">{c.nom}</span>
                {c.directeur.id !== moi?.id ? (
                  <span className="mt-0.5 block text-sm font-semibold text-forest">
                    {mesTaches(c).length
                      ? `Vous êtes responsable de : ${mesTaches(c)
                          .map((t) => t.nom)
                          .join(", ")}`
                      : "Vos tâches sont validées"}
                    {c.directeur.nom ? ` · directeur : ${c.directeur.nom}` : ""}
                  </span>
                ) : null}
                <span className="mt-1 block text-[14.5px]">{w.phrase}</span>
                {w.blocage ? (
                  <span className="mt-1 block text-sm font-semibold text-wx-warn">
                    {w.blocage.statut === "decide"
                      ? "Décision rendue · à confirmer"
                      : `Décision attendue de la DG · ${dueText(w.blocage.echeance_decision)}`}
                  </span>
                ) : null}
                <span className="mt-2 flex items-center gap-2 text-sm text-muted-foreground">
                  <span className="h-1.5 w-24 overflow-hidden rounded-full bg-muted">
                    <span className="block h-full bg-forest" style={{ width: `${pr.pct}%` }} />
                  </span>
                  {pr.done}/{pr.total} livrables
                  {n ? ` · prochain : ${n.nom}, ${fmtDay(n.echeance)}` : ""}
                </span>
              </span>
              <ChevronRight className="mt-1 text-muted-foreground" />
            </Link>
          );
        })}
      </div>
    </SuiviShell>
  );
}
