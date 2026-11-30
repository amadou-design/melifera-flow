/**
 * Création d'un chantier par la DG puis de ses grandes tâches par le
 * directeur, avec des comptes distincts dans des sessions séparées.
 *
 * Prérequis (voir tests/e2e/README.md) : base locale réinitialisée,
 * doublure Supabase sur 127.0.0.1:54321, application sur 127.0.0.1:8080.
 *   node tests/e2e/chantiers-taches.cjs
 */
const { chromium, devices } = require("playwright");
const { execFileSync } = require("node:child_process");

const APP = process.env.APP_URL ?? "http://127.0.0.1:8080";
const API = process.env.API_URL ?? "http://127.0.0.1:54321";
const SHOTS = process.env.SHOTS_DIR ?? "/tmp/claude-0/shots";
const PASSWORD = "Pilote-2026!";
const results = [];

function db(query) {
  return execFileSync("psql", [
    "-h",
    "/var/tmp/pgsuivi",
    "-p",
    "54329",
    "-U",
    "postgres",
    "-d",
    "suivi_test",
    "-tAc",
    query,
  ])
    .toString()
    .trim();
}
function check(name, cond, detail = "") {
  results.push({ name, ok: Boolean(cond), detail });
  console.log(`${cond ? "✔" : "✘"} ${name}${detail ? ` — ${detail}` : ""}`);
}
async function login(page, email) {
  await page.goto(`${APP}/suivi/connexion`);
  await page.waitForSelector("button[type=submit]:not([disabled])");
  await page.fill("#email", email);
  await page.fill("#password", PASSWORD);
  await page.click("button[type=submit]");
  await page.waitForURL(/\/suivi\/(site|chantiers|direction)/, { timeout: 15000 });
}
const inDays = (n) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
async function rpc(page, fn, args) {
  return page.evaluate(
    async ({ API, fn, args }) => {
      const k = Object.keys(localStorage).find((x) => x.endsWith("-auth-token"));
      const token = JSON.parse(localStorage.getItem(k)).access_token;
      const r = await fetch(`${API}/rest/v1/rpc/${fn}`, {
        method: "POST",
        headers: {
          apikey: "x",
          authorization: `Bearer ${token}`,
          "content-type": "application/json",
        },
        body: JSON.stringify(args),
      });
      return { status: r.status, body: await r.json().catch(() => null) };
    },
    { API, fn, args },
  );
}

(async () => {
  const browser = await chromium.launch();
  const desk = { viewport: { width: 1280, height: 900 } };

  // 1. La DG crée le chantier et nomme Moussa directeur.
  const dg = await (await browser.newContext(desk)).newPage();
  await login(dg, "dg@demo.melifera.test");
  await dg.getByRole("link", { name: "+ Nouveau chantier" }).click();
  await dg.waitForURL(/nouveau-chantier/);
  await dg.locator("#directeur option").nth(1).waitFor({ state: "attached", timeout: 15000 });
  await dg.click("button[type=submit]");
  check(
    "la fiche vide est refusée avec des messages clairs",
    await dg.getByText("Nommez le directeur du chantier.").isVisible(),
  );
  await dg.fill("#nom", "Ensilage de sorgho 2027");
  await dg.selectOption("#activite", "embouche");
  await dg.fill("#objectif", "200 t d'ensilage stockées avant la saison sèche");
  await dg.selectOption("#directeur", { label: "Moussa Sarr" });
  await dg.fill("#livrables", "Silo couloir réceptionné\n200 t pesées et bâchées");
  await dg.fill("#date-fin", inDays(120));
  await dg.getByLabel("Sandiara").check();
  await dg.screenshot({ path: `${SHOTS}/chantier-nouveau-dg.png` });
  await dg.click("button[type=submit]");
  await dg.waitForURL(/\/suivi\/chantiers\/[0-9a-f-]{36}$/, { timeout: 15000 });
  const chantierId = dg.url().split("/").pop();
  await dg.getByTestId("aucune-tache").waitFor();
  const row = db(
    `select activite || '|' || date_fin || '|' || (select nom from suivi_profils where id = directeur_id) from suivi_chantiers where id = '${chantierId}'`,
  );
  check(
    "la DG crée le chantier : activité, date finale et directeur enregistrés",
    row === `embouche|${inDays(120)}|Moussa Sarr`,
    row,
  );
  const fiche = await dg.locator("main").innerText();
  check(
    "la fiche affiche activité, livrables clés et site",
    /Activité : Embouche et agriculture/.test(fiche) &&
      fiche.includes("Silo couloir réceptionné") &&
      fiche.includes("Sandiara"),
  );

  // 2. Moussa (autre session) voit le chantier et définit les grandes tâches.
  const moussa = await (await browser.newContext(devices["iPad Mini"])).newPage();
  await login(moussa, "moussa.sarr@demo.melifera.test");
  await moussa.getByText("Ensilage de sorgho 2027").first().waitFor({ timeout: 15000 });
  check("le directeur nommé voit son nouveau chantier dans « Mes chantiers »", true);
  await moussa.goto(`${APP}/suivi/chantiers/${chantierId}`);
  check(
    "sans tâche, le directeur n'a pas encore le bouton « Faire le point »",
    (await moussa.getByRole("link", { name: /Faire le point/ }).count()) === 0,
  );
  await moussa.getByRole("link", { name: "+ Ajouter une grande tâche" }).click();
  await moussa.waitForSelector("button[type=submit]:not([disabled])");
  await moussa.fill("#nom", "Commande du silo couloir");
  await moussa.click("button[type=submit]");
  check(
    "une tâche sans responsable ni livrable est refusée",
    await moussa.getByText("Nommez la personne responsable.").isVisible(),
  );
  await moussa.selectOption("#responsable-equipe", { label: "Moussa Sarr" });
  await moussa.fill("#livrable", "Bon de commande signé et acompte versé");
  await moussa.fill("#echeance", inDays(21));
  await moussa.check("#critique");
  await moussa.screenshot({ path: `${SHOTS}/tache-nouvelle-directeur.png` });
  await moussa.click("button[type=submit]");
  await moussa.waitForURL(new RegExp(`/suivi/chantiers/${chantierId}$`), { timeout: 15000 });
  await moussa.getByText("Commande du silo couloir").first().waitFor();
  const t = db(
    `select responsable || '|' || livrable || '|' || echeance || '|' || critique from suivi_taches where chantier_id = '${chantierId}'`,
  );
  check(
    "la tâche est enregistrée : responsable, livrable, échéance, critique",
    t === `Moussa Sarr|Bon de commande signé et acompte versé|${inDays(21)}|true`,
    t,
  );
  check(
    "une fois la tâche créée, « Faire le point » apparaît",
    await moussa.getByRole("link", { name: /Faire le point/ }).isVisible(),
  );

  // Modification de l'échéance : tracée au journal.
  await moussa.getByRole("link", { name: "Modifier la tâche Commande du silo couloir" }).click();
  await moussa.waitForSelector("button[type=submit]:not([disabled])");
  await moussa.fill("#echeance", inDays(28));
  await moussa.click("button[type=submit]");
  await moussa.waitForURL(new RegExp(`/suivi/chantiers/${chantierId}$`), { timeout: 15000 });
  const journal = db(
    `select texte from suivi_journal where chantier_id = '${chantierId}' order by id desc limit 1`,
  );
  check("le report d'échéance est tracé au journal", /échéance .* → /.test(journal), journal);
  await moussa.screenshot({ path: `${SHOTS}/chantier-avec-tache.png`, fullPage: true });

  // 3. La DG voit la tâche en temps réel sur la fiche.
  await dg.reload();
  await dg.getByText("Commande du silo couloir").first().waitFor({ timeout: 15000 });
  check("la DG voit la tâche définie par le directeur", true);

  // 4. Les autres ne peuvent rien.
  const ibra = await (await browser.newContext(desk)).newPage();
  await login(ibra, "ibrahima.faye@demo.melifera.test");
  await ibra.goto(`${APP}/suivi/tache/${chantierId}`);
  await ibra.getByText("Chantier introuvable.").waitFor({ timeout: 15000 });
  check("un autre directeur n'ouvre pas le formulaire de tâche de ce chantier", true);
  const forcé = await rpc(ibra, "suivi_ajouter_tache", {
    p_chantier: chantierId,
    p_nom: "Pirate",
    p_responsable: "X",
    p_livrable: "Y",
    p_echeance: inDays(5),
    p_critique: false,
  });
  check(
    "par l'API, un autre directeur ne peut pas ajouter de tâche",
    forcé.status === 403,
    `HTTP ${forcé.status}`,
  );
  const creationDir = await rpc(ibra, "suivi_creer_chantier", {
    p_nom: "Pirate",
    p_objectif: "X",
    p_activite: "foncier",
    p_directeur: "a0000000-0000-4000-8000-000000000003",
    p_date_fin: inDays(30),
  });
  check(
    "par l'API, un directeur ne peut pas créer de chantier",
    creationDir.status === 403,
    `HTTP ${creationDir.status}`,
  );

  const fatou = await (await browser.newContext(devices["iPad Mini"])).newPage();
  await login(fatou, "fatou.diallo@demo.melifera.test");
  const creationChef = await rpc(fatou, "suivi_creer_chantier", {
    p_nom: "Pirate",
    p_objectif: "X",
    p_activite: "foncier",
    p_directeur: "a0000000-0000-4000-8000-000000000004",
    p_date_fin: inDays(30),
  });
  check(
    "par l'API, un chef de site ne peut pas créer de chantier",
    creationChef.status === 403,
    `HTTP ${creationChef.status}`,
  );
  check(
    "aucun chantier pirate n'a été créé",
    db(`select count(*) from suivi_chantiers where nom = 'Pirate'`) === "0",
  );

  await browser.close();
  const ko = results.filter((r) => !r.ok);
  console.log(`\n${results.length - ko.length}/${results.length} vérifications réussies.`);
  process.exit(ko.length ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
