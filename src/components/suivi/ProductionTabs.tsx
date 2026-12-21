// Onglets de la BU Production pour la CEO et le Président : ils n'ouvrent
// Production, Élevage et Résultats que depuis la carte Production de la vue
// d'ensemble des BU. Les autres comptes ne voient pas ces onglets.
import { Link, useRouterState } from "@tanstack/react-router";

import { useSuiviAuth } from "@/lib/suivi/auth";
import { cn } from "@/lib/utils";

const TABS = [
  { to: "/suivi/production", label: "Production" },
  { to: "/suivi/elevage/synthese", label: "Élevage" },
  { to: "/suivi/resultats", label: "Résultats" },
] as const;

export function ProductionTabs() {
  const { role } = useSuiviAuth();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  if (role !== "dg" && role !== "president") return null;
  return (
    <div className="mb-4">
      <Link
        to="/suivi/bu"
        className="inline-flex min-h-[44px] items-center gap-1 font-bold text-forest"
      >
        ‹ Vue d'ensemble des BU
      </Link>
      <nav
        className="flex gap-1 overflow-x-auto border-b border-border"
        aria-label="BU Production"
        data-testid="onglets-production"
      >
        {TABS.map((t) => {
          const active = pathname === t.to || pathname === `${t.to}/`;
          return (
            <Link
              key={t.to}
              to={t.to}
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative flex min-h-[44px] items-center px-3 text-[15px] font-bold whitespace-nowrap",
                active
                  ? "text-forest after:absolute after:inset-x-2 after:bottom-[-1px] after:h-[3px] after:rounded-t after:bg-forest"
                  : "text-muted-foreground hover:text-ink",
              )}
            >
              {t.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
