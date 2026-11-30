/**
 * Tests des droits d'accès Suivi Projets, exécutés dans PostgreSQL avec les
 * vraies politiques RLS de la migration (voir tests/db/reset.sh).
 *
 *   tests/db/reset.sh && SUIVI_TEST_DB=postgres://postgres@localhost:54329/suivi_test bun test tests/db
 *
 * Chaque test s'exécute dans une transaction annulée à la fin.
 */
import { afterAll, describe, expect, test } from "bun:test";
import postgres from "postgres";

const url = process.env.SUIVI_TEST_DB;
const d = url ? describe : describe.skip;

export const U = {
  ousmane: "a0000000-0000-4000-8000-000000000001", // chef de site Jolofira + directeur lot B2
  fatou: "a0000000-0000-4000-8000-000000000002", // cheffe de site Ngazobil
  ibrahima: "a0000000-0000-4000-8000-000000000003", // directeur lot V1 (Jolofira) et lot N1 (Ngazobil)
  moussa: "a0000000-0000-4000-8000-000000000004", // directeur chambres froides + boucherie
  dg: "a0000000-0000-4000-8000-000000000005",
};
const SITE = {
  jolofira: "b0000000-0000-4000-8000-000000000001",
  ngazobil: "b0000000-0000-4000-8000-000000000002",
  sandiara: "b0000000-0000-4000-8000-000000000003",
};
const LOT = {
  v1: "d0000000-0000-4000-8000-000000000001",
  b2: "d0000000-0000-4000-8000-000000000002",
  n1: "d0000000-0000-4000-8000-000000000003",
};
const CH = {
  v1: "c0000000-0000-4000-8000-000000000001",
  b2: "c0000000-0000-4000-8000-000000000002",
  froid: "c0000000-0000-4000-8000-000000000003",
};
const TACHE_FROID = "f0000000-0000-4000-8000-000000000022";

const sql = url
  ? postgres(url, { max: 4, onnotice: () => {} })
  : (null as unknown as ReturnType<typeof postgres>);
afterAll(async () => {
  if (url) await sql.end();
});

class Rollback extends Error {}

/** Exécute `fn` en tant qu'utilisateur connecté (ou anonyme si `user` est null), puis annule tout. */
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

/** Vérifie qu'une requête est refusée, dans un point de sauvegarde pour poursuivre la transaction. */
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

const uuid = () => crypto.randomUUID();
const today = () => new Date().toISOString().slice(0, 10);

d("Parcours 1 — pesée du terrain au chantier", () => {
  test("le chef de site enregistre une pesée : site, date et auteur sont stockés", async () => {
    const id = uuid();
    const row = await as(U.ousmane, async (q) => {
      const [r] =
        await q`select public.suivi_enregistrer_pesee(${id}, ${SITE.jolofira}, ${"bv-019 "}, ${195.5}, ${today()}) as r`;
      expect(r!.r.statut).toBe("enregistree");
      const [p] =
        await q`select p.site_id, p.auteur_id, p.date_pesee::text, p.poids_kg::float, b.boucle from suivi_pesees p join suivi_bovins b on b.id = p.bovin_id where p.id = ${id}`;
      return p;
    });
    expect(row).toMatchObject({
      site_id: SITE.jolofira,
      auteur_id: U.ousmane,
      date_pesee: today(),
      poids_kg: 195.5,
      boucle: "BV-019",
    });
  });

  test("renvoyer la même pesée (retour du réseau) ne crée pas de doublon", async () => {
    const id = uuid();
    const res = await as(U.ousmane, async (q) => {
      const a =
        await q`select public.suivi_enregistrer_pesee(${id}, ${SITE.jolofira}, 'BV-020', 180, ${today()}) as r`;
      const b =
        await q`select public.suivi_enregistrer_pesee(${id}, ${SITE.jolofira}, 'BV-020', 180, ${today()}) as r`;
      const [{ n }] = await q`select count(*)::int as n from suivi_pesees where id = ${id}`;
      return { a: a[0]!.r.statut, b: b[0]!.r.statut, n };
    });
    expect(res).toEqual({ a: "enregistree", b: "deja_recue", n: 1 });
  });

  test("le directeur du lot voit le nombre de bovins distincts pesés sur la période et les pesées", async () => {
    // Ousmane pèse BV-018 deux fois et BV-019 une fois ; puis Ibrahima (directeur V1) consulte.
    const r = await (async () => {
      let out: { peses: number; effectif: number; boucles: string[] } | null = null;
      try {
        await sql.begin(async (q) => {
          await q`select set_config('request.jwt.claims', ${JSON.stringify({ sub: U.ousmane, role: "authenticated" })}, true)`;
          await q`set local role authenticated`;
          await q`select public.suivi_enregistrer_pesee(${uuid()}, ${SITE.jolofira}, 'BV-018', 190, ${today()})`;
          await q`select public.suivi_enregistrer_pesee(${uuid()}, ${SITE.jolofira}, 'BV-018', 191, ${today()})`;
          await q`select public.suivi_enregistrer_pesee(${uuid()}, ${SITE.jolofira}, 'BV-019', 200, ${today()})`;
          await q`select set_config('request.jwt.claims', ${JSON.stringify({ sub: U.ibrahima, role: "authenticated" })}, true)`;
          const [{ r }] =
            await q`select public.suivi_pesees_lot(${LOT.v1}, current_date - 7, current_date) as r`;
          out = {
            peses: r.bovins_peses,
            effectif: r.effectif,
            boucles: r.pesees.map((p: { boucle: string }) => p.boucle),
          };
          throw new Rollback();
        });
      } catch (e) {
        if (!(e instanceof Rollback)) throw e;
      }
      return out!;
    })();
    // BV-018 (×2), BV-019, et BV-022 pesé hier par le seed = 3 bovins distincts sur 7.
    expect(r.effectif).toBe(7);
    expect(r.peses).toBe(3);
    expect(r.boucles.filter((b) => b === "BV-018")).toHaveLength(2);
  });

  test("un directeur ne voit pas les pesées d'un lot qu'il ne dirige pas", async () => {
    await as(U.moussa, (q) =>
      rejects(
        q,
        (s) => s`select public.suivi_pesees_lot(${LOT.v1}, current_date - 30, current_date)`,
        /non autorisé/,
      ),
    );
    const n = await as(
      U.moussa,
      async (q) => (await q`select count(*)::int as n from suivi_pesees`)[0]!.n,
    );
    expect(n).toBe(0);
  });
});

d("Cloisonnement des sites", () => {
  test("une cheffe de site ne lit aucune saisie d'un autre site", async () => {
    const r = await as(U.fatou, async (q) => {
      const pesees = await q`select distinct site_id from suivi_pesees`;
      const bovins = await q`select distinct site_id from suivi_bovins`;
      const sites = await q`select code from suivi_sites`;
      return {
        pesees: pesees.map((x) => x.site_id),
        bovins: bovins.map((x) => x.site_id),
        sites: sites.map((x) => x.code),
      };
    });
    expect(r.pesees).toEqual([SITE.ngazobil]);
    expect(r.bovins).toEqual([SITE.ngazobil]);
    expect(r.sites).toEqual(["NGZ"]);
  });

  test("elle ne peut ni ouvrir l'écran d'un autre site ni y enregistrer une pesée", async () => {
    await as(U.fatou, (q) =>
      rejects(q, (s) => s`select public.suivi_site(${SITE.jolofira})`, /non autorisé/),
    );
    await as(U.fatou, (q) =>
      rejects(
        q,
        (s) =>
          s`select public.suivi_enregistrer_pesee(${uuid()}, ${SITE.jolofira}, 'BV-018', 190, ${today()})`,
        /pas chef de ce site/,
      ),
    );
    // Insertion directe dans la table, en contournant la fonction : refusée par la RLS.
    await as(U.fatou, async (q) => {
      const [{ id: bovin }] = await sql`select id from suivi_bovins where boucle = 'BV-018'`;
      await rejects(
        q,
        (s) =>
          s`insert into suivi_pesees (id, bovin_id, site_id, poids_kg, date_pesee, auteur_id) values (${uuid()}, ${bovin}, ${SITE.jolofira}, 190, current_date, ${U.fatou})`,
        /row-level security/,
      );
    });
  });

  test("on ne peut pas usurper l'auteur ni rattacher un bovin à un autre site", async () => {
    await as(U.ousmane, async (q) => {
      const [{ id: bovinNg }] = await sql`select id from suivi_bovins where boucle = 'NG-101'`;
      await rejects(
        q,
        (s) =>
          s`insert into suivi_pesees (id, bovin_id, site_id, poids_kg, date_pesee, auteur_id) values (${uuid()}, ${bovinNg}, ${SITE.jolofira}, 300, current_date, ${U.ousmane})`,
        /pas rattaché à ce site/,
      );
    });
    // Ousmane est aussi responsable de l'embouche dans les données fictives : il
    // peut peser sur tous les sites d'élevage. Le cloisonnement se vérifie donc
    // avec Fatou, cheffe de Ngazobil seulement, qui tente d'écrire à Jolofira.
    await as(U.fatou, async (q) => {
      const [{ id: bovinJo }] = await sql`select id from suivi_bovins where boucle = 'BV-018'`;
      await rejects(
        q,
        (s) =>
          s`insert into suivi_pesees (id, bovin_id, site_id, poids_kg, date_pesee, auteur_id) values (${uuid()}, ${bovinJo}, ${SITE.jolofira}, 300, current_date, ${U.ousmane})`,
        /row-level security/,
      );
    });
  });

  test("une pesée ne se modifie pas et ne se supprime pas", async () => {
    await as(U.ousmane, async (q) => {
      await rejects(
        q,
        (s) =>
          s`update suivi_pesees set poids_kg = 999 where id = 'e0000000-0000-4000-8000-000000000001'`,
        /permission denied/,
      );
      await rejects(
        q,
        (s) => s`delete from suivi_pesees where id = 'e0000000-0000-4000-8000-000000000001'`,
        /permission denied/,
      );
    });
  });

  test("un visiteur non connecté ne lit rien", async () => {
    await as(null, async (q) => {
      await rejects(q, (s) => s`select * from suivi_pesees`, /permission denied/);
      await rejects(q, (s) => s`select public.suivi_moi()`, /permission denied/);
    });
  });

  test("le cumul de rôles fonctionne : Ousmane est chef de Jolofira et directeur du lot B2 seulement", async () => {
    const r = await as(U.ousmane, async (q) => {
      const [{ m }] = await q`select public.suivi_moi() as m`;
      const [{ c }] = await q`select public.suivi_chantiers() as c`;
      return {
        roles: m.roles,
        sites: m.sites.map((s: { code: string }) => s.code),
        chantiers: c.map((x: { id: string }) => x.id),
      };
    });
    expect(r.roles).toEqual(["chef_site", "directeur"]);
    expect(r.sites).toEqual(["JOL"]);
    expect(r.chantiers).toEqual([CH.b2]);
  });
});

d("Parcours 2 — du chantier à la direction", () => {
  async function signaler(q: postgres.TransactionSql) {
    const [{ r }] =
      await q`select public.suivi_point_chantier(${CH.froid}, ${TACHE_FROID}, 70, false, 'rouge',
      'Troisième devis reçu.', 'Le frigoriste retenu exige 50 % d''acompte avant de commander.', 'Valider l''acompte de 50 % ou chercher un autre frigoriste', current_date + 3) as r`;
    return r.blocage_id as string;
  }

  test("le directeur met à jour la tâche et signale un blocage avec la décision attendue et sa date limite", async () => {
    const r = await as(U.moussa, async (q) => {
      const id = await signaler(q);
      const [b] =
        await q`select statut, decision_attendue, echeance_decision - current_date as j, signale_par, critique from suivi_blocages where id = ${id}`;
      const [t] = await q`select avancement, maj_par from suivi_taches where id = ${TACHE_FROID}`;
      return { b, t };
    });
    expect(r.b).toMatchObject({ statut: "ouvert", j: 3, signale_par: U.moussa, critique: true });
    expect(r.t).toMatchObject({ avancement: 70, maj_par: U.moussa });
  });

  test("blocage incomplet refusé (décision attendue ou date limite manquante, date passée)", async () => {
    await as(U.moussa, async (q) => {
      await rejects(
        q,
        (s) =>
          s`select public.suivi_point_chantier(${CH.froid}, ${TACHE_FROID}, 70, false, 'orange', '', 'Cause', '', current_date + 3)`,
        /décision attendue/,
      );
      await rejects(
        q,
        (s) =>
          s`select public.suivi_point_chantier(${CH.froid}, ${TACHE_FROID}, 70, false, 'orange', '', 'Cause', 'Décider', null)`,
        /date limite/,
      );
      await rejects(
        q,
        (s) =>
          s`select public.suivi_point_chantier(${CH.froid}, ${TACHE_FROID}, 70, false, 'orange', '', 'Cause', 'Décider', current_date - 1)`,
        /passée/,
      );
      await rejects(
        q,
        (s) =>
          s`select public.suivi_point_chantier(${CH.froid}, ${TACHE_FROID}, 70, false, 'orange', '', '', null, null)`,
        /menace ou bloque/,
      );
    });
  });

  test("le point : le directeur du chantier ou la DG, jamais un autre directeur ; la DG ne signale pas de blocage", async () => {
    await as(U.ibrahima, (q) =>
      rejects(
        q,
        (s) =>
          s`select public.suivi_point_chantier(${CH.froid}, ${TACHE_FROID}, 80, false, 'vert')`,
        /Seuls le directeur du chantier et la DG/,
      ),
    );
    await as(U.dg, async (q) => {
      const [{ r }] = await q`select public.suivi_point_chantier(${CH.froid}, ${TACHE_FROID}, 80, false, 'vert') as r`;
      expect(r.ok).toBe(true);
      await rejects(
        q,
        (s) =>
          s`select public.suivi_point_chantier(${CH.froid}, null, null, null, 'rouge', '', 'Cause', 'Décision', ${new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10)}::date)`,
        /La DG ne signale pas de blocage/,
      );
    });
  });

  test("la DG voit le blocage, consigne sa décision ; le directeur la reçoit puis confirme la levée", async () => {
    let result: Record<string, unknown> = {};
    try {
      await sql.begin(async (q) => {
        const login = (u: string) =>
          q`select set_config('request.jwt.claims', ${JSON.stringify({ sub: u, role: "authenticated" })}, true)`;
        await q`set local role authenticated`;
        await login(U.moussa);
        const id = await signaler(q);

        await login(U.dg);
        const [{ c }] = await q`select public.suivi_chantiers() as c`;
        const froid = c.find((x: { id: string }) => x.id === CH.froid);
        result.dgVoit = froid.blocages[0].cause;
        result.dgVoitTout = c.length;
        // La DG ne peut pas lever le blocage à la place du directeur.
        await rejects(
          q,
          (s) => s`select public.suivi_lever_blocage(${id}, '')`,
          /Seul le directeur/,
        );
        await q`select public.suivi_decider(${id}, 'Acompte de 50 % validé, paiement vendredi.')`;
        await rejects(
          q,
          (s) => s`select public.suivi_decider(${id}, 'Autre décision')`,
          /déjà été consignée/,
        );

        await login(U.moussa);
        await rejects(
          q,
          (s) => s`select public.suivi_decider(${id}, 'Je décide moi-même')`,
          /Seule la Direction générale|déjà été consignée/,
        );
        const [{ c: c2 }] = await q`select public.suivi_chantiers() as c`;
        const b = c2.find((x: { id: string }) => x.id === CH.froid).blocages[0];
        result.recue = { statut: b.statut, decision: b.decision, decide_par: b.decide_par };
        await q`select public.suivi_lever_blocage(${id}, 'Commande passée.')`;
        const [after] = await q`select statut, leve_par from suivi_blocages where id = ${id}`;
        result.leve = after;
        await rejects(q, (s) => s`select public.suivi_lever_blocage(${id}, '')`, /déjà levé/);
        const journal =
          await q`select type from suivi_journal where chantier_id = ${CH.froid} order by id`;
        result.journal = journal.map((j) => j.type);
        throw new Rollback();
      });
    } catch (e) {
      if (!(e instanceof Rollback)) throw e;
    }
    expect(result.dgVoit).toMatch(/acompte/);
    expect(result.dgVoitTout).toBe(5);
    expect(result.recue).toEqual({
      statut: "decide",
      decision: "Acompte de 50 % validé, paiement vendredi.",
      decide_par: "Direction générale",
    });
    expect(result.leve).toEqual({ statut: "leve", leve_par: U.moussa });
    expect(result.journal).toEqual(["point", "tache", "point", "blocage", "decision", "levee"]);
  });

  test("le directeur ne peut pas modifier la cause ni la date limite après coup, ni écrire dans le journal", async () => {
    await as(U.moussa, async (q) => {
      const id = await signaler(q);
      await rejects(
        q,
        (s) => s`update suivi_blocages set cause = 'autre' where id = ${id}`,
        /permission denied/,
      );
      await rejects(
        q,
        (s) => s`update suivi_blocages set echeance_decision = current_date + 30 where id = ${id}`,
        /permission denied/,
      );
      await rejects(
        q,
        (s) =>
          s`insert into suivi_journal (chantier_id, type, texte) values (${CH.froid}, 'x', 'y')`,
        /permission denied/,
      );
      await rejects(q, (s) => s`delete from suivi_blocages where id = ${id}`, /permission denied/);
    });
  });

  test("un directeur ne voit que ses chantiers ; la DG voit tout", async () => {
    const moussa = await as(
      U.moussa,
      async (q) => (await q`select count(*)::int as n from suivi_chantiers`)[0]!.n,
    );
    const dg = await as(
      U.dg,
      async (q) => (await q`select count(*)::int as n from suivi_chantiers`)[0]!.n,
    );
    const fatou = await as(
      U.fatou,
      async (q) => (await q`select count(*)::int as n from suivi_chantiers`)[0]!.n,
    );
    expect([moussa, dg, fatou]).toEqual([2, 5, 0]);
  });
});
