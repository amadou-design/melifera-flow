import { describe, expect, test } from "bun:test";

import {
  attribuerCouleurs,
  cleePeriode,
  donneesCourbe,
  fmtFCourt,
  periodes,
  type MoisCharge,
} from "../src/lib/suivi/charges";

describe("périodes", () => {
  test("mois, trimestres et années sans trou", () => {
    expect(periodes("2025-11", "2026-02", "mois")).toEqual([
      "2025-11",
      "2025-12",
      "2026-01",
      "2026-02",
    ]);
    expect(periodes("2025-11", "2026-04", "trimestre")).toEqual(["2025-T4", "2026-T1", "2026-T2"]);
    expect(periodes("2024-10", "2026-01", "annee")).toEqual(["2024", "2025", "2026"]);
    expect(cleePeriode("2026-07", "trimestre")).toBe("2026-T3");
  });
});

describe("donneesCourbe", () => {
  const mois: MoisCharge[] = [
    { categorie: "a", mois: "2026-01", montant: 100, nb: 1 },
    { categorie: "b", mois: "2026-01", montant: 50, nb: 1 },
    { categorie: "c", mois: "2026-03", montant: 30, nb: 1 },
  ];
  test("regroupe le reste dans « autres » et met 0 aux mois vides", () => {
    const d = donneesCourbe(mois, "mois", (id) => (id === "a" ? "a" : "autres"), ["a", "autres"]);
    expect(d).toEqual([
      { periode: "2026-01", a: 100, autres: 50 },
      { periode: "2026-02", a: 0, autres: 0 },
      { periode: "2026-03", a: 0, autres: 30 },
    ]);
  });
  test("au trimestre, additionne les mois", () => {
    const d = donneesCourbe(mois, "trimestre", () => "t", ["t"]);
    expect(d).toEqual([{ periode: "2026-T1", t: 180 }]);
  });
});

describe("attribuerCouleurs", () => {
  test("une catégorie garde sa couleur quand on en retire une autre", () => {
    const a = attribuerCouleurs(["x", "y", "z"], {});
    expect(a).toEqual({ x: 0, y: 1, z: 2 });
    const b = attribuerCouleurs(["x", "z"], a);
    expect(b).toEqual({ x: 0, z: 2 });
    const c = attribuerCouleurs(["x", "z", "w"], b);
    expect(c).toEqual({ x: 0, z: 2, w: 1 });
  });
});

test("montants compacts", () => {
  expect(fmtFCourt(1144738769).replace(/\s/g, " ")).toBe("1,14 Md F");
  expect(fmtFCourt(52064525).replace(/\s/g, " ")).toBe("52,1 M F");
  expect(fmtFCourt(450000).replace(/\s/g, " ")).toBe("450 000 F");
});
