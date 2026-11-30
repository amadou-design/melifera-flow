import { createFileRoute, Link } from "@tanstack/react-router";
import { AlertTriangle, Beef, Wheat } from "lucide-react";
import { useEffect, useState } from "react";

import { Tuile } from "@/components/suivi/ElevageUi";
import { Pastille, TableAliment, TableViande } from "@/components/suivi/StocksUi";
import { RequireSuivi, SuiviShell } from "@/components/suivi/SuiviShell";
import { suiviApi } from "@/lib/suivi/api";
import { fmtDay, fmtKg, isoDay } from "@/lib/suivi/dates";
import {
  alerteAliment,
  alerteViande,
  fmtFcfaCourt,
  MOTIF_LABEL,
  STOCK_LECTURE_ROLES,
  type MotifViande,
  type VueStocks,
} from "@/lib/suivi/stocks";

export const Route = createFileRoute("/suivi/stocks/")({
  head: () => ({
    meta: [
      { title: "Stocks — MELIFERA Suivi Projets" },
      {
        name: "description",
        content:
          "Stock d'aliment du bétail et stock de viande par morceau : quantités, valeur, alertes.",
      },
      { property: "og:title", content: "Stocks — MELIFERA Suivi Projets" },
      { property: "og:description", content: "Aliment et viande en stock." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <RequireSuivi role={[...STOCK_LECTURE_ROLES]}>
      <Stocks />
    </RequireSuivi>
  ),
});

function Stocks() {
  const [data, setData] = useState<VueStocks | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    suiviApi
      .stocks()
      .then((d) => alive && setData(d))
      .catch((e: unknown) => alive && setErr(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
    };
  }, []);

  if (err)
    return (
      <SuiviShell>
        <p className="rounded-2xl border border-border bg-card p-6">
          Impossible de charger les stocks : {err}
        </p>
      </SuiviShell>
    );
  if (!data)
    return (
      <SuiviShell>
        <p className="text-muted-foreground">Chargement…</p>
      </SuiviShell>
    );

  const valAliment = data.aliment.reduce((s, l) => s + Number(l.valeur ?? 0), 0);
  const valViande = data.viande.reduce((s, l) => s + Number(l.valeur ?? 0), 0);
  const kgViande = data.viande.reduce((s, l) => s + Math.max(0, Number(l.stock_kg)), 0);
  const ventes30 = data.viande.reduce((s, l) => s + Number(l.ventes_30j ?? 0), 0);

  const alertes = [
    ...data.aliment
      .filter((l) => ["critique", "bas", "incoherent"].includes(l.alerte))
      .map((l) => {
        const a = alerteAliment(l);
        return {
          key: `a-${l.site_id}-${l.aliment_id}`,
          tone: a.tone,
          rang: l.alerte === "bas" ? 1 : 0,
          texte:
            l.alerte === "incoherent"
              ? `${l.nom} : le stock calculé est négatif, un inventaire est à faire`
              : `${l.nom} : ${fmtKg(l.stock_kg)}, ${a.label.replace("restants", "de consommation")}`,
          quoi: "Aliment",
        };
      }),
    ...data.viande
      .filter((l) => ["rupture", "bas", "incoherent"].includes(l.alerte))
      .map((l) => {
        const a = alerteViande(l);
        return {
          key: `v-${l.morceau_id}`,
          tone: a.tone,
          rang: l.alerte === "bas" ? 1 : 0,
          texte:
            l.alerte === "rupture"
              ? `${l.nom} : en rupture (${fmtKg(l.sorties_30j)} sortis sur 30 jours)`
              : l.alerte === "incoherent"
                ? `${l.nom} : le stock calculé est négatif, un inventaire est à faire`
                : `${l.nom} : ${fmtKg(l.stock_kg)}, ${a.label}`,
          quoi: "Viande",
        };
      }),
  ].sort((a, b) => a.rang - b.rang);

  const sites = [...new Set(data.aliment.map((l) => l.site))];

  return (
    <SuiviShell>
      <p className="text-xs font-bold tracking-wider text-muted-foreground uppercase">
        Au {fmtDay(isoDay())}
      </p>
      <h1 className="text-[30px] font-extrabold md:text-[34px]">Stocks</h1>
      <p className="text-muted-foreground">
        Aliment du bétail (sorties déduites des distributions) et viande en chambre froide.
      </p>

      <section className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tuile
          label="Aliment en stock"
          value={fmtFcfaCourt(valAliment)}
          hint="au prix d'achat moyen"
        />
        <Tuile
          label="Viande en stock"
          value={fmtFcfaCourt(valViande)}
          hint={`${fmtKg(kgViande)} au prix de référence`}
        />
        <Tuile
          label="Viande sortie (30 j)"
          value={fmtFcfaCourt(ventes30)}
          hint="ventes et livraisons"
        />
        <Tuile
          label="Alertes"
          value={alertes.length}
          tone={alertes.length ? "bad" : "ok"}
          hint={alertes.length ? "à traiter, détail ci-dessous" : "rien à signaler"}
        />
      </section>

      {alertes.length ? (
        <section
          className="mt-5 rounded-2xl border border-wx-bad/30 bg-card p-4"
          aria-labelledby="alertes"
          data-testid="alertes-stocks"
        >
          <h2 id="alertes" className="flex items-center gap-2 font-extrabold">
            <AlertTriangle className="size-5 text-wx-bad" /> À traiter
          </h2>
          <ul className="mt-2 space-y-1.5">
            {alertes.map((a) => (
              <li key={a.key} className="flex flex-wrap items-center gap-2 text-sm">
                <Pastille tone={a.tone}>{a.quoi}</Pastille>
                <span>{a.texte}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="mt-6 rounded-2xl border border-border bg-card pt-4">
        <div className="flex flex-wrap items-center gap-2 px-4 pb-3">
          <Wheat className="size-5 text-forest" />
          <h2 className="flex-1 text-lg font-extrabold">Aliment du bétail</h2>
          {data.droits.aliment_saisie ? (
            <Link
              to="/suivi/stocks/aliment"
              className="flex min-h-[44px] items-center rounded-xl border border-input px-3 text-sm font-bold"
            >
              Réception et inventaire
            </Link>
          ) : null}
        </div>
        {data.aliment.length === 0 ? (
          <p className="px-4 pb-4 text-muted-foreground">
            Aucun stock d'aliment saisi. Le responsable embouche saisit les réceptions et
            l'inventaire depuis la tablette.
          </p>
        ) : (
          sites.map((s) => (
            <div key={s}>
              {sites.length > 1 ? (
                <h3 className="bg-muted/60 px-4 py-2 text-sm font-extrabold">{s}</h3>
              ) : null}
              <TableAliment lignes={data.aliment.filter((l) => l.site === s)} site />
            </div>
          ))
        )}
      </section>

      <section className="mt-6 rounded-2xl border border-border bg-card pt-4">
        <div className="flex flex-wrap items-center gap-2 px-4 pb-3">
          <Beef className="size-5 text-forest" />
          <h2 className="flex-1 text-lg font-extrabold">Viande par morceau</h2>
          {data.droits.viande_gestion || data.droits.viande_sortie ? (
            <Link
              to="/suivi/stocks/viande"
              className="flex min-h-[44px] items-center rounded-xl border border-input px-3 text-sm font-bold"
            >
              Entrées et sorties
            </Link>
          ) : null}
        </div>
        {data.viande.length === 0 ? (
          <p className="px-4 pb-4 text-muted-foreground">
            Aucun stock de viande saisi. Le responsable valorisation saisit les découpes, les
            sorties et l'inventaire.
          </p>
        ) : (
          <TableViande lignes={data.viande} />
        )}
      </section>

      {data.derniers.length ? (
        <section className="mt-6">
          <h2 className="mb-2 text-lg font-extrabold">Dernières saisies</h2>
          <ul className="divide-y divide-border rounded-2xl border border-border bg-card text-sm">
            {data.derniers.map((m, i) => (
              <li key={i} className="px-4 py-2.5">
                <b>{fmtDay(m.date)}</b> ·{" "}
                {m.genre === "aliment"
                  ? m.type === "inventaire"
                    ? "Inventaire aliment"
                    : "Réception d'aliment"
                  : `${m.type === "inventaire" ? "Inventaire" : MOTIF_LABEL[m.motif as MotifViande]} viande`}{" "}
                · {fmtKg(m.kg)}
                {m.tiers ? ` · ${m.tiers}` : ""}
                <span className="block text-xs text-muted-foreground">
                  {m.detail} · par {m.qui}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </SuiviShell>
  );
}
