import { createFileRoute } from "@tanstack/react-router";

import { AppShell } from "@/components/melifera/AppShell";
import { RequireRole } from "@/components/melifera/Guard";
import { PhaseTag } from "@/components/melifera/StatusBadge";
import {
  AVERTISSEMENT_SEUILS,
  DONNEES_MANQUANTES,
  PARCOURS,
  PLAYBOOKS,
} from "@/lib/melifera/procurement";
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

      <div className="mt-6 grid gap-6">
        <Panel title="Politique d'achat">
          <div className="border-b border-border bg-warning/10 px-5 py-3 text-xs font-medium text-warning-foreground">
            {AVERTISSEMENT_SEUILS}
          </div>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs tracking-wide text-muted-foreground uppercase">
                <th className="px-5 py-3 font-medium">Parcours</th>
                <th className="px-5 py-3 font-medium">Usage</th>
                <th className="px-5 py-3 font-medium">Règle connue</th>
                <th className="px-5 py-3 font-medium">Délai cible</th>
                <th className="px-5 py-3 font-medium">Seuil</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {PARCOURS.map((p) => (
                <tr key={p.id}>
                  <td className="px-5 py-3 font-medium">{p.label}</td>
                  <td className="px-5 py-3 text-muted-foreground">{p.usage}</td>
                  <td className="px-5 py-3 text-muted-foreground">{p.regle}</td>
                  <td className="px-5 py-3 text-muted-foreground">{p.delaiCible}</td>
                  <td className="px-5 py-3 text-muted-foreground">{p.seuil}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="border-t border-border px-5 py-3 text-xs text-muted-foreground">
            Processus complet : structure générale existante conservée ; détail des 18 étapes à
            confirmer.
          </p>
        </Panel>

        <div className="grid gap-6 lg:grid-cols-2">
          <Panel title="Périmètres et orientations — recommandations à valider">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs tracking-wide text-muted-foreground uppercase">
                  <th className="px-5 py-3 font-medium">Périmètre</th>
                  <th className="px-5 py-3 font-medium">Orientation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {PLAYBOOKS.map((pb) => (
                  <tr key={pb.perimetre}>
                    <td className="px-5 py-3 font-medium">{pb.perimetre}</td>
                    <td className="px-5 py-3 text-muted-foreground">
                      {pb.orientation}{" "}
                      <span className="text-xs italic">(recommandation à valider)</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>

          <Panel title="Données manquantes à collecter">
            <ul className="divide-y divide-border">
              {DONNEES_MANQUANTES.map((d) => (
                <li key={d} className="px-5 py-3 text-sm text-muted-foreground">
                  {d}
                </li>
              ))}
            </ul>
            <p className="border-t border-border px-5 py-3 text-xs text-muted-foreground">
              Ces informations conditionnent tout paramétrage automatique ultérieur.
            </p>
          </Panel>
        </div>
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
