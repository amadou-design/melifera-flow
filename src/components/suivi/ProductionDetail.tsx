// Détail d'un produit, ouvert en touchant sa carte météo (Production) :
// courbe du réalisé face aux objectifs mensuels, et part de chaque site
// (diagramme circulaire).
import { useMemo, useState } from "react";
import {
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  courbeProduit,
  fmtPct,
  fmtQte,
  MOIS_COURTS,
  MOIS_NOMS,
  partsCirculaires,
  plansProduit,
  type Produit,
  type VueProduction,
} from "@/lib/suivi/production";
import { cn } from "@/lib/utils";

// Réalisé : vert de la charte (déjà utilisé pour « Part de la production »).
// Objectif : gris en pointillés, distinct par la forme du trait, pas seulement la couleur.
const C_REALISE = "#16855a";
const C_OBJECTIF = "#7a808a";
// Palette catégorielle de référence (dataviz), ordre fixe ; couleur = rang du site
// dans la liste des sites, jamais son classement.
const C_SITES = [
  "#257de0",
  "#f47230",
  "#00b894",
  "#f2a600",
  "#ee7fac",
  "#008a17",
  "#6a4ce2",
  "#ec4647",
];
const couleurSite = (rang: number) => C_SITES[rang % C_SITES.length]!;

export function DetailProduit({
  data,
  produit,
  onClose,
}: {
  data: VueProduction;
  produit: Produit | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={produit !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[94vh] w-[calc(100%-16px)] max-w-3xl overflow-y-auto rounded-2xl p-4 md:p-6">
        {produit ? <Contenu data={data} produit={produit} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function Contenu({ data, produit }: { data: VueProduction; produit: Produit }) {
  const [site, setSite] = useState<string | null>(null);
  const [cumul, setCumul] = useState(false);
  const u = produit.unite;
  const sitesDuProduit = useMemo(
    () =>
      data.sites.filter(
        (s) =>
          plansProduit(data, produit.id).some((p) => p.site_id === s.id) ||
          data.realise.some((r) => r.produit_id === produit.id && r.site_id === s.id),
      ),
    [data, produit.id],
  );
  const courbe = useMemo(() => courbeProduit(data, produit.id, site), [data, produit.id, site]);
  const parts = useMemo(() => partsCirculaires(data, produit.id), [data, produit.id]);
  const lignes = courbe.map((p) => ({
    mois: MOIS_COURTS[p.mois - 1],
    objectif: cumul ? p.objectifCumul : p.objectif,
    realise: cumul ? p.realiseCumul : p.realise,
  }));
  const aObjectif = courbe.some((p) => p.objectif !== null);
  const totalR = courbe.reduce((s, p) => s + (p.realise ?? 0), 0);
  const attenduADate = courbe.reduce((s, p) => s + (p.realise !== null ? (p.objectif ?? 0) : 0), 0);
  const rangs = new Map(data.sites.map((s, i) => [s.id, i]));

  return (
    <>
      <div className="pr-8">
        <DialogTitle className="text-2xl font-extrabold">
          {produit.nom} · {data.annee}
        </DialogTitle>
        <DialogDescription className="mt-1">
          Production réelle mois par mois, face aux objectifs mensuels des sites.
          {produit.source === "registre" ? " Bœufs comptés depuis le registre élevage." : ""}
        </DialogDescription>
      </div>

      {sitesDuProduit.length > 1 ? (
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Site">
          {[{ id: null, nom: "Tous les sites" }, ...sitesDuProduit].map((s) => (
            <button
              key={s.id ?? "tous"}
              type="button"
              role="tab"
              aria-selected={site === s.id}
              onClick={() => setSite(s.id)}
              className={cn(
                "min-h-[40px] rounded-full border px-3.5 text-sm font-bold",
                site === s.id ? "border-forest bg-forest text-white" : "border-border bg-card",
              )}
            >
              {s.nom}
            </button>
          ))}
        </div>
      ) : null}

      <section className="rounded-2xl border border-border bg-card p-3 md:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm">
            Réalisé à date : <b>{fmtQte(totalR, u)}</b>
            {aObjectif ? (
              <span className="text-muted-foreground">
                {" "}
                · objectif des mois commencés {fmtQte(attenduADate, u)}
                {attenduADate > 0 ? ` (${fmtPct((totalR / attenduADate) * 100)})` : ""}
              </span>
            ) : null}
          </p>
          <div className="flex rounded-xl border border-border p-0.5 text-sm font-bold">
            {[
              [false, "Par mois"],
              [true, "Cumulé"],
            ].map(([v, l]) => (
              <button
                key={String(v)}
                type="button"
                aria-pressed={cumul === v}
                onClick={() => setCumul(v as boolean)}
                className={cn(
                  "min-h-[36px] rounded-lg px-3",
                  cumul === v ? "bg-forest text-white" : "text-muted-foreground",
                )}
              >
                {l as string}
              </button>
            ))}
          </div>
        </div>
        {!aObjectif && totalR === 0 ? (
          <p className="mt-3 rounded-xl border border-dashed border-border p-5 text-center text-sm text-muted-foreground">
            Ni objectif ni production pour {produit.nom.toLowerCase()} en {data.annee}.
          </p>
        ) : (
          <div className="mt-2 h-[260px] md:h-[300px]" data-testid="courbe-produit">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={lignes} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="var(--border)" vertical={false} />
                <XAxis
                  dataKey="mois"
                  tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
                  stroke="var(--border)"
                  interval="preserveStartEnd"
                />
                <YAxis
                  width={52}
                  tickFormatter={(v: number) => fmtQte(v)}
                  tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(v, name) => [fmtQte(Number(v), u), name]}
                  labelFormatter={(l) => {
                    const i = MOIS_COURTS.indexOf(String(l));
                    return i >= 0 ? `${MOIS_NOMS[i]} ${data.annee}` : String(l);
                  }}
                  contentStyle={{ borderRadius: 12, fontSize: 13 }}
                />
                <Legend
                  verticalAlign="top"
                  height={28}
                  iconType="plainline"
                  wrapperStyle={{ fontSize: 13, fontWeight: 700, color: "var(--foreground)" }}
                />
                {aObjectif ? (
                  <Line
                    isAnimationActive={false}
                    type="linear"
                    dataKey="objectif"
                    name={cumul ? "Objectif cumulé" : "Objectif du mois"}
                    stroke={C_OBJECTIF}
                    strokeWidth={2}
                    strokeDasharray="6 4"
                    dot={false}
                    connectNulls
                  />
                ) : null}
                <Line
                  isAnimationActive={false}
                  type="linear"
                  dataKey="realise"
                  name={cumul ? "Réalisé cumulé" : "Réalisé"}
                  stroke={C_REALISE}
                  strokeWidth={2}
                  dot={{ r: 4, fill: C_REALISE, stroke: "var(--card)", strokeWidth: 2 }}
                  activeDot={{ r: 6 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
        <details className="mt-2 text-sm">
          <summary className="cursor-pointer font-bold text-forest">Voir les chiffres</summary>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[420px] text-right text-sm">
              <thead className="text-xs text-muted-foreground">
                <tr>
                  <th className="py-1 text-left">Mois</th>
                  <th className="py-1">Objectif</th>
                  <th className="py-1">Réalisé</th>
                  <th className="py-1">Écart</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {courbe.map((p) => (
                  <tr key={p.mois}>
                    <td className="py-1 text-left capitalize">{MOIS_NOMS[p.mois - 1]}</td>
                    <td className="py-1">{fmtQte(p.objectif, u)}</td>
                    <td className="py-1 font-bold">
                      {p.realise === null ? "—" : fmtQte(p.realise, u)}
                    </td>
                    <td className="py-1">
                      {p.realise !== null && p.objectif !== null
                        ? `${p.realise - p.objectif >= 0 ? "+" : ""}${fmtQte(p.realise - p.objectif, u)}`
                        : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </section>

      <section className="rounded-2xl border border-border bg-card p-3 md:p-4">
        <h3 className="text-lg font-extrabold">Part de chaque site</h3>
        <p className="text-sm text-muted-foreground">
          {parts.base === "realise"
            ? `Production réalisée en ${data.annee}, à date.`
            : parts.base === "objectif"
              ? `Pas encore de production : répartition des objectifs ${data.annee}.`
              : "Aucun site n'a d'objectif ni de production pour ce produit."}
        </p>
        {parts.parts.length ? (
          <div className="mt-2 grid items-center gap-3 md:grid-cols-[240px_1fr]">
            <div className="relative mx-auto h-[220px] w-[220px]" data-testid="camembert-sites">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={parts.parts.map((p) => ({
                      nom: p.site.nom,
                      valeur: p.quantite,
                      rang: p.rang,
                    }))}
                    dataKey="valeur"
                    nameKey="nom"
                    innerRadius={62}
                    outerRadius={104}
                    startAngle={90}
                    endAngle={-270}
                    stroke="var(--card)"
                    strokeWidth={2}
                    isAnimationActive={false}
                  >
                    {parts.parts.map((p) => (
                      <Cell key={p.site.id} fill={couleurSite(rangs.get(p.site.id) ?? p.rang)} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(v, name) => [
                      `${fmtQte(Number(v), u)} · ${fmtPct((Number(v) / parts.total) * 100)}`,
                      name,
                    ]}
                    contentStyle={{ borderRadius: 12, fontSize: 13 }}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-xs text-muted-foreground">Total</span>
                <span className="text-lg leading-tight font-extrabold">
                  {fmtQte(parts.total, u)}
                </span>
              </div>
            </div>
            <ul className="space-y-1.5 text-sm" aria-label="Part de chaque site">
              {parts.parts.map((p) => (
                <li key={p.site.id} className="flex items-center gap-2">
                  <span
                    className="inline-block size-3 shrink-0 rounded-sm"
                    style={{ background: couleurSite(rangs.get(p.site.id) ?? p.rang) }}
                  />
                  <span className="min-w-0 flex-1 font-semibold">{p.site.nom}</span>
                  <span className="text-muted-foreground">{fmtQte(p.quantite, u)}</span>
                  <b className="w-12 text-right">{fmtPct(p.part)}</b>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>
    </>
  );
}
