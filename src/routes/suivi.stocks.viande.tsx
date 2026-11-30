import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";

import { champ } from "@/components/suivi/ElevageUi";
import { ListeSaisies, Onglets, TableViande } from "@/components/suivi/StocksUi";
import { RequireSuivi, SuiviShell } from "@/components/suivi/SuiviShell";
import { suiviApi } from "@/lib/suivi/api";
import { addDays, fmtDay, fmtKg, isoDay } from "@/lib/suivi/dates";
import { newId } from "@/lib/suivi/pesee-queue";
import {
  CATEGORIE_VIANDE_LABEL,
  fmtFcfa,
  lireNombre,
  MOTIF_LABEL,
  validerLignes,
  type MotifViande,
  type StockViande,
  type TypeViande,
} from "@/lib/suivi/stocks";
import { useHydrated } from "@/lib/suivi/use-hydrated";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/suivi/stocks/viande")({
  head: () => ({
    meta: [
      { title: "Stock de viande — MELIFERA Suivi Projets" },
      {
        name: "description",
        content: "Découpes, ventes, livraisons aux boucheries et inventaire, morceau par morceau.",
      },
      { property: "og:title", content: "Stock de viande — MELIFERA Suivi Projets" },
      { property: "og:description", content: "Stock de viande par morceau." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  validateSearch: (s: Record<string, unknown>): { mode?: TypeViande } =>
    s["mode"] === "entree" || s["mode"] === "sortie" || s["mode"] === "inventaire"
      ? { mode: s["mode"] }
      : {},
  component: () => (
    <RequireSuivi role={["directeur", "dg", "president"]}>
      <StockViandePage />
    </RequireSuivi>
  ),
});

const MOTIFS: Record<Exclude<TypeViande, "inventaire">, MotifViande[]> = {
  entree: ["decoupe", "achat"],
  sortie: ["livraison", "vente", "perte"],
};

function Choix({
  on,
  onClick,
  children,
}: {
  on: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={cn(
        "min-h-[52px] rounded-xl border-2 px-3 text-base font-bold",
        on ? "border-forest bg-forest text-white" : "border-border bg-card",
      )}
    >
      {children}
    </button>
  );
}

function StockViandePage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const hydrated = useHydrated();
  const [data, setData] = useState<StockViande | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [annule, setAnnule] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [alerte, setAlerte] = useState<string | null>(null);

  const [motif, setMotif] = useState<MotifViande | null>(null);
  const [kg, setKg] = useState<Record<string, string>>({});
  const [boucle, setBoucle] = useState("");
  const [client, setClient] = useState("");
  const [note, setNote] = useState("");
  const [date, setDate] = useState(isoDay());
  const [autreDate, setAutreDate] = useState(false);
  const [prix, setPrix] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    try {
      setData(await suiviApi.stockViande());
      setErr(null);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  if (err)
    return (
      <SuiviShell back={{ to: "/suivi/stocks", label: "Stocks" }}>
        <p className="rounded-2xl border border-border bg-card p-6">{err}</p>
      </SuiviShell>
    );
  if (!data)
    return (
      <SuiviShell>
        <p className="text-muted-foreground">Chargement…</p>
      </SuiviShell>
    );

  const modes: { id: TypeViande; label: string }[] = [
    ...(data.gestion ? [{ id: "entree" as const, label: "Entrée" }] : []),
    ...(data.sortie ? [{ id: "sortie" as const, label: "Sortie" }] : []),
    ...(data.gestion ? [{ id: "inventaire" as const, label: "Inventaire" }] : []),
  ];
  const mode: TypeViande =
    search.mode && modes.some((m) => m.id === search.mode)
      ? search.mode
      : (modes.find((m) => m.id === (data.gestion ? "entree" : "sortie"))?.id ?? "sortie");
  const motifActif: MotifViande =
    mode === "inventaire"
      ? "inventaire"
      : motif && MOTIFS[mode].includes(motif)
        ? motif
        : MOTIFS[mode][0]!;
  const nom = (id: string) => data.lignes.find((l) => l.morceau_id === id)?.nom ?? id;
  const stock = (id: string) => Number(data.lignes.find((l) => l.morceau_id === id)?.stock_kg ?? 0);
  const total = Object.values(kg).reduce((s, v) => {
    const n = lireNombre(v);
    return n && !Number.isNaN(n) ? s + n : s;
  }, 0);

  const reset = () => {
    setKg({});
    setBoucle("");
    setNote("");
    setAlerte(null);
  };

  const envoyer = async (e: FormEvent) => {
    e.preventDefault();
    setServerError(null);
    const v = validerLignes(
      Object.entries(kg).map(([id, quantite]) => ({ id, quantite })),
      { inventaire: mode === "inventaire", max: 5000, nom },
    );
    if (!v.ok) {
      setServerError(v.error);
      return;
    }
    if (mode === "sortie") {
      const trop = v.lignes.filter((l) => l.quantite > stock(l.id));
      const msg = trop.length
        ? `Plus que le stock calculé : ${trop.map((l) => `${nom(l.id)} (${fmtKg(stock(l.id))} en stock)`).join(", ")}. Si la sortie est juste, faites ensuite un inventaire.`
        : null;
      if (msg && alerte !== msg) {
        setAlerte(msg);
        return;
      }
    }
    setBusy(true);
    try {
      await suiviApi.enregistrerStockViande({
        operation: newId(),
        type: mode,
        motif: motifActif,
        date,
        lignes: v.lignes,
        boucle: mode === "entree" && motifActif === "decoupe" ? boucle : "",
        client: mode === "sortie" ? client : "",
        note,
      });
      const kgTotal = v.lignes.reduce((s, l) => s + l.quantite, 0);
      toast.success(
        mode === "inventaire"
          ? `Inventaire enregistré (${v.lignes.length} morceaux)`
          : `${MOTIF_LABEL[motifActif]} enregistrée : ${fmtKg(kgTotal)}`,
      );
      reset();
      await load();
    } catch (ex) {
      setServerError(ex instanceof Error ? ex.message : "Enregistrement impossible.");
    } finally {
      setBusy(false);
    }
  };

  const annuler = async (op: string) => {
    setAnnule(op);
    try {
      await suiviApi.annulerStock("viande", op);
      toast.success("Saisie annulée");
      await load();
    } catch (ex) {
      toast.error(ex instanceof Error ? ex.message : "Annulation impossible.");
    } finally {
      setAnnule(null);
    }
  };

  const enregistrerPrix = async (id: string) => {
    const p = lireNombre(prix[id] ?? "");
    if (p !== null && (Number.isNaN(p) || p < 0)) {
      toast.error("Prix invalide.");
      return;
    }
    try {
      await suiviApi.prixMorceau(id, p);
      toast.success(`Prix de ${nom(id)} : ${p === null ? "retiré" : fmtFcfa(p)}`);
      setPrix((x) => {
        const { [id]: _, ...rest } = x;
        return rest;
      });
      await load();
    } catch (ex) {
      toast.error(ex instanceof Error ? ex.message : "Enregistrement impossible.");
    }
  };

  const cats = (["boeuf", "abats", "volaille"] as const).map((c) => ({
    c,
    rows: data.lignes.filter((l) => l.categorie === c),
  }));

  return (
    <SuiviShell back={{ to: "/suivi/stocks", label: "Stocks" }}>
      <p className="text-xs font-bold tracking-wider text-muted-foreground uppercase">
        Valorisation
      </p>
      <h1 className="text-[30px] font-extrabold md:text-[34px]">Stock de viande</h1>
      <p className="text-muted-foreground">
        Morceau par morceau : découpes, livraisons aux boucheries, ventes et inventaire de la
        chambre froide.
      </p>

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        {modes.length ? (
          <form
            onSubmit={envoyer}
            noValidate
            className="rounded-2xl border border-border bg-card p-4"
          >
            <Onglets
              value={mode}
              options={modes}
              onChange={(m) => {
                setServerError(null);
                setAlerte(null);
                void navigate({ search: { mode: m }, replace: true });
              }}
            />
            {serverError ? (
              <p
                className="mb-4 rounded-xl border border-wx-bad/40 bg-wx-bad-bg px-4 py-3 font-semibold text-wx-bad"
                role="alert"
              >
                {serverError}
              </p>
            ) : null}

            {mode !== "inventaire" ? (
              <fieldset className="mb-4">
                <legend className="mb-2 font-bold">
                  {mode === "entree" ? "1. D'où vient la viande ?" : "1. Pour quoi ?"}
                </legend>
                <div className="grid grid-cols-3 gap-2">
                  {MOTIFS[mode].map((m) => (
                    <Choix key={m} on={motifActif === m} onClick={() => setMotif(m)}>
                      {m === "decoupe" ? "Découpe" : MOTIF_LABEL[m]}
                    </Choix>
                  ))}
                </div>
              </fieldset>
            ) : (
              <p className="mb-4 text-sm text-muted-foreground">
                Pesez ce qui reste en chambre froide. Ne remplissez que les morceaux comptés ; 0 si
                le morceau est épuisé.
              </p>
            )}

            {mode === "entree" && motifActif === "decoupe" ? (
              <div className="mb-4">
                <label htmlFor="boucle" className="font-bold">
                  Bœuf abattu (boucle)
                </label>
                <input
                  id="boucle"
                  list="abattus"
                  autoCapitalize="characters"
                  autoComplete="off"
                  placeholder="Facultatif ; vide pour la volaille"
                  value={boucle}
                  onChange={(e) => setBoucle(e.target.value)}
                  className={cn(champ, "mt-1 border-input")}
                />
                <datalist id="abattus">
                  {data.abattus.map((a) => (
                    <option key={a.boucle} value={a.boucle}>
                      {[a.nom, a.date ? `abattu le ${fmtDay(a.date)}` : ""]
                        .filter(Boolean)
                        .join(" · ")}
                    </option>
                  ))}
                </datalist>
              </div>
            ) : null}
            {mode === "sortie" ? (
              <div className="mb-4">
                <label htmlFor="client" className="font-bold">
                  {motifActif === "perte" ? "Cause" : "Boucherie ou client"}
                </label>
                <input
                  id="client"
                  list="clients"
                  placeholder={
                    motifActif === "perte" ? "Ex. coupure de courant" : "Ex. Boucherie Médina"
                  }
                  value={motifActif === "perte" ? note : client}
                  onChange={(e) =>
                    motifActif === "perte" ? setNote(e.target.value) : setClient(e.target.value)
                  }
                  className={cn(champ, "mt-1 border-input")}
                />
                <datalist id="clients">
                  {data.clients.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>
            ) : null}

            <p className="mb-2 font-bold">
              {mode === "inventaire" ? "Kilos comptés" : "2. Kilos par morceau"}
            </p>
            <div className="space-y-4">
              {cats.map(({ c, rows }) =>
                rows.length ? (
                  <section key={c}>
                    <h3 className="mb-1 text-sm font-extrabold text-muted-foreground uppercase">
                      {CATEGORIE_VIANDE_LABEL[c]}
                    </h3>
                    <ul className="grid gap-x-4 sm:grid-cols-2">
                      {rows.map((l) => (
                        <li
                          key={l.morceau_id}
                          className="flex items-center gap-2 border-b border-border py-1.5"
                        >
                          <label
                            htmlFor={`kg-${l.morceau_id}`}
                            className="min-w-0 flex-1 text-sm font-bold"
                          >
                            {l.nom}
                            <span className="block text-xs font-normal text-muted-foreground">
                              En stock : {fmtKg(l.stock_kg)}
                            </span>
                          </label>
                          <input
                            id={`kg-${l.morceau_id}`}
                            type="number"
                            inputMode="decimal"
                            min={0}
                            step="0.1"
                            placeholder="kg"
                            value={kg[l.morceau_id] ?? ""}
                            onChange={(e) => {
                              setAlerte(null);
                              setKg((x) => ({ ...x, [l.morceau_id]: e.target.value }));
                            }}
                            className={cn(
                              champ,
                              "min-h-[48px] w-24 border-input text-right font-bold",
                            )}
                          />
                        </li>
                      ))}
                    </ul>
                  </section>
                ) : null,
              )}
            </div>

            <div className="mt-4">
              <p className="font-bold">Date</p>
              {autreDate ? (
                <input
                  type="date"
                  aria-label="Date"
                  min={addDays(isoDay(), -60)}
                  max={isoDay()}
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className={cn(champ, "mt-1 border-input")}
                />
              ) : (
                <p className="mt-1 text-sm text-muted-foreground">
                  Aujourd'hui, {fmtDay(date)} ·{" "}
                  <button
                    type="button"
                    className="font-bold text-forest underline"
                    onClick={() => setAutreDate(true)}
                  >
                    autre jour
                  </button>
                </p>
              )}
            </div>
            {motifActif !== "perte" ? (
              <>
                <label className="mt-4 block font-bold" htmlFor="note">
                  Remarque
                </label>
                <input
                  id="note"
                  placeholder="Facultatif (n° de bon de livraison…)"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className={cn(champ, "mt-1 border-input")}
                />
              </>
            ) : null}

            {alerte ? (
              <div
                className="mt-4 rounded-xl border border-honey bg-honey-soft px-4 py-3 text-sm font-semibold text-honey-ink"
                role="alert"
              >
                {alerte}
                <p className="mt-1 font-normal">
                  Appuyez encore sur « Enregistrer » pour confirmer.
                </p>
              </div>
            ) : null}

            <button
              type="submit"
              disabled={busy || !hydrated}
              className="mt-4 min-h-[56px] w-full rounded-xl bg-forest px-5 text-base font-bold text-white hover:bg-forest-dark disabled:opacity-60"
            >
              {busy ? "Enregistrement…" : `Enregistrer${total > 0 ? ` · ${fmtKg(total)}` : ""}`}
            </button>
          </form>
        ) : null}

        <div className={cn(!modes.length && "lg:col-span-2")}>
          <section className="rounded-2xl border border-border bg-card pt-4">
            <h2 className="px-4 pb-2 text-lg font-extrabold">En chambre froide</h2>
            <TableViande lignes={data.lignes.filter((l) => l.alerte !== "vide")} />
            {data.lignes.every((l) => l.alerte === "vide") ? (
              <p className="px-4 pb-4 text-muted-foreground">
                Aucun stock saisi. Commencez par l'inventaire.
              </p>
            ) : null}
          </section>

          <section className="mt-5">
            <h2 className="mb-2 text-lg font-extrabold">Dernières saisies</h2>
            <ListeSaisies
              busy={annule}
              onAnnuler={(op) => void annuler(op)}
              items={data.mouvements.map((m) => ({
                operation: m.operation,
                titre: `${fmtDay(m.date)} · ${MOTIF_LABEL[m.motif]}${m.type === "sortie" || m.type === "inventaire" ? "" : " (entrée)"}${m.client ? ` · ${m.client}` : ""}${m.boucle ? ` · bœuf ${m.boucle}` : ""} · ${fmtKg(m.kg)}`,
                detail: m.lignes.map((l) => `${l.morceau} ${fmtKg(l.kg)}`).join(", "),
                auteur: m.auteur,
                recue_le: m.recue_le,
                annulee: m.annulee,
                annulable: m.annulable,
              }))}
            />
          </section>

          {data.gestion ? (
            <details className="mt-5 rounded-2xl border border-border bg-card p-4">
              <summary className="cursor-pointer font-extrabold">
                Prix de référence (valeur du stock)
              </summary>
              <ul className="mt-3 divide-y divide-border">
                {data.lignes.map((l) => (
                  <li key={l.morceau_id} className="flex items-center gap-2 py-1.5">
                    <span className="min-w-0 flex-1 text-sm font-bold">{l.nom}</span>
                    <input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      aria-label={`Prix du kg de ${l.nom}`}
                      placeholder={l.prix_kg === null ? "F/kg" : String(Number(l.prix_kg))}
                      value={prix[l.morceau_id] ?? ""}
                      onChange={(e) => setPrix((x) => ({ ...x, [l.morceau_id]: e.target.value }))}
                      className={cn(champ, "min-h-[44px] w-28 border-input text-right")}
                    />
                    <span className="w-10 text-xs text-muted-foreground">F/kg</span>
                    <button
                      type="button"
                      disabled={prix[l.morceau_id] === undefined}
                      onClick={() => void enregistrerPrix(l.morceau_id)}
                      className="min-h-[44px] rounded-lg border border-input px-3 text-sm font-bold disabled:opacity-40"
                    >
                      OK
                    </button>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </div>
      </div>
    </SuiviShell>
  );
}
