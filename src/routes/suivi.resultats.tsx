import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { ProductionTabs } from "@/components/suivi/ProductionTabs";
import { RequireSuivi, SuiviShell } from "@/components/suivi/SuiviShell";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { suiviApi, type ResultatMensuel } from "@/lib/suivi/api";
import { cn } from "@/lib/utils";

// Résultats mensuels de l'embouche bovine (entrées, sorties, marge), réservés
// au Président et à la Direction générale (contrôlé aussi par la base).
export const Route = createFileRoute("/suivi/resultats")({
  head: () => ({
    meta: [
      { title: "Résultats embouche — MELIFERA Suivi Projets" },
      { name: "description", content: "Entrées, sorties et marge mois par mois de l'embouche bovine." },
      { property: "og:title", content: "Résultats embouche — MELIFERA Suivi Projets" },
      { property: "og:description", content: "Entrées, sorties et marge mois par mois." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <RequireSuivi role={["president", "dg"]}>
      <Resultats />
    </RequireSuivi>
  ),
});

const MOIS = ["Janv.", "Févr.", "Mars", "Avr.", "Mai", "Juin", "Juil.", "Août", "Sept.", "Oct.", "Nov.", "Déc."];
const moisDe = (iso: string) => MOIS[Number(iso.slice(5, 7)) - 1] ?? iso;
const fcfa = (n: number | null) =>
  n === null ? "—" : `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(n)} F`;
const millions = (n: number | null) =>
  n === null ? "—" : `${(n / 1e6).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} M`;
const pct = (m: number | null, ca: number | null) =>
  m === null || !ca ? "—" : `${((m / ca) * 100).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %`;
const ton = (n: number | null) => (n === null ? "" : n < 0 ? "text-wx-bad" : "text-forest");

function Resultats() {
  const [rows, setRows] = useState<ResultatMensuel[] | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    suiviApi
      .resultats("embouche")
      .then(setRows)
      .catch((e: unknown) => setErr(e instanceof Error ? e.message : String(e)));
  }, []);

  const totaux = useMemo(() => {
    const r = rows ?? [];
    const sum = (k: keyof ResultatMensuel) => r.reduce((a, x) => a + (Number(x[k]) || 0), 0);
    return { entre: sum("chiffre_affaires"), sorti: sum("couts_directs"), gagne: sum("marge_brute"), abattus: sum("abattus") };
  }, [rows]);

  const courbe = useMemo(() => {
    let cumul = 0;
    return (rows ?? []).map((r) => {
      cumul += r.marge_brute ?? 0;
      return {
        mois: moisDe(r.mois),
        entre: r.chiffre_affaires,
        sorti: r.couts_directs,
        marge: r.marge_brute,
        margePct: r.marge_brute !== null && r.chiffre_affaires ? (r.marge_brute / r.chiffre_affaires) * 100 : null,
        cumul,
      };
    });
  }, [rows]);

  return (
    <SuiviShell>
      <ProductionTabs />
      <h1 className="text-2xl font-extrabold">Résultats de l'embouche bovine</h1>
      <p className="text-muted-foreground">
        Ce qui est entré (ventes), sorti (coûts directs) et gagné (marge brute), mois par mois en 2026.
      </p>
      {err ? <p className="mt-4 text-wx-bad">Impossible de charger les résultats : {err}</p> : null}
      {!rows && !err ? <p className="mt-4 text-muted-foreground">Chargement…</p> : null}
      {rows ? (
        <>
          <section className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
            {[
              { l: "Entré (ventes + stock)", v: millions(totaux.entre), c: "" },
              { l: "Sorti (coûts directs)", v: millions(totaux.sorti), c: "" },
              { l: "Gagné (marge cumulée)", v: millions(totaux.gagne), c: ton(totaux.gagne) },
              { l: "Bœufs abattus", v: String(totaux.abattus), c: "" },
            ].map((k) => (
              <div key={k.l} className="rounded-2xl border border-border bg-card p-4">
                <p className="text-sm text-muted-foreground">{k.l}</p>
                <p className={cn("mt-1 text-2xl font-extrabold", k.c)}>{k.v}</p>
              </div>
            ))}
          </section>
          <p className="mt-2 text-xs text-muted-foreground">Mai est exclu des totaux d'entrée et de marge (chiffre en erreur dans le fichier source).</p>

          <Tabs defaultValue="tableau" className="mt-5">
            <TabsList>
              <TabsTrigger value="tableau">Par mois</TabsTrigger>
              <TabsTrigger value="graphique">Graphique</TabsTrigger>
            </TabsList>
            <TabsContent value="tableau">
              <div className="overflow-x-auto rounded-2xl border border-border bg-card">
                <table className="w-full min-w-[640px] text-sm">
                  <thead className="text-left text-muted-foreground">
                    <tr>
                      {["Mois", "Bœufs", "Entré", "Sorti", "Gagné", "Marge %"].map((h) => (
                        <th key={h} className="px-3 py-2 font-bold">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.mois} className="border-t border-border align-top">
                        <td className="px-3 py-2 font-bold">
                          {moisDe(r.mois)}
                          {r.note ? <p className="max-w-[220px] text-xs font-normal text-muted-foreground">{r.note}</p> : null}
                        </td>
                        <td className="px-3 py-2">{r.abattus ?? "—"}</td>
                        <td className="px-3 py-2">{fcfa(r.chiffre_affaires)}</td>
                        <td className="px-3 py-2">{fcfa(r.couts_directs)}</td>
                        <td className={cn("px-3 py-2 font-bold", ton(r.marge_brute))}>{fcfa(r.marge_brute)}</td>
                        <td className={cn("px-3 py-2", ton(r.marge_brute))}>{pct(r.marge_brute, r.chiffre_affaires)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </TabsContent>
            <TabsContent value="graphique" className="space-y-5">
              <div className="rounded-2xl border border-border bg-card p-4">
                <h2 className="font-extrabold">Entré, sorti et marge par mois</h2>
                <div className="mt-3 h-80">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={courbe}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                      <XAxis dataKey="mois" />
                      <YAxis tickFormatter={(v: number) => `${(v / 1e6).toFixed(0)} M`} />
                      <Tooltip formatter={(v) => fcfa(typeof v === "number" ? v : null)} />
                      <Legend />
                      <ReferenceLine y={0} stroke="var(--muted-foreground)" />
                      <Bar dataKey="entre" name="Entré" fill="var(--primary)" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="sorti" name="Sorti" fill="var(--accent-foreground)" opacity={0.45} radius={[4, 4, 0, 0]} />
                      <Line dataKey="marge" name="Gagné" stroke="var(--forest, #2f7d4f)" strokeWidth={3} connectNulls />
                      <Line dataKey="cumul" name="Marge cumulée" stroke="#C49A4A" strokeWidth={2} strokeDasharray="5 4" />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </div>
              <div className="rounded-2xl border border-border bg-card p-4">
                <h2 className="font-extrabold">Courbe d'avancement de la marge (%)</h2>
                <div className="mt-3 h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={courbe}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                      <XAxis dataKey="mois" />
                      <YAxis tickFormatter={(v: number) => `${v} %`} />
                      <Tooltip formatter={(v) => (typeof v === "number" ? `${v.toFixed(1)} %` : "—")} />
                      <ReferenceLine y={0} stroke="var(--muted-foreground)" />
                      <Line dataKey="margePct" name="Marge %" stroke="#203E6C" strokeWidth={3} dot={{ r: 4 }} connectNulls />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </TabsContent>
          </Tabs>
        </>
      ) : null}
    </SuiviShell>
  );
}
