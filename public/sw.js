/*
 * Melifera Suivi : ouverture de l'application sans réseau.
 *
 * - Pages de /suivi : réseau d'abord ; hors réseau, la dernière version gardée
 *   sur l'appareil. Les pages du menu de la personne sont gardées dès la
 *   connexion (message « garder »), avec leurs fichiers.
 * - Fichiers de l'application (/assets, polices, images, maquette Étable 1) :
 *   gardés à la première lecture, servis depuis l'appareil ensuite.
 * - Données (Supabase, autre domaine) : jamais touchées ici. Les saisies hors
 *   réseau passent par la file d'attente de l'application.
 */
const VERSION = "melifera-hors-ligne-v1";
const PAGES = `${VERSION}-pages`;
const FICHIERS = `${VERSION}-fichiers`;

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const k of await caches.keys())
        if (k.startsWith("melifera-hors-ligne-") && k !== PAGES && k !== FICHIERS)
          await caches.delete(k);
      await self.clients.claim();
    })(),
  );
});

const estFichier = (url) =>
  url.pathname.startsWith("/assets/") ||
  url.pathname.startsWith("/etable-1/") ||
  url.pathname.startsWith("/brand/") ||
  /\.(?:js|mjs|css|woff2?|ttf|png|jpe?g|svg|webp|ico|json)$/.test(url.pathname);

const estPage = (url) => url.pathname === "/" || url.pathname.startsWith("/suivi");

const clePage = (url) => new URL(url.pathname, self.location.origin).href;

async function garderFichier(url) {
  const cache = await caches.open(FICHIERS);
  if (await cache.match(url)) return;
  const r = await fetch(url, { credentials: "same-origin" });
  if (r.ok) await cache.put(url, r);
}

/** Garde une page et les fichiers qu'elle annonce (scripts, styles, préchargements). */
async function garderPage(chemin) {
  const url = new URL(chemin, self.location.origin);
  const r = await fetch(url.href, { credentials: "same-origin" });
  if (!r.ok || !(r.headers.get("content-type") || "").includes("text/html")) return;
  const html = await r.clone().text();
  await (await caches.open(PAGES)).put(clePage(url), r);
  const liens = new Set();
  for (const m of html.matchAll(/(?:src|href)="(\/[^"#?]+(?:\?[^"#]*)?)"/g)) {
    const u = new URL(m[1], self.location.origin);
    if (estFichier(u)) liens.add(u.href);
  }
  await Promise.all([...liens].map((l) => garderFichier(l).catch(() => {})));
}

self.addEventListener("message", (event) => {
  const d = event.data;
  if (!d || d.type !== "melifera:garder" || !Array.isArray(d.pages)) return;
  event.waitUntil(
    (async () => {
      for (const p of d.pages.slice(0, 20))
        if (typeof p === "string" && p.startsWith("/")) await garderPage(p).catch(() => {});
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === "navigate") {
    if (!estPage(url)) return;
    event.respondWith(
      (async () => {
        const cache = await caches.open(PAGES);
        try {
          const r = await fetch(req);
          if (r.ok && (r.headers.get("content-type") || "").includes("text/html"))
            await cache.put(clePage(url), r.clone());
          return r;
        } catch (e) {
          const gardee = await cache.match(clePage(url));
          if (gardee) return gardee;
          const accueil = await cache.match(clePage(new URL("/suivi/elevage", url)));
          if (accueil) return accueil;
          throw e;
        }
      })(),
    );
    return;
  }

  if (estFichier(url)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(FICHIERS);
        const gardee = await cache.match(req, {
          ignoreSearch: url.pathname.startsWith("/etable-1/"),
        });
        // Fichiers versionnés (/assets) : jamais modifiés. Les autres sont
        // relus en arrière-plan pour rester à jour.
        if (gardee) {
          if (!url.pathname.startsWith("/assets/"))
            event.waitUntil(
              fetch(req)
                .then((r) => (r.ok ? cache.put(req, r) : undefined))
                .catch(() => {}),
            );
          return gardee;
        }
        const r = await fetch(req);
        if (r.ok) await cache.put(req, r.clone());
        return r;
      })(),
    );
  }
});
