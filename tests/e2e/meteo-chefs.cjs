/**
 * Test d'acceptation « Météo des chefs de chantier », entre sessions séparées.
 *
 * Prérequis : base locale réinitialisée + données de test
 *   tests/db/reset.sh
 *   psql … -f supabase/seed/suivi_test_meteo_chefs.sql
 * puis doublure Supabase et application lancées (voir README.md) :
 *   node tests/e2e/meteo-chefs.cjs
 *
 * Aucune page n'est rechargée côté Direction : chaque changement doit y
 * apparaître tout seul.
 */
const { chromium, devices } = require("playwright");
const { execFileSync } = require("node:child_process");

const APP = process.env.APP_URL ?? "http://127.0.0.1:8080";
const SHOTS = process.env.SHOTS_DIR ?? "/tmp/claude-0/shots";
const PASSWORD = "Pilote-2026!";
const CHEF_TEST = "Chef Test Météo";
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
async function login(page, email, to) {
  await page.goto(`${APP}/suivi/connexion`);
  await page.waitForSelector("button[type=submit]:not([disabled])");
  await page.fill("#email", email);
  await page.fill("#password", PASSWORD);
  await page.click("button[type=submit]");
  await page.waitForURL(/\/suivi\/(site|chantiers|direction)/, { timeout: 15000 });
  if (to) await page.goto(`${APP}${to}`);
}
const ligne = (page, nom) => page.getByTestId("ligne-chef").filter({ has: page.getByTestId("chef-nom").getByText(nom, { exact: true }) });
async function etatChef(page, nom) {
  const l = ligne(page, nom);
  return {
    score: await l.getByTestId("chef-score").innerText().catch(() => null),
    niveau: (await l.getByTestId("chef-niveau").innerText()).split("·")[0].trim(),
    scene: await l.getByTestId("chef-meteo").locator(".wxs").getAttribute("data-meteo"),
    alerte: await l.getByTestId("alerte-critique").innerText().catch(() => ""),
    couverture: await l.getByTestId("chef-couverture").innerText(),
  };
}
/** Attend qu'une condition devienne vraie sans recharger la page ; renvoie la durée. */
async function attendre(fn, timeout = 30000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    if (await fn().catch(() => false)) return Date.now() - t0;
    await new Promise((r) => setTimeout(r, 250));
  }
  return null;
}

(async () => {
  const browser = await chromium.launch();
  const ctxDg = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  const ctxDgTel = await browser.newContext(devices["Pixel 7"]);
  const ctxChef = await browser.newContext(devices["Pixel 7"]);
  const ctxMoussa = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const dg = await ctxDg.newPage();
  const dgTel = await ctxDgTel.newPage();
  const chef = await ctxChef.newPage();
  const moussa = await ctxMoussa.newPage();
  let chargements = 0;
  dg.on("load", () => chargements++);

  // --- Session 1 : Direction, onglet depuis la vue Direction -------------
  await login(dg, "dg@demo.melifera.test");
  await dg.getByRole("navigation", { name: "Vue Direction" }).getByRole("link", { name: "Météo des chefs" }).click();
  await dg.waitForURL(/meteo-chefs/);
  await ligne(dg, CHEF_TEST).waitFor();
  chargements = 0;
  await login(dgTel, "dg@demo.melifera.test", "/suivi/meteo-chefs");
  await ligne(dgTel, CHEF_TEST).waitFor();

  const avant = await etatChef(dg, CHEF_TEST);
  check("Départ · score du chef de test = 62,5", avant.score === "62,5", JSON.stringify(avant));
  check("Départ · météo « Éclaircie » (scène couvert/orange)", avant.niveau === "Éclaircie" && avant.scene === "orange");
  check("Départ · alerte « 1 chantier critique » visible", avant.alerte.startsWith("1 chantier critique"), avant.alerte.split("\n")[0]);
  check("Départ · l'alerte donne cause et action attendue", avant.alerte.includes("Acompte du frigoriste non versé") && avant.alerte.includes("Valider le versement de l'acompte"));
  check("Départ · couverture « 4 chantiers renseignés sur 4 »", avant.couverture.includes("4 chantiers renseignés sur 4"), avant.couverture);
  const premiers = await dg.getByTestId("chef-nom").allInnerTexts();
  check("Tri · le chef avec un chantier critique est en tête", premiers[0] === CHEF_TEST, premiers.join(", "));
  const kpi = await dg.getByTestId("nb-critiques").innerText();
  check("Vue d'ensemble · nombre de critiques bloqués ou en retard = 1", /\b1\b/.test(kpi), kpi.replace(/\n/g, " "));
  await ligne(dg, CHEF_TEST).getByTestId("chef-meteo").click();
  await dg.getByTestId("fiche-chef").waitFor();
  const expl = await dg.getByTestId("chef-explication").innerText();
  check("Clic sur un chef · le calcul est expliqué", expl.includes("62,5") && expl.includes("Éclaircie"), expl);
  const ficheTitre = await dg.getByTestId("selection-titre").innerText();
  const ficheChantiers = await dg.getByTestId("fiche-chef-chantier").allInnerTexts();
  check(
    "Clic sur un chef · ce qu'il a à faire : ses 4 chantiers, tâches, dernier point, blocage",
    ficheTitre === `Ce que ${CHEF_TEST} a à faire` && ficheChantiers.length === 4 &&
      ficheChantiers.every((t) => t.includes("GRANDES TÂCHES") || t.includes("Grandes tâches")) &&
      ficheChantiers.some((t) => t.includes("Installation du groupe froid") && t.includes("Valider le versement de l'acompte")) &&
      ficheChantiers.every((t) => t.includes("Dernier point")),
    `${ficheTitre} · ${ficheChantiers.length} chantiers`,
  );
  // Sur téléphone aussi.
  await ligne(dgTel, CHEF_TEST).getByTestId("chef-meteo").tap();
  await dgTel.getByTestId("fiche-chef").waitFor();
  check("Clic sur un chef (téléphone) · la fiche s'ouvre", (await dgTel.getByTestId("fiche-chef-chantier").count()) === 4);
  await dgTel.screenshot({ path: `${SHOTS}/meteo-chefs-telephone-fiche-chef.png`, fullPage: true });
  await dg.screenshot({ path: `${SHOTS}/meteo-chefs-ordinateur-fiche-chef.png`, fullPage: true });
  await dgTel.getByRole("link", { name: "Fermer la sélection" }).tap();
  await dg.getByTestId("meteo-globale").click();
  check("Toucher · la météo globale est expliquée", (await dg.getByTestId("explication-globale").innerText()).includes("même poids"));
  await dg.screenshot({ path: `${SHOTS}/meteo-chefs-ordinateur-depart.png`, fullPage: true });
  await dgTel.screenshot({ path: `${SHOTS}/meteo-chefs-telephone-depart.png`, fullPage: true });

  // --- Session 3 : Moussa enregistre un point « Bloqué » -----------------
  await login(moussa, "moussa.sarr@demo.melifera.test");
  await moussa.getByTestId("carte-chantier").filter({ hasText: "chambres froides" }).click();
  await moussa.getByRole("link", { name: /Faire le point/ }).click();
  await moussa.waitForSelector("button[type=submit]:not([disabled])");
  await moussa.fill("#avancement", "65");
  await moussa.locator("label", { hasText: "Bloqué" }).click();
  await moussa.fill("#cause", "Le frigoriste exige 50 % d'acompte avant de commander.");
  await moussa.fill("#decision", "Valider l'acompte ou changer de frigoriste");
  await moussa.fill("#echeance", db("select (current_date + 3)::text"));
  await moussa.click("button[type=submit]");
  await moussa.getByTestId("blocage").waitFor();
  const tMoussa = await attendre(async () => (await ligne(dg, "Moussa Sarr").getByTestId("segment-rouge").count()) === 1);
  check("Direct · le point de Moussa apparaît chez la Direction sans recharger", tMoussa !== null, `${tMoussa} ms`);

  // Clic sur le segment rouge de Moussa : uniquement ses chantiers rouges (ordinateur puis téléphone).
  for (const [p, label] of [[dg, "ordinateur"], [dgTel, "téléphone"]]) {
    if (p === dgTel) await attendre(async () => (await ligne(dgTel, "Moussa Sarr").getByTestId("segment-rouge").count()) === 1);
    const seg = ligne(p, "Moussa Sarr").getByTestId("segment-rouge");
    if (p === dgTel) await seg.tap();
    else await seg.click();
    await p.getByTestId("selection").waitFor();
    const titre = await p.getByTestId("selection-titre").innerText();
    const items = await p.getByTestId("selection-chantier").allInnerTexts();
    const attendus = db("select count(*) from suivi_chantiers where directeur_id='a0000000-0000-4000-8000-000000000004'");
    check(
      `Segment rouge de Moussa (${label}) · uniquement ses chantiers rouges`,
      titre.startsWith("Moussa Sarr · Bloqués ou en retard (1)") && items.length === 1 && items[0].includes("chambres froides") && items.every((t) => t.includes("Chef : Moussa Sarr")),
      `${titre} · ${items.length} chantier(s) sur ${attendus} de Moussa`,
    );
  }
  await dgTel.screenshot({ path: `${SHOTS}/meteo-chefs-telephone-segment-rouge-moussa.png`, fullPage: true });

  // Cercles par activité : la part rouge de « Valorisation » (la moitié de l'anneau : chambres froides rouge, boucherie dans les délais).
  for (const [p, label] of [[dg, "ordinateur"], [dgTel, "téléphone"]]) {
    await p.goto(`${APP}/suivi/meteo-chefs`);
    const donut = p.getByTestId("donut-valorisation");
    await donut.waitFor();
    await attendre(async () => (await p.getByTestId("donut-valorisation-part-rouge").count()) === 1);
    await donut.scrollIntoViewIfNeeded();
    const box = await donut.boundingBox();
    // Point sur l'anneau (épaisseur 22 px) au milieu de la part rouge : l'anneau part
    // du haut et tourne dans le sens des aiguilles d'une montre.
    const frac = await p.getByTestId("donut-valorisation-part-rouge").evaluate((c) => {
      const C = 2 * Math.PI * c.r.baseVal.value;
      const dash = parseFloat(c.getAttribute("stroke-dasharray"));
      return (-parseFloat(c.getAttribute("stroke-dashoffset")) + dash / 2) / C;
    });
    await p.waitForTimeout(800); // fin de l'animation de l'anneau
    const R = box.width / 2 - 11;
    const x = box.x + box.width / 2 + R * Math.sin(2 * Math.PI * frac);
    const y = box.y + box.height / 2 - R * Math.cos(2 * Math.PI * frac);
    if (p === dgTel) await p.touchscreen.tap(x, y);
    else await p.mouse.click(x, y);
    await p.getByTestId("selection").waitFor();
    const titre = await p.getByTestId("selection-titre").innerText();
    const items = await p.getByTestId("selection-chantier").allInnerTexts();
    check(
      `Cercle par activité (${label}) · la part rouge n'ouvre que les chantiers rouges de l'activité`,
      titre.startsWith("Valorisation · Bloqués ou en retard (1)") && items.length === 1 && items[0].includes("chambres froides"),
      titre,
    );
    const centre = await p.getByTestId("donut-global").innerText();
    check(`Cercle global (${label}) · météo globale et nombre de chantiers au centre`, /chantiers/.test(centre), centre.replace(/\n/g, " "));
    await p.goto(`${APP}/suivi/meteo-chefs`);
    await p.getByTestId("donut-global").waitFor();
    await p.screenshot({ path: `${SHOTS}/meteo-activites-${label}.png`, fullPage: false });
  }
  chargements = 0;

  // --- Session 2 : le chef de test lève le blocage du chantier orange ----
  await login(chef, "chef.test.meteo@demo.melifera.test");
  await chef.getByTestId("carte-chantier").filter({ hasText: "TEST météo — orange" }).click();
  await chef.getByRole("button", { name: /Confirmer que le blocage est levé/ }).click();
  await chef.getByTestId("meteo-label").getByText("Dans les délais").waitFor({ timeout: 10000 });
  check("Session 2 · la fiche du chantier orange passe « Dans les délais »", true);
  const tLevee = await attendre(async () => (await etatChef(dg, CHEF_TEST)).score === "75");
  const apres = await etatChef(dg, CHEF_TEST);
  check("Direct · la barre du chef se met à jour sans recharger", tLevee !== null, `${tLevee} ms`);
  check("Après · score = 75", apres.score === "75", JSON.stringify(apres));
  check("Après · icône soleil (« Soleil »)", apres.niveau === "Soleil" && apres.scene === "vert");
  check("Après · l'alerte critique reste affichée", apres.alerte.startsWith("1 chantier critique"));
  const segs = await ligne(dg, CHEF_TEST).getByTestId("compte-vert").innerText();
  check("Après · 3 chantiers dans les délais", segs.startsWith("3"), segs);
  await attendre(async () => (await etatChef(dgTel, CHEF_TEST)).score === "75");
  const tel = await etatChef(dgTel, CHEF_TEST);
  check("Après · même résultat sur le téléphone de la Direction", tel.score === "75" && tel.niveau === "Soleil" && tel.alerte.startsWith("1 chantier critique"));
  await dg.screenshot({ path: `${SHOTS}/meteo-chefs-ordinateur-apres.png`, fullPage: true });
  await dgTel.screenshot({ path: `${SHOTS}/meteo-chefs-telephone-apres.png`, fullPage: true });

  // --- Échéance critique dépassée ----------------------------------------
  db("update suivi_taches set critique = true, echeance = current_date - 1 where id = 'f0000000-0000-4000-8000-0000000000e1'");
  const tRetard = await attendre(async () => (await etatChef(dg, CHEF_TEST)).alerte.startsWith("2 chantiers critiques"));
  check("Direct · une échéance critique dépassée passe le chantier au rouge", tRetard !== null, `${tRetard} ms`);
  await dg.getByTestId("nb-critiques").click();
  await dg.getByTestId("selection").waitFor();
  const crit = await dg.getByTestId("selection-chantier").allInnerTexts();
  check("Vue d'ensemble · le nombre de critiques ouvre les dossiers concernés", crit.length === 3, crit.map((t) => t.split("\n")[0]).join(" | "));

  check("Aucun rechargement de la page Direction pendant le test", chargements === 0, `${chargements} chargement(s) complet(s)`);

  await browser.close();
  const ko = results.filter((r) => !r.ok);
  console.log(`\n${results.length - ko.length}/${results.length} vérifications réussies`);
  process.exit(ko.length ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
