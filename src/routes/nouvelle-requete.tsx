import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Check, Paperclip } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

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
import { useMelifera } from "@/lib/melifera/store";
import {
  AVERTISSEMENT_SEUILS,
  FAMILLE_LABELS,
  NATURE_LABELS,
  PARCOURS,
  PARCOURS_LABELS,
  TYPE_URGENCE_LABELS,
} from "@/lib/melifera/procurement";
import type {
  FamilleAchat,
  NatureAchat,
  ParcoursAchat,
  TypeUrgence,
  Urgency,
} from "@/lib/melifera/types";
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
  const { businessUnits, createRequest, currentUser } = useMelifera();
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [files, setFiles] = useState<string[]>([]);

  const [form, setForm] = useState({
    // Aucun rattachement BU présélectionné : le choix doit être explicite.
    businessUnitId: currentUser?.businessUnitId ?? "",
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
    vatRate: "18",
    budgetLine: "",
    fundingSource: "",
    budgetAvailable: "inconnu",
    risks: "",
    // Classification de l'achat (aucun routage automatique par montant).
    natureAchat: "" as "" | NatureAchat,
    familleAchat: "" as "" | FamilleAchat,
    parcoursAchat: "" as "" | ParcoursAchat,
    fournisseur1: "",
    fournisseur2: "",
    fournisseur3: "",
    typeUrgence: "" as "" | TypeUrgence,
    justificationUrgence: "",
    dateAchatUrgent: "",
  });



  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const ht = form.amountHT ? Number(form.amountHT) : null;
  const ttc = ht !== null ? Math.round(ht * (1 + Number(form.vatRate || 0) / 100)) : null;

  const fournisseurs = [form.fournisseur1, form.fournisseur2, form.fournisseur3]
    .map((f) => f.trim())
    .filter(Boolean);

  const classificationComplete = () => {
    if (!form.natureAchat || !form.familleAchat || !form.parcoursAchat) return false;
    if (form.parcoursAchat === "urgence") {
      return Boolean(
        form.typeUrgence && form.justificationUrgence.trim().length > 3 && form.dateAchatUrgent,
      );
    }
    return true;
  };

  const canContinue = () => {
    if (step === 1) return classificationComplete();
    if (step === 0) return form.subject.trim().length > 3 && form.businessUnitId;
    if (step === 2) return form.context.trim().length > 3 && form.objective.trim().length > 3;
    return true;
  };

  const submit = () => {
    if (!form.businessUnitId) {
      toast.error("Sélectionnez la Business Unit de rattachement.");
      return;
    }
    if (!classificationComplete()) {
      toast.error("Complétez l'étape « Classification de l'achat ».");
      setStep(1);
      return;
    }
    const created = createRequest({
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
      natureAchat: form.natureAchat as NatureAchat,
      familleAchat: form.familleAchat as FamilleAchat,
      parcoursAchat: form.parcoursAchat as ParcoursAchat,
      fournisseursConsultes: form.parcoursAchat === "consultation_acceleree" ? fournisseurs : [],
      nombreFournisseurs:
        form.parcoursAchat === "consultation_acceleree" ? fournisseurs.length : null,
      ...(form.parcoursAchat === "urgence"
        ? {
            typeUrgence: form.typeUrgence as TypeUrgence,
            justificationUrgence: form.justificationUrgence,
            dateAchatUrgent: form.dateAchatUrgent,
          }
        : {}),
      documents: files.map((name, i) => ({
        id: `nd-${i}`,
        name,
        type: "Pièce jointe",
        date: new Date().toISOString(),
        author: currentUser?.name ?? "Démonstration",
      })),
    });
    if (!created) {
      toast.error("Création refusée : seul un Responsable de BU peut soumettre une requête.");
      return;
    }
    toast.success(`Requête ${created.reference} soumise`);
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
            <button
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
            </button>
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
          <div className="grid gap-5">
            <div className="rounded-sm border border-border bg-secondary/50 px-4 py-3 text-xs text-muted-foreground">
              {AVERTISSEMENT_SEUILS} Le parcours déclaré ici est confirmé ou corrigé ensuite par un
              Administrateur.
            </div>
            <div className="grid gap-5 md:grid-cols-2">
              <FieldSelect
                label="Nature de l'achat"
                value={form.natureAchat}
                onChange={(v) => set("natureAchat", v)}
                placeholder="Choisir la nature"
                options={Object.entries(NATURE_LABELS).map(([value, label]) => ({ value, label }))}
              />
              <FieldSelect
                label="Famille d'achat"
                value={form.familleAchat}
                onChange={(v) => set("familleAchat", v)}
                placeholder="Choisir la famille"
                options={Object.entries(FAMILLE_LABELS).map(([value, label]) => ({ value, label }))}
              />
            </div>

            <div>
              <Label className="text-xs text-muted-foreground">Parcours d'achat</Label>
              <div className="mt-2 grid gap-3 md:grid-cols-2">
                {PARCOURS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => set("parcoursAchat", p.id)}
                    className={cn(
                      "rounded-sm border px-4 py-3 text-left transition-colors",
                      form.parcoursAchat === p.id
                        ? "border-primary bg-primary/5"
                        : "border-border bg-card hover:border-primary/40",
                    )}
                  >
                    <p className="text-sm font-semibold">{p.label}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{p.usage}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Délai cible : {p.delaiCible} · Seuil : {p.seuil}
                    </p>
                  </button>
                ))}
              </div>
            </div>

            {form.parcoursAchat === "consultation_acceleree" ? (
              <div className="rounded-sm border border-border p-4">
                <p className="text-sm font-semibold">Fournisseurs consultés</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Cible documentaire : 2 à 3 fournisseurs · délai cible 4 à 8 jours.
                </p>
                <div className="mt-3 grid gap-4 md:grid-cols-3">
                  <FieldText label="Fournisseur 1" value={form.fournisseur1} onChange={(v) => set("fournisseur1", v)} />
                  <FieldText label="Fournisseur 2" value={form.fournisseur2} onChange={(v) => set("fournisseur2", v)} />
                  <FieldText label="Fournisseur 3" value={form.fournisseur3} onChange={(v) => set("fournisseur3", v)} />
                </div>
                {fournisseurs.length < 2 ? (
                  <p className="mt-3 text-xs font-medium text-destructive">
                    Moins de 2 fournisseurs renseignés : la cible documentaire de 2 à 3 fournisseurs
                    n'est pas atteinte.
                  </p>
                ) : null}
              </div>
            ) : null}

            {form.parcoursAchat === "urgence" ? (
              <div className="rounded-sm border border-destructive/40 bg-destructive/5 p-4">
                <p className="text-sm font-semibold text-destructive">
                  Procédure d'urgence / gré à gré exceptionnel
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Réservée aux ruptures de chaîne du froid, pannes de biodigesteur, urgences
                  sanitaires ou vétérinaires et motifs exceptionnels documentés. Validation a
                  posteriori sous 72 h (alerte renforcée dès 24 h).
                </p>
                <div className="mt-3 grid gap-4 md:grid-cols-2">
                  <FieldSelect
                    label="Type d'urgence"
                    value={form.typeUrgence}
                    onChange={(v) => set("typeUrgence", v)}
                    placeholder="Choisir le type"
                    options={Object.entries(TYPE_URGENCE_LABELS).map(([value, label]) => ({ value, label }))}
                  />
                  <FieldText
                    label="Date de l'achat urgent"
                    type="date"
                    value={form.dateAchatUrgent.slice(0, 10)}
                    onChange={(v) => set("dateAchatUrgent", v ? new Date(v).toISOString() : "")}
                  />
                  <FieldArea
                    label="Justification de l'urgence"
                    value={form.justificationUrgence}
                    onChange={(v) => set("justificationUrgence", v)}
                    className="md:col-span-2"
                  />
                </div>
              </div>
            ) : null}

            {form.parcoursAchat === "processus_complet" ? (
              <div className="rounded-sm border border-border bg-secondary/50 px-4 py-3 text-xs text-muted-foreground">
                Structure générale existante conservée ; détail des 18 étapes à confirmer.
              </div>
            ) : null}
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
            <FieldText label="Délai souhaité" type="date" value={form.desiredDeadline.slice(0, 10)} onChange={(v) => set("desiredDeadline", v ? new Date(v).toISOString() : "")} />
            <FieldArea label="Risques identifiés" value={form.risks} onChange={(v) => set("risks", v)} className="md:col-span-2" />
          </div>
        ) : null}

        {step === 4 ? (
          <div className="grid gap-5 md:grid-cols-2">
            <FieldText label="Montant HT" value={form.amountHT} onChange={(v) => set("amountHT", v.replace(/\D/g, ""))} />
            <FieldText label="Taux de TVA (%)" value={form.vatRate} onChange={(v) => set("vatRate", v.replace(/\D/g, ""))} />
            <div className="md:col-span-2 rounded-sm border border-border bg-secondary/50 px-4 py-3 text-sm">
              Montant TTC calculé : <strong>{ttc === null ? "Donnée manquante" : formatAmount(ttc)}</strong>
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
            <p className="text-sm text-muted-foreground">
              Les pièces PDF sont des justificatifs attachés à la requête. Dans cette
              démonstration, l'ajout est simulé.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {["Note de besoin.pdf", "Devis fournisseur.pdf", "Fiche technique.pdf"].map((f) => (
                <Button
                  key={f}
                  variant="outline"
                  size="sm"
                  onClick={() => setFiles((prev) => (prev.includes(f) ? prev : [...prev, f]))}
                >
                  <Paperclip className="size-4" /> Joindre {f}
                </Button>
              ))}
            </div>
            <ul className="mt-4 space-y-2 text-sm">
              {files.map((f) => (
                <li key={f} className="flex items-center gap-2 rounded-sm border border-border px-3 py-2">
                  <Paperclip className="size-4 text-muted-foreground" /> {f}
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
            <Recap label="Catégorie" value={form.category} />
            <Recap label="Nature de l'achat" value={form.natureAchat ? NATURE_LABELS[form.natureAchat] : "—"} />
            <Recap label="Famille d'achat" value={form.familleAchat ? FAMILLE_LABELS[form.familleAchat] : "—"} />
            <Recap
              label="Parcours d'achat"
              value={
                form.parcoursAchat
                  ? `${PARCOURS_LABELS[form.parcoursAchat]} — à confirmer par un Administrateur`
                  : "—"
              }
              className="sm:col-span-2"
            />
            <Recap label="Urgence" value={URGENCY_LABELS[form.urgency]} />
            <Recap label="Montant TTC" value={ttc === null ? "Donnée manquante" : formatAmount(ttc)} />
            <Recap label="Ligne budgétaire" value={form.budgetLine || "Non renseignée"} />
            <Recap label="Pièces jointes" value={files.length ? files.join(", ") : "Aucune"} className="sm:col-span-2" />
            <p className="sm:col-span-2 text-xs text-muted-foreground">
              À la soumission, la requête prend le statut « Soumise » et une entrée est ajoutée au
              journal d'audit.
            </p>
          </div>
        ) : null}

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
            <Button onClick={submit}>Soumettre la requête</Button>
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
  return (
    <div className={className}>
      <Label className="text-xs text-muted-foreground">{label}</Label>
      <Input className="mt-1.5" type={type} value={value} onChange={(e) => onChange(e.target.value)} />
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
  return (
    <div className={className}>
      <Label className="text-xs text-muted-foreground">{label}</Label>
      <Textarea className="mt-1.5" rows={3} value={value} onChange={(e) => onChange(e.target.value)} />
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
  return (
    <div>
      <Label className="text-xs text-muted-foreground">{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger className="mt-1.5">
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
