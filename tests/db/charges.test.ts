/**
 * Charges par catégorie : import du fichier « Classification des charges
 * Melifera 2024-2026 » et lecture réservée à la DG (CEO) et au Président.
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

class Rollback extends Error {}
type Q = postgres.TransactionSql;

async function asEmail<T>(email: string, fn: (q: Q) => Promise<T>): Promise<T> {
  let out: T | undefined;
  try {
    await sql.begin(async (q) => {
      const [u] = await q`select id from auth.users where email = ${email}`;
      await q`select set_config('request.jwt.claims', ${JSON.stringify({ sub: u!.id, role: "authenticated" })}, true)`;
      await q`set local role authenticated`;
      out = await fn(q);
      throw new Rollback();
    });
  } catch (e) {
    if (!(e instanceof Rollback)) throw e;
  }
  return out as T;
}

async function erreur(q: Q, make: (sp: Q) => Promise<unknown>): Promise<string> {
  try {
    await q.savepoint((sp) => make(sp as unknown as Q));
  } catch (e) {
    return String((e as Error).message);
  }
  return "";
}

d("import du fichier", () => {
  test("723 écritures (doublons exacts exclus), 41 catégories, totaux par nature", async () => {
    const [n] = await sql`select count(*)::int n from suivi_charges`;
    expect(n!.n).toBe(723);
    const [c] = await sql`select count(*)::int n from suivi_charge_categories`;
    expect(c!.n).toBe(41);
    const rows = await sql`
      select k.nature, sum(l.montant) filter (where l.statut <> 'report')::bigint m
      from suivi_charges l join suivi_charge_categories k on k.id = l.categorie_id group by 1`;
    const m = Object.fromEntries(rows.map((r) => [r.nature, Number(r.m)]));
    expect(m).toEqual({
      fixe: 52064525,
      variable: 127406473,
      investissement: 836127896,
      a_verifier: 129139875,
    });
    const [r] =
      await sql`select count(*)::int n from suivi_charges where statut = 'report' and date_charge is null`;
    expect(r!.n).toBe(13);
  });
});

d("droits", () => {
  test("la DG lit la vue, les mois et le détail", async () => {
    const v = await asEmail("dg@demo.melifera.test", async (q) => {
      const [{ v }] = await q`select suivi_charges_vue() v`;
      const [{ l }] = await q`select suivi_charges_lignes('F01', 2026) l`;
      const [{ moi }] = await q`select suivi_moi() moi`;
      return { v, l, moi };
    });
    expect(v.v.categories).toHaveLength(41);
    expect(v.v.controle.lignes).toBe(723);
    expect(v.v.controle.reports.nb).toBe(13);
    expect(v.l.length).toBeGreaterThan(10);
    expect(v.moi.charges).toEqual({ lecture: true, import: true });
  });

  test("le Président lit, mais n'écrit pas", async () => {
    const r = await asEmail("president@demo.melifera.test", async (q) => {
      const [{ n }] = await q`select count(*)::int n from suivi_charges`;
      const e = await erreur(
        q,
        (sp) =>
          sp`insert into suivi_charges (ligne, categorie_id, annee, montant) values (99999, 'F01', 2026, 1)`,
      );
      const e2 = await erreur(q, (sp) => sp`update suivi_charges set montant = 0`);
      return { n, e, e2 };
    });
    expect(r.n).toBe(723);
    expect(r.e).toMatch(/permission denied/);
    expect(r.e2).toMatch(/permission denied/);
  });

  test("un directeur ne voit rien, même en lisant les tables", async () => {
    const r = await asEmail("ibrahima.faye@demo.melifera.test", async (q) => {
      const [{ n }] = await q`select count(*)::int n from suivi_charges`;
      const [{ c }] = await q`select count(*)::int c from suivi_charge_categories`;
      const e = await erreur(q, (sp) => sp`select suivi_charges_vue()`);
      const e2 = await erreur(q, (sp) => sp`select suivi_charges_lignes('F01', null)`);
      const [{ moi }] = await q`select suivi_moi() moi`;
      return { n, c, e, e2, moi };
    });
    expect(r.n).toBe(0);
    expect(r.c).toBe(0);
    expect(r.e).toMatch(/réservées à la CEO et au Président/);
    expect(r.e2).toMatch(/réservées à la CEO et au Président/);
    expect(r.moi.charges).toEqual({ lecture: false, import: false });
  });

  test("un visiteur non connecté n'a aucun accès", async () => {
    let msg = "";
    try {
      await sql.begin(async (q) => {
        await q`set local role anon`;
        await q`select count(*) from suivi_charges`;
      });
    } catch (e) {
      msg = String((e as Error).message);
    }
    expect(msg).toMatch(/permission denied/);
  });
});

const L = (ligne: number, extra: Record<string, unknown> = {}) => ({
  ligne,
  nature: "fixe",
  categorie: "Eau",
  date_charge: "2026-01-15",
  piece: `T/${ligne}`,
  compte: "6051000",
  compte_libelle: "EAU",
  classe: "6",
  libelle: "Facture",
  montant: 1000,
  ...extra,
});

d("import d'un fichier détaillé", () => {
  test("la DG remplace toutes les charges ; catégories, contrôle et journal à jour", async () => {
    const r = await asEmail("dg@demo.melifera.test", async (q) => {
      const [{ id }] = await q`select suivi_charges_import_debut('essai.xlsx') id`;
      const lignes = [
        L(2),
        L(3, {
          nature: "variable",
          categorie: "Achat de bétail (embouche)",
          compte: "6021011",
          montant: 5000,
          doublon: "D001 – fort (2 lignes)",
        }),
        L(4, {
          nature: "variable",
          categorie: "Achat de bétail (embouche)",
          compte: "6021011",
          montant: -2000,
          avoir: true,
          date_charge: "2026-04-02",
        }),
        L(5, {
          nature: "a_verifier",
          categorie: "Entretien & réparations",
          compte: "6244000",
          montant: 300,
          raison: "Compte inhabituel",
        }),
        L(6, {
          nature: "variable",
          categorie: "Entretien & réparations",
          compte: "6240000",
          montant: 700,
        }),
        L(7, {
          nature: "investissement",
          categorie: "Bâtiments",
          compte: "2313000",
          classe: "2",
          montant: 90000,
        }),
      ];
      await q`select suivi_charges_import_lot(${id}, ${q.json(lignes.slice(0, 3) as never)})`;
      await q`select suivi_charges_import_lot(${id}, ${q.json(lignes.slice(3) as never)})`;
      await q`select suivi_charges_import_controle(${id}, ${q.json([
        { trimestre: "2026-T1", total_odoo: 7000, nb_lignes: 3 },
        { trimestre: "2026-T2", total_odoo: -1000, nb_lignes: 2 },
      ] as never)})`;
      const [{ res }] = await q`select suivi_charges_import_valider(${id}, 6) res`;
      const [{ v }] = await q`select suivi_charges_vue() v`;
      const cats = await q`select id, libelle, nature from suivi_charge_categories order by id`;
      const lg =
        await q`select statut, remarque, commentaire, montant from suivi_charges order by ligne`;
      return { res, v, cats, lg };
    });
    expect(r.res.lignes).toBe(6);
    expect(r.res.natures).toEqual({
      fixe: 1000,
      variable: 3700,
      a_verifier: 300,
      investissement: 90000,
    });
    // Même libellé dans deux natures : deux catégories distinctes.
    expect(r.cats.map((c) => `${c.id} ${c.nature} ${c.libelle}`)).toEqual([
      "A01 a_verifier Entretien & réparations",
      "F01 fixe Eau",
      "I01 investissement Bâtiments",
      "V01 variable Achat de bétail (embouche)",
      "V02 variable Entretien & réparations",
    ]);
    expect(r.lg[1]).toMatchObject({
      statut: "doublon_possible",
      remarque: "Doublon probable D001 – fort (2 lignes)",
    });
    expect(r.lg[2]).toMatchObject({
      montant: "-2000",
      remarque: "Avoir / extourne (montant négatif)",
    });
    expect(r.lg[3]).toMatchObject({ commentaire: "Compte inhabituel" });
    expect(r.v.trimestres).toEqual([
      { trimestre: "2026-T1", extrait: 7000, odoo: 7000, investissements: 90000 },
      { trimestre: "2026-T2", extrait: -2000, odoo: -1000, investissements: 0 },
    ]);
    expect(r.v.controle.dernier_import.fichier).toBe("essai.xlsx");
    expect(r.v.controle.avoirs).toEqual({ nb: 1, montant: -2000 });
    expect(r.v.droits).toEqual({ import: true });
  });

  test("un import incomplet ne remplace rien", async () => {
    const r = await asEmail("dg@demo.melifera.test", async (q) => {
      const [{ id }] = await q`select suivi_charges_import_debut('incomplet.xlsx') id`;
      await q`select suivi_charges_import_lot(${id}, ${q.json([L(2)] as never)})`;
      const e = await erreur(q, (sp) => sp`select suivi_charges_import_valider(${id}, 2)`);
      const [{ n }] = await q`select count(*)::int n from suivi_charges`;
      return { e, n };
    });
    expect(r.e).toMatch(/Import incomplet : 1 écritures reçues sur 2/);
    expect(r.n).toBe(723);
  });

  test("le Président et un directeur ne peuvent pas importer", async () => {
    for (const email of ["president@demo.melifera.test", "ibrahima.faye@demo.melifera.test"]) {
      const r = await asEmail(email, async (q) => {
        const e = await erreur(q, (sp) => sp`select suivi_charges_import_debut('x.xlsx')`);
        const e2 = await erreur(q, (sp) => sp`select count(*) from suivi_charges_import_lignes`);
        return { e, e2 };
      });
      expect(r.e).toMatch(/Seule la CEO peut importer/);
      expect(r.e2).toMatch(/permission denied/);
    }
    const p = await asEmail("president@demo.melifera.test", async (q) => {
      const [{ v }] = await q`select suivi_charges_vue() v`;
      const [{ moi }] = await q`select suivi_moi() moi`;
      return { v, moi };
    });
    expect(p.v.droits).toEqual({ import: false });
    expect(p.moi.charges).toEqual({ lecture: true, import: false });
  });
});
