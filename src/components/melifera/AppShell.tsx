import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  LayoutDashboard,
  FilePlus2,
  ListChecks,
  Files,
  Inbox,
  Settings,
  ChevronDown,
  Menu,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  canAccessPath,
  homePathForRole,
  pendingValidationRequests,
  type AppPath,
} from "@/lib/melifera/permissions";
import { useMelifera } from "@/lib/melifera/store";
import type { RoleId } from "@/lib/melifera/types";
import { cn } from "@/lib/utils";

const ROLE_LABEL: Record<RoleId, string> = {
  admin: "Administrateur",
  demandeur: "Responsable de BU",
  validateur: "Validateur",
};

const NAV: { to: AppPath; label: string; icon: typeof Files }[] = [
  { to: "/tableau-de-bord", label: "Tableau de bord", icon: LayoutDashboard },
  { to: "/validations", label: "À valider", icon: Inbox },
  { to: "/requetes", label: "Requêtes", icon: Files },
  { to: "/mes-actions", label: "Mes actions", icon: ListChecks },
  { to: "/nouvelle-requete", label: "Nouvelle requête", icon: FilePlus2 },
  { to: "/parametres", label: "Paramètres", icon: Settings },
];

export function AppShell({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const { currentUser, users, setCurrentUser, role, setActiveRole, requests } = useMelifera();
  // Compteur de la file commune : identique pour tous les administrateurs.
  const pendingCount = pendingValidationRequests(requests).length;
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const navigate = useNavigate();
  const nav = NAV.filter((item) => canAccessPath(role, item.to));

  // Le changement de rôle actif renvoie systématiquement vers une page autorisée.
  const switchRole = (next: RoleId) => {
    setActiveRole(next);
    navigate({ to: homePathForRole(next) });
  };
  const [mobileOpen, setMobileOpen] = useState(false);

  // Referme la navigation latérale mobile à chaque changement de page.
  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  return (
    <div className="min-h-screen bg-background lg:flex">
      {mobileOpen ? (
        <button
          type="button"
          aria-label="Fermer la navigation"
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 z-30 bg-foreground/40 lg:hidden"
        />
      ) : null}

      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 flex w-64 shrink-0 flex-col bg-sidebar text-sidebar-foreground transition-transform lg:sticky lg:top-0 lg:h-screen lg:translate-x-0",
          mobileOpen ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <Link
          to={homePathForRole(role)}
          className="flex items-center gap-3 border-b border-sidebar-border px-5 py-4"
        >
          <span className="flex size-9 items-center justify-center rounded-sm bg-gold text-sm font-bold text-gold-foreground">
            M
          </span>
          <span className="leading-tight">
            <span className="block text-sm font-semibold tracking-wide">MELIFERA Requêtes</span>
            <span className="block text-[11px] text-sidebar-foreground/70">
              Suivi officiel des requêtes
            </span>
          </span>
        </Link>

        <nav className="flex-1 space-y-1 px-3 py-4">
          {nav.map((item) => {
            const active = pathname.startsWith(item.to);
            return (
              <Link
                key={item.to}
                to={item.to}
                className={cn(
                  "flex items-center gap-3 rounded-sm px-3 py-2 text-sm transition-colors",
                  active
                    ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
                    : "text-sidebar-foreground/75 hover:bg-sidebar-accent/60 hover:text-sidebar-foreground",
                )}
              >
                <item.icon className="size-4" />
                <span className="flex-1">{item.label}</span>
                {item.to === "/validations" && pendingCount > 0 ? (
                  <span className="rounded-full bg-gold px-2 py-0.5 text-[11px] font-semibold text-gold-foreground">
                    {pendingCount}
                  </span>
                ) : null}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-sidebar-border p-3">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                className="h-auto w-full justify-between gap-2 px-3 py-2 text-left text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-foreground"
              >
                <span className="leading-tight">
                  <span className="block text-sm font-medium">
                    {currentUser?.name ?? "Choisir un rôle"}
                  </span>
                  <span className="block text-[11px] text-sidebar-foreground/70">
                    {role ? ROLE_LABEL[role] : "Mode démonstration"}
                  </span>
                </span>
                <ChevronDown className="size-4 opacity-70" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" side="top" className="w-72">
              {currentUser && currentUser.roles.length > 1 ? (
                <>
                  <DropdownMenuLabel>Rôle actif</DropdownMenuLabel>
                  {currentUser.roles.map((r) => (
                    <DropdownMenuItem key={r} onClick={() => switchRole(r)}>
                      <span className="text-sm">
                        {ROLE_LABEL[r]}
                        {role === r ? " ✓" : ""}
                      </span>
                    </DropdownMenuItem>
                  ))}
                  <DropdownMenuSeparator />
                </>
              ) : null}
              <DropdownMenuLabel>Changer de profil</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {users.map((u) => (
                <DropdownMenuItem key={u.id} onClick={() => setCurrentUser(u)}>
                  <span className="flex flex-col">
                    <span className="text-sm">{u.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {u.roles.map((r) => ROLE_LABEL[r]).join(" · ")}
                    </span>
                  </span>
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link to="/">Retour à l'écran de connexion</Link>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="border-b border-border bg-card">
          <div className="mx-auto flex max-w-[1400px] flex-wrap items-end justify-between gap-4 px-4 py-6 lg:px-8">
            <div className="flex items-start gap-3">
              <Button
                variant="outline"
                size="icon"
                aria-label="Ouvrir la navigation"
                className="lg:hidden"
                onClick={() => setMobileOpen(true)}
              >
                <Menu className="size-4" />
              </Button>
              <div>
                <h1 className="text-2xl font-semibold text-foreground">{title}</h1>
                {subtitle ? <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p> : null}
              </div>
            </div>
            {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
          </div>
        </div>

        <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-8 lg:px-8">{children}</main>

        <footer className="border-t border-border py-6 text-center text-xs text-muted-foreground">
          Mode test — profils non sécurisés (le contrôle d'accès réel reste à mettre en place).
          Environnement de démonstration — requêtes fictives, profils d'organisation configurés.
          Rôles, délais et seuils à valider par MELIFERA.
        </footer>
      </div>
    </div>
  );
}
