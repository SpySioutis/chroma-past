#!/bin/bash
# ChromaPast — one-command starter (frontend + backend)
# Τρέξε:  ./start.sh
set -e
cd "$(dirname "$0")"

BACKEND_PORT=3001
FRONTEND_PORT=5173
MODELS_DIR="backend/models"

echo "=== ChromaPast starter ==="

# --- 0) Node.js >= 18 (vite + tsx το απαιτούν) ---
pick_node() {
  # βρες το νεότερο εγκατεστημένο node >= 18 (nvm dirs + PATH)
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
  echo "❌ Χρειάζεσαι Node.js 18+ (βρέθηκε: $(node -v 2>/dev/null || echo κανένα))."
  echo "   Εγκατάσταση με nvm:"
  echo "     nvm install 22 && nvm alias default 22"
  echo "   https://github.com/nvm-sh/nvm"
  exit 1
fi
export PATH="$(dirname "$BEST_NODE"):$PATH"
echo "   ✓ Node $($BEST_NODE -v) ($BEST_NODE)"
export PATH="$PATH:$HOME/.local/bin"
command -v uv >/dev/null || { echo "❌ Χρειάζεσαι uv: https://docs.astral.sh/uv/getting-started/installation/"; exit 1; }

# 1) Python deps (torch CPU για DDColor + opencv/numpy)
echo "→ [1/4] Python deps (torch CPU, opencv, numpy)…"
export COLORIZE_PYTHON="$PWD/backend/.venv/bin/python3"
if [ ! -x "$COLORIZE_PYTHON" ]; then
  echo "   Δημιουργία Python virtual environment στο backend/.venv…"
  uv venv --allow-existing backend/.venv
fi
if "$COLORIZE_PYTHON" -c "import torch" 2>/dev/null; then
  echo "   ✓ torch $("$COLORIZE_PYTHON" -c "import torch; print(torch.__version__)") ήδη εγκατεστημένο"
else
  echo "   ⬇️  Εγκατάσταση torch (CPU, ~200MB)…"
  uv pip install --python "$COLORIZE_PYTHON" --index-url https://download.pytorch.org/whl/cpu torch
fi
if "$COLORIZE_PYTHON" -c "import cv2, numpy" 2>/dev/null; then
  echo "   ✓ cv2+numpy ήδη εγκατεστημένα"
else
  uv pip install --python "$COLORIZE_PYTHON" -r backend/requirements.txt
fi

# 2) AI μοντέλα: DDColor full (προτεραιότητα, ~912MB) + ECCV16 ONNX fallback (~129MB)
echo "→ [2/4] Έλεγχος AI μοντέλων στο $MODELS_DIR…"
mkdir -p "$MODELS_DIR"
dl() { # dl url dest min_bytes
  local url="$1" dest="$2" min="${3:-1000}"
  if [ -f "$dest" ] && [ "$(stat -c%s "$dest")" -ge "$min" ]; then
    echo "   ✓ $(basename "$dest") υπάρχει ($(du -h "$dest" | cut -f1))"
    return 0
  fi
  rm -f "$dest"
  echo "   ⬇️  Κατέβασμα $(basename "$dest")…"
  if curl -fL --progress-bar -o "$dest" "$url"; then
    if [ "$(stat -c%s "$dest")" -ge "$min" ]; then
      echo "   ✓ $(basename "$dest") OK"
      return 0
    fi
    echo "   ⚠️  Κατέβηκε χαλασμένο αρχείο, το σβήνω."
    rm -f "$dest"
  else
    echo "   ⚠️  Αποτυχία λήψης από $url"
  fi
  return 1
}
dl "https://huggingface.co/piddnad/ddcolor_modelscope/resolve/main/pytorch_model.bin" \
   "$MODELS_DIR/ddcolor.pt" 800000000 \
|| echo "   ⚠️  Δεν κατέβηκε το ddcolor.pt — θα χρησιμοποιηθεί το ελαφρύ ECCV16 fallback."
dl "https://storage.googleapis.com/ailia-models/colorization/colorizer.onnx" \
   "$MODELS_DIR/colorizer.onnx" 100000000 \
|| echo "   ⚠️  Δεν κατέβηκε το colorizer.onnx."

# 3) npm deps
echo "→ [3/4] npm install (backend + frontend)…"
(cd backend && npm install --no-audit --no-fund)
(cd frontend && npm install --no-audit --no-fund)

# 4) start both
echo "→ [4/4] Εκκίνηση…"
cleanup() {
  echo ""
  echo "🛑 Σταμάτημα…"
  [ -z "$PID_BACKEND" ] || kill "$PID_BACKEND" 2>/dev/null || true
  [ -z "$PID_FRONTEND" ] || kill "$PID_FRONTEND" 2>/dev/null || true
}
PID_BACKEND=""
PID_FRONTEND=""
trap cleanup EXIT
trap 'exit 130' SIGINT SIGTERM

(cd backend && PORT=$BACKEND_PORT MODELS_DIR=./models npm run dev > /tmp/graytobackend.log 2>&1) &
PID_BACKEND=$!

# περίμενε το backend (health check αντί για τυφλό sleep)
echo "   …περιμένω backend (log: /tmp/graytobackend.log)"
READY=0
for _ in $(seq 1 40); do
  if ! kill -0 $PID_BACKEND 2>/dev/null; then
    echo "❌ Το backend τερμάτισε! Δες το log:"
    tail -30 /tmp/graytobackend.log || true
    exit 1
  fi
  if curl -sf "http://localhost:$BACKEND_PORT/api/health" >/dev/null 2>&1; then READY=1; break; fi
  sleep 2
done
if [ "$READY" -ne 1 ]; then
  echo "❌ Το backend δεν απάντησε στο /api/health. Log:"
  tail -30 /tmp/graytobackend.log || true
  exit 1
fi
echo "   ✓ Backend OK: $(curl -s http://localhost:$BACKEND_PORT/api/health)"

echo ""
echo "   🖼️  Frontend: δες τη διεύθυνση που θα εμφανίσει το Vite"
echo "   ⚙️  Backend:  http://localhost:$BACKEND_PORT/api/health"
echo "   📋 Κάνε Ctrl+V μια ασπρόμαυρη εικόνα μέσα στη σελίδα!"
echo "   (πάτα Ctrl+C για τερματισμό)"
echo ""
(cd frontend && npm run dev -- --port "$FRONTEND_PORT") &
PID_FRONTEND=$!
wait "$PID_FRONTEND"
