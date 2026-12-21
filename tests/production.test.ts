/** Objectifs de production par site et par mois : plan, attendu à date, météo, parts site/surface. */
import { describe, expect, test } from "bun:test";

import {
  meteoPeriode,
  meteoTrimestre,
  partEcoulee,
  partsSites,
  planSite,
  resumeAnnuel,
  surfacesSites,
  texteEcart,
  type Objectif,
  type Realise,
  type SiteProd,
  type VueProduction,
} from "@/lib/suivi/production";

let seq = 0;
const obj = (o: Partial<Objectif> & Pick<Objectif, "produit_id" | "quantite">): Objectif => ({
  id: `o${++seq}`,
  trimestre: o.mois ? Math.floor((o.mois - 1) / 3) + 1 : null,
  mois: null,
  site_id: null,
  note: "",
  maj_le: "2026-01-01",
  maj_par: null,
  ...o,
});
/** Quantité à produire d'un site sur l'année. */
const an = (produit_id: string, site_id: string, quantite: number) =>
  obj({ produit_id, site_id, quantite });
const mois = (produit_id: string, site_id: string, m: number, quantite: number) =>
  obj({ produit_id, site_id, mois: m, quantite });
const real = (produit_id: string, site_id: string, m: number, quantite: number): Realise => ({
  produit_id,
  site_id,
  mois: m,
  quantite,
  saisies: 1,
  derniere: `2026-${String(m).padStart(2, "0")}-10`,
});

const SITES: SiteProd[] = [
  {
    id: "A",
    code: "A",
    nom: "Champ A",
    activite: "agriculture",
    superficie_ha: 30,
    superficie_exploitee_ha: 27,
    foncier: "location",
    cultures: [
      {
        id: "ca",
        libelle: "Sorgho",
        produit_id: "mais",
        superficie_ha: 27,
        a_confirmer: false,
        note: "",
      },
    ],
  },
  {
    id: "B",
    code: "B",
    nom: "Champ B",
    activite: "agriculture",
    superficie_ha: 10,
    superficie_exploitee_ha: 9,
    foncier: "propriete",
    cultures: [
      {
        id: "cb",
        libelle: "Sorgho",
        produit_id: "mais",
        superficie_ha: 9,
        a_confirmer: true,
        note: "",
      },
    ],
  },
  {
    id: "C",
    code: "C",
    nom: "Champ C",
    activite: "agriculture",
    superficie_ha: null,
    superficie_exploitee_ha: null,
    cultures: [
      {
        id: "cc",
        libelle: "Sorgho",
        produit_id: "mais",
        superficie_ha: null,
        a_confirmer: false,
        note: "",
      },
    ],
  },
];

function vue(objectifs: Objectif[], realise: Realise[], aujourdhui = "2026-11-15"): VueProduction {
  return {
    annee: 2026,
    aujourdhui,
    droits: { objectifs_annuels: true, objectifs: true, saisie: true, sites: true },
    produits: [
      { id: "mais", nom: "Maïs", unite: "t", source: "saisie" },
      { id: "boeufs", nom: "Bœufs (embouche)", unite: "têtes", source: "registre" },
    ],
    sites: SITES,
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

describe("plan d'un site", () => {
  test("sans mois fixés : 12 parts égales", () => {
    const p = planSite(vue([an("mais", "A", 1200)], []), "mais", "A")!;
    expect(p.mois.every((m) => !m.fixe && m.quantite === 100)).toBe(true);
    expect(p.reste).toBe(1200);
  });
  test("mois fixés : les autres se partagent le reste", () => {
    const p = planSite(
      vue([an("mais", "A", 1200), mois("mais", "A", 7, 400), mois("mais", "A", 8, 300)], []),
      "mais",
      "A",
    )!;
    expect(p.mois[6]).toEqual({ mois: 7, quantite: 400, fixe: true });
    expect(p.mois[0]!.quantite).toBeCloseTo(50, 5); // (1200 − 700) / 10
    expect(p.reste).toBe(500);
  });
  test("pas d'objectif annuel : pas de plan", () => {
    expect(planSite(vue([], []), "mais", "A")).toBeNull();
  });
});

describe("météo par site", () => {
  // A : 1200 t sur l'année (100/mois). B : 360 t, tout en novembre.
  const base = [
    an("mais", "A", 1200),
    an("mais", "B", 360),
    ...Array.from({ length: 12 }, (_, i) => mois("mais", "B", i + 1, i === 10 ? 360 : 0)),
    an("boeufs", "C", 120),
  ];
  test("trimestre : score par site et score du produit", () => {
    // T4 au 15/11 : A attendu 100 + 50 = 150 ; B attendu 180.
    const m = meteoTrimestre(
      vue(base, [
        real("mais", "A", 10, 150),
        real("mais", "B", 11, 90),
        real("boeufs", "C", 10, 10),
      ]),
      4,
    );
    const mais = m.produits.find((p) => p.produit.id === "mais")!;
    expect(mais.mode).toBe("sites");
    expect(mais.objectif).toBeCloseTo(300 + 360, 5);
    expect(mais.lignes.map((l) => [l.site, Math.round(l.score!), l.niveau])).toEqual([
      ["Champ B", 50, "orage"],
      ["Champ A", 100, "soleil"],
    ]);
    expect(mais.score).toBeCloseTo((240 / 330) * 100, 5);
    const boeufs = m.produits.find((p) => p.produit.id === "boeufs")!;
    expect(boeufs.score).toBeCloseTo((10 / 15) * 100, 5); // 10/mois × 1,5 mois
  });
  test("année à date : tous les mois écoulés", () => {
    const m = meteoPeriode(vue(base, [real("mais", "A", 3, 1050)]), 0);
    const a = m.produits[0]!.lignes.find((l) => l.site === "Champ A")!;
    expect(a.attendu).toBeCloseTo(1050, 5); // 10,5 mois × 100
    expect(a.score).toBeCloseTo(100, 5);
  });
  test("plafond à 100 dans la moyenne et à renseigner sans saisie", () => {
    const m = meteoTrimestre(vue(base, [real("boeufs", "C", 10, 60)]), 4);
    expect(m.produits.find((p) => p.produit.id === "mais")!.niveau).toBe("a_renseigner");
    expect(m.score).toBeCloseTo(100, 5); // seul le registre a un score, plafonné
  });
  test("période à venir, sans objectif, réalisé hors objectif", () => {
    expect(meteoTrimestre(vue(base, [], "2026-05-02"), 4).niveau).toBe("a_venir");
    expect(meteoTrimestre(vue([], [], "2026-05-02"), 2).niveau).toBe("sans_objectif");
    const v = vue([an("mais", "A", 1200)], [real("mais", "A", 10, 50), real("mais", "C", 10, 20)]);
    const mais = meteoTrimestre(v, 4).produits[0]!;
    expect(mais.horsObjectif).toBe(20);
    expect(mais.realise).toBe(70);
  });
});

describe("résumé annuel", () => {
  test("cible entreprise comparée à la somme des sites", () => {
    const v = vue(
      [obj({ produit_id: "mais", quantite: 2000 }), an("mais", "A", 1200), an("mais", "B", 360)],
      [real("mais", "A", 2, 40)],
    );
    const r = resumeAnnuel(v, v.produits[0]!);
    expect(r.objectif).toBe(2000);
    expect(r.reparti).toBe(1560);
    expect(r.sites).toBe(2);
    expect(r.reste).toBe(440);
    expect(r.trimestres[0]!.total).toBeCloseTo(390, 5);
    expect(r.realise).toBe(40);
    expect(texteEcart(440, "t")!.texte).toBe("Reste à répartir : 440 t");
    expect(texteEcart(-10, "t")!.ok).toBe(false);
    expect(texteEcart(0, "t")!.ok).toBe(true);
  });
});

describe("part de chaque site : production et surface", () => {
  test("parts, rendement et surfaces inconnues", () => {
    const v = vue([an("mais", "A", 1350)], [real("mais", "A", 9, 270), real("mais", "B", 9, 135)]);
    const p = partsSites(v, "mais");
    expect(p.totalRealise).toBe(405);
    expect(p.totalSurface).toBe(36);
    const [a, b, c] = p.lignes;
    expect(a!.site.id).toBe("A");
    expect(a!.partProduction).toBeCloseTo(66.67, 1);
    expect(a!.partSurface).toBeCloseTo(75, 5);
    expect(a!.rendement).toBeCloseTo(10, 5);
    expect(a!.rendementObjectif).toBeCloseTo(50, 5);
    expect(b!.rendement).toBeCloseTo(15, 5);
    expect(b!.aConfirmer).toBe(true);
    expect(c!.partSurface).toBeNull();
    expect(p.surfacesInconnues).toBe(1);
  });
  test("surfaces des sites et part en location", () => {
    const s = surfacesSites(vue([], []));
    expect(s.exploitee).toBe(36);
    expect(s.totale).toBe(40);
    expect(s.location).toBe(27);
    expect(s.sites[0]!.part).toBeCloseTo(75, 5);
  });
});

describe("Détail d'un produit : courbe réel / objectif et parts des sites", () => {
  const base = (objectifs: Objectif[], realise: Realise[]): VueProduction => ({
    annee: 2026,
    aujourdhui: "2026-03-15",
    droits: { objectifs_annuels: true, objectifs: true, saisie: true, sites: true },
    produits: [{ id: "mais", nom: "Maïs", unite: "t", source: "saisie" }],
    sites: [
      { id: "A", code: "A", nom: "Podor", activite: "agriculture" },
      { id: "B", code: "B", nom: "Ngazobil", activite: "agriculture" },
    ],
    objectifs,
    realise,
  });

  test("courbe : objectif mensuel des sites, réalisé jusqu'au mois en cours, cumuls", async () => {
    const { courbeProduit } = await import("@/lib/suivi/production");
    const v = base(
      [an("mais", "A", 120), an("mais", "B", 240), mois("mais", "A", 1, 30)],
      [real("mais", "A", 1, 25), real("mais", "B", 1, 20), real("mais", "A", 3, 5)],
    );
    const c = courbeProduit(v, "mais");
    expect(c).toHaveLength(12);
    // A : janvier fixé 30, reste 90 / 11 mois ; B : 20 par mois.
    expect(c[0]!.objectif).toBeCloseTo(50);
    expect(c[1]!.objectif).toBeCloseTo(90 / 11 + 20);
    expect(c[0]!.realise).toBe(45);
    expect(c[1]!.realise).toBe(0);
    expect(c[2]!.realise).toBe(5);
    expect(c[3]!.realise).toBeNull(); // avril pas commencé
    expect(c[2]!.realiseCumul).toBe(50);
    expect(c[11]!.objectifCumul).toBeCloseTo(360);
    const seulA = courbeProduit(v, "mais", "A");
    expect(seulA[0]!.objectif).toBe(30);
    expect(seulA[0]!.realise).toBe(25);
    expect(courbeProduit(base([], []), "mais")[0]!.objectif).toBeNull();
  });

  test("parts : réalisé à date, sinon objectifs ; rang fixe pour la couleur", async () => {
    const { partsCirculaires } = await import("@/lib/suivi/production");
    const v = base([an("mais", "A", 100), an("mais", "B", 300)], [real("mais", "B", 1, 30)]);
    const r = partsCirculaires(v, "mais");
    expect(r.base).toBe("realise");
    expect(r.parts).toHaveLength(1);
    expect(r.parts[0]!.site.nom).toBe("Ngazobil");
    expect(r.parts[0]!.rang).toBe(1);
    expect(r.parts[0]!.part).toBe(100);
    const o = partsCirculaires(base([an("mais", "A", 100), an("mais", "B", 300)], []), "mais");
    expect(o.base).toBe("objectif");
    expect(o.parts.map((p) => [p.site.nom, p.part])).toEqual([
      ["Ngazobil", 75],
      ["Podor", 25],
    ]);
    expect(partsCirculaires(base([], []), "mais").base).toBe("aucune");
  });
});
