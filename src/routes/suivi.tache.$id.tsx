import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { RequireSuivi, SuiviShell } from "@/components/suivi/SuiviShell";
import { suiviApi, type TacheForm } from "@/lib/suivi/api";
import { useSuiviAuth } from "@/lib/suivi/auth";
import { addDays, isoDay } from "@/lib/suivi/dates";
import { useChantiers } from "@/lib/suivi/use-chantiers";
import { useHydrated } from "@/lib/suivi/use-hydrated";
import { cn } from "@/lib/utils";

// Grande tâche d'un chantier : définie par son directeur (la DG peut corriger).
// La base refuse toute autre personne.
export const Route = createFileRoute("/suivi/tache/$id")({
  head: () => ({
    meta: [
      { title: "Grande tâche — MELIFERA Suivi Projets" },
      {
        name: "description",
        content: "Définir une grande tâche : responsable, livrable vérifiable, échéance.",
      },
      { property: "og:title", content: "Grande tâche — MELIFERA Suivi Projets" },
      { property: "og:description", content: "Définir une grande tâche : responsable, livrable vérifiable, échéance." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  validateSearch: (s: Record<string, unknown>): { tache?: string } =>
    typeof s["tache"] === "string" ? { tache: s["tache"] } : {},
  component: () => (
    <RequireSuivi role={["directeur", "dg"]}>
      <TacheFormPage />
    </RequireSuivi>
  ),
});

type Errors = Partial<Record<keyof TacheForm, string>>;

const input =
  "min-h-[52px] w-full rounded-xl border bg-card px-3.5 text-base focus:border-forest focus:outline-3 focus:outline-forest-soft";

function TacheFormPage() {
  const hydrated = useHydrated();
  const navigate = useNavigate();
  const { id } = Route.useParams();
  const { tache: tacheId } = Route.useSearch();
  const { moi } = useSuiviAuth();
  const { chantiers } = useChantiers();
  const c = chantiers?.find((x) => x.id === id);
  const existante = tacheId ? c?.taches.find((t) => t.id === tacheId) : undefined;
  const [f, setF] = useState<TacheForm>({
    nom: "",
    responsable: "",
    responsableId: "",
    livrable: "",
    echeance: addDays(isoDay(), 14),
    critique: false,
  });
  const [equipe, setEquipe] = useState<{ id: string; nom: string; fonction: string }[] | null>(null);
  // Nom saisi librement : personne qui n'a pas de compte dans l'application.
  const [libre, setLibre] = useState(false);

  useEffect(() => {
    suiviApi
      .equipe()
      .then(setEquipe)
      .catch(() => setEquipe([]));
  }, []);
  const [loaded, setLoaded] = useState(!tacheId);
  const [errors, setErrors] = useState<Errors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!existante || loaded) return;
    setF({
      nom: existante.nom,
      responsable: existante.responsable,
      responsableId: existante.responsable_id ?? "",
      livrable: existante.livrable,
      echeance: existante.echeance,
      critique: existante.critique,
    });
    setLibre(!existante.responsable_id && Boolean(existante.responsable));
    setLoaded(true);
  }, [existante, loaded]);

  const back = c
    ? { to: `/suivi/chantiers/${c.id}`, label: c.nom }
    : { to: "/suivi/chantiers", label: "Mes chantiers" };
  if (!c)
    return (
      <SuiviShell back={back}>
        <p className="text-muted-foreground">
          {chantiers ? "Chantier introuvable." : "Chargement…"}
        </p>
      </SuiviShell>
    );
  const peut = c.directeur.id === moi?.id || Boolean(moi?.roles.includes("dg"));
  if (!peut)
    return (
      <SuiviShell back={back}>
        <p>Seul le directeur de ce chantier définit ses grandes tâches.</p>
      </SuiviShell>
    );
  if (tacheId && !existante)
    return (
      <SuiviShell back={back}>
        <p>Tâche introuvable.</p>
      </SuiviShell>
    );

  // Un champ corrigé perd aussitôt son message d'erreur.
  const set = <K extends keyof TacheForm>(k: K, v: TacheForm[K]) => {
    setF((x) => ({ ...x, [k]: v }));
    setErrors((er) => {
      if (!er[k]) return er;
      const next = { ...er };
      delete next[k];
      return next;
    });
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const er: Errors = {};
    if (!f.nom.trim()) er.nom = "Donnez un nom à la tâche.";
    if (!f.responsable.trim()) er.responsable = "Nommez la personne responsable.";
    if (!f.livrable.trim())
      er.livrable =
        "Décrivez ce qui prouvera que la tâche est faite (document, mesure, réception…).";
    if (!f.echeance) er.echeance = "Indiquez l'échéance.";
    else if (!tacheId && f.echeance < isoDay()) er.echeance = "L'échéance ne peut pas être passée.";
    setErrors(er);
    if (Object.keys(er).length) return;
    setBusy(true);
    setServerError(null);
    try {
      if (tacheId) await suiviApi.modifierTache(tacheId, f);
      else await suiviApi.ajouterTache(c.id, f);
      toast.success(tacheId ? "Tâche modifiée." : "Tâche ajoutée au chantier.");
      void navigate({ to: "/suivi/chantiers/$id", params: { id: c.id } });
    } catch (x) {
      setServerError(x instanceof Error ? x.message : "Échec de l'enregistrement.");
    } finally {
      setBusy(false);
    }
  };

  const retirer = async () => {
    if (!tacheId) return;
    setBusy(true);
    setServerError(null);
    try {
      await suiviApi.retirerTache(tacheId);
      toast.success("Tâche retirée.");
      void navigate({ to: "/suivi/chantiers/$id", params: { id: c.id } });
    } catch (x) {
      setServerError(x instanceof Error ? x.message : "Échec.");
    } finally {
      setBusy(false);
    }
  };

  const errCls = (k: keyof Errors) => (errors[k] ? "border-wx-bad" : "border-input");
  const Err = ({ k }: { k: keyof Errors }) =>
    errors[k] ? <p className="mt-1.5 text-sm font-semibold text-wx-bad">{errors[k]}</p> : null;
  const retirable = existante && !existante.validee && existante.avancement === 0;

  return (
    <SuiviShell back={back}>
      <form onSubmit={submit} noValidate className="mx-auto max-w-[680px]">
        <h1 className="text-[26px] font-extrabold">
          {tacheId ? "Modifier la grande tâche" : "Ajouter une grande tâche"}
        </h1>
        <p className="mt-1 mb-5 text-sm text-muted-foreground">
          {c.nom}
          {c.date_fin
            ? ` · date finale du chantier : ${c.date_fin.split("-").reverse().join("/")}`
            : ""}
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
          <label htmlFor="nom" className="mb-1.5 block font-bold">
            Tâche
          </label>
          <input
            id="nom"
            value={f.nom}
            onChange={(e) => set("nom", e.target.value)}
            placeholder="Ex. Choix du frigoriste"
            className={cn(input, errCls("nom"))}
          />
          <Err k="nom" />
        </div>

        <div className="mb-5">
          <label htmlFor="responsable-equipe" className="mb-1.5 block font-bold">
            Responsable
          </label>
          <select
            id="responsable-equipe"
            value={libre ? "__libre" : f.responsableId}
            onChange={(e) => {
              const v = e.target.value;
              if (v === "__libre") {
                setLibre(true);
                setF((x) => ({ ...x, responsableId: "", responsable: "" }));
                return;
              }
              setLibre(false);
              const p = equipe?.find((x) => x.id === v);
              set("responsableId", v);
              set("responsable", p?.nom ?? "");
            }}
            className={cn(input, errCls("responsable"))}
          >
            <option value="">{equipe ? "Choisir dans l'équipe…" : "Chargement…"}</option>
            {equipe?.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nom}
              </option>
            ))}
            <option value="__libre">Autre personne (sans compte)</option>
          </select>
          {libre ? (
            <input
              id="responsable"
              value={f.responsable}
              onChange={(e) => set("responsable", e.target.value)}
              placeholder="Nom de la personne qui doit livrer"
              className={cn(input, "mt-2", errCls("responsable"))}
            />
          ) : null}
          <p className="mt-1.5 text-sm text-muted-foreground">
            {libre
              ? "Cette personne n'a pas de compte : le directeur notera l'avancement pour elle."
              : "La personne choisie voit ce chantier et met à jour elle-même l'avancement de sa tâche."}
          </p>
          <Err k="responsable" />
        </div>

        <div className="mb-5">
          <label htmlFor="livrable" className="mb-1.5 block font-bold">
            Livrable vérifiable
          </label>
          <input
            id="livrable"
            value={f.livrable}
            onChange={(e) => set("livrable", e.target.value)}
            placeholder="Ex. Contrat signé et acompte versé"
            className={cn(input, errCls("livrable"))}
          />
          <Err k="livrable" />
        </div>

        <div className="mb-5">
          <label htmlFor="echeance" className="mb-1.5 block font-bold">
            Échéance
          </label>
          <input
            id="echeance"
            type="date"
            value={f.echeance}
            onChange={(e) => set("echeance", e.target.value)}
            className={cn(input, errCls("echeance"))}
          />
          <Err k="echeance" />
        </div>

        <label className="mb-6 flex min-h-[52px] cursor-pointer items-start gap-3 rounded-xl border-[1.5px] border-input bg-card p-3">
          <input
            id="critique"
            type="checkbox"
            checked={f.critique}
            onChange={(e) => set("critique", e.target.checked)}
            className="mt-0.5 size-[22px] accent-[var(--forest)]"
          />
          <span>
            <b>Tâche critique</b>
            <span className="block text-sm text-muted-foreground">
              Si son livrable n'est pas validé à l'échéance, le chantier passe au rouge.
            </span>
          </span>
        </label>

        <button
          type="submit"
          disabled={busy || !hydrated || !loaded}
          className="min-h-[52px] w-full rounded-xl bg-forest px-5 text-[15px] font-bold text-white hover:bg-forest-dark disabled:opacity-60"
        >
          {busy ? "Enregistrement…" : tacheId ? "Enregistrer la tâche" : "Ajouter la tâche"}
        </button>
        {retirable ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => void retirer()}
            className="mt-3 min-h-[48px] w-full rounded-xl border border-input bg-card px-5 text-[15px] font-bold text-wx-bad"
          >
            Retirer cette tâche (créée par erreur)
          </button>
        ) : null}
      </form>
    </SuiviShell>
  );
}
