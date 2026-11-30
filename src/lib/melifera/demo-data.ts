// Référentiel MELIFERA : secteurs d'activité et personnes réelles de l'organisation
// (les mêmes que dans Suivi Projets). Aucune requête fictive.

import type { AppUser, BusinessUnit, Request } from "./types";
import { STATUS_MAP } from "./workflow";

export const BUSINESS_UNITS: BusinessUnit[] = [
  { id: "bu-valorisation", code: "VALO", name: "Valorisation (abattage, carcasses, ventes, volaille)", responsible: "Gora Faye" },
  { id: "bu-embouche", code: "EMB", name: "Embouche et agriculture (maralfalfa)", responsible: "Maodo Wandianga" },
  { id: "bu-genie-civil", code: "GC", name: "Génie civil et sentiers", responsible: "Boubacar Wandianga, Bertrand Molière" },
  { id: "bu-immobilier", code: "IMMO", name: "Commercialisation immobilière (Airbnb)", responsible: "Dado Wandianga" },
  { id: "bu-finance", code: "FIN", name: "Finance et trésorerie (dépenses, factures, achats)", responsible: "Amoul Goudiaby" },
  { id: "bu-logistique", code: "LOG", name: "Logistique (livraisons boucheries, recettes par bœuf)", responsible: "Souleymane Wandianga" },
];

/**
 * Personnes réelles de MELIFERA.
 * Isseu Cissé (CEO) et Omar Cissé (Président) cumulent les rôles Administrateur et Validateur.
 * Chaque responsable est rattaché à son secteur.
 */
export const USERS: AppUser[] = [
  {
    id: "u-isseu",
    name: "Isseu Cissé",
    roles: ["admin", "validateur"],
    jobTitle: "CEO — Direction générale",
  },
  {
    id: "u-omar",
    name: "Omar Cissé",
    roles: ["admin", "validateur"],
    jobTitle: "Président",
  },
  { id: "u-gora", name: "Gora Faye", roles: ["demandeur"], jobTitle: "Responsable valorisation", businessUnitId: "bu-valorisation" },
  { id: "u-maodo", name: "Maodo Wandianga", roles: ["demandeur"], jobTitle: "Responsable embouche et agriculture", businessUnitId: "bu-embouche" },
  { id: "u-boubacar", name: "Boubacar Wandianga", roles: ["demandeur"], jobTitle: "Génie civil et sentiers", businessUnitId: "bu-genie-civil" },
  { id: "u-bertrand", name: "Bertrand Molière", roles: ["demandeur"], jobTitle: "Génie civil et sentiers", businessUnitId: "bu-genie-civil" },
  { id: "u-dado", name: "Dado Wandianga", roles: ["demandeur"], jobTitle: "Commercialisation immobilière", businessUnitId: "bu-immobilier" },
  { id: "u-amoul", name: "Amoul Goudiaby", roles: ["demandeur"], jobTitle: "Finance et trésorerie", businessUnitId: "bu-finance" },
  { id: "u-souleymane", name: "Souleymane Wandianga", roles: ["demandeur"], jobTitle: "Responsable logistique", businessUnitId: "bu-logistique" },
];

export const DEMO_REQUESTS: Request[] = [];


/** Ordre d'affichage des statuts dans les filtres. */
export const STATUS_OPTIONS = Object.values(STATUS_MAP);
