import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ShieldCheck, UserRound, ClipboardCheck } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useMelifera } from "@/lib/melifera/store";
import type { AppUser, RoleId } from "@/lib/melifera/types";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "MELIFERA Requêtes — Connexion de démonstration" },
      {
        name: "description",
        content:
          "Application interne MELIFERA de suivi des requêtes de financement, achat, prestation, investissement et projet.",
      },
      { property: "og:title", content: "MELIFERA Requêtes — Suivi officiel des requêtes internes" },
      {
        property: "og:description",
        content:
          "Connaître instantanément l'état de chaque requête, le responsable actuel et la prochaine action.",
      },
    ],
  }),
  component: LoginPage,
});

const ROLE_INFO: Record<RoleId, { label: string; icon: typeof ShieldCheck; description: string }> = {
  admin: {
    label: "Administrateur",
    icon: ShieldCheck,
    description:
      "Voit toutes les requêtes, attribue les responsables, fait avancer ou corrige les statuts.",
  },
  demandeur: {
    label: "Demandeur / Responsable de BU",
    icon: UserRound,
    description: "Crée une requête, joint des pièces et répond aux demandes de complément.",
  },
  validateur: {
    label: "Validateur / Service instructeur",
    icon: ClipboardCheck,
    description: "Donne un avis technique, financier, achats ou juridique selon l'étape.",
  },
};

function LoginPage() {
  const { users, setCurrentUser } = useMelifera();
  const navigate = useNavigate();

  const connect = (user: AppUser) => {
    setCurrentUser(user);
    navigate({ to: user.role === "validateur" ? "/mes-actions" : "/tableau-de-bord" });
  };

  return (
    <div className="min-h-screen bg-primary/95">
      <div className="mx-auto grid min-h-screen max-w-6xl items-center gap-10 px-4 py-12 lg:grid-cols-[1fr_1.15fr] lg:px-8">
        <div className="text-primary-foreground">
          <span className="flex size-12 items-center justify-center rounded-sm bg-gold text-lg font-bold text-gold-foreground">
            M
          </span>
          <h1 className="mt-8 text-4xl font-semibold tracking-tight">MELIFERA Requêtes</h1>
          <p className="mt-4 max-w-md text-primary-foreground/80">
            Source officielle de suivi des requêtes de financement, d'achat, de prestation,
            d'investissement et de projet. État exact, responsable actuel, prochaine action et
            ancienneté de chaque dossier.
          </p>
          <ul className="mt-8 space-y-2 text-sm text-primary-foreground/75">
            <li>• 5 phases, 26 statuts, journal d'audit immuable.</li>
            <li>• Alertes sur les dossiers en retard, bloqués ou sans responsable.</li>
            <li>• Rôles, délais et seuils définitifs à valider par MELIFERA.</li>
          </ul>
        </div>

        <div className="rounded-md border border-border bg-card p-6 shadow-sm lg:p-8">
          <h2 className="text-lg font-semibold">Connexion de démonstration</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Sélectionnez un profil pour explorer l'application. L'authentification réelle sera
            branchée ultérieurement.
          </p>

          <div className="mt-6 space-y-6">
            {(Object.keys(ROLE_INFO) as RoleId[]).map((role) => {
              const info = ROLE_INFO[role];
              return (
                <div key={role}>
                  <div className="flex items-center gap-2">
                    <info.icon className="size-4 text-primary" />
                    <h3 className="text-sm font-semibold">{info.label}</h3>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{info.description}</p>
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    {users
                      .filter((u) => u.role === role)
                      .map((u) => (
                        <Button
                          key={u.id}
                          variant="outline"
                          className="h-auto justify-start px-3 py-2 text-left"
                          onClick={() => connect(u)}
                        >
                          <span className="flex flex-col">
                            <span className="text-sm font-medium">{u.name}</span>
                            <span className="text-xs text-muted-foreground">{u.jobTitle}</span>
                          </span>
                        </Button>
                      ))}
                  </div>
                </div>
              );
            })}
          </div>

          <p className="mt-6 border-t border-border pt-4 text-xs text-muted-foreground">
            Données de démonstration fictives — aucune personne réelle.
          </p>
        </div>
      </div>
    </div>
  );
}
