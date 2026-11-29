# Tests Suivi Projets et requêtes d'achat

Trois niveaux, tous sur données fictives.

1. **Règles et file hors connexion** (sans base) : `bun test tests/suivi.test.ts`
2. **Droits d'accès dans PostgreSQL** (vraies politiques RLS de la migration) :
   ```bash
   # PostgreSQL 16 local sur le port 54329, socket /var/tmp/pgsuivi
   tests/db/reset.sh
   SUIVI_TEST_DB=postgres://postgres@localhost:54329/suivi_test bun test tests/db
   ```
3. **Parcours de bout en bout** avec comptes distincts dans des sessions de navigateur séparées :
   ```bash
   tests/db/reset.sh
   SUIVI_TEST_DB=postgres://postgres@localhost:54329/suivi_test bun tests/e2e/fake-supabase.ts &
   VITE_SUPABASE_URL=http://127.0.0.1:54321 VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_test_local \
     VITE_SUIVI_DEMO=true bunx vite dev --port 8080 --host 127.0.0.1 &
   node tests/e2e/parcours.cjs
   ```
4. **Requêtes d'achat** (connexion par compte, cloisonnement, Politique d'achat) : après
   `tests/db/reset.sh` puis `bun test tests/db` (qui pose les données de départ), avec la
   doublure et l'application lancées comme ci-dessus :
   ```bash
   node tests/e2e/achats.cjs
   ```

`fake-supabase.ts` remplace uniquement la couche HTTP de Supabase (connexion, appels
de fonctions et un sous-ensemble de l'accès direct aux tables). Les droits sont appliqués par PostgreSQL lui-même. Il reste donc à
rejouer ces parcours sur la vraie base Lovable Cloud une fois la migration appliquée.
