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
    expect(v.moi.charges).toEqual({ lecture: true });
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
    expect(r.moi.charges).toEqual({ lecture: false });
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
