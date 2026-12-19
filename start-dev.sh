#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")"
command -v node >/dev/null || { echo 'Install Node.js first.' >&2; exit 1; }
for directory in . frontend backend; do
  [[ -d "$directory/node_modules" ]] || { echo "Run npm install in $directory first." >&2; exit 1; }
done
[[ -f backend/.env ]] || { echo 'Configure backend/.env first.' >&2; exit 1; }

pids=()
cleanup() {
  trap - EXIT
  for pid in "${pids[@]}"; do kill "$pid" 2>/dev/null || true; done
  wait 2>/dev/null || true
}
trap cleanup EXIT
trap 'exit 130' INT TERM

(cd backend && export PORT=3001 && exec node --env-file-if-exists=.env dev.js) &
pids+=("$!")
(cd frontend && exec node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5175 --strictPort) &
pids+=("$!")
node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5173 --strictPort &
pids+=("$!")

printf '\nWebsite:    http://127.0.0.1:5173\nOperations: http://127.0.0.1:5175/operations/\nBackend:    http://127.0.0.1:3001/api/health\n\nKeep Ollama running for AI chat. Speech service is started separately.\nPress Ctrl+C to stop these services.\n'

# Stop the remaining services if any one exits (for example, a port is occupied).
while true; do
  for pid in "${pids[@]}"; do
    if ! kill -0 "$pid" 2>/dev/null; then
      echo 'A service exited. Stopping the other services.' >&2
      exit 1
    fi
  done
  sleep 1
done
