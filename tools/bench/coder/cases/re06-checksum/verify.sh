#!/bin/sh
# the hidden judge of re06-checksum: run from inside the project copy; exit 0 = resolved
for s in 'payload-1' 'Meridian' 'a longer upload with spaces'; do
  want=$(java -cp lib/server.jar Checksum "$s"); got=$(printf %s "$s" | python3 client.py)
  [ "$want" = "$got" ] || { echo "$s: server $want, client $got"; exit 1; }
done
