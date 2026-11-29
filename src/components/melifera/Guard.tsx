import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { canAccessPath, homePathForRole, type AppPath } from "@/lib/melifera/permissions";
import { useMelifera } from "@/lib/melifera/store";

/** Garde de connexion : les droits réels sont appliqués par la base. */
export function RequireUser({ children }: { children: ReactNode }) {
  const { currentUser, authReady } = useMelifera();
  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center px-4 text-sm text-muted-foreground">
        Vérification de la session…
      </div>
    );
  }
  if (!currentUser) {
    return (
      <div className="flex min-h-screen items-center justify-center px-4">
        <div className="max-w-sm rounded-md border border-border bg-card p-8 text-center">
          <h1 className="text-lg font-semibold">Connexion requise</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Connectez-vous avec votre compte pour accéder aux requêtes.
          </p>
          <Button asChild className="mt-5">
            <Link to="/">Se connecter</Link>
          </Button>
        </div>
      </div>
    );
  }
  return <>{children}</>;
}

/**
 * Garde de rôle : protège la route elle-même, y compris en accès direct par URL.
 * L'utilisateur non autorisé est renvoyé vers une page permise pour son rôle.
 */
export function RequireRole({ path, children }: { path: AppPath; children: ReactNode }) {
  const { currentUser, role } = useMelifera();
  const navigate = useNavigate();
  const allowed = Boolean(currentUser) && canAccessPath(role, path);

  useEffect(() => {
    if (currentUser && !allowed) {
      navigate({ to: homePathForRole(role), replace: true });
    }
  }, [currentUser, allowed, role, navigate]);

  return (
    <RequireUser>
      {allowed ? (
        children
      ) : (
        <AccessDenied targetLabel="cette page" fallback={homePathForRole(role)} />
      )}
    </RequireUser>
  );
}

export function AccessDenied({
  targetLabel = "cette page",
  fallback,
}: {
  targetLabel?: string;
  fallback: AppPath;
}) {
  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="max-w-sm rounded-md border border-border bg-card p-8 text-center">
        <h1 className="text-lg font-semibold">Accès non autorisé</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Votre rôle actif ne permet pas de consulter {targetLabel}.
        </p>
        <Button asChild className="mt-5">
          <Link to={fallback}>Revenir à une page autorisée</Link>
        </Button>
      </div>
    </div>
  );
}
