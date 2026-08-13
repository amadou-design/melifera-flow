import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { useMelifera } from "@/lib/melifera/store";

/** Garde de démonstration — sera remplacée par une authentification réelle. */
export function RequireUser({ children }: { children: ReactNode }) {
  const { currentUser } = useMelifera();
  if (!currentUser) {
    return (
      <div className="flex min-h-screen items-center justify-center px-4">
        <div className="max-w-sm rounded-md border border-border bg-card p-8 text-center">
          <h1 className="text-lg font-semibold">Aucun rôle sélectionné</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Choisissez un profil de démonstration pour accéder à l'application.
          </p>
          <Button asChild className="mt-5">
            <Link to="/">Choisir un rôle</Link>
          </Button>
        </div>
      </div>
    );
  }
  return <>{children}</>;
}
