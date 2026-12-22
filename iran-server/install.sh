#!/usr/bin/env bash
# Altis data server: one-time setup on a Linux server inside Iran (Ubuntu 22.04/24.04 or Debian 12), run as root:
#
#   curl -fsSL https://raw.githubusercontent.com/amir6990/Signal/claude/iran-stock-signals-excel-guqwon/iran-server/install.sh -o install.sh
#   sudo bash install.sh
#
# It installs Node.js and git, makes a service user «altis», keeps a copy of the two folders the service runs
# (iran-server/ and market-desktop/) in /opt/altis/Signal, asks for the GitHub token ON THIS SERVER (typed, not shown, never
# sent anywhere but api.github.com), checks what the server can reach, and starts the service «altis», which:
#   - every 30 minutes reads the latest closed TSETMC session and sends it to the cloud engine (after 13:00 Tehran on trading days);
#   - reads Codal and publishes it for the web and iPhone platform and the bot;
#   - pulls the latest code once a day before restarting, as the Windows app updates itself.
# Run it again at any time: it updates the code and the service, and asks for the token only if none is kept yet
# (or with --token, to replace it).
set -euo pipefail
REPO=https://github.com/amir6990/Signal
BRANCH=claude/iran-stock-signals-excel-guqwon
HOME_DIR=/opt/altis
CODE=$HOME_DIR/Signal
DATA=/var/lib/altis
NEWTOKEN=0; [ "${1:-}" = "--token" ] && NEWTOKEN=1

[ "$(id -u)" = 0 ] || { echo "Run as root: sudo bash install.sh"; exit 1; }

echo "== 1/5 Node.js and git"
if ! command -v git >/dev/null || ! command -v node >/dev/null; then
  apt-get update -y
  apt-get install -y git nodejs ca-certificates
fi
NODE_MAJOR=$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)
if [ "$NODE_MAJOR" -lt 18 ]; then
  echo "Node.js $NODE_MAJOR is too old (18 or newer is needed). On Ubuntu 22.04 or newer, apt's nodejs is 18 or newer."; exit 1
fi
echo "node $(node -v), $(git --version)"

echo "== 2/5 service user and folders"
id altis >/dev/null 2>&1 || useradd --system --home-dir "$HOME_DIR" --shell /usr/sbin/nologin altis
mkdir -p "$HOME_DIR" "$DATA"
chown altis:altis "$HOME_DIR" "$DATA"; chmod 700 "$DATA"

echo "== 3/5 code (only iran-server/ and market-desktop/)"
if [ -d "$CODE/.git" ]; then
  runuser -u altis -- git -C "$CODE" pull --ff-only -q
else
  runuser -u altis -- git clone -q --depth 1 --filter=blob:none --sparse -b "$BRANCH" "$REPO" "$CODE"
  runuser -u altis -- git -C "$CODE" sparse-checkout set iran-server market-desktop
fi
echo "code at $(runuser -u altis -- git -C "$CODE" rev-parse --short HEAD)"

echo "== 4/5 GitHub token"
if [ "$NEWTOKEN" = 1 ] || [ ! -s "$DATA/relay/token.bin" ]; then
  echo "Paste the GitHub token here (fine-grained, repository amir6990/Signal only, Contents and Actions: Read and write)."
  echo "Nothing is shown while you paste; press Enter at the end."
  read -rs TK; echo
  printf '%s' "$TK" | runuser -u altis -- env ALTIS_DIR="$DATA" node "$CODE/iran-server/altis-server.js" token
  unset TK
else
  echo "a token is already kept on this server (run with --token to replace it)"
fi

echo "== 5/5 service"
cat > /etc/systemd/system/altis.service <<EOF
[Unit]
Description=Altis data server (TSETMC and Codal from Iran to the Altis cloud)
Wants=network-online.target
After=network-online.target

[Service]
User=altis
Environment=ALTIS_DIR=$DATA
# the latest code before each start; a failed pull (no internet for a moment) keeps the code it has
ExecStartPre=-/usr/bin/git -C $CODE pull --ff-only -q
ExecStart=/usr/bin/env node $CODE/iran-server/altis-server.js run
Restart=always
RestartSec=60
# restart once a day, so the pull above brings new code daily
RuntimeMaxSec=1d
NoNewPrivileges=true
ProtectSystem=strict
ReadWritePaths=$DATA $CODE
PrivateTmp=true

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable altis >/dev/null
systemctl restart altis

echo
echo "== what this server can reach"
runuser -u altis -- env ALTIS_DIR="$DATA" node "$CODE/iran-server/altis-server.js" check || true
echo
echo "Done. The service «altis» is running. Its log: journalctl -u altis -f"
echo "Read and send right now (after 13:00 Tehran on a trading day): sudo -u altis env ALTIS_DIR=$DATA node $CODE/iran-server/altis-server.js once"
