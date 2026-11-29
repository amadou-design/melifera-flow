import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { useHydrated } from "@/lib/suivi/use-hydrated";
import { RequireSuivi, SuiviShell } from "@/components/suivi/SuiviShell";
import { suiviApi } from "@/lib/suivi/api";
import { useSuiviAuth } from "@/lib/suivi/auth";
import { addDays, fmtDay, isoDay } from "@/lib/suivi/dates";
import { prochaineTache } from "@/lib/suivi/meteo";
import type { Tenable } from "@/lib/suivi/types";
import { useChantiers } from "@/lib/suivi/use-chantiers";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/suivi/point/$id")({
  head: () => ({ meta: [
    { title: 'Point d’avancement — MELIFERA Suivi Projets' },
    { name: "description", content: 'Avancement des tâches et signalement des blocages du chantier.' },
    { property: "og:title", content: 'Point d’avancement — MELIFERA Suivi Projets' },
    { property: "og:description", content: 'Avancement des tâches et signalement des blocages du chantier.' },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: () => (
    <RequireSuivi role="directeur">
      <PointChantier />
    </RequireSuivi>
  ),
});

type Errors = Partial<
  Record<"tache" | "avancement" | "tenable" | "cause" | "decision" | "echeance", string>
>;

const TENABLE: { k: Tenable; label: string; cls: string }[] = [
  {
    k: "vert",
    label: "Oui, tenable",
    cls: "has-[:checked]:border-wx-ok has-[:checked]:bg-wx-ok-bg has-[:checked]:text-wx-ok",
  },
  {
    k: "orange",
    label: "Menacé",
    cls: "has-[:checked]:border-wx-warn has-[:checked]:bg-wx-warn-bg has-[:checked]:text-wx-warn",
  },
  {
    k: "rouge",
    label: "Bloqué",
    cls: "has-[:checked]:border-wx-bad has-[:checked]:bg-wx-bad-bg has-[:checked]:text-wx-bad",
  },
];

const input =
  "min-h-[52px] w-full rounded-xl border bg-card px-3.5 text-base focus:border-forest focus:outline-3 focus:outline-forest-soft";

function PointChantier() {
  const hydrated = useHydrated();
  const { id } = Route.useParams();
  const { moi } = useSuiviAuth();
  const navigate = useNavigate();
  const { chantiers } = useChantiers();
  const c = chantiers?.find((x) => x.id === id);
  const [tacheId, setTacheId] = useState("");
  const [avancementVal, setAvancement] = useState("");
  const [validee, setValidee] = useState(false);
  const [tenable, setTenable] = useState<Tenable | "">("");
  const [avance, setAvance] = useState("");
  const [cause, setCause] = useState("");
  const [decision, setDecision] = useState("");
  const [echeance, setEcheance] = useState(addDays(isoDay(), 3));
  const [errors, setErrors] = useState<Errors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Présélectionne la prochaine grande tâche à livrer.
  useEffect(() => {
    if (c && !tacheId) {
      const n = prochaineTache(c) ?? c.taches[0];
      if (n) {
        setTacheId(n.id);
        setAvancement(String(n.avancement));
      }
    }
  }, [c, tacheId]);

  if (!c)
    return (
      <SuiviShell>
        <p className="text-muted-foreground">Chargement…</p>
      </SuiviShell>
    );
  if (c.directeur.id !== moi?.id)
    return (
      <SuiviShell>
        <p>Seul le directeur de ce chantier peut faire le point.</p>
      </SuiviShell>
    );

  if (c.taches.length === 0)
    return (
      <SuiviShell back={{ to: `/suivi/chantiers/${c.id}`, label: c.nom }}>
        <p className="rounded-2xl border border-border bg-card p-6">
          Ce chantier n'a pas encore de grande tâche.{" "}
          <Link to="/suivi/tache/$id" params={{ id: c.id }} className="font-bold text-forest underline">
            Ajouter la première tâche
          </Link>
        </p>
      </SuiviShell>
    );

  const tache = c.taches.find((t) => t.id === tacheId);
  const blocking = tenable === "orange" || tenable === "rouge";

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const er: Errors = {};
    const av = Number(avancementVal);
    if (!tache) er.tache = "Choisissez la grande tâche.";
    if (avancementVal === "" || Number.isNaN(av) || av < 0 || av > 100)
      er.avancement = "Indiquez un avancement entre 0 et 100 %.";
    if (!tenable) er.tenable = "Indiquez si le prochain livrable est tenable.";
    if (blocking) {
      if (!cause.trim()) er.cause = "Expliquez ce qui bloque, en une phrase.";
      if (!decision.trim()) er.decision = "Précisez la décision attendue de la DG.";
      if (!echeance) er.echeance = "Indiquez la date limite de la décision.";
      else if (echeance < isoDay()) er.echeance = "La date limite ne peut pas être passée.";
    }
    setErrors(er);
    if (Object.keys(er).length) return;
    setBusy(true);
    setServerError(null);
    try {
      await suiviApi.pointChantier({
        chantierId: c.id,
        tacheId: tache!.id,
        avancement: Math.round(av),
        validee,
        tenable: tenable as Tenable,
        avance,
        cause: blocking ? cause : null,
        decisionAttendue: blocking ? decision : null,
        echeanceDecision: blocking ? echeance : null,
      });
      toast.success(
        blocking
          ? "Point enregistré. La DG voit le blocage et la décision attendue."
          : "Point enregistré.",
      );
      void navigate({ to: "/suivi/chantiers/$id", params: { id: c.id } });
    } catch (x) {
      setServerError(x instanceof Error ? x.message : "Échec de l'enregistrement.");
    } finally {
      setBusy(false);
    }
  };

  const errCls = (k: keyof Errors) => (errors[k] ? "border-wx-bad" : "border-input");

  return (
    <SuiviShell back={{ to: `/suivi/chantiers/${c.id}`, label: c.nom }}>
      <form onSubmit={submit} noValidate className="mx-auto max-w-[680px]">
        <h1 className="text-[26px] font-extrabold">Faire le point</h1>
        <p className="mt-1 mb-5 text-sm text-muted-foreground">{c.nom}</p>
        {Object.keys(errors).length ? (
          <p
            className="mb-4 rounded-xl border border-wx-bad/40 bg-wx-bad-bg px-4 py-3 font-semibold text-wx-bad"
            role="alert"
          >
            Corrigez les champs signalés.
          </p>
        ) : null}
        {serverError ? (
          <p
            className="mb-4 rounded-xl border border-wx-bad/40 bg-wx-bad-bg px-4 py-3 font-semibold text-wx-bad"
            role="alert"
          >
            {serverError}
          </p>
        ) : null}

        <div className="mb-5">
          <label htmlFor="tache" className="mb-1.5 block font-bold">
            Grande tâche
          </label>
          <select
            id="tache"
            value={tacheId}
            onChange={(e) => {
              setTacheId(e.target.value);
              const t = c.taches.find((x) => x.id === e.target.value);
              if (t) {
                setAvancement(String(t.avancement));
                setValidee(t.validee);
              }
            }}
            className={cn(input, errCls("tache"))}
          >
            {c.taches.map((t) => (
              <option key={t.id} value={t.id}>
                {t.nom}
                {t.validee ? " (validé)" : ` · échéance ${fmtDay(t.echeance)}`}
              </option>
            ))}
          </select>
          {tache ? (
            <p className="mt-1.5 text-sm text-muted-foreground">Livrable : {tache.livrable}</p>
          ) : null}
        </div>

        <div className="mb-5">
          <label htmlFor="avancement" className="mb-1.5 block font-bold">
            Avancement (%)
          </label>
          <input
            id="avancement"
            type="number"
            inputMode="numeric"
            min={0}
            max={100}
            step={5}
            value={avancementVal}
            onChange={(e) => setAvancement(e.target.value)}
            className={cn(input, errCls("avancement"))}
          />
          {errors.avancement ? (
            <p className="mt-1.5 text-sm font-semibold text-wx-bad">{errors.avancement}</p>
          ) : null}
        </div>

        <label className="mb-5 flex min-h-[52px] cursor-pointer items-start gap-3 rounded-xl border-[1.5px] border-input bg-card p-3 font-bold">
          <input
            type="checkbox"
            checked={validee}
            onChange={(e) => {
              setValidee(e.target.checked);
              if (e.target.checked) setAvancement("100");
            }}
            className="mt-0.5 size-[22px] accent-[var(--forest)]"
          />
          Le livrable de cette tâche est validé
        </label>

        <fieldset className="mb-5">
          <legend className="mb-1.5 font-bold">
            {tache && !tache.validee
              ? `Le livrable « ${tache.livrable} », prévu le ${fmtDay(tache.echeance)}, est-il tenable ?`
              : "Où en est le chantier ?"}
          </legend>
          <div className="grid grid-cols-3 gap-2">
            {TENABLE.map((o) => (
              <label
                key={o.k}
                className={cn(
                  "relative flex min-h-[52px] cursor-pointer items-center justify-center rounded-xl border-[1.5px] border-input bg-card px-2 text-center text-[15px] font-bold",
                  o.cls,
                )}
              >
                <input
                  type="radio"
                  name="tenable"
                  value={o.k}
                  checked={tenable === o.k}
                  onChange={() => setTenable(o.k)}
                  className="absolute opacity-0"
                />
                {o.label}
              </label>
            ))}
          </div>
          {errors.tenable ? (
            <p className="mt-1.5 text-sm font-semibold text-wx-bad">{errors.tenable}</p>
          ) : null}
        </fieldset>

        <div className="mb-5">
          <label htmlFor="avance" className="mb-1.5 block font-bold">
            Ce qui a avancé{" "}
            <span className="text-[13px] font-medium text-muted-foreground">facultatif</span>
          </label>
          <textarea
            id="avance"
            value={avance}
            onChange={(e) => setAvance(e.target.value)}
            className="min-h-[92px] w-full rounded-xl border border-input bg-card p-3 text-base"
          />
        </div>

        {blocking ? (
          <div className="mb-5 border-l-[3px] border-honey pl-3.5">
            <div className="mb-5">
              <label htmlFor="cause" className="mb-1.5 block font-bold">
                Ce qui bloque
              </label>
              <textarea
                id="cause"
                value={cause}
                onChange={(e) => setCause(e.target.value)}
                placeholder="La cause, en une phrase."
                className={cn(
                  "min-h-[92px] w-full rounded-xl border bg-card p-3 text-base",
                  errCls("cause"),
                )}
              />
              {errors.cause ? (
                <p className="mt-1.5 text-sm font-semibold text-wx-bad">{errors.cause}</p>
              ) : null}
            </div>
            <div className="mb-5">
              <label htmlFor="decision" className="mb-1.5 block font-bold">
                Décision attendue de la DG
              </label>
              <input
                id="decision"
                value={decision}
                onChange={(e) => setDecision(e.target.value)}
                placeholder="Ex. Valider l'acompte de 50 % au frigoriste"
                className={cn(input, errCls("decision"))}
              />
              {errors.decision ? (
                <p className="mt-1.5 text-sm font-semibold text-wx-bad">{errors.decision}</p>
              ) : null}
            </div>
            <div>
              <label htmlFor="echeance" className="mb-1.5 block font-bold">
                Date limite de la décision
              </label>
              <input
                id="echeance"
                type="date"
                min={isoDay()}
                value={echeance}
                onChange={(e) => setEcheance(e.target.value)}
                className={cn(input, errCls("echeance"))}
              />
              {errors.echeance ? (
                <p className="mt-1.5 text-sm font-semibold text-wx-bad">{errors.echeance}</p>
              ) : null}
            </div>
          </div>
        ) : null}

        <button
          type="submit"
          disabled={busy || !hydrated}
          className="min-h-[52px] w-full rounded-xl bg-forest px-5 text-[15px] font-bold text-white hover:bg-forest-dark disabled:opacity-60"
        >
          {busy
            ? "Enregistrement…"
            : blocking
              ? "Enregistrer et signaler à la DG"
              : "Enregistrer le point"}
        </button>
      </form>
    </SuiviShell>
  );
}
