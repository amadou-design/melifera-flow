import { createFileRoute, Link } from "@tanstack/react-router";
import { AlertTriangle, BookOpen, ChevronRight, TrendingDown } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { EffectifsDirect } from "@/components/suivi/EffectifsDirect";
import Etable1, { type BovinEtable } from "@/components/suivi/Etable1";
import { CourbeConsoCategories, CourbeCroissanceCategories } from "@/components/suivi/ElevageUi";
import { ProductionTabs } from "@/components/suivi/ProductionTabs";
import { RequireSuivi, SuiviShell } from "@/components/suivi/SuiviShell";
import { suiviApi } from "@/lib/suivi/api";
import { fmtDateTime, fmtDay, fmtKg } from "@/lib/suivi/dates";
import {
  bovinsEtableRegistre,
  CATEGORIE_COULEUR,
  CATEGORIE_LABEL,
  CATEGORIE_PLURIEL,
  CATEGORIES,
  estPese,
  fmtGmq,
  fmtIc,
  icPertinent,
  LECTURE_ROLES,
  nomAnimal,
  type AnimalSynthese,
  type Categorie,
  type ElevageJournal,
  type ElevageSynthese,
} from "@/lib/suivi/elevage";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/suivi/elevage/synthese")({
  head: () => ({
    meta: [
      { title: "Élevage — MELIFERA Suivi Projets" },
      {
        name: "description",
        content: "Consommation, gain de poids et courbes par catégorie d'animaux.",
      },
      { property: "og:title", content: "Élevage — MELIFERA Suivi Projets" },
      { property: "og:description", content: "Consommation et croissance des animaux." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <RequireSuivi role={LECTURE_ROLES}>
      <Synthese />
    </RequireSuivi>
  ),
});

const PERIODES = [7, 30, 90] as const;
const kgj = (n: number | null | undefined) =>
  n === null || n === undefined
    ? "—"
    : `${Number(n).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} kg/j`;

function Synthese() {
  const [jours, setJours] = useState<number>(30);
  const [data, setData] = useState<ElevageSynthese | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [filtre, setFiltre] = useState<Categorie | "tous">("tous");
  const [tout, setTout] = useState(false);

  useEffect(() => {
    let alive = true;
    setErr(null);
    suiviApi
      .elevageSynthese(jours)
      .then((d) => alive && setData(d))
      .catch((e: unknown) => alive && setErr(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
    };
  }, [jours]);

  const presentes = useMemo(
    () =>
      CATEGORIES.filter((c) => data?.categories.some((k) => k.categorie === c && k.effectif > 0)),
    [data],
  );
  const pesees = useMemo(() => presentes.filter(estPese), [presentes]);
  const alertes = useMemo(() => {
    const a = (data?.animaux ?? []).filter((x) => estPese(x.categorie));
    return {
      perte: a.filter((x) => (x.indicateurs.gmq_recent ?? 0) < 0),
      sansPesee: a.filter(
        (x) =>
          !x.indicateurs.derniere_pesee ||
          Date.now() - Date.parse(x.indicateurs.derniere_pesee) > 30 * 86_400_000,
      ),
      nonNourris: a.filter((x) => x.indicateurs.jours_nourris_7j === 0),
    };
  }, [data]);
  // Les animaux à surveiller d'abord (perte de poids, puis pas de pesée récente).
  const animaux = useMemo(() => {
    const rang = (x: AnimalSynthese) =>
      !estPese(x.categorie)
        ? 2
        : (x.indicateurs.gmq_recent ?? 0) < 0
          ? 0
          : !x.indicateurs.derniere_pesee ||
              Date.now() - Date.parse(x.indicateurs.derniere_pesee) > 30 * 86_400_000
            ? 1
            : 2;
    return (data?.animaux ?? [])
      .filter((x) => filtre === "tous" || x.categorie === filtre)
      .sort((a, b) => rang(a) - rang(b));
  }, [data, filtre]);
  const visibles = tout ? animaux : animaux.slice(0, 15);
  const totalAliments = (data?.aliments ?? []).reduce((s, a) => s + a.kg, 0);

  return (
    <SuiviShell>
      <ProductionTabs />
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex-1">
          <h1 className="text-2xl font-extrabold md:text-[28px]">
            Élevage : alimentation et croissance
          </h1>
          <p className="text-muted-foreground">
            Ce que mangent les animaux chaque jour et s'ils prennent du poids entre deux pesées.
          </p>
        </div>
        <div
          className="flex gap-1 rounded-xl border border-border bg-card p-1"
          role="group"
          aria-label="Période"
        >
          {PERIODES.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setJours(p)}
              aria-pressed={jours === p}
              className={cn(
                "min-h-[40px] rounded-lg px-3 text-sm font-bold",
                jours === p ? "bg-forest text-white" : "text-muted-foreground hover:bg-muted",
              )}
            >
              {p} jours
            </button>
          ))}
        </div>
      </div>

      <EffectifsDirect />

      <section className="mt-4" aria-label="Plan de l'étable 1">
        <div className="overflow-hidden rounded-2xl border border-border bg-card">
          <EtableRegistre />
        </div>
      </section>

      {err ? <p className="mt-4 text-wx-bad">Impossible de charger le suivi : {err}</p> : null}
      {!data && !err ? <p className="mt-4 text-muted-foreground">Chargement…</p> : null}

      {data ? (
        <>
          <p className="mt-2 text-xs text-muted-foreground">
            Du {fmtDay(data.du)} au {fmtDay(data.au)} · {data.saisies.aujourdhui} saisie
            {data.saisies.aujourdhui > 1 ? "s" : ""} d'aliment aujourd'hui
            {data.saisies.derniere
              ? ` · dernière le ${fmtDateTime(data.saisies.derniere)}`
              : ""} ·{" "}
            <Link
              to="/suivi/elevage/registre"
              className="inline-flex items-center gap-1 font-bold text-forest"
            >
              <BookOpen className="size-3.5" /> Registre
            </Link>
          </p>

          {data.animaux.length === 0 ? (
            <p className="mt-5 rounded-2xl border border-border bg-card p-6">
              Aucun animal dans le registre pour l'instant. Le responsable de l'élevage les ajoute
              depuis le{" "}
              <Link to="/suivi/elevage/registre" className="font-bold text-forest underline">
                registre
              </Link>
              .
            </p>
          ) : null}

          <section className="mt-5 grid gap-3 md:grid-cols-3">
            {data.categories.map((k) => (
              <article
                key={k.categorie}
                className="rounded-2xl border border-border bg-card p-4"
                data-testid={`cat-${k.categorie}`}
              >
                <h2 className="flex items-center gap-2 font-extrabold">
                  <span
                    className="size-3 rounded-full"
                    style={{ background: CATEGORIE_COULEUR[k.categorie] }}
                  />
                  {CATEGORIE_PLURIEL[k.categorie]}
                  <span className="ml-auto text-2xl">{k.effectif}</span>
                </h2>
                <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
                  <div>
                    <dt className="text-muted-foreground">Mange par tête</dt>
                    <dd className="text-lg font-extrabold">{kgj(k.conso_tete_jour)}</dd>
                  </div>
                  {estPese(k.categorie) ? (
                    <>
                      <div>
                        <dt className="text-muted-foreground">Gain de poids (GMQ)</dt>
                        <dd
                          className={cn(
                            "text-lg font-extrabold",
                            (k.gmq_moyen ?? 0) < 0 && "text-wx-bad",
                          )}
                        >
                          {fmtGmq(k.gmq_moyen)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Poids moyen</dt>
                        <dd className="font-bold">{fmtKg(k.poids_moyen)}</dd>
                      </div>
                    </>
                  ) : (
                    <div>
                      <dt className="text-muted-foreground">Pesée</dt>
                      <dd className="font-bold">Non pesées</dd>
                    </div>
                  )}
                  <div>
                    <dt className="text-muted-foreground">Indice de conso.</dt>
                    <dd className="font-bold">
                      {icPertinent(k.categorie) ? fmtIc(k.ic_moyen) : "—"}
                    </dd>
                  </div>
                  <div className="col-span-2">
                    <dt className="text-muted-foreground">Total mangé sur {data.jours} jours</dt>
                    <dd className="font-bold">{fmtKg(k.conso_periode)}</dd>
                  </div>
                </dl>
                {(estPese(k.categorie) && (k.en_perte || k.sans_pesee_30j)) ||
                k.non_nourris_hier ? (
                  <p className="mt-3 flex items-start gap-1.5 rounded-xl bg-wx-warn-bg px-3 py-2 text-xs font-semibold text-wx-warn">
                    <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                    {[
                      estPese(k.categorie) && k.en_perte ? `${k.en_perte} en perte de poids` : "",
                      estPese(k.categorie) && k.sans_pesee_30j
                        ? `${k.sans_pesee_30j} sans pesée depuis 30 j`
                        : "",
                      k.non_nourris_hier ? `${k.non_nourris_hier} sans aliment saisi hier` : "",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                ) : null}
              </article>
            ))}
          </section>
          <p className="mt-2 text-xs text-muted-foreground">
            GMQ : gain moyen quotidien entre les pesées (grammes par jour). Indice de consommation :
            kilos d'aliment (poids brut, fourrage vert compris) pour 1 kg de poids gagné ; plus il
            est bas, mieux c'est. Il n'est pas calculé pour les vaches laitières (la production de
            lait n'est pas suivie).
          </p>

          {alertes.perte.length ? (
            <section className="mt-5 rounded-2xl border border-wx-bad/40 bg-wx-bad-bg p-4">
              <h2 className="flex items-center gap-2 font-extrabold text-wx-bad">
                <TrendingDown className="size-5" /> À regarder : perte de poids à la dernière pesée
              </h2>
              <div className="mt-2 flex flex-wrap gap-2">
                {alertes.perte.map((a) => (
                  <Link
                    key={a.id}
                    to="/suivi/elevage/animal/$id"
                    params={{ id: a.id }}
                    className="flex min-h-[44px] items-center gap-1 rounded-xl border border-wx-bad/40 bg-card px-3 text-sm font-bold"
                  >
                    {nomAnimal(a)} · {fmtGmq(a.indicateurs.gmq_recent)}
                  </Link>
                ))}
              </div>
            </section>
          ) : null}

          <JournalTablette />

          {presentes.length ? (
            <div className="mt-5 grid gap-5 lg:grid-cols-2">
              <section className="rounded-2xl border border-border bg-card p-4">
                <h2 className="font-extrabold">Courbe de consommation</h2>
                <p className="text-sm text-muted-foreground">
                  Aliment donné chaque jour, en kg, par catégorie.
                </p>
                <div className="mt-3">
                  <CourbeConsoCategories data={data.conso} categories={presentes} />
                </div>
              </section>
              <section className="rounded-2xl border border-border bg-card p-4">
                <h2 className="font-extrabold">Courbe de croissance</h2>
                <p className="text-sm text-muted-foreground">
                  Veaux et bœufs d'engraissement (les vaches laitières ne sont pas pesées) : kilos
                  gagnés en moyenne par tête depuis le {fmtDay(data.croissance[0]?.jour)}, semaine
                  après semaine.
                </p>
                <div className="mt-3">
                  {pesees.length ? (
                    <CourbeCroissanceCategories data={data.croissance} categories={pesees} />
                  ) : (
                    <p className="py-10 text-center text-muted-foreground">
                      Aucun veau ni bœuf d'engraissement au registre.
                    </p>
                  )}
                </div>
              </section>
            </div>
          ) : null}

          {data.aliments.length ? (
            <section className="mt-5 rounded-2xl border border-border bg-card p-4">
              <h2 className="font-extrabold">Aliments donnés sur {data.jours} jours</h2>
              <ul className="mt-3 space-y-2">
                {data.aliments.map((a) => (
                  <li
                    key={a.id}
                    className="grid grid-cols-[minmax(0,10rem)_1fr_auto] items-center gap-3 text-sm"
                  >
                    <span className="truncate font-semibold">{a.nom}</span>
                    <span className="h-3 rounded-full bg-forest-soft">
                      <span
                        className="block h-3 rounded-full bg-forest"
                        style={{ width: `${Math.max(2, (a.kg / totalAliments) * 100)}%` }}
                      />
                    </span>
                    <span className="text-right font-bold tabular-nums">{fmtKg(a.kg)}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {data.animaux.length ? (
            <section className="mt-5">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <h2 className="mr-auto text-lg font-extrabold">Chaque animal</h2>
                {(["tous", ...presentes] as const).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setFiltre(c)}
                    aria-pressed={filtre === c}
                    className={cn(
                      "min-h-[40px] rounded-full border px-3 text-sm font-bold",
                      filtre === c ? "border-forest bg-forest text-white" : "border-border bg-card",
                    )}
                  >
                    {c === "tous" ? "Tous" : CATEGORIE_PLURIEL[c]}
                  </button>
                ))}
              </div>
              <div className="overflow-x-auto rounded-2xl border border-border bg-card">
                <table className="w-full min-w-[720px] text-sm">
                  <thead className="text-left text-muted-foreground">
                    <tr>
                      {[
                        "Animal",
                        "Enclos",
                        "Poids",
                        "Gain récent",
                        `Mange (7 j)`,
                        "Indice",
                        "Dernière pesée",
                        "",
                      ].map((h) => (
                        <th key={h} className="px-3 py-2 font-bold">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {visibles.map((a) => (
                      <tr key={a.id} className="border-t border-border">
                        <td className="px-3 py-2">
                          <Link
                            to="/suivi/elevage/animal/$id"
                            params={{ id: a.id }}
                            className="font-bold text-forest"
                          >
                            {nomAnimal(a)}
                          </Link>
                          <span className="block text-xs text-muted-foreground">
                            {CATEGORIE_LABEL[a.categorie]}
                          </span>
                        </td>
                        <td className="px-3 py-2">{a.enclos ?? "—"}</td>
                        <td className="px-3 py-2 tabular-nums">
                          {estPese(a.categorie) ? fmtKg(a.indicateurs.dernier_poids) : "—"}
                        </td>
                        <td
                          className={cn(
                            "px-3 py-2 font-bold tabular-nums",
                            (a.indicateurs.gmq_recent ?? 0) < 0 ? "text-wx-bad" : "text-forest",
                          )}
                        >
                          {estPese(a.categorie) ? fmtGmq(a.indicateurs.gmq_recent) : "—"}
                        </td>
                        <td className="px-3 py-2 tabular-nums">
                          {kgj(a.indicateurs.conso_jour_7j)}
                        </td>
                        <td className="px-3 py-2 tabular-nums">
                          {icPertinent(a.categorie) ? fmtIc(a.indicateurs.ic) : "—"}
                        </td>
                        <td className="px-3 py-2">
                          {estPese(a.categorie)
                            ? fmtDay(a.indicateurs.derniere_pesee)
                            : "Non pesée"}
                        </td>
                        <td className="px-2 py-2">
                          <Link
                            to="/suivi/elevage/animal/$id"
                            params={{ id: a.id }}
                            aria-label={`Fiche ${a.boucle}`}
                          >
                            <ChevronRight className="size-5 text-muted-foreground" />
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {animaux.length > visibles.length || tout ? (
                <button
                  type="button"
                  onClick={() => setTout((t) => !t)}
                  className="mt-2 min-h-[44px] w-full rounded-xl border border-input bg-card font-bold text-forest"
                >
                  {tout ? "Afficher moins" : `Voir les ${animaux.length} animaux`}
                </button>
              ) : null}
              {alertes.sansPesee.length ? (
                <p className="mt-2 text-xs text-muted-foreground">
                  Sans pesée depuis plus de 30 jours :{" "}
                  {alertes.sansPesee.map((a) => a.boucle).join(", ")}.
                </p>
              ) : null}
            </section>
          ) : null}
        </>
      ) : null}
    </SuiviShell>
  );
}

/** Maquette Étable 1 reliée au registre, relu toutes les 30 s. */
function EtableRegistre() {
  const [bovins, setBovins] = useState<BovinEtable[] | null>(null);
  useEffect(() => {
    let vivant = true;
    const charger = () =>
      suiviApi
        .registre()
        .then((r) => vivant && setBovins(bovinsEtableRegistre(r)))
        .catch(() => {});
    void charger();
    const t = window.setInterval(() => {
      if (document.visibilityState === "visible") void charger();
    }, 30_000);
    return () => {
      vivant = false;
      window.clearInterval(t);
    };
  }, []);
  return <Etable1 bovins={bovins} fiche height="min(860px, calc(100dvh - 80px))" />;
}

const PERIODES_CONSO = [30, 90, 365] as const;
const kg1 = (n: number) => `${n.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} kg`;

function JournalTablette() {
  const [jours, setJours] = useState<number>(30);
  const [data, setData] = useState<ElevageJournal | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tout, setTout] = useState(false);

  useEffect(() => {
    let alive = true;
    setErr(null);
    suiviApi
      .elevageJournal(jours)
      .then((d) => alive && setData(d))
      .catch((e: unknown) => alive && setErr(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
    };
  }, [jours]);

  if (err) return <p className="mt-5 text-wx-bad">Impossible de charger les saisies : {err}</p>;
  if (!data) return <p className="mt-5 text-muted-foreground">Chargement des saisies…</p>;

  const aujourdhui = data.au;
  const duJour = data.saisies.filter((s) => s.date === aujourdhui);
  const visibles = tout ? data.saisies : data.saisies.slice(0, 20);
  const totaux = CATEGORIES.map((c) => ({
    c,
    kg: data.conso.reduce((s, r) => s + Number(r[c] ?? 0), 0),
  }));
  const total = data.conso.reduce((s, r) => s + Number(r.total ?? 0), 0);
  const actives = CATEGORIES.filter((c) => totaux.find((t) => t.c === c)!.kg > 0);
  const lignes = data.conso.map((r) => ({ ...r }));

  return (
    <>
      <section
        className="mt-5 rounded-2xl border border-border bg-card p-4"
        data-testid="conso-jour"
      >
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex-1">
            <h2 className="font-extrabold">Consommation d'aliment par jour</h2>
            <p className="text-sm text-muted-foreground">
              Total et par type d'animal, du {fmtDay(data.du)} au {fmtDay(data.au)}.
            </p>
          </div>
          <div
            className="flex gap-1 rounded-xl border border-border bg-card p-1"
            role="group"
            aria-label="Période de la courbe"
          >
            {PERIODES_CONSO.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setJours(p)}
                aria-pressed={jours === p}
                className={cn(
                  "min-h-[40px] rounded-lg px-3 text-sm font-bold",
                  jours === p ? "bg-forest text-white" : "text-muted-foreground hover:bg-muted",
                )}
              >
                {p} jours
              </button>
            ))}
          </div>
        </div>
        <dl className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
          <div className="rounded-xl bg-muted p-3">
            <dt className="text-xs text-muted-foreground">Total · moyenne par jour</dt>
            <dd className="font-extrabold">{kg1(total)}</dd>
            <dd className="text-sm">{kg1(total / data.jours)}/j</dd>
          </div>
          {totaux.map((t) => (
            <div key={t.c} className="rounded-xl bg-muted p-3">
              <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <span
                  className="size-2.5 rounded-full"
                  style={{ background: CATEGORIE_COULEUR[t.c] }}
                />
                {CATEGORIE_PLURIEL[t.c]}
              </dt>
              <dd className="font-extrabold">{kg1(t.kg)}</dd>
              <dd className="text-sm">{kg1(t.kg / data.jours)}/j</dd>
            </div>
          ))}
        </dl>
        <div className="mt-3">
          <CourbeConsoCategories data={lignes} categories={actives} avecTotal />
        </div>
      </section>

      <section
        className="mt-5 rounded-2xl border border-border bg-card"
        data-testid="saisies-tablette"
      >
        <div className="p-4 pb-0">
          <h2 className="font-extrabold">Saisies tablette du jour et des 30 derniers jours</h2>
          <p className="text-sm text-muted-foreground">
            {duJour.length} saisie{duJour.length > 1 ? "s" : ""} aujourd'hui (
            {kg1(duJour.reduce((s, x) => s + Number(x.kg), 0))}) · {data.saisies.length} sur 30
            jours.
          </p>
        </div>
        {data.saisies.length ? (
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[680px] text-sm">
              <thead className="text-left text-muted-foreground">
                <tr>
                  {["Date", "Enclos", "Type d'animal", "Aliment", "Quantité", "Saisi par"].map(
                    (h) => (
                      <th key={h} className="px-3 py-2 font-bold">
                        {h}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {visibles.map((s) => (
                  <tr
                    key={s.id}
                    className={cn(
                      "border-t border-border",
                      s.date === aujourdhui && "bg-forest-soft/40",
                    )}
                  >
                    <td className="px-3 py-2">
                      {s.date === aujourdhui ? <b>Aujourd'hui</b> : fmtDay(s.date)}
                      <span className="block text-xs text-muted-foreground">{s.moment}</span>
                    </td>
                    <td className="px-3 py-2">{s.enclos ?? "—"}</td>
                    <td className="px-3 py-2">
                      {s.categories.map((c) => CATEGORIE_PLURIEL[c]).join(", ") || "—"}
                    </td>
                    <td className="px-3 py-2">{s.aliment}</td>
                    <td className="px-3 py-2 font-bold tabular-nums">{kg1(Number(s.kg))}</td>
                    <td className="px-3 py-2">
                      {s.saisi_par}
                      {s.donne_par ? (
                        <span className="block text-xs text-muted-foreground">
                          donné par {s.donne_par}
                        </span>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="p-4 text-muted-foreground">
            Aucune saisie d'aliment sur les 30 derniers jours.
          </p>
        )}
        {data.saisies.length > 20 ? (
          <button
            type="button"
            onClick={() => setTout((t) => !t)}
            className="m-4 mt-2 min-h-[44px] w-[calc(100%-2rem)] rounded-xl border border-input bg-card font-bold text-forest"
          >
            {tout ? "Afficher moins" : `Voir les ${data.saisies.length} saisies`}
          </button>
        ) : null}
      </section>
    </>
  );
}
