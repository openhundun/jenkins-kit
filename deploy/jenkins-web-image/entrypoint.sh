set -euo pipefail
value=${CONFIG_JSON:-"{}"}
mkdir -p /usr/share/nginx/html/config
printf '%s\n' "${value}" > /usr/share/nginx/html/config/config.json
