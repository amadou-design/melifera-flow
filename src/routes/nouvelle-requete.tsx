import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Check, Paperclip } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";

import { DocumentComposer, type DocumentInput } from "@/components/melifera/DocumentComposer";
import { validateSubmission } from "@/lib/melifera/procedure-rules";
import { AppShell } from "@/components/melifera/AppShell";
import { RequireRole } from "@/components/melifera/Guard";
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
import { Textarea } from "@/components/ui/textarea";
import {
  CIRCUIT_IDS,
  CIRCUITS,
  DOCUMENT_CATEGORY_LABEL,
  LIVESTOCK_CATEGORIES,
  suggestCircuit,
  VALIDATOR_LABELS,
  validationRule,
} from "@/lib/melifera/procurement";
import { useMelifera } from "@/lib/melifera/store";
import type { CircuitId, DocumentCategory, Urgency } from "@/lib/melifera/types";
import { CATEGORIES, URGENCY_LABELS, formatAmount } from "@/lib/melifera/workflow";

import { cn } from "@/lib/utils";

export const Route = createFileRoute("/nouvelle-requete")({
  head: () => ({
    meta: [
      { title: "Nouvelle requête — MELIFERA Requêtes" },
      {
        name: "description",
        content:
          "Création guidée d'une requête MELIFERA : identification, besoin, spécifications, budget, pièces jointes et récapitulatif.",
      },
      { property: "og:title", content: "Nouvelle requête — MELIFERA Requêtes" },
      {
        property: "og:description",
        content: "Formulaire en 6 étapes pour soumettre une requête interne.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <RequireRole path="/nouvelle-requete">
      <NewRequestPage />
    </RequireRole>
  ),
});

const STEPS = [
  "Identification",
  "Classification de l'achat",
  "Besoin et justification",
  "Spécifications",
  "Budget et financement",
  "Pièces jointes",
  "Récapitulatif",
];

function NewRequestPage() {
  const { businessUnits, createRequest, currentUser, settings } = useMelifera();
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [files, setFiles] = useState<DocumentInput[]>([]);

  const [form, setForm] = useState({
    // Aucun rattachement BU présélectionné : le choix doit être explicite.
    businessUnitId: "",
    department: "",
    project: "",
    category: CATEGORIES[1] as string,
    urgency: "normale" as Urgency,
    subject: "",
    context: "",
    objective: "",
    expectedResults: "",
    beneficiaries: "",
    specifications: "",
    quantity: "",
    location: "",
    desiredDeadline: "",
    amountHT: "",
    amountTTC: "",
    vatRate: "18",
    budgetLine: "",
    fundingSource: "",
    budgetAvailable: "inconnu",
    risks: "",
    // Classification achats
    circuitOverride: "" as "" | CircuitId,
    opexCategory: "",
    natureBesoin: "",
    unitPrice: "",
    supplier: "",
    costCenter: "",
    // Urgence / dérogation
    urgenceActive: false,
    urgenceMotif: "",
    urgenceRisque: "",
    urgenceJustificatif: "",
    urgenceAutorite: "",
    // Bétail
    animalCount: "",
    weight: "",
    healthStatus: "",
    pricePerHead: "",
    pricePerKg: "",
    origin: "",
    sanitaryDocuments: "",
  });

  const set = (k: keyof typeof form, v: string | boolean) =>
    setForm((f) => ({ ...f, [k]: v }) as typeof form);

  const ht = form.amountHT ? Number(form.amountHT) : null;
  const ttc = form.amountTTC ? Number(form.amountTTC) : ht !== null ? Math.round(ht * (1 + Number(form.vatRate || 0) / 100)) : null;

  const suggested = suggestCircuit({
    urgence: form.urgenceActive,
    opexCategory: form.opexCategory,
    category: form.category,
    amount: ttc ?? ht,
    settings,
  });
  const circuit: CircuitId = form.urgenceActive ? "urgence" : form.circuitOverride || suggested;
  const rule = validationRule(settings, {
    amountHT: ht,
    amountTTC: ttc,
    circuit,
    ...(form.urgenceActive
      ? {
          urgence: {
            active: true,
            motif: form.urgenceMotif,
            risque: form.urgenceRisque,
            justificatif: form.urgenceJustificatif,
            autorite: form.urgenceAutorite,
          },
        }
      : {}),
  });
  const isLivestock = LIVESTOCK_CATEGORIES.includes(form.opexCategory);

  const canContinue = () => {
    if (step === 0) return form.subject.trim().length > 3 && Boolean(form.businessUnitId);
    if (step === 1) {
      if (form.urgenceActive) {
        return Boolean(
          form.urgenceMotif.trim() &&
            form.urgenceRisque.trim() &&
            form.urgenceJustificatif.trim() &&
            form.urgenceAutorite.trim(),
        );
      }
      return true;
    }
    if (step === 2) return form.context.trim().length > 3 && form.objective.trim().length > 3;
    return true;
  };

  const [submitting, setSubmitting] = useState(false);
  const submit = async (asDraft = false) => {
    if (submitting) return;
    if (!form.businessUnitId) {
      toast.error("Sélectionnez la Business Unit de rattachement.");
      return;
    }
    if (!asDraft && form.urgenceActive && !form.urgenceMotif.trim()) {
      toast.error("Une urgence exige un motif, un risque, un justificatif et l'autorité.");
      return;
    }
    const payload = {
      status: asDraft ? "brouillon" as const : "soumise" as const,
      businessUnitId: form.businessUnitId,
      department: form.department,
      project: form.project,
      category: form.category,
      urgency: form.urgency,
      subject: form.subject,
      context: form.context,
      objective: form.objective,
      expectedResults: form.expectedResults,
      beneficiaries: form.beneficiaries,
      specifications: form.specifications,
      quantity: form.quantity,
      location: form.location,
      desiredDeadline: form.desiredDeadline,
      amountHT: ht,
      vatRate: form.vatRate ? Number(form.vatRate) : null,
      amountTTC: ttc,
      budgetLine: form.budgetLine,
      fundingSource: form.fundingSource,
      budgetAvailable:
        form.budgetAvailable === "inconnu" ? null : form.budgetAvailable === "oui",
      risks: form.risks,
      circuit,
      opexCategory: form.opexCategory,
      natureBesoin: form.natureBesoin,
      unitPrice: form.unitPrice ? Number(form.unitPrice) : null,
      supplier: form.supplier,
      costCenter: form.costCenter,
      ...(isLivestock
        ? {
            livestock: {
              animalCount: form.animalCount,
              weight: form.weight,
              healthStatus: form.healthStatus,
              pricePerHead: form.pricePerHead,
              pricePerKg: form.pricePerKg,
              origin: form.origin,
              sanitaryDocuments: form.sanitaryDocuments,
            },
          }
        : {}),
      ...(form.urgenceActive
        ? {
            urgence: {
              active: true,
              motif: form.urgenceMotif,
              risque: form.urgenceRisque,
              justificatif: form.urgenceJustificatif,
              autorite: form.urgenceAutorite,
              regularisedAt: null,
            },
          }
        : {}),
      documents: files.map((f, i) => ({
        id: `nd-${i}`,
        name: f.name,
        type: f.category,
        category: f.category,
        date: new Date().toISOString(),
        author: currentUser?.name ?? "Démonstration",
        ...(f.dataUrl ? { dataUrl: f.dataUrl } : {}),
        version: f.version || "1",
        comment: f.comment || "",
        ...(f.projectStepKey ? { projectStepKey: f.projectStepKey } : {}),
      })),
    };
    const invalid = validateSubmission(payload);
    if (invalid) { toast.error(invalid); return; }
    setSubmitting(true);
    const created = await createRequest(payload);
    setSubmitting(false);
    if (!created) {
      toast.error(
        "Création refusée : seul un Responsable de BU peut soumettre une requête, ou l'enregistrement a échoué.",
      );
      return;
    }
    toast.success(
      asDraft ? `Brouillon ${created.reference} enregistré` : `Requête ${created.reference} soumise — en attente de validation administrative`,
    );
    navigate({ to: "/requetes/$id", params: { id: created.id } });
  };


  return (
    <AppShell
      title="Nouvelle requête"
      subtitle="Renseignez les informations étape par étape. La requête est soumise uniquement à la dernière étape."
    >
      <ol className="flex flex-wrap gap-2">
        {STEPS.map((s, i) => (
          <li key={s}>
            <Button
              variant="outline"
              type="button"
              onClick={() => i <= step && setStep(i)}
              className={cn(
                "flex items-center gap-2 rounded-sm border px-3 py-2 text-xs font-medium transition-colors",
                i === step
                  ? "border-primary bg-primary text-primary-foreground"
                  : i < step
                    ? "border-border bg-card text-foreground"
                    : "border-border bg-card text-muted-foreground",
              )}
            >
              {i < step ? <Check className="size-3.5" /> : <span>{i + 1}.</span>}
              {s}
            </Button>
          </li>
        ))}
      </ol>

      <section className="mt-6 rounded-md border border-border bg-card p-6">
        {step === 0 ? (
          <div className="grid gap-5 md:grid-cols-2">
            <FieldText label="Objet de la requête" value={form.subject} onChange={(v) => set("subject", v)} className="md:col-span-2" />
            <div>
              <FieldSelect
                label="Business Unit"
                value={form.businessUnitId}
                onChange={(v) => set("businessUnitId", v)}
                placeholder="Choisir une Business Unit"
                options={businessUnits.map((b) => ({ value: b.id, label: `${b.code} — ${b.name}` }))}
              />
              <p className="mt-1.5 text-xs text-muted-foreground">
                Rattachement à confirmer par MELIFERA — sélectionnez explicitement la BU concernée.
              </p>
            </div>
            <FieldText label="Département bénéficiaire" value={form.department} onChange={(v) => set("department", v)} />
            <FieldText label="Projet de rattachement" value={form.project} onChange={(v) => set("project", v)} />
            <FieldSelect
              label="Catégorie"
              value={form.category}
              onChange={(v) => set("category", v)}
              options={CATEGORIES.map((c) => ({ value: c, label: c }))}
            />
            <FieldSelect
              label="Urgence"
              value={form.urgency}
              onChange={(v) => set("urgency", v)}
              options={Object.entries(URGENCY_LABELS).map(([value, label]) => ({ value, label }))}
            />
          </div>
        ) : null}

        {step === 1 ? (
          <div className="grid gap-5 md:grid-cols-2">
            <div className="md:col-span-2 rounded-sm border border-primary/30 bg-secondary/50 px-4 py-3 text-sm">
              <p>
                Circuit proposé automatiquement :{" "}
                <strong>{CIRCUITS[suggested].label}</strong>
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {CIRCUITS[circuit].description} — Validation attendue de :{" "}
                {rule.validators.map((v) => VALIDATOR_LABELS[v]).join(" + ")} · délai indicatif{" "}
                {rule.targetDays} jour(s). Le circuit reste confirmable par un Administrateur.
              </p>
            </div>
            <FieldSelect
              label="Circuit (corriger si nécessaire)"
              value={form.circuitOverride || suggested}
              onChange={(v) => { set("circuitOverride", v); set("urgenceActive", v === "urgence"); }}
              options={CIRCUIT_IDS.map((c) => ({ value: c, label: CIRCUITS[c].label }))}
            />
            {circuit === "opex" ? <>
            <FieldSelect
              label="Catégorie OPEX"
              value={form.opexCategory}
              onChange={(v) => set("opexCategory", v)}
              placeholder="Choisir une catégorie"
              options={settings.opexCategories.map((c) => ({ value: c, label: c }))}
            />
            <FieldText label="Nature du besoin" value={form.natureBesoin} onChange={(v) => set("natureBesoin", v)} className="md:col-span-2" />
            <FieldText label="Prix unitaire estimatif (FCFA)" value={form.unitPrice} onChange={(v) => set("unitPrice", v.replace(/\D/g, ""))} />
            <FieldText label="Fournisseur proposé (si connu)" value={form.supplier} onChange={(v) => set("supplier", v)} />
            <FieldText label="Centre de coût" value={form.costCenter} onChange={(v) => set("costCenter", v)} />
            </> : null}

            {isLivestock ? (
              <div className="md:col-span-2 grid gap-5 rounded-sm border border-border p-4 md:grid-cols-2">
                <p className="md:col-span-2 text-sm font-medium">Achat d'animaux</p>
                <FieldText label="Nombre d'animaux" value={form.animalCount} onChange={(v) => set("animalCount", v)} />
                <FieldText label="Poids estimé / réel" value={form.weight} onChange={(v) => set("weight", v)} />
                <FieldText label="État sanitaire" value={form.healthStatus} onChange={(v) => set("healthStatus", v)} />
                <FieldText label="Prix par tête" value={form.pricePerHead} onChange={(v) => set("pricePerHead", v)} />
                <FieldText label="Prix au kg" value={form.pricePerKg} onChange={(v) => set("pricePerKg", v)} />
                <FieldText label="Origine" value={form.origin} onChange={(v) => set("origin", v)} />
                <FieldText label="Documents sanitaires" value={form.sanitaryDocuments} onChange={(v) => set("sanitaryDocuments", v)} className="md:col-span-2" />
              </div>
            ) : null}

            <div className="md:col-span-2 rounded-sm border border-border p-4">
              <label className="flex items-center gap-3 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={form.urgenceActive}
                  onChange={(e) => set("urgenceActive", e.target.checked)}
                  className="size-4 accent-[color:var(--primary)]"
                />
                Urgence / Dérogation (accident, grosse panne, risque immédiat)
              </label>
              {form.urgenceActive ? (
                <div className="mt-4 grid gap-5 md:grid-cols-2">
                  <FieldArea label="Motif de l'urgence" value={form.urgenceMotif} onChange={(v) => set("urgenceMotif", v)} />
                  <FieldArea label="Risque si non traité" value={form.urgenceRisque} onChange={(v) => set("urgenceRisque", v)} />
                  <FieldText label="Justificatif (référence de la pièce)" value={form.urgenceJustificatif} onChange={(v) => set("urgenceJustificatif", v)} />
                  <FieldText label="Autorité ayant autorisé" value={form.urgenceAutorite} onChange={(v) => set("urgenceAutorite", v)} />
                  <p className="md:col-span-2 text-xs text-muted-foreground">
                    Circuit express {rule.validators.map((v) => VALIDATOR_LABELS[v]).join(" + ")} —
                    régularisation documentaire attendue sous {settings.urgencyRegularisationHours} h.
                  </p>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}

        {step === 2 ? (
          <div className="grid gap-5">
            <FieldArea label="Contexte" value={form.context} onChange={(v) => set("context", v)} />
            <FieldArea label="Objectif" value={form.objective} onChange={(v) => set("objective", v)} />
            <FieldArea label="Résultats attendus" value={form.expectedResults} onChange={(v) => set("expectedResults", v)} />
            <FieldText label="Bénéficiaires" value={form.beneficiaries} onChange={(v) => set("beneficiaries", v)} />
          </div>
        ) : null}

        {step === 3 ? (
          <div className="grid gap-5 md:grid-cols-2">
            <FieldArea label="Spécifications / caractéristiques" value={form.specifications} onChange={(v) => set("specifications", v)} className="md:col-span-2" />
            <FieldText label="Quantité" value={form.quantity} onChange={(v) => set("quantity", v)} />
            <FieldText label="Lieu" value={form.location} onChange={(v) => set("location", v)} />
            <FieldText label="Date souhaitée" type="date" value={form.desiredDeadline.slice(0, 10)} onChange={(v) => set("desiredDeadline", v ? new Date(v).toISOString() : "")} />
            <FieldArea label="Risques identifiés" value={form.risks} onChange={(v) => set("risks", v)} className="md:col-span-2" />
          </div>
        ) : null}

        {step === 4 ? (
          <div className="grid gap-5 md:grid-cols-2">
            <FieldText label="Montant HT" value={form.amountHT} onChange={(v) => set("amountHT", v.replace(/\D/g, ""))} />
            <FieldText label="Montant TTC (saisie directe, FCFA)" value={form.amountTTC} onChange={(v) => set("amountTTC", v.replace(/\D/g, ""))} />
            <FieldText label="Taux de TVA (%)" value={form.vatRate} onChange={(v) => set("vatRate", v.replace(/\D/g, ""))} />
            <div className="md:col-span-2 rounded-sm border border-border bg-secondary/50 px-4 py-3 text-sm">
              Montant TTC calculé : <strong>{ttc === null ? "Donnée manquante" : formatAmount(ttc)}</strong>
              <p className="mt-1 text-xs text-muted-foreground">
                Validation requise : {rule.validators.map((v) => VALIDATOR_LABELS[v]).join(" + ")} ·
                délai indicatif {rule.targetDays} jour(s).
              </p>
            </div>
            <FieldText label="Ligne budgétaire" value={form.budgetLine} onChange={(v) => set("budgetLine", v)} />
            <FieldText label="Source de financement" value={form.fundingSource} onChange={(v) => set("fundingSource", v)} />
            <FieldSelect
              label="Budget disponible"
              value={form.budgetAvailable}
              onChange={(v) => set("budgetAvailable", v)}
              options={[
                { value: "inconnu", label: "Non confirmé" },
                { value: "oui", label: "Oui" },
                { value: "non", label: "Non" },
              ]}
            />
          </div>
        ) : null}

        {step === 5 ? (
          <div>
            <DocumentComposer project={circuit === "projet"} onAdd={async (doc) => { setFiles((prev) => [...prev, doc]); return true; }} />
            <ul className="mt-4 space-y-2 text-sm">
              {files.map((f) => (
                <li key={`${f.name}-${files.indexOf(f)}`} className="flex items-center gap-2 rounded-sm border border-border px-3 py-2">
                  <Paperclip className="size-4 text-muted-foreground" /> {f.name}
                  <span className="ml-auto text-xs text-muted-foreground">
                    {DOCUMENT_CATEGORY_LABEL[f.category]}
                  </span>
                </li>
              ))}
              {files.length === 0 ? (
                <li className="text-sm text-muted-foreground">Aucune pièce jointe.</li>
              ) : null}
            </ul>
          </div>
        ) : null}

        {step === 6 ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <Recap label="Objet" value={form.subject || "—"} className="sm:col-span-2" />
            <Recap label="Business Unit" value={businessUnits.find((b) => b.id === form.businessUnitId)?.name ?? "—"} />
            <Recap label="Circuit" value={CIRCUITS[circuit].label} />
            <Recap label="Catégorie OPEX" value={form.opexCategory || "Non renseignée"} />
            <Recap label="Urgence / dérogation" value={form.urgenceActive ? "Oui" : "Non"} />
            <Recap label="Montant TTC" value={ttc === null ? "Donnée manquante" : formatAmount(ttc)} />
            <Recap
              label="Validation attendue de"
              value={rule.validators.map((v) => VALIDATOR_LABELS[v]).join(" + ")}
            />
            <Recap label="Délai indicatif" value={`${rule.targetDays} jour(s)`} />
            <Recap label="Ligne budgétaire" value={form.budgetLine || "Non renseignée"} />
            <Recap
              label="Pièces jointes"
              value={files.length ? files.map((f) => f.name).join(", ") : "Aucune"}
              className="sm:col-span-2"
            />
            <p className="sm:col-span-2 text-xs text-muted-foreground">
              À la soumission, la requête prend le statut « Soumise », devient visible par tous les
              administrateurs et une entrée est ajoutée au journal d'audit.
            </p>
          </div>
        ) : null}


        <div className="mt-5"><Button variant="outline" disabled={submitting || !form.businessUnitId || !form.subject.trim()} onClick={() => void submit(true)}>Enregistrer un brouillon</Button></div>
        <div className="mt-8 flex justify-between border-t border-border pt-5">
          <Button variant="outline" disabled={step === 0} onClick={() => setStep((s) => s - 1)}>
            Précédent
          </Button>
          {step < STEPS.length - 1 ? (
            <Button
              onClick={() => {
                if (!canContinue()) {
                  toast.error("Complétez les champs obligatoires de cette étape.");
                  return;
                }
                setStep((s) => s + 1);
              }}
            >
              Continuer
            </Button>
          ) : (
            <Button onClick={() => void submit()} disabled={submitting}>{submitting ? "Enregistrement…" : "Soumettre la requête"}</Button>
          )}
        </div>
      </section>
    </AppShell>
  );
}

function FieldText({
  label,
  value,
  onChange,
  className,
  type = "text",
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  className?: string;
  type?: string;
}) {
  const id = useId();
  return (
    <div className={className}>
      <Label htmlFor={id} className="text-xs text-muted-foreground">{label}</Label>
      <Input id={id} className="mt-1.5" type={type} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

function FieldArea({
  label,
  value,
  onChange,
  className,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={className}>
      <Label htmlFor={id} className="text-xs text-muted-foreground">{label}</Label>
      <Textarea id={id} className="mt-1.5" rows={3} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

function FieldSelect({
  label,
  value,
  onChange,
  options,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  placeholder?: string;
}) {
  const id = useId();
  return (
    <div>
      <Label htmlFor={id} className="text-xs text-muted-foreground">{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id} className="mt-1.5">
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function Recap({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <div className={cn("rounded-sm border border-border px-4 py-3", className)}>
      <p className="text-xs tracking-wide text-muted-foreground uppercase">{label}</p>
      <p className="mt-1 text-sm">{value}</p>
    </div>
  );
}
