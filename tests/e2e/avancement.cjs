/**
 * Qui note l'avancement : le directeur confie une tâche à une personne de
 * l'équipe ; cette personne la met à jour depuis son téléphone ; le directeur
 * valide le livrable ; la DG peut corriger ; le Président lit seulement.
 *
 * Prérequis : base locale réinitialisée (tests/db/reset.sh), doublure
 * Supabase sur 127.0.0.1:54321, application sur 127.0.0.1:8080.
 *   node tests/e2e/avancement.cjs
 */
const { chromium, devices } = require("playwright");
const { execFileSync } = require("node:child_process");

const APP = process.env.APP_URL ?? "http://127.0.0.1:8080";
const SHOTS = process.env.SHOTS_DIR ?? "/tmp/claude-0/shots";
const CH = "c0000000-0000-4000-8000-000000000003"; // chambres froides, directeur Moussa
const results = [];

function db(query) {
  return execFileSync("psql", ["-h", "/var/tmp/pgsuivi", "-p", "54329", "-U", "postgres", "-d", "suivi_test", "-tAc", query])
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
  await page.fill("#password", "Pilote-2026!");
  await page.click("button[type=submit]");
  await page.waitForURL(/\/suivi\/(site|chantiers|direction|president)/, { timeout: 15000 });
}
const inDays = (n) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

(async () => {
  const browser = await chromium.launch();
  const desk = { viewport: { width: 1280, height: 900 } };

  // 1. Moussa (directeur) confie une tâche à Ibrahima, choisi dans l'équipe.
  const moussa = await (await browser.newContext(desk)).newPage();
  await login(moussa, "moussa.sarr@demo.melifera.test");
  await moussa.goto(`${APP}/suivi/tache/${CH}`);
  await moussa.locator("#responsable-equipe option", { hasText: "Ibrahima Faye" }).waitFor({ state: "attached", timeout: 15000 });
  await moussa.fill("#nom", "Pose des panneaux isolants");
  await moussa.selectOption("#responsable-equipe", { label: "Ibrahima Faye" });
  await moussa.fill("#livrable", "Panneaux posés et contrôlés");
  await moussa.fill("#echeance", inDays(20));
  await moussa.click("button[type=submit]");
  await moussa.waitForURL(new RegExp(`/suivi/chantiers/${CH}$`), { timeout: 15000 });
  const lien = db(
    `select (select nom from suivi_profils where id = responsable_id) from suivi_taches where nom = 'Pose des panneaux isolants'`,
  );
  check("la tâche est liée au compte d'Ibrahima", lien === "Ibrahima Faye", lien);

  // 2. Ibrahima, sur téléphone, la retrouve dans « Mes chantiers » et la met à jour.
  const ibra = await (await browser.newContext(devices["iPhone 13"])).newPage();
  await login(ibra, "ibrahima.faye@demo.melifera.test");
  const carte = ibra.getByTestId("carte-chantier").filter({ hasText: "chambres froides" });
  await carte.waitFor({ timeout: 15000 });
  check(
    "le responsable voit le chantier dans « Mes chantiers », avec sa tâche",
    (await carte.innerText()).includes("Vous êtes responsable de : Pose des panneaux isolants"),
  );
  await carte.click();
  await ibra.getByText("Grandes tâches").waitFor({ timeout: 15000 });
  const boutons = await ibra.getByRole("button", { name: /Mettre à jour l'avancement de/ }).count();
  check("il n'a le bouton de mise à jour que sur sa tâche", boutons === 1, `${boutons} bouton(s)`);
  check(
    "il ne fait pas le point complet du chantier",
    (await ibra.getByRole("link", { name: /Faire le point/ }).count()) === 0,
  );
  await ibra.getByRole("button", { name: "Mettre à jour l'avancement de Pose des panneaux isolants" }).click();
  const form = ibra.getByTestId("maj-Pose des panneaux isolants");
  await form.getByRole("button", { name: "50 %" }).click();
  await form.locator("textarea").fill("Moitié des panneaux posés côté nord");
  await ibra.screenshot({ path: `${SHOTS}/avancement-telephone.png` });
  check(
    "le responsable ne peut pas valider le livrable",
    (await form.getByText("Livrable vérifié et validé").count()) === 0,
  );
  await form.getByRole("button", { name: "Enregistrer" }).click();
  await ibra.getByTestId("avancement-Pose des panneaux isolants").getByText("50 %").waitFor({ timeout: 15000 });
  const j = db(`select texte from suivi_journal where chantier_id = '${CH}' order by id desc limit 1`);
  check("l'avancement est enregistré et le commentaire est au journal", j.includes("Moitié des panneaux posés côté nord"), j);

  // 3. Moussa voit 50 % et valide le livrable à 100 %.
  await moussa.reload();
  await moussa.getByTestId("avancement-Pose des panneaux isolants").getByText("50 %").waitFor({ timeout: 15000 });
  check("le directeur voit la mise à jour du responsable", true);
  await moussa.getByRole("button", { name: "Mettre à jour l'avancement de Pose des panneaux isolants" }).click();
  const f2 = moussa.getByTestId("maj-Pose des panneaux isolants");
  await f2.getByRole("button", { name: "100 %" }).click();
  await f2.getByLabel(/Livrable vérifié et validé/).check();
  await f2.getByRole("button", { name: "Enregistrer" }).click();
  await moussa.waitForFunction(
    () => !document.querySelector('[aria-label="Mettre à jour l\'avancement de Pose des panneaux isolants"]'),
    null,
    { timeout: 15000 },
  );
  check(
    "le directeur valide le livrable",
    db(`select validee from suivi_taches where nom = 'Pose des panneaux isolants'`) === "t",
  );

  // 4. La DG corrige l'avancement d'une autre tâche, tracé au journal.
  const dg = await (await browser.newContext(desk)).newPage();
  await login(dg, "dg@demo.melifera.test");
  await dg.goto(`${APP}/suivi/chantiers/${CH}`);
  const btn = dg.getByRole("button", { name: /Mettre à jour l'avancement de/ }).first();
  await btn.waitFor({ timeout: 15000 });
  await btn.click();
  await dg.getByText("Correction de la Direction générale").waitFor();
  await dg.getByRole("button", { name: "25 %" }).click();
  await dg.getByRole("button", { name: "Enregistrer" }).click();
  await dg.waitForFunction(() => !document.querySelector("form[data-testid^=maj-]"), null, { timeout: 15000 });
  const jdg = db(`select texte from suivi_journal where chantier_id = '${CH}' order by id desc limit 1`);
  check("la correction de la DG est notée au journal", /Correction de la DG/.test(jdg), jdg);

  // 5. Le Président lit sans pouvoir modifier.
  const pres = await (await browser.newContext(desk)).newPage();
  await login(pres, "president@demo.melifera.test");
  await pres.goto(`${APP}/suivi/chantiers/${CH}`);
  await pres.getByText("Grandes tâches").waitFor({ timeout: 15000 });
  check(
    "le Président n'a aucun bouton de mise à jour",
    (await pres.getByRole("button", { name: /Mettre à jour l'avancement/ }).count()) === 0,
  );

  await browser.close();
  const ko = results.filter((r) => !r.ok);
  console.log(`\n${results.length - ko.length}/${results.length} vérifications réussies.`);
  process.exit(ko.length ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
