#!/usr/bin/env bash
# 20 groups of 8 race for one 100-guest swimming session. At most 12 groups
# fit (96 guests); capacity must never be exceeded. 10 more race for the room.
set -uo pipefail
DB="${TEST_DB:-rbd_test}"; TMP="$(mktemp -d)"
run() { # index, sql selection
  psql -X -q -At -d "$DB" -v ON_ERROR_STOP=1 >"$TMP/$1.out" 2>&1 <<SQL
select set_config('request.jwt.claims', '{"role":"anon"}', false);
set role anon;
select public.create_reservation($2, '{"full_name":"Racer $1","mobile":"09170000$(printf '%03d' "$3")"}') ->> 'reference';
SQL
}
for i in $(seq 1 20); do run "p$i" "tests.facility('public-pool'), jsonb_build_object('date', public.resort_today() + 60, 'period_id', tests.session('Morning Session'), 'adults', 8)" "$i" & done
for i in $(seq 1 10); do run "r$i" "tests.facility('room'), jsonb_build_object('date', public.resort_today() + 60, 'end_date', public.resort_today() + 62, 'adults', 2)" "$((i + 50))" & done
wait
pool_ok=$(grep -lE '^RBD-' "$TMP"/p*.out | wc -l); room_ok=$(grep -lE '^RBD-' "$TMP"/r*.out | wc -l)
refused=$(grep -l 'SLOT_TAKEN' "$TMP"/*.out | wc -l)
guests=$(psql -X -At -d "$DB" -c "select sum(guests) from public.bookings b join public.pools p on p.id = b.pool_id where p.slug = 'public-pool' and booking_date = public.resort_today() + 60")
dupes=$(psql -X -At -d "$DB" -c "select count(*) - count(distinct reference) from public.bookings")
echo "    public pool: $pool_ok groups accepted ($guests guests of 100); room: $room_ok of 10 accepted; $refused refused; duplicate references: $dupes"
rm -rf "$TMP"
[ "$pool_ok" -eq 12 ] && [ "$guests" -eq 96 ] && [ "$room_ok" -eq 1 ] && [ "$refused" -eq 17 ] && [ "$dupes" -eq 0 ]
