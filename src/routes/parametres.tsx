import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { AppShell } from "@/components/melifera/AppShell";
import { RequireRole } from "@/components/melifera/Guard";
import { PhaseTag } from "@/components/melifera/StatusBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { CIRCUITS, CIRCUIT_IDS, formatTierRange, VALIDATOR_LABELS, VALIDATOR_ROLES } from "@/lib/melifera/procurement";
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
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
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

  useEffect(() => { if (!dirty) setDraft(settings); }, [settings, dirty]);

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
                  <td className="px-5 py-3"><Input aria-label={`Intitulé BU ${b.code}`} value={(draft.businessUnits ?? businessUnits).find((item) => item.id === b.id)?.name ?? b.name} onChange={(e) => patch({ businessUnits: (draft.businessUnits ?? businessUnits).map((item) => item.id === b.id ? { ...item, name: e.target.value } : item) })} /></td>
                  <td className="px-5 py-3"><Input aria-label={`Responsable BU ${b.code}`} value={(draft.businessUnits ?? businessUnits).find((item) => item.id === b.id)?.responsible ?? b.responsible} onChange={(e) => patch({ businessUnits: (draft.businessUnits ?? businessUnits).map((item) => item.id === b.id ? { ...item, responsible: e.target.value } : item) })} /></td>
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
                    {u.roles.includes("demandeur") ? <Select value={draft.userBusinessUnits?.[u.id] || "non_associe"} onValueChange={(id) => patch({ userBusinessUnits: { ...draft.userBusinessUnits, [u.id]: id === "non_associe" ? "" : id } })}><SelectTrigger aria-label={`BU de ${u.name}`}><SelectValue /></SelectTrigger><SelectContent><SelectItem value="non_associe">BU à associer</SelectItem>{businessUnits.map((b) => <SelectItem key={b.id} value={b.id}>{b.code}</SelectItem>)}</SelectContent></Select> : "Direction"}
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
                    <div className="space-y-2">{VALIDATOR_ROLES.map((v) => <label key={v} className="flex items-center gap-2 text-xs"><Checkbox checked={t.validators.includes(v)} disabled={!isAdmin} onCheckedChange={(checked) => { const tiers = [...draft.tiers]; tiers[i] = { ...t, validators: checked ? [...t.validators, v] : t.validators.filter((a) => a !== v) }; patch({ tiers }); }} />{VALIDATOR_LABELS[v]}</label>)}</div>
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

          <div className="border-t border-border px-5 py-4"><p className="text-sm font-semibold">Autorités habilitées à valider</p><div className="mt-3 grid gap-4 sm:grid-cols-2">{VALIDATOR_ROLES.map((v) => <div key={v}><p className="mb-2 text-xs font-medium">{VALIDATOR_LABELS[v]}</p>{users.filter((u) => v === "BU" ? u.roles.includes("demandeur") : u.roles.includes("validateur")).map((u) => <label key={u.id} className="mb-2 flex items-center gap-2 text-sm"><Checkbox checked={draft.authorityUsers[v].includes(u.id)} onCheckedChange={(checked) => patch({ authorityUsers: { ...draft.authorityUsers, [v]: checked ? [...draft.authorityUsers[v], u.id] : draft.authorityUsers[v].filter((id) => id !== u.id) } })} />{u.name}</label>)}{!draft.authorityUsers[v].length ? <p className="text-xs text-warning-foreground">À associer{v === "BU" ? " — le visa du demandeur est enregistré à la soumission." : ""}</p> : null}</div>)}</div></div>
          <div className="border-t border-border px-5 py-4"><p className="mb-3 text-sm font-semibold">Validateurs du circuit urgence</p><div className="flex flex-wrap gap-4">{VALIDATOR_ROLES.map((v) => <label key={v} className="flex items-center gap-2 text-sm"><Checkbox checked={draft.urgencyValidators.includes(v)} onCheckedChange={(checked) => patch({ urgencyValidators: checked ? [...draft.urgencyValidators, v] : draft.urgencyValidators.filter((a) => a !== v) })} />{VALIDATOR_LABELS[v]}</label>)}</div></div>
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
                    <Input aria-label={`Délai ${s.label}`} type="number" min="1" value={draft.statusTargetDays?.[s.id] ?? s.targetDays} onChange={(e) => patch({ statusTargetDays: { ...draft.statusTargetDays, [s.id]: Number(e.target.value) } })} />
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
