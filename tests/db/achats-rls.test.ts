/**
 * Droits d'accès des requêtes d'achat et de la Politique d'achat, exécutés
 * dans PostgreSQL avec les vraies politiques RLS de la migration.
 *
 *   tests/db/reset.sh && SUIVI_TEST_DB=postgres://postgres@localhost:54329/suivi_test bun test tests/db
 *
 * Les données de départ imitent la base réelle : la vraie Politique d'achat
 * (clé « melifera »), une requête soumise par Maodo et un brouillon de Gora,
 * plus une requête du monde de démonstration. Chaque test est annulé à la fin.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import postgres from "postgres";

const url = process.env.SUIVI_TEST_DB;
const d = url ? describe : describe.skip;

const A = {
  isseu: "e0000000-0000-4000-8000-000000000001", // vrai compte (fictif ici), admin + validateur
  maodo: "e0000000-0000-4000-8000-000000000002", // vrai compte, Responsable de BU
  omar: "e0000000-0000-4000-8000-000000000003", // compte confirmé pas encore rattaché
  intrus: "e0000000-0000-4000-8000-000000000004", // s'inscrit avec l'adresse de Gora, non confirmée
  sansProfil: "e0000000-0000-4000-8000-000000000005", // compte sans profil Achats
  // Comptes de démonstration du Suivi Projets
  demoDg: "a0000000-0000-4000-8000-000000000005",
  demoMoussa: "a0000000-0000-4000-8000-000000000004",
  demoIbrahima: "a0000000-0000-4000-8000-000000000003",
  demoOusmane: "a0000000-0000-4000-8000-000000000001",
  demoFatou: "a0000000-0000-4000-8000-000000000002",
};
const REQ = {
  maodo: "70000000-0000-4000-8000-000000000001",
  brouillonGora: "70000000-0000-4000-8000-000000000002",
  demo: "70000000-0000-4000-8000-000000000003",
};

const sql = url
  ? postgres(url, { max: 4, onnotice: () => {} })
  : (null as unknown as ReturnType<typeof postgres>);

beforeAll(async () => {
  if (!url) return;
  await sql`insert into auth.users (id, email, email_confirmed_at) values
    (${A.isseu}, 'isseu@exemple.test', now()), (${A.maodo}, 'maodo@exemple.test', now()),
    (${A.omar}, 'omar@exemple.test', now()), (${A.intrus}, 'gora@exemple.test', null),
    (${A.sansProfil}, 'inconnu@exemple.test', now())
    on conflict (id) do nothing`;
  await sql`update achats_utilisateurs set email = 'isseu@exemple.test', user_id = ${A.isseu} where id = 'u-isseu'`;
  await sql`update achats_utilisateurs set email = 'maodo@exemple.test', user_id = ${A.maodo} where id = 'u-maodo'`;
  await sql`update achats_utilisateurs set email = 'omar@exemple.test' where id = 'u-omar'`;
  await sql`update achats_utilisateurs set email = 'gora@exemple.test' where id = 'u-gora'`;
  await sql`insert into app_settings (key, value) values ('melifera',
    ${sql.json({ authorityUsers: { BU: [], RAF: ["u-omar"], DG: ["u-isseu"], PRESIDENT: [] } })})
    on conflict (key) do nothing`;
  await sql`insert into requests (id, reference, requester_id, requester_name, business_unit_id, status, data) values
    (${REQ.maodo}, 'x', 'u-maodo', 'Maodo Wandianga', 'bu-embouche', 'soumise', ${sql.json({ requiredValidators: ["DG"] })}),
    (${REQ.brouillonGora}, 'x', 'u-gora', 'Gora Faye', 'bu-log', 'brouillon', '{}'::jsonb),
    (${REQ.demo}, 'x', 'demo-ousmane', 'Ousmane Ba', 'bu-embouche', 'validation_budgetaire', '{}'::jsonb)
    on conflict (id) do nothing`;
});
afterAll(async () => {
  if (url) await sql.end();
});

class Rollback extends Error {}

async function as<T>(
  user: string | null,
  fn: (q: postgres.TransactionSql) => Promise<T>,
): Promise<T> {
  let out: T | undefined;
  try {
    await sql.begin(async (q) => {
      if (user) {
        await q`select set_config('request.jwt.claims', ${JSON.stringify({ sub: user, role: "authenticated" })}, true)`;
        await q`set local role authenticated`;
      } else {
        await q`select set_config('request.jwt.claims', '{"role":"anon"}', true)`;
        await q`set local role anon`;
      }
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

const ids = async (q: postgres.TransactionSql) =>
  (await q`select id from requests order by id`).map((r) => r.id as string);

d("Connexion et profil Achats", () => {
  test("un visiteur non connecté ne lit ni requêtes, ni Politique d'achat, ni annuaire", async () => {
    await as(null, async (q) => {
      await rejects(q, (sp) => sp`select * from requests`, /permission denied/);
      await rejects(q, (sp) => sp`select * from app_settings`, /permission denied/);
      await rejects(q, (sp) => sp`select * from achats_utilisateurs`, /permission denied/);
      await rejects(q, (sp) => sp`select public.achats_moi()`, /permission denied/);
    });
  });

  test("un compte confirmé est rattaché à son profil par son adresse à la 1re connexion", async () => {
    const moi = await as(A.omar, async (q) => (await q`select public.achats_moi() as m`)[0]!.m);
    expect(moi).toMatchObject({
      id: "u-omar",
      nom: "Omar Cissé",
      roles: ["admin", "validateur"],
      demo: false,
    });
  });

  test("une inscription avec l'adresse d'un autre, non confirmée, ne prend pas son profil", async () => {
    await as(A.intrus, async (q) => {
      expect((await q`select public.achats_moi() as m`)[0]!.m).toBeNull();
      expect(await ids(q)).toEqual([]);
      await rejects(
        q,
        (sp) =>
          sp`insert into requests (reference, requester_name, business_unit_id) values ('x', 'Gora', 'bu-log')`,
        /row-level security|aucun profil/,
      );
    });
  });

  test("un compte sans profil Achats ne voit rien", async () => {
    await as(A.sansProfil, async (q) => {
      expect(await ids(q)).toEqual([]);
      expect(await q`select * from app_settings`).toHaveLength(0);
      expect(await q`select id from achats_utilisateurs`).toHaveLength(0);
    });
  });

  test("un validateur voit toutes les requêtes soumises, pas les brouillons des autres", async () => {
    await sql`update achats_utilisateurs set roles = array['validateur'] where id = 'u-omar'`;
    await sql`update achats_utilisateurs set user_id = ${A.omar} where id = 'u-omar'`;
    try {
      await as(A.omar, async (q) => {
        const ids = (await q`select id from requests`).map((r) => r.id);
        expect(ids).toContain(REQ.maodo);
        expect(ids).not.toContain(REQ.brouillonGora);
        expect(ids).not.toContain(REQ.demo);
      });
    } finally {
      await sql`update achats_utilisateurs set roles = array['admin', 'validateur'], user_id = null where id = 'u-omar'`;
    }
  });

  test("l'annuaire donne noms et rôles de son monde, jamais les adresses", async () => {
    await as(A.maodo, async (q) => {
      const rows = await q`select id from achats_utilisateurs order by ordre`;
      expect(rows.map((r) => r.id)).toEqual([
        "u-isseu",
        "u-omar",
        "u-gora",
        "u-maodo",
        "u-boubacar",
        "u-bertrand",
        "u-dado",
        "u-amoul",
        "u-souleymane",
      ]);
      await rejects(q, (sp) => sp`select email from achats_utilisateurs`, /permission denied/);
      await rejects(
        q,
        (sp) => sp`update achats_utilisateurs set roles = array['admin'] where id = 'u-maodo'`,
        /permission denied/,
      );
    });
    await as(A.demoOusmane, async (q) => {
      const rows = await q`select id from achats_utilisateurs order by ordre`;
      expect(rows.every((r) => String(r.id).startsWith("demo-"))).toBe(true);
    });
  });
});

d("Requêtes : chacun ne voit que les siennes", () => {
  test("un Responsable de BU ne voit que ses requêtes", async () => {
    await as(A.maodo, async (q) => expect(await ids(q)).toEqual([REQ.maodo]));
  });

  test("l'Administrateur voit toutes les vraies requêtes, pas celles de la démo", async () => {
    await as(A.isseu, async (q) => expect(await ids(q)).toEqual([REQ.maodo, REQ.brouillonGora]));
  });

  test("un administrateur de démonstration ne voit jamais les vraies requêtes", async () => {
    await as(A.demoDg, async (q) => expect(await ids(q)).toEqual([REQ.demo]));
    await as(A.demoMoussa, async (q) => {
      const n =
        await q`update requests set owner_id = 'demo-moussa' where id = ${REQ.maodo} returning id`;
      expect(n).toHaveLength(0);
    });
  });

  test("une autorité désignée voit la requête qui attend son autorisation, pas les brouillons", async () => {
    await as(A.demoIbrahima, async (q) => expect(await ids(q)).toEqual([REQ.demo])); // RAF démo, validation budgétaire
    await as(A.demoFatou, async (q) => expect(await ids(q)).toEqual([]));
  });

  test("à la création, le demandeur est imposé par le serveur", async () => {
    const row = await as(A.maodo, async (q) => {
      const [r] =
        await q`insert into requests (reference, requester_id, requester_name, business_unit_id, validation_administrative, data)
        values ('x', 'u-isseu', 'Isseu Cissé', 'bu-embouche', 'validee', '{}'::jsonb)
        returning requester_id, requester_name, validation_administrative, reference`;
      return r;
    });
    expect(row).toMatchObject({
      requester_id: "u-maodo",
      requester_name: "Maodo Wandianga",
      validation_administrative: "en_attente",
    });
    expect(String(row!.reference)).toMatch(/^REQ-\d{4}-\d{3,}$/);
  });

  test("un validateur seul ne peut pas créer de requête", async () => {
    await as(A.demoIbrahima, async (q) => {
      await rejects(
        q,
        (sp) =>
          sp`insert into requests (reference, requester_name, business_unit_id) values ('x', 'x', 'bu-embouche')`,
        /row-level security/,
      );
    });
  });

  test("un Responsable de BU ne peut ni valider, ni changer le demandeur, ni toucher la requête d'un autre", async () => {
    await as(A.maodo, async (q) => {
      await rejects(
        q,
        (sp) =>
          sp`update requests set validation_administrative = 'validee' where id = ${REQ.maodo}`,
        /réservées à l'Administrateur/,
      );
      await rejects(
        q,
        (sp) => sp`update requests set requester_id = 'u-gora' where id = ${REQ.maodo}`,
        /ne peut pas être changé/,
      );
      await rejects(
        q,
        (sp) => sp`update requests set deleted_at = now() where id = ${REQ.maodo}`,
        /réservées à l'Administrateur/,
      );
      const n =
        await q`update requests set status = 'soumise' where id = ${REQ.brouillonGora} returning id`;
      expect(n).toHaveLength(0);
      const del = await q`delete from requests where id = ${REQ.brouillonGora} returning id`;
      expect(del).toHaveLength(0);
    });
  });

  test("une autorisation ne peut être enregistrée qu'au nom de la personne connectée", async () => {
    const forged = {
      requiredValidators: ["DG"],
      approvals: [{ authority: "DG", userId: "u-isseu", decision: "approuvee" }],
    };
    await as(A.maodo, async (q) => {
      await rejects(
        q,
        (sp) => sp`update requests set data = ${sp.json(forged)} where id = ${REQ.maodo}`,
        /au nom de la personne connectée/,
      );
    });
    const ok = await as(
      A.isseu,
      async (q) =>
        q`update requests set data = ${q.json(forged)} where id = ${REQ.maodo} returning id`,
    );
    expect(ok).toHaveLength(1);
  });

  test("l'Administrateur valide et fait passer une requête à la corbeille", async () => {
    await as(A.isseu, async (q) => {
      const r =
        await q`update requests set validation_administrative = 'validee', validated_by = 'Isseu Cissé', validated_at = now() where id = ${REQ.maodo} returning id`;
      expect(r).toHaveLength(1);
      const del =
        await q`update requests set deleted_at = now(), deleted_by = 'Isseu Cissé' where id = ${REQ.brouillonGora} returning id`;
      expect(del).toHaveLength(1);
    });
  });
});

d("Politique d'achat : modifiable par l'Administration seulement", () => {
  test("un Responsable de BU la lit mais ne peut pas la modifier", async () => {
    await as(A.maodo, async (q) => {
      const rows = await q`select key from app_settings`;
      expect(rows.map((r) => r.key)).toEqual(["melifera"]);
      const n =
        await q`update app_settings set value = '{}'::jsonb where key = 'melifera' returning key`;
      expect(n).toHaveLength(0);
      await rejects(
        q,
        (sp) =>
          sp`insert into app_settings (key, value) values ('melifera', '{}') on conflict (key) do update set value = excluded.value`,
        /row-level security/,
      );
    });
  });

  test("un validateur non administrateur ne peut pas la modifier", async () => {
    await as(A.demoIbrahima, async (q) => {
      const n = await q`update app_settings set value = '{}'::jsonb returning key`;
      expect(n).toHaveLength(0);
    });
  });

  test("l'Administrateur la modifie", async () => {
    await as(A.isseu, async (q) => {
      const n =
        await q`update app_settings set value = value || '{"projectThreshold": 1}'::jsonb where key = 'melifera' returning key`;
      expect(n).toHaveLength(1);
    });
  });

  test("la démonstration a sa propre Politique d'achat et ne touche pas la vraie", async () => {
    await as(A.demoDg, async (q) => {
      expect((await q`select key from app_settings`).map((r) => r.key)).toEqual(["melifera-demo"]);
      const n =
        await q`update app_settings set value = '{}'::jsonb where key = 'melifera' returning key`;
      expect(n).toHaveLength(0);
      const ok =
        await q`update app_settings set value = value || '{"projectThreshold": 2}'::jsonb where key = 'melifera-demo' returning key`;
      expect(ok).toHaveLength(1);
    });
  });
});
