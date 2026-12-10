/**
 * Création des chantiers (DG) et des grandes tâches (directeur), exécutée
 * dans PostgreSQL avec les vraies fonctions et politiques de la migration.
 *
 *   tests/db/reset.sh && SUIVI_TEST_DB=postgres://postgres@localhost:54329/suivi_test bun test tests/db
 *
 * Chaque test s'exécute dans une transaction annulée à la fin.
 */
import { afterAll, describe, expect, test } from "bun:test";
import postgres from "postgres";

const url = process.env.SUIVI_TEST_DB;
const d = url ? describe : describe.skip;

const U = {
  ousmane: "a0000000-0000-4000-8000-000000000001", // chef de site Jolofira + directeur lot B2
  fatou: "a0000000-0000-4000-8000-000000000002", // cheffe de site Ngazobil
  ibrahima: "a0000000-0000-4000-8000-000000000003", // directeur V1 et N1
  moussa: "a0000000-0000-4000-8000-000000000004", // directeur chambres froides + boucherie
  dg: "a0000000-0000-4000-8000-000000000005",
};
const SITE = {
  jolofira: "b0000000-0000-4000-8000-000000000001",
  sandiara: "b0000000-0000-4000-8000-000000000003",
};
const CH = {
  b2: "c0000000-0000-4000-8000-000000000002",
  froid: "c0000000-0000-4000-8000-000000000003",
};
const TACHE = {
  v1Validee: "f0000000-0000-4000-8000-000000000001",
  froid: "f0000000-0000-4000-8000-000000000022",
};

const sql = url
  ? postgres(url, { max: 4, onnotice: () => {} })
  : (null as unknown as ReturnType<typeof postgres>);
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

const creer = (q: postgres.TransactionSql, directeur = U.moussa) =>
  q`select public.suivi_creer_chantier(${"Ensilage de sorgho 2027"}, ${"200 t ensilées avant la saison sèche"},
      ${"embouche"}, ${directeur}, ${inDays(120)}, ${"Silo couloir prêt ; 200 t pesées"},
      ${[SITE.sandiara]}::uuid[]) as id`;
const ajouter = (
  q: postgres.TransactionSql,
  chantier: string,
  livrable = "PV de réception signé",
  echeance = inDays(20),
) =>
  q`select public.suivi_ajouter_tache(${chantier}, ${"Choix du prestataire de froid"}, ${"Moussa Sarr"},
      ${livrable}, ${echeance}, ${true}) as id`;
const chantiersDe = async (q: postgres.TransactionSql) =>
  (await q`select public.suivi_chantiers() as r`)[0]!.r as {
    id: string;
    nom: string;
    activite: string | null;
    date_fin: string | null;
    livrables: string;
    site_ids: string[];
    directeur: { id: string };
    taches: { id: string; nom: string; critique: boolean }[];
  }[];

d("Chantier : créé et modifié par la DG seulement", () => {
  test("la DG crée un chantier : directeur, objectif, activité, livrables, date finale et site enregistrés", async () => {
    await as(U.dg, async (q) => {
      const [{ id }] = (await creer(q)) as unknown as [{ id: string }];
      const c = (await chantiersDe(q)).find((x) => x.id === id)!;
      expect(c).toMatchObject({
        nom: "Ensilage de sorgho 2027",
        activite: "embouche",
        date_fin: inDays(120),
        livrables: "Silo couloir prêt ; 200 t pesées",
        site_ids: [SITE.sandiara],
      });
      expect(c.directeur.id).toBe(U.moussa);
      const [j] =
        await q`select type, texte, auteur_id from suivi_journal where chantier_id = ${id}`;
      expect(j).toMatchObject({ type: "chantier", auteur_id: U.dg });
      expect(String(j!.texte)).toContain("Moussa Sarr");
    });
  });

  test("le directeur nommé voit son nouveau chantier, les autres directeurs non", async () => {
    let id = "";
    try {
      await sql.begin(async (q) => {
        await q`select set_config('request.jwt.claims', ${JSON.stringify({ sub: U.dg, role: "authenticated" })}, true)`;
        await q`set local role authenticated`;
        id = ((await creer(q)) as unknown as [{ id: string }])[0].id;
        await q`select set_config('request.jwt.claims', ${JSON.stringify({ sub: U.moussa, role: "authenticated" })}, true)`;
        expect((await chantiersDe(q)).map((c) => c.id)).toContain(id);
        await q`select set_config('request.jwt.claims', ${JSON.stringify({ sub: U.ibrahima, role: "authenticated" })}, true)`;
        expect((await chantiersDe(q)).map((c) => c.id)).not.toContain(id);
        throw new Rollback();
      });
    } catch (e) {
      if (!(e instanceof Rollback)) throw e;
    }
    expect(id).not.toBe("");
  });

  test("un directeur ou un chef de site ne peut pas créer de chantier", async () => {
    for (const u of [U.ibrahima, U.fatou, U.ousmane]) {
      await as(u, async (q) => {
        await rejects(q, (sp) => creer(sp), /Seule la Direction générale/);
      });
    }
  });

  test("le directeur doit avoir le rôle de directeur ; activité et date finale sont obligatoires", async () => {
    await as(U.dg, async (q) => {
      await rejects(q, (sp) => creer(sp, U.fatou), /n'a pas le rôle de directeur/);
      await rejects(
        q,
        (sp) =>
          sp`select public.suivi_creer_chantier('X', 'Y', 'peche', ${U.moussa}::uuid, ${inDays(10)}::date)`,
        /activité/,
      );
      await rejects(
        q,
        (sp) =>
          sp`select public.suivi_creer_chantier('X', 'Y', 'genie_civil', ${U.moussa}::uuid, null::date)`,
        /date finale/,
      );
    });
  });

  test("personne n'écrit directement dans les tables chantiers et tâches", async () => {
    await as(U.dg, async (q) => {
      await rejects(
        q,
        (sp) => sp`insert into suivi_chantiers (nom) values ('Pirate')`,
        /permission denied/,
      );
      await rejects(
        q,
        (sp) =>
          sp`insert into suivi_taches (chantier_id, nom, echeance) values (${CH.froid}, 'Pirate', current_date)`,
        /permission denied/,
      );
    });
    await as(U.moussa, async (q) => {
      await rejects(
        q,
        (sp) => sp`update suivi_taches set echeance = current_date + 90 where id = ${TACHE.froid}`,
        /permission denied/,
      );
      await rejects(
        q,
        (sp) =>
          sp`select public.suivi_verifier_tache(${CH.froid}::uuid, 'a', 'b', 'c', current_date)`,
        /permission denied/,
      );
    });
  });

  test("la DG change le directeur : l'ancien ne voit plus le chantier, le nouveau le voit", async () => {
    let vuParMoussa: string[] = [];
    let vuParIbrahima: string[] = [];
    try {
      await sql.begin(async (q) => {
        const asUser = (u: string) =>
          q`select set_config('request.jwt.claims', ${JSON.stringify({ sub: u, role: "authenticated" })}, true)`;
        await asUser(U.dg);
        await q`set local role authenticated`;
        const [c] = (await chantiersDe(q)).filter((x) => x.id === CH.froid);
        await q`select public.suivi_modifier_chantier(${CH.froid}, ${c!.nom}, ${"Objectif révisé"}, ${"valorisation"}, ${U.ibrahima}, ${inDays(60)}, ${""}, ${[SITE.sandiara]}::uuid[])`;
        await asUser(U.moussa);
        vuParMoussa = (await chantiersDe(q)).map((x) => x.id);
        await asUser(U.ibrahima);
        vuParIbrahima = (await chantiersDe(q)).map((x) => x.id);
        throw new Rollback();
      });
    } catch (e) {
      if (!(e instanceof Rollback)) throw e;
    }
    expect(vuParMoussa).not.toContain(CH.froid);
    expect(vuParIbrahima).toContain(CH.froid);
    await as(U.moussa, async (q) => {
      await rejects(
        q,
        (sp) =>
          sp`select public.suivi_modifier_chantier(${CH.froid}::uuid, 'X', 'Y', 'valorisation', ${U.moussa}::uuid, ${inDays(60)}::date)`,
        /Seule la Direction générale/,
      );
    });
  });

  test("le référentiel (directeurs et sites) est réservé à la DG", async () => {
    const r = await as(U.dg, async (q) => (await q`select public.suivi_referentiel() as r`)[0]!.r);
    // D'autres fichiers de test créent des comptes de directeurs réels : ils
    // apparaissent aussi, dès que leur compte existe.
    const noms = r.directeurs.map((x: { nom: string }) => x.nom);
    expect(noms).toEqual(expect.arrayContaining(["Ibrahima Faye", "Moussa Sarr", "Ousmane Ba"]));
    expect(noms).not.toContain("Direction générale");
    expect(noms).toEqual([...noms].sort((a: string, b: string) => a.localeCompare(b)));
    // Les 3 sites fictifs (rattachés aux sites du fichier de référence), la ferme et les
    // 5 autres sites du fichier de référence (migration sites de production).
    expect(r.sites).toHaveLength(9);
    await as(U.moussa, async (q) => {
      await rejects(
        q,
        (sp) => sp`select public.suivi_referentiel()`,
        /Réservé à la Direction générale/,
      );
    });
  });
});

d("Grandes tâches : définies par le directeur du chantier", () => {
  test("le directeur ajoute une tâche à son chantier : visible par lui et par la DG, tracée au journal", async () => {
    let id = "";
    let vueDg: string[] = [];
    try {
      await sql.begin(async (q) => {
        await q`select set_config('request.jwt.claims', ${JSON.stringify({ sub: U.moussa, role: "authenticated" })}, true)`;
        await q`set local role authenticated`;
        id = ((await ajouter(q, CH.froid)) as unknown as [{ id: string }])[0].id;
        const t = (await chantiersDe(q))
          .find((c) => c.id === CH.froid)!
          .taches.find((x) => x.id === id);
        expect(t).toMatchObject({ nom: "Choix du prestataire de froid", critique: true });
        const [j] =
          await q`select texte, auteur_id from suivi_journal where chantier_id = ${CH.froid} order by id desc limit 1`;
        expect(String(j!.texte)).toContain("Nouvelle grande tâche");
        expect(j!.auteur_id).toBe(U.moussa);
        await q`select set_config('request.jwt.claims', ${JSON.stringify({ sub: U.dg, role: "authenticated" })}, true)`;
        vueDg = (await chantiersDe(q)).find((c) => c.id === CH.froid)!.taches.map((x) => x.id);
        throw new Rollback();
      });
    } catch (e) {
      if (!(e instanceof Rollback)) throw e;
    }
    expect(vueDg).toContain(id);
  });

  test("un autre directeur ou un chef de site ne peut pas ajouter de tâche à ce chantier", async () => {
    for (const u of [U.ibrahima, U.fatou, U.ousmane]) {
      await as(u, async (q) => {
        await rejects(q, (sp) => ajouter(sp, CH.froid), /Seul le directeur de ce chantier/);
      });
    }
    // Ousmane cumule chef de site et directeur : il ajoute bien une tâche à SON chantier B2.
    const r = await as(
      U.ousmane,
      async (q) => (await ajouter(q, CH.b2)) as unknown as [{ id: string }],
    );
    expect(r[0].id).toMatch(/[0-9a-f-]{36}/);
  });

  test("responsable, livrable vérifiable et échéance non passée sont obligatoires", async () => {
    await as(U.moussa, async (q) => {
      await rejects(q, (sp) => ajouter(sp, CH.froid, "  "), /livrable/);
      await rejects(q, (sp) => ajouter(sp, CH.froid, "PV", inDays(-1)), /ne peut pas être passée/);
      await rejects(
        q,
        (sp) =>
          sp`select public.suivi_ajouter_tache(${CH.froid}::uuid, 'Tâche', '', 'PV', ${inDays(5)}::date)`,
        /responsable/,
      );
    });
  });

  test("le directeur modifie une tâche ; une tâche validée ne se modifie plus", async () => {
    await as(U.moussa, async (q) => {
      await q`select public.suivi_modifier_tache(${TACHE.froid}, ${"Choix du frigoriste"}, ${"Moussa Sarr"}, ${"Contrat signé"}, ${inDays(15)}, ${true})`;
      const [t] =
        await q`select livrable, echeance::text from suivi_taches where id = ${TACHE.froid}`;
      expect(t).toMatchObject({ livrable: "Contrat signé", echeance: inDays(15) });
      const [j] =
        await q`select texte from suivi_journal where chantier_id = ${CH.froid} order by id desc limit 1`;
      expect(String(j!.texte)).toMatch(/échéance .* → /);
    });
    await as(U.ibrahima, async (q) => {
      await rejects(
        q,
        (sp) =>
          sp`select public.suivi_modifier_tache(${TACHE.froid}::uuid, 'X', 'Y', 'Z', ${inDays(5)}::date)`,
        /Seul le directeur/,
      );
      await rejects(
        q,
        (sp) =>
          sp`select public.suivi_modifier_tache(${TACHE.v1Validee}::uuid, 'X', 'Y', 'Z', ${inDays(5)}::date)`,
        /déjà validé/,
      );
    });
  });

  test("une tâche créée par erreur se retire, pas une tâche déjà commencée", async () => {
    await as(U.moussa, async (q) => {
      const [{ id }] = (await ajouter(q, CH.froid)) as unknown as [{ id: string }];
      await q`select public.suivi_retirer_tache(${id})`;
      expect(await q`select 1 from suivi_taches where id = ${id}`).toHaveLength(0);
      await rejects(
        q,
        (sp) => sp`select public.suivi_retirer_tache(${TACHE.froid}::uuid)`,
        /ne peut plus être retirée/,
      );
    });
  });
});
