// Scènes météo animées, reprises de la maquette validée.
import { useId } from "react";

import type { Meteo, MeteoCle, Scene } from "@/lib/suivi/meteo";
import { cn } from "@/lib/utils";

const CLOUD = "M8 22H30A7 7 0 0 0 30 8A10 10 0 0 0 11 6.5A7.5 7.5 0 0 0 8 22Z";

function rays(cx: number, cy: number, r1: number, r2: number, n: number): string {
  let o = "";
  for (let i = 0; i < n; i++) {
    const a = (i * 2 * Math.PI) / n;
    o += `M${(cx + r1 * Math.cos(a)).toFixed(1)} ${(cy + r1 * Math.sin(a)).toFixed(1)}L${(cx + r2 * Math.cos(a)).toFixed(1)} ${(cy + r2 * Math.sin(a)).toFixed(1)}`;
  }
  return o;
}

const BG: Record<Scene, string> = {
  soleil: "#FDF0D2",
  couvert: "#FBEACB",
  pluie: "#E4ECF1",
  orage: "#DCE2E8",
  brume: "#ECEFEC",
};

function SceneArt({ scene }: { scene: Scene }) {
  switch (scene) {
    case "soleil":
      return (
        <>
          <circle className="a-glow" cx="32" cy="32" r="15" fill="#F7D27A" />
          <path
            className="a-rays"
            d={rays(32, 32, 15.5, 22, 8)}
            stroke="#E29A17"
            strokeWidth="3.4"
            strokeLinecap="round"
          />
          <circle cx="32" cy="32" r="10.5" fill="#F2B632" stroke="#D38E10" strokeWidth="2" />
        </>
      );
    case "couvert":
      return (
        <>
          <path
            className="a-sunhalf"
            d={rays(24, 26, 12.5, 17, 8)}
            stroke="#E29A17"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <circle cx="24" cy="26" r="9" fill="#F2B632" stroke="#D38E10" strokeWidth="2" />
          <g className="a-pass">
            <g transform="translate(17 25) scale(1.05)">
              <path
                d={CLOUD}
                fill="#F1CF94"
                stroke="#BD7A12"
                strokeWidth="2.1"
                strokeLinejoin="round"
              />
            </g>
          </g>
        </>
      );
    case "pluie":
      return (
        <>
          <g stroke="#5D86A6" strokeWidth="3" strokeLinecap="round">
            <path className="a-drop" d="M22 38v5" />
            <path className="a-drop d3" d="M30 39v5" />
            <path className="a-drop d2" d="M38 38v5" />
            <path className="a-drop d4" d="M46 39v5" />
          </g>
          <g className="a-bob">
            <g transform="translate(12 11) scale(1.08)">
              <path
                d={CLOUD}
                fill="#BCCAD4"
                stroke="#6C8396"
                strokeWidth="2.1"
                strokeLinejoin="round"
              />
            </g>
          </g>
        </>
      );
    case "orage":
      return (
        <>
          <g stroke="#7890A4" strokeWidth="2.6" strokeLinecap="round">
            <path className="a-drop" d="M17 38v5" />
            <path className="a-drop d3" d="M24 40v5" />
            <path className="a-drop d2" d="M44 39v5" />
            <path className="a-drop d4" d="M51 37v5" />
          </g>
          <path
            className="a-bolt"
            d="M35.5 33.5L28.5 45H33.5L30.5 55.5L40.5 41.5H35.5L38.5 33.5Z"
            fill="#F2B632"
            stroke="#B87F0C"
            strokeWidth="1.3"
            strokeLinejoin="round"
          />
          <g className="a-bob">
            <g transform="translate(11 8) scale(1.1)">
              <path
                d={CLOUD}
                fill="#55616C"
                stroke="#2D3841"
                strokeWidth="2.1"
                strokeLinejoin="round"
              />
            </g>
          </g>
        </>
      );
    default:
      return (
        <>
          <g className="a-mist1" fill="#BFC7C1">
            <rect x="9" y="20" width="34" height="7" rx="3.5" />
            <rect x="19" y="36" width="32" height="7" rx="3.5" />
          </g>
          <g className="a-mist2" fill="#D6DCD7" stroke="#B3BCB5" strokeWidth="1">
            <rect x="18" y="28" width="38" height="7" rx="3.5" />
            <rect x="8" y="44" width="28" height="7" rx="3.5" />
          </g>
        </>
      );
  }
}

export function MeteoScene({
  meteo,
  size = 56,
  delay = 0,
}: {
  meteo: Meteo;
  size?: number;
  delay?: number;
}) {
  const clip = useId().replace(/:/g, "");
  return (
    <span
      className="wxs"
      style={{ width: size, height: size, ["--d" as string]: `${delay.toFixed(2)}s` }}
      role="img"
      aria-label={`Météo : ${meteo.label}`}
      data-meteo={meteo.k}
    >
      <svg viewBox="0 0 64 64" width={size} height={size} fill="none" aria-hidden="true">
        <defs>
          <clipPath id={`wx${clip}`}>
            <rect width="64" height="64" rx="19" />
          </clipPath>
        </defs>
        <g clipPath={`url(#wx${clip})`}>
          <rect width="64" height="64" fill={BG[meteo.scene]} />
          <SceneArt scene={meteo.scene} />
        </g>
      </svg>
    </span>
  );
}

export const METEO_TEXT: Record<MeteoCle, string> = {
  vert: "text-wx-ok",
  orange: "text-wx-warn",
  rouge: "text-wx-bad",
  gris: "text-wx-gray",
};

export const METEO_CHIP: Record<MeteoCle, string> = {
  vert: "bg-wx-ok-bg text-wx-ok border-wx-ok/40",
  orange: "bg-wx-warn-bg text-wx-warn border-wx-warn/40",
  rouge: "bg-wx-bad-bg text-wx-bad border-wx-bad/40",
  gris: "bg-wx-gray-bg text-wx-gray border-wx-gray/40",
};

export function MeteoBadge({
  meteo,
  size = 56,
  delay = 0,
  className,
}: {
  meteo: Meteo;
  size?: number;
  delay?: number;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "flex max-w-[110px] flex-none flex-col items-center gap-1 text-center",
        className,
      )}
    >
      <MeteoScene meteo={meteo} size={size} delay={delay} />
      <span className={cn("text-[12.5px] leading-tight font-extrabold", METEO_TEXT[meteo.k])}>
        {meteo.label}
      </span>
    </span>
  );
}
