import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

import { AppShell } from "@/components/melifera/AppShell";
import { RequireRole } from "@/components/melifera/Guard";
import { PhaseTag } from "@/components/melifera/StatusBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { CIRCUITS, CIRCUIT_IDS, formatTierRange, VALIDATOR_LABELS } from "@/lib/melifera/procurement";
import { canAdminister } from "@/lib/melifera/permissions";
import { useMelifera } from "@/lib/melifera/store";
import type { AppSettings, RoleId } from "@/lib/melifera/types";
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
  const { businessUnits, users, role, settings, updateSettings, getBusinessUnit } = useMelifera();
  const isAdmin = canAdminister(role);
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [dirty, setDirty] = useState(false);

  const patch = (next: Partial<AppSettings>) => {
    setDraft((d) => ({ ...d, ...next }));
    setDirty(true);
  };

  const save = async () => {
    const res = await updateSettings(draft);
    if (res.ok) {
      setDirty(false);
      toast.success("Politique d'achat enregistrée.");
    } else toast.error(res.error ?? "Enregistrement refusé.");
  };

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
        <Panel title="Politique d'achat — matrice montant / validation / délai">
          <div className="px-5 py-3 text-xs text-muted-foreground">
            Règle opérationnelle de départ, à arbitrer par la Direction. Les seuils pilotent
            automatiquement le circuit, les validateurs requis, l'échéance cible et les alertes.
          </div>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs tracking-wide text-muted-foreground uppercase">
                <th className="px-5 py-3 font-medium">Tranche</th>
                <th className="px-5 py-3 font-medium">Minimum</th>
                <th className="px-5 py-3 font-medium">Maximum</th>
                <th className="px-5 py-3 font-medium">Validateurs</th>
                <th className="px-5 py-3 font-medium">Délai cible (j)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {draft.tiers.map((t, i) => (
                <tr key={t.id}>
                  <td className="px-5 py-3 text-muted-foreground">{formatTierRange(t)}</td>
                  <td className="px-5 py-3">
                    <Input
                      inputMode="numeric"
                      disabled={!isAdmin}
                      value={String(t.min)}
                      onChange={(e) => {
                        const tiers = [...draft.tiers];
                        tiers[i] = { ...t, min: Number(e.target.value.replace(/\D/g, "") || 0) };
                        patch({ tiers });
                      }}
                    />
                  </td>
                  <td className="px-5 py-3">
                    <Input
                      inputMode="numeric"
                      disabled={!isAdmin}
                      placeholder="Sans plafond"
                      value={t.max === null ? "" : String(t.max)}
                      onChange={(e) => {
                        const raw = e.target.value.replace(/\D/g, "");
                        const tiers = [...draft.tiers];
                        tiers[i] = { ...t, max: raw ? Number(raw) : null };
                        patch({ tiers });
                      }}
                    />
                  </td>
                  <td className="px-5 py-3 text-muted-foreground">
                    {t.validators.map((v) => VALIDATOR_LABELS[v]).join(" + ")}
                  </td>
                  <td className="px-5 py-3">
                    <Input
                      inputMode="numeric"
                      disabled={!isAdmin}
                      value={String(t.targetDays)}
                      onChange={(e) => {
                        const tiers = [...draft.tiers];
                        tiers[i] = { ...t, targetDays: Number(e.target.value.replace(/\D/g, "") || 0) };
                        patch({ tiers });
                      }}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="grid gap-4 border-t border-border px-5 py-4 sm:grid-cols-3">
            <div>
              <Label className="text-xs text-muted-foreground">
                Délai de régularisation d'une urgence (heures)
              </Label>
              <Input
                className="mt-1.5"
                inputMode="numeric"
                disabled={!isAdmin}
                value={String(draft.urgencyRegularisationHours)}
                onChange={(e) =>
                  patch({
                    urgencyRegularisationHours: Number(e.target.value.replace(/\D/g, "") || 0),
                  })
                }
              />
            </div>
            <div>
              <Label className="text-xs text-muted-foreground">Délai cible urgence (jours)</Label>
              <Input
                className="mt-1.5"
                inputMode="numeric"
                disabled={!isAdmin}
                value={String(draft.urgencyTargetDays)}
                onChange={(e) =>
                  patch({ urgencyTargetDays: Number(e.target.value.replace(/\D/g, "") || 0) })
                }
              />
            </div>
            <div>
              <Label className="text-xs text-muted-foreground">
                Seuil de bascule circuit Projet (FCFA)
              </Label>
              <Input
                className="mt-1.5"
                inputMode="numeric"
                disabled={!isAdmin}
                value={String(draft.projectThreshold)}
                onChange={(e) =>
                  patch({ projectThreshold: Number(e.target.value.replace(/\D/g, "") || 0) })
                }
              />
            </div>
            <div className="sm:col-span-3">
              <Label className="text-xs text-muted-foreground">
                Catégories OPEX (une par ligne)
              </Label>
              <Textarea
                className="mt-1.5"
                rows={5}
                disabled={!isAdmin}
                value={draft.opexCategories.join("\n")}
                onChange={(e) =>
                  patch({
                    opexCategories: e.target.value
                      .split("\n")
                      .map((v) => v.trim())
                      .filter(Boolean),
                  })
                }
              />
            </div>
          </div>

          {isAdmin ? (
            <div className="flex justify-end border-t border-border px-5 py-4">
              <Button onClick={save} disabled={!dirty}>
                Enregistrer la politique d'achat
              </Button>
            </div>
          ) : (
            <p className="border-t border-border px-5 py-4 text-xs text-muted-foreground">
              Consultation seule : seuls les administrateurs modifient la politique d'achat.
            </p>
          )}
        </Panel>
      </div>

      <div className="mt-6">
        <Panel title="Circuits de traitement">
          <ul className="divide-y divide-border">
            {CIRCUIT_IDS.map((c) => (
              <li key={c} className="px-5 py-3">
                <p className="text-sm font-medium">{CIRCUITS[c].label}</p>
                <p className="text-xs text-muted-foreground">{CIRCUITS[c].description}</p>
              </li>
            ))}
          </ul>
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
