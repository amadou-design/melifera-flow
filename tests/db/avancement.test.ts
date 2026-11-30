/**
 * Qui note l'avancement : directeur du chantier, responsable de la tâche, DG.
 *
 *   tests/db/reset.sh && SUIVI_TEST_DB=postgres://postgres@localhost:54329/suivi_test bun test tests/db
 */
import { afterAll, describe, expect, test } from "bun:test";
import postgres from "postgres";

const url = process.env.SUIVI_TEST_DB;
const d = url ? describe : describe.skip;

const U = {
  fatou: "a0000000-0000-4000-8000-000000000002",
  ibrahima: "a0000000-0000-4000-8000-000000000003",
  moussa: "a0000000-0000-4000-8000-000000000004",
  dg: "a0000000-0000-4000-8000-000000000005",
  president: "a0000000-0000-4000-8000-000000000006",
};
const CH_FROID = "c0000000-0000-4000-8000-000000000003";
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

const sql = url
  ? postgres(url, { max: 4, onnotice: () => {} })
  : (null as unknown as ReturnType<typeof postgres>);
afterAll(async () => {
  if (url) await sql.end();
});

class Rollback extends Error {}
type Q = postgres.TransactionSql;
/** Une transaction annulée à la fin ; `login` change la personne connectée. */
async function scenario(fn: (q: Q, login: (u: string) => Promise<unknown>) => Promise<void>) {
  try {
    await sql.begin(async (q) => {
      const login = (u: string) =>
        q`select set_config('request.jwt.claims', ${JSON.stringify({ sub: u, role: "authenticated" })}, true)`;
      await q`set local role authenticated`;
      await fn(q, login);
      throw new Rollback();
    });
  } catch (e) {
    if (!(e instanceof Rollback)) throw e;
  }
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

d("Avancement : responsable de tâche, directeur, DG", () => {
  test("l'équipe est proposée aux directeurs et à la DG, pas au Président", async () => {
    await scenario(async (q, login) => {
      await login(U.moussa);
      const [{ e }] = await q`select public.suivi_equipe() as e`;
      const noms = (e as { nom: string }[]).map((p) => p.nom);
      expect(noms).toContain("Fatou Diallo");
      expect(noms.some((n) => n.startsWith("Présidence"))).toBe(false);
      await login(U.president);
      await rejects(q, (s) => s`select public.suivi_equipe()`, /Réservé/);
    });
  });

  test("le responsable voit le chantier, met à jour SA tâche avec un commentaire, sans valider le livrable", async () => {
    await scenario(async (q, login) => {
      await login(U.moussa);
      const [{ id }] =
        await q`select public.suivi_ajouter_tache(${CH_FROID}::uuid, 'Pose des panneaux isolants', '', 'Panneaux posés et contrôlés', ${inDays(20)}::date, false, ${U.fatou}::uuid) as id`;
      const [t] = await q`select responsable from suivi_taches where id = ${id}`;
      expect(t!.responsable).toBe("Fatou Diallo");

      await login(U.fatou);
      const [{ c }] = await q`select public.suivi_chantiers() as c`;
      const froid = (c as { id: string; taches: { id: string; responsable_id: string }[] }[]).find(
        (x) => x.id === CH_FROID,
      );
      expect(froid).toBeDefined();
      expect(froid!.taches.find((x) => x.id === id)!.responsable_id).toBe(U.fatou);

      await q`select public.suivi_maj_tache(${id}::uuid, 100, true, 'Panneaux posés, reste le contrôle')`;
      const [apres] = await q`select avancement, validee from suivi_taches where id = ${id}`;
      expect(apres).toEqual({ avancement: 100, validee: false });
      const [j] =
        await q`select texte from suivi_journal where chantier_id = ${CH_FROID} order by id desc limit 1`;
      expect(j!.texte).toContain("Panneaux posés, reste le contrôle");

      // Pas les autres tâches du chantier, ni le point complet.
      const [autre] =
        await q`select id from suivi_taches where chantier_id = ${CH_FROID} and id <> ${id} limit 1`;
      await rejects(
        q,
        (s) => s`select public.suivi_maj_tache(${autre!.id}::uuid, 50)`,
        /Seuls le responsable/,
      );
      await rejects(
        q,
        (s) => s`select public.suivi_point_chantier(${CH_FROID}, ${id}::uuid, 100, false, 'vert')`,
        /Seuls le directeur du chantier et la DG/,
      );

      // Le directeur valide ensuite le livrable.
      await login(U.moussa);
      await q`select public.suivi_maj_tache(${id}::uuid, 100, true)`;
      const [ok] = await q`select validee from suivi_taches where id = ${id}`;
      expect(ok!.validee).toBe(true);
    });
  });

  test("un autre directeur et le Président ne touchent pas à l'avancement ; la DG corrige, tracé au journal", async () => {
    await scenario(async (q, login) => {
      await login(U.dg);
      const [t] = await q`select id from suivi_taches where chantier_id = ${CH_FROID} and not validee limit 1`;
      expect(t).toBeDefined();
      for (const u of [U.ibrahima, U.president]) {
        await login(u);
        await rejects(q, (s) => s`select public.suivi_maj_tache(${t!.id}::uuid, 40)`, /Seuls le responsable/);
      }
      await login(U.dg);
      await q`select public.suivi_maj_tache(${t!.id}::uuid, 40)`;
      const [j] =
        await q`select texte from suivi_journal where chantier_id = ${CH_FROID} order by id desc limit 1`;
      expect(j!.texte).toMatch(/Correction de la DG/);
    });
  });

  test("un livrable validé suppose 100 % ; l'avancement reste entre 0 et 100", async () => {
    await scenario(async (q, login) => {
      await login(U.moussa);
      const [t] = await q`select id from suivi_taches where chantier_id = ${CH_FROID} and not validee limit 1`;
      await rejects(q, (s) => s`select public.suivi_maj_tache(${t!.id}::uuid, 80, true)`, /100/);
      await rejects(q, (s) => s`select public.suivi_maj_tache(${t!.id}::uuid, 120)`, /entre 0 et 100/);
    });
  });
});
