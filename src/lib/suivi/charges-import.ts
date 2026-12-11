// Préparation de l'import d'un fichier de charges détaillées (extraction
// Odoo) : lecture de la feuille « Lignes », contrôles, totaux à montrer avant
// de remplacer les données. Pur, testable sans navigateur.
import type { Nature } from "./charges";
import { dateExcel, type Cellule, type Classeur } from "./xlsx";

export interface LigneImport {
  ligne: number;
  nature: Nature;
  categorie: string;
  date_charge: string;
  piece: string | null;
  compte: string | null;
  compte_libelle: string | null;
  classe: string | null;
  libelle: string | null;
  montant: number;
  partenaire: string | null;
  analytique: string | null;
  journal: string | null;
  doublon: string | null;
  avoir: boolean;
  raison: string | null;
}

export interface ControleImport {
  trimestre: string;
  total_odoo: number;
  nb_lignes: number | null;
}

export interface Preparation {
  lignes: LigneImport[];
  controle: ControleImport[];
  natures: Record<Nature, number>;
  categories: number;
  premiere: string;
  derniere: string;
  /** Par trimestre : total des comptes 6 et 8 du fichier et total Odoo. */
  rapprochement: { trimestre: string; extrait: number; odoo: number | null }[];
  avertissements: string[];
}

const NATURE: Record<string, Nature> = {
  fixe: "fixe",
  "charge fixe": "fixe",
  "charges fixes": "fixe",
  variable: "variable",
  "charge variable": "variable",
  "charges variables": "variable",
  investissement: "investissement",
  investissements: "investissement",
  "à vérifier": "a_verifier",
  "a verifier": "a_verifier",
};

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Colonnes attendues (en-têtes du fichier, accents et casse ignorés). */
const COLONNES = {
  date: ["date"],
  piece: ["n piece", "piece", "numero piece"],
  journal: ["journal"],
  compte: ["compte n", "compte", "numero compte"],
  compte_libelle: ["compte libelle", "libelle compte"],
  classe: ["classe"],
  libelle: ["libelle ligne", "libelle"],
  partenaire: ["partenaire fournisseur", "partenaire", "fournisseur"],
  montant: ["montant net", "montant"],
  analytique: ["compte analytique", "analytique"],
  reference: ["ref facture", "reference"],
  nature: ["nature"],
  categorie: ["categorie"],
  raison: ["raison commentaire", "commentaire"],
  doublon: ["doublon probable", "doublon"],
  avoir: ["avoir extourne", "avoir"],
} as const;
type Col = keyof typeof COLONNES;
const OBLIGATOIRES: Col[] = ["date", "montant", "nature", "categorie"];

const txt = (v: Cellule | undefined): string | null => {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s === "" ? null : s;
};
const nombre = (v: Cellule | undefined): number | null => {
  if (typeof v === "number") return v;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v.replace(/\s/g, "").replace(",", "."));
    return Number.isFinite(n) ? n : null;
  }
  return null;
};

function trimestreDe(iso: string): string {
  return `${iso.slice(0, 4)}-T${Math.ceil(Number(iso.slice(5, 7)) / 3)}`;
}

/** Lit et contrôle le classeur. Lève une erreur claire si le format ne convient pas. */
export function preparerImport(classeur: Classeur): Preparation {
  const nomLignes =
    classeur.feuilles.find((f) => norm(f) === "lignes") ?? classeur.feuilles[0] ?? "";
  const feuille = classeur.feuille(nomLignes);
  if (!feuille || feuille.length < 2) throw new Error("La feuille « Lignes » est vide ou absente.");
  const entetes = feuille[0]!.cellules.map((c) => norm(String(c ?? "")));
  const pos = {} as Record<Col, number>;
  for (const [col, noms] of Object.entries(COLONNES) as [Col, readonly string[]][]) {
    pos[col] = noms.map((n) => entetes.indexOf(n)).find((i) => i >= 0) ?? -1;
  }
  const manquantes = OBLIGATOIRES.filter((c) => pos[c] < 0);
  if (manquantes.length)
    throw new Error(
      `Colonnes introuvables dans « ${nomLignes} » : ${manquantes.join(", ")}. Utilisez le modèle « Charges détaillées ».`,
    );

  const lignes: LigneImport[] = [];
  const erreurs: string[] = [];
  for (const { numero, cellules } of feuille.slice(1)) {
    const at = (c: Col) => (pos[c] >= 0 ? cellules[pos[c]] : null);
    if (cellules.every((c) => c === null || c === "")) continue;
    const date = dateExcel(at("date") ?? null);
    const montant = nombre(at("montant"));
    const natureTxt = txt(at("nature"));
    const nature = natureTxt ? NATURE[natureTxt.toLowerCase()] : undefined;
    const categorie = txt(at("categorie"));
    if (!date || montant === null || !nature || !categorie) {
      if (erreurs.length < 5)
        erreurs.push(
          `ligne ${numero} : ${!date ? "date" : montant === null ? "montant" : !nature ? `nature « ${natureTxt ?? ""} »` : "catégorie"} invalide`,
        );
      continue;
    }
    lignes.push({
      ligne: numero,
      nature,
      categorie,
      date_charge: date,
      piece: txt(at("piece")),
      compte: txt(at("compte")),
      compte_libelle: txt(at("compte_libelle")),
      classe: txt(at("classe")) ?? txt(at("compte"))?.slice(0, 1) ?? null,
      libelle: txt(at("libelle")) ?? txt(at("reference")),
      montant: Math.round(montant),
      partenaire: txt(at("partenaire")),
      analytique: txt(at("analytique")),
      journal: txt(at("journal")),
      doublon: txt(at("doublon")),
      avoir: Boolean(txt(at("avoir"))),
      raison: txt(at("raison")),
    });
  }
  if (erreurs.length)
    throw new Error(`Écritures illisibles (${erreurs.join(" ; ")}). Rien n'a été importé.`);
  if (lignes.length === 0) throw new Error("Aucune écriture dans le fichier.");

  // Feuille de contrôle facultative.
  const controle: ControleImport[] = [];
  const nomCtl = classeur.feuilles.find((f) => norm(f).startsWith("controle"));
  const ctl = nomCtl ? classeur.feuille(nomCtl) : null;
  if (ctl && ctl.length > 1) {
    const h = ctl[0]!.cellules.map((c) => norm(String(c ?? "")));
    const iT = h.indexOf("trimestre");
    const iO = h.findIndex((x) => x.includes("compte de resultat") || x.includes("odoo"));
    const iN = h.findIndex((x) => x.startsWith("nb lignes"));
    if (iT >= 0 && iO >= 0)
      for (const { cellules } of ctl.slice(1)) {
        const t = txt(cellules[iT]);
        const o = nombre(cellules[iO]);
        if (t && /^\d{4}-T[1-4]$/.test(t) && o !== null)
          controle.push({
            trimestre: t,
            total_odoo: Math.round(o),
            nb_lignes: iN >= 0 ? nombre(cellules[iN]) : null,
          });
      }
  }

  const natures: Record<Nature, number> = {
    fixe: 0,
    variable: 0,
    investissement: 0,
    a_verifier: 0,
  };
  const cats = new Set<string>();
  const parTrim = new Map<string, number>();
  for (const l of lignes) {
    natures[l.nature] += l.montant;
    cats.add(`${l.nature}|${l.categorie}`);
    const c = l.compte ?? "";
    if (c.startsWith("6") || c.startsWith("8")) {
      const t = trimestreDe(l.date_charge);
      parTrim.set(t, (parTrim.get(t) ?? 0) + l.montant);
    }
  }
  const odoo = new Map(controle.map((c) => [c.trimestre, c.total_odoo]));
  const trims = [...new Set([...parTrim.keys(), ...odoo.keys()])].sort();
  const rapprochement = trims.map((t) => ({
    trimestre: t,
    extrait: parTrim.get(t) ?? 0,
    odoo: odoo.get(t) ?? null,
  }));
  const avertissements: string[] = [];
  const ecarts = rapprochement.filter((r) => r.odoo !== null && r.odoo !== r.extrait);
  if (ecarts.length)
    avertissements.push(
      `Écart avec Odoo sur ${ecarts.map((e) => e.trimestre).join(", ")} : vérifiez le fichier avant d'importer.`,
    );
  if (!controle.length)
    avertissements.push(
      "Pas de feuille « Contrôle trimestres » : les totaux ne seront pas rapprochés d'Odoo.",
    );
  const dates = lignes.map((l) => l.date_charge).sort();
  return {
    lignes,
    controle,
    natures,
    categories: cats.size,
    premiere: dates[0]!,
    derniere: dates[dates.length - 1]!,
    rapprochement,
    avertissements,
  };
}

/** Découpe en lots pour l'envoi (taille de requête raisonnable). */
export function lots<T>(items: T[], taille = 400): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += taille) out.push(items.slice(i, i + taille));
  return out;
}
