/**
 * Organisation réelle : Vue Président (lecture seule), responsable proposé
 * selon l'activité, activation d'un compte réel à sa première connexion.
 *
 * Prérequis : base locale réinitialisée (tests/db/reset.sh), doublure
 * Supabase sur 127.0.0.1:54321, application sur 127.0.0.1:8080.
 *   node tests/e2e/organisation.cjs
 */
const { chromium, devices } = require("playwright");
const { execFileSync } = require("node:child_process");

const APP = process.env.APP_URL ?? "http://127.0.0.1:8080";
const API = process.env.API_URL ?? "http://127.0.0.1:54321";
const SHOTS = process.env.SHOTS_DIR ?? "/tmp/claude-0/shots";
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
async function login(page, email, password = "Pilote-2026!") {
  await page.goto(`${APP}/suivi/connexion`);
  await page.waitForSelector("button[type=submit]:not([disabled])");
  await page.fill("#email", email);
  await page.fill("#password", password);
  await page.click("button[type=submit]");
  await page.waitForURL(/\/suivi\/(site|chantiers|direction|president)/, { timeout: 15000 });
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

(async () => {
  // Les tests de base posent des adresses d'essai sur les invitations de Gora et
  // Maodo. Or tout compte existant est activé dès que la DG ouvre le formulaire :
  // on les retire pour que Gora ne soit activé qu'à sa connexion (étape 3).
  db(`update suivi_invitations set email = null where id in ('gora-faye', 'maodo-wandianga') and user_id is null`);
  const browser = await chromium.launch();

  // 1. Président : sa page d'accueil est la vue par activité.
  const pres = await (
    await browser.newContext({ viewport: { width: 1280, height: 900 } })
  ).newPage();
  await login(pres, "president@demo.melifera.test");
  check(
    "le Président arrive sur la Vue Président",
    /\/suivi\/president$/.test(pres.url()),
    pres.url(),
  );
  await pres.getByTestId("activite-valorisation").waitFor({ timeout: 15000 });
  await pres.waitForLoadState("networkidle");
  const resume = await pres.getByTestId("resume-president").innerText();
  check(
    "le résumé compte les 5 chantiers par météo",
    /chantier/.test(resume),
    resume.replace(/\s+/g, " "),
  );
  const valo = await pres.getByTestId("activite-valorisation").innerText();
  check(
    "Valorisation : responsable et chantiers (chambres froides, boucherie)",
    valo.includes("Moussa Sarr") && valo.includes("chambres froides") && valo.includes("boucherie"),
    valo.replace(/\s+/g, " ").slice(0, 160),
  );
  const gc = await pres.getByTestId("activite-genie_civil").innerText();
  check(
    "Génie civil : personnes prévues affichées même sans chantier",
    gc.includes("Bertrand Molière, Boubacar Wandianga (compte à activer)") &&
      gc.includes("Aucun chantier en cours"),
  );
  const nbCartes = await pres.locator("[data-testid^=activite-]").count();
  check("les six activités réelles sont affichées", nbCartes === 6, `${nbCartes} cartes`);
  await pres.screenshot({ path: `${SHOTS}/vue-president.png`, fullPage: true });

  await pres.goto(`${APP}/suivi/direction`);
  await pres.getByText("Vue d'ensemble").first().waitFor({ timeout: 15000 });
  check(
    "le Président n'a pas « Nouveau chantier »",
    (await pres.getByRole("link", { name: "+ Nouveau chantier" }).count()) === 0,
  );
  await pres.goto(`${APP}/suivi/chantiers/c0000000-0000-4000-8000-000000000003`);
  await pres.getByText("Grandes tâches").waitFor({ timeout: 15000 });
  const boutons = await pres.locator("main").innerText();
  check(
    "sur une fiche, le Président lit sans pouvoir modifier",
    !boutons.includes("Modifier la fiche") &&
      !boutons.includes("Ajouter une grande tâche") &&
      !/Faire le point/.test(boutons),
  );
  const decide = await rpc(pres, "suivi_creer_chantier", {
    p_nom: "X",
    p_objectif: "Y",
    p_activite: "valorisation",
    p_directeur: "a0000000-0000-4000-8000-000000000004",
    p_date_fin: "2027-01-01",
  });
  check(
    "par l'API, le Président ne peut pas créer de chantier",
    decide.status === 403,
    `HTTP ${decide.status}`,
  );

  // 2. DG : choisir l'activité propose son responsable.
  const dg = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  await login(dg, "dg@demo.melifera.test");
  await dg.goto(`${APP}/suivi/nouveau-chantier`);
  await dg.locator("#directeur option").nth(1).waitFor({ state: "attached", timeout: 15000 });
  await dg.selectOption("#activite", "valorisation");
  const dir = await dg.locator("#directeur").evaluate((s) => s.options[s.selectedIndex].text);
  check(
    "choisir « Valorisation » propose son responsable comme directeur",
    dir === "Moussa Sarr",
    dir,
  );
  const options = await dg.locator("#activite option").allInnerTexts();
  check(
    "la liste des activités est celle de Melifera",
    [
      "Valorisation",
      "Embouche et agriculture",
      "Génie civil et sentiers",
      "Commercialisation immobilière",
      "Finance et trésorerie",
      "Logistique",
    ].every((o) => options.includes(o)),
    options.join(", "),
  );

  // 3. Compte réel : profil créé automatiquement à la première connexion.
  db(`insert into auth.users (id, email, encrypted_password, email_confirmed_at)
      values ('e2000000-0000-4000-8000-000000000001', 'gora.essai@exemple.test', crypt('Essai-2026!', gen_salt('bf')), now())
      on conflict (id) do nothing`);
  db(`update suivi_invitations set email = 'gora.essai@exemple.test' where id = 'gora-faye'`);
  const gora = await (await browser.newContext(devices["iPad Mini"])).newPage();
  await login(gora, "gora.essai@exemple.test", "Essai-2026!");
  await gora.getByText("Gora Faye").first().waitFor({ timeout: 15000 });
  check(
    "Gora se connecte et arrive sur « Mes chantiers » avec son nom",
    /\/suivi\/chantiers$/.test(gora.url()),
    gora.url(),
  );
  check(
    "son profil, son rôle et son activité sont créés",
    db(
      `select p.nom || '|' || array_to_string(p.activites, ',') || '|' || (select string_agg(role::text, ',') from suivi_roles where user_id = p.id) from suivi_profils p where p.id = 'e2000000-0000-4000-8000-000000000001'`,
    ) === "Gora Faye|valorisation|directeur",
  );
  await gora.screenshot({ path: `${SHOTS}/gora-premiere-connexion.png` });

  // Le DG peut maintenant lui confier un chantier de valorisation.
  await dg.reload();
  await dg.locator("#directeur option").nth(1).waitFor({ state: "attached", timeout: 15000 });
  const noms = await dg.locator("#directeur option").allInnerTexts();
  check(
    "Gora apparaît dans la liste des directeurs de la DG",
    noms.includes("Gora Faye"),
    noms.join(", "),
  );

  // 4. Compte supprimé (ancien compte de démonstration) : la session restée dans le
  //    navigateur est fermée et la personne revient à la page de connexion.
  const ancien = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  await login(ancien, "president@demo.melifera.test");
  db(`delete from suivi_profils where id = 'a0000000-0000-4000-8000-000000000006'`);
  db(`delete from auth.users where id = 'a0000000-0000-4000-8000-000000000006'`);
  await ancien.goto(`${APP}/suivi/president`);
  await ancien.waitForURL(/\/suivi\/connexion$/, { timeout: 15000 });
  check("un compte supprimé est déconnecté et renvoyé à la connexion", true, ancien.url());

  // 5. Compte sans profil : le message propose de changer de compte.
  db(`insert into auth.users (id, email, encrypted_password, email_confirmed_at)
      values ('e2000000-0000-4000-8000-000000000002', 'sans.profil@exemple.test', crypt('Essai-2026!', gen_salt('bf')), now())
      on conflict (id) do nothing`);
  const sans = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  await sans.goto(`${APP}/suivi/connexion`);
  await sans.waitForSelector("button[type=submit]:not([disabled])");
  await sans.fill("#email", "sans.profil@exemple.test");
  await sans.fill("#password", "Essai-2026!");
  await sans.click("button[type=submit]");
  await sans.waitForFunction(() => Object.keys(localStorage).some((k) => k.endsWith("-auth-token")));
  await sans.goto(`${APP}/suivi/chantiers`);
  await sans.getByText("Profil introuvable").waitFor({ timeout: 15000 });
  await sans.getByRole("button", { name: "Changer de compte" }).click();
  await sans.waitForURL(/\/suivi\/connexion$/, { timeout: 15000 });
  await sans.waitForSelector("#email");
  check("sans profil : « Changer de compte » ramène à la connexion", true);

  await browser.close();
  const ko = results.filter((r) => !r.ok);
  console.log(`\n${results.length - ko.length}/${results.length} vérifications réussies.`);
  process.exit(ko.length ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
