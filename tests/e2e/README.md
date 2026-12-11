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
     bunx vite dev --port 8080 --host 127.0.0.1 &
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

## Météo des chefs de chantier

Test d'acceptation entre sessions séparées (Direction sur ordinateur et téléphone,
chef de test, Moussa) avec les données de `supabase/seed/suivi_test_meteo_chefs.sql` :

```bash
tests/db/reset.sh
psql -h /var/tmp/pgsuivi -p 54329 -U postgres -d suivi_test \
  -f supabase/migrations/20261129233000_suivi_temps_reel.sql -f supabase/seed/suivi_test_meteo_chefs.sql
# doublure + application comme ci-dessus, puis :
node tests/e2e/meteo-chefs.cjs
```

La doublure n'émule pas Supabase Realtime : en local, les mises à jour arrivent par la
relecture automatique (20 s au plus). Sur Lovable Cloud, avec la migration temps réel,
elles arrivent en direct. Les tests RLS (`tests/db`) supposent la base sans ces données de test.

## Création des chantiers et des grandes tâches

La DG crée un chantier et nomme son directeur, puis le directeur (autre session) ajoute
et modifie les grandes tâches. Les autres comptes sont refusés, y compris par l'API :

```bash
tests/db/reset.sh
# doublure + application comme ci-dessus, puis :
node tests/e2e/chantiers-taches.cjs
```

## Organisation réelle et Vue Président

Le Président arrive sur la vue par activité et ne peut rien modifier (ni à l'écran ni par
l'API) ; choisir une activité propose son responsable ; un compte confirmé à l'adresse
prévue reçoit son profil, son rôle et son activité à la première connexion :

```bash
tests/db/reset.sh
# doublure + application comme ci-dessus, puis :
node tests/e2e/organisation.cjs
```

## Élevage : aliment, pesées, croissance

Tablette ouvrier (aliment par enclos et par animal, coupure réseau, pesée), synthèse DG sur
ordinateur, Président sur téléphone, registre tenu par le responsable embouche, puis bloc de
suppression des données TEST :

```bash
tests/db/reset.sh
# doublure + application comme ci-dessus, puis :
node tests/e2e/elevage.cjs
```

## Stocks : aliment et viande

Réception d'aliment sur la tablette ouvrier, inventaire et annulation par le responsable
embouche, découpe reliée à un bœuf abattu, livraison au-delà du stock (avertissement) et
annulation par le responsable valorisation sur téléphone, vue Stocks DG (ordinateur) et
Président (téléphone), puis suppression des données TEST :

```bash
tests/db/reset.sh
# doublure + application comme ci-dessus, puis :
node tests/e2e/stocks.cjs
```

## Production par site

Le responsable production fixe la quantité à produire d'un site puis ses 12 mois et corrige
une superficie ; la DG (ordinateur) et la Présidence (téléphone, lecture seule) lisent la météo
à date, la part de chaque site (production et surface) et les sites exploités. Les données
`supabase/seed/suivi_test_production_sites.sql` (marquées [TEST]) sont chargées par le test :

```bash
tests/db/reset.sh && bun test tests/db
# doublure + application comme ci-dessus, puis :
node tests/e2e/production.cjs
```

## Charges par catégorie

Lecture réservée à la DG et au Président (courbes, montants, écritures) ; un directeur est refusé :

```bash
tests/db/reset.sh
# doublure + application comme ci-dessus, puis :
node tests/e2e/charges.cjs
```

Import du fichier « Charges détaillées » par la DG (aperçu, rapprochement Odoo, remplacement) :
`CHARGES_XLSX=/chemin/Charges_detaillees.xlsx node tests/e2e/charges.cjs` (par défaut, le petit fichier
`tests/fixtures/charges-detaillees-mini.xlsx`).
