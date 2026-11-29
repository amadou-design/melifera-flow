import { createFileRoute, Link } from "@tanstack/react-router";
import { Check, CloudOff } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";

import { useHydrated } from "@/lib/suivi/use-hydrated";
import { RequireSuivi, SuiviShell } from "@/components/suivi/SuiviShell";
import { useSuiviAuth } from "@/lib/suivi/auth";
import { fmtDay, fmtKg, isoDay } from "@/lib/suivi/dates";
import { validatePesee, type PeseeDraft, type PeseeErrors } from "@/lib/suivi/pesee-rules";
import { newId } from "@/lib/suivi/pesee-queue";
import { usePeseeQueue } from "@/lib/suivi/queue-context";
import { useSite } from "@/lib/suivi/use-site";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/suivi/pesee")({
  head: () => ({ meta: [
    { title: 'Peser un bovin — MELIFERA Suivi Projets' },
    { name: "description", content: 'Enregistrement des pesées des bovins du site.' },
    { property: "og:title", content: 'Peser un bovin — MELIFERA Suivi Projets' },
    { property: "og:description", content: 'Enregistrement des pesées des bovins du site.' },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  validateSearch: (s: Record<string, unknown>): { site?: string } =>
    typeof s["site"] === "string" ? { site: s["site"] } : {},
  component: () => (
    <RequireSuivi role="chef_site">
      <PeserUnBovin />
    </RequireSuivi>
  ),
});

type Done = { boucle: string; poids: number; issue: "enregistree" | "en_attente" };

const field =
  "min-h-[52px] w-full rounded-xl border bg-card px-3.5 text-base focus:border-forest focus:outline-3 focus:outline-forest-soft";

function PeserUnBovin() {
  const hydrated = useHydrated();
  const { moi } = useSuiviAuth();
  const search = Route.useSearch();
  const site = moi?.sites.find((s) => s.id === search.site) ?? moi?.sites[0] ?? null;
  const { data, fromCache } = useSite(site?.id ?? null);
  const { submit } = usePeseeQueue();
  const [draft, setDraft] = useState<PeseeDraft>({ boucle: "", date: isoDay(), poids: "" });
  const [errors, setErrors] = useState<PeseeErrors>({});
  const [warning, setWarning] = useState<string | null>(null);
  const [confirmedWarning, setConfirmedWarning] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Done | null>(null);
  const boucleRef = useRef<HTMLInputElement>(null);

  if (!site)
    return (
      <SuiviShell>
        <p>Aucun site attribué.</p>
      </SuiviShell>
    );

  const bovins = data?.bovins ?? [];
  const typed = draft.boucle.trim().toUpperCase();
  const known = bovins.find((b) => b.boucle === typed);

  const set = (k: keyof PeseeDraft, v: string) => {
    setDraft((d) => ({ ...d, [k]: v }));
    setErrors((e) => ({ ...e, [k]: undefined }));
    setWarning(null);
    setConfirmedWarning(null);
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setServerError(null);
    const v = validatePesee(draft, bovins, site.nom);
    setErrors(v.errors);
    if (Object.keys(v.errors).length) return;
    if (v.warning && confirmedWarning !== v.warning) {
      setWarning(v.warning);
      return;
    }
    setBusy(true);
    const issue = await submit({
      id: newId(),
      siteId: site.id,
      siteNom: site.nom,
      boucle: v.boucle,
      poids: v.poids,
      date: draft.date,
      saisieLe: new Date().toISOString(),
      tentatives: 0,
    });
    setBusy(false);
    if (typeof issue === "object") {
      setServerError(issue.refus);
      return;
    }
    setDone({ boucle: v.boucle, poids: v.poids, issue });
  };

  if (done) {
    const ok = done.issue === "enregistree";
    return (
      <SuiviShell>
        <div
          className="mx-auto mt-6 flex max-w-[560px] flex-col items-center gap-3.5 text-center"
          role="status"
          data-testid="confirmation-pesee"
        >
          <span
            className={cn(
              "flex size-[72px] items-center justify-center rounded-full",
              ok ? "bg-forest text-white" : "bg-honey text-[#2B1D00]",
            )}
          >
            {ok ? <Check className="size-9" /> : <CloudOff className="size-9" />}
          </span>
          <h1 className="text-2xl font-extrabold">
            {ok ? "Pesée enregistrée" : "En attente de synchronisation"}
          </h1>
          <p className="text-lg font-semibold">
            {done.boucle} · {fmtKg(done.poids)}
          </p>
          <p className="text-muted-foreground">
            {ok
              ? `Enregistrée pour ${site.nom}, avec votre nom et l'heure de saisie.`
              : "Pas de réseau pour l'instant. La pesée est gardée sur la tablette et sera transmise une seule fois au retour de la connexion."}
          </p>
          <div className="mt-2 flex w-full flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => {
                setDone(null);
                setDraft({ boucle: "", date: draft.date, poids: "" });
                setTimeout(() => boucleRef.current?.focus(), 0);
              }}
              className="min-h-[52px] flex-1 rounded-xl bg-forest px-4 font-bold text-white"
            >
              Saisir une autre pesée
            </button>
            <Link
              to="/suivi/site"
              search={{ site: site.id }}
              className="flex min-h-[52px] flex-1 items-center justify-center rounded-xl border border-input bg-card px-4 font-bold"
            >
              Retour à {site.nom}
            </Link>
          </div>
        </div>
      </SuiviShell>
    );
  }

  return (
    <SuiviShell back={{ to: "/suivi/site", label: site.nom }}>
      <form onSubmit={onSubmit} noValidate className="mx-auto max-w-[680px]">
        <h1 className="text-[26px] font-extrabold">Peser un bovin</h1>
        <p className="mt-1 mb-5 text-sm text-muted-foreground">
          Site <b className="text-ink">{site.nom}</b> · saisie par{" "}
          <b className="text-ink">{moi?.nom}</b>
          {fromCache ? " · liste des bovins hors connexion" : ""}
        </p>

        {serverError ? (
          <p
            className="mb-4 rounded-xl border border-wx-bad/40 bg-wx-bad-bg px-4 py-3 font-semibold text-wx-bad"
            role="alert"
          >
            {serverError}
          </p>
        ) : null}

        <div className="mb-5">
          <label htmlFor="boucle" className="mb-1.5 block font-bold">
            Numéro de boucle
          </label>
          <input
            ref={boucleRef}
            id="boucle"
            list="boucles"
            autoCapitalize="characters"
            autoComplete="off"
            placeholder="BV-024"
            value={draft.boucle}
            onChange={(e) => set("boucle", e.target.value)}
            aria-invalid={Boolean(errors.boucle)}
            aria-describedby="boucle-help"
            className={cn(field, errors.boucle ? "border-wx-bad" : "border-input")}
          />
          <datalist id="boucles">
            {bovins.map((b) => (
              <option key={b.id} value={b.boucle}>
                {b.lot ? `Lot ${b.lot}` : ""}
              </option>
            ))}
          </datalist>
          <p
            id="boucle-help"
            className={cn(
              "mt-1.5 text-sm",
              errors.boucle ? "font-semibold text-wx-bad" : "text-muted-foreground",
            )}
          >
            {errors.boucle ??
              (known
                ? `Dernier poids connu : ${fmtKg(known.dernier_poids)} le ${fmtDay(known.derniere_date)} (${known.source}).`
                : `Choisissez un bovin de ${site.nom} dans la liste.`)}
          </p>
        </div>

        <div className="mb-5">
          <label htmlFor="date" className="mb-1.5 block font-bold">
            Date de pesée
          </label>
          <input
            id="date"
            type="date"
            max={isoDay()}
            value={draft.date}
            onChange={(e) => set("date", e.target.value)}
            aria-invalid={Boolean(errors.date)}
            className={cn(field, errors.date ? "border-wx-bad" : "border-input")}
          />
          {errors.date ? (
            <p className="mt-1.5 text-sm font-semibold text-wx-bad">{errors.date}</p>
          ) : null}
        </div>

        <div className="mb-5">
          <label htmlFor="poids" className="mb-1.5 block font-bold">
            Poids (kg)
          </label>
          <input
            id="poids"
            type="number"
            inputMode="decimal"
            step="0.5"
            min={30}
            max={1000}
            placeholder="Ex. 312"
            value={draft.poids}
            onChange={(e) => set("poids", e.target.value)}
            aria-invalid={Boolean(errors.poids)}
            className={cn(field, errors.poids ? "border-wx-bad" : "border-input")}
          />
          {errors.poids ? (
            <p className="mt-1.5 text-sm font-semibold text-wx-bad">{errors.poids}</p>
          ) : null}
        </div>

        {warning ? (
          <div
            className="mb-5 rounded-xl border border-honey bg-honey-soft px-4 py-3 text-sm font-semibold text-honey-ink"
            role="alert"
          >
            {warning}
            <button
              type="button"
              onClick={() => {
                setConfirmedWarning(warning);
                setWarning(null);
              }}
              className="mt-2 block min-h-[44px] rounded-xl border border-honey-ink/40 bg-card px-3 font-bold text-ink"
            >
              Le poids est juste, je confirme
            </button>
          </div>
        ) : null}
        {confirmedWarning ? (
          <p className="mb-4 text-sm text-muted-foreground">
            Écart confirmé. Appuyez sur « Enregistrer la pesée ».
          </p>
        ) : null}

        <div className="flex flex-wrap gap-2.5">
          <button
            type="submit"
            disabled={busy || !hydrated}
            className="min-h-[52px] flex-1 rounded-xl bg-forest px-5 text-[15px] font-bold text-white hover:bg-forest-dark disabled:opacity-60"
          >
            {busy ? "Enregistrement…" : "Enregistrer la pesée"}
          </button>
          <Link
            to="/suivi/site"
            search={{ site: site.id }}
            className="flex min-h-[52px] items-center justify-center rounded-xl border border-input bg-card px-5 font-bold"
          >
            Annuler
          </Link>
        </div>
      </form>
    </SuiviShell>
  );
}
