import { createFileRoute, Link } from "@tanstack/react-router";
import { Check, CloudOff } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";

import { champ, SitePicker } from "@/components/suivi/ElevageUi";
import { RequireSuivi, SuiviShell } from "@/components/suivi/SuiviShell";
import { useSuiviAuth } from "@/lib/suivi/auth";
import { fmtDay, fmtKg, isoDay } from "@/lib/suivi/dates";
import {
  CATEGORIE_LABEL,
  estPesee,
  nomAnimal,
  SAISIE_ROLES,
  useElevageSaisie,
} from "@/lib/suivi/elevage";
import { newId } from "@/lib/suivi/pesee-queue";
import { validatePesee, type PeseeDraft, type PeseeErrors } from "@/lib/suivi/pesee-rules";
import { usePeseeQueue } from "@/lib/suivi/queue-context";
import { useHydrated } from "@/lib/suivi/use-hydrated";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/suivi/elevage/pesee")({
  head: () => ({
    meta: [
      { title: "Peser un animal — MELIFERA Suivi Projets" },
      { name: "description", content: "Enregistrement des pesées des animaux de la ferme." },
      { property: "og:title", content: "Peser un animal — MELIFERA Suivi Projets" },
      { property: "og:description", content: "Enregistrement des pesées des animaux." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  validateSearch: (s: Record<string, unknown>): { site?: string } =>
    typeof s["site"] === "string" ? { site: s["site"] } : {},
  component: () => (
    <RequireSuivi role={SAISIE_ROLES}>
      <PeserUnAnimal />
    </RequireSuivi>
  ),
});

type Done = {
  label: string;
  poids: number;
  gain: string | null;
  issue: "enregistree" | "en_attente";
};

function PeserUnAnimal() {
  const hydrated = useHydrated();
  const { moi } = useSuiviAuth();
  const search = Route.useSearch();
  const { data, error, fromCache } = useElevageSaisie(search.site ?? null);
  const { submit } = usePeseeQueue();
  const [draft, setDraft] = useState<PeseeDraft>({ boucle: "", date: isoDay(), poids: "" });
  const [errors, setErrors] = useState<PeseeErrors>({});
  const [warning, setWarning] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Done | null>(null);
  const boucleRef = useRef<HTMLInputElement>(null);

  if (error)
    return (
      <SuiviShell>
        <p className="rounded-2xl border border-border bg-card p-6">{error}</p>
      </SuiviShell>
    );
  if (!data)
    return (
      <SuiviShell>
        <p className="text-muted-foreground">Chargement…</p>
      </SuiviShell>
    );
  const site = data.site;
  // Seuls les veaux et les bœufs d'engraissement se pèsent (pas les vaches laitières).
  const bovins = data.bovins.filter((b) => estPesee(b.categorie));
  const laitiere = data.bovins.find(
    (b) => !estPesee(b.categorie) && b.boucle === draft.boucle.trim().toUpperCase(),
  );
  const known = bovins.find((b) => b.boucle === draft.boucle.trim().toUpperCase());

  const set = (k: keyof PeseeDraft, v: string) => {
    setDraft((d) => ({ ...d, [k]: v }));
    setErrors((e) => ({ ...e, [k]: undefined }));
    setWarning(null);
    setConfirmed(null);
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setServerError(null);
    if (laitiere) {
      setErrors({
        boucle: `${nomAnimal(laitiere)} est une vache laitière : elles ne sont pas pesées.`,
      });
      return;
    }
    const v = validatePesee(draft, bovins, site.nom);
    setErrors(v.errors);
    if (Object.keys(v.errors).length) return;
    if (v.warning && confirmed !== v.warning) {
      setWarning(v.warning);
      return;
    }
    const b = bovins.find((x) => x.boucle === v.boucle);
    setBusy(true);
    const issue = await submit({
      id: newId(),
      type: "pesee",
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
    let gain: string | null = null;
    if (b?.dernier_poids && b.derniere_date && b.derniere_date < draft.date) {
      const diff = v.poids - b.dernier_poids;
      const jours = Math.round((Date.parse(draft.date) - Date.parse(b.derniere_date)) / 86_400_000);
      gain = `${diff >= 0 ? "+" : ""}${diff.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} kg en ${jours} j depuis le ${fmtDay(b.derniere_date)} (${diff >= 0 ? "+" : ""}${Math.round((diff / jours) * 1000)} g par jour)`;
    }
    setDone({ label: b ? nomAnimal(b) : v.boucle, poids: v.poids, gain, issue });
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
            {done.label} · {fmtKg(done.poids)}
          </p>
          {done.gain ? <p className="font-semibold text-forest">{done.gain}</p> : null}
          <p className="text-muted-foreground">
            {ok
              ? "Enregistrée avec votre nom et l'heure de saisie."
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
              Peser un autre animal
            </button>
            <Link
              to="/suivi/elevage"
              search={{ site: site.id }}
              className="flex min-h-[52px] flex-1 items-center justify-center rounded-xl border border-input bg-card px-4 font-bold"
            >
              Terminer
            </Link>
          </div>
        </div>
      </SuiviShell>
    );
  }

  return (
    <SuiviShell back={{ to: "/suivi/elevage", label: site.nom }}>
      <form onSubmit={onSubmit} noValidate className="mx-auto max-w-[680px]">
        <h1 className="text-[26px] font-extrabold">Peser un animal</h1>
        <p className="mt-1 mb-3 text-sm text-muted-foreground">
          <b className="text-ink">{site.nom}</b> · saisie par <b className="text-ink">{moi?.nom}</b>
          {fromCache ? " · hors connexion" : ""}
          <span className="block">
            Veaux et bœufs d'engraissement seulement (les vaches laitières ne se pèsent pas).
          </span>
        </p>
        <SitePicker sites={data.sites} current={site.id} to="/suivi/elevage/pesee" />

        {serverError ? (
          <p
            className="my-4 rounded-xl border border-wx-bad/40 bg-wx-bad-bg px-4 py-3 font-semibold text-wx-bad"
            role="alert"
          >
            {serverError}
          </p>
        ) : null}

        <div className="mt-5 mb-5">
          <label htmlFor="boucle" className="mb-1.5 block font-bold">
            Numéro de boucle
          </label>
          <input
            ref={boucleRef}
            id="boucle"
            list="boucles-pesee"
            autoCapitalize="characters"
            autoComplete="off"
            placeholder="Ex. B-024"
            value={draft.boucle}
            onChange={(e) => set("boucle", e.target.value)}
            aria-invalid={Boolean(errors.boucle)}
            className={cn(champ, errors.boucle ? "border-wx-bad" : "border-input")}
          />
          <datalist id="boucles-pesee">
            {bovins.map((b) => (
              <option key={b.id} value={b.boucle}>
                {[b.nom, CATEGORIE_LABEL[b.categorie], b.lot ? `Enclos ${b.lot}` : ""]
                  .filter(Boolean)
                  .join(" · ")}
              </option>
            ))}
          </datalist>
          <p
            className={cn(
              "mt-1.5 text-sm",
              errors.boucle ? "font-semibold text-wx-bad" : "text-muted-foreground",
            )}
          >
            {errors.boucle ??
              (laitiere
                ? `${nomAnimal(laitiere)} est une vache laitière : elles ne sont pas pesées.`
                : known
                  ? `${nomAnimal(known)} · ${CATEGORIE_LABEL[known.categorie]} · dernier poids ${fmtKg(known.dernier_poids)} le ${fmtDay(known.derniere_date)} (${known.source}).`
                  : `Choisissez un animal de ${site.nom} dans la liste.`)}
          </p>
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
            className={cn(
              champ,
              "text-xl font-bold",
              errors.poids ? "border-wx-bad" : "border-input",
            )}
          />
          {errors.poids ? (
            <p className="mt-1.5 text-sm font-semibold text-wx-bad">{errors.poids}</p>
          ) : null}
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
            className={cn(champ, errors.date ? "border-wx-bad" : "border-input")}
          />
          {errors.date ? (
            <p className="mt-1.5 text-sm font-semibold text-wx-bad">{errors.date}</p>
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
                setConfirmed(warning);
                setWarning(null);
              }}
              className="mt-2 block min-h-[44px] rounded-xl border border-honey-ink/40 bg-card px-3 font-bold text-ink"
            >
              Le poids est juste, je confirme
            </button>
          </div>
        ) : null}
        {confirmed ? (
          <p className="mb-4 text-sm text-muted-foreground">
            Écart confirmé. Appuyez sur « Enregistrer la pesée ».
          </p>
        ) : null}

        <div className="flex flex-wrap gap-2.5">
          <button
            type="submit"
            disabled={busy || !hydrated}
            className="min-h-[56px] flex-1 rounded-xl bg-forest px-5 text-base font-bold text-white hover:bg-forest-dark disabled:opacity-60"
          >
            {busy ? "Enregistrement…" : "Enregistrer la pesée"}
          </button>
          <Link
            to="/suivi/elevage"
            search={{ site: site.id }}
            className="flex min-h-[56px] items-center justify-center rounded-xl border border-input bg-card px-5 font-bold"
          >
            Annuler
          </Link>
        </div>
      </form>
    </SuiviShell>
  );
}
