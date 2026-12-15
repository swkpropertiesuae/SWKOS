#!/usr/bin/env bash
# Turnkey Ubuntu 24.04 setup for SWK OS on AWS EC2 or AWS Lightsail.
# Usage:
#   chmod +x deploy/aws/setup-ubuntu.sh
#   ./deploy/aws/setup-ubuntu.sh [--local-db | --managed-db]
set -euo pipefail

MODE="${1:---local-db}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "==> 1. Installing Docker Engine, Compose plugin, AWS CLI & firewall..."
sudo apt-get update -y
sudo apt-get install -y ca-certificates curl gnupg ufw unattended-upgrades
if ! command -v docker >/dev/null 2>&1; then
  curl -fsSL https://get.docker.com | sudo sh
  sudo usermod -aG docker "$USER" || true
fi
sudo apt-get install -y docker-compose-plugin || true

echo "==> 2. Configuring 2 GB swap (prevents OOM during builds & PDF rendering on 2 GB instances)..."
if [ ! -f /swapfile ]; then
  sudo fallocate -l 2G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile
  sudo swapon /swapfile
  echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
fi

echo "==> 3. Configuring UFW firewall (SSH 22, HTTP 80, HTTPS 443 only)..."
sudo ufw allow 22/tcp
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw allow 443/udp
sudo ufw --force enable

echo "==> 4. Downloading official AWS RDS & Lightsail PostgreSQL TLS CA bundle..."
mkdir -p "$SCRIPT_DIR/certs" "$SCRIPT_DIR/backups"
curl -fsSL "https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem" \
  -o "$SCRIPT_DIR/certs/aws-rds-global-bundle.pem"
chmod 644 "$SCRIPT_DIR/certs/aws-rds-global-bundle.pem"

echo "==> 5. Checking deploy/aws/.env..."
if [ ! -f "$SCRIPT_DIR/.env" ]; then
  cp "$SCRIPT_DIR/.env.aws.example" "$SCRIPT_DIR/.env"
  chmod 600 "$SCRIPT_DIR/.env"
  PG_PASS="$(openssl rand -base64 24 | tr -dc 'A-Za-z0-9' | head -c 28)"
  sed -i "s/CHANGE_ME_STRONG_PG_PASSWORD/${PG_PASS}/g" "$SCRIPT_DIR/.env"
  echo ""
  echo "CREATED: $SCRIPT_DIR/.env (with a strong random POSTGRES_PASSWORD)."
  echo "IMPORTANT: Edit $SCRIPT_DIR/.env to set DOMAIN, OWNER_PASSWORD, ADMIN_PASSWORD, and (if using RDS/Lightsail DB) DATABASE_URL."
  echo "Then re-run:  $0 $MODE"
  exit 0
fi

if grep -q "CHANGE_ME_" "$SCRIPT_DIR/.env"; then
  echo "ERROR: Please replace all CHANGE_ME_* placeholders in $SCRIPT_DIR/.env before launching."
  exit 1
fi

echo "==> 6. Building and starting SWK OS production stack ($MODE)..."
cd "$SCRIPT_DIR"
if [ "$MODE" = "--managed-db" ]; then
  sudo docker compose --env-file .env up -d --build
else
  sudo docker compose --profile local-db --env-file .env up -d --build
fi

echo "==> 7. Waiting for SWK OS health check..."
for i in $(seq 1 30); do
  if sudo docker compose exec -T swkos node -e "fetch('http://127.0.0.1:8080/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" >/dev/null 2>&1; then
    echo "✅ SWK OS is LIVE and healthy!"
    sudo docker compose ps
    exit 0
  fi
  sleep 2
done

echo "WARNING: Health check did not pass within 60s. Inspect logs with: sudo docker compose logs -f swkos"
exit 1
