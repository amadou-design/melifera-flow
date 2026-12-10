import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Eraser,
  MapPin,
  PencilLine,
  Plus,
  Save,
  SplitSquareHorizontal,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { champ } from "@/components/suivi/ElevageUi";
import { ChoixPeriode } from "@/components/suivi/ProductionUi";
import { RequireSuivi, SuiviShell } from "@/components/suivi/SuiviShell";
import { suiviApi } from "@/lib/suivi/api";
import { isoDay } from "@/lib/suivi/dates";
import {
  cibleEntreprise,
  fmtHa,
  fmtQte,
  MOIS_COURTS,
  MOIS_NOMS,
  planSite,
  plansProduit,
  produitsDuSite,
  realiseSur,
  surfaceProduit,
  texteEcart,
  trimestreCourant,
  type Culture,
  type Produit,
  type SiteProd,
  type VueProduction,
} from "@/lib/suivi/production";
import { cn } from "@/lib/utils";

type Search = { annee?: number; site?: string };

export const Route = createFileRoute("/suivi/production/objectifs")({
  head: () => ({
    meta: [
      { title: "Objectifs par site — MELIFERA Suivi Projets" },
      {
        name: "description",
        content: "Objectifs de production par site et par mois, superficies et cultures.",
      },
      { property: "og:title", content: "Objectifs par site — MELIFERA Suivi Projets" },
      { property: "og:description", content: "Quantité à produire par site, mois par mois." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  validateSearch: (s: Record<string, unknown>): Search => {
    const annee = Number(s["annee"]);
    return {
      ...(Number.isInteger(annee) && annee >= 2020 && annee <= 2100 ? { annee } : {}),
      ...(typeof s["site"] === "string" ? { site: s["site"] } : {}),
    };
  },
  component: () => (
    <RequireSuivi role={["dg", "directeur", "president", "chef_site"]}>
      <Objectifs />
    </RequireSuivi>
  ),
});

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const nombre = (t: string): number | null | "invalide" => {
  const x = t.trim().replace(/\s/g, "").replace(",", ".");
  if (x === "") return null;
  const q = Number(x);
  return Number.isFinite(q) && q >= 0 ? q : "invalide";
};
const texteDe = (q: number | null | undefined) =>
  q === null || q === undefined ? "" : String(Math.round(Number(q) * 100) / 100);
const FONCIER: Record<string, string> = { propriete: "Propriété", location: "Location", "": "—" };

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

  const site = data?.sites.find((s) => s.id === search.site) ?? data?.sites[0];

  return (
    <SuiviShell>
      <Link to="/suivi/production" search={{ annee }} className="text-sm font-bold text-forest">
        ← Production
      </Link>
      <h1 className="mt-1 text-[28px] font-extrabold md:text-[32px]">Objectifs par site</h1>
      <p className="text-sm text-muted-foreground">
        Pour chaque site : la quantité à produire sur l'année, puis mois par mois. Un mois laissé
        vide reçoit sa part du reste. Les mois servent à comparer le réalisé à date.
      </p>
      <ChoixPeriode to="/suivi/production/objectifs" annee={annee} courant={courant} />

      {err ? (
        <p className="mt-5 rounded-2xl border border-border bg-card p-6">
          Impossible de charger les objectifs : {err}
        </p>
      ) : !data || !site ? (
        <p className="mt-5 text-muted-foreground">Chargement…</p>
      ) : (
        <>
          <nav className="mt-4 flex flex-wrap gap-2" aria-label="Site">
            {data.sites.map((s) => {
              const nb = data.objectifs.filter((o) => o.site_id === s.id && o.mois === null).length;
              return (
                <Link
                  key={s.id}
                  to="/suivi/production/objectifs"
                  search={{ annee, site: s.id }}
                  className={cn(
                    "flex min-h-[44px] items-center gap-1.5 rounded-full border px-4 text-sm font-bold",
                    s.id === site.id
                      ? "border-forest bg-forest text-white"
                      : "border-border bg-card",
                  )}
                >
                  {s.nom}
                  {nb > 0 ? (
                    <span
                      className={cn(
                        "rounded-full px-1.5 text-[11px]",
                        s.id === site.id ? "bg-white/20" : "bg-forest-soft text-forest",
                      )}
                    >
                      {nb}
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </nav>

          <FicheSite key={`fiche-${site.id}`} data={data} site={site} recharger={recharger} />

          <div className="mt-4 space-y-4">
            <PlansDuSite
              key={`plans-${site.id}-${annee}`}
              data={data}
              site={site}
              recharger={recharger}
            />
          </div>

          {data.droits.objectifs_annuels ? <Cibles data={data} recharger={recharger} /> : null}
          {data.droits.sites ? <AjoutSite recharger={recharger} /> : null}
        </>
      )}
    </SuiviShell>
  );
}

/** En-tête du site : foncier, superficies, cultures (modifiables). */
function FicheSite({
  data,
  site,
  recharger,
}: {
  data: VueProduction;
  site: SiteProd;
  recharger: () => Promise<void>;
}) {
  const [edition, setEdition] = useState(false);
  const cultures = site.cultures ?? [];
  return (
    <section className="mt-4 rounded-2xl border-2 border-forest/30 bg-card p-4 md:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-1 text-xs font-bold tracking-wider text-muted-foreground uppercase">
            <MapPin className="size-3.5" /> Site · {FONCIER[site.foncier ?? ""]}
          </p>
          <h2 className="text-2xl font-extrabold">{site.nom}</h2>
        </div>
        {data.droits.sites ? (
          <button
            type="button"
            onClick={() => setEdition((x) => !x)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-forest px-3 text-sm font-bold text-forest hover:bg-forest-soft"
          >
            <PencilLine className="size-4" />
            {edition ? "Fermer" : "Superficies et cultures"}
          </button>
        ) : null}
      </div>
      <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-xl bg-muted/60 p-2">
          <dt className="text-xs text-muted-foreground">Exploités</dt>
          <dd className="text-lg font-extrabold">{fmtHa(site.superficie_exploitee_ha)}</dd>
        </div>
        <div className="rounded-xl bg-muted/60 p-2">
          <dt className="text-xs text-muted-foreground">Superficie</dt>
          <dd className="text-lg font-extrabold">{fmtHa(site.superficie_ha)}</dd>
        </div>
        <div className="rounded-xl bg-muted/60 p-2">
          <dt className="text-xs text-muted-foreground">Disponibles</dt>
          <dd className="text-lg font-extrabold">{fmtHa(site.superficie_disponible_ha)}</dd>
        </div>
      </dl>
      {site.a_confirmer || site.note ? (
        <p className="mt-2 text-sm text-muted-foreground">
          {site.a_confirmer ? (
            <span className="mr-1 rounded-full bg-honey-soft px-2 py-0.5 text-xs font-bold text-ink">
              À confirmer
            </span>
          ) : null}
          {site.note}
        </p>
      ) : null}
      {cultures.length ? (
        <ul className="mt-3 flex flex-wrap gap-2 text-sm">
          {cultures.map((c) => (
            <li key={c.id} className="rounded-full border border-border px-3 py-1">
              <span className="font-bold">{c.libelle}</span>{" "}
              <span className="text-muted-foreground">
                {c.superficie_ha !== null ? fmtHa(c.superficie_ha) : "surface à préciser"}
                {c.a_confirmer ? " (à confirmer)" : ""}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-muted-foreground">Aucune culture enregistrée.</p>
      )}
      {edition ? <EditionSite data={data} site={site} recharger={recharger} /> : null}
    </section>
  );
}

function EditionSite({
  data,
  site,
  recharger,
}: {
  data: VueProduction;
  site: SiteProd;
  recharger: () => Promise<void>;
}) {
  const [f, setF] = useState({
    superficie: texteDe(site.superficie_ha),
    exploitee: texteDe(site.superficie_exploitee_ha),
    disponible: texteDe(site.superficie_disponible_ha),
    foncier: site.foncier ?? "",
    aConfirmer: site.a_confirmer ?? false,
    note: site.note ?? "",
  });
  const [envoi, setEnvoi] = useState(false);
  const enregistrer = async () => {
    const vals = [nombre(f.superficie), nombre(f.exploitee), nombre(f.disponible)];
    if (vals.includes("invalide")) {
      toast.error("Superficie invalide");
      return;
    }
    setEnvoi(true);
    try {
      await suiviApi.modifierSite({
        site: site.id,
        superficie: vals[0] as number | null,
        exploitee: vals[1] as number | null,
        disponible: vals[2] as number | null,
        foncier: f.foncier as "" | "propriete" | "location",
        aConfirmer: f.aConfirmer,
        note: f.note,
      });
      toast.success("Site enregistré");
      await recharger();
    } catch (e) {
      toast.error(message(e));
    } finally {
      setEnvoi(false);
    }
  };
  const ha = (k: "superficie" | "exploitee" | "disponible", label: string) => (
    <label className="block text-sm font-bold">
      {label} (ha)
      <input
        inputMode="decimal"
        value={f[k]}
        onChange={(e) => setF({ ...f, [k]: e.target.value })}
        className={cn(champ, "mt-1 text-right")}
      />
    </label>
  );
  return (
    <div className="mt-4 border-t border-border pt-4">
      <div className="grid gap-3 sm:grid-cols-3">
        {ha("exploitee", "Exploités")}
        {ha("superficie", "Superficie totale")}
        {ha("disponible", "Disponibles")}
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-[200px_1fr]">
        <label className="block text-sm font-bold">
          Foncier
          <select
            value={f.foncier}
            onChange={(e) => setF({ ...f, foncier: e.target.value as typeof f.foncier })}
            className={cn(champ, "mt-1")}
          >
            <option value="">Non précisé</option>
            <option value="propriete">Propriété</option>
            <option value="location">Location</option>
          </select>
        </label>
        <label className="block text-sm font-bold">
          Note
          <input
            value={f.note}
            onChange={(e) => setF({ ...f, note: e.target.value })}
            className={cn(champ, "mt-1")}
          />
        </label>
      </div>
      <label className="mt-3 flex min-h-[44px] items-center gap-2 text-sm font-bold">
        <input
          type="checkbox"
          checked={f.aConfirmer}
          onChange={(e) => setF({ ...f, aConfirmer: e.target.checked })}
          className="size-5"
        />
        Superficie à confirmer (finance)
      </label>
      <button
        type="button"
        disabled={envoi}
        onClick={() => void enregistrer()}
        className="mt-2 inline-flex min-h-[48px] items-center gap-1.5 rounded-xl bg-forest px-4 font-bold text-white hover:bg-forest-dark disabled:opacity-50"
      >
        <Save className="size-4" /> Enregistrer le site
      </button>

      <h3 className="mt-6 text-base font-extrabold">Cultures du site</h3>
      <div className="mt-2 space-y-2">
        {(site.cultures ?? []).map((c) => (
          <LigneCulture key={c.id} data={data} site={site} culture={c} recharger={recharger} />
        ))}
        <LigneCulture
          key={`nouvelle-${(site.cultures ?? []).length}`}
          data={data}
          site={site}
          culture={null}
          recharger={recharger}
        />
      </div>
    </div>
  );
}

function LigneCulture({
  data,
  site,
  culture,
  recharger,
}: {
  data: VueProduction;
  site: SiteProd;
  culture: Culture | null;
  recharger: () => Promise<void>;
}) {
  const [libelle, setLibelle] = useState(culture?.libelle ?? "");
  const [produit, setProduit] = useState(culture?.produit_id ?? "");
  const [surface, setSurface] = useState(texteDe(culture?.superficie_ha));
  const [aConfirmer, setAConfirmer] = useState(culture?.a_confirmer ?? false);
  const [envoi, setEnvoi] = useState(false);
  const enregistrer = async () => {
    const s = nombre(surface);
    if (s === "invalide") {
      toast.error("Superficie invalide");
      return;
    }
    const nom = libelle.trim() || data.produits.find((p) => p.id === produit)?.nom || "";
    if (!nom) {
      toast.error("Nom de la culture obligatoire");
      return;
    }
    setEnvoi(true);
    try {
      await suiviApi.enregistrerCulture({
        id: culture?.id ?? null,
        site: site.id,
        libelle: nom,
        produit: produit || null,
        superficie: s,
        aConfirmer,
        note: culture?.note ?? "",
      });
      toast.success(culture ? "Culture modifiée" : "Culture ajoutée");
      await recharger();
    } catch (e) {
      toast.error(message(e));
    } finally {
      setEnvoi(false);
    }
  };
  const retirer = async () => {
    if (!culture || !window.confirm(`Retirer la culture « ${culture.libelle} » de ${site.nom} ?`))
      return;
    try {
      await suiviApi.retirerCulture(culture.id);
      await recharger();
    } catch (e) {
      toast.error(message(e));
    }
  };
  return (
    <div className="grid items-end gap-2 rounded-xl border border-border p-2 sm:grid-cols-[1fr_170px_110px_auto_auto]">
      <input
        value={libelle}
        onChange={(e) => setLibelle(e.target.value)}
        placeholder={culture ? "Culture" : "Nouvelle culture (ex. Sorgho)"}
        aria-label="Culture"
        className={champ}
      />
      <select
        value={produit}
        onChange={(e) => setProduit(e.target.value)}
        aria-label="Produit suivi"
        className={champ}
      >
        <option value="">Sans produit suivi</option>
        {data.produits.map((p) => (
          <option key={p.id} value={p.id}>
            {p.nom}
          </option>
        ))}
      </select>
      <input
        inputMode="decimal"
        value={surface}
        onChange={(e) => setSurface(e.target.value)}
        placeholder="ha"
        aria-label="Superficie (ha)"
        className={cn(champ, "text-right")}
      />
      <label className="flex min-h-[44px] items-center gap-1.5 text-xs font-bold">
        <input
          type="checkbox"
          checked={aConfirmer}
          onChange={(e) => setAConfirmer(e.target.checked)}
          className="size-5"
        />
        À confirmer
      </label>
      <div className="flex gap-1">
        <button
          type="button"
          disabled={envoi}
          onClick={() => void enregistrer()}
          className="inline-flex min-h-[48px] items-center gap-1 rounded-xl bg-forest px-3 text-sm font-bold text-white disabled:opacity-50"
        >
          {culture ? <Save className="size-4" /> : <Plus className="size-4" />}
          {culture ? "OK" : "Ajouter"}
        </button>
        {culture ? (
          <button
            type="button"
            onClick={() => void retirer()}
            aria-label={`Retirer ${culture.libelle}`}
            className="inline-flex min-h-[48px] items-center rounded-xl border border-border px-3 text-wx-bad"
          >
            <Trash2 className="size-4" />
          </button>
        ) : null}
      </div>
    </div>
  );
}

/** Une carte par produit du site : année + 12 mois, comme le fichier Excel. */
function PlansDuSite({
  data,
  site,
  recharger,
}: {
  data: VueProduction;
  site: SiteProd;
  recharger: () => Promise<void>;
}) {
  const [ajoutes, setAjoutes] = useState<string[]>([]);
  const produits = useMemo(() => {
    const base = produitsDuSite(data, site);
    const ids = new Set(base.map((p) => p.id));
    return [...base, ...data.produits.filter((p) => ajoutes.includes(p.id) && !ids.has(p.id))];
  }, [data, site, ajoutes]);
  const autres = data.produits.filter((p) => !produits.some((x) => x.id === p.id));
  return (
    <>
      {produits.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border bg-card p-5 text-center text-sm text-muted-foreground">
          Aucun produit suivi sur ce site pour l'instant.
        </p>
      ) : (
        produits.map((p) => (
          <PlanProduit key={p.id} data={data} site={site} produit={p} recharger={recharger} />
        ))
      )}
      {data.droits.objectifs && autres.length ? (
        <label className="flex flex-wrap items-center gap-2 text-sm font-bold">
          Fixer un objectif pour un autre produit :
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
    </>
  );
}

function PlanProduit({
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
  const plan = planSite(data, produit.id, site.id);
  const peut = data.droits.objectifs;
  const initial = useMemo(
    () => ({
      annuel: plan ? texteDe(plan.annuel) : "",
      mois: Array.from({ length: 12 }, (_, i) =>
        plan && plan.mois[i]!.fixe ? texteDe(plan.mois[i]!.quantite) : "",
      ),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [JSON.stringify(plan)],
  );
  const [annuel, setAnnuel] = useState(initial.annuel);
  const [mois, setMois] = useState(initial.mois);
  const [envoi, setEnvoi] = useState(false);
  useEffect(() => {
    setAnnuel(initial.annuel);
    setMois(initial.mois);
  }, [initial]);

  const surface = surfaceProduit(site, produit.id);
  const dec = produit.unite === "têtes" || produit.unite === "noix" ? 0 : 1;
  const a = nombre(annuel);
  const ms = mois.map(nombre);
  const fixes = ms.filter((m): m is number => typeof m === "number");
  const somme = fixes.reduce((s, q) => s + q, 0);
  const annee = typeof a === "number" ? a : fixes.length ? somme : null;
  const libres = 12 - fixes.length;
  const part = annee !== null && libres > 0 ? Math.max(0, annee - somme) / libres : 0;
  const modifie = annuel !== initial.annuel || mois.some((m, i) => m !== initial.mois[i]);
  const realises = Array.from(
    { length: 12 },
    (_, i) => realiseSur(data, produit.id, [i + 1], site.id).quantite,
  );
  const totalRealise = realises.reduce((s, q) => s + q, 0);

  const repartir = () => {
    if (typeof a !== "number") {
      toast.error("Saisissez d'abord la quantité à produire sur l'année");
      return;
    }
    const f = 10 ** dec;
    const base = Math.floor((a / 12) * f) / f;
    const dernier = Math.round((a - base * 11) * f) / f;
    setMois(Array.from({ length: 12 }, (_, i) => String(i === 11 ? dernier : base)));
  };
  const enregistrer = async () => {
    if (a === "invalide" || ms.includes("invalide")) {
      toast.error("Quantité invalide");
      return;
    }
    if (
      a === null &&
      fixes.length === 0 &&
      plan &&
      !window.confirm(`Retirer l'objectif ${produit.nom} de ${site.nom} pour ${data.annee} ?`)
    )
      return;
    setEnvoi(true);
    try {
      await suiviApi.fixerPlanSite({
        produit: produit.id,
        annee: data.annee,
        site: site.id,
        annuel: a as number | null,
        mois: ms as (number | null)[],
      });
      toast.success(`Objectifs ${produit.nom} · ${site.nom} enregistrés`);
      await recharger();
    } catch (e) {
      toast.error(message(e));
    } finally {
      setEnvoi(false);
    }
  };

  const ecart =
    typeof a === "number" && fixes.length > 0 ? texteEcart(a - somme, produit.unite) : null;

  return (
    <section className="rounded-2xl border border-border bg-card p-4 md:p-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="text-xl font-extrabold">{produit.nom}</h3>
          <p className="text-sm text-muted-foreground">
            {surface !== null ? `${fmtHa(surface)} · ` : ""}
            Réalisé {data.annee} : <b className="text-ink">{fmtQte(totalRealise, produit.unite)}</b>
            {surface && annee ? ` · objectif ${fmtQte(annee / surface, produit.unite)}/ha` : ""}
            {produit.source === "registre" ? " · compté depuis le registre élevage" : ""}
          </p>
        </div>
        <label className="text-sm font-bold">
          Quantité à produire {data.annee}
          <div className="mt-1 flex items-center gap-2">
            {peut ? (
              <input
                inputMode="decimal"
                value={annuel}
                onChange={(e) => setAnnuel(e.target.value)}
                placeholder={fixes.length ? texteDe(somme) : "—"}
                aria-label={`Quantité à produire ${produit.nom} ${site.nom}`}
                className={cn(champ, "max-w-[180px] text-right text-xl font-extrabold")}
              />
            ) : (
              <span className="text-2xl font-extrabold">{fmtQte(plan?.annuel, "")}</span>
            )}
            <span className="font-semibold text-muted-foreground">{produit.unite}</span>
          </div>
        </label>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-12">
        {mois.map((m, i) => {
          const fixe = typeof ms[i] === "number";
          return (
            <label key={i} className="block rounded-xl border border-border p-1.5 text-center">
              <span className="block text-xs font-bold text-muted-foreground uppercase">
                {MOIS_COURTS[i]}
              </span>
              {peut ? (
                <input
                  inputMode="decimal"
                  value={m}
                  onChange={(e) => setMois(mois.map((x, j) => (j === i ? e.target.value : x)))}
                  placeholder={annee !== null ? texteDe(Math.round(part * 10) / 10) : "—"}
                  aria-label={`${produit.nom} ${MOIS_NOMS[i]}`}
                  className="mt-0.5 h-10 w-full rounded-lg border bg-card px-1 text-center font-bold placeholder:font-normal placeholder:text-muted-foreground/70 focus:border-forest focus:outline-2 focus:outline-forest-soft"
                />
              ) : (
                <span className={cn("block py-1.5 font-bold", !fixe && "text-muted-foreground")}>
                  {annee !== null ? fmtQte(fixe ? (ms[i] as number) : part, "") : "—"}
                </span>
              )}
              <span
                className={cn(
                  "block text-[11px]",
                  realises[i]! > 0 ? "font-bold text-forest" : "text-muted-foreground",
                )}
                title="Réalisé"
              >
                {realises[i]! > 0 ? `fait ${fmtQte(realises[i], "")}` : " "}
              </span>
            </label>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs text-muted-foreground">
          {ecart ? (
            <p className={cn("font-bold", ecart.ok ? "text-forest" : "text-wx-warn")}>
              {ecart.ok ? ecart.texte : `${ecart.texte} (réparti sur les ${libres} mois vides)`}
            </p>
          ) : annee !== null ? (
            <p>Mois vides : {fmtQte(part, produit.unite)} chacun (part égale de l'année).</p>
          ) : (
            <p>Pas encore d'objectif pour ce produit sur ce site.</p>
          )}
          {plan?.maj_par ? <p>Mis à jour par {plan.maj_par}</p> : null}
        </div>
        {peut ? (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={repartir}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-forest px-3 text-sm font-bold text-forest hover:bg-forest-soft"
            >
              <SplitSquareHorizontal className="size-4" /> 12 mois égaux
            </button>
            <button
              type="button"
              onClick={() => setMois(Array(12).fill(""))}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-border px-3 text-sm font-bold"
            >
              <Eraser className="size-4" /> Vider les mois
            </button>
            <button
              type="button"
              disabled={envoi || !modifie}
              onClick={() => void enregistrer()}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-forest px-4 text-sm font-bold text-white hover:bg-forest-dark disabled:opacity-40"
            >
              <Save className="size-4" /> Enregistrer
            </button>
          </div>
        ) : null}
      </div>
    </section>
  );
}

/** Cibles annuelles de l'entreprise (DG), comparées à la somme des sites. */
function Cibles({ data, recharger }: { data: VueProduction; recharger: () => Promise<void> }) {
  return (
    <section className="mt-8 rounded-2xl border border-border bg-card p-4 md:p-5">
      <h2 className="text-lg font-extrabold">Cibles annuelles de l'entreprise (facultatif)</h2>
      <p className="text-sm text-muted-foreground">
        Fixées par la Direction générale et comparées à la somme des objectifs des sites.
      </p>
      <ul className="mt-3 divide-y divide-border">
        {data.produits.map((p) => {
          const cible = cibleEntreprise(data, p.id);
          const sites = plansProduit(data, p.id);
          const somme = sites.reduce((s, x) => s + x.annuel, 0);
          const e = cible !== null ? texteEcart(cible - somme, p.unite) : null;
          return (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
              <div>
                <p className="font-bold">{p.nom}</p>
                <p className="text-xs text-muted-foreground">
                  Somme des sites : {fmtQte(somme, p.unite)} ({sites.length} site
                  {sites.length > 1 ? "s" : ""})
                  {e && !e.ok ? (
                    <span className="ml-1 font-bold text-wx-warn">· {e.texte}</span>
                  ) : null}
                </p>
              </div>
              <CaseObjectif
                valeur={cible}
                unite={p.unite}
                label={`Cible ${p.nom} ${data.annee}`}
                peut
                enregistrer={async (q) => {
                  await suiviApi.fixerObjectif({
                    produit: p.id,
                    annee: data.annee,
                    trimestre: null,
                    mois: null,
                    site: null,
                    quantite: q,
                  });
                  await recharger();
                }}
              />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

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
    if (q === null && !window.confirm(`Retirer l'objectif « ${label} » ?`)) {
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

function AjoutSite({ recharger }: { recharger: () => Promise<void> }) {
  const [nom, setNom] = useState("");
  const [activite, setActivite] = useState("agriculture");
  const [envoi, setEnvoi] = useState(false);
  return (
    <section className="mt-8 rounded-2xl border border-border bg-card p-4">
      <h2 className="text-lg font-extrabold">Ajouter un site de production</h2>
      <p className="text-sm text-muted-foreground">
        Nouveau champ, parcelle ou étable. Ajoutez ensuite sa superficie et ses cultures, puis ses
        objectifs.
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
