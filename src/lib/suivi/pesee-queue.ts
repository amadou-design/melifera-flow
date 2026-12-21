// File d'attente des pesées saisies sur tablette.
//
// Chaque pesée reçoit un identifiant unique dès la saisie et est d'abord
// écrite sur l'appareil. L'envoi est ensuite tenté ; en cas de coupure il est
// repris au retour du réseau. Le serveur ignore un identifiant déjà reçu : une
// pesée n'est donc enregistrée qu'une seule fois, même si l'envoi est répété.

export interface PendingPesee {
  id: string;
  siteId: string;
  siteNom: string;
  boucle: string;
  poids: number;
  date: string;
  saisieLe: string;
  tentatives: number;
  /** Refus définitif du serveur (ex. bovin inconnu) : la saisie reste visible. */
  refus?: string;
  /**
   * Saisie d'aliment (même file, même garantie d'envoi unique). Pour une
   * distribution, `boucle` porte le libellé affiché et `poids` la quantité en kg.
   */
  type?: "pesee" | "ration" | "production";
  ration?: PendingRation;
  /** Récolte / production du jour : `boucle` porte le libellé, `poids` la quantité. */
  production?: PendingProduction;
  /** Photo facultative du bovin pesé (JPEG réduit, en data URL). */
  photo?: string;
}

export interface PendingRation {
  /** Boucle de l'animal, ou vide pour une distribution à tout l'enclos. */
  boucle: string;
  lotId: string | null;
  aliment: string;
  alimentNom: string;
  quantite: number;
  moment: string;
  donnePar: string;
}

export interface PendingProduction {
  produit: string;
  produitNom: string;
  unite: string;
  quantite: number;
  note: string;
}

export interface QueueStorage {
  read(): PendingPesee[];
  write(list: PendingPesee[]): void;
}

export type SendOutcome =
  | { kind: "ok"; statut: "enregistree" | "deja_recue" }
  | { kind: "retry"; message: string }
  | { kind: "rejected"; message: string };

export type Sender = (p: PendingPesee) => Promise<SendOutcome>;

export function newId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function")
    return crypto.randomUUID();
  // Repli pour un navigateur ancien sans randomUUID (contexte non sécurisé).
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export function localQueueStorage(userId: string): QueueStorage {
  const key = `melifera.suivi.pesees-en-attente.${userId}`;
  return {
    read() {
      try {
        const raw = localStorage.getItem(key);
        const list = raw ? (JSON.parse(raw) as PendingPesee[]) : [];
        return Array.isArray(list) ? list : [];
      } catch {
        return [];
      }
    },
    write(list) {
      try {
        localStorage.setItem(key, JSON.stringify(list));
      } catch {
        // Stockage plein (photos) : on garde les pesées, sans leurs photos.
        try {
          localStorage.setItem(key, JSON.stringify(sansPhotos(list)));
        } catch {
          /* stockage bloqué : la saisie reste en mémoire */
        }
      }
    },
  };
}

/** Retire les photos : une pesée ne doit jamais être perdue pour une image. */
export function sansPhotos(list: PendingPesee[]): PendingPesee[] {
  return list.map((p) => {
    if (!p.photo) return p;
    const { photo: _photo, ...reste } = p;
    return reste;
  });
}

export function enqueue(storage: QueueStorage, p: PendingPesee): void {
  const list = storage.read();
  if (!list.some((x) => x.id === p.id)) storage.write([...list, p]);
}

export function removeFromQueue(storage: QueueStorage, id: string): void {
  storage.write(storage.read().filter((x) => x.id !== id));
}

export interface FlushResult {
  sent: { id: string; statut: "enregistree" | "deja_recue" }[];
  waiting: number;
  rejected: number;
}

let running: Promise<FlushResult> | null = null;

/**
 * Envoie les pesées en attente, une à une et dans l'ordre de saisie.
 * Un seul envoi à la fois dans l'onglet (et entre onglets via Web Locks quand
 * le navigateur le permet) ; l'idempotence côté serveur couvre le reste.
 */
export function flushQueue(storage: QueueStorage, send: Sender): Promise<FlushResult> {
  if (running) return running;
  const run = async (): Promise<FlushResult> => {
    const result: FlushResult = { sent: [], waiting: 0, rejected: 0 };
    for (const item of storage.read()) {
      if (item.refus) {
        result.rejected++;
        continue;
      }
      const outcome = await send(item).catch((e: unknown): SendOutcome => ({
        kind: "retry",
        message: String(e),
      }));
      if (outcome.kind === "ok") {
        removeFromQueue(storage, item.id);
        result.sent.push({ id: item.id, statut: outcome.statut });
      } else if (outcome.kind === "rejected") {
        storage.write(
          storage
            .read()
            .map((x) =>
              x.id === item.id ? { ...x, refus: outcome.message, tentatives: x.tentatives + 1 } : x,
            ),
        );
        result.rejected++;
      } else {
        storage.write(
          storage
            .read()
            .map((x) => (x.id === item.id ? { ...x, tentatives: x.tentatives + 1 } : x)),
        );
        // Réseau indisponible : inutile d'essayer les suivantes maintenant.
        result.waiting = storage.read().filter((x) => !x.refus).length;
        return result;
      }
    }
    result.waiting = storage.read().filter((x) => !x.refus).length;
    return result;
  };
  const locks =
    typeof navigator !== "undefined"
      ? (navigator as Navigator & { locks?: LockManager }).locks
      : undefined;
  const p = (
    locks ? locks.request("melifera-suivi-pesees", () => run()) : run()
  ) as Promise<FlushResult>;
  running = p.finally(() => {
    running = null;
  });
  return running;
}

/** Classe une erreur renvoyée par Supabase : réessayer plus tard, ou refus définitif. */
export function classifyError(
  err: { message?: string; code?: string; status?: number } | null,
  online: boolean,
): SendOutcome {
  const message = err?.message ?? "Erreur inconnue";
  if (!online) return { kind: "retry", message: "Hors connexion" };
  const status = err?.status ?? 0;
  if (status === 0 || /fetch|network|Load failed|timeout|ECONN/i.test(message))
    return { kind: "retry", message };
  // Session expirée pendant la coupure : la reconnexion automatique la renouvelle.
  if (status === 401 || err?.code === "PGRST301" || /JWT/i.test(message))
    return { kind: "retry", message };
  if (status >= 500 || status === 408 || status === 429) return { kind: "retry", message };
  return { kind: "rejected", message };
}
