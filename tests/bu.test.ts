import { describe, expect, test } from "bun:test";

import { chantiersDeBu, texteCompte, type Bu } from "../src/lib/suivi/bu";
import { addDays, isoDay } from "../src/lib/suivi/dates";
import type { Chantier, Tache } from "../src/lib/suivi/types";

const today = isoDay();
const tache = (p: Partial<Tache> = {}): Tache => ({
  id: crypto.randomUUID(),
  nom: "Tâche",
  responsable: "",
  livrable: "Livrable",
  echeance: addDays(today, 5),
  critique: false,
  validee: false,
  avancement: 0,
  maj_le: null,
  ...p,
});
const chantier = (nom: string, directeur: string, taches: Tache[] = []): Chantier => ({
  id: nom,
  nom,
  objectif: "",
  directeur: { id: directeur, nom: directeur },
  sites: [],
  lots: [],
  taches,
  points: [
    { id: "p", date: today, cree_le: today, tenable: "vert", avance: "", bloque: "", auteur: "X" },
  ],
  blocages: [],
  journal: [],
});
const bu = (user_id: string | null): Bu => ({
  id: "valorisation",
  nom: "Valorisation et dev",
  description: "",
  responsable: { id: "gora-faye", nom: "Gora", fonction: "", user_id, compte_actif: !!user_id },
});

describe("Chantiers d'une BU", () => {
  test("seuls les chantiers dirigés par le responsable, le plus urgent d'abord", () => {
    const retard = tache({ critique: true, echeance: addDays(today, -2) });
    const r = chantiersDeBu(bu("gora"), [
      chantier("B ok", "gora"),
      chantier("A en retard", "gora", [retard]),
      chantier("Autre", "maodo"),
    ]);
    expect(r.chantiers.map((x) => x.c.nom)).toEqual(["A en retard", "B ok"]);
    expect(r.pire?.k).toBe("rouge");
    expect(texteCompte(r)).toBe("2 chantiers · 1 en rouge");
  });

  test("responsable sans compte : aucun chantier", () => {
    const r = chantiersDeBu(bu(null), [chantier("X", "gora")]);
    expect(r.chantiers).toHaveLength(0);
    expect(r.pire).toBeNull();
    expect(texteCompte(r)).toBe("Aucun chantier suivi pour l'instant");
  });
});
