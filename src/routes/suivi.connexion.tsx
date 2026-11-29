import { useHydrated } from "@/lib/suivi/use-hydrated";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";

import {
  DEMO_ACCOUNTS,
  DEMO_PASSWORD,
  homeForRole,
  SUIVI_DEMO,
  useSuiviAuth,
} from "@/lib/suivi/auth";

export const Route = createFileRoute("/suivi/connexion")({
  head: () => ({ meta: [
    { title: 'Connexion — MELIFERA Suivi Projets' },
    { name: "description", content: 'Connexion aux comptes personnels et profils fictifs de Suivi Projets.' },
    { property: "og:title", content: 'Connexion — MELIFERA Suivi Projets' },
    { property: "og:description", content: 'Connexion aux comptes personnels et profils fictifs de Suivi Projets.' },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: ConnexionPage,
});

function ConnexionPage() {
  const hydrated = useHydrated();
  const { ready, session, moi, role, signIn, signOut } = useSuiviAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (ready && session && moi) void navigate({ to: homeForRole(role), replace: true });
  }, [ready, session, moi, role, navigate]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError("Indiquez votre adresse et votre mot de passe.");
      return;
    }
    setBusy(true);
    setError(await signIn(email, password));
    setBusy(false);
  };

  const testProfile = async (address: string) => {
    setBusy(true);
    if (session) await signOut();
    setError(await signIn(address, DEMO_PASSWORD));
    setBusy(false);
  };

  return (
    <div className="min-h-screen bg-ground text-ink">
      <header className="bg-forest text-white">
        <div className="mx-auto flex min-h-[56px] max-w-[560px] items-center gap-2.5 px-4 font-extrabold">
          <span className="flex size-8 items-center justify-center rounded-lg bg-honey text-sm text-[#2B1D00]">
            M
          </span>
          Melifera · Suivi Projets
        </div>
      </header>
      <main className="mx-auto max-w-[560px] px-4 py-8">
        <h1 className="text-[28px] font-extrabold">Connexion</h1>
        <p className="mt-1 text-muted-foreground">
          Chaque personne se connecte avec son propre compte.
        </p>

        <form
          onSubmit={submit}
          className="mt-6 rounded-2xl border border-border bg-card p-5"
          noValidate
        >
          {error ? (
            <p
              className="mb-4 rounded-xl border border-wx-bad/40 bg-wx-bad-bg px-4 py-3 font-semibold text-wx-bad"
              role="alert"
            >
              {error}
            </p>
          ) : null}
          <label className="mb-1.5 block font-bold" htmlFor="email">
            Adresse e-mail
          </label>
          <input
            id="email"
            type="email"
            autoComplete="username"
            inputMode="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mb-4 min-h-[52px] w-full rounded-xl border border-input bg-card px-3.5 text-base focus:border-forest focus:outline-3 focus:outline-forest-soft"
          />
          <label className="mb-1.5 block font-bold" htmlFor="password">
            Mot de passe
          </label>
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mb-5 min-h-[52px] w-full rounded-xl border border-input bg-card px-3.5 text-base focus:border-forest focus:outline-3 focus:outline-forest-soft"
          />
          <button
            type="submit"
            disabled={busy || !hydrated}
            className="min-h-[52px] w-full rounded-xl bg-forest text-[15px] font-bold text-white hover:bg-forest-dark disabled:opacity-60"
          >
            {busy ? "Connexion…" : "Se connecter"}
          </button>
        </form>

        {SUIVI_DEMO ? (
          <section className="mt-8" aria-labelledby="demo-title">
            <h2 id="demo-title" className="text-lg font-extrabold">
              Tester un profil
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Version de démonstration uniquement : comptes et données fictifs. Ce choix n'existe
              pas dans la version pilote.
            </p>
            <div className="mt-3 grid gap-2">
              {DEMO_ACCOUNTS.map((a) => (
                <button
                  key={a.email}
                  type="button"
                  disabled={busy || !hydrated}
                  onClick={() => void testProfile(a.email)}
                  className="flex min-h-[60px] items-center gap-3 rounded-2xl border border-border bg-card px-3 text-left hover:border-forest disabled:opacity-60"
                >
                  <span className="flex size-9 items-center justify-center rounded-full bg-forest text-xs font-extrabold text-white">
                    {a.nom
                      .split(" ")
                      .map((w) => w[0])
                      .slice(0, 2)
                      .join("")}
                  </span>
                  <span>
                    <span className="block font-bold">{a.nom}</span>
                    <span className="block text-sm text-muted-foreground">{a.role}</span>
                  </span>
                </button>
              ))}
            </div>
          </section>
        ) : null}
      </main>
    </div>
  );
}
