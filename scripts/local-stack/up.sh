#!/usr/bin/env bash
# Local Supabase-compatible stack for end-to-end testing: Postgres (yours) + Supabase Auth + PostgREST + a tiny gateway.
# Local development only. Downloads open-source binaries into .local-stack/ (gitignored). Writes .env.local.e2e.
# Usage: PGHOST=/tmp/pg PGPORT=54329 scripts/local-stack/up.sh [--reset]
set -euo pipefail
cd "$(dirname "$0")/../.."
ROOT=$PWD; S=$ROOT/.local-stack; mkdir -p "$S"
PGPORT=${PGPORT:-54329}; DB=tunnel_local; export PGUSER=postgres
SECRET=local-dev-jwt-secret-not-for-production-0123456789
AUTH_V=v2.180.0; PGRST_V=v12.2.3; STORAGE_V=v1.40.0
[ -x "$S/postgrest" ] || { curl -fsSL "https://github.com/PostgREST/postgrest/releases/download/$PGRST_V/postgrest-$PGRST_V-linux-static-x64.tar.xz" | tar xJ -C "$S"; }
[ -x "$S/auth" ] || { curl -fsSL "https://github.com/supabase/auth/releases/download/$AUTH_V/auth-$AUTH_V-x86.tar.gz" | tar xz -C "$S"; }
# Supabase Storage (open source, Node 22 compatible release), built once
if [ ! -f "$S/storage/dist/start/server.js" ]; then
  rm -rf "$S/storage"; git clone -q --depth 1 --branch $STORAGE_V https://github.com/supabase/storage.git "$S/storage"
  (cd "$S/storage" && npm ci --ignore-scripts --no-audit --no-fund --loglevel=error && npx patch-package >/dev/null && node build.js >/dev/null && ln -sfn ../dist/internal node_modules/@internal && ln -sfn ../dist/storage node_modules/@storage \
     && NODEDIR=$(dirname "$(dirname "$(command -v node)")") && { [ -f "$NODEDIR/include/node/node.h" ] && export npm_config_nodedir="$NODEDIR"; true; } \
     && npm rebuild fs-xattr --loglevel=error)
fi
mkdir -p "$S/files"
auth_env() {
  exec env GOTRUE_DB_DRIVER=postgres DATABASE_URL="postgres://supabase_auth_admin:local@127.0.0.1:$PGPORT/$DB?sslmode=disable" \
    GOTRUE_DB_MIGRATIONS_PATH="$S/migrations" GOTRUE_API_HOST=127.0.0.1 PORT=54332 API_EXTERNAL_URL=http://localhost:54321/auth/v1 \
    GOTRUE_SITE_URL=http://localhost:3000 GOTRUE_URI_ALLOW_LIST="http://localhost:3000/**" GOTRUE_JWT_SECRET=$SECRET GOTRUE_JWT_EXP=3600 \
    GOTRUE_JWT_AUD=authenticated GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated GOTRUE_JWT_ADMIN_ROLES=service_role \
    GOTRUE_EXTERNAL_EMAIL_ENABLED=true GOTRUE_MAILER_AUTOCONFIRM=true GOTRUE_SMTP_ADMIN_EMAIL=local@tunnel.test "$@"
}
storage_env() {
  exec env SERVER_HOST=127.0.0.1 SERVER_PORT=54333 SERVER_ADMIN_PORT=54334 AUTH_JWT_SECRET=$SECRET PGRST_JWT_SECRET=$SECRET AUTH_JWT_ALGORITHM=HS256 \
    DATABASE_URL="postgres://postgres@127.0.0.1:$PGPORT/$DB" DB_INSTALL_ROLES=true STORAGE_BACKEND=file \
    STORAGE_FILE_BACKEND_PATH="$S/files" STORAGE_S3_BUCKET=local TENANT_ID=local REGION=local GLOBAL_S3_BUCKET=local \
    UPLOAD_FILE_SIZE_LIMIT=52428800 PG_QUEUE_ENABLE=false IMAGE_TRANSFORMATION_ENABLED=false LOG_LEVEL=warn "$@"
}
pkill -f "dist/start/server.js" 2>/dev/null || true; pkill -f "$S/postgrest" 2>/dev/null || true; pkill -f "$S/auth serve" 2>/dev/null || true; pkill -f "local-stack/proxy.mjs" 2>/dev/null || true

if [[ "${1:-}" == "--reset" ]] || ! psql -d postgres -tAc "select 1 from pg_database where datname='$DB'" | grep -q 1; then
  psql -q -d postgres -c "select pg_terminate_backend(pid) from pg_stat_activity where datname = '$DB'" >/dev/null
  psql -q -d postgres -c "drop database if exists $DB" -c "create database $DB"
  psql -q -d $DB -v ON_ERROR_STOP=1 <<SQL
do \$\$ begin
  if not exists (select from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists (select from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
  if not exists (select from pg_roles where rolname='service_role') then create role service_role nologin bypassrls; end if;
  if not exists (select from pg_roles where rolname='authenticator') then create role authenticator login noinherit password 'local'; end if;
  if not exists (select from pg_roles where rolname='supabase_auth_admin') then create role supabase_auth_admin login superuser password 'local'; end if;
end \$\$;
grant anon, authenticated, service_role to authenticator;
alter role supabase_auth_admin set search_path = auth;
create schema auth authorization supabase_auth_admin;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
SQL
  # Supabase Auth creates and migrates the auth schema.
  (cd "$S" && auth_env ./auth migrate >/dev/null)
  psql -q -d $DB -c "grant usage on schema auth to anon, authenticated, service_role; grant execute on all functions in schema auth to anon, authenticated, service_role;"
  # Supabase Storage creates the storage schema (buckets, objects, policies helpers) before our migrations, as on Supabase.
  (cd "$S/storage" && storage_env node dist/scripts/migrate-call.js >/dev/null)
  for f in supabase/migrations/*.sql; do psql -q -d $DB -v ON_ERROR_STOP=1 -f "$f" >/dev/null || { echo "MIGRATION FAILED: $f"; exit 1; }; done
  psql -q -d $DB -c "notify pgrst, 'reload schema'" >/dev/null
  echo "database $DB ready ($(ls supabase/migrations/*.sql | wc -l) migrations)"
fi

cat > "$S/postgrest.conf" <<CONF
db-uri = "postgres://authenticator:local@127.0.0.1:$PGPORT/$DB"
db-schemas = "public"
db-anon-role = "anon"
jwt-secret = "$SECRET"
server-port = 54331
db-pool = 10
CONF
( exec setsid "$S/postgrest" "$S/postgrest.conf" > "$S/postgrest.log" 2>&1 < /dev/null ) &
( cd "$S" && auth_env setsid ./auth serve > "$S/auth.log" 2>&1 < /dev/null ) &
( cd "$S/storage" && storage_env setsid node dist/start/server.js > "$S/storage.log" 2>&1 < /dev/null ) &
( exec setsid node scripts/local-stack/proxy.mjs > "$S/proxy.log" 2>&1 < /dev/null ) &
ANON=$(node scripts/local-stack/jwt.mjs $SECRET anon); SERVICE=$(node scripts/local-stack/jwt.mjs $SECRET service_role)
cat > .env.local.e2e <<ENV
NEXT_PUBLIC_SUPABASE_URL=http://localhost:54321
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=$ANON
LOCAL_SERVICE_ROLE_KEY=$SERVICE
NEXT_PUBLIC_SITE_URL=http://localhost:3000
ENV
wait_ok() { for _ in $(seq 1 30); do curl -fsS "$@" >/dev/null 2>&1 && return 0; sleep 1; done; return 1; }
wait_ok http://localhost:54321/auth/v1/health && echo "auth ok" || { echo "auth failed"; tail -20 "$S/auth.log"; exit 1; }
wait_ok -H "apikey: $ANON" "http://localhost:54321/rest/v1/categories?select=slug&limit=1" && echo "rest ok" || { echo "rest failed"; tail -20 "$S/postgrest.log"; exit 1; }
wait_ok -H "apikey: $SERVICE" -H "Authorization: Bearer $SERVICE" "http://localhost:54321/storage/v1/bucket" && echo "storage ok" || { echo "storage failed"; tail -20 "$S/storage.log"; exit 1; }
