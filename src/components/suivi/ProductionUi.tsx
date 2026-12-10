// Éléments partagés des écrans Production (objectifs et météo du trimestre).
import { Link } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { METEO_CHIP, METEO_TEXT, MeteoScene } from "@/components/suivi/Meteo";
import {
  cleDeNiveau,
  fmtPct,
  fmtQte,
  meteoDeNiveauProd,
  type NiveauProd,
} from "@/lib/suivi/production";
import { cn } from "@/lib/utils";

type Cible = "/suivi/production" | "/suivi/production/objectifs";

/** Choix de l'année (flèches) et du trimestre (pastilles). */
export function ChoixPeriode({
  to,
  annee,
  trimestre,
  courant,
}: {
  to: Cible;
  annee: number;
  trimestre?: number;
  courant: { annee: number; trimestre: number };
}) {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <div className="flex items-center rounded-full border border-border bg-card">
        <Link
          to={to}
          search={{ annee: annee - 1, ...(trimestre !== undefined ? { t: trimestre } : {}) }}
          className="flex size-11 items-center justify-center rounded-full hover:bg-muted"
          aria-label="Année précédente"
        >
          <ChevronLeft className="size-5" />
        </Link>
        <span className="min-w-[56px] text-center text-lg font-extrabold">{annee}</span>
        <Link
          to={to}
          search={{ annee: annee + 1, ...(trimestre !== undefined ? { t: trimestre } : {}) }}
          className="flex size-11 items-center justify-center rounded-full hover:bg-muted"
          aria-label="Année suivante"
        >
          <ChevronRight className="size-5" />
        </Link>
      </div>
      {trimestre !== undefined ? (
        <div className="flex flex-wrap gap-2">
          {[1, 2, 3, 4, 0].map((t) => (
            <Link
              key={t}
              to={to}
              search={{ annee, t }}
              className={cn(
                "flex min-h-[44px] items-center rounded-full border px-3.5 text-sm font-bold sm:px-4",
                t === trimestre ? "border-forest bg-forest text-white" : "border-border bg-card",
              )}
            >
              {t === 0 ? "Année" : `T${t}`}
              {annee === courant.annee && t === courant.trimestre ? (
                <span className="ml-1.5 text-[11px] font-semibold opacity-80">
                  <span className="hidden sm:inline">en cours</span>
                  <span className="sm:hidden" aria-label="en cours">
                    •
                  </span>
                </span>
              ) : null}
            </Link>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function BadgeNiveau({ niveau, score }: { niveau: NiveauProd; score?: number | null }) {
  const k = cleDeNiveau(niveau);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-extrabold whitespace-nowrap",
        METEO_CHIP[k],
      )}
    >
      {meteoDeNiveauProd(niveau).label}
      {score !== undefined && score !== null ? ` · ${fmtPct(score)}` : ""}
    </span>
  );
}

export function SceneNiveau({
  niveau,
  size = 56,
  delay = 0,
}: {
  niveau: NiveauProd;
  size?: number;
  delay?: number;
}) {
  return <MeteoScene meteo={meteoDeNiveauProd(niveau)} size={size} delay={delay} />;
}

export function texteNiveau(niveau: NiveauProd): string {
  return METEO_TEXT[cleDeNiveau(niveau)];
}

/** Barre réalisé / objectif avec un repère à l'attendu à date. */
export function BarreObjectif({
  objectif,
  attendu,
  realise,
  niveau,
  unite,
}: {
  objectif: number;
  attendu: number;
  realise: number;
  niveau: NiveauProd;
  unite: string;
}) {
  const max = Math.max(objectif, realise, 1);
  const pct = (x: number) => `${Math.min(100, (x / max) * 100)}%`;
  const k = cleDeNiveau(niveau);
  const couleur =
    k === "vert"
      ? "bg-wx-ok"
      : k === "orange"
        ? "bg-wx-warn"
        : k === "rouge"
          ? "bg-wx-bad"
          : "bg-wx-gray";
  return (
    <div
      className="relative mt-2 h-3 overflow-visible rounded-full bg-muted"
      role="img"
      aria-label={`Réalisé ${fmtQte(realise, unite)} sur ${fmtQte(objectif, unite)}, attendu à date ${fmtQte(attendu, unite)}`}
    >
      <div className={cn("h-3 rounded-full", couleur)} style={{ width: pct(realise) }} />
      {attendu > 0 && attendu < objectif ? (
        <div
          className="absolute -top-1 h-5 w-[3px] rounded bg-ink"
          style={{ left: `calc(${pct(attendu)} - 1px)` }}
          title="Attendu à date"
        />
      ) : null}
    </div>
  );
}
