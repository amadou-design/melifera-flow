import { describe, expect, test } from "bun:test";

import { alerteAliment, fmtFcfaCourt, fmtJours, validerLignes } from "../src/lib/suivi/stocks";

const nom = (id: string) => id.toUpperCase();

describe("validerLignes", () => {
  test("ignore les lignes vides, accepte la virgule et arrondit au dixième", () => {
    const v = validerLignes(
      [
        { id: "foin", quantite: "120,26", prix: "110" },
        { id: "", quantite: "" },
        { id: "son", quantite: " " },
      ],
      { inventaire: false, max: 1000, nom },
    );
    expect(v).toEqual({ ok: true, lignes: [{ id: "foin", quantite: 120.3, prix: 110 }] });
  });

  test("0 refusé pour une réception, accepté pour un inventaire", () => {
    const l = [{ id: "foin", quantite: "0" }];
    expect(validerLignes(l, { inventaire: false, max: 1000, nom })).toEqual({
      ok: false,
      error: "Quantité invalide pour FOIN.",
    });
    expect(validerLignes(l, { inventaire: true, max: 1000, nom }).ok).toBe(true);
  });

  test("trop grand, doublon, rien saisi, prix invalide", () => {
    const o = { inventaire: false, max: 1000, nom };
    expect(validerLignes([{ id: "foin", quantite: "5000" }], o)).toMatchObject({ ok: false });
    expect(
      validerLignes(
        [
          { id: "foin", quantite: "5" },
          { id: "foin", quantite: "6" },
        ],
        o,
      ),
    ).toEqual({ ok: false, error: "FOIN est saisi deux fois." });
    expect(validerLignes([], o)).toEqual({ ok: false, error: "Saisissez au moins une quantité." });
    expect(validerLignes([{ id: "foin", quantite: "5", prix: "abc" }], o)).toMatchObject({
      ok: false,
    });
  });
});

describe("formats et alertes", () => {
  test("jours et montants", () => {
    expect(fmtJours(0.4)).toBe("moins d'1 jour");
    expect(fmtJours(3.7)).toBe("3 jours");
    expect(fmtJours(1)).toBe("1 jour");
    expect(fmtFcfaCourt(1_250_000)).toBe("1,25 M F");
  });
  test("alerte aliment", () => {
    expect(alerteAliment({ alerte: "critique", jours_restants: 3.3, conso_jour: 291 })).toEqual({
      label: "3 jours restants",
      tone: "bad",
    });
    expect(alerteAliment({ alerte: "ok", jours_restants: null, conso_jour: 0 }).label).toBe(
      "Pas distribué",
    );
  });
});
