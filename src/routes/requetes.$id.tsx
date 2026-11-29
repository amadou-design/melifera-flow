import { createFileRoute, Link, useNavigate, useParams } from "@tanstack/react-router";
import { ArrowLeft, Paperclip, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { AuthorityApprovals } from "@/components/melifera/AuthorityApprovals";
import { DocumentComposer } from "@/components/melifera/DocumentComposer";
import { ProjectDossierFields } from "@/components/melifera/ProjectDossierFields";
import { nextStatuses } from "@/lib/melifera/procedure-rules";
import { AppShell } from "@/components/melifera/AppShell";
import { AccessDenied, RequireUser } from "@/components/melifera/Guard";
import { AlertTag, PhaseTag, StatusBadge, UrgencyTag } from "@/components/melifera/StatusBadge";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
  canAdminister,
  canCancelRequest,
  canDeleteRequest,
  canEditOpinions,
  canReviewFinance,
  canViewRequest,
  homePathForRole,
} from "@/lib/melifera/permissions";
import {
  canClose,
  canMarkPayment,
  CIRCUIT_IDS,
  CIRCUITS,
  DOCUMENT_CATEGORIES,
  DOCUMENT_CATEGORY_LABEL,
  PROJECT_STEP_LABEL,
  PROJECT_STEP_STATUS_LABEL,
  PROJECT_STEPS,
  urgencyRegularisationOverdue,
  VALIDATOR_LABELS,
  validationRule,
} from "@/lib/melifera/procurement";
import { useMelifera } from "@/lib/melifera/store";
import type {
  CircuitId,
  DocumentCategory,
  FinanceOpinionValue,
  OpinionValue,
  ProjectStepStatus,
  ServiceId,
  StatusId,
} from "@/lib/melifera/types";
import {
  OPINION_LABELS,
  PHASES,
  SERVICES,
  STATUS_MAP,
  ageInStatus,
  formatAmount,
  formatDate,
  formatDateTime,
  isBlocked,
  isOverdue,
} from "@/lib/melifera/workflow";


export const Route = createFileRoute("/requetes/$id")({
  head: () => ({
    meta: [
      { title: "Fiche requête — MELIFERA Requêtes" },
      {
        name: "description",
        content:
          "Détail d'une requête MELIFERA : frise des étapes, action en cours, avis des services, documents et journal d'audit.",
      },
      { property: "og:title", content: "Fiche requête — MELIFERA Requêtes" },
      {
        property: "og:description",
        content: "Statut, responsable, prochaine action et historique complet d'une requête.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <RequireUser>
      <RequestDetailPage />
    </RequireUser>
  ),
});

type ActionKind =
  | "complement"
  | "affecter"
  | "approuver"
  | "approuver_conditions"
  | "ajourner"
  | "rejeter"
  | "avancer";

function RequestDetailPage() {
  const { id } = useParams({ from: "/requetes/$id" });
  const {
    getRequest,
    getUser,
    getBusinessUnit,
    users,
    changeStatus,
    assignOwner,
    setOpinion,
    deleteRequest,
    decideValidation,
    settings,
    cancelRequest,
    setCircuit,
    setFinanceReview,
    updateProjectStep,
    addDocument,
    removeDocument,
    amendRequest,
    regulariseUrgency,
    markPaid,
    closeRequest,
    role,
    currentUser,
  } = useMelifera();
  const navigate = useNavigate();
  const request = getRequest(id);
  const [action, setAction] = useState<ActionKind | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelMotif, setCancelMotif] = useState("");
  const [closeJustification, setCloseJustification] = useState("");


  if (!request) {
    return (
      <AppShell title="Requête introuvable">
        <p className="text-sm text-muted-foreground">
          Cette requête n'existe pas ou a été supprimée.
        </p>
        <Button asChild className="mt-4">
          <Link to="/requetes">Retour à la liste</Link>
        </Button>
      </AppShell>
    );
  }

  // Garde d'accès à la fiche : un rôle non habilité ne peut pas ouvrir le dossier,
  // même par URL directe.
  if (!canViewRequest(request, currentUser, role)) {
    return <AccessDenied targetLabel="cette requête" fallback={homePathForRole(role)} />;
  }

  const def = STATUS_MAP[request.status];
  const bu = getBusinessUnit(request.businessUnitId);
  const owner = getUser(request.ownerId);
  const isAdmin = canAdminister(role);
  const canEdit = canEditOpinions(role);
  const canDelete = canDeleteRequest(role) && request.status === "brouillon";
  const canCancel = canCancelRequest(role) && !request.cancelledAt && request.status !== "brouillon";
  const pendingValidation = !request.cancelledAt && request.status !== "brouillon" && request.validationAdministrative === "en_attente";
  const next = nextStatuses(request);
  const editable = !request.cancelledAt && request.status !== "cloturee";
  const circuit: CircuitId = request.circuit ?? "achat_courant";
  const rule = validationRule(settings, request);
  const requiredValidators = request.requiredValidators?.length
    ? request.requiredValidators
    : rule.validators;
  const urgenceOverdue = urgencyRegularisationOverdue(request, settings);
  const paymentCheck = canMarkPayment(request);
  const closureCheck = canClose(
    closeJustification.trim() ? { ...request, closureJustification: closeJustification } : request,
  );
  // Le Responsable de BU peut renvoyer son propre dossier après complément.
  const canResubmit =
    role === "demandeur" &&
    request.requester === currentUser?.name &&
    request.status === "complements_demandes";

  return (
    <AppShell
      title={request.reference}
      subtitle={request.subject}
      actions={
        <Button asChild variant="outline">
          <Link to="/requetes">
            <ArrowLeft className="size-4" /> Retour à la liste
          </Link>
        </Button>
      }
    >
      {request.urgence?.active && !request.urgence.regularisedAt ? (
        <div
          className={`mb-4 rounded-md border px-4 py-3 text-sm ${
            urgenceOverdue
              ? "border-destructive/60 bg-destructive/10 text-destructive"
              : "border-gold/50 bg-gold/10"
          }`}
        >
          <span className="font-semibold">
            {urgenceOverdue
              ? "Urgence non régularisée — délai dépassé"
              : "Urgence en cours de régularisation"}
          </span>{" "}
          — validation a posteriori attendue sous {settings.urgencyRegularisationHours} h
          (autorité : {request.urgence.autorite || "à préciser"}).
          {canReviewFinance(role) ? (
            <Button
              size="sm"
              variant="outline"
              className="ml-3"
              onClick={async () => {
                const res = await regulariseUrgency(request.id);
                if (res.ok) toast.success("Urgence régularisée.");
                else toast.error(res.error ?? "Action refusée.");
              }}
            >
              Valider a posteriori
            </Button>
          ) : null}
        </div>
      ) : null}

      {request.cancelledAt ? (
        <div className="mb-4 rounded-md border border-destructive/50 bg-destructive/5 px-4 py-3 text-sm">
          <span className="font-semibold text-destructive">Requête annulée</span> par{" "}
          {request.cancelledBy} le {formatDate(request.cancelledAt)} — motif :{" "}
          {request.cancelMotif}
        </div>
      ) : null}

      {pendingValidation ? (
        <div className="mb-4 rounded-md border border-gold/50 bg-gold/10 px-4 py-3 text-sm">
          <span className="font-semibold text-primary">Validation administrative en attente</span>{" "}
          — ce dossier figure dans la file commune « À valider » de tous les administrateurs.
        </div>
      ) : request.validatedBy ? (
        <div className="mb-4 rounded-md border border-border bg-secondary/50 px-4 py-3 text-xs text-muted-foreground">
          Décision administrative enregistrée par {request.validatedBy}
          {request.validatedAt ? ` le ${formatDate(request.validatedAt)}` : ""}.
        </div>
      ) : null}

      <section className="rounded-md border border-border bg-card">

        <div className="grid gap-6 px-5 py-5 lg:grid-cols-4">
          <Field label="Business Unit" value={`${bu?.code} — ${bu?.name}`} />
          <Field label="Demandeur" value={request.requester} />
          <Field
            label="Montant TTC"
            value={
              request.amountTTC === null
                ? "Donnée manquante"
                : formatAmount(request.amountTTC, request.currency)
            }
          />
          <div>
            <p className="text-xs tracking-wide text-muted-foreground uppercase">Statut</p>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <StatusBadge status={request.status} />
              <PhaseTag phase={def.phase} />
              <UrgencyTag urgency={request.urgency} />
              <span className="rounded-sm border border-primary/40 bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                {CIRCUITS[circuit].short}
              </span>
              {isOverdue(request) ? <AlertTag label="En retard" /> : null}
              {isBlocked(request) ? <AlertTag label="Bloqué" tone="warn" /> : null}
            </div>
          </div>

        </div>

        {/* Encart Parcours achat : circuit, validateurs requis, échéance. */}
        <div className="grid gap-6 border-t border-border px-5 py-5 lg:grid-cols-4">
          <div>
            <p className="text-xs tracking-wide text-muted-foreground uppercase">Circuit</p>
            {isAdmin ? (
              <Select
                value={circuit}
                onValueChange={async (v) => {
                  const res = await setCircuit(request.id, v as CircuitId);
                  if (res.ok) toast.success("Circuit mis à jour.");
                  else toast.error(res.error ?? "Action refusée.");
                }}
              >
                <SelectTrigger className="mt-1.5">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CIRCUIT_IDS.map((c) => (
                    <SelectItem key={c} value={c}>
                      {CIRCUITS[c].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <p className="mt-1 text-sm">{CIRCUITS[circuit].label}</p>
            )}
            <p className="mt-1 text-xs text-muted-foreground">
              {request.circuitConfirmedBy
                ? `Confirmé par ${request.circuitConfirmedBy}`
                : "Proposition automatique — à confirmer"}
            </p>
          </div>
          <Field
            label="Validation attendue de"
            value={requiredValidators.map((v) => VALIDATOR_LABELS[v]).join(" + ")}
          />
          <Field
            label="Jours dans le statut"
            value={`${ageInStatus(request)} j · ${isOverdue(request) ? "En retard" : "Dans les délais"}`}
          />
          <Field
            label="Catégorie OPEX"
            value={request.opexCategory || "Non renseignée"}
          />
        </div>


        <div className="flex flex-wrap items-start justify-between gap-4 border-t border-border bg-secondary/50 px-5 py-4">
          <div>
            <p className="text-xs font-semibold tracking-wide text-primary uppercase">
              À faire maintenant
            </p>
            <p className="mt-1 text-sm font-medium">{request.nextAction}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Responsable : {owner?.name ?? "à désigner"} · Entrée dans le statut le{" "}
              {formatDate(request.statusSince)} ({ageInStatus(request)} j) · Échéance{" "}
              <span className={isOverdue(request) ? "font-semibold text-destructive" : ""}>
                {formatDate(request.dueDate)}
              </span>
            </p>
          </div>
          {isAdmin && editable ? (
            <div className="flex flex-wrap gap-2">
              {pendingValidation ? (
                <Button
                  size="sm"
                  onClick={async () => {
                    const res = await decideValidation(request.id, "valider");
                    if (res.ok) toast.success("Requête validée pour instruction.");
                    else toast.error(res.error ?? "Action refusée.");
                  }}
                >
                  Valider pour instruction
                </Button>
              ) : null}
              <Button size="sm" variant="outline" onClick={() => setAction("affecter")}>
                Affecter
              </Button>
              <Button size="sm" variant="outline" onClick={() => setAction("complement")}>
                Demander un complément
              </Button>
              <Button size="sm" variant="outline" onClick={() => setAction("approuver_conditions")}>
                Approuver sous conditions
              </Button>
              <Button size="sm" variant="outline" onClick={() => setAction("ajourner")}>
                Ajourner
              </Button>
              <Button size="sm" variant="destructive" onClick={() => setAction("rejeter")}>
                Rejeter
              </Button>
              <Button size="sm" onClick={() => setAction("avancer")} disabled={next.length === 0}>
                Passer à l'étape suivante
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={!paymentCheck.ok || Boolean(request.paidAt)}
                title={paymentCheck.ok ? "" : paymentCheck.reason}
                onClick={async () => {
                  const res = await markPaid(request.id);
                  if (res.ok) toast.success("Paiement enregistré.");
                  else toast.error(res.error ?? "Paiement bloqué.");
                }}
              >
                {request.paidAt ? "Paiement effectué" : "Marquer le paiement effectué"}
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={request.status === "cloturee"}
                onClick={async () => {
                  const res = await closeRequest(request.id, closeJustification);
                  if (res.ok) toast.success("Dossier clôturé.");
                  else toast.error(res.error ?? "Clôture bloquée.");
                }}
              >
                Clôturer le dossier
              </Button>
              {!closureCheck.ok ? (
                <div className="w-full">
                  <Label className="text-xs text-muted-foreground">
                    Justification de clôture (obligatoire sans pièce de réception)
                  </Label>
                  <Input
                    className="mt-1.5"
                    value={closeJustification}
                    onChange={(e) => setCloseJustification(e.target.value)}
                    placeholder="Motif de clôture sans preuve de réception"
                  />
                </div>
              ) : null}
              {!paymentCheck.ok ? (
                <p className="w-full text-xs text-muted-foreground">
                  Paiement bloqué : {paymentCheck.reason}
                </p>
              ) : null}
            </div>

          ) : request.status === "brouillon" && role === "demandeur" ? <Button onClick={async () => { const res = await changeStatus(request.id, "soumise"); if (res.ok) toast.success("Requête soumise."); else toast.error(res.error); }}>Soumettre le brouillon</Button> : canResubmit ? (
            <Button
              size="sm"
              onClick={async () => {
                const res = await changeStatus(request.id, "a_verifier", {
                  label: "Compléments fournis par le demandeur",
                  nextAction: "Vérifier les compléments transmis",
                });
                if (res.ok) toast.success("Dossier renvoyé après complément.");
                else toast.error(res.error ?? "Action refusée pour votre rôle.");
              }}
            >
              Renvoyer après complément
            </Button>
          ) : (
            <p className="max-w-sm text-xs text-muted-foreground">
              Les actions d'administration sont réservées au rôle Administrateur.
            </p>
          )}

        </div>
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-[2fr_1fr]">
        <Tabs defaultValue="synthese" className="min-w-0">
          <TabsList className="h-auto flex flex-wrap justify-start">
            <TabsTrigger value="synthese">Synthèse</TabsTrigger>
            <TabsTrigger value="instruction">Instruction</TabsTrigger>
            <TabsTrigger value="finance">Finance</TabsTrigger>
            {circuit === "projet" ? <TabsTrigger value="projet">Projet</TabsTrigger> : null}
            <TabsTrigger value="documents">Documents</TabsTrigger>
            <TabsTrigger value="historique">Historique</TabsTrigger>
          </TabsList>


          <TabsContent value="synthese">
            {editable && (isAdmin || canResubmit || (role === "demandeur" && request.status === "brouillon")) ? <AmendRequestForm context={request.context} amount={request.amountTTC} onSave={async (context, amount) => { const res = await amendRequest(request.id, { context, amountTTC: amount, amountHT: request.amountHT, vatRate: request.vatRate }); if (res.ok) toast.success("Modifications enregistrées."); else toast.error(res.error); }} /> : null}
            <div className="grid gap-6 rounded-md border border-border bg-card p-5 sm:grid-cols-2">
              <Field label="Date de création" value={formatDate(request.createdAt)} />
              <Field label="Catégorie" value={request.category} />
              <Field label="Département bénéficiaire" value={request.department || "—"} />
              <Field label="Projet de rattachement" value={request.project || "—"} />
              <Field label="Lieu" value={request.location || "—"} />
              <Field label="Délai souhaité" value={formatDate(request.desiredDeadline)} />
              <Field label="Quantité" value={request.quantity || "—"} className="sm:col-span-2" />
              <Field label="Contexte" value={request.context || "—"} className="sm:col-span-2" />
              <Field label="Objectif" value={request.objective || "—"} className="sm:col-span-2" />
              <Field
                label="Résultats attendus"
                value={request.expectedResults || "—"}
                className="sm:col-span-2"
              />
              <Field label="Bénéficiaires" value={request.beneficiaries || "—"} />
              <Field label="Spécifications" value={request.specifications || "—"} />
              <Field
                label="Montant HT"
                value={request.amountHT === null ? "Donnée manquante" : formatAmount(request.amountHT, request.currency)}
              />
              <Field label="TVA" value={request.vatRate === null ? "Donnée manquante" : `${request.vatRate} %`} />
              <Field label="Ligne budgétaire" value={request.budgetLine || "Non renseignée"} />
              <Field
                label="Budget disponible"
                value={
                  request.budgetAvailable === null
                    ? "Non confirmé"
                    : request.budgetAvailable
                      ? "Oui"
                      : "Non"
                }
              />
              <Field label="Source de financement" value={request.fundingSource || "—"} />
              <Field label="Risques" value={request.risks || "—"} />
              {request.decision ? (
                <Field
                  label="Décision"
                  value={`${request.decision}${request.decisionMotif ? ` — ${request.decisionMotif}` : ""}`}
                  className="sm:col-span-2"
                />
              ) : null}
            </div>
          </TabsContent>

          <TabsContent value="instruction">
            <div className="divide-y divide-border rounded-md border border-border bg-card">
              {request.opinions.map((o) => (
                <OpinionBlock
                  key={o.service}
                  service={o.service}
                  value={o.value}
                  comment={o.comment}
                  author={o.author}
                  date={o.date}
                  readOnly={!canEdit || !editable}
                  onSave={async (v, c) => {
                    // Double protection : l'appel est refusé côté magasin d'état si le
                    // rôle actif n'est ni Administrateur ni Validateur.
                    const res = await setOpinion(request.id, o.service, v, c);
                    if (res.ok) toast.success(`Avis ${SERVICES[o.service]} enregistré`);
                    else toast.error(res.error ?? "Enregistrement refusé.");
                  }}

                />
              ))}
            </div>
          </TabsContent>

          <TabsContent value="finance">
            <AuthorityApprovals request={request} />
            <FinanceBlock
              review={request.finance}
              readOnly={!canReviewFinance(role) || !editable}
              onSave={async (r) => {
                const res = await setFinanceReview(request.id, r);
                if (res.ok) toast.success("Contrôles Finance enregistrés.");
                else toast.error(res.error ?? "Enregistrement refusé.");
              }}
            />
          </TabsContent>

          {circuit === "projet" ? (
            <TabsContent value="projet">
              <div className="divide-y divide-border rounded-md border border-border bg-card">
                <p className="px-5 py-3 text-xs text-muted-foreground">
                  Marché structurant — 18 étapes, du besoin à la mainlevée des garanties.
                </p>
                {PROJECT_STEPS.map((s) => {
                  const step = request.projectSteps?.find((p) => p.key === s.key);
                  return (
                    <ProjectStepRow
                      key={s.key}
                      index={s.key}
                      label={s.label}
                      status={step?.status ?? "a_venir"}
                      owner={step?.owner ?? ""}
                      targetDate={step?.targetDate ?? ""}
                      startDate={step?.startDate ?? ""}
                      details={step?.details ?? {}}
                      history={step?.history ?? []}
                      documents={request.documents.filter((d) => d.projectStepKey === s.key)}
                      comment={step?.comment ?? ""}
                      decision={step?.decision ?? ""}
                      readOnly={role === "demandeur" || !editable}
                      onSave={async (patch) => {
                        const res = await updateProjectStep(request.id, s.key, patch);
                        if (res.ok) toast.success(`Étape ${s.key} mise à jour.`);
                        else toast.error(res.error ?? "Action refusée.");
                      }}
                    />
                  );
                })}
              </div>
            </TabsContent>
          ) : null}

          <TabsContent value="documents">
            <div className="overflow-x-auto rounded-md border border-border bg-card">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-secondary/60 text-left text-xs tracking-wide text-muted-foreground uppercase">
                    <th className="px-4 py-3 font-medium">Nom</th>
                    <th className="px-4 py-3 font-medium">Catégorie</th>
                    <th className="px-4 py-3 font-medium">Date</th>
                    <th className="px-4 py-3 font-medium">Auteur</th>
                    <th className="px-4 py-3 font-medium">Version / commentaire</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {request.documents.map((d) => (
                    <tr key={d.id}>
                      <td className="flex items-center gap-2 px-4 py-3">
                        <Paperclip className="size-4 text-muted-foreground" />
                        {d.dataUrl ? <a href={d.dataUrl} download={d.name} className="text-primary underline">{d.name}</a> : d.name}
                        {editable && (isAdmin || currentUser?.name === d.author) ? <Button size="icon" variant="ghost" aria-label={`Retirer ${d.name}`} title="Retirer le document" onClick={async () => { const res = await removeDocument(request.id, d.id); if (res.ok) toast.success("Document retiré et suppression journalisée."); else toast.error(res.error); }}><Trash2 className="size-4" /></Button> : null}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {d.category ? DOCUMENT_CATEGORY_LABEL[d.category] : d.type}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">{formatDate(d.date)}</td>
                      <td className="px-4 py-3 text-muted-foreground">{d.author}</td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {[d.version, d.comment].filter(Boolean).join(" — ") || "—"}
                      </td>
                    </tr>
                  ))}
                  {request.documents.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                        Aucune pièce jointe pour l'instant.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
              {editable ? <DocumentComposer project={circuit === "projet"}
                onAdd={async (doc) => {
                  const res = await addDocument(request.id, doc);
                  if (res.ok) toast.success("Document ajouté.");
                  else toast.error(res.error ?? "Ajout refusé.");
                  return res.ok;
                }}
              /> : null}
            </div>
          </TabsContent>


          <TabsContent value="historique">
            <div className="rounded-md border border-border bg-card">
              <p className="border-b border-border px-5 py-3 text-xs text-muted-foreground">
                Journal d'audit immuable — chaque changement est horodaté et attribué.
              </p>
              <ul className="divide-y divide-border">
                {[...request.audit].reverse().map((a) => (
                  <li key={a.id} className="px-5 py-3 text-sm">
                    <div className="flex flex-wrap items-center gap-x-3">
                      <span className="text-xs text-muted-foreground">{formatDateTime(a.date)}</span>
                      <span className="font-medium">{a.action}</span>
                      <span className="text-xs text-muted-foreground">par {a.author}</span>
                    </div>
                    {a.motif ? (
                      <p className="mt-1 text-xs text-muted-foreground">Motif : {a.motif}</p>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          </TabsContent>
        </Tabs>

        <aside className="rounded-md border border-border bg-card p-5">
          <h2 className="text-sm font-semibold tracking-wide uppercase">Frise des étapes</h2>
          <ol className="mt-4 space-y-0">
            {request.audit
              .filter((a) => a.toStatus)
              .map((a, i, arr) => (
                <li key={a.id} className="relative pb-5 pl-6 last:pb-0">
                  <span
                    className={`absolute top-1 left-0 size-3 rounded-full border-2 ${
                      i === arr.length - 1
                        ? "border-gold bg-gold"
                        : "border-primary bg-card"
                    }`}
                  />
                  {i < arr.length - 1 ? (
                    <span className="absolute top-4 left-[5px] h-full w-px bg-border" />
                  ) : null}
                  <p className="text-sm font-medium">
                    {a.toStatus ? STATUS_MAP[a.toStatus].label : ""}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {formatDateTime(a.date)} · {a.author}
                  </p>
                  {a.toStatus ? (
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {PHASES[STATUS_MAP[a.toStatus].phase].label}
                    </p>
                  ) : null}
                </li>
              ))}
          </ol>
        </aside>
      </div>

      {canCancel ? (
        <section className="mt-6 rounded-md border border-destructive/40 bg-destructive/5 p-5">
          <h2 className="text-sm font-semibold tracking-wide text-destructive uppercase">
            Annulation du dossier
          </h2>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
            <p className="max-w-2xl text-sm text-muted-foreground">
              Une requête déjà soumise ne peut pas être supprimée sans trace. L'annulation exige un
              motif, conserve le dossier et l'inscrit au journal d'audit.
            </p>
            <Button
              variant="destructive"
              onClick={() => {
                setCancelMotif("");
                setCancelOpen(true);
              }}
            >
              Annuler la requête
            </Button>
          </div>
        </section>
      ) : null}

      {canDelete ? (
        <section className="mt-6 rounded-md border border-destructive/40 bg-destructive/5 p-5">
          <h2 className="text-sm font-semibold tracking-wide text-destructive uppercase">
            Zone dangereuse
          </h2>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
            <p className="max-w-2xl text-sm text-muted-foreground">
              Seul un brouillon peut être supprimé. Il s'agit d'une suppression logique : le dossier
              et son journal d'audit restent consultables dans la Corbeille administrateur.
            </p>
            <Button
              variant="destructive"
              onClick={() => {
                setDeleteConfirm("");
                setDeleteOpen(true);
              }}
            >
              <Trash2 className="size-4" /> Supprimer le brouillon
            </Button>
          </div>
        </section>
      ) : null}

      <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Annuler la requête {request.reference} ?</DialogTitle>
            <DialogDescription>
              Le dossier reste consultable et l'annulation est inscrite au journal d'audit.
            </DialogDescription>
          </DialogHeader>
          <div>
            <Label>Motif d'annulation (obligatoire)</Label>
            <Textarea
              className="mt-1.5"
              rows={3}
              value={cancelMotif}
              onChange={(e) => setCancelMotif(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCancelOpen(false)}>
              Fermer
            </Button>
            <Button
              variant="destructive"
              disabled={cancelMotif.trim().length < 5}
              onClick={async () => {
                const res = await cancelRequest(request.id, cancelMotif);
                if (!res.ok) {
                  toast.error(res.error ?? "Annulation refusée.");
                  return;
                }
                setCancelOpen(false);
                toast.success(`Requête ${request.reference} annulée.`);
              }}
            >
              Confirmer l'annulation
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>


      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer la requête {request.reference} ?</AlertDialogTitle>
            <AlertDialogDescription>
              La requête « {request.subject} » sera retirée du tableau de bord, de la liste des
              requêtes et de « Mes actions ». Le journal d'audit est conservé et un administrateur
              pourra la restaurer depuis la Corbeille.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2">
            <Label htmlFor="confirm-ref">
              Saisissez la référence exacte « {request.reference} » pour confirmer
            </Label>
            <Input
              id="confirm-ref"
              value={deleteConfirm}
              onChange={(e) => setDeleteConfirm(e.target.value)}
              placeholder={request.reference}
              autoComplete="off"
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleteConfirm.trim() !== request.reference}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={async () => {
                const res = await deleteRequest(request.id);
                if (!res.ok) {
                  toast.error(res.error ?? "Suppression refusée.");
                  return;
                }
                setDeleteOpen(false);
                toast.success(`Requête ${request.reference} supprimée (corbeille).`);
                navigate({ to: "/requetes" });
              }}
            >
              Confirmer la suppression
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <ActionDialog
        kind={action}
        onClose={() => setAction(null)}
        key={action ?? "closed"}
        nextStatuses={next}
        users={users.map((u) => ({ id: u.id, name: u.name, jobTitle: u.jobTitle }))}
        onSubmit={async (payload) => {
          const notify = (res: { ok: boolean; error?: string }, message: string) =>
            res.ok ? toast.success(message) : toast.error(res.error ?? "Action refusée.");
          if (action === "affecter") {
            notify(
              await assignOwner(request.id, payload.ownerId ?? null),
              "Responsable mis à jour",
            );
          } else if (action === "complement") {
            // Tant que la validation administrative est en attente, la décision
            // passe par la file commune (gestion de la concurrence).
            const res = pendingValidation
              ? await decideValidation(request.id, "complement", payload.motif)
              : await changeStatus(request.id, "complements_demandes", {
                  motif: payload.motif,
                  label: "Compléments demandés",
                });
            notify(res, "Demande de complément enregistrée");
          } else if (action === "rejeter" || action === "ajourner") {
            const res = pendingValidation
              ? await decideValidation(request.id, "rejeter", payload.motif)
              : await changeStatus(request.id, "rejetee_ajournee", {
                  motif: payload.motif,
                  label: action === "rejeter" ? "Requête rejetée" : "Requête ajournée",
                });
            notify(res, action === "rejeter" ? "Requête rejetée" : "Requête ajournée");
          } else if (payload.toStatus) {
            const res = await changeStatus(request.id, payload.toStatus, {
              ...(payload.motif ? { motif: payload.motif } : {}),
              ...(action === "approuver_conditions"
                ? { label: "Approbation sous conditions" }
                : {}),
            });
            notify(res, `Statut mis à jour : ${STATUS_MAP[payload.toStatus].label}`);
          }
          setAction(null);
        }}

      />
    </AppShell>
  );
}

function Field({
  label,
  value,
  className,
}: {
  label: string;
  value: string;
  className?: string;
}) {
  return (
    <div className={className}>
      <p className="text-xs tracking-wide text-muted-foreground uppercase">{label}</p>
      <p className="mt-1 text-sm text-foreground">{value}</p>
    </div>
  );
}

function OpinionBlock({
  service,
  value,
  comment,
  author,
  date,
  readOnly,
  onSave,
}: {
  service: ServiceId;
  value: OpinionValue;
  comment: string;
  author?: string | undefined;
  date?: string | undefined;
  readOnly: boolean;
  onSave: (value: OpinionValue, comment: string) => void;
}) {
  const [v, setV] = useState<OpinionValue>(value);
  const [c, setC] = useState(comment);

  return (
    <div className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{SERVICES[service]}</h3>
        <span className="text-xs text-muted-foreground">
          {author ? `${author} · ${formatDate(date)}` : "Avis non rendu"}
        </span>
      </div>
      {readOnly ? (
        <div className="mt-3 space-y-1">
          <p className="text-sm font-medium">{OPINION_LABELS[value]}</p>
          <p className="text-sm text-muted-foreground">{comment || "Aucun commentaire."}</p>
          <p className="text-xs text-muted-foreground">
            Consultation seule : l'édition des avis est réservée aux rôles Administrateur et
            Validateur.
          </p>
        </div>
      ) : (
      <>
      <div className="mt-3 grid gap-3 sm:grid-cols-[220px_1fr]">
        <Select value={v} onValueChange={(x) => setV(x as OpinionValue)}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(OPINION_LABELS).map(([k, l]) => (
              <SelectItem key={k} value={k}>
                {l}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Textarea
          value={c}
          onChange={(e) => setC(e.target.value)}
          rows={2}
          placeholder="Commentaire de l'avis"
        />
      </div>
      <div className="mt-3 flex justify-end">
        <Button size="sm" variant="outline" onClick={() => onSave(v, c)}>
          Enregistrer l'avis
        </Button>
      </div>
      </>
      )}
    </div>
  );
}

const NO_OWNER = "__none__";

function ActionDialog({
  kind,
  onClose,
  nextStatuses,
  users,
  onSubmit,
}: {
  kind: ActionKind | null;
  onClose: () => void;
  nextStatuses: StatusId[];
  users: { id: string; name: string; jobTitle: string }[];
  onSubmit: (payload: { motif?: string; ownerId?: string; toStatus?: StatusId }) => void;
}) {
  const [motif, setMotif] = useState("");
  const [ownerId, setOwnerId] = useState<string>(NO_OWNER);
  const [toStatus, setToStatus] = useState<StatusId | "">(nextStatuses[0] ?? "");

  const requiresMotif = kind === "complement" || kind === "rejeter" || kind === "ajourner" || kind === "approuver_conditions";
  const titles: Record<ActionKind, string> = {
    complement: "Demander un complément",
    affecter: "Affecter un responsable",
    approuver: "Approuver",
    approuver_conditions: "Approuver sous conditions",
    ajourner: "Ajourner la requête",
    rejeter: "Rejeter la requête",
    avancer: "Passer à l'étape suivante",
  };

  const submit = () => {
    if (requiresMotif && motif.trim().length < 5) {
      toast.error("Un motif est obligatoire pour cette action.");
      return;
    }
    if (kind === "affecter") {
      onSubmit(ownerId === NO_OWNER ? {} : { ownerId });
      return;
    }
    if (kind === "avancer" || kind === "approuver_conditions" || kind === "approuver") {
      if (!toStatus) {
        toast.error("Sélectionnez le statut cible.");
        return;
      }
      onSubmit({ toStatus: toStatus as StatusId, ...(motif ? { motif } : {}) });
      return;
    }
    onSubmit({ motif });
  };

  return (
    <Dialog open={kind !== null} onOpenChange={(o) => (!o ? onClose() : null)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{kind ? titles[kind] : ""}</DialogTitle>
          <DialogDescription>
            Chaque action ajoute une entrée datée au journal d'audit.
          </DialogDescription>
        </DialogHeader>

        {kind === "affecter" ? (
          <div>
            <Label>Responsable</Label>
            <Select value={ownerId} onValueChange={setOwnerId}>
              <SelectTrigger className="mt-1.5">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_OWNER}>Non affecté</SelectItem>
                {users.map((u) => (
                  <SelectItem key={u.id} value={u.id}>
                    {u.name} — {u.jobTitle}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : null}

        {kind === "avancer" || kind === "approuver_conditions" || kind === "approuver" ? (
          <div>
            <Label>Statut cible (validation explicite)</Label>
            <Select value={toStatus} onValueChange={(v) => setToStatus(v as StatusId)}>
              <SelectTrigger className="mt-1.5">
                <SelectValue placeholder="Sélectionner" />
              </SelectTrigger>
              <SelectContent>
                {nextStatuses.map((s) => (
                  <SelectItem key={s} value={s}>
                    {STATUS_MAP[s].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : null}

        {kind !== "affecter" ? (
          <div>
            <Label>
              Motif {requiresMotif ? <span className="text-destructive">(obligatoire)</span> : "(facultatif)"}
            </Label>
            <Textarea
              className="mt-1.5"
              rows={3}
              value={motif}
              onChange={(e) => setMotif(e.target.value)}
              placeholder="Justification de la décision"
            />
          </div>
        ) : null}

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Annuler
          </Button>
          <Button onClick={submit}>Confirmer</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Contrôles Finance structurés : cases à cocher + avis motivé. */
function FinanceBlock({
  review,
  readOnly,
  onSave,
}: {
  review:
    | {
        budgetDisponible: boolean;
        conformiteActivite: boolean;
        absenceDoublon: boolean;
        coherencePrix: boolean;
        engagementsPris: boolean;
        avis: FinanceOpinionValue;
        commentaire: string;
        author?: string | undefined;
        date?: string | undefined;
      }
    | undefined;
  readOnly: boolean;
  onSave: (review: {
    budgetDisponible: boolean;
    conformiteActivite: boolean;
    absenceDoublon: boolean;
    coherencePrix: boolean;
    engagementsPris: boolean;
    avis: FinanceOpinionValue;
    commentaire: string;
  }) => void;
}) {
  const [state, setState] = useState({
    budgetDisponible: review?.budgetDisponible ?? false,
    conformiteActivite: review?.conformiteActivite ?? false,
    absenceDoublon: review?.absenceDoublon ?? false,
    coherencePrix: review?.coherencePrix ?? false,
    engagementsPris: review?.engagementsPris ?? false,
    avis: (review?.avis ?? "en_attente") as FinanceOpinionValue,
    commentaire: review?.commentaire ?? "",
  });

  const checks: { key: keyof typeof state; label: string }[] = [
    { key: "budgetDisponible", label: "Budget / fonds disponible" },
    { key: "conformiteActivite", label: "Conformité avec l'activité" },
    { key: "absenceDoublon", label: "Absence de doublon" },
    { key: "coherencePrix", label: "Cohérence avec les prix du marché" },
    { key: "engagementsPris", label: "Engagements déjà pris pris en compte" },
  ];

  const avisLabels: Record<FinanceOpinionValue, string> = {
    en_attente: "En attente",
    favorable: "Favorable",
    favorable_conditions: "Favorable sous conditions",
    defavorable: "Défavorable",
  };

  return (
    <div className="rounded-md border border-border bg-card p-5">
      <h3 className="text-sm font-semibold">Contrôles Finance</h3>
      <p className="mt-1 text-xs text-muted-foreground">
        {review?.author
          ? `Dernier avis par ${review.author}${review.date ? ` le ${formatDate(review.date)}` : ""}`
          : "Aucun avis financier enregistré."}
      </p>
      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        {checks.map((c) => (
          <label key={c.key} className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              disabled={readOnly}
              checked={Boolean(state[c.key])}
              onChange={(e) => setState((s) => ({ ...s, [c.key]: e.target.checked }))}
              className="size-4"
            />
            {c.label}
          </label>
        ))}
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-[240px_1fr]">
        <Select
          value={state.avis}
          onValueChange={(v) => setState((s) => ({ ...s, avis: v as FinanceOpinionValue }))}
          disabled={readOnly}
        >
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(avisLabels).map(([k, l]) => (
              <SelectItem key={k} value={k}>
                {l}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Textarea
          rows={2}
          disabled={readOnly}
          value={state.commentaire}
          onChange={(e) => setState((s) => ({ ...s, commentaire: e.target.value }))}
          placeholder="Commentaire (obligatoire si avis défavorable ou conditionnel)"
        />
      </div>
      {readOnly ? (
        <p className="mt-3 text-xs text-muted-foreground">
          Consultation seule : les contrôles Finance sont réservés aux administrateurs et
          validateurs.
        </p>
      ) : (
        <div className="mt-3 flex justify-end">
          <Button size="sm" variant="outline" onClick={() => onSave(state)}>
            Enregistrer l'avis financier
          </Button>
        </div>
      )}
    </div>
  );
}

/** Une étape de la timeline Projet (18 étapes). */
function ProjectStepRow({
  index,
  label,
  status,
  owner,
  targetDate,
  startDate,
  details,
  history,
  documents,
  comment,
  decision,
  readOnly,
  onSave,
}: {
  index: number;
  label: string;
  status: ProjectStepStatus;
  owner: string;
  targetDate: string;
  startDate: string;
  details: Record<string, string>;
  history: { date: string; author: string; action: string }[];
  documents: { id: string; name: string; dataUrl?: string | undefined }[];
  comment: string;
  decision: string;
  readOnly: boolean;
  onSave: (patch: {
    status?: ProjectStepStatus;
    owner?: string;
    targetDate?: string | null;
    startDate?: string | null;
    details?: Record<string, string>;
    comment?: string;
    decision?: string;
  }) => void;
}) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState({ status, owner, targetDate: targetDate ?? "", startDate, details, comment, decision });

  return (
    <div className="px-5 py-3">
      <Button
        variant="ghost"
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex h-auto w-full items-start gap-3 whitespace-normal text-left"
      >
        <span className="w-6 text-xs text-muted-foreground">{index}</span>
        <span className="min-w-0 flex-1 break-words text-sm font-medium">{PROJECT_STEP_LABEL[index] ?? label}</span>
        <span className="rounded-sm border border-border px-2 py-0.5 text-xs text-muted-foreground">
          {PROJECT_STEP_STATUS_LABEL[status]}
        </span>
      </Button>
      {open ? (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div>
            <Label className="text-xs text-muted-foreground">Statut</Label>
            <Select
              value={state.status}
              onValueChange={(v) => setState((s) => ({ ...s, status: v as ProjectStepStatus }))}
              disabled={readOnly}
            >
              <SelectTrigger className="mt-1.5">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(PROJECT_STEP_STATUS_LABEL).map(([k, l]) => (
                  <SelectItem key={k} value={k}>
                    {l}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs text-muted-foreground">Responsable</Label>
            <Input
              className="mt-1.5"
              disabled={readOnly}
              value={state.owner}
              onChange={(e) => setState((s) => ({ ...s, owner: e.target.value }))}
            />
          </div>
          <div><Label className="text-xs text-muted-foreground">Date de début</Label><Input aria-label={`Date de début étape ${index}`} type="date" disabled={readOnly} value={state.startDate.slice(0, 10)} onChange={(e) => setState((s) => ({ ...s, startDate: e.target.value }))} /></div>
          <div>
            <Label className="text-xs text-muted-foreground">Date cible</Label>
            <Input
              className="mt-1.5"
              type="date"
              disabled={readOnly}
              value={state.targetDate ? state.targetDate.slice(0, 10) : ""}
              onChange={(e) => setState((s) => ({ ...s, targetDate: e.target.value }))}
            />
          </div>
          <div>
            <Label className="text-xs text-muted-foreground">Décision</Label>
            <Input
              className="mt-1.5"
              disabled={readOnly}
              value={state.decision}
              onChange={(e) => setState((s) => ({ ...s, decision: e.target.value }))}
            />
          </div>
          <div className="sm:col-span-2">
            <Label className="text-xs text-muted-foreground">Commentaire</Label>
            <Textarea
              className="mt-1.5"
              rows={2}
              disabled={readOnly}
              value={state.comment}
              onChange={(e) => setState((s) => ({ ...s, comment: e.target.value }))}
            />
          </div>
          <ProjectDossierFields step={index} details={state.details} onChange={(details) => setState((s) => ({ ...s, details }))} readOnly={readOnly} />
          <div className="sm:col-span-2"><h4 className="text-xs font-semibold">Pièces de cette étape</h4>{documents.length ? documents.map((d) => <p key={d.id} className="text-xs">{d.dataUrl ? <a href={d.dataUrl} download={d.name} className="text-primary underline">{d.name}</a> : d.name}</p>) : <p className="text-xs text-muted-foreground">Aucune pièce associée.</p>}</div>
          <ul className="sm:col-span-2 space-y-1">{history.map((h, i) => <li key={`${h.date}-${i}`} className="text-xs text-muted-foreground">{formatDateTime(h.date)} · {h.author} · {h.action}</li>)}</ul>
          {!readOnly ? (
            <div className="sm:col-span-2 flex justify-end">
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  onSave({
                    status: state.status,
                    owner: state.owner,
                    targetDate: state.targetDate || null,
                    startDate: state.startDate || null,
                    details: state.details,
                    comment: state.comment,
                    decision: state.decision,
                  })
                }
              >
                Enregistrer l'étape
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}


function AmendRequestForm({ context, amount, onSave }: { context: string; amount: number | null; onSave: (context: string, amount: number) => Promise<void> }) {
  const [text, setText] = useState(context);
  const [value, setValue] = useState(amount === null ? "" : String(amount));
  return <div className="mb-4 grid gap-3 border-b border-border pb-4"><Label htmlFor="amend-context">Informations / compléments</Label><Textarea id="amend-context" value={text} onChange={(e) => setText(e.target.value)} /><Label htmlFor="amend-amount">Montant TTC révisé (FCFA)</Label><Input id="amend-amount" type="number" min="0" value={value} onChange={(e) => setValue(e.target.value)} /><div><Button variant="outline" disabled={!value} onClick={() => void onSave(text, Number(value))}>Enregistrer les modifications</Button></div></div>;
}
