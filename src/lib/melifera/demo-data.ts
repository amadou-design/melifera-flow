// Données de démonstration MELIFERA.
// Requêtes fictives de démonstration ; référentiel utilisateurs nominatif confirmé.
// Cette source sera remplacée par PostgreSQL / Supabase.

import type { AppUser, BusinessUnit, Request, StatusId } from "./types";
import { STATUS_MAP } from "./workflow";

export const BUSINESS_UNITS: BusinessUnit[] = [
  { id: "bu-apic", code: "APIC", name: "Apiculture & Ruchers", responsible: "Rattachement à préciser" },
  { id: "bu-trans", code: "TRANS", name: "Transformation & Miellerie", responsible: "Rattachement à préciser" },
  { id: "bu-com", code: "COM", name: "Commercial & Export", responsible: "Rattachement à préciser" },
  { id: "bu-log", code: "LOG", name: "Logistique & Achats", responsible: "Rattachement à préciser" },
  { id: "bu-sg", code: "SG", name: "Support & Services Généraux", responsible: "Rattachement à préciser" },
];

/**
 * Référentiel nominatif confirmé par MELIFERA.
 * Isseu Cissé et Omar Cissé cumulent les rôles Administrateur et Validateur.
 * Les cinq Responsables de BU ne sont volontairement rattachés à aucune BU
 * tant que la configuration n'est pas confirmée.
 */
export const USERS: AppUser[] = [
  {
    id: "u-isseu",
    name: "Isseu Cissé",
    roles: ["admin", "validateur"],
    jobTitle: "Administration et validation",
  },
  {
    id: "u-omar",
    name: "Omar Cissé",
    roles: ["admin", "validateur"],
    jobTitle: "Administration et validation",
  },
  { id: "u-maodo", name: "Maodo Wandianga", roles: ["demandeur"], jobTitle: "Responsable de BU" },
  { id: "u-gora", name: "Gora Faye", roles: ["demandeur"], jobTitle: "Responsable de BU" },
  { id: "u-bertrand", name: "Bertrand", roles: ["demandeur"], jobTitle: "Responsable de BU" },
  { id: "u-amoul", name: "Amoul Goudiaby", roles: ["demandeur"], jobTitle: "Responsable de BU" },
  { id: "u-simon", name: "Simon Dioh", roles: ["demandeur"], jobTitle: "Responsable de BU" },
];

export const DEMO_REQUESTS: Request[] = [];


/** Ordre d'affichage des statuts dans les filtres. */
export const STATUS_OPTIONS = Object.values(STATUS_MAP);
