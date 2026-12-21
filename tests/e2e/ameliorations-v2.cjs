/**
 * Améliorations V2 (notes du 21/12) :
 *  - Kao (responsable embouche) donne les vrais noms des étables et enclos ;
 *  - la tablette (ouvrier) les voit, retrouve ce qu'elle a enregistré, corrige
 *    une pesée du jour (refusé pour une pesée d'hier) ;
 *  - Production : cartes météo cliquables (courbe réel / objectif mensuel,
 *    part de chaque site en camembert), pour Kao, la DG et le Président ;
 *  - saisie de la production par mois et par site.
 *
 * Prérequis : base locale réinitialisée (tests/db/reset.sh puis bun test tests/db),
 * doublure Supabase sur 127.0.0.1:54321, application sur 127.0.0.1:8080.
 *   node tests/e2e/ameliorations-v2.cjs
 */
const { chromium, devices } = require("playwright");
const { execFileSync } = require("node:child_process");

const APP = process.env.APP_URL ?? "http://127.0.0.1:8080";
const API = process.env.API_URL ?? "http://127.0.0.1:54321";
const SHOTS = process.env.SHOTS_DIR ?? "/tmp/claude-0/shots/v2";
const PG = ["-h", "/var/tmp/pgsuivi", "-p", "54329", "-U", "postgres", "-d", "suivi_test"];
const AN = new Date().getFullYear();
const MOIS = new Date().getMonth() + 1;
const results = [];

const db = (q) =>
  execFileSync("psql", [...PG, "-tAc", q])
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
  await page.waitForURL(/\/suivi\/(site|chantiers|direction|president|elevage|production|bu)/, {
    timeout: 15000,
  });
}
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
const shot = (page, name, fullPage = true) =>
  page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage });

(async () => {
  execFileSync("mkdir", ["-p", SHOTS]);
  dbFile("supabase/seed/suivi_test_elevage.sql");
  dbFile("supabase/seed/suivi_test_production_sites.sql");
  const TAB = "e7e1e7e1-0000-4000-8000-0000000000aa";
  db(`insert into auth.users (id, email, encrypted_password, email_confirmed_at)
      values ('${TAB}', 'tablette@demo.melifera.test', crypt('Pilote-2026!', gen_salt('bf')), now()) on conflict do nothing`);
  db(
    `insert into suivi_profils (id, nom, fonction) values ('${TAB}', 'Tablette élevage', 'Saisie des ouvriers') on conflict do nothing`,
  );
  db(`insert into suivi_roles (user_id, role) values ('${TAB}', 'ouvrier') on conflict do nothing`);
  db(
    `insert into suivi_affectations (user_id, site_id) select '${TAB}', id from suivi_sites where code = 'FERME' on conflict do nothing`,
  );
  const ferme = db(`select id from suivi_sites where code='FERME'`);
  // Une pesée d'hier faite par la tablette (posée sans garde, comme reçue hier).
  const hier = db(`set session_replication_role = replica;
    insert into suivi_pesees (id, bovin_id, site_id, poids_kg, date_pesee, auteur_id, saisie_le, recue_le)
    select gen_random_uuid(), b.id, b.site_id, 333, current_date - 1, '${TAB}', now() - interval '1 day', now() - interval '1 day'
      from suivi_bovins b where b.boucle = 'TEST-B002' returning id`)
    .split("\n")
    .find((l) => /^[0-9a-f-]{36}$/.test(l));

  const browser = await chromium.launch();

  // 1. Kao (responsable embouche, ordinateur) : vrais noms des étables / enclos.
  const kao = await (
    await browser.newContext({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: 2 })
  ).newPage();
  kao.on("dialog", (d) => d.accept());
  await login(kao, "ibrahima.faye@demo.melifera.test");
  await kao.goto(`${APP}/suivi/elevage/registre`);
  await kao.waitForSelector("text=Étables et enclos");
  const renommer = async (code, etable, nom) => {
    const libelle = db(`select libelle from suivi_lots where code='${code}'`);
    await kao
      .getByRole("button", {
        name: new RegExp(`^Renommer ${libelle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`),
      })
      .click();
    await kao.getByLabel("Étable", { exact: true }).fill(etable);
    await kao.getByLabel("Nom de l'enclos", { exact: true }).first().fill(nom);
    await kao.click("form >> button:has-text('Enregistrer')");
    await kao.waitForSelector(`text=${nom}`);
  };
  await renommer("TEST-E1", "Étable du baobab", "Grand parc embouche");
  await renommer("TEST-E2", "Étable du baobab", "Parc des veaux");
  check(
    "Kao renomme les enclos avec leur étable",
    db(
      `select string_agg(etable || ' / ' || libelle, ', ' order by code) from suivi_lots where code in ('TEST-E1','TEST-E2')`,
    ) === "Étable du baobab / Grand parc embouche, Étable du baobab / Parc des veaux",
  );
  // Ajouter puis supprimer un enclos vide ; refus pour un enclos occupé.
  await kao.getByLabel("Code de l'enclos").fill("TMP1");
  await kao.getByPlaceholder("Nom (ex. Box des veaux)").fill("Enclos provisoire");
  await kao.click("form >> button:has-text('Ajouter')");
  await kao.waitForSelector("text=Enclos provisoire");
  await kao.getByRole("button", { name: "Supprimer Enclos provisoire" }).click();
  await kao.waitForSelector("text=Enclos supprimé");
  check("Kao ajoute puis supprime un enclos vide", db(`select count(*) from suivi_lots where code='TMP1'`) === "0");
  await kao.getByRole("button", { name: /^Supprimer Étable du baobab · Grand parc embouche/ }).click();
  await kao.waitForSelector("text=Changez-les d'enclos");
  check("un enclos avec des animaux ne se supprime pas", db(`select count(*) from suivi_lots where code='TEST-E1' and supprime_le is null`) === "1");
  // Personnes qui servent : ajouter, renommer, supprimer.
  await kao.getByLabel("Nom de l'ouvrier").fill("Mousa Diop");
  await kao.click("form:has(input[aria-label=\"Nom de l'ouvrier\"]) >> button[type=submit]");
  await kao.getByRole("button", { name: "Renommer Mousa Diop" }).click();
  await kao.getByLabel("Nouveau nom de Mousa Diop").fill("Moussa Diop");
  await kao.click("button:has-text('OK')");
  await kao.waitForSelector("text=Nom modifié");
  await kao.locator("text=Étables et enclos").scrollIntoViewIfNeeded();
  await shot(kao, "01-kao-registre-etables-enclos");
  await kao.getByRole("button", { name: "Supprimer Moussa Diop" }).click();
  await kao.waitForSelector("text=Moussa Diop supprimé");
  check(
    "Kao renomme puis supprime une personne qui sert",
    db(`select count(*) from suivi_ouvriers where nom in ('Mousa Diop','Moussa Diop')`) === "0",
  );

  // 2. Tablette (ouvrier) : noms réels, pesée corrigée le jour même, ses saisies.
  const tabCtx = await browser.newContext({ ...devices["iPad (gen 7)"] });
  const tab = await tabCtx.newPage();
  await login(tab, "tablette@demo.melifera.test");
  await tab.click("text=Donner l'aliment");
  await tab.waitForSelector("text=Étable du baobab");
  const choix = await tab.textContent("[data-testid=enclos-TEST-E1]");
  check(
    "la tablette affiche l'étable et le vrai nom de l'enclos",
    /Grand parc embouche/.test(choix),
    choix.trim(),
  );
  await shot(tab, "02-tablette-enclos-vrais-noms", false);
  await tab.click("[data-testid=enclos-TEST-E1]");
  await tab.click("[data-testid=aliment-maralfalfa]");
  await tab.fill("#quantite", "260");
  await tab.click("button:has-text('TEST Ibou')");
  await tab.click("button[type=submit]");
  await tab.waitForSelector("[data-testid=confirmation-ration]");

  await tab.goto(`${APP}/suivi/elevage/pesee`);
  await tab.waitForSelector("#boucle");
  await tab.fill("#boucle", "TEST-B001");
  await tab.fill("#poids", "351");
  await tab.click("button[type=submit]");
  await tab.waitForSelector("[data-testid=confirmation-pesee]");
  await tab.goto(`${APP}/suivi/elevage`);
  await tab.waitForSelector("text=Ce que j'ai enregistré");
  await tab.waitForSelector("text=Aujourd'hui, vous avez noté");
  const resume = await tab.textContent("text=Aujourd'hui, vous avez noté");
  check(
    "l'ouvrier voit ce qu'il a noté aujourd'hui",
    /1 distribution/.test(resume) && /1 pesée/.test(resume),
    resume.trim(),
  );
  await shot(tab, "03-tablette-ce-que-j-ai-enregistre");
  // Kit « Étable 1 » en bas de la saisie élevage : la maquette se charge et les bovins bougent.
  const cadre = tab.frameLocator("iframe[title='Étable 1 · Melifera']");
  await cadre.locator("h1:has-text('Étable 1')").waitFor({ timeout: 20000 });
  await tab.locator("iframe[title='Étable 1 · Melifera']").scrollIntoViewIfNeeded();
  await tab.waitForTimeout(1500);
  check("le plan animé de l'étable 1 s'affiche en bas de la saisie élevage", (await cadre.locator("#cattle").count()) === 1);
  await shot(tab, "03b-tablette-etable-1", false);
  await tab.click("button:has-text('Corriger')");
  await tab.getByLabel(/Bon poids de TEST-B001/).fill("315");
  await tab.click("form >> button:has-text('Enregistrer')");
  await tab.waitForSelector("text=corrigé, saisi 351");
  check(
    "pesée du jour corrigée ; le premier poids saisi est gardé",
    db(
      `select p.poids_kg || '/' || p.poids_saisi_kg from suivi_pesees p join suivi_bovins b on b.id = p.bovin_id where b.boucle='TEST-B001' and p.date_pesee = current_date`,
    ) === "315.0/351.0",
  );
  await shot(tab, "04-tablette-pesee-corrigee");
  await tab.click("[aria-label='Jour précédent']");
  await tab.waitForSelector("text=Hier");
  await tab.waitForSelector("text=333");
  check(
    "hier : la pesée n'a plus de bouton Corriger",
    (await tab.locator("button:has-text('Corriger')").count()) === 0,
  );
  const refus = await rpc(tab, "suivi_corriger_pesee", { p_id: hier, p_poids: 340 });
  check(
    "hier : la base refuse la correction",
    refus.status >= 400 && /jour même/.test(JSON.stringify(refus.body)),
    JSON.stringify(refus.body).slice(0, 100),
  );
  await shot(tab, "05-tablette-hier-non-modifiable");

  // 3. Production : cartes cliquables (DG ordinateur, Président téléphone).
  const dg = await (
    await browser.newContext({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: 2 })
  ).newPage();
  await login(dg, "dg@demo.melifera.test");
  await dg.goto(`${APP}/suivi/production?annee=${AN}&t=0`);
  await dg.waitForSelector("[data-testid=carte-sorgho]");
  await dg.click("[data-testid=carte-sorgho]");
  await dg.waitForSelector("[data-testid=courbe-produit] .recharts-line-curve", {
    state: "attached",
  });
  await dg.waitForSelector("[data-testid=camembert-sites] .recharts-pie-sector");
  const courbes = await dg.locator("[data-testid=courbe-produit] .recharts-line-curve").count();
  const parts = await dg.locator("[data-testid=camembert-sites] .recharts-pie-sector").count();
  check(
    "carte Sorgho : courbe réel + objectif mensuel et camembert des 3 sites",
    courbes === 2 && parts === 3,
    `${courbes} courbes, ${parts} parts`,
  );
  await dg.waitForTimeout(500);
  await shot(dg, "06-dg-detail-sorgho", false);
  await dg.click("button:has-text('Cumulé')");
  await dg.waitForTimeout(300);
  await shot(dg, "07-dg-detail-sorgho-cumule", false);
  await dg.keyboard.press("Escape");
  await dg.click("[data-testid=carte-lait]");
  // Une ligne d'objectif plate n'a pas de hauteur : attendre qu'elle soit posée.
  await dg.waitForSelector("[data-testid=courbe-produit] .recharts-line-curve", {
    state: "attached",
  });
  await dg.waitForTimeout(300);
  await shot(dg, "08-dg-detail-lait", false);

  const pres = await (await browser.newContext({ ...devices["iPhone 13"] })).newPage();
  await login(pres, "president@demo.melifera.test");
  await pres.goto(`${APP}/suivi/production?annee=${AN}&t=0`);
  await pres.waitForSelector("[data-testid=carte-citron]");
  await pres.click("[data-testid=carte-citron]");
  await pres.waitForSelector("[data-testid=camembert-sites] .recharts-pie-sector");
  check("le Président ouvre le détail d'un produit sur téléphone", true);
  await pres.waitForTimeout(600);
  await shot(pres, "09-president-detail-citron-telephone", false);

  // 4. Saisie par mois et par site (Kao).
  await kao.goto(`${APP}/suivi/production/saisie`);
  await kao.waitForSelector("text=Une case par mois");
  check("la saisie s'ouvre par mois et par site", (await kao.locator("button[aria-pressed=true]:has-text('Par mois et par site')").count()) === 1);
  await kao.click("nav[aria-label=Site] >> button:has-text('Sandiara')");
  const nomMois = [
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
  ][MOIS - 1];
  const caseMois = kao.getByLabel(`Lait Sandiara ${nomMois} (L)`);
  await caseMois.fill("4321");
  await shot(kao, "10-kao-saisie-par-mois", false);
  await kao
    .locator("section", { has: kao.locator("h3", { hasText: /^Lait$/ }) })
    .locator("button:has-text('Enregistrer')")
    .click();
  await kao.waitForSelector("text=mois enregistré");
  const total =
    db(`select sum(quantite) from suivi_production p join suivi_sites s on s.id = p.site_id
    where s.nom='Sandiara' and produit_id='lait' and annulee_le is null
      and extract(year from date_prod) = ${AN} and extract(month from date_prod) = ${MOIS}`);
  check("le mois en cours de Sandiara vaut 4 321 L", Number(total) === 4321, total);
  const futur =
    MOIS < 12
      ? await kao
          .getByLabel(
            `Lait Sandiara ${["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"][MOIS]} (L)`,
          )
          .isDisabled()
      : true;
  check("les mois futurs ne se saisissent pas", futur);
  const tabRefus = await rpc(tab, "suivi_fixer_production_mois", {
    p_produit: "lait",
    p_annee: AN,
    p_site: ferme,
    p_mois: Array(12).fill(null),
  });
  check("l'ouvrier ne peut pas saisir par mois (API)", tabRefus.status >= 400);

  await browser.close();
  const ko = results.filter((r) => !r.ok);
  console.log(`\n${results.length - ko.length}/${results.length} vérifications OK`);
  process.exit(ko.length ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
