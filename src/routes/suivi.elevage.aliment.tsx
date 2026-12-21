import { createFileRoute, Link } from "@tanstack/react-router";
import { Check, CloudOff } from "lucide-react";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";

import { champ, SitePicker } from "@/components/suivi/ElevageUi";
import { RequireSuivi, SuiviShell } from "@/components/suivi/SuiviShell";
import { useSuiviAuth } from "@/lib/suivi/auth";
import { fmtDay, isoDay } from "@/lib/suivi/dates";
import {
  dernierOuvrier,
  enclosAnimal,
  etables,
  MOMENTS,
  momentDuJour,
  nomAnimal,
  retenirOuvrier,
  SAISIE_ROLES,
  useElevageSaisie,
  validateRation,
  type RationDraft,
  type RationErrors,
} from "@/lib/suivi/elevage";
import { newId } from "@/lib/suivi/pesee-queue";
import { usePeseeQueue } from "@/lib/suivi/queue-context";
import { useHydrated } from "@/lib/suivi/use-hydrated";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/suivi/elevage/aliment")({
  head: () => ({
    meta: [
      { title: "Donner l'aliment — MELIFERA Suivi Projets" },
      {
        name: "description",
        content: "Saisie de l'aliment donné aux animaux, par enclos ou par animal.",
      },
      { property: "og:title", content: "Donner l'aliment — MELIFERA Suivi Projets" },
      { property: "og:description", content: "Saisie de l'aliment donné aux animaux." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  validateSearch: (s: Record<string, unknown>): { site?: string } =>
    typeof s["site"] === "string" ? { site: s["site"] } : {},
  component: () => (
    <RequireSuivi role={SAISIE_ROLES}>
      <DonnerAliment />
    </RequireSuivi>
  ),
});

type Done = {
  label: string;
  aliment: string;
  quantite: number;
  tetes: number;
  issue: "enregistree" | "en_attente";
};

function Choix({
  on,
  onClick,
  children,
  testId,
}: {
  on: boolean;
  onClick: () => void;
  children: ReactNode;
  testId?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      data-testid={testId}
      className={cn(
        "min-h-[56px] rounded-xl border-2 px-3 py-2 text-left text-[15px] font-bold",
        on ? "border-forest bg-forest text-white" : "border-input bg-card hover:border-forest",
      )}
    >
      {children}
    </button>
  );
}

function DonnerAliment() {
  const hydrated = useHydrated();
  const { moi } = useSuiviAuth();
  const search = Route.useSearch();
  const { data, error, fromCache } = useElevageSaisie(search.site ?? null);
  const { submit } = usePeseeQueue();
  const [draft, setDraft] = useState<RationDraft>({
    cible: "lot",
    lotId: "",
    boucle: "",
    aliment: "",
    quantite: "",
    date: isoDay(),
    moment: momentDuJour(),
    donnePar: "",
  });
  const [errors, setErrors] = useState<RationErrors>({});
  const [warning, setWarning] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Done | null>(null);
  const [autreDate, setAutreDate] = useState(false);

  // Dernier ouvrier choisi sur cette tablette, et premier enclos par défaut.
  useEffect(() => {
    setDraft((d) => ({ ...d, donnePar: d.donnePar || dernierOuvrier() }));
  }, []);
  useEffect(() => {
    if (data && !draft.lotId && data.lots.length === 1)
      setDraft((d) => ({ ...d, lotId: data.lots[0]!.id }));
  }, [data, draft.lotId]);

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

  const set = <K extends keyof RationDraft>(k: K, v: RationDraft[K]) => {
    setDraft((d) => ({ ...d, [k]: v }));
    setErrors((e) => ({ ...e, [k]: undefined }));
    setWarning(null);
    setConfirmed(null);
  };

  const preview = validateRation(draft, data);
  const parTete =
    preview.tetes > 1 && !preview.errors.quantite
      ? `Soit ${(preview.quantite / preview.tetes).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} kg par animal (${preview.tetes} animaux).`
      : null;
  const known = data.bovins.find((b) => b.boucle === draft.boucle.trim().toUpperCase());

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setServerError(null);
    const v = validateRation(draft, data);
    setErrors(v.errors);
    if (Object.keys(v.errors).length) return;
    if (v.warning && confirmed !== v.warning) {
      setWarning(v.warning);
      return;
    }
    const aliment = data.aliments.find((a) => a.id === draft.aliment)!;
    const boucle = draft.cible === "bovin" ? draft.boucle.trim().toUpperCase() : "";
    setBusy(true);
    if (draft.donnePar.trim()) retenirOuvrier(draft.donnePar.trim());
    const issue = await submit({
      id: newId(),
      type: "ration",
      siteId: site.id,
      siteNom: site.nom,
      boucle: v.label,
      poids: v.quantite,
      date: draft.date,
      saisieLe: new Date().toISOString(),
      tentatives: 0,
      ration: {
        boucle,
        lotId: draft.cible === "lot" ? draft.lotId : null,
        aliment: aliment.id,
        alimentNom: aliment.nom,
        quantite: v.quantite,
        moment: draft.moment,
        donnePar: draft.donnePar.trim(),
      },
    });
    setBusy(false);
    if (typeof issue === "object") {
      setServerError(issue.refus);
      return;
    }
    setDone({ label: v.label, aliment: aliment.nom, quantite: v.quantite, tetes: v.tetes, issue });
  };

  if (done) {
    const ok = done.issue === "enregistree";
    return (
      <SuiviShell>
        <div
          className="mx-auto mt-6 flex max-w-[560px] flex-col items-center gap-3.5 text-center"
          role="status"
          data-testid="confirmation-ration"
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
            {ok ? "Aliment enregistré" : "En attente de synchronisation"}
          </h1>
          <p className="text-lg font-semibold">
            {done.label} · {done.aliment} · {done.quantite.toLocaleString("fr-FR")} kg
          </p>
          <p className="text-muted-foreground">
            {ok
              ? done.tetes > 1
                ? `Réparti sur ${done.tetes} animaux, avec votre nom et l'heure de saisie.`
                : "Enregistré avec votre nom et l'heure de saisie."
              : "Pas de réseau pour l'instant. La saisie est gardée sur la tablette et sera transmise une seule fois au retour de la connexion."}
          </p>
          <div className="mt-2 flex w-full flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => {
                setDone(null);
                setDraft((d) => ({ ...d, quantite: "", boucle: "" }));
              }}
              className="min-h-[52px] flex-1 rounded-xl bg-forest px-4 font-bold text-white"
            >
              Saisir un autre aliment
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

  const ouvriers = data.ouvriers;

  return (
    <SuiviShell back={{ to: "/suivi/elevage", label: site.nom }}>
      <form onSubmit={onSubmit} noValidate className="mx-auto max-w-[720px]">
        <h1 className="text-[26px] font-extrabold">Donner l'aliment</h1>
        <p className="mt-1 mb-3 text-sm text-muted-foreground">
          <b className="text-ink">{site.nom}</b> · saisie par <b className="text-ink">{moi?.nom}</b>
          {fromCache ? " · hors connexion" : ""}
        </p>
        <SitePicker sites={data.sites} current={site.id} to="/suivi/elevage/aliment" />

        {serverError ? (
          <p
            className="my-4 rounded-xl border border-wx-bad/40 bg-wx-bad-bg px-4 py-3 font-semibold text-wx-bad"
            role="alert"
          >
            {serverError}
          </p>
        ) : null}

        <fieldset className="mt-5 mb-5">
          <legend className="mb-2 font-bold">1. À qui ?</legend>
          <div className="mb-3 grid grid-cols-2 gap-2">
            <Choix on={draft.cible === "lot"} onClick={() => set("cible", "lot")}>
              Tout un enclos
            </Choix>
            <Choix on={draft.cible === "bovin"} onClick={() => set("cible", "bovin")}>
              Un seul animal
            </Choix>
          </div>
          {draft.cible === "lot" ? (
            data.lots.length === 0 ? (
              <p className="rounded-xl border border-border bg-card p-3 text-sm text-muted-foreground">
                Aucun enclos sur ce site. Le responsable de l'élevage peut en créer dans le
                registre.
              </p>
            ) : (
              <div className="space-y-3">
                {etables(data.lots).map(([etable, lots]) => (
                  <div key={etable || "-"}>
                    {etable ? (
                      <p className="mb-1.5 text-sm font-extrabold text-forest">{etable}</p>
                    ) : null}
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {lots.map((l) => (
                        <Choix
                          key={l.id}
                          on={draft.lotId === l.id}
                          onClick={() => set("lotId", l.id)}
                          testId={`enclos-${l.code}`}
                        >
                          {l.libelle?.trim() || `Enclos ${l.code}`}
                          <span className="block text-xs font-semibold opacity-80">
                            {l.tetes} animaux
                          </span>
                        </Choix>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : (
            <>
              <input
                id="boucle"
                list="boucles-elevage"
                autoCapitalize="characters"
                autoComplete="off"
                placeholder="Numéro de boucle"
                aria-label="Numéro de boucle"
                value={draft.boucle}
                onChange={(e) => set("boucle", e.target.value)}
                className={cn(champ, errors.boucle ? "border-wx-bad" : "border-input")}
              />
              <datalist id="boucles-elevage">
                {data.bovins.map((b) => (
                  <option key={b.id} value={b.boucle}>
                    {[b.nom, b.lot ? enclosAnimal(b.lot) : ""].filter(Boolean).join(" · ")}
                  </option>
                ))}
              </datalist>
              <p className="mt-1.5 text-sm text-muted-foreground">
                {known
                  ? `${nomAnimal(known)}${known.lot ? ` · ${enclosAnimal(known.lot)}` : ""}`
                  : "Choisissez l'animal dans la liste."}
              </p>
            </>
          )}
          {errors.lotId || errors.boucle ? (
            <p className="mt-1.5 text-sm font-semibold text-wx-bad">
              {errors.lotId ?? errors.boucle}
            </p>
          ) : null}
        </fieldset>

        <fieldset className="mb-5">
          <legend className="mb-2 font-bold">2. Quel aliment ?</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {data.aliments.map((a) => (
              <Choix
                key={a.id}
                on={draft.aliment === a.id}
                onClick={() => set("aliment", a.id)}
                testId={`aliment-${a.id}`}
              >
                {a.nom}
              </Choix>
            ))}
          </div>
          {errors.aliment ? (
            <p className="mt-1.5 text-sm font-semibold text-wx-bad">{errors.aliment}</p>
          ) : null}
        </fieldset>

        <div className="mb-5">
          <label htmlFor="quantite" className="mb-2 block font-bold">
            3. Quantité donnée (kg)
          </label>
          <input
            id="quantite"
            type="number"
            inputMode="decimal"
            step="0.5"
            min={0}
            placeholder="Ex. 120"
            value={draft.quantite}
            onChange={(e) => set("quantite", e.target.value)}
            aria-invalid={Boolean(errors.quantite)}
            className={cn(
              champ,
              "text-xl font-bold",
              errors.quantite ? "border-wx-bad" : "border-input",
            )}
          />
          <p
            className={cn(
              "mt-1.5 text-sm",
              errors.quantite ? "font-semibold text-wx-bad" : "text-muted-foreground",
            )}
          >
            {errors.quantite ?? parTete ?? "Le poids total donné, en kilos."}
          </p>
        </div>

        <fieldset className="mb-5">
          <legend className="mb-2 font-bold">4. Quand ?</legend>
          <div className="grid grid-cols-3 gap-2">
            {MOMENTS.map((m) => (
              <Choix key={m.id} on={draft.moment === m.id} onClick={() => set("moment", m.id)}>
                {m.label}
              </Choix>
            ))}
          </div>
          {autreDate ? (
            <input
              type="date"
              aria-label="Date"
              max={isoDay()}
              value={draft.date}
              onChange={(e) => set("date", e.target.value)}
              className={cn(champ, "mt-2", errors.date ? "border-wx-bad" : "border-input")}
            />
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">
              Aujourd'hui, {fmtDay(draft.date)} ·{" "}
              <button
                type="button"
                className="font-bold text-forest underline"
                onClick={() => setAutreDate(true)}
              >
                autre jour
              </button>
            </p>
          )}
          {errors.date ? (
            <p className="mt-1.5 text-sm font-semibold text-wx-bad">{errors.date}</p>
          ) : null}
        </fieldset>

        <fieldset className="mb-5">
          <legend className="mb-2 font-bold">5. Donné par</legend>
          {ouvriers.length ? (
            <div className="mb-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {ouvriers.map((n) => (
                <Choix
                  key={n}
                  on={draft.donnePar === n}
                  onClick={() => set("donnePar", draft.donnePar === n ? "" : n)}
                >
                  {n}
                </Choix>
              ))}
            </div>
          ) : null}
          <input
            aria-label="Nom de la personne qui a donné l'aliment"
            placeholder={ouvriers.length ? "Ou un autre nom" : "Nom de la personne (facultatif)"}
            value={ouvriers.includes(draft.donnePar) ? "" : draft.donnePar}
            onChange={(e) => set("donnePar", e.target.value)}
            className={cn(champ, "border-input")}
          />
        </fieldset>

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
              La quantité est juste, je confirme
            </button>
          </div>
        ) : null}

        <div className="flex flex-wrap gap-2.5">
          <button
            type="submit"
            disabled={busy || !hydrated}
            className="min-h-[56px] flex-1 rounded-xl bg-forest px-5 text-base font-bold text-white hover:bg-forest-dark disabled:opacity-60"
          >
            {busy ? "Enregistrement…" : "Enregistrer"}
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
