#!/usr/bin/env bash
# Recrée la base locale de test : shim Supabase + migrations existantes + migration Suivi + données fictives.
set -euo pipefail
cd "$(dirname "$0")/../.."
P="psql -h ${PGHOST:-/var/tmp/pgsuivi} -p ${PGPORT:-54329} -U postgres -v ON_ERROR_STOP=1 -q"
DB=${PGDATABASE_TEST:-suivi_test}
$P -c "drop database if exists $DB with (force)" -c "create database $DB" >/dev/null
for f in tests/db/supabase-shim.sql supabase/migrations/20260822122818_*.sql supabase/migrations/20260906203123_*.sql \
         drizzle/migrations/0000_*.sql drizzle/migrations/0001_*.sql supabase/migrations/20261129210000_*.sql \
         supabase/seed/suivi_demo_seed.sql supabase/seed/suivi_demo_seed.sql \
         drizzle/migrations/0003_*.sql supabase/migrations/20261129233000_*.sql \
         supabase/migrations/20261130090000_*.sql supabase/migrations/20261130090000_*.sql \
         supabase/migrations/20261130095000_*.sql supabase/migrations/20261130100000_*.sql \
         supabase/migrations/20261130100000_*.sql \
         supabase/migrations/20261130130000_*.sql supabase/migrations/20261130130000_*.sql \
         supabase/seed/suivi_demo_organisation.sql supabase/seed/suivi_demo_organisation.sql \
         supabase/migrations/20261130140000_*.sql \
         supabase/migrations/20261130150000_*.sql supabase/migrations/20261130150000_*.sql \
         supabase/migrations/20261130170000_*.sql supabase/migrations/20261130170000_*.sql \
         drizzle/migrations/0014_*.sql supabase/migrations/20261130180000_*.sql supabase/migrations/20261130180000_*.sql \
         supabase/migrations/20261130190000_*.sql supabase/migrations/20261130190000_*.sql \
         supabase/migrations/20261202100000_*.sql supabase/migrations/20261202100000_*.sql \
         drizzle/migrations/0018_*.sql drizzle/migrations/0020_*.sql \
         supabase/migrations/20261210090000_*.sql supabase/migrations/20261210090000_*.sql \
         supabase/migrations/20261211100000_*.sql supabase/migrations/20261211100000_*.sql \
         supabase/migrations/20261211100100_*.sql supabase/migrations/20261211100100_*.sql \
         supabase/migrations/20261211130000_*.sql supabase/migrations/20261211130000_*.sql \
         drizzle/migrations/0024_*.sql supabase/migrations/20261221100000_*.sql supabase/migrations/20261221100000_*.sql \
         supabase/migrations/20261221120000_*.sql supabase/migrations/20261221120000_*.sql \
         supabase/migrations/20261221130000_*.sql supabase/migrations/20261221130000_*.sql \
         supabase/migrations/20261221140000_*.sql supabase/migrations/20261221140000_*.sql \
         supabase/migrations/20261221150000_*.sql supabase/migrations/20261221150000_*.sql \
         supabase/migrations/20261221160000_*.sql supabase/migrations/20261221160000_*.sql \
         supabase/migrations/20261221170000_*.sql supabase/migrations/20261221170000_*.sql \
         supabase/seed/achats_demo_seed.sql supabase/seed/achats_demo_seed.sql; do
  $P -d $DB -f "$f" >/dev/null 2>&1 || { echo "Échec : $f"; $P -d $DB -f "$f"; exit 1; }
done
echo "Base $DB prête."
