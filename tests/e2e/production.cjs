/**
 * Production : la DG fixe les objectifs (annuel → trimestres → mois, un
 * trimestre réparti par site), le responsable embouche saisit la récolte,
 * puis la DG (ordinateur) et la Présidence (téléphone) lisent la météo du
 * trimestre.
 *
 * Prérequis : base locale réinitialisée (tests/db/reset.sh), doublure
 * Supabase sur 127.0.0.1:54321, application sur 127.0.0.1:8080.
 *   node tests/e2e/production.cjs
 */
const { chromium, devices } = require("playwright");
const { execFileSync } = require("node:child_process");

const APP = process.env.APP_URL ?? "http://127.0.0.1:8080";
const SHOTS = process.env.SHOTS_DIR ?? "/tmp/claude-0/shots/production";
const PG = ["-h", "/var/tmp/pgsuivi", "-p", "54329", "-U", "postgres", "-d", "suivi_test"];
const AN = new Date().getFullYear();
const results = [];

const db = (q) =>
  execFileSync("psql", [...PG, "-tAc", q])
    .toString()
    .trim();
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
  await page.waitForURL(/\/suivi\/(site|chantiers|direction|president|elevage|production)/, {
    timeout: 15000,
  });
}
const shot = (page, name, fullPage = true) =>
  page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage });
async function saisir(page, label, valeur) {
  const input = page.getByLabel(label, { exact: true });
  await input.fill(String(valeur));
  await input.press("Enter");
  await page.waitForTimeout(700);
}

(async () => {
  execFileSync("mkdir", ["-p", SHOTS]);
  db(
    "delete from suivi_production; delete from suivi_objectifs; delete from suivi_sites where code in ('CHAMPDEMAISN','PARCELLEENSI')",
  );
  const browser = await chromium.launch();

  // 1. DG : arrive sur Production, ajoute deux sites et fixe les objectifs.
  const dg = await browser.newPage({ viewport: { width: 1360, height: 900 } });
  dg.on("dialog", (d) => d.accept());
  await login(dg, "dg@demo.melifera.test");
  check("La DG arrive sur Production", dg.url().includes("/suivi/production"), dg.url());
  await dg.waitForSelector("text=Aucun objectif fixé");
  await shot(dg, "01-dg-production-vide");

  await dg.goto(`${APP}/suivi/production/objectifs?annee=${AN}&produit=mais`);
  await dg.waitForSelector("text=Ajouter un site de production");
  for (const nom of ["Champ de maïs Nord", "Parcelle ensilage Sud"]) {
    await dg.getByLabel("Nom du site").fill(nom);
    await dg.getByRole("button", { name: "Ajouter", exact: true }).click();
    await dg.waitForSelector(`text=Site « ${nom} » ajouté`);
  }
  await saisir(dg, `Maïs ${AN}`, 1200);
  await dg.getByRole("button", { name: /Répartir en 4 trimestres/ }).click();
  await dg.waitForSelector("text=Entièrement réparti");
  check(
    "Annuel réparti en 4 trimestres",
    db(
      `select string_agg(quantite::text, ',' order by trimestre) from suivi_objectifs where produit_id='mais' and trimestre is not null and mois is null`,
    ) === "300.00,300.00,300.00,300.00",
  );

  // T4 : réparti par site (Ferme 200, Champ Nord 100), puis Ferme en 3 mois.
  const t4 = dg.locator("section", { has: dg.getByRole("heading", { name: /^T4/ }) });
  await t4.getByRole("button", { name: "Par site" }).click();
  await dg.waitForTimeout(800);
  for (const [site, q] of [
    ["Ferme Melifera", 200],
    ["Champ de maïs Nord", 100],
  ]) {
    await t4.getByLabel("Site à ajouter à T4").selectOption({ label: site });
    await saisir(dg, `T4 ${site}`, q);
  }
  await t4
    .locator("div.rounded-xl", { hasText: "Ferme Melifera" })
    .getByRole("button", { name: /Répartir en 3 mois/ })
    .click();
  await dg.waitForTimeout(900);
  check(
    "T4 par site et mois de la Ferme",
    db(
      `select count(*) from suivi_objectifs where produit_id='mais' and trimestre=4 and mois is null and site_id is not null`,
    ) === "2" &&
      db(
        `select count(*) from suivi_objectifs where produit_id='mais' and trimestre=4 and mois is not null`,
      ) === "3",
  );
  await shot(dg, "02-dg-objectifs-mais");

  // Autres produits : annuel puis répartition égale.
  for (const [id, nom, q] of [
    ["ensilage", "Ensilage", 3000],
    ["boeufs", "Bœufs (embouche)", 120],
    ["lait", "Lait", 48000],
  ]) {
    await dg.goto(`${APP}/suivi/production/objectifs?annee=${AN}&produit=${id}`);
    await dg.waitForSelector(`text=Objectif annuel ${AN}`);
    await saisir(dg, `${nom} ${AN}`, q);
    await dg.getByRole("button", { name: /Répartir en 4 trimestres/ }).click();
    await dg.waitForSelector("text=Entièrement réparti");
  }
  check(
    "Trimestres et mois fixés (3 + 2 sites + 3 mois pour le maïs, 4 × 3 autres)",
    db("select count(*) from suivi_objectifs where trimestre is not null") === "20",
  );

  // 2. Responsable embouche : saisit une récolte sur téléphone.
  const ctxTel = await browser.newContext({ ...devices["iPhone 13"] });
  const resp = await ctxTel.newPage();
  await login(resp, "ibrahima.faye@demo.melifera.test");
  const nav = await resp.locator("nav[aria-label=Navigation]").last().innerText();
  check(
    "Menu du responsable : Production en premier",
    nav.trim().startsWith("Production"),
    nav.replace(/\n/g, " | "),
  );
  await resp.goto(`${APP}/suivi/production/saisie`);
  await resp.waitForSelector("text=Saisir la production");
  await resp.getByRole("button", { name: "Maïs", exact: true }).click();
  await resp.locator("select").first().selectOption({ label: "Ferme Melifera" });
  await resp.locator("input[inputmode=decimal]").fill("18,5");
  await resp.getByRole("button", { name: "Enregistrer" }).click();
  await resp.waitForSelector("text=18,5 t de maïs enregistrés");
  await shot(resp, "03-responsable-saisie-telephone");
  check(
    "Saisie enregistrée",
    db("select quantite from suivi_production where produit_id='mais'") === "18.50",
  );

  // Réalisé du trimestre (données de démonstration locales) : récoltes d'octobre-novembre,
  // lait, ensilage, et 22 bœufs vendus au registre.
  const ferme = db("select id from suivi_sites where code='FERME'");
  const nord = db("select id from suivi_sites where code='CHAMPDEMAISN'");
  const auteur = db("select id from suivi_profils where nom='Ibrahima Faye'");
  db(`insert into suivi_production (id, produit_id, site_id, date_prod, quantite, auteur_id) values
    (gen_random_uuid(),'mais','${ferme}','${AN}-10-20',90,'${auteur}'),
    (gen_random_uuid(),'mais','${ferme}','${AN}-11-25',60,'${auteur}'),
    (gen_random_uuid(),'mais','${nord}','${AN}-11-10',30,'${auteur}'),
    (gen_random_uuid(),'ensilage','${ferme}','${AN}-11-05',520,'${auteur}'),
    (gen_random_uuid(),'lait','${ferme}','${AN}-10-31',4100,'${auteur}'),
    (gen_random_uuid(),'lait','${ferme}','${AN}-11-30',3900,'${auteur}')`);
  db(`insert into suivi_bovins (site_id, boucle, categorie, statut, date_sortie)
      select '${ferme}', 'DEMO-V' || g, 'boeuf', 'vendu', '${AN}-10-01'::date + g * 2 from generate_series(1, 22) g`);

  // 3. DG : météo du trimestre sur ordinateur.
  await dg.goto(`${APP}/suivi/production?annee=${AN}&t=4`);
  await dg.waitForSelector("text=Météo de la production");
  await dg.waitForTimeout(800);
  const texte = await dg.locator("main").innerText();
  check(
    "Météo du trimestre affichée avec un score",
    /Météo de la production · T4/.test(texte) && /\d+ %/.test(texte),
  );
  check("Répartition par site visible", texte.includes("Champ de maïs Nord"));
  await shot(dg, "04-dg-production-ordinateur");

  // 4. Présidence : lecture seule sur téléphone.
  const ctxPres = await browser.newContext({ ...devices["iPhone 13"] });
  const pres = await ctxPres.newPage();
  await login(pres, "president@demo.melifera.test");
  check(
    "La Présidence arrive sur Production",
    pres.url().includes("/suivi/production"),
    pres.url(),
  );
  await pres.waitForSelector("text=Météo de la production");
  await pres.waitForTimeout(800);
  check(
    "Pas de bouton d'édition pour la Présidence",
    (await pres.getByText("Fixer les objectifs").count()) === 0,
  );
  await shot(pres, "05-president-production-telephone");
  await shot(pres, "06-president-production-telephone-haut", false);

  await browser.close();
  const ko = results.filter((r) => !r.ok);
  console.log(`\n${results.length - ko.length}/${results.length} vérifications réussies`);
  process.exit(ko.length ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
