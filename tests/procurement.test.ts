import { describe, expect, test } from "bun:test";
import { canClose, canMarkPayment, DEFAULT_SETTINGS, emptyProjectSteps, suggestCircuit, urgencyRegularisationOverdue, validationRule } from "../src/lib/melifera/procurement";
import { awaitsUserAction, canApproveAuthority, nextStatuses, validateFinance, validateProjectStep, validateSettings, validateSubmission, validateTransition } from "../src/lib/melifera/procedure-rules";
import type { AppSettings, Request } from "../src/lib/melifera/types";

const request = (patch: Partial<Request> = {}): Request => ({
  id: "test", reference: "TEST", createdAt: "2026-11-29T12:00:00Z", requesterId: "u-maodo", requester: "Maodo Wandianga", businessUnitId: "bu-embouche", department: "", project: "", category: "Achat de biens", urgency: "normale", subject: "Besoin réel", context: "Justification", objective: "Activité", expectedResults: "", beneficiaries: "", specifications: "", quantity: "10", location: "", desiredDeadline: "2026-12-01", amountHT: 350_000, vatRate: 0, amountTTC: 350_000, currency: "XOF", budgetAvailable: true, budgetLine: "Exploitation", fundingSource: "", risks: "", status: "validation_budgetaire", statusSince: "2026-11-29T12:00:00Z", ownerId: "u-isseu", nextAction: "Contrôler", dueDate: "2026-12-01", validationAdministrative: "validee", circuit: "opex", opexCategory: "Aliments bétail", natureBesoin: "Aliments", unitPrice: 35_000, costCenter: "EMB", requiredValidators: ["BU", "RAF"], documents: [], opinions: [], audit: [], ...patch,
});
const finance = { budgetDisponible: true, conformiteActivite: true, absenceDoublon: true, coherencePrix: true, engagementsPris: true, avis: "favorable" as const, commentaire: "" };
const approval = (authority: "BU" | "RAF" | "DG" | "PRESIDENT", userId = "u-isseu") => ({ authority, userId, author: userId, date: "2026-11-29", decision: "approuvee" as const, comment: "Visa" });

describe("Six scénarios du manuel", () => {
  test("A : OPEX 350 000 FCFA, BU + RAF", () => { const circuit = suggestCircuit({ opexCategory: "Aliments bétail", amount: 350_000 }); expect(circuit).toBe("opex"); expect(validationRule(DEFAULT_SETTINGS, request({ circuit })).validators).toEqual(["BU", "RAF"]); });
  test("B : 750 000 FCFA, BU + RAF et 3 jours", () => { const r = request({ amountTTC: 750_000, circuit: "achat_courant" }); expect(suggestCircuit({ amount: 750_000 })).toBe("achat_courant"); expect(validationRule(DEFAULT_SETTINGS, r)).toMatchObject({ validators: ["BU", "RAF"], targetDays: 3 }); });
  test("C : 3 000 000 FCFA, DG + RAF et 30 jours", () => { expect(validationRule(DEFAULT_SETTINGS, request({ amountTTC: 3_000_000 }))).toMatchObject({ validators: ["DG", "RAF"], targetDays: 30 }); });
  test("D : projet 12 000 000 FCFA avec consultation, 18 étapes", () => { expect(suggestCircuit({ amount: 12_000_000, category: "Projet" })).toBe("projet"); expect(validationRule(DEFAULT_SETTINGS, request({ amountTTC: 12_000_000, circuit: "projet" }))).toMatchObject({ validators: ["DG", "PRESIDENT"], targetDays: 45 }); expect(emptyProjectSteps()).toHaveLength(18); expect(nextStatuses(request({ circuit: "projet", status: "autorisee" }))).toEqual(["dossier_consultation"]); });
  test("E : grosse panne, urgence DG + RAF, régularisation 48 heures", () => { const r = request({ circuit: "urgence", urgence: { active: true, motif: "Grosse panne", risque: "Arrêt production", justificatif: "Diagnostic", autorite: "DG", declaredAt: new Date(Date.now() - 49 * 3_600_000).toISOString() } }); expect(suggestCircuit({ urgence: true, amount: 900_000 })).toBe("urgence"); expect(validationRule(DEFAULT_SETTINGS, r).validators).toEqual(["DG", "RAF"]); expect(DEFAULT_SETTINGS.urgencyRegularisationHours).toBe(48); expect(urgencyRegularisationOverdue(r, DEFAULT_SETTINGS)).toBe(true); });
  test("F : 25 000 000 FCFA, DG + Président et 60 jours", () => { expect(validationRule(DEFAULT_SETTINGS, request({ amountTTC: 25_000_000 }))).toMatchObject({ validators: ["DG", "PRESIDENT"], targetDays: 60 }); });
});

describe("Bornes et blocages obligatoires", () => {
  for (const [amount, days] of [[500_000, 2], [500_001, 3], [1_000_000, 3], [1_000_001, 30], [5_000_000, 30], [5_000_001, 45], [19_999_999, 45], [20_000_000, 60]] as const) test(`Borne ${amount} FCFA`, () => expect(validationRule(DEFAULT_SETTINGS, request({ amountTTC: amount })).targetDays).toBe(days));
  test("La matrice ne peut pas laisser un montant sans validation", () => { const tiers = DEFAULT_SETTINGS.tiers.map((t) => ({ ...t })); const second = tiers[1]; if (!second) throw new Error("Tranche absente"); second.min = 500_002; expect(validateSettings({ ...DEFAULT_SETTINGS, tiers })).not.toBeNull(); });
  test("Validateurs et délais configurés pilotent le calcul", () => { const settings: AppSettings = { ...DEFAULT_SETTINGS, tiers: DEFAULT_SETTINGS.tiers.map((t) => t.id === "t1" ? { ...t, validators: ["DG"], targetDays: 6 } : t) }; expect(validationRule(settings, request())).toMatchObject({ validators: ["DG"], targetDays: 6 }); });
  test("Un avis conditionnel sans commentaire est refusé", () => expect(validateFinance({ ...finance, avis: "favorable_conditions" })).not.toBeNull());
  test("Un avis défavorable sans commentaire est refusé", () => expect(validateFinance({ ...finance, avis: "defavorable" })).not.toBeNull());
  test("Finance seule ne suffit pas au paiement", () => expect(canMarkPayment(request({ finance })).ok).toBe(false));
  test("Toutes les autorités et les cinq contrôles permettent le paiement", () => expect(canMarkPayment(request({ finance, approvals: [approval("BU", "u-maodo"), approval("RAF")] })).ok).toBe(true));
  test("Un contrôle Finance manquant bloque le paiement", () => expect(canMarkPayment(request({ finance: { ...finance, absenceDoublon: false }, approvals: [approval("BU"), approval("RAF")] })).ok).toBe(false));
  test("Une requête annulée ne peut pas être payée", () => expect(canMarkPayment(request({ cancelledAt: "2026-11-29", finance, approvals: [approval("BU"), approval("RAF")] })).ok).toBe(false));
  test("Le demandeur ne peut pas porter l'autorisation financière finale", () => { const settings = { ...DEFAULT_SETTINGS, authorityUsers: { ...DEFAULT_SETTINGS.authorityUsers, RAF: ["u-maodo"] } }; expect(canApproveAuthority(request(), "RAF", { id: "u-maodo", name: "Maodo", roles: ["admin"], jobTitle: "" }, "admin", settings)).toBe(false); });
  test("Un simple nom de PV n'est pas une preuve de réception", () => expect(canClose(request({ documents: [{ id: "doc", name: "PV.pdf", type: "reception", category: "reception", date: "2026-11-29", author: "Isseu" }] })).ok).toBe(false));
  test("Une preuve réelle permet la clôture", () => expect(canClose(request({ documents: [{ id: "doc", name: "PV.txt", type: "reception", category: "reception", dataUrl: "data:text/plain;base64,UHY=", date: "2026-11-29", author: "Isseu" }] })).ok).toBe(true));
  test("Une justification permet la clôture sans preuve", () => expect(canClose(request({ closureJustification: "Dossier sans livraison, clôture motivée" })).ok).toBe(true));
  test("OPEX ne reste pas bloqué à une étape de consultation", () => expect(nextStatuses(request({ status: "autorisee" }))).toEqual(["paiement_traitement"]));
  test("Rejet et complément exigent un motif", () => { expect(validateTransition(request(), "rejetee_ajournee")).not.toBeNull(); expect(validateTransition(request(), "complements_demandes")).not.toBeNull(); });
  test("Un projet ne peut pas terminer une étape avant les précédentes", () => expect(validateProjectStep(emptyProjectSteps(), 4, { status: "termine", owner: "Isseu", decision: "Validé" })).not.toBeNull());
  test("Le retour d'une étape exige un motif", () => expect(validateProjectStep(emptyProjectSteps(), 1, { status: "retourne", comment: "" })).not.toBeNull());
  test("Urgence incomplète refusée à la soumission", () => expect(validateSubmission(request({ circuit: "urgence", urgence: { active: true, motif: "Panne", risque: "", justificatif: "", autorite: "" } }))).not.toBeNull());
  test("Une annulation ne reste pas dans Mes actions", () => expect(awaitsUserAction(request({ cancelledAt: "2026-11-29" }), { id: "u-isseu", name: "Isseu", roles: ["admin"], jobTitle: "" }, "admin", DEFAULT_SETTINGS)).toBe(false));
  test("Un brouillon peut être enregistré avant le chiffrage", () => expect(validateSubmission(request({ status: "brouillon", amountHT: null, amountTTC: null }))).toBeNull());
  test("Une réception définitive exige les réserves levées", () => {
    const steps = emptyProjectSteps().map((s) => ({ ...s, status: "termine" as const }));
    expect(validateProjectStep(steps, 17, { status: "termine", owner: "Isseu", decision: "Réception", details: { cleared: "non" } })).not.toBeNull();
  });
});