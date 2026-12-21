import { describe, expect, test } from "bun:test";

import {
  chantiersDeBu,
  comptesTaches,
  meteoObjectif,
  prochainsDelais,
  resumeObjectifs,
  texteCompte,
  texteObjectifs,
  type Bu,
  type ObjectifBu,
} from "../src/lib/suivi/bu";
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

describe("Météo d'un objectif", () => {
  const now = new Date("2026-12-21T10:00:00Z");
  const t = (statut: "terminee" | "en_cours" | "non_demarree", blocage: string | null = null) => ({
    id: crypto.randomUUID(),
    nom: "T",
    porteur: "",
    priorite: "",
    statut,
    blocage,
    maj_le: null,
    maj_par: null,
  });
  const obj = (echeance: string | null, taches: ReturnType<typeof t>[]): ObjectifBu => ({
    id: "o",
    bloc: "MELIFERA",
    lieu: "Diacksao 1",
    objectif: "O",
    porteur: "Bertrand",
    echeance,
    taches,
  });
  test("règles", () => {
    expect(meteoObjectif(obj("2026-08-01", [t("terminee")]), now).label).toBe("Atteint");
    const retard = meteoObjectif(obj("2026-08-01", [t("terminee"), t("en_cours")]), now);
    expect(retard.k).toBe("rouge");
    expect(retard.faites).toBe(1);
    expect(retard.total).toBe(2);
    expect(meteoObjectif(obj("2027-06-01", [t("en_cours", "Attente")]), now).label).toBe("Bloqué");
    expect(meteoObjectif(obj("2027-01-05", [t("en_cours"), t("non_demarree")]), now).label).toBe(
      "À risque",
    );
    expect(meteoObjectif(obj("2027-06-01", [t("en_cours")]), now).label).toBe("Dans les délais");
    expect(meteoObjectif(obj(null, []), now).k).toBe("gris");
  });
  test("résumé et comptes", () => {
    const os = [obj("2026-08-01", [t("terminee")]), obj("2026-08-01", [t("en_cours", "X")])];
    const r = resumeObjectifs(os, now);
    expect(r.pire?.k).toBe("rouge");
    expect(texteObjectifs(r)).toBe("2 objectifs · 1 en retard · 1 atteint");
    expect(comptesTaches(os)).toEqual({
      total: 2,
      terminee: 1,
      en_cours: 1,
      non_demarree: 0,
      blocages: 1,
    });
  });
});

describe("Délais des tâches", () => {
  const now = new Date("2026-12-21T10:00:00Z");
  const base = (taches: ObjectifBu["taches"], echeance = "2027-06-01"): ObjectifBu => ({
    id: "o1",
    bloc: "MELIFERA",
    lieu: "Kayar",
    objectif: "Irrigation",
    porteur: "Bertrand",
    echeance,
    taches,
  });
  const tache = (nom: string, echeance: string | null, statut: "terminee" | "en_cours") => ({
    id: nom,
    nom,
    porteur: "",
    priorite: "",
    echeance,
    statut,
    blocage: null,
    maj_le: null,
    maj_par: null,
  });
  test("une tâche dont le délai est dépassé met l'objectif en orange", () => {
    const w = meteoObjectif(base([tache("Pompe", "2026-12-01", "en_cours")]), now);
    expect(w.label).toBe("Tâche en retard");
    expect(w.k).toBe("orange");
    expect(meteoObjectif(base([tache("Pompe", "2026-12-01", "terminee")]), now).label).toBe(
      "Atteint",
    );
  });
  test("prochains délais triés, retards marqués, tâches terminées ignorées", () => {
    const d = prochainsDelais(
      [
        base([
          tache("A", "2027-01-10", "en_cours"),
          tache("B", "2026-12-01", "en_cours"),
          tache("C", "2026-11-01", "terminee"),
        ]),
      ],
      now,
    );
    expect(d.map((x) => [x.libelle, x.enRetard])).toEqual([
      ["B", true],
      ["A", false],
      ["Irrigation", false],
    ]);
  });
});
