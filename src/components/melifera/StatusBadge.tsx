import { cn } from "@/lib/utils";
import type { StatusId, Urgency } from "@/lib/melifera/types";
import { PHASES, STATUS_MAP, URGENCY_LABELS } from "@/lib/melifera/workflow";

const toneClasses: Record<string, string> = {
  neutre: "bg-muted text-muted-foreground border-border",
  encours: "bg-secondary text-secondary-foreground border-primary/20",
  attention: "bg-warning/15 text-warning-foreground border-warning/40",
  succes: "bg-success/12 text-success border-success/30",
  critique: "bg-destructive/10 text-destructive border-destructive/30",
};

export function StatusBadge({ status, className }: { status: StatusId; className?: string }) {
  const def = STATUS_MAP[status];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap",
        toneClasses[def.tone],
        className,
      )}
    >
      <span className="size-1.5 rounded-full bg-current opacity-70" />
      {def.label}
    </span>
  );
}

export function PhaseTag({ phase, className }: { phase: 1 | 2 | 3 | 4 | 5; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-sm border border-border bg-card px-2 py-0.5 text-[11px] font-medium tracking-wide text-muted-foreground uppercase",
        className,
      )}
    >
      P{phase} · {PHASES[phase].short}
    </span>
  );
}

export function UrgencyTag({ urgency }: { urgency: Urgency }) {
  const cls =
    urgency === "critique"
      ? "border-destructive/40 text-destructive bg-destructive/8"
      : urgency === "elevee"
        ? "border-gold/50 text-gold-foreground bg-gold/15"
        : "border-border text-muted-foreground bg-card";
  return (
    <span className={cn("inline-flex rounded-sm border px-2 py-0.5 text-[11px] font-medium", cls)}>
      {URGENCY_LABELS[urgency]}
    </span>
  );
}

export function AlertTag({ label, tone = "danger" }: { label: string; tone?: "danger" | "warn" }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-sm px-2 py-0.5 text-[11px] font-semibold",
        tone === "danger"
          ? "bg-destructive/12 text-destructive"
          : "bg-warning/20 text-warning-foreground",
      )}
    >
      {label}
    </span>
  );
}
