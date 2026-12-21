/**
 * Production par site : le responsable production fixe la quantité à
 * produire d'un site puis ses mois (comme le fichier Excel), corrige une
 * superficie ; la DG (ordinateur) et la Présidence (téléphone, lecture
 * seule) lisent la météo à date, la part de chaque site dans la production
 * face à sa part de surface, et les sites exploités.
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
  await page.waitForURL(/\/suivi\/(site|chantiers|direction|president|elevage|production|bu)/, {
    timeout: 15000,
  });
}
const shot = (page, name, fullPage = true) =>
  page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage });

(async () => {
  execFileSync("mkdir", ["-p", SHOTS]);
  execFileSync("psql", [...PG, "-q", "-f", "supabase/seed/suivi_test_production_sites.sql"]);
  const podor = db("select id from suivi_sites where nom='Podor'");
  // Le plan de Podor est saisi à l'écran ; son réalisé TEST est gardé.
  db(`delete from suivi_objectifs where site_id='${podor}'`);
  const browser = await chromium.launch();

  // 1. Responsable production (ordinateur) : Podor, maïs 640 t, récolte oct.-nov.
  const resp = await browser.newPage({ viewport: { width: 1360, height: 900 } });
  resp.on("dialog", (d) => d.accept());
  await login(resp, "ibrahima.faye@demo.melifera.test");
  await resp.goto(`${APP}/suivi/production/objectifs?annee=${AN}&site=${podor}`);
  await resp.waitForSelector("text=Quantité à produire");
  await resp.getByLabel("Quantité à produire Maïs Podor").fill("640");
  for (let m = 1; m <= 12; m++) {
    const nom = [
      "janvier",
      "février",
      "mars",
      "avril",
      "mai",
      "juin",
      "juillet",
      "août",
      "septembre",
      "octobre",
      "novembre",
      "décembre",
    ][m - 1];
    await resp.getByLabel(`Maïs ${nom}`, { exact: true }).fill(m === 10 || m === 11 ? "320" : "0");
  }
  await resp.waitForSelector("text=Entièrement réparti");
  await resp.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await resp.waitForSelector("text=Objectifs Maïs · Podor enregistrés");
  check(
    "Plan de Podor enregistré (année + 12 mois)",
    db(
      `select count(*) || '/' || sum(quantite) filter (where mois is null) || '/' || sum(quantite) filter (where mois is not null) from suivi_objectifs where site_id='${podor}' and produit_id='mais'`,
    ) === "13/640.00/640.00",
  );
  await shot(resp, "01-responsable-objectifs-podor");

  // Modifier une superficie (Diacksao 2 : totale 8 ha).
  const d2 = db("select id from suivi_sites where nom='Diacksao 2'");
  await resp.goto(`${APP}/suivi/production/objectifs?annee=${AN}&site=${d2}`);
  await resp.getByRole("button", { name: "Superficies et cultures" }).click();
  await resp.getByLabel("Superficie totale (ha)").fill("8");
  await resp.getByRole("button", { name: "Enregistrer le site" }).click();
  await resp.waitForSelector("text=Site enregistré");
  check(
    "Superficie modifiée",
    db(`select superficie_ha from suivi_sites where id='${d2}'`) === "8.00",
  );
  await shot(resp, "02-responsable-site-cultures");

  // 2. DG : Production sur ordinateur, année à date.
  const dg = await browser.newPage({ viewport: { width: 1360, height: 900 } });
  await login(dg, "dg@demo.melifera.test");
  check("La DG arrive sur la vue d'ensemble des BU", dg.url().includes("/suivi/bu"), dg.url());
  await dg.goto(`${APP}/suivi/production?annee=${AN}&t=0`);
  await dg.waitForSelector("text=Part de chaque site");
  await dg.waitForTimeout(800);
  const texte = await dg.locator("main").innerText();
  check("Météo de l'année à date avec un score", /Année à date/.test(texte) && /\d+ %/.test(texte));
  check("Ngazobil en orage (63 % de l'attendu)", /Ngazobil[\s\S]{0,40}Orage/.test(texte));
  check("Sites exploités : total", texte.includes("exploités sur"));
  await shot(dg, "03-dg-production-ordinateur");
  await dg
    .locator("section", { has: dg.getByRole("heading", { name: /Part de chaque site/ }) })
    .screenshot({ path: `${SHOTS}/04-dg-part-sites-sorgho.png` });

  // 3. Présidence : téléphone, lecture seule.
  const ctxPres = await browser.newContext({ ...devices["iPhone 13"] });
  const pres = await ctxPres.newPage();
  await login(pres, "president@demo.melifera.test");
  check(
    "La Présidence arrive sur la vue d'ensemble des BU",
    pres.url().includes("/suivi/bu"),
    pres.url(),
  );
  await pres.goto(`${APP}/suivi/production`);
  await pres.waitForSelector("text=Part de chaque site");
  await pres.waitForTimeout(800);
  check(
    "Pas de bouton d'édition pour la Présidence",
    (await pres.getByText("Objectifs par site").count()) === 0,
  );
  await shot(pres, "05-president-production-telephone");
  await shot(pres, "06-president-production-telephone-haut", false);
  await pres.getByRole("tab", { name: "Citron" }).click();
  await pres
    .locator("section", { has: pres.getByRole("heading", { name: /Part de chaque site/ }) })
    .screenshot({ path: `${SHOTS}/07-president-part-sites-citron.png` });
  await pres.goto(`${APP}/suivi/production/objectifs?annee=${AN}&site=${podor}`);
  await pres.waitForSelector("text=Quantité à produire");
  check(
    "Objectifs en lecture seule pour la Présidence",
    (await pres.locator("input").count()) === 0,
  );

  await browser.close();
  const ko = results.filter((r) => !r.ok);
  console.log(`\n${results.length - ko.length}/${results.length} vérifications réussies`);
  process.exit(ko.length ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
