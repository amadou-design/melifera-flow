// Règles du formulaire « Donner l'aliment » (sans base).
import { describe, expect, test } from "bun:test";

import {
  enclosAnimal,
  momentDuJour,
  validateRation,
  type RationDraft,
} from "../src/lib/suivi/elevage";

const data = {
  site: { id: "s", code: "FERME", nom: "Ferme Melifera" },
  aliments: [{ id: "maralfalfa", nom: "Maralfalfa" }],
  lots: [
    { id: "e1", code: "E1", libelle: "Embouche", tetes: 6 },
    { id: "e0", code: "E0", libelle: "Vide", tetes: 0 },
  ],
  bovins: [
    {
      id: "b1",
      boucle: "B-01",
      nom: "",
      categorie: "boeuf" as const,
      lot: "E1",
      lot_id: "e1",
      dernier_poids: 320,
      derniere_date: "2026-11-20",
      source: "pesée" as const,
    },
  ],
};
const now = new Date(2026, 10, 30, 9);
const base: RationDraft = {
  cible: "lot",
  lotId: "e1",
  boucle: "",
  aliment: "maralfalfa",
  quantite: "120",
  date: "2026-11-30",
  moment: "matin",
  donnePar: "",
};

describe("Donner l'aliment", () => {
  test("enclos : 120 kg pour 6 animaux, sans alerte", () => {
    const v = validateRation(base, data, now);
    expect(v.errors).toEqual({});
    expect(v.tetes).toBe(6);
    // Nom réel de l'enclos (libellé), plus le code.
    expect(v.label).toBe("Embouche");
    expect(v.warning).toBeNull();
  });
  test("enclos nommé avec son étable : « Étable · Enclos »", () => {
    const lots = data.lots.map((l) => ({ ...l, etable: "Étable Nord" }));
    expect(validateRation(base, { ...data, lots }, now).label).toBe("Étable Nord · Embouche");
    expect(enclosAnimal("E1")).toBe("Enclos E1");
    expect(enclosAnimal("Étable Nord · Veaux")).toBe("Étable Nord · Veaux");
  });
  test("virgule décimale acceptée ; boucle en minuscules reconnue", () => {
    const v = validateRation({ ...base, cible: "bovin", boucle: " b-01", quantite: "1,5" }, data, now);
    expect(v.errors).toEqual({});
    expect(v.quantite).toBe(1.5);
    expect(v.tetes).toBe(1);
  });
  test("refus : enclos vide, animal inconnu, quantité absente, date future", () => {
    expect(validateRation({ ...base, lotId: "e0" }, data, now).errors.lotId).toMatch(/aucun animal/);
    expect(validateRation({ ...base, cible: "bovin", boucle: "X" }, data, now).errors.boucle).toMatch(/Aucun animal X/);
    expect(validateRation({ ...base, quantite: "" }, data, now).errors.quantite).toBeTruthy();
    expect(validateRation({ ...base, date: "2026-12-02" }, data, now).errors.date).toMatch(/futur/);
    expect(validateRation({ ...base, aliment: "" }, data, now).errors.aliment).toBeTruthy();
  });
  test("plus de 60 kg par animal en une fois : confirmation demandée", () => {
    expect(validateRation({ ...base, quantite: "400" }, data, now).warning).toMatch(/kg par animal/);
  });
  test("moment proposé selon l'heure", () => {
    expect(momentDuJour(new Date(2026, 0, 1, 7))).toBe("matin");
    expect(momentDuJour(new Date(2026, 0, 1, 13))).toBe("midi");
    expect(momentDuJour(new Date(2026, 0, 1, 18))).toBe("soir");
  });
});

import { estPese } from "../src/lib/suivi/elevage";
test("seuls les veaux et les bœufs d'engraissement sont pesés", () => {
  expect(estPese("veau")).toBe(true);
  expect(estPese("boeuf")).toBe(true);
  expect(estPese("vache_laitiere")).toBe(false);
});
