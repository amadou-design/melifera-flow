// Plan animé de l'Étable 1 (kit « BI Melifera · Étable 1 »). La maquette est
// servie en fichiers statiques depuis public/etable-1 (même origine) et
// affichée dans un cadre. Elle montre les bovins présents du registre : la page
// lui envoie la liste (message « melifera:registre ») et la renvoie dès qu'elle
// change, la maquette se recharge alors avec le nouveau troupeau.
import { useNavigate } from "@tanstack/react-router";
import * as React from "react";

import type { Categorie } from "@/lib/suivi/elevage";

/** Bovin présent tel que la maquette l'affiche. */
export interface BovinEtable {
  id: string;
  boucle: string;
  categorie: Categorie;
  race?: string;
  lot_id: string | null;
  /** Nom de l'enclos au registre. */
  lot: string | null;
  /** Code de l'enclos au registre (« A01 », « P2 »… placent le bovin dans ce box ou ce parc). */
  lot_code?: string | null;
  poids: number | null;
  date_poids: string | null;
  poids_entree?: number | null;
  date_entree?: string | null;
}

type Etable1Props = {
  /** Bovins présents à montrer ; null tant que le registre se charge. */
  bovins: BovinEtable[] | null;
  /** Bouton « Ouvrir la fiche complète » (comptes qui voient les fiches). */
  fiche?: boolean;
  src?: string;
  height?: string | number;
  onZoneChange?: (zone: string) => void;
};

export default function Etable1({
  bovins,
  fiche = false,
  src = "/etable-1/index.html?v=6",
  height = "calc(100dvh - 80px)",
  onZoneChange,
}: Etable1Props) {
  const frame = React.useRef<HTMLIFrameElement>(null);
  const pret = React.useRef(false);
  const navigate = useNavigate();
  const url = fiche ? `${src}${src.includes("?") ? "&" : "?"}fiche=1` : src;

  const envoyer = React.useCallback(() => {
    const win = frame.current?.contentWindow;
    if (!win || !pret.current || !bovins) return;
    win.postMessage({ type: "melifera:registre", bovins }, window.location.origin);
  }, [bovins]);

  React.useEffect(() => {
    const recevoir = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== frame.current?.contentWindow) return;
      const msg = e.data;
      if (msg?.type === "melifera:pret") {
        pret.current = true;
        envoyer();
      } else if (msg?.type === "melifera:fiche" && fiche && typeof msg.id === "string") {
        void navigate({ to: "/suivi/elevage/animal/$id", params: { id: msg.id } });
      } else if (
        msg?.type === "melifera:selection" &&
        onZoneChange &&
        typeof msg.zone === "string" &&
        /^(?:[AB]0[1-7]|P[12]|P3[AB])$/.test(msg.zone)
      ) {
        onZoneChange(msg.zone);
      }
    };
    window.addEventListener("message", recevoir);
    return () => window.removeEventListener("message", recevoir);
  }, [envoyer, fiche, navigate, onZoneChange]);

  // Registre chargé ou modifié : on (r)envoie la liste. La maquette se
  // recharge d'elle-même si le troupeau a changé.
  React.useEffect(() => {
    envoyer();
  }, [envoyer]);

  return (
    <iframe
      ref={frame}
      title="Étable 1 · Melifera"
      src={url}
      allowFullScreen
      style={{ display: "block", width: "100%", border: 0, height, minHeight: 510 }}
    />
  );
}
