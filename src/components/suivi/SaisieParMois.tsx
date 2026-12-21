// Saisie de la production réalisée par mois et par site, comme les objectifs
// par site : une case par mois, le chiffre saisi devient le total du mois
// (les saisies du jour de ce mois sont remplacées, gardées dans l'historique).
import { ChevronLeft, ChevronRight, Save } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { champ } from "@/components/suivi/ElevageUi";
import { suiviApi } from "@/lib/suivi/api";
import {
  fmtQte,
  MOIS_COURTS,
  MOIS_NOMS,
  partEcoulee,
  planSite,
  produitsDuSite,
  realiseSur,
  type Produit,
  type SiteProd,
  type VueProduction,
} from "@/lib/suivi/production";
import { cn } from "@/lib/utils";

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const texteDe = (q: number) => (q === 0 ? "" : String(Math.round(q * 100) / 100));
const nombre = (t: string): number | null | "invalide" => {
  const x = t.trim().replace(/\s/g, "").replace(",", ".");
  if (x === "") return null;
  const q = Number(x);
  return Number.isFinite(q) && q >= 0 ? q : "invalide";
};

export function SaisieParMois({ anneeCourante }: { anneeCourante: number }) {
  const [annee, setAnnee] = useState(anneeCourante);
  const [data, setData] = useState<VueProduction | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [siteId, setSiteId] = useState<string | null>(null);

  const recharger = useCallback(async () => {
    try {
      setData(await suiviApi.production(annee));
      setErr(null);
    } catch (e) {
      setErr(message(e));
    }
  }, [annee]);
  useEffect(() => {
    setData(null);
    void recharger();
  }, [recharger]);

  const sites = useMemo(
    () =>
      (data?.sites ?? []).filter(
        (s) =>
          produitsDuSite(data!, s).some((p) => p.source === "saisie") ||
          data!.realise.some((r) => r.site_id === s.id),
      ),
    [data],
  );
  const site = sites.find((s) => s.id === siteId) ?? sites[0];

  return (
    <section className="mt-4">
      <p className="text-sm text-muted-foreground">
        Une case par mois, comme pour les objectifs par site. Le chiffre saisi devient le total du
        mois pour ce site : les saisies au jour le jour de ce mois sont remplacées (elles restent
        dans l'historique, annulées). Laissez une case telle quelle pour ne rien changer.
      </p>
      <div className="mt-3 flex items-center gap-1">
        <button
          type="button"
          onClick={() => setAnnee(annee - 1)}
          aria-label="Année précédente"
          className="flex size-11 items-center justify-center rounded-full border border-border bg-card"
        >
          <ChevronLeft className="size-5" />
        </button>
        <span className="min-w-[64px] text-center text-lg font-extrabold">{annee}</span>
        <button
          type="button"
          disabled={annee >= anneeCourante}
          onClick={() => setAnnee(annee + 1)}
          aria-label="Année suivante"
          className="flex size-11 items-center justify-center rounded-full border border-border bg-card disabled:opacity-40"
        >
          <ChevronRight className="size-5" />
        </button>
      </div>

      {err ? (
        <p className="mt-4 rounded-2xl border border-border bg-card p-5">{err}</p>
      ) : !data ? (
        <p className="mt-4 text-muted-foreground">Chargement…</p>
      ) : !site ? (
        <p className="mt-4 rounded-2xl border border-border bg-card p-5">
          Aucun site n'a encore de culture ou d'objectif. Ajoutez-les dans « Objectifs par site ».
        </p>
      ) : (
        <>
          <nav className="mt-3 flex flex-wrap gap-2" aria-label="Site">
            {sites.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSiteId(s.id)}
                aria-pressed={s.id === site.id}
                className={cn(
                  "min-h-[44px] rounded-full border px-4 text-sm font-bold",
                  s.id === site.id ? "border-forest bg-forest text-white" : "border-border bg-card",
                )}
              >
                {s.nom}
              </button>
            ))}
          </nav>
          <ProduitsDuSite
            key={`${site.id}-${annee}`}
            data={data}
            site={site}
            recharger={recharger}
          />
        </>
      )}
    </section>
  );
}

function ProduitsDuSite({
  data,
  site,
  recharger,
}: {
  data: VueProduction;
  site: SiteProd;
  recharger: () => Promise<void>;
}) {
  const [ajoutes, setAjoutes] = useState<string[]>([]);
  const saisis = data.produits.filter((p) => p.source === "saisie");
  const produits = saisis.filter(
    (p) =>
      produitsDuSite(data, site).some((x) => x.id === p.id) ||
      data.realise.some((r) => r.produit_id === p.id && r.site_id === site.id) ||
      ajoutes.includes(p.id),
  );
  const autres = saisis.filter((p) => !produits.some((x) => x.id === p.id));
  return (
    <div className="mt-4 space-y-4">
      {produits.map((p) => (
        <LigneProduit key={p.id} data={data} site={site} produit={p} recharger={recharger} />
      ))}
      {autres.length ? (
        <label className="flex flex-wrap items-center gap-2 text-sm font-bold">
          Saisir un autre produit :
          <select
            value=""
            onChange={(e) => e.target.value && setAjoutes((a) => [...a, e.target.value])}
            className={cn(champ, "max-w-[240px]")}
          >
            <option value="">Choisir…</option>
            {autres.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nom}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <p className="text-xs text-muted-foreground">
        Les bœufs ne se saisissent pas ici : ils sont comptés depuis le registre élevage (vendus ou
        abattus).
      </p>
    </div>
  );
}

function LigneProduit({
  data,
  site,
  produit,
  recharger,
}: {
  data: VueProduction;
  site: SiteProd;
  produit: Produit;
  recharger: () => Promise<void>;
}) {
  const actuels = useMemo(
    () =>
      Array.from({ length: 12 }, (_, i) => realiseSur(data, produit.id, [i + 1], site.id).quantite),
    [data, produit.id, site.id],
  );
  const initial = useMemo(() => actuels.map(texteDe), [actuels]);
  const [mois, setMois] = useState(initial);
  const [envoi, setEnvoi] = useState(false);
  useEffect(() => setMois(initial), [initial]);
  const plan = planSite(data, produit.id, site.id);
  const ouverts = Array.from(
    { length: 12 },
    (_, i) => partEcoulee(data.annee, i + 1, data.aujourdhui) > 0,
  );
  const ms = mois.map(nombre);
  const modifies = mois.map((m, i) => m.trim() !== initial[i]);
  const total = ms.reduce<number>(
    (s, q, i) => s + (typeof q === "number" ? q : modifies[i] ? 0 : actuels[i]!),
    0,
  );

  const enregistrer = async () => {
    if (ms.some((q, i) => modifies[i] && q === "invalide")) {
      toast.error("Quantité invalide");
      return;
    }
    const valeurs = ms.map((q, i) => (modifies[i] ? ((q as number | null) ?? 0) : null));
    if (valeurs.every((x) => x === null)) return;
    const vides = valeurs.filter((x, i) => x === 0 && actuels[i]! > 0).length;
    if (
      vides &&
      !window.confirm(`Remettre à zéro ${vides} mois déjà saisi${vides > 1 ? "s" : ""} ?`)
    )
      return;
    setEnvoi(true);
    try {
      const r = await suiviApi.fixerProductionMois({
        produit: produit.id,
        annee: data.annee,
        site: site.id,
        mois: valeurs,
      });
      toast.success(
        `${produit.nom} · ${site.nom} : ${r.modifies} mois enregistré${r.modifies > 1 ? "s" : ""}`,
      );
      await recharger();
    } catch (e) {
      toast.error(message(e));
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <section className="rounded-2xl border border-border bg-card p-4 md:p-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h3 className="text-xl font-extrabold">{produit.nom}</h3>
        <p className="text-sm">
          Total {data.annee} : <b>{fmtQte(total, produit.unite)}</b>
          {plan ? (
            <span className="text-muted-foreground">
              {" "}
              · objectif {fmtQte(plan.annuel, produit.unite)}
            </span>
          ) : null}
        </p>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-12">
        {mois.map((m, i) => (
          <label
            key={i}
            className={cn(
              "block rounded-xl border p-1.5 text-center",
              modifies[i] ? "border-forest bg-forest-soft/40" : "border-border",
            )}
          >
            <span className="block text-xs font-bold text-muted-foreground uppercase">
              {MOIS_COURTS[i]}
            </span>
            <input
              inputMode="decimal"
              disabled={!ouverts[i]}
              value={m}
              onChange={(e) => setMois(mois.map((x, j) => (j === i ? e.target.value : x)))}
              placeholder={ouverts[i] ? "0" : "—"}
              aria-label={`${produit.nom} ${site.nom} ${MOIS_NOMS[i]} (${produit.unite})`}
              className="mt-0.5 h-10 w-full rounded-lg border bg-card px-1 text-center font-bold placeholder:font-normal placeholder:text-muted-foreground/70 focus:border-forest focus:outline-2 focus:outline-forest-soft disabled:bg-muted disabled:opacity-60"
            />
            <span className="block text-[11px] text-muted-foreground" title="Objectif du mois">
              {plan ? `obj. ${fmtQte(plan.mois[i]!.quantite, "")}` : produit.unite}
            </span>
          </label>
        ))}
      </div>
      <div className="mt-3 flex justify-end">
        <button
          type="button"
          disabled={envoi || !modifies.some(Boolean)}
          onClick={() => void enregistrer()}
          className="inline-flex min-h-[48px] items-center gap-1.5 rounded-xl bg-forest px-5 font-bold text-white hover:bg-forest-dark disabled:opacity-40"
        >
          <Save className="size-4" /> Enregistrer
        </button>
      </div>
    </section>
  );
}
