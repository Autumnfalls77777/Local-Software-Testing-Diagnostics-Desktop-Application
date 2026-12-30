#!/usr/bin/env bash
set -eu
cd -- "$(dirname -- "$0")"
umask 077
export PATH="$HOME/.cargo/bin:$PWD/.venv/bin:$PATH"
export XDG_CACHE_HOME="$PWD/.local/cache" XDG_DATA_HOME="$PWD/.local/data" XDG_CONFIG_HOME="$PWD/.local/config"
export PLAYWRIGHT_BROWSERS_PATH="$PWD/.local/browsers"
if [[ ! -x src-tauri/target/release/runtime/bin/python3.13 && -x .venv/bin/python && -z ${PULSEBENCH_PYTHON:-} ]]; then
  export PULSEBENCH_PYTHON="$PWD/.venv/bin/python"
fi
if [[ ! -x src-tauri/target/release/pulsebench ]]; then
  echo "Build first with npm run tauri -- build --no-bundle" >&2
  exit 1
fi
exec src-tauri/target/release/pulsebench "$@"
