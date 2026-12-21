/**
 * Tablette sans réseau : l'application s'ouvre (service worker, version
 * publiée seulement), même avec un jeton expiré ; pesée avec photo et récolte
 * gardées sur l'appareil puis envoyées seules au retour du réseau.
 *
 * Prérequis : base locale réinitialisée (tests/db/reset.sh), doublure
 * Supabase sur 127.0.0.1:54321, version publiée servie sur 127.0.0.1:4173 :
 *   NITRO_PRESET=node_server VITE_SUPABASE_URL=http://127.0.0.1:54321 \
 *     VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_test_local npx vite build
 *   PORT=4173 HOST=127.0.0.1 node .output/server/index.mjs
 *   node tests/e2e/hors-reseau.cjs
 */
const { chromium, devices } = require("playwright");
const { execFileSync } = require("node:child_process");

const APP = process.env.APP_URL ?? "http://127.0.0.1:4173";
const SHOTS = process.env.SHOTS_DIR ?? "/tmp/claude-0/shots/hors-reseau";
const PHOTO = process.env.PHOTO ?? "/tmp/photo/boeuf.jpg";
const PG = ["-h", "/var/tmp/pgsuivi", "-p", "54329", "-U", "postgres", "-d", "suivi_test"];
const results = [];
const db = (q) => execFileSync("psql", [...PG, "-tAc", q]).toString().trim();
const dbFile = (f) => execFileSync("psql", [...PG, "-v", "ON_ERROR_STOP=1", "-q", "-1", "-f", f]).toString();
function check(name, cond, detail = "") {
  results.push({ name, ok: Boolean(cond), detail });
  console.log(`${cond ? "✔" : "✘"} ${name}${detail ? ` — ${detail}` : ""}`);
}
const shot = (page, name) => page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });

(async () => {
  execFileSync("mkdir", ["-p", SHOTS]);
  dbFile("supabase/seed/suivi_test_elevage.sql");
  const T = "e7e1e7e1-0000-4000-8000-0000000000aa";
  db(`insert into auth.users (id, email, encrypted_password, email_confirmed_at)
      values ('${T}', 'tablette@demo.melifera.test', crypt('Pilote-2026!', gen_salt('bf')), now()) on conflict do nothing`);
  db(`insert into suivi_profils (id, nom, fonction) values ('${T}', 'Tablette élevage', 'Saisie des ouvriers') on conflict do nothing`);
  db(`insert into suivi_roles (user_id, role) values ('${T}', 'ouvrier') on conflict do nothing`);
  db(`insert into suivi_affectations (user_id, site_id) select '${T}', id from suivi_sites where code = 'FERME' on conflict do nothing`);
  const pesees0 = Number(db(`select count(*) from suivi_pesees`));
  const prod0 = Number(db(`select count(*) from suivi_production`));

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices["iPad (gen 7)"], serviceWorkers: "allow" });
  const tab = await ctx.newPage();
  await tab.goto(`${APP}/suivi/connexion`);
  await tab.waitForSelector("button[type=submit]:not([disabled])");
  await tab.fill("#email", "tablette@demo.melifera.test");
  await tab.fill("#password", "Pilote-2026!");
  await tab.click("button[type=submit]");
  await tab.waitForURL(/\/suivi\/elevage/, { timeout: 15000 });
  await tab.waitForSelector("text=Donner l'aliment");
  // Les écrans du menu sont gardés sur la tablette.
  let pages = [];
  for (let i = 0; i < 40; i++) {
    pages = await tab.evaluate(async () => {
      const k = (await caches.keys()).find((x) => x.endsWith("-pages"));
      return k ? (await (await caches.open(k)).keys()).map((r) => new URL(r.url).pathname) : [];
    });
    if (["/suivi/elevage", "/suivi/elevage/pesee", "/suivi/elevage/aliment", "/suivi/production/saisie"].every((p) => pages.includes(p))) break;
    await tab.waitForTimeout(500);
  }
  check("écrans de l'ouvrier gardés sur l'appareil", pages.length >= 5, pages.join(", "));
  // Données des écrans en mémoire (premier passage en ligne).
  await tab.goto(`${APP}/suivi/production/saisie`);
  await tab.waitForSelector("text=Saisir la production");
  await tab.waitForTimeout(800);

  // Coupure réseau + jeton d'accès expiré (tablette restée hors réseau des heures).
  await ctx.setOffline(true);
  await tab.evaluate(() => {
    for (const k of Object.keys(localStorage)) {
      if (!k.endsWith("-auth-token")) continue;
      const s = JSON.parse(localStorage.getItem(k));
      s.expires_at = Math.floor(Date.now() / 1000) - 3600;
      localStorage.setItem(k, JSON.stringify(s));
    }
  });
  await tab.goto(`${APP}/suivi/elevage/pesee`);
  const ouvert = await tab.waitForSelector("#boucle", { timeout: 15000 }).then(() => true, () => false);
  check("sans réseau et jeton expiré, la pesée s'ouvre (pas de retour à la connexion)", ouvert && /\/suivi\/elevage\/pesee/.test(tab.url()), tab.url());
  await shot(tab, "01-pesee-sans-reseau");
  await tab.fill("#boucle", "TEST-B003");
  await tab.fill("#poids", "333");
  await tab.setInputFiles("[data-testid=photo-appareil]", PHOTO);
  await tab.waitForSelector("[data-testid=apercu-photo]");
  await tab.click("button[type=submit]");
  const warn = await tab.locator("text=Le poids est juste, je confirme").count();
  if (warn) {
    await tab.click("text=Le poids est juste, je confirme");
    await tab.click("button[type=submit]");
  }
  await tab.waitForSelector("text=En attente de synchronisation", { timeout: 10000 });
  check("pesée avec photo gardée sur la tablette", true);

  // Récolte hors réseau (navigation dans l'application).
  await tab.goto(`${APP}/suivi/production/saisie`);
  const prodOk = await tab.waitForSelector("text=Saisir la production", { timeout: 15000 }).then(() => true, () => false);
  const mode = tab.locator("button", { hasText: "Au jour le jour" });
  if (await mode.count()) await mode.click();
  check("la saisie de récolte s'ouvre sans réseau", prodOk);
  await tab.fill("input[inputmode=decimal]", "1,5");
  await tab.click("button[type=submit]");
  await tab.waitForSelector("text=en attente de réseau", { timeout: 10000 });
  check("récolte gardée sur l'appareil", true);
  await shot(tab, "02-recolte-sans-reseau");
  check("rien n'est arrivé au serveur pendant la coupure", Number(db(`select count(*) from suivi_pesees`)) === pesees0 && Number(db(`select count(*) from suivi_production`)) === prod0);

  // Retour du réseau : envoi automatique, une seule fois.
  await ctx.setOffline(false);
  await tab.evaluate(() => window.dispatchEvent(new Event("online")));
  let p = 0, r = 0, ph = 0;
  for (let i = 0; i < 60; i++) {
    await tab.waitForTimeout(500);
    p = Number(db(`select count(*) from suivi_pesees`)) - pesees0;
    r = Number(db(`select count(*) from suivi_production`)) - prod0;
    ph = Number(db(`select count(*) from suivi_pesee_photos f join suivi_bovins b on b.id = f.bovin_id where b.boucle = 'TEST-B003'`));
    if (p >= 1 && r >= 1 && ph >= 1) break;
  }
  check("au retour du réseau : pesée, photo et récolte envoyées une seule fois", p === 1 && r === 1 && ph === 1, `pesée ${p}, récolte ${r}, photo ${ph}`);
  await tab.waitForTimeout(1500);
  await shot(tab, "03-apres-retour-reseau");
  check("plus rien en attente", (await tab.locator("text=en attente de réseau").count()) === 0);

  await browser.close();
  const ko = results.filter((x) => !x.ok);
  console.log(`\n${results.length - ko.length}/${results.length} vérifications OK`);
  process.exit(ko.length ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
