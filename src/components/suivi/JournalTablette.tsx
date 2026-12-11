// Journal de la tablette élevage : ce que les ouvriers ont saisi pour un jour
// (aliment donné et pesées), avec les kilos mangés par catégorie et par tête.
// Lecture seule : DG, Président et responsable de l'élevage (droit vérifié par la base).
import { Link } from "@tanstack/react-router";
import { AlertTriangle, ChevronLeft, ChevronRight, Scale, Wheat } from "lucide-react";
import { useEffect, useState } from "react";

import { suiviApi } from "@/lib/suivi/api";
import { addDays, fmtDay, fmtKg, isoDay } from "@/lib/suivi/dates";
import {
  CATEGORIE_COULEUR,
  CATEGORIE_LABEL,
  CATEGORIE_PLURIEL,
  fmtGmq,
  MOMENTS,
  nomAnimal,
  type ElevageJournal,
  type JournalRation,
} from "@/lib/suivi/elevage";
import { cn } from "@/lib/utils";

const kg1 = (n: number | null | undefined) =>
  n === null || n === undefined
    ? "—"
    : Number(n).toLocaleString("fr-FR", { maximumFractionDigits: 1 });
const heure = (s: string) => {
  const d = new Date(s);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

function libelleJour(jour: string, aujourdhui: string): string {
  if (jour === aujourdhui) return `Aujourd'hui, ${fmtDay(jour)}`;
  if (jour === addDays(aujourdhui, -1)) return `Hier, ${fmtDay(jour)}`;
  return fmtDay(jour);
}

export function JournalTablette() {
  const aujourdhui = isoDay();
  const [jour, setJour] = useState(aujourdhui);
  const [data, setData] = useState<ElevageJournal | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setErr(null);
    setData(null);
    suiviApi
      .elevageJournal(jour)
      .then((d) => alive && setData(d))
      .catch((e: unknown) => alive && setErr(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
    };
  }, [jour]);

  const actives = data?.rations.filter((r) => !r.annulee) ?? [];
  const totalKg = actives.reduce((s, r) => s + Number(r.kg), 0);
  const parMoment = [...MOMENTS.map((m) => m.id), ""].map((m) => ({
    moment: m,
    label: MOMENTS.find((x) => x.id === m)?.label ?? "Sans moment",
    rations: (data?.rations ?? []).filter((r) => r.moment === m),
  }));

  return (
    <section
      className="mt-5 rounded-2xl border border-border bg-card p-4"
      data-testid="journal-tablette"
    >
      <div className="flex flex-wrap items-center gap-2">
        <div className="mr-auto">
          <h2 className="text-lg font-extrabold">Ce que la tablette a noté</h2>
          <p className="text-sm text-muted-foreground">
            Aliment donné par les ouvriers et pesées du jour, saisie par saisie.
          </p>
        </div>
        <div className="flex items-center gap-1 rounded-xl border border-border p-1">
          <button
            type="button"
            onClick={() => setJour((j) => addDays(j, -1))}
            aria-label="Jour précédent"
            className="flex size-10 items-center justify-center rounded-lg hover:bg-muted"
          >
            <ChevronLeft className="size-5" />
          </button>
          <span className="min-w-[9.5rem] text-center text-sm font-bold" aria-live="polite">
            {libelleJour(jour, aujourdhui)}
          </span>
          <button
            type="button"
            onClick={() => setJour((j) => addDays(j, 1))}
            disabled={jour >= aujourdhui}
            aria-label="Jour suivant"
            className="flex size-10 items-center justify-center rounded-lg hover:bg-muted disabled:opacity-30"
          >
            <ChevronRight className="size-5" />
          </button>
        </div>
        {jour !== aujourdhui ? (
          <button
            type="button"
            onClick={() => setJour(aujourdhui)}
            className="min-h-[40px] rounded-lg px-3 text-sm font-bold text-forest hover:bg-muted"
          >
            Aujourd'hui
          </button>
        ) : null}
      </div>

      {err ? <p className="mt-3 text-wx-bad">Impossible de charger le journal : {err}</p> : null}
      {!data && !err ? <p className="mt-3 text-muted-foreground">Chargement…</p> : null}

      {data ? (
        <>
          <div className="mt-4 grid gap-2 sm:grid-cols-3">
            {data.totaux.length === 0 ? (
              <p className="rounded-xl bg-muted px-3 py-3 text-sm sm:col-span-3">
                Aucun aliment saisi ce jour-là.
              </p>
            ) : (
              data.totaux.map((t) => (
                <div
                  key={t.categorie}
                  className="rounded-xl border border-border px-3 py-2.5"
                  data-testid={`journal-total-${t.categorie}`}
                >
                  <p className="flex items-center gap-2 text-sm font-bold">
                    <span
                      className="size-2.5 rounded-full"
                      style={{ background: CATEGORIE_COULEUR[t.categorie] }}
                    />
                    {CATEGORIE_PLURIEL[t.categorie]}
                  </p>
                  <p className="mt-1 text-xl font-extrabold tabular-nums">{fmtKg(t.kg)}</p>
                  <p className="text-sm text-muted-foreground">
                    soit <b className="text-foreground">{kg1(t.kg_tete)} kg par tête</b> · {t.tetes}{" "}
                    tête{t.tetes > 1 ? "s" : ""} nourrie{t.tetes > 1 ? "s" : ""}
                  </p>
                </div>
              ))
            )}
          </div>
          {data.non_nourris.length && actives.length ? (
            <p className="mt-2 flex items-start gap-1.5 rounded-xl bg-wx-warn-bg px-3 py-2 text-xs font-semibold text-wx-warn">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
              Sans aliment saisi ce jour :{" "}
              {data.non_nourris
                .map((n) => `${n.n} ${CATEGORIE_PLURIEL[n.categorie].toLowerCase()}`)
                .join(", ")}
              .
            </p>
          ) : null}

          {data.rations.length ? (
            <div className="mt-4">
              <h3 className="flex items-center gap-1.5 font-extrabold">
                <Wheat className="size-4 text-forest" /> Aliment donné · {actives.length} saisie
                {actives.length > 1 ? "s" : ""} · {fmtKg(totalKg)}
              </h3>
              {parMoment
                .filter((g) => g.rations.length)
                .map((g) => (
                  <div key={g.moment} className="mt-2">
                    <p className="text-xs font-bold tracking-wide text-muted-foreground uppercase">
                      {g.label}
                    </p>
                    <ul className="mt-1 divide-y divide-border rounded-xl border border-border">
                      {g.rations.map((r) => (
                        <LigneRation key={r.id} r={r} />
                      ))}
                    </ul>
                  </div>
                ))}
            </div>
          ) : null}

          {data.pesees.length ? (
            <div className="mt-4">
              <h3 className="flex items-center gap-1.5 font-extrabold">
                <Scale className="size-4 text-forest" /> Pesées · {data.pesees.length} animal
                {data.pesees.length > 1 ? "aux" : ""}
              </h3>
              <ul className="mt-2 divide-y divide-border rounded-xl border border-border">
                {data.pesees.map((p) => (
                  <li
                    key={p.id}
                    className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-3 py-2"
                  >
                    <Link
                      to="/suivi/elevage/animal/$id"
                      params={{ id: p.bovin_id }}
                      className="min-w-[7rem] font-bold text-forest"
                    >
                      {nomAnimal(p)}
                    </Link>
                    <span className="text-xs text-muted-foreground">
                      {CATEGORIE_LABEL[p.categorie]}
                    </span>
                    <span className="ml-auto font-extrabold tabular-nums">{fmtKg(p.poids)}</span>
                    <span
                      className={cn(
                        "w-full text-sm sm:w-auto",
                        (p.gmq ?? 0) < 0 ? "font-bold text-wx-bad" : "text-muted-foreground",
                      )}
                    >
                      {p.precedent !== null && p.precedent_le
                        ? `${Number(p.poids) - Number(p.precedent) >= 0 ? "+" : ""}${kg1(Number(p.poids) - Number(p.precedent))} kg depuis le ${fmtDay(p.precedent_le)} (${fmtGmq(p.gmq)})`
                        : "Première pesée"}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </>
      ) : null}
    </section>
  );
}

function LigneRation({ r }: { r: JournalRation }) {
  return (
    <li
      className={cn(
        "grid grid-cols-[1fr_auto] gap-x-3 px-3 py-2",
        r.annulee && "text-muted-foreground line-through",
      )}
    >
      <span className="min-w-0">
        <span className="font-bold">{r.cible}</span>
        <span className="text-muted-foreground">
          {" "}
          · {r.categories.map((c) => CATEGORIE_PLURIEL[c].toLowerCase()).join(", ")}
          {r.tetes > 1 ? ` · ${r.tetes} têtes` : ""}
        </span>
        <span className="block text-sm">{r.aliment}</span>
        <span className="block text-xs text-muted-foreground">
          {r.donne_par ? `Donné par ${r.donne_par} · ` : ""}saisi à {heure(r.saisie_le)} par{" "}
          {r.auteur}
          {r.annulee ? " · annulé" : ""}
        </span>
      </span>
      <span className="text-right">
        <span className="block font-extrabold tabular-nums">{fmtKg(r.kg)}</span>
        {r.tetes > 1 ? (
          <span className="block text-xs text-muted-foreground tabular-nums">
            {kg1(r.kg_tete)} kg/tête
          </span>
        ) : null}
      </span>
    </li>
  );
}
