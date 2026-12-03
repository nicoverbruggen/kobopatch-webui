#!/bin/sh
set -eu

build=/app/nginx-build
config=/tmp/kobopatch-nginx
mkdir -p "$config"

port=${PORT:-8888}
case "$port" in
    *[!0-9]*) echo "Invalid PORT" >&2; exit 1 ;;
esac
printf 'listen %s;\n' "$port" > "$config/listen.conf"

origin_pattern='https?://[A-Za-z0-9.-]+(:[0-9]+)?'
: > "$config/redirect.conf"
if [ -n "${REDIRECT_URL:-}" ]; then
    case "$REDIRECT_URL" in
        *[!A-Za-z0-9:/.-]*) redirect="" ;;
        *) redirect=$REDIRECT_URL ;;
    esac
    if printf '%s\n' "$redirect" | grep -Eq "^$origin_pattern/?$"; then
        printf 'return 302 "%s$request_uri";\n' "${REDIRECT_URL%/}" > "$config/redirect.conf"
    else
        echo "Ignoring invalid REDIRECT_URL (expected an HTTP(S) origin)" >&2
    fi
fi

if [ -n "${UMAMI_WEBSITE_ID:-}" ] && [ -n "${UMAMI_SCRIPT_URL:-}" ]; then
    # Match the configured origin and a URL path before inserting them into HTML and nginx syntax.
    case "$UMAMI_WEBSITE_ID$UMAMI_SCRIPT_URL" in
        *[!a-zA-Z0-9:/._%?=+\&~@,-]*) echo "Invalid Umami configuration" >&2; exit 1 ;;
    esac
    if ! printf '%s\n' "$UMAMI_WEBSITE_ID" | grep -Eq '^[A-Za-z0-9_-]+$' ||
       ! printf '%s\n' "$UMAMI_SCRIPT_URL" | grep -Eq "^$origin_pattern(/|$)"; then
        echo "Invalid Umami configuration" >&2
        exit 1
    fi
    origin=$(printf '%s\n' "$UMAMI_SCRIPT_URL" | sed -E "s|^(https?://[^/]+).*$|\1|")
    policy=$(sed "s|https://analytics.invalid|$origin|g" "$build/csp-analytics")
    bootstrap=$(cat "$build/analytics-bootstrap")
    awk -v bootstrap="$bootstrap" '
        /<\/head>/ {
            print bootstrap
            printf "<script defer src=\"%s\" data-website-id=\"%s\"></script>\n", ENVIRON["UMAMI_SCRIPT_URL"], ENVIRON["UMAMI_WEBSITE_ID"]
        }
        { print }
    ' /app/dist/index.html > "$config/index.html"
else
    policy=$(cat "$build/csp")
    cp /app/dist/index.html "$config/index.html"
fi

header=Content-Security-Policy
case "$(printf '%s' "${CSP_REPORT_ONLY:-}" | tr '[:upper:]' '[:lower:]' | tr -d '[:space:]')" in
    ''|0|false|no|off) ;;
    *) header=Content-Security-Policy-Report-Only ;;
esac
printf 'add_header %s "%s" always;\n' "$header" "$policy" > "$config/csp.conf"

hash=$(sha256sum "$config/index.html")
printf "/index.html 'W/\"%s\"';\n" "${hash%% *}" > "$config/index-etag.conf"
gzip -c -9 "$config/index.html" > "$config/index.html.gz"
touch -r "$config/index.html" "$config/index.html.gz"

exec nginx -g 'daemon off;'
