#!/usr/bin/env bash
# Runs the database test-suite against a throwaway database on a plain
# PostgreSQL 15+ server, using a minimal Supabase emulation layer.
#
#   PGHOST=localhost PGUSER=postgres PGPASSWORD=postgres ./supabase/tests/run-db-tests.sh
set -euo pipefail
DIR="$(cd "$(dirname "$0")/.." && pwd)"
DB="${TEST_DB:-rbd_test}"
export PGHOST="${PGHOST:-localhost}" PGUSER="${PGUSER:-postgres}" PGPASSWORD="${PGPASSWORD:-postgres}"
PSQL=(psql -X -q -v ON_ERROR_STOP=1)

"${PSQL[@]}" -d postgres -c "drop database if exists $DB with (force)" -c "create database $DB"
"${PSQL[@]}" -d "$DB" -f "$DIR/tests/supabase_stub.sql"
for f in "$DIR"/migrations/*.sql; do
  echo "migrate: $(basename "$f")"
  "${PSQL[@]}" -d "$DB" -f "$f"
done
"${PSQL[@]}" -d "$DB" -f "$DIR/seed.sql"
echo "seed: ok"
"${PSQL[@]}" -d "$DB" -f "$DIR/tests/helpers.sql" >/dev/null

status=0
for t in "$DIR"/tests/[0-9]*.sql; do
  if out=$("${PSQL[@]}" -d "$DB" -f "$t" 2>&1); then
    echo "PASS $(basename "$t")"
    echo "$out" | grep -E '^(NOTICE|psql:.*NOTICE)' | sed 's/^/    /' || true
  else
    echo "FAIL $(basename "$t")"
    echo "$out" | sed 's/^/    /'
    status=1
  fi
done

if [ -f "$DIR/tests/concurrency.sh" ]; then
  if TEST_DB="$DB" bash "$DIR/tests/concurrency.sh"; then echo "PASS concurrency.sh"; else echo "FAIL concurrency.sh"; status=1; fi
fi
exit $status
