/**
 * Photo du bovin à la pesée : prise avec l'appareil ou choisie dans la
 * photothèque, envoyée avec la pesée (y compris après une coupure réseau),
 * visible sur la fiche de l'animal pour le Président.
 *
 * Prérequis : base locale réinitialisée (tests/db/reset.sh), doublure
 * Supabase sur 127.0.0.1:54321, application sur 127.0.0.1:8080.
 *   PHOTO=/chemin/photo.jpg node tests/e2e/photo-pesee.cjs
 */
const { chromium, devices } = require("playwright");
const { execFileSync } = require("node:child_process");

const APP = process.env.APP_URL ?? "http://127.0.0.1:8080";
const SHOTS = process.env.SHOTS_DIR ?? "/tmp/claude-0/shots/photo-pesee";
const PHOTO = process.env.PHOTO ?? "/tmp/photo/boeuf.jpg";
const PG = ["-h", "/var/tmp/pgsuivi", "-p", "54329", "-U", "postgres", "-d", "suivi_test"];
const results = [];

const db = (query) => execFileSync("psql", [...PG, "-tAc", query]).toString().trim();
const dbFile = (f) => execFileSync("psql", [...PG, "-v", "ON_ERROR_STOP=1", "-q", "-1", "-f", f]).toString();
function check(name, cond, detail = "") {
  results.push({ name, ok: Boolean(cond), detail });
  console.log(`${cond ? "✔" : "✘"} ${name}${detail ? ` — ${detail}` : ""}`);
}
async function login(page, email, password = "Pilote-2026!") {
  await page.goto(`${APP}/suivi/connexion`);
  await page.waitForSelector("button[type=submit]:not([disabled])");
  await page.fill("#email", email);
  await page.fill("#password", password);
  await page.click("button[type=submit]");
  await page.waitForURL(/\/suivi\/(site|chantiers|direction|president|elevage|bu)/, { timeout: 15000 });
}
const shot = (page, name, fullPage = true) => page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage });
const dernierPoids = (b) =>
  Number(db(`select poids_kg from suivi_pesees p join suivi_bovins b on b.id = p.bovin_id where b.boucle = '${b}' order by date_pesee desc, recue_le desc limit 1`));

(async () => {
  execFileSync("mkdir", ["-p", SHOTS]);
  dbFile("supabase/seed/suivi_test_elevage.sql");
  const T = "e7e1e7e1-0000-4000-8000-0000000000aa";
  db(`insert into auth.users (id, email, encrypted_password, email_confirmed_at)
      values ('${T}', 'tablette@demo.melifera.test', crypt('Pilote-2026!', gen_salt('bf')), now()) on conflict do nothing`);
  db(`insert into suivi_profils (id, nom, fonction) values ('${T}', 'Tablette élevage', 'Saisie des ouvriers') on conflict do nothing`);
  db(`insert into suivi_roles (user_id, role) values ('${T}', 'ouvrier') on conflict do nothing`);
  db(`insert into suivi_affectations (user_id, site_id) select '${T}', id from suivi_sites where code = 'FERME' on conflict do nothing`);

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices["iPad (gen 7)"] });
  const tab = await ctx.newPage();
  await login(tab, "tablette@demo.melifera.test");

  // 1. Photo choisie dans la photothèque, envoi direct.
  await tab.goto(`${APP}/suivi/elevage/pesee`);
  await tab.waitForSelector("#boucle");
  check("boutons photo présents", (await tab.locator("text=Prendre une photo").count()) === 1 && (await tab.locator("text=Choisir dans la photothèque").count()) === 1);
  check("le bouton appareil ouvre la caméra arrière", (await tab.getAttribute("[data-testid=photo-appareil]", "capture")) === "environment");
  await tab.fill("#boucle", "TEST-B001");
  await tab.fill("#poids", String(dernierPoids("TEST-B001") + 10));
  await tab.setInputFiles("[data-testid=photo-bibliotheque]", PHOTO);
  await tab.waitForSelector("[data-testid=apercu-photo]");
  await shot(tab, "01-pesee-avec-photo");
  await tab.click("button[type=submit]");
  await tab.waitForSelector("[data-testid=confirmation-pesee]");
  check("pesée enregistrée, photo sur la confirmation", (await tab.locator("[data-testid=photo-confirmee]").count()) === 1);
  await shot(tab, "02-confirmation");
  await tab.waitForTimeout(500);
  const [n, taille] = db(`select count(*), coalesce(max(length(image)),0) from suivi_pesee_photos f join suivi_bovins b on b.id = f.bovin_id where b.boucle = 'TEST-B001'`).split("|").map(Number);
  check("photo stockée avec la pesée, réduite", n === 1 && taille > 1000 && taille < 400000, `${n} photo, ${taille} caractères (fichier ${require("node:fs").statSync(PHOTO).size} o)`);

  // 2. Photo « appareil » hors connexion : part au retour du réseau.
  await tab.click("text=Peser un autre animal");
  await tab.fill("#boucle", "TEST-B002");
  await tab.fill("#poids", String(dernierPoids("TEST-B002") + 8));
  await tab.setInputFiles("[data-testid=photo-appareil]", PHOTO);
  await tab.waitForSelector("[data-testid=apercu-photo]");
  await ctx.setOffline(true);
  await tab.click("button[type=submit]");
  await tab.waitForSelector("text=En attente de synchronisation");
  check("hors connexion : pesée et photo gardées sur la tablette", (await tab.evaluate(() => Object.entries(localStorage).some(([k, v]) => k.includes("pesees-en-attente") && v.includes("data:image/jpeg")))));
  await ctx.setOffline(false);
  await tab.evaluate(() => window.dispatchEvent(new Event("online")));
  let n2 = 0;
  for (let i = 0; i < 30 && n2 === 0; i++) {
    await tab.waitForTimeout(500);
    n2 = Number(db(`select count(*) from suivi_pesee_photos f join suivi_bovins b on b.id = f.bovin_id where b.boucle = 'TEST-B002'`));
  }
  check("au retour du réseau la photo arrive (une seule fois)", n2 === 1, `${n2}`);

  // 3. Le Président voit la photo sur la fiche.
  const bovin = db(`select id from suivi_bovins where boucle = 'TEST-B001'`);
  const pctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const pres = await pctx.newPage();
  await login(pres, "president@demo.melifera.test");
  await pres.goto(`${APP}/suivi/elevage/animal/${bovin}`);
  await pres.waitForSelector("[data-testid=photos-pesees] img", { timeout: 15000 });
  await pres.locator("[data-testid=photos-pesees]").scrollIntoViewIfNeeded();
  await shot(pres, "03-fiche-photos");
  await pres.click("[data-testid=photos-pesees] button");
  check("la photo s'agrandit au toucher", (await pres.locator("[role=dialog] img").count()) === 1);
  await shot(pres, "04-photo-agrandie", false);

  await browser.close();
  const ko = results.filter((r) => !r.ok);
  console.log(`\n${results.length - ko.length}/${results.length} vérifications OK`);
  process.exit(ko.length ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
