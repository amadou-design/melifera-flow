// Éléments partagés des écrans Stocks : pastille d'alerte, barre des jours
// de stock, tableaux aliment et viande, historique des saisies.
import { Ban } from "lucide-react";
import type { ReactNode } from "react";

import { fmtDateTime, fmtDay, fmtKg } from "@/lib/suivi/dates";
import {
  alerteAliment,
  alerteViande,
  CATEGORIE_VIANDE_LABEL,
  fmtFcfa,
  TONE_CLASS,
  type LigneAliment,
  type LigneViande,
} from "@/lib/suivi/stocks";
import { cn } from "@/lib/utils";

export function Pastille({
  tone,
  children,
}: {
  tone: keyof typeof TONE_CLASS;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold whitespace-nowrap",
        TONE_CLASS[tone],
      )}
    >
      {children}
    </span>
  );
}

const BAR_TONE: Record<keyof typeof TONE_CLASS, string> = {
  bad: "bg-wx-bad",
  warn: "bg-wx-warn",
  ok: "bg-wx-ok",
  gray: "bg-wx-gray",
};

/**
 * Jours de stock sur une échelle de 0 à 30 jours, repères à 7 et 14 jours
 * (seuils des alertes rouge et orange). Le libellé est toujours écrit à
 * côté : la couleur n'est jamais la seule information.
 */
export function BarreJours({
  jours,
  tone,
  max = 30,
}: {
  jours: number | null;
  tone: keyof typeof TONE_CLASS;
  max?: number;
}) {
  const pct = jours === null ? 0 : Math.max(2, Math.min(100, (Number(jours) / max) * 100));
  return (
    <div className="relative h-2.5 w-full rounded-full bg-muted" aria-hidden>
      <div className={cn("h-full rounded-full", BAR_TONE[tone])} style={{ width: `${pct}%` }} />
      {[7, 14].map((j) => (
        <span
          key={j}
          className="absolute -top-0.5 h-3.5 w-px bg-ink/30"
          style={{ left: `${(j / max) * 100}%` }}
        />
      ))}
    </div>
  );
}

const kgj = (n: number) =>
  `${Number(n).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} kg/j`;

/** Stock d'aliment, une ligne par aliment (cartes sur téléphone, tableau à partir de md). */
export function TableAliment({ lignes, site }: { lignes: LigneAliment[]; site?: boolean }) {
  const suivis = lignes.filter((l) => l.alerte !== "non_suivi");
  const nonSuivis = lignes.filter((l) => l.alerte === "non_suivi");
  return (
    <div>
      <div className="hidden grid-cols-[minmax(0,1.6fr)_1fr_1fr_minmax(0,1.6fr)_1fr] gap-3 border-b border-border px-4 pb-2 text-sm font-bold text-muted-foreground md:grid">
        <span>Aliment</span>
        <span className="text-right">En stock</span>
        <span className="text-right">Consommé</span>
        <span>Jours de stock (repères 7 et 14 j)</span>
        <span className="text-right">Valeur</span>
      </div>
      <ul className="divide-y divide-border">
        {suivis.map((l) => {
          const a = alerteAliment(l);
          return (
            <li
              key={`${l.aliment_id}-${site ? (l as { site_id?: string }).site_id : ""}`}
              className="grid grid-cols-2 items-center gap-x-3 gap-y-1.5 px-4 py-3 md:grid-cols-[minmax(0,1.6fr)_1fr_1fr_minmax(0,1.6fr)_1fr]"
              data-testid={`stock-aliment-${l.aliment_id}`}
            >
              <span className="min-w-0 font-bold">
                {l.nom}
                <span className="block text-xs font-normal text-muted-foreground">
                  {l.base === "inventaire"
                    ? `Compté le ${fmtDay(l.dernier_inventaire)}`
                    : `Depuis la réception du ${fmtDay(l.depuis ? addOne(l.depuis) : null)}`}
                  {l.derniere_entree &&
                  l.base === "inventaire" &&
                  l.derniere_entree > (l.dernier_inventaire ?? "")
                    ? ` · reçu le ${fmtDay(l.derniere_entree)}`
                    : ""}
                </span>
              </span>
              <span
                className={cn(
                  "text-right text-lg font-extrabold tabular-nums",
                  (l.stock_kg ?? 0) < 0 && "text-wx-bad",
                )}
              >
                {fmtKg(l.stock_kg)}
              </span>
              <span className="text-sm whitespace-nowrap text-muted-foreground tabular-nums md:text-right">
                <span className="md:hidden">Consommé : </span>
                {l.conso_jour > 0 ? kgj(l.conso_jour) : "—"}
              </span>
              <span className="col-span-2 flex items-center gap-2 md:col-span-1">
                <span className="flex-1">
                  <BarreJours jours={l.jours_restants} tone={a.tone} />
                </span>
                <Pastille tone={a.tone}>{a.label}</Pastille>
              </span>
              <span className="text-sm tabular-nums md:text-right md:text-base">
                <span className="text-muted-foreground md:hidden">Valeur : </span>
                {fmtFcfa(l.valeur)}
              </span>
            </li>
          );
        })}
      </ul>
      {nonSuivis.length ? (
        <p className="border-t border-border px-4 py-3 text-sm text-muted-foreground">
          Distribués sans stock saisi : {nonSuivis.map((l) => l.nom).join(", ")}.
        </p>
      ) : null}
    </div>
  );
}

// Sans inventaire, le stock part de la première réception (veille + 1).
function addOne(s: string): string {
  const d = new Date(`${s.slice(0, 10)}T12:00:00`);
  d.setDate(d.getDate() + 1);
  return d.toISOString().slice(0, 10);
}

/** Stock de viande par morceau, regroupé par catégorie avec sous-totaux. */
export function TableViande({ lignes }: { lignes: LigneViande[] }) {
  const cats = (["boeuf", "abats", "volaille"] as const)
    .map((c) => ({ c, rows: lignes.filter((l) => l.categorie === c) }))
    .filter((x) => x.rows.length);
  const max = Math.max(1, ...lignes.map((l) => Number(l.stock_kg)));
  return (
    <div>
      <div className="hidden grid-cols-[minmax(0,1.6fr)_minmax(0,1.6fr)_1fr_1fr_1fr] gap-3 border-b border-border px-4 pb-2 text-sm font-bold text-muted-foreground md:grid">
        <span>Morceau</span>
        <span>En stock</span>
        <span className="text-right">Sorti (30 j)</span>
        <span className="text-right">Valeur</span>
        <span className="text-right">État</span>
      </div>
      {cats.map(({ c, rows }) => {
        const kg = rows.reduce((s, l) => s + Math.max(0, Number(l.stock_kg)), 0);
        const val = rows.reduce((s, l) => s + Number(l.valeur ?? 0), 0);
        return (
          <section key={c}>
            <h3 className="flex flex-wrap justify-between gap-2 bg-muted/60 px-4 py-2 text-sm font-extrabold">
              <span>{CATEGORIE_VIANDE_LABEL[c]}</span>
              <span className="tabular-nums">
                {fmtKg(kg)} · {fmtFcfa(val)}
              </span>
            </h3>
            <ul className="divide-y divide-border">
              {rows.map((l) => {
                const a = alerteViande(l);
                return (
                  <li
                    key={l.morceau_id}
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-4 py-2.5 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1.6fr)_1fr_1fr_1fr]"
                    data-testid={`stock-viande-${l.morceau_id}`}
                  >
                    <span className="min-w-0 font-bold">{l.nom}</span>
                    <span className="flex items-center gap-2 max-md:justify-end">
                      <span
                        className="hidden h-2.5 flex-1 rounded-full bg-muted md:block"
                        aria-hidden
                      >
                        <span
                          className="block h-full rounded-full bg-forest"
                          style={{ width: `${Math.max(0, (Number(l.stock_kg) / max) * 100)}%` }}
                        />
                      </span>
                      <b
                        className={cn(
                          "w-20 text-right tabular-nums",
                          Number(l.stock_kg) < 0 && "text-wx-bad",
                        )}
                      >
                        {fmtKg(l.stock_kg)}
                      </b>
                    </span>
                    <span className="text-sm text-muted-foreground tabular-nums md:text-right">
                      <span className="md:hidden">Sorti 30 j : </span>
                      {fmtKg(l.sorties_30j)}
                    </span>
                    <span className="text-right text-sm tabular-nums">
                      <span className="text-muted-foreground md:hidden">Valeur </span>
                      {fmtFcfa(l.valeur)}
                    </span>
                    <span className="col-span-2 md:col-span-1 md:text-right">
                      <Pastille tone={a.tone}>{a.label}</Pastille>
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

/** Historique des saisies, avec annulation quand elle est permise. */
export function ListeSaisies({
  items,
  onAnnuler,
  busy,
}: {
  items: {
    operation: string;
    titre: ReactNode;
    detail: ReactNode;
    auteur: string;
    recue_le: string;
    annulee: boolean;
    annulable: boolean;
  }[];
  onAnnuler: (operation: string) => void;
  busy: string | null;
}) {
  if (!items.length)
    return (
      <p className="rounded-2xl border border-border bg-card p-4 text-muted-foreground">
        Aucune saisie ces dernières semaines.
      </p>
    );
  return (
    <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
      {items.map((m) => (
        <li
          key={m.operation}
          className={cn("flex flex-wrap items-center gap-3 px-4 py-3", m.annulee && "opacity-50")}
        >
          <span className="min-w-0 flex-1">
            <b>{m.titre}</b>
            {m.annulee ? " · annulée" : ""}
            <span className="block text-sm">{m.detail}</span>
            <span className="block text-xs text-muted-foreground">
              Saisi par {m.auteur}, {fmtDateTime(m.recue_le)}
            </span>
          </span>
          {m.annulable ? (
            <button
              type="button"
              disabled={busy === m.operation}
              onClick={() => onAnnuler(m.operation)}
              className="flex min-h-[40px] items-center gap-1 rounded-lg border border-border px-3 text-sm font-bold disabled:opacity-60"
            >
              <Ban className="size-4" /> Annuler
            </button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

export function Onglets<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { id: T; label: string }[];
  onChange: (v: T) => void;
}) {
  if (options.length < 2) return null;
  return (
    <div className="mb-4 flex gap-1 rounded-xl bg-muted p-1" role="tablist">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="tab"
          aria-selected={value === o.id}
          onClick={() => onChange(o.id)}
          className={cn(
            "min-h-[48px] flex-1 rounded-lg px-3 text-sm font-bold",
            value === o.id ? "bg-card text-forest shadow-sm" : "text-muted-foreground",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
