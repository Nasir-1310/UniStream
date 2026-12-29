# What compose.yml needs, from the files in /opt/unistream. Sourced by
# deploy.sh and set.sh, with the repository's root as the working directory.

export COMMIT DOMAIN PROXY_KEY

COMMIT="$(git -c safe.directory="$PWD" rev-parse HEAD)"

# One or more host names, separated by spaces, commas or new lines; Caddy
# wants them as "a.example, b.example".
DOMAIN="$(tr ',\n' '  ' < /opt/unistream/domain | xargs | sed 's/ /, /g')"

# What the website proves itself with (see Caddyfile). Made once; the website
# gets the same value as API_PROXY_KEY.
if [ ! -s /opt/unistream/proxy_key ]; then
  (umask 077 && openssl rand -hex 24 > /opt/unistream/proxy_key)
fi
PROXY_KEY="$(tr -d '[:space:]' < /opt/unistream/proxy_key)"

compose() { docker compose -f deploy/vm/compose.yml -p unistream "$@"; }
