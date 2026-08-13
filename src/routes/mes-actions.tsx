import { createFileRoute, Link } from "@tanstack/react-router";

import { AppShell } from "@/components/melifera/AppShell";
import { RequireRole } from "@/components/melifera/Guard";
import { AlertTag, PhaseTag, StatusBadge, UrgencyTag } from "@/components/melifera/StatusBadge";
import { Button } from "@/components/ui/button";
import { canEditOpinions, visibleRequests } from "@/lib/melifera/permissions";
import { useMelifera } from "@/lib/melifera/store";
import type { RoleId, ServiceId } from "@/lib/melifera/types";
import {
  CLOSED_STATUSES,
  SERVICES,
  STATUS_MAP,
  ageInStatus,
  formatDate,
  isBlocked,
  isOverdue,
} from "@/lib/melifera/workflow";

const SERVICE_IDS: ServiceId[] = ["technique", "finance", "achats", "juridique"];

const ROLE_LABEL: Record<RoleId, string> = {
  admin: "Administrateur",
  demandeur: "Responsable de BU",
  validateur: "Validateur",
};

export const Route = createFileRoute("/mes-actions")({
  head: () => ({
    meta: [
      { title: "Mes actions — MELIFERA Requêtes" },
      {
        name: "description",
        content:
          "Liste personnelle des requêtes MELIFERA en attente de votre décision, de votre avis ou de vos compléments.",
      },
      { property: "og:title", content: "Mes actions — MELIFERA Requêtes" },
      {
        property: "og:description",
        content: "Ce que vous devez traiter maintenant, classé par échéance.",
      },
    ],
  }),
  component: () => (
    <RequireRole path="/mes-actions">
      <MyActionsPage />
    </RequireRole>
  ),
});

function MyActionsPage() {
  const { requests: allRequests, currentUser, role, getBusinessUnit } = useMelifera();
  if (!currentUser) return null;

  const requests = visibleRequests(allRequests, currentUser, role);
  const open = requests.filter((r) => !CLOSED_STATUSES.includes(r.status));
  const assigned = open.filter((r) => r.ownerId === currentUser.id);
  // Les validateurs confirmés interviennent sur l'ensemble des avis de service.
  const services = currentUser.service ? [currentUser.service] : SERVICE_IDS;
  const pendingOpinion =
    canEditOpinions(role)
      ? open.filter(
          (r) =>
            r.opinions.some((o) => services.includes(o.service) && o.value === "en_attente") &&
            r.ownerId !== currentUser.id,
        )
      : [];

  const sortByDue = (a: (typeof open)[number], b: (typeof open)[number]) =>
    new Date(a.dueDate ?? 0).getTime() - new Date(b.dueDate ?? 0).getTime();

  return (
    <AppShell
      title="Mes actions"
      subtitle={`${currentUser.name} — ${role ? ROLE_LABEL[role] : currentUser.jobTitle}. ${assigned.length} dossier(s) sous votre responsabilité.`}
      actions={
        <Button asChild variant="outline">
          <Link to="/requetes">Toutes les requêtes</Link>
        </Button>
      }
    >
      <Section
        title="Dossiers dont je suis responsable"
        empty="Aucun dossier ne vous est actuellement affecté."
        items={[...assigned].sort(sortByDue)}
        getBuCode={(id) => getBusinessUnit(id)?.code ?? ""}
      />

      {canEditOpinions(role) ? (
        <div className="mt-8">
          <Section
            title={
              currentUser.service
                ? `Avis ${SERVICES[currentUser.service]} attendus`
                : "Avis et validations attendus"
            }
            empty="Aucun avis en attente de votre service."
            items={[...pendingOpinion].sort(sortByDue)}
            getBuCode={(id) => getBusinessUnit(id)?.code ?? ""}
          />
        </div>
      ) : null}
    </AppShell>
  );
}

function Section({
  title,
  empty,
  items,
  getBuCode,
}: {
  title: string;
  empty: string;
  items: ReturnType<typeof useMelifera>["requests"];
  getBuCode: (id: string) => string;
}) {
  return (
    <section className="rounded-md border border-border bg-card">
      <header className="flex items-center justify-between border-b border-border px-5 py-4">
        <h2 className="text-sm font-semibold tracking-wide uppercase">{title}</h2>
        <span className="text-xs text-muted-foreground">{items.length}</span>
      </header>
      <ul className="divide-y divide-border">
        {items.map((r) => (
          <li key={r.id} className="flex flex-wrap items-start gap-4 px-5 py-4">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  to="/requetes/$id"
                  params={{ id: r.id }}
                  className="font-medium text-primary hover:underline"
                >
                  {r.reference}
                </Link>
                <span className="text-xs text-muted-foreground">{getBuCode(r.businessUnitId)}</span>
                <PhaseTag phase={STATUS_MAP[r.status].phase} />
                <UrgencyTag urgency={r.urgency} />
                {isOverdue(r) ? <AlertTag label="En retard" /> : null}
                {isBlocked(r) ? <AlertTag label="Bloqué" tone="warn" /> : null}
              </div>
              <p className="mt-1 text-sm">{r.subject}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {r.nextAction} · Échéance {formatDate(r.dueDate)} · {ageInStatus(r)} j dans le statut
              </p>
            </div>
            <StatusBadge status={r.status} />
          </li>
        ))}
        {items.length === 0 ? (
          <li className="px-5 py-8 text-sm text-muted-foreground">{empty}</li>
        ) : null}
      </ul>
    </section>
  );
}
