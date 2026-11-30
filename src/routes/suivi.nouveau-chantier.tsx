import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { RequireSuivi, SuiviShell } from "@/components/suivi/SuiviShell";
import { suiviApi, type ChantierForm } from "@/lib/suivi/api";
import { addDays, isoDay } from "@/lib/suivi/dates";
import { ACTIVITES, AUTRES_ACTIVITES, activiteDe } from "@/lib/suivi/meteo-chefs";
import { useChantiers } from "@/lib/suivi/use-chantiers";
import { useHydrated } from "@/lib/suivi/use-hydrated";
import { cn } from "@/lib/utils";

// Fiche chantier : créée et modifiée par la Direction générale uniquement
// (la base refuse toute autre personne).
export const Route = createFileRoute("/suivi/nouveau-chantier")({
  head: () => ({
    meta: [
      { title: "Fiche chantier — MELIFERA Suivi Projets" },
      {
        name: "description",
        content:
          "Créer un chantier, nommer son directeur et fixer objectif, livrables et date finale.",
      },
      { property: "og:title", content: "Fiche chantier — MELIFERA Suivi Projets" },
      { property: "og:description", content: "Créer un chantier, nommer son directeur et fixer objectif, livrables et date finale." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  validateSearch: (s: Record<string, unknown>): { chantier?: string } =>
    typeof s["chantier"] === "string" ? { chantier: s["chantier"] } : {},
  component: () => (
    <RequireSuivi role="dg">
      <FicheChantierForm />
    </RequireSuivi>
  ),
});

type Errors = Partial<Record<keyof ChantierForm, string>>;

const input =
  "min-h-[52px] w-full rounded-xl border bg-card px-3.5 text-base focus:border-forest focus:outline-3 focus:outline-forest-soft";

const OPTIONS_ACTIVITE = [...ACTIVITES.map((a) => ({ id: a.id, nom: a.nom })), AUTRES_ACTIVITES];

function FicheChantierForm() {
  const hydrated = useHydrated();
  const navigate = useNavigate();
  const { chantier: editId } = Route.useSearch();
  const { chantiers } = useChantiers();
  const existant = editId ? chantiers?.find((c) => c.id === editId) : undefined;
  const [ref, setRef] = useState<{
    directeurs: { id: string; nom: string; activites?: string[] }[];
    sites: { id: string; nom: string }[];
  } | null>(null);
  const [f, setF] = useState<ChantierForm>({
    nom: "",
    objectif: "",
    activite: "",
    directeurId: "",
    dateFin: addDays(isoDay(), 90),
    livrables: "",
    siteIds: [],
  });
  const [loaded, setLoaded] = useState(!editId);
  const [errors, setErrors] = useState<Errors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    suiviApi
      .referentiel()
      .then(setRef)
      .catch((e: unknown) => setServerError(e instanceof Error ? e.message : String(e)));
  }, []);

  // En modification, pré-remplit avec la fiche actuelle (une seule fois).
  useEffect(() => {
    if (!existant || loaded) return;
    setF({
      nom: existant.nom,
      objectif: existant.objectif,
      activite: existant.activite ?? activiteDe(existant).id,
      directeurId: existant.directeur.id ?? "",
      dateFin: existant.date_fin ?? addDays(isoDay(), 90),
      livrables: existant.livrables ?? "",
      siteIds: existant.site_ids ?? [],
    });
    setLoaded(true);
  }, [existant, loaded]);

  // Un champ corrigé perd aussitôt son message d'erreur.
  const set = <K extends keyof ChantierForm>(k: K, v: ChantierForm[K]) => {
    setF((x) => ({ ...x, [k]: v }));
    setErrors((er) => {
      if (!er[k]) return er;
      const next = { ...er };
      delete next[k];
      return next;
    });
  };

  if (editId && chantiers && !existant)
    return (
      <SuiviShell back={{ to: "/suivi/direction", label: "Vue d'ensemble" }}>
        <p className="rounded-2xl border border-border bg-card p-6">Chantier introuvable.</p>
      </SuiviShell>
    );

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const er: Errors = {};
    if (!f.nom.trim()) er.nom = "Donnez un nom au chantier.";
    if (!f.objectif.trim()) er.objectif = "Précisez l'objectif, en une phrase mesurable.";
    if (!f.activite) er.activite = "Choisissez l'activité.";
    if (!f.directeurId) er.directeurId = "Nommez le directeur du chantier.";
    if (!f.dateFin) er.dateFin = "Indiquez la date finale.";
    else if (!editId && f.dateFin < isoDay())
      er.dateFin = "La date finale ne peut pas être passée.";
    setErrors(er);
    if (Object.keys(er).length) return;
    setBusy(true);
    setServerError(null);
    try {
      if (editId) {
        await suiviApi.modifierChantier(editId, f);
        toast.success("Fiche du chantier enregistrée.");
        void navigate({ to: "/suivi/chantiers/$id", params: { id: editId } });
      } else {
        const id = await suiviApi.creerChantier(f);
        toast.success("Chantier créé. Son directeur peut maintenant définir les grandes tâches.");
        void navigate({ to: "/suivi/chantiers/$id", params: { id } });
      }
    } catch (x) {
      setServerError(x instanceof Error ? x.message : "Échec de l'enregistrement.");
    } finally {
      setBusy(false);
    }
  };

  const errCls = (k: keyof Errors) => (errors[k] ? "border-wx-bad" : "border-input");
  const Err = ({ k }: { k: keyof Errors }) =>
    errors[k] ? <p className="mt-1.5 text-sm font-semibold text-wx-bad">{errors[k]}</p> : null;

  return (
    <SuiviShell
      back={
        editId && existant
          ? { to: `/suivi/chantiers/${editId}`, label: existant.nom }
          : { to: "/suivi/direction", label: "Vue d'ensemble" }
      }
    >
      <form onSubmit={submit} noValidate className="mx-auto max-w-[680px]">
        <h1 className="text-[26px] font-extrabold">
          {editId ? "Modifier la fiche du chantier" : "Nouveau chantier"}
        </h1>
        <p className="mt-1 mb-5 text-sm text-muted-foreground">
          La DG fixe le cadre. Le directeur nommé définira ensuite les grandes tâches.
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
            Nom du chantier
          </label>
          <input
            id="nom"
            value={f.nom}
            onChange={(e) => set("nom", e.target.value)}
            placeholder="Ex. Ensilage de sorgho 2027"
            className={cn(input, errCls("nom"))}
          />
          <Err k="nom" />
        </div>

        <div className="mb-5">
          <label htmlFor="activite" className="mb-1.5 block font-bold">
            Activité
          </label>
          <select
            id="activite"
            value={f.activite}
            onChange={(e) => {
              const a = e.target.value;
              set("activite", a);
              // Propose le responsable de l'activité tant qu'aucun directeur n'est choisi.
              const resp = ref?.directeurs.filter((d) => d.activites?.includes(a)) ?? [];
              if (!f.directeurId && resp.length === 1) set("directeurId", resp[0]!.id);
            }}
            className={cn(input, errCls("activite"))}
          >
            <option value="">Choisir…</option>
            {OPTIONS_ACTIVITE.map((a) => (
              <option key={a.id} value={a.id}>
                {a.nom}
              </option>
            ))}
          </select>
          <Err k="activite" />
        </div>

        <div className="mb-5">
          <label htmlFor="objectif" className="mb-1.5 block font-bold">
            Objectif
          </label>
          <textarea
            id="objectif"
            value={f.objectif}
            onChange={(e) => set("objectif", e.target.value)}
            placeholder="Ex. 200 t d'ensilage stockées avant la saison sèche"
            className={cn(
              "min-h-[92px] w-full rounded-xl border bg-card p-3 text-base",
              errCls("objectif"),
            )}
          />
          <Err k="objectif" />
        </div>

        <div className="mb-5">
          <label htmlFor="directeur" className="mb-1.5 block font-bold">
            Directeur du chantier
          </label>
          <select
            id="directeur"
            value={f.directeurId}
            onChange={(e) => set("directeurId", e.target.value)}
            className={cn(input, errCls("directeurId"))}
          >
            <option value="">{ref ? "Choisir…" : "Chargement…"}</option>
            {ref?.directeurs.map((d) => (
              <option key={d.id} value={d.id}>
                {d.nom}
              </option>
            ))}
          </select>
          <Err k="directeurId" />
        </div>

        <div className="mb-5">
          <label htmlFor="livrables" className="mb-1.5 block font-bold">
            Livrables clés{" "}
            <span className="text-[13px] font-medium text-muted-foreground">un par ligne</span>
          </label>
          <textarea
            id="livrables"
            value={f.livrables}
            onChange={(e) => set("livrables", e.target.value)}
            placeholder={"Silo couloir réceptionné\n200 t pesées et bâchées"}
            className="min-h-[92px] w-full rounded-xl border border-input bg-card p-3 text-base"
          />
        </div>

        <div className="mb-5">
          <label htmlFor="date-fin" className="mb-1.5 block font-bold">
            Date finale
          </label>
          <input
            id="date-fin"
            type="date"
            value={f.dateFin}
            onChange={(e) => set("dateFin", e.target.value)}
            className={cn(input, errCls("dateFin"))}
          />
          <Err k="dateFin" />
        </div>

        <fieldset className="mb-6">
          <legend className="mb-1.5 font-bold">
            Sites concernés{" "}
            <span className="text-[13px] font-medium text-muted-foreground">facultatif</span>
          </legend>
          <div className="flex flex-wrap gap-2">
            {ref?.sites.map((s) => (
              <label
                key={s.id}
                className="flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border-[1.5px] border-input bg-card px-3 font-semibold has-[:checked]:border-forest has-[:checked]:bg-forest-soft"
              >
                <input
                  type="checkbox"
                  checked={f.siteIds.includes(s.id)}
                  onChange={(e) =>
                    set(
                      "siteIds",
                      e.target.checked ? [...f.siteIds, s.id] : f.siteIds.filter((x) => x !== s.id),
                    )
                  }
                  className="size-[18px] accent-[var(--forest)]"
                />
                {s.nom}
              </label>
            ))}
          </div>
        </fieldset>

        <button
          type="submit"
          disabled={busy || !hydrated || !loaded}
          className="min-h-[52px] w-full rounded-xl bg-forest px-5 text-[15px] font-bold text-white hover:bg-forest-dark disabled:opacity-60"
        >
          {busy ? "Enregistrement…" : editId ? "Enregistrer la fiche" : "Créer le chantier"}
        </button>
      </form>
    </SuiviShell>
  );
}
