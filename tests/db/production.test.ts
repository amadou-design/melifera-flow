/**
 * Objectifs de production par site et par mois (année + 12 mois), cible
 * entreprise, superficies et cultures, saisie du réalisé, bœufs comptés
 * depuis le registre, droits par rôle.
 * Exécuté dans PostgreSQL avec les vraies politiques (voir tests/db/reset.sh).
 */
import { afterAll, describe, expect, test } from "bun:test";
import postgres from "postgres";

const url = process.env.SUIVI_TEST_DB;
const d = url ? describe : describe.skip;
const sql = url
  ? postgres(url, { max: 4, onnotice: () => {} })
  : (null as unknown as ReturnType<typeof postgres>);
afterAll(async () => {
  if (url) await sql.end();
});

const P = {
  maodo: "5a0d0000-0000-4000-8000-000000000001", // directeur embouche et agriculture
  ouvrier: "5a0d0000-0000-4000-8000-000000000002",
  president: "5a0d0000-0000-4000-8000-000000000003",
  autreDir: "5a0d0000-0000-4000-8000-000000000004", // génie civil
  dg: "a0000000-0000-4000-8000-000000000005",
};
const AN = new Date().getFullYear();

class Rollback extends Error {}
type Q = postgres.TransactionSql;
interface Ctx {
  ferme: string;
  champ: string;
}

async function scenario<T>(fn: (q: Q, ctx: Ctx) => Promise<T>): Promise<T> {
  let out: T | undefined;
  try {
    await sql.begin(async (q) => {
      const [{ id: ferme }] = await q`select id from suivi_sites where code = 'FERME'`;
      const [{ id: champ }] =
        await q`insert into suivi_sites (code, nom, activite) values ('CHAMPTEST', 'Champ test', 'agriculture') returning id`;
      for (const [k, id] of Object.entries(P).filter(([k]) => k !== "dg")) {
        await q`insert into auth.users (id, email, email_confirmed_at) values (${id}, ${`${k}@prod.test`}, now())`;
      }
      await q`insert into suivi_profils (id, nom, activites) values
        (${P.maodo}, 'Maodo T', '{embouche}'), (${P.ouvrier}, 'Tablette T', '{}'),
        (${P.president}, 'Pres T', '{}'), (${P.autreDir}, 'Dir T', '{genie_civil}')`;
      await q`insert into suivi_roles (user_id, role) values
        (${P.maodo}, 'directeur'), (${P.ouvrier}, 'ouvrier'), (${P.president}, 'president'), (${P.autreDir}, 'directeur')`;
      await q`insert into suivi_affectations (user_id, site_id) values (${P.ouvrier}, ${ferme})`;
      await q`set local role authenticated`;
      out = await fn(q, { ferme, champ });
      throw new Rollback();
    });
  } catch (e) {
    if (!(e instanceof Rollback)) throw e;
  }
  return out as T;
}

async function as(q: Q, user: string) {
  await q`select set_config('request.jwt.claims', ${JSON.stringify({ sub: user, role: "authenticated" })}, true)`;
}
async function rejects(q: Q, make: (sp: Q) => Promise<unknown>, pattern: RegExp) {
  let err: unknown = null;
  try {
    await q.savepoint((sp) => make(sp as unknown as Q));
  } catch (e) {
    err = e;
  }
  expect(err).not.toBeNull();
  expect(String((err as Error).message)).toMatch(pattern);
}
const fixer = (
  q: Q,
  produit: string,
  t: number | null,
  m: number | null,
  site: string | null,
  quantite: number | null,
) => q`select suivi_fixer_objectif(${produit}, ${AN}, ${t}, ${m}, ${site}, ${quantite}) as r`;
const vue = async (q: Q) => (await q`select suivi_production_annee(${AN}) as v`)[0]!.v;

const plan = (
  q: Q,
  produit: string,
  site: string,
  annuel: number | null,
  mois: (number | null)[] = Array(12).fill(null),
) =>
  q`select suivi_fixer_plan_site(${produit}, ${AN}, ${site}, ${annuel}, ${`{${mois.map((m) => (m === null ? "NULL" : String(m))).join(",")}}`}::numeric[]) as r`;

d("Production — objectifs par site et par mois", () => {
  test("ligne d'un site : année + 12 mois, mise à jour, retrait", async () => {
    const r = await scenario(async (q, c) => {
      await as(q, P.maodo);
      const mois = Array(12).fill(null) as (number | null)[];
      mois[6] = 400;
      mois[7] = 300;
      await plan(q, "sorgho", c.champ, 1200, mois);
      const v1 = (await vue(q)).objectifs as {
        site_id: string;
        mois: number | null;
        trimestre: number | null;
        quantite: string;
      }[];
      // Remplacement complet : plus de doublon, les anciens mois disparaissent.
      await plan(q, "sorgho", c.champ, 900);
      const v2 = (await vue(q)).objectifs.length;
      // Année vide : somme des mois.
      await plan(q, "mais", c.champ, null, [10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10]);
      const mais = (await vue(q)).objectifs.find(
        (o: { produit_id: string; mois: number | null }) =>
          o.produit_id === "mais" && o.mois === null,
      );
      await rejects(
        q,
        (sp) => plan(sp, "sorgho", c.champ, 100, [60, 60, ...Array(10).fill(null)]),
        /dépassent/,
      );
      await rejects(
        q,
        (sp) => plan(sp, "sorgho", c.champ, 100, Array(12).fill(5)),
        /doivent faire/,
      );
      await rejects(q, (sp) => plan(sp, "sorgho", c.champ, 100, [1, 2]), /12 mois/);
      const ret = (await plan(q, "sorgho", c.champ, null))[0]!.r;
      const reste = (await vue(q)).objectifs.filter(
        (o: { produit_id: string }) => o.produit_id === "sorgho",
      ).length;
      return { v1, v2, mais, ret, reste };
    });
    expect(r.v1.length).toBe(3);
    expect(r.v1.find((o) => o.mois === 7)).toMatchObject({ trimestre: 3 });
    expect(r.v1.find((o) => o.mois === null)!.quantite).toBe(1200);
    expect(r.v2).toBe(1);
    expect(Number(r.mais.quantite)).toBe(120);
    expect(r.ret.retire).toBe(true);
    expect(r.reste).toBe(0);
  });

  test("objectif unitaire : annuel du site, mois, cible entreprise ; retrait en cascade", async () => {
    const r = await scenario(async (q, c) => {
      await as(q, P.dg);
      await fixer(q, "mais", null, null, null, 5000); // cible entreprise
      await fixer(q, "mais", null, null, c.champ, 1200); // année du site
      await fixer(q, "mais", null, 4, c.champ, 90);
      await fixer(q, "mais", null, 4, c.champ, 95); // mise à jour
      await rejects(q, (sp) => fixer(sp, "mais", null, 4, null, 50), /pour un site/);
      await rejects(q, (sp) => fixer(sp, "mais", null, 13, c.champ, 50), /Mois invalide/);
      const avant = (await vue(q)).objectifs.length;
      const [{ r: rs }] = await fixer(q, "mais", null, null, c.champ, null);
      const apres = (await vue(q)).objectifs as { site_id: string | null }[];
      return { avant, rs, apres };
    });
    expect(r.avant).toBe(3);
    expect(r.rs.retires).toBe(2);
    expect(r.apres.length).toBe(1);
    expect(r.apres[0]!.site_id).toBeNull();
  });

  test("droits : DG cible ; Maodo sites, superficies, cultures ; autres refusés", async () => {
    const r = await scenario(async (q, c) => {
      await as(q, P.maodo);
      await rejects(q, (sp) => fixer(sp, "mais", null, null, null, 1000), /Direction générale/);
      await plan(q, "mais", c.champ, 250);
      await q`select suivi_modifier_site(${c.champ}, 30, 27, null, 'location', true, 'test')`;
      const cu = (
        await q`select suivi_enregistrer_culture(null, ${c.champ}, 'Maïs', 'mais', 27, false, '') as r`
      )[0]!.r;
      await rejects(
        q,
        (sp) =>
          sp`select suivi_enregistrer_culture(null, ${c.champ}, 'maïs', 'mais', 2, false, '')`,
        /existe déjà/,
      );
      await rejects(
        q,
        (sp) => sp`select suivi_modifier_site(${c.champ}, 10, 27, null, 'location', false, '')`,
        /dépasse/,
      );
      await q`select suivi_ajouter_site('Nouveau champ')`;
      const maodo = await vue(q);
      await as(q, P.president);
      const pres = await vue(q);
      await rejects(q, (sp) => plan(sp, "mais", c.champ, 10), /fixent les objectifs/);
      await rejects(
        q,
        (sp) => sp`select suivi_modifier_site(${c.champ}, 1, 1, null, '', false, '')`,
        /modifient un site/,
      );
      await rejects(
        q,
        (sp) => sp`select suivi_retirer_culture(${cu.id})`,
        /modifient les cultures/,
      );
      await as(q, P.autreDir);
      await rejects(q, (sp) => sp`select suivi_production_annee(${AN})`, /réservé/);
      await rejects(q, (sp) => plan(sp, "mais", c.champ, 10), /fixent les objectifs/);
      const lignes =
        await q`select (select count(*) from suivi_objectifs)::int as o, (select count(*) from suivi_site_cultures)::int as c`;
      await as(q, P.ouvrier);
      await rejects(q, (sp) => sp`select suivi_ajouter_site('Autre champ')`, /ajoutent un site/);
      return { maodo, pres, lignes: lignes[0]! };
    });
    expect(r.maodo.droits).toMatchObject({
      objectifs_annuels: false,
      objectifs: true,
      saisie: true,
      sites: true,
    });
    const champ = r.maodo.sites.find((s: { code: string }) => s.code === "CHAMPTEST");
    expect(champ).toMatchObject({
      superficie_ha: 30,
      superficie_exploitee_ha: 27,
      foncier: "location",
      a_confirmer: true,
    });
    expect(champ.cultures).toEqual([
      expect.objectContaining({ libelle: "Maïs", produit_id: "mais", superficie_ha: 27 }),
    ]);
    expect(r.pres.objectifs.length).toBe(1);
    expect(r.pres.droits).toMatchObject({ objectifs: false, saisie: false, sites: false });
    expect(r.lignes).toEqual({ o: 0, c: 0 }); // la politique de lecture cache objectifs et cultures
  });

  test("référence du fichier Excel : 8 sites, superficies et cultures", async () => {
    const r = await scenario(async (q) => {
      await as(q, P.president);
      return (await vue(q)).sites as {
        nom: string;
        superficie_exploitee_ha: number | null;
        foncier: string;
        cultures: { libelle: string; produit_id: string | null }[];
      }[];
    });
    const par = Object.fromEntries(r.map((s) => [s.nom.toUpperCase().replace(/\s/g, ""), s]));
    for (const code of [
      "DIACKSAO1",
      "DIACKSAO2",
      "KAYAR",
      "DJOLOFIRA",
      "NGAZOBIL",
      "PODOR",
      "KOUNGUEUL",
      "SANDIARA",
    ])
      expect(par[code]).toBeTruthy();
    expect(par.NGAZOBIL).toMatchObject({ superficie_exploitee_ha: 37, foncier: "location" });
    expect(par.PODOR!.cultures.map((c) => c.produit_id)).toEqual(["mais"]);
    expect(par.SANDIARA!.cultures.map((c) => c.produit_id)).toEqual([null, "lait"]);
    expect(par.KOUNGUEUL!.superficie_exploitee_ha).toBe(0);
  });
});

d("Production — réalisé", () => {
  test("saisie idempotente, réalisé par mois, bœufs depuis le registre, annulation", async () => {
    const r = await scenario(async (q, c) => {
      await as(q, P.ouvrier);
      const id = crypto.randomUUID();
      const a =
        await q`select suivi_saisir_production(${id}, 'mais', ${c.ferme}, current_date, 12.5, 'parcelle nord') as r`;
      const b =
        await q`select suivi_saisir_production(${id}, 'mais', ${c.ferme}, current_date, 12.5) as r`;
      await rejects(
        q,
        (sp) =>
          sp`select suivi_saisir_production(${crypto.randomUUID()}, 'mais', ${c.champ}, current_date, 3)`,
        /ce site/,
      );
      await rejects(
        q,
        (sp) =>
          sp`select suivi_saisir_production(${crypto.randomUUID()}, 'boeufs', ${c.ferme}, current_date, 3)`,
        /registre/,
      );
      await rejects(
        q,
        (sp) =>
          sp`select suivi_saisir_production(${crypto.randomUUID()}, 'lait', ${c.ferme}, current_date + 1, 3)`,
        /Date invalide/,
      );
      await q`select suivi_saisir_production(${crypto.randomUUID()}, 'lait', ${c.ferme}, current_date, 40)`;
      const ecran = (await q`select suivi_production_saisie() as e`)[0]!.e;
      // Bœufs : 2 vendus/abattus cette année (le mort et le présent ne comptent pas).
      await q`reset role`;
      await q`insert into suivi_bovins (site_id, boucle, categorie, statut, date_sortie) values
        (${c.ferme}, 'P-1', 'boeuf', 'vendu', current_date), (${c.ferme}, 'P-2', 'boeuf', 'abattu', current_date),
        (${c.ferme}, 'P-3', 'boeuf', 'mort', current_date), (${c.ferme}, 'P-4', 'veau', 'vendu', current_date)`;
      await q`set local role authenticated`;
      await as(q, P.maodo);
      const v = await vue(q);
      // Maodo annule la saisie de l'ouvrier.
      await q`select suivi_annuler_production(${id})`;
      const v2 = await vue(q);
      await as(q, P.autreDir);
      await rejects(q, (sp) => sp`select suivi_production_saisie()`, /non autorisée/);
      return { a: a[0]!.r.statut, b: b[0]!.r.statut, ecran, v, v2 };
    });
    expect(r.a).toBe("enregistree");
    expect(r.b).toBe("deja_recue");
    expect(r.ecran.sites.length).toBe(1);
    expect(r.ecran.produits.map((p: { id: string }) => p.id)).toEqual([
      "mais",
      "sorgho",
      "ensilage",
      "maralfalfa",
      "citron",
      "coco",
      "lait",
    ]);
    expect(r.ecran.saisies.length).toBe(2);
    const mois = new Date().getMonth() + 1;
    const somme = (
      v: { realise: { produit_id: string; mois: number; quantite: string }[] },
      p: string,
    ) =>
      v.realise
        .filter((x) => x.produit_id === p && x.mois === mois)
        .reduce((s, x) => s + Number(x.quantite), 0);
    expect(somme(r.v, "mais")).toBe(12.5);
    expect(somme(r.v, "lait")).toBe(40);
    expect(somme(r.v, "boeufs")).toBe(2);
    expect(somme(r.v2, "mais")).toBe(0);
  });

  test("la DG ajoute un site (code unique) ; suivi_moi expose les droits", async () => {
    const r = await scenario(async (q) => {
      await as(q, P.dg);
      const a = (await q`select suivi_ajouter_site('Champ de maïs Nord', 'agriculture') as r`)[0]!
        .r;
      await rejects(q, (sp) => sp`select suivi_ajouter_site('champ de maïs nord')`, /existe déjà/);
      const moiDg = (await q`select suivi_moi() as m`)[0]!.m;
      await as(q, P.ouvrier);
      const moiOuv = (await q`select suivi_moi() as m`)[0]!.m;
      return { a, moiDg, moiOuv };
    });
    expect(r.a.code).toBe("CHAMPDEMAISN");
    expect(r.moiDg.production).toEqual({ lecture: true, objectifs: true, saisie: true });
    expect(r.moiOuv.production).toEqual({ lecture: false, objectifs: false, saisie: true });
  });
});
