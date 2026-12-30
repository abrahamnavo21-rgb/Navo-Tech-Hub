#!/bin/sh
# Hosting services often mount the data disk so that only root can write to it.
# Hand it to the "checker" user, then run the app as that user, not as root.
set -e
set -- uvicorn carcheck.server:app --host 0.0.0.0 --port "${PORT:-8000}" "$@"
if [ "$(id -u)" = 0 ]; then
  chown -R checker "$CAR_DATA"
  export HOME=/tmp
  exec setpriv --reuid=checker --regid="$(id -g checker)" --init-groups --no-new-privs "$@"
fi
exec "$@"
