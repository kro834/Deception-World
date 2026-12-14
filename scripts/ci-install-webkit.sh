#!/usr/bin/env bash
# Playwright invokes apt-get update via sudo. Restrict that one install
# to the runner's signed Ubuntu sources so unrelated vendor feeds cannot
# block the browser matrix. Leave the browser download unprivileged.
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_OS:-}" == Linux ]]
test -s /etc/apt/sources.list.d/ubuntu.sources
(
  config=$(sudo mktemp /etc/apt/apt.conf.d/99dw-webkit-XXXXXXXX)
  trap 'sudo rm -f -- "$config"' EXIT
  printf '%s\n' 'Dir::Etc::sourcelist "sources.list.d/ubuntu.sources";' \
    'Dir::Etc::sourceparts "-";' \
    'Acquire::http::Timeout "30";' 'Acquire::https::Timeout "30";' \
    'Acquire::Retries "2";' | sudo tee "$config" >/dev/null
  echo "Installing Ubuntu dependencies for WebKit"
  npx --no-install playwright install-deps webkit
)
echo "Installing the pinned WebKit browser"
npx --no-install playwright install webkit
