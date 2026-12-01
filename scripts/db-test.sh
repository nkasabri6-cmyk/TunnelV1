#!/usr/bin/env bash
# Rebuilds a throwaway database from supabase/migrations and runs every supabase/tests/*.sql.
# Requires a local Postgres 16+. Usage: PGHOST=/tmp/pg PGPORT=54329 scripts/db-test.sh
set -euo pipefail
cd "$(dirname "$0")/.."
DB=tunnel_test_$$
export PGUSER=${PGUSER:-postgres}
psql -q -d postgres -c "drop database if exists $DB" -c "create database $DB"
trap 'psql -q -d postgres -c "drop database if exists $DB" >/dev/null' EXIT
# roles are cluster-wide: create only if missing
psql -q -d $DB -v ON_ERROR_STOP=0 -f supabase/tests/local-shim.sql >/dev/null 2>&1 || true
psql -q -d $DB -v ON_ERROR_STOP=1 -c "create schema if not exists auth" >/dev/null
psql -q -d $DB -v ON_ERROR_STOP=1 <<'SQL' >/dev/null
do $$ begin
  if not exists (select 1 from pg_tables where schemaname='auth' and tablename='users') then
    create table auth.users (id uuid primary key, email text, aud text, role text, raw_user_meta_data jsonb default '{}', instance_id uuid, created_at timestamptz default now());
  end if;
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='auth' and proname='uid') then
    execute $f$create function auth.uid() returns uuid language sql stable as 'select nullif(nullif(current_setting(''request.jwt.claims'', true), '''')::jsonb ->> ''sub'', '''')::uuid'$f$;
  end if;
end $$;
grant usage on schema auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
SQL
for f in supabase/migrations/*.sql; do
  psql -q -d $DB -v ON_ERROR_STOP=1 -f "$f" >/dev/null || { echo "MIGRATION FAILED: $f"; exit 1; }
done
echo "migrations: $(ls supabase/migrations/*.sql | wc -l) applied"
status=0
for t in supabase/tests/*.sql; do
  [[ "$t" == *local-shim.sql ]] && continue
  out=$(psql -d $DB -f "$t" 2>&1 || true)
  if grep -q "TESTS PASSED" <<<"$out"; then echo "PASS $(basename "$t"): $(grep -o 'TESTS PASSED ([0-9]* checks)' <<<"$out")"
  else echo "FAIL $(basename "$t")"; grep -E "ERROR|FAIL" <<<"$out" | head -5; status=1; fi
done
exit $status
