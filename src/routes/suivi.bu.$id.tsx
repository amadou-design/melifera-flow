import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ChevronRight, Plus, UserRound } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { MeteoBadge } from "@/components/suivi/Meteo";
import { ObjectifsBu } from "@/components/suivi/ObjectifsBu";
import { RequireSuivi, SuiviShell } from "@/components/suivi/SuiviShell";
import { suiviApi } from "@/lib/suivi/api";
import { useSuiviAuth } from "@/lib/suivi/auth";
import { BU_ECRANS, chantiersDeBu, logoBu, texteCompte, type DetailBu } from "@/lib/suivi/bu";
import { dueText } from "@/lib/suivi/dates";
import { avancement, prochaineTache } from "@/lib/suivi/meteo";
import { useChantiers } from "@/lib/suivi/use-chantiers";

export const Route = createFileRoute("/suivi/bu/$id")({
  head: () => ({
    meta: [
      { title: "BU — MELIFERA Suivi Projets" },
      {
        name: "description",
        content: "Détail d'une BU : responsable, objectifs et leur météo, chantiers.",
      },
      { property: "og:title", content: "BU — MELIFERA Suivi Projets" },
      { property: "og:description", content: "Détail d'une BU de Melifera." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  // La CEO et le Président ; le responsable de la BU (directeur) pour ses objectifs.
  component: () => (
    <RequireSuivi role={["dg", "president", "directeur"]}>
      <PageBu />
    </RequireSuivi>
  ),
});

function PageBu() {
  const { id } = Route.useParams();
  const navigate = useNavigate();
  const { role } = useSuiviAuth();
  const [data, setData] = useState<DetailBu | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const { chantiers } = useChantiers();

  const charger = useCallback(async () => {
    try {
      setData(await suiviApi.buDetail(id));
      setErr(null);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }, [id]);

  useEffect(() => {
    // La Production a déjà ses écrans complets : on y va directement.
    if (id === "production" && (role === "dg" || role === "president")) {
      void navigate({ to: "/suivi/production", replace: true });
      return;
    }
    setData(null);
    void charger();
  }, [id, role, navigate, charger]);

  const back =
    role === "dg" || role === "president"
      ? { to: "/suivi/bu", label: "Vue d'ensemble des BU" }
      : undefined;

  if (err)
    return (
      <SuiviShell back={back}>
        <p className="rounded-2xl border border-border bg-card p-6">
          Impossible de charger la BU : {err}
        </p>
      </SuiviShell>
    );
  if (!data)
    return (
      <SuiviShell back={back}>
        <p className="text-muted-foreground">Chargement…</p>
      </SuiviShell>
    );

  const { bu, droits } = data;
  const r = bu.responsable;
  const ecrans = droits.vue_ensemble ? (BU_ECRANS[bu.id] ?? []) : [];
  const ch = chantiers ? chantiersDeBu(bu, chantiers) : null;

  return (
    <SuiviShell back={back}>
      <img
        src={logoBu(bu.id).src}
        alt={logoBu(bu.id).alt}
        width={logoBu(bu.id).w}
        height={logoBu(bu.id).h}
        className={bu.id === "mflow" ? "mb-2 h-16 w-auto" : "mb-3 h-7 w-auto"}
      />
      <p className="text-xs font-bold tracking-wider text-muted-foreground uppercase">BU</p>
      <h1 className="text-[30px] font-extrabold md:text-[34px]">{bu.nom}</h1>
      <p className="mt-1 max-w-3xl">{bu.description}</p>

      <section className="mt-4 flex items-center gap-3 rounded-2xl border border-border bg-card p-4">
        <span className="flex size-11 flex-none items-center justify-center rounded-full bg-forest-soft text-forest">
          <UserRound className="size-5" />
        </span>
        <div className="min-w-0">
          <p className="text-xs font-bold tracking-wider text-muted-foreground uppercase">
            Responsable
          </p>
          <p className="font-extrabold">{r?.nom ?? "À désigner"}</p>
          {r ? (
            <p className="text-sm text-muted-foreground">
              {r.fonction}
              {r.compte_actif ? "" : " · compte pas encore activé (aucune connexion)"}
            </p>
          ) : null}
        </div>
      </section>

      {data.objectifs.length || droits.modifier ? (
        <ObjectifsBu
          buId={bu.id}
          objectifs={data.objectifs}
          modifier={droits.modifier}
          onChange={charger}
        />
      ) : null}

      {ecrans.length ? (
        <section className="mt-6">
          <h2 className="mb-3 text-lg font-extrabold">Tableaux de la BU</h2>
          <div className="grid gap-3 md:grid-cols-2">
            {ecrans.map((e) => (
              <Link
                key={e.to}
                to={e.to}
                className="flex min-h-[64px] items-center gap-3 rounded-2xl border border-border bg-card p-4 hover:border-forest"
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-extrabold">{e.label}</span>
                  <span className="block text-sm text-muted-foreground">{e.texte}</span>
                </span>
                <ChevronRight className="size-5 text-muted-foreground" />
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      {droits.vue_ensemble ? (
        <section className="mt-6">
          <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="text-lg font-extrabold">Chantiers</h2>
              <p className="text-sm text-muted-foreground">
                {ch ? texteCompte(ch) : "Chargement…"}
              </p>
            </div>
            {role === "dg" ? (
              <Link
                to="/suivi/nouveau-chantier"
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-forest px-4 text-sm font-bold text-white hover:bg-forest-dark"
              >
                <Plus className="size-4" /> Nouveau chantier
              </Link>
            ) : null}
          </div>
          <div className="flex flex-col gap-3" data-testid="chantiers-bu">
            {ch?.chantiers.map(({ c, w }, i) => {
              const av = avancement(c);
              const next = prochaineTache(c);
              return (
                <Link
                  key={c.id}
                  to="/suivi/chantiers/$id"
                  params={{ id: c.id }}
                  className="flex items-center gap-4 rounded-2xl border border-border bg-card p-4 hover:border-forest"
                >
                  <MeteoBadge meteo={w} size={52} delay={i * 0.1} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-extrabold">{c.nom}</span>
                    <span className="block text-sm text-muted-foreground">{w.phrase}</span>
                    <span className="mt-1.5 flex items-center gap-2 text-xs font-bold">
                      <span className="h-2 w-28 overflow-hidden rounded-full bg-muted">
                        <span className="block h-full bg-forest" style={{ width: `${av.pct}%` }} />
                      </span>
                      {av.done}/{av.total} tâches validées
                      {next ? ` · prochaine : ${dueText(next.echeance)}` : ""}
                    </span>
                  </span>
                  <ChevronRight className="size-5 flex-none text-muted-foreground" />
                </Link>
              );
            })}
          </div>
        </section>
      ) : null}
    </SuiviShell>
  );
}
