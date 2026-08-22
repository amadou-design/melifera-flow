import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

import { AppShell } from "@/components/melifera/AppShell";
import { RequireRole } from "@/components/melifera/Guard";
import { UrgencyTag } from "@/components/melifera/StatusBadge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { pendingValidationRequests } from "@/lib/melifera/permissions";
import { useMelifera } from "@/lib/melifera/store";
import { daysBetween, formatAmount, formatDateTime } from "@/lib/melifera/workflow";

export const Route = createFileRoute("/validations")({
  head: () => ({
    meta: [
      { title: "File de validation administrative — MELIFERA Requêtes" },
      {
        name: "description",
        content:
          "File commune des administrateurs MELIFERA : requêtes soumises en attente de validation administrative, avec décision tracée.",
      },
      { property: "og:title", content: "File de validation administrative — MELIFERA Requêtes" },
      {
        property: "og:description",
        content:
          "Toutes les requêtes soumises par les Responsables de BU en attente de décision administrative.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <RequireRole path="/validations">
      <ValidationQueuePage />
    </RequireRole>
  ),
});

type Pending = { id: string; reference: string; kind: "complement" | "rejeter" };

function ValidationQueuePage() {
  const { requests, loading, error, reload, getBusinessUnit, decideValidation } = useMelifera();
  const rows = pendingValidationRequests(requests);
  const [dialog, setDialog] = useState<Pending | null>(null);
  const [motif, setMotif] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const validate = async (id: string, reference: string) => {
    setBusy(id);
    const res = await decideValidation(id, "valider");
    setBusy(null);
    if (res.ok) toast.success(`Requête ${reference} validée pour instruction.`);
    else toast.error(res.error ?? "Décision refusée.");
  };

  const submitMotif = async () => {
    if (!dialog) return;
    if (!motif.trim()) {
      toast.error("Le motif est obligatoire.");
      return;
    }
    setBusy(dialog.id);
    const res = await decideValidation(dialog.id, dialog.kind, motif.trim());
    setBusy(null);
    if (res.ok)
      toast.success(
        dialog.kind === "complement"
          ? `Complément demandé sur ${dialog.reference}.`
          : `Requête ${dialog.reference} rejetée / ajournée.`,
      );
    else toast.error(res.error ?? "Décision refusée.");
    setDialog(null);
    setMotif("");
  };

  return (
    <AppShell
      title="À valider"
      subtitle="File commune de validation administrative — tous les administrateurs voient exactement la même liste."
    >
      {loading ? (
        <p className="text-sm text-muted-foreground">Chargement de la file partagée…</p>
      ) : error ? (
        <div className="rounded-md border border-destructive/40 bg-destructive/5 p-5">
          <p className="text-sm font-medium text-destructive">
            Impossible de charger la file partagée.
          </p>
          <p className="mt-1 text-xs text-muted-foreground">{error}</p>
          <Button className="mt-3" variant="outline" size="sm" onClick={() => void reload()}>
            Réessayer
          </Button>
        </div>
      ) : rows.length === 0 ? (
        <p className="rounded-md border border-border bg-card px-5 py-10 text-center text-sm text-muted-foreground">
          Aucune requête en attente de validation administrative.
        </p>
      ) : (
        <section className="overflow-x-auto rounded-md border border-border bg-card">
          <table className="w-full min-w-[900px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-border bg-secondary/60 text-left text-xs tracking-wide text-muted-foreground uppercase">
                <th className="px-4 py-3 font-medium">Référence</th>
                <th className="px-4 py-3 font-medium">Objet</th>
                <th className="px-4 py-3 font-medium">Demandeur / BU</th>
                <th className="px-4 py-3 font-medium">Montant TTC</th>
                <th className="px-4 py-3 font-medium">Soumise le</th>
                <th className="px-4 py-3 font-medium">Attente</th>
                <th className="px-4 py-3 text-right font-medium">Décision</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((r) => {
                const bu = getBusinessUnit(r.businessUnitId);
                const waiting = daysBetween(r.createdAt);
                return (
                  <tr key={r.id} className="align-top">
                    <td className="px-4 py-3">
                      <Link
                        to="/requetes/$id"
                        params={{ id: r.id }}
                        className="font-medium text-primary underline-offset-2 hover:underline"
                      >
                        {r.reference}
                      </Link>
                      <div className="mt-1">
                        <UrgencyTag urgency={r.urgency} />
                      </div>
                    </td>
                    <td className="max-w-[280px] px-4 py-3">{r.subject || "—"}</td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      <span className="block text-sm text-foreground">{r.requester}</span>
                      {bu ? `${bu.code} — ${bu.name}` : "BU à associer"}
                    </td>
                    <td className="px-4 py-3">
                      {r.amountTTC === null ? "Donnée manquante" : formatAmount(r.amountTTC, r.currency)}
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {formatDateTime(r.createdAt)}
                    </td>
                    <td className="px-4 py-3">
                      <span className={waiting >= 2 ? "font-semibold text-destructive" : ""}>
                        {waiting} j
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap justify-end gap-2">
                        <Button
                          size="sm"
                          disabled={busy === r.id}
                          onClick={() => void validate(r.id, r.reference)}
                        >
                          Valider pour instruction
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy === r.id}
                          onClick={() =>
                            setDialog({ id: r.id, reference: r.reference, kind: "complement" })
                          }
                        >
                          Demander un complément
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          disabled={busy === r.id}
                          onClick={() =>
                            setDialog({ id: r.id, reference: r.reference, kind: "rejeter" })
                          }
                        >
                          Rejeter / ajourner
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}

      <Dialog
        open={dialog !== null}
        onOpenChange={(open) => {
          if (!open) {
            setDialog(null);
            setMotif("");
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {dialog?.kind === "complement"
                ? "Demander un complément"
                : "Rejeter / ajourner la requête"}
            </DialogTitle>
            <DialogDescription>
              Le motif est obligatoire et sera consigné dans le journal d'audit de{" "}
              {dialog?.reference}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="motif-validation">Motif</Label>
            <Textarea
              id="motif-validation"
              value={motif}
              onChange={(e) => setMotif(e.target.value)}
              rows={4}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialog(null)}>
              Annuler
            </Button>
            <Button disabled={!motif.trim()} onClick={() => void submitMotif()}>
              Enregistrer la décision
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
