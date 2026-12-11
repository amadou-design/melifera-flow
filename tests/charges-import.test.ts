import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

import { lots, preparerImport } from "../src/lib/suivi/charges-import";
import { dateExcel, decoderXml, lireClasseur, lireFeuille } from "../src/lib/suivi/xlsx";

const MINI = readFileSync(new URL("./fixtures/charges-detaillees-mini.xlsx", import.meta.url));

describe("lecture xlsx", () => {
  test("classeur compressé avec chaînes partagées (enregistré par Excel)", async () => {
    const c = await lireClasseur(MINI);
    expect(c.feuilles).toEqual(["Lignes", "Contrôle trimestres"]);
    const l = c.feuille("Lignes")!;
    expect(l[0]!.cellules[0]).toBe("Date");
    expect(l[2]!.cellules[6]).toBe("Bœuf <A1>");
    expect(l[1]!.cellules[10]).toBe(10000);
  });

  test("chaînes en ligne, cellules vides et entités", () => {
    const xml =
      '<sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>a &amp; b</t></is></c><c r="C1"><v>42</v></c></row>' +
      '<row r="3"><c r="B3" t="s"><v>0</v></c></row></sheetData>';
    const r = lireFeuille(xml, ["partagé"]);
    expect(r[0]).toEqual({ numero: 1, cellules: ["a & b", null, 42] });
    expect(r[1]).toEqual({ numero: 3, cellules: [null, "partagé"] });
    expect(decoderXml("&#233;t&#xE9;")).toBe("été");
  });

  test("dates Excel", () => {
    expect(dateExcel(45534)).toBe("2024-08-30");
    expect(dateExcel("04/12/2026")).toBe("2026-12-04");
    expect(dateExcel("2026-12-04")).toBe("2026-12-04");
    expect(dateExcel(null)).toBeNull();
  });
});

describe("preparerImport", () => {
  test("écritures, natures, rapprochement Odoo", async () => {
    const p = preparerImport(await lireClasseur(MINI));
    expect(p.lignes).toHaveLength(5);
    expect(p.categories).toBe(4);
    expect(p.natures).toEqual({
      fixe: 10000,
      variable: 200000,
      investissement: 1000000,
      a_verifier: 30000,
    });
    expect(p.rapprochement).toEqual([
      { trimestre: "2026-T1", extrait: 260000, odoo: 260000 },
      { trimestre: "2026-T2", extrait: -20000, odoo: -20000 },
    ]);
    expect(p.avertissements).toEqual([]);
    const avoir = p.lignes.find((l) => l.piece === "TEST/3")!;
    expect(avoir.montant).toBe(-50000);
    expect(avoir.avoir).toBe(true);
    expect(p.lignes.find((l) => l.piece === "TEST/2")!.doublon).toBe("D001 – fort (2 lignes)");
    expect(p.lignes.find((l) => l.piece === "TEST/5")!.nature).toBe("a_verifier");
  });

  test("refuse un fichier sans les colonnes attendues", () => {
    const c = {
      feuilles: ["Feuil1"],
      feuille: () => [
        { numero: 1, cellules: ["Date", "Montant"] },
        { numero: 2, cellules: [45534, 10] },
      ],
    };
    expect(() => preparerImport(c)).toThrow(/Colonnes introuvables.*nature, categorie/);
  });

  test("refuse une nature inconnue sans rien importer", () => {
    const c = {
      feuilles: ["Lignes"],
      feuille: () => [
        { numero: 1, cellules: ["Date", "Montant net", "Nature", "Catégorie"] },
        { numero: 2, cellules: [45534, 10, "Autre", "X"] },
      ],
    };
    expect(() => preparerImport(c)).toThrow(/ligne 2 : nature « Autre » invalide/);
  });

  test("signale un écart avec Odoo", () => {
    const c = {
      feuilles: ["Lignes", "Contrôle trimestres"],
      feuille: (n: string) =>
        n === "Lignes"
          ? [
              { numero: 1, cellules: ["Date", "Compte n°", "Montant net", "Nature", "Catégorie"] },
              { numero: 2, cellules: [45534, "6051000", 10, "Fixe", "Eau"] },
            ]
          : [
              { numero: 1, cellules: ["Trimestre", "Total charges compte de résultat Odoo"] },
              { numero: 2, cellules: ["2024-T3", 12] },
            ],
    };
    const p = preparerImport(c);
    expect(p.avertissements[0]).toMatch(/Écart avec Odoo sur 2024-T3/);
  });

  test("lots de 400", () => {
    expect(lots(Array.from({ length: 1001 }, (_, i) => i)).map((l) => l.length)).toEqual([
      400, 400, 201,
    ]);
  });
});
