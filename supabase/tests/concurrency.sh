#!/usr/bin/env bash
# Fires N simultaneous booking requests for the same pool, date and period.
# Exactly one must succeed; all others must fail with SLOT_TAKEN.
set -uo pipefail
DB="${TEST_DB:-rbd_test}"
N="${N:-12}"
TMP="$(mktemp -d)"
DATE_EXPR="public.resort_today() + 50"

for i in $(seq 1 "$N"); do
  (
    psql -X -q -At -d "$DB" -v ON_ERROR_STOP=1 >"$TMP/$i.out" 2>&1 <<SQL
select set_config('request.jwt.claims', '{"role":"anon"}', false);
set role anon;
select public.create_booking(
  (select id from public.pools where slug = 'pool-2'), $DATE_EXPR,
  (select id from public.booking_periods where kind = 'whole_day' limit 1),
  10, 'Racer Number $i', '0917000$(printf '%04d' "$i")', 'racer$i@example.com') ->> 'reference';
SQL
  ) &
done
wait

ok=$(grep -l '^RBD-' "$TMP"/*.out | wc -l)
taken=$(grep -l 'SLOT_TAKEN' "$TMP"/*.out | wc -l)
rows=$(psql -X -At -d "$DB" -c "select count(*) from public.bookings where pool_id = (select id from public.pools where slug = 'pool-2') and booking_date = $DATE_EXPR and status <> 'cancelled'")
echo "    concurrent requests: $N, succeeded: $ok, rejected SLOT_TAKEN: $taken, rows stored: $rows"
rm -rf "$TMP"
[ "$ok" -eq 1 ] && [ "$taken" -eq $((N - 1)) ] && [ "$rows" -eq 1 ]
