# LLM.md — ChromaPast: complete technical briefing for AI assistants

> Read this file first when working on this repo. It describes everything:
> purpose, stack, layout, data flow, ML pipeline with all tuned constants,
> API contracts, workflows, and known gotchas.

## 1. What this project is

**ChromaPast** — "bring old black & white photos back to life".
A local-first web app: user pastes (Ctrl+V) / drops / picks a B&W photo,
backend colorizes it with the **DDColor** model (ICCV 2023, SOTA for historical
photos), applies old-photo restoration (contrast, white-balance, scratch
inpainting) and color-fidelity guards, returns a JPEG. No cloud, no API keys.

Tagline: `ChromaPast — bring old black & white photos back to life 🎞️➡️🎨`

Project-authored code is MIT-licensed; see `LICENSE`. Vendored third-party
code retains its own licenses; see `backend/src/_vendor/THIRD_PARTY_NOTICES.md`.

## 2. Tech stack

| Part | Tech |
|---|---|
| Frontend | Vue 3 + TypeScript + Vite, dev port **5173**, proxies `/api` → `localhost:3001` |
| Backend | Express 4 + TypeScript (`tsx` for dev), port **3001** (env `PORT`) |
| Inference | `backend/src/colorize.py` (Python 3): PyTorch CPU (**DDColor full**) with OpenCV-ONNX (**ECCV16**) fallback |
| Image I/O | OpenCV (`opencv-python-headless`), NumPy |
| Vendored (no pip install) | `backend/src/_vendor/{ddcolor,basicsr}` — DDColor arch + minimal BasicSR utils (upstream `basicsr` wheel does not build on modern Python) |
| Node requirement | **>= 18** (`start.sh` auto-selects newest installed Node, incl. nvm dirs) |
| Python requirement | 3.x with `cv2`, `numpy`, `torch` (CPU) |

## 3. Repository layout

```
chroma-past/
├── start.sh / start.bat / start.command  # one-command setup+run (Linux / Windows / macOS — see §8)
├── .nvmrc                   # "22"
├── README.md / MANUAL.md / LLM.md (this file)
├── docs/images/             # before/after examples used by MANUAL.md
├── frontend/
│   ├── index.html, vite.config.ts (proxy /api→3001), tsconfig.json
│   └── src/{main.ts, style.css, env.d.ts, App.vue}   # all UI logic in App.vue
└── backend/
    ├── package.json (dev: tsx watch, build: tsc + postbuild copies colorize.py+_vendor to dist/)
    ├── tsconfig.json, requirements.txt, .env.example (PORT, MODELS_DIR)
    └── src/
        ├── index.ts         # Express API (see §5)
        ├── colorize.py      # ML pipeline (see §6) — CLI: input output --models-dir --saturation --engine --enhance --scratch --reds
        └── _vendor/
            ├── ddcolor/{__init__,model,pipeline}.py   # from piddnad/DDColor (model.py unmodified; pipeline.py = same-repo helper)
            └── basicsr/{__init__,archs/__init__ (both MINIMAL, registry-free),
                          archs/ddcolor_arch_utils/{unet,convnext,transformer_utils,position_encoding}.py}
    └── models/ (gitignored, downloaded by start.sh)
        ├── ddcolor.pt (~912MB, DDColor full "modelscope" weights)
        └── colorizer.onnx (~129MB, ECCV16 ONNX for OpenCV DNN fallback)
```

## 4. Runtime data flow (happy path)

1. User pastes image → `App.vue` `setFile()` → preview via object URL.
2. Click "Χρωμάτισέ το!" → `POST /api/colorize` multipart (`image`, `saturation`, `enhance`, `scratch`, `reds`).
3. `index.ts`: multer memory storage (12MB limit, image MIME filter) → temp files
   (`os.tmpdir()/gray-<id>.png`, `color-<id>.jpg`) → spawns
   `$COLORIZE_PYTHON src/colorize.py <in> <out> --models-dir <dir> --saturation <s> --enhance <0/1> --scratch <0/1> --reds <f>`.
   The launchers set `COLORIZE_PYTHON` to the uv-managed environment; the backend
   defaults to `python3` if it is unset.
4. `colorize.py`: gray → [scratch inpaint] → [enhance] → engine inference → saturation → [`white_balance` if enhance] → `tame_extremes` → `tame_reds` → JPEG. Prints `ENGINE:<name>` + `OK -> path`. Exit codes: 0 ok, 1 error, **2 = models missing** (backend maps to user-friendly Greek error).
5. Backend reads JPEG → `{ image: data:image/jpeg;base64,..., engine }`. Temp files deleted in `finally`.
6. Frontend shows result + engine badge, offers download link.

Engine selection (`--engine auto` default): `ddcolor` if `ddcolor.pt` (>=800MB) exists AND `torch`+vendored `ddcolor` importable, else `eccv16` if `colorizer.onnx` (>=100MB) exists, else exit 2.

## 5. API contracts

- `GET /api/health` → `{ ok: true, modelsReady: boolean, engine: "ddcolor"|"eccv16"|"none", modelsDir: string }`
  (`modelsReady` = size-validated model files exist.)
- `POST /api/colorize` multipart fields:
  - `image` (required): PNG/JPG/WebP/BMP ≤12MB
  - `saturation` (default 1.25→ clamped 0–2.5; UI default 1.3)
  - `enhance` "0"/"1" (default 1), `scratch` "0"/"1" (default 1)
  - `reds` (default 0.8, clamped 0.4–1.0)
  - → `200 { image: dataURL, engine }` or `400/500 { error: <greek message> }`

## 6. ML pipeline (`colorize.py`) — stages in order

Input is reduced to single-channel gray first (BGR→GRAY; alpha dropped).

1. **`remove_scratches(gray, passes=2)`** (skipped if `--scratch 0`):
   - Stage A (×2 passes): Canny(40,120) on σ=1 blur → `HoughLinesP`(thr=0.10·mind, minLen=0.15·mind, gap=15) → per-line photometric test against 15px-median background: keep if (mean>175 and Δ>+22) [bright] or (mean<80 and Δ<−22) [dark] → inpaint kept (Telea r=3). Abort if none kept or mask >5% of pixels.
   - Stage B: white/black **tophat** with 4 long SEs (h/v/±45°, len=max(15,4%·mind)) → threshold 8 → keep connected components with length>20%·mind AND width≤max(4, 0.8%·mind) AND area>0.5·length → inpaint if ≤5%.
2. **`enhance_gray`** (skipped if `--enhance 0`): percentile stretch p1→0/p99→255 + **CLAHE clipLimit=2.0, 8×8**.
3. **Engine inference**:
   - DDColor full (convnext-l, input 512², ~6s CPU): `ColorizationPipeline.process` (gray→Lab-L + zero-ab→RGB trick, ab predict, concat original L, Lab2BGR) + `--saturation` scaling of ab in float-Lab.
   - ECCV16 fallback: gray→L[0,100] → 256² ONNX → bilinear-upsample ab ×saturation → Lab2BGR.
4. **`white_balance(bgr, 0.5)`** (only if enhance): gray-world, gains clipped [0.8,1.25], blended 50%.
5. **`tame_extremes(T=35, c=0.4)`** (always): per-pixel Lab magnitude soft-compress (`m>T → T+(m−T)·c`, direction preserved). Normal colors untouched.
6. **`tame_reds(factor)`** (skipped if ≥0.999): HSV strong-red only (`H<9 or H>171` in 0–180 scale, `S>80`): `S → 80+(S−80)·factor`. Skin/beige unaffected.

## 7. Models & provenance

- `ddcolor.pt`: `https://huggingface.co/piddnad/ddcolor_modelscope/resolve/main/pytorch_model.bin` (912MB). Full model, convnext-l encoder, MultiScaleColorDecoder (queries=100, scales=3, layers=9), input 512². Verified: 0 missing/unexpected keys on strict load, 55M params is the *tiny* variant — full is ~450M.
- `colorizer.onnx`: `https://storage.googleapis.com/ailia-models/colorization/colorizer.onnx` (129MB, ECCV16→ONNX used by official OpenCV 5 C++ sample). Output (1,2,256,256) = a,b directly.
- `_vendor` sources: `https://github.com/piddnad/DDColor` (`ddcolor/model.py`, `basicsr/archs/ddcolor_arch_utils/*`, plus repo-local `pipeline.py` helper). `__init__.py` files for `basicsr*` are **minimal stubs** (upstream inits pull the-arch registry + heavy deps).

## 8. Launchers (`start.sh` / `start.bat` / `start.command`)

All three do the same: Node ≥18 check → torch CPU + cv2/numpy → model downloads
(`curl -f` + min-size validation) → `npm install` → backend launch + `/api/health`
poll → frontend launch.

- `start.sh` (Linux): auto-selects newest Node ≥18 incl. nvm dirs; torch from PyTorch CPU index; GNU `stat -c%s`, `seq`.
- `start.bat` (Windows cmd): requires Node 18+ on PATH (no auto-switch); `py -3` launcher preferred, else `python`; torch from PyTorch CPU index; downloads via `curl.exe` with PowerShell `Invoke-WebRequest` fallback; backend runs in a separate (minimized) window via `start /d ... cmd /c`, frontend in the foreground window; health-poll loop with `timeout`; **not executed in CI here — reviewed by hand only**.
- `start.command` (macOS): same flow as `start.sh` but BSD-compatible (`stat -f%z`, C-style loop); torch from **default PyPI** (the CPU index has no macOS wheels; PyPI torch ships CPU/MPS mac builds); must stay executable (`git update-index --chmod=+x`) for Finder double-click.

## 9. Dev workflows

```bash
./start.sh                                  # everything
cd backend && npx tsc --noEmit             # typecheck backend
cd frontend && npx vue-tsc --noEmit && npm run build
python3 backend/src/colorize.py in.png out.jpg --models-dir backend/models [--saturation 1.3 --engine auto --enhance 1 --scratch 1 --reds 0.8]
curl -s localhost:3001/api/health
```

## 10. Conventions & gotchas (learned the hard way)

- **OpenCV 5 vs 4**: `cv2.dnn.readNetFromCaffe` is GONE in cv2≥5 (use ONNX). `HoughLinesP` returns **(N,4)** in cv2-5 vs (N,1,4) in cv2-4 → always `.reshape(-1,4)`.
- **Lab conventions**: float32 `BGR2Lab` ⇒ L∈[0,100], ab centered 0; uint8 ⇒ L∈[0,255], ab offset 128. Never mix (caused a black-output bug once).
- Old photo inputs are low-contrast: percentile+CLAHE before inference, gray-world after; both gated by `enhance`.
- DDColor reloads per request (~7s load + ~6s infer on CPU); no persistent worker (accepted).
- `weights_only=True` when `torch.load`-ing checkpoints for inspection.
- UI is bilingual (EL/EN toggle in header, `localStorage` key `chromapast-lang`, `<html lang>` synced). Frontend sends `?lang=en|el` on POST; backend user-facing messages come from the `MSG` dict in `index.ts` (default `el`). `colorize.py` stderr stays technical English/Greek mix (only surfaced on unexpected failures; exit-2 is always remapped by the backend).
- UI language is Greek by default; code comments may be Greek.
- Models/node_modules/dist are gitignored (`*.pt *.onnx *.caffemodel ...`, `dist`, `node_modules`).
- Test images: `docs/images/*` (DDColor repo historical photos + synthetic scratch/reds demos). Regenerate via commands in §9.

## 11. Known limitations

- Blown-out sky (pure white, no detail) cannot be re-invented — stays pale. Honest limit, not a bug.
- Historically-plausible but unverifiable hues on 1920s clothing (e.g. brick-red garments are common in traditional costumes — kept vivid deliberately).
- DDColor CPU latency ~6–15s/image; needs ~4GB free RAM (450M-param model).
- ECCV16 fallback is muted on old photos (2016 model, ImageNet domain) — better than nothing, badge shows when active.

## 12. Desktop packaging (Windows .exe) & releases

- `electron/main.ts` (CommonJS, compiled to `electron/dist/`): splash window →
  first-run setup (find Python 3 incl. Windows `py` launcher → ensurepip → torch
  CPU + `requirements.txt` → size-validated model downloads into
  `%APPDATA%/ChromaPast/models`) → spawn backend via Electron-as-Node
  (`ELECTRON_RUN_AS_NODE=1` + `PORT` from free-port probe, `MODELS_DIR`,
  `FRONTEND_DIR`, `COLORIZE_PY` env) → poll `/api/health` → open app window.
  Backend child is killed on quit. Single-instance lock on. No preload script
  (splash updates via `executeJavaScript`; app window loads the local http URL).
- `electron-builder.yml`: `files` = electron main only (asar OK); **everything the
  plain-node backend or python touches is in `extraResources` (unpacked)**:
  `frontend/dist`, `backend/dist`, `backend/node_modules` (prod), `colorize.py`,
  `_vendor`, `requirements.txt`. NSIS wizard (`oneClick: false`) + portable target;
  `deleteAppDataOnUninstall: false` (keeps the ~1GB models).
- Backend supports packaged mode via env: `FRONTEND_DIR` (serves built SPA +
  SPA fallback route, API routes take precedence) and `COLORIZE_PY`.
- `.github/workflows/release.yml`: on tag `v*`, `windows-latest` runner builds
  (`build:all` = backend tsc + vite + electron tsc), smoke-tests the vendored
  python import, runs `dist:win` (`--publish never`), uploads
  `*Setup*.exe` + `*Portable*.exe` via `softprops/action-gh-release`.
  Release flow: bump root `package.json` version → `git tag vX.Y.Z && git push origin vX.Y.Z`.
- Root `package.json` holds the electron toolchain (`electron`, `electron-builder`,
  `typescript`) + orchestration scripts (`install:all`, `build:*`, `dist:win`,
  `start:electron` for dev via `electron .`).
