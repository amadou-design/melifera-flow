/**
 * Élevage : registre, distributions d'aliment, pesées, indicateurs, droits.
 * Exécuté dans PostgreSQL avec les vraies politiques (voir tests/db/reset.sh).
 * Chaque test crée ses comptes dans une transaction annulée à la fin.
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
  maodo: "e7e1e7e1-0000-4000-8000-000000000001", // directeur, activité embouche
  ouvrier: "e7e1e7e1-0000-4000-8000-000000000002", // ouvrier affecté à la ferme
  autreDir: "e7e1e7e1-0000-4000-8000-000000000003", // directeur génie civil
  president: "e7e1e7e1-0000-4000-8000-000000000004",
  ouvrierAilleurs: "e7e1e7e1-0000-4000-8000-000000000005", // ouvrier d'un autre site
  dg: "a0000000-0000-4000-8000-000000000005",
};
const SITE_AUTRE = "b0000000-0000-4000-8000-000000000001";

class Rollback extends Error {}
type Q = postgres.TransactionSql;

/** Pose les comptes et un petit troupeau, puis exécute `fn` (rollback à la fin). */
async function scenario<T>(fn: (q: Q, ctx: Ctx) => Promise<T>): Promise<T> {
  let out: T | undefined;
  try {
    await sql.begin(async (q) => {
      const [{ id: ferme }] = await q`select id from suivi_sites where code = 'FERME'`;
      await q`insert into auth.users (id, email, email_confirmed_at) values
        (${P.maodo}, 'maodo@t.test', now()), (${P.ouvrier}, 'ouv@t.test', now()),
        (${P.autreDir}, 'dir@t.test', now()), (${P.president}, 'pres@t.test', now()),
        (${P.ouvrierAilleurs}, 'ouv2@t.test', now())`;
      await q`insert into suivi_profils (id, nom, activites) values
        (${P.maodo}, 'Maodo T', '{embouche}'), (${P.ouvrier}, 'Tablette T', '{}'),
        (${P.autreDir}, 'Dir T', '{genie_civil}'), (${P.president}, 'Pres T', '{}'),
        (${P.ouvrierAilleurs}, 'Ouvrier ailleurs', '{}')`;
      await q`insert into suivi_roles (user_id, role) values
        (${P.maodo}, 'directeur'), (${P.ouvrier}, 'ouvrier'), (${P.autreDir}, 'directeur'),
        (${P.president}, 'president'), (${P.ouvrierAilleurs}, 'ouvrier')`;
      await q`insert into suivi_affectations (user_id, site_id) values (${P.ouvrier}, ${ferme}), (${P.ouvrierAilleurs}, ${SITE_AUTRE})`;
      const [{ id: lot }] =
        await q`insert into suivi_lots (site_id, code, libelle) values (${ferme}, 'E9', 'Essai') returning id`;
      await q`insert into suivi_bovins (site_id, lot_id, boucle, categorie, poids_entree_kg, date_entree) values
        (${ferme}, ${lot}, 'T-1', 'boeuf', 300, current_date - 30),
        (${ferme}, ${lot}, 'T-2', 'boeuf', 310, current_date - 30),
        (${ferme}, ${lot}, 'T-3', 'boeuf', 290, current_date - 30),
        (${ferme}, ${lot}, 'T-4', 'boeuf', 320, current_date - 30)`;
      await q`set local role authenticated`;
      out = await fn(q, { ferme, lot });
      throw new Rollback();
    });
  } catch (e) {
    if (!(e instanceof Rollback)) throw e;
  }
  return out as T;
}
interface Ctx {
  ferme: string;
  lot: string;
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
const uuid = () => crypto.randomUUID();

d("Élevage — saisie de l'aliment", () => {
  test("l'ouvrier donne l'aliment à un enclos : quantité répartie à parts égales, envoi répété sans doublon", async () => {
    const r = await scenario(async (q, c) => {
      await as(q, P.ouvrier);
      const id = uuid();
      const a = await q`select suivi_enregistrer_ration(${id}, ${c.ferme}, null, ${c.lot}, 'maralfalfa', 100, current_date, 'matin', 'Ibou') as r`;
      const b = await q`select suivi_enregistrer_ration(${id}, ${c.ferme}, null, ${c.lot}, 'maralfalfa', 100, current_date, 'matin', 'Ibou') as r`;
      const [{ n }] = await q`select count(*)::int n from suivi_rations where id = ${id}`;
      await as(q, P.dg);
      const [{ f }] = await q`select suivi_fiche_animal((select id from suivi_bovins where boucle = 'T-1')) as f`;
      return { a: a[0]!.r, b: b[0]!.r.statut, n, conso: f.conso.at(-1).kg, par: f.distributions[0].par };
    });
    expect(r.a).toMatchObject({ statut: "enregistree", animaux: 4 });
    expect(r.b).toBe("deja_recue");
    expect(r.n).toBe(1);
    expect(r.conso).toBe(25);
    expect(r.par).toBe("Ibou");
  });

  test("ration individuelle par boucle ; les refus sont clairs", async () => {
    await scenario(async (q, c) => {
      await as(q, P.ouvrier);
      const [{ r }] = await q`select suivi_enregistrer_ration(${uuid()}, ${c.ferme}, ' t-2 ', null, 'tourteau', 1.5, current_date) as r`;
      expect(r.animaux).toBe(1);
      await rejects(q, (sp) => sp`select suivi_enregistrer_ration(${uuid()}, ${c.ferme}, 'T-99', null, 'foin', 5, current_date)`, /Aucun animal T-99/);
      await rejects(q, (sp) => sp`select suivi_enregistrer_ration(${uuid()}, ${c.ferme}, null, null, 'foin', 5, current_date)`, /animal ou un enclos/);
      await rejects(q, (sp) => sp`select suivi_enregistrer_ration(${uuid()}, ${c.ferme}, 'T-1', null, 'foin', 0, current_date)`, /quantité/);
      await rejects(q, (sp) => sp`select suivi_enregistrer_ration(${uuid()}, ${c.ferme}, 'T-1', null, 'foin', 5, current_date + 3)`, /futur/);
      // Une distribution ne se modifie ni ne se supprime en direct.
      await rejects(q, (sp) => sp`update suivi_rations set quantite_kg = 999`, /permission|privil/i);
    });
  });

  test("un ouvrier d'un autre site, un directeur hors embouche et le Président ne peuvent pas saisir", async () => {
    await scenario(async (q, c) => {
      for (const u of [P.ouvrierAilleurs, P.autreDir, P.president]) {
        await as(q, u);
        await rejects(q, (sp) => sp`select suivi_enregistrer_ration(${uuid()}, ${c.ferme}, 'T-1', null, 'foin', 5, current_date)`, /ne pouvez pas saisir/);
        await rejects(q, (sp) => sp`select suivi_enregistrer_pesee(${uuid()}, ${c.ferme}, 'T-1', 320, current_date)`, /chef de ce site/);
      }
    });
  });

  test("annulation : l'auteur peut annuler, un autre ouvrier non ; l'annulée sort des calculs", async () => {
    const r = await scenario(async (q, c) => {
      await as(q, P.ouvrier);
      const id = uuid();
      await q`select suivi_enregistrer_ration(${id}, ${c.ferme}, 'T-1', null, 'foin', 8, current_date)`;
      await as(q, P.ouvrierAilleurs);
      await rejects(q, (sp) => sp`select suivi_annuler_ration(${id})`, /auteur|introuvable/);
      await as(q, P.ouvrier);
      await q`select suivi_annuler_ration(${id})`;
      await as(q, P.dg);
      const [{ f }] = await q`select suivi_fiche_animal((select id from suivi_bovins where boucle = 'T-1')) as f`;
      return f.conso.at(-1).kg;
    });
    expect(r).toBe(0);
  });
});

d("Élevage — pesées, indicateurs et lecture", () => {
  test("l'ouvrier pèse ; GMQ et indice de consommation sont calculés", async () => {
    const r = await scenario(async (q, c) => {
      await as(q, P.ouvrier);
      // 30 jours à 10 kg/j pour T-1 (ration individuelle), puis pesée : +30 kg en 30 j.
      for (let j = 30; j >= 1; j--)
        await q`select suivi_enregistrer_ration(${uuid()}, ${c.ferme}, 'T-1', null, 'maralfalfa', 10, current_date - ${j}::int)`;
      await q`select suivi_enregistrer_pesee(${uuid()}, ${c.ferme}, 'T-1', 330, current_date)`;
      await as(q, P.president);
      const [{ s }] = await q`select suivi_elevage_synthese(30) as s`;
      return s.animaux.find((a: { boucle: string }) => a.boucle === "T-1").indicateurs;
    });
    expect(r.gmq_recent).toBe(1000);
    expect(Number(r.conso_periode)).toBe(300);
    expect(Number(r.ic)).toBe(10);
  });

  test("le Président et le responsable embouche lisent la synthèse ; l'ouvrier et un autre directeur non", async () => {
    await scenario(async (q) => {
      for (const u of [P.president, P.maodo, P.dg]) {
        await as(q, u);
        const [{ s }] = await q`select suivi_elevage_synthese(30) as s`;
        expect(Array.isArray(s.categories)).toBe(true);
      }
      for (const u of [P.ouvrier, P.autreDir]) {
        await as(q, u);
        await rejects(q, (sp) => sp`select suivi_elevage_synthese(30)`, /Réservé/);
        await rejects(q, (sp) => sp`select suivi_registre()`, /Réservé/);
      }
    });
  });

  test("droits élevage renvoyés par suivi_moi", async () => {
    const r = await scenario(async (q) => {
      const out: Record<string, unknown> = {};
      for (const [k, u] of Object.entries({ maodo: P.maodo, ouvrier: P.ouvrier, president: P.president, autre: P.autreDir })) {
        await as(q, u);
        const [{ m }] = await q`select suivi_moi() as m`;
        out[k] = m.elevage;
      }
      return out;
    });
    expect(r).toEqual({
      maodo: { saisie: true, gestion: true, lecture: true },
      ouvrier: { saisie: true, gestion: false, lecture: false },
      president: { saisie: false, gestion: false, lecture: true },
      autre: { saisie: false, gestion: false, lecture: false },
    });
  });
});

d("Élevage — registre", () => {
  test("le responsable embouche ajoute un enclos, un animal, un ouvrier ; boucle unique par site", async () => {
    await scenario(async (q, c) => {
      await as(q, P.maodo);
      const [{ e }] = await q`select suivi_enregistrer_enclos(null, ${c.ferme}, 'l1', 'Laitières') as e`;
      const [{ a }] = await q`select suivi_enregistrer_animal(null, ${c.ferme}, 'vl-01', 'vache_laitiere', ${e}, 'Diarra', 'Gobra', 'F', null, 380, current_date) as a`;
      const [b] = await q`select boucle, categorie, nom from suivi_bovins where id = ${a}`;
      expect(b).toEqual({ boucle: "VL-01", categorie: "vache_laitiere", nom: "Diarra" });
      await rejects(q, (sp) => sp`select suivi_enregistrer_animal(null, ${c.ferme}, 'VL-01', 'veau', null)`, /existe déjà/);
      await q`select suivi_enregistrer_ouvrier(${c.ferme}, 'Mamadou', true)`;
      // Sortie : l'animal vendu ne reçoit plus d'aliment.
      await q`select suivi_enregistrer_animal(${a}, ${c.ferme}, 'VL-01', 'vache_laitiere', ${e}, 'Diarra', 'Gobra', 'F', null, 380, current_date, 'vendu', current_date)`;
      await as(q, P.ouvrier);
      const [{ s }] = await q`select suivi_elevage_saisie(${c.ferme}) as s`;
      expect(s.ouvriers).toContain("Mamadou");
      expect(s.bovins.map((x: { boucle: string }) => x.boucle)).not.toContain("VL-01");
      await rejects(q, (sp) => sp`select suivi_enregistrer_ration(${uuid()}, ${c.ferme}, null, ${e}, 'foin', 5, current_date)`, /Aucun animal/);
    });
  });

  test("l'ouvrier et le Président ne modifient pas le registre", async () => {
    await scenario(async (q, c) => {
      for (const u of [P.ouvrier, P.president, P.autreDir]) {
        await as(q, u);
        await rejects(q, (sp) => sp`select suivi_enregistrer_animal(null, ${c.ferme}, 'X-1', 'veau', null)`, /Réservé/);
        await rejects(q, (sp) => sp`select suivi_enregistrer_enclos(null, ${c.ferme}, 'Z', '')`, /Réservé/);
        await rejects(q, (sp) => sp`select suivi_ajouter_aliment('Fane')`, /Réservé/);
      }
    });
  });
});

d("Élevage — journal de la tablette et vaches laitières", () => {
  test("Maodo voit ce que la tablette a saisi dans la journée : distributions, totaux par catégorie, pesées", async () => {
    const r = await scenario(async (q, c) => {
      await q`reset role`;
      await q`insert into suivi_bovins (site_id, lot_id, boucle, categorie) values (${c.ferme}, null, 'VL-9', 'vache_laitiere')`;
      await q`set local role authenticated`;
      await as(q, P.ouvrier);
      await q`select suivi_enregistrer_ration(${uuid()}, ${c.ferme}, null, ${c.lot}, 'maralfalfa', 100, current_date, 'matin', 'Ibou')`;
      await q`select suivi_enregistrer_ration(${uuid()}, ${c.ferme}, 'VL-9', null, 'foin', 12, current_date, 'soir', 'Awa')`;
      await q`select suivi_enregistrer_pesee(${uuid()}, ${c.ferme}, 'T-1', 330, current_date)`;
      await as(q, P.maodo);
      const [{ j }] = await q`select suivi_elevage_journal(current_date) as j`;
      return j;
    });
    expect(r.rations).toHaveLength(2);
    expect(r.rations[0]).toMatchObject({ cible: "Enclos E9", tetes: 4, kg_tete: 25, donne_par: "Ibou", auteur: "Tablette T", moment: "matin" });
    expect(r.rations[1]).toMatchObject({ cible: "VL-9", categories: ["vache_laitiere"], aliment: "Foin" });
    const boeuf = r.totaux.find((t: { categorie: string }) => t.categorie === "boeuf");
    expect(boeuf).toMatchObject({ tetes: 4 });
    expect(Number(boeuf.kg)).toBe(100);
    expect(Number(boeuf.kg_tete)).toBe(25);
    expect(r.pesees[0]).toMatchObject({ boucle: "T-1", precedent: 300, gmq: 1000 });
  });

  test("le journal est réservé : l'ouvrier et un directeur hors embouche ne le lisent pas", async () => {
    await scenario(async (q) => {
      for (const u of [P.ouvrier, P.autreDir]) {
        await as(q, u);
        await rejects(q, (sp) => sp`select suivi_elevage_journal(current_date)`, /Réservé/);
      }
      await as(q, P.president);
      await rejects(q, (sp) => sp`select suivi_elevage_journal(current_date + 1)`, /13 derniers mois/);
    });
  });

  test("une vache laitière se nourrit mais ne se pèse pas ; la synthèse ne lui calcule ni poids ni alerte de pesée", async () => {
    const s = await scenario(async (q, c) => {
      await q`reset role`;
      await q`insert into suivi_bovins (site_id, boucle, categorie, poids_entree_kg, date_entree) values (${c.ferme}, 'VL-9', 'vache_laitiere', 400, current_date - 60)`;
      await q`set local role authenticated`;
      await as(q, P.ouvrier);
      await q`select suivi_enregistrer_ration(${uuid()}, ${c.ferme}, 'VL-9', null, 'foin', 12, current_date)`;
      await rejects(q, (sp) => sp`select suivi_enregistrer_pesee(${uuid()}, ${c.ferme}, 'VL-9', 420, current_date)`, /vaches laitières ne sont pas pesées/);
      await as(q, P.dg);
      const [{ s }] = await q`select suivi_elevage_synthese(30) as s` ;
      return s;
    });
    const vl = s.categories.find((k: { categorie: string }) => k.categorie === "vache_laitiere");
    expect(vl).toMatchObject({ pesee: false, poids_moyen: null, gmq_moyen: null, sans_pesee_30j: 0, effectif: 1 });
    expect(Number(vl.conso_periode)).toBe(12);
    expect(s.croissance.every((w: Record<string, unknown>) => !("vache_laitiere" in w))).toBe(true);
    const bo = s.categories.find((k: { categorie: string }) => k.categorie === "boeuf");
    expect(bo.pesee).toBe(true);
  });
});
