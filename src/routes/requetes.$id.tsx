import { createFileRoute, Link, useNavigate, useParams } from "@tanstack/react-router";
import { ArrowLeft, Paperclip, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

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
  canConfirmParcours,
  canDeleteRequest,
  canEditOpinions,
  canValidateUrgence,
  canViewRequest,
  homePathForRole,
} from "@/lib/melifera/permissions";
import {
  FAMILLE_LABELS,
  NATURE_LABELS,
  PARCOURS,
  PARCOURS_LABELS,
  PARCOURS_MAP,
  TYPE_URGENCE_LABELS,
  VALIDATION_POSTERIORI_LABELS,
  formatCompteARebours,
  isUrgenceAlerteRenforcee,
  isUrgenceAValider,
  nombreFournisseursEffectif,
} from "@/lib/melifera/procurement";
import { useMelifera } from "@/lib/melifera/store";
import type {
  FamilleAchat,
  NatureAchat,
  OpinionValue,
  ParcoursAchat,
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
    setPurchaseRoute,
    setUrgenceValidation,
    deleteRequest,
    role,
    currentUser,
  } = useMelifera();
  const navigate = useNavigate();
  const request = getRequest(id);
  const [action, setAction] = useState<ActionKind | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [parcoursOpen, setParcoursOpen] = useState(false);
  const [urgenceDecision, setUrgenceDecision] = useState<"validee" | "refusee" | null>(null);
  const [urgenceMotif, setUrgenceMotif] = useState("");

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
  const canDelete = canDeleteRequest(role);
  const canRoute = canConfirmParcours(role);
  const canValidateUrgency = canValidateUrgence(role);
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
      {request.parcoursAchat === "urgence" ? (
        <section
          className={`mb-6 rounded-md border p-5 ${
            isUrgenceAlerteRenforcee(request)
              ? "border-destructive bg-destructive/10"
              : "border-warning bg-warning/10"
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p
                className={`text-sm font-semibold ${
                  isUrgenceAlerteRenforcee(request) ? "text-destructive" : "text-warning-foreground"
                }`}
              >
                Procédure d'urgence / gré à gré exceptionnel — ce n'est pas un achat normal
              </p>
              <p className="mt-1 text-sm">
                {request.typeUrgence ? TYPE_URGENCE_LABELS[request.typeUrgence] : "Type d'urgence à renseigner"}
                {request.dateAchatUrgent ? ` · Achat du ${formatDate(request.dateAchatUrgent)}` : ""}
              </p>
              {request.justificationUrgence ? (
                <p className="mt-1 text-xs text-muted-foreground">
                  Justification : {request.justificationUrgence}
                </p>
              ) : null}
              <p className="mt-2 text-sm font-semibold">
                Validation a posteriori :{" "}
                {VALIDATION_POSTERIORI_LABELS[request.validationPosterioriStatut ?? "a_valider"]}
                {isUrgenceAValider(request)
                  ? ` · ${formatCompteARebours(request.dateLimiteValidation)}`
                  : ""}
              </p>
              {request.validationPosterioriPar ? (
                <p className="mt-1 text-xs text-muted-foreground">
                  Décision de {request.validationPosterioriPar} le{" "}
                  {formatDateTime(request.validationPosterioriLe ?? "")}
                  {request.validationPosterioriMotif
                    ? ` — motif : ${request.validationPosterioriMotif}`
                    : ""}
                </p>
              ) : null}
              <p className="mt-1 text-xs text-muted-foreground">
                Validation MELIFERA à confirmer — la fonction de Direction Générale n'est pas encore
                attribuée dans l'application. Décision prise par un Validateur (Isseu Cissé ou Omar
                Cissé).
              </p>
            </div>
            {canValidateUrgency && isUrgenceAValider(request) ? (
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  onClick={() => {
                    setUrgenceMotif("");
                    setUrgenceDecision("validee");
                  }}
                >
                  Valider a posteriori
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={() => {
                    setUrgenceMotif("");
                    setUrgenceDecision("refusee");
                  }}
                >
                  Refuser
                </Button>
              </div>
            ) : null}
          </div>
        </section>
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
              {isOverdue(request) ? <AlertTag label="En retard" /> : null}
              {isBlocked(request) ? <AlertTag label="Bloqué" tone="warn" /> : null}
            </div>
          </div>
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
          {isAdmin ? (
            <div className="flex flex-wrap gap-2">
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
              <Button size="sm" onClick={() => setAction("avancer")} disabled={def.next.length === 0}>
                Passer à l'étape suivante
              </Button>
            </div>
          ) : canResubmit ? (
            <Button
              size="sm"
              onClick={() => {
                const ok = changeStatus(request.id, "a_verifier", {
                  label: "Compléments fournis par le demandeur",
                  nextAction: "Vérifier les compléments transmis",
                });
                if (ok) toast.success("Dossier renvoyé après complément.");
                else toast.error("Action refusée pour votre rôle.");
              }}
            >
              Renvoyer après complément
            </Button>
          ) : (
            <p className="max-w-sm text-xs text-muted-foreground">
              Les actions d'administration sont réservées au rôle Administrateur dans cette
              démonstration.
            </p>
          )}
        </div>
      </section>

      <section className="mt-6 rounded-md border border-border bg-card">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
          <h2 className="text-sm font-semibold tracking-wide uppercase">Parcours achat</h2>
          <div className="flex flex-wrap items-center gap-3">
            <span
              className={`rounded-sm px-2.5 py-1 text-xs font-medium ${
                request.parcoursConfirmeParAdmin
                  ? "bg-success/10 text-success"
                  : "bg-warning/20 text-warning-foreground"
              }`}
            >
              {request.parcoursConfirmeParAdmin ? "Parcours confirmé" : "Parcours à confirmer"}
            </span>
            {canRoute ? (
              <Button size="sm" variant="outline" onClick={() => setParcoursOpen(true)}>
                Confirmer / corriger le parcours d'achat
              </Button>
            ) : null}
          </div>
        </header>
        <div className="grid gap-6 px-5 py-5 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Nature de l'achat" value={NATURE_LABELS[request.natureAchat]} />
          <Field label="Famille d'achat" value={FAMILLE_LABELS[request.familleAchat]} />
          <Field label="Parcours" value={PARCOURS_LABELS[request.parcoursAchat]} />
          <Field label="Délai cible" value={PARCOURS_MAP[request.parcoursAchat].delaiCible} />
          {request.parcoursAchat === "consultation_acceleree" ? (
            <Field
              label="Fournisseurs consultés"
              value={
                request.fournisseursConsultes.length
                  ? `${request.fournisseursConsultes.join(", ")} (${nombreFournisseursEffectif(request)} / cible 2 à 3)`
                  : "Aucun fournisseur renseigné (cible 2 à 3)"
              }
              className="sm:col-span-2"
            />
          ) : null}
          {request.parcoursAchat === "urgence" ? (
            <Field
              label="Validation a posteriori"
              value={VALIDATION_POSTERIORI_LABELS[request.validationPosterioriStatut ?? "a_valider"]}
            />
          ) : null}
          <Field
            label="Justification du parcours"
            value={request.justificationParcours || "À renseigner par l'Administrateur"}
            className="sm:col-span-2"
          />
          {request.parcoursConfirmePar ? (
            <Field
              label="Confirmé par"
              value={`${request.parcoursConfirmePar} · ${formatDateTime(request.parcoursConfirmeLe ?? "")}`}
              className="sm:col-span-2"
            />
          ) : null}
          <p className="text-xs text-muted-foreground sm:col-span-2 lg:col-span-4">
            Seuils de délégation financière non validés : aucun routage automatique par montant.
          </p>
        </div>
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-[2fr_1fr]">
        <Tabs defaultValue="synthese">
          <TabsList>
            <TabsTrigger value="synthese">Synthèse</TabsTrigger>
            <TabsTrigger value="instruction">Instruction</TabsTrigger>
            <TabsTrigger value="documents">Documents</TabsTrigger>
            <TabsTrigger value="historique">Historique</TabsTrigger>
          </TabsList>

          <TabsContent value="synthese">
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
                  readOnly={!canEdit}
                  onSave={(v, c) => {
                    // Double protection : l'appel est refusé côté magasin d'état si le
                    // rôle actif n'est ni Administrateur ni Validateur.
                    const ok = setOpinion(request.id, o.service, v, c);
                    if (ok) toast.success(`Avis ${SERVICES[o.service]} enregistré`);
                    else toast.error("Votre rôle actif ne permet pas d'enregistrer un avis.");
                  }}
                />
              ))}
            </div>
          </TabsContent>

          <TabsContent value="documents">
            <div className="rounded-md border border-border bg-card">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-secondary/60 text-left text-xs tracking-wide text-muted-foreground uppercase">
                    <th className="px-4 py-3 font-medium">Nom</th>
                    <th className="px-4 py-3 font-medium">Type</th>
                    <th className="px-4 py-3 font-medium">Date</th>
                    <th className="px-4 py-3 font-medium">Auteur</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {request.documents.map((d) => (
                    <tr key={d.id}>
                      <td className="flex items-center gap-2 px-4 py-3">
                        <Paperclip className="size-4 text-muted-foreground" />
                        {d.name}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">{d.type}</td>
                      <td className="px-4 py-3 text-muted-foreground">{formatDate(d.date)}</td>
                      <td className="px-4 py-3 text-muted-foreground">{d.author}</td>
                    </tr>
                  ))}
                  {request.documents.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-8 text-center text-muted-foreground">
                        Aucune pièce jointe pour l'instant.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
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

      {canDelete ? (
        <section className="mt-6 rounded-md border border-destructive/40 bg-destructive/5 p-5">
          <h2 className="text-sm font-semibold tracking-wide text-destructive uppercase">
            Zone dangereuse
          </h2>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
            <p className="max-w-2xl text-sm text-muted-foreground">
              La suppression retire la requête des tableaux de bord, des listes et de « Mes
              actions ». Il s'agit d'une suppression logique : le dossier et son journal d'audit
              restent consultables dans la Corbeille administrateur et peuvent être restaurés.
            </p>
            <Button
              variant="destructive"
              onClick={() => {
                setDeleteConfirm("");
                setDeleteOpen(true);
              }}
            >
              <Trash2 className="size-4" /> Supprimer la requête
            </Button>
          </div>
        </section>
      ) : null}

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
              onClick={() => {
                const ok = deleteRequest(request.id);
                if (!ok) {
                  toast.error("Suppression refusée : action réservée à l'Administrateur.");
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
        nextStatuses={def.next}
        users={users.map((u) => ({ id: u.id, name: u.name, jobTitle: u.jobTitle }))}
        onSubmit={(payload) => {
          if (action === "affecter") {
            const ok = assignOwner(request.id, payload.ownerId ?? null);
            toast[ok ? "success" : "error"](
              ok ? "Responsable mis à jour" : "Action réservée à l'Administrateur.",
            );
          } else if (action === "complement") {
            changeStatus(request.id, "complements_demandes", {
              motif: payload.motif,
              label: "Compléments demandés",
            });
            toast.success("Demande de complément enregistrée");
          } else if (action === "rejeter" || action === "ajourner") {
            changeStatus(request.id, "rejetee_ajournee", {
              motif: payload.motif,
              label: action === "rejeter" ? "Requête rejetée" : "Requête ajournée",
            });
            toast.success(action === "rejeter" ? "Requête rejetée" : "Requête ajournée");
          } else if (payload.toStatus) {
            changeStatus(request.id, payload.toStatus, {
              ...(payload.motif ? { motif: payload.motif } : {}),
              ...(action === "approuver_conditions"
                ? { label: "Approbation sous conditions" }
                : {}),
            });
            toast.success(`Statut mis à jour : ${STATUS_MAP[payload.toStatus].label}`);
          }
          setAction(null);
        }}
      />

      <ParcoursDialog
        open={parcoursOpen}
        onOpenChange={setParcoursOpen}
        initial={{
          natureAchat: request.natureAchat,
          familleAchat: request.familleAchat,
          parcoursAchat: request.parcoursAchat,
          justificationParcours: request.justificationParcours,
        }}
        onSubmit={(input, confirme) => {
          const ok = setPurchaseRoute(request.id, { ...input, confirme });
          if (!ok) {
            toast.error("Action réservée à l'Administrateur, justification requise.");
            return;
          }
          setParcoursOpen(false);
          toast.success(confirme ? "Parcours d'achat confirmé." : "Parcours d'achat corrigé.");
        }}
      />

      <Dialog
        open={urgenceDecision !== null}
        onOpenChange={(o) => {
          if (!o) setUrgenceDecision(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {urgenceDecision === "refusee"
                ? "Refuser l'achat d'urgence"
                : "Valider a posteriori l'achat d'urgence"}
            </DialogTitle>
            <DialogDescription>
              La décision est tracée dans le journal d'audit avec auteur, date et motif.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label>Motif de la décision</Label>
            <Textarea
              value={urgenceMotif}
              onChange={(e) => setUrgenceMotif(e.target.value)}
              rows={4}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setUrgenceDecision(null)}>
              Annuler
            </Button>
            <Button
              disabled={urgenceMotif.trim().length < 5}
              onClick={() => {
                if (!urgenceDecision) return;
                const ok = setUrgenceValidation(request.id, urgenceDecision, urgenceMotif);
                if (!ok) {
                  toast.error("Action réservée aux Validateurs et Administrateurs.");
                  return;
                }
                setUrgenceDecision(null);
                toast.success(
                  urgenceDecision === "validee"
                    ? "Achat d'urgence validé a posteriori."
                    : "Achat d'urgence refusé.",
                );
              }}
            >
              Enregistrer la décision
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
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

  const requiresMotif = kind === "complement" || kind === "rejeter" || kind === "ajourner";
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

function ParcoursDialog({
  open,
  onOpenChange,
  initial,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  initial: {
    natureAchat: NatureAchat;
    familleAchat: FamilleAchat;
    parcoursAchat: ParcoursAchat;
    justificationParcours: string;
  };
  onSubmit: (input: typeof initial, confirme: boolean) => void;
}) {
  const [form, setForm] = useState(initial);

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (o) setForm(initial);
        onOpenChange(o);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Confirmer / corriger le parcours d'achat</DialogTitle>
          <DialogDescription>
            Aucun routage automatique par montant : les seuils de délégation financière ne sont pas
            encore validés. La modification est tracée dans le journal d'audit.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div>
            <Label className="text-xs text-muted-foreground">Nature de l'achat</Label>
            <Select
              value={form.natureAchat}
              onValueChange={(v) => setForm((f) => ({ ...f, natureAchat: v as NatureAchat }))}
            >
              <SelectTrigger className="mt-1.5">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(NATURE_LABELS).map(([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs text-muted-foreground">Famille d'achat</Label>
            <Select
              value={form.familleAchat}
              onValueChange={(v) => setForm((f) => ({ ...f, familleAchat: v as FamilleAchat }))}
            >
              <SelectTrigger className="mt-1.5">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(FAMILLE_LABELS).map(([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs text-muted-foreground">Parcours d'achat</Label>
            <Select
              value={form.parcoursAchat}
              onValueChange={(v) => setForm((f) => ({ ...f, parcoursAchat: v as ParcoursAchat }))}
            >
              <SelectTrigger className="mt-1.5">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PARCOURS.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="mt-1.5 text-xs text-muted-foreground">
              {PARCOURS_MAP[form.parcoursAchat].usage} · Délai cible :{" "}
              {PARCOURS_MAP[form.parcoursAchat].delaiCible} · Seuil :{" "}
              {PARCOURS_MAP[form.parcoursAchat].seuil}
            </p>
          </div>
          <div>
            <Label className="text-xs text-muted-foreground">Justification du parcours</Label>
            <Textarea
              className="mt-1.5"
              rows={3}
              value={form.justificationParcours}
              onChange={(e) => setForm((f) => ({ ...f, justificationParcours: e.target.value }))}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onSubmit(form, false)}>
            Enregistrer sans confirmer
          </Button>
          <Button
            disabled={form.justificationParcours.trim().length < 5}
            onClick={() => onSubmit(form, true)}
          >
            Confirmer le parcours
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
