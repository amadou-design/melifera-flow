import { createFileRoute, Link } from "@tanstack/react-router";
import { CheckCircle2, Gavel, TriangleAlert } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { MeteoScene, METEO_TEXT } from "@/components/suivi/Meteo";
import { RequireSuivi, SuiviShell } from "@/components/suivi/SuiviShell";
import { suiviApi } from "@/lib/suivi/api";
import { homeForRole, useSuiviAuth } from "@/lib/suivi/auth";
import { addDays, dueText, fmtDateTime, fmtDay, fmtKg, isoDay } from "@/lib/suivi/dates";
import { avancement, meteo } from "@/lib/suivi/meteo";
import type { Blocage, Chantier, PeseesLot, Tache } from "@/lib/suivi/types";
import { activiteDe } from "@/lib/suivi/meteo-chefs";
import { useChantiers } from "@/lib/suivi/use-chantiers";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/suivi/chantiers/$id")({
  head: () => ({ meta: [
    { title: 'Fiche chantier — MELIFERA Suivi Projets' },
    { name: "description", content: 'Tâches, lots, pesées et historique du chantier.' },
    { property: "og:title", content: 'Fiche chantier — MELIFERA Suivi Projets' },
    { property: "og:description", content: 'Tâches, lots, pesées et historique du chantier.' },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: () => (
    <RequireSuivi role={["directeur", "dg", "president", "chef_site"]}>
      <FicheChantier />
    </RequireSuivi>
  ),
});

function FicheChantier() {
  const { id } = Route.useParams();
  const { moi, role } = useSuiviAuth();
  const { chantiers, error, reload } = useChantiers();
  const c = chantiers?.find((x) => x.id === id);
  const isDirecteur = Boolean(
    c && moi && c.directeur.id === moi.id && moi.roles.includes("directeur"),
  );
  const isDg = Boolean(moi?.roles.includes("dg"));
  // Le directeur définit les grandes tâches ; la DG peut corriger (la base vérifie).
  const peutTaches = isDirecteur || (isDg && role === "dg");
  // Avancement d'une tâche : son responsable, le directeur du chantier, ou la DG (correction).
  const peutMaj = (t: Tache) =>
    !t.validee && (peutTaches || Boolean(moi && t.responsable_id === moi.id));
  const back =
    role === "dg"
      ? { to: "/suivi/direction", label: "Vue d'ensemble" }
      : role === "president"
        ? { to: "/suivi/president", label: "Vue Président" }
      : { to: homeForRole(role), label: "Mes chantiers" };

  if (chantiers && !c) {
    return (
      <SuiviShell back={back}>
        <p className="rounded-2xl border border-border bg-card p-6">
          Chantier introuvable ou non autorisé.
        </p>
      </SuiviShell>
    );
  }
  if (!c)
    return (
      <SuiviShell back={back}>
        <p className="text-muted-foreground">{error ?? "Chargement…"}</p>
      </SuiviShell>
    );

  const w = meteo(c);
  const pr = avancement(c);
  const ouverts = c.blocages.filter((b) => b.statut !== "leve");
  const leves = c.blocages.filter((b) => b.statut === "leve");

  return (
    <SuiviShell back={back}>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(300px,1fr)]">
        <div className="flex flex-col gap-5">
          <header className="flex items-start gap-4">
            <MeteoScene meteo={w} size={72} />
            <div className="min-w-0">
              <h1 className="text-[24px] leading-tight font-extrabold">{c.nom}</h1>
              <p className={cn("mt-1 font-extrabold", METEO_TEXT[w.k])} data-testid="meteo-label">
                {w.label}
              </p>
              <p className="mt-1 text-[15px]">{w.phrase}</p>
              <p className="mt-2 text-sm text-muted-foreground">
                Directeur : <b className="text-ink">{c.directeur.nom ?? "—"}</b>
                {c.sites.length ? ` · ${c.sites.join(", ")}` : ""}
              </p>
            </div>
          </header>

          {isDirecteur && c.taches.length > 0 ? (
            <Link
              to="/suivi/point/$id"
              params={{ id: c.id }}
              className="flex min-h-[52px] items-center justify-center rounded-xl bg-forest px-5 font-bold text-white hover:bg-forest-dark"
            >
              Faire le point · signaler un blocage
            </Link>
          ) : null}

          {ouverts.map((b) => (
            <BlocageCard
              key={b.id}
              b={b}
              chantier={c}
              isDirecteur={isDirecteur}
              isDg={isDg && role === "dg"}
              onDone={reload}
            />
          ))}

          {c.lots.map((l) => (
            <LotPesees key={l.id} lotId={l.id} />
          ))}

          <section className="rounded-2xl border border-border bg-card p-5">
            <div className="flex items-baseline justify-between">
              <h2 className="text-lg font-extrabold">Grandes tâches</h2>
              <span className="text-sm text-muted-foreground">
                {pr.done}/{pr.total} livrables validés
              </span>
            </div>
            {c.taches.length === 0 ? (
              <p className="mt-2 text-muted-foreground" data-testid="aucune-tache">
                {isDirecteur
                  ? "Aucune grande tâche pour l'instant. Ajoutez-les : responsable, livrable vérifiable, échéance."
                  : "Aucune grande tâche pour l'instant : le directeur du chantier doit les définir."}
              </p>
            ) : null}
            <ul>
              {c.taches.map((t) => (
                <li
                  key={t.id}
                  className="flex flex-col gap-1.5 border-t border-border py-3.5 first:border-t-0"
                >
                  <div className="flex items-start justify-between gap-3">
                    <span className="font-bold">
                      {t.nom}
                      {peutTaches && !t.validee ? (
                        <Link
                          to="/suivi/tache/$id"
                          params={{ id: c.id }}
                          search={{ tache: t.id }}
                          className="ml-2 text-sm font-semibold text-forest underline"
                          aria-label={`Modifier la tâche ${t.nom}`}
                        >
                          Modifier
                        </Link>
                      ) : null}
                    </span>
                    <span
                      className={cn(
                        "rounded-lg px-2 py-0.5 text-xs font-bold whitespace-nowrap",
                        t.validee
                          ? "bg-forest-soft text-forest-dark"
                          : t.echeance < isoDay()
                            ? "bg-wx-bad-bg text-wx-bad"
                            : "bg-muted",
                      )}
                    >
                      {t.validee
                        ? "Validé"
                        : t.echeance < isoDay()
                          ? "En retard"
                          : fmtDay(t.echeance)}
                    </span>
                  </div>
                  <span className="text-sm text-muted-foreground">
                    {t.livrable} · {t.responsable}
                    {t.critique ? " · critique" : ""}
                  </span>
                  <span className="flex items-center gap-2 text-sm">
                    <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                      <span
                        className="block h-full bg-forest"
                        style={{ width: `${t.avancement}%` }}
                      />
                    </span>
                    <span
                      className="w-12 text-right font-semibold whitespace-nowrap"
                      data-testid={`avancement-${t.nom}`}
                    >
                      {t.avancement} %
                    </span>
                  </span>
                  {peutMaj(t) ? (
                    <MajTache
                      t={t}
                      peutValider={peutTaches}
                      correctionDg={!isDirecteur && isDg && role === "dg" && t.responsable_id !== moi?.id}
                      onDone={reload}
                    />
                  ) : null}
                </li>
              ))}
            </ul>
            {peutTaches ? (
              <Link
                to="/suivi/tache/$id"
                params={{ id: c.id }}
                className="mt-3 flex min-h-[48px] items-center justify-center rounded-xl border-[1.5px] border-forest px-4 font-bold text-forest hover:bg-forest-soft"
              >
                + Ajouter une grande tâche
              </Link>
            ) : null}
          </section>
        </div>

        <aside className="flex flex-col gap-5">
          <section className="rounded-2xl border border-border bg-card p-5">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-lg font-extrabold">Objectif</h2>
              {isDg && role === "dg" ? (
                <Link
                  to="/suivi/nouveau-chantier"
                  search={{ chantier: c.id }}
                  className="text-sm font-semibold text-forest underline"
                >
                  Modifier la fiche
                </Link>
              ) : null}
            </div>
            <p className="mt-1">{c.objectif}</p>
            <dl className="mt-3 grid gap-1 text-sm">
              <div>
                <dt className="inline text-muted-foreground">Activité : </dt>
                <dd className="inline font-semibold">{activiteDe(c).nom}</dd>
              </div>
              {c.date_fin ? (
                <div>
                  <dt className="inline text-muted-foreground">Date finale : </dt>
                  <dd className="inline font-semibold">
                    {c.date_fin.split("-").reverse().join("/")}
                  </dd>
                </div>
              ) : null}
            </dl>
            {c.livrables ? (
              <>
                <h3 className="mt-3 font-bold">Livrables clés</h3>
                <ul className="mt-1 list-disc pl-5 text-sm">
                  {c.livrables
                    .split("\n")
                    .filter((l) => l.trim())
                    .map((l) => (
                      <li key={l}>{l}</li>
                    ))}
                </ul>
              </>
            ) : null}
          </section>
          {leves.length ? (
            <section className="rounded-2xl border border-border bg-card p-5">
              <h2 className="text-lg font-extrabold">Blocages levés</h2>
              {leves.map((b) => (
                <div
                  key={b.id}
                  className="mt-3 rounded-xl border-l-4 border-forest bg-forest-soft/60 p-3 text-sm"
                >
                  <p className="font-semibold">{b.cause}</p>
                  {b.decision ? <p className="mt-1">Décision : {b.decision}</p> : null}
                  <p className="mt-1 text-muted-foreground">
                    Levé par {b.leve_par} le {fmtDateTime(b.leve_le)}
                    {b.leve_commentaire ? ` · ${b.leve_commentaire}` : ""}
                  </p>
                </div>
              ))}
            </section>
          ) : null}
          <section className="rounded-2xl border border-border bg-card p-5">
            <h2 className="text-lg font-extrabold">Historique</h2>
            <ul className="mt-1">
              {c.journal.map((j, i) => (
                <li
                  key={i}
                  className="grid grid-cols-[86px_minmax(0,1fr)] gap-2.5 border-t border-border py-3 text-[14.5px] first:border-t-0"
                >
                  <span className="text-muted-foreground">{fmtDateTime(j.at)}</span>
                  <span>
                    {j.texte}
                    {j.auteur ? <span className="text-muted-foreground"> · {j.auteur}</span> : null}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </SuiviShell>
  );
}

function BlocageCard({
  b,
  chantier,
  isDirecteur,
  isDg,
  onDone,
}: {
  b: Blocage;
  chantier: Chantier;
  isDirecteur: boolean;
  isDg: boolean;
  onDone: () => Promise<void>;
}) {
  const [decision, setDecision] = useState("");
  const [comment, setComment] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const tache = chantier.taches.find((t) => t.id === b.tache_id);
  const late = b.statut === "ouvert" && b.echeance_decision < isoDay();

  const decide = async (e: FormEvent) => {
    e.preventDefault();
    if (!decision.trim()) {
      setErr("Indiquez votre décision.");
      return;
    }
    setBusy(true);
    try {
      await suiviApi.decider(b.id, decision);
      toast.success("Décision consignée. Le directeur la voit dans sa fiche.");
      await onDone();
    } catch (x) {
      setErr(x instanceof Error ? x.message : "Échec.");
    } finally {
      setBusy(false);
    }
  };
  const lever = async () => {
    setBusy(true);
    try {
      await suiviApi.leverBlocage(b.id, comment);
      toast.success("Blocage levé.");
      await onDone();
    } catch (x) {
      setErr(x instanceof Error ? x.message : "Échec.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      className="flex flex-col gap-2 rounded-2xl border border-wx-bad/40 border-l-4 border-l-wx-bad bg-card p-4"
      data-testid="blocage"
    >
      <p className="flex items-center gap-2 text-sm font-extrabold text-wx-bad">
        <TriangleAlert className="size-4" /> Blocage{b.critique ? " critique" : ""}
        {tache ? ` · ${tache.nom}` : ""}
      </p>
      <p className="font-semibold">{b.cause}</p>
      <p className="text-sm text-muted-foreground">
        Signalé par {b.signale_par} le {fmtDateTime(b.signale_le)}
      </p>
      <div className="rounded-xl bg-honey-soft p-3">
        <p className="text-sm font-bold text-honey-ink">Décision attendue de la DG</p>
        <p className="font-semibold">{b.decision_attendue}</p>
        <p
          className={cn("text-sm font-extrabold", late ? "text-wx-bad" : "text-honey-ink")}
          data-testid="echeance"
        >
          Échéance : {dueText(b.echeance_decision)}
        </p>
      </div>

      {b.statut === "decide" ? (
        <div
          className="rounded-xl border border-forest/30 bg-forest-soft p-3"
          data-testid="decision-rendue"
        >
          <p className="flex items-center gap-2 text-sm font-bold text-forest-dark">
            <Gavel className="size-4" /> Décision de {b.decide_par} · {fmtDateTime(b.decide_le)}
          </p>
          <p className="mt-1 font-semibold">{b.decision}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Le blocage reste ouvert tant que le directeur n'a pas confirmé qu'il est levé.
          </p>
        </div>
      ) : null}

      {err ? (
        <p className="text-sm font-semibold text-wx-bad" role="alert">
          {err}
        </p>
      ) : null}

      {isDg && b.statut === "ouvert" ? (
        <form onSubmit={decide} className="mt-1 flex flex-col gap-2" noValidate>
          <label htmlFor={`dec-${b.id}`} className="font-bold">
            Votre décision
          </label>
          <textarea
            id={`dec-${b.id}`}
            value={decision}
            onChange={(e) => {
              setDecision(e.target.value);
              setErr(null);
            }}
            className="min-h-[92px] rounded-xl border border-input p-3 text-base"
            placeholder="Ex. Acompte validé, paiement vendredi."
          />
          <button
            type="submit"
            disabled={busy}
            className="min-h-[48px] rounded-xl bg-forest px-4 font-bold text-white disabled:opacity-60"
          >
            Consigner la décision
          </button>
        </form>
      ) : null}

      {isDirecteur ? (
        <div className="mt-1 flex flex-col gap-2">
          <label htmlFor={`lev-${b.id}`} className="text-sm font-bold">
            Comment le blocage a été levé{" "}
            <span className="font-medium text-muted-foreground">facultatif</span>
          </label>
          <input
            id={`lev-${b.id}`}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            className="min-h-[48px] rounded-xl border border-input px-3 text-base"
          />
          <button
            type="button"
            onClick={() => void lever()}
            disabled={busy}
            className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-forest bg-card px-4 font-bold text-forest disabled:opacity-60"
          >
            <CheckCircle2 className="size-5" /> Confirmer que le blocage est levé
          </button>
        </div>
      ) : null}
    </section>
  );
}

const PERIODES = [
  { k: "7", label: "7 derniers jours", du: () => addDays(isoDay(), -6) },
  { k: "mois", label: "Ce mois-ci", du: () => `${isoDay().slice(0, 8)}01` },
  { k: "30", label: "30 derniers jours", du: () => addDays(isoDay(), -29) },
];

function LotPesees({ lotId }: { lotId: string }) {
  const [periode, setPeriode] = useState("mois");
  const [du, setDu] = useState(PERIODES[1]!.du());
  const [au, setAu] = useState(isoDay());
  const [data, setData] = useState<PeseesLot | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await suiviApi.peseesLot(lotId, du, au));
      setErr(null);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Pesées indisponibles.");
    }
  }, [lotId, du, au]);
  useEffect(() => {
    void load();
    const onVisible = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [load]);

  return (
    <section className="rounded-2xl border border-border bg-card p-5" data-testid="pesees-lot">
      <h2 className="text-lg font-extrabold">Pesées · {data?.lot.libelle ?? "lot"}</h2>
      <div className="mt-2 flex flex-wrap gap-2">
        {PERIODES.map((p) => (
          <button
            key={p.k}
            type="button"
            onClick={() => {
              setPeriode(p.k);
              setDu(p.du());
              setAu(isoDay());
            }}
            className={cn(
              "min-h-[44px] rounded-full border px-4 text-sm font-semibold",
              periode === p.k ? "border-forest bg-forest text-white" : "border-input bg-card",
            )}
          >
            {p.label}
          </button>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap items-end gap-2 text-sm">
        <label className="flex flex-col gap-1 font-semibold">
          Du
          <input
            type="date"
            value={du}
            max={au}
            onChange={(e) => {
              setPeriode("libre");
              setDu(e.target.value);
            }}
            className="min-h-[44px] rounded-xl border border-input px-2"
          />
        </label>
        <label className="flex flex-col gap-1 font-semibold">
          Au
          <input
            type="date"
            value={au}
            min={du}
            onChange={(e) => {
              setPeriode("libre");
              setAu(e.target.value);
            }}
            className="min-h-[44px] rounded-xl border border-input px-2"
          />
        </label>
      </div>
      {err ? <p className="mt-3 text-sm text-wx-bad">{err}</p> : null}
      {data ? (
        <>
          <p className="mt-4 text-[17px]" data-testid="compteur-peses">
            <b className="text-[28px] font-extrabold text-forest">{data.bovins_peses}</b> bovin
            {data.bovins_peses > 1 ? "s" : ""} distinct{data.bovins_peses > 1 ? "s" : ""} pesé
            {data.bovins_peses > 1 ? "s" : ""} sur {data.effectif}
            <span className="block text-sm text-muted-foreground">
              du {fmtDay(data.du)} au {fmtDay(data.au)} · {data.pesees.length} pesée
              {data.pesees.length > 1 ? "s" : ""}
            </span>
          </p>
          {data.non_peses.length ? (
            <p className="mt-1 text-sm">Pas encore pesés : {data.non_peses.join(", ")}</p>
          ) : null}
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            className="mt-2 min-h-[44px] font-bold text-forest underline underline-offset-4"
          >
            {open ? "Masquer les pesées" : "Voir les pesées"}
          </button>
          {open ? (
            <ul className="mt-1" data-testid="liste-pesees-lot">
              {data.pesees.map((p) => (
                <li
                  key={p.id}
                  className="flex justify-between gap-2 border-t border-border py-2.5 text-sm first:border-t-0"
                >
                  <span>
                    <b>{p.boucle}</b> · {fmtKg(p.poids_kg)}
                  </span>
                  <span className="text-muted-foreground">
                    {fmtDay(p.date_pesee)} · {p.auteur}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </>
      ) : null}
    </section>
  );
}

/** Mise à jour rapide de l'avancement d'une tâche, pensée pour le téléphone. */
function MajTache({
  t,
  peutValider,
  correctionDg,
  onDone,
}: {
  t: Tache;
  peutValider: boolean;
  correctionDg: boolean;
  onDone: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [val, setVal] = useState(t.avancement);
  const [validee, setValidee] = useState(false);
  const [commentaire, setCommentaire] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (!open)
    return (
      <button
        type="button"
        onClick={() => {
          setVal(t.avancement);
          setValidee(false);
          setCommentaire("");
          setErr(null);
          setOpen(true);
        }}
        className="mt-1 flex min-h-[44px] items-center justify-center self-start rounded-xl border-[1.5px] border-forest px-4 text-sm font-bold text-forest hover:bg-forest-soft"
        aria-label={`Mettre à jour l'avancement de ${t.nom}`}
      >
        Mettre à jour l'avancement
      </button>
    );

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (val === t.avancement && !commentaire.trim() && !validee) {
      setErr("Changez l'avancement ou ajoutez un commentaire.");
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      await suiviApi.majTache(t.id, val, validee, commentaire);
      toast.success(validee ? "Livrable validé." : "Avancement enregistré.");
      setOpen(false);
      onDone();
    } catch (x) {
      setErr(x instanceof Error ? x.message : "Échec de l'enregistrement.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={submit}
      className="mt-2 rounded-xl border border-forest/30 bg-forest-soft/50 p-3.5"
      data-testid={`maj-${t.nom}`}
    >
      <p className="font-bold">
        Avancement : <span data-testid="maj-valeur">{val} %</span>
      </p>
      <div className="mt-2 grid grid-cols-5 gap-1.5" role="group" aria-label="Avancement rapide">
        {[0, 25, 50, 75, 100].map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => {
              setVal(n);
              if (n < 100) setValidee(false);
            }}
            className={cn(
              "min-h-[44px] rounded-lg border text-sm font-bold",
              val === n ? "border-forest bg-forest text-white" : "border-input bg-card",
            )}
          >
            {n} %
          </button>
        ))}
      </div>
      <label className="mt-3 block text-sm font-semibold" htmlFor={`curseur-${t.id}`}>
        Réglage fin
      </label>
      <input
        id={`curseur-${t.id}`}
        type="range"
        min={0}
        max={100}
        step={5}
        value={val}
        onChange={(e) => {
          const n = Number(e.target.value);
          setVal(n);
          if (n < 100) setValidee(false);
        }}
        className="w-full accent-[var(--forest)]"
      />
      <label className="mt-2 block text-sm font-semibold" htmlFor={`commentaire-${t.id}`}>
        Commentaire <span className="font-normal text-muted-foreground">facultatif</span>
      </label>
      <textarea
        id={`commentaire-${t.id}`}
        value={commentaire}
        onChange={(e) => setCommentaire(e.target.value)}
        placeholder="Ce qui a été fait, ce qui reste"
        className="mt-1 min-h-[72px] w-full rounded-xl border border-input bg-card p-3 text-base"
      />
      {peutValider ? (
        <label className="mt-2 flex min-h-[44px] items-center gap-2 text-sm font-semibold">
          <input
            type="checkbox"
            checked={validee}
            disabled={val < 100}
            onChange={(e) => setValidee(e.target.checked)}
            className="size-[18px] accent-[var(--forest)]"
          />
          Livrable vérifié et validé{val < 100 ? " (à 100 %)" : ""}
        </label>
      ) : val === 100 ? (
        <p className="mt-2 text-sm text-muted-foreground">
          À 100 %, le directeur du chantier vérifie puis valide le livrable.
        </p>
      ) : null}
      {correctionDg ? (
        <p className="mt-2 text-sm text-muted-foreground">
          Correction de la Direction générale : elle sera notée au journal.
        </p>
      ) : null}
      {err ? (
        <p className="mt-2 text-sm font-semibold text-wx-bad" role="alert">
          {err}
        </p>
      ) : null}
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="min-h-[48px] rounded-xl border border-input bg-card font-bold"
        >
          Annuler
        </button>
        <button
          type="submit"
          disabled={busy}
          className="min-h-[48px] rounded-xl bg-forest font-bold text-white hover:bg-forest-dark disabled:opacity-60"
        >
          {busy ? "Enregistrement…" : "Enregistrer"}
        </button>
      </div>
    </form>
  );
}
