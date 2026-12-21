// Vue d'ensemble des BU (unités d'activité) : accueil de la CEO et du Président.
// Chaque BU est reliée au compte de son responsable ; ses chantiers sont ceux
// qu'il dirige.
import { meteo, type Meteo } from "./meteo";
import type { Chantier, SuiviRole } from "./types";

export const BU_ROLES: SuiviRole[] = ["dg", "president"];

export interface BuResponsable {
  id: string;
  nom: string;
  fonction: string;
  user_id: string | null;
  /** Le responsable s'est déjà connecté (profil créé). */
  compte_actif: boolean;
}

export interface Bu {
  id: string;
  nom: string;
  description: string;
  responsable: BuResponsable | null;
}

/** Écrans de l'app rattachés à une BU, en plus de ses chantiers. */
export const BU_ECRANS: Record<string, { to: string; label: string; texte: string }[]> = {
  production: [
    {
      to: "/suivi/production",
      label: "Production",
      texte: "Objectifs, récoltes et météo du trimestre",
    },
    { to: "/suivi/elevage/synthese", label: "Élevage", texte: "Bovins en direct, aliment, pesées" },
  ],
  valorisation: [
    {
      to: "/suivi/stocks/viande",
      label: "Stock viande",
      texte: "Viande par morceau, entrées et sorties",
    },
  ],
  mflow: [{ to: "/suivi/charges", label: "Charges", texte: "Charges par catégorie, 2024 à 2026" }],
};

export interface ResumeChantiers {
  chantiers: { c: Chantier; w: Meteo }[];
  /** Météo la plus urgente des chantiers, null s'il n'y en a aucun. */
  pire: Meteo | null;
  compte: Record<Meteo["k"], number>;
}

export function chantiersDeBu(
  bu: Bu,
  chantiers: Chantier[],
  now: Date = new Date(),
): ResumeChantiers {
  const uid = bu.responsable?.user_id ?? null;
  const rows = uid
    ? chantiers
        .filter((c) => c.directeur.id === uid)
        .map((c) => ({ c, w: meteo(c, now) }))
        .sort((a, b) => a.w.rank - b.w.rank || a.c.nom.localeCompare(b.c.nom))
    : [];
  const compte = { vert: 0, orange: 0, rouge: 0, gris: 0 };
  for (const r of rows) compte[r.w.k] += 1;
  return { chantiers: rows, pire: rows[0]?.w ?? null, compte };
}

export function texteCompte(r: ResumeChantiers): string {
  const n = r.chantiers.length;
  if (n === 0) return "Aucun chantier suivi pour l'instant";
  const parts = [`${n} chantier${n > 1 ? "s" : ""}`];
  if (r.compte.rouge) parts.push(`${r.compte.rouge} en rouge`);
  if (r.compte.orange) parts.push(`${r.compte.orange} à risque`);
  if (r.compte.gris) parts.push(`${r.compte.gris} à renseigner`);
  return parts.join(" · ");
}
