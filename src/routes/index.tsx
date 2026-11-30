import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ShieldCheck, UserRound, ClipboardCheck, ArrowLeft } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { useMelifera } from "@/lib/melifera/store";
import type { AppUser, RoleId } from "@/lib/melifera/types";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "MELIFERA Requêtes — Connexion" },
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
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: LoginPage,
});

export const ROLE_INFO: Record<
  RoleId,
  { label: string; icon: typeof ShieldCheck; description: string }
> = {
  admin: {
    label: "Administrateur",
    icon: ShieldCheck,
    description:
      "Voit toutes les requêtes, attribue les responsables, fait avancer ou corrige les statuts.",
  },
  demandeur: {
    label: "Responsable de BU",
    icon: UserRound,
    description: "Crée une requête, joint des pièces et répond aux demandes de complément.",
  },
  validateur: {
    label: "Validateur",
    icon: ClipboardCheck,
    description: "Enregistre une validation ou une décision, et motive tout refus ou ajournement.",
  },
};

function LoginPage() {
  const { users, setCurrentUser } = useMelifera();
  const navigate = useNavigate();
  const [pending, setPending] = useState<AppUser | null>(null);

  const connect = (user: AppUser, role: RoleId) => {
    setCurrentUser(user, role);
    navigate({ to: role === "validateur" ? "/mes-actions" : "/tableau-de-bord" });
  };

  const choose = (user: AppUser) => {
    if (user.roles.length > 1) setPending(user);
    else { const role = user.roles[0]; if (role) connect(user, role); }
  };

  return (
    <div className="min-h-screen bg-primary">
      <div className="mx-auto grid min-h-screen max-w-6xl items-center gap-10 px-4 py-12 lg:grid-cols-[1fr_1.15fr] lg:px-8">
        <div className="text-primary-foreground">
          <img
            src="/brand/melifera-logo-slogan-creme.png"
            alt="Melifera — Le meilleur de notre ferme, dans votre assiette"
            width={260}
            height={102}
            className="h-auto w-[260px]"
          />
          <h1 className="mt-8 text-4xl font-semibold tracking-tight">Requêtes</h1>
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
          {pending ? (
            <>
              <h2 className="text-lg font-semibold">Rôle actif — {pending.name}</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Cette personne cumule plusieurs rôles. Choisissez le rôle avec lequel vous
                travaillez maintenant.
              </p>
              <div className="mt-6 space-y-3">
                {pending.roles.map((role) => {
                  const info = ROLE_INFO[role];
                  return (
                    <Button
                      key={role}
                      variant="outline"
                      className="h-auto w-full justify-start gap-3 px-4 py-3 text-left"
                      onClick={() => connect(pending, role)}
                    >
                      <info.icon className="size-4 shrink-0 text-primary" />
                      <span className="flex flex-col">
                        <span className="text-sm font-medium">{info.label}</span>
                        <span className="text-xs whitespace-normal text-muted-foreground">
                          {info.description}
                        </span>
                      </span>
                    </Button>
                  );
                })}
              </div>
              <Button variant="ghost" className="mt-5 px-0" onClick={() => setPending(null)}>
                <ArrowLeft className="size-4" /> Choisir une autre personne
              </Button>
            </>
          ) : (
            <>
              <h2 className="text-lg font-semibold">Choisir votre profil</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Sélectionnez votre profil. L'authentification réelle sera branchée ultérieurement.
              </p>

              <div className="mt-6 grid gap-2 sm:grid-cols-2">
                {users.map((u) => (
                  <Button
                    key={u.id}
                    variant="outline"
                    className="h-auto justify-start px-3 py-3 text-left"
                    onClick={() => choose(u)}
                  >
                    <span className="flex flex-col">
                      <span className="text-sm font-medium">{u.name}</span>
                      <span className="text-xs whitespace-normal text-muted-foreground">
                        {u.roles.map((r) => ROLE_INFO[r].label).join(" · ")}
                      </span>
                    </span>
                  </Button>
                ))}
              </div>
            </>
          )}

          <p className="mt-6 border-t border-border pt-4 text-xs text-muted-foreground">
            Profils réels de l'organisation MELIFERA. Connexion par mot de passe à venir.
          </p>
        </div>
      </div>
    </div>
  );
}
