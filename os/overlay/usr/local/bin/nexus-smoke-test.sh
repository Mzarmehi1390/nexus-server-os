#!/bin/bash
# NEXUS boot smoke test: checks API health, agent service and dashboard with curl.
set -u
LOG_FILE="/var/log/nexus/smoke-test.log"
mkdir -p /var/log/nexus 2>/dev/null || true
: > "$LOG_FILE" 2>/dev/null || true

say() {
  echo "$*" | tee -a "$LOG_FILE" >/dev/null 2>&1 || true
  echo "$*"
}

wait_for() {
  local timeout="$1"; shift
  local deadline=$(( $(date +%s) + timeout ))
  while [ "$(date +%s)" -lt "$deadline" ]; do
    if "$@" >/dev/null 2>&1; then return 0; fi
    sleep 2
  done
  "$@" >/dev/null 2>&1
}

api_ready() {
  curl -fsS --max-time 5 http://127.0.0.1:8443/health 2>/dev/null | grep -q '"status":"ok"'
}

agent_ready() {
  systemctl is-active --quiet nexus-agent && \
    curl -fsS --max-time 5 http://127.0.0.1:9443/health 2>/dev/null | grep -q '"status":"ok"'
}

nginx_ready() {
  curl -kfsS --max-time 5 https://127.0.0.1/ >/dev/null 2>&1
}

RESULT=0

say "NEXUS-SMOKE starting"

# Wait for first-boot setup to create secrets, database, TLS and services.
firstboot_done() {
  test -f /var/lib/nexus/.firstboot-done && return 0
  # Stop waiting if firstboot has already exited without marking done.
  ! systemctl is-active --quiet nexus-firstboot && [ -f /var/log/nexus/firstboot.log ] &&
    grep -q 'NEXUS-FIRSTBOOT complete\|NEXUS-FIRSTBOOT done' /var/log/nexus/firstboot.log
}
if [ ! -f /var/lib/nexus/.firstboot-done ]; then
  say "NEXUS-SMOKE waiting for firstboot-done"
  if ! wait_for 300 firstboot_done; then
    FB_TAIL=$(tail -n 3 /var/log/nexus/firstboot.log 2>/dev/null | tr '\n' ' ' | cut -c1-300)
    say "NEXUS-SMOKE WARN: firstboot-done not found (${FB_TAIL:-no firstboot log})"
  fi
fi

# 1. API health (direct port 8443).
say "NEXUS-SMOKE checking api_health"
if wait_for 120 api_ready; then
  API_BODY=$(curl -fsS --max-time 5 http://127.0.0.1:8443/health 2>/dev/null)
  say "NEXUS-SMOKE api_health: PASS $API_BODY"
else
  API_STATE=$(systemctl is-active nexus-api 2>/dev/null || true)
  API_ERR=$(curl -sS --max-time 5 http://127.0.0.1:8443/health 2>&1 | tr '\n' ' ' | cut -c1-200)
  say "NEXUS-SMOKE api_health: FAIL state=${API_STATE:-unknown} ${API_ERR:-no response}"
  RESULT=1
fi

# 2. Agent service and health endpoint (port 9443).
say "NEXUS-SMOKE checking agent_service"
if wait_for 90 agent_ready; then
  AGENT_STATE=$(systemctl is-active nexus-agent 2>/dev/null || true)
  AGENT_BODY=$(curl -fsS --max-time 5 http://127.0.0.1:9443/health 2>/dev/null)
  say "NEXUS-SMOKE agent_service: PASS state=${AGENT_STATE:-unknown} $AGENT_BODY"
else
  AGENT_STATE=$(systemctl is-active nexus-agent 2>/dev/null || true)
  AGENT_ERR=$(curl -sS --max-time 5 http://127.0.0.1:9443/health 2>&1 | tr '\n' ' ' | cut -c1-200)
  say "NEXUS-SMOKE agent_service: FAIL state=${AGENT_STATE:-unknown} ${AGENT_ERR:-no response}"
  RESULT=1
fi

# 3. Dashboard page through nginx TLS (port 443).
say "NEXUS-SMOKE checking dashboard"
if wait_for 90 nginx_ready; then
  DASH_CODE=$(curl -k -sS --max-time 5 -o /tmp/nexus-dashboard.html -w '%{http_code}' https://127.0.0.1/ 2>/dev/null || true)
  if grep -q 'NEXUS SERVER OS' /tmp/nexus-dashboard.html 2>/dev/null && \
     grep -q 'id="root"' /tmp/nexus-dashboard.html 2>/dev/null; then
    say "NEXUS-SMOKE dashboard: PASS http=${DASH_CODE:-000}"
  else
    say "NEXUS-SMOKE dashboard: FAIL http=${DASH_CODE:-000} (dashboard HTML markers missing)"
    RESULT=1
  fi
else
  DASH_ERR=$(curl -k -sS --max-time 5 https://127.0.0.1/ 2>&1 | tr '\n' ' ' | cut -c1-200)
  say "NEXUS-SMOKE dashboard: FAIL ${DASH_ERR:-no response}"
  RESULT=1
fi

rm -f /tmp/nexus-dashboard.html 2>/dev/null || true

if [ "$RESULT" = "0" ]; then
  say "NEXUS-SMOKE-RESULT: PASS"
else
  say "NEXUS-SMOKE-RESULT: FAIL"
fi
exit "$RESULT"
