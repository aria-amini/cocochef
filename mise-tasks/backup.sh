#!/usr/bin/env bash
# Copies production's database to this machine, and proves the copy restores:
#
#   vp run backup -i <private key registered with `railway ssh keys add`>
#
# It only reads from production. The copy holds everyone's private recipes, so
# it stays outside the repo, readable by this user alone. The newest 14 are kept,
# and each month's first. To bring one back:
#
#   pg_restore --no-owner --no-acl --dbname <an empty database> <the copy>
set -euo pipefail
umask 077

[[ ${1:-} != -- ]] || shift

dir="$HOME/backups/cocochef"
copy="$dir/$(date +%Y-%m-%d-%H%M%S).dump"
trial="cocochef-backup-trial-$$"

mkdir -p "$dir"
trap 'rm -f "$copy.partial"; docker rm -f "$trial" >/dev/null 2>&1 || true' EXIT

# base64, because the connection may be a terminal, which changes raw bytes.
railway ssh "$@" --project 951d41c1-6b81-4792-af4a-024217a42d63 \
	--environment production --service Postgres -- \
	'pg_dump --format=custom --username="$POSTGRES_USER" --dbname="$POSTGRES_DB" | base64 -w0' |
	tr -d '\r\n' | base64 -d >"$copy.partial"

# Restored into a database in memory that goes away afterwards. A copy cut short
# fails here.
docker run --detach --rm --name "$trial" --network none --tmpfs /var/lib/postgresql \
	--env POSTGRES_PASSWORD=trial postgres:18-alpine >/dev/null
for _ in {1..30}; do
	# Over TCP, which only answers once the first-run setup is over.
	docker exec "$trial" pg_isready -q -h 127.0.0.1 -U postgres && break
	sleep 1
done
docker exec -i "$trial" pg_restore --exit-on-error --no-owner --no-acl \
	--username=postgres --dbname=postgres <"$copy.partial"

totals=$(docker exec "$trial" psql -U postgres -AtF ' ' -c \
	'select (select count(*) from "user"), (select count(*) from recipes)')
read -r accounts recipes <<<"$totals"

if ((accounts == 0 || recipes == 0)); then
	echo "The copy restored, but it's missing accounts or recipes." >&2
	exit 1
fi

mv "$copy.partial" "$copy"

# Names sort by date, and the first seen of a month is its oldest.
copies=("$dir"/[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]-[0-9]*.dump)
month=
for ((i = 0; i < ${#copies[@]} - 14; i++)); do
	name=${copies[i]##*/}
	[[ ${name:0:7} != "$month" ]] || rm -- "${copies[i]}"
	month=${name:0:7}
done

echo "Saved and restored $copy: $accounts accounts, $recipes recipes, $(du -h "$copy" | cut -f1)."
