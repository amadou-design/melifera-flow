/**
 * Améliorations V2 : pesée corrigeable le jour même seulement, saisies de
 * l'ouvrier (moi, jours passés), noms réels des étables et enclos, production
 * saisie par mois et par site.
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
        await q`insert into auth.users (id, email, email_confirmed_at) values (${id}, ${`${k}@v2.test`}, now())`;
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

d("Pesée corrigeable le jour même", () => {
  test("l'auteur corrige sa pesée du jour ; premier poids gardé", async () => {
    await scenario(async (q, c) => {
      await as(q, P.ouvrier);
      const [{ r }] = await q`select suivi_corriger_pesee(${c.pesee}, 325.4) r`;
      expect(r.statut).toBe("corrigee");
      await q`reset role`;
      const [p] =
        await q`select poids_kg, poids_saisi_kg, modifiee_le from suivi_pesees where id = ${c.pesee}`;
      expect(Number(p!.poids_kg)).toBe(325.4);
      expect(Number(p!.poids_saisi_kg)).toBe(320);
      expect(p!.modifiee_le).not.toBeNull();
      await q`set local role authenticated`;
      // Seconde correction : le premier poids saisi reste 320.
      await q`select suivi_corriger_pesee(${c.pesee}, 330)`;
      const [{ j }] = await q`select suivi_elevage_saisie(${c.ferme}) j`;
      const s = j.aujourdhui.find((x: { id: string }) => x.id === c.pesee);
      expect(s.modifiable).toBe(true);
      expect(s.moi).toBe(true);
      expect(s.corrigee).toBe(true);
      expect(s.detail).toContain("saisi 320");
    });
  });

  test("le lendemain : plus de correction, même par le responsable", async () => {
    await scenario(async (q, c) => {
      await as(q, P.ouvrier);
      await rejects(q, (sp) => sp`select suivi_corriger_pesee(${c.ancienne}, 315)`, /jour même/);
      await as(q, P.maodo);
      await rejects(q, (sp) => sp`select suivi_corriger_pesee(${c.ancienne}, 315)`, /jour même/);
      const [{ j }] = await q`select suivi_elevage_saisies_jour(${c.ferme}, current_date - 1) j`;
      const s = j.saisies.find((x: { id: string }) => x.id === c.ancienne);
      expect(s.modifiable).toBe(false);
    });
  });

  test("un autre ouvrier ne corrige pas ; le responsable de l'élevage oui ; bornes du poids", async () => {
    await scenario(async (q, c) => {
      await as(q, P.ouvrier2);
      await rejects(q, (sp) => sp`select suivi_corriger_pesee(${c.pesee}, 321)`, /auteur/);
      const [{ j }] = await q`select suivi_elevage_saisie(${c.ferme}) j`;
      const s = j.aujourdhui.find((x: { id: string }) => x.id === c.pesee);
      expect(s.moi).toBe(false);
      expect(s.modifiable).toBe(false);
      await as(q, P.maodo);
      await rejects(q, (sp) => sp`select suivi_corriger_pesee(${c.pesee}, 12)`, /Poids invalide/);
      const [{ r }] = await q`select suivi_corriger_pesee(${c.pesee}, 321) r`;
      expect(r.statut).toBe("corrigee");
    });
  });

  test("la table reste protégée : pas de suppression, pas d'autre colonne", async () => {
    await scenario(async (q, c) => {
      await q`reset role`;
      await rejects(q, (sp) => sp`delete from suivi_pesees where id = ${c.pesee}`, /supprime/);
      await rejects(
        q,
        (sp) => sp`update suivi_pesees set date_pesee = current_date - 2 where id = ${c.pesee}`,
        /Seul le poids/,
      );
      await q`set local role authenticated`;
      await as(q, P.ouvrier);
      // Pas d'UPDATE direct pour les comptes connectés : uniquement par la fonction.
      const r =
        await q`update suivi_pesees set poids_kg = 400 where id = ${c.pesee} returning id`.catch(
          (e: Error) => e,
        );
      expect(r instanceof Error || (r as unknown[]).length === 0).toBe(true);
    });
  });
});

d("Ce que l'ouvrier a enregistré", () => {
  test("jour passé : 30 jours au plus, site autorisé seulement", async () => {
    await scenario(async (q, c) => {
      await as(q, P.ouvrier);
      const [{ j }] = await q`select suivi_elevage_saisies_jour(${c.ferme}, current_date - 1) j`;
      expect(
        j.saisies.some((x: { id: string; moi: boolean }) => x.id === c.ancienne && x.moi),
      ).toBe(true);
      await rejects(
        q,
        (sp) => sp`select suivi_elevage_saisies_jour(${c.ferme}, current_date - 31)`,
        /30 derniers/,
      );
      await rejects(
        q,
        (sp) => sp`select suivi_elevage_saisies_jour(${c.ferme}, current_date + 1)`,
        /30 derniers/,
      );
      await as(q, P.president);
      await rejects(
        q,
        (sp) => sp`select suivi_elevage_saisies_jour(${c.ferme}, current_date)`,
        /non autorisé/,
      );
    });
  });
});

d("Noms réels des étables et des enclos", () => {
  test("le responsable renomme ; la tablette, le registre et le journal affichent le nom", async () => {
    await scenario(async (q, c) => {
      await as(q, P.ouvrier);
      await rejects(
        q,
        (sp) => sp`select suivi_nommer_enclos(${c.lot}, 'Grande étable', 'Veaux')`,
        /Réservé/,
      );
      await as(q, P.maodo);
      await rejects(
        q,
        (sp) => sp`select suivi_nommer_enclos(${c.lot}, 'Grande étable', '  ')`,
        /nom/,
      );
      await q`select suivi_nommer_enclos(${c.lot}, 'Grande étable', 'Box des veaux')`;
      const [{ reg }] = await q`select suivi_registre(${c.ferme}) reg`;
      const l = reg.lots.find((x: { id: string }) => x.id === c.lot);
      expect(l.etable).toBe("Grande étable");
      expect(l.nom).toBe("Grande étable · Box des veaux");
      expect(reg.animaux.find((x: { boucle: string }) => x.boucle === "V2-1").lot).toBe(
        "Grande étable · Box des veaux",
      );
      await as(q, P.ouvrier);
      const [{ j }] = await q`select suivi_elevage_saisie(${c.ferme}) j`;
      expect(j.lots.find((x: { id: string }) => x.id === c.lot).nom).toBe(
        "Grande étable · Box des veaux",
      );
      await q`select suivi_enregistrer_ration(${crypto.randomUUID()}, ${c.ferme}, null, ${c.lot}, 'maralfalfa', 40, current_date, 'matin', 'Moussa', now())`;
      const [{ j: j2 }] = await q`select suivi_elevage_saisie(${c.ferme}) j`;
      expect(
        j2.aujourdhui.some((x: { cible: string }) => x.cible === "Grande étable · Box des veaux"),
      ).toBe(true);
      await as(q, P.maodo);
      const [{ jr }] = await q`select suivi_elevage_journal(30) jr`;
      expect(
        jr.saisies.some((x: { enclos: string }) => x.enclos === "Grande étable · Box des veaux"),
      ).toBe(true);
    });
  });
});

d("Production saisie par mois et par site", () => {
  test("total du mois : remplace les saisies du mois, 0 vide, mois futur refusé, droits", async () => {
    await scenario(async (q, c) => {
      await as(q, P.ouvrier);
      await q`select suivi_saisir_production(${crypto.randomUUID()}, 'lait', ${c.ferme}, current_date, 50, '')`;
      await q`select suivi_saisir_production(${crypto.randomUUID()}, 'lait', ${c.ferme}, current_date, 30, '')`;
      const mois = (v: number | null, i = MOIS) =>
        Array.from({ length: 12 }, (_, k) => (k + 1 === i ? v : null));
      await rejects(
        q,
        (sp) =>
          sp`select suivi_fixer_production_mois('lait', ${AN}, ${c.ferme}, ${mois(100)}::numeric[])`,
        /responsable production/,
      );
      await as(q, P.president);
      await rejects(
        q,
        (sp) =>
          sp`select suivi_fixer_production_mois('lait', ${AN}, ${c.ferme}, ${mois(100)}::numeric[])`,
        /responsable production/,
      );
      await as(q, P.maodo);
      const total = async () => {
        const [{ v }] = await q`select suivi_production_annee(${AN}) v`;
        return v.realise
          .filter(
            (r: { produit_id: string; site_id: string; mois: number }) =>
              r.produit_id === "lait" && r.site_id === c.ferme && r.mois === MOIS,
          )
          .reduce((s: number, r: { quantite: number }) => s + Number(r.quantite), 0);
      };
      expect(await total()).toBe(80);
      const [{ r }] =
        await q`select suivi_fixer_production_mois('lait', ${AN}, ${c.ferme}, ${mois(120)}::numeric[]) r`;
      expect(r.modifies).toBe(1);
      expect(await total()).toBe(120);
      // Même valeur : rien ne change.
      const [{ r: r2 }] =
        await q`select suivi_fixer_production_mois('lait', ${AN}, ${c.ferme}, ${mois(120)}::numeric[]) r`;
      expect(r2.modifies).toBe(0);
      // Les anciennes saisies sont annulées, pas supprimées.
      await q`reset role`;
      const [{ n }] =
        await q`select count(*)::int n from suivi_production where site_id = ${c.ferme} and produit_id = 'lait' and annulee_le is not null`;
      expect(n).toBe(2);
      await q`set local role authenticated`;
      await as(q, P.maodo);
      await q`select suivi_fixer_production_mois('lait', ${AN}, ${c.ferme}, ${mois(0)}::numeric[])`;
      expect(await total()).toBe(0);
      if (MOIS < 12) {
        await rejects(
          q,
          (sp) =>
            sp`select suivi_fixer_production_mois('lait', ${AN}, ${c.ferme}, ${mois(10, MOIS + 1)}::numeric[])`,
          /pas encore commencé/,
        );
      }
      await rejects(
        q,
        (sp) =>
          sp`select suivi_fixer_production_mois('boeufs', ${AN}, ${c.ferme}, ${mois(3)}::numeric[])`,
        /registre/,
      );
      await rejects(
        q,
        (sp) =>
          sp`select suivi_fixer_production_mois('lait', ${AN}, ${c.ferme}, ${[1, 2]}::numeric[])`,
        /12 mois/,
      );
    });
  });
});

d("Kao gère les enclos et les personnes qui servent", () => {
  test("supprimer un enclos : refusé s'il a des animaux ; retiré s'il a un historique ; effacé sinon", async () => {
    await scenario(async (q, c) => {
      await as(q, P.ouvrier);
      await rejects(q, (sp) => sp`select suivi_supprimer_enclos(${c.lot})`, /Réservé/);
      await as(q, P.maodo);
      await rejects(q, (sp) => sp`select suivi_supprimer_enclos(${c.lot})`, /contient encore 1/);
      // L'animal change d'enclos ; l'enclos garde une distribution passée.
      await q`select suivi_enregistrer_ration(${crypto.randomUUID()}, ${c.ferme}, null, ${c.lot}, 'maralfalfa', 10, current_date, 'matin', '', now())`;
      const vide = await q`select suivi_enregistrer_enclos(null, ${c.ferme}, 'V10', 'Neuf') id`;
      await q`reset role`;
      await q`update suivi_bovins set lot_id = ${vide[0]!.id} where id = ${c.bovin}`;
      await q`set local role authenticated`;
      await as(q, P.maodo);
      const [{ r }] = await q`select suivi_supprimer_enclos(${c.lot}) r`;
      expect(r.statut).toBe("retire");
      const [{ reg }] = await q`select suivi_registre(${c.ferme}) reg`;
      expect(reg.lots.some((l: { id: string }) => l.id === c.lot)).toBe(false);
      await as(q, P.ouvrier);
      const [{ j }] = await q`select suivi_elevage_saisie(${c.ferme}) j`;
      expect(j.lots.some((l: { id: string }) => l.id === c.lot)).toBe(false);
      // L'historique reste lisible, et le code V9 est de nouveau libre.
      expect(j.aujourdhui.some((s: { cible: string }) => s.cible === "Enclos V9")).toBe(true);
      await as(q, P.maodo);
      await q`select suivi_enregistrer_enclos(null, ${c.ferme}, 'V9', 'Remplaçant')`;
      await rejects(
        q,
        (sp) => sp`update suivi_bovins set lot_id = ${c.lot} where id = ${c.bovin}`,
        /supprimé|permission/,
      );
      // Un enclos jamais utilisé est effacé.
      const [{ id: neuf }] =
        await q`select suivi_enregistrer_enclos(null, ${c.ferme}, 'V11', 'Jamais utilisé') id`;
      const [{ r: r2 }] = await q`select suivi_supprimer_enclos(${neuf}) r2`.then((x) => [
        { r: x[0]!.r2 },
      ]);
      expect(r2.statut).toBe("supprime");
      await rejects(q, (sp) => sp`select suivi_supprimer_enclos(${c.lot})`, /introuvable/);
    });
  });

  test("renommer et supprimer une personne qui sert ; l'historique garde l'ancien nom", async () => {
    await scenario(async (q, c) => {
      await as(q, P.maodo);
      await q`select suivi_enregistrer_ouvrier(${c.ferme}, 'Mousa', true)`;
      await q`select suivi_enregistrer_ouvrier(${c.ferme}, 'Ibou', true)`;
      await as(q, P.ouvrier);
      await q`select suivi_enregistrer_ration(${crypto.randomUUID()}, ${c.ferme}, null, ${c.lot}, 'maralfalfa', 10, current_date, 'matin', 'Mousa', now())`;
      await rejects(
        q,
        (sp) => sp`select suivi_renommer_ouvrier(${c.ferme}, 'Mousa', 'Moussa')`,
        /Réservé/,
      );
      await rejects(q, (sp) => sp`select suivi_supprimer_ouvrier(${c.ferme}, 'Ibou')`, /Réservé/);
      await as(q, P.maodo);
      await rejects(
        q,
        (sp) => sp`select suivi_renommer_ouvrier(${c.ferme}, 'Mousa', 'Ibou')`,
        /déjà/,
      );
      await q`select suivi_renommer_ouvrier(${c.ferme}, 'Mousa', 'Moussa')`;
      await q`select suivi_supprimer_ouvrier(${c.ferme}, 'Ibou')`;
      await rejects(
        q,
        (sp) => sp`select suivi_supprimer_ouvrier(${c.ferme}, 'Ibou')`,
        /introuvable/,
      );
      await as(q, P.ouvrier);
      const [{ j }] = await q`select suivi_elevage_saisie(${c.ferme}) j`;
      expect(j.ouvriers.filter((n: string) => ["Moussa", "Mousa", "Ibou"].includes(n))).toEqual([
        "Moussa",
      ]);
      expect(j.aujourdhui.some((s: { par: string }) => s.par === "Mousa")).toBe(true);
    });
  });
});

d("Bovins disponibles en direct", () => {
  test("le Président et Kao voient les présents par catégorie ; l'ouvrier non", async () => {
    await scenario(async (q, c) => {
      await rejects(q, (sp) => sp`select suivi_elevage_effectifs()`, /Réservé/);
      await as(q, P.maodo);
      const avant = (await q`select suivi_elevage_effectifs() e`)[0].e;
      await q`reset role`;
      await q`insert into suivi_bovins (site_id, lot_id, boucle, categorie, poids_entree_kg, date_entree)
        values (${c.ferme}, ${c.lot}, 'V2-L', 'vache_laitiere', 450, current_date)`;
      await q`set local role authenticated`;
      await as(q, P.president);
      const apres = (await q`select suivi_elevage_effectifs() e`)[0].e;
      expect(apres.categories.boeuf).toBeGreaterThanOrEqual(1);
      expect(apres.categories.vache_laitiere ?? 0).toBe((avant.categories.vache_laitiere ?? 0) + 1);
      const ferme = apres.sites.find((s: { id: string }) => s.id === c.ferme);
      expect(ferme.categories.vache_laitiere).toBeGreaterThanOrEqual(1);
    });
  });
});
