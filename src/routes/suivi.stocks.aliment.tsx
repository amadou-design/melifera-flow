import { createFileRoute, Link } from "@tanstack/react-router";
import { Plus, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { champ, SitePicker } from "@/components/suivi/ElevageUi";
import { ListeSaisies, Onglets, TableAliment } from "@/components/suivi/StocksUi";
import { RequireSuivi, SuiviShell } from "@/components/suivi/SuiviShell";
import { suiviApi } from "@/lib/suivi/api";
import { addDays, fmtDay, fmtKg, isoDay } from "@/lib/suivi/dates";
import { newId } from "@/lib/suivi/pesee-queue";
import {
  fmtFcfa,
  lireNombre,
  validerLignes,
  type LigneSaisie,
  type StockAliment,
} from "@/lib/suivi/stocks";
import { useHydrated } from "@/lib/suivi/use-hydrated";
import { cn } from "@/lib/utils";

type Mode = "reception" | "inventaire";

export const Route = createFileRoute("/suivi/stocks/aliment")({
  head: () => ({
    meta: [
      { title: "Stock d'aliment — MELIFERA Suivi Projets" },
      {
        name: "description",
        content: "Réceptions d'aliment, inventaire et stock restant par type d'aliment.",
      },
      { property: "og:title", content: "Stock d'aliment — MELIFERA Suivi Projets" },
      { property: "og:description", content: "Réceptions, inventaire et stock d'aliment." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  validateSearch: (s: Record<string, unknown>): { site?: string; mode?: Mode } => ({
    ...(typeof s["site"] === "string" ? { site: s["site"] } : {}),
    ...(s["mode"] === "inventaire" || s["mode"] === "reception" ? { mode: s["mode"] } : {}),
  }),
  component: () => (
    <RequireSuivi role={["ouvrier", "chef_site", "directeur", "dg", "president"]}>
      <StockAlimentPage />
    </RequireSuivi>
  ),
});

const vide = (): LigneSaisie => ({ id: "", quantite: "", prix: "" });

function StockAlimentPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const hydrated = useHydrated();
  const [data, setData] = useState<StockAliment | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [annule, setAnnule] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);

  // Réception
  const [lignes, setLignes] = useState<LigneSaisie[]>([vide()]);
  const [fournisseur, setFournisseur] = useState("");
  const [note, setNote] = useState("");
  const [date, setDate] = useState(isoDay());
  const [autreDate, setAutreDate] = useState(false);
  // Inventaire : aliment → kg comptés
  const [compte, setCompte] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    try {
      setData(await suiviApi.stockAliment(search.site ?? null));
      setErr(null);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }, [search.site]);
  useEffect(() => {
    void load();
  }, [load]);

  if (err)
    return (
      <SuiviShell>
        <p className="rounded-2xl border border-border bg-card p-6">{err}</p>
      </SuiviShell>
    );
  if (!data)
    return (
      <SuiviShell>
        <p className="text-muted-foreground">Chargement…</p>
      </SuiviShell>
    );

  const modes: { id: Mode; label: string }[] = [
    ...(data.saisie ? [{ id: "reception" as const, label: "Réception" }] : []),
    ...(data.gestion ? [{ id: "inventaire" as const, label: "Inventaire" }] : []),
  ];
  const mode: Mode =
    search.mode && modes.some((m) => m.id === search.mode)
      ? search.mode
      : (modes[0]?.id ?? "reception");
  const nom = (id: string) => data.aliments.find((a) => a.id === id)?.nom ?? id;
  const stockDe = (id: string) => data.lignes.find((l) => l.aliment_id === id);

  const setLigne = (i: number, patch: Partial<LigneSaisie>) =>
    setLignes((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const montant = lignes.reduce((s, l) => {
    const q = lireNombre(l.quantite);
    const p = lireNombre(l.prix ?? "");
    return q && p && !Number.isNaN(q) && !Number.isNaN(p) ? s + q * p : s;
  }, 0);

  const envoyer = async (e: FormEvent) => {
    e.preventDefault();
    setServerError(null);
    const inventaire = mode === "inventaire";
    const v = validerLignes(
      inventaire ? Object.entries(compte).map(([id, quantite]) => ({ id, quantite })) : lignes,
      { inventaire, max: 200_000, nom },
    );
    if (!v.ok) {
      setServerError(v.error);
      return;
    }
    setBusy(true);
    try {
      await suiviApi.enregistrerStockAliment({
        operation: newId(),
        siteId: data.site.id,
        type: inventaire ? "inventaire" : "entree",
        date,
        lignes: v.lignes,
        fournisseur: inventaire ? "" : fournisseur,
        note,
      });
      toast.success(
        inventaire
          ? `Inventaire enregistré (${v.lignes.length} aliment${v.lignes.length > 1 ? "s" : ""})`
          : `Réception enregistrée : ${v.lignes.map((l) => `${nom(l.id)} ${fmtKg(l.quantite)}`).join(", ")}`,
      );
      setLignes([vide()]);
      setCompte({});
      setNote("");
      setFournisseur("");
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
      await suiviApi.annulerStock("aliment", op);
      toast.success("Saisie annulée");
      await load();
    } catch (ex) {
      toast.error(ex instanceof Error ? ex.message : "Annulation impossible.");
    } finally {
      setAnnule(null);
    }
  };

  return (
    <SuiviShell
      back={{
        to: data.saisie ? "/suivi/elevage" : "/suivi/stocks",
        label: data.saisie ? "Élevage" : "Stocks",
      }}
    >
      <p className="text-xs font-bold tracking-wider text-muted-foreground uppercase">
        Stock d'aliment
      </p>
      <h1 className="text-[30px] font-extrabold md:text-[34px]">{data.site.nom}</h1>
      <p className="text-muted-foreground">
        Les sorties sont déduites toutes seules de l'aliment donné aux animaux.
      </p>
      <SitePicker sites={data.sites} current={data.site.id} to="/suivi/stocks/aliment" />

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
                void navigate({ search: (s) => ({ ...s, mode: m }), replace: true });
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

            {mode === "reception" ? (
              <>
                <h2 className="mb-1 text-lg font-extrabold">Aliment reçu</h2>
                <p className="mb-3 text-sm text-muted-foreground">
                  Achat, livraison ou récolte de maralfalfa. Le prix est facultatif : il sert à
                  donner la valeur du stock.
                </p>
                <div className="space-y-3">
                  {lignes.map((l, i) => (
                    <div
                      key={i}
                      className="rounded-xl border border-border p-3"
                      data-testid={`ligne-${i}`}
                    >
                      <div className="flex gap-2">
                        <select
                          aria-label="Aliment"
                          value={l.id}
                          onChange={(e) => setLigne(i, { id: e.target.value })}
                          className={cn(champ, "border-input")}
                        >
                          <option value="">Choisir l'aliment…</option>
                          {data.aliments.map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.nom}
                            </option>
                          ))}
                        </select>
                        {lignes.length > 1 ? (
                          <button
                            type="button"
                            aria-label="Retirer la ligne"
                            onClick={() => setLignes((ls) => ls.filter((_, j) => j !== i))}
                            className="flex min-h-[52px] min-w-[52px] items-center justify-center rounded-xl border border-input"
                          >
                            <Trash2 className="size-5" />
                          </button>
                        ) : null}
                      </div>
                      <div className="mt-2 grid grid-cols-2 gap-2">
                        <label className="text-sm font-bold">
                          Quantité (kg)
                          <input
                            type="number"
                            inputMode="decimal"
                            min={0}
                            placeholder="Ex. 1000"
                            value={l.quantite}
                            onChange={(e) => setLigne(i, { quantite: e.target.value })}
                            className={cn(champ, "mt-1 border-input text-lg font-bold")}
                          />
                        </label>
                        <label className="text-sm font-bold">
                          Prix par kg (F)
                          <input
                            type="number"
                            inputMode="decimal"
                            min={0}
                            placeholder="Facultatif"
                            value={l.prix}
                            onChange={(e) => setLigne(i, { prix: e.target.value })}
                            className={cn(champ, "mt-1 border-input")}
                          />
                        </label>
                      </div>
                      {l.id &&
                      stockDe(l.id)?.stock_kg !== undefined &&
                      stockDe(l.id)?.stock_kg !== null ? (
                        <p className="mt-1.5 text-xs text-muted-foreground">
                          En stock avant la réception : {fmtKg(stockDe(l.id)!.stock_kg)}
                        </p>
                      ) : null}
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setLignes((ls) => [...ls, vide()])}
                  className="mt-2 flex min-h-[48px] items-center gap-1.5 rounded-xl border border-dashed border-forest px-4 font-bold text-forest"
                >
                  <Plus className="size-5" /> Ajouter un autre aliment
                </button>

                <label className="mt-4 block font-bold" htmlFor="fournisseur">
                  Fournisseur ou provenance
                </label>
                <input
                  id="fournisseur"
                  list="fournisseurs"
                  placeholder="Ex. SEDIMA, récolte parcelle Nord (facultatif)"
                  value={fournisseur}
                  onChange={(e) => setFournisseur(e.target.value)}
                  className={cn(champ, "mt-1 border-input")}
                />
                <datalist id="fournisseurs">
                  {data.fournisseurs.map((f) => (
                    <option key={f} value={f} />
                  ))}
                </datalist>
              </>
            ) : (
              <>
                <h2 className="mb-1 text-lg font-extrabold">Inventaire du stock</h2>
                <p className="mb-3 text-sm text-muted-foreground">
                  Pesez ou estimez ce qui reste, le soir après la dernière distribution. Ne
                  remplissez que les aliments comptés ; 0 si l'aliment est épuisé.
                </p>
                <ul className="divide-y divide-border rounded-xl border border-border">
                  {data.aliments.map((a) => {
                    const s = stockDe(a.id);
                    return (
                      <li key={a.id} className="flex items-center gap-3 px-3 py-2">
                        <label htmlFor={`inv-${a.id}`} className="min-w-0 flex-1 font-bold">
                          {a.nom}
                          <span className="block text-xs font-normal text-muted-foreground">
                            Calculé :{" "}
                            {s?.stock_kg === null || s?.stock_kg === undefined
                              ? "—"
                              : fmtKg(s.stock_kg)}
                          </span>
                        </label>
                        <input
                          id={`inv-${a.id}`}
                          type="number"
                          inputMode="decimal"
                          min={0}
                          placeholder="kg"
                          value={compte[a.id] ?? ""}
                          onChange={(e) => setCompte((c) => ({ ...c, [a.id]: e.target.value }))}
                          className={cn(champ, "w-32 border-input text-right font-bold")}
                        />
                      </li>
                    );
                  })}
                </ul>
              </>
            )}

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
            <label className="mt-4 block font-bold" htmlFor="note">
              Remarque
            </label>
            <input
              id="note"
              placeholder="Facultatif (n° de bon, état de l'aliment…)"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className={cn(champ, "mt-1 border-input")}
            />

            {mode === "reception" && montant > 0 ? (
              <p className="mt-3 text-sm">
                Montant de la réception : <b>{fmtFcfa(montant)}</b>
              </p>
            ) : null}
            <div className="mt-4 flex flex-wrap gap-2.5">
              <button
                type="submit"
                disabled={busy || !hydrated}
                className="min-h-[56px] flex-1 rounded-xl bg-forest px-5 text-base font-bold text-white hover:bg-forest-dark disabled:opacity-60"
              >
                {busy
                  ? "Enregistrement…"
                  : mode === "inventaire"
                    ? "Enregistrer l'inventaire"
                    : "Enregistrer la réception"}
              </button>
              <Link
                to="/suivi/elevage"
                className="flex min-h-[56px] items-center justify-center rounded-xl border border-input bg-card px-5 font-bold"
              >
                Retour
              </Link>
            </div>
          </form>
        ) : null}

        <div className={cn(!modes.length && "lg:col-span-2")}>
          <section className="rounded-2xl border border-border bg-card pt-4">
            <h2 className="px-4 pb-2 text-lg font-extrabold">Stock actuel</h2>
            {data.lignes.length ? (
              <TableAliment lignes={data.lignes} />
            ) : (
              <p className="px-4 pb-4 text-muted-foreground">
                Aucun stock saisi. Commencez par l'inventaire ou une réception.
              </p>
            )}
          </section>

          <section className="mt-5">
            <h2 className="mb-2 text-lg font-extrabold">Dernières saisies</h2>
            <ListeSaisies
              busy={annule}
              onAnnuler={(op) => void annuler(op)}
              items={data.mouvements.map((m) => ({
                operation: m.operation,
                titre: `${fmtDay(m.date)} · ${m.type === "inventaire" ? "Inventaire" : "Réception"}${m.fournisseur ? ` · ${m.fournisseur}` : ""}`,
                detail: `${m.lignes.map((l) => `${l.aliment} ${fmtKg(l.kg)}`).join(", ")}${m.montant ? ` · ${fmtFcfa(m.montant)}` : ""}`,
                auteur: m.auteur,
                recue_le: m.recue_le,
                annulee: m.annulee,
                annulable: m.annulable,
              }))}
            />
          </section>
        </div>
      </div>
    </SuiviShell>
  );
}
