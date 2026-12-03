#!/usr/bin/env bash
# WAF tests: legitimate traffic must pass, attacks must be blocked.
# Usage (from the repository root): make waf-test
#   make waf-test starts the WAF alone in front of whoami in a separate Compose project (waftest),
#   pauses the full stack's WAF during the test, then restarts it.
#   Do not run "docker compose up -d" in cybersecurity/ while the full stack is
#   running: Compose would recreate its network (fixed subnet) and break nginx.
# Requirements: python3 and openssl installed.
set -u

HOST="${WAF_HOST:-localhost}"
HTTPS_PORT="${WAF_HTTPS_PORT:-8443}"
HTTP_PORT="${WAF_HTTP_PORT:-8080}"
BASE="https://${HOST}:${HTTPS_PORT}"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
COMPOSE_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
CERT="$COMPOSE_DIR/waf/certs/server.crt"
pass=0
fail=0

ok() { printf 'PASS  %-48s -> %s\n' "$1" "$2"; pass=$((pass + 1)); }
ko() { printf 'FAIL  %-48s -> %s\n' "$1" "$2"; fail=$((fail + 1)); }

# check <name> <expected code (regex)> <curl arguments...>
# -k: the certificate is self-signed in development.
check() {
  local name="$1" expected="$2" code re
  shift 2
  code=$(curl -sk -o /dev/null -w '%{http_code}' --max-time 10 "$@")
  re="^(${expected})\$"
  if [[ "$code" =~ $re ]]; then ok "$name" "$code"; else ko "$name" "$code (expected: $expected)"; fi
}

# info <name> <curl arguments...>: prints the code without counting the test.
info() {
  local name="$1" code
  shift
  code=$(curl -sk -o /dev/null -w '%{http_code}' --max-time 10 "$@")
  printf 'INFO  %-48s -> %s\n' "$name" "$code"
}

echo "== Waiting for the WAF =="
ready=0
for _ in $(seq 1 30); do
  code=$(curl -sk -o /dev/null -w '%{http_code}' --max-time 3 "$BASE/")
  if [ "$code" = "200" ]; then ready=1; break; fi
  sleep 2
done
if [ "$ready" -ne 1 ]; then
  echo "The WAF does not answer on $BASE: run docker compose up -d first"
  exit 2
fi
echo "WAF ready."

echo "== A. Legitimate traffic (expected: 200) =="
check "GET /" 200 "$BASE/"
check "GET with normal parameters" 200 -G "$BASE/api/tickets" --data-urlencode "page=2" --data-urlencode "sort=desc"
check "POST JSON (scratch a ticket)" 200 -X POST -H 'Content-Type: application/json' \
  -d '{"ticketId":"abc123","cell":4}' "$BASE/api/tickets/scratch"
check "PUT /" 200 -X PUT "$BASE/"
check "DELETE /api/tickets/1" 200 -X DELETE "$BASE/api/tickets/1"
check "POST JSON with apostrophe" 200 -X POST -H 'Content-Type: application/json' \
  -d "{\"name\":\"l'été de Théo\"}" "$BASE/api/test"

echo "== B. Attacks (expected: 403) =="
check "SQLi: tautology" 403 -G "$BASE/" --data-urlencode "id=1' OR '1'='1"
check "SQLi: UNION SELECT" 403 -G "$BASE/" --data-urlencode "id=1 UNION SELECT username,password FROM users--"
check "XSS: script tag" 403 -G "$BASE/" --data-urlencode "q=<script>alert(1)</script>"
check "Path traversal" 403 -G "$BASE/" --data-urlencode "file=../../../../etc/passwd"
check "Command injection" 403 -G "$BASE/" --data-urlencode "cmd=;cat /etc/passwd"
check "Scanner User-Agent (sqlmap)" 403 -A "sqlmap/1.7" "$BASE/"
check "PROPFIND method (rule 911100)" 403 -X PROPFIND "$BASE/"
check "TRACE method (refused by nginx: 405)" "403|405" -X TRACE "$BASE/"

echo "== C. Local rule 10001 and sensitive files =="
check "/.env" 403 "$BASE/.env"
check "/.env.local" 403 "$BASE/.env.local"
check "/.git/config" 403 "$BASE/.git/config"
check "/.ENV (case)" 403 "$BASE/.ENV"
check "/.gitignore (CRS rule 930130)" 403 "$BASE/.gitignore"
check "/.well-known/test must pass" 200 "$BASE/.well-known/test"
check "/.github/test must pass" 200 "$BASE/.github/test"

echo "== D. Transport =="
if curl -s -o /dev/null --max-time 3 "http://${HOST}:${HTTP_PORT}/"; then
  ko "Plain HTTP port closed" "port ${HTTP_PORT} answers"
else
  ok "Plain HTTP port closed" "connection refused"
fi
if openssl s_client -connect "${HOST}:${HTTPS_PORT}" -tls1_3 </dev/null 2>&1 | grep -q "TLSv1.3, Cipher is TLS"; then
  ok "TLS 1.3 accepted" "negotiated"
else
  ko "TLS 1.3 accepted" "negotiation failed"
fi
check "TLS 1.2 accepted" 200 --tlsv1.2 --tls-max 1.2 "$BASE/"
if [ -f "$CERT" ]; then
  served=$(openssl s_client -connect "${HOST}:${HTTPS_PORT}" -servername "$HOST" </dev/null 2>/dev/null | openssl x509 -noout -fingerprint -sha256)
  mine=$(openssl x509 -in "$CERT" -noout -fingerprint -sha256)
  if [ -n "$served" ] && [ "$served" = "$mine" ]; then
    ok "Served certificate is the one in waf/certs" "fingerprints match"
  else
    ko "Served certificate is the one in waf/certs" "fingerprints differ"
  fi
else
  ko "Certificate waf/certs/server.crt present" "not found"
fi

echo "== E. Audit log =="
marker="audit${RANDOM}${RANDOM}"
curl -sk -o /dev/null -X POST "$BASE/login?t=${marker}" -d "password=FAUXSECRET123&id=1' OR '1'='1"
sleep 1
entry=$(docker compose -f "$COMPOSE_DIR/docker-compose.yml" logs --no-log-prefix nginx 2>/dev/null \
  | grep '^{"transaction"' | grep "$marker" | tail -1)
if [ -z "$entry" ]; then
  ko "Audit entry found" "not found"
else
  ok "Audit entry found" "yes"
  keys=$(printf '%s' "$entry" | python3 -c 'import sys,json; d=json.load(sys.stdin)["transaction"]; print(" ".join(d.get("response", {})))')
  case " $keys " in
    *" body "*) ko "No response body in the audit log" "body present" ;;
    *) ok "No response body in the audit log" "keys: $keys" ;;
  esac
  nrules=$(printf '%s' "$entry" | python3 -c 'import sys,json; d=json.load(sys.stdin)["transaction"]; print(len(d.get("messages", [])))')
  if [ "$nrules" -gt 0 ]; then
    ok "Triggered rules visible in the audit log" "$nrules rules"
  else
    ko "Triggered rules visible in the audit log" "none"
  fi
  leak=$(printf '%s' "$entry" | grep -o 'FAUXSECRET123' | wc -l | tr -d ' ')
  echo "INFO  Known limitation: FAUXSECRET123 appears ${leak} times in the audit log (data and match fields)"
fi

echo "== F. Known false positives at paranoia level 2 (informational, not counted) =="
for msg in "I want to select a ticket from the list" "ok -- see you; bye" "1 OR 2 winners"; do
  info "POST chat: ${msg}" -X POST -H 'Content-Type: application/json' -d "{\"msg\":\"${msg}\"}" "$BASE/api/chat"
done

echo
echo "Result: ${pass} passed, ${fail} failed"
[ "$fail" -eq 0 ]