import { describe, expect, test } from "bun:test";

import { addDays, isoDay } from "../src/lib/suivi/dates";
import { meteo } from "../src/lib/suivi/meteo";
import { validatePesee } from "../src/lib/suivi/pesee-rules";
import {
  classifyError,
  enqueue,
  flushQueue,
  sansPhotos,
  type PendingPesee,
  type QueueStorage,
  type SendOutcome,
} from "../src/lib/suivi/pesee-queue";
import type { Blocage, Chantier, Point, Tache } from "../src/lib/suivi/types";

const today = isoDay();
const tache = (p: Partial<Tache> = {}): Tache => ({
  id: "t",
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
  id: "p",
  date: today,
  cree_le: new Date().toISOString(),
  tenable: "vert",
  avance: "",
  bloque: "",
  auteur: "X",
  ...p,
});
const blocage = (p: Partial<Blocage> = {}): Blocage => ({
  id: "b",
  tache_id: null,
  cause: "Cause",
  critique: false,
  decision_attendue: "Décider",
  echeance_decision: addDays(today, 3),
  statut: "ouvert",
  signale_par: "X",
  signale_le: new Date().toISOString(),
  decision: null,
  decide_par: null,
  decide_le: null,
  leve_par: null,
  leve_le: null,
  leve_commentaire: null,
  ...p,
});
const ch = (p: Partial<Pick<Chantier, "taches" | "points" | "blocages">>) => ({
  taches: [tache()],
  points: [point()],
  blocages: [],
  ...p,
});

describe("Météo des chantiers", () => {
  test("vert quand le point est récent et rien ne bloque", () => {
    expect(meteo(ch({})).k).toBe("vert");
  });
  test("rouge « En retard » si un livrable critique a dépassé son échéance", () => {
    const w = meteo(ch({ taches: [tache({ critique: true, echeance: addDays(today, -3) })] }));
    expect([w.k, w.label, w.scene]).toEqual(["rouge", "En retard de 3 jours", "pluie"]);
  });
  test("gris au-delà de 10 jours sans point, en rappelant le blocage connu", () => {
    const w = meteo(ch({ points: [point({ date: addDays(today, -11) })], blocages: [blocage()] }));
    expect(w.k).toBe("gris");
    expect(w.phrase).toContain("Blocage connu : Cause");
  });
  test("rouge « Bloqué » avec la cause du blocage ouvert", () => {
    const w = meteo(
      ch({
        points: [point({ tenable: "rouge", bloque: "x" })],
        blocages: [blocage({ cause: "Pas de tablette" })],
      }),
    );
    expect([w.k, w.label, w.phrase]).toEqual(["rouge", "Bloqué", "Pas de tablette"]);
  });
  test("une décision de la DG ne remet pas au vert : reste orange tant que le directeur n'a pas levé", () => {
    const w = meteo(ch({ blocages: [blocage({ statut: "decide", decision: "OK" })] }));
    expect(w.k).toBe("orange");
    expect(w.phrase).toContain("Décision rendue");
  });
  test("blocage levé après le point rouge : retour au vert", () => {
    const cree = new Date(Date.now() - 3_600_000).toISOString();
    const w = meteo(
      ch({
        points: [point({ tenable: "rouge", bloque: "x", cree_le: cree })],
        blocages: [blocage({ statut: "leve", leve_le: new Date().toISOString() })],
      }),
    );
    expect(w.k).toBe("vert");
  });
});

describe("Validation de la pesée", () => {
  const bovins = [
    {
      id: "1",
      boucle: "BV-024",
      categorie: "veau",
      lot: "V1",
      dernier_poids: 298,
      derniere_date: today,
      source: "pesée" as const,
    },
  ];
  test("boucle inconnue, date future, poids hors bornes", () => {
    const v = validatePesee(
      { boucle: "bv-999", date: addDays(today, 1), poids: "12" },
      bovins,
      "Jolofira",
    );
    expect(Object.keys(v.errors).sort()).toEqual(["boucle", "date", "poids"]);
  });
  test("écart > 25 % : avertissement à confirmer, pas d'erreur", () => {
    const v = validatePesee({ boucle: " bv-024", date: today, poids: "420" }, bovins, "Jolofira");
    expect(v.errors).toEqual({});
    expect(v.warning).toContain("+41 %");
    expect(v.boucle).toBe("BV-024");
  });
  test("virgule décimale acceptée", () => {
    expect(
      validatePesee({ boucle: "BV-024", date: today, poids: "301,5" }, bovins, "Jolofira").poids,
    ).toBe(301.5);
  });
});

describe("File d'attente hors connexion", () => {
  const memory = (): QueueStorage & { list: PendingPesee[] } => {
    const s = {
      list: [] as PendingPesee[],
      read: () => s.list.map((x) => ({ ...x })),
      write: (l: PendingPesee[]) => {
        s.list = l;
      },
    };
    return s;
  };
  const p = (id: string): PendingPesee => ({
    id,
    siteId: "s",
    siteNom: "Jolofira",
    boucle: "BV-1",
    poids: 200,
    date: today,
    saisieLe: new Date().toISOString(),
    tentatives: 0,
  });

  test("stockage plein : les pesées sont gardées sans leurs photos", () => {
    const avec = { ...p("a"), photo: "data:image/jpeg;base64,AAA" };
    const [x, y] = sansPhotos([avec, p("b")]);
    expect(x).not.toHaveProperty("photo");
    expect(x!.poids).toBe(200);
    expect(y!.id).toBe("b");
    expect(avec.photo).toBeDefined();
  });

  test("hors réseau : la pesée reste en attente ; au retour elle part une seule fois", async () => {
    const st = memory();
    enqueue(st, p("a"));
    enqueue(st, p("a")); // double appui : ignoré
    expect(st.list).toHaveLength(1);
    const serveur = new Set<string>();
    let online = false;
    const send = async (x: PendingPesee): Promise<SendOutcome> => {
      if (!online) return { kind: "retry", message: "offline" };
      const dup = serveur.has(x.id);
      serveur.add(x.id);
      return { kind: "ok", statut: dup ? "deja_recue" : "enregistree" };
    };
    const r1 = await flushQueue(st, send);
    expect(r1).toMatchObject({ sent: [], waiting: 1 });
    online = true;
    const [r2, r3] = await Promise.all([flushQueue(st, send), flushQueue(st, send)]); // envois simultanés
    expect(r2.sent).toEqual([{ id: "a", statut: "enregistree" }]);
    expect(r3).toBe(r2);
    expect(st.list).toHaveLength(0);
    expect(serveur.size).toBe(1);
  });

  test("refus définitif : la saisie reste visible avec le motif et n'est plus renvoyée", async () => {
    const st = memory();
    enqueue(st, p("b"));
    let calls = 0;
    const send = async (): Promise<SendOutcome> => {
      calls++;
      return { kind: "rejected", message: "Aucun bovin BV-1 sur ce site." };
    };
    await flushQueue(st, send);
    await flushQueue(st, send);
    expect(calls).toBe(1);
    expect(st.list[0]!.refus).toContain("Aucun bovin");
  });

  test("classement des erreurs", () => {
    expect(classifyError({ message: "TypeError: Failed to fetch", status: 0 }, true).kind).toBe(
      "retry",
    );
    expect(classifyError({ message: "JWT expired", status: 401 }, true).kind).toBe("retry");
    expect(classifyError({ message: "x", status: 503 }, true).kind).toBe("retry");
    expect(classifyError({ message: "Aucun bovin", status: 400, code: "P0001" }, true).kind).toBe(
      "rejected",
    );
    expect(
      classifyError(
        { message: "Vous n'êtes pas chef de ce site.", status: 403, code: "42501" },
        true,
      ).kind,
    ).toBe("rejected");
    expect(classifyError({ message: "x", status: 400 }, false).kind).toBe("retry");
  });
});
