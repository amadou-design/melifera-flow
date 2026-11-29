import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/melifera/AppShell";
import { RequireRole } from "@/components/melifera/Guard";
import { AlertTag, StatusBadge } from "@/components/melifera/StatusBadge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { awaitsUserAction, canApproveAuthority, nextStatuses, pendingAuthorities } from "@/lib/melifera/procedure-rules";
import { CIRCUITS } from "@/lib/melifera/procurement";
import { useMelifera } from "@/lib/melifera/store";
import type { Request } from "@/lib/melifera/types";
import { ageInStatus, formatDate, isOverdue } from "@/lib/melifera/workflow";

export const Route = createFileRoute("/mes-actions")({
  head: () => ({ meta: [
    { title: "Mes actions — MELIFERA Requêtes" },
    { name: "description", content: "Décisions, autorisations financières et étapes projet qui attendent effectivement votre action dans MELIFERA." },
    { property: "og:title", content: "Mes actions — MELIFERA Requêtes" },
    { property: "og:description", content: "Votre file de travail opérationnelle, classée par urgence et échéance." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: () => <RequireRole path="/mes-actions"><MyActionsPage /></RequireRole>,
});

function MyActionsPage() {
  const { requests, currentUser, role, settings, getBusinessUnit, decideValidation, changeStatus, approveAuthority, assignOwner, users, error, loading } = useMelifera();
  const [action, setAction] = useState<{ request: Request; kind: "complement" | "rejeter" | "affecter" } | null>(null);
  const [motif, setMotif] = useState("");
  const [owner, setOwner] = useState("aucun");
  const [busy, setBusy] = useState(false);
  if (!currentUser) return null;
  const rows = requests.filter((r) => awaitsUserAction(r, currentUser, role, settings)).sort((a, b) => Number(Boolean(b.urgence?.active)) - Number(Boolean(a.urgence?.active)) || new Date(a.dueDate ?? a.createdAt).getTime() - new Date(b.dueDate ?? b.createdAt).getTime());
  const run = async (fn: () => Promise<{ ok: boolean; error?: string }>) => { setBusy(true); const result = await fn(); setBusy(false); if (result.ok) toast.success("Action enregistrée."); else toast.error(result.error ?? "Action refusée."); return result.ok; };
  const submit = async () => {
    if (!action) return;
    if (action.kind !== "affecter" && !motif.trim()) { toast.error("Le motif est obligatoire."); return; }
    const { request, kind } = action;
    const ok = await run(() => kind === "affecter" ? assignOwner(request.id, owner === "aucun" ? null : owner) : request.validationAdministrative === "en_attente" ? decideValidation(request.id, kind, motif) : changeStatus(request.id, kind === "complement" ? "complements_demandes" : "rejetee_ajournee", { motif }));
    if (ok) setAction(null);
  };
  return <AppShell title="Mes actions" subtitle={`${currentUser.name} — ${rows.length} dossier(s) en attente de votre action.`}>
    {loading ? <p className="mb-4 text-sm text-muted-foreground">Chargement…</p> : null}
    {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
    <section><ul className="divide-y divide-border">{rows.map((r) => {
      const pending = r.validationAdministrative === "en_attente";
      const next = nextStatuses(r)[0];
      return <li key={r.id} className="py-5">
        <div className="flex flex-wrap justify-between gap-3"><div><div className="flex flex-wrap items-center gap-2"><Link to="/requetes/$id" params={{ id: r.id }} className="font-semibold text-primary">{r.reference}</Link><span className="text-xs text-muted-foreground">{getBusinessUnit(r.businessUnitId)?.code} · {CIRCUITS[r.circuit ?? "achat_courant"].short}</span>{isOverdue(r) ? <AlertTag label="En retard" /> : null}{r.urgence?.active ? <AlertTag label="Urgence" /> : null}</div><p className="mt-1 text-sm">{r.subject}</p><p className="mt-1 text-xs text-muted-foreground">{r.nextAction} · Échéance {formatDate(r.dueDate)} · {ageInStatus(r)} j</p></div><StatusBadge status={r.status} /></div>
        <div className="mt-3 flex flex-wrap gap-2"><Button asChild size="sm" variant="outline"><Link to="/requetes/$id" params={{ id: r.id }}>Ouvrir</Link></Button>
          {role === "admin" && pending ? <Button size="sm" disabled={busy} onClick={() => void run(() => decideValidation(r.id, "valider"))}>Approuver pour instruction</Button> : null}
          {pendingAuthorities(r).filter((v) => canApproveAuthority(r, v, currentUser, role, settings)).map((v) => <Button key={v} size="sm" disabled={busy} onClick={() => void run(() => approveAuthority(r.id, v, "approuvee"))}>Approuver {v}</Button>)}
          {role === "admin" ? <><Button size="sm" variant="outline" onClick={() => { setMotif(""); setAction({ request: r, kind: "complement" }); }}>Demander complément</Button><Button size="sm" variant="outline" onClick={() => { setMotif(""); setAction({ request: r, kind: "rejeter" }); }}>Rejeter</Button><Button size="sm" variant="outline" onClick={() => { setOwner(r.ownerId ?? "aucun"); setAction({ request: r, kind: "affecter" }); }}>Affecter</Button>{!pending && next ? <Button size="sm" variant="outline" disabled={busy} onClick={() => void run(() => changeStatus(r.id, next))}>Étape suivante</Button> : null}</> : null}
        </div>
      </li>;
    })}{!loading && rows.length === 0 ? <li className="py-10 text-sm text-muted-foreground">Aucune action ne vous est actuellement demandée.</li> : null}</ul></section>
    <Dialog open={Boolean(action)} onOpenChange={(open) => { if (!open) setAction(null); }}><DialogContent><DialogHeader><DialogTitle>{action?.kind === "affecter" ? "Affecter un responsable" : "Décision motivée"}</DialogTitle><DialogDescription>{action?.request.reference} — décision conservée dans l'historique.</DialogDescription></DialogHeader>{action?.kind === "affecter" ? <Select value={owner} onValueChange={setOwner}><SelectTrigger aria-label="Responsable à affecter"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="aucun">Non affecté</SelectItem>{users.map((u) => <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>)}</SelectContent></Select> : <Textarea aria-label="Motif obligatoire" value={motif} onChange={(e) => setMotif(e.target.value)} />}<DialogFooter><Button variant="outline" onClick={() => setAction(null)}>Fermer</Button><Button disabled={busy} onClick={() => void submit()}>Confirmer</Button></DialogFooter></DialogContent></Dialog>
  </AppShell>;
}
