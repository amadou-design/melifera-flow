import { createFileRoute, Link } from "@tanstack/react-router";
import { Ban, ChevronRight, Pencil, Plus, RotateCcw, Search, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { champ } from "@/components/suivi/ElevageUi";
import { RequireSuivi, SuiviShell } from "@/components/suivi/SuiviShell";
import { suiviApi } from "@/lib/suivi/api";
import { fmtDay, fmtKg, isoDay } from "@/lib/suivi/dates";
import {
  CATEGORIE_COULEUR,
  CATEGORIE_LABEL,
  CATEGORIE_PLURIEL,
  CATEGORIES,
  etables,
  LECTURE_ROLES,
  nomLot,
  STATUT_LABEL,
  type AnimalForm,
  type AnimalRegistre,
  type Categorie,
  type LotElevage,
  type Registre,
} from "@/lib/suivi/elevage";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/suivi/elevage/registre")({
  head: () => ({
    meta: [
      { title: "Registre des animaux — MELIFERA Suivi Projets" },
      {
        name: "description",
        content:
          "Vaches laitières, bœufs d'embouche et veaux : boucles, enclos, entrées et sorties.",
      },
      { property: "og:title", content: "Registre des animaux — MELIFERA Suivi Projets" },
      { property: "og:description", content: "Registre des animaux de la ferme." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <RequireSuivi role={LECTURE_ROLES}>
      <RegistrePage />
    </RequireSuivi>
  ),
});

const vide = (siteId: string): AnimalForm => ({
  id: null,
  siteId,
  boucle: "",
  categorie: "boeuf",
  lotId: "",
  nom: "",
  race: "",
  sexe: "",
  dateNaissance: "",
  poidsEntree: "",
  dateEntree: isoDay(),
  statut: "present",
  dateSortie: "",
  note: "",
});

const depuis = (a: AnimalRegistre): AnimalForm => ({
  id: a.id,
  siteId: a.site_id,
  boucle: a.boucle,
  categorie: a.categorie,
  lotId: a.lot_id ?? "",
  nom: a.nom,
  race: a.race,
  sexe: (a.sexe as AnimalForm["sexe"]) ?? "",
  dateNaissance: a.date_naissance ?? "",
  poidsEntree: a.poids_entree === null ? "" : String(a.poids_entree),
  dateEntree: a.date_entree ?? "",
  statut: a.statut,
  dateSortie: a.date_sortie ?? "",
  note: a.note,
});

const lbl = "mb-1 block text-sm font-bold";

function RegistrePage() {
  const [data, setData] = useState<Registre | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [siteId, setSiteId] = useState<string>("");
  const [cat, setCat] = useState<Categorie | "tous">("tous");
  const [voirSortis, setVoirSortis] = useState(false);
  const [q, setQ] = useState("");
  const [form, setForm] = useState<AnimalForm | null>(null);
  const [busy, setBusy] = useState(false);
  const [formErr, setFormErr] = useState<string | null>(null);
  const [enclos, setEnclos] = useState({ code: "", libelle: "" });
  const [ouvrier, setOuvrier] = useState("");
  const [aliment, setAliment] = useState("");

  const load = useCallback(async () => {
    try {
      const d = await suiviApi.registre();
      setData(d);
      setSiteId((s) => s || (d.sites.find((x) => x.code === "FERME") ?? d.sites[0])?.id || "");
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const animaux = useMemo(() => {
    const t = q.trim().toUpperCase();
    return (data?.animaux ?? []).filter(
      (a) =>
        a.site_id === siteId &&
        (cat === "tous" || a.categorie === cat) &&
        (voirSortis || a.statut === "present") &&
        (!t || a.boucle.includes(t) || a.nom.toUpperCase().includes(t)),
    );
  }, [data, siteId, cat, voirSortis, q]);

  if (err)
    return (
      <SuiviShell>
        <p className="text-wx-bad">Impossible de charger le registre : {err}</p>
      </SuiviShell>
    );
  if (!data)
    return (
      <SuiviShell>
        <p className="text-muted-foreground">Chargement…</p>
      </SuiviShell>
    );

  const lots = data.lots.filter((l) => l.site_id === siteId);
  const presents = data.animaux.filter((a) => a.site_id === siteId && a.statut === "present");
  const ouvriers = data.ouvriers.filter((o) => o.site_id === siteId);
  const gestion = data.gestion;

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      toast.success(ok);
      await load();
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const saveAnimal = async (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setFormErr(null);
    setBusy(true);
    try {
      await suiviApi.enregistrerAnimal(form);
      toast.success(
        form.id ? "Animal modifié" : `Animal ${form.boucle.trim().toUpperCase()} ajouté`,
      );
      setForm(
        form.id
          ? null
          : { ...vide(siteId), categorie: form.categorie, lotId: form.lotId, race: form.race },
      );
      await load();
    } catch (e2) {
      setFormErr(e2 instanceof Error ? e2.message : String(e2));
    } finally {
      setBusy(false);
    }
  };

  const setF = <K extends keyof AnimalForm>(k: K, v: AnimalForm[K]) =>
    setForm((f) => (f ? { ...f, [k]: v } : f));

  return (
    <SuiviShell back={{ to: "/suivi/elevage/synthese", label: "Élevage" }}>
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex-1">
          <h1 className="text-2xl font-extrabold md:text-[28px]">Registre des animaux</h1>
          <p className="text-muted-foreground">
            {CATEGORIES.map(
              (c) =>
                `${presents.filter((a) => a.categorie === c).length} ${CATEGORIE_PLURIEL[c].toLowerCase()}`,
            ).join(" · ")}
          </p>
        </div>
        {gestion && !form ? (
          <button
            type="button"
            onClick={() => {
              setFormErr(null);
              setForm(vide(siteId));
            }}
            className="flex min-h-[48px] items-center gap-2 rounded-xl bg-forest px-4 font-bold text-white hover:bg-forest-dark"
          >
            <Plus className="size-5" /> Ajouter un animal
          </button>
        ) : null}
      </div>
      {data.sites.length > 1 ? (
        <div className="mt-2 flex flex-wrap gap-2">
          {data.sites.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setSiteId(s.id)}
              className={cn(
                "min-h-[44px] rounded-full border px-4 text-sm font-semibold",
                s.id === siteId ? "border-forest bg-forest text-white" : "border-border bg-card",
              )}
            >
              {s.nom} ({s.tetes})
            </button>
          ))}
        </div>
      ) : null}

      {form ? (
        <form
          onSubmit={saveAnimal}
          className="mt-5 rounded-2xl border-2 border-forest bg-card p-4"
          noValidate
        >
          <h2 className="mb-3 text-lg font-extrabold">
            {form.id ? `Modifier ${form.boucle}` : "Nouvel animal"}
          </h2>
          {formErr ? (
            <p
              className="mb-3 rounded-xl border border-wx-bad/40 bg-wx-bad-bg px-3 py-2 font-semibold text-wx-bad"
              role="alert"
            >
              {formErr}
            </p>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className={lbl} htmlFor="a-boucle">
                Numéro de boucle *
              </label>
              <input
                id="a-boucle"
                className={cn(champ, "border-input uppercase")}
                value={form.boucle}
                onChange={(e) => setF("boucle", e.target.value)}
                placeholder="Ex. B-031"
              />
            </div>
            <div>
              <span className={lbl}>Catégorie *</span>
              <div className="grid grid-cols-3 gap-1.5">
                {CATEGORIES.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setF("categorie", c)}
                    aria-pressed={form.categorie === c}
                    className={cn(
                      "min-h-[52px] rounded-xl border-2 px-1 text-xs font-bold",
                      form.categorie === c
                        ? "border-forest bg-forest text-white"
                        : "border-input bg-card",
                    )}
                  >
                    {CATEGORIE_LABEL[c]}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className={lbl} htmlFor="a-lot">
                Enclos
              </label>
              <select
                id="a-lot"
                className={cn(champ, "border-input")}
                value={form.lotId}
                onChange={(e) => setF("lotId", e.target.value)}
              >
                <option value="">Sans enclos</option>
                {lots.map((l) => (
                  <option key={l.id} value={l.id}>
                    {nomLot(l)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={lbl} htmlFor="a-nom">
                Nom (facultatif)
              </label>
              <input
                id="a-nom"
                className={cn(champ, "border-input")}
                value={form.nom}
                onChange={(e) => setF("nom", e.target.value)}
              />
            </div>
            <div>
              <label className={lbl} htmlFor="a-race">
                Race
              </label>
              <input
                id="a-race"
                className={cn(champ, "border-input")}
                value={form.race}
                onChange={(e) => setF("race", e.target.value)}
                placeholder="Ex. Gobra"
              />
            </div>
            <div>
              <span className={lbl}>Sexe</span>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    ["", "—"],
                    ["M", "Mâle"],
                    ["F", "Femelle"],
                  ] as const
                ).map(([v, l]) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setF("sexe", v)}
                    aria-pressed={form.sexe === v}
                    className={cn(
                      "min-h-[52px] rounded-xl border-2 text-sm font-bold",
                      form.sexe === v
                        ? "border-forest bg-forest text-white"
                        : "border-input bg-card",
                    )}
                  >
                    {l}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className={lbl} htmlFor="a-entree">
                Date d'entrée
              </label>
              <input
                id="a-entree"
                type="date"
                className={cn(champ, "border-input")}
                value={form.dateEntree}
                onChange={(e) => setF("dateEntree", e.target.value)}
              />
            </div>
            <div>
              <label className={lbl} htmlFor="a-poids">
                Poids d'entrée (kg)
              </label>
              <input
                id="a-poids"
                type="number"
                inputMode="decimal"
                className={cn(champ, "border-input")}
                value={form.poidsEntree}
                onChange={(e) => setF("poidsEntree", e.target.value)}
              />
            </div>
            <div>
              <label className={lbl} htmlFor="a-naissance">
                Date de naissance
              </label>
              <input
                id="a-naissance"
                type="date"
                className={cn(champ, "border-input")}
                value={form.dateNaissance}
                onChange={(e) => setF("dateNaissance", e.target.value)}
              />
            </div>
            {form.id ? (
              <>
                <div>
                  <label className={lbl} htmlFor="a-statut">
                    Statut
                  </label>
                  <select
                    id="a-statut"
                    className={cn(champ, "border-input")}
                    value={form.statut}
                    onChange={(e) => setF("statut", e.target.value)}
                  >
                    {Object.entries(STATUT_LABEL).map(([v, l]) => (
                      <option key={v} value={v}>
                        {l}
                      </option>
                    ))}
                  </select>
                </div>
                {form.statut !== "present" ? (
                  <div>
                    <label className={lbl} htmlFor="a-sortie">
                      Date de sortie *
                    </label>
                    <input
                      id="a-sortie"
                      type="date"
                      className={cn(champ, "border-input")}
                      value={form.dateSortie}
                      onChange={(e) => setF("dateSortie", e.target.value)}
                    />
                  </div>
                ) : null}
              </>
            ) : null}
            <div className="sm:col-span-2 lg:col-span-3">
              <label className={lbl} htmlFor="a-note">
                Remarque
              </label>
              <input
                id="a-note"
                className={cn(champ, "border-input")}
                value={form.note}
                onChange={(e) => setF("note", e.target.value)}
              />
            </div>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={busy}
              className="min-h-[52px] flex-1 rounded-xl bg-forest px-5 font-bold text-white disabled:opacity-60"
            >
              {busy
                ? "Enregistrement…"
                : form.id
                  ? "Enregistrer les modifications"
                  : "Ajouter au registre"}
            </button>
            <button
              type="button"
              onClick={() => setForm(null)}
              className="min-h-[52px] rounded-xl border border-input bg-card px-5 font-bold"
            >
              Fermer
            </button>
          </div>
        </form>
      ) : null}

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <label className="relative min-w-[200px] flex-1">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            aria-label="Rechercher une boucle"
            placeholder="Rechercher une boucle ou un nom"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="min-h-[44px] w-full rounded-xl border border-input bg-card pr-3 pl-9"
          />
        </label>
        {(["tous", ...CATEGORIES] as const).map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setCat(c)}
            aria-pressed={cat === c}
            className={cn(
              "min-h-[44px] rounded-full border px-3 text-sm font-bold",
              cat === c ? "border-forest bg-forest text-white" : "border-border bg-card",
            )}
          >
            {c === "tous" ? "Tous" : CATEGORIE_PLURIEL[c]}
          </button>
        ))}
        <label className="flex min-h-[44px] items-center gap-2 text-sm font-semibold">
          <input
            type="checkbox"
            checked={voirSortis}
            onChange={(e) => setVoirSortis(e.target.checked)}
            className="size-4"
          />
          Voir les sortis
        </label>
      </div>

      <div className="mt-3 overflow-x-auto rounded-2xl border border-border bg-card">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="text-left text-muted-foreground">
            <tr>
              {["Boucle", "Catégorie", "Enclos", "Entrée", "Dernier poids", "Statut", ""].map(
                (h) => (
                  <th key={h} className="px-3 py-2 font-bold">
                    {h}
                  </th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {animaux.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-3 py-6 text-center text-muted-foreground">
                  Aucun animal{gestion ? " : ajoutez le premier avec « Ajouter un animal »." : "."}
                </td>
              </tr>
            ) : (
              animaux.map((a) => (
                <tr
                  key={a.id}
                  className={cn("border-t border-border", a.statut !== "present" && "opacity-60")}
                >
                  <td className="px-3 py-2">
                    <Link
                      to="/suivi/elevage/animal/$id"
                      params={{ id: a.id }}
                      className="font-bold text-forest"
                    >
                      {a.boucle}
                    </Link>
                    {a.nom ? (
                      <span className="block text-xs text-muted-foreground">{a.nom}</span>
                    ) : null}
                  </td>
                  <td className="px-3 py-2">
                    <span
                      className="mr-1.5 inline-block size-2.5 rounded-full"
                      style={{ background: CATEGORIE_COULEUR[a.categorie] }}
                    />
                    {CATEGORIE_LABEL[a.categorie]}
                  </td>
                  <td className="px-3 py-2">{a.lot ?? "—"}</td>
                  <td className="px-3 py-2">
                    {fmtDay(a.date_entree)}
                    {a.poids_entree ? (
                      <span className="text-muted-foreground"> · {fmtKg(a.poids_entree)}</span>
                    ) : null}
                  </td>
                  <td className="px-3 py-2 tabular-nums">
                    {fmtKg(a.dernier_poids)}{" "}
                    <span className="text-xs text-muted-foreground">{fmtDay(a.derniere_date)}</span>
                  </td>
                  <td className="px-3 py-2">
                    {STATUT_LABEL[a.statut]}
                    {a.date_sortie ? ` le ${fmtDay(a.date_sortie)}` : ""}
                  </td>
                  <td className="flex justify-end gap-1 px-2 py-2">
                    {gestion ? (
                      <button
                        type="button"
                        onClick={() => {
                          setFormErr(null);
                          setForm(depuis(a));
                          window.scrollTo({ top: 0, behavior: "smooth" });
                        }}
                        aria-label={`Modifier ${a.boucle}`}
                        className="flex size-10 items-center justify-center rounded-lg border border-border"
                      >
                        <Pencil className="size-4" />
                      </button>
                    ) : null}
                    <Link
                      to="/suivi/elevage/animal/$id"
                      params={{ id: a.id }}
                      aria-label={`Fiche ${a.boucle}`}
                      className="flex size-10 items-center justify-center"
                    >
                      <ChevronRight className="size-5 text-muted-foreground" />
                    </Link>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <section className="rounded-2xl border border-border bg-card p-4">
          <h2 className="font-extrabold">Étables et enclos</h2>
          <p className="text-xs text-muted-foreground">
            Donnez les vrais noms, ceux que les ouvriers utilisent : la tablette les affiche.
          </p>
          <NomsEnclos lots={lots} gestion={gestion} busy={busy} run={run} />
          {gestion ? (
            <form
              className="mt-3 flex flex-wrap gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void run(
                  () => suiviApi.enregistrerEnclos(null, siteId, enclos.code, enclos.libelle),
                  "Enclos ajouté",
                ).then((ok) => ok && setEnclos({ code: "", libelle: "" }));
              }}
            >
              <input
                aria-label="Code de l'enclos"
                placeholder="Code (ex. E1)"
                value={enclos.code}
                onChange={(e) => setEnclos((x) => ({ ...x, code: e.target.value }))}
                className="min-h-[44px] w-24 rounded-xl border border-input px-3 uppercase"
              />
              <input
                aria-label="Nom de l'enclos"
                placeholder="Nom (ex. Box des veaux)"
                value={enclos.libelle}
                onChange={(e) => setEnclos((x) => ({ ...x, libelle: e.target.value }))}
                className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-input px-3"
              />
              <button
                type="submit"
                disabled={busy || !enclos.code.trim()}
                className="min-h-[44px] rounded-xl bg-forest px-3 font-bold text-white disabled:opacity-50"
              >
                Ajouter
              </button>
            </form>
          ) : null}
        </section>

        <section className="rounded-2xl border border-border bg-card p-4">
          <h2 className="font-extrabold">Ouvriers (« Donné par »)</h2>
          <p className="text-xs text-muted-foreground">
            Les noms proposés sur la tablette au moment de la saisie. Aucun compte n'est créé.
          </p>
          <ListeOuvriers
            ouvriers={ouvriers}
            siteId={siteId}
            gestion={gestion}
            busy={busy}
            run={run}
          />
          {gestion ? (
            <form
              className="mt-3 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void run(
                  () => suiviApi.enregistrerOuvrier(siteId, ouvrier, true),
                  "Ouvrier ajouté",
                ).then((ok) => ok && setOuvrier(""));
              }}
            >
              <input
                aria-label="Nom de l'ouvrier"
                placeholder="Prénom et nom"
                value={ouvrier}
                onChange={(e) => setOuvrier(e.target.value)}
                className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-input px-3"
              />
              <button
                type="submit"
                disabled={busy || !ouvrier.trim()}
                className="min-h-[44px] rounded-xl bg-forest px-3 font-bold text-white disabled:opacity-50"
              >
                Ajouter
              </button>
            </form>
          ) : null}
        </section>

        <section className="rounded-2xl border border-border bg-card p-4">
          <h2 className="font-extrabold">Aliments</h2>
          <ul className="mt-2 flex flex-wrap gap-1.5 text-sm">
            {data.aliments.map((a) => (
              <li key={a.id} className="rounded-full border border-border px-3 py-1">
                {a.nom}
              </li>
            ))}
          </ul>
          {gestion ? (
            <form
              className="mt-3 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void run(() => suiviApi.ajouterAliment(aliment), "Aliment ajouté").then(
                  (ok) => ok && setAliment(""),
                );
              }}
            >
              <input
                aria-label="Nouvel aliment"
                placeholder="Ex. Fane d'arachide"
                value={aliment}
                onChange={(e) => setAliment(e.target.value)}
                className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-input px-3"
              />
              <button
                type="submit"
                disabled={busy || !aliment.trim()}
                className="min-h-[44px] rounded-xl bg-forest px-3 font-bold text-white disabled:opacity-50"
              >
                Ajouter
              </button>
            </form>
          ) : null}
        </section>
      </div>
    </SuiviShell>
  );
}

/** Enclos regroupés par étable, renommables par le responsable de l'élevage. */
function NomsEnclos({
  lots,
  gestion,
  busy,
  run,
}: {
  lots: LotElevage[];
  gestion: boolean;
  busy: boolean;
  run: (fn: () => Promise<unknown>, ok: string) => Promise<boolean>;
}) {
  const [edition, setEdition] = useState<{ id: string; etable: string; nom: string } | null>(null);
  const connues = [...new Set(lots.map((l) => l.etable?.trim() ?? "").filter(Boolean))];
  if (lots.length === 0) return <p className="mt-2 text-sm text-muted-foreground">Aucun enclos.</p>;
  return (
    <div className="mt-2 space-y-3 text-sm">
      {etables(lots).map(([etable, liste]) => (
        <div key={etable || "-"}>
          <p className="font-extrabold text-forest">{etable || "Étable non précisée"}</p>
          <ul className="mt-1 space-y-1">
            {liste.map((l) =>
              edition?.id === l.id ? (
                <li key={l.id}>
                  <form
                    className="grid gap-2 rounded-xl border border-forest p-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void run(
                        () => suiviApi.nommerEnclos(l.id, edition.etable, edition.nom),
                        "Nom enregistré",
                      ).then((ok) => ok && setEdition(null));
                    }}
                  >
                    <input
                      aria-label="Étable"
                      list="etables-connues"
                      placeholder="Étable (ex. Étable Nord)"
                      value={edition.etable}
                      onChange={(e) => setEdition({ ...edition, etable: e.target.value })}
                      className="min-h-[44px] rounded-xl border border-input px-3"
                    />
                    <input
                      aria-label="Nom de l'enclos"
                      placeholder="Nom de l'enclos"
                      value={edition.nom}
                      onChange={(e) => setEdition({ ...edition, nom: e.target.value })}
                      className="min-h-[44px] rounded-xl border border-input px-3"
                    />
                    <datalist id="etables-connues">
                      {connues.map((e) => (
                        <option key={e} value={e} />
                      ))}
                    </datalist>
                    <div className="flex gap-2">
                      <button
                        type="submit"
                        disabled={busy || !edition.nom.trim()}
                        className="min-h-[44px] flex-1 rounded-xl bg-forest px-3 font-bold text-white disabled:opacity-50"
                      >
                        Enregistrer
                      </button>
                      <button
                        type="button"
                        onClick={() => setEdition(null)}
                        className="min-h-[44px] rounded-xl border border-border px-3 font-bold"
                      >
                        Fermer
                      </button>
                    </div>
                  </form>
                </li>
              ) : (
                <li key={l.id} className="flex items-center justify-between gap-2">
                  <span className="min-w-0">
                    <b>{l.libelle?.trim() || `Enclos ${l.code}`}</b>
                    <span className="text-xs text-muted-foreground"> · code {l.code}</span>
                  </span>
                  <span className="flex items-center gap-1 text-muted-foreground">
                    {l.tetes} animaux
                    {gestion ? (
                      <>
                        <button
                          type="button"
                          aria-label={`Renommer ${nomLot(l)}`}
                          onClick={() =>
                            setEdition({ id: l.id, etable: l.etable ?? "", nom: l.libelle ?? "" })
                          }
                          className="flex size-10 items-center justify-center rounded-lg hover:bg-muted"
                        >
                          <Pencil className="size-4" />
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          aria-label={`Supprimer ${nomLot(l)}`}
                          title={
                            l.tetes > 0
                              ? "Changez d'abord ses animaux d'enclos"
                              : "Supprimer cet enclos"
                          }
                          onClick={() => {
                            if (l.tetes > 0) {
                              toast.error(
                                `${nomLot(l)} contient encore ${l.tetes} animal(aux). Changez-les d'enclos avant de le supprimer.`,
                              );
                              return;
                            }
                            if (!window.confirm(`Supprimer l'enclos ${nomLot(l)} ?`)) return;
                            void run(() => suiviApi.supprimerEnclos(l.id), "Enclos supprimé");
                          }}
                          className="flex size-10 items-center justify-center rounded-lg text-wx-bad hover:bg-muted disabled:opacity-50"
                        >
                          <Trash2 className="size-4" />
                        </button>
                      </>
                    ) : null}
                  </span>
                </li>
              ),
            )}
          </ul>
        </div>
      ))}
    </div>
  );
}

/** Personnes qui servent l'aliment (« Donné par ») : renommer, retirer ou supprimer. */
function ListeOuvriers({
  ouvriers,
  siteId,
  gestion,
  busy,
  run,
}: {
  ouvriers: { nom: string; actif: boolean }[];
  siteId: string;
  gestion: boolean;
  busy: boolean;
  run: (fn: () => Promise<unknown>, ok: string) => Promise<boolean>;
}) {
  const [edition, setEdition] = useState<{ ancien: string; nom: string } | null>(null);
  if (ouvriers.length === 0)
    return <p className="mt-2 text-sm text-muted-foreground">Aucun nom pour l'instant.</p>;
  const bouton =
    "flex size-10 shrink-0 items-center justify-center rounded-lg hover:bg-muted disabled:opacity-50";
  return (
    <ul className="mt-2 divide-y divide-border text-sm">
      {ouvriers.map((o) =>
        edition?.ancien === o.nom ? (
          <li key={o.nom} className="py-1.5">
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void run(
                  () => suiviApi.renommerOuvrier(siteId, o.nom, edition.nom),
                  "Nom modifié",
                ).then((ok) => ok && setEdition(null));
              }}
            >
              <input
                autoFocus
                aria-label={`Nouveau nom de ${o.nom}`}
                value={edition.nom}
                onChange={(e) => setEdition({ ancien: o.nom, nom: e.target.value })}
                className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-input px-3"
              />
              <button
                type="submit"
                disabled={busy || !edition.nom.trim()}
                className="min-h-[44px] rounded-xl bg-forest px-3 font-bold text-white disabled:opacity-50"
              >
                OK
              </button>
              <button
                type="button"
                onClick={() => setEdition(null)}
                className="min-h-[44px] rounded-xl border border-border px-3 font-bold"
              >
                Fermer
              </button>
            </form>
          </li>
        ) : (
          <li key={o.nom} className="flex items-center gap-1 py-1">
            <span
              className={cn(
                "min-w-0 flex-1 font-semibold",
                !o.actif && "text-muted-foreground line-through",
              )}
            >
              {o.nom}
              {!o.actif ? (
                <span className="ml-1.5 text-xs font-normal no-underline">(pas proposé)</span>
              ) : null}
            </span>
            {gestion ? (
              <>
                <button
                  type="button"
                  aria-label={`Renommer ${o.nom}`}
                  onClick={() => setEdition({ ancien: o.nom, nom: o.nom })}
                  className={bouton}
                >
                  <Pencil className="size-4" />
                </button>
                <button
                  type="button"
                  disabled={busy}
                  aria-label={
                    o.actif ? `Ne plus proposer ${o.nom}` : `Proposer de nouveau ${o.nom}`
                  }
                  title={o.actif ? "Ne plus proposer sur la tablette" : "Proposer de nouveau"}
                  onClick={() =>
                    void run(
                      () => suiviApi.enregistrerOuvrier(siteId, o.nom, !o.actif),
                      o.actif ? `${o.nom} n'est plus proposé` : `${o.nom} est de nouveau proposé`,
                    )
                  }
                  className={bouton}
                >
                  {o.actif ? <Ban className="size-4" /> : <RotateCcw className="size-4" />}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  aria-label={`Supprimer ${o.nom}`}
                  onClick={() => {
                    if (
                      !window.confirm(
                        `Supprimer ${o.nom} de la liste ? Les anciennes saisies gardent son nom.`,
                      )
                    )
                      return;
                    void run(() => suiviApi.supprimerOuvrier(siteId, o.nom), `${o.nom} supprimé`);
                  }}
                  className={cn(bouton, "text-wx-bad")}
                >
                  <Trash2 className="size-4" />
                </button>
              </>
            ) : null}
          </li>
        ),
      )}
    </ul>
  );
}
