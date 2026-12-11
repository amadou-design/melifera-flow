// Lecture minimale d'un classeur Excel (.xlsx) dans le navigateur, sans
// dépendance : décompression ZIP (DecompressionStream), chaînes partagées ou
// en ligne, nombres. Suffit pour les extractions comptables (feuilles
// tabulaires, première ligne = en-têtes).

export type Cellule = string | number | boolean | null;

interface Entree {
  nom: string;
  methode: number;
  taille: number;
  offset: number;
}

function lireEntrees(buf: Uint8Array): Entree[] {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  // Fin du répertoire central (signature 0x06054b50), cherchée depuis la fin.
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("Ce fichier n'est pas un classeur Excel (.xlsx).");
  const nb = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  const out: Entree[] = [];
  for (let k = 0; k < nb; k++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error("Classeur Excel illisible.");
    const methode = dv.getUint16(p + 10, true);
    const taille = dv.getUint32(p + 20, true);
    const lNom = dv.getUint16(p + 28, true);
    const lExtra = dv.getUint16(p + 30, true);
    const lCom = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const nom = dec.decode(buf.subarray(p + 46, p + 46 + lNom));
    // L'en-tête local a ses propres longueurs de nom et d'extra.
    const lNomL = dv.getUint16(local + 26, true);
    const lExtraL = dv.getUint16(local + 28, true);
    out.push({ nom, methode, taille, offset: local + 30 + lNomL + lExtraL });
    p += 46 + lNom + lExtra + lCom;
  }
  return out;
}

async function extraire(buf: Uint8Array, e: Entree): Promise<string> {
  const brut = buf.subarray(e.offset, e.offset + e.taille);
  if (e.methode === 0) return new TextDecoder().decode(brut);
  if (e.methode !== 8) throw new Error(`Compression non prise en charge (${e.methode}).`);
  const flux = new Blob([brut as Uint8Array<ArrayBuffer>])
    .stream()
    .pipeThrough(new DecompressionStream("deflate-raw"));
  return await new Response(flux).text();
}

const ENTITES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
export function decoderXml(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e: string) =>
    e[0] === "#"
      ? String.fromCodePoint(
          e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1)),
        )
      : ENTITES[e.toLowerCase()]!,
  );
}

/** Texte d'un nœud <si> ou <is> : concatène les <t> (texte riche compris). */
function texte(xml: string): string {
  let out = "";
  for (const m of xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>|<t(?:\s[^>]*)?\/>/g))
    out += decoderXml(m[1] ?? "");
  return out;
}

function colonne(ref: string): number {
  let n = 0;
  for (const ch of ref.replace(/\d+$/, "")) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

/** Lignes d'une feuille XML (index 0 = ligne 1), cellules à leur colonne. */
export function lireFeuille(
  xml: string,
  partagees: string[],
): { numero: number; cellules: Cellule[] }[] {
  const lignes: { numero: number; cellules: Cellule[] }[] = [];
  for (const r of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const numero = Number(/\br="(\d+)"/.exec(r[1] ?? "")?.[1] ?? lignes.length + 1);
    const cellules: Cellule[] = [];
    for (const c of (r[2] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = c[1] ?? "";
      const corps = c[2] ?? "";
      const ref = /\br="([A-Z]+\d+)"/.exec(attrs)?.[1];
      const idx = ref ? colonne(ref) : cellules.length;
      const t = /\bt="(\w+)"/.exec(attrs)?.[1];
      const v = /<v>([\s\S]*?)<\/v>/.exec(corps)?.[1];
      let val: Cellule = null;
      if (t === "inlineStr") val = texte(/<is>([\s\S]*?)<\/is>/.exec(corps)?.[1] ?? "");
      else if (t === "s") val = v === undefined ? null : (partagees[Number(v)] ?? null);
      else if (t === "str" || t === "e") val = v === undefined ? null : decoderXml(v);
      else if (t === "b") val = v === "1";
      else if (v !== undefined && v !== "") val = Number(v);
      cellules[idx] = val;
    }
    for (let i = 0; i < cellules.length; i++) if (cellules[i] === undefined) cellules[i] = null;
    lignes.push({ numero, cellules });
  }
  return lignes;
}

export interface Classeur {
  feuilles: string[];
  feuille: (nom: string) => { numero: number; cellules: Cellule[] }[] | null;
}

/** Ouvre un classeur .xlsx (contenu binaire). */
export async function lireClasseur(data: ArrayBuffer | Uint8Array): Promise<Classeur> {
  const buf = data instanceof Uint8Array ? data : new Uint8Array(data);
  const entrees = new Map(lireEntrees(buf).map((e) => [e.nom.replace(/^\//, ""), e]));
  const lire = async (nom: string) => {
    const e = entrees.get(nom);
    return e ? await extraire(buf, e) : null;
  };
  const wb = await lire("xl/workbook.xml");
  if (!wb) throw new Error("Ce fichier n'est pas un classeur Excel (.xlsx).");
  const rels = (await lire("xl/_rels/workbook.xml.rels")) ?? "";
  const cibles = new Map<string, string>();
  for (const m of rels.matchAll(/<Relationship\b([^>]*)\/?>/g)) {
    const id = /\bId="([^"]+)"/.exec(m[1] ?? "")?.[1];
    const t = /\bTarget="([^"]+)"/.exec(m[1] ?? "")?.[1];
    if (id && t) cibles.set(id, t.startsWith("/") ? t.slice(1) : `xl/${t}`);
  }
  const feuilles: { nom: string; chemin: string }[] = [];
  for (const m of wb.matchAll(/<sheet\b([^>]*)\/?>/g)) {
    const nom = decoderXml(/\bname="([^"]*)"/.exec(m[1] ?? "")?.[1] ?? "");
    const rid = /\br:id="([^"]+)"/.exec(m[1] ?? "")?.[1] ?? "";
    const chemin = cibles.get(rid);
    if (chemin) feuilles.push({ nom, chemin });
  }
  const ss = await lire("xl/sharedStrings.xml");
  const partagees = ss
    ? [...ss.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => texte(m[1] ?? ""))
    : [];
  const xmls = new Map<string, string>();
  for (const f of feuilles) {
    const x = await lire(f.chemin);
    if (x) xmls.set(f.nom, x);
  }
  return {
    feuilles: feuilles.map((f) => f.nom),
    feuille: (nom) => {
      const x = xmls.get(nom);
      return x ? lireFeuille(x, partagees) : null;
    },
  };
}

/** Date Excel (numéro de série, ou texte JJ/MM/AAAA ou AAAA-MM-JJ) en AAAA-MM-JJ. */
export function dateExcel(v: Cellule): string | null {
  if (typeof v === "number" && v > 0) {
    const d = new Date(Math.round((v - 25569) * 86400000));
    return d.toISOString().slice(0, 10);
  }
  if (typeof v === "string") {
    const s = v.trim();
    let m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s);
    if (m) return `${m[3]}-${m[2]!.padStart(2, "0")}-${m[1]!.padStart(2, "0")}`;
    m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
    if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  }
  return null;
}
