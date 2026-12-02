/** Objectifs de production : attendu à date, météo du trimestre, résumé annuel. */
import { describe, expect, test } from "bun:test";

import {
  attenduTrimestre,
  meteoTrimestre,
  partEcoulee,
  resumeAnnuel,
  texteEcart,
  type Objectif,
  type Realise,
  type VueProduction,
} from "@/lib/suivi/production";

let seq = 0;
const obj = (o: Partial<Objectif> & Pick<Objectif, "produit_id" | "quantite">): Objectif => ({
  id: `o${++seq}`,
  trimestre: null,
  mois: null,
  site_id: null,
  note: "",
  maj_le: "2026-01-01",
  maj_par: null,
  ...o,
});
const real = (produit_id: string, site_id: string, mois: number, quantite: number): Realise => ({
  produit_id,
  site_id,
  mois,
  quantite,
  saisies: 1,
  derniere: `2026-${String(mois).padStart(2, "0")}-10`,
});

function vue(objectifs: Objectif[], realise: Realise[], aujourdhui = "2026-11-15"): VueProduction {
  return {
    annee: 2026,
    aujourdhui,
    droits: { objectifs_annuels: true, objectifs: true, saisie: true, sites: true },
    produits: [
      { id: "mais", nom: "Maïs", unite: "t", source: "saisie" },
      { id: "boeufs", nom: "Bœufs (embouche)", unite: "têtes", source: "registre" },
    ],
    sites: [
      { id: "A", code: "A", nom: "Champ A", activite: "agriculture" },
      { id: "B", code: "B", nom: "Champ B", activite: "agriculture" },
    ],
    objectifs,
    realise,
  };
}

describe("partEcoulee", () => {
  test("mois passé, en cours, à venir", () => {
    expect(partEcoulee(2026, 10, "2026-11-15")).toBe(1);
    expect(partEcoulee(2026, 11, "2026-11-15")).toBeCloseTo(0.5, 5);
    expect(partEcoulee(2026, 12, "2026-11-15")).toBe(0);
    expect(partEcoulee(2025, 12, "2026-01-02")).toBe(1);
  });
});

describe("attendu à date", () => {
  test("sans objectifs mensuels : trimestre à parts égales sur 3 mois", () => {
    const v = vue(
      [
        obj({ produit_id: "mais", quantite: 1200 }),
        obj({ produit_id: "mais", trimestre: 4, quantite: 300 }),
      ],
      [],
    );
    // octobre complet (100) + moitié de novembre (50)
    expect(attenduTrimestre(v, "mais", 4, null, 300)).toBeCloseTo(150, 5);
  });
  test("avec objectifs mensuels : un mois manquant reçoit le reste", () => {
    const v = vue(
      [
        obj({ produit_id: "mais", quantite: 1200 }),
        obj({ produit_id: "mais", trimestre: 4, quantite: 300 }),
        obj({ produit_id: "mais", trimestre: 4, mois: 10, quantite: 60 }),
        obj({ produit_id: "mais", trimestre: 4, mois: 11, quantite: 200 }),
      ],
      [],
    );
    expect(attenduTrimestre(v, "mais", 4, null, 300)).toBeCloseTo(60 + 100, 5);
  });
});

describe("météo du trimestre", () => {
  const base = [
    obj({ produit_id: "mais", quantite: 1200 }),
    obj({ produit_id: "mais", trimestre: 4, site_id: "A", quantite: 180 }),
    obj({ produit_id: "mais", trimestre: 4, site_id: "B", quantite: 120 }),
    obj({ produit_id: "boeufs", quantite: 100 }),
    obj({ produit_id: "boeufs", trimestre: 4, quantite: 30 }),
  ];
  test("par site : score par site et score du produit", () => {
    // Attendu à date : A = 90, B = 60. Réalisé : A = 90 (100 %), B = 30 (50 %).
    const m = meteoTrimestre(
      vue(base, [
        real("mais", "A", 10, 90),
        real("mais", "B", 11, 30),
        real("boeufs", "A", 10, 15),
      ]),
      4,
    );
    const mais = m.produits.find((p) => p.produit.id === "mais")!;
    expect(mais.mode).toBe("sites");
    expect(mais.lignes.map((l) => [l.site, Math.round(l.score!), l.niveau])).toEqual([
      ["Champ A", 100, "soleil"],
      ["Champ B", 50, "orage"],
    ]);
    expect(mais.score).toBeCloseTo(80, 5); // 120 / 150
    expect(mais.niveau).toBe("eclaircie");
    const boeufs = m.produits.find((p) => p.produit.id === "boeufs")!;
    expect(boeufs.score).toBeCloseTo(100, 5); // 15 / 15
    // Global : moyenne de 80 et 100.
    expect(m.score).toBeCloseTo(90, 5);
    expect(m.niveau).toBe("soleil");
  });
  test("un produit en avance est plafonné à 100 dans la moyenne", () => {
    const m = meteoTrimestre(
      vue(base, [real("mais", "A", 10, 30), real("boeufs", "A", 10, 60)]),
      4,
    );
    const boeufs = m.produits.find((p) => p.produit.id === "boeufs")!;
    expect(boeufs.score).toBeCloseTo(400, 5);
    // maïs : 30 / 150 = 20 % ; moyenne (20 + 100) / 2 = 60 → orage.
    expect(m.score).toBeCloseTo(60, 5);
    expect(m.niveau).toBe("orage");
  });
  test("aucune saisie : à renseigner (produit saisi), 0 compte pour le registre", () => {
    const m = meteoTrimestre(vue(base, []), 4);
    expect(m.produits.find((p) => p.produit.id === "mais")!.niveau).toBe("a_renseigner");
    const b = m.produits.find((p) => p.produit.id === "boeufs")!;
    expect(b.score).toBe(0);
    expect(b.niveau).toBe("orage");
  });
  test("trimestre à venir et trimestre sans objectif", () => {
    const v = vue(base, [], "2026-05-02");
    expect(meteoTrimestre(v, 4).niveau).toBe("a_venir");
    const t2 = meteoTrimestre(v, 2);
    expect(t2.produits.every((p) => p.niveau === "sans_objectif")).toBe(true);
    expect(t2.niveau).toBe("sans_objectif");
  });
  test("réalisé sur un site sans objectif : compté à part", () => {
    const v = vue(
      [
        obj({ produit_id: "mais", quantite: 1200 }),
        obj({ produit_id: "mais", trimestre: 4, site_id: "A", quantite: 300 }),
      ],
      [real("mais", "A", 10, 50), real("mais", "B", 10, 20)],
    );
    const mais = meteoTrimestre(v, 4).produits.find((p) => p.produit.id === "mais")!;
    expect(mais.horsObjectif).toBe(20);
    expect(mais.realise).toBe(70);
  });
});

describe("résumé annuel", () => {
  test("reste à répartir et dépassement", () => {
    const v = vue(
      [
        obj({ produit_id: "mais", quantite: 1200 }),
        obj({ produit_id: "mais", trimestre: 1, quantite: 300 }),
        obj({ produit_id: "mais", trimestre: 2, site_id: "A", quantite: 200 }),
        obj({ produit_id: "mais", trimestre: 2, site_id: "B", quantite: 150 }),
      ],
      [real("mais", "A", 2, 40)],
    );
    const r = resumeAnnuel(v, v.produits[0]!);
    expect(r.reparti).toBe(650);
    expect(r.reste).toBe(550);
    expect(r.trimestres[1]).toMatchObject({ mode: "sites", total: 350 });
    expect(r.realise).toBe(40);
    expect(texteEcart(550, "t")!.texte).toBe("Reste à répartir : 550 t");
    expect(texteEcart(-10, "t")!.ok).toBe(false);
    expect(texteEcart(0, "t")!.ok).toBe(true);
  });
});
