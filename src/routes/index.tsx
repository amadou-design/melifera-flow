import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ShieldCheck, UserRound, ClipboardCheck, LogOut } from "lucide-react";
import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ACHATS_DEMO, ACHATS_DEMO_ACCOUNTS, ACHATS_DEMO_PASSWORD } from "@/lib/melifera/session";
import { useMelifera } from "@/lib/melifera/store";
import type { RoleId } from "@/lib/melifera/types";
import { useHydrated } from "@/lib/suivi/use-hydrated";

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
  const { authReady, currentUser, accountWithoutProfile, isDemo, signIn, signOut, setActiveRole } =
    useMelifera();
  const navigate = useNavigate();
  const hydrated = useHydrated();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const go = (role: RoleId) => {
    setActiveRole(role);
    navigate({ to: role === "validateur" ? "/mes-actions" : "/tableau-de-bord" });
  };

  const submit = async (mail: string, pass: string) => {
    setBusy(true);
    setMessage(null);
    const err = await signIn(mail, pass);
    setBusy(false);
    if (err) setMessage(err);
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submit(email, password);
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
            <li>• Chacun ne voit que les requêtes qui le concernent.</li>
          </ul>
        </div>

        <div className="rounded-md border border-border bg-card p-6 shadow-sm lg:p-8">
          {!authReady ? (
            <p className="text-sm text-muted-foreground">Vérification de la session…</p>
          ) : currentUser ? (
            <>
              <h2 className="text-lg font-semibold">Bonjour {currentUser.name}</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {currentUser.roles.length > 1
                  ? "Vous cumulez plusieurs rôles. Choisissez celui avec lequel vous travaillez maintenant."
                  : "Vous êtes connecté."}
                {isDemo
                  ? " Compte de démonstration : seules les requêtes fictives sont visibles."
                  : ""}
              </p>
              <div className="mt-6 space-y-3">
                {currentUser.roles.map((role) => {
                  const info = ROLE_INFO[role];
                  return (
                    <Button
                      key={role}
                      variant="outline"
                      className="h-auto w-full justify-start gap-3 px-4 py-3 text-left"
                      onClick={() => go(role)}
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
              <Button variant="ghost" className="mt-5 px-0" onClick={() => void signOut()}>
                <LogOut className="size-4" /> Se déconnecter
              </Button>
            </>
          ) : accountWithoutProfile ? (
            <>
              <h2 className="text-lg font-semibold">Compte sans accès aux requêtes</h2>
              <p className="mt-2 text-sm text-muted-foreground">
                Ce compte n'est rattaché à aucun profil MELIFERA Requêtes. Demandez à
                l'Administration d'enregistrer votre adresse.
              </p>
              <Button variant="outline" className="mt-5" onClick={() => void signOut()}>
                <LogOut className="size-4" /> Se déconnecter
              </Button>
            </>
          ) : (
            <>
              <h2 className="text-lg font-semibold">Connexion</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Connectez-vous avec votre compte MELIFERA (le même que pour le Suivi Projets).
              </p>
              <form className="mt-6 space-y-4" onSubmit={onSubmit}>
                <div className="space-y-1.5">
                  <Label htmlFor="email">Adresse e-mail</Label>
                  <Input
                    id="email"
                    type="email"
                    autoComplete="username"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="password">Mot de passe</Label>
                  <Input
                    id="password"
                    type="password"
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </div>
                {message ? (
                  <p role="alert" className="text-sm text-destructive">
                    {message}
                  </p>
                ) : null}
                <Button type="submit" className="w-full" disabled={!hydrated || busy}>
                  {busy ? "Connexion…" : "Se connecter"}
                </Button>
              </form>

              {ACHATS_DEMO ? (
                <div className="mt-6 border-t border-border pt-4">
                  <p className="text-sm font-medium">Tester un profil</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Comptes fictifs, séparés des vraies requêtes.
                  </p>
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    {ACHATS_DEMO_ACCOUNTS.map((a) => (
                      <Button
                        key={a.email}
                        variant="outline"
                        className="h-auto justify-start px-3 py-3 text-left"
                        disabled={!hydrated || busy}
                        onClick={() => void submit(a.email, ACHATS_DEMO_PASSWORD)}
                      >
                        <span className="flex flex-col">
                          <span className="text-sm font-medium">{a.nom}</span>
                          <span className="text-xs whitespace-normal text-muted-foreground">
                            {a.role}
                          </span>
                        </span>
                      </Button>
                    ))}
                  </div>
                </div>
              ) : null}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
