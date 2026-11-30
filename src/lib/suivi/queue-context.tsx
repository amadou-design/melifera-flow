// Fournit la file des pesées en attente à tout le module, et la vide
// automatiquement au retour du réseau (événement « online », retour au
// premier plan, et toutes les 30 s par sécurité).
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { toast } from "sonner";

import { sendPesee } from "./api";
import { useSuiviAuth } from "./auth";
import {
  enqueue,
  flushQueue,
  localQueueStorage,
  removeFromQueue,
  type FlushResult,
  type PendingPesee,
  type QueueStorage,
} from "./pesee-queue";

interface QueueValue {
  pending: PendingPesee[];
  syncing: boolean;
  /** Ajoute la pesée à la file puis tente l'envoi. Renvoie l'issue pour cette pesée. */
  submit: (p: PendingPesee) => Promise<"enregistree" | "en_attente" | { refus: string }>;
  flush: () => Promise<FlushResult | null>;
  discard: (id: string) => void;
  lastSync: number;
}

const Ctx = createContext<QueueValue | null>(null);

export function SuiviQueueProvider({ children }: { children: ReactNode }) {
  const { session } = useSuiviAuth();
  const uid = session?.user.id ?? null;
  const storage = useMemo<QueueStorage | null>(() => (uid ? localQueueStorage(uid) : null), [uid]);
  const [pending, setPending] = useState<PendingPesee[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [lastSync, setLastSync] = useState(0);
  const storageRef = useRef(storage);
  storageRef.current = storage;

  const refresh = useCallback(
    () => setPending(storageRef.current ? storageRef.current.read() : []),
    [],
  );
  useEffect(refresh, [storage, refresh]);

  const flush = useCallback(async () => {
    const st = storageRef.current;
    if (!st || st.read().filter((x) => !x.refus).length === 0) return null;
    setSyncing(true);
    try {
      const r = await flushQueue(st, sendPesee);
      if (r.sent.length) {
        setLastSync(Date.now());
        toast.success(
          r.sent.length > 1 ? `${r.sent.length} saisies synchronisées` : "Saisie synchronisée",
        );
      }
      return r;
    } finally {
      setSyncing(false);
      refresh();
    }
  }, [refresh]);

  useEffect(() => {
    if (!storage) return;
    const tryFlush = () => {
      void flush();
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") tryFlush();
    };
    window.addEventListener("online", tryFlush);
    document.addEventListener("visibilitychange", onVisible);
    const timer = window.setInterval(tryFlush, 30_000);
    tryFlush();
    return () => {
      window.removeEventListener("online", tryFlush);
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(timer);
    };
  }, [storage, flush]);

  const submit = useCallback<QueueValue["submit"]>(
    async (p) => {
      const st = storageRef.current;
      if (!st) return { refus: "Session expirée : reconnectez-vous." };
      enqueue(st, p);
      refresh();
      await flush();
      const after = st.read().find((x) => x.id === p.id);
      if (!after) return "enregistree";
      if (after.refus) return { refus: after.refus };
      return "en_attente";
    },
    [flush, refresh],
  );

  const discard = useCallback(
    (id: string) => {
      if (storageRef.current) removeFromQueue(storageRef.current, id);
      refresh();
    },
    [refresh],
  );

  const value = useMemo(
    () => ({ pending, syncing, submit, flush, discard, lastSync }),
    [pending, syncing, submit, flush, discard, lastSync],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function usePeseeQueue(): QueueValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("usePeseeQueue doit être utilisé dans SuiviQueueProvider.");
  return v;
}
