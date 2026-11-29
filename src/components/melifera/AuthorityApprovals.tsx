import { useState } from "react";
import { Check, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { canApproveAuthority, pendingAuthorities } from "@/lib/melifera/procedure-rules";
import { VALIDATOR_LABELS } from "@/lib/melifera/procurement";
import { useMelifera } from "@/lib/melifera/store";
import type { Request } from "@/lib/melifera/types";
import { formatDateTime } from "@/lib/melifera/workflow";

export function AuthorityApprovals({ request }: { request: Request }) {
  const { currentUser, role, settings, users, approveAuthority } = useMelifera();
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const required = request.requiredValidators ?? [];
  const pending = pendingAuthorities(request);
  return <section className="mb-5 border-b border-border pb-5">
    <h3 className="text-sm font-semibold">Autorisations obligatoires</h3>
    <ul className="mt-3 divide-y divide-border">{required.map((v) => {
      const approval = request.approvals?.find((a) => a.authority === v);
      const allowed = canApproveAuthority(request, v, currentUser, role, settings);
      const assigned = settings.authorityUsers[v].map((id) => users.find((u) => u.id === id)?.name).filter(Boolean).join(", ");
      const decide = async (decision: "approuvee" | "rejetee") => { setBusy(true); const res = await approveAuthority(request.id, v, decision, comment); setBusy(false); if (res.ok) toast.success("Décision enregistrée."); else toast.error(res.error); };
      return <li key={v} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
        <div><p className="font-medium">{VALIDATOR_LABELS[v]}</p><p className="text-xs text-muted-foreground">{approval ? `${approval.decision === "approuvee" ? "Approuvée" : "Refusée"} — ${approval.author}, ${formatDateTime(approval.date)}` : (assigned || "Autorité à associer dans Paramètres")}</p></div>
        {allowed ? <div className="flex gap-2"><Button size="sm" disabled={busy} onClick={() => void decide("approuvee")}><Check className="size-4" />Approuver {v}</Button><Button size="sm" variant="outline" disabled={busy || !comment.trim()} onClick={() => void decide("rejetee")}><X className="size-4" />Refuser {v}</Button></div> : <span className={pending.includes(v) ? "text-warning-foreground" : "text-success"}>{pending.includes(v) ? "En attente" : "Validée"}</span>}
      </li>;
    })}</ul>
    <Input aria-label="Motif de la décision d'autorisation" placeholder="Motif de décision (obligatoire en cas de refus)" value={comment} onChange={(e) => setComment(e.target.value)} className="mt-3" />
  </section>;
}