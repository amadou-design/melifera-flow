import { createFileRoute, Link } from "@tanstack/react-router";
import { Download, Search, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { AppShell } from "@/components/melifera/AppShell";
import { RequireRole } from "@/components/melifera/Guard";
import { AlertTag, PhaseTag, StatusBadge, UrgencyTag } from "@/components/melifera/StatusBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { canCreateRequest, canDeleteRequest, visibleRequests } from "@/lib/melifera/permissions";
import {
  FAMILLE_LABELS,
  NATURE_LABELS,
  PARCOURS,
  PARCOURS_LABELS,
} from "@/lib/melifera/procurement";
import { useMelifera } from "@/lib/melifera/store";
import type { PhaseId } from "@/lib/melifera/types";
import {
  PHASES,
  PHASE_IDS,
  STATUSES,
  STATUS_MAP,
  URGENCY_LABELS,
  ageInStatus,
  formatAmount,
  formatDate,
  isBlocked,
  isOverdue,
} from "@/lib/melifera/workflow";

export const Route = createFileRoute("/requetes/")({
  head: () => ({
    meta: [
      { title: "Liste des requêtes — MELIFERA Requêtes" },
      {
        name: "description",
        content:
          "Recherche, filtres et tri de toutes les requêtes MELIFERA par phase, statut, urgence, BU, responsable et montant.",
      },
      { property: "og:title", content: "Liste des requêtes — MELIFERA Requêtes" },
      {
        property: "og:description",
        content: "Toutes les requêtes internes MELIFERA, filtrables et triables.",
      },
    ],
  }),
  component: () => (
    <RequireRole path="/requetes">
      <RequestsListPage />
    </RequireRole>
  ),
});

const ALL = "tous";

function RequestsListPage() {
  const { requests: allRequests, businessUnits, users, currentUser, role, getUser, getBusinessUnit } =
    useMelifera();
  // Périmètre de lecture selon le rôle actif (voir lib/melifera/permissions).
  const requests = useMemo(
    () => visibleRequests(allRequests, currentUser, role),
    [allRequests, currentUser, role],
  );

  const [query, setQuery] = useState("");
  const [phase, setPhase] = useState<string>(ALL);
  const [status, setStatus] = useState<string>(ALL);
  const [urgency, setUrgency] = useState<string>(ALL);
  const [bu, setBu] = useState<string>(ALL);
  const [owner, setOwner] = useState<string>(ALL);
  const [lateOnly, setLateOnly] = useState<string>(ALL);
  const [nature, setNature] = useState<string>(ALL);
  const [famille, setFamille] = useState<string>(ALL);
  const [parcours, setParcours] = useState<string>(ALL);
  const [minAmount, setMinAmount] = useState<string>("");
  const [sort, setSort] = useState<string>("recent");

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = requests.filter((r) => {
      const buCode = getBusinessUnit(r.businessUnitId)?.name ?? "";
      const matches =
        !q ||
        [r.reference, r.subject, r.requester, buCode].some((v) => v.toLowerCase().includes(q));
      if (!matches) return false;
      if (phase !== ALL && String(STATUS_MAP[r.status].phase) !== phase) return false;
      if (status !== ALL && r.status !== status) return false;
      if (urgency !== ALL && r.urgency !== urgency) return false;
      if (bu !== ALL && r.businessUnitId !== bu) return false;
      if (owner !== ALL) {
        if (owner === "aucun" ? Boolean(r.ownerId) : r.ownerId !== owner) return false;
      }
      if (nature !== ALL && r.natureAchat !== nature) return false;
      if (famille !== ALL && r.familleAchat !== famille) return false;
      if (parcours !== ALL && r.parcoursAchat !== parcours) return false;
      if (lateOnly === "retard" && !isOverdue(r)) return false;
      if (lateOnly === "bloque" && !isBlocked(r)) return false;
      if (lateOnly === "a_temps" && (isOverdue(r) || isBlocked(r))) return false;
      if (minAmount && (r.amountTTC ?? -1) < Number(minAmount)) return false;
      return true;
    });

    list = [...list].sort((a, b) => {
      switch (sort) {
        case "anciennete":
          return ageInStatus(b) - ageInStatus(a);
        case "montant":
          return (b.amountTTC ?? -1) - (a.amountTTC ?? -1);
        case "urgence": {
          const rank = { critique: 3, elevee: 2, normale: 1 } as const;
          return rank[b.urgency] - rank[a.urgency];
        }
        default:
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }
    });
    return list;
  }, [
    requests,
    query,
    phase,
    status,
    urgency,
    bu,
    owner,
    lateOnly,
    nature,
    famille,
    parcours,
    minAmount,
    sort,
    getBusinessUnit,
  ]);

  const statusesForPhase = STATUSES.filter(
    (s) => phase === ALL || String(s.phase) === phase,
  );

  const resetFilters = () => {
    setQuery("");
    setPhase(ALL);
    setStatus(ALL);
    setUrgency(ALL);
    setBu(ALL);
    setOwner(ALL);
    setLateOnly(ALL);
    setNature(ALL);
    setFamille(ALL);
    setParcours(ALL);
    setMinAmount("");
  };

  return (
    <AppShell
      title="Requêtes"
      subtitle={`${rows.length} requête(s) affichée(s) sur ${requests.length}.`}
      actions={
        <>
          <Button
            variant="outline"
            onClick={() =>
              toast.info("Export CSV simulé", {
                description: `${rows.length} lignes seraient exportées dans cette démonstration.`,
              })
            }
          >
            <Download className="size-4" /> Exporter en CSV
          </Button>
          {canDeleteRequest(role) ? (
            <Button asChild variant="outline">
              <Link to="/requetes/corbeille">
                <Trash2 className="size-4" /> Corbeille
              </Link>
            </Button>
          ) : null}
          {canCreateRequest(role) ? (
            <Button asChild>
              <Link to="/nouvelle-requete">Nouvelle requête</Link>
            </Button>
          ) : null}
        </>
      }
    >
      <section className="rounded-md border border-border bg-card p-5">
        <div className="relative">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Rechercher par numéro, objet, demandeur ou Business Unit"
            className="pl-9"
          />
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-3 xl:grid-cols-4">
          <FilterSelect label="Phase" value={phase} onChange={(v) => { setPhase(v); setStatus(ALL); }}>
            <SelectItem value={ALL}>Toutes les phases</SelectItem>
            {PHASE_IDS.map((p) => (
              <SelectItem key={p} value={String(p)}>
                P{p} · {PHASES[p as PhaseId].short}
              </SelectItem>
            ))}
          </FilterSelect>

          <FilterSelect label="Statut" value={status} onChange={setStatus}>
            <SelectItem value={ALL}>Tous les statuts</SelectItem>
            {statusesForPhase.map((s) => (
              <SelectItem key={s.id} value={s.id}>
                {s.label}
              </SelectItem>
            ))}
          </FilterSelect>

          <FilterSelect label="Urgence" value={urgency} onChange={setUrgency}>
            <SelectItem value={ALL}>Toutes urgences</SelectItem>
            {Object.entries(URGENCY_LABELS).map(([k, v]) => (
              <SelectItem key={k} value={k}>
                {v}
              </SelectItem>
            ))}
          </FilterSelect>

          <FilterSelect label="Business Unit" value={bu} onChange={setBu}>
            <SelectItem value={ALL}>Toutes les BU</SelectItem>
            {businessUnits.map((b) => (
              <SelectItem key={b.id} value={b.id}>
                {b.code} — {b.name}
              </SelectItem>
            ))}
          </FilterSelect>

          <FilterSelect label="Responsable" value={owner} onChange={setOwner}>
            <SelectItem value={ALL}>Tous les responsables</SelectItem>
            <SelectItem value="aucun">Sans responsable</SelectItem>
            {users.map((u) => (
              <SelectItem key={u.id} value={u.id}>
                {u.name}
              </SelectItem>
            ))}
          </FilterSelect>

          <FilterSelect label="Alerte" value={lateOnly} onChange={setLateOnly}>
            <SelectItem value={ALL}>Tous les dossiers</SelectItem>
            <SelectItem value="retard">En retard uniquement</SelectItem>
            <SelectItem value="bloque">Bloqués uniquement</SelectItem>
            <SelectItem value="a_temps">Dans les délais</SelectItem>
          </FilterSelect>

          <FilterSelect label="Nature d'achat" value={nature} onChange={setNature}>
            <SelectItem value={ALL}>Toutes natures</SelectItem>
            {Object.entries(NATURE_LABELS).map(([k, v]) => (
              <SelectItem key={k} value={k}>
                {v}
              </SelectItem>
            ))}
          </FilterSelect>

          <FilterSelect label="Famille d'achat" value={famille} onChange={setFamille}>
            <SelectItem value={ALL}>Toutes familles</SelectItem>
            {Object.entries(FAMILLE_LABELS).map(([k, v]) => (
              <SelectItem key={k} value={k}>
                {v}
              </SelectItem>
            ))}
          </FilterSelect>

          <FilterSelect label="Parcours d'achat" value={parcours} onChange={setParcours}>
            <SelectItem value={ALL}>Tous les parcours</SelectItem>
            {PARCOURS.map((pc) => (
              <SelectItem key={pc.id} value={pc.id}>
                {pc.label}
              </SelectItem>
            ))}
          </FilterSelect>

          <div>
            <Label className="text-xs text-muted-foreground">Montant TTC minimum</Label>
            <Input
              className="mt-1.5"
              inputMode="numeric"
              value={minAmount}
              onChange={(e) => setMinAmount(e.target.value.replace(/\D/g, ""))}
              placeholder="Ex. 10000000"
            />
          </div>

          <FilterSelect label="Tri" value={sort} onChange={setSort}>
            <SelectItem value="recent">Date de création (récent)</SelectItem>
            <SelectItem value="anciennete">Ancienneté dans le statut</SelectItem>
            <SelectItem value="montant">Montant TTC</SelectItem>
            <SelectItem value="urgence">Urgence</SelectItem>
          </FilterSelect>
        </div>

        <div className="mt-4 flex justify-end">
          <Button variant="ghost" size="sm" onClick={resetFilters}>
            Réinitialiser les filtres
          </Button>
        </div>
      </section>

      <section className="mt-6 overflow-x-auto rounded-md border border-border bg-card">
        <table className="w-full min-w-[1000px] text-sm">
          <thead>
            <tr className="border-b border-border bg-secondary/60 text-left text-xs tracking-wide text-muted-foreground uppercase">
              <th className="px-4 py-3 font-medium">Numéro / Objet</th>
              <th className="px-4 py-3 font-medium">BU / Demandeur</th>
              <th className="px-4 py-3 font-medium">Statut</th>
              <th className="px-4 py-3 font-medium">Responsable</th>
              <th className="px-4 py-3 font-medium">Échéance</th>
              <th className="px-4 py-3 text-right font-medium">Montant TTC</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((r) => (
              <tr key={r.id} className="align-top hover:bg-secondary/40">
                <td className="px-4 py-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      to="/requetes/$id"
                      params={{ id: r.id }}
                      className="font-medium text-primary hover:underline"
                    >
                      {r.reference}
                    </Link>
                    <PhaseTag phase={STATUS_MAP[r.status].phase} />
                    <UrgencyTag urgency={r.urgency} />
                  </div>
                  <p className="mt-1 max-w-md text-foreground">{r.subject}</p>
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {isOverdue(r) ? <AlertTag label="En retard" /> : null}
                    {isBlocked(r) ? <AlertTag label="Bloqué" tone="warn" /> : null}
                    {!r.ownerId ? <AlertTag label="Sans responsable" tone="warn" /> : null}
                  </div>
                </td>
                <td className="px-4 py-4">
                  <p className="font-medium">{getBusinessUnit(r.businessUnitId)?.code}</p>
                  <p className="text-xs text-muted-foreground">{r.requester}</p>
                  <p className="text-xs text-muted-foreground">{r.category}</p>
                  <p className="text-xs text-muted-foreground">
                    {NATURE_LABELS[r.natureAchat]} · {PARCOURS_LABELS[r.parcoursAchat]}
                    {r.parcoursConfirmeParAdmin ? "" : " (à confirmer)"}
                  </p>
                </td>
                <td className="px-4 py-4">
                  <StatusBadge status={r.status} />
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    Depuis {ageInStatus(r)} j · {formatDate(r.statusSince)}
                  </p>
                </td>
                <td className="px-4 py-4">
                  <p>{getUser(r.ownerId)?.name ?? "—"}</p>
                  <p className="mt-1 max-w-[16rem] text-xs text-muted-foreground">{r.nextAction}</p>
                </td>
                <td className="px-4 py-4 text-xs">
                  <span className={isOverdue(r) ? "font-semibold text-destructive" : ""}>
                    {formatDate(r.dueDate)}
                  </span>
                </td>
                <td className="px-4 py-4 text-right whitespace-nowrap">
                  {r.amountTTC === null ? (
                    <span className="text-xs text-muted-foreground italic">Donnée manquante</span>
                  ) : (
                    formatAmount(r.amountTTC, r.currency)
                  )}
                </td>
              </tr>
            ))}
            {rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">
                  Aucune requête ne correspond aux critères sélectionnés.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </section>
    </AppShell>
  );
}

function FilterSelect({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  children: React.ReactNode;
}) {
  return (
    <div>
      <Label className="text-xs text-muted-foreground">{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger className="mt-1.5">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>{children}</SelectContent>
      </Select>
    </div>
  );
}
