import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";

import { homeForRole, useSuiviAuth } from "@/lib/suivi/auth";

export const Route = createFileRoute("/suivi/")({
  component: SuiviHome,
});

function SuiviHome() {
  const { ready, session, role } = useSuiviAuth();
  const navigate = useNavigate();
  useEffect(() => {
    if (!ready) return;
    void navigate({ to: session ? homeForRole(role) : "/suivi/connexion", replace: true });
  }, [ready, session, role, navigate]);
  return (
    <div className="flex min-h-screen items-center justify-center bg-ground text-muted-foreground">
      Chargement…
    </div>
  );
}
