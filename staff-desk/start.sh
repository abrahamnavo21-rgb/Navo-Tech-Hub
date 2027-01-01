#!/bin/sh
# Hosting services often mount the data disk so that only root can write to it.
# Hand it to the "desk" user, then run the app as that user, not as root.
set -e
set -- uvicorn staffdesk.server:app --host 0.0.0.0 --port "${PORT:-8000}" "$@"
if [ "$(id -u)" = 0 ]; then
  chown -R desk "$STAFF_DATA"
  export HOME=/tmp
  exec setpriv --reuid=desk --regid="$(id -g desk)" --init-groups --no-new-privs "$@"
fi
exec "$@"
