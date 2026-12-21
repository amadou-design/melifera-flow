/**
 * Élevage : saisie de l'aliment et des pesées sur tablette (avec coupure
 * réseau), puis fiche animal et synthèse pour la DG (ordinateur) et le
 * Président (téléphone), registre pour le responsable embouche.
 *
 * Prérequis : base locale réinitialisée (tests/db/reset.sh), doublure
 * Supabase sur 127.0.0.1:54321, application sur 127.0.0.1:8080.
 *   node tests/e2e/elevage.cjs
 */
const { chromium, devices } = require("playwright");
const { execFileSync } = require("node:child_process");

const APP = process.env.APP_URL ?? "http://127.0.0.1:8080";
const API = process.env.API_URL ?? "http://127.0.0.1:54321";
const SHOTS = process.env.SHOTS_DIR ?? "/tmp/claude-0/shots/elevage";
const results = [];
const PG = ["-h", "/var/tmp/pgsuivi", "-p", "54329", "-U", "postgres", "-d", "suivi_test"];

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
  await page.waitForURL(/\/suivi\/(site|chantiers|direction|president|elevage)/, { timeout: 15000 });
}
async function rpc(page, fn, args) {
  return page.evaluate(
    async ({ API, fn, args }) => {
      const k = Object.keys(localStorage).find((x) => x.endsWith("-auth-token"));
      const token = JSON.parse(localStorage.getItem(k)).access_token;
      const r = await fetch(`${API}/rest/v1/rpc/${fn}`, {
        method: "POST",
        headers: { apikey: "x", authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify(args),
      });
      return { status: r.status, body: await r.json().catch(() => null) };
    },
    { API, fn, args },
  );
}
const shot = (page, name, fullPage = true) => page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage });

(async () => {
  execFileSync("mkdir", ["-p", SHOTS]);
  // Données de test et compte « tablette » (rôle ouvrier, affecté à la ferme).
  dbFile("supabase/seed/suivi_test_elevage.sql");
  db(`insert into auth.users (id, email, encrypted_password, email_confirmed_at)
      values ('e7e1e7e1-0000-4000-8000-0000000000aa', 'tablette@demo.melifera.test', crypt('Pilote-2026!', gen_salt('bf')), now())
      on conflict do nothing`);
  db(`insert into suivi_profils (id, nom, fonction) values ('e7e1e7e1-0000-4000-8000-0000000000aa', 'Tablette élevage', 'Saisie des ouvriers') on conflict do nothing`);
  db(`insert into suivi_roles (user_id, role) values ('e7e1e7e1-0000-4000-8000-0000000000aa', 'ouvrier') on conflict do nothing`);
  db(`insert into suivi_affectations (user_id, site_id) select 'e7e1e7e1-0000-4000-8000-0000000000aa', id from suivi_sites where code = 'FERME' on conflict do nothing`);
  const avant = Number(db(`select count(*) from suivi_rations`));

  const browser = await chromium.launch();

  // 1. Tablette (ouvrier) ---------------------------------------------------
  const tabCtx = await browser.newContext({ ...devices["iPad (gen 7)"] });
  const tab = await tabCtx.newPage();
  await login(tab, "tablette@demo.melifera.test");
  check("la tablette ouvrier arrive sur la saisie élevage", /\/suivi\/elevage$/.test(tab.url()), tab.url());
  await tab.waitForSelector("text=Donner l'aliment");
  await shot(tab, "01-tablette-accueil");

  await tab.click("text=Donner l'aliment");
  await tab.waitForSelector("[data-testid=enclos-TEST-E1]");
  await tab.click("[data-testid=enclos-TEST-E1]");
  await tab.click("[data-testid=aliment-maralfalfa]");
  await tab.fill("#quantite", "260");
  await tab.click("button:has-text('TEST Ibou')");
  await tab.waitForSelector("text=Soit 20 kg par animal");
  check("la part par animal s'affiche avant l'envoi", true, "Soit 20 kg par animal (13 animaux)");
  await shot(tab, "02-tablette-formulaire-aliment");
  await tab.click("button[type=submit]");
  await tab.waitForSelector("[data-testid=confirmation-ration]");
  const conf = await tab.textContent("[data-testid=confirmation-ration]");
  check("distribution à l'enclos enregistrée et répartie sur 13 animaux", /Aliment enregistré/.test(conf) && /13 animaux/.test(conf), conf.replace(/\s+/g, " ").slice(0, 120));
  await shot(tab, "03-tablette-aliment-enregistre");

  // Coupure réseau : la saisie reste sur la tablette puis part une seule fois.
  await tab.click("text=Saisir un autre aliment");
  await tabCtx.setOffline(true);
  await tab.click("button:has-text('Un seul animal')");
  await tab.fill("#boucle", "test-b003");
  await tab.click("[data-testid=aliment-tourteau]");
  await tab.fill("#quantite", "2");
  await tab.click("button[type=submit]");
  await tab.waitForSelector("text=En attente de synchronisation");
  check("hors réseau : saisie gardée sur la tablette", true);
  await shot(tab, "04-tablette-hors-reseau");
  await tabCtx.setOffline(false);
  await tab.evaluate(() => window.dispatchEvent(new Event("online")));
  await tab.waitForTimeout(2500);
  const apres = Number(db(`select count(*) from suivi_rations`));
  const tourteau = Number(db(`select count(*) from suivi_rations r join suivi_bovins b on b.id = r.bovin_id where b.boucle = 'TEST-B003' and r.quantite_kg = 2 and r.date_ration = current_date`));
  check("au retour du réseau, les 2 saisies sont reçues une seule fois", apres - avant === 2 && tourteau === 1, `${apres - avant} nouvelles, ${tourteau} tourteau`);

  // Pesée
  await tab.goto(`${APP}/suivi/elevage/pesee`);
  await tab.waitForSelector("#boucle");
  await tab.fill("#boucle", "TEST-B001");
  await tab.fill("#poids", String(Number(db(`select poids_kg from suivi_pesees p join suivi_bovins b on b.id = p.bovin_id where b.boucle = 'TEST-B001' order by date_pesee desc limit 1`)) + 12));
  await tab.click("button[type=submit]");
  await tab.waitForSelector("[data-testid=confirmation-pesee]");
  const cp = await tab.textContent("[data-testid=confirmation-pesee]");
  check("pesée enregistrée avec le gain depuis la pesée précédente", /Pesée enregistrée/.test(cp) && /g par jour/.test(cp), cp.replace(/\s+/g, " ").slice(0, 140));
  await shot(tab, "05-tablette-pesee");
  await tab.goto(`${APP}/suivi/elevage`);
  await tab.waitForSelector("text=Ce que j'ai enregistré");
  await tab.waitForTimeout(500);
  await shot(tab, "06-tablette-saisies-du-jour");
  const r1 = await rpc(tab, "suivi_elevage_synthese", { p_jours: 30 });
  const r2 = await rpc(tab, "suivi_enregistrer_animal", { p_id: null, p_site: db(`select id from suivi_sites where code='FERME'`), p_boucle: "X-1", p_categorie: "veau", p_lot: null });
  check("l'ouvrier ne voit pas la synthèse et ne modifie pas le registre (API)", r1.status >= 400 && r2.status >= 400, `${r1.status} / ${r2.status}`);

  // 2. DG sur ordinateur -----------------------------------------------------
  const dg = await (await browser.newContext({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: 2 })).newPage();
  await login(dg, "dg@demo.melifera.test");
  await dg.click("nav >> text=Élevage");
  await dg.waitForSelector("[data-testid=cat-boeuf]");
  await dg.waitForSelector(".recharts-line-curve");
  const cats = await dg.locator("[data-testid^=cat-]").count();
  check("synthèse DG : une carte par catégorie et les deux courbes", cats >= 3 && (await dg.locator(".recharts-responsive-container").count()) >= 2, `${cats} catégories`);
  check("synthèse DG : TEST-B007 signalé en perte de poids", (await dg.locator("text=perte de poids à la dernière pesée").count()) === 1 && (await dg.locator("a:has-text('TEST-B007')").count()) >= 1);
  await shot(dg, "07-dg-synthese-ordinateur");
  await dg.click("button:has-text('Voir les')");
  await dg.click("table >> a:has-text('TEST-B003')");
  await dg.waitForSelector("text=Courbe de consommation");
  await dg.waitForSelector(".recharts-bar-rectangle path");
  const fiche = await dg.textContent("main");
  check("fiche animal : GMQ, conso par jour et indice affichés", /g\/j/.test(fiche) && /kg\/j/.test(fiche) && /Indice de consommation/.test(fiche));
  await shot(dg, "08-dg-fiche-animal-ordinateur");

  // 3. Président sur téléphone ----------------------------------------------
  const pres = await (await browser.newContext({ ...devices["iPhone 13"] })).newPage();
  await login(pres, "president@demo.melifera.test");
  await pres.goto(`${APP}/suivi/elevage/synthese`);
  await pres.waitForSelector(".recharts-line-curve");
  await shot(pres, "09-president-synthese-telephone");
  const overflow = await pres.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  check("synthèse sur téléphone sans défilement horizontal de la page", !overflow);
  const bovinId = db(`select id from suivi_bovins where boucle = 'TEST-VE002'`);
  await pres.goto(`${APP}/suivi/elevage/animal/${bovinId}`);
  await pres.waitForSelector(".recharts-bar-rectangle path");
  await shot(pres, "10-president-fiche-veau-telephone");
  const w = await rpc(pres, "suivi_enregistrer_ration", { p_id: crypto.randomUUID(), p_site: db(`select id from suivi_sites where code='FERME'`), p_boucle: "TEST-B001", p_lot: null, p_aliment: "foin", p_quantite: 3, p_date: new Date().toISOString().slice(0, 10) });
  check("le Président ne peut pas saisir (API)", w.status >= 400, String(w.status));

  // 4. Responsable embouche (directeur, activité embouche) : registre ---------
  const mao = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  await login(mao, "ibrahima.faye@demo.melifera.test");
  await mao.click("nav >> text=Saisie élevage");
  await mao.waitForSelector("text=Registre des animaux");
  await mao.click("text=Registre des animaux");
  await mao.waitForSelector("text=Ajouter un animal");
  await mao.click("text=Ajouter un animal");
  await mao.fill("#a-boucle", "test-ve09");
  await mao.click("form >> button:has-text('Veau')");
  await mao.selectOption("#a-lot", { label: "TEST-V1 · TEST Veaux 1" });
  await mao.fill("#a-poids", "62");
  await mao.click("text=Ajouter au registre");
  await mao.waitForSelector("table >> text=TEST-VE09");
  check("le responsable embouche ajoute un veau au registre", db(`select categorie from suivi_bovins where boucle='TEST-VE09'`) === "veau");
  await shot(mao, "11-registre-responsable-embouche");

  await browser.close();

  // 5. Suppression des données de test ---------------------------------------
  dbFile("supabase/seed/suivi_test_elevage_nettoyage.sql");
  check("le bloc de suppression retire toutes les données TEST", db(`select count(*) from suivi_bovins where boucle like 'TEST-%'`) === "0" && db(`select count(*) from suivi_lots where code like 'TEST-%'`) === "0");

  const ko = results.filter((r) => !r.ok);
  console.log(`\n${results.length - ko.length}/${results.length} vérifications réussies.`);
  process.exit(ko.length ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
