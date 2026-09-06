import { createFileRoute, Link } from "@tanstack/react-router";
import { AlertTriangle, CircleSlash, Coins, FolderCheck, Inbox, Siren, UserX } from "lucide-react";

import { AppShell } from "@/components/melifera/AppShell";
import { RequireRole } from "@/components/melifera/Guard";
import { AlertTag, PhaseTag, StatusBadge, UrgencyTag } from "@/components/melifera/StatusBadge";
import { Button } from "@/components/ui/button";
import {
  canAdminister,
  pendingValidationRequests,
  visibleRequests,
} from "@/lib/melifera/permissions";
import {
  CIRCUITS,
  CIRCUIT_IDS,
  formatTierRange,
  tierForAmount,
  urgencyRegularisationOverdue,
} from "@/lib/melifera/procurement";
import { useMelifera } from "@/lib/melifera/store";
import type { Request } from "@/lib/melifera/types";
import {
  CLOSED_STATUSES,
  PHASES,
  PHASE_IDS,
  STATUS_MAP,
  ageInStatus,
  formatAmount,
  formatDate,
  formatDateTime,
  isBlocked,
  isOverdue,
} from "@/lib/melifera/workflow";

export const Route = createFileRoute("/tableau-de-bord")({
  head: () => ({
    meta: [
      { title: "Tableau de bord — MELIFERA Requêtes" },
      {
        name: "description",
        content:
          "Vue de direction : requêtes ouvertes, dossiers en retard, bloqués, en attente de décision et délais moyens par phase.",
      },
      { property: "og:title", content: "Tableau de bord — MELIFERA Requêtes" },
      {
        property: "og:description",
        content: "Pilotage des requêtes internes MELIFERA par phase, retard et responsable.",
      },
    ],
  }),
  component: () => (
    <RequireRole path="/tableau-de-bord">
      <DashboardPage />
    </RequireRole>
  ),
});

function Metric({
  label,
  value,
  hint,
  icon: Icon,
  tone = "default",
}: {
  label: string;
  value: number | string;
  hint?: string | undefined;
  icon: typeof Inbox;
  tone?: "default" | "danger" | "warn" | "success" | undefined;
}) {
  const toneCls =
    tone === "danger"
      ? "text-destructive"
      : tone === "warn"
        ? "text-warning-foreground"
        : tone === "success"
          ? "text-success"
          : "text-primary";
  return (
    <div className="flex items-start gap-4 border-r border-border px-5 py-5 last:border-r-0">
      <Icon className={`mt-0.5 size-5 ${toneCls}`} />
      <div>
        <p className="text-xs tracking-wide text-muted-foreground uppercase">{label}</p>
        <p className={`mt-1 text-3xl font-semibold ${toneCls}`}>{value}</p>
        {hint ? <p className="mt-1 text-xs text-muted-foreground">{hint}</p> : null}
      </div>
    </div>
  );
}

function DashboardPage() {
  const {
    requests: allRequests,
    currentUser,
    role,
    settings,
    businessUnits,
    getUser,
    getBusinessUnit,
    loading,
    error,
    reload,
  } = useMelifera();
  const pendingValidation = canAdminister(role) ? pendingValidationRequests(allRequests) : [];
  // Périmètre de lecture selon le rôle actif (voir lib/melifera/permissions).
  const requests = visibleRequests(allRequests, currentUser, role);

  const open = requests.filter((r) => !CLOSED_STATUSES.includes(r.status));
  const late = open.filter(isOverdue);
  const blocked = open.filter(isBlocked);
  const unassigned = open.filter((r) => !r.ownerId);
  const mine = open.filter((r) => r.ownerId === currentUser?.id);
  const closedThisMonth = requests.filter((r) => {
    if (r.status !== "cloturee") return false;
    const d = new Date(r.statusSince);
    const n = new Date();
    return d.getMonth() === n.getMonth() && d.getFullYear() === n.getFullYear();
  });

  const urgencesOuvertes = open.filter((r) => r.urgence?.active && !r.urgence.regularisedAt);
  const urgencesARegulariser = open.filter((r) => urgencyRegularisationOverdue(r, settings));
  const complements = open.filter((r) => r.status === "complements_demandes");
  const montantOuvert = open.reduce((s2, r) => s2 + (r.amountTTC ?? 0), 0);
  const montantApprouve = requests
    .filter((r) => {
      if (!r.validatedAt) return false;
      const d = new Date(r.validatedAt);
      const n = new Date();
      return d.getMonth() === n.getMonth() && d.getFullYear() === n.getFullYear();
    })
    .reduce((s2, r) => s2 + (r.amountTTC ?? 0), 0);

  const perCircuit = CIRCUIT_IDS.map((c) => ({
    id: c,
    label: CIRCUITS[c].label,
    count: open.filter((r) => (r.circuit ?? "achat_courant") === c).length,
  }));
  const perBU = businessUnits.map((b) => ({
    id: b.id,
    label: `${b.code} — ${b.name}`,
    count: open.filter((r) => r.businessUnitId === b.id).length,
  }));
  const perTier = settings.tiers.map((t) => ({
    id: t.id,
    label: formatTierRange(t),
    count: open.filter((r) => tierForAmount(settings, r.amountTTC)?.id === t.id).length,
  }));

  const priority = [...open]
    .filter(
      (r) =>
        isOverdue(r) ||
        isBlocked(r) ||
        !r.ownerId ||
        (r.urgence?.active && !r.urgence.regularisedAt),
    )
    .sort((a, b) => {
      const rank = (r: Request) =>
        (urgencyRegularisationOverdue(r, settings) ? 1000 : 0) +
        (isOverdue(r) ? 500 : 0) +
        ageInStatus(r);
      return rank(b) - rank(a);
    })
    .slice(0, 8);

  const perPhase = PHASE_IDS.map((p) => {
    const items = open.filter((r) => STATUS_MAP[r.status].phase === p);
    const avg = items.length
      ? Math.round(items.reduce((s, r) => s + ageInStatus(r), 0) / items.length)
      : null;
    return { phase: p, count: items.length, avg };
  });
  const maxPhase = Math.max(1, ...perPhase.map((p) => p.count));

  const activity = requests
    .flatMap((r) => r.audit.map((a) => ({ ...a, request: r })))
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    .slice(0, 8);

  return (
    <AppShell
      title="Tableau de bord"
      subtitle={`Bonjour ${currentUser?.name}. État consolidé des requêtes au ${formatDate(new Date().toISOString())}.`}
      actions={
        <Button asChild variant="outline">
          <Link to="/requetes">Voir mes requêtes</Link>
        </Button>
      }
    >
      {loading ? (
        <p className="mb-6 text-sm text-muted-foreground">Chargement des données partagées…</p>
      ) : null}
      {error ? (
        <div className="mb-6 rounded-md border border-destructive/40 bg-destructive/5 p-5">
          <p className="text-sm font-medium text-destructive">
            Impossible de charger les requêtes partagées.
          </p>
          <p className="mt-1 text-xs text-muted-foreground">{error}</p>
          <Button className="mt-3" variant="outline" size="sm" onClick={() => void reload()}>
            Réessayer
          </Button>
        </div>
      ) : null}

      {pendingValidation.length > 0 ? (
        <div className="mb-6 flex flex-wrap items-center gap-3 rounded-md border border-[#C49A4A]/50 bg-[#C49A4A]/10 px-4 py-3 text-sm">
          <span>
            <strong>{pendingValidation.length}</strong> requête(s) en attente de validation
            administrative dans la file commune.
          </span>
          <Link to="/validations" className="font-medium text-primary underline underline-offset-4">
            Ouvrir « À valider »
          </Link>
        </div>
      ) : null}

      {!loading && requests.length === 0 ? (
        <div className="mb-6 rounded-md border border-border bg-card p-6">
          <h2 className="text-sm font-semibold">Aucune requête enregistrée</h2>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
            {role === "demandeur"
              ? "Aucune requête à votre nom pour le moment. Créez votre première requête pour la suivre ici."
              : "Aucune requête n'a encore été soumise. Les indicateurs se rempliront dès la première soumission d'un Responsable de BU."}
          </p>
          {role === "demandeur" ? (
            <Button asChild className="mt-4">
              <Link to="/nouvelle-requete">Créer une requête</Link>
            </Button>
          ) : null}
        </div>
      ) : null}

      <section className="grid grid-cols-1 divide-y divide-border rounded-md border border-border bg-card sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-5">
        <Metric label="Total ouvert" value={open.length} icon={Inbox} />
        <Metric label="En retard" value={late.length} icon={AlertTriangle} tone="danger" hint="Échéance dépassée" />
        <Metric label="Bloqué" value={blocked.length} icon={CircleSlash} tone="warn" hint="Complément, correction ou réserve" />
        <Metric
          label="En attente de ma décision"
          value={mine.length}
          icon={UserX}
          hint={currentUser?.jobTitle}
        />
        <Metric label="Clôturé ce mois" value={closedThisMonth.length} icon={FolderCheck} tone="success" />
      </section>

      <section className="mt-4 grid grid-cols-1 divide-y divide-border rounded-md border border-border bg-card sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-5">
        <Metric label="En attente de validation" value={pendingValidation.length} icon={Inbox} />
        <Metric label="Urgences ouvertes" value={urgencesOuvertes.length} icon={Siren} tone="warn" />
        <Metric
          label="Urgences à régulariser"
          value={urgencesARegulariser.length}
          icon={Siren}
          tone="danger"
          hint={`Au-delà de ${settings.urgencyRegularisationHours} h`}
        />
        <Metric label="Compléments demandés" value={complements.length} icon={CircleSlash} tone="warn" />
        <Metric
          label="Montant ouvert"
          value={formatAmount(montantOuvert, "FCFA")}
          icon={Coins}
          hint={`Approuvé ce mois : ${formatAmount(montantApprouve, "FCFA")}`}
        />
      </section>

      <section className="mt-6 grid gap-6 lg:grid-cols-3">
        <Breakdown title="Répartition par circuit" items={perCircuit} />
        <Breakdown title="Répartition par BU" items={perBU} />
        <Breakdown title="Répartition par tranche de montant" items={perTier} />
      </section>

      {unassigned.length > 0 ? (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-md border border-warning/40 bg-warning/10 px-4 py-3 text-sm">
          <AlertTriangle className="size-4 text-warning-foreground" />
          <span>
            <strong>{unassigned.length}</strong> requête(s) ouverte(s) sans responsable désigné.
          </span>
          <Link to="/requetes" className="font-medium text-primary underline underline-offset-4">
            Affecter maintenant
          </Link>
        </div>
      ) : null}

      <div className="mt-8 grid gap-6 lg:grid-cols-3">
        <section className="rounded-md border border-border bg-card lg:col-span-2">
          <header className="flex items-center justify-between border-b border-border px-5 py-4">
            <h2 className="text-sm font-semibold tracking-wide uppercase">
              Requêtes nécessitant une action
            </h2>
            <span className="text-xs text-muted-foreground">{priority.length} dossier(s)</span>
          </header>
          <ul className="divide-y divide-border">
            {priority.map((r) => (
              <PriorityRow key={r.id} request={r} ownerName={getUser(r.ownerId)?.name ?? null} />
            ))}
            {priority.length === 0 ? (
              <li className="px-5 py-8 text-sm text-muted-foreground">
                Aucun dossier en retard, bloqué ou sans responsable.
              </li>
            ) : null}
          </ul>
        </section>

        <section className="space-y-6">
          <div className="rounded-md border border-border bg-card">
            <header className="border-b border-border px-5 py-4">
              <h2 className="text-sm font-semibold tracking-wide uppercase">Répartition par phase</h2>
            </header>
            <ul className="space-y-4 px-5 py-5">
              {perPhase.map((p) => (
                <li key={p.phase}>
                  <div className="flex items-baseline justify-between text-sm">
                    <span className="font-medium">
                      P{p.phase} · {PHASES[p.phase].short}
                    </span>
                    <span className="text-muted-foreground">{p.count}</span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full rounded-full bg-secondary">
                    <div
                      className="h-1.5 rounded-full bg-primary"
                      style={{ width: `${(p.count / maxPhase) * 100}%` }}
                    />
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Ancienneté moyenne dans la phase :{" "}
                    {p.avg === null ? "donnée non disponible" : `${p.avg} j`}
                  </p>
                </li>
              ))}
            </ul>
            <p className="border-t border-border px-5 py-3 text-[11px] text-muted-foreground">
              Délais cibles à valider par MELIFERA.
            </p>
          </div>
        </section>
      </div>

      <section className="mt-6 rounded-md border border-border bg-card">
        <header className="border-b border-border px-5 py-4">
          <h2 className="text-sm font-semibold tracking-wide uppercase">Activité récente</h2>
        </header>
        <ul className="divide-y divide-border">
          {activity.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3 text-sm">
              <span className="w-40 shrink-0 text-xs text-muted-foreground">
                {formatDateTime(a.date)}
              </span>
              <Link
                to="/requetes/$id"
                params={{ id: a.request.id }}
                className="font-medium text-primary hover:underline"
              >
                {a.request.reference}
              </Link>
              <span className="text-foreground">{a.action}</span>
              <span className="text-xs text-muted-foreground">par {a.author}</span>
            </li>
          ))}
        </ul>
      </section>

      <p className="mt-6 text-xs text-muted-foreground">
        Aucun montant agrégé n'est affiché : plusieurs requêtes sont encore dépourvues de chiffrage
        validé.{" "}
        <span className="font-medium">
          Les BU concernées : {getBusinessUnit("bu-apic")?.code}, {getBusinessUnit("bu-trans")?.code}.
        </span>
      </p>
    </AppShell>
  );
}

function PriorityRow({ request, ownerName }: { request: Request; ownerName: string | null }) {
  return (
    <li className="flex flex-wrap items-start gap-4 px-5 py-4">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/requetes/$id"
            params={{ id: request.id }}
            className="font-medium text-primary hover:underline"
          >
            {request.reference}
          </Link>
          <PhaseTag phase={STATUS_MAP[request.status].phase} />
          <UrgencyTag urgency={request.urgency} />
          {isOverdue(request) ? <AlertTag label="En retard" /> : null}
          {isBlocked(request) ? <AlertTag label="Bloqué" tone="warn" /> : null}
          {!request.ownerId ? <AlertTag label="Sans responsable" tone="warn" /> : null}
        </div>
        <p className="mt-1 truncate text-sm text-foreground">{request.subject}</p>
        <p className="mt-1 text-xs text-muted-foreground">
          Prochaine action : {request.nextAction} · Échéance {formatDate(request.dueDate)} ·{" "}
          {ageInStatus(request)} j dans le statut
        </p>
      </div>
      <div className="text-right">
        <StatusBadge status={request.status} />
        <p className="mt-1.5 text-xs text-muted-foreground">
          {ownerName ?? "Responsable à désigner"}
        </p>
      </div>
    </li>
  );
}

/** Petit tableau de répartition (circuit, BU, tranche de montant). */
function Breakdown({
  title,
  items,
}: {
  title: string;
  items: { id: string; label: string; count: number }[];
}) {
  const total = items.reduce((s, i) => s + i.count, 0);
  return (
    <div className="rounded-md border border-border bg-card">
      <header className="border-b border-border px-5 py-4">
        <h2 className="text-sm font-semibold tracking-wide uppercase">{title}</h2>
      </header>
      <ul className="divide-y divide-border">
        {items.map((i) => (
          <li key={i.id} className="flex items-center justify-between px-5 py-2.5 text-sm">
            <span className="text-muted-foreground">{i.label}</span>
            <span className="font-medium">{i.count}</span>
          </li>
        ))}
        {total === 0 ? (
          <li className="px-5 py-6 text-sm text-muted-foreground">Aucune requête ouverte.</li>
        ) : null}
      </ul>
    </div>
  );
}
