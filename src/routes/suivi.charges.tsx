import { createFileRoute } from "@tanstack/react-router";
import { CheckCircle2, ChevronDown, ChevronRight, Info, Lock } from "lucide-react";
import { Fragment, useEffect, useMemo, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { ImportCharges } from "@/components/suivi/ChargesImport";
import { RequireSuivi, SuiviShell } from "@/components/suivi/SuiviShell";
import { suiviApi } from "@/lib/suivi/api";
import {
  anneesDisponibles,
  attribuerCouleurs,
  AUTRES,
  categoriesTriees,
  CHARGES_ROLES,
  donneesCourbe,
  filtrerAnnee,
  fmtAxe,
  fmtF,
  fmtFCourt,
  libellePeriode,
  MAX_COURBES,
  NATURE_AIDE,
  NATURE_COULEUR,
  NATURE_LABEL,
  NATURES,
  couleurSerie,
  STATUT_LABEL,
  totauxCategories,
  totauxNatures,
  type LigneCharge,
  type Nature,
  type Pas,
  type TrimestreControle,
  type VueCharges,
} from "@/lib/suivi/charges";
import { fmtDay } from "@/lib/suivi/dates";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/suivi/charges")({
  head: () => ({
    meta: [
      { title: "Charges — MELIFERA Suivi Projets" },
      {
        name: "description",
        content: "Charges par catégorie 2024-2026 : évolution et montants (CEO et Président).",
      },
      { property: "og:title", content: "Charges — MELIFERA Suivi Projets" },
      { property: "og:description", content: "Charges par catégorie." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <RequireSuivi role={CHARGES_ROLES}>
      <Charges />
    </RequireSuivi>
  ),
});

type Onglet = "ensemble" | Nature;

function Charges() {
  const [data, setData] = useState<VueCharges | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [annee, setAnnee] = useState<number | null>(null);
  const [pas, setPas] = useState<Pas>("trimestre");
  const [onglet, setOnglet] = useState<Onglet>("ensemble");

  const [version, setVersion] = useState(0);

  useEffect(() => {
    let alive = true;
    suiviApi
      .charges()
      .then((d) => alive && setData(d))
      .catch((e: unknown) => alive && setErr(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
    };
  }, [version]);

  if (err)
    return (
      <SuiviShell>
        <p className="flex items-start gap-2 rounded-2xl border border-border bg-card p-6">
          <Lock className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
          <span>Impossible de charger les charges : {err}</span>
        </p>
      </SuiviShell>
    );
  if (!data)
    return (
      <SuiviShell>
        <p className="text-muted-foreground">Chargement…</p>
      </SuiviShell>
    );

  const annees = anneesDisponibles(data);
  const mois = filtrerAnnee(data, annee);
  const nat = totauxNatures(data, mois);
  const exploitation = nat.fixe + nat.variable;
  const total = NATURES.reduce((t, n) => t + nat[n], 0);
  const moisTries = mois.map((m) => m.mois).sort();
  const periode =
    moisTries.length > 0
      ? `${moisAnnee(`${moisTries[0]}-01`)} à ${moisAnnee(`${moisTries[moisTries.length - 1]}-01`)}`
      : "";
  const parAnnee = annees.map((a) => ({
    annee: a,
    total: NATURES.reduce((t, n) => t + totauxNatures(data, filtrerAnnee(data, a))[n], 0),
  }));
  const c = data.controle;

  return (
    <SuiviShell>
      <p className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-muted-foreground uppercase">
        <Lock className="size-3.5" /> CEO et Président uniquement
      </p>
      <h1 className="text-[30px] font-extrabold md:text-[34px]">Charges</h1>
      <p className="text-muted-foreground">
        Charges Melifera
        {c.premiere && c.derniere ? `, ${moisAnnee(c.premiere)} à ${moisAnnee(c.derniere)}` : ""}
        {c.dernier_import
          ? ` · fichier « ${c.dernier_import.fichier} » importé le ${fmtDay(c.dernier_import.le.slice(0, 10)).replace(/\.$/, "")}`
          : ""}
        .
      </p>

      {data.droits?.import ? <ImportCharges onImporte={() => setVersion((v) => v + 1)} /> : null}

      {/* Filtres : une seule rangée au-dessus des graphiques */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Segment
          label="Année"
          valeur={annee === null ? "tout" : String(annee)}
          options={[
            {
              v: "tout",
              l: annees.length > 1 ? `${annees[0]}-${annees[annees.length - 1]}` : "Tout",
            },
            ...annees.map((a) => ({ v: String(a), l: String(a) })),
          ]}
          onChange={(v) => setAnnee(v === "tout" ? null : Number(v))}
        />
        <Segment
          label="Pas"
          valeur={pas}
          options={[
            { v: "mois", l: "Mois" },
            { v: "trimestre", l: "Trimestre" },
            { v: "annee", l: "Année" },
          ]}
          onChange={(v) => setPas(v as Pas)}
        />
      </div>

      {/* Chiffres clés */}
      <section className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="charges-tuiles">
        <div
          className="col-span-2 rounded-2xl bg-forest-dark p-4 text-white"
          data-testid="total-depenses"
        >
          <p className="text-sm text-cream">
            Total des dépenses{annee === null ? "" : ` ${annee}`}
          </p>
          <p className="mt-1 text-[32px] leading-tight font-extrabold">{fmtFCourt(total)}</p>
          <p className="text-xs text-cream/80">
            {periode ? `${periode} · ` : ""}fixes + variables + investissements + à vérifier
          </p>
          {annee === null && parAnnee.length > 1 ? (
            <div className="mt-3 flex flex-wrap gap-2">
              {parAnnee.map((a) => (
                <button
                  key={a.annee}
                  type="button"
                  onClick={() => setAnnee(a.annee)}
                  className="rounded-xl bg-white/10 px-3 py-1.5 text-left hover:bg-white/20"
                >
                  <span className="block text-[11px] text-cream/80">{a.annee}</span>
                  <span className="block text-sm font-extrabold">{fmtFCourt(a.total)}</span>
                </button>
              ))}
            </div>
          ) : null}
        </div>
        <TuileMontant
          label="Charges d'exploitation"
          montant={exploitation}
          aide={`fixes + variables, hors investissements${total > 0 ? ` · ${Math.round((exploitation / total) * 100)} % du total` : ""}`}
          fort
        />
        {NATURES.map((n) => (
          <TuileMontant
            key={n}
            label={NATURE_LABEL[n]}
            montant={nat[n]}
            couleur={NATURE_COULEUR[n]}
            aide={NATURE_AIDE[n]}
            onClick={() => setOnglet(n)}
            actif={onglet === n}
          />
        ))}
      </section>

      {/* Onglets de nature */}
      <div
        className="mt-6 -mx-4 flex gap-1 overflow-x-auto border-b border-border px-4"
        role="tablist"
        aria-label="Nature des charges"
      >
        {(["ensemble", ...NATURES] as Onglet[]).map((o) => (
          <button
            key={o}
            type="button"
            role="tab"
            aria-selected={onglet === o}
            onClick={() => setOnglet(o)}
            className={cn(
              "relative min-h-[48px] shrink-0 px-3 text-[15px] font-bold whitespace-nowrap text-muted-foreground",
              onglet === o &&
                "text-forest after:absolute after:inset-x-2 after:bottom-0 after:h-[3px] after:rounded-t after:bg-forest",
            )}
          >
            {o === "ensemble" ? "Vue d'ensemble" : NATURE_LABEL[o]}
          </button>
        ))}
      </div>

      {onglet === "ensemble" ? (
        <VueEnsemble data={data} annee={annee} pas={pas} />
      ) : (
        <VueNature key={onglet} data={data} nature={onglet} annee={annee} pas={pas} />
      )}

      <aside className="mt-6 flex gap-2 rounded-2xl bg-muted/60 p-4 text-sm text-muted-foreground">
        <Info className="mt-0.5 size-4 shrink-0" />
        <p>
          {c.lignes.toLocaleString("fr-FR")} écritures comptables (montants nets : les avoirs et
          extournes sont négatifs, comme dans Odoo).{" "}
          {c.doublons_possibles.nb > 0
            ? `${c.doublons_possibles.nb} lignes signalées « doublon possible » (${fmtFCourt(c.doublons_possibles.montant)}) restent comptées en attendant vérification, comme dans Odoo. `
            : ""}
          {c.reports.nb > 0
            ? `${c.reports.nb} reports d'exercice (${fmtFCourt(c.reports.montant)}) sont visibles dans le détail mais pas recomptés : ils l'ont été l'année d'origine.`
            : ""}
        </p>
      </aside>
    </SuiviShell>
  );
}

const MOIS_LONG = [
  "janvier",
  "février",
  "mars",
  "avril",
  "mai",
  "juin",
  "juillet",
  "août",
  "septembre",
  "octobre",
  "novembre",
  "décembre",
];
function moisAnnee(iso: string): string {
  const [a, m] = iso.split("-").map(Number) as [number, number];
  return `${MOIS_LONG[m - 1]} ${a}`;
}

function Segment({
  label,
  valeur,
  options,
  onChange,
}: {
  label: string;
  valeur: string;
  options: { v: string; l: string }[];
  onChange: (v: string) => void;
}) {
  return (
    <div
      className="flex rounded-xl border border-border bg-card p-1"
      role="group"
      aria-label={label}
    >
      {options.map((o) => (
        <button
          key={o.v}
          type="button"
          aria-pressed={valeur === o.v}
          onClick={() => onChange(o.v)}
          className={cn(
            "min-h-[38px] rounded-lg px-2.5 text-sm font-bold text-muted-foreground sm:px-3",
            valeur === o.v && "bg-forest text-white",
          )}
        >
          {o.l}
        </button>
      ))}
    </div>
  );
}

function TuileMontant({
  label,
  montant,
  aide,
  couleur,
  fort,
  actif,
  onClick,
}: {
  label: string;
  montant: number;
  aide: string;
  couleur?: string;
  fort?: boolean;
  actif?: boolean;
  onClick?: () => void;
}) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      type={onClick ? "button" : undefined}
      onClick={onClick}
      className={cn(
        "flex flex-col items-stretch justify-start rounded-2xl border border-border bg-card p-3 text-left sm:p-4",
        fort && "col-span-2 border-forest/30 bg-forest-soft",
        onClick && "hover:border-forest",
        actif && "border-forest ring-1 ring-forest",
      )}
    >
      <p
        className={cn(
          "flex items-center gap-2 text-sm",
          fort ? "font-semibold text-forest-dark" : "text-muted-foreground",
        )}
      >
        {couleur ? (
          <span className="size-2.5 shrink-0 rounded-full" style={{ background: couleur }} />
        ) : null}
        {label}
      </p>
      <p className="mt-1 text-2xl font-extrabold">{fmtFCourt(montant)}</p>
      <p
        className={cn(
          "mt-0.5 text-xs",
          fort ? "text-forest-dark/80" : "hidden text-muted-foreground sm:block",
        )}
      >
        {aide}
      </p>
    </Tag>
  );
}

interface Serie {
  cle: string;
  nom: string;
  couleur: string;
}

function Courbes({
  donnees,
  series,
  pas,
}: {
  donnees: Record<string, number | string>[];
  series: Serie[];
  pas: Pas;
}) {
  if (donnees.length === 0)
    return <p className="p-6 text-muted-foreground">Aucune charge sur cette période.</p>;
  return (
    <div className="h-[300px] w-full md:h-[380px]" data-testid="courbes-charges">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={donnees} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid stroke="var(--border)" vertical={false} />
          <XAxis
            dataKey="periode"
            tickFormatter={(v: string) => libellePeriode(v, pas)}
            minTickGap={18}
            tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
            stroke="var(--border)"
          />
          <YAxis
            width={52}
            tickFormatter={fmtAxe}
            tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            labelFormatter={(l) => libellePeriode(String(l), pas)}
            formatter={(v, name) => [fmtF(Number(v)), name]}
            itemSorter={(item) => -Number(item.value ?? 0)}
            contentStyle={{ borderRadius: 12, fontSize: 13 }}
          />
          {series.map((s) => (
            <Line
              key={s.cle}
              isAnimationActive={false}
              type="linear"
              dataKey={s.cle}
              name={s.nom}
              stroke={s.couleur}
              strokeWidth={2}
              dot={
                pas === "mois"
                  ? false
                  : { r: 4, strokeWidth: 2, stroke: "var(--card)", fill: s.couleur }
              }
              activeDot={{ r: 5, strokeWidth: 2, stroke: "var(--card)" }}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Légende : pastille de couleur + nom (texte en couleur d'encre) et total. */
function Legende({ items }: { items: { nom: string; couleur: string; montant: number }[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1.5 px-4 pb-4 text-sm">
      {items.map((i) => (
        <li key={i.nom} className="flex items-center gap-1.5">
          <span className="h-[3px] w-4 shrink-0 rounded" style={{ background: i.couleur }} />
          <span>{i.nom}</span>
          <span className="font-bold">{fmtFCourt(i.montant)}</span>
        </li>
      ))}
    </ul>
  );
}

function VueEnsemble({ data, annee, pas }: { data: VueCharges; annee: number | null; pas: Pas }) {
  const mois = filtrerAnnee(data, annee);
  const natureDe = useMemo(() => new Map(data.categories.map((c) => [c.id, c.nature])), [data]);
  const donnees = donneesCourbe(mois, pas, (id) => natureDe.get(id) ?? null, NATURES);
  const tot = totauxNatures(data, mois);
  const series = NATURES.filter((n) => tot[n] > 0).map((n) => ({
    cle: n,
    nom: NATURE_LABEL[n],
    couleur: NATURE_COULEUR[n],
  }));
  const annees = anneesDisponibles(data);
  const parAnnee = annees.map((a) => totauxNatures(data, filtrerAnnee(data, a)));
  const total = NATURES.reduce((s, n) => s + tot[n], 0);

  return (
    <>
      <section className="mt-4 rounded-2xl border border-border bg-card pt-4">
        <h2 className="px-4 text-lg font-extrabold">Évolution par nature</h2>
        <p className="px-4 pb-2 text-sm text-muted-foreground">
          Montant dépensé{" "}
          {pas === "mois"
            ? "chaque mois"
            : pas === "trimestre"
              ? "chaque trimestre"
              : "chaque année"}
          , en francs CFA. Touchez la courbe pour lire les montants.
        </p>
        <Courbes donnees={donnees} series={series} pas={pas} />
        <Legende
          items={series.map((s) => ({
            nom: s.nom,
            couleur: s.couleur,
            montant: tot[s.cle as Nature],
          }))}
        />
      </section>

      <section className="mt-4 overflow-hidden rounded-2xl border border-border bg-card">
        <h2 className="px-4 pt-4 pb-2 text-lg font-extrabold">Montants par année</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm" data-testid="table-natures">
            <thead>
              <tr className="border-y border-border bg-muted/50 text-left text-xs text-muted-foreground">
                <th className="px-4 py-2 font-bold">Nature</th>
                {annees.map((a) => (
                  <th key={a} className="px-2 py-2 text-right font-bold sm:px-3">
                    {a}
                  </th>
                ))}
                <th className="px-4 py-2 text-right font-bold">
                  {annee === null ? "Total" : `Total ${annee}`}
                </th>
              </tr>
            </thead>
            <tbody>
              {NATURES.map((n) => (
                <tr key={n} className="border-b border-border last:border-0">
                  <td className="px-4 py-2.5 font-semibold">
                    <span className="flex items-center gap-2">
                      <span
                        className="size-2.5 shrink-0 rounded-full"
                        style={{ background: NATURE_COULEUR[n] }}
                      />
                      {NATURE_LABEL[n]}
                    </span>
                  </td>
                  {parAnnee.map((t, i) => (
                    <td
                      key={annees[i]}
                      className="px-2 py-2.5 text-right whitespace-nowrap tabular-nums sm:px-3"
                    >
                      {fmtFCourt(t[n])}
                    </td>
                  ))}
                  <td className="px-3 py-2.5 text-right font-extrabold whitespace-nowrap tabular-nums sm:px-4">
                    {fmtFCourt(tot[n])}
                  </td>
                </tr>
              ))}
              <tr className="border-t-2 border-border bg-muted/40 font-extrabold">
                <td className="px-4 py-2.5">Total</td>
                {parAnnee.map((t, i) => (
                  <td
                    key={annees[i]}
                    className="px-2 py-2.5 text-right whitespace-nowrap tabular-nums sm:px-3"
                  >
                    {fmtFCourt(NATURES.reduce((s, n) => s + t[n], 0))}
                  </td>
                ))}
                <td className="px-3 py-2.5 text-right whitespace-nowrap tabular-nums sm:px-4">
                  {fmtFCourt(total)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <Rapprochement trimestres={data.trimestres ?? []} />

      <TableCategories
        data={data}
        annee={annee}
        natures={NATURES}
        titre="Les catégories les plus lourdes"
        limite={10}
      />
    </>
  );
}

function VueNature({
  data,
  nature,
  annee,
  pas,
}: {
  data: VueCharges;
  nature: Nature;
  annee: number | null;
  pas: Pas;
}) {
  const cats = useMemo(() => categoriesTriees(data, nature), [data, nature]);
  const plusieurs = cats.length > 1;
  // Par défaut : les catégories les plus lourdes, le reste dans « Autres ».
  const [choix, setChoix] = useState<string[]>(() =>
    cats.slice(0, cats.length <= MAX_COURBES + 1 ? cats.length : MAX_COURBES).map((c) => c.id),
  );
  const [slots, setSlots] = useState<Record<string, number>>(() => attribuerCouleurs(choix, {}));
  // Sur téléphone, la liste des catégories est repliée derrière un bouton.
  const [choisir, setChoisir] = useState(false);
  const basculer = (id: string) => {
    const suivant = choix.includes(id)
      ? choix.filter((x) => x !== id)
      : choix.length >= MAX_COURBES
        ? choix
        : [...choix, id];
    setChoix(suivant);
    setSlots((s) => attribuerCouleurs(suivant, s));
  };

  const mois = filtrerAnnee(data, annee).filter((m) => cats.some((c) => c.id === m.categorie));
  const tot = totauxCategories(mois);
  const reste = cats.filter((c) => !choix.includes(c.id));
  const avecAutres = reste.length > 0;
  const cles = [...choix, ...(avecAutres ? ["autres"] : [])];
  const donnees = donneesCourbe(
    mois,
    pas,
    (id) => (choix.includes(id) ? id : avecAutres ? "autres" : null),
    cles,
  );
  const nom = new Map(cats.map((c) => [c.id, c.libelle]));
  const series: Serie[] = [
    ...cats
      .filter((c) => choix.includes(c.id))
      .map((c) => ({ cle: c.id, nom: c.libelle, couleur: couleurSerie(slots[c.id]) })),
    ...(avecAutres ? [{ cle: "autres", nom: `Autres (${reste.length})`, couleur: AUTRES }] : []),
  ];
  const totalAutres = reste.reduce((s, c) => s + (tot.get(c.id) ?? 0), 0);

  return (
    <>
      <section className="mt-4 rounded-2xl border border-border bg-card pt-4">
        <h2 className="px-4 text-lg font-extrabold">
          {NATURE_LABEL[nature]} : une courbe par catégorie
        </h2>
        <p className="px-4 pb-2 text-sm text-muted-foreground">
          {plusieurs
            ? `Choisissez jusqu'à ${MAX_COURBES} catégories à suivre${avecAutres ? ", les autres sont regroupées en gris" : ""}.`
            : "Montant par période, en francs CFA."}
        </p>
        {plusieurs ? (
          <button
            type="button"
            onClick={() => setChoisir((v) => !v)}
            aria-expanded={choisir}
            className="mx-4 mb-3 flex min-h-[44px] items-center gap-1.5 rounded-xl border border-input px-3 text-sm font-bold sm:hidden"
          >
            {choisir ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
            Choisir les catégories ({choix.length} sur {cats.length})
          </button>
        ) : null}
        {plusieurs ? (
          <div
            className={cn("flex-wrap gap-1.5 px-4 pb-3 sm:flex", choisir ? "flex" : "hidden")}
            role="group"
            aria-label="Catégories affichées"
          >
            {cats.map((c) => {
              const on = choix.includes(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => basculer(c.id)}
                  disabled={!on && choix.length >= MAX_COURBES}
                  className={cn(
                    "flex min-h-[36px] items-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold",
                    on
                      ? "border-ink/20 bg-card"
                      : "border-dashed border-border text-muted-foreground",
                    "disabled:opacity-40",
                  )}
                >
                  <span
                    className="size-2.5 shrink-0 rounded-full"
                    style={{
                      background: on ? couleurSerie(slots[c.id]) : "transparent",
                      border: on ? "none" : "1.5px solid currentColor",
                    }}
                  />
                  {c.libelle}
                </button>
              );
            })}
          </div>
        ) : null}
        <Courbes donnees={donnees} series={series} pas={pas} />
        <Legende
          items={series.map((s) => ({
            nom: s.cle === "autres" ? s.nom : (nom.get(s.cle) ?? s.cle),
            couleur: s.couleur,
            montant: s.cle === "autres" ? totalAutres : (tot.get(s.cle) ?? 0),
          }))}
        />
      </section>
      <TableCategories
        data={data}
        annee={annee}
        natures={[nature]}
        titre="Montants par catégorie"
        couleurs={Object.fromEntries(
          cats.filter((c) => choix.includes(c.id)).map((c) => [c.id, couleurSerie(slots[c.id])]),
        )}
      />
    </>
  );
}

function TableCategories({
  data,
  annee,
  natures,
  titre,
  couleurs,
  limite,
}: {
  data: VueCharges;
  annee: number | null;
  natures: Nature[];
  titre: string;
  couleurs?: Record<string, string>;
  /** Nombre de catégories affichées avant « Voir toutes ». */
  limite?: number;
}) {
  const [ouvert, setOuvert] = useState<string | null>(null);
  const [toutes, setToutes] = useState(false);
  const annees = anneesDisponibles(data);
  const parAnnee = annees.map((a) => totauxCategories(filtrerAnnee(data, a)));
  const tot = totauxCategories(filtrerAnnee(data, annee));
  const cats = data.categories
    .filter((c) => natures.includes(c.nature))
    .sort((a, b) => (tot.get(b.id) ?? 0) - (tot.get(a.id) ?? 0) || a.ordre - b.ordre);
  const total = cats.reduce((s, c) => s + (tot.get(c.id) ?? 0), 0);
  const visibles = limite && !toutes ? cats.slice(0, limite) : cats;

  return (
    <section className="mt-4 overflow-hidden rounded-2xl border border-border bg-card">
      <h2 className="px-4 pt-4 text-lg font-extrabold">{titre}</h2>
      <p className="px-4 pb-2 text-sm text-muted-foreground">
        Touchez une catégorie pour voir ses écritures.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-sm" data-testid="table-categories">
          <thead>
            <tr className="border-y border-border bg-muted/50 text-left text-xs text-muted-foreground">
              <th className="px-4 py-2 font-bold">Catégorie</th>
              {annees.map((a) => (
                <th key={a} className="hidden px-3 py-2 text-right font-bold sm:table-cell">
                  {a}
                </th>
              ))}
              <th className="px-3 py-2 text-right font-bold">{annee === null ? "Total" : annee}</th>
              <th className="px-4 py-2 text-right font-bold">Part</th>
            </tr>
          </thead>
          <tbody>
            {visibles.map((c) => {
              const t = tot.get(c.id) ?? 0;
              const open = ouvert === c.id;
              return (
                <Fragment key={c.id}>
                  <tr
                    className={cn(
                      "cursor-pointer border-b border-border hover:bg-muted/40",
                      open && "bg-muted/40",
                    )}
                    onClick={() => setOuvert(open ? null : c.id)}
                  >
                    <td className="px-4 py-2.5">
                      <span className="flex items-center gap-2 font-semibold">
                        {open ? (
                          <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
                        ) : (
                          <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                        )}
                        <span
                          className="size-2.5 shrink-0 rounded-full"
                          style={{
                            background:
                              couleurs?.[c.id] ??
                              (natures.length > 1 ? NATURE_COULEUR[c.nature] : AUTRES),
                          }}
                        />
                        <span>
                          {c.libelle}
                          {c.description ? (
                            <small className="hidden text-xs font-normal text-muted-foreground sm:block">
                              {c.description}
                            </small>
                          ) : null}
                        </span>
                      </span>
                    </td>
                    {parAnnee.map((p, i) => (
                      <td
                        key={annees[i]}
                        className="hidden px-3 py-2.5 text-right whitespace-nowrap tabular-nums sm:table-cell"
                      >
                        {p.get(c.id) ? fmtFCourt(p.get(c.id)) : "—"}
                      </td>
                    ))}
                    <td className="px-3 py-2.5 text-right font-extrabold whitespace-nowrap tabular-nums">
                      {t ? fmtFCourt(t) : "—"}
                    </td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap text-muted-foreground tabular-nums">
                      {total > 0 && t > 0
                        ? t / total < 0.001
                          ? "< 0,1 %"
                          : `${((t / total) * 100).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %`
                        : "—"}
                    </td>
                  </tr>
                  {open ? (
                    <tr className="border-b border-border">
                      <td colSpan={annees.length + 3} className="bg-ground p-0">
                        <Ecritures categorie={c.id} annee={annee} />
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      {visibles.length < cats.length ? (
        <button
          type="button"
          onClick={() => setToutes(true)}
          className="min-h-[48px] w-full border-t border-border text-sm font-bold text-forest hover:bg-forest-soft"
        >
          Voir les {cats.length - visibles.length} autres catégories
        </button>
      ) : null}
    </section>
  );
}

/** Contrôle : comptes 6 et 8 importés face au compte de résultat Odoo, par trimestre. */
function Rapprochement({ trimestres }: { trimestres: TrimestreControle[] }) {
  const [ouvert, setOuvert] = useState(false);
  if (trimestres.length === 0) return null;
  const ecarts = trimestres.filter((t) => t.extrait !== t.odoo);
  return (
    <section
      className="mt-4 overflow-hidden rounded-2xl border border-border bg-card"
      data-testid="rapprochement-odoo"
    >
      <button
        type="button"
        onClick={() => setOuvert((o) => !o)}
        aria-expanded={ouvert}
        className="flex min-h-[56px] w-full items-center gap-2 px-4 text-left"
      >
        <CheckCircle2
          className={cn("size-5 shrink-0", ecarts.length ? "text-wx-bad" : "text-forest")}
        />
        <span className="flex-1">
          <span className="block font-extrabold">Contrôle avec le compte de résultat Odoo</span>
          <span className="block text-sm text-muted-foreground">
            {ecarts.length
              ? `Écart sur ${ecarts.length} trimestre(s) : ${ecarts.map((e) => libellePeriode(e.trimestre, "trimestre")).join(", ")}`
              : `Identique sur les ${trimestres.length} trimestres (comptes 6 et 8)`}
          </span>
        </span>
        {ouvert ? (
          <ChevronDown className="size-4 text-muted-foreground" />
        ) : (
          <ChevronRight className="size-4 text-muted-foreground" />
        )}
      </button>
      {ouvert ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-y border-border bg-muted/50 text-left text-xs text-muted-foreground">
                <th className="px-4 py-2 font-bold">Trimestre</th>
                <th className="px-2 py-2 text-right font-bold">Charges importées</th>
                <th className="px-2 py-2 text-right font-bold">Odoo</th>
                <th className="px-2 py-2 text-right font-bold">Écart</th>
                <th className="hidden px-4 py-2 text-right font-bold sm:table-cell">
                  Investissements
                </th>
              </tr>
            </thead>
            <tbody>
              {trimestres.map((t) => (
                <tr key={t.trimestre} className="border-b border-border last:border-0">
                  <td className="px-4 py-2 font-semibold whitespace-nowrap">
                    {libellePeriode(t.trimestre, "trimestre")}
                  </td>
                  <td className="px-2 py-2 text-right whitespace-nowrap tabular-nums">
                    {fmtFCourt(t.extrait)}
                  </td>
                  <td className="px-2 py-2 text-right whitespace-nowrap tabular-nums">
                    {fmtFCourt(t.odoo)}
                  </td>
                  <td
                    className={cn(
                      "px-2 py-2 text-right font-bold whitespace-nowrap tabular-nums",
                      t.extrait !== t.odoo ? "text-wx-bad" : "text-forest",
                    )}
                  >
                    {t.extrait === t.odoo ? "0" : fmtF(t.extrait - t.odoo)}
                  </td>
                  <td className="hidden px-4 py-2 text-right whitespace-nowrap text-muted-foreground tabular-nums sm:table-cell">
                    {fmtFCourt(t.investissements)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="px-4 py-3 text-xs text-muted-foreground">
            Les investissements (comptes 2) ne figurent pas au compte de résultat : ils sont montrés
            à part.
          </p>
        </div>
      ) : null}
    </section>
  );
}

function Ecritures({ categorie, annee }: { categorie: string; annee: number | null }) {
  const [lignes, setLignes] = useState<LigneCharge[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    suiviApi
      .chargesLignes(categorie, annee)
      .then((l) => alive && setLignes(l))
      .catch((e: unknown) => alive && setErr(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
    };
  }, [categorie, annee]);
  if (err) return <p className="p-4 text-sm">Impossible de charger les écritures : {err}</p>;
  if (!lignes) return <p className="p-4 text-sm text-muted-foreground">Chargement…</p>;
  if (lignes.length === 0)
    return <p className="p-4 text-sm text-muted-foreground">Aucune écriture.</p>;
  return (
    <ul className="max-h-[420px] divide-y divide-border overflow-y-auto" data-testid="ecritures">
      {lignes.map((l) => (
        <li
          key={l.id}
          className={cn("flex gap-3 px-4 py-2.5 text-sm", l.statut === "report" && "opacity-60")}
        >
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{l.libelle || "(sans libellé)"}</p>
            <p className="text-xs text-muted-foreground">
              {l.date ? fmtDay(l.date) : `Exercice ${l.annee}`}
              {l.piece ? ` · ${l.piece}` : ""}
              {l.partenaire ? ` · ${l.partenaire}` : ""}
              {l.site ? ` · ${l.site}` : ""}
              {l.compte ? ` · ${l.compte}` : ""}
            </p>
            {l.statut !== "compte" || l.commentaire ? (
              <p className="mt-0.5 text-xs">
                {STATUT_LABEL[l.statut] ? (
                  <span className="mr-1.5 rounded bg-honey/30 px-1.5 py-0.5 font-bold">
                    {STATUT_LABEL[l.statut]}
                  </span>
                ) : null}
                <span className="text-muted-foreground">{l.commentaire ?? l.remarque ?? ""}</span>
              </p>
            ) : null}
          </div>
          <p
            className={cn(
              "shrink-0 text-right font-extrabold tabular-nums",
              l.statut === "report" && "line-through",
            )}
          >
            {fmtF(l.montant)}
          </p>
        </li>
      ))}
    </ul>
  );
}
