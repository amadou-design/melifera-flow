import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

/** Structured, stage-specific fields; stored with the stage and audited on save. */
export const PROJECT_DOSSIER_FIELDS: Record<number, { key: string; label: string; type?: "date" | "number" | "yesno" }[]> = {
  1: [{ key: "need", label: "Expression du besoin" }],
  2: [{ key: "study", label: "Étude du projet" }, { key: "approval", label: "Validation du projet" }],
  3: [{ key: "budget", label: "Autorisation budgétaire / référence" }],
  4: [{ key: "specification", label: "Cahier des charges" }, { key: "technical", label: "Spécifications techniques" }, { key: "administrative", label: "Conditions administratives" }, { key: "financial", label: "Conditions financières" }, { key: "criteria", label: "Critères d'évaluation" }, { key: "contractTemplate", label: "Modèle de contrat" }],
  5: [{ key: "procedure", label: "Appel d'offres / manifestation d'intérêt / consultation restreinte" }, { key: "deadline", label: "Date limite de remise", type: "date" }],
  6: [{ key: "supplier", label: "Fournisseur" }, { key: "offer", label: "Offre reçue / référence" }, { key: "admissible", label: "Recevable", type: "yesno" }, { key: "rejection", label: "Motif de rejet" }],
  7: [{ key: "opening", label: "Procès-verbal de dépouillement" }],
  8: [{ key: "administrativeCriteria", label: "Critères administratifs" }, { key: "technicalCriteria", label: "Critères techniques" }, { key: "experience", label: "Expérience" }, { key: "financialCriteria", label: "Critères financiers" }, { key: "delays", label: "Délais" }, { key: "report", label: "Rapport d'évaluation" }],
  9: [{ key: "first", label: "Fournisseur classé 1er" }, { key: "second", label: "Fournisseur classé 2e" }],
  10: [{ key: "approval", label: "Approbation de l'adjudication" }, { key: "selectedSupplier", label: "Fournisseur retenu" }, { key: "awardAmount", label: "Montant de l'adjudication", type: "number" }, { key: "notification", label: "Notification" }],
  11: [{ key: "contract", label: "Contrat" }, { key: "purchaseOrder", label: "Bon de commande" }, { key: "serviceOrder", label: "Ordre de service" }, { key: "bidBond", label: "Caution de soumission" }, { key: "performanceBond", label: "Caution de bonne exécution" }, { key: "insurance", label: "Assurance" }],
  12: [{ key: "advance", label: "Avance de démarrage", type: "number" }, { key: "advancePercent", label: "Pourcentage de l'avance", type: "number" }],
  13: [{ key: "schedule", label: "Planning" }, { key: "quality", label: "Qualité" }, { key: "cost", label: "Coût" }, { key: "delays", label: "Délais d'exécution" }, { key: "reports", label: "Rapports hebdomadaires / mensuels" }, { key: "correctiveAction", label: "Action corrective" }, { key: "attachments", label: "Attachements" }, { key: "statements", label: "Décomptes / situations validées" }],
  14: [{ key: "evaluation", label: "Évaluation en cours d'exécution" }],
  15: [{ key: "compliance", label: "Conformité", type: "yesno" }, { key: "tests", label: "Essais et fonctionnement" }, { key: "reservations", label: "Réserves" }, { key: "minutes", label: "PV de réception provisoire" }, { key: "retention", label: "Retenue de garantie" }],
  16: [{ key: "duration", label: "Durée de garantie" }, { key: "reservations", label: "Réserves pendant garantie" }, { key: "corrections", label: "Corrections / réparations" }],
  17: [{ key: "cleared", label: "Réserves levées", type: "yesno" }, { key: "minutes", label: "PV de réception définitive" }],
  18: [{ key: "bondRelease", label: "Mainlevée caution bonne exécution" }, { key: "refund", label: "Remboursement retenue de garantie" }, { key: "archive", label: "Archivage du dossier" }],
};

export function ProjectDossierFields({ step, details, onChange, readOnly }: { step: number; details: Record<string, string>; onChange: (details: Record<string, string>) => void; readOnly: boolean }) {
  return <div className="grid gap-3 sm:col-span-2 sm:grid-cols-2">{(PROJECT_DOSSIER_FIELDS[step] ?? []).map((field) => {
    const id = `project-${step}-${field.key}`;
    const value = details[field.key] ?? "";
    const set = (value: string) => onChange({ ...details, [field.key]: value });
    return <div key={field.key}><Label htmlFor={id} className="text-xs text-muted-foreground">{field.label}</Label>{field.type === "yesno" ? <Select value={value || "inconnu"} disabled={readOnly} onValueChange={set}><SelectTrigger id={id}><SelectValue /></SelectTrigger><SelectContent><SelectItem value="inconnu">Non confirmé</SelectItem><SelectItem value="oui">Oui</SelectItem><SelectItem value="non">Non</SelectItem></SelectContent></Select> : field.type ? <Input id={id} type={field.type} value={value} disabled={readOnly} onChange={(e) => set(e.target.value)} /> : <Textarea id={id} rows={2} value={value} disabled={readOnly} onChange={(e) => set(e.target.value)} />}</div>;
  })}</div>;
}