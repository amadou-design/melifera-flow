// Formulaires de la BU : objectif (par site ou activité, échéance, KPI, tâches
// critiques de départ) et tâche critique (porteur, priorité, délai, statut,
// blocage). Utilisés par le responsable de la BU (Bertrand) et la CEO.
import { Plus, Trash2, X } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

import {
  PRIORITES,
  STATUT_LABEL,
  type ObjectifForm,
  type StatutTache,
  type TacheForm,
} from "@/lib/suivi/bu";
import { cn } from "@/lib/utils";

const INPUT =
  "mt-1 block min-h-[44px] w-full rounded-xl border border-input bg-card px-3 text-[15px] font-normal";
const LABEL = "text-sm font-bold";

export function Champ({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className={LABEL}>
      {label}
      {children}
    </label>
  );
}

export const TACHE_VIDE: TacheForm = {
  nom: "",
  porteur: "",
  priorite: "Priorité 1",
  echeance: "",
  statut: "non_demarree",
  blocage: "",
};

/** Bouton en deux temps (pas de boîte de dialogue) pour retirer un élément. */
export function BoutonRetirer({
  label,
  onConfirm,
  busy,
}: {
  label: string;
  onConfirm: () => void;
  busy?: boolean;
}) {
  const [arme, setArme] = useState(false);
  return arme ? (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        disabled={busy}
        onClick={onConfirm}
        className="min-h-[44px] rounded-xl bg-wx-bad px-3 text-sm font-bold text-white disabled:opacity-60"
      >
        Oui, retirer
      </button>
      <button
        type="button"
        onClick={() => setArme(false)}
        className="min-h-[44px] rounded-xl border border-input bg-card px-3 text-sm font-bold"
      >
        Garder
      </button>
    </span>
  ) : (
    <button
      type="button"
      onClick={() => setArme(true)}
      className="inline-flex min-h-[44px] items-center gap-1 rounded-xl px-3 text-sm font-bold text-wx-bad hover:bg-wx-bad-bg"
    >
      <Trash2 className="size-4" /> {label}
    </button>
  );
}

export function FormObjectif({
  titre,
  initial,
  blocs,
  lieux,
  avecTaches,
  onSave,
  onCancel,
}: {
  titre: string;
  initial: ObjectifForm;
  blocs: string[];
  lieux: string[];
  /** Création : on peut poser les tâches critiques tout de suite. */
  avecTaches?: boolean;
  onSave: (f: ObjectifForm, taches: TacheForm[]) => Promise<void>;
  onCancel: () => void;
}) {
  const [f, setF] = useState<ObjectifForm>(initial);
  const [taches, setTaches] = useState<TacheForm[]>(avecTaches ? [{ ...TACHE_VIDE }] : []);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const listeLieux = useId();
  const set = (k: keyof ObjectifForm) => (v: string) => setF((x) => ({ ...x, [k]: v }));

  const enregistrer = async () => {
    if (!f.lieu.trim() || !f.objectif.trim())
      return setErr("Indiquez au moins le site (ou l'activité) et l'objectif.");
    setBusy(true);
    setErr(null);
    try {
      await onSave(
        f,
        taches.filter((t) => t.nom.trim()),
      );
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  return (
    <div
      className="rounded-3xl border-2 border-forest bg-card p-4 shadow-lg md:p-5"
      data-testid="form-objectif"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-lg font-extrabold">{titre}</h3>
        <button
          type="button"
          onClick={onCancel}
          aria-label="Fermer"
          className="flex size-11 items-center justify-center rounded-xl hover:bg-muted"
        >
          <X className="size-5" />
        </button>
      </div>
      {blocs.length > 1 || (blocs[0] && blocs[0] !== f.bloc) ? (
        <div className="mb-3 flex flex-wrap gap-2" role="radiogroup" aria-label="Entité">
          {blocs.map((b) => (
            <button
              key={b}
              type="button"
              role="radio"
              aria-checked={f.bloc === b}
              onClick={() => set("bloc")(b)}
              className={cn(
                "min-h-[40px] rounded-full border px-4 text-sm font-bold",
                f.bloc === b ? "border-forest bg-forest text-white" : "border-input bg-card",
              )}
            >
              {b.charAt(0) + b.slice(1).toLowerCase()}
            </button>
          ))}
        </div>
      ) : null}
      <div className="grid gap-3 md:grid-cols-2">
        <Champ label="Site ou activité">
          <input
            value={f.lieu}
            onChange={(e) => set("lieu")(e.target.value)}
            list={listeLieux}
            placeholder="Ex. Diacksao 1, Sandiara 2…"
            className={INPUT}
          />
          <datalist id={listeLieux}>
            {lieux.map((l) => (
              <option key={l} value={l} />
            ))}
          </datalist>
        </Champ>
        <Champ label="Porteur">
          <input
            value={f.porteur}
            onChange={(e) => set("porteur")(e.target.value)}
            placeholder="Ex. Bertrand"
            className={INPUT}
          />
        </Champ>
        <div className="md:col-span-2">
          <Champ label="Objectif">
            <input
              value={f.objectif}
              onChange={(e) => set("objectif")(e.target.value)}
              placeholder="Ex. Mise en service du champ solaire"
              className={INPUT}
            />
          </Champ>
        </div>
        <Champ label="Échéance de l'objectif">
          <input
            type="date"
            value={f.echeance}
            onChange={(e) => set("echeance")(e.target.value)}
            className={INPUT}
          />
        </Champ>
        <Champ label="KPI (facultatif)">
          <input
            value={f.kpi}
            onChange={(e) => set("kpi")(e.target.value)}
            placeholder="Ex. Nombre de tâches critiques réalisées"
            className={INPUT}
          />
        </Champ>
      </div>

      {avecTaches ? (
        <div className="mt-4">
          <p className={LABEL}>Tâches critiques et délais</p>
          <div className="mt-2 flex flex-col gap-2">
            {taches.map((t, i) => (
              <div
                key={i}
                className="grid gap-2 rounded-2xl bg-muted/50 p-2 sm:grid-cols-[1fr_150px_160px_auto]"
              >
                <input
                  value={t.nom}
                  onChange={(e) =>
                    setTaches((ts) =>
                      ts.map((x, j) => (j === i ? { ...x, nom: e.target.value } : x)),
                    )
                  }
                  placeholder={`Tâche ${i + 1}`}
                  aria-label={`Tâche ${i + 1}`}
                  className={cn(INPUT, "mt-0")}
                />
                <input
                  value={t.porteur}
                  onChange={(e) =>
                    setTaches((ts) =>
                      ts.map((x, j) => (j === i ? { ...x, porteur: e.target.value } : x)),
                    )
                  }
                  placeholder="Porteur"
                  aria-label={`Porteur de la tâche ${i + 1}`}
                  className={cn(INPUT, "mt-0")}
                />
                <input
                  type="date"
                  value={t.echeance}
                  onChange={(e) =>
                    setTaches((ts) =>
                      ts.map((x, j) => (j === i ? { ...x, echeance: e.target.value } : x)),
                    )
                  }
                  aria-label={`Délai de la tâche ${i + 1}`}
                  className={cn(INPUT, "mt-0")}
                />
                <button
                  type="button"
                  onClick={() => setTaches((ts) => ts.filter((_, j) => j !== i))}
                  aria-label={`Retirer la tâche ${i + 1}`}
                  className="flex size-11 items-center justify-center rounded-xl text-muted-foreground hover:bg-card"
                >
                  <X className="size-4" />
                </button>
              </div>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setTaches((ts) => [...ts, { ...TACHE_VIDE, porteur: f.porteur }])}
            className="mt-2 inline-flex min-h-[44px] items-center gap-1 rounded-xl px-3 text-sm font-bold text-forest hover:bg-forest-soft"
          >
            <Plus className="size-4" /> Ajouter une tâche
          </button>
        </div>
      ) : null}

      {err ? <p className="mt-3 text-sm font-semibold text-wx-bad">{err}</p> : null}
      <div className="mt-4 flex gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => void enregistrer()}
          className="min-h-[48px] rounded-xl bg-forest px-5 font-bold text-white hover:bg-forest-dark disabled:opacity-60"
        >
          {busy ? "Enregistrement…" : "Enregistrer l'objectif"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="min-h-[48px] rounded-xl border border-input bg-card px-4 font-bold"
        >
          Annuler
        </button>
      </div>
    </div>
  );
}

export function FormTache({
  initial,
  libelle,
  onSave,
  onCancel,
  onDelete,
}: {
  initial: TacheForm;
  libelle: string;
  onSave: (f: TacheForm) => Promise<void>;
  onCancel: () => void;
  onDelete?: () => Promise<void>;
}) {
  const [f, setF] = useState<TacheForm>(initial);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = <K extends keyof TacheForm>(k: K, v: TacheForm[K]) => setF((x) => ({ ...x, [k]: v }));
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setErr(null);
    try {
      await fn();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };
  return (
    <div className="mt-2 flex flex-col gap-3 rounded-2xl bg-muted/50 p-3" data-testid="form-tache">
      <p className="text-sm font-extrabold">{libelle}</p>
      <Champ label="Tâche critique">
        <input value={f.nom} onChange={(e) => set("nom", e.target.value)} className={INPUT} />
      </Champ>
      <div className="grid gap-3 sm:grid-cols-3">
        <Champ label="Porteur">
          <input
            value={f.porteur}
            onChange={(e) => set("porteur", e.target.value)}
            className={INPUT}
          />
        </Champ>
        <Champ label="Priorité">
          <select
            value={f.priorite}
            onChange={(e) => set("priorite", e.target.value)}
            className={INPUT}
          >
            {[...new Set([...PRIORITES, f.priorite].filter(Boolean))].map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </Champ>
        <Champ label="Délai">
          <input
            type="date"
            value={f.echeance}
            onChange={(e) => set("echeance", e.target.value)}
            className={INPUT}
          />
        </Champ>
      </div>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Statut">
        {(["non_demarree", "en_cours", "terminee"] as StatutTache[]).map((s) => (
          <button
            key={s}
            type="button"
            role="radio"
            aria-checked={f.statut === s}
            onClick={() => set("statut", s)}
            className={cn(
              "min-h-[44px] rounded-full border px-4 text-sm font-bold",
              f.statut === s ? "border-forest bg-forest text-white" : "border-input bg-card",
            )}
          >
            {STATUT_LABEL[s]}
          </button>
        ))}
      </div>
      <Champ label="Point de blocage (laisser vide s'il n'y en a pas)">
        <input
          value={f.blocage}
          onChange={(e) => set("blocage", e.target.value)}
          className={INPUT}
          aria-label="Point de blocage"
        />
      </Champ>
      {err ? <p className="text-sm font-semibold text-wx-bad">{err}</p> : null}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={busy || !f.nom.trim()}
          onClick={() => void run(() => onSave(f))}
          className="min-h-[44px] rounded-xl bg-forest px-4 font-bold text-white disabled:opacity-60"
        >
          {busy ? "Enregistrement…" : "Enregistrer"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="min-h-[44px] rounded-xl border border-input bg-card px-4 font-bold"
        >
          Annuler
        </button>
        <span className="flex-1" />
        {onDelete ? (
          <BoutonRetirer
            label="Retirer la tâche"
            busy={busy}
            onConfirm={() => void run(onDelete)}
          />
        ) : null}
      </div>
    </div>
  );
}
