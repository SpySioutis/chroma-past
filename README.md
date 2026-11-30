# ChromaPast — bring old black & white photos back to life 🎞️➡️🎨

> 🇬🇧 English first — 🇬🇷 τα Ελληνικά ακολουθούν παρακάτω.

## English

A simple **Vue 3 + TypeScript** app (frontend) + **Express + TypeScript** (backend).
**Paste (Ctrl+V)** a black & white photo and get it back in color with
**DDColor** (ICCV 2023, state-of-the-art for historical photos — runs locally, no API keys).
Falls back to lightweight ECCV16/ONNX if DDColor is missing.

The UI is bilingual: **ΕΛ / EN** toggle in the header (persisted in localStorage).
API messages follow `?lang=en|el` (default `el`).

📖 User guide with examples: [MANUAL.md](MANUAL.md) · 🤖 Technical briefing for LLMs: [LLM.md](LLM.md)

Project-authored code is licensed under the [MIT License](LICENSE).
Vendored third-party code is subject to its own
[licenses and notices](backend/src/_vendor/THIRD_PARTY_NOTICES.md).

### Quick start

| OS | Launcher |
|---|---|
| Linux | `./start.sh` |
| Windows | double-click `start.bat` |
| macOS | double-click `start.command` (first time: right-click → Open) |

Open the frontend URL printed by Vite (normally **http://localhost:5173**).
If that port is in use, Vite tries the next ports automatically.

Install [uv](https://docs.astral.sh/uv/getting-started/installation/) first.
The launchers use it to create `backend/.venv` and install Python dependencies;
the backend uses that same environment. uv can download Python if needed.

### 🖥️ Desktop app (Windows .exe installer)

No dev setup needed — grab the installer from the
[**Releases page**](https://github.com/SpySioutis/chroma-past/releases):
`ChromaPast-Setup-<version>.exe` (installer wizard) or `ChromaPast-Portable-<version>.exe`
(no install, just run). On first launch the app installs Python packages and downloads
the AI models itself (~1.2GB, one time), then opens ChromaPast in its own window.
(Windows may show a SmartScreen warning as the app is unsigned — click
“More info” → “Run anyway”.)

To make a new release (maintainers): bump `version` in the root `package.json`,
then `git tag vX.Y.Z && git push origin vX.Y.Z` — GitHub Actions builds the
`.exe` files on Windows and attaches them to the release automatically
(allow ~15–30 min for the NSIS step on first builds).

- Paste with **Ctrl+V** anywhere on the page, click to pick a file, or drag & drop.
- Hit **"🎨 Colorize it!"**.
- Download the result with **"⬇️ Download colorized"**.

### Layout

```
chroma-past/
├── start.sh               # does everything: deps + models + launch (Linux)
├── start.bat              # same for Windows (double-click)
├── start.command          # same for macOS (double-click; right-click → Open on first run)
├── MANUAL.md              # user guide with example images
├── LLM.md                 # full technical briefing for LLMs/agents
├── docs/images/           # before/after examples for the MANUAL
├── frontend/              # Vue 3 + TS + Vite (port 5173)
│   └── src/App.vue        # paste / drop / preview / colorize UI (EL/EN)
└── backend/               # Express + TS (port 3001)
    ├── src/index.ts       # POST /api/colorize → {image, engine}, GET /api/health
    ├── src/colorize.py    # DDColor (torch) with ECCV16-ONNX fallback
    ├── src/_vendor/       # ddcolor + minimal basicsr modules (no pip install basicsr)
    └── models/            # auto-downloaded: ddcolor.pt (~912MB) + colorizer.onnx (~129MB)
```

### API

- `GET /api/health` → `{ ok, modelsReady, engine: "ddcolor" | "eccv16" | "none" }`
- `POST /api/colorize[?lang=en|el]` (multipart: `image`, plus optional `saturation` default 1.3,
  `enhance` 0/1 default 1, `scratch` 0/1 default 1, `reds` 0.4–1.0 default 0.8)
  → `{ image: "data:image/jpeg;base64,...", engine: "ddcolor" | "eccv16" }`

### Manual run on Linux (without start.sh)

```bash
uv venv backend/.venv
export COLORIZE_PYTHON="$PWD/backend/.venv/bin/python3"
uv pip install --python "$COLORIZE_PYTHON" --index-url https://download.pytorch.org/whl/cpu torch
uv pip install --python "$COLORIZE_PYTHON" -r backend/requirements.txt
(cd backend && npm install && PORT=3001 npm run dev)
(cd frontend && npm install && npm run dev)
```

### Notes

- First run downloads: torch CPU (~200MB pip), `ddcolor.pt` (~912MB),
  `colorizer.onnx` (~129MB fallback). Needs ~1.2GB free disk and ~4GB RAM for inference.
- DDColor colorization takes ~6–15 seconds on CPU (depending on processor).
- On by default: **✨ Old-photo enhance** (CLAHE contrast + yellow-cast/white-balance fix)
  and **🩹 Scratches** (automatic inpainting of long thin scratches — bright, faint and dark ones:
  Hough + photometric test + morphological tophat second pass. Only lines that stand out from
  their background are touched; building edges stay intact).
  Uncheck them for "plain" colorization.
- Sliders: **Color intensity** (0–2.5, default 1.3) and **🔴 Reds** (0.4–1.0,
  default 0.8 — tames neon reds like bright jackets/cheeks;
  plus an automatic extreme-color limiter that leaves normal colors alone).
- The UI shows which engine ran (🟢 DDColor / 🟡 ECCV16 fallback).
  Seeing ECCV16 while expecting DDColor? Re-run `./start.sh` (downloads what's missing).
- Everything runs locally — no image ever leaves your computer.

---

## Ελληνικά

Απλή εφαρμογή **Vue 3 + TypeScript** (frontend) + **Express + TypeScript** (backend).
Κάνεις **επικόλληση (Ctrl+V)** μιας ασπρόμαυρης εικόνας και σου επιστρέφει έγχρωμη
με το **DDColor** (ICCV 2023, state-of-the-art για παλιές φωτογραφίες — τρέχει τοπικά, χωρίς API keys).
Fallback: ελαφρύ ECCV16/ONNX αν λείπει το DDColor.

Το UI είναι δίγλωσσο: διακόπτης **ΕΛ / EN** στην κεφαλίδα (αποθηκεύεται στο localStorage).
Τα μηνύματα του API ακολουθούν το `?lang=en|el` (default `el`).

📖 Οδηγός χρήσης με παραδείγματα: [MANUAL.md](MANUAL.md) · 🤖 Τεχνική περιγραφή για LLMs: [LLM.md](LLM.md)

Ο κώδικας του project διατίθεται με την [άδεια MIT](LICENSE). Ο ενσωματωμένος
κώδικας τρίτων διέπεται από τις δικές του
[άδειες και σημειώσεις](backend/src/_vendor/THIRD_PARTY_NOTICES.md).

### Γρήγορη εκκίνηση

| Λειτουργικό | Εκκίνηση |
|---|---|
| Linux | `./start.sh` |
| Windows | διπλό κλικ στο `start.bat` |
| macOS | διπλό κλικ στο `start.command` (πρώτη φορά: δεξί κλικ → Open) |

Άνοιξε τη διεύθυνση που εμφανίζει το Vite (συνήθως **http://localhost:5173**).
Αν η θύρα χρησιμοποιείται, το Vite δοκιμάζει αυτόματα τις επόμενες.

Εγκατάστησε πρώτα το [uv](https://docs.astral.sh/uv/getting-started/installation/).
Οι launchers δημιουργούν με αυτό το `backend/.venv` και εγκαθιστούν τα Python
dependencies, ενώ το backend χρησιμοποιεί το ίδιο περιβάλλον. Το uv μπορεί να
κατεβάσει την Python αν χρειάζεται.

### 🖥️ Desktop app (Windows .exe installer)

Χωρίς dev setup — κατέβασε το installer από τη σελίδα
[**Releases**](https://github.com/SpySioutis/chroma-past/releases):
`ChromaPast-Setup-<version>.exe` (οδηγός εγκατάστασης) ή `ChromaPast-Portable-<version>.exe`
(χωρίς εγκατάσταση, απλά τρέχει). Στο πρώτο άνοιγμα η εφαρμογή εγκαθιστά μόνη της
τα Python πακέτα και κατεβάζει τα AI μοντέλα (~1.2GB, μία φορά), και μετά ανοίγει
το ChromaPast στο δικό του παράθυρο. (Τα Windows μπορεί να βγάλουν προειδοποίηση
SmartScreen επειδή η εφαρμογή είναι unsigned — πάτα «Περισσότερες πληροφορίες» →
«Εκτέλεση».)

Για νέο release (maintainers): ανέβασε το `version` στο root `package.json`,
μετά `git tag vX.Y.Z && git push origin vX.Y.Z` — τα GitHub Actions χτίζουν τα
`.exe` σε Windows και τα ανεβάζουν στο release αυτόματα (υπολόγισε ~15–30 λεπτά
για το βήμα NSIS στα πρώτα builds).

- Κάνε **Ctrl+V** οπουδήποτε στη σελίδα, κλικ για επιλογή αρχείου, ή drag & drop.
- Πάτα **«🎨 Χρωμάτισέ το!»**.
- Κατέβασε το αποτέλεσμα με **«⬇️ Λήψη έγχρωμης»**.

### Δομή

```
chroma-past/
├── start.sh               # τα κάνει όλα: deps + μοντέλα + εκκίνηση (Linux)
├── start.bat              # το ίδιο για Windows (διπλό κλικ)
├── start.command          # το ίδιο για macOS (διπλό κλικ· πρώτη φορά δεξί κλικ → Open)
├── MANUAL.md              # οδηγός χρήσης με παραδείγματα εικόνων
├── LLM.md                 # πλήρης τεχνική περιγραφή για LLMs/agents
├── docs/images/           # before/after παραδείγματα για το MANUAL
├── frontend/              # Vue 3 + TS + Vite (port 5173)
│   └── src/App.vue        # paste / drop / preview / colorize UI (ΕΛ/ΕΝ)
└── backend/               # Express + TS (port 3001)
    ├── src/index.ts       # POST /api/colorize → {image, engine}, GET /api/health
    ├── src/colorize.py    # DDColor (torch) με ECCV16-ONNX fallback
    ├── src/_vendor/       # ddcolor + βασικά basicsr modules (χωρίς pip install basicsr)
    └── models/            # κατεβαίνουν αυτόματα: ddcolor.pt (~912MB) + colorizer.onnx (~129MB)
```

### API

- `GET /api/health` → `{ ok, modelsReady, engine: "ddcolor" | "eccv16" | "none" }`
- `POST /api/colorize[?lang=en|el]` (multipart: `image`, + προαιρετικά `saturation` default 1.3,
  `enhance` 0/1 default 1, `scratch` 0/1 default 1, `reds` 0.4–1.0 default 0.8)
  → `{ image: "data:image/jpeg;base64,...", engine: "ddcolor" | "eccv16" }`

### Χειροκίνητα στο Linux (χωρίς start.sh)

```bash
uv venv backend/.venv
export COLORIZE_PYTHON="$PWD/backend/.venv/bin/python3"
uv pip install --python "$COLORIZE_PYTHON" --index-url https://download.pytorch.org/whl/cpu torch
uv pip install --python "$COLORIZE_PYTHON" -r backend/requirements.txt
(cd backend && npm install && PORT=3001 npm run dev)
(cd frontend && npm install && npm run dev)
```

### Σημειώσεις

- Την πρώτη φορά το `start.sh` κατεβάζει: torch CPU (~200MB pip), `ddcolor.pt` (~912MB),
  `colorizer.onnx` (~129MB fallback). Θέλει ~1.2GB ελεύθερο δίσκο και ~4GB RAM για το inference.
- Ο χρωματισμός DDColor παίρνει ~6–15 δευτερόλεπτα σε CPU (ανάλογα τον επεξεργαστή).
- Προεπιλεγμένα ΟN: **✨ Ενίσχυση παλιάς φωτογραφίας** (κοντράστ CLAHE + διόρθωση
  κιτρινίλας/white-balance) και **🩹 Γρατζουνιές** (αυτόματο σβήσιμο μακριών λεπτών
  γρατζουνιών — έντονων, αχνών και σκούρων: Hough με φωτομετρικό τεστ + μορφολογικό
  tophat 2ο πέρασμα. Πειράζει μόνο γραμμές που ξεχωρίζουν από το φόντο τους, οι ακμές
  κτιρίων μένουν άθικτες).
  Κλείνουν από τα checkboxes αν θες «σκέτο» χρωματισμό.
- Sliders: **Ένταση χρώματος** (0–2.5, default 1.3) και **🔴 Κόκκινα** (0.4–1.0,
  default 0.8 — μαζεύει τα neon κόκκινα σαν φωτεινά μπουφάν/μάγουλα·
  επιπλέον αυτόματος κόφτης ακραίων χρωμάτων που δεν αγγίζει τα φυσιολογικά).
- Το UI δείχνει ποιο engine δούλεψε (🟢 DDColor / 🟡 ECCV16 fallback).
  Αν δεις ECCV16 ενώ θες DDColor, τρέξε ξανά το `./start.sh` (κατεβάζει ό,τι λείπει).
- Όλα τρέχουν τοπικά — καμία εικόνα δεν φεύγει από τον υπολογιστή σου.
