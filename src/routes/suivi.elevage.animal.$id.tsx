import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { BarresConso, CourbePoids, Tuile } from "@/components/suivi/ElevageUi";
import { RequireSuivi, SuiviShell } from "@/components/suivi/SuiviShell";
import { suiviApi } from "@/lib/suivi/api";
import { fmtDay, fmtKg } from "@/lib/suivi/dates";
import {
  CATEGORIE_COULEUR,
  CATEGORIE_LABEL,
  enclosAnimal,
  estPese,
  fmtGmq,
  fmtIc,
  icPertinent,
  LECTURE_ROLES,
  STATUT_LABEL,
  type FicheAnimal,
} from "@/lib/suivi/elevage";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/suivi/elevage/animal/$id")({
  head: () => ({
    meta: [
      { title: "Fiche animal — MELIFERA Suivi Projets" },
      {
        name: "description",
        content: "Consommation journalière, pesées et gain de poids d'un animal.",
      },
      { property: "og:title", content: "Fiche animal — MELIFERA Suivi Projets" },
      { property: "og:description", content: "Consommation et croissance d'un animal." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <RequireSuivi role={LECTURE_ROLES}>
      <Fiche />
    </RequireSuivi>
  ),
});

const kgj = (n: number | null | undefined) =>
  n === null || n === undefined
    ? "—"
    : `${Number(n).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} kg/j`;

function Fiche() {
  const { id } = Route.useParams();
  const [jours, setJours] = useState(60);
  const [data, setData] = useState<FicheAnimal | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    suiviApi
      .ficheAnimal(id, jours)
      .then((d) => alive && setData(d))
      .catch((e: unknown) => alive && setErr(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
    };
  }, [id, jours]);

  if (err)
    return (
      <SuiviShell back={{ to: "/suivi/elevage/synthese", label: "Élevage" }}>
        <p className="text-wx-bad">Impossible de charger la fiche : {err}</p>
      </SuiviShell>
    );
  if (!data)
    return (
      <SuiviShell back={{ to: "/suivi/elevage/synthese", label: "Élevage" }}>
        <p className="text-muted-foreground">Chargement…</p>
      </SuiviShell>
    );

  const a = data.animal;
  const ind = data.indicateurs;
  const couleur = CATEGORIE_COULEUR[a.categorie];
  const gainTotal =
    data.points.length > 1
      ? data.points[data.points.length - 1]!.poids - data.points[0]!.poids
      : null;
  const joursNourris = data.conso.filter((c) => c.kg > 0).length;
  const consoTotale = data.conso.reduce((s, c) => s + c.kg, 0);

  return (
    <SuiviShell back={{ to: "/suivi/elevage/synthese", label: "Élevage" }}>
      <p className="flex items-center gap-2 text-xs font-bold tracking-wider text-muted-foreground uppercase">
        <span className="size-2.5 rounded-full" style={{ background: couleur }} />
        {CATEGORIE_LABEL[a.categorie]}
        {a.statut !== "present" ? ` · ${STATUT_LABEL[a.statut]} le ${fmtDay(a.date_sortie)}` : ""}
      </p>
      <h1 className="text-[30px] font-extrabold">
        {a.boucle}
        {a.nom ? <span className="font-semibold text-muted-foreground"> · {a.nom}</span> : null}
      </h1>
      <p className="text-muted-foreground">
        {[
          a.lot ? enclosAnimal(a.lot) : "Sans enclos",
          a.site,
          a.race,
          a.sexe === "M" ? "Mâle" : a.sexe === "F" ? "Femelle" : "",
          a.date_entree
            ? `entré le ${fmtDay(a.date_entree)}${a.poids_entree ? ` à ${fmtKg(a.poids_entree)}` : ""}`
            : "",
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      {a.note ? <p className="mt-1 text-sm">{a.note}</p> : null}

      <section className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-5">
        <Tuile
          label="Poids actuel"
          value={fmtKg(ind.dernier_poids)}
          hint={ind.derniere_pesee ? `le ${fmtDay(ind.derniere_pesee)}` : undefined}
        />
        <Tuile
          label="Gain depuis la pesée précédente"
          value={fmtGmq(ind.gmq_recent)}
          tone={ind.gmq_recent === null ? undefined : ind.gmq_recent < 0 ? "bad" : "ok"}
          hint={
            ind.precedent_poids !== null && ind.dernier_poids !== null
              ? `${ind.dernier_poids - ind.precedent_poids >= 0 ? "+" : ""}${(ind.dernier_poids - ind.precedent_poids).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} kg depuis le ${fmtDay(ind.precedente_pesee)}`
              : "Une 2e pesée est nécessaire"
          }
        />
        <Tuile
          label="GMQ sur la période"
          value={fmtGmq(ind.gmq_periode)}
          hint={ind.periode_du ? `depuis le ${fmtDay(ind.periode_du)}` : undefined}
        />
        <Tuile
          label="Mange par jour (7 j)"
          value={kgj(ind.conso_jour_7j)}
          hint={`${ind.jours_nourris_7j} jour(s) saisi(s) sur 7`}
        />
        <Tuile
          label="Indice de consommation"
          value={icPertinent(a.categorie) ? fmtIc(ind.ic) : "—"}
          hint={
            icPertinent(a.categorie) ? "kg d'aliment par kg gagné" : "non calculé (lait non suivi)"
          }
        />
      </section>

      <div className="mt-5 flex justify-end gap-1">
        {[30, 60, 90].map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => setJours(p)}
            aria-pressed={jours === p}
            className={cn(
              "min-h-[40px] rounded-lg border px-3 text-sm font-bold",
              jours === p ? "border-forest bg-forest text-white" : "border-border bg-card",
            )}
          >
            {p} jours
          </button>
        ))}
      </div>

      <div className="mt-2 grid gap-5 lg:grid-cols-2">
        <section className="rounded-2xl border border-border bg-card p-4">
          <h2 className="font-extrabold">Courbe de consommation</h2>
          <p className="text-sm text-muted-foreground">
            Aliment mangé chaque jour (sa part des distributions d'enclos comprise) ·{" "}
            {fmtKg(consoTotale)} sur {data.conso.length} jours, {joursNourris} jours saisis.
          </p>
          <div className="mt-3">
            <BarresConso data={data.conso} couleur={couleur} />
          </div>
        </section>
        {estPese(a.categorie) ? (
          <section className="rounded-2xl border border-border bg-card p-4">
            <h2 className="font-extrabold">Courbe de croissance</h2>
            <p className="text-sm text-muted-foreground">
              Poids à chaque pesée
              {gainTotal !== null
                ? ` · ${gainTotal >= 0 ? "+" : ""}${gainTotal.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} kg depuis le ${fmtDay(data.points[0]!.jour)}`
                : ""}
            </p>
            <div className="mt-3">
              {data.points.length ? (
                <CourbePoids data={data.points} couleur={couleur} />
              ) : (
                <p className="py-10 text-center text-muted-foreground">
                  Aucune pesée pour l'instant.
                </p>
              )}
            </div>
          </section>
        ) : null}
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        {estPese(a.categorie) ? (
          <section className="rounded-2xl border border-border bg-card">
            <h2 className="px-4 pt-4 font-extrabold">Pesées et gain de poids</h2>
            <table className="mt-2 w-full text-sm">
              <thead className="text-left text-muted-foreground">
                <tr>
                  {["Date", "Poids", "Gain", "GMQ"].map((h) => (
                    <th key={h} className="px-4 py-2 font-bold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[...data.points].reverse().map((p) => (
                  <tr key={p.jour} className="border-t border-border">
                    <td className="px-4 py-2">
                      {fmtDay(p.jour)}
                      {p.source === "entrée" ? (
                        <span className="text-xs text-muted-foreground"> (entrée)</span>
                      ) : null}
                    </td>
                    <td className="px-4 py-2 font-bold tabular-nums">{fmtKg(p.poids)}</td>
                    <td className="px-4 py-2 tabular-nums">
                      {p.gain === null
                        ? "—"
                        : `${p.gain >= 0 ? "+" : ""}${Number(p.gain).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} kg en ${p.jours} j`}
                    </td>
                    <td
                      className={cn(
                        "px-4 py-2 font-bold tabular-nums",
                        (p.gmq ?? 0) < 0 ? "text-wx-bad" : "text-forest",
                      )}
                    >
                      {fmtGmq(p.gmq)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ) : null}

        <section className="rounded-2xl border border-border bg-card p-4">
          <h2 className="font-extrabold">Ce qu'il a mangé sur {data.conso.length} jours</h2>
          {data.aliments.length ? (
            <ul className="mt-3 space-y-1.5 text-sm">
              {data.aliments.map((x) => (
                <li key={x.id} className="flex justify-between gap-3">
                  <span>{x.nom}</span>
                  <b className="tabular-nums">{fmtKg(x.kg)}</b>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-muted-foreground">Aucun aliment saisi sur la période.</p>
          )}
          <h3 className="mt-5 font-bold">Dernières distributions</h3>
          <ul className="mt-2 max-h-72 divide-y divide-border overflow-y-auto text-sm">
            {data.distributions.map((d, i) => (
              <li key={i} className="py-2">
                <b>{fmtDay(d.date)}</b> {d.moment ? `· ${d.moment} ` : ""}· {d.aliment} ·{" "}
                <b>{fmtKg(d.part)}</b>
                {d.animaux > 1 ? (
                  <span className="text-muted-foreground">
                    {" "}
                    (sa part de {fmtKg(d.quantite)} pour {d.cible}, {d.animaux} animaux)
                  </span>
                ) : null}
                <span className="block text-xs text-muted-foreground">Donné par {d.par}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <PhotosPesees bovin={id} />
    </SuiviShell>
  );
}

type PhotoPesee = { pesee_id: string; date: string; poids: number; image: string };

/** Photos prises à la pesée (facultatives) : n'apparaît que s'il y en a. */
function PhotosPesees({ bovin }: { bovin: string }) {
  const [photos, setPhotos] = useState<PhotoPesee[]>([]);
  const [grande, setGrande] = useState<PhotoPesee | null>(null);
  useEffect(() => {
    let alive = true;
    suiviApi
      .photosBovin(bovin)
      .then((p) => alive && setPhotos(Array.isArray(p) ? p : []))
      .catch(() => alive && setPhotos([]));
    return () => {
      alive = false;
    };
  }, [bovin]);
  if (!photos.length) return null;
  return (
    <section
      className="mt-5 rounded-2xl border border-border bg-card p-4"
      data-testid="photos-pesees"
    >
      <h2 className="font-extrabold">Photos des pesées</h2>
      <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {photos.map((p) => (
          <li key={p.pesee_id}>
            <button type="button" onClick={() => setGrande(p)} className="block w-full text-left">
              <img
                src={p.image}
                alt={`Pesée du ${fmtDay(p.date)}`}
                loading="lazy"
                className="aspect-[4/3] w-full rounded-xl border border-border object-cover"
              />
              <span className="mt-1 block text-sm">
                {fmtDay(p.date)} · <b className="tabular-nums">{fmtKg(Number(p.poids))}</b>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {grande ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Pesée du ${fmtDay(grande.date)}`}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-black/80 p-4"
          onClick={() => setGrande(null)}
        >
          <img src={grande.image} alt="" className="max-h-[80dvh] max-w-full rounded-xl" />
          <p className="font-bold text-white">
            {fmtDay(grande.date)} · {fmtKg(Number(grande.poids))} · touchez pour fermer
          </p>
        </div>
      ) : null}
    </section>
  );
}
