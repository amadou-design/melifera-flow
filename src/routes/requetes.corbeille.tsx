import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, RotateCcw } from "lucide-react";
import { toast } from "sonner";

import { AppShell } from "@/components/melifera/AppShell";
import { RequireRole } from "@/components/melifera/Guard";
import { PhaseTag, StatusBadge } from "@/components/melifera/StatusBadge";
import { Button } from "@/components/ui/button";
import { deletedRequests } from "@/lib/melifera/permissions";
import { useMelifera } from "@/lib/melifera/store";
import { STATUS_MAP, formatDateTime } from "@/lib/melifera/workflow";

export const Route = createFileRoute("/requetes/corbeille")({
  head: () => ({
    meta: [
      { title: "Corbeille des requêtes — MELIFERA Requêtes" },
      {
        name: "description",
        content:
          "Requêtes MELIFERA supprimées logiquement : consultation administrateur et restauration dans le circuit de suivi.",
      },
      { property: "og:title", content: "Corbeille des requêtes — MELIFERA Requêtes" },
      {
        property: "og:description",
        content: "Suppressions logiques conservées avec leur journal d'audit et restaurables.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <RequireRole path="/requetes/corbeille">
      <TrashPage />
    </RequireRole>
  ),
});

function TrashPage() {
  const { requests, role, restoreRequest } = useMelifera();
  const rows = deletedRequests(requests, role);

  return (
    <AppShell
      title="Corbeille"
      subtitle="Suppressions logiques : les dossiers sont masqués partout mais conservés avec leur journal d'audit."
      actions={
        <Button asChild variant="outline">
          <Link to="/requetes">
            <ArrowLeft className="size-4" /> Retour aux requêtes
          </Link>
        </Button>
      }
    >
      <section className="overflow-x-auto rounded-md border border-border bg-card">
        <table className="w-full min-w-[720px] border-collapse text-sm">
          <thead>
            <tr className="border-b border-border bg-secondary/60 text-left text-xs tracking-wide text-muted-foreground uppercase">
              <th className="px-4 py-3 font-medium">Référence</th>
              <th className="px-4 py-3 font-medium">Objet</th>
              <th className="px-4 py-3 font-medium">Statut au moment de la suppression</th>
              <th className="px-4 py-3 font-medium">Supprimée le</th>
              <th className="px-4 py-3 font-medium">Par</th>
              <th className="px-4 py-3 font-medium text-right">Action</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-b border-border align-top last:border-0">
                <td className="px-4 py-3 font-medium">{r.reference}</td>
                <td className="px-4 py-3">{r.subject}</td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={r.status} />
                    <PhaseTag phase={STATUS_MAP[r.status].phase} />
                  </div>
                </td>
                <td className="px-4 py-3 text-xs text-muted-foreground">
                  {r.deletedAt ? formatDateTime(r.deletedAt) : "—"}
                </td>
                <td className="px-4 py-3 text-xs text-muted-foreground">{r.deletedBy ?? "—"}</td>
                <td className="px-4 py-3 text-right">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={async () => {
                      const res = await restoreRequest(r.id);
                      if (res.ok) toast.success(`Requête ${r.reference} restaurée.`);
                      else toast.error(res.error ?? "Restauration refusée.");
                    }}

                  >
                    <RotateCcw className="size-4" /> Restaurer
                  </Button>
                </td>
              </tr>
            ))}
            {rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-sm text-muted-foreground">
                  Aucune requête supprimée.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </section>
    </AppShell>
  );
}
