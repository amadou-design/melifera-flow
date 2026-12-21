// Ouverture de l'application sans réseau : enregistre le service worker
// (public/sw.js) et lui demande de garder sur l'appareil les écrans du menu
// de la personne connectée. Seulement sur la version publiée (pas en dev).

const PAGES_TOUJOURS = ["/suivi/connexion"];
let demandees = "";

export function garderHorsLigne(pages: string[]): void {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
  if (!import.meta.env.PROD) return;
  const liste = [...new Set([...pages, ...PAGES_TOUJOURS])].filter((p) => p.startsWith("/suivi"));
  const cle = liste.join("|");
  if (cle === demandees || !navigator.onLine) return;
  demandees = cle;
  navigator.serviceWorker
    .register("/sw.js")
    .then(() => navigator.serviceWorker.ready)
    .then((reg) => reg.active?.postMessage({ type: "melifera:garder", pages: liste }))
    .catch(() => {
      demandees = "";
    });
}
