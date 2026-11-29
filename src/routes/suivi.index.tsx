import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";

import { homeForRole, useSuiviAuth } from "@/lib/suivi/auth";

export const Route = createFileRoute("/suivi/")({
  head: () => ({ meta: [
    { title: 'Accueil — MELIFERA Suivi Projets' },
    { name: "description", content: 'Accès au suivi des sites et chantiers attribués.' },
    { property: "og:title", content: 'Accueil — MELIFERA Suivi Projets' },
    { property: "og:description", content: 'Accès au suivi des sites et chantiers attribués.' },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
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
