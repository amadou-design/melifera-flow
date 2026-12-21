// Plan animé de l'Étable 1 (kit « BI Melifera · Étable 1 »). La maquette
// est servie en fichiers statiques depuis public/etable-1 (même origine) et
// affichée dans un cadre. Données de démonstration : 98 bovins fictifs,
// déplacements simulés, registre non connecté.
import * as React from "react";

type Etable1Props = {
  /** Adaptez ce chemin si le site utilise un sous-répertoire. */
  src?: string;
  height?: string | number;
  onZoneChange?: (zone: string) => void;
};

export default function Etable1({
  src = "/etable-1/index.html",
  height = "calc(100dvh - 80px)",
  onZoneChange,
}: Etable1Props) {
  const frame = React.useRef<HTMLIFrameElement>(null);
  React.useEffect(() => {
    if (!onZoneChange) return;
    const select = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== frame.current?.contentWindow) return;
      const msg = e.data;
      if (
        msg?.type === "melifera:selection" &&
        typeof msg.zone === "string" &&
        /^(?:[AB]0[1-7]|P[12]|P3[AB])$/.test(msg.zone)
      )
        onZoneChange(msg.zone);
    };
    window.addEventListener("message", select);
    return () => window.removeEventListener("message", select);
  }, [onZoneChange]);
  return (
    <iframe
      ref={frame}
      title="Étable 1 · Melifera"
      src={src}
      allowFullScreen
      style={{ display: "block", width: "100%", border: 0, height, minHeight: 510 }}
    />
  );
}
