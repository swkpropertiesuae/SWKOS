#!/usr/bin/env bash
# Runs every suite, each against a freshly started server and an empty data directory.
# PostgreSQL: set TEST_PG_ADMIN_URL (e.g. postgresql://postgres@127.0.0.1:5432/postgres) and each suite also gets its own fresh database.
set -euo pipefail
cd "$(dirname "$0")/.."
export WA_GRAPH_URL=http://localhost:9099/graph RESEND_API_URL=http://localhost:9099/resend R2_ENDPOINT=http://localhost:9099/r2 SWK_ALLOW_LOCAL_TEST_ENDPOINTS=true PORT=8080 HOST=127.0.0.1 BASE_URL=http://127.0.0.1:8080
# The older suites expect an empty production workspace and the fictional demo workspace; the starter-data suite runs with the shipped defaults.
export DEMO_ENABLED=true STARTER_DATA=false OFFPLAN_LAUNCHES=false
CHROME_PATH="${CHROME_PATH:-$(command -v google-chrome || command -v chromium || command -v chromium-browser || true)}"; export CHROME_PATH
fail=0
free_port() { (command -v fuser >/dev/null && fuser -k 8080/tcp >/dev/null 2>&1) || true; sleep 1; if curl -sf localhost:8080/api/health >/dev/null; then echo "port 8080 is busy; stop the other server first" >&2; exit 2; fi; }
for suite in ${TEST_SUITES:-uae-rules uae-regulatory client-contact company-documents demo-dates pgbridge auth-security auth-login-recovery security-hardening rbac-zero-leak crm-vault.test schema-017 ocr field-gps field-live-location dubai-time sip-vault pbx-inside-vault omni-router mobile-auth-sse mobile-native-v1 livekit-calls push-chat-live inside-live-delivery app-update-status uae-search friendly-errors utilities-search zero-leak-superapp executive-os-restructure email calendar realtime smoke phase2 compliance sweep field-sync-import enterprise-controls workflow-api work-api enterprise-module-api enterprise-master-spec ai-controls ai-connection ai-failover-stress sip-turn-hardening qr-attendance-lockdown check-in voice workflow-controls invoice-engine studio starter-data access-control growth project-launch-media offplan-launches uae-projects-catalog shabib-workspace premium-suite customise-ui task-followups dld-import owner-home-layout legal-controls owner-customisation commission-split inside-desk-academy inventory-read inventory-lists storage-aws dubizzle-units website-publish open-data access-matrix partner-portal qr-desk-signin staff-workflow daily-work day-plan my-team role-visibility building-nocs staff-desk uploads staff-sheets client-leak telemarketing button-guide enquiries team-activity brand-kit trending launch-pages secondary offplan-showcase-unit offplan-showcase-seed offplan-showcase offplan-standalone-export statement-read hr-letters-and-statement maps-live betterway-parity rex-haseeb-hierarchy social-media user-documents-mobile-sync whatsapp-baileys-schema whatsapp-baileys-engine whatsapp-baileys-routing whatsapp-owner-briefings whatsapp-baileys}; do
  free_port
  dir="$(mktemp -d)"; export DATA_DIR="$dir"
  if [ -n "${TEST_PG_ADMIN_URL:-}" ]; then
    db="swk_test_${suite//[-.]/_}"; psql "$TEST_PG_ADMIN_URL" -qc "drop database if exists $db" -c "create database $db"
    export DATABASE_URL="${TEST_PG_ADMIN_URL%/*}/$db"
  fi
  case "$suite" in
    security-hardening)
      echo "=== $suite (domain) ==="
      if ! env -u SWK_ALLOW_LOCAL_TEST_ENDPOINTS node --import tsx "tests/$suite.ts"; then fail=1; fi
      rm -rf "$dir"
      continue
      ;;
    client-contact|company-documents|demo-dates|pgbridge|auth-security|auth-login-recovery|rbac-zero-leak|crm-vault.test|schema-017|ocr|field-gps|field-live-location|dubai-time|sip-vault|pbx-inside-vault|omni-router|mobile-auth-sse|mobile-native-v1|livekit-calls|push-chat-live|inside-live-delivery|app-update-status|uae-search|friendly-errors|utilities-search|zero-leak-superapp|executive-os-restructure|email|enterprise-master-spec|ai-controls|ai-connection|ai-failover-stress|sip-turn-hardening|qr-attendance-lockdown|check-in|voice|workflow-controls|project-launch-media|offplan-launches|uae-projects-catalog|shabib-workspace|premium-suite|customise-ui|task-followups|dld-import|owner-home-layout|legal-controls|commission-split|inside-desk-academy|inventory-read|inventory-lists|storage-aws|dubizzle-units|website-publish|open-data|access-matrix|partner-portal|qr-desk-signin|staff-workflow|daily-work|day-plan|my-team|role-visibility|building-nocs|staff-desk|uploads|staff-sheets|client-leak|telemarketing|button-guide|enquiries|team-activity|brand-kit|trending|launch-pages|secondary|offplan-showcase-unit|offplan-showcase-seed|offplan-showcase|offplan-standalone-export|statement-read|hr-letters-and-statement|maps-live|betterway-parity|rex-haseeb-hierarchy|social-media|user-documents-mobile-sync|whatsapp-baileys-schema|whatsapp-baileys-engine|whatsapp-baileys-routing|whatsapp-owner-briefings|whatsapp-baileys)
      echo "=== $suite (domain) ==="
      if ! node --import tsx "tests/$suite.ts"; then fail=1;
      elif [ "$suite" = workflow-controls ]; then
        # Reopen the same fixture in a separate process to prove persistence.
        if ! node --import tsx tests/workflow-controls.ts resume; then fail=1; fi
      fi
      rm -rf "$dir"
      continue
      ;;
  esac
  if [ "$suite" = starter-data ]; then export DEMO_ENABLED=false STARTER_DATA=true; else export DEMO_ENABLED=true STARTER_DATA=false; fi
  node dist/server/index.mjs > "$dir/server.log" 2>&1 & pid=$!
  for i in $(seq 1 60); do
    if ! kill -0 "$pid" 2>/dev/null; then echo "server exited early for $suite" >&2; tail -40 "$dir/server.log"; break; fi
    curl -sf localhost:8080/api/health >/dev/null && break
    sleep 1
  done
  echo "=== $suite ==="
  if ! node --import tsx "tests/$suite.ts"; then fail=1; tail -40 "$dir/server.log"; fi
  kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true
  rm -rf "$dir"
done
exit $fail
