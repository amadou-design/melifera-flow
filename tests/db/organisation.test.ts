/**
 * Organisation réelle : activités, rôle Président (lecture seule) et
 * activation des comptes enregistrés à l'avance.
 *
 *   tests/db/reset.sh && SUIVI_TEST_DB=postgres://postgres@localhost:54329/suivi_test bun test tests/db
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import postgres from "postgres";

const url = process.env.SUIVI_TEST_DB;
const d = url ? describe : describe.skip;

const U = {
  moussa: "a0000000-0000-4000-8000-000000000004",
  dg: "a0000000-0000-4000-8000-000000000005",
  president: "a0000000-0000-4000-8000-000000000006",
  gora: "e1000000-0000-4000-8000-000000000001", // compte confirmé à l'adresse de Gora
  imposteur: "e1000000-0000-4000-8000-000000000002", // adresse de Maodo, non confirmée
};
const CH_FROID = "c0000000-0000-4000-8000-000000000003";
const LOT_V1 = "d0000000-0000-4000-8000-000000000001";

const sql = url
  ? postgres(url, { max: 4, onnotice: () => {} })
  : (null as unknown as ReturnType<typeof postgres>);
beforeAll(async () => {
  if (!url) return;
  await sql`insert into auth.users (id, email, email_confirmed_at) values
    (${U.gora}, 'Gora.Test@exemple.test', now()), (${U.imposteur}, 'maodo.test@exemple.test', null)
    on conflict (id) do nothing`;
  await sql`update suivi_invitations set email = 'gora.test@exemple.test' where id = 'gora-faye'`;
  await sql`update suivi_invitations set email = 'maodo.test@exemple.test' where id = 'maodo-wandianga'`;
});
afterAll(async () => {
  if (url) await sql.end();
});

class Rollback extends Error {}
async function as<T>(user: string, fn: (q: postgres.TransactionSql) => Promise<T>): Promise<T> {
  let out: T | undefined;
  try {
    await sql.begin(async (q) => {
      await q`select set_config('request.jwt.claims', ${JSON.stringify({ sub: user, role: "authenticated" })}, true)`;
      await q`set local role authenticated`;
      out = await fn(q);
      throw new Rollback();
    });
  } catch (e) {
    if (!(e instanceof Rollback)) throw e;
  }
  return out as T;
}
async function rejects(
  q: postgres.TransactionSql,
  make: (sp: postgres.TransactionSql) => Promise<unknown>,
  pattern: RegExp,
) {
  let err: unknown = null;
  try {
    await q.savepoint((sp) => make(sp as unknown as postgres.TransactionSql));
  } catch (e) {
    err = e;
  }
  expect(err).not.toBeNull();
  expect(String((err as Error).message)).toMatch(pattern);
}
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

d("Activités réelles", () => {
  test("les six activités de Melifera existent, dans l'ordre", async () => {
    const rows = await as(U.moussa, (q) => q`select id from suivi_activites order by ordre`);
    expect(rows.map((r) => r.id)).toEqual([
      "valorisation",
      "embouche",
      "genie_civil",
      "immobilier",
      "finance",
      "logistique",
      "autres",
    ]);
  });

  test("la DG et le Président voient chaque activité avec son responsable ou la personne prévue", async () => {
    for (const u of [U.dg, U.president]) {
      const acts = await as(
        u,
        async (q) => (await q`select public.suivi_activites_responsables() as r`)[0]!.r,
      );
      const par = Object.fromEntries(acts.map((a: { id: string }) => [a.id, a]));
      expect(par.valorisation.responsables.map((p: { nom: string }) => p.nom)).toEqual([
        "Moussa Sarr",
      ]);
      expect(par.valorisation.prevus).toEqual(["Gora Faye"]);
      expect(par.genie_civil.prevus).toEqual(["Bertrand Molière", "Boubacar Wandianga"]);
    }
    await as(U.moussa, async (q) => {
      await rejects(q, (sp) => sp`select public.suivi_activites_responsables()`, /Réservé/);
    });
  });

  test("une activité inconnue est refusée", async () => {
    await as(U.dg, async (q) => {
      await rejects(
        q,
        (sp) =>
          sp`select public.suivi_creer_chantier('X', 'Y', 'peche', ${U.moussa}::uuid, ${inDays(10)}::date)`,
        /activité/,
      );
    });
  });
});

d("Président : voit tout, ne modifie rien", () => {
  test("il voit tous les chantiers, les pesées de chaque lot et tous les profils", async () => {
    await as(U.president, async (q) => {
      const ch = (await q`select public.suivi_chantiers() as r`)[0]!.r as unknown[];
      expect(ch).toHaveLength(5);
      const lot = (
        await q`select public.suivi_pesees_lot(${LOT_V1}, ${inDays(-60)}, ${inDays(1)}) as r`
      )[0]!.r;
      expect(lot.effectif).toBe(7);
      expect((await q`select count(*)::int as n from suivi_profils`)[0]!.n).toBeGreaterThanOrEqual(
        6,
      );
    });
  });

  test("il ne décide pas, ne crée pas de chantier et n'ajoute pas de tâche", async () => {
    await as(U.president, async (q) => {
      await rejects(
        q,
        (sp) =>
          sp`select public.suivi_creer_chantier('X', 'Y', 'valorisation', ${U.moussa}::uuid, ${inDays(10)}::date)`,
        /Seule la Direction générale/,
      );
      await rejects(
        q,
        (sp) =>
          sp`select public.suivi_ajouter_tache(${CH_FROID}::uuid, 'T', 'R', 'L', ${inDays(5)}::date)`,
        /Seul le directeur/,
      );
      await rejects(
        q,
        (sp) => sp`select public.suivi_referentiel()`,
        /Réservé à la Direction générale/,
      );
      const [b] = await sql`select id from suivi_blocages limit 1`;
      if (b) await rejects(q, (sp) => sp`select public.suivi_decider(${b.id}::uuid, 'Oui')`, /./);
      await rejects(
        q,
        (sp) =>
          sp`select public.suivi_enregistrer_pesee(gen_random_uuid(), 'b0000000-0000-4000-8000-000000000001'::uuid, 'BV-019', 200, current_date)`,
        /./,
      );
    });
  });
});

d("Comptes réels activés à la première connexion", () => {
  test("un compte confirmé à l'adresse enregistrée reçoit son profil, son rôle et son activité", async () => {
    await as(U.gora, async (q) => {
      expect((await q`select public.suivi_activer_compte() as ok`)[0]!.ok).toBe(true);
      const moi = (await q`select public.suivi_moi() as m`)[0]!.m;
      expect(moi).toMatchObject({ nom: "Gora Faye", roles: ["directeur"] });
      const [p] = await q`select activites from suivi_profils where id = ${U.gora}`;
      expect(p!.activites).toEqual(["valorisation"]);
      // Une seconde activation ne change rien.
      expect((await q`select public.suivi_activer_compte() as ok`)[0]!.ok).toBe(false);
    });
  });

  test("une adresse non confirmée ne prend pas le profil prévu", async () => {
    await as(U.imposteur, async (q) => {
      expect((await q`select public.suivi_activer_compte() as ok`)[0]!.ok).toBe(false);
      expect((await q`select public.suivi_moi() as m`)[0]?.m ?? null).toBeNull();
    });
  });

  test("les personnes prévues et leurs adresses ne sont pas lisibles", async () => {
    await as(U.dg, async (q) => {
      await rejects(q, (sp) => sp`select email from suivi_invitations`, /permission denied/);
    });
  });
});

d("Chefs de chantier visibles avant leur première connexion", () => {
  test("un directeur dont le compte existe apparaît dans le menu de la DG sans s'être connecté", async () => {
    const dado = "e1000000-0000-4000-8000-000000000003";
    await sql`insert into auth.users (id, email, email_confirmed_at) values
      (${dado}, 'dado.test@exemple.test', now()) on conflict (id) do nothing`;
    await sql`update suivi_invitations set email = 'dado.test@exemple.test' where id = 'dado-wandianga'`;
    const ref = await as(U.dg, async (q) => (await q`select public.suivi_referentiel() as r`)[0]!.r);
    const dir = ref.directeurs.find((x: { id: string }) => x.id === dado);
    expect(dir?.nom).toBe("Dado Wandianga");
    expect(dir?.activites).toEqual(["immobilier"]);
    // L'équipe proposée aux directeurs le contient aussi.
    const eq = await as(U.moussa, async (q) => (await q`select public.suivi_equipe() as e`)[0]!.e);
    expect(eq.some((x: { id: string }) => x.id === dado)).toBe(true);
  });

  test("un compte non confirmé n'est pas activé, et la fonction n'est pas appelable directement", async () => {
    const ref = await as(U.dg, async (q) => (await q`select public.suivi_referentiel() as r`)[0]!.r);
    expect(ref.directeurs.some((x: { id: string }) => x.id === U.imposteur)).toBe(false);
    await as(U.dg, (q) =>
      rejects(q, (sp) => sp`select public.suivi_activer_comptes_en_attente()`, /permission denied/),
    );
  });
});
