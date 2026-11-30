import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ChevronRight, Info, Radio, TriangleAlert, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { DirectionTabs } from "@/components/suivi/DirectionTabs";
import { DonutMeteo } from "@/components/suivi/DonutMeteo";
import { MeteoBadge, MeteoScene, METEO_TEXT } from "@/components/suivi/Meteo";
import { RequireSuivi, SuiviShell } from "@/components/suivi/SuiviShell";
import { dueText, fmtDateTime, fmtDay, isoDay } from "@/lib/suivi/dates";
import type { MeteoCle } from "@/lib/suivi/meteo";
import {
  couverture,
  explicationChef,
  fmtScore,
  METEO_CHEFS_CONFIG,
  meteoDeNiveau,
  meteoParActivite,
  totalParMeteo,
  NIVEAU_LABEL,
  SEGMENT_LABEL,
  SEGMENTS,
  seuilTexte,
  syntheseMeteo,
  type AlerteCritique,
  type ChefMeteo,
  type SyntheseMeteo,
} from "@/lib/suivi/meteo-chefs";
import { useChantiers } from "@/lib/suivi/use-chantiers";
import { cn } from "@/lib/utils";

type Search = {
  chef?: string | undefined;
  activite?: string | undefined;
  meteo?: MeteoCle | undefined;
  vue?: "critiques" | undefined;
};

const CLES: MeteoCle[] = ["vert", "orange", "rouge", "gris"];

export const Route = createFileRoute("/suivi/meteo-chefs")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    chef: typeof s["chef"] === "string" && s["chef"] ? s["chef"] : undefined,
    activite: typeof s["activite"] === "string" && s["activite"] ? s["activite"] : undefined,
    meteo: CLES.includes(s["meteo"] as MeteoCle) ? (s["meteo"] as MeteoCle) : undefined,
    vue: s["vue"] === "critiques" ? "critiques" : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Météo des chefs de chantier — MELIFERA Suivi Projets" },
      {
        name: "description",
        content:
          "Chez quel chef de chantier la direction doit-elle intervenir aujourd'hui, et pourquoi.",
      },
      { property: "og:title", content: "Météo des chefs de chantier — MELIFERA Suivi Projets" },
      {
        property: "og:description",
        content:
          "Chez quel chef de chantier la direction doit-elle intervenir aujourd'hui, et pourquoi.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <RequireSuivi role={["dg", "president"]}>
      <MeteoChefs />
    </RequireSuivi>
  ),
});

const SEG_BG: Record<MeteoCle, string> = {
  vert: "bg-wx-ok text-white",
  orange: "bg-wx-warn text-white",
  rouge: "bg-wx-bad text-white",
  gris: "bg-wx-gray-bg text-wx-gray",
};
const SEG_CHIP: Record<MeteoCle, string> = {
  vert: "border-wx-ok/40 bg-wx-ok-bg text-wx-ok",
  orange: "border-wx-warn/40 bg-wx-warn-bg text-wx-warn",
  rouge: "border-wx-bad/40 bg-wx-bad-bg text-wx-bad",
  gris: "border-wx-gray/40 bg-wx-gray-bg text-wx-gray",
};

const chefKey = (id: string | null) => id ?? "aucun";
const pluriel = (n: number, s: string, p = `${s}s`) => `${n} ${n > 1 ? p : s}`;
const heure = (d: Date) =>
  d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

function MeteoChefs() {
  const { chantiers, error, updatedAt, now } = useChantiers();
  const search = Route.useSearch();
  const s = chantiers ? syntheseMeteo(chantiers, now) : null;

  return (
    <SuiviShell>
      <DirectionTabs />
      <div className="mb-4">
        <h1 className="text-[26px] leading-tight font-extrabold md:text-[30px]">
          Météo des chefs de chantier
        </h1>
        <p className="text-muted-foreground">
          Chez quel chef de chantier intervenir aujourd'hui, et pourquoi.
        </p>
      </div>
      {error ? <p className="mb-4 rounded-xl bg-wx-bad-bg p-3 text-wx-bad">{error}</p> : null}
      {!s ? (
        <p className="text-muted-foreground">Chargement…</p>
      ) : (
        <>
          <VueEnsemble s={s} updatedAt={updatedAt} />
          <Activites s={s} />
          <Selection s={s} search={search} />
          <Diagramme s={s} />
          <Convention />
        </>
      )}
    </SuiviShell>
  );
}

function VueEnsemble({ s, updatedAt }: { s: SyntheseMeteo; updatedAt: Date | null }) {
  const [open, setOpen] = useState(false);
  const w = meteoDeNiveau(s.niveau);
  const premier = s.chefs.find((c) => c.alertes.length > 0);
  const scores = s.chefs.filter((c) => c.id !== null && c.score !== null);
  return (
    <section
      className="mb-6 rounded-2xl border border-border bg-card p-4 md:p-5"
      data-testid="vue-ensemble"
    >
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:gap-6">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="flex items-center gap-3 rounded-2xl text-left"
          data-testid="meteo-globale"
        >
          <MeteoScene meteo={w} size={84} />
          <span>
            <span className="block text-xs font-bold tracking-wider text-muted-foreground uppercase">
              Météo globale
            </span>
            <span className={cn("block text-[22px] font-extrabold", METEO_TEXT[w.k])}>
              {NIVEAU_LABEL[s.niveau]}
            </span>
            <span className="flex items-center gap-1 text-sm">
              Score {fmtScore(s.score)}
              {s.score !== null ? " / 100" : ""}
              <Info className="size-3.5 text-muted-foreground" aria-hidden />
            </span>
          </span>
        </button>
        <dl className="grid w-full grid-cols-2 gap-3 sm:grid-cols-4 md:flex-1">
          <Kpi label="Chefs pris en compte" value={String(s.nbChefs)} testid="nb-chefs" />
          <Kpi label="Chantiers actifs" value={String(s.nbChantiers)} testid="nb-chantiers" />
          <div className="rounded-xl bg-muted/40 p-3">
            <dt className="text-xs font-bold text-muted-foreground">Dernière actualisation</dt>
            <dd className="flex items-center gap-1.5 text-lg font-extrabold" data-testid="maj">
              {updatedAt ? heure(updatedAt) : "—"}
            </dd>
            <dd className="flex items-center gap-1 text-xs text-wx-ok">
              <Radio className="size-3" aria-hidden /> en direct
            </dd>
          </div>
          {s.alertes.length > 0 ? (
            <Link
              to="/suivi/meteo-chefs"
              search={{ vue: "critiques" }}
              className="rounded-xl border border-wx-bad/40 bg-wx-bad-bg p-3 text-wx-bad hover:border-wx-bad"
              data-testid="nb-critiques"
            >
              <span className="block text-xs font-bold">Critiques bloqués ou en retard</span>
              <span className="flex items-center gap-1 text-lg font-extrabold">
                {s.alertes.length} <ChevronRight className="size-4" />
              </span>
              <span className="text-xs font-semibold">Ouvrir les dossiers</span>
            </Link>
          ) : (
            <Kpi label="Critiques bloqués ou en retard" value="0" testid="nb-critiques" />
          )}
        </dl>
      </div>
      {open ? (
        <div
          className="mt-4 rounded-xl bg-forest-soft p-3 text-[14.5px]"
          data-testid="explication-globale"
        >
          {s.score === null ? (
            <p>Aucun chef n'a de chantier renseigné : la météo globale est à renseigner.</p>
          ) : (
            <p>
              Moyenne des scores de {pluriel(scores.length, "chef renseigné", "chefs renseignés")},
              chacun avec le même poids :{" "}
              {scores.map((c) => `${c.nom} ${fmtScore(c.score)}`).join(" · ")} ={" "}
              <b>{fmtScore(s.score)}</b>, soit {NIVEAU_LABEL[s.niveau]} ({seuilTexte(s.niveau)}).
              {s.nbChefs > scores.length
                ? ` ${pluriel(s.nbChefs - scores.length, "chef")} sans chantier renseigné exclu${s.nbChefs - scores.length > 1 ? "s" : ""}.`
                : ""}
            </p>
          )}
        </div>
      ) : null}
      <p className="mt-4 border-t border-border pt-3 text-[15px]" data-testid="priorite">
        {premier ? (
          <>
            <b>Priorité du jour : {premier.nom}</b> —{" "}
            {pluriel(premier.alertes.length, "chantier critique", "chantiers critiques")} (
            {premier.alertes.map((a) => `${a.chantier} : ${a.statut.toLowerCase()}`).join(" ; ")}).
          </>
        ) : s.chefs.some((c) => c.id !== null && c.score !== null) ? (
          <>
            Aucun chantier critique bloqué ou en retard. Score le plus bas :{" "}
            <b>
              {s.chefs.find((c) => c.id !== null && c.score !== null)!.nom} (
              {fmtScore(s.chefs.find((c) => c.id !== null && c.score !== null)!.score)})
            </b>
            .
          </>
        ) : (
          "Aucun chantier renseigné pour le moment."
        )}
      </p>
    </section>
  );
}

const CHIP_PART: Record<MeteoCle, string> = {
  vert: "border-wx-ok/40 bg-wx-ok-bg text-wx-ok",
  orange: "border-wx-warn/40 bg-wx-warn-bg text-wx-warn",
  rouge: "border-wx-bad/40 bg-wx-bad-bg text-wx-bad",
  gris: "border-wx-gray/40 bg-wx-gray-bg text-wx-gray",
};

/** Grand cercle de toutes les météos, puis un cercle par activité. */
function Activites({ s }: { s: SyntheseMeteo }) {
  const navigate = useNavigate();
  const acts = meteoParActivite(s);
  const total = totalParMeteo(s);
  const wg = meteoDeNiveau(s.niveau);
  const ouvrir = (search: Search) => void navigate({ to: "/suivi/meteo-chefs", search });
  return (
    <section className="mb-6" data-testid="meteo-activites">
      <h2 className="mb-1 text-lg font-extrabold">Météo par activité</h2>
      <p className="mb-3 text-sm text-muted-foreground">
        Touchez une part du cercle pour ouvrir ces chantiers, ou une activité pour tous ses
        chantiers.
      </p>
      <div className="grid gap-4 lg:grid-cols-[minmax(320px,400px)_minmax(0,1fr)]">
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-border bg-card p-4">
          <p className="self-start text-xs font-bold tracking-wider text-muted-foreground uppercase">
            Tous les chantiers actifs
          </p>
          <DonutMeteo
            counts={total}
            size={280}
            epaisseur={34}
            libelle="Répartition de tous les chantiers par météo"
            onSegment={(k) => ouvrir({ meteo: k })}
            testid="donut-global"
            centre={
              <>
                <MeteoScene meteo={wg} size={104} />
                <span className={cn("mt-1 text-xl font-extrabold", METEO_TEXT[wg.k])}>
                  {NIVEAU_LABEL[s.niveau]}
                </span>
                <span className="text-sm font-semibold">{pluriel(s.nbChantiers, "chantier")}</span>
              </>
            }
          />
          <PartsChips counts={total} lien={(k) => ({ meteo: k })} />
        </div>
        <ul className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 xl:grid-cols-3">
          {acts.map((a, i) => {
            const w = meteoDeNiveau(a.niveau);
            return (
              <li
                key={a.id}
                className={cn(
                  "flex flex-col items-center gap-2 rounded-2xl border bg-card p-3 text-center",
                  a.alertes.length ? "border-wx-bad/50" : "border-border",
                )}
                data-testid="activite"
                data-activite={a.id}
              >
                <Link
                  to="/suivi/meteo-chefs"
                  search={{ activite: a.id }}
                  className="min-h-[44px] font-extrabold hover:underline"
                  data-testid="activite-nom"
                >
                  {a.nom}
                </Link>
                <DonutMeteo
                  counts={a.counts}
                  size={170}
                  epaisseur={22}
                  libelle={`Météo de l'activité ${a.nom}`}
                  onSegment={(k) => ouvrir({ activite: a.id, meteo: k })}
                  testid={`donut-${a.id}`}
                  centre={
                    <Link
                      to="/suivi/meteo-chefs"
                      search={{ activite: a.id }}
                      aria-label={`${a.nom} : ${NIVEAU_LABEL[a.niveau]}. Ouvrir ses chantiers.`}
                      className="flex flex-col items-center"
                    >
                      <MeteoScene meteo={w} size={76} delay={-((i * 0.87) % 5)} />
                      <span className={cn("mt-0.5 text-sm font-extrabold", METEO_TEXT[w.k])}>
                        {NIVEAU_LABEL[a.niveau]}
                      </span>
                    </Link>
                  }
                />
                <p className="text-[13px] text-muted-foreground" data-testid="activite-score">
                  {a.score !== null ? `Score ${fmtScore(a.score)} · ` : ""}
                  {a.renseignes === 0 ? "À renseigner" : couverture(a.renseignes, a.total)}
                </p>
                {a.alertes.length ? (
                  <Link
                    to="/suivi/meteo-chefs"
                    search={{ activite: a.id, meteo: "rouge" }}
                    className="flex min-h-[36px] items-center gap-1.5 rounded-full border border-wx-bad/40 bg-wx-bad-bg px-3 text-[13px] font-extrabold text-wx-bad"
                  >
                    <TriangleAlert className="size-3.5" />
                    {pluriel(a.alertes.length, "chantier critique", "chantiers critiques")}
                  </Link>
                ) : null}
                <PartsChips
                  counts={a.counts}
                  lien={(k) => ({ activite: a.id, meteo: k })}
                  compact
                />
              </li>
            );
          })}
        </ul>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        L'activité d'un chantier est déduite de son nom (engraissement, abattoir, boucherie…) en
        attendant un champ « activité » sur la fiche chantier.
      </p>
    </section>
  );
}

function PartsChips({
  counts,
  lien,
  compact,
}: {
  counts: Record<MeteoCle, number>;
  lien: (k: MeteoCle) => Search;
  compact?: boolean;
}) {
  return (
    <div className="flex flex-wrap justify-center gap-1.5">
      {SEGMENTS.filter((k) => counts[k] > 0 || !compact).map((k) =>
        counts[k] > 0 ? (
          <Link
            key={k}
            to="/suivi/meteo-chefs"
            search={lien(k)}
            className={cn(
              "inline-flex min-h-[36px] items-center rounded-full border px-3 text-[13px] font-bold",
              CHIP_PART[k],
            )}
          >
            {counts[k]} {SEGMENT_LABEL[k].toLowerCase()}
          </Link>
        ) : (
          <span
            key={k}
            className="inline-flex min-h-[36px] items-center rounded-full border border-dashed border-border px-3 text-[13px] text-muted-foreground"
          >
            0 {SEGMENT_LABEL[k].toLowerCase()}
          </span>
        ),
      )}
    </div>
  );
}

function Kpi({ label, value, testid }: { label: string; value: string; testid: string }) {
  return (
    <div className="rounded-xl bg-muted/40 p-3">
      <dt className="text-xs font-bold text-muted-foreground">{label}</dt>
      <dd className="text-lg font-extrabold" data-testid={testid}>
        {value}
      </dd>
    </div>
  );
}

/** Dossiers ouverts par un clic sur un segment ou sur le nombre de critiques. */
function Selection({ s, search }: { s: SyntheseMeteo; search: Search }) {
  const ref = useRef<HTMLElement>(null);
  const key = `${search.vue ?? ""}|${search.chef ?? ""}|${search.activite ?? ""}|${search.meteo ?? ""}`;
  useEffect(() => {
    if (key !== "|||") ref.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [key]);

  let titre: string;
  let rows: {
    id: string;
    nom: string;
    w: ReturnType<typeof meteoDeNiveau>;
    detail: string;
    alerte: AlerteCritique | null;
    chef: string;
  }[];
  if (search.vue === "critiques") {
    titre = `Chantiers critiques bloqués ou en retard (${s.alertes.length})`;
    rows = s.chefs.flatMap((c) =>
      c.chantiers
        .filter((x) => x.alerte)
        .map((x) => ({
          id: x.c.id,
          nom: x.c.nom,
          w: x.w,
          detail: "",
          alerte: x.alerte,
          chef: c.nom,
        })),
    );
  } else if (search.chef && !search.meteo) {
    const chef = s.chefs.find((c) => chefKey(c.id) === search.chef);
    if (!chef) return null;
    return (
      <section
        ref={ref}
        className="mb-6 scroll-mt-20 rounded-2xl border-2 border-forest bg-card p-4"
        data-testid="selection"
      >
        <FicheChef chef={chef} />
      </section>
    );
  } else if (search.activite) {
    const act = meteoParActivite(s).find((a) => a.id === search.activite);
    if (!act) return null;
    const list = search.meteo ? act.chantiers.filter((x) => x.w.k === search.meteo) : act.chantiers;
    titre = `${act.nom}${search.meteo ? ` · ${SEGMENT_LABEL[search.meteo]}` : ""} (${list.length})`;
    rows = list.map((x) => ({
      id: x.c.id,
      nom: x.c.nom,
      w: x.w,
      detail: detailChantier(x.w),
      alerte: x.alerte,
      chef: x.c.directeur.nom ?? "Sans chef désigné",
    }));
  } else if (!search.chef && search.meteo) {
    const k = search.meteo;
    const list = s.chefs.flatMap((c) => c.chantiers).filter((x) => x.w.k === k);
    titre = `Tous les chantiers · ${SEGMENT_LABEL[k]} (${list.length})`;
    rows = list.map((x) => ({
      id: x.c.id,
      nom: x.c.nom,
      w: x.w,
      detail: detailChantier(x.w),
      alerte: x.alerte,
      chef: x.c.directeur.nom ?? "Sans chef désigné",
    }));
  } else if (search.chef && search.meteo) {
    const chef = s.chefs.find((c) => chefKey(c.id) === search.chef);
    if (!chef) return null;
    const list = chef.chantiers.filter((x) => x.w.k === search.meteo);
    titre = `${chef.nom} · ${SEGMENT_LABEL[search.meteo]} (${list.length})`;
    rows = list.map((x) => ({
      id: x.c.id,
      nom: x.c.nom,
      w: x.w,
      detail: detailChantier(x.w),
      alerte: x.alerte,
      chef: chef.nom,
    }));
  } else {
    return null;
  }

  return (
    <section
      ref={ref}
      className="mb-6 scroll-mt-20 rounded-2xl border-2 border-forest bg-card p-4"
      data-testid="selection"
    >
      <div className="mb-3 flex items-start justify-between gap-3">
        <h2 className="text-lg font-extrabold" data-testid="selection-titre">
          {titre}
        </h2>
        <Link
          to="/suivi/meteo-chefs"
          search={{}}
          className="flex size-11 flex-none items-center justify-center rounded-xl border border-input"
          aria-label="Fermer la sélection"
        >
          <X className="size-5" />
        </Link>
      </div>
      {rows.length === 0 ? <p className="text-muted-foreground">Aucun chantier.</p> : null}
      <ul className="flex flex-col gap-2.5">
        {rows.map((r, i) => (
          <li key={r.id}>
            <Link
              to="/suivi/chantiers/$id"
              params={{ id: r.id }}
              className="flex items-start gap-3 rounded-xl border border-border p-3 hover:border-forest"
              data-testid="selection-chantier"
            >
              <MeteoBadge meteo={r.w} size={44} delay={-((i * 0.87) % 5)} />
              <span className="min-w-0 flex-1">
                <span className="block font-extrabold">{r.nom}</span>
                <span className="block text-sm text-muted-foreground">Chef : {r.chef}</span>
                {r.alerte ? (
                  <AlerteTexte a={r.alerte} />
                ) : (
                  <span className="mt-1 block text-[14.5px]">{r.detail}</span>
                )}
              </span>
              <ChevronRight className="mt-1 size-5 flex-none text-muted-foreground" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function detailChantier(w: ChefMeteo["chantiers"][number]["w"]): string {
  if (!w.blocage) return w.phrase;
  const suite =
    w.blocage.statut === "decide"
      ? "décidé, levée à confirmer"
      : `décision : ${dueText(w.blocage.echeance_decision).toLowerCase()}`;
  return `${w.blocage.cause} · ${suite}`;
}

function AlerteTexte({ a }: { a: AlerteCritique }) {
  return (
    <span className="mt-1 block text-[14.5px]">
      <span className="block font-bold text-wx-bad">{a.statut}</span>
      <span className="block">
        <b>Cause :</b> {a.cause}
      </span>
      <span className="block">
        <b>Action attendue :</b> {a.action}
      </span>
    </span>
  );
}

const TENABLE_TXT = { vert: "tenable", orange: "menacé", rouge: "bloqué" } as const;

/** Ce que le chef a à faire : ses chantiers, tâches, derniers points, blocages et actions. */
function FicheChef({ chef }: { chef: ChefMeteo }) {
  const w = meteoDeNiveau(chef.niveau);
  return (
    <div data-testid="fiche-chef">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <MeteoScene meteo={w} size={60} />
          <div>
            <h2 className="text-xl font-extrabold" data-testid="selection-titre">
              Ce que {chef.nom} a à faire
            </h2>
            <p className={cn("font-extrabold", METEO_TEXT[w.k])}>
              {NIVEAU_LABEL[chef.niveau]}
              {chef.score !== null ? (
                <span className="font-semibold text-ink"> · score {fmtScore(chef.score)}</span>
              ) : null}
            </p>
            <p className="text-sm text-muted-foreground">
              {pluriel(chef.total, "chantier actif", "chantiers actifs")} ·{" "}
              {chef.renseignes === 0 ? "À renseigner" : couverture(chef.renseignes, chef.total)}
            </p>
          </div>
        </div>
        <Link
          to="/suivi/meteo-chefs"
          search={{}}
          className="flex size-11 flex-none items-center justify-center rounded-xl border border-input"
          aria-label="Fermer la sélection"
        >
          <X className="size-5" />
        </Link>
      </div>
      <p
        className="mb-4 rounded-xl bg-forest-soft p-3 text-[14.5px]"
        data-testid="chef-explication"
      >
        {explicationChef(chef)}
      </p>
      <ul className="flex flex-col gap-3">
        {chef.chantiers.map(({ c, w: cw, alerte }, i) => {
          const blk = cw.blocage;
          const p = c.points[0];
          return (
            <li
              key={c.id}
              className={cn(
                "rounded-xl border p-3",
                alerte ? "border-wx-bad/50 bg-wx-bad-bg/30" : "border-border",
              )}
              data-testid="fiche-chef-chantier"
            >
              <div className="flex items-start gap-3">
                <MeteoBadge meteo={cw} size={44} delay={-((i * 0.87) % 5)} />
                <div className="min-w-0 flex-1">
                  <Link
                    to="/suivi/chantiers/$id"
                    params={{ id: c.id }}
                    className="flex items-center gap-1 font-extrabold hover:underline"
                  >
                    {c.nom} <ChevronRight className="size-4 flex-none" />
                  </Link>
                  {c.sites.length ? (
                    <p className="text-sm text-muted-foreground">{c.sites.join(", ")}</p>
                  ) : null}
                  {alerte ? <AlerteTexte a={alerte} /> : null}
                </div>
              </div>
              <h3 className="mt-3 text-xs font-bold tracking-wider text-muted-foreground uppercase">
                Grandes tâches
              </h3>
              <ul className="mt-1 divide-y divide-border" data-testid="fiche-chef-taches">
                {c.taches.map((t) => (
                  <li
                    key={t.id}
                    className="flex flex-wrap items-baseline justify-between gap-x-3 py-1.5 text-[14.5px]"
                  >
                    <span className="min-w-0">
                      <span className="font-semibold">{t.nom}</span>
                      {t.critique ? (
                        <span className="ml-1.5 rounded bg-wx-bad-bg px-1.5 text-xs font-bold text-wx-bad">
                          critique
                        </span>
                      ) : null}
                      {t.livrable ? (
                        <span className="block text-sm text-muted-foreground">{t.livrable}</span>
                      ) : null}
                    </span>
                    <span
                      className={cn(
                        "text-sm font-bold",
                        t.validee
                          ? "text-wx-ok"
                          : t.echeance < isoDay()
                            ? "text-wx-bad"
                            : "text-ink",
                      )}
                    >
                      {t.validee
                        ? "Livrable validé"
                        : `${t.avancement} % · échéance ${dueText(t.echeance).toLowerCase()}`}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="mt-2 grid gap-2 text-[14.5px] md:grid-cols-2">
                <p className="rounded-lg bg-muted/40 p-2">
                  <b>Dernier point :</b>{" "}
                  {p ? (
                    <>
                      {fmtDay(p.date)} par {p.auteur}, {TENABLE_TXT[p.tenable]}
                      {p.avance ? ` — ${p.avance}` : ""}
                      {p.bloque ? ` — ${p.bloque}` : ""}
                    </>
                  ) : (
                    "aucun point enregistré."
                  )}
                </p>
                <p className="rounded-lg bg-muted/40 p-2">
                  <b>Blocage :</b>{" "}
                  {blk
                    ? `${blk.cause} · ${
                        blk.statut === "decide"
                          ? `décidé (« ${blk.decision ?? ""} »), levée à confirmer par ${chef.nom}`
                          : `décision attendue de la DG : ${blk.decision_attendue} (${dueText(blk.echeance_decision).toLowerCase()})`
                      }`
                    : "aucun blocage ouvert."}
                </p>
              </div>
              {c.journal.length ? (
                <details className="mt-2 text-[14px]">
                  <summary className="cursor-pointer font-semibold text-forest">
                    Dernières actions ({Math.min(c.journal.length, 5)})
                  </summary>
                  <ul className="mt-1 flex flex-col gap-1">
                    {c.journal.slice(0, 5).map((j, n) => (
                      <li key={n}>
                        <span className="text-muted-foreground">{fmtDateTime(j.at)}</span> ·{" "}
                        {j.texte}
                        {j.auteur ? ` (${j.auteur})` : ""}
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Diagramme({ s }: { s: SyntheseMeteo }) {
  return (
    <section className="mb-6">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-extrabold">
            <span className="relative flex size-2.5" aria-hidden>
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-wx-ok opacity-60" />
              <span className="relative inline-flex size-2.5 rounded-full bg-wx-ok" />
            </span>
            Diagramme en direct des chefs de chantier
          </h2>
          <p className="text-sm text-muted-foreground">
            Touchez un chef pour voir ce qu'il a à faire, ou un segment pour ouvrir ces chantiers.
          </p>
        </div>
        <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs font-semibold text-muted-foreground">
          {SEGMENTS.map((k) => (
            <li key={k} className="flex items-center gap-1.5">
              <span
                className={cn("inline-block size-3 rounded-sm border border-black/5", SEG_BG[k])}
              />
              {SEGMENT_LABEL[k]}
            </li>
          ))}
        </ul>
      </div>
      {s.chefs.length === 0 ? (
        <p className="rounded-2xl border border-border bg-card p-5 text-muted-foreground">
          Aucun chantier actif avec un chef désigné.
        </p>
      ) : null}
      <ol className="flex flex-col gap-3" data-testid="diagramme">
        {s.chefs.map((c, i) => (
          <LigneChef key={chefKey(c.id)} chef={c} i={i} />
        ))}
      </ol>
    </section>
  );
}

function LigneChef({ chef, i }: { chef: ChefMeteo; i: number }) {
  const w = meteoDeNiveau(chef.niveau);
  const key = chefKey(chef.id);
  return (
    <li
      className={cn(
        "rounded-2xl border bg-card p-3.5 md:p-4",
        chef.alertes.length ? "border-wx-bad/50" : "border-border",
      )}
      data-testid="ligne-chef"
      data-chef={chef.nom}
    >
      <div className="flex flex-col gap-3 md:grid md:grid-cols-[minmax(220px,300px)_minmax(0,1fr)] md:items-center md:gap-5">
        <Link
          to="/suivi/meteo-chefs"
          search={{ chef: key }}
          aria-label={`${chef.nom} : ${NIVEAU_LABEL[chef.niveau]}, score ${fmtScore(chef.score)}. Voir ce qu'il a à faire.`}
          className="group flex min-h-[44px] items-center gap-3 rounded-xl text-left"
          data-testid="chef-meteo"
        >
          <MeteoScene meteo={w} size={52} delay={-((i * 0.87) % 5)} />
          <span className="min-w-0">
            <span className="block font-extrabold" data-testid="chef-nom">
              {chef.nom}
            </span>
            <span
              className={cn("block text-sm font-extrabold", METEO_TEXT[w.k])}
              data-testid="chef-niveau"
            >
              {NIVEAU_LABEL[chef.niveau]}
              {chef.score !== null ? (
                <span className="font-semibold text-ink">
                  {" "}
                  · score <span data-testid="chef-score">{fmtScore(chef.score)}</span>
                </span>
              ) : null}
            </span>
            <span className="block text-[13px] text-muted-foreground" data-testid="chef-couverture">
              {pluriel(chef.total, "chantier")} ·{" "}
              {chef.renseignes === 0 ? "À renseigner" : couverture(chef.renseignes, chef.total)}
            </span>
            <span className="mt-0.5 flex items-center text-[13px] font-bold text-forest group-hover:underline">
              Voir ce qu'il a à faire <ChevronRight className="size-4" />
            </span>
          </span>
        </Link>

        <div>
          <div
            className="flex h-14 w-full gap-[3px] overflow-hidden rounded-xl"
            role="group"
            aria-label={`Répartition des chantiers de ${chef.nom}`}
          >
            {SEGMENTS.filter((k) => chef.counts[k] > 0).map((k) => (
              <Link
                key={k}
                to="/suivi/meteo-chefs"
                search={{ chef: key, meteo: k }}
                className={cn(
                  "flex min-w-[44px] items-center justify-center text-base font-extrabold transition-[flex-grow] duration-500 hover:brightness-110",
                  SEG_BG[k],
                )}
                style={{ flexGrow: chef.counts[k], flexBasis: 0 }}
                aria-label={`${chef.nom} : ${pluriel(chef.counts[k], "chantier")} ${SEGMENT_LABEL[k].toLowerCase()}`}
                data-testid={`segment-${k}`}
              >
                {chef.counts[k]}
              </Link>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {SEGMENTS.map((k) =>
              chef.counts[k] > 0 ? (
                <Link
                  key={k}
                  to="/suivi/meteo-chefs"
                  search={{ chef: key, meteo: k }}
                  className={cn(
                    "inline-flex min-h-[36px] items-center rounded-full border px-3 text-[13px] font-bold",
                    SEG_CHIP[k],
                  )}
                  data-testid={`compte-${k}`}
                >
                  {chef.counts[k]} {SEGMENT_LABEL[k].toLowerCase()}
                </Link>
              ) : (
                <span
                  key={k}
                  className="inline-flex min-h-[36px] items-center rounded-full border border-dashed border-border px-3 text-[13px] text-muted-foreground"
                >
                  0 {SEGMENT_LABEL[k].toLowerCase()}
                </span>
              ),
            )}
          </div>
        </div>
      </div>

      {chef.alertes.length > 0 ? (
        <div
          className="mt-3 rounded-xl border border-wx-bad/40 border-l-4 border-l-wx-bad bg-wx-bad-bg/60 p-3"
          data-testid="alerte-critique"
        >
          <p className="flex items-center gap-2 font-extrabold text-wx-bad">
            <TriangleAlert className="size-4" />
            {pluriel(chef.alertes.length, "chantier critique", "chantiers critiques")}
          </p>
          <ul className="mt-1 flex flex-col gap-2">
            {chef.alertes.map((a) => (
              <li key={a.chantierId}>
                <Link
                  to="/suivi/chantiers/$id"
                  params={{ id: a.chantierId }}
                  className="block rounded-lg hover:underline"
                >
                  <span className="block font-bold">{a.chantier}</span>
                  <AlerteTexte a={a} />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </li>
  );
}

function Convention() {
  const { points, seuils } = METEO_CHEFS_CONFIG;
  return (
    <details className="mb-8 rounded-2xl border border-border bg-card p-4" data-testid="convention">
      <summary className="min-h-[28px] cursor-pointer font-extrabold">
        Comment est calculée la météo ?
      </summary>
      <div className="mt-3 flex flex-col gap-2 text-[14.5px]">
        <p>
          Chaque chantier garde la météo de sa fiche. Pour le pilote, elle vaut un score :{" "}
          <b>dans les délais = {points.vert}</b>, <b>à risque = {points.orange}</b>,{" "}
          <b>bloqué ou en retard = {points.rouge}</b>.
        </p>
        <p>
          <b>Score d'un chef</b> : moyenne de ses chantiers actifs renseignés. Un chantier « à
          renseigner » (gris) reste visible dans sa barre mais n'entre pas dans la moyenne ; la
          couverture indique combien de chantiers ont été comptés. Sans aucun chantier renseigné, le
          chef est « À renseigner ». Un chantier dont tous les livrables sont validés est terminé et
          n'est plus compté.
        </p>
        <p>
          <b>Météo globale</b> : moyenne des scores des chefs renseignés. Chaque chef a le même
          poids, quel que soit son nombre de chantiers.
        </p>
        <p>
          <b>Icône</b> : soleil à partir de {seuils.soleil}, éclaircie de {seuils.eclaircie} à moins
          de {seuils.soleil}, orage sous {seuils.eclaircie}.
        </p>
        <p>
          <b>Alerte critique</b> : affichée à part, quel que soit le score, dès qu'un chantier
          critique est rouge (bloqué ou en retard sur un livrable critique), avec la cause et
          l'action attendue. La météo décrit l'état des chantiers confiés au chef, y compris les
          blocages qui attendent une décision de la Direction générale.
        </p>
        <p className="text-muted-foreground">
          Ces valeurs sont une convention de départ, réglable après le pilote.
        </p>
      </div>
    </details>
  );
}
