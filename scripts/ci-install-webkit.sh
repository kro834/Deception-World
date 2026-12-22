#!/usr/bin/env bash
# Playwright invokes apt-get update via sudo. Restrict that one install
# to the runner's signed Ubuntu sources so unrelated vendor feeds cannot
# block the browser matrix. Leave the browser download unprivileged.
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_OS:-}" == Linux ]]
test -s /etc/apt/sources.list.d/ubuntu.sources
(
  sources=$(sudo mktemp /etc/apt/dw-webkit-XXXXXXXX.sources)
  trap 'sudo rm -f -- "$sources"' EXIT
  config=$(sudo mktemp /etc/apt/apt.conf.d/99dw-webkit-XXXXXXXX)
  trap 'sudo rm -f -- "$config" "$sources"' EXIT
  # Keep the runner's suites, components and signing key; only the server
  # changes. The runner names it directly or through a mirror list.
  use_server() {
    if [[ "$1" == runner ]]; then
      cat /etc/apt/sources.list.d/ubuntu.sources
    else
      sed -E 's@(https?://azure\.archive\.ubuntu\.com/ubuntu|mirror\+file:/etc/apt/apt-mirrors\.txt)@https://archive.ubuntu.com/ubuntu@g' \
        /etc/apt/sources.list.d/ubuntu.sources
    fi | sudo tee "$sources" >/dev/null
    printf '%s\n' "Dir::Etc::sourcelist \"$sources\";" \
      'Dir::Etc::sourceparts "-";' \
      'Acquire::http::Timeout "30";' 'Acquire::https::Timeout "30";' \
      'Acquire::Retries "2";' "APT::Get::Download-Only \"$2\";" | sudo tee "$config" >/dev/null
  }
  sudo chmod 644 "$sources"
  # The Azure mirror takes 12 seconds, or can spend tens of minutes without
  # ever failing, while every other shard waits. Only download at first, so a
  # slow server can be left at any point; finished packages are kept.
  server=runner
  for attempt in "runner 180" "archive 600" "runner 900"; do
    read -r server limit <<<"$attempt"
    use_server "$server" true
    echo "Downloading Ubuntu dependencies for WebKit ($server, at most ${limit}s)"
    # As root throughout: the time limit has to be able to stop apt itself.
    if sudo timeout -k 10 "$limit" env "PATH=$PATH" npx --no-install playwright install-deps webkit; then
      break
    fi
    echo "The $server server did not finish in time"
  done
  use_server "$server" false
  echo "Installing Ubuntu dependencies for WebKit"
  npx --no-install playwright install-deps webkit
)
echo "Installing the pinned WebKit browser"
npx --no-install playwright install webkit
