/**
 * Vue d'ensemble des BU : réservée à la CEO (dg) et au Président ; chaque BU
 * est reliée au compte de son responsable.
 * Exécuté dans PostgreSQL avec les vraies politiques (voir tests/db/reset.sh).
 */
import { afterAll, describe, expect, test } from "bun:test";
import postgres from "postgres";

const url = process.env.SUIVI_TEST_DB;
const d = url ? describe : describe.skip;
const sql = url
  ? postgres(url, { max: 2, onnotice: () => {} })
  : (null as unknown as ReturnType<typeof postgres>);
afterAll(async () => {
  if (url) await sql.end();
});

const P = {
  ceo: "b0b00000-0000-4000-8000-000000000001",
  president: "b0b00000-0000-4000-8000-000000000002",
  gora: "b0b00000-0000-4000-8000-000000000003",
};

class Rollback extends Error {}
type Q = postgres.TransactionSql;

async function scenario(fn: (q: Q) => Promise<void>) {
  try {
    await sql.begin(async (q) => {
      for (const [k, id] of Object.entries(P))
        await q`insert into auth.users (id, email, email_confirmed_at) values (${id}, ${`${k}@bu.test`}, now())`;
      await q`insert into suivi_profils (id, nom, fonction, activites) values
        (${P.ceo}, 'CEO T', '', '{}'), (${P.president}, 'Pres T', '', '{}'),
        (${P.gora}, 'Gora T', 'Valorisation', '{valorisation}')`;
      await q`insert into suivi_roles (user_id, role) values
        (${P.ceo}, 'dg'), (${P.president}, 'president'), (${P.gora}, 'directeur')`;
      await q`update suivi_invitations set user_id = null where user_id is not null and id = 'gora-faye'`;
      await q`update suivi_invitations set user_id = ${P.gora} where id = 'gora-faye'`;
      await q`set local role authenticated`;
      await fn(q);
      throw new Rollback();
    });
  } catch (e) {
    if (!(e instanceof Rollback)) throw e;
  }
}
async function as(q: Q, user: string) {
  await q`select set_config('request.jwt.claims', ${JSON.stringify({ sub: user, role: "authenticated" })}, true)`;
}

d("Vue d'ensemble des BU", () => {
  test("la CEO et le Président voient les 4 BU et leur responsable", async () => {
    await scenario(async (q) => {
      for (const u of [P.ceo, P.president]) {
        await as(q, u);
        const [{ v }] = await q`select suivi_vue_bu() v`;
        expect(v.map((b: { id: string }) => b.id)).toEqual([
          "production",
          "immobilier",
          "valorisation",
          "mflow",
        ]);
        const valo = v.find((b: { id: string }) => b.id === "valorisation");
        expect(valo.responsable.user_id).toBe(P.gora);
        expect(valo.responsable.nom).toBe("Gora T");
        expect(valo.responsable.compte_actif).toBe(true);
        const mflow = v.find((b: { id: string }) => b.id === "mflow");
        expect(mflow.responsable.nom).toBe("Amadou Cissé");
        expect(mflow.responsable.compte_actif).toBe(false);
      }
    });
  });

  test("un directeur (même responsable d'une BU) n'y a pas accès", async () => {
    await scenario(async (q) => {
      await as(q, P.gora);
      let err: unknown = null;
      try {
        await q.savepoint((sp) => sp`select suivi_vue_bu()`);
      } catch (e) {
        err = e;
      }
      expect(String((err as Error)?.message)).toMatch(/Réservé/);
      const r = await q
        .savepoint((sp) => sp`select count(*)::int n from suivi_bu`)
        .catch((e: Error) => e);
      expect(r instanceof Error).toBe(true);
    });
  });
});

d("Objectifs de l'Immobilier", () => {
  test("le responsable lit et met à jour ses tâches ; le Président lit seulement", async () => {
    await scenario(async (q) => {
      await q`reset role`;
      await q`update suivi_invitations set user_id = null where id = 'gora-faye'`;
      await q`update suivi_invitations set user_id = ${P.gora} where id = 'bertrand-moliere'`;
      await q`set local role authenticated`;
      await as(q, P.gora);
      const [{ m }] = await q`select suivi_mes_bu() m`;
      expect(m.map((b: { id: string }) => b.id)).toEqual(["immobilier"]);
      const [{ d: det }] = await q`select suivi_bu_detail('immobilier') d`;
      expect(det.objectifs).toHaveLength(12);
      expect(det.droits.modifier).toBe(true);
      expect(det.droits.vue_ensemble).toBe(false);
      const t = det.objectifs[1].taches[1];
      expect(t.nom).toBe("Dépose des citernes et reprise de la plomberie");
      await q`select suivi_bu_maj_tache(${t.id}, 'en_cours', '  Attente plombier ')`;
      // Le responsable n'a pas accès à une autre BU.
      let err: unknown = null;
      try {
        await q.savepoint((sp) => sp`select suivi_bu_detail('valorisation')`);
      } catch (e) {
        err = e;
      }
      expect(String((err as Error)?.message)).toMatch(/Réservé/);

      await as(q, P.president);
      const [{ d: vu }] = await q`select suivi_bu_detail('immobilier') d`;
      const t2 = vu.objectifs[1].taches[1];
      expect(t2.statut).toBe("en_cours");
      expect(t2.blocage).toBe("Attente plombier");
      expect(t2.maj_par).toBe("Gora T");
      expect(vu.droits.modifier).toBe(false);
      err = null;
      try {
        await q.savepoint((sp) => sp`select suivi_bu_maj_tache(${t.id}, 'terminee', null)`);
      } catch (e) {
        err = e;
      }
      expect(String((err as Error)?.message)).toMatch(/Seuls/);
    });
  });
});
