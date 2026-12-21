// Accès aux fonctions SQL du module Suivi Projets.
// Toutes s'exécutent avec les droits de la personne connectée (RLS).
import { supabase } from "@/integrations/supabase/client";

import { classifyError, type PendingPesee, type SendOutcome } from "./pesee-queue";
import type { Bu, DetailBu, ObjectifForm, TacheForm as TacheBuForm } from "./bu";
import type { LigneCharge, VueCharges } from "./charges";
import type { ControleImport, LigneImport } from "./charges-import";
import type {
  AnimalForm,
  ElevageJournal,
  ElevageSaisie,
  EffectifsElevage,
  ElevageSynthese,
  FicheAnimal,
  Registre,
  SaisiesJour,
} from "./elevage";
import type { EcranSaisieProduction, VueProduction } from "./production";
import type { StockAliment, StockViande, TypeViande, VueStocks } from "./stocks";
import type { Chantier, Moi, PeseesLot, SiteDetail, Tenable } from "./types";

export interface ActiviteResponsables {
  id: string;
  nom: string;
  description: string;
  responsables: { id: string; nom: string }[];
  /** Personnes prévues dont le compte n'est pas encore activé. */
  prevus: string[];
}

export interface ChantierForm {
  nom: string;
  objectif: string;
  activite: string;
  directeurId: string;
  dateFin: string;
  livrables: string;
  siteIds: string[];
}
export interface TacheForm {
  nom: string;
  responsable: string;
  /** Personne de l'équipe ; vide pour un nom saisi librement. */
  responsableId: string;
  livrable: string;
  echeance: string;
  critique: boolean;
}

export class SuiviError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
    this.name = "SuiviError";
  }
}

type RpcResponse = {
  data: unknown;
  error: { message: string; code?: string } | null;
  status: number;
};
type RpcClient = { rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<RpcResponse> };

/**
 * Un renouvellement de session raté hors réseau bloque les essais suivants
 * pendant une minute (supabase-js). Le réseau revenu, on lève ce délai pour
 * que les saisies en attente partent tout de suite.
 */
export function leverAttenteRenouvellement(): void {
  const a = supabase.auth as unknown as { lastRefreshFailure?: unknown };
  if ("lastRefreshFailure" in a) a.lastRefreshFailure = null;
}

async function call<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  // Sans réseau : échec immédiat, l'écran se rabat sur ses données gardées.
  if (typeof navigator !== "undefined" && !navigator.onLine)
    throw new SuiviError("Hors connexion", 0, "hors_connexion");
  const res = await (supabase as unknown as RpcClient).rpc(fn, args);
  if (res.error) throw new SuiviError(res.error.message, res.status, res.error.code);
  return res.data as T;
}

export const suiviApi = {
  moi: () => call<Moi | null>("suivi_moi"),
  site: (siteId: string) => call<SiteDetail>("suivi_site", { p_site: siteId }),
  peseesLot: (lotId: string, du: string, au: string) =>
    call<PeseesLot>("suivi_pesees_lot", { p_lot: lotId, p_du: du, p_au: au }),
  chantiers: () => call<Chantier[]>("suivi_chantiers"),
  pointChantier: (args: {
    chantierId: string;
    tacheId: string | null;
    avancement: number;
    validee: boolean;
    tenable: Tenable;
    avance: string;
    cause: string | null;
    decisionAttendue: string | null;
    echeanceDecision: string | null;
  }) =>
    call<{ ok: boolean; blocage_id: string | null }>("suivi_point_chantier", {
      p_chantier: args.chantierId,
      p_tache: args.tacheId,
      p_avancement: args.avancement,
      p_validee: args.validee,
      p_tenable: args.tenable,
      p_avance: args.avance,
      p_cause: args.cause,
      p_decision_attendue: args.decisionAttendue,
      p_echeance_decision: args.echeanceDecision,
    }),
  elevageSaisie: (siteId: string | null) =>
    call<ElevageSaisie>("suivi_elevage_saisie", { p_site: siteId }),
  elevageJournal: (jours: number) =>
    call<ElevageJournal>("suivi_elevage_journal", { p_jours: jours }),
  elevageEffectifs: () => call<EffectifsElevage>("suivi_elevage_effectifs", {}),
  elevageSynthese: (jours: number) =>
    call<ElevageSynthese>("suivi_elevage_synthese", { p_jours: jours }),
  ficheAnimal: (id: string, jours: number) =>
    call<FicheAnimal>("suivi_fiche_animal", { p_bovin: id, p_jours: jours }),
  registre: () => call<Registre>("suivi_registre", { p_site: null }),
  photosBovin: (id: string) =>
    call<{ pesee_id: string; date: string; poids: number; image: string }[]>("suivi_photos_bovin", {
      p_bovin: id,
      p_limite: 12,
    }),
  elevageSaisiesJour: (siteId: string, jour: string) =>
    call<SaisiesJour>("suivi_elevage_saisies_jour", { p_site: siteId, p_jour: jour }),
  corrigerPesee: (id: string, poids: number) =>
    call<{ ok: boolean; statut: string; poids: number }>("suivi_corriger_pesee", {
      p_id: id,
      p_poids: poids,
    }),
  supprimerEnclos: (id: string) =>
    call<{ ok: boolean; statut: string }>("suivi_supprimer_enclos", { p_id: id }),
  renommerOuvrier: (siteId: string, ancien: string, nouveau: string) =>
    call<{ ok: boolean }>("suivi_renommer_ouvrier", {
      p_site: siteId,
      p_ancien: ancien,
      p_nouveau: nouveau,
    }),
  supprimerOuvrier: (siteId: string, nom: string) =>
    call<{ ok: boolean }>("suivi_supprimer_ouvrier", { p_site: siteId, p_nom: nom }),
  nommerEnclos: (id: string, etable: string, nom: string) =>
    call<{ ok: boolean }>("suivi_nommer_enclos", { p_id: id, p_etable: etable, p_nom: nom }),
  annulerRation: (id: string) => call<{ ok: boolean }>("suivi_annuler_ration", { p_id: id }),
  enregistrerAnimal: (f: AnimalForm) =>
    call<string>("suivi_enregistrer_animal", {
      p_id: f.id,
      p_site: f.siteId,
      p_boucle: f.boucle,
      p_categorie: f.categorie,
      p_lot: f.lotId || null,
      p_nom: f.nom,
      p_race: f.race,
      p_sexe: f.sexe,
      p_date_naissance: f.dateNaissance || null,
      p_poids_entree: f.poidsEntree.trim() === "" ? null : Number(f.poidsEntree.replace(",", ".")),
      p_date_entree: f.dateEntree || null,
      p_statut: f.statut,
      p_date_sortie: f.dateSortie || null,
      p_note: f.note,
    }),
  enregistrerEnclos: (id: string | null, siteId: string, code: string, libelle: string) =>
    call<string>("suivi_enregistrer_enclos", {
      p_id: id,
      p_site: siteId,
      p_code: code,
      p_libelle: libelle,
    }),
  enregistrerOuvrier: (siteId: string, nom: string, actif: boolean) =>
    call<{ ok: boolean }>("suivi_enregistrer_ouvrier", {
      p_site: siteId,
      p_nom: nom,
      p_actif: actif,
    }),
  stocks: () => call<VueStocks>("suivi_stocks"),
  vueBu: () => call<Bu[]>("suivi_vue_bu"),
  mesBu: () => call<{ id: string; nom: string }[]>("suivi_mes_bu"),
  buDetail: (bu: string) => call<DetailBu>("suivi_bu_detail", { p_bu: bu }),
  buEnregistrerObjectif: (bu: string, id: string | null, f: ObjectifForm) =>
    call<string>("suivi_bu_enregistrer_objectif", {
      p_bu: bu,
      p_id: id,
      p_bloc: f.bloc,
      p_lieu: f.lieu,
      p_objectif: f.objectif,
      p_porteur: f.porteur,
      p_echeance: f.echeance || null,
      p_kpi: f.kpi,
    }),
  buSupprimerObjectif: (id: string) =>
    call<{ ok: boolean }>("suivi_bu_supprimer_objectif", { p_id: id }),
  buEnregistrerTache: (objectif: string | null, id: string | null, f: TacheBuForm) =>
    call<string>("suivi_bu_enregistrer_tache", {
      p_objectif: objectif,
      p_id: id,
      p_nom: f.nom,
      p_porteur: f.porteur,
      p_priorite: f.priorite,
      p_echeance: f.echeance || null,
      p_statut: f.statut,
      p_blocage: f.blocage || null,
    }),
  buSupprimerTache: (id: string) => call<{ ok: boolean }>("suivi_bu_supprimer_tache", { p_id: id }),
  buMajTache: (tache: string, statut: string, blocage: string | null) =>
    call<{ ok: boolean }>("suivi_bu_maj_tache", {
      p_tache: tache,
      p_statut: statut,
      p_blocage: blocage,
    }),
  charges: () => call<VueCharges>("suivi_charges_vue"),
  chargesLignes: (categorie: string, annee: number | null) =>
    call<LigneCharge[]>("suivi_charges_lignes", { p_categorie: categorie, p_annee: annee }),
  chargesImportDebut: (fichier: string) =>
    call<string>("suivi_charges_import_debut", { p_fichier: fichier }),
  chargesImportLot: (importId: string, lignes: LigneImport[]) =>
    call<number>("suivi_charges_import_lot", { p_import: importId, p_lignes: lignes }),
  chargesImportControle: (importId: string, controle: ControleImport[]) =>
    call<number>("suivi_charges_import_controle", { p_import: importId, p_controle: controle }),
  chargesImportValider: (importId: string, attendu: number) =>
    call<{ lignes: number; categories: number; natures: Record<string, number> }>(
      "suivi_charges_import_valider",
      { p_import: importId, p_attendu: attendu },
    ),
  stockAliment: (siteId: string | null) =>
    call<StockAliment>("suivi_stock_aliment", { p_site: siteId }),
  enregistrerStockAliment: (a: {
    operation: string;
    siteId: string;
    type: "entree" | "inventaire";
    date: string;
    lignes: { id: string; quantite: number; prix: number | null }[];
    fournisseur: string;
    note: string;
  }) =>
    call<{ statut: string }>("suivi_enregistrer_stock_aliment", {
      p_operation: a.operation,
      p_site: a.siteId,
      p_type: a.type,
      p_date: a.date,
      p_lignes: a.lignes.map((l) => ({ aliment: l.id, quantite: l.quantite, prix: l.prix })),
      p_fournisseur: a.fournisseur,
      p_note: a.note,
      p_saisie_le: new Date().toISOString(),
    }),
  stockViande: () => call<StockViande>("suivi_stock_viande"),
  enregistrerStockViande: (a: {
    operation: string;
    type: TypeViande;
    motif: string;
    date: string;
    lignes: { id: string; quantite: number; prix: number | null }[];
    boucle: string;
    client: string;
    note: string;
  }) =>
    call<{ statut: string }>("suivi_enregistrer_stock_viande", {
      p_operation: a.operation,
      p_type: a.type,
      p_motif: a.motif,
      p_date: a.date,
      p_lignes: a.lignes.map((l) => ({ morceau: l.id, quantite: l.quantite, prix: l.prix })),
      p_boucle: a.boucle,
      p_client: a.client,
      p_note: a.note,
      p_saisie_le: new Date().toISOString(),
    }),
  prixMorceau: (id: string, prix: number | null) =>
    call<{ ok: boolean }>("suivi_prix_morceau", { p_morceau: id, p_prix: prix }),
  annulerStock: (genre: "aliment" | "viande", operation: string) =>
    call<{ ok: boolean }>("suivi_annuler_stock", { p_genre: genre, p_operation: operation }),
  ajouterAliment: (nom: string) => call<string>("suivi_ajouter_aliment", { p_nom: nom }),
  production: (annee: number) => call<VueProduction>("suivi_production_annee", { p_annee: annee }),
  fixerObjectif: (o: {
    produit: string;
    annee: number;
    trimestre: number | null;
    mois: number | null;
    site: string | null;
    quantite: number | null;
    note?: string;
  }) =>
    call<{ ok: boolean; id?: string; retires?: number }>("suivi_fixer_objectif", {
      p_produit: o.produit,
      p_annee: o.annee,
      p_trimestre: o.trimestre,
      p_mois: o.mois,
      p_site: o.site,
      p_quantite: o.quantite,
      p_note: o.note ?? "",
    }),
  fixerPlanSite: (o: {
    produit: string;
    annee: number;
    site: string;
    annuel: number | null;
    mois: (number | null)[];
    note?: string;
  }) =>
    call<{ ok: boolean; annuel?: number; retire?: boolean }>("suivi_fixer_plan_site", {
      p_produit: o.produit,
      p_annee: o.annee,
      p_site: o.site,
      p_annuel: o.annuel,
      p_mois: o.mois,
      p_note: o.note ?? "",
    }),
  modifierSite: (o: {
    site: string;
    superficie: number | null;
    exploitee: number | null;
    disponible: number | null;
    foncier: "" | "propriete" | "location";
    aConfirmer: boolean;
    note: string;
  }) =>
    call<{ ok: boolean }>("suivi_modifier_site", {
      p_site: o.site,
      p_superficie: o.superficie,
      p_exploitee: o.exploitee,
      p_disponible: o.disponible,
      p_foncier: o.foncier,
      p_a_confirmer: o.aConfirmer,
      p_note: o.note,
    }),
  enregistrerCulture: (o: {
    id: string | null;
    site: string;
    libelle: string;
    produit: string | null;
    superficie: number | null;
    aConfirmer: boolean;
    note: string;
  }) =>
    call<{ ok: boolean; id: string }>("suivi_enregistrer_culture", {
      p_id: o.id,
      p_site: o.site,
      p_libelle: o.libelle,
      p_produit: o.produit,
      p_superficie: o.superficie,
      p_a_confirmer: o.aConfirmer,
      p_note: o.note,
    }),
  retirerCulture: (id: string) => call<{ ok: boolean }>("suivi_retirer_culture", { p_id: id }),
  ajouterSite: (nom: string, activite: string) =>
    call<{ ok: boolean; id: string; code: string }>("suivi_ajouter_site", {
      p_nom: nom,
      p_activite: activite,
    }),
  productionSaisie: () => call<EcranSaisieProduction>("suivi_production_saisie"),
  fixerProductionMois: (o: {
    produit: string;
    annee: number;
    site: string;
    mois: (number | null)[];
  }) =>
    call<{ ok: boolean; modifies: number }>("suivi_fixer_production_mois", {
      p_produit: o.produit,
      p_annee: o.annee,
      p_site: o.site,
      p_mois: o.mois,
    }),
  saisirProduction: (a: {
    id: string;
    produit: string;
    site: string;
    date: string;
    quantite: number;
    note: string;
  }) =>
    call<{ statut: string }>("suivi_saisir_production", {
      p_id: a.id,
      p_produit: a.produit,
      p_site: a.site,
      p_date: a.date,
      p_quantite: a.quantite,
      p_note: a.note,
    }),
  annulerProduction: (id: string) =>
    call<{ ok: boolean }>("suivi_annuler_production", { p_id: id }),
  resultats: (activite: string) =>
    call<ResultatMensuel[]>("suivi_resultats", { p_activite: activite }),
  activerCompte: () => call<boolean>("suivi_activer_compte"),
  activitesResponsables: () => call<ActiviteResponsables[]>("suivi_activites_responsables"),
  referentiel: () =>
    call<{
      directeurs: { id: string; nom: string; activites?: string[] }[];
      sites: { id: string; nom: string }[];
    }>("suivi_referentiel"),
  creerChantier: (f: ChantierForm) =>
    call<string>("suivi_creer_chantier", {
      p_nom: f.nom,
      p_objectif: f.objectif,
      p_activite: f.activite,
      p_directeur: f.directeurId,
      p_date_fin: f.dateFin,
      p_livrables: f.livrables,
      p_sites: f.siteIds,
    }),
  modifierChantier: (id: string, f: ChantierForm) =>
    call<{ ok: boolean }>("suivi_modifier_chantier", {
      p_chantier: id,
      p_nom: f.nom,
      p_objectif: f.objectif,
      p_activite: f.activite,
      p_directeur: f.directeurId,
      p_date_fin: f.dateFin,
      p_livrables: f.livrables,
      p_sites: f.siteIds,
    }),
  ajouterTache: (chantierId: string, f: TacheForm) =>
    call<string>("suivi_ajouter_tache", {
      p_chantier: chantierId,
      p_nom: f.nom,
      p_responsable: f.responsable,
      p_livrable: f.livrable,
      p_echeance: f.echeance,
      p_critique: f.critique,
      p_responsable_id: f.responsableId || null,
    }),
  modifierTache: (tacheId: string, f: TacheForm) =>
    call<{ ok: boolean }>("suivi_modifier_tache", {
      p_tache: tacheId,
      p_nom: f.nom,
      p_responsable: f.responsable,
      p_livrable: f.livrable,
      p_echeance: f.echeance,
      p_critique: f.critique,
      p_responsable_id: f.responsableId || null,
    }),
  equipe: () => call<{ id: string; nom: string; fonction: string }[]>("suivi_equipe"),
  majTache: (tacheId: string, avancement: number, validee: boolean, commentaire: string) =>
    call<{ ok: boolean }>("suivi_maj_tache", {
      p_tache: tacheId,
      p_avancement: avancement,
      p_validee: validee,
      p_commentaire: commentaire,
    }),
  retirerTache: (tacheId: string) =>
    call<{ ok: boolean }>("suivi_retirer_tache", { p_tache: tacheId }),
  decider: (blocageId: string, decision: string) =>
    call<{ ok: boolean }>("suivi_decider", { p_blocage: blocageId, p_decision: decision }),
  leverBlocage: (blocageId: string, commentaire: string) =>
    call<{ ok: boolean }>("suivi_lever_blocage", {
      p_blocage: blocageId,
      p_commentaire: commentaire,
    }),
};

/** Envoi d'une pesée de la file d'attente (utilisé par flushQueue). */
export async function sendPesee(p: PendingPesee): Promise<SendOutcome> {
  const online = typeof navigator === "undefined" ? true : navigator.onLine;
  if (!online) return { kind: "retry", message: "Hors connexion" };
  leverAttenteRenouvellement();
  let res: RpcResponse;
  try {
    const r = p.type === "ration" ? p.ration : undefined;
    const prod = p.type === "production" ? p.production : undefined;
    res = prod
      ? await (supabase as unknown as RpcClient).rpc("suivi_saisir_production", {
          p_id: p.id,
          p_produit: prod.produit,
          p_site: p.siteId,
          p_date: p.date,
          p_quantite: prod.quantite,
          p_note: prod.note,
        })
      : r
        ? await (supabase as unknown as RpcClient).rpc("suivi_enregistrer_ration", {
            p_id: p.id,
            p_site: p.siteId,
            p_boucle: r.boucle || null,
            p_lot: r.boucle ? null : r.lotId,
            p_aliment: r.aliment,
            p_quantite: r.quantite,
            p_date: p.date,
            p_moment: r.moment,
            p_donne_par: r.donnePar,
            p_saisie_le: p.saisieLe,
          })
        : await (supabase as unknown as RpcClient).rpc("suivi_enregistrer_pesee", {
            p_id: p.id,
            p_site: p.siteId,
            p_boucle: p.boucle,
            p_poids: p.poids,
            p_date: p.date,
            p_saisie_le: p.saisieLe,
          });
  } catch (e) {
    return { kind: "retry", message: String(e) };
  }
  if (res.error) return classifyError({ ...res.error, status: res.status }, online);
  const statut =
    (res.data as { statut?: string } | null)?.statut === "deja_recue"
      ? "deja_recue"
      : "enregistree";
  if ((p.type ?? "pesee") === "pesee" && p.photo) {
    // La pesée est reçue ; la photo suit. Coupure : on réessaie plus tard
    // (le renvoi de la pesée est sans effet). Refus : la pesée reste valable.
    let ph: RpcResponse;
    try {
      ph = await (supabase as unknown as RpcClient).rpc("suivi_joindre_photo_pesee", {
        p_pesee: p.id,
        p_image: p.photo,
      });
    } catch (e) {
      return { kind: "retry", message: String(e) };
    }
    if (ph.error) {
      const o = classifyError({ ...ph.error, status: ph.status }, online);
      if (o.kind === "retry") return o;
    }
  }
  return { kind: "ok", statut };
}

export type ResultatMensuel = {
  mois: string;
  abattus: number | null;
  ventes_viande: number | null;
  ventes_abats: number | null;
  stock_valorise: number | null;
  chiffre_affaires: number | null;
  achats_bovins: number | null;
  charges_boeufs: number | null;
  couts_directs: number | null;
  marge_brute: number | null;
  note: string;
};
