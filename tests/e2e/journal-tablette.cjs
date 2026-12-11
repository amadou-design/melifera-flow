/**
 * Journal de la tablette élevage : ce que les ouvriers saisissent (aliment,
 * pesées) apparaît dans la vue du responsable de l'élevage (Maodo, « Kao »)
 * et de la DG ; les vaches laitières sont nourries mais jamais pesées.
 *
 * Prérequis : base locale réinitialisée (tests/db/reset.sh), doublure
 * Supabase sur 127.0.0.1:54321, application sur 127.0.0.1:8080.
 *   node tests/e2e/journal-tablette.cjs
 */
const { chromium, devices } = require("playwright");
const { execFileSync } = require("node:child_process");

const APP = process.env.APP_URL ?? "http://127.0.0.1:8080";
const SHOTS = process.env.SHOTS_DIR ?? "/tmp/claude-0/shots/journal";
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
  await page.waitForURL(/\/suivi\/(site|chantiers|direction|president|elevage|production)/, { timeout: 15000 });
}
const shot = (page, name, fullPage = true) => page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage });

(async () => {
  execFileSync("mkdir", ["-p", SHOTS]);
  dbFile("supabase/seed/suivi_test_elevage.sql");
  const T = "e7e1e7e1-0000-4000-8000-0000000000aa";
  db(`insert into auth.users (id, email, encrypted_password, email_confirmed_at)
      values ('${T}', 'tablette@demo.melifera.test', crypt('Pilote-2026!', gen_salt('bf')), now()) on conflict do nothing`);
  db(`insert into suivi_profils (id, nom, fonction) values ('${T}', 'Tablette élevage', 'Saisie des ouvriers') on conflict do nothing`);
  db(`insert into suivi_roles (user_id, role) values ('${T}', 'ouvrier') on conflict do nothing`);
  db(`insert into suivi_affectations (user_id, site_id) select '${T}', id from suivi_sites where code = 'FERME' on conflict do nothing`);
  // Le jeu TEST date de l'ancienne règle : on retire ses pesées de vaches laitières.
  db(`alter table suivi_pesees disable trigger suivi_pesees_garde;
      delete from suivi_pesees p using suivi_bovins b where b.id = p.bovin_id and b.categorie = 'vache_laitiere';
      alter table suivi_pesees enable trigger suivi_pesees_garde;`);
  // Aujourd'hui, la tablette n'a encore rien saisi : on repart d'une journée vide.
  db(`alter table suivi_rations disable trigger suivi_rations_garde;
      delete from suivi_rations where date_ration = current_date;
      alter table suivi_rations enable trigger suivi_rations_garde;`);

  const browser = await chromium.launch();

  // 1. Tablette : aliment pour un enclos de vaches laitières, pesée refusée pour une laitière, pesée d'un veau.
  const tabCtx = await browser.newContext({ ...devices["iPad (gen 7)"] });
  const tab = await tabCtx.newPage();
  await login(tab, "tablette@demo.melifera.test");
  for (const [enclos, aliment, kg, ouvrier] of [
    ["TEST-E1", "maralfalfa", "260", "TEST Ibou"],
    ["TEST-L1", "foin", "180", "TEST Mamadou"],
    ["TEST-V1", "lait", "40", "TEST Pape"],
  ]) {
    await tab.goto(`${APP}/suivi/elevage/aliment`);
    await tab.waitForSelector(`[data-testid=enclos-${enclos}]`);
    await tab.click(`[data-testid=enclos-${enclos}]`);
    await tab.click(`[data-testid=aliment-${aliment}]`);
    await tab.fill("#quantite", kg);
    await tab.click(`button:has-text('${ouvrier}')`);
    await tab.click("button[type=submit]");
    await tab.waitForSelector("[data-testid=confirmation-ration]");
  }
  check("la tablette saisit l'aliment des 3 types (engraissement, laitières, veaux)",
    db(`select count(*) from suivi_rations where date_ration = current_date and annulee_le is null`) === "3");

  await tab.goto(`${APP}/suivi/elevage/pesee`);
  await tab.waitForSelector("#boucle");
  const options = await tab.$$eval("#boucles-pesee option", (o) => o.map((x) => x.value));
  check("la liste de pesée ne propose pas les vaches laitières", options.length > 0 && !options.some((v) => v.startsWith("TEST-VL")), `${options.length} animaux`);
  await tab.fill("#boucle", "TEST-VL001");
  await tab.fill("#poids", "420");
  await tab.click("button[type=submit]");
  await tab.waitForSelector("text=elles ne sont pas pesées");
  await shot(tab, "01-tablette-pesee-vache-laitiere-refusee");
  check("peser une vache laitière est refusé", db(`select count(*) from suivi_pesees where date_pesee = current_date`) === "0");
  await tab.fill("#boucle", "TEST-VE001");
  const avant = Number(db(`select poids_kg from suivi_pesees p join suivi_bovins b on b.id = p.bovin_id where b.boucle = 'TEST-VE001' order by date_pesee desc limit 1`));
  await tab.fill("#poids", String(avant + 9));
  await tab.click("button[type=submit]");
  await tab.waitForSelector("[data-testid=confirmation-pesee]");
  check("la pesée d'un veau passe", db(`select count(*) from suivi_pesees where date_pesee = current_date`) === "1");

  // 2. Maodo (« Kao ») sur ordinateur : il retrouve tout dans Élevage.
  const mao = await (await browser.newContext({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: 2 })).newPage();
  await login(mao, "ibrahima.faye@demo.melifera.test");
  const onglet = await mao.waitForSelector("a[href='/suivi/elevage/synthese']", { timeout: 8000 }).catch(() => null);
  check("Maodo a l'onglet Élevage dans son menu", Boolean(onglet));
  await mao.goto(`${APP}/suivi/elevage/synthese`);
  await mao.waitForSelector("[data-testid=journal-tablette] >> text=Aliment donné");
  const j = await mao.textContent("[data-testid=journal-tablette]");
  check("Maodo voit les 3 saisies du jour avec qui les a données", /3 saisies/.test(j) && /Donné par TEST Ibou/.test(j) && /Donné par TEST Mamadou/.test(j), j.replace(/\s+/g, " ").slice(0, 160));
  check("Maodo voit les kg par tête pour chaque type",
    ["boeuf", "veau", "vache_laitiere"].every((c) => j.includes("kg par tête")) &&
    (await mao.$$("[data-testid^=journal-total-]")).length === 3);
  check("Maodo voit la pesée du veau avec son gain", /TEST-VE001/.test(j) && /\+9 kg depuis/.test(j));
  const vl = await mao.textContent("[data-testid=cat-vache_laitiere]");
  check("la carte vaches laitières n'affiche ni poids ni GMQ", /Non pesées/.test(vl) && !/GMQ/.test(vl));
  await shot(mao, "02-maodo-elevage-ordinateur");
  await (await mao.$("[data-testid=journal-tablette]")).screenshot({ path: `${SHOTS}/03-maodo-journal-du-jour.png` });
  await mao.click("[aria-label='Jour précédent']");
  await mao.waitForSelector("[data-testid=journal-tablette] >> text=Hier");
  await mao.waitForSelector("[data-testid=journal-tablette] >> text=Aliment donné");
  await (await mao.$("[data-testid=journal-tablette]")).screenshot({ path: `${SHOTS}/04-maodo-journal-hier.png` });
  const hier = await mao.textContent("[data-testid=journal-tablette]");
  check("la journée d'hier montre l'enclos sans aliment", /Sans aliment saisi ce jour/.test(hier));

  // 3. Maodo sur téléphone.
  const tel = await (await browser.newContext({ ...devices["iPhone 13"] })).newPage();
  await login(tel, "ibrahima.faye@demo.melifera.test");
  await tel.goto(`${APP}/suivi/elevage/synthese`);
  await tel.waitForSelector("[data-testid=journal-tablette] >> text=Aliment donné");
  await tel.waitForTimeout(600);
  await shot(tel, "05-maodo-elevage-telephone");

  // 4. Fiche d'une vache laitière : aliment seulement.
  const vlId = db(`select id from suivi_bovins where boucle = 'TEST-VL001'`);
  await mao.goto(`${APP}/suivi/elevage/animal/${vlId}`);
  await mao.waitForSelector("text=Non pesée");
  await shot(mao, "07-fiche-vache-laitiere");
  check("la fiche d'une vache laitière n'a pas de courbe de poids", !(await mao.$("text=Pesées et gain de poids")));

  await browser.close();
  dbFile("supabase/seed/suivi_test_elevage_nettoyage.sql");
  const ko = results.filter((r) => !r.ok);
  console.log(`\n${results.length - ko.length}/${results.length} vérifications réussies.`);
  process.exit(ko.length ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
