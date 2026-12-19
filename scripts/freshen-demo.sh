#!/usr/bin/env bash
# Re-stamps the demo couriers' last ping so a walkthrough starts from fresh data.
#
# This writes to the local D1 database; it does not touch anything at read time.
# The map keeps saying how old each signal is, which is the whole point: what
# changes is that the data really is fresh when somebody looks at it.
#
# Stop the dev server first (Ctrl-C on `pnpm dev`), run this, then start it again.
# Miniflare keeps the database open while it runs, so a re-stamp underneath a
# running server can be lost.
set -euo pipefail

cd "$(dirname "$0")/.."

DB="$(find .cloudflare/state -name '*.sqlite' -path '*d1*' ! -name 'metadata.sqlite' 2>/dev/null | head -1)"
if [ -z "${DB}" ]; then
	echo "no local D1 database yet — start the dev server once so it seeds, then run this" >&2
	exit 1
fi

NOW_MS=$(( $(date +%s) * 1000 ))

# code:minutes-ago — the same shape the seed writes, so a walkthrough reads the
# same story every time. CR-07 stays eight hours old and CR-08 stays without a
# position on purpose: those are the two states worth seeing.
restamp() {
	local code="$1" mins="$2"
	sqlite3 "$DB" "update couriers set last_ping_at = ${NOW_MS} - ${mins} * 60000 where code = '${code}';"
}

restamp CR-01 2
restamp CR-02 4
restamp CR-03 6
restamp CR-04 3
restamp CR-05 5
restamp CR-06 7
restamp CR-07 480
restamp CR-09 5
restamp CR-10 3
restamp CR-11 1
restamp CR-12 7
restamp CR-13 4
restamp CR-14 2
restamp CR-15 6

# CR-08 has no position at all; keep it that way rather than inventing one.
sqlite3 "$DB" "update couriers set lat = 0, lng = 0, last_ping_at = ${NOW_MS} - 26 * 3600000 where code = 'CR-08';"

echo "re-stamped demo pings in ${DB}"
sqlite3 "$DB" "select code, case when lat = 0 and lng = 0 then 'بدون موقع' else cast(((${NOW_MS} - last_ping_at) / 60000) as int) || ' دقيقة' end from couriers order by code;" | tr '\n' ' '
echo
