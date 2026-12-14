#!/usr/bin/env bash
# Playwright invokes apt-get update via sudo. Restrict that one install
# to the runner's signed Ubuntu sources so unrelated vendor feeds cannot
# block the browser matrix. Leave the browser download unprivileged.
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_OS:-}" == Linux ]]
test -s /etc/apt/sources.list.d/ubuntu.sources
(
  # Keep the runner's suites, components and signing key. The Azure
  # mirror can spend tens of minutes on a single dependency batch.
  sources=$(sudo mktemp /etc/apt/dw-webkit-XXXXXXXX.sources)
  trap 'sudo rm -f -- "$sources"' EXIT
  config=$(sudo mktemp /etc/apt/apt.conf.d/99dw-webkit-XXXXXXXX)
  trap 'sudo rm -f -- "$config" "$sources"' EXIT
  sed -E 's@https?://azure\.archive\.ubuntu\.com/ubuntu@https://archive.ubuntu.com/ubuntu@g' \
    /etc/apt/sources.list.d/ubuntu.sources | sudo tee "$sources" >/dev/null
  sudo chmod 644 "$sources"
  printf '%s\n' "Dir::Etc::sourcelist \"$sources\";" \
    'Dir::Etc::sourceparts "-";' \
    'Acquire::http::Timeout "30";' 'Acquire::https::Timeout "30";' \
    'Acquire::Retries "2";' | sudo tee "$config" >/dev/null
  echo "Installing Ubuntu dependencies for WebKit"
  npx --no-install playwright install-deps webkit
)
echo "Installing the pinned WebKit browser"
npx --no-install playwright install webkit
