// Scènes météo animées : soleil qui rayonne, nuages qui défilent, pluie et
// orage vivants, brume qui ondule. Couleurs reprises du logo (vert forêt,
// crème, miel). Les animations s'arrêtent si « réduire les animations » est actif.
import { useId } from "react";

import type { Meteo, MeteoCle, Scene } from "@/lib/suivi/meteo";
import { cn } from "@/lib/utils";

/** Nuage dessiné dans une boîte d'environ 40 × 22. */
const CLOUD = "M9 24H33A8 8 0 0 0 34.5 8.2A11 11 0 0 0 14 7A8.5 8.5 0 0 0 9 24Z";

function rays(cx: number, cy: number, r1: number, r2: number, n: number, phase = 0): string {
  let o = "";
  for (let i = 0; i < n; i++) {
    const a = phase + (i * 2 * Math.PI) / n;
    o += `M${(cx + r1 * Math.cos(a)).toFixed(1)} ${(cy + r1 * Math.sin(a)).toFixed(1)}L${(cx + r2 * Math.cos(a)).toFixed(1)} ${(cy + r2 * Math.sin(a)).toFixed(1)}`;
  }
  return o;
}

/** Ciel en dégradé, du haut vers le bas. */
const SKY: Record<Scene, [string, string]> = {
  soleil: ["#FFE7A8", "#FFF6E0"],
  couvert: ["#FCE3B4", "#F4EEDC"],
  pluie: ["#B9CCD9", "#E3ECF1"],
  orage: ["#3E4D5A", "#7D8B96"],
  brume: ["#DCE3DD", "#F1F2EC"],
};

function Soleil({
  id,
  cx = 32,
  cy = 32,
  r = 11,
}: {
  id: string;
  cx?: number;
  cy?: number;
  r?: number;
}) {
  return (
    <g>
      <circle
        className="a-halo"
        cx={cx}
        cy={cy}
        r={r + 3}
        fill="#FFD36B"
        opacity="0.5"
        style={{ transformOrigin: `${cx}px ${cy}px` }}
      />
      <circle
        className="a-halo h2"
        cx={cx}
        cy={cy}
        r={r + 3}
        fill="#FFD36B"
        opacity="0.5"
        style={{ transformOrigin: `${cx}px ${cy}px` }}
      />
      <g className="a-spin" style={{ transformOrigin: `${cx}px ${cy}px` }}>
        <path
          d={rays(cx, cy, r + 3.5, r + 10, 8)}
          stroke="#F0A51C"
          strokeWidth="3.4"
          strokeLinecap="round"
        />
        <path
          className="a-twinkle"
          d={rays(cx, cy, r + 4, r + 7.5, 8, Math.PI / 8)}
          stroke="#F7C34B"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
      </g>
      <g className="a-pulse" style={{ transformOrigin: `${cx}px ${cy}px` }}>
        <circle cx={cx} cy={cy} r={r} fill={`url(#${id}-sun)`} stroke="#D98A0B" strokeWidth="1.6" />
        <circle cx={cx - r * 0.35} cy={cy - r * 0.38} r={r * 0.32} fill="#FFF3C4" opacity="0.75" />
      </g>
    </g>
  );
}

function Nuage({
  x,
  y,
  s,
  fill,
  stroke,
  className,
}: {
  x: number;
  y: number;
  s: number;
  fill: string;
  stroke: string;
  className?: string;
}) {
  return (
    <g className={className}>
      <g transform={`translate(${x} ${y}) scale(${s})`}>
        <path d={CLOUD} fill={fill} stroke={stroke} strokeWidth={2 / s} strokeLinejoin="round" />
        <path
          d="M13 12A6 6 0 0 1 22 8"
          stroke="#FFFFFF"
          strokeOpacity="0.55"
          strokeWidth={2 / s}
          strokeLinecap="round"
        />
      </g>
    </g>
  );
}

function Pluie({
  n,
  x0,
  x1,
  y,
  color,
  lourde,
}: {
  n: number;
  x0: number;
  x1: number;
  y: number;
  color: string;
  lourde?: boolean;
}) {
  const gouttes = Array.from({ length: n }, (_, i) => {
    const x = x0 + ((x1 - x0) * i) / Math.max(n - 1, 1);
    return (
      <path
        key={i}
        className={cn("a-rain", lourde && "lourde")}
        style={{ animationDelay: `calc(var(--d, 0s) - ${((i * 0.37) % 1).toFixed(2)}s)` }}
        d={`M${x.toFixed(1)} ${y + (i % 2) * 3}l-2 6`}
        stroke={color}
        strokeWidth={lourde ? 2.4 : 2.2}
        strokeLinecap="round"
      />
    );
  });
  return <g>{gouttes}</g>;
}

function SceneArt({ scene, id }: { scene: Scene; id: string }) {
  switch (scene) {
    case "soleil":
      return (
        <>
          <circle className="a-spark" cx="12" cy="14" r="1.3" fill="#FFFFFF" />
          <circle className="a-spark s2" cx="52" cy="48" r="1.1" fill="#FFFFFF" />
          <circle className="a-spark s3" cx="50" cy="13" r="1" fill="#FFFFFF" />
          <Soleil id={id} />
        </>
      );
    case "couvert":
      return (
        <>
          <Nuage x={-10} y={6} s={0.55} fill="#FFFFFF" stroke="#E2D2AE" className="a-drift lent" />
          <Soleil id={id} cx={25} cy={25} r={9.5} />
          <Nuage x={18} y={27} s={1.05} fill="#FFFDF6" stroke="#C9A867" className="a-float" />
          <Nuage x={-14} y={40} s={0.6} fill="#FFFFFF" stroke="#D9C79F" className="a-drift" />
        </>
      );
    case "pluie":
      return (
        <>
          <Pluie n={7} x0={17} x1={47} y={36} color="#3F7CA8" />
          <ellipse
            className="a-splash"
            cx="22"
            cy="57"
            rx="4"
            ry="1.2"
            stroke="#3F7CA8"
            strokeWidth="1"
          />
          <ellipse
            className="a-splash s2"
            cx="40"
            cy="58"
            rx="4"
            ry="1.2"
            stroke="#3F7CA8"
            strokeWidth="1"
          />
          <Nuage x={-12} y={6} s={0.55} fill="#D5E0E8" stroke="#8FA5B5" className="a-drift lent" />
          <Nuage
            x={10}
            y={12}
            s={1.15}
            fill={`url(#${id}-rain)`}
            stroke="#5D7486"
            className="a-float"
          />
        </>
      );
    case "orage":
      return (
        <>
          <rect className="a-flash" width="64" height="64" fill="#FFF7D6" opacity="0" />
          <Pluie n={8} x0={12} x1={52} y={36} color="#B8C9D6" lourde />
          <Nuage x={-14} y={4} s={0.7} fill="#4A5864" stroke="#2A343C" className="a-drift" />
          <g className="a-bolt">
            <path
              d="M36 30L27 45H33L29.5 58L42 40H35.5L39 30Z"
              fill="#FFD23F"
              stroke="#C98A00"
              strokeWidth="1.3"
              strokeLinejoin="round"
              filter={`url(#${id}-glow)`}
            />
          </g>
          <Nuage
            x={9}
            y={8}
            s={1.2}
            fill={`url(#${id}-storm)`}
            stroke="#1F2830"
            className="a-float rapide"
          />
        </>
      );
    default:
      return (
        <>
          <g className="a-mist m1" fill="#C3CCC5">
            <rect x="4" y="18" width="40" height="6" rx="3" />
            <rect x="26" y="40" width="34" height="6" rx="3" />
          </g>
          <g className="a-mist m2" fill="#D8DED8">
            <rect x="16" y="29" width="42" height="6" rx="3" />
            <rect x="2" y="50" width="30" height="6" rx="3" />
          </g>
          <g className="a-mist m3" fill="#E9ECE6">
            <rect x="22" y="9" width="28" height="5" rx="2.5" />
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
  const id = `wx${useId().replace(/:/g, "")}`;
  const [haut, bas] = SKY[meteo.scene];
  return (
    <span
      className="wxs"
      style={{ width: size, height: size, ["--d" as string]: `${delay.toFixed(2)}s` }}
      role="img"
      aria-label={`Météo : ${meteo.label}`}
      data-meteo={meteo.k}
      data-scene={meteo.scene}
    >
      <svg viewBox="0 0 64 64" width={size} height={size} fill="none" aria-hidden="true">
        <defs>
          <clipPath id={`${id}-clip`}>
            <rect width="64" height="64" rx="19" />
          </clipPath>
          <linearGradient id={`${id}-sky`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={haut} />
            <stop offset="1" stopColor={bas} />
          </linearGradient>
          <radialGradient id={`${id}-sun`} cx="0.4" cy="0.35" r="0.75">
            <stop offset="0" stopColor="#FFE58A" />
            <stop offset="0.6" stopColor="#F9BE2E" />
            <stop offset="1" stopColor="#EE9A12" />
          </radialGradient>
          <linearGradient id={`${id}-rain`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#E3EBF1" />
            <stop offset="1" stopColor="#A9BCCB" />
          </linearGradient>
          <linearGradient id={`${id}-storm`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#6B7884" />
            <stop offset="1" stopColor="#36424D" />
          </linearGradient>
          <filter id={`${id}-glow`} x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="1.6" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        <g clipPath={`url(#${id}-clip)`}>
          <rect width="64" height="64" fill={`url(#${id}-sky)`} />
          <SceneArt scene={meteo.scene} id={id} />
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
