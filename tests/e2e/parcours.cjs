/**
 * Tests de bout en bout des deux parcours, avec des comptes distincts dans
 * des sessions de navigateur séparées (contextes Playwright isolés).
 *
 * Prérequis (voir tests/e2e/README.md) : base locale réinitialisée,
 * doublure Supabase sur 127.0.0.1:54321, application sur 127.0.0.1:8080.
 *   node tests/e2e/parcours.cjs
 */
const { chromium, devices } = require("playwright");
const { execFileSync } = require("node:child_process");

const APP = process.env.APP_URL ?? "http://127.0.0.1:8080";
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
async function peser(page, boucle, poids) {
  await page.getByRole("link", { name: "Peser un bovin" }).click();
  await page.waitForSelector("button[type=submit]:not([disabled])");
  await page.fill("#boucle", boucle);
  await page.fill("#poids", String(poids));
  await page.click("button[type=submit]");
  const confirm = page.getByTestId("confirmation-pesee");
  await confirm.waitFor({ timeout: 15000 });
  const text = await confirm.innerText();
  return text;
}
const backToSite = (page) => page.getByRole("link", { name: /Retour à/ }).click();

(async () => {
  const browser = await chromium.launch();
  const tablet = { ...devices["iPad Mini"] };
  const phone = { ...devices["Pixel 7"] };

  // ------------------------------------------------------------------
  // Parcours 1 — du terrain au chantier
  // ------------------------------------------------------------------
  const ctxChef = await browser.newContext(tablet);
  const ctxDir = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const chef = await ctxChef.newPage();
  const dir = await ctxDir.newPage();

  await login(chef, "ousmane.ba@demo.melifera.test");
  await chef
    .locator("h1", { hasText: "Jolofira" })
    .waitFor({ timeout: 10000 })
    .catch(() => {});
  check(
    "P1 · le chef de site arrive sur « Mon site » (Jolofira)",
    (await chef.locator("h1").innerText()).includes("Jolofira"),
  );

  const before = Number(db("select count(*) from suivi_pesees"));
  const t1 = await peser(chef, "bv-018", 192.5);
  check(
    "P1 · pesée en ligne confirmée « Pesée enregistrée »",
    t1.includes("Pesée enregistrée"),
    t1.split("\n")[0],
  );
  const row = db(
    "select s.nom || '|' || p.date_pesee || '|' || pr.nom || '|' || p.poids_kg from suivi_pesees p join suivi_bovins b on b.id=p.bovin_id join suivi_sites s on s.id=p.site_id join suivi_profils pr on pr.id=p.auteur_id where b.boucle='BV-018' order by p.recue_le desc limit 1",
  );
  check(
    "P1 · base partagée : site, date et auteur enregistrés",
    row.startsWith("Jolofira|") && row.includes("|Ousmane Ba|192.5"),
    row,
  );
  await chef.screenshot({ path: `${SHOTS}/p1-pesee-enregistree-tablette.png` });

  await login(dir, "ibrahima.faye@demo.melifera.test");
  await dir.getByTestId("carte-chantier").filter({ hasText: "lot V1" }).click();
  await dir.getByTestId("compteur-peses").waitFor();
  const expected = db(
    "select count(distinct p.bovin_id) from suivi_pesees p join suivi_bovins b on b.id=p.bovin_id where b.lot_id='d0000000-0000-4000-8000-000000000001' and p.date_pesee between date_trunc('month', current_date)::date and current_date",
  );
  const compteur = await dir.getByTestId("compteur-peses").innerText();
  check(
    "P1 · le directeur voit le nombre de bovins distincts pesés sur la période",
    compteur.startsWith(`${expected} bovin`) && compteur.includes("sur 7"),
    compteur.replace(/\n/g, " "),
  );
  await dir.getByRole("button", { name: "Voir les pesées" }).click();
  const liste = await dir.getByTestId("liste-pesees-lot").innerText();
  check(
    "P1 · il consulte les pesées correspondantes (BV-018 par Ousmane Ba)",
    liste.includes("BV-018") && liste.includes("Ousmane Ba"),
  );
  await dir.screenshot({ path: `${SHOTS}/p1-directeur-pesees-lot.png`, fullPage: true });

  // Coupure réseau sur la tablette
  await backToSite(chef);
  await ctxChef.setOffline(true);
  const t2 = await peser(chef, "BV-019", 201);
  check(
    "P1 · hors connexion : « En attente de synchronisation »",
    t2.includes("En attente de synchronisation"),
  );
  await backToSite(chef);
  const t3 = await peser(chef, "BV-020", 187);
  await backToSite(chef);
  const attente = await chef.getByTestId("attente-sync").innerText();
  check(
    "P1 · Mon site liste les 2 pesées en attente",
    attente.includes("(2)") && attente.includes("BV-019") && attente.includes("BV-020"),
    t3.split("\n")[1],
  );
  await chef.screenshot({ path: `${SHOTS}/p1-attente-synchronisation-tablette.png` });
  const pendingDb = db(
    "select count(*) from suivi_pesees p join suivi_bovins b on b.id=p.bovin_id where b.boucle in ('BV-019','BV-020')",
  );
  check("P1 · rien n'est arrivé en base pendant la coupure", pendingDb === "0");

  // Retour du réseau : la première réponse se perd après réception par le serveur
  let lost = 0;
  await chef.route("**/rest/v1/rpc/suivi_enregistrer_pesee", async (route) => {
    if (lost === 0) {
      lost++;
      await route.fetch(); // le serveur reçoit et enregistre…
      await route.abort("connectionreset"); // …mais la tablette ne reçoit pas la réponse
      return;
    }
    await route.continue();
  });
  await ctxChef.setOffline(false);
  await chef.waitForFunction(() => !document.querySelector('[data-testid="attente-sync"]'), null, {
    timeout: 70000,
  });
  const counts = db(
    "select string_agg(b.boucle || '=' || n, ',' order by b.boucle) from (select bovin_id, count(*) n from suivi_pesees group by bovin_id) x join suivi_bovins b on b.id=x.bovin_id where b.boucle in ('BV-019','BV-020')",
  );
  check(
    "P1 · au retour du réseau, chaque pesée est transmise une seule fois (même si une réponse s'est perdue)",
    counts === "BV-019=1,BV-020=1",
    `${counts} · réponses perdues simulées : ${lost}`,
  );
  check(
    "P1 · total des pesées = avant + 3",
    Number(db("select count(*) from suivi_pesees")) === before + 3,
  );
  await chef.unroute("**/rest/v1/rpc/suivi_enregistrer_pesee");

  await dir.reload();
  await dir.getByTestId("compteur-peses").waitFor();
  const compteur2 = await dir.getByTestId("compteur-peses").innerText();
  check(
    "P1 · le directeur voit les pesées synchronisées",
    compteur2.startsWith(`${Number(expected) + 2} bovin`),
    compteur2.replace(/\n/g, " "),
  );

  // ------------------------------------------------------------------
  // Cloisonnement : une autre cheffe de site
  // ------------------------------------------------------------------
  const ctxFatou = await browser.newContext(phone);
  const fatou = await ctxFatou.newPage();
  await login(fatou, "fatou.diallo@demo.melifera.test");
  await fatou.getByTestId("dernieres-pesees").waitFor();
  await fatou
    .locator("h1", { hasText: "Ngazobil" })
    .waitFor({ timeout: 10000 })
    .catch(() => {});
  const fatouSite = await fatou.locator("h1").innerText();
  const fatouList = await fatou.getByTestId("dernieres-pesees").innerText();
  check(
    "Accès · Fatou (Ngazobil) ne voit que Ngazobil",
    fatouSite.includes("Ngazobil") && !fatouList.includes("BV-"),
    fatouSite,
  );
  await fatou.goto(`${APP}/suivi/site?site=b0000000-0000-4000-8000-000000000001`);
  await fatou.locator("h1").waitFor();
  check(
    "Accès · l'adresse du site Jolofira ne lui ouvre pas Jolofira",
    (await fatou.locator("h1").innerText()).includes("Ngazobil"),
  );
  const api = await fatou.evaluate(async () => {
    const key = Object.keys(localStorage).find((k) => k.includes("auth-token"));
    const token = JSON.parse(localStorage.getItem(key)).access_token;
    const call = (fn, body) =>
      fetch(`http://127.0.0.1:54321/rest/v1/rpc/${fn}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${token}`,
          apikey: "x",
        },
        body: JSON.stringify(body),
      }).then(async (r) => `${r.status} ${(await r.json()).message ?? ""}`);
    return {
      site: await call("suivi_site", { p_site: "b0000000-0000-4000-8000-000000000001" }),
      lot: await call("suivi_pesees_lot", {
        p_lot: "d0000000-0000-4000-8000-000000000001",
        p_du: "2026-01-01",
        p_au: "2026-12-31",
      }),
      pesee: await call("suivi_enregistrer_pesee", {
        p_id: crypto.randomUUID(),
        p_site: "b0000000-0000-4000-8000-000000000001",
        p_boucle: "BV-018",
        p_poids: 200,
        p_date: new Date().toISOString().slice(0, 10),
      }),
    };
  });
  check(
    "Accès · avec sa propre session, l'API refuse la lecture du site Jolofira",
    api.site.startsWith("403"),
    api.site,
  );
  check("Accès · l'API refuse la lecture des pesées du lot V1", api.lot.startsWith("403"), api.lot);
  check("Accès · l'API refuse une pesée sur Jolofira", api.pesee.startsWith("403"), api.pesee);
  await fatou.screenshot({ path: `${SHOTS}/acces-fatou-telephone.png` });

  // ------------------------------------------------------------------
  // Parcours 2 — du chantier à la direction
  // ------------------------------------------------------------------
  const ctxMoussa = await browser.newContext(phone);
  const ctxDg = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  const moussa = await ctxMoussa.newPage();
  const dg = await ctxDg.newPage();

  await login(moussa, "moussa.sarr@demo.melifera.test");
  await moussa.getByTestId("carte-chantier").filter({ hasText: "chambres froides" }).click();
  await moussa.getByRole("link", { name: /Faire le point/ }).click();
  await moussa.waitForSelector("button[type=submit]:not([disabled])");
  await moussa.selectOption("#tache", { label: /Choix du frigoriste/ }).catch(async () => {
    const v = await moussa
      .locator("#tache option", { hasText: "Choix du frigoriste" })
      .getAttribute("value");
    await moussa.selectOption("#tache", v);
  });
  await moussa.fill("#avancement", "70");
  await moussa.locator("label", { hasText: "Bloqué" }).click();
  // Envoi incomplet : validations visibles
  await moussa.click("button[type=submit]");
  const errs = await moussa.getByRole("alert").first().innerText();
  check("P2 · blocage sans cause ni décision attendue refusé à l'écran", errs.includes("Corrigez"));
  await moussa.fill(
    "#cause",
    "Le frigoriste retenu exige 50 % d'acompte avant de commander le matériel.",
  );
  await moussa.fill("#decision", "Valider l'acompte de 50 % ou chercher un autre frigoriste");
  const echeance = db("select (current_date + 3)::text");
  await moussa.fill("#echeance", echeance);
  await moussa.click("button[type=submit]");
  await moussa.getByTestId("blocage").waitFor();
  const b = db(
    "select statut || '|' || (echeance_decision - current_date) || '|' || pr.nom from suivi_blocages bl join suivi_profils pr on pr.id = bl.signale_par order by signale_le desc limit 1",
  );
  check(
    "P2 · le directeur signale le blocage avec décision attendue et date limite",
    b === "ouvert|3|Moussa Sarr",
    b,
  );
  check(
    "P2 · la grande tâche est mise à jour (70 %)",
    db("select avancement from suivi_taches where id='f0000000-0000-4000-8000-000000000022'") ===
      "70",
  );
  await moussa.screenshot({ path: `${SHOTS}/p2-directeur-blocage-telephone.png`, fullPage: true });

  await login(dg, "dg@demo.melifera.test");
  const decCard = dg
    .getByTestId("decisions-attendues")
    .locator("a", { hasText: "chambres froides" });
  await decCard.waitFor();
  const decText = await decCard.innerText();
  check(
    "P2 · la DG voit la décision attendue, la cause et l'échéance",
    decText.includes("acompte") &&
      decText.includes("Valider l'acompte") &&
      /dans 3 j/.test(decText),
    decText.replace(/\n/g, " · "),
  );
  const scene = dg
    .getByTestId("liste-chantiers")
    .locator("a", { hasText: "chambres froides" })
    .locator("[data-meteo]");
  const meteoK = await scene.getAttribute("data-meteo");
  const anim = await scene.locator(".a-bolt").evaluate((el) => getComputedStyle(el).animationName);
  check(
    "P2 · météo animée « Bloqué » (orage) sur le chantier",
    meteoK === "rouge" && anim === "wxBolt",
    `${meteoK} · animation ${anim}`,
  );
  await dg.screenshot({ path: `${SHOTS}/p2-dg-vue-ensemble.png`, fullPage: true });
  await decCard.click();
  await dg.waitForSelector("textarea[id^=dec-]");
  await dg.fill(
    "textarea[id^=dec-]",
    "Acompte de 50 % validé, paiement vendredi par la comptabilité.",
  );
  await dg.getByRole("button", { name: "Consigner la décision" }).click();
  await dg.getByTestId("decision-rendue").waitFor();
  check(
    "P2 · la DG consigne sa décision",
    db(
      "select statut || '|' || pr.nom from suivi_blocages bl join suivi_profils pr on pr.id = bl.decide_par order by signale_le desc limit 1",
    ) === "decide|Direction générale",
  );
  check(
    "P2 · la décision ne lève pas le blocage (météo toujours non verte)",
    (await dg.getByTestId("meteo-label").innerText()) !== "Dans les délais",
    await dg.getByTestId("meteo-label").innerText(),
  );

  await moussa.goto(`${APP}/suivi/chantiers`);
  const recue = moussa.getByTestId("decisions-recues");
  await recue.waitFor();
  check(
    "P2 · le directeur reçoit la décision",
    (await recue.innerText()).includes("Acompte de 50 % validé"),
  );
  await recue.locator("a").first().click();
  await moussa.getByTestId("decision-rendue").waitFor();
  await moussa.screenshot({
    path: `${SHOTS}/p2-directeur-decision-recue-telephone.png`,
    fullPage: true,
  });
  await moussa.fill("input[id^=lev-]", "Acompte versé, commande passée.");
  await moussa.getByRole("button", { name: "Confirmer que le blocage est levé" }).click();
  await moussa.getByText("Blocages levés").waitFor();
  check(
    "P2 · le directeur confirme la levée",
    db(
      "select statut || '|' || pr.nom from suivi_blocages bl join suivi_profils pr on pr.id = bl.leve_par order by signale_le desc limit 1",
    ) === "leve|Moussa Sarr",
  );
  check(
    "P2 · météo revenue au vert après la levée",
    (await moussa.getByTestId("meteo-label").innerText()) === "Dans les délais",
  );

  await dg.goto(`${APP}/suivi/direction`);
  await dg.getByTestId("liste-chantiers").waitFor();
  check(
    "P2 · côté DG, plus de décision en attente sur ce chantier",
    (await dg
      .getByTestId("decisions-attendues")
      .locator("a", { hasText: "chambres froides" })
      .count()) === 0,
  );
  const journal = db(
    "select string_agg(type, ',' order by id) from suivi_journal where chantier_id='c0000000-0000-4000-8000-000000000003'",
  );
  check(
    "P2 · journal immuable complet",
    journal.endsWith("tache,point,blocage,decision,levee"),
    journal,
  );

  // Le cumul de rôles : Ousmane passe de chef de site à directeur
  await chef.getByRole("button", { name: "Mon compte" }).click();
  await chef.getByRole("button", { name: /Directeur de chantier/ }).click();
  await chef.waitForURL(/\/suivi\/chantiers/);
  await chef
    .getByTestId("carte-chantier")
    .first()
    .waitFor({ timeout: 10000 })
    .catch(() => {});
  await chef.screenshot({ path: `${SHOTS}/roles-ousmane-directeur.png` });
  const cartes = await chef.getByTestId("carte-chantier").allInnerTexts();
  check(
    "Rôles · Ousmane cumule chef de site et directeur, et ne voit que son chantier (lot B2)",
    cartes.length === 1 && cartes[0].includes("lot B2"),
    cartes.map((c) => c.split("\n")[1]).join(" | "),
  );

  await browser.close();
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} vérifications réussies`);
  process.exit(failed.length ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(2);
});
