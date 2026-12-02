/**
 * Objectifs de production : niveaux reliés (annuel → trimestre → mois),
 * trimestre global ou par site, répartition, retrait en cascade, saisie du
 * réalisé, bœufs comptés depuis le registre, droits par rôle.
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

d("Production — objectifs reliés", () => {
  test("annuel → trimestre → mois, dans l'ordre, et retrait en cascade", async () => {
    const r = await scenario(async (q, c) => {
      await as(q, P.dg);
      await rejects(q, (sp) => fixer(sp, "mais", 1, null, null, 100), /objectif annuel/);
      await fixer(q, "mais", null, null, null, 1200);
      await rejects(q, (sp) => fixer(sp, "mais", 1, 1, null, 50), /objectif du trimestre/);
      await rejects(q, (sp) => fixer(sp, "mais", 1, 4, null, 50), /appartenir au trimestre/);
      await rejects(q, (sp) => fixer(sp, "mais", null, null, c.champ, 50), /pas de site/);
      await fixer(q, "mais", 1, null, null, 300);
      await fixer(q, "mais", 1, 2, null, 80);
      await fixer(q, "mais", 1, 2, null, 90); // mise à jour, pas de doublon
      const avant = (await vue(q)).objectifs.length;
      // Retirer le trimestre retire ses mois ; retirer l'annuel retire tout.
      const [{ r: rt }] = await fixer(q, "mais", 1, null, null, null);
      await fixer(q, "mais", 1, null, null, 300);
      await fixer(q, "mais", 2, null, null, 300);
      const [{ r: ra }] = await fixer(q, "mais", null, null, null, null);
      return { avant, rt, ra, apres: (await vue(q)).objectifs.length };
    });
    expect(r.avant).toBe(3);
    expect(r.rt.retires).toBe(2);
    expect(r.ra.retires).toBe(3);
    expect(r.apres).toBe(0);
  });

  test("trimestre global ou par site, jamais les deux ; mois par site", async () => {
    const r = await scenario(async (q, c) => {
      await as(q, P.dg);
      await fixer(q, "ensilage", null, null, null, 5000);
      await fixer(q, "ensilage", 2, null, c.ferme, 700);
      await fixer(q, "ensilage", 2, null, c.champ, 500);
      await rejects(q, (sp) => fixer(sp, "ensilage", 2, null, null, 1200), /déjà réparti par site/);
      await fixer(q, "ensilage", 3, null, null, 1200);
      await rejects(q, (sp) => fixer(sp, "ensilage", 3, null, c.champ, 100), /retirez-le/);
      await rejects(q, (sp) => fixer(sp, "ensilage", 2, 4, null, 100), /objectif du trimestre/);
      await fixer(q, "ensilage", 2, 4, c.champ, 200);
      return (await vue(q)).objectifs as {
        site_id: string | null;
        mois: number | null;
        trimestre: number | null;
      }[];
    });
    expect(r.filter((o) => o.trimestre === 2 && o.mois === null).length).toBe(2);
    expect(r.find((o) => o.mois === 4)?.site_id).toBeTruthy();
  });

  test("répartition à parts égales (reste sur le dernier ; têtes entières)", async () => {
    const r = await scenario(async (q, c) => {
      await as(q, P.dg);
      await fixer(q, "boeufs", null, null, null, 250);
      await q`select suivi_repartir_objectif('boeufs', ${AN}, null, null)`;
      await rejects(
        q,
        (sp) => sp`select suivi_repartir_objectif('boeufs', ${AN}, null, null)`,
        /déjà/,
      );
      await fixer(q, "lait", null, null, null, 10000);
      await fixer(q, "lait", 3, null, c.ferme, 1000);
      await q`select suivi_repartir_objectif('lait', ${AN}, 3, ${c.ferme})`;
      const v = await vue(q);
      return v.objectifs as {
        produit_id: string;
        trimestre: number | null;
        mois: number | null;
        quantite: string;
      }[];
    });
    const q = r
      .filter((o) => o.produit_id === "boeufs" && o.trimestre !== null)
      .map((o) => Number(o.quantite));
    expect(q).toEqual([62, 62, 62, 64]);
    const m = r
      .filter((o) => o.produit_id === "lait" && o.mois !== null)
      .map((o) => Number(o.quantite));
    expect(m).toEqual([333.3, 333.3, 333.4]);
  });

  test("droits : DG annuel ; Maodo trimestres et mois ; autres refusés", async () => {
    const r = await scenario(async (q) => {
      await as(q, P.maodo);
      await rejects(q, (sp) => fixer(sp, "mais", null, null, null, 1000), /Direction générale/);
      await as(q, P.dg);
      await fixer(q, "mais", null, null, null, 1000);
      await as(q, P.maodo);
      await fixer(q, "mais", 1, null, null, 250);
      await fixer(q, "mais", 1, 1, null, 80);
      const maodo = (await vue(q)).droits;
      await as(q, P.president);
      const pres = await vue(q);
      await rejects(q, (sp) => fixer(sp, "mais", 2, null, null, 250), /fixent les objectifs/);
      await as(q, P.autreDir);
      await rejects(q, (sp) => sp`select suivi_production_annee(${AN})`, /réservé/);
      await rejects(q, (sp) => fixer(sp, "mais", 2, null, null, 250), /fixent les objectifs/);
      const lignes = await q`select count(*)::int as n from suivi_objectifs`;
      await as(q, P.ouvrier);
      await rejects(q, (sp) => fixer(sp, "mais", 2, null, null, 250), /fixent les objectifs/);
      await rejects(
        q,
        (sp) => sp`select suivi_ajouter_site('Nouveau champ')`,
        /Direction générale/,
      );
      return {
        maodo,
        presObjectifs: pres.objectifs.length,
        presDroits: pres.droits,
        lignesAutre: lignes[0]!.n,
      };
    });
    expect(r.maodo).toMatchObject({
      objectifs_annuels: false,
      objectifs: true,
      saisie: true,
      sites: false,
    });
    expect(r.presObjectifs).toBe(3);
    expect(r.presDroits).toMatchObject({ objectifs: false, saisie: false });
    expect(r.lignesAutre).toBe(0); // la politique de lecture cache les objectifs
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
    expect(r.ecran.produits.map((p: { id: string }) => p.id)).toEqual(["mais", "ensilage", "lait"]);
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
