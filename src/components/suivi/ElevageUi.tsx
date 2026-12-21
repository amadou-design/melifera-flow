// Éléments partagés des écrans Élevage : choix du site, saisies en attente,
// tuiles chiffrées et courbes (consommation, croissance).
import { Link } from "@tanstack/react-router";
import { CloudOff, RefreshCw, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { useOnline } from "@/components/suivi/SuiviShell";
import { fmtDay } from "@/lib/suivi/dates";
import { CATEGORIE_COULEUR, CATEGORIE_PLURIEL, type Categorie } from "@/lib/suivi/elevage";
import { usePeseeQueue } from "@/lib/suivi/queue-context";
import type { PendingPesee } from "@/lib/suivi/pesee-queue";
import { cn } from "@/lib/utils";

export const champ =
  "min-h-[52px] w-full rounded-xl border bg-card px-3.5 text-base focus:border-forest focus:outline-3 focus:outline-forest-soft";

export function SitePicker({
  sites,
  current,
  to,
}: {
  sites: { id: string; nom: string; tetes?: number }[];
  current: string;
  to:
    "/suivi/elevage" | "/suivi/elevage/aliment" | "/suivi/elevage/pesee" | "/suivi/stocks/aliment";
}) {
  if (sites.length < 2) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {sites.map((s) => (
        <Link
          key={s.id}
          to={to}
          search={{ site: s.id }}
          className={cn(
            "flex min-h-[44px] items-center rounded-full border px-4 text-sm font-semibold",
            s.id === current ? "border-forest bg-forest text-white" : "border-border bg-card",
          )}
        >
          {s.nom}
          {s.tetes !== undefined ? <span className="ml-1.5 opacity-70">({s.tetes})</span> : null}
        </Link>
      ))}
    </div>
  );
}

/** Saisies gardées sur l'appareil, en attente de réseau ou refusées. */
export function SaisiesEnAttente({
  siteId,
  types,
}: {
  siteId?: string;
  types?: NonNullable<PendingPesee["type"]>[];
}) {
  const { pending, syncing, flush, discard } = usePeseeQueue();
  const online = useOnline();
  const mine = pending.filter(
    (p) =>
      (siteId === undefined || p.siteId === siteId) &&
      (types === undefined || types.includes(p.type ?? "pesee")),
  );
  if (mine.length === 0) return null;
  const waiting = mine.filter((p) => !p.refus);
  return (
    <section className="mb-5 rounded-2xl border border-honey bg-honey-soft p-4" aria-live="polite">
      <div className="flex flex-wrap items-center gap-2">
        <CloudOff className="size-5 text-honey-ink" />
        <h2 className="flex-1 font-extrabold text-honey-ink">
          {waiting.length
            ? `${waiting.length} saisie${waiting.length > 1 ? "s" : ""} en attente de réseau`
            : "Saisies refusées"}
        </h2>
        {waiting.length ? (
          <button
            type="button"
            onClick={() => void flush()}
            disabled={syncing || !online}
            className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-honey-ink/40 bg-card px-3 text-sm font-bold disabled:opacity-60"
          >
            <RefreshCw className={cn("size-4", syncing && "animate-spin")} />
            {syncing ? "Envoi…" : "Envoyer"}
          </button>
        ) : null}
      </div>
      <ul className="mt-2 space-y-1.5 text-sm">
        {mine.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-card px-3 py-2">
            <span className="flex-1">
              <b>
                {p.type === "ration" ? "Aliment" : p.type === "production" ? "Récolte" : "Pesée"}
              </b>{" "}
              · {p.boucle} ·{" "}
              {p.type === "ration" && p.ration
                ? `${p.ration.alimentNom} ${p.ration.quantite} kg`
                : p.type === "production" && p.production
                  ? `${p.production.quantite} ${p.production.unite}`
                  : `${p.poids} kg`}
              {p.photo ? " · avec photo" : ""} · {fmtDay(p.date)}
              {p.refus ? (
                <span className="block font-semibold text-wx-bad">Refusée : {p.refus}</span>
              ) : null}
            </span>
            {p.refus ? (
              <button
                type="button"
                onClick={() => discard(p.id)}
                className="flex min-h-[40px] items-center gap-1 rounded-lg border border-border px-2.5 text-xs font-bold"
              >
                <Trash2 className="size-3.5" /> Retirer
              </button>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Tuile({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: "bad" | "ok" | undefined;
}) {
  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p
        className={cn(
          "mt-1 text-2xl font-extrabold",
          tone === "bad" && "text-wx-bad",
          tone === "ok" && "text-forest",
        )}
      >
        {value}
      </p>
      {hint ? <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

const axeKg = (v: number) => `${v.toLocaleString("fr-FR")}\u00a0kg`;

const kg = (v: unknown) =>
  typeof v === "number" ? `${v.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} kg` : "—";

/** Courbe de consommation journalière, une ligne par catégorie. */
export function CourbeConsoCategories({
  data,
  categories,
  avecTotal = false,
}: {
  data: ({ jour: string; total?: number } & Partial<Record<Categorie, number>>)[];
  categories: Categorie[];
  avecTotal?: boolean;
}) {
  return (
    <div className="h-72">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
          <XAxis dataKey="jour" tickFormatter={fmtDay} minTickGap={24} tick={{ fontSize: 12 }} />
          <YAxis width={76} tick={{ fontSize: 12 }} tickFormatter={axeKg} />
          <Tooltip labelFormatter={(l) => fmtDay(String(l))} formatter={(v) => kg(v)} />
          <Legend formatter={(v) => <span style={{ color: "var(--ink)" }}>{v}</span>} />
          {avecTotal ? (
            <Line
              isAnimationActive={false}
              dataKey="total"
              name="Total"
              stroke="var(--ink)"
              strokeWidth={2.5}
              dot={false}
            />
          ) : null}
          {categories.map((c) => (
            <Line
              isAnimationActive={false}
              key={c}
              dataKey={c}
              name={CATEGORIE_PLURIEL[c]}
              stroke={CATEGORIE_COULEUR[c]}
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 5 }}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

/**
 * Courbe de croissance : kilos gagnés en moyenne par tête depuis le début de la
 * période, par catégorie (base commune à 0 pour comparer des animaux de poids
 * très différents). L'infobulle rappelle le poids moyen.
 */
export function CourbeCroissanceCategories({
  data,
  categories,
}: {
  data: ({ jour: string } & Partial<Record<Categorie, number | null>>)[];
  categories: Categorie[];
}) {
  const base: Partial<Record<Categorie, number>> = {};
  const rows = data.map((r) => {
    const out: Record<string, number | string | null> = { jour: r.jour };
    for (const c of categories) {
      const v = r[c];
      if (v === null || v === undefined) {
        out[c] = null;
        continue;
      }
      if (base[c] === undefined) base[c] = Number(v);
      out[c] = Math.round((Number(v) - base[c]!) * 10) / 10;
      out[`${c}_poids`] = Number(v);
    }
    return out;
  });
  return (
    <div className="h-72">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={rows} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
          <XAxis dataKey="jour" tickFormatter={fmtDay} tick={{ fontSize: 12 }} />
          <YAxis width={76} tick={{ fontSize: 12 }} tickFormatter={(v: number) => `+${axeKg(v)}`} />
          <Tooltip
            labelFormatter={(l) => fmtDay(String(l))}
            formatter={(v, _n, item) => {
              const key = `${String(item.dataKey)}_poids`;
              const poids = (item.payload as Record<string, unknown>)[key];
              return `+${kg(v)} (poids moyen ${kg(poids)})`;
            }}
          />
          <Legend formatter={(v) => <span style={{ color: "var(--ink)" }}>{v}</span>} />
          {categories.map((c) => (
            <Line
              isAnimationActive={false}
              key={c}
              dataKey={c}
              name={CATEGORIE_PLURIEL[c]}
              stroke={CATEGORIE_COULEUR[c]}
              strokeWidth={2}
              dot={{ r: 4 }}
              connectNulls
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Consommation journalière d'un animal (barres). */
export function BarresConso({
  data,
  couleur,
}: {
  data: { jour: string; kg: number }[];
  couleur: string;
}) {
  return (
    <div className="h-64">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
          <XAxis dataKey="jour" tickFormatter={fmtDay} minTickGap={24} tick={{ fontSize: 12 }} />
          <YAxis width={76} tick={{ fontSize: 12 }} tickFormatter={axeKg} />
          <Tooltip
            labelFormatter={(l) => fmtDay(String(l))}
            formatter={(v) => [kg(v), "Consommé"]}
          />
          <Bar
            isAnimationActive={false}
            dataKey="kg"
            name="Consommé"
            fill={couleur}
            radius={[4, 4, 0, 0]}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Courbe de croissance d'un animal (pesées). */
export function CourbePoids({
  data,
  couleur,
}: {
  data: { jour: string; poids: number; source: string }[];
  couleur: string;
}) {
  return (
    <div className="h-64">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
          <XAxis dataKey="jour" tickFormatter={fmtDay} tick={{ fontSize: 12 }} />
          <YAxis
            width={76}
            tick={{ fontSize: 12 }}
            tickFormatter={axeKg}
            domain={["auto", "auto"]}
          />
          <Tooltip labelFormatter={(l) => fmtDay(String(l))} formatter={(v) => [kg(v), "Poids"]} />
          <Line
            isAnimationActive={false}
            dataKey="poids"
            name="Poids"
            stroke={couleur}
            strokeWidth={2}
            dot={{ r: 5 }}
            activeDot={{ r: 7 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
