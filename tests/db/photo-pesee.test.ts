/**
 * Photo du bovin jointe à la pesée (facultative) et visible sur sa fiche.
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
  maodo: "f2f20000-0000-4000-8000-000000000001", // directeur embouche
  ouvrier: "f2f20000-0000-4000-8000-000000000002",
  ouvrier2: "f2f20000-0000-4000-8000-000000000003",
  president: "f2f20000-0000-4000-8000-000000000004",
};
const AN = new Date().getFullYear();
const MOIS = new Date().getMonth() + 1;

class Rollback extends Error {}
type Q = postgres.TransactionSql;
interface Ctx {
  ferme: string;
  lot: string;
  bovin: string;
  pesee: string;
  ancienne: string;
}

async function scenario<T>(fn: (q: Q, ctx: Ctx) => Promise<T>): Promise<T> {
  let out: T | undefined;
  try {
    await sql.begin(async (q) => {
      const [{ id: ferme }] = await q`select id from suivi_sites where code = 'FERME'`;
      for (const [k, id] of Object.entries(P)) {
        await q`insert into auth.users (id, email, email_confirmed_at) values (${id}, ${`${k}@photo.test`}, now())`;
      }
      await q`insert into suivi_profils (id, nom, activites) values
        (${P.maodo}, 'Maodo T', '{embouche}'), (${P.ouvrier}, 'Tablette A', '{}'),
        (${P.ouvrier2}, 'Tablette B', '{}'), (${P.president}, 'Pres T', '{}')`;
      await q`insert into suivi_roles (user_id, role) values
        (${P.maodo}, 'directeur'), (${P.ouvrier}, 'ouvrier'), (${P.ouvrier2}, 'ouvrier'), (${P.president}, 'president')`;
      await q`insert into suivi_affectations (user_id, site_id) values (${P.ouvrier}, ${ferme}), (${P.ouvrier2}, ${ferme})`;
      const [{ id: lot }] =
        await q`insert into suivi_lots (site_id, code, libelle) values (${ferme}, 'V9', 'Enclos V9') returning id`;
      const [{ id: bovin }] =
        await q`insert into suivi_bovins (site_id, lot_id, boucle, categorie, poids_entree_kg, date_entree)
        values (${ferme}, ${lot}, 'V2-1', 'boeuf', 300, current_date - 30) returning id`;
      // Pesée d'hier, posée sans garde (comme si elle avait été reçue hier).
      await q`set local session_replication_role = replica`;
      const ancienne = crypto.randomUUID();
      await q`insert into suivi_pesees (id, bovin_id, site_id, poids_kg, date_pesee, auteur_id, saisie_le, recue_le)
        values (${ancienne}, ${bovin}, ${ferme}, 310, current_date - 1, ${P.ouvrier}, now() - interval '1 day', now() - interval '1 day')`;
      await q`set local session_replication_role = origin`;
      await q`set local role authenticated`;
      await as(q, P.ouvrier);
      const pesee = crypto.randomUUID();
      await q`insert into suivi_pesees (id, bovin_id, site_id, poids_kg, date_pesee, auteur_id)
        values (${pesee}, ${bovin}, ${ferme}, 320, current_date, ${P.ouvrier})`;
      out = await fn(q, { ferme, lot, bovin, pesee, ancienne });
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

const JPEG = "data:image/jpeg;base64," + "A".repeat(2000);

d("Photo de la pesée", () => {
  test("l'auteur joint la photo, le Président la voit sur la fiche", async () => {
    await scenario(async (q, c) => {
      await as(q, P.ouvrier);
      const [{ r }] = await q`select suivi_joindre_photo_pesee(${c.pesee}, ${JPEG}) r`;
      expect(r.ok).toBe(true);
      // Renvoi (file hors connexion) : remplace, ne double pas.
      await q`select suivi_joindre_photo_pesee(${c.pesee}, ${JPEG + "B"})`;
      await as(q, P.president);
      const [{ photos }] = await q`select suivi_photos_bovin(${c.bovin}) photos`;
      expect(photos).toHaveLength(1);
      expect(photos[0].pesee_id).toBe(c.pesee);
      expect(Number(photos[0].poids)).toBe(320);
      expect(photos[0].image.endsWith("B")).toBe(true);
    });
  });

  test("un autre ouvrier ne peut pas joindre de photo", async () => {
    await scenario(async (q, c) => {
      await as(q, P.ouvrier2);
      await rejects(q, (sp) => sp`select suivi_joindre_photo_pesee(${c.pesee}, ${JPEG})`, /auteur/);
    });
  });

  test("Maodo joint une photo à une ancienne pesée ; image non JPEG refusée", async () => {
    await scenario(async (q, c) => {
      await as(q, P.maodo);
      await q`select suivi_joindre_photo_pesee(${c.ancienne}, ${JPEG})`;
      await rejects(
        q,
        (sp) => sp`select suivi_joindre_photo_pesee(${c.ancienne}, 'data:image/png;base64,AAAA')`,
        /illisible/,
      );
      const [{ photos }] = await q`select suivi_photos_bovin(${c.bovin}) photos`;
      expect(photos).toHaveLength(1);
    });
  });

  test("pas de lecture directe de la table ni des photos pour l'ouvrier", async () => {
    await scenario(async (q, c) => {
      await as(q, P.ouvrier);
      await rejects(q, (sp) => sp`select * from suivi_pesee_photos`, /permission/);
      await rejects(q, (sp) => sp`select suivi_photos_bovin(${c.bovin})`, /Réservé/);
    });
  });
});
