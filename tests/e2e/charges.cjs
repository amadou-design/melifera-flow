/**
 * Charges : la DG (ordinateur) et la Présidence (téléphone) voient l'onglet
 * Charges, les courbes par nature et par catégorie, les montants et le
 * détail des écritures. Un directeur ne voit ni l'onglet ni les données.
 *
 * Prérequis : base locale réinitialisée (tests/db/reset.sh), doublure
 * Supabase sur 127.0.0.1:54321, application sur 127.0.0.1:8080.
 *   node tests/e2e/charges.cjs
 */
const { chromium, devices } = require("playwright");
const { execFileSync } = require("node:child_process");

const APP = process.env.APP_URL ?? "http://127.0.0.1:8080";
const SHOTS = process.env.SHOTS_DIR ?? "/tmp/claude-0/shots/charges";
const results = [];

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

(async () => {
  execFileSync("mkdir", ["-p", SHOTS]);
  const browser = await chromium.launch();

  // 1. DG sur ordinateur
  const dg = await browser.newPage({
    viewport: { width: 1360, height: 900 },
    deviceScaleFactor: 2,
  });
  await login(dg, "dg@demo.melifera.test");
  check(
    "DG : onglet Charges dans le menu",
    await dg
      .locator("header nav >> text=Charges")
      .waitFor()
      .then(
        () => true,
        () => false,
      ),
  );
  await dg.click("header nav >> text=Charges");
  await dg.waitForSelector("[data-testid=courbes-charges] .recharts-line");
  const tuiles = await dg.locator("[data-testid=charges-tuiles]").innerText();
  check(
    "DG : total des investissements",
    /836 M F/.test(tuiles.replace(/\s/g, " ")),
    tuiles.split("\n").slice(0, 4).join(" | "),
  );
  check("DG : 4 courbes par nature", (await dg.locator(".recharts-line").count()) === 4);
  await shot(dg, "01-dg-vue-ensemble-ordinateur");

  await dg.getByRole("tab", { name: "Charges variables" }).click();
  await dg.waitForSelector("text=Charges variables : une courbe par catégorie");
  const nbLignes = await dg.locator(".recharts-line").count();
  check("DG : 7 catégories + Autres en courbes", nbLignes === 8, String(nbLignes));
  await shot(dg, "02-dg-charges-variables-ordinateur");

  await dg.getByRole("tab", { name: "Charges fixes" }).click();
  await dg.locator('[aria-label="Pas"] >> text=Trimestre').click();
  await dg
    .locator("[data-testid=table-categories] >> text=Électricité (Woyofal / Senelec)")
    .click();
  await dg.waitForSelector("text=Paiement woyofal");
  check(
    "DG : détail des écritures d'électricité",
    await dg.locator("text=Paiement woyofal").count(),
  );
  await shot(dg, "03-dg-charges-fixes-trimestre-detail");

  await dg.getByRole("tab", { name: "Investissements" }).click();
  await dg.locator('[aria-label="Année"] >> text=2025').click();
  await dg.locator('[aria-label="Pas"] >> text=Mois').click();
  await dg.waitForSelector("text=Investissements : une courbe par catégorie");
  await shot(dg, "04-dg-investissements-2025");

  // 2. Président sur téléphone
  const ctx = await browser.newContext({ ...devices["iPhone 13"] });
  const pr = await ctx.newPage();
  await login(pr, "president@demo.melifera.test");
  check(
    "Président : onglet Charges en bas",
    await pr
      .locator("nav[aria-label=Navigation] >> text=Charges")
      .last()
      .waitFor()
      .then(
        () => true,
        () => false,
      ),
  );
  await pr.locator("nav[aria-label=Navigation] >> text=Charges").last().click();
  await pr.waitForSelector("[data-testid=courbes-charges] .recharts-line");
  await shot(pr, "05-president-telephone-vue-ensemble", false);
  await shot(pr, "06-president-telephone-complet");
  await pr.getByRole("tab", { name: "Charges variables" }).click();
  await pr.waitForSelector("text=Charges variables : une courbe par catégorie");
  await pr.locator('[aria-label="Pas"] >> text=Trimestre').click();
  const box = await pr.locator("[data-testid=courbes-charges]").boundingBox();
  await pr.mouse.click(box.x + box.width * 0.75, box.y + box.height * 0.5);
  await pr.waitForTimeout(300);
  await shot(pr, "07-president-telephone-variables-trimestre");

  // 3. Un directeur : ni onglet, ni données
  const dir = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await login(dir, "ibrahima.faye@demo.melifera.test");
  await dir.waitForSelector("header nav a");
  check("Directeur : pas d'onglet Charges", (await dir.locator("text=Charges").count()) === 0);
  await dir.goto(`${APP}/suivi/charges`);
  await dir.waitForSelector("text=Accès non autorisé");
  check("Directeur : l'adresse directe est refusée", true);
  await shot(dir, "08-directeur-acces-refuse", false);

  await browser.close();
  const ko = results.filter((r) => !r.ok);
  console.log(`\n${results.length - ko.length}/${results.length} vérifications réussies`);
  process.exit(ko.length ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
