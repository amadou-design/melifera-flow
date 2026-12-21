// Suivi des objectifs d'une BU (fichier « SUIVI OBJ » de Bertrand pour
// l'Immobilier) : météo de chaque objectif, filtres par bloc, lieu et météo,
// tâches critiques dépliables, mise à jour du statut et des blocages.
import {
  AlertTriangle,
  CalendarClock,
  ChevronDown,
  Pencil,
  Plus,
  Search,
  Target,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";

import { DonutMeteo } from "@/components/suivi/DonutMeteo";
import { METEO_CHIP, METEO_TEXT, MeteoBadge, MeteoScene } from "@/components/suivi/Meteo";
import {
  BoutonRetirer,
  FormObjectif,
  FormTache,
  TACHE_VIDE,
} from "@/components/suivi/ObjectifsBuForms";
import { suiviApi } from "@/lib/suivi/api";
import {
  comptesTaches,
  dateLongue,
  meteoObjectif,
  resumeObjectifs,
  STATUT_LABEL,
  texteObjectifs,
  prochainsDelais,
  type Delai,
  type ObjectifBu,
  type ObjectifForm,
  type StatutTache,
  type TacheBu,
  type TacheForm,
} from "@/lib/suivi/bu";
import { fmtDay } from "@/lib/suivi/dates";
import type { MeteoCle } from "@/lib/suivi/meteo";
import { cn } from "@/lib/utils";

const STATUT_CHIP: Record<StatutTache, string> = {
  terminee: METEO_CHIP.vert,
  en_cours: "bg-honey-soft text-honey-ink border-honey/50",
  non_demarree: METEO_CHIP.gris,
};
const STATUT_BAR: Record<StatutTache, string> = {
  terminee: "bg-wx-ok",
  en_cours: "bg-honey",
  non_demarree: "bg-wx-gray/30",
};
const METEO_FILTRE: Record<MeteoCle, string> = {
  rouge: "En retard",
  orange: "Bloqués ou à risque",
  vert: "Dans les délais ou atteints",
  gris: "À renseigner",
};
const nomBloc = (b: string) => (b ? b.charAt(0) + b.slice(1).toLowerCase() : "Objectifs");

export function ObjectifsBu({
  buId,
  objectifs,
  modifier,
  onChange,
}: {
  buId: string;
  objectifs: ObjectifBu[];
  modifier: boolean;
  onChange: () => Promise<void>;
}) {
  const [nouveau, setNouveau] = useState(false);
  const tousLieux = useMemo(() => [...new Set(objectifs.map((o) => o.lieu))], [objectifs]);
  const tousBlocs = useMemo(() => {
    const b = [...new Set(objectifs.map((o) => o.bloc).filter(Boolean))];
    return b.length ? b : [""];
  }, [objectifs]);
  const delais = useMemo(() => prochainsDelais(objectifs), [objectifs]);
  const ouvrir = (id: string) => {
    setOuverts((s) => new Set(s).add(id));
    setBloc(null);
    setLieu(null);
    setMeteoF(null);
    setStatutF(null);
    setTexte("");
    setTimeout(
      () =>
        document
          .getElementById(`objectif-${id}`)
          ?.scrollIntoView({ behavior: "smooth", block: "center" }),
      60,
    );
  };
  const creer = async (f: ObjectifForm, taches: TacheForm[]) => {
    const id = await suiviApi.buEnregistrerObjectif(buId, null, f);
    for (const t of taches) await suiviApi.buEnregistrerTache(id, null, t);
    await onChange();
    setNouveau(false);
    ouvrir(id);
  };
  const [bloc, setBloc] = useState<string | null>(null);
  const [lieu, setLieu] = useState<string | null>(null);
  const [meteoF, setMeteoF] = useState<MeteoCle | null>(null);
  const [statutF, setStatutF] = useState<StatutTache | "blocage" | null>(null);
  const [texte, setTexte] = useState("");
  const [ouverts, setOuverts] = useState<Set<string>>(() => new Set());

  const resume = useMemo(() => resumeObjectifs(objectifs), [objectifs]);
  const comptes = useMemo(() => comptesTaches(objectifs), [objectifs]);
  const blocs = useMemo(() => [...new Set(objectifs.map((o) => o.bloc))], [objectifs]);
  const lieux = useMemo(
    () => [...new Set(objectifs.filter((o) => !bloc || o.bloc === bloc).map((o) => o.lieu))],
    [objectifs, bloc],
  );

  const q = texte.trim().toLowerCase();
  const visibles = resume.objectifs
    .filter(({ o, w }) => {
      if (bloc && o.bloc !== bloc) return false;
      if (lieu && o.lieu !== lieu) return false;
      if (meteoF && w.k !== meteoF) return false;
      if (statutF === "blocage" && !o.taches.some((t) => t.blocage && t.statut !== "terminee"))
        return false;
      if (statutF && statutF !== "blocage" && !o.taches.some((t) => t.statut === statutF))
        return false;
      if (
        q &&
        ![o.objectif, o.lieu, o.porteur, ...o.taches.flatMap((t) => [t.nom, t.blocage ?? ""])]
          .join(" ")
          .toLowerCase()
          .includes(q)
      )
        return false;
      return true;
    })
    .sort((a, b) => a.w.rank - b.w.rank);
  const filtre = !!(bloc || lieu || meteoF || statutF || q);
  const effacer = () => {
    setBloc(null);
    setLieu(null);
    setMeteoF(null);
    setStatutF(null);
    setTexte("");
  };
  const basculer = (id: string) =>
    setOuverts((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const tousOuverts = visibles.length > 0 && visibles.every(({ o }) => ouverts.has(o.id));

  const tuiles: {
    k: StatutTache | "blocage";
    label: string;
    n: number;
    cls: string;
  }[] = [
    { k: "terminee", label: "Terminées", n: comptes.terminee, cls: "text-wx-ok" },
    { k: "en_cours", label: "En cours", n: comptes.en_cours, cls: "text-honey-ink" },
    { k: "non_demarree", label: "Non démarrées", n: comptes.non_demarree, cls: "text-wx-gray" },
    { k: "blocage", label: "Blocages ouverts", n: comptes.blocages, cls: "text-wx-warn" },
  ];

  return (
    <section className="mt-6" data-testid="objectifs-bu">
      {/* Tableau de bord */}
      <div className="grid gap-4 rounded-3xl border border-border bg-card p-5 md:grid-cols-[auto_1fr] md:items-center md:gap-8 md:p-6">
        <div className="flex items-center gap-4">
          <DonutMeteo
            counts={resume.compte}
            size={150}
            epaisseur={16}
            libelle="Météo des objectifs, par couleur"
            onSegment={(k) => setMeteoF((m) => (m === k ? null : k))}
            testid="donut-objectifs"
            centre={resume.pire ? <MeteoScene meteo={resume.pire} size={64} /> : null}
          />
          <div className="min-w-0">
            <p className="text-sm font-bold text-muted-foreground">Météo des objectifs</p>
            {resume.pire ? (
              <p
                className={cn(
                  "text-[26px] leading-tight font-extrabold",
                  METEO_TEXT[resume.pire.k],
                )}
              >
                {resume.pire.label}
              </p>
            ) : null}
            <p className="text-sm">{texteObjectifs(resume)}</p>
            <p className="mt-1 text-xs text-muted-foreground">Touchez une couleur pour filtrer.</p>
          </div>
        </div>
        <div>
          <div className="flex items-end justify-between gap-2">
            <p className="text-sm font-bold text-muted-foreground">Tâches critiques réalisées</p>
            <p className="text-[26px] leading-none font-extrabold text-forest">
              {comptes.terminee}
              <span className="text-base text-muted-foreground">/{comptes.total}</span>
            </p>
          </div>
          <BarreStatuts objectifs={objectifs} className="mt-2 h-3" />
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {tuiles.map((t) => (
              <button
                key={t.k}
                type="button"
                onClick={() => setStatutF((s) => (s === t.k ? null : t.k))}
                aria-pressed={statutF === t.k}
                className={cn(
                  "flex min-h-[64px] flex-col items-start justify-center rounded-2xl border px-3 py-2 text-left transition hover:border-forest",
                  statutF === t.k ? "border-forest bg-forest-soft" : "border-border bg-ground",
                )}
              >
                <span className={cn("text-2xl leading-none font-extrabold", t.cls)}>{t.n}</span>
                <span className="text-xs font-bold text-muted-foreground">{t.label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Délais et ajout */}
      <div className="mt-4 grid gap-4 md:grid-cols-[1fr_auto] md:items-start">
        <PanneauDelais delais={delais} onOpen={ouvrir} />
        {modifier && !nouveau ? (
          <button
            type="button"
            onClick={() => setNouveau(true)}
            className="inline-flex min-h-[52px] items-center justify-center gap-2 rounded-2xl bg-forest px-5 text-[15px] font-extrabold text-white shadow-md hover:bg-forest-dark"
          >
            <Plus className="size-5" /> Nouvel objectif
          </button>
        ) : null}
      </div>
      {nouveau ? (
        <div className="mt-4">
          <FormObjectif
            titre="Nouvel objectif"
            initial={{
              bloc: bloc ?? tousBlocs[0] ?? "",
              lieu: lieu ?? "",
              objectif: "",
              porteur: "",
              echeance: "",
              kpi: "",
            }}
            blocs={tousBlocs.filter(Boolean)}
            lieux={tousLieux}
            avecTaches
            onSave={creer}
            onCancel={() => setNouveau(false)}
          />
        </div>
      ) : null}

      {/* Filtres */}
      <div className="sticky top-[56px] z-20 -mx-4 mt-4 bg-ground/95 px-4 py-2 backdrop-blur">
        <div className="flex flex-wrap items-center gap-2">
          {blocs.length > 1
            ? blocs.map((b) => (
                <Chip
                  key={b}
                  on={bloc === b}
                  onClick={() => {
                    setBloc((x) => (x === b ? null : b));
                    setLieu(null);
                  }}
                >
                  {nomBloc(b)}
                </Chip>
              ))
            : null}
          {blocs.length > 1 ? <span className="mx-1 h-6 w-px bg-border" /> : null}
          {lieux.map((l) => (
            <Chip key={l} on={lieu === l} onClick={() => setLieu((x) => (x === l ? null : l))}>
              {l}
            </Chip>
          ))}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <label className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              value={texte}
              onChange={(e) => setTexte(e.target.value)}
              placeholder="Chercher un objectif, une tâche, un blocage…"
              aria-label="Chercher"
              className="min-h-[44px] w-full rounded-xl border border-input bg-card pr-3 pl-9 text-sm"
            />
          </label>
          {meteoF ? (
            <Chip on onClick={() => setMeteoF(null)}>
              {METEO_FILTRE[meteoF]} <X className="size-3.5" />
            </Chip>
          ) : null}
          {filtre ? (
            <button
              type="button"
              onClick={effacer}
              className="min-h-[44px] rounded-xl px-3 text-sm font-bold text-forest hover:bg-forest-soft"
            >
              Tout afficher
            </button>
          ) : null}
          <button
            type="button"
            onClick={() =>
              setOuverts(tousOuverts ? new Set() : new Set(visibles.map(({ o }) => o.id)))
            }
            className="min-h-[44px] rounded-xl border border-input bg-card px-3 text-sm font-bold"
          >
            {tousOuverts ? "Tout replier" : "Tout déplier"}
          </button>
        </div>
      </div>

      <p className="mt-2 text-sm text-muted-foreground" aria-live="polite">
        {visibles.length} objectif{visibles.length > 1 ? "s" : ""} affiché
        {visibles.length > 1 ? "s" : ""}
        {filtre ? ` sur ${objectifs.length}` : ""} · les plus urgents d'abord
      </p>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        {visibles.map(({ o }, i) => (
          <CarteObjectif
            key={o.id}
            o={o}
            delay={i * 0.06}
            ouvert={ouverts.has(o.id)}
            onToggle={() => basculer(o.id)}
            modifier={modifier}
            onChange={onChange}
            surligne={statutF}
            blocs={tousBlocs.filter(Boolean)}
            lieux={tousLieux}
          />
        ))}
      </div>
      {visibles.length === 0 ? (
        <p className="mt-3 rounded-2xl border border-dashed border-border bg-card p-5 text-muted-foreground">
          Aucun objectif ne correspond à ces filtres.
        </p>
      ) : null}
    </section>
  );
}

function Chip({
  on,
  onClick,
  children,
}: {
  on: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={cn(
        "inline-flex min-h-[40px] items-center gap-1 rounded-full border px-3.5 text-sm font-bold whitespace-nowrap transition",
        on ? "border-forest bg-forest text-white" : "border-input bg-card hover:border-forest",
      )}
    >
      {children}
    </button>
  );
}

/** Barre empilée terminées / en cours / non démarrées. */
function BarreStatuts({ objectifs, className }: { objectifs: ObjectifBu[]; className?: string }) {
  const c = comptesTaches(objectifs);
  return (
    <div
      className={cn("flex w-full overflow-hidden rounded-full bg-muted", className)}
      role="img"
      aria-label={`${c.terminee} terminées, ${c.en_cours} en cours, ${c.non_demarree} non démarrées`}
    >
      {(["terminee", "en_cours", "non_demarree"] as const).map((k) =>
        c[k] ? (
          <span
            key={k}
            className={cn("h-full transition-[width] duration-700", STATUT_BAR[k])}
            style={{ width: `${(c[k] / c.total) * 100}%` }}
          />
        ) : null,
      )}
    </div>
  );
}

function CarteObjectif({
  o,
  delay,
  ouvert,
  onToggle,
  modifier,
  onChange,
  surligne,
  blocs,
  lieux,
}: {
  o: ObjectifBu;
  delay: number;
  ouvert: boolean;
  onToggle: () => void;
  modifier: boolean;
  onChange: () => Promise<void>;
  surligne: StatutTache | "blocage" | null;
  blocs: string[];
  lieux: string[];
}) {
  const [edition, setEdition] = useState(false);
  const [ajout, setAjout] = useState(false);
  const [busy, setBusy] = useState(false);
  const w = meteoObjectif(o);
  const bloque = o.taches.filter((t) => t.blocage && t.statut !== "terminee").length;
  const echeances =
    o.echeance_objectif && o.echeance_action && o.echeance_objectif !== o.echeance_action
      ? `Objectif ${dateLongue(o.echeance_objectif)} · action ${dateLongue(o.echeance_action)}`
      : dateLongue(o.echeance);
  return (
    <article
      className={cn(
        "self-start overflow-hidden rounded-2xl border bg-card transition",
        ouvert ? "border-forest shadow-md" : "border-border hover:border-forest/60",
      )}
      data-testid="objectif"
      id={`objectif-${o.id}`}
    >
      <span className={cn("block h-1.5", DOT[w.k])} />
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={ouvert}
        className="flex w-full items-start gap-4 p-4 text-left"
      >
        <MeteoBadge meteo={w} size={52} delay={delay} />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-1.5">
            <span className="rounded-full bg-forest-soft px-2 py-0.5 text-[11px] font-extrabold tracking-wide text-forest uppercase">
              {o.lieu}
            </span>
            {o.porteur ? (
              <span className="text-xs font-bold text-muted-foreground">Porteur : {o.porteur}</span>
            ) : null}
          </span>
          <span className="mt-1 block text-[17px] leading-snug font-extrabold">{o.objectif}</span>
          <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-bold text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <CalendarClock className="size-3.5" /> {echeances}
            </span>
            {o.kpi ? (
              <span className="inline-flex items-center gap-1">
                <Target className="size-3.5" /> KPI : {o.kpi}
              </span>
            ) : null}
            {bloque ? (
              <span className="inline-flex items-center gap-1 text-wx-warn">
                <AlertTriangle className="size-3.5" /> {bloque} blocage{bloque > 1 ? "s" : ""}
              </span>
            ) : null}
          </span>
          <span className={cn("mt-1.5 block text-sm font-semibold", METEO_TEXT[w.k])}>
            {w.phrase}
          </span>
          <span className="mt-2 flex items-center gap-2">
            <BarreStatuts objectifs={[o]} className="h-2 max-w-[220px]" />
            <span className="text-xs font-extrabold whitespace-nowrap">
              {w.faites}/{w.total} réalisées
            </span>
          </span>
        </span>
        <ChevronDown
          className={cn(
            "mt-1 size-5 flex-none text-muted-foreground transition-transform",
            ouvert && "rotate-180",
          )}
        />
      </button>
      {ouvert && edition ? (
        <div className="border-t border-border p-3">
          <FormObjectif
            titre="Modifier l'objectif"
            initial={{
              bloc: o.bloc,
              lieu: o.lieu,
              objectif: o.objectif,
              porteur: o.porteur,
              echeance: o.echeance ?? "",
              kpi: o.kpi ?? "",
            }}
            blocs={blocs}
            lieux={lieux}
            onSave={async (f) => {
              await suiviApi.buEnregistrerObjectif("", o.id, f);
              await onChange();
              setEdition(false);
            }}
            onCancel={() => setEdition(false)}
          />
        </div>
      ) : null}
      {ouvert ? (
        <ul className="flex flex-col divide-y divide-border border-t border-border px-4">
          {o.taches.map((t) => (
            <LigneTache
              key={t.id}
              t={t}
              modifier={modifier}
              onChange={onChange}
              surligne={
                surligne === "blocage"
                  ? !!t.blocage && t.statut !== "terminee"
                  : surligne === t.statut
              }
            />
          ))}
          {o.taches.length === 0 ? (
            <li className="py-3 text-sm text-muted-foreground">
              Aucune tâche critique pour l'instant.
            </li>
          ) : null}
          {modifier ? (
            <li className="py-3">
              {ajout ? (
                <FormTache
                  libelle="Nouvelle tâche critique"
                  initial={{ ...TACHE_VIDE, porteur: o.porteur }}
                  onSave={async (f) => {
                    await suiviApi.buEnregistrerTache(o.id, null, f);
                    await onChange();
                    setAjout(false);
                  }}
                  onCancel={() => setAjout(false)}
                />
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAjout(true)}
                    className="inline-flex min-h-[44px] items-center gap-1 rounded-xl bg-forest-soft px-3 text-sm font-bold text-forest hover:bg-forest hover:text-white"
                  >
                    <Plus className="size-4" /> Ajouter une tâche
                  </button>
                  {!edition ? (
                    <button
                      type="button"
                      onClick={() => setEdition(true)}
                      className="inline-flex min-h-[44px] items-center gap-1 rounded-xl px-3 text-sm font-bold text-forest hover:bg-forest-soft"
                    >
                      <Pencil className="size-4" /> Modifier l'objectif
                    </button>
                  ) : null}
                  <span className="flex-1" />
                  <BoutonRetirer
                    label="Retirer l'objectif"
                    busy={busy}
                    onConfirm={() => {
                      setBusy(true);
                      void suiviApi
                        .buSupprimerObjectif(o.id)
                        .then(onChange)
                        .finally(() => setBusy(false));
                    }}
                  />
                </div>
              )}
            </li>
          ) : null}
        </ul>
      ) : null}
    </article>
  );
}

const DOT: Record<MeteoCle, string> = {
  vert: "bg-wx-ok",
  orange: "bg-wx-warn",
  rouge: "bg-wx-bad",
  gris: "bg-wx-gray/40",
};

function LigneTache({
  t,
  modifier,
  onChange,
  surligne,
}: {
  t: TacheBu;
  modifier: boolean;
  onChange: () => Promise<void>;
  surligne: boolean;
}) {
  const [edit, setEdit] = useState(false);
  const jour = new Date().toISOString().slice(0, 10);
  const enRetard = !!t.echeance && t.statut !== "terminee" && t.echeance < jour;

  return (
    <li className={cn("-mx-4 px-4 py-3", surligne && "bg-honey-soft/60")} data-testid="tache-bu">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span
          className={cn(
            "rounded-full border px-2.5 py-0.5 text-xs font-extrabold whitespace-nowrap",
            STATUT_CHIP[t.statut],
          )}
        >
          {STATUT_LABEL[t.statut]}
        </span>
        <span
          className={cn(
            "min-w-0 flex-1 font-semibold",
            t.statut === "terminee" && "text-muted-foreground line-through decoration-wx-ok/60",
          )}
        >
          {t.nom}
        </span>
        {t.echeance ? (
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-extrabold",
              enRetard ? "bg-wx-bad-bg text-wx-bad" : "bg-muted text-muted-foreground",
            )}
          >
            <CalendarClock className="size-3" /> {dateLongue(t.echeance)}
          </span>
        ) : null}
        {t.priorite ? (
          <span className="rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-extrabold text-muted-foreground">
            {t.priorite.replace(/^Priorité\s*/i, "P")}
          </span>
        ) : null}
        {t.porteur ? (
          <span className="text-xs font-bold text-muted-foreground">{t.porteur}</span>
        ) : null}
        {modifier && !edit ? (
          <button
            type="button"
            onClick={() => setEdit(true)}
            className="inline-flex min-h-[44px] items-center gap-1 rounded-xl px-2 text-sm font-bold text-forest hover:bg-forest-soft"
            aria-label={`Mettre à jour : ${t.nom}`}
          >
            <Pencil className="size-4" /> Mettre à jour
          </button>
        ) : null}
      </div>
      {t.blocage && !edit ? (
        <p className="mt-1.5 flex items-start gap-1.5 rounded-lg bg-wx-warn-bg px-2.5 py-1.5 text-sm font-semibold text-wx-warn">
          <AlertTriangle className="mt-0.5 size-4 flex-none" /> {t.blocage}
        </p>
      ) : null}
      {t.maj_le && !edit ? (
        <p className="mt-1 text-xs text-muted-foreground">
          Mis à jour le {fmtDay(t.maj_le.slice(0, 10))}
          {t.maj_par ? ` par ${t.maj_par}` : ""}
        </p>
      ) : null}
      {edit ? (
        <FormTache
          libelle="Mettre à jour la tâche"
          initial={{
            nom: t.nom,
            porteur: t.porteur,
            priorite: t.priorite,
            echeance: t.echeance ?? "",
            statut: t.statut,
            blocage: t.blocage ?? "",
          }}
          onSave={async (f) => {
            await suiviApi.buEnregistrerTache(null, t.id, f);
            await onChange();
            setEdit(false);
          }}
          onCancel={() => setEdit(false)}
          onDelete={async () => {
            await suiviApi.buSupprimerTache(t.id);
            await onChange();
          }}
        />
      ) : null}
    </li>
  );
}

/** Prochains délais : retards d'abord, puis les 4 suivants ; un clic ouvre l'objectif. */
function PanneauDelais({ delais, onOpen }: { delais: Delai[]; onOpen: (id: string) => void }) {
  const retards = delais.filter((d) => d.enRetard);
  const avenir = delais.filter((d) => !d.enRetard).slice(0, 4);
  const lignes = [...retards.slice(-3).reverse(), ...avenir];
  return (
    <div className="rounded-3xl border border-border bg-card p-4" data-testid="prochains-delais">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="flex items-center gap-1.5 font-extrabold">
          <CalendarClock className="size-5 text-forest" /> Délais
        </p>
        <p className="text-xs font-bold text-muted-foreground">
          {retards.length ? (
            <span className="text-wx-bad">
              {retards.length} dépassé{retards.length > 1 ? "s" : ""}
            </span>
          ) : (
            "Aucun délai dépassé"
          )}
          {" · "}
          {delais.length - retards.length} à venir
        </p>
      </div>
      {lignes.length ? (
        <ul className="mt-2 flex flex-col gap-1">
          {lignes.map((d, i) => (
            <li key={`${d.objectifId}-${d.type}-${i}`}>
              <button
                type="button"
                onClick={() => onOpen(d.objectifId)}
                className="flex min-h-[40px] w-full items-center gap-3 rounded-xl px-2 text-left hover:bg-forest-soft"
              >
                <span
                  className={cn(
                    "w-[92px] flex-none rounded-lg px-2 py-1 text-center text-xs font-extrabold",
                    d.enRetard ? "bg-wx-bad-bg text-wx-bad" : "bg-forest-soft text-forest",
                  )}
                >
                  {dateLongue(d.date)}
                </span>
                <span className="flex min-w-0 flex-1 items-center gap-1.5 text-sm font-semibold">
                  {d.type === "objectif" ? (
                    <Target className="size-4 flex-none text-forest" aria-label="Objectif" />
                  ) : null}
                  <span className="truncate">{d.libelle}</span>
                </span>
                <span className="hidden text-xs font-bold text-muted-foreground sm:block">
                  {d.lieu}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-muted-foreground">Aucun délai fixé.</p>
      )}
    </div>
  );
}
