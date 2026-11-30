/**
 * Stocks : aliment (entrées, inventaire, sorties déduites des distributions)
 * et viande par morceau (découpe, livraisons, inventaire), droits et vue DG.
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
  maodo: "570c5000-0000-4000-8000-000000000001", // directeur embouche
  ouvrier: "570c5000-0000-4000-8000-000000000002", // ouvrier de la ferme
  gora: "570c5000-0000-4000-8000-000000000003", // directeur valorisation
  souleymane: "570c5000-0000-4000-8000-000000000004", // directeur logistique
  president: "570c5000-0000-4000-8000-000000000005",
  autreDir: "570c5000-0000-4000-8000-000000000006", // génie civil
  dg: "a0000000-0000-4000-8000-000000000005",
};

class Rollback extends Error {}
type Q = postgres.TransactionSql;
interface Ctx {
  ferme: string;
  lot: string;
}

async function scenario<T>(fn: (q: Q, ctx: Ctx) => Promise<T>): Promise<T> {
  let out: T | undefined;
  try {
    await sql.begin(async (q) => {
      const [{ id: ferme }] = await q`select id from suivi_sites where code = 'FERME'`;
      const users = Object.entries(P).filter(([k]) => k !== "dg");
      for (const [k, id] of users) {
        await q`insert into auth.users (id, email, email_confirmed_at) values (${id}, ${`${k}@stock.test`}, now())`;
      }
      await q`insert into suivi_profils (id, nom, activites) values
        (${P.maodo}, 'Maodo T', '{embouche}'), (${P.ouvrier}, 'Tablette T', '{}'),
        (${P.gora}, 'Gora T', '{valorisation}'), (${P.souleymane}, 'Souleymane T', '{logistique}'),
        (${P.president}, 'Pres T', '{}'), (${P.autreDir}, 'Dir T', '{genie_civil}')`;
      await q`insert into suivi_roles (user_id, role) values
        (${P.maodo}, 'directeur'), (${P.ouvrier}, 'ouvrier'), (${P.gora}, 'directeur'),
        (${P.souleymane}, 'directeur'), (${P.president}, 'president'), (${P.autreDir}, 'directeur')`;
      await q`insert into suivi_affectations (user_id, site_id) values (${P.ouvrier}, ${ferme})`;
      const [{ id: lot }] =
        await q`insert into suivi_lots (site_id, code, libelle) values (${ferme}, 'S9', 'Essai stock') returning id`;
      await q`insert into suivi_bovins (site_id, lot_id, boucle, categorie, poids_entree_kg, date_entree) values
        (${ferme}, ${lot}, 'S-1', 'boeuf', 300, current_date - 30),
        (${ferme}, ${lot}, 'S-2', 'boeuf', 310, current_date - 30)`;
      await q`insert into suivi_bovins (site_id, boucle, categorie, statut, date_sortie) values
        (${ferme}, 'S-ABAT', 'boeuf', 'abattu', current_date - 1)`;
      await q`set local role authenticated`;
      out = await fn(q, { ferme, lot });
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
const uuid = () => crypto.randomUUID();
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const lignes = (x: unknown) => sql.json(x as any);

type Ligne = Record<string, unknown> & { aliment_id?: string; morceau_id?: string };
const ligne = (rows: Ligne[], key: "aliment_id" | "morceau_id", id: string) =>
  rows.find((r) => r[key] === id)!;

d("Stocks — aliment", () => {
  test("inventaire + réceptions − distributions ; jours restants et alerte", async () => {
    const r = await scenario(async (q, c) => {
      await as(q, P.maodo);
      await q`select suivi_enregistrer_stock_aliment(${uuid()}, ${c.ferme}, 'inventaire', current_date - 3,
        ${lignes([{ aliment: "concentre", quantite: 500 }])}::jsonb)`;
      await as(q, P.ouvrier);
      const op = uuid();
      const a =
        await q`select suivi_enregistrer_stock_aliment(${op}, ${c.ferme}, 'entree', current_date - 2,
        ${lignes([
          { aliment: "concentre", quantite: 300, prix: 260 },
          { aliment: "foin", quantite: 200, prix: 100 },
        ])}::jsonb, 'SEDIMA') as r`;
      const b =
        await q`select suivi_enregistrer_stock_aliment(${op}, ${c.ferme}, 'entree', current_date - 2,
        ${lignes([{ aliment: "concentre", quantite: 300 }])}::jsonb) as r`;
      // Distribution d'hier, et une plus ancienne que l'inventaire (déjà comptée par l'inventaire).
      await q`select suivi_enregistrer_ration(${uuid()}, ${c.ferme}, null, ${c.lot}, 'concentre', 140, current_date - 1)`;
      await q`select suivi_enregistrer_ration(${uuid()}, ${c.ferme}, null, ${c.lot}, 'concentre', 999, current_date - 4)`;
      const [{ s }] = await q`select suivi_stock_aliment(${c.ferme}) as s`;
      return { a: a[0]!.r, b: b[0]!.r.statut, s };
    });
    expect(r.a).toMatchObject({ statut: "enregistree", lignes: 2 });
    expect(r.b).toBe("deja_recue");
    const conc = ligne(r.s.lignes, "aliment_id", "concentre");
    expect(Number(conc.stock_kg)).toBe(660); // 500 + 300 − 140
    expect(conc.base).toBe("inventaire");
    // Conso moyenne 14 j : (140 + 999) / 14 = 81,4 kg/j → 8,1 jours → « bas ».
    expect(Number(conc.conso_jour)).toBeCloseTo(81.4, 1);
    expect(conc.alerte).toBe("bas");
    expect(Number(conc.valeur)).toBe(660 * 260);
    const foin = ligne(r.s.lignes, "aliment_id", "foin");
    expect(Number(foin.stock_kg)).toBe(200);
    expect(foin.base).toBe("premiere_entree");
    expect(r.s.mouvements[0].lignes).toHaveLength(2);
    expect(r.s.fournisseurs).toContain("SEDIMA");
  });

  test("sans inventaire, le stock part de la première réception ; stock négatif = incohérent", async () => {
    const s = await scenario(async (q, c) => {
      await as(q, P.ouvrier);
      await q`select suivi_enregistrer_ration(${uuid()}, ${c.ferme}, null, ${c.lot}, 'son', 50, current_date - 5)`;
      await q`select suivi_enregistrer_stock_aliment(${uuid()}, ${c.ferme}, 'entree', current_date - 3,
        ${lignes([{ aliment: "son", quantite: 100 }])}::jsonb)`;
      await q`select suivi_enregistrer_ration(${uuid()}, ${c.ferme}, null, ${c.lot}, 'son', 150, current_date - 1)`;
      const [{ s }] = await q`select suivi_stock_aliment(${c.ferme}) as s`;
      return s;
    });
    const son = ligne(s.lignes, "aliment_id", "son");
    expect(Number(son.stock_kg)).toBe(-50);
    expect(son.alerte).toBe("incoherent");
    expect(Number(son.jours_restants)).toBe(0);
  });

  test("droits : seul le responsable fait l'inventaire ; annulation par l'auteur", async () => {
    await scenario(async (q, c) => {
      await as(q, P.ouvrier);
      await rejects(
        q,
        (
          sp,
        ) => sp`select suivi_enregistrer_stock_aliment(${uuid()}, ${c.ferme}, 'inventaire', current_date,
        ${lignes([{ aliment: "foin", quantite: 10 }])}::jsonb)`,
        /responsable/,
      );
      await rejects(
        q,
        (
          sp,
        ) => sp`select suivi_enregistrer_stock_aliment(${uuid()}, ${c.ferme}, 'entree', current_date,
        ${lignes([{ aliment: "foin", quantite: 0 }])}::jsonb)`,
        /Quantité invalide/,
      );
      await rejects(
        q,
        (
          sp,
        ) => sp`select suivi_enregistrer_stock_aliment(${uuid()}, ${c.ferme}, 'entree', current_date - 70,
        ${lignes([{ aliment: "foin", quantite: 5 }])}::jsonb)`,
        /60 jours/,
      );
      const op = uuid();
      await q`select suivi_enregistrer_stock_aliment(${op}, ${c.ferme}, 'entree', current_date,
        ${lignes([{ aliment: "foin", quantite: 80 }])}::jsonb)`;
      await rejects(
        q,
        (sp) => sp`update suivi_stock_aliment_mvts set quantite_kg = 1`,
        /permission|privil/i,
      );
      for (const u of [P.autreDir, P.gora, P.president]) {
        await as(q, u);
        await rejects(
          q,
          (
            sp,
          ) => sp`select suivi_enregistrer_stock_aliment(${uuid()}, ${c.ferme}, 'entree', current_date,
          ${lignes([{ aliment: "foin", quantite: 5 }])}::jsonb)`,
          /ne pouvez pas/,
        );
      }
      await as(q, P.gora);
      await rejects(q, (sp) => sp`select suivi_annuler_stock('aliment', ${op})`, /auteur/);
      await as(q, P.ouvrier);
      await q`select suivi_annuler_stock('aliment', ${op})`;
      const [{ s }] = await q`select suivi_stock_aliment(${c.ferme}) as s`;
      expect(s.lignes.find((l: Ligne) => l.aliment_id === "foin")).toBeUndefined();
      expect(s.mouvements[0].annulee).toBe(true);
    });
  });
});

d("Stocks — viande", () => {
  test("Gora découpe un bœuf abattu, Souleymane livre, Gora fait l'inventaire", async () => {
    const r = await scenario(async (q) => {
      await as(q, P.gora);
      await q`select suivi_enregistrer_stock_viande(${uuid()}, 'entree', 'decoupe', current_date - 1,
        ${lignes([
          { morceau: "filet", quantite: 6 },
          { morceau: "gite", quantite: 30 },
        ])}::jsonb, 's-abat')`;
      await as(q, P.souleymane);
      await q`select suivi_enregistrer_stock_viande(${uuid()}, 'sortie', 'livraison', current_date,
        ${lignes([
          { morceau: "filet", quantite: 6 },
          { morceau: "gite", quantite: 10 },
        ])}::jsonb, '', 'Boucherie Médina')`;
      await rejects(
        q,
        (
          sp,
        ) => sp`select suivi_enregistrer_stock_viande(${uuid()}, 'entree', 'decoupe', current_date,
        ${lignes([{ morceau: "gite", quantite: 1 }])}::jsonb)`,
        /responsable valorisation/,
      );
      const [{ v }] = await q`select suivi_stock_viande() as v`;
      await as(q, P.gora);
      await q`select suivi_enregistrer_stock_viande(${uuid()}, 'inventaire', '', current_date,
        ${lignes([{ morceau: "gite", quantite: 18.5 }])}::jsonb)`;
      await q`select suivi_prix_morceau('gite', 5000)`;
      const [{ v: v2 }] = await q`select suivi_stock_viande() as v`;
      return { v, v2 };
    });
    const filet = ligne(r.v.lignes, "morceau_id", "filet");
    expect(Number(filet.stock_kg)).toBe(0);
    expect(filet.alerte).toBe("rupture");
    expect(Number(ligne(r.v.lignes, "morceau_id", "gite").stock_kg)).toBe(20);
    const decoupe = r.v.mouvements.find((m: { motif: string }) => m.motif === "decoupe");
    expect(decoupe.boucle).toBe("S-ABAT");
    expect(r.v.clients).toContain("Boucherie Médina");
    expect(r.v.sortie).toBe(true);
    expect(r.v.gestion).toBe(false);
    const gite = ligne(r.v2.lignes, "morceau_id", "gite");
    expect(Number(gite.stock_kg)).toBe(18.5);
    expect(Number(gite.valeur)).toBe(92500);
  });

  test("droits : Maodo, l'ouvrier, un autre directeur ne touchent pas à la viande", async () => {
    await scenario(async (q) => {
      for (const u of [P.maodo, P.autreDir, P.president]) {
        await as(q, u);
        await rejects(
          q,
          (
            sp,
          ) => sp`select suivi_enregistrer_stock_viande(${uuid()}, 'sortie', 'vente', current_date,
          ${lignes([{ morceau: "foie", quantite: 1 }])}::jsonb)`,
          /ne pouvez pas sortir/,
        );
      }
      await as(q, P.gora);
      await rejects(
        q,
        (
          sp,
        ) => sp`select suivi_enregistrer_stock_viande(${uuid()}, 'entree', 'decoupe', current_date,
        ${lignes([{ morceau: "foie", quantite: 3 }])}::jsonb, 'X-404')`,
        /inconnue/,
      );
      await rejects(
        q,
        (
          sp,
        ) => sp`select suivi_enregistrer_stock_viande(${uuid()}, 'sortie', 'decoupe', current_date,
        ${lignes([{ morceau: "foie", quantite: 3 }])}::jsonb)`,
        /Motif/,
      );
      await as(q, P.ouvrier);
      await rejects(q, (sp) => sp`select suivi_stock_viande()`, /pas accès/);
      await as(q, P.autreDir);
      await rejects(q, (sp) => sp`select suivi_stocks()`, /pas accès/);
    });
  });
});

d("Stocks — vue DG et Président", () => {
  test("le Président voit l'aliment et la viande ; suivi_moi donne les droits", async () => {
    const r = await scenario(async (q, c) => {
      await as(q, P.maodo);
      await q`select suivi_enregistrer_stock_aliment(${uuid()}, ${c.ferme}, 'entree', current_date,
        ${lignes([{ aliment: "tourteau", quantite: 250, prix: 300 }])}::jsonb, 'Huilerie')`;
      await as(q, P.gora);
      await q`select suivi_enregistrer_stock_viande(${uuid()}, 'entree', 'decoupe', current_date,
        ${lignes([{ morceau: "faux_filet", quantite: 12 }])}::jsonb)`;
      const [{ m: gora }] = await q`select suivi_moi() as m`;
      await as(q, P.souleymane);
      const [{ m: soul }] = await q`select suivi_moi() as m`;
      await as(q, P.ouvrier);
      const [{ m: ouv }] = await q`select suivi_moi() as m`;
      await as(q, P.president);
      const [{ s }] = await q`select suivi_stocks() as s`;
      // Le Président lit aussi l'écran d'aliment (sans saisir).
      const [{ a }] = await q`select suivi_stock_aliment(${c.ferme}) as a`;
      return { gora, soul, ouv, s, a };
    });
    expect(r.gora.stocks).toEqual({ lecture: true, viande_gestion: true, viande_sortie: true });
    expect(r.soul.stocks).toEqual({ lecture: true, viande_gestion: false, viande_sortie: true });
    expect(r.ouv.stocks.lecture).toBe(false);
    const t = r.s.aliment.find((l: Ligne) => l.aliment_id === "tourteau");
    expect(Number(t.valeur)).toBe(75000);
    expect(t.site).toBe("Ferme Melifera");
    expect(r.s.viande.map((l: Ligne) => l.morceau_id)).toEqual(["faux_filet"]);
    expect(r.s.derniers.length).toBe(2);
    expect(r.a.saisie).toBe(false);
  });
});
