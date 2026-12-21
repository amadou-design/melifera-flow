import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronRight, UserRound } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { MeteoScene, METEO_TEXT } from "@/components/suivi/Meteo";
import { BadgeNiveau, SceneNiveau, texteNiveau } from "@/components/suivi/ProductionUi";
import { RequireSuivi, SuiviShell } from "@/components/suivi/SuiviShell";
import { suiviApi } from "@/lib/suivi/api";
import { useSuiviAuth } from "@/lib/suivi/auth";
import { BU_ROLES, chantiersDeBu, texteCompte, type Bu } from "@/lib/suivi/bu";
import { isoDay } from "@/lib/suivi/dates";
import {
  libelleTrimestre,
  meteoTrimestre,
  NIVEAU_PROD_LABEL,
  trimestreCourant,
  type MeteoTrimestre,
} from "@/lib/suivi/production";
import { useChantiers } from "@/lib/suivi/use-chantiers";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/suivi/bu/")({
  head: () => ({
    meta: [
      { title: "Vue d'ensemble des BU — MELIFERA Suivi Projets" },
      {
        name: "description",
        content: "Production, Immobilier, Valorisation et dev, MFlow : l'état de chaque BU.",
      },
      { property: "og:title", content: "Vue d'ensemble des BU — MELIFERA Suivi Projets" },
      { property: "og:description", content: "L'état de chaque BU de Melifera." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <RequireSuivi role={BU_ROLES}>
      <VueBu />
    </RequireSuivi>
  ),
});

function VueBu() {
  const { moi } = useSuiviAuth();
  const [bus, setBus] = useState<Bu[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [prod, setProd] = useState<MeteoTrimestre | null>(null);
  const { chantiers } = useChantiers();
  const courant = trimestreCourant(isoDay());

  useEffect(() => {
    let alive = true;
    suiviApi
      .vueBu()
      .then((b) => alive && setBus(b))
      .catch((e: unknown) => alive && setErr(e instanceof Error ? e.message : String(e)));
    suiviApi
      .production(courant.annee)
      .then((v) => alive && setProd(meteoTrimestre(v, courant.trimestre)))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [courant.annee, courant.trimestre]);

  const prenom = moi?.nom.split(/\s+/)[0] ?? "";

  return (
    <SuiviShell>
      <p className="text-xs font-bold tracking-wider text-muted-foreground uppercase">
        Groupe Melifera
      </p>
      <h1 className="text-[30px] font-extrabold md:text-[34px]">Vue d'ensemble des BU</h1>
      <p className="mt-1 text-muted-foreground">
        {prenom ? `Bonjour ${prenom}. ` : ""}Touchez une BU pour voir son détail.
      </p>

      {err ? (
        <p className="mt-5 rounded-2xl border border-border bg-card p-6">
          Impossible de charger les BU : {err}
        </p>
      ) : !bus ? (
        <p className="mt-5 text-muted-foreground">Chargement…</p>
      ) : (
        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2" data-testid="cartes-bu">
          {bus.map((bu, i) =>
            bu.id === "production" ? (
              <CarteProduction key={bu.id} bu={bu} meteo={prod} trimestre={courant} />
            ) : (
              <CarteBu
                key={bu.id}
                bu={bu}
                resume={chantiers ? chantiersDeBu(bu, chantiers) : null}
                delay={i * 0.15}
              />
            ),
          )}
        </div>
      )}
    </SuiviShell>
  );
}

function Responsable({ bu }: { bu: Bu }) {
  const r = bu.responsable;
  return (
    <span className="flex flex-wrap items-center gap-x-1.5 text-sm text-muted-foreground">
      <UserRound className="size-4 flex-none" />
      {r ? (
        <>
          <b className="text-ink">{r.nom}</b>
          {!r.compte_actif ? <span>· compte pas encore activé</span> : null}
        </>
      ) : (
        "Responsable à désigner"
      )}
    </span>
  );
}

const CARTE =
  "group flex min-w-0 flex-col gap-3 rounded-3xl border border-border bg-card p-5 transition hover:border-forest hover:shadow-md md:p-6";

function CarteProduction({
  bu,
  meteo,
  trimestre,
}: {
  bu: Bu;
  meteo: MeteoTrimestre | null;
  trimestre: { annee: number; trimestre: number };
}) {
  return (
    <Link to="/suivi/production" className={CARTE} data-testid="bu-production">
      <div className="flex items-start gap-4">
        {meteo ? <SceneNiveau niveau={meteo.niveau} size={72} /> : <span className="size-[72px]" />}
        <div className="min-w-0 flex-1">
          <h2 className="text-[22px] leading-tight font-extrabold">{bu.nom}</h2>
          <Responsable bu={bu} />
          {meteo ? (
            <p className={cn("mt-1 text-lg font-extrabold", texteNiveau(meteo.niveau))}>
              {NIVEAU_PROD_LABEL[meteo.niveau]}
            </p>
          ) : null}
        </div>
        <ChevronRight className="mt-1 size-6 flex-none text-muted-foreground group-hover:text-forest" />
      </div>
      <p className="text-sm">{bu.description}</p>
      {meteo ? (
        <div className="flex flex-wrap gap-1.5">
          {meteo.produits
            .filter((p) => p.niveau !== "sans_objectif")
            .map((p) => (
              <span key={p.produit.id} className="flex items-center gap-1 text-xs font-bold">
                {p.produit.nom} <BadgeNiveau niveau={p.niveau} score={p.score} />
              </span>
            ))}
        </div>
      ) : null}
      <p className="text-xs font-bold text-muted-foreground">
        Météo du {libelleTrimestre(trimestre.trimestre)} {trimestre.annee}
      </p>
    </Link>
  );
}

function CarteBu({
  bu,
  resume,
  delay,
}: {
  bu: Bu;
  resume: ReturnType<typeof chantiersDeBu> | null;
  delay: number;
}) {
  const pire = resume?.pire ?? null;
  const top = useMemo(() => resume?.chantiers.slice(0, 3) ?? [], [resume]);
  return (
    <Link to="/suivi/bu/$id" params={{ id: bu.id }} className={CARTE} data-testid={`bu-${bu.id}`}>
      <div className="flex items-start gap-4">
        {pire ? (
          <MeteoScene meteo={pire} size={72} delay={delay} />
        ) : (
          <span className="flex size-[72px] flex-none items-center justify-center rounded-full bg-muted text-2xl font-extrabold text-muted-foreground">
            {bu.nom.slice(0, 1)}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <h2 className="text-[22px] leading-tight font-extrabold">{bu.nom}</h2>
          <Responsable bu={bu} />
          {pire ? (
            <p className={cn("mt-1 text-lg font-extrabold", METEO_TEXT[pire.k])}>{pire.label}</p>
          ) : null}
        </div>
        <ChevronRight className="mt-1 size-6 flex-none text-muted-foreground group-hover:text-forest" />
      </div>
      <p className="text-sm">{bu.description}</p>
      {top.length ? (
        <ul className="flex flex-col gap-1 text-sm">
          {top.map(({ c, w }) => (
            <li key={c.id} className="flex items-center gap-2">
              <span className={cn("size-2.5 flex-none rounded-full", DOT[w.k])} />
              <span className="truncate font-semibold">{c.nom}</span>
              <span className={cn("ml-auto text-xs font-bold whitespace-nowrap", METEO_TEXT[w.k])}>
                {w.label}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="text-xs font-bold text-muted-foreground">
        {resume ? texteCompte(resume) : "Chargement des chantiers…"}
      </p>
    </Link>
  );
}

const DOT = {
  vert: "bg-wx-ok",
  orange: "bg-wx-warn",
  rouge: "bg-wx-bad",
  gris: "bg-wx-gray",
} as const;
