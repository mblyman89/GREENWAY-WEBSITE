#!/usr/bin/env bash
#
# Greenway LABEL printer (Brother QL-1110NWBC) - one-command installer for the
# shop Raspberry Pi. No git clone needed: it downloads just the one agent file.
#
#   curl -fsSL https://greenwaywebsite1.vercel.app/label-printer/install-label-printer.sh | sudo bash -s -- \
#        --site https://greenwaywebsite1.vercel.app --token YOUR-LABEL-PRINTER-TOKEN
#
# Safe to run again: re-running upgrades the agent in place and keeps the
# pairing. It does not touch the receipt-printer agent (greenway-printer).
# Remove everything with --uninstall.
#
set -euo pipefail

SITE=""
TOKEN=""
PRINTER_IP=""
DO_UNINSTALL="no"
AGENT_SRC=""

BIN_PATH="/usr/local/bin/greenway-label-printer"
CONFIG_DIR="/etc/greenway-label-printer"
CONFIG_PATH="$CONFIG_DIR/config.json"
STATE_DIR="/var/lib/greenway-label-printer"
UNIT_PATH="/etc/systemd/system/greenway-label-printer.service"
SERVICE="greenway-label-printer"

if [ -t 1 ]; then
  BOLD=$'\033[1m'; GREEN=$'\033[32m'; RED=$'\033[31m'; YELLOW=$'\033[33m'; RESET=$'\033[0m'
else
  BOLD=""; GREEN=""; RED=""; YELLOW=""; RESET=""
fi
step ()  { echo "${BOLD}==> $*${RESET}"; }
ok ()    { echo "  ${GREEN}OK${RESET}  $*"; }
warn ()  { echo "  ${YELLOW}!!${RESET}  $*"; }
die ()   { echo "" >&2; echo "${RED}STOPPED: $*${RESET}" >&2; echo "" >&2; exit 1; }

usage () {
  cat <<'USAGE'
Greenway Label Printer installer (Brother QL-1110NWBC over Wi-Fi)

  sudo ./install-label-printer.sh --site https://greenwaywebsite1.vercel.app --token YOUR-TOKEN

Options:
  --site URL         Website address (required on a first install)
  --token TOKEN      Label-printer token from Equipment -> Label Printer
  --printer-ip IP    The Brother's IP (optional: the back office setting wins,
                     and if neither is set the Pi looks for it by itself)
  --agent-file PATH  Install from a local greenway_label_printer.py
  --uninstall        Remove the label-printer agent completely
  --help             Show this message
USAGE
}

while [ $# -gt 0 ]; do
  case "$1" in
    --site) SITE="${2:-}"; shift 2 ;;
    --token) TOKEN="${2:-}"; shift 2 ;;
    --printer-ip) PRINTER_IP="${2:-}"; shift 2 ;;
    --agent-file) AGENT_SRC="${2:-}"; shift 2 ;;
    --uninstall) DO_UNINSTALL="yes"; shift ;;
    --help|-h) usage; exit 0 ;;
    --code|--device|--columns|--no-cut)
      die "'$1' is a RECEIPT PRINTER / ANNOUNCER option, but this is the LABEL PRINTER installer." ;;
    *) usage; die "I don't understand '$1'." ;;
  esac
done

[ "$(id -u)" -eq 0 ] || die "Please run with sudo (the command starts with: curl ... | sudo bash -s -- ...)."

if [ "$DO_UNINSTALL" = "yes" ]; then
  step "Removing the Greenway label-printer agent"
  systemctl disable --now "$SERVICE" 2>/dev/null || true
  rm -f "$UNIT_PATH" "$BIN_PATH"
  rm -rf "$CONFIG_DIR" "$STATE_DIR"
  systemctl daemon-reload || true
  ok "Removed. (The receipt printer agent was not touched.)"
  exit 0
fi

# Keep the existing pairing on an upgrade.
if [ -f "$CONFIG_PATH" ]; then
  OLD_SITE="$(python3 -c 'import json,sys;print(json.load(open(sys.argv[1])).get("site",""))' "$CONFIG_PATH" 2>/dev/null || true)"
  OLD_TOKEN="$(python3 -c 'import json,sys;print(json.load(open(sys.argv[1])).get("token",""))' "$CONFIG_PATH" 2>/dev/null || true)"
  OLD_IP="$(python3 -c 'import json,sys;print(json.load(open(sys.argv[1])).get("printer_ip") or "")' "$CONFIG_PATH" 2>/dev/null || true)"
  [ -n "$SITE" ] || SITE="$OLD_SITE"
  [ -n "$TOKEN" ] || TOKEN="$OLD_TOKEN"
  [ -n "$PRINTER_IP" ] || PRINTER_IP="$OLD_IP"
fi

SITE="${SITE%/}"
[ -n "$SITE" ] || { usage; die "--site is required on a first install."; }
case "$SITE" in https://*) ;; *) die "--site must start with https:// (use https://greenwaywebsite1.vercel.app)";; esac
[ -n "$TOKEN" ] || die "--token is required. Get it from Back office -> Equipment -> Label Printer -> Make token."
[ "${#TOKEN}" -ge 16 ] || die "That token looks too short. Copy the whole token from Equipment -> Label Printer."

step "Checking Python"
command -v python3 >/dev/null || { apt-get update -qq && apt-get install -y -qq python3; }
if ! python3 -c 'import requests' 2>/dev/null; then
  apt-get update -qq && apt-get install -y -qq python3-requests || die "Couldn't install python3-requests. Is the Pi online?"
fi
python3 -c 'import sys; sys.exit(0 if sys.version_info >= (3,9) else 1)' || die "Python 3.9 or newer is needed (update Raspberry Pi OS)."
ok "Python ready"

step "Getting the label-printer agent"
TMP="$(mktemp)"
trap 'rm -f "$TMP"' EXIT
if [ -n "$AGENT_SRC" ]; then
  cp "$AGENT_SRC" "$TMP"
else
  CODE="$(curl -sS -L -o "$TMP" -w '%{http_code}' "$SITE/label-printer/greenway_label_printer.py" || echo 000)"
  [ "$CODE" = "200" ] || die "Couldn't download the agent from $SITE (HTTP $CODE). Check the site address."
fi
if head -c 400 "$TMP" | grep -qi '<html\|<!doctype'; then
  die "The site sent a web page instead of the agent. Use https://greenwaywebsite1.vercel.app (the main domain has a security gateway)."
fi
python3 "$TMP" selftest >/dev/null || die "The downloaded agent failed its self-check. Nothing was changed."
ok "Agent downloaded and checked"

step "Installing"
install -m 0755 "$TMP" "$BIN_PATH"
mkdir -p "$CONFIG_DIR" "$STATE_DIR"
chmod 700 "$CONFIG_DIR"
python3 - "$CONFIG_PATH" "$SITE" "$TOKEN" "$PRINTER_IP" <<'PY'
import json, sys
path, site, token, ip = sys.argv[1:5]
with open(path, "w") as f:
    json.dump({"site": site, "token": token, "printer_ip": ip or None}, f, indent=2)
PY
chmod 600 "$CONFIG_PATH"

cat > "$UNIT_PATH" <<'UNIT'
[Unit]
Description=Greenway Label Printer Agent (Brother QL over Wi-Fi)
Documentation=https://github.com/mblyman89/GREENWAY-WEBSITE/blob/main/docs/brother-label-printing.md
Wants=network-online.target
After=network-online.target
# Never stop restarting (systemd's default gives up after 5 quick failures).
StartLimitIntervalSec=0
StartLimitBurst=0

[Service]
Type=simple
ExecStart=/usr/local/bin/greenway-label-printer run
Restart=always
RestartSec=5
User=root
WorkingDirectory=/var/lib/greenway-label-printer
StandardOutput=journal
StandardError=journal
SyslogIdentifier=greenway-label-printer
TimeoutStopSec=20
NoNewPrivileges=yes
ProtectSystem=full
ProtectHome=yes
PrivateTmp=yes
PrivateDevices=yes
ReadWritePaths=/var/lib/greenway-label-printer /etc/greenway-label-printer
MemoryMax=192M

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable --now "$SERVICE" >/dev/null 2>&1 || true
systemctl restart "$SERVICE"
ok "Service installed and started"

step "Looking at the Brother"
if [ -n "$PRINTER_IP" ]; then
  "$BIN_PATH" status --ip "$PRINTER_IP" || warn "Couldn't reach the Brother at $PRINTER_IP yet. That's fine if it's at the shop."
else
  warn "No printer IP given. Type it in Equipment -> Label Printer, or the Pi will look for the Brother by itself."
fi

echo ""
echo "${GREEN}${BOLD}Done.${RESET} The label printer agent is running and starts by itself after every reboot."
echo "  Watch it:     journalctl -u $SERVICE -f"
echo "  Printer:      sudo $BIN_PATH status    (or: sudo $BIN_PATH find)"
echo "  Upgrade:      run this same command again"
echo "  Remove:       ... | sudo bash -s -- --uninstall"
echo "Then open Label Studio in the back office and press 'Test label'."
