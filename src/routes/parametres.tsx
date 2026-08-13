import { createFileRoute } from "@tanstack/react-router";

import { AppShell } from "@/components/melifera/AppShell";
import { RequireRole } from "@/components/melifera/Guard";
import { PhaseTag } from "@/components/melifera/StatusBadge";
import { useMelifera } from "@/lib/melifera/store";
import type { RoleId } from "@/lib/melifera/types";
import { SERVICES, STATUSES } from "@/lib/melifera/workflow";

export const Route = createFileRoute("/parametres")({
  head: () => ({
    meta: [
      { title: "Paramètres — MELIFERA Requêtes" },
      {
        name: "description",
        content:
          "Référentiels MELIFERA : Business Units, utilisateurs, rôles, statuts du workflow et délais cibles.",
      },
      { property: "og:title", content: "Paramètres — MELIFERA Requêtes" },
      {
        property: "og:description",
        content: "Business Units, utilisateurs, rôles, statuts et délais cibles à valider par MELIFERA.",
      },
    ],
  }),
  component: () => (
    <RequireRole path="/parametres">
      <SettingsPage />
    </RequireRole>
  ),
});

const ROLE_LABEL: Record<RoleId, string> = {
  admin: "Administrateur",
  demandeur: "Responsable de BU",
  validateur: "Validateur",
};

function SettingsPage() {
  const { businessUnits, users, getBusinessUnit } = useMelifera();

  return (
    <AppShell
      title="Paramètres"
      subtitle="Référentiels de la démonstration. Les valeurs définitives sont à valider par MELIFERA."
    >
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Business Units">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs tracking-wide text-muted-foreground uppercase">
                <th className="px-5 py-3 font-medium">Code</th>
                <th className="px-5 py-3 font-medium">Intitulé</th>
                <th className="px-5 py-3 font-medium">Responsable</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {businessUnits.map((b) => (
                <tr key={b.id}>
                  <td className="px-5 py-3 font-medium">{b.code}</td>
                  <td className="px-5 py-3">{b.name}</td>
                  <td className="px-5 py-3 text-muted-foreground">{b.responsible}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>

        <Panel title="Personnes, rôles et rattachements">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs tracking-wide text-muted-foreground uppercase">
                <th className="px-5 py-3 font-medium">Nom</th>
                <th className="px-5 py-3 font-medium">Rôle</th>
                <th className="px-5 py-3 font-medium">Rattachement</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="px-5 py-3">{u.name}</td>
                  <td className="px-5 py-3 text-muted-foreground">
                    {u.roles.map((r) => ROLE_LABEL[r]).join(" · ")}
                  </td>
                  <td className="px-5 py-3 text-muted-foreground">
                    {u.businessUnitId
                      ? (getBusinessUnit(u.businessUnitId)?.name ?? "BU à associer")
                      : u.roles.includes("demandeur")
                        ? "BU à associer"
                        : "Direction"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      </div>

      <div className="mt-6">
        <Panel title="Statuts du workflow et délais cibles">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs tracking-wide text-muted-foreground uppercase">
                <th className="px-5 py-3 font-medium">Phase</th>
                <th className="px-5 py-3 font-medium">Statut</th>
                <th className="px-5 py-3 font-medium">Prochaine action type</th>
                <th className="px-5 py-3 font-medium">Délai cible</th>
                <th className="px-5 py-3 font-medium">Responsable type</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {STATUSES.map((s) => (
                <tr key={s.id}>
                  <td className="px-5 py-3">
                    <PhaseTag phase={s.phase} />
                  </td>
                  <td className="px-5 py-3 font-medium">{s.label}</td>
                  <td className="px-5 py-3 text-muted-foreground">{s.defaultNextAction}</td>
                  <td className="px-5 py-3 text-muted-foreground">
                    {s.targetDays ? `${s.targetDays} j` : "—"}
                  </td>
                  <td className="px-5 py-3 text-muted-foreground">
                    {s.defaultOwnerService === "demandeur"
                      ? "Demandeur"
                      : s.defaultOwnerService === "administration"
                        ? "Administration"
                        : SERVICES[s.defaultOwnerService]}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="border-t border-border px-5 py-3 text-xs text-muted-foreground">
            Rôles, délais et seuils définitifs : à valider par MELIFERA.
          </p>
        </Panel>
      </div>
    </AppShell>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="overflow-x-auto rounded-md border border-border bg-card">
      <header className="border-b border-border px-5 py-4">
        <h2 className="text-sm font-semibold tracking-wide uppercase">{title}</h2>
      </header>
      {children}
    </section>
  );
}
