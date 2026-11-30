/**
 * Requêtes d'achat : connexion par compte et cloisonnement, de bout en bout,
 * avec des comptes distincts dans des sessions de navigateur séparées.
 *
 * Prérequis (voir tests/e2e/README.md) : base locale réinitialisée puis
 * `bun test tests/db` (qui pose les données de départ), doublure Supabase sur
 * 127.0.0.1:54321, application sur 127.0.0.1:8080 avec VITE_SUIVI_DEMO=true.
 *   node tests/e2e/achats.cjs
 */
const { chromium } = require("playwright");
const { execFileSync } = require("node:child_process");

const APP = process.env.APP_URL ?? "http://127.0.0.1:8080";
const API = process.env.API_URL ?? "http://127.0.0.1:54321";
const SHOTS = process.env.SHOTS_DIR ?? "/tmp/claude-0/shots";
const results = [];

function db(query) {
  return execFileSync("psql", [
    "-h", "/var/tmp/pgsuivi", "-p", "54329", "-U", "postgres", "-d", "suivi_test", "-tAc", query,
  ])
    .toString()
    .trim();
}
function check(name, cond, detail = "") {
  results.push({ name, ok: Boolean(cond), detail });
  console.log(`${cond ? "✔" : "✘"} ${name}${detail ? ` — ${detail}` : ""}`);
}
const EMAILS = {
  "Ousmane Ba": "ousmane.ba@demo.melifera.test",
  "Fatou Diallo": "fatou.diallo@demo.melifera.test",
  "Direction générale": "dg@demo.melifera.test",
};
async function demoLogin(page, nom, roleLabel) {
  await page.goto(`${APP}/`);
  await page.waitForSelector("button[type=submit]:not([disabled])");
  await page.fill("#email", EMAILS[nom]);
  await page.fill("#password", "Pilote-2026!");
  await page.click("button[type=submit]");
  await page.getByText(`Bonjour ${nom}`).waitFor({ timeout: 15000 });
  await page.getByRole("button", { name: new RegExp(roleLabel) }).click();
  await page.waitForURL(/tableau-de-bord|mes-actions/, { timeout: 15000 });
}
async function formLogin(page, email, password) {
  await page.goto(`${APP}/`);
  await page.waitForSelector("button[type=submit]:not([disabled])");
  await page.fill("#email", email);
  await page.fill("#password", password);
  await page.click("button[type=submit]");
}
async function listText(page) {
  await page.goto(`${APP}/requetes`);
  // Chaque compte testé a au moins une requête : attendre qu'elles soient chargées.
  await page.getByText(/^REQ-\d{4}-\d+$/).first().waitFor({ timeout: 15000 });
  await page.waitForLoadState("networkidle");
  return page.locator("main").innerText();
}
/** Appel direct de l'API avec le jeton de la personne connectée (contourne l'écran). */
async function api(page, method, path, body) {
  return page.evaluate(
    async ({ API, method, path, body }) => {
      const k = Object.keys(localStorage).find((x) => x.endsWith("-auth-token"));
      const token = JSON.parse(localStorage.getItem(k)).access_token;
      const r = await fetch(API + path, {
        method,
        headers: {
          apikey: "x",
          authorization: `Bearer ${token}`,
          "content-type": "application/json",
          prefer: "return=representation",
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      return { status: r.status, body: await r.json().catch(() => null) };
    },
    { API, method, path, body },
  );
}

(async () => {
  // Données de départ propres à ce parcours.
  db(`update auth.users set encrypted_password = crypt('Essai-2026!', gen_salt('bf'))
      where email in ('maodo@exemple.test', 'inconnu@exemple.test')`);
  db(`insert into requests (id, reference, requester_id, requester_name, business_unit_id, status, data) values
      ('71000000-0000-4000-8000-000000000001', 'x', 'demo-fatou', 'Fatou Diallo', 'bu-trans', 'soumise',
       '{"subject": "Achat de bocaux Fatou"}'::jsonb)
      on conflict (id) do nothing`);
  db(`update requests set data = data || '{"subject": "Ruches Maodo (réelle)"}'::jsonb
      where id = '70000000-0000-4000-8000-000000000001'`);
  db(`update requests set data = data || '{"subject": "Extracteur Ousmane"}'::jsonb
      where id = '70000000-0000-4000-8000-000000000003'`);
  const refs = Object.fromEntries(
    db(`select id || '|' || reference from requests`).split("\n").map((l) => l.split("|")),
  );
  const ref = (id) => refs[id];
  const R = {
    maodo: "70000000-0000-4000-8000-000000000001",
    gora: "70000000-0000-4000-8000-000000000002",
    ousmane: "70000000-0000-4000-8000-000000000003",
    fatou: "71000000-0000-4000-8000-000000000001",
  };

  const browser = await chromium.launch();
  const ctx = () => browser.newContext({ viewport: { width: 1280, height: 900 } });

  // 1. Sans connexion, rien n'est accessible.
  const anon = await (await ctx()).newPage();
  await anon.goto(`${APP}/requetes`);
  await anon.getByText("Connexion requise").waitFor({ timeout: 15000 });
  check("sans connexion, la liste des requêtes demande de se connecter", true);
  await formLogin(anon, "maodo@exemple.test", "mauvais");
  await anon.getByText("Adresse ou mot de passe incorrect.").waitFor({ timeout: 10000 });
  check("un mauvais mot de passe est refusé", true);

  // 2. Ousmane (Responsable de BU, démo) : ne voit que ses requêtes.
  const ousmane = await (await ctx()).newPage();
  await demoLogin(ousmane, "Ousmane Ba", "Responsable de BU");
  let txt = await listText(ousmane);
  check("Ousmane voit sa requête", txt.includes(ref(R.ousmane)), ref(R.ousmane));
  check("Ousmane ne voit pas celle de Fatou", !txt.includes(ref(R.fatou)));
  check("Ousmane ne voit aucune vraie requête", !txt.includes(ref(R.maodo)) && !txt.includes(ref(R.gora)));
  await ousmane.screenshot({ path: `${SHOTS}/achats-ousmane-liste.png` });

  await ousmane.goto(`${APP}/requetes/${R.fatou}`);
  await ousmane.waitForLoadState("networkidle");
  const fiche = await ousmane.locator("body").innerText();
  check("en accès direct, Ousmane n'ouvre pas la requête de Fatou", !fiche.includes("Achat de bocaux Fatou"));

  // Brouillon créé depuis l'écran : le demandeur est imposé par la base.
  await ousmane.goto(`${APP}/nouvelle-requete`);
  await ousmane.getByLabel("Objet de la requête").fill("Brouillon e2e Ousmane");
  await ousmane.getByLabel("Business Unit").click();
  await ousmane.getByRole("option").first().click();
  await ousmane.getByRole("button", { name: "Enregistrer un brouillon" }).click();
  await ousmane.waitForTimeout(1500);
  const draft = db(`select requester_id || '|' || requester_name || '|' || status from requests
                    where data->>'subject' = 'Brouillon e2e Ousmane'`);
  check("Ousmane crée un brouillon à son nom", draft === "demo-ousmane|Ousmane Ba|brouillon", draft);

  const lecture = await api(ousmane, "GET", "/rest/v1/requests?select=requester_id");
  const auteurs = [...new Set((lecture.body ?? []).map((r) => r.requester_id))];
  check("par l'API, Ousmane ne reçoit que ses requêtes", auteurs.length === 1 && auteurs[0] === "demo-ousmane", auteurs.join(","));
  const forge = await api(ousmane, "PATCH", `/rest/v1/requests?id=eq.${R.ousmane}`, { validation_administrative: "validee" });
  check("par l'API, Ousmane ne peut pas valider sa requête", forge.status === 403, `HTTP ${forge.status}`);
  const politique = await api(ousmane, "PATCH", "/rest/v1/app_settings?key=eq.melifera-demo", { value: {} });
  check("par l'API, Ousmane ne peut pas modifier la Politique d'achat", Array.isArray(politique.body) && politique.body.length === 0, `HTTP ${politique.status}, ${JSON.stringify(politique.body).slice(0, 60)}`);
  await ousmane.goto(`${APP}/parametres`);
  await ousmane.waitForLoadState("networkidle");
  check("l'écran Paramètres reste fermé à Ousmane", !/Enregistrer la politique d'achat/.test(await ousmane.locator("body").innerText()));

  // 3. Fatou, autre session : ne voit pas le brouillon d'Ousmane.
  const fatou = await (await ctx()).newPage();
  await demoLogin(fatou, "Fatou Diallo", "Responsable de BU");
  txt = await listText(fatou);
  check("Fatou voit sa requête", txt.includes(ref(R.fatou)));
  check("Fatou ne voit ni la requête ni le brouillon d'Ousmane", !txt.includes(ref(R.ousmane)) && !txt.includes("Brouillon e2e Ousmane"));

  // 4. Administrateur de démonstration : toute la démo, aucune vraie requête.
  const dg = await (await ctx()).newPage();
  await demoLogin(dg, "Direction générale", "Administrateur");
  txt = await listText(dg);
  check("l'administrateur démo voit les requêtes d'Ousmane et de Fatou", txt.includes(ref(R.ousmane)) && txt.includes(ref(R.fatou)));
  check("l'administrateur démo ne voit aucune vraie requête", !txt.includes(ref(R.maodo)) && !txt.includes(ref(R.gora)));
  const avant = db(`select value::text from app_settings where key = 'melifera'`);
  await dg.goto(`${APP}/parametres`);
  const zone = dg.locator("textarea").last();
  await zone.waitFor({ timeout: 15000 });
  await zone.fill(`${await zone.inputValue()}\nCatégorie e2e`);
  await dg.getByRole("button", { name: "Enregistrer la politique d'achat" }).click();
  await dg.waitForTimeout(1500);
  check("l'administrateur modifie la Politique d'achat de la démo", db(`select value->'opexCategories' ? 'Catégorie e2e' from app_settings where key = 'melifera-demo'`) === "t");
  check("la vraie Politique d'achat n'a pas bougé", db(`select value::text from app_settings where key = 'melifera'`) === avant);
  await dg.screenshot({ path: `${SHOTS}/achats-dg-parametres.png` });

  // 5. Vrai compte (Maodo) : ses requêtes réelles uniquement.
  const maodo = await (await ctx()).newPage();
  await formLogin(maodo, "maodo@exemple.test", "Essai-2026!");
  await maodo.getByText("Bonjour Maodo Wandianga").waitFor({ timeout: 15000 });
  await maodo.getByRole("button", { name: /Responsable de BU/ }).click();
  await maodo.waitForURL(/tableau-de-bord/);
  txt = await listText(maodo);
  check("Maodo voit sa vraie requête", txt.includes(ref(R.maodo)));
  check("Maodo ne voit ni le brouillon de Gora ni la démo", !txt.includes(ref(R.gora)) && !txt.includes(ref(R.ousmane)) && !txt.includes(ref(R.fatou)));
  await maodo.screenshot({ path: `${SHOTS}/achats-maodo-liste.png` });

  // Déconnexion : la liste redevient inaccessible.
  await maodo.getByRole("button", { name: /Maodo Wandianga/ }).click();
  await maodo.getByRole("menuitem", { name: "Se déconnecter" }).click();
  await maodo.waitForURL(`${APP}/`);
  await maodo.goto(`${APP}/requetes`);
  await maodo.getByText("Connexion requise").waitFor({ timeout: 15000 });
  check("après déconnexion, la liste demande de se reconnecter", true);

  // 6. Compte sans profil Achats.
  const inconnu = await (await ctx()).newPage();
  await formLogin(inconnu, "inconnu@exemple.test", "Essai-2026!");
  await inconnu.getByText("Compte sans accès aux requêtes").waitFor({ timeout: 15000 });
  check("un compte sans profil Achats n'a accès à rien", true);
  await inconnu.screenshot({ path: `${SHOTS}/achats-sans-profil.png` });

  await browser.close();
  const ko = results.filter((r) => !r.ok);
  console.log(`\n${results.length - ko.length}/${results.length} vérifications réussies.`);
  process.exit(ko.length ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
