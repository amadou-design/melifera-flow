import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import { champ } from "@/components/suivi/ElevageUi";
import { SaisieParMois } from "@/components/suivi/SaisieParMois";
import { RequireSuivi, SuiviShell } from "@/components/suivi/SuiviShell";
import { useSuiviAuth } from "@/lib/suivi/auth";
import { suiviApi } from "@/lib/suivi/api";
import { fmtDay } from "@/lib/suivi/dates";
import { fmtQte, type EcranSaisieProduction } from "@/lib/suivi/production";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/suivi/production/saisie")({
  head: () => ({
    meta: [
      { title: "Saisir la production — MELIFERA Suivi Projets" },
      { name: "description", content: "Saisie des quantités produites : maïs, ensilage, lait." },
      { property: "og:title", content: "Saisir la production — MELIFERA Suivi Projets" },
      { property: "og:description", content: "Maïs, ensilage, lait." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <RequireSuivi role={["ouvrier", "chef_site", "directeur", "dg"]}>
      <Saisie />
    </RequireSuivi>
  ),
});

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

type Mode = "jour" | "mois";

function Saisie() {
  const { moi } = useSuiviAuth();
  const parMois = moi?.production?.objectifs === true;
  // La saisie se fait par mois et par site (comme les objectifs) ; le jour le
  // jour reste pour ceux qui n'ont pas ce droit, et en second choix.
  const [mode, setMode] = useState<Mode>("mois");
  const [data, setData] = useState<EcranSaisieProduction | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [produit, setProduit] = useState("");
  const [site, setSite] = useState("");
  const [date, setDate] = useState("");
  const [quantite, setQuantite] = useState("");
  const [note, setNote] = useState("");
  const [envoi, setEnvoi] = useState(false);

  const charger = useCallback(async () => {
    try {
      const d = await suiviApi.productionSaisie();
      setData(d);
      setProduit((p) => p || d.produits[0]?.id || "");
      setSite((s) => s || d.sites[0]?.id || "");
      setDate((x) => x || d.aujourdhui);
      setErr(null);
    } catch (e) {
      setErr(message(e));
    }
  }, []);
  useEffect(() => {
    void charger();
  }, [charger]);

  if (err)
    return (
      <SuiviShell>
        <p className="rounded-2xl border border-border bg-card p-6">
          Impossible d'ouvrir la saisie : {err}
        </p>
      </SuiviShell>
    );
  if (!data)
    return (
      <SuiviShell>
        <p className="text-muted-foreground">Chargement…</p>
      </SuiviShell>
    );

  const p = data.produits.find((x) => x.id === produit);
  const nomProduit = (id: string) => data.produits.find((x) => x.id === id)?.nom ?? id;
  const unite = (id: string) => data.produits.find((x) => x.id === id)?.unite ?? "";

  const envoyer = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = Number(quantite.replace(/\s/g, "").replace(",", "."));
    if (!p || !site || !date || !Number.isFinite(q) || q <= 0) {
      toast.error("Choisissez le produit, le site, la date et une quantité");
      return;
    }
    setEnvoi(true);
    try {
      await suiviApi.saisirProduction({
        id: crypto.randomUUID(),
        produit: p.id,
        site,
        date,
        quantite: q,
        note,
      });
      toast.success(`${fmtQte(q, p.unite)} de ${p.nom.toLowerCase()} enregistrés`);
      setQuantite("");
      setNote("");
      await charger();
    } catch (e2) {
      toast.error(message(e2));
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <SuiviShell back={{ to: "/suivi/production", label: "Production" }}>
      <h1 className="text-[28px] font-extrabold md:text-[32px]">Saisir la production</h1>
      <p className="text-muted-foreground">
        Quantité récoltée ou produite. Les bœufs sont comptés automatiquement depuis le registre
        élevage.
      </p>
      {parMois ? (
        <div className="mt-3 inline-flex rounded-xl border border-border bg-card p-1 font-bold">
          {(
            [
              ["mois", "Par mois et par site"],
              ["jour", "Au jour le jour"],
            ] as const
          ).map(([m, l]) => (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              onClick={() => setMode(m)}
              className={cn(
                "min-h-[44px] rounded-lg px-4",
                mode === m ? "bg-forest text-white" : "text-muted-foreground",
              )}
            >
              {l}
            </button>
          ))}
        </div>
      ) : null}
      {mode === "mois" && parMois ? (
        <SaisieParMois anneeCourante={Number(data.aujourdhui.slice(0, 4))} />
      ) : (
        <>
          {data.sites.length === 0 ? (
            <p className="mt-4 rounded-2xl border border-border bg-card p-5">
              Aucun site ne vous est attribué pour la saisie.
            </p>
          ) : (
            <form
              onSubmit={envoyer}
              className="mt-4 max-w-xl space-y-4 rounded-2xl border border-border bg-card p-5"
            >
              <fieldset>
                <legend className="mb-2 text-sm font-bold">Produit</legend>
                <div className="flex flex-wrap gap-2">
                  {data.produits.map((x) => (
                    <button
                      key={x.id}
                      type="button"
                      onClick={() => setProduit(x.id)}
                      aria-pressed={x.id === produit}
                      className={cn(
                        "min-h-[52px] rounded-xl border px-5 text-base font-bold",
                        x.id === produit
                          ? "border-forest bg-forest text-white"
                          : "border-border bg-card",
                      )}
                    >
                      {x.nom}
                    </button>
                  ))}
                </div>
              </fieldset>
              {data.sites.length > 1 ? (
                <label className="block">
                  <span className="mb-1 block text-sm font-bold">Site</span>
                  <select value={site} onChange={(e) => setSite(e.target.value)} className={champ}>
                    {data.sites.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.nom}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <p className="text-sm">
                  Site : <b>{data.sites[0]!.nom}</b>
                </p>
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-sm font-bold">Date</span>
                  <input
                    type="date"
                    value={date}
                    max={data.aujourdhui}
                    onChange={(e) => setDate(e.target.value)}
                    className={champ}
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-sm font-bold">
                    Quantité{p ? ` (${p.unite})` : ""}
                  </span>
                  <input
                    inputMode="decimal"
                    value={quantite}
                    onChange={(e) => setQuantite(e.target.value)}
                    placeholder="0"
                    className={cn(champ, "text-right text-xl font-bold")}
                  />
                </label>
              </div>
              <label className="block">
                <span className="mb-1 block text-sm font-bold">Note (facultatif)</span>
                <input value={note} onChange={(e) => setNote(e.target.value)} className={champ} />
              </label>
              <button
                type="submit"
                disabled={envoi}
                className="min-h-[56px] w-full rounded-xl bg-forest px-4 text-lg font-bold text-white hover:bg-forest-dark disabled:opacity-60"
              >
                {envoi ? "Enregistrement…" : "Enregistrer"}
              </button>
            </form>
          )}

          <section className="mt-8">
            <h2 className="text-lg font-extrabold">Dernières saisies</h2>
            {data.saisies.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">Aucune saisie pour l'instant.</p>
            ) : (
              <ul className="mt-2 divide-y divide-border rounded-2xl border border-border bg-card">
                {data.saisies.map((s) => (
                  <li
                    key={s.id}
                    className={cn(
                      "flex flex-wrap items-center gap-3 px-4 py-3",
                      s.annulee && "opacity-50",
                    )}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-bold">
                        {fmtQte(Number(s.quantite), unite(s.produit_id))} ·{" "}
                        {nomProduit(s.produit_id)}
                        {s.annulee ? (
                          <span className="ml-2 text-xs font-semibold">annulée</span>
                        ) : null}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {fmtDay(s.date)} · {s.site} · {s.auteur ?? ""}
                        {s.note ? ` · ${s.note}` : ""}
                      </p>
                    </div>
                    {s.annulable ? (
                      <button
                        type="button"
                        onClick={async () => {
                          if (!window.confirm("Annuler cette saisie ?")) return;
                          try {
                            await suiviApi.annulerProduction(s.id);
                            toast.success("Saisie annulée");
                            await charger();
                          } catch (e) {
                            toast.error(message(e));
                          }
                        }}
                        className="min-h-[44px] rounded-xl border border-border px-3 text-sm font-semibold hover:bg-muted"
                      >
                        Annuler
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </SuiviShell>
  );
}
