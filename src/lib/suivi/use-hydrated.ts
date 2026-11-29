import { useEffect, useState } from "react";

/**
 * Vrai une fois l'application active dans le navigateur. Les boutons
 * d'envoi restent inactifs avant, pour qu'un appui trop rapide sur une
 * tablette lente ne soumette pas le formulaire sans passer par l'application.
 */
export function useHydrated(): boolean {
  const [h, setH] = useState(false);
  useEffect(() => setH(true), []);
  return h;
}
