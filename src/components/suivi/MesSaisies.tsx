// « Ce que j'ai enregistré » sur la tablette élevage : saisies du jour ou des
// 30 derniers jours, les siennes d'abord, avec correction d'une pesée le jour
// même (la base refuse dès le lendemain).
import { Ban, ChevronLeft, ChevronRight, Pencil, Scale, Wheat } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { suiviApi } from "@/lib/suivi/api";
import { fmtDateTime, fmtDay } from "@/lib/suivi/dates";
import type { SaisieDuJour } from "@/lib/suivi/elevage";
import { cn } from "@/lib/utils";

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

function decaler(jour: string, n: number): string {
  const d = new Date(`${jour}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function MesSaisies({
  siteId,
  aujourdhui,
  saisiesDuJour,
  toutVoirParDefaut,
  online,
  recharger,
}: {
  siteId: string;
  aujourdhui: string;
  saisiesDuJour: SaisieDuJour[];
  /** Le responsable voit tout le site ; un ouvrier voit d'abord ses saisies. */
  toutVoirParDefaut: boolean;
  online: boolean;
  recharger: () => Promise<void>;
}) {
  const [jour, setJour] = useState(aujourdhui);
  const [tout, setTout] = useState(toutVoirParDefaut);
  const [passe, setPasse] = useState<SaisieDuJour[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [edition, setEdition] = useState<{ id: string; poids: string } | null>(null);
  const estAujourdhui = jour === aujourdhui;

  useEffect(() => {
    setJour(aujourdhui);
  }, [aujourdhui]);

  useEffect(() => {
    if (estAujourdhui) {
      setPasse(null);
      setErr(null);
      return;
    }
    let alive = true;
    setPasse(null);
    setErr(null);
    suiviApi
      .elevageSaisiesJour(siteId, jour)
      .then((d) => alive && setPasse(d.saisies))
      .catch((e: unknown) => alive && setErr(message(e)));
    return () => {
      alive = false;
    };
  }, [siteId, jour, estAujourdhui]);

  const toutes = estAujourdhui ? saisiesDuJour : passe;
  const aMoi = (toutes ?? []).some((s) => s.moi);
  const liste = useMemo(
    () => (toutes ?? []).filter((s) => tout || s.moi || s.moi === undefined),
    [toutes, tout],
  );
  const miennes = (toutes ?? []).filter((s) => s.moi && !s.annulee);
  const rations = miennes.filter((s) => s.type === "ration");
  const kg = rations.reduce((t, s) => t + Number(s.kg ?? 0), 0);
  const pesees = miennes.filter((s) => s.type === "pesee").length;

  const annuler = async (id: string) => {
    setBusy(id);
    try {
      await suiviApi.annulerRation(id);
      toast.success("Distribution annulée");
      await recharger();
    } catch (e) {
      toast.error(message(e) || "Annulation impossible.");
    } finally {
      setBusy(null);
    }
  };

  const corriger = async () => {
    if (!edition) return;
    const p = Number(edition.poids.replace(/\s/g, "").replace(",", "."));
    if (!Number.isFinite(p) || p < 30 || p > 1000) {
      toast.error("Poids invalide : entre 30 et 1 000 kg.");
      return;
    }
    setBusy(edition.id);
    try {
      await suiviApi.corrigerPesee(edition.id, p);
      toast.success(`Pesée corrigée : ${p.toLocaleString("fr-FR")} kg`);
      setEdition(null);
      await recharger();
    } catch (e) {
      toast.error(message(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="mt-6" aria-labelledby="mes-saisies-titre">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="mes-saisies-titre" className="text-lg font-extrabold">
          {tout ? "Ce qui a été enregistré" : "Ce que j'ai enregistré"}
        </h2>
        <div className="flex rounded-xl border border-border bg-card p-1 text-sm font-bold">
          <button
            type="button"
            aria-pressed={!tout}
            onClick={() => setTout(false)}
            className={cn(
              "min-h-[40px] rounded-lg px-3",
              !tout ? "bg-forest text-white" : "text-muted-foreground",
            )}
          >
            Mes saisies
          </button>
          <button
            type="button"
            aria-pressed={tout}
            onClick={() => setTout(true)}
            className={cn(
              "min-h-[40px] rounded-lg px-3",
              tout ? "bg-forest text-white" : "text-muted-foreground",
            )}
          >
            Tout le site
          </button>
        </div>
      </div>

      <div className="mt-2 flex items-center gap-2">
        <button
          type="button"
          disabled={jour <= decaler(aujourdhui, -30) || !online}
          onClick={() => setJour(decaler(jour, -1))}
          aria-label="Jour précédent"
          className="flex size-12 items-center justify-center rounded-xl border border-input bg-card disabled:opacity-40"
        >
          <ChevronLeft className="size-6" />
        </button>
        <p className="min-w-0 flex-1 text-center font-extrabold">
          {estAujourdhui ? "Aujourd'hui" : jour === decaler(aujourdhui, -1) ? "Hier" : fmtDay(jour)}
          {!estAujourdhui ? (
            <span className="block text-xs font-semibold text-muted-foreground">
              {fmtDay(jour)}
            </span>
          ) : null}
        </p>
        <button
          type="button"
          disabled={estAujourdhui}
          onClick={() => setJour(decaler(jour, 1))}
          aria-label="Jour suivant"
          className="flex size-12 items-center justify-center rounded-xl border border-input bg-card disabled:opacity-40"
        >
          <ChevronRight className="size-6" />
        </button>
      </div>

      {toutes && aMoi ? (
        <p className="mt-2 rounded-xl bg-forest-soft px-4 py-2.5 text-sm font-semibold text-forest">
          {estAujourdhui ? "Aujourd'hui, vous avez noté " : "Ce jour-là, vous avez noté "}
          {rations.length} distribution{rations.length > 1 ? "s" : ""} d'aliment
          {rations.length
            ? ` (${kg.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} kg)`
            : ""}{" "}
          et {pesees} pesée{pesees > 1 ? "s" : ""}.
        </p>
      ) : null}

      {err ? (
        <p className="mt-2 rounded-2xl border border-border bg-card p-4">{err}</p>
      ) : !toutes ? (
        <p className="mt-2 text-muted-foreground">Chargement…</p>
      ) : liste.length === 0 ? (
        <p className="mt-2 rounded-2xl border border-border bg-card p-4 text-muted-foreground">
          {tout || !toutes.length
            ? estAujourdhui
              ? "Rien n'a encore été saisi aujourd'hui."
              : "Rien n'a été saisi ce jour-là."
            : "Vous n'avez rien saisi ce jour-là. Touchez « Tout le site » pour voir les autres saisies."}
        </p>
      ) : (
        <ul className="mt-2 divide-y divide-border rounded-2xl border border-border bg-card">
          {liste.map((s) => (
            <li
              key={s.id}
              className={cn(
                "flex flex-wrap items-center gap-3 px-4 py-3",
                s.annulee && "opacity-50",
              )}
            >
              {s.type === "ration" ? (
                <Wheat className="size-5 text-forest" />
              ) : (
                <Scale className="size-5 text-forest" />
              )}
              <span className="min-w-0 flex-1">
                <b>{s.cible}</b> · {s.detail}
                {s.annulee ? " · annulée" : ""}
                {s.moi ? (
                  <span className="ml-2 rounded-full bg-forest-soft px-2 py-0.5 text-[11px] font-bold text-forest">
                    moi
                  </span>
                ) : null}
                <span className="block text-xs text-muted-foreground">
                  {s.par ? `Donné par ${s.par} · ` : ""}saisi par {s.auteur},{" "}
                  {fmtDateTime(s.recue_le)}
                </span>
              </span>
              {s.annulable && estAujourdhui ? (
                <button
                  type="button"
                  disabled={busy === s.id || !online}
                  onClick={() => void annuler(s.id)}
                  className="flex min-h-[44px] items-center gap-1 rounded-lg border border-border px-3 text-sm font-bold disabled:opacity-60"
                >
                  <Ban className="size-4" /> Annuler
                </button>
              ) : null}
              {s.modifiable && edition?.id !== s.id ? (
                <button
                  type="button"
                  disabled={!online}
                  onClick={() => setEdition({ id: s.id, poids: String(s.poids ?? "") })}
                  className="flex min-h-[44px] items-center gap-1 rounded-lg border border-forest px-3 text-sm font-bold text-forest disabled:opacity-60"
                >
                  <Pencil className="size-4" /> Corriger
                </button>
              ) : null}
              {edition?.id === s.id ? (
                <form
                  className="flex w-full flex-wrap items-center gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void corriger();
                  }}
                >
                  <label className="flex items-center gap-2 font-bold">
                    Bon poids
                    <input
                      autoFocus
                      inputMode="decimal"
                      value={edition.poids}
                      onChange={(e) => setEdition({ id: s.id, poids: e.target.value })}
                      aria-label={`Bon poids de ${s.cible} en kg`}
                      className="h-12 w-28 rounded-xl border border-input bg-card px-3 text-right text-xl font-extrabold"
                    />
                    kg
                  </label>
                  <button
                    type="submit"
                    disabled={busy === s.id}
                    className="min-h-[48px] rounded-xl bg-forest px-4 font-bold text-white disabled:opacity-60"
                  >
                    Enregistrer
                  </button>
                  <button
                    type="button"
                    onClick={() => setEdition(null)}
                    className="min-h-[48px] rounded-xl border border-border px-4 font-bold"
                  >
                    Fermer
                  </button>
                </form>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-xs text-muted-foreground">
        Une pesée se corrige le jour même, jusqu'à minuit. Dès le lendemain, elle ne se modifie
        plus.
      </p>
    </section>
  );
}
