# ChromaPast — User Manual 📖

> 🇬🇧 English first — 🇬🇷 τα Ελληνικά ακολουθούν παρακάτω.

## English

**ChromaPast — bring old black & white photos back to life.**
Paste a black & white photo, the AI colorizes it, restores it (contrast, scratches)
and you download the result. The UI is bilingual (ΕΛ/EN toggle in the header).

### 1. Launch

Run the launcher for your OS — Linux: `./start.sh`, Windows: double-click `start.bat`,
macOS: double-click `start.command` (first time: right-click → Open).

On first run it auto-downloads Python packages + AI models (~1.2GB, one time).
Open the frontend URL printed by Vite (normally **http://localhost:5173**;
if occupied, Vite uses the next available port).

> **Prefer a real program?** Download `ChromaPast-Setup-<version>.exe` from the
> [**Releases page**](https://github.com/SpySioutis/chroma-past/releases), run the
> install wizard, and launch ChromaPast from the Start menu / desktop shortcut.
> First launch downloads AI models (~1.2GB, one time), then the app opens in its own window.

### 2. Step-by-step usage

1. **Add an image** in any of 3 ways:
   - `Ctrl+V` anywhere on the page (paste from clipboard) 📋
   - Click the left panel → pick a file
   - Drag & drop a file onto the panel
2. Hit **🎨 Colorize it!** (DDColor: ~6–15s on CPU).
3. See the result on the right. Adjust the sliders and hit the button again if you like.
4. Hit **⬇️ Download colorized** to save it (JPG).

At the top you see the engine badge: 🟢 **DDColor** (normal) or 🟡 **ECCV16 fallback**
(lighter — if you see it while expecting DDColor, re-run `./start.sh`).

### 3. Examples

#### Example 1 — 1940s portrait (Audrey Hepburn)

| Before (B&W) | After (DDColor) |
|---|---|
| ![Audrey before](docs/images/audrey_gray.jpg) | ![Audrey after](docs/images/audrey_color.jpg) |

Settings: Intensity 1.3, Reds 0.8, ✨+🩹 ON. Note natural skin + red lips without neon.

#### Example 2 — 1915 street (a scene like old Greek photos)

| Before (B&W) | After (DDColor) |
|---|---|
| ![Detroit before](docs/images/detroit_gray.jpg) | ![Detroit after](docs/images/detroit_color.jpg) |

Settings: Intensity 1.3, Reds 0.8, ✨+🩹 ON. Stone buildings, crowd clothes and dirt ground come out in earthy, plausible colors.

#### Example 3 — 1936 rural/family scene

| Before (B&W) | After (DDColor) |
|---|---|
| ![Pea pickers before](docs/images/pea_gray.jpg) | ![Pea pickers after](docs/images/pea_color.jpg) |

Settings: Intensity 1.4, Reds 0.7, ✨+🩹 ON.

### 4. Settings — what each does

| Setting | Default | What it does | When to touch it |
|---|---|---|---|
| 🎚️ Color intensity | 1.3 | Scales color (0 = B&W) | Faded photo → 1.4–1.8 |
| 🔴 Reds | 0.8 | Tames ONLY strong reds (1.0 = untouched) | Neon jackets/cheeks → 0.5–0.7 |
| ✨ Old-photo enhance | ON | Contrast (CLAHE) + yellow-cast/white-balance fix | Turn OFF for clean modern photos |
| 🩹 Scratches | ON | Auto-erase long thin scratches (inpaint) | Turn OFF if the photo has no scratches |

#### "Reds" slider example (same photo, reds 1.0 vs 0.6)

| Reds = 1.0 (untouched) | Reds = 0.6 (gentle) |
|---|---|
| ![reds 1.0](docs/images/reds_10.jpg) | ![reds 0.6](docs/images/reds_06.jpg) |

Note: only strong reds are pulled back, everything else stays the same.
(There is also an always-on extreme-color limiter that leaves normal colors alone.)

#### Scratch-removal example (close-up)

| Before (scratches) | After (inpaint) |
|---|---|
| ![scratch before](docs/images/scratch_before.jpg) | ![scratch after](docs/images/scratch_after.jpg) |

Catches bright, faint and dark lines (Hough + photometric test + morphological tophat second pass).
Building/roof edges are not touched.

### 5. Recommended settings for old Greek photos (1920–1960)

- Intensity: **1.3–1.6** · Reds: **0.6–0.8** · ✨ ON · 🩹 ON
- Yellowish sky: keep ✨ ON (does white-balance) and don't push Intensity above 1.5.
- Reddish faces: drop Reds to 0.5.
- Clean modern photo: ✨ OFF (not needed), Intensity 1.0–1.2.

### 6. Troubleshooting

| Symptom | Fix |
|---|---|
| 🟡 ECCV16 badge instead of 🟢 DDColor | Re-run `./start.sh` (downloads the missing `ddcolor.pt`) |
| `AI models missing` | Same: `./start.sh` |
| Backend won't start / Node error | The script auto-picks Node 18+. If it persists: `nvm install 22 && nvm alias default 22` |
| Result almost gray | Make sure the badge says DDColor (not ECCV16) and ✨ is ON |
| Very slow (>30s) | Normal on weak CPUs — DDColor full takes ~6–15s. Close heavy programs |
| SmartScreen warning on install | Normal for unsigned apps — click “More info” → “Run anyway” |

Everything runs locally — no image ever leaves your computer.

---

## Ελληνικά

**ChromaPast — bring old black & white photos back to life.**
Κάνεις επικόλληση μιας ασπρόμαυρης φωτογραφίας, το AI τη χρωματίζει, τη φτιάχνει (κοντράστ, γρατζουνιές) και την κατεβάζεις. Το UI είναι δίγλωσσο (διακόπτης ΕΛ/ΕΝ στην κεφαλίδα).

### 1. Εκκίνηση

Τρέξε τον launcher του λειτουργικού σου — Linux: `./start.sh`, Windows: διπλό κλικ
στο `start.bat`, macOS: διπλό κλικ στο `start.command` (πρώτη φορά: δεξί κλικ → Open).

Την πρώτη φορά κατεβάζει αυτόματα Python πακέτα + AI μοντέλα (~1.2GB, μία φορά).
Άνοιξε τη διεύθυνση που εμφανίζει το Vite (συνήθως **http://localhost:5173**·
αν η θύρα χρησιμοποιείται, επιλέγεται η επόμενη διαθέσιμη).

> **Προτιμάς κανονικό πρόγραμμα;** Κατέβασε το `ChromaPast-Setup-<version>.exe` από τη
> σελίδα [**Releases**](https://github.com/SpySioutis/chroma-past/releases), τρέξε τον
> οδηγό εγκατάστασης και άνοιξε το ChromaPast από το μενού Έναρξη / συντόμευση.
> Στο πρώτο άνοιγμα κατεβαίνουν τα AI μοντέλα (~1.2GB, μία φορά), και μετά η εφαρμογή
> ανοίγει στο δικό της παράθυρο.

### 2. Χρήση βήμα-βήμα

1. **Βάλε εικόνα** με έναν από τους 3 τρόπους:
   - `Ctrl+V` οπουδήποτε στη σελίδα (επικόλληση από clipboard) 📋
   - Κλικ στο αριστερό πλαίσιο → διάλεξε αρχείο
   - Σύρε (drag & drop) ένα αρχείο πάνω στο πλαίσιο
2. Πάτα **🎨 Χρωμάτισέ το!** (DDColor: ~6–15″ σε CPU).
3. Δες το αποτέλεσμα δεξιά. Αν θες, πείραξε τα sliders και ξαναπάτα το κουμπί.
4. Πάτα **⬇️ Λήψη έγχρωμης** για κατέβασμα (JPG).

Πάνω-πάνω βλέπεις το badge μηχανής: 🟢 **DDColor** (κανονικό) ή 🟡 **ECCV16 fallback**
(ελαφρύτερο — αν το βλέπεις ενώ θες DDColor, ξανατρέξε `./start.sh`).

### 3. Παραδείγματα

#### Παράδειγμα 1 — Πορτραίτο 1940s (Audrey Hepburn)

| Πριν (ασπρόμαυρο) | Μετά (DDColor) |
|---|---|
| ![Audrey πριν](docs/images/audrey_gray.jpg) | ![Audrey μετά](docs/images/audrey_color.jpg) |

Ρυθμίσεις: Ένταση 1.3, Κόκκινα 0.8, ✨+🩹 ΟΝ. Πρόσεξε φυσικό δέρμα + κόκκινα χείλη χωρίς neon.

#### Παράδειγμα 2 — Δρόμος 1915 (σκηνή σαν παλιές ελληνικές φωτογραφίες)

| Πριν (ασπρόμαυρο) | Μετά (DDColor) |
|---|---|
| ![Detroit πριν](docs/images/detroit_gray.jpg) | ![Detroit μετά](docs/images/detroit_color.jpg) |

Ρυθμίσεις: Ένταση 1.3, Κόκκινα 0.8, ✨+🩹 ΟΝ. Πέτρινα κτίρια, ρούχα πλήθους και έδαφος βγαίνουν με γήινα, αληθοφανή χρώματα.

#### Παράδειγμα 3 — Οικογενειακή/αγροτική σκηνή 1936

| Πριν (ασπρόμαυρο) | Μετά (DDColor) |
|---|---|
| ![Pea pickers πριν](docs/images/pea_gray.jpg) | ![Pea pickers μετά](docs/images/pea_color.jpg) |

Ρυθμίσεις: Ένταση 1.4, Κόκκινα 0.7, ✨+🩹 ΟΝ.

### 4. Ρυθμίσεις — τι κάνει η καθεμία

| Ρύθμιση | Default | Τι κάνει | Πότε να την πειράξεις |
|---|---|---|---|
| 🎚️ Ένταση χρώματος | 1.3 | Κλιμακώνει το χρώμα (0 = ασπρόμαυρο) | Ξεθωριασμένη φωτό → 1.4–1.8 |
| 🔴 Κόκκινα | 0.8 | Μαζεύει ΜΟΝΟ τα έντονα κόκκινα (1.0 = άθικτα) | Neon μπουφάν/μάγουλα → 0.5–0.7 |
| ✨ Ενίσχυση παλιάς φωτογραφίας | ΟΝ | Κοντράστ (CLAHE) + διόρθωση κιτρινίλας (white-balance) | Σβήσ' το για σύγχρονες καθαρές φωτό |
| 🩹 Γρατζουνιές | ΟΝ | Αυτόματο σβήσιμο μακριών λεπτών γρατζουνιών (inpaint) | Σβήσ' το αν η φωτό δεν έχει χαρακιές |

#### Παράδειγμα slider «Κόκκινα» (ίδια φωτογραφία, reds 1.0 vs 0.6)

| Κόκκινα = 1.0 (άθικτα) | Κόκκινα = 0.6 (ήπια) |
|---|---|
| ![reds 1.0](docs/images/reds_10.jpg) | ![reds 0.6](docs/images/reds_06.jpg) |

Πρόσεξε: μαζεύονται μόνο τα έντονα κόκκινα, τα υπόλοιπα χρώματα μένουν ίδια.
(Επιπλέον υπάρχει πάντα αυτόματος κόφτης ακραίων χρωμάτων που δεν αγγίζει τα φυσιολογικά.)

#### Παράδειγμα αφαίρεσης γρατζουνιάς (κοντινό πλάνο)

| Πριν (χαρακιές) | Μετά (inpaint) |
|---|---|
| ![γρατζουνιά πριν](docs/images/scratch_before.jpg) | ![γρατζουνιά μετά](docs/images/scratch_after.jpg) |

Πιάνει έντονες, αχνές και σκούρες γραμμές (Hough + φωτομετρικό τεστ + μορφολογικό tophat 2ο πέρασμα).
Οι ακμές κτιρίων/στεγών δεν πειράζονται.

### 5. Προτεινόμενες ρυθμίσεις για παλιές ελληνικές φωτογραφίες (1920–1960)

- Ένταση: **1.3–1.6** · Κόκκινα: **0.6–0.8** · ✨ ΟΝ · 🩹 ΟΝ
- Αν ο ουρανός βγαίνει κίτρινος: άφησε το ✨ ΟΝ (κάνει white-balance) και μην ανεβάζεις την Ένταση πάνω από 1.5.
- Αν πρόσωπα βγαίνουν κοκκινωπά: κατέβασε τα Κόκκινα στο 0.5.
- Σύγχρονη καθαρή φωτογραφία: ✨ OFF (δεν χρειάζεται), Ένταση 1.0–1.2.

### 6. Αν κάτι πάει στραβά

| Σύμπτωμα | Λύση |
|---|---|
| Badge 🟡 ECCV16 αντί 🟢 DDColor | Τρέξε ξανά `./start.sh` (κατεβάζει το `ddcolor.pt` που λείπει) |
| `Λείπουν τα AI μοντέλα` | Ίδιο: `./start.sh` |
| Το backend δεν ξεκινά / σφάλμα Node | Το script διαλέγει αυτόματα Node 18+. Αν επιμένει: `nvm install 22 && nvm alias default 22` |
| Αποτέλεσμα σχεδόν γκρι | Σιγουρέψου ότι το badge λέει DDColor (όχι ECCV16) και ότι το ✨ είναι ΟΝ |
| Πολύ αργό (>30″) | Φυσιολογικό σε αδύναμο CPU — το DDColor full θέλει ~6–15″. Κλείσε βαριά προγράμματα |
| Προειδοποίηση SmartScreen στην εγκατάσταση | Φυσιολογικό για unsigned apps — «Περισσότερες πληροφορίες» → «Εκτέλεση» |

Όλα τρέχουν τοπικά — καμία εικόνα δεν φεύγει από τον υπολογιστή σου.
