import { createFileRoute, Link } from "@tanstack/react-router";
import { Plus, SplitSquareHorizontal } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import { champ } from "@/components/suivi/ElevageUi";
import { ChoixPeriode } from "@/components/suivi/ProductionUi";
import { RequireSuivi, SuiviShell } from "@/components/suivi/SuiviShell";
import { suiviApi } from "@/lib/suivi/api";
import { isoDay } from "@/lib/suivi/dates";
import {
  fmtQte,
  libelleTrimestre,
  MOIS_NOMS,
  moisDuTrimestre,
  objectifAnnuel,
  objectifsMois,
  objectifsTrimestre,
  texteEcart,
  trimestreCourant,
  type Objectif,
  type Produit,
  type VueProduction,
} from "@/lib/suivi/production";
import { cn } from "@/lib/utils";

type Search = { annee?: number; produit?: string };

export const Route = createFileRoute("/suivi/production/objectifs")({
  head: () => ({
    meta: [
      { title: "Objectifs de production — MELIFERA Suivi Projets" },
      {
        name: "description",
        content: "Objectifs annuels, trimestriels (par site) et mensuels de production.",
      },
      { property: "og:title", content: "Objectifs de production — MELIFERA Suivi Projets" },
      { property: "og:description", content: "Annuel, trimestriel et mensuel." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  validateSearch: (s: Record<string, unknown>): Search => {
    const annee = Number(s["annee"]);
    return {
      ...(Number.isInteger(annee) && annee >= 2020 && annee <= 2100 ? { annee } : {}),
      ...(typeof s["produit"] === "string" ? { produit: s["produit"] } : {}),
    };
  },
  component: () => (
    <RequireSuivi role={["dg", "directeur", "president", "chef_site"]}>
      <Objectifs />
    </RequireSuivi>
  ),
});

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

function Objectifs() {
  const search = Route.useSearch();
  const courant = trimestreCourant(isoDay());
  const annee = search.annee ?? courant.annee;
  const [data, setData] = useState<VueProduction | null>(null);
  const [err, setErr] = useState<string | null>(null);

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

  const produit = data?.produits.find((p) => p.id === search.produit) ?? data?.produits[0];

  return (
    <SuiviShell back={{ to: "/suivi/production", label: "Production" }}>
      <h1 className="text-[28px] font-extrabold md:text-[32px]">Objectifs de production</h1>
      <p className="text-muted-foreground">
        Annuel pour toute l'entreprise, puis chaque trimestre (tous sites ou par site), puis chaque
        mois. Laissez une case vide pour retirer un objectif.
      </p>
      <ChoixPeriode to="/suivi/production/objectifs" annee={annee} courant={courant} />

      {err ? (
        <p className="mt-5 rounded-2xl border border-border bg-card p-6">
          Impossible de charger les objectifs : {err}
        </p>
      ) : !data || !produit ? (
        <p className="mt-5 text-muted-foreground">Chargement…</p>
      ) : (
        <>
          <nav className="mt-4 flex flex-wrap gap-2" aria-label="Produit">
            {data.produits.map((p) => (
              <Link
                key={p.id}
                to="/suivi/production/objectifs"
                search={{ annee, produit: p.id }}
                className={cn(
                  "flex min-h-[44px] items-center rounded-xl border px-4 font-bold",
                  p.id === produit.id
                    ? "border-forest bg-forest text-white"
                    : "border-border bg-card",
                )}
              >
                {p.nom}
              </Link>
            ))}
          </nav>
          {!data.droits.objectifs ? (
            <p className="mt-3 rounded-xl bg-muted px-4 py-3 text-sm">
              Lecture seule : les objectifs sont fixés par la Direction générale et le responsable
              embouche.
            </p>
          ) : null}
          <EditeurProduit
            key={`${annee}-${produit.id}`}
            data={data}
            produit={produit}
            recharger={recharger}
          />
          {data.droits.sites ? <AjoutSite recharger={recharger} /> : null}
        </>
      )}
    </SuiviShell>
  );
}

/** Case de saisie d'un objectif : enregistre en quittant la case ou avec Entrée. */
function CaseObjectif({
  valeur,
  unite,
  label,
  peut,
  enregistrer,
  grand,
}: {
  valeur: number | null;
  unite: string;
  label: string;
  peut: boolean;
  enregistrer: (q: number | null) => Promise<void>;
  grand?: boolean;
}) {
  const [texte, setTexte] = useState(valeur === null ? "" : String(Number(valeur)));
  const [envoi, setEnvoi] = useState(false);
  useEffect(() => setTexte(valeur === null ? "" : String(Number(valeur))), [valeur]);

  if (!peut)
    return (
      <span className={cn("font-extrabold", grand ? "text-2xl" : "text-base")}>
        {fmtQte(valeur, unite)}
      </span>
    );

  const valider = async () => {
    const t = texte.trim().replace(/\s/g, "").replace(",", ".");
    const q = t === "" ? null : Number(t);
    if (q !== null && (!Number.isFinite(q) || q < 0)) {
      toast.error("Quantité invalide");
      return;
    }
    if (q === (valeur === null ? null : Number(valeur))) return;
    if (
      q === null &&
      !window.confirm(`Retirer l'objectif « ${label} » et ceux qui en dépendent ?`)
    ) {
      setTexte(valeur === null ? "" : String(Number(valeur)));
      return;
    }
    setEnvoi(true);
    try {
      await enregistrer(q);
    } catch (e) {
      toast.error(message(e));
      setTexte(valeur === null ? "" : String(Number(valeur)));
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <label className="flex items-center gap-2">
      <span className="sr-only">{label}</span>
      <input
        inputMode="decimal"
        value={texte}
        disabled={envoi}
        onChange={(e) => setTexte(e.target.value)}
        onBlur={() => void valider()}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        }}
        placeholder="—"
        aria-label={label}
        className={cn(
          champ,
          "text-right font-bold",
          grand ? "max-w-[200px] text-xl" : "max-w-[150px]",
        )}
      />
      <span className="text-sm font-semibold text-muted-foreground">{unite}</span>
    </label>
  );
}

function Ecart({ reste, unite }: { reste: number | null; unite: string }) {
  const e = texteEcart(reste, unite);
  if (!e) return null;
  return (
    <p className={cn("text-xs font-bold", e.ok ? "text-forest" : "text-wx-warn")}>{e.texte}</p>
  );
}

function EditeurProduit({
  data,
  produit,
  recharger,
}: {
  data: VueProduction;
  produit: Produit;
  recharger: () => Promise<void>;
}) {
  const annuel = objectifAnnuel(data, produit.id);
  const peutAnnuel = data.droits.objectifs_annuels;
  const peut = data.droits.objectifs;
  const sommeTrimestres = [1, 2, 3, 4].reduce(
    (s, t) => s + (objectifsTrimestre(data, produit.id, t).total ?? 0),
    0,
  );
  const aDesTrimestres = [1, 2, 3, 4].some(
    (t) => objectifsTrimestre(data, produit.id, t).mode !== "aucun",
  );

  const fixer = async (
    trimestre: number | null,
    mois: number | null,
    site: string | null,
    q: number | null,
  ) => {
    await suiviApi.fixerObjectif({
      produit: produit.id,
      annee: data.annee,
      trimestre,
      mois,
      site,
      quantite: q,
    });
    await recharger();
  };
  const repartir = async (trimestre: number | null, site: string | null) => {
    try {
      await suiviApi.repartirObjectif(produit.id, data.annee, trimestre, site);
      await recharger();
      toast.success("Objectif réparti à parts égales");
    } catch (e) {
      toast.error(message(e));
    }
  };

  return (
    <div className="mt-5 space-y-4">
      <section className="rounded-2xl border-2 border-forest/30 bg-card p-5">
        <p className="text-xs font-bold tracking-wider text-muted-foreground uppercase">
          Objectif annuel {data.annee} · toute l'entreprise
        </p>
        <h2 className="text-xl font-extrabold">{produit.nom}</h2>
        <div className="mt-2 flex flex-wrap items-center gap-4">
          <CaseObjectif
            valeur={annuel ? Number(annuel.quantite) : null}
            unite={produit.unite}
            label={`${produit.nom} ${data.annee}`}
            peut={peutAnnuel}
            grand
            enregistrer={(q) => fixer(null, null, null, q)}
          />
          {annuel && peut && !aDesTrimestres ? (
            <button
              type="button"
              onClick={() => void repartir(null, null)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-forest px-3 text-sm font-bold text-forest hover:bg-forest-soft"
            >
              <SplitSquareHorizontal className="size-4" /> Répartir en 4 trimestres égaux
            </button>
          ) : null}
        </div>
        {annuel ? (
          <div className="mt-2">
            <Ecart reste={Number(annuel.quantite) - sommeTrimestres} unite={produit.unite} />
          </div>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">
            {peutAnnuel
              ? "Commencez par l'objectif annuel : les trimestres s'ouvrent ensuite."
              : "La Direction générale n'a pas encore fixé l'objectif annuel."}
          </p>
        )}
        {produit.source === "registre" ? (
          <p className="mt-2 text-xs text-muted-foreground">
            Réalisé compté depuis le registre élevage : bœufs vendus ou abattus.
          </p>
        ) : null}
      </section>

      {annuel ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {[1, 2, 3, 4].map((t) => (
            <Trimestre
              key={t}
              data={data}
              produit={produit}
              t={t}
              peut={peut}
              fixer={fixer}
              repartir={repartir}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

function Trimestre({
  data,
  produit,
  t,
  peut,
  fixer,
  repartir,
}: {
  data: VueProduction;
  produit: Produit;
  t: number;
  peut: boolean;
  fixer: (
    trimestre: number | null,
    mois: number | null,
    site: string | null,
    q: number | null,
  ) => Promise<void>;
  repartir: (trimestre: number | null, site: string | null) => Promise<void>;
}) {
  const ot = objectifsTrimestre(data, produit.id, t);
  const [choix, setChoix] = useState<"global" | "sites">(ot.mode === "sites" ? "sites" : "global");
  const mode = ot.mode === "aucun" ? choix : ot.mode;
  const [nouveauSite, setNouveauSite] = useState("");

  const changerMode = async (m: "global" | "sites") => {
    if (m === mode) return;
    if (ot.lignes.length > 0) {
      const quoi = mode === "global" ? "l'objectif tous sites" : "les objectifs par site";
      if (
        !window.confirm(
          `Passer ${m === "sites" ? "par site" : "à tous sites"} retire ${quoi} de T${t} et leurs mois. Continuer ?`,
        )
      )
        return;
      try {
        for (const o of ot.lignes) await fixer(t, null, o.site_id, null);
      } catch (e) {
        toast.error(message(e));
        return;
      }
    }
    setChoix(m);
  };

  const sitesLibres = data.sites.filter((s) => !ot.lignes.some((o) => o.site_id === s.id));
  const nom = (id: string | null) => data.sites.find((s) => s.id === id)?.nom ?? "Tous sites";

  return (
    <section className="rounded-2xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-extrabold">{libelleTrimestre(t)}</h3>
        {peut ? (
          <div
            className="flex rounded-xl border border-border p-0.5 text-sm font-bold"
            role="group"
            aria-label={`Répartition T${t}`}
          >
            {(["global", "sites"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => void changerMode(m)}
                aria-pressed={mode === m}
                className={cn(
                  "min-h-[40px] rounded-lg px-3",
                  mode === m ? "bg-forest text-white" : "text-muted-foreground hover:text-ink",
                )}
              >
                {m === "global" ? "Tous sites" : "Par site"}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      {ot.total !== null ? (
        <p className="mt-1 text-sm text-muted-foreground">
          Total du trimestre : <b className="text-ink">{fmtQte(ot.total, produit.unite)}</b>
        </p>
      ) : null}

      <div className="mt-3 space-y-3">
        {mode === "global" ? (
          <LigneTrimestre
            data={data}
            produit={produit}
            t={t}
            site={null}
            objectif={ot.lignes[0] ?? null}
            titre="Tous sites"
            peut={peut}
            fixer={fixer}
            repartir={repartir}
          />
        ) : (
          <>
            {ot.lignes
              .slice()
              .sort((a, b) => nom(a.site_id).localeCompare(nom(b.site_id)))
              .map((o) => (
                <LigneTrimestre
                  key={o.id}
                  data={data}
                  produit={produit}
                  t={t}
                  site={o.site_id}
                  objectif={o}
                  titre={nom(o.site_id)}
                  peut={peut}
                  fixer={fixer}
                  repartir={repartir}
                />
              ))}
            {peut && sitesLibres.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={nouveauSite}
                  onChange={(e) => setNouveauSite(e.target.value)}
                  className={cn(champ, "max-w-[240px]")}
                  aria-label={`Site à ajouter à T${t}`}
                >
                  <option value="">Ajouter un site…</option>
                  {sitesLibres.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nom}
                    </option>
                  ))}
                </select>
                {nouveauSite ? (
                  <CaseObjectif
                    valeur={null}
                    unite={produit.unite}
                    label={`T${t} ${nom(nouveauSite)}`}
                    peut
                    enregistrer={async (q) => {
                      if (q === null) return;
                      await fixer(t, null, nouveauSite, q);
                      setNouveauSite("");
                    }}
                  />
                ) : null}
              </div>
            ) : null}
            {ot.lignes.length === 0 && !peut ? (
              <p className="text-sm text-muted-foreground">Aucun objectif.</p>
            ) : null}
          </>
        )}
      </div>
    </section>
  );
}

function LigneTrimestre({
  data,
  produit,
  t,
  site,
  objectif,
  titre,
  peut,
  fixer,
  repartir,
}: {
  data: VueProduction;
  produit: Produit;
  t: number;
  site: string | null;
  objectif: Objectif | null;
  titre: string;
  peut: boolean;
  fixer: (
    trimestre: number | null,
    mois: number | null,
    site: string | null,
    q: number | null,
  ) => Promise<void>;
  repartir: (trimestre: number | null, site: string | null) => Promise<void>;
}) {
  const mois = objectifsMois(data, produit.id, t, site);
  const somme = mois.reduce((s, o) => s + Number(o.quantite), 0);
  return (
    <div className="rounded-xl bg-muted/50 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-bold">{titre}</span>
        <CaseObjectif
          valeur={objectif ? Number(objectif.quantite) : null}
          unite={produit.unite}
          label={`T${t} ${titre}`}
          peut={peut}
          enregistrer={(q) => fixer(t, null, site, q)}
        />
      </div>
      {objectif ? (
        <>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            {moisDuTrimestre(t).map((m) => {
              const o = mois.find((x) => x.mois === m) ?? null;
              return (
                <div key={m}>
                  <p className="text-xs font-semibold text-muted-foreground capitalize">
                    {MOIS_NOMS[m - 1]}
                  </p>
                  <CaseObjectif
                    valeur={o ? Number(o.quantite) : null}
                    unite={produit.unite}
                    label={`${MOIS_NOMS[m - 1]} ${titre}`}
                    peut={peut}
                    enregistrer={(q) => fixer(t, m, site, q)}
                  />
                </div>
              );
            })}
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            {mois.length > 0 ? (
              <Ecart reste={Number(objectif.quantite) - somme} unite={produit.unite} />
            ) : (
              <p className="text-xs text-muted-foreground">
                Sans objectifs mensuels, le trimestre est compté à parts égales sur ses 3 mois.
              </p>
            )}
            {peut && mois.length === 0 ? (
              <button
                type="button"
                onClick={() => void repartir(t, site)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-forest px-3 text-xs font-bold text-forest hover:bg-forest-soft"
              >
                <SplitSquareHorizontal className="size-4" /> Répartir en 3 mois
              </button>
            ) : null}
          </div>
        </>
      ) : null}
    </div>
  );
}

function AjoutSite({ recharger }: { recharger: () => Promise<void> }) {
  const [nom, setNom] = useState("");
  const [activite, setActivite] = useState("agriculture");
  const [envoi, setEnvoi] = useState(false);
  return (
    <section className="mt-8 rounded-2xl border border-border bg-card p-4">
      <h2 className="text-lg font-extrabold">Ajouter un site de production</h2>
      <p className="text-sm text-muted-foreground">
        Champ de maïs, parcelle d'ensilage, étable laitière… Le site apparaît ensuite dans la
        répartition par site.
      </p>
      <form
        className="mt-3 flex flex-wrap items-center gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!nom.trim()) return;
          setEnvoi(true);
          try {
            await suiviApi.ajouterSite(nom.trim(), activite);
            toast.success(`Site « ${nom.trim()} » ajouté`);
            setNom("");
            await recharger();
          } catch (err) {
            toast.error(message(err));
          } finally {
            setEnvoi(false);
          }
        }}
      >
        <input
          value={nom}
          onChange={(e) => setNom(e.target.value)}
          placeholder="Nom du site"
          aria-label="Nom du site"
          className={cn(champ, "max-w-[260px]")}
        />
        <select
          value={activite}
          onChange={(e) => setActivite(e.target.value)}
          aria-label="Activité du site"
          className={cn(champ, "max-w-[200px]")}
        >
          <option value="agriculture">Agriculture</option>
          <option value="embouche">Embouche</option>
          <option value="lait">Lait</option>
        </select>
        <button
          type="submit"
          disabled={envoi || !nom.trim()}
          className="inline-flex min-h-[52px] items-center gap-1.5 rounded-xl bg-forest px-4 font-bold text-white hover:bg-forest-dark disabled:opacity-50"
        >
          <Plus className="size-4" /> Ajouter
        </button>
      </form>
    </section>
  );
}
