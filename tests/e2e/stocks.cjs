/**
 * Stocks : réception d'aliment sur la tablette (ouvrier), inventaire par le
 * responsable embouche, découpe / livraison / annulation par le responsable
 * valorisation sur téléphone, puis vue Stocks pour la DG (ordinateur) et le
 * Président (téléphone). Finit par le bloc de suppression des données TEST.
 *
 * Prérequis : base locale réinitialisée (tests/db/reset.sh), doublure
 * Supabase sur 127.0.0.1:54321, application sur 127.0.0.1:8080.
 *   node tests/e2e/stocks.cjs
 */
const { chromium, devices } = require("playwright");
const { execFileSync } = require("node:child_process");

const APP = process.env.APP_URL ?? "http://127.0.0.1:8080";
const SHOTS = process.env.SHOTS_DIR ?? "/tmp/claude-0/shots/stocks";
const results = [];
const PG = ["-h", "/var/tmp/pgsuivi", "-p", "54329", "-U", "postgres", "-d", "suivi_test"];

const db = (query) =>
  execFileSync("psql", [...PG, "-tAc", query])
    .toString()
    .trim();
const dbFile = (f) =>
  execFileSync("psql", [...PG, "-v", "ON_ERROR_STOP=1", "-q", "-1", "-f", f]).toString();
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
  await page.waitForURL(/\/suivi\/(site|chantiers|direction|president|elevage)/, {
    timeout: 15000,
  });
}
const shot = (page, name, fullPage = true) =>
  page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage });
const stockAliment = (aliment) =>
  Number(
    db(
      `select stock_kg from suivi_stock_aliment_lignes((select id from suivi_sites where code='FERME')) where aliment_id='${aliment}'`,
    ),
  );
const stockViande = (m) =>
  Number(db(`select stock_kg from suivi_stock_viande_lignes() where morceau_id='${m}'`));

(async () => {
  execFileSync("mkdir", ["-p", SHOTS]);
  dbFile("supabase/seed/suivi_test_elevage.sql");
  dbFile("supabase/seed/suivi_test_stocks.sql");
  db(`insert into auth.users (id, email, encrypted_password, email_confirmed_at)
      values ('e7e1e7e1-0000-4000-8000-0000000000aa', 'tablette@demo.melifera.test', crypt('Pilote-2026!', gen_salt('bf')), now())
      on conflict do nothing`);
  db(
    `insert into suivi_profils (id, nom, fonction) values ('e7e1e7e1-0000-4000-8000-0000000000aa', 'Tablette élevage', 'Saisie des ouvriers') on conflict do nothing`,
  );
  db(
    `insert into suivi_roles (user_id, role) values ('e7e1e7e1-0000-4000-8000-0000000000aa', 'ouvrier') on conflict do nothing`,
  );
  db(
    `insert into suivi_affectations (user_id, site_id) select 'e7e1e7e1-0000-4000-8000-0000000000aa', id from suivi_sites where code = 'FERME' on conflict do nothing`,
  );

  const browser = await chromium.launch();

  // 1. Tablette (ouvrier) : réception d'aliment --------------------------------
  const tab = await (await browser.newContext({ ...devices["iPad (gen 7)"] })).newPage();
  await login(tab, "tablette@demo.melifera.test");
  await tab.click("main >> text=Stock d'aliment");
  await tab.waitForSelector("text=Aliment reçu");
  check(
    "l'ouvrier n'a pas l'onglet Inventaire",
    (await tab.locator("[role=tab]:has-text('Inventaire')").count()) === 0,
  );
  const avant = stockAliment("concentre");
  await tab.selectOption("[data-testid=ligne-0] select", "concentre");
  await tab.fill("[data-testid=ligne-0] input >> nth=0", "1000");
  await tab.fill("[data-testid=ligne-0] input >> nth=1", "265");
  await tab.click("text=Ajouter un autre aliment");
  await tab.selectOption("[data-testid=ligne-1] select", "son");
  await tab.fill("[data-testid=ligne-1] input >> nth=0", "500");
  await tab.fill("#fournisseur", "TEST SEDIMA Thiès");
  await tab.waitForSelector("text=Montant de la réception");
  await shot(tab, "01-tablette-reception-aliment");
  await tab.click("button[type=submit]");
  await tab.waitForSelector("text=Réception enregistrée");
  const apres = stockAliment("concentre");
  check(
    "réception de 1 000 kg de concentré ajoutée au stock",
    Math.round(apres - avant) === 1000,
    `${avant} → ${apres} kg`,
  );
  await tab.waitForTimeout(400);
  await shot(tab, "02-tablette-stock-apres-reception");

  // 2. Responsable embouche : inventaire -----------------------------------------
  const mao = await (await browser.newContext({ ...devices["iPad (gen 7)"] })).newPage();
  await login(mao, "ibrahima.faye@demo.melifera.test");
  await mao.goto(`${APP}/suivi/stocks/aliment?mode=inventaire`);
  await mao.waitForSelector("#inv-foin");
  await mao.fill("#inv-foin", "1400");
  await shot(mao, "03-responsable-inventaire");
  await mao.click("button[type=submit]");
  await mao.waitForSelector("text=Inventaire enregistré");
  check(
    "inventaire du foin : le stock repart du chiffre compté",
    stockAliment("foin") === 1400,
    `${stockAliment("foin")} kg`,
  );
  // Annulation par l'auteur : le stock revient au calcul précédent.
  await mao.waitForTimeout(300);
  await mao.click("main >> button:has-text('Annuler') >> nth=0");
  await mao.waitForSelector("text=Saisie annulée");
  check(
    "inventaire annulé : le foin revient au stock calculé",
    stockAliment("foin") !== 1400,
    `${stockAliment("foin")} kg`,
  );

  // 3. Responsable valorisation sur téléphone : découpe et livraison -------------
  const gora = await (await browser.newContext({ ...devices["iPhone 13"] })).newPage();
  await login(gora, "moussa.sarr@demo.melifera.test");
  await gora
    .waitForSelector("nav >> text=Stock viande >> visible=true", { timeout: 10000 })
    .catch(() => null);
  check(
    "le menu du responsable valorisation propose « Stock viande »",
    (await gora.locator("nav >> text=Stock viande").count()) >= 1,
  );
  await gora.click("nav >> text=Stock viande >> visible=true");
  await gora.waitForSelector("#kg-filet");
  const rumAvant = stockViande("rumsteck");
  await gora.fill("#boucle", "test-a004");
  await gora.fill("#kg-rumsteck", "6");
  await gora.fill("#kg-faux_filet", "12.5");
  await shot(gora, "04-telephone-decoupe", false);
  await gora.click("button[type=submit]");
  await gora.waitForSelector("text=Découpe enregistrée");
  check(
    "découpe du bœuf TEST-A004 : +6 kg de rumsteck",
    Math.round((stockViande("rumsteck") - rumAvant) * 10) === 60,
    db(
      `select count(*) from suivi_viande_mvts m join suivi_bovins b on b.id = m.bovin_id where b.boucle = 'TEST-A004' and m.morceau_id = 'rumsteck' and m.quantite_kg = 6`,
    ) + " ligne reliée au bœuf",
  );
  await gora.click("[role=tab]:has-text('Sortie')");
  await gora.fill("#client", "TEST Boucherie Médina");
  await gora.fill("#kg-filet", "2");
  await gora.click("button[type=submit]");
  await gora.waitForSelector("text=Plus que le stock calculé");
  check("sortie supérieure au stock : avertissement avant l'envoi", true);
  await gora.click("button[type=submit]");
  await gora.waitForSelector("text=Livraison enregistrée");
  check(
    "sortie confirmée puis enregistrée",
    stockViande("filet") < 0,
    `${stockViande("filet")} kg`,
  );
  await gora.waitForTimeout(300);
  await gora.click("main >> button:has-text('Annuler') >> nth=0");
  await gora.waitForSelector("text=Saisie annulée");
  check(
    "livraison annulée : le filet revient à 0 kg (rupture)",
    stockViande("filet") === 0,
    `${stockViande("filet")} kg`,
  );

  // 4. DG sur ordinateur -------------------------------------------------------------
  const dg = await (
    await browser.newContext({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: 2 })
  ).newPage();
  await login(dg, "dg@demo.melifera.test");
  await dg.click("nav >> text=Stocks >> visible=true");
  await dg.waitForSelector("[data-testid=alertes-stocks]");
  const alertes = await dg.textContent("[data-testid=alertes-stocks]");
  check(
    "vue DG : concentré en alerte (moins de 7 jours)",
    /Aliment concentré.*jours de consommation/.test(alertes),
    alertes.replace(/\s+/g, " ").slice(0, 160),
  );
  check("vue DG : filet en rupture dans les alertes", /Filet : en rupture/.test(alertes));
  check(
    "vue DG : valeur des stocks affichée en FCFA",
    /M F|\d F/.test(await dg.textContent("main")),
  );
  check(
    "vue DG : lait des veaux signalé sans stock saisi",
    (await dg.locator("text=Distribués sans stock saisi").count()) === 1,
  );
  await shot(dg, "05-dg-stocks-ordinateur");

  // 5. Président sur téléphone --------------------------------------------------------
  const pres = await (await browser.newContext({ ...devices["iPhone 13"] })).newPage();
  await login(pres, "president@demo.melifera.test");
  await pres.click("nav >> text=Stocks >> visible=true");
  await pres.waitForSelector("[data-testid=stock-aliment-concentre]");
  check(
    "vue Président : aliment et viande sur téléphone",
    (await pres.locator("[data-testid^=stock-viande-]").count()) >= 15,
  );
  check(
    "vue Président : pas de bouton de saisie",
    (await pres.locator("text=Réception et inventaire").count()) === 0,
  );
  await shot(pres, "06-president-stocks-telephone");
  await shot(pres, "07-president-stocks-telephone-haut", false);

  // 6. L'ouvrier n'accède pas à la vue Stocks -----------------------------------------
  await tab.goto(`${APP}/suivi/stocks`);
  await tab.waitForSelector("text=Accès non autorisé");
  check("l'ouvrier n'accède pas à la vue Stocks", true);

  await browser.close();

  // 7. Suppression des données de test ------------------------------------------------
  const reel = db(`select count(*) from suivi_stock_aliment_mvts where note not like '[TEST]%'`);
  dbFile("supabase/seed/suivi_test_stocks_nettoyage.sql");
  check(
    "le bloc de suppression retire les données TEST et garde les vraies saisies",
    db(`select count(*) from suivi_stock_aliment_mvts where note like '[TEST]%'`) === "0" &&
      db(`select count(*) from suivi_viande_mvts where note like '[TEST]%'`) === "0" &&
      db(`select count(*) from suivi_stock_aliment_mvts`) === reel,
    `${reel} saisies réelles gardées`,
  );
  dbFile("supabase/seed/suivi_test_elevage_nettoyage.sql");

  const ko = results.filter((r) => !r.ok);
  console.log(`\n${results.length - ko.length}/${results.length} vérifications réussies.`);
  process.exit(ko.length ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
