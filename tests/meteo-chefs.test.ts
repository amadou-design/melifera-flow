import { describe, expect, test } from "bun:test";

import { addDays, isoDay } from "../src/lib/suivi/dates";
import {
  activiteDe,
  explicationChef,
  meteoParActivite,
  totalParMeteo,
  niveauDeScore,
  syntheseMeteo,
  type MeteoChefsConfig,
} from "../src/lib/suivi/meteo-chefs";
import type { Blocage, Chantier, Point, Tache } from "../src/lib/suivi/types";

const today = isoDay();
const hier = new Date(Date.now() - 86_400_000).toISOString();
let n = 0;
const tache = (p: Partial<Tache> = {}): Tache => ({
  id: `t${++n}`,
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
const point = (p: Partial<Point> = {}): Point => ({
  id: `p${++n}`,
  date: today,
  cree_le: hier,
  tenable: "vert",
  avance: "",
  bloque: "",
  auteur: "X",
  ...p,
});
const blocage = (p: Partial<Blocage> = {}): Blocage => ({
  id: `b${++n}`,
  tache_id: null,
  cause: "Cause",
  critique: false,
  decision_attendue: "Décider",
  echeance_decision: addDays(today, 3),
  statut: "ouvert",
  signale_par: "X",
  signale_le: hier,
  decision: null,
  decide_par: null,
  decide_le: null,
  leve_par: null,
  leve_le: null,
  leve_commentaire: null,
  ...p,
});
const chantier = (
  nom: string,
  chef: [string, string] | null,
  p: Partial<Pick<Chantier, "taches" | "points" | "blocages">> = {},
): Chantier => ({
  id: `c-${nom}`,
  nom,
  objectif: "",
  directeur: { id: chef?.[0] ?? null, nom: chef?.[1] ?? null },
  sites: [],
  lots: [],
  taches: [tache()],
  points: [point()],
  blocages: [],
  journal: [],
  ...p,
});

const MOUSSA: [string, string] = ["m", "Moussa Sarr"];
const IBRA: [string, string] = ["i", "Ibrahima Faye"];

const vert = (nom: string, chef = MOUSSA) => chantier(nom, chef);
const orange = (nom: string, chef = MOUSSA) =>
  chantier(nom, chef, {
    points: [point({ tenable: "orange", bloque: "Aliment en retard" })],
    blocages: [blocage({ cause: "Aliment en retard" })],
  });
const rougeCritique = (nom: string, chef = MOUSSA) =>
  chantier(nom, chef, {
    taches: [tache({ critique: true, livrable: "PV de réception" })],
    points: [point({ tenable: "rouge", bloque: "Acompte non versé" })],
    blocages: [
      blocage({
        critique: true,
        cause: "Acompte non versé",
        decision_attendue: "Valider l'acompte",
      }),
    ],
  });
const gris = (nom: string, chef = MOUSSA) => chantier(nom, chef, { points: [] });

describe("Météo des chefs de chantier", () => {
  test("seuils : soleil ≥ 75, éclaircie 40–75, orage < 40, sans donnée = à renseigner", () => {
    expect(niveauDeScore(75)).toBe("soleil");
    expect(niveauDeScore(74.9)).toBe("eclaircie");
    expect(niveauDeScore(40)).toBe("eclaircie");
    expect(niveauDeScore(39.9)).toBe("orage");
    expect(niveauDeScore(null)).toBe("a_renseigner");
  });

  test("test d'acceptation : 2 verts + 1 orange + 1 rouge critique = 62,5, éclaircie, alerte", () => {
    const data = [vert("A"), vert("B"), orange("C"), rougeCritique("D")];
    const s = syntheseMeteo(data);
    const m = s.chefs[0]!;
    expect(m.score).toBe(62.5);
    expect(m.niveau).toBe("eclaircie");
    expect(m.counts).toEqual({ vert: 2, orange: 1, rouge: 1, gris: 0 });
    expect(m.alertes).toHaveLength(1);
    expect(m.alertes[0]!.chantier).toBe("D");
    expect(m.alertes[0]!.cause).toBe("Acompte non versé");
    expect(m.alertes[0]!.action).toContain("Valider l'acompte");

    // L'orange passe au vert (blocage levé par le directeur) : 75, soleil, alerte gardée.
    const leve = orange("C");
    leve.blocages[0]!.statut = "leve";
    leve.blocages[0]!.leve_le = new Date().toISOString();
    const s2 = syntheseMeteo([vert("A"), vert("B"), leve, rougeCritique("D")]);
    expect(s2.chefs[0]!.score).toBe(75);
    expect(s2.chefs[0]!.niveau).toBe("soleil");
    expect(s2.chefs[0]!.alertes).toHaveLength(1);
    expect(s2.alertes).toHaveLength(1);
  });

  test("un chantier gris reste dans la barre mais pas dans la moyenne", () => {
    const s = syntheseMeteo([vert("A"), orange("B"), gris("C"), gris("D"), vert("E")]);
    const m = s.chefs[0]!;
    expect(m.total).toBe(5);
    expect(m.renseignes).toBe(3);
    expect(m.counts.gris).toBe(2);
    expect(m.score).toBeCloseTo(250 / 3);
    expect(explicationChef(m)).toContain("2 chantiers à renseigner exclus");
  });

  test("sans chantier renseigné : à renseigner, exclu de la météo globale", () => {
    const s = syntheseMeteo([gris("A", IBRA), vert("B")]);
    const ibra = s.chefs.find((c) => c.nom === "Ibrahima Faye")!;
    expect(ibra.score).toBeNull();
    expect(ibra.niveau).toBe("a_renseigner");
    expect(s.nbChefs).toBe(2);
    expect(s.nbChefsRenseignes).toBe(1);
    expect(s.score).toBe(100);
  });

  test("météo globale = moyenne des chefs, chaque chef pèse autant", () => {
    // Moussa : 4 verts (100) ; Ibrahima : 1 rouge (0) → 50, pas 80.
    const s = syntheseMeteo([
      vert("A"),
      vert("B"),
      vert("C"),
      vert("D"),
      chantier("E", IBRA, { points: [point({ tenable: "rouge", bloque: "x" })] }),
    ]);
    expect(s.score).toBe(50);
    expect(s.niveau).toBe("eclaircie");
  });

  test("les chefs avec un chantier critique rouge passent en tête, même avec un meilleur score", () => {
    const s = syntheseMeteo([
      vert("A"),
      vert("B"),
      vert("C"),
      rougeCritique("D"),
      orange("E", IBRA),
    ]);
    expect(s.chefs.map((c) => c.nom)).toEqual(["Moussa Sarr", "Ibrahima Faye"]);
  });

  test("une échéance critique dépassée rend le chantier rouge et déclenche l'alerte", () => {
    const c = chantier("Boucherie", MOUSSA, {
      taches: [tache({ critique: true, echeance: addDays(today, -2), livrable: "Chambre à 2 °C" })],
    });
    const s = syntheseMeteo([c]);
    expect(s.chefs[0]!.counts.rouge).toBe(1);
    expect(s.alertes[0]!.statut).toBe("En retard de 2 jours");
    expect(s.alertes[0]!.action).toContain("Chambre à 2 °C");
  });

  test("un chantier terminé n'est plus compté", () => {
    const fini = chantier("Fini", MOUSSA, { taches: [tache({ validee: true })] });
    const s = syntheseMeteo([fini, vert("A")]);
    expect(s.nbChantiers).toBe(1);
  });

  test("les seuils et points sont réglables", () => {
    const cfg: MeteoChefsConfig = {
      points: { vert: 100, orange: 60, rouge: 0 },
      seuils: { soleil: 80, eclaircie: 50 },
    };
    const s = syntheseMeteo([vert("A"), orange("B")], new Date(), cfg);
    expect(s.chefs[0]!.score).toBe(80);
    expect(s.niveau).toBe("soleil");
  });
});

describe("Météo par activité", () => {
  test("classe les chantiers par activité et calcule le score de chaque activité", () => {
    const nommer = (c: Chantier, nom: string): Chantier => ({ ...c, nom });
    const s = syntheseMeteo([
      nommer(vert("a"), "Engraissement des veaux, lot V1"),
      {
        ...nommer(orange("b", IBRA), "Engraissement des bœufs, lot B2"),
        objectif: "Finir les 5 bœufs du lot B2 pour l'abattoir de Sandiara",
      },
      nommer(rougeCritique("c"), "Mise aux normes des chambres froides de l'abattoir"),
      nommer(vert("d"), "Ouverture de la boucherie Mellifera"),
      nommer(vert("e"), "Chantier sans mot-clé"),
    ]);
    const acts = meteoParActivite(s);
    const par = Object.fromEntries(acts.map((a) => [a.id, a]));
    expect(par["embouche"]!.score).toBe(75);
    expect(par["embouche"]!.niveau).toBe("soleil");
    // Chambres froides (rouge critique) et boucherie (vert) : toutes deux en valorisation.
    expect(par["valorisation"]!.score).toBe(50);
    expect(par["valorisation"]!.alertes).toHaveLength(1);
    expect(par["valorisation"]!.total).toBe(2);
    expect(par["autres"]!.total).toBe(1);
    expect(acts[0]!.id).toBe("valorisation");
    expect(totalParMeteo(s)).toEqual({ vert: 3, orange: 1, rouge: 1, gris: 0 });
  });

  test("l'activité choisie par la DG sur la fiche prime sur les mots-clés du nom", () => {
    const base = { nom: "Engraissement des veaux", objectif: "" };
    expect(activiteDe(base).id).toBe("embouche");
    expect(activiteDe({ ...base, activite: "genie_civil" }).id).toBe("genie_civil");
    expect(activiteDe({ ...base, activite: "autres" }).id).toBe("autres");
    expect(activiteDe({ ...base, activite: null }).id).toBe("embouche");
  });
});
