/**
 * Vue d'ensemble des BU : la CEO (ordinateur) et le Président (téléphone)
 * arrivent sur les 4 BU ; Production ouvre l'écran Production, les autres
 * BU montrent le responsable et ses chantiers. Un directeur n'y a pas accès.
 *
 * Prérequis : base locale réinitialisée (tests/db/reset.sh), doublure
 * Supabase sur 127.0.0.1:54321, application sur 127.0.0.1:8080.
 *   node tests/e2e/vue-bu.cjs
 */
const { chromium, devices } = require("playwright");
const { execFileSync } = require("node:child_process");

const APP = process.env.APP_URL ?? "http://127.0.0.1:8080";
const SHOTS = process.env.SHOTS_DIR ?? "/tmp/claude-0/shots/vue-bu";
const PG = ["-h", "/var/tmp/pgsuivi", "-p", "54329", "-U", "postgres", "-d", "suivi_test"];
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
  await page.waitForURL(/\/suivi\/(site|chantiers|direction|elevage|production|bu)/, {
    timeout: 15000,
  });
}
const shot = (page, name, fullPage = true) =>
  page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage });

(async () => {
  execFileSync("mkdir", ["-p", SHOTS]);
  execFileSync("psql", [...PG, "-q", "-f", "supabase/seed/suivi_test_production_sites.sql"]);
  // Comptes de démonstration reliés aux responsables de BU.
  db(`update suivi_invitations set user_id = null where id in ('gora-faye','bertrand-moliere')`);
  db(`update suivi_bu_taches set maj_le = null, maj_par = null`);
  db(`delete from suivi_bu_objectifs where objectif like 'Clôture%'`);
  db(
    `update suivi_invitations set user_id = (select id from auth.users where email='moussa.sarr@demo.melifera.test') where id='gora-faye'`,
  );
  db(
    `update suivi_invitations set user_id = (select id from auth.users where email='ibrahima.faye@demo.melifera.test') where id='bertrand-moliere'`,
  );
  const browser = await chromium.launch();

  // 1. CEO sur ordinateur.
  const dg = await browser.newPage({ viewport: { width: 1360, height: 900 } });
  await login(dg, "dg@demo.melifera.test");
  check("La CEO arrive sur la vue d'ensemble des BU", dg.url().endsWith("/suivi/bu"), dg.url());
  await dg.waitForSelector("[data-testid=bu-mflow]");
  await dg.waitForSelector("text=Météo du");
  await dg.waitForTimeout(1200);
  const t = await dg.locator("main").innerText();
  for (const nom of ["Production", "Immobilier", "Valorisation et dev", "MFlow"])
    check(`Carte ${nom}`, t.includes(nom));
  check(
    "Valorisation reliée au compte du responsable",
    /Valorisation et dev[\s\S]*Moussa Sarr/.test(t),
  );
  check(
    "MFlow : Amadou Cissé, compte pas encore activé",
    /Amadou Cissé\s*· compte pas encore activé/.test(t),
  );
  check(
    "Logos : MFlow sur sa carte, Melifera sur les 3 autres",
    (await dg.locator("[data-testid=bu-mflow] img[alt=MFlow]").count()) === 1 &&
      (await dg.locator("[data-testid=cartes-bu] img[alt=Melifera]").count()) === 3,
  );
  await shot(dg, "01-ceo-vue-ensemble-ordinateur");

  check(
    "Menu : plus de Production, Élevage ni Résultats",
    (await dg.locator("header nav").innerText()).match(/Production|Élevage|Résultats/) === null,
    await dg.locator("header nav").innerText(),
  );
  check(
    "Immobilier en retard (objectifs du fichier)",
    /Immobilier[\s\S]*En retard[\s\S]*12 objectifs/.test(t),
  );
  await dg.click("[data-testid=bu-production]");
  await dg.waitForURL(/\/suivi\/production$/);
  await dg.waitForSelector("text=Météo de la production");
  check("Production ouvre l'écran Production actuel", true);
  const onglets = await dg.locator("[data-testid=onglets-production]").innerText();
  check(
    "Onglets Production / Élevage / Résultats dans la BU",
    /Production[\s\S]*Élevage[\s\S]*Résultats/.test(onglets),
  );
  await dg.locator("[data-testid=onglets-production]").getByText("Élevage").click();
  await dg.waitForURL(/\/suivi\/elevage\/synthese$/);
  await dg.waitForTimeout(600);
  await shot(dg, "01b-ceo-production-onglets", false);
  await dg.locator("[data-testid=onglets-production]").getByText("Résultats").click();
  await dg.waitForURL(/\/suivi\/resultats$/);
  check("Onglet Résultats", true);

  await dg.goto(`${APP}/suivi/bu/immobilier`);
  await dg.waitForSelector("[data-testid=objectif]");
  await dg.waitForTimeout(1200);
  check("Immobilier : 12 objectifs", (await dg.locator("[data-testid=objectif]").count()) === 12);
  await shot(dg, "08-ceo-immobilier-objectifs");

  await dg.goto(`${APP}/suivi/bu`);
  await dg.click("[data-testid=bu-valorisation]");
  await dg.waitForURL(/\/suivi\/bu\/valorisation$/);
  await dg.waitForSelector("[data-testid=chantiers-bu] a");
  const n = await dg.locator("[data-testid=chantiers-bu] a").count();
  check("Valorisation : les chantiers de son responsable", n === 2, `${n}`);
  check("Valorisation : lien Stock viande", (await dg.getByText("Stock viande").count()) > 0);
  await dg.waitForTimeout(800);
  await shot(dg, "02-ceo-bu-valorisation");
  await dg.goto(`${APP}/suivi/bu/mflow`);
  await dg.waitForSelector("text=Tableaux de la BU");
  check(
    "MFlow : lien Charges",
    (await dg.locator("main").getByText("Charges", { exact: true }).count()) > 0,
  );
  await shot(dg, "03-ceo-bu-mflow");

  // 2. Président sur téléphone.
  const ctx = await browser.newContext({ ...devices["iPhone 13"] });
  const pres = await ctx.newPage();
  await login(pres, "president@demo.melifera.test");
  check("Le Président arrive sur la vue d'ensemble", pres.url().endsWith("/suivi/bu"), pres.url());
  await pres.waitForSelector("[data-testid=bu-mflow]");
  await pres.waitForSelector("text=Météo du");
  await pres.waitForTimeout(1200);
  await shot(pres, "04-president-telephone-haut", false);
  await shot(pres, "05-president-telephone-complet");
  await pres.click("[data-testid=bu-immobilier]");
  await pres.waitForURL(/\/suivi\/bu\/immobilier$/);
  await pres.waitForSelector("[data-testid=chantiers-bu] a");
  await pres.waitForTimeout(800);
  check(
    "Le Président n'a pas « Nouveau chantier »",
    (await pres.getByText("Nouveau chantier").count()) === 0,
  );
  await shot(pres, "06-president-bu-immobilier");

  // 3. Bertrand (responsable de l'Immobilier) : ses objectifs, filtres, mise à jour.
  const be = await browser.newPage({ viewport: { width: 1360, height: 900 } });
  await login(be, "ibrahima.faye@demo.melifera.test");
  await be.getByRole("link", { name: "Objectifs Immobilier" }).first().click();
  await be.waitForURL(/\/suivi\/bu\/immobilier$/);
  await be.waitForSelector("[data-testid=objectif]");
  check("Bertrand : entrée de menu « Objectifs Immobilier »", true);
  await be.getByRole("button", { name: "Omawa" }).click();
  check("Filtre Omawa : 5 objectifs", (await be.locator("[data-testid=objectif]").count()) === 5);
  await be.getByRole("button", { name: "Tout afficher" }).click();
  await be.getByRole("button", { name: /Blocages ouverts/ }).click();
  const nb = await be.locator("[data-testid=objectif]").count();
  check("Filtre blocages ouverts", nb === 4, `${nb}`);
  await be.getByRole("button", { name: "Tout afficher" }).click();
  await be.getByRole("button", { name: "Tout déplier" }).click();
  await be.waitForTimeout(1000);
  await shot(be, "09-bertrand-objectifs-deplies");
  await be.getByRole("button", { name: "Tout replier" }).click();
  await be
    .locator("[data-testid=objectif] button[aria-expanded]", { hasText: "Mise en conformité" })
    .click();
  await be
    .getByRole("button", { name: "Mettre à jour : Dépose des citernes et reprise de la plomberie" })
    .click();
  await be.getByRole("radio", { name: "En cours" }).click();
  await be.getByLabel("Point de blocage").fill("Attente du plombier");
  await be.getByRole("button", { name: "Enregistrer" }).click();
  await be.waitForSelector("text=Attente du plombier");
  check(
    "Bertrand met à jour une tâche",
    db(
      "select statut || '|' || blocage from suivi_bu_taches where nom like 'Dépose des citernes%'",
    ) === "en_cours|Attente du plombier",
  );
  await be.waitForTimeout(500);
  await shot(be, "10-bertrand-tache-mise-a-jour", false);
  // Bertrand ajoute un objectif à Sandiara 2 avec deux tâches et leurs délais.
  await be.getByRole("button", { name: "Nouvel objectif" }).click();
  const form = be.locator("[data-testid=form-objectif]");
  await form.getByRole("radio", { name: "Melifera" }).click();
  await form.getByLabel("Site ou activité").fill("Sandiara 2");
  await form.getByLabel("Porteur").first().fill("Bertrand");
  await form.getByLabel("Objectif", { exact: true }).fill("Clôture du site de Sandiara 2");
  await form.getByLabel("Échéance de l'objectif").fill("2027-03-31");
  await form.getByLabel("Tâche 1", { exact: true }).fill("Commander le grillage");
  await form.getByLabel("Délai de la tâche 1").fill("2027-01-15");
  await form.getByRole("button", { name: "Ajouter une tâche" }).click();
  await form.getByLabel("Tâche 2", { exact: true }).fill("Poser la clôture");
  await form.getByLabel("Délai de la tâche 2").fill("2027-03-15");
  await shot(be, "13-bertrand-nouvel-objectif", false);
  await form.getByRole("button", { name: "Enregistrer l'objectif" }).click();
  await be.waitForSelector("text=Clôture du site de Sandiara 2");
  check(
    "Bertrand crée un objectif et ses tâches avec délais",
    db(
      "select o.lieu || '|' || o.echeance || '|' || count(t.*) || '|' || min(t.echeance) from suivi_bu_objectifs o join suivi_bu_taches t on t.objectif_id = o.id where o.objectif = 'Clôture du site de Sandiara 2' group by o.lieu, o.echeance",
    ) === "Sandiara 2|2027-03-31|2|2027-01-15",
  );
  // Il repousse le délai d'une tâche.
  await be.getByRole("button", { name: "Mettre à jour : Commander le grillage" }).click();
  const ft = be.locator("[data-testid=form-tache]");
  await ft.getByLabel("Délai").fill("2027-01-31");
  await ft.getByLabel("Priorité").selectOption("Priorité 2");
  await ft.getByRole("button", { name: "Enregistrer" }).click();
  await be.waitForTimeout(800);
  check(
    "Délai et priorité modifiés",
    db(
      "select echeance || '|' || priorite from suivi_bu_taches where nom = 'Commander le grillage'",
    ) === "2027-01-31|Priorité 2",
  );
  check(
    "Panneau Délais",
    /Délais[\s\S]*dépassé/.test(await be.locator("[data-testid=prochains-delais]").innerText()),
  );
  await be.waitForTimeout(600);
  await be
    .locator("[id^=objectif-]", { hasText: "Clôture du site de Sandiara 2" })
    .scrollIntoViewIfNeeded();
  await shot(be, "14-bertrand-objectif-cree", false);
  // Il retire la seconde tâche.
  await be.getByRole("button", { name: "Mettre à jour : Poser la clôture" }).click();
  await be.getByRole("button", { name: "Retirer la tâche" }).click();
  await be.getByRole("button", { name: "Oui, retirer" }).click();
  await be.waitForTimeout(800);
  check(
    "Tâche retirée",
    db("select count(*) from suivi_bu_taches where nom = 'Poser la clôture'") === "0",
  );

  const ctxB = await browser.newContext({ ...devices["iPhone 13"] });
  const bt = await ctxB.newPage();
  await login(bt, "ibrahima.faye@demo.melifera.test");
  await bt.goto(`${APP}/suivi/bu/immobilier`);
  await bt.waitForSelector("[data-testid=objectif]");
  await bt.waitForTimeout(1200);
  await shot(bt, "11-bertrand-telephone-haut", false);
  await shot(bt, "12-bertrand-telephone-complet");

  // 4. Un directeur (Moussa, responsable de la Valorisation) n'y a pas accès.
  const dir = await browser.newPage({ viewport: { width: 1360, height: 900 } });
  await login(dir, "moussa.sarr@demo.melifera.test");
  check(
    "Le directeur n'a pas l'entrée « Vue d'ensemble »",
    (await dir.getByText("Vue d'ensemble").count()) === 0,
  );
  await dir.goto(`${APP}/suivi/bu`);
  await dir.waitForSelector("text=Accès non autorisé");
  check("Le directeur est refusé sur /suivi/bu", true);
  await shot(dir, "07-directeur-acces-refuse");

  await browser.close();
  const ko = results.filter((r) => !r.ok);
  console.log(`\n${results.length - ko.length}/${results.length} vérifications OK`);
  process.exit(ko.length ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
