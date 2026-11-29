import { createFileRoute, Outlet } from "@tanstack/react-router";

import { SuiviAuthProvider } from "@/lib/suivi/auth";
import { SuiviQueueProvider } from "@/lib/suivi/queue-context";

export const Route = createFileRoute("/suivi")({
  head: () => ({
    meta: [
      { title: "Melifera — Suivi Projets" },
      {
        name: "description",
        content: "Saisies terrain, chantiers et décisions de la Direction générale.",
      },
      { property: "og:title", content: "Melifera — Suivi Projets" },
      { property: "og:description", content: "Saisies terrain, chantiers et décisions de la Direction générale." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "theme-color", content: "#1D4D38" },
    ],
  }),
  component: SuiviLayout,
});

function SuiviLayout() {
  return (
    <SuiviAuthProvider>
      <SuiviQueueProvider>
        <Outlet />
      </SuiviQueueProvider>
    </SuiviAuthProvider>
  );
}
