#!/bin/bash
# Ember on an Oracle Cloud "Always Free" server: the website, the streaming server, the addons and
# Ember Social, with free HTTPS, updating itself from GitHub.
#
# Paste this whole file into: Create instance → Show advanced options → Management →
# "Paste cloud-init script". Fill in the settings just below first (leave blank what you don't have).
# The server is ready about 10–15 minutes after it starts. Guide: deploy/oracle/README.md
set -euo pipefail

# ---------------------------------------------------------------- your settings
TRAKT_CLIENT_ID=""
OMDB_API_KEY=""
TURSO_DATABASE_URL=""
TURSO_AUTH_TOKEN=""
ADMIN_USERS=""                 # your Ember username: you become the admin
TMDB_REGION="KE"
CACHE_MAX_GB="25"              # disk kept for films being streamed (the free disk is 47–200 GB)
# A permanent free name you can move to any server (recommended): sign in at https://www.duckdns.org,
# create a subdomain (e.g. "ember" → ember.duckdns.org) and copy your token.
DUCKDNS_NAME=""                # e.g. ember   (without .duckdns.org)
DUCKDNS_TOKEN=""
DOMAIN=""                      # or your own domain; blank: DuckDNS above, else <your-ip>.sslip.io
REPO="https://github.com/SydneyWamalwa/moto.git"
BRANCH="main"
# ----------------------------------------------------------------------------

exec > >(tee -a /var/log/ember-setup.log) 2>&1
echo "== Ember setup $(date)"
export DEBIAN_FRONTEND=noninteractive
APP=/opt/ember

# Oracle's Ubuntu images block every port but SSH in the server's own firewall: open the web ports
iptables -C INPUT -p tcp --dport 80 -j ACCEPT 2>/dev/null || iptables -I INPUT 1 -p tcp --dport 80 -j ACCEPT
iptables -C INPUT -p tcp --dport 443 -j ACCEPT 2>/dev/null || iptables -I INPUT 1 -p tcp --dport 443 -j ACCEPT
iptables -C INPUT -p udp --dport 443 -j ACCEPT 2>/dev/null || iptables -I INPUT 1 -p udp --dport 443 -j ACCEPT
apt-get update -y
apt-get install -y iptables-persistent git curl ca-certificates
netfilter-persistent save || true

# Room to build on the small (1 GB) machine type
if [ ! -f /swapfile ]; then
  fallocate -l 4G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

command -v docker >/dev/null || curl -fsSL https://get.docker.com | sh
systemctl enable --now docker

IP=$(curl -fsS https://api.ipify.org || curl -fsS https://ifconfig.me)
if [ -z "$DOMAIN" ] && [ -n "$DUCKDNS_NAME" ] && [ -n "$DUCKDNS_TOKEN" ]; then
  DOMAIN="$DUCKDNS_NAME.duckdns.org"
  # point the name at this server now, and keep it pointed (every 10 minutes)
  echo "url=https://www.duckdns.org/update?domains=$DUCKDNS_NAME&token=$DUCKDNS_TOKEN&ip=" > /etc/ember-duckdns.conf
  chmod 600 /etc/ember-duckdns.conf
  curl -fsS -K /etc/ember-duckdns.conf; echo
  echo '*/10 * * * * root curl -fsS -K /etc/ember-duckdns.conf >/dev/null 2>&1' > /etc/cron.d/ember-duckdns
  sleep 60 # let the name reach DNS before HTTPS is requested for it
fi
[ -n "$DOMAIN" ] || DOMAIN="${IP//./-}.sslip.io"
echo "== Address: https://$DOMAIN"

mkdir -p $APP
[ -d $APP/src/.git ] || git clone --depth 50 -b "$BRANCH" "$REPO" $APP/src

cat > $APP/.env <<EOF
TRAKT_CLIENT_ID=$TRAKT_CLIENT_ID
OMDB_API_KEY=$OMDB_API_KEY
TURSO_DATABASE_URL=$TURSO_DATABASE_URL
TURSO_AUTH_TOKEN=$TURSO_AUTH_TOKEN
ADMIN_USERS=$ADMIN_USERS
TMDB_REGION=$TMDB_REGION
CACHE_MAX_GB=$CACHE_MAX_GB
PUBLIC_URL=https://$DOMAIN
KEEP_AWAKE=off
CAST=off
EOF
chmod 600 $APP/.env

cat > $APP/Caddyfile <<EOF
$DOMAIN {
	encode zstd gzip
	reverse_proxy ember:11470 {
		flush_interval -1
	}
}
EOF

cat > $APP/compose.yml <<'EOF'
services:
  ember:
    build: ./src
    image: ember:latest
    restart: unless-stopped
    env_file: .env
    volumes: ["ember-data:/data"]
  caddy:
    image: caddy:2
    restart: unless-stopped
    ports: ["80:80", "443:443", "443:443/udp"]
    volumes: ["./Caddyfile:/etc/caddy/Caddyfile:ro", "caddy-data:/data"]
    depends_on: [ember]
volumes:
  ember-data:
  caddy-data:
EOF

# Update from GitHub every 5 minutes: rebuild and restart only when main has changed
cat > $APP/update.sh <<'EOF'
#!/bin/bash
set -e
cd /opt/ember/src
git fetch -q origin
if [ "$(git rev-parse HEAD)" != "$(git rev-parse '@{u}')" ] || [ "${1:-}" = "--force" ]; then
  git reset -q --hard '@{u}'
  cd /opt/ember
  docker compose build ember && docker compose up -d
  docker image prune -f >/dev/null
  echo "$(date) updated to $(git -C src rev-parse --short HEAD)"
fi
EOF
chmod +x $APP/update.sh

cat > /etc/systemd/system/ember-update.service <<'EOF'
[Unit]
Description=Update Ember from GitHub
[Service]
Type=oneshot
ExecStart=/opt/ember/update.sh
EOF
cat > /etc/systemd/system/ember-update.timer <<'EOF'
[Unit]
Description=Check GitHub for a new Ember every 5 minutes
[Timer]
OnBootSec=3min
OnUnitActiveSec=5min
[Install]
WantedBy=timers.target
EOF

cd $APP
docker compose build ember
docker compose up -d
systemctl daemon-reload
systemctl enable --now ember-update.timer
echo "== Ember is running at https://$DOMAIN"
