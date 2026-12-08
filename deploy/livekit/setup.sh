#!/usr/bin/env bash
set -euo pipefail

# Self-hosted LiveKit SFU + Embedded TURN/TLS setup for SWK OS (Mobile & Web real calling)
# Usage: ./setup.sh calls.swkpropertiesuae.com turn.swkpropertiesuae.com

CALL_DOMAIN="${1:-}"
TURN_DOMAIN="${2:-}"

if [[ -z "$CALL_DOMAIN" || -z "$TURN_DOMAIN" ]]; then
  echo "Usage: $0 <livekit-domain> <turn-domain>"
  echo "Example: $0 calls.swkpropertiesuae.com turn.swkpropertiesuae.com"
  exit 1
fi

API_KEY="APISWK$(openssl rand -hex 6)"
API_SECRET="$(openssl rand -hex 24)"

cat > livekit.yaml <<EOF
port: 7880
rtc:
  tcp_port: 7881
  port_range_start: 50000
  port_range_end: 60000
  use_external_ip: true
  enable_loopback_candidate: false
redis:
  address: 127.0.0.1:6379
turn:
  enabled: true
  domain: ${TURN_DOMAIN}
  tls_port: 5349
  udp_port: 3478
  external_tls: true
keys:
  ${API_KEY}: ${API_SECRET}
logging:
  level: info
EOF

cat > caddy.yaml <<EOF
logging:
  logs:
    default:
      level: INFO
storage:
  module: file_system
  root: /data
apps:
  tls:
    certificates:
      automate:
        - ${CALL_DOMAIN}
        - ${TURN_DOMAIN}
  layer4:
    servers:
      main:
        listen: [":443"]
        routes:
          - match:
              - tls:
                  sni:
                    - "${TURN_DOMAIN}"
            handle:
              - handler: tls
              - handler: proxy
                upstreams:
                  - dial: ["127.0.0.1:5349"]
          - match:
              - tls:
                  sni:
                    - "${CALL_DOMAIN}"
            handle:
              - handler: tls
                connection_policies:
                  - alpn: ["http/1.1"]
              - handler: proxy
                upstreams:
                  - dial: ["127.0.0.1:7880"]
EOF

cat > docker-compose.yml <<'EOF'
services:
  caddy:
    image: livekit/caddyl4:latest
    command: run --config /etc/caddy.yaml --adapter yaml
    restart: unless-stopped
    network_mode: host
    volumes:
      - ./caddy.yaml:/etc/caddy.yaml:ro
      - ./caddy_data:/data

  livekit:
    image: livekit/livekit-server:latest
    command: --config /etc/livekit.yaml
    restart: unless-stopped
    network_mode: host
    volumes:
      - ./livekit.yaml:/etc/livekit.yaml:ro

  redis:
    image: redis:7-alpine
    command: redis-server --bind 127.0.0.1 --save ""
    restart: unless-stopped
    network_mode: host
EOF

chmod 600 livekit.yaml

echo ""
echo "LiveKit configuration generated in $(pwd)."
echo "Start the server with: docker compose up -d"
echo ""
echo "Paste these three values into SWK OS (Admin -> Integrations -> LiveKit)"
echo "OR set them in your server environment / AWS Secrets Manager:"
echo ""
echo "  LIVEKIT_URL=wss://${CALL_DOMAIN}"
echo "  LIVEKIT_API_KEY=${API_KEY}"
echo "  LIVEKIT_API_SECRET=${API_SECRET}"
echo ""
