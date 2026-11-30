#!/bin/bash
# ChromaPast one-command starter for macOS.
# Double-click in Finder (right-click -> Open on first run) or:  ./start.command
set -e
cd "$(dirname "$0")"

BACKEND_PORT=3001
FRONTEND_PORT=5173
MODELS_DIR="backend/models"

echo "=== ChromaPast starter (macOS) ==="

# --- 0) Node.js >= 18 (Vite + tsx need it) ---
pick_node() {
  local best_bin="" best_major=0
  local cands=()
  command -v node >/dev/null && cands+=("$(command -v node)")
  for d in "$HOME/.nvm/versions/node"/v*/bin/node; do
    [ -x "$d" ] && cands+=("$d")
  done
  local b m
  for b in "${cands[@]}"; do
    m=$("$b" -p "process.versions.node.split('.')[0]" 2>/dev/null || echo 0)
    if [ "$m" -ge 18 ] && [ "$m" -gt "$best_major" ]; then
      best_major="$m"; best_bin="$b"
    fi
  done
  echo "$best_bin"
}
BEST_NODE=$(pick_node)
if [ -z "$BEST_NODE" ]; then
  echo "❌ Χρειάζεσαι Node.js 18+ / You need Node.js 18+ (found: $(node -v 2>/dev/null || echo none))."
  echo "   Install: https://nodejs.org  (or: nvm install 22 && nvm alias default 22)"
  exit 1
fi
export PATH="$(dirname "$BEST_NODE"):$PATH"
echo "   ✓ Node $($BEST_NODE -v) ($BEST_NODE)"
export PATH="$PATH:$HOME/.local/bin"
command -v uv >/dev/null || { echo "❌ Χρειάζεσαι uv / Install uv: https://docs.astral.sh/uv/getting-started/installation/"; exit 1; }

fsize() { stat -f%z "$1" 2>/dev/null || echo 0; }

# 1) Python deps (torch + opencv/numpy). NOTE macOS: torch comes from PyPI (CPU/MPS build).
echo "→ [1/4] Python deps (torch, opencv, numpy)…"
export COLORIZE_PYTHON="$PWD/backend/.venv/bin/python3"
if [ ! -x "$COLORIZE_PYTHON" ]; then
  echo "   Δημιουργία virtual environment / Creating virtual environment…"
  uv venv --allow-existing backend/.venv
fi
if "$COLORIZE_PYTHON" -c "import torch" 2>/dev/null; then
  echo "   ✓ torch $("$COLORIZE_PYTHON" -c "import torch; print(torch.__version__)") ήδη εγκατεστημένο / already installed"
else
  echo "   ⬇️  Εγκατάσταση torch (~200MB) / Installing torch…"
  uv pip install --python "$COLORIZE_PYTHON" torch
fi
if "$COLORIZE_PYTHON" -c "import cv2, numpy" 2>/dev/null; then
  echo "   ✓ cv2+numpy ήδη εγκατεστημένα / already installed"
else
  uv pip install --python "$COLORIZE_PYTHON" -r backend/requirements.txt
fi

# 2) AI μοντέλα / models: DDColor full (~912MB) + ECCV16 ONNX fallback (~129MB)
echo "→ [2/4] Έλεγχος AI μοντέλων / Checking models στο $MODELS_DIR…"
mkdir -p "$MODELS_DIR"
dl() { # dl url dest min_bytes
  local url="$1" dest="$2" min="${3:-1000}"
  if [ -f "$dest" ] && [ "$(fsize "$dest")" -ge "$min" ]; then
    echo "   ✓ $(basename "$dest") υπάρχει/exists ($(du -h "$dest" | cut -f1))"
    return 0
  fi
  rm -f "$dest"
  echo "   ⬇️  Κατέβασμα/Downloading $(basename "$dest")…"
  if curl -fL --progress-bar -o "$dest" "$url"; then
    if [ "$(fsize "$dest")" -ge "$min" ]; then
      echo "   ✓ $(basename "$dest") OK"
      return 0
    fi
    echo "   ⚠️  Κατέβηκε χαλασμένο αρχείο, το σβήνω. / Corrupt file, deleting."
    rm -f "$dest"
  else
    echo "   ⚠️  Αποτυχία λήψης / Download failed: $url"
  fi
  return 1
}
dl "https://huggingface.co/piddnad/ddcolor_modelscope/resolve/main/pytorch_model.bin" \
   "$MODELS_DIR/ddcolor.pt" 800000000 \
|| echo "   ⚠️  Δεν κατέβηκε το ddcolor.pt — θα χρησιμοποιηθεί το ελαφρύ ECCV16 fallback. / DDColor missing — ECCV16 fallback will be used."
dl "https://storage.googleapis.com/ailia-models/colorization/colorizer.onnx" \
   "$MODELS_DIR/colorizer.onnx" 100000000 \
|| echo "   ⚠️  Δεν κατέβηκε το colorizer.onnx. / colorizer.onnx missing."

# 3) npm deps
echo "→ [3/4] npm install (backend + frontend)…"
(cd backend && npm install --no-audit --no-fund)
(cd frontend && npm install --no-audit --no-fund)

# 4) start both
echo "→ [4/4] Εκκίνηση / Starting…"
cleanup() {
  echo ""
  echo "🛑 Σταμάτημα / Stopping…"
  [ -z "$PID_BACKEND" ] || kill "$PID_BACKEND" 2>/dev/null || true
  [ -z "$PID_FRONTEND" ] || kill "$PID_FRONTEND" 2>/dev/null || true
}
PID_BACKEND=""
PID_FRONTEND=""
trap cleanup EXIT
trap 'exit 130' SIGINT SIGTERM

(cd backend && PORT=$BACKEND_PORT MODELS_DIR=./models npm run dev > /tmp/chromapast_backend.log 2>&1) &
PID_BACKEND=$!

echo "   …περιμένω backend / waiting for backend (log: /tmp/chromapast_backend.log)"
READY=0
for ((i = 1; i <= 40; i++)); do
  if ! kill -0 $PID_BACKEND 2>/dev/null; then
    echo "❌ Το backend τερμάτισε! / Backend died! Δες το log / See log:"
    tail -30 /tmp/chromapast_backend.log || true
    exit 1
  fi
  if curl -sf "http://localhost:$BACKEND_PORT/api/health" >/dev/null 2>&1; then READY=1; break; fi
  sleep 2
done
if [ "$READY" -ne 1 ]; then
  echo "❌ Το backend δεν απάντησε / Backend not responding. Log:"
  tail -30 /tmp/chromapast_backend.log || true
  exit 1
fi
echo "   ✓ Backend OK: $(curl -s http://localhost:$BACKEND_PORT/api/health)"

echo ""
echo "   🖼️  Frontend: δες τη διεύθυνση του Vite / see the URL printed by Vite"
echo "   ⚙️  Backend:  http://localhost:$BACKEND_PORT/api/health"
echo "   📋 Ctrl+V μια ασπρόμαυρη εικόνα / Paste a B&W image (EN/ΕΛ button switches language)!"
echo "   (πάτα Ctrl+C για τερματισμό / Ctrl+C to stop)"
echo ""
(cd frontend && npm run dev -- --port "$FRONTEND_PORT") &
PID_FRONTEND=$!
wait "$PID_FRONTEND"
