// Onglets de la vue Direction : chantiers et météo des chefs de chantier.
import { Link, useRouterState } from "@tanstack/react-router";

import { cn } from "@/lib/utils";

const TABS = [
  { to: "/suivi/direction", label: "Chantiers et décisions" },
  { to: "/suivi/meteo-chefs", label: "Météo des chefs" },
  { to: "/suivi/president", label: "Par activité" },
] as const;

export function DirectionTabs() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  return (
    <nav
      className="mb-5 flex gap-1 overflow-x-auto border-b border-border"
      aria-label="Vue Direction"
    >
      {TABS.map((t) => {
        const active = pathname === t.to;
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
  );
}
