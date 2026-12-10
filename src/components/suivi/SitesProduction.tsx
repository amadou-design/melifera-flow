// Sites de production : superficies et part de chaque site dans la production.
import { useMemo, useState } from "react";

import {
  fmtHa,
  fmtPct,
  fmtQte,
  partsSites,
  surfacesSites,
  type VueProduction,
} from "@/lib/suivi/production";
import { cn } from "@/lib/utils";

// Validé (scripts dataviz) : séparation daltonisme OK ; valeurs toujours écrites à côté.
const C_PROD = "#16855a";
const C_SURF = "#e0a526";

/** Superficies exploitées par site (une seule série : part de la surface exploitée). */
export function SurfacesSites({ data }: { data: VueProduction }) {
  const s = useMemo(() => surfacesSites(data), [data]);
  if (!s.sites.length) return null;
  const max = Math.max(
    ...s.sites.map((x) => Number(x.site.superficie_ha ?? x.site.superficie_exploitee_ha ?? 0)),
    1,
  );
  return (
    <section className="mt-8">
      <h2 className="text-xl font-extrabold">Sites exploités</h2>
      <p className="text-sm text-muted-foreground">
        {fmtHa(s.exploitee)} exploités sur {fmtHa(s.totale)}
        {s.location > 0 ? ` · dont ${fmtHa(s.location)} en location` : ""}
        {s.disponible > 0 ? ` · ${fmtHa(s.disponible)} disponibles` : ""}
      </p>
      <ul className="mt-3 divide-y divide-border rounded-2xl border border-border bg-card">
        {s.sites.map(({ site, part }) => {
          const tot = Number(site.superficie_ha ?? site.superficie_exploitee_ha ?? 0);
          const exp = Number(site.superficie_exploitee_ha ?? 0);
          return (
            <li
              key={site.id}
              className="grid gap-1 px-4 py-3 md:grid-cols-[220px_1fr_150px] md:items-center md:gap-4"
            >
              <div>
                <p className="font-bold">
                  {site.nom}
                  {site.foncier === "location" ? (
                    <span className="ml-1.5 rounded-full bg-muted px-2 py-0.5 text-[11px] font-bold text-muted-foreground">
                      Location
                    </span>
                  ) : null}
                </p>
                <p className="text-xs text-muted-foreground">
                  {(site.cultures ?? []).map((c) => c.libelle).join(", ") || "Aucune culture"}
                </p>
              </div>
              <div
                className="relative h-3 rounded-full bg-muted"
                style={{ width: `${Math.max(4, (tot / max) * 100)}%` }}
                role="img"
                aria-label={`${site.nom} : ${fmtHa(exp)} exploités sur ${fmtHa(tot)}`}
                title={`${fmtHa(exp)} exploités sur ${fmtHa(tot)}`}
              >
                <div
                  className="h-3 rounded-full bg-forest"
                  style={{ width: tot > 0 ? `${(exp / tot) * 100}%` : "0%" }}
                />
              </div>
              <p className="text-sm md:text-right">
                <b>{fmtHa(exp)}</b>
                <span className="text-muted-foreground"> / {fmtHa(tot)}</span>
                {site.a_confirmer ? (
                  <span className="block text-[11px] text-honey-ink">à confirmer</span>
                ) : null}
                {part !== null && part > 0 ? (
                  <span className="block text-[11px] text-muted-foreground">
                    {fmtPct(part)} de la surface exploitée
                  </span>
                ) : null}
              </p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/**
 * Pour un produit : part de chaque site dans la production (réalisé de
 * l'année) face à sa part de la surface consacrée à ce produit, et
 * rendement par hectare.
 */
export function PartsSites({ data }: { data: VueProduction }) {
  const produits = useMemo(
    () =>
      data.produits.filter(
        (p) =>
          p.source === "saisie" &&
          data.sites.some(
            (s) =>
              (s.cultures ?? []).some((c) => c.produit_id === p.id) ||
              data.realise.some((r) => r.produit_id === p.id && r.site_id === s.id),
          ),
      ),
    [data],
  );
  const parDefaut = useMemo(() => {
    let best = produits[0]?.id ?? "";
    let n = 0;
    for (const p of produits) {
      const k = partsSites(data, p.id).lignes.length;
      if (k > n) {
        n = k;
        best = p.id;
      }
    }
    return best;
  }, [data, produits]);
  const [choix, setChoix] = useState<string | null>(null);
  const produit = produits.find((p) => p.id === (choix ?? parDefaut));
  if (!produit) return null;
  const parts = partsSites(data, produit.id);
  const u = produit.unite;

  return (
    <section className="mt-8">
      <h2 className="text-xl font-extrabold">Part de chaque site : production et surface</h2>
      <p className="text-sm text-muted-foreground">
        Réalisé {data.annee} à date. Un site dont la part de production dépasse sa part de surface
        produit plus par hectare que la moyenne.
      </p>
      <div className="mt-3 flex flex-wrap gap-2" role="tablist" aria-label="Produit">
        {produits.map((p) => (
          <button
            key={p.id}
            type="button"
            role="tab"
            aria-selected={p.id === produit.id}
            onClick={() => setChoix(p.id)}
            className={cn(
              "min-h-[44px] rounded-full border px-4 text-sm font-bold",
              p.id === produit.id ? "border-forest bg-forest text-white" : "border-border bg-card",
            )}
          >
            {p.nom}
          </button>
        ))}
      </div>

      <div className="mt-3 rounded-2xl border border-border bg-card p-4 md:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm">
            Total : <b>{fmtQte(parts.totalRealise, u)}</b> sur <b>{fmtHa(parts.totalSurface)}</b>
            {parts.totalSurface > 0 && parts.totalRealise > 0 ? (
              <span className="text-muted-foreground">
                {" "}
                · moyenne {fmtQte(parts.totalRealise / parts.totalSurface, u)}/ha
              </span>
            ) : null}
          </p>
          <ul className="flex gap-4 text-xs font-bold text-ink" aria-label="Légende">
            <li className="flex items-center gap-1.5">
              <span className="inline-block size-3 rounded-sm" style={{ background: C_PROD }} />{" "}
              Part de la production
            </li>
            <li className="flex items-center gap-1.5">
              <span className="inline-block size-3 rounded-sm" style={{ background: C_SURF }} />{" "}
              Part de la surface
            </li>
          </ul>
        </div>

        <ul className="mt-4 space-y-4">
          {parts.lignes.map((l) => (
            <li
              key={l.site.id}
              className="grid gap-1.5 md:grid-cols-[170px_1fr_170px] md:items-center md:gap-4"
            >
              <p className="font-bold">{l.site.nom}</p>
              <div className="space-y-[2px]">
                <Barre
                  couleur={C_PROD}
                  pct={l.partProduction}
                  titre={`${l.site.nom} : ${fmtQte(l.realise, u)} réalisés, ${fmtPct(l.partProduction)} de la production`}
                  vide={parts.totalRealise > 0 ? "0 %" : "pas encore de production"}
                />
                <Barre
                  couleur={C_SURF}
                  pct={l.partSurface}
                  titre={`${l.site.nom} : ${fmtHa(l.surface)}, ${fmtPct(l.partSurface)} de la surface`}
                  vide="surface à préciser"
                />
              </div>
              <p className="text-sm md:text-right">
                <b>{fmtQte(l.realise, u)}</b>
                <span className="text-muted-foreground"> · {fmtHa(l.surface)}</span>
                <span className="block text-xs text-muted-foreground">
                  {l.rendement !== null ? `${fmtQte(l.rendement, u)}/ha` : "—/ha"}
                  {l.rendementObjectif !== null
                    ? ` · objectif ${fmtQte(l.rendementObjectif, u)}/ha`
                    : ""}
                  {l.aConfirmer ? " · surface à confirmer" : ""}
                </span>
              </p>
            </li>
          ))}
        </ul>
        {parts.surfacesInconnues > 0 ? (
          <p className="mt-3 text-xs text-muted-foreground">
            {parts.surfacesInconnues} site{parts.surfacesInconnues > 1 ? "s" : ""} sans surface pour
            ce produit : renseignez-la dans « Objectifs par site » pour calculer sa part.
          </p>
        ) : null}
      </div>
    </section>
  );
}

function Barre({
  couleur,
  pct,
  titre,
  vide,
}: {
  couleur: string;
  pct: number | null;
  titre: string;
  vide: string;
}) {
  return (
    <div className="flex items-center gap-2" title={titre} role="img" aria-label={titre}>
      <div className="h-4 flex-1">
        {pct !== null && pct > 0 ? (
          <div
            className="h-4 rounded-r-[4px]"
            style={{ width: `${Math.max(1.5, pct)}%`, background: couleur }}
          />
        ) : null}
      </div>
      <span className="w-[86px] shrink-0 text-right text-xs font-bold text-ink tabular-nums">
        {pct !== null ? (
          fmtPct(pct)
        ) : (
          <span className="font-normal text-muted-foreground">{vide}</span>
        )}
      </span>
    </div>
  );
}
