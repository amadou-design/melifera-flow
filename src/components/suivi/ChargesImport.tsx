// Import d'un fichier de charges détaillées (Excel) par la CEO : lecture
// dans le navigateur, aperçu des totaux et du rapprochement Odoo, puis
// remplacement complet des charges par la base (tout ou rien).
import { CheckCircle2, FileSpreadsheet, Upload, X } from "lucide-react";
import { useRef, useState } from "react";

import { suiviApi } from "@/lib/suivi/api";
import { fmtF, fmtFCourt, NATURE_COULEUR, NATURE_LABEL, NATURES } from "@/lib/suivi/charges";
import { lots, preparerImport, type Preparation } from "@/lib/suivi/charges-import";
import { lireClasseur } from "@/lib/suivi/xlsx";
import { cn } from "@/lib/utils";

type Etat =
  | { etape: "repos" }
  | { etape: "lecture"; fichier: string }
  | { etape: "apercu"; fichier: string; prep: Preparation }
  | { etape: "envoi"; fichier: string; prep: Preparation; fait: number }
  | { etape: "termine"; fichier: string; lignes: number }
  | { etape: "erreur"; message: string };

export function ImportCharges({ onImporte }: { onImporte: () => void }) {
  const [etat, setEtat] = useState<Etat>({ etape: "repos" });
  const input = useRef<HTMLInputElement>(null);

  const choisir = async (f: File) => {
    setEtat({ etape: "lecture", fichier: f.name });
    try {
      const prep = preparerImport(await lireClasseur(await f.arrayBuffer()));
      setEtat({ etape: "apercu", fichier: f.name, prep });
    } catch (e) {
      setEtat({ etape: "erreur", message: e instanceof Error ? e.message : String(e) });
    }
  };

  const importer = async (fichier: string, prep: Preparation) => {
    setEtat({ etape: "envoi", fichier, prep, fait: 0 });
    try {
      const id = await suiviApi.chargesImportDebut(fichier);
      let fait = 0;
      for (const lot of lots(prep.lignes)) {
        fait += await suiviApi.chargesImportLot(id, lot);
        setEtat({ etape: "envoi", fichier, prep, fait });
      }
      if (prep.controle.length) await suiviApi.chargesImportControle(id, prep.controle);
      const r = await suiviApi.chargesImportValider(id, prep.lignes.length);
      setEtat({ etape: "termine", fichier, lignes: r.lignes });
      onImporte();
    } catch (e) {
      setEtat({
        etape: "erreur",
        message: `${e instanceof Error ? e.message : String(e)} Les charges affichées n'ont pas changé.`,
      });
    }
  };

  const fermer = () => setEtat({ etape: "repos" });

  return (
    <section
      className="mt-4 rounded-2xl border border-border bg-card p-4"
      data-testid="import-charges"
    >
      <div className="flex flex-wrap items-center gap-3">
        <FileSpreadsheet className="size-5 shrink-0 text-forest" />
        <div className="min-w-0 flex-1">
          <h2 className="font-extrabold">Mettre à jour les charges</h2>
          <p className="text-sm text-muted-foreground">
            Importez l'extraction « Charges détaillées » (Excel, feuille « Lignes »). Elle remplace
            toutes les charges affichées, pour vous et le Président.
          </p>
        </div>
        <input
          ref={input}
          type="file"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="hidden"
          aria-label="Fichier Excel des charges"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void choisir(f);
          }}
        />
        <button
          type="button"
          onClick={() => input.current?.click()}
          disabled={etat.etape === "lecture" || etat.etape === "envoi"}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-forest px-4 font-bold text-white hover:bg-forest-dark disabled:opacity-50"
        >
          <Upload className="size-4" /> Importer un fichier
        </button>
      </div>

      {etat.etape === "lecture" ? (
        <p className="mt-3 text-sm text-muted-foreground">Lecture de {etat.fichier}…</p>
      ) : null}

      {etat.etape === "erreur" ? (
        <p className="mt-3 flex items-start gap-2 rounded-xl bg-wx-bad/10 p-3 text-sm" role="alert">
          <X className="mt-0.5 size-4 shrink-0 text-wx-bad" />
          <span className="flex-1">{etat.message}</span>
          <button type="button" onClick={fermer} className="font-bold underline">
            Fermer
          </button>
        </p>
      ) : null}

      {etat.etape === "termine" ? (
        <p
          className="mt-3 flex items-center gap-2 rounded-xl bg-forest-soft p-3 text-sm"
          role="status"
        >
          <CheckCircle2 className="size-4 shrink-0 text-forest" />
          <span className="flex-1">
            {etat.fichier} importé : {etat.lignes.toLocaleString("fr-FR")} écritures. Les courbes et
            les montants sont à jour.
          </span>
          <button type="button" onClick={fermer} className="font-bold underline">
            Fermer
          </button>
        </p>
      ) : null}

      {etat.etape === "apercu" || etat.etape === "envoi" ? (
        <Apercu
          fichier={etat.fichier}
          prep={etat.prep}
          envoi={etat.etape === "envoi" ? etat.fait : null}
          onAnnuler={fermer}
          onValider={() => void importer(etat.fichier, etat.prep)}
        />
      ) : null}
    </section>
  );
}

function Apercu({
  fichier,
  prep,
  envoi,
  onAnnuler,
  onValider,
}: {
  fichier: string;
  prep: Preparation;
  envoi: number | null;
  onAnnuler: () => void;
  onValider: () => void;
}) {
  const ecarts = prep.rapprochement.filter((r) => r.odoo !== null && r.odoo !== r.extrait).length;
  return (
    <div className="mt-4 border-t border-border pt-4" data-testid="apercu-import">
      <p className="text-sm">
        <b>{fichier}</b> : {prep.lignes.length.toLocaleString("fr-FR")} écritures, {prep.categories}{" "}
        catégories, du {prep.premiere.split("-").reverse().join("/")} au{" "}
        {prep.derniere.split("-").reverse().join("/")}.
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-4">
        {NATURES.map((n) => (
          <div key={n} className="rounded-xl bg-muted/50 p-3">
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className="size-2 rounded-full" style={{ background: NATURE_COULEUR[n] }} />
              {NATURE_LABEL[n]}
            </p>
            <p className="font-extrabold">{fmtFCourt(prep.natures[n])}</p>
          </div>
        ))}
      </div>
      {prep.rapprochement.some((r) => r.odoo !== null) ? (
        <p
          className={cn(
            "mt-3 flex items-center gap-2 text-sm font-semibold",
            ecarts ? "text-wx-bad" : "text-forest",
          )}
        >
          <CheckCircle2 className="size-4" />
          {ecarts
            ? `Écart avec le compte de résultat Odoo sur ${ecarts} trimestre(s).`
            : `Comptes 6 et 8 identiques au compte de résultat Odoo sur les ${prep.rapprochement.length} trimestres (${fmtF(prep.rapprochement.reduce((s, r) => s + r.extrait, 0))}).`}
        </p>
      ) : null}
      {prep.avertissements.map((a) => (
        <p key={a} className="mt-1 text-sm text-wx-bad">
          {a}
        </p>
      ))}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onValider}
          disabled={envoi !== null}
          className="inline-flex min-h-[44px] items-center rounded-xl bg-forest px-4 font-bold text-white hover:bg-forest-dark disabled:opacity-60"
        >
          {envoi !== null
            ? `Envoi… ${Math.round((envoi / prep.lignes.length) * 100)} %`
            : "Remplacer les charges par ce fichier"}
        </button>
        <button
          type="button"
          onClick={onAnnuler}
          disabled={envoi !== null}
          className="inline-flex min-h-[44px] items-center rounded-xl border border-input px-4 font-bold disabled:opacity-50"
        >
          Annuler
        </button>
      </div>
    </div>
  );
}
