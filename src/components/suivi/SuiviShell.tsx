// Coque mobile du module Suivi Projets : barre verte, navigation basse sur
// téléphone/tablette, bascule de rôle pour les personnes qui en cumulent.
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  Building2,
  ClipboardList,
  Home,
  LayoutGrid,
  Target,
  LogOut,
  Package,
  PawPrint,
  Receipt,
  Scale,
  Sprout,
  Wheat,
  WifiOff,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

import { suiviApi } from "@/lib/suivi/api";
import { homeForRole, useSuiviAuth } from "@/lib/suivi/auth";
import { garderHorsLigne } from "@/lib/suivi/hors-ligne";
import { ROLE_LABEL, type SuiviRole } from "@/lib/suivi/types";
import { cn } from "@/lib/utils";

/** `court` : libellé de la barre du bas sur téléphone, quand il y a beaucoup d'entrées. */
type NavItem = {
  to: string;
  label: string;
  icon: typeof Home;
  court?: string;
  /** Autres écrans où cette entrée reste allumée. */
  aussi?: string[];
};

/** Écrans de la BU Production, ouverts depuis la vue d'ensemble. */
const PRODUCTION_BU = ["/suivi/production", "/suivi/elevage", "/suivi/resultats"];

const NAV: Record<SuiviRole, NavItem[]> = {
  chef_site: [
    { to: "/suivi/site", label: "Mon site", icon: Home },
    { to: "/suivi/pesee", label: "Peser", icon: Scale },
  ],
  directeur: [{ to: "/suivi/chantiers", label: "Mes chantiers", icon: ClipboardList }],
  // CEO et Président : la vue d'ensemble des BU ; Production, Élevage et
  // Résultats ne s'ouvrent que depuis la carte Production (onglets de la BU).
  dg: [
    { to: "/suivi/bu", label: "Vue d'ensemble", icon: LayoutGrid, aussi: PRODUCTION_BU },
    { to: "/suivi/direction", label: "Chantiers", icon: Building2 },
  ],
  ouvrier: [
    { to: "/suivi/elevage", label: "Saisie", icon: Home },
    { to: "/suivi/elevage/aliment", label: "Aliment", icon: Wheat },
    { to: "/suivi/elevage/pesee", label: "Pesée", icon: Scale },
    { to: "/suivi/production/saisie", label: "Production", court: "Récolte", icon: Sprout },
  ],
  president: [
    { to: "/suivi/bu", label: "Vue d'ensemble", icon: LayoutGrid, aussi: PRODUCTION_BU },
    { to: "/suivi/direction", label: "Chantiers", icon: Building2 },
  ],
};

/**
 * Menu du rôle actif, complété par l'élevage (responsable embouche, chef de
 * site) et les stocks (responsables embouche, valorisation et logistique).
 */
function navFor(
  role: SuiviRole | null,
  droits?: {
    elevage?: { saisie: boolean; gestion: boolean } | undefined;
    stocks?: { lecture: boolean; viande_gestion: boolean; viande_sortie: boolean } | undefined;
    production?: { lecture: boolean; objectifs: boolean; saisie: boolean } | undefined;
    charges?: { lecture: boolean } | undefined;
  },
  mesBu: { id: string; nom: string }[] = [],
): NavItem[] {
  if (!role) return [];
  const base = NAV[role];
  const elevage = droits?.elevage;
  const stocks = droits?.stocks;
  const production = droits?.production;
  if (role === "directeur") {
    // Responsable embouche et agriculture : la production d'abord.
    const items: NavItem[] = production?.objectifs
      ? [{ to: "/suivi/production", label: "Production", icon: Sprout }, ...base]
      : [...base];
    if (elevage?.gestion)
      items.push(
        { to: "/suivi/elevage", label: "Saisie élevage", court: "Saisie", icon: Wheat },
        { to: "/suivi/elevage/synthese", label: "Élevage", icon: PawPrint },
      );
    if (stocks?.viande_gestion || stocks?.viande_sortie)
      items.push({
        to: "/suivi/stocks/viande",
        label: "Stock viande",
        court: "Viande",
        icon: Package,
      });
    if (stocks?.lecture && !production?.objectifs)
      items.push({ to: "/suivi/stocks", label: "Stocks", icon: Package });
    // Responsable d'une BU : ses objectifs (ex. Bertrand, Immobilier).
    for (const b of mesBu)
      if (b.id !== "production")
        items.push({
          to: `/suivi/bu/${b.id}`,
          label: `Objectifs ${b.nom}`,
          court: "Objectifs",
          icon: Target,
        });
    return items;
  }
  if (role === "chef_site") {
    const items = [...base];
    if (production?.lecture)
      items.unshift({ to: "/suivi/production", label: "Production", icon: Sprout });
    if (elevage?.saisie)
      items.push({ to: "/suivi/elevage/aliment", label: "Aliment", icon: Wheat });
    return items;
  }
  if ((role === "dg" || role === "president") && droits?.charges?.lecture) {
    // Charges : CEO et Président seulement (droit vérifié par la base).
    const items = [...base];
    items.splice(1, 0, { to: "/suivi/charges", label: "Charges", icon: Receipt });
    return items;
  }
  return base;
}

/** BU dont la personne est responsable (gardées sur l'appareil pour le hors connexion). */
function useMesBu(uid: string | undefined): { id: string; nom: string }[] {
  const [bus, setBus] = useState<{ id: string; nom: string }[]>([]);
  useEffect(() => {
    if (!uid) return setBus([]);
    const key = `melifera.suivi.mesbu.${uid}`;
    try {
      const raw = localStorage.getItem(key);
      if (raw) setBus(JSON.parse(raw) as { id: string; nom: string }[]);
    } catch {
      /* ignore */
    }
    let alive = true;
    suiviApi
      .mesBu()
      .then((b) => {
        if (!alive) return;
        setBus(b);
        try {
          localStorage.setItem(key, JSON.stringify(b));
        } catch {
          /* ignore */
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [uid]);
  return bus;
}

export function useOnline(): boolean {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    setOnline(navigator.onLine);
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
    };
  }, []);
  return online;
}

function initials(nom: string): string {
  return nom
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

export function SuiviShell({
  children,
  back,
}: {
  children: ReactNode;
  back?: { to: string; label: string } | undefined;
}) {
  const { moi, role, setRole, signOut } = useSuiviAuth();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const online = useOnline();
  const [menu, setMenu] = useState(false);
  const mesBu = useMesBu(role === "directeur" ? moi?.id : undefined);
  const items = navFor(
    role,
    {
      elevage: moi?.elevage,
      stocks: moi?.stocks,
      production: moi?.production,
      charges: moi?.charges,
    },
    mesBu,
  );
  const pagesMenu = items.map((i) => i.to).join("|");
  useEffect(() => {
    if (moi) garderHorsLigne(pagesMenu.split("|"));
  }, [moi, pagesMenu]);
  // Entrée active : celle dont le chemin correspond le plus précisément.
  const activeTo = items
    .filter((i) =>
      [i.to, ...(i.aussi ?? [])].some((p) => pathname === p || pathname.startsWith(`${p}/`)),
    )
    .sort((a, b) => b.to.length - a.to.length)[0]?.to;

  const switchRole = (r: SuiviRole) => {
    setRole(r);
    setMenu(false);
    void navigate({ to: homeForRole(r) });
  };

  return (
    <div className="min-h-screen bg-ground text-ink">
      <header className="sticky top-0 z-30 bg-forest text-white">
        <div className="mx-auto flex min-h-[56px] max-w-[1240px] items-center gap-3 px-4">
          <Link
            to={homeForRole(role)}
            className="flex items-center gap-2.5 font-extrabold whitespace-nowrap"
          >
            <img
              src="/brand/melifera-logo-creme.png"
              alt="Melifera"
              width={112}
              height={21}
              className="h-[21px] w-auto"
            />
            <span className="border-l border-cream/40 pl-2.5 text-[13px] leading-tight font-semibold text-cream">
              Suivi Projets
            </span>
          </Link>
          <nav className="ml-6 hidden flex-1 gap-1 md:flex" aria-label="Navigation">
            {items.map((i) => (
              <Link
                key={i.to}
                to={i.to}
                className={cn(
                  "relative flex min-h-[56px] items-center px-3 text-[15px] font-semibold opacity-80 hover:opacity-100",
                  activeTo === i.to &&
                    "opacity-100 after:absolute after:inset-x-3 after:bottom-0 after:h-[3px] after:rounded-t after:bg-cream",
                )}
              >
                {i.label}
              </Link>
            ))}
          </nav>
          <span className="flex-1 md:hidden" />
          {!online ? (
            <span
              className="flex items-center gap-1.5 rounded-full bg-honey px-2.5 py-1 text-xs font-bold text-[#2B1D00]"
              role="status"
            >
              <WifiOff className="size-3.5" /> Hors connexion
            </span>
          ) : null}
          {moi ? (
            <div className="relative">
              <button
                type="button"
                onClick={() => setMenu((m) => !m)}
                className="flex min-h-[44px] items-center gap-2 rounded-full border border-white/30 bg-white/5 py-1 pr-3 pl-1 text-sm font-semibold hover:bg-white/10"
                aria-expanded={menu}
                aria-label="Mon compte"
              >
                <span className="flex size-8 items-center justify-center rounded-full bg-cream text-xs font-extrabold text-forest">
                  {initials(moi.nom)}
                </span>
                <span className="hidden text-left leading-tight sm:block">
                  {moi.nom}
                  <small className="block text-[11px] font-medium opacity-75">
                    {role ? ROLE_LABEL[role] : ""}
                  </small>
                </span>
              </button>
              {menu ? (
                <div className="absolute right-0 mt-2 w-72 rounded-2xl border border-border bg-card p-2 text-ink shadow-xl">
                  <p className="px-3 pt-2 pb-1 text-sm font-bold">{moi.nom}</p>
                  {moi.fonction ? (
                    <p className="px-3 pb-2 text-xs text-muted-foreground">{moi.fonction}</p>
                  ) : null}
                  {moi.roles.length > 1 ? (
                    <>
                      <p className="px-3 pt-2 text-[11px] font-bold tracking-wider text-muted-foreground uppercase">
                        Vos rôles
                      </p>
                      {moi.roles.map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => switchRole(r)}
                          className={cn(
                            "flex min-h-[44px] w-full items-center rounded-xl px-3 text-left text-sm font-semibold hover:bg-forest-soft",
                            role === r && "bg-forest-soft text-forest-dark",
                          )}
                        >
                          {ROLE_LABEL[r]} {role === r ? "✓" : ""}
                        </button>
                      ))}
                    </>
                  ) : null}
                  <button
                    type="button"
                    onClick={async () => {
                      setMenu(false);
                      await signOut();
                      void navigate({ to: "/suivi/connexion" });
                    }}
                    className="mt-1 flex min-h-[44px] w-full items-center gap-2 rounded-xl px-3 text-left text-sm font-semibold hover:bg-muted"
                  >
                    <LogOut className="size-4" /> Se déconnecter
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </header>

      <main className="mx-auto max-w-[1240px] px-4 pt-5 pb-28 md:pb-12">
        {back ? (
          <Link
            to={back.to}
            className="mb-3 inline-flex min-h-[44px] items-center gap-1 font-bold text-forest"
          >
            ‹ {back.label}
          </Link>
        ) : null}
        {children}
      </main>

      {items.length > 1 ? (
        <nav
          className="fixed inset-x-0 bottom-0 z-30 flex border-t border-border bg-card md:hidden"
          aria-label="Navigation"
        >
          {items.map((i) => {
            const on = activeTo === i.to;
            return (
              <Link
                key={i.to}
                to={i.to}
                className={cn(
                  "flex min-h-[62px] min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-center text-[12.5px] leading-tight font-bold text-muted-foreground",
                  on && "text-forest",
                )}
              >
                <i.icon
                  className={cn("h-7 w-11 rounded-full px-2.5 py-1", on && "bg-forest-soft")}
                />
                {items.length > 4 ? (i.court ?? i.label) : i.label}
              </Link>
            );
          })}
        </nav>
      ) : null}
    </div>
  );
}

/** Garde : connexion obligatoire et rôle requis pour l'écran. */
export function RequireSuivi({
  role: wanted,
  children,
}: {
  role: SuiviRole | SuiviRole[];
  children: ReactNode;
}) {
  const { ready, session, moi, moiError, role: active, setRole, signOut } = useSuiviAuth();
  const allowed = Array.isArray(wanted) ? wanted : [wanted];
  // Rôle cible : le rôle actif s'il convient, sinon le premier rôle autorisé que la personne possède.
  const role =
    active && allowed.includes(active)
      ? active
      : (allowed.find((r) => moi?.roles.includes(r)) ?? allowed[0]!);
  const navigate = useNavigate();

  useEffect(() => {
    if (ready && !session) void navigate({ to: "/suivi/connexion", replace: true });
  }, [ready, session, navigate]);

  // Une personne qui cumule les rôles arrive sur l'écran demandé : on bascule.
  useEffect(() => {
    if (moi && active !== role && moi.roles.includes(role)) setRole(role);
  }, [moi, active, role, setRole]);

  if (!ready || (session && !moi && !moiError)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-ground text-muted-foreground">
        Chargement…
      </div>
    );
  }
  if (!session) return null;
  if (!moi) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-ground px-4">
        <div className="max-w-sm rounded-2xl border border-border bg-card p-6 text-center">
          <h1 className="text-lg font-bold">Profil introuvable</h1>
          <p className="mt-2 text-sm text-muted-foreground">{moiError}</p>
          <p className="mt-2 text-sm text-muted-foreground">
            Connecté avec : <b>{session.user.email}</b>
          </p>
          <button
            type="button"
            onClick={() =>
              void signOut().then(() => navigate({ to: "/suivi/connexion", replace: true }))
            }
            className="mt-4 min-h-[48px] w-full rounded-xl bg-forest px-4 font-bold text-white hover:bg-forest-dark"
          >
            Changer de compte
          </button>
        </div>
      </div>
    );
  }
  if (!moi.roles.includes(role)) {
    return (
      <SuiviShell>
        <div className="mx-auto max-w-md rounded-2xl border border-border bg-card p-6 text-center">
          <h1 className="text-lg font-bold">Accès non autorisé</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Votre compte n'a pas le rôle « {allowed.map((r) => ROLE_LABEL[r]).join(" » ou « ")} ».
          </p>
          <Link
            to={homeForRole(active)}
            className="mt-4 inline-flex min-h-[44px] items-center rounded-xl bg-forest px-4 font-bold text-white"
          >
            Revenir à mon accueil
          </Link>
        </div>
      </SuiviShell>
    );
  }
  return <>{children}</>;
}
