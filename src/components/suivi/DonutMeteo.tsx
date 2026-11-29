// Diagramme en cercle des météos : une part par couleur, cliquable,
// avec la météo animée en grand au centre.
import type { KeyboardEvent, ReactNode } from "react";

import type { MeteoCle } from "@/lib/suivi/meteo";
import { SEGMENT_LABEL, SEGMENTS } from "@/lib/suivi/meteo-chefs";
import { cn } from "@/lib/utils";

const STROKE: Record<MeteoCle, string> = {
  vert: "stroke-wx-ok",
  orange: "stroke-wx-warn",
  rouge: "stroke-wx-bad",
  gris: "stroke-wx-gray/35",
};

export function DonutMeteo({
  counts,
  size,
  epaisseur,
  centre,
  libelle,
  onSegment,
  testid,
}: {
  counts: Record<MeteoCle, number>;
  size: number;
  epaisseur: number;
  centre: ReactNode;
  libelle: string;
  onSegment: (k: MeteoCle) => void;
  testid?: string;
}) {
  const total = SEGMENTS.reduce((n, k) => n + counts[k], 0);
  const r = (size - epaisseur) / 2;
  const C = 2 * Math.PI * r;
  const parts = SEGMENTS.filter((k) => counts[k] > 0);
  const gap = parts.length > 1 ? Math.min(6, C * 0.012) : 0;
  let offset = 0;
  const key = (k: MeteoCle) => (e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onSegment(k);
    }
  };
  return (
    <div
      className="relative flex-none"
      style={{ width: size, height: size }}
      data-testid={testid}
      role="group"
      aria-label={libelle}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={epaisseur}
          className="stroke-muted"
        />
        {total > 0
          ? parts.map((k) => {
              const len = (counts[k] / total) * C;
              const dash = Math.max(len - gap, 1);
              const el = (
                <circle
                  key={k}
                  cx={size / 2}
                  cy={size / 2}
                  r={r}
                  fill="none"
                  strokeWidth={epaisseur}
                  strokeDasharray={`${dash} ${C - dash}`}
                  strokeDashoffset={-offset}
                  className={cn(
                    STROKE[k],
                    "cursor-pointer transition-[stroke-dasharray,stroke-dashoffset] duration-700 hover:opacity-85 focus:outline-none focus-visible:opacity-70",
                  )}
                  style={{ pointerEvents: "stroke" }}
                  role="link"
                  tabIndex={0}
                  aria-label={`${counts[k]} ${SEGMENT_LABEL[k].toLowerCase()} : ouvrir ces chantiers`}
                  onClick={() => onSegment(k)}
                  onKeyDown={key(k)}
                  data-testid={testid ? `${testid}-part-${k}` : undefined}
                />
              );
              offset += len;
              return el;
            })
          : null}
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
        <div className="pointer-events-auto flex flex-col items-center">{centre}</div>
      </div>
    </div>
  );
}
