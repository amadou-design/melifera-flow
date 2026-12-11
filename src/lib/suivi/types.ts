// Types du module Suivi Projets (chantiers, pesées, blocages).
// Les données viennent des fonctions SQL `suivi_*` (voir la migration).

export type SuiviRole = "chef_site" | "directeur" | "dg" | "president" | "ouvrier";
export type Tenable = "vert" | "orange" | "rouge";
export type BlocageStatut = "ouvert" | "decide" | "leve";

export const ROLE_LABEL: Record<SuiviRole, string> = {
  chef_site: "Chef de site",
  directeur: "Directeur de chantier",
  dg: "Direction générale",
  president: "Président",
  ouvrier: "Ouvrier (saisie)",
};

export interface SiteRef {
  id: string;
  code: string;
  nom: string;
  activite: string;
}

export interface Moi {
  id: string;
  nom: string;
  fonction: string;
  roles: SuiviRole[];
  sites: SiteRef[];
  /** Droits sur l'élevage (absent si la migration élevage n'est pas appliquée). */
  elevage?: { saisie: boolean; gestion: boolean; lecture: boolean };
  /** Droits sur les stocks (absent si la migration stocks n'est pas appliquée). */
  stocks?: { lecture: boolean; viande_gestion: boolean; viande_sortie: boolean };
  /** Droits sur les objectifs de production (absent si la migration n'est pas appliquée). */
  production?: { lecture: boolean; objectifs: boolean; saisie: boolean };
  /** Charges par catégorie : CEO et Président seulement (absent si la migration n'est pas appliquée). */
  charges?: { lecture: boolean; import?: boolean };
}

export interface BovinSite {
  id: string;
  boucle: string;
  categorie: string;
  lot: string | null;
  dernier_poids: number | null;
  derniere_date: string | null;
  source: "entrée" | "pesée";
}

export interface PeseeLigne {
  id: string;
  boucle: string;
  poids_kg: number;
  date_pesee: string;
  auteur: string;
  saisie_le?: string;
  recue_le: string;
}

export interface SiteDetail {
  site: SiteRef;
  lots: { id: string; code: string; libelle: string; tetes: number }[];
  bovins: BovinSite[];
  pesees: PeseeLigne[];
}

export interface PeseesLot {
  lot: { id: string; code: string; libelle: string; site: string };
  du: string;
  au: string;
  effectif: number;
  bovins_peses: number;
  pesees: PeseeLigne[];
  non_peses: string[];
}

export interface Tache {
  id: string;
  nom: string;
  responsable: string;
  /** Compte de la personne responsable, quand elle fait partie de l'équipe. */
  responsable_id?: string | null;
  livrable: string;
  echeance: string;
  critique: boolean;
  validee: boolean;
  avancement: number;
  maj_le: string | null;
}

export interface Point {
  id: string;
  date: string;
  cree_le: string;
  tenable: Tenable;
  avance: string;
  bloque: string;
  auteur: string;
}

export interface Blocage {
  id: string;
  tache_id: string | null;
  cause: string;
  critique: boolean;
  decision_attendue: string;
  echeance_decision: string;
  statut: BlocageStatut;
  signale_par: string;
  signale_le: string;
  decision: string | null;
  decide_par: string | null;
  decide_le: string | null;
  leve_par: string | null;
  leve_le: string | null;
  leve_commentaire: string | null;
}

export interface JournalEntree {
  at: string;
  type: string;
  texte: string;
  auteur: string | null;
}

export interface Chantier {
  id: string;
  nom: string;
  objectif: string;
  /** Activité choisie par la DG (vide pour les chantiers créés avant ce champ). */
  activite?: string | null;
  date_fin?: string | null;
  livrables?: string;
  site_ids?: string[];
  directeur: { id: string | null; nom: string | null };
  sites: string[];
  lots: { id: string; code: string; libelle: string; tetes: number }[];
  taches: Tache[];
  points: Point[];
  blocages: Blocage[];
  journal: JournalEntree[];
}
