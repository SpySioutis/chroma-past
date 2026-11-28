<template>
  <div class="page">
    <header class="hero">
      <div class="toprow">
        <h1>⬛⬜ → 🎨 ChromaPast</h1>
        <button class="lang" @click="toggleLang" :title="lang === 'el' ? 'Switch to English' : 'Αλλαγή σε Ελληνικά'">
          {{ lang === 'el' ? 'EN' : 'ΕΛ' }}
        </button>
      </div>
      <p>{{ t('subtitle') }}</p>
      <div class="health" :class="{ ok: health?.engine === 'ddcolor', warn: health?.engine === 'eccv16' }">
        {{ healthLabel }}
      </div>
    </header>

    <main class="grid">
      <section
        class="drop"
        :class="{ active: dragging }"
        @click="pickFile"
        @dragover.prevent="dragging = true"
        @dragleave.prevent="dragging = false"
        @drop.prevent="onDrop"
      >
        <input ref="fileInput" type="file" accept="image/*" hidden @change="onFileChange" />
        <div v-if="!previewUrl" class="hint">
          <div class="big">📋</div>
          <p>{{ t('hintPaste') }}</p>
          <p class="muted">{{ t('hintDrop') }}</p>
        </div>
        <img v-else :src="previewUrl" :alt="t('tagOriginal')" class="img" />
        <div v-if="previewUrl" class="tag">{{ t('tagOriginal') }}</div>
      </section>

      <section class="result" :class="{ empty: !resultUrl }">
        <div v-if="loading" class="loading">{{ t('loading') }}</div>
        <img v-else-if="resultUrl" :src="resultUrl" :alt="t('tagResult')" class="img" />
        <div v-else class="hint">
          <div class="big">🖼️</div>
          <p>{{ t('resultEmpty') }}</p>
        </div>
        <div v-if="resultUrl" class="tag ok-tag">{{ t('tagResult') }}{{ resultEngine === 'ddcolor' ? ' · DDColor' : resultEngine ? ' · ' + resultEngine : '' }}</div>
      </section>
    </main>

    <div v-if="error" class="error">⚠️ {{ error }}</div>

    <div class="actions">
      <label class="sat">
        {{ t('satLabel') }} <b>{{ saturation.toFixed(2) }}</b>
        <input type="range" min="0" max="2.5" step="0.05" v-model.number="saturation" />
      </label>
      <label class="chk" :title="t('enhanceTitle')">
        <input type="checkbox" v-model="enhance" /> {{ t('enhanceChk') }}
      </label>
      <label class="chk" :title="t('scratchTitle')">
        <input type="checkbox" v-model="scratch" /> {{ t('scratchChk') }}
      </label>
      <label class="sat" :title="t('redsTitle')">
        {{ t('redsLabel') }} <b>{{ reds.toFixed(2) }}</b>
        <input type="range" min="0.4" max="1" step="0.05" v-model.number="reds" />
      </label>
      <button class="primary" :disabled="!selectedFile || loading" @click="colorize">
        {{ loading ? t('btnWorking') : t('btnColorize') }}
      </button>
      <button :disabled="!selectedFile" @click="clearAll">{{ t('btnClear') }}</button>
      <a v-if="resultUrl" class="btn" :href="resultUrl" download="colorized.jpg">{{ t('btnDownload') }}</a>
    </div>

    <footer class="muted">
      {{ t('footerTip') }}
    </footer>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue";

const STR = {
  el: {
    subtitle: "Κάνε επικόλληση (Ctrl+V) μιας ασπρόμαυρης εικόνας και θα σου τη δώσω έγχρωμη.",
    healthCheck: "● έλεγχος backend…",
    healthReady: "● DDColor έτοιμο — ποιοτικός χρωματισμός",
    healthFallback: "● ECCV16 fallback (τρέξε ./start.sh για DDColor)",
    healthNone: "● Δεν βρέθηκαν μοντέλα — τρέξε ./start.sh",
    hintPaste: "Ctrl+V για επικόλληση από το clipboard",
    hintDrop: "…ή κλικ εδώ / σύρε αρχείο (PNG, JPG, WebP)",
    tagOriginal: "ΠΡΩΤΟΤΥΠΟ (ασπρόμαυρο)",
    tagResult: "ΑΠΟΤΕΛΕΣΜΑ",
    resultEmpty: "Εδώ θα εμφανιστεί η έγχρωμη εικόνα",
    loading: "🎨 Χρωματίζω… περίμενε λίγο",
    satLabel: "🎚️ Ένταση χρώματος:",
    enhanceChk: "✨ Ενίσχυση παλιάς φωτογραφίας",
    enhanceTitle: "Κοντράστ + ισορροπία λευκού για ξεθωριασμένες φωτογραφίες",
    scratchChk: "🩹 Γρατζουνιές",
    scratchTitle: "Αυτόματο σβήσιμο γρατζουνιών",
    redsLabel: "🔴 Κόκκινα:",
    redsTitle: "Χαμηλότερα = πιο ήπια κόκκινα (για neon μπουφάν/μάγουλα)",
    btnColorize: "🎨 Χρωμάτισέ το!",
    btnWorking: "Χρωματίζω…",
    btnClear: "🧹 Καθάρισμα",
    btnDownload: "⬇️ Λήψη έγχρωμης",
    footerTip: "Tip: άνοιξε οποιαδήποτε ασπρόμαυρη εικόνα, πάτα Ctrl+C (αντιγραφή εικόνας) και μετά εδώ Ctrl+V.",
    notImage: "Αυτό δεν είναι εικόνα.",
    failed: "Αποτυχία.",
    wentWrong: "Κάτι πήγε στραβά.",
  },
  en: {
    subtitle: "Paste (Ctrl+V) a black & white image and I'll give it back in color.",
    healthCheck: "● checking backend…",
    healthReady: "● DDColor ready — quality colorization",
    healthFallback: "● ECCV16 fallback (run ./start.sh for DDColor)",
    healthNone: "● No models found — run ./start.sh",
    hintPaste: "Ctrl+V to paste from clipboard",
    hintDrop: "…or click here / drag & drop a file (PNG, JPG, WebP)",
    tagOriginal: "ORIGINAL (black & white)",
    tagResult: "RESULT",
    resultEmpty: "The colorized image will appear here",
    loading: "🎨 Colorizing… please wait",
    satLabel: "🎚️ Color intensity:",
    enhanceChk: "✨ Old-photo enhance",
    enhanceTitle: "Contrast + white balance for faded photos",
    scratchChk: "🩹 Scratches",
    scratchTitle: "Auto-remove scratches",
    redsLabel: "🔴 Reds:",
    redsTitle: "Lower = gentler reds (for neon jackets/cheeks)",
    btnColorize: "🎨 Colorize it!",
    btnWorking: "Colorizing…",
    btnClear: "🧹 Clear",
    btnDownload: "⬇️ Download colorized",
    footerTip: "Tip: open any black & white image, press Ctrl+C (copy image), then Ctrl+V here.",
    notImage: "That's not an image.",
    failed: "Failed.",
    wentWrong: "Something went wrong.",
  },
} as const;

type Lang = keyof typeof STR;
type StrKey = keyof typeof STR.el;

const lang = ref<Lang>(localStorage.getItem("chromapast-lang") === "en" ? "en" : "el");
const t = (k: StrKey): string => STR[lang.value][k];

function toggleLang() {
  lang.value = lang.value === "el" ? "en" : "el";
  localStorage.setItem("chromapast-lang", lang.value);
  document.documentElement.lang = lang.value;
}

const fileInput = ref<HTMLInputElement | null>(null);
const selectedFile = ref<File | null>(null);
const previewUrl = ref<string>("");
const resultUrl = ref<string>("");
const loading = ref(false);
const error = ref("");
const dragging = ref(false);
const saturation = ref(1.3);
const enhance = ref(true);
const scratch = ref(true);
const reds = ref(0.8);
const resultEngine = ref("");
const health = ref<{ ok: boolean; modelsReady: boolean; engine?: string } | null>(null);

const healthLabel = computed(() => {
  if (!health.value) return t("healthCheck");
  if (health.value.engine === "ddcolor") return t("healthReady");
  if (health.value.engine === "eccv16") return t("healthFallback");
  return t("healthNone");
});

function setFile(file: File) {
  if (!file.type.startsWith("image/")) {
    error.value = t("notImage");
    return;
  }
  error.value = "";
  resultUrl.value = "";
  resultEngine.value = "";
  selectedFile.value = file;
  if (previewUrl.value) URL.revokeObjectURL(previewUrl.value);
  previewUrl.value = URL.createObjectURL(file);
}

function pickFile() {
  fileInput.value?.click();
}

function onFileChange(e: Event) {
  const f = (e.target as HTMLInputElement).files?.[0];
  if (f) setFile(f);
}

function onDrop(e: DragEvent) {
  dragging.value = false;
  const f = e.dataTransfer?.files?.[0];
  if (f) setFile(f);
}

function onPaste(e: ClipboardEvent) {
  const items = e.clipboardData?.items;
  if (!items) return;
  for (const item of items) {
    if (item.type.startsWith("image/")) {
      const f = item.getAsFile();
      if (f) {
        e.preventDefault();
        setFile(f);
        return;
      }
    }
  }
  const files = e.clipboardData?.files;
  if (files && files.length > 0 && files[0].type.startsWith("image/")) {
    e.preventDefault();
    setFile(files[0]);
  }
}

async function colorize() {
  if (!selectedFile.value || loading.value) return;
  loading.value = true;
  error.value = "";
  try {
    const form = new FormData();
    form.append("image", selectedFile.value);
    form.append("saturation", String(saturation.value));
    form.append("enhance", enhance.value ? "1" : "0");
    form.append("scratch", scratch.value ? "1" : "0");
    form.append("reds", String(reds.value));
    const res = await fetch(`/api/colorize?lang=${lang.value}`, { method: "POST", body: form });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || t("failed"));
    resultUrl.value = data.image;
    resultEngine.value = data.engine || "";
  } catch (err: any) {
    error.value = err?.message || t("wentWrong");
  } finally {
    loading.value = false;
  }
}

function clearAll() {
  selectedFile.value = null;
  resultUrl.value = "";
  resultEngine.value = "";
  error.value = "";
  if (previewUrl.value) URL.revokeObjectURL(previewUrl.value);
  previewUrl.value = "";
  if (fileInput.value) fileInput.value.value = "";
}

async function checkHealth() {
  try {
    const res = await fetch("/api/health");
    health.value = await res.json();
  } catch {
    health.value = null;
  }
}

onMounted(() => {
  document.documentElement.lang = lang.value;
  window.addEventListener("paste", onPaste as EventListener);
  checkHealth();
});
onUnmounted(() => {
  window.removeEventListener("paste", onPaste as EventListener);
});
</script>

<style scoped>
.page { max-width: 1000px; margin: 0 auto; padding: 24px; }
.hero { text-align: center; margin-bottom: 20px; }
.toprow { display: flex; align-items: center; justify-content: center; gap: 12px; }
.hero h1 { margin: 0 0 8px; font-size: 32px; }
.lang { padding: 6px 12px; font-size: 13px; border-radius: 999px; background: #2a2f4d; }
.health { display: inline-block; margin-top: 8px; padding: 6px 12px; border-radius: 999px; background: #2a2f4d; font-size: 13px; }
.health.ok { background: #123d2a; color: #7cf2b0; }
.health.warn { background: #4a3a12; color: #ffd97c; }
.grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
@media (max-width: 720px) { .grid { grid-template-columns: 1fr; } }
.drop, .result {
  position: relative; min-height: 320px; border: 2px dashed #4a5280; border-radius: 16px;
  display: flex; align-items: center; justify-content: center;
  background: #181c33; overflow: hidden; cursor: pointer;
}
.result { cursor: default; }
.result.empty { border-style: solid; }
.drop.active { border-color: #7cf2b0; background: #1d2740; }
.hint { text-align: center; padding: 24px; }
.big { font-size: 48px; }
.muted { color: #9aa1c7; font-size: 14px; }
.img { width: 100%; height: 100%; max-height: 480px; object-fit: contain; display: block; }
.tag {
  position: absolute; bottom: 10px; left: 10px; font-size: 12px; font-weight: 700;
  background: rgba(0,0,0,.65); padding: 4px 10px; border-radius: 999px;
}
.ok-tag { color: #7cf2b0; }
.loading { font-size: 18px; animation: pulse 1s infinite alternate; }
@keyframes pulse { from { opacity: .5; } to { opacity: 1; } }
.actions { display: flex; gap: 10px; justify-content: center; margin: 20px 0; flex-wrap: wrap; }
button, .btn {
  border: 0; border-radius: 10px; padding: 12px 20px; font-size: 16px; font-weight: 700;
  background: #2a2f4d; color: #fff; text-decoration: none; display: inline-block;
}
button:disabled { opacity: .4; cursor: not-allowed; }
.sat { display: flex; align-items: center; gap: 8px; background: #2a2f4d; border-radius: 10px; padding: 8px 14px; font-size: 14px; }
.sat input { width: 140px; accent-color: #5b6cff; }
.chk { display: flex; align-items: center; gap: 6px; background: #2a2f4d; border-radius: 10px; padding: 8px 14px; font-size: 14px; }
.chk input { accent-color: #5b6cff; width: 16px; height: 16px; }
.primary { background: #5b6cff; }
.primary:disabled { background: #2a2f4d; }
.error { background: #4d1f1f; border: 1px solid #a33; padding: 10px 14px; border-radius: 10px; margin-top: 14px; }
footer { text-align: center; margin-top: 10px; }
</style>
