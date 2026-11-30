import express from "express";
import cors from "cors";
import multer from "multer";
import dotenv from "dotenv";
import { spawn } from "child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT || 3001);
const MODELS_DIR = process.env.MODELS_DIR
  ? path.resolve(process.cwd(), process.env.MODELS_DIR)
  : path.resolve(process.cwd(), "models");

app.use(cors());
app.use(express.json({ limit: "2mb" }));

const MSG = {
  el: {
    onlyImages: "Μόνο εικόνες PNG/JPG/WebP/BMP επιτρέπονται.",
    noImage: "Δεν στάλθηκε εικόνα. Κάνε επικόλληση (Ctrl+V) ή διάλεξε αρχείο.",
    noModels:
      "Λείπουν τα AI μοντέλα στον server. Τρέξε ./start.sh για να κατέβουν (ddcolor.pt / colorizer.onnx).",
    failed: "Αποτυχία χρωματισμού.",
    scriptFailed: (code: unknown) => `Το colorize.py απέτυχε (exit ${code})`,
    noScript: "Δεν βρέθηκε το colorize.py",
  },
  en: {
    onlyImages: "Only PNG/JPG/WebP/BMP images are allowed.",
    noImage: "No image received. Paste (Ctrl+V) or pick a file.",
    noModels:
      "AI models missing on the server. Run ./start.sh to download them (ddcolor.pt / colorizer.onnx).",
    failed: "Colorization failed.",
    scriptFailed: (code: unknown) => `colorize.py failed (exit ${code})`,
    noScript: "colorize.py not found",
  },
} as const;

type UILang = keyof typeof MSG;
const getLang = (req: any): UILang => (req.query?.lang === "en" ? "en" : "el");

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 12 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (/^image\/(png|jpe?g|webp|bmp)$/.test(file.mimetype)) cb(null, true);
    else cb(new Error("ONLY_IMAGES"));
  },
});

function engineStatus(): "ddcolor" | "eccv16" | "none" {
  try {
    if (fs.statSync(path.join(MODELS_DIR, "ddcolor.pt")).size >= 800_000_000)
      return "ddcolor";
  } catch {}
  try {
    if (fs.statSync(path.join(MODELS_DIR, "colorizer.onnx")).size >= 100_000_000)
      return "eccv16";
  } catch {}
  return "none";
}

app.get("/api/health", (_req, res) => {
  const engine = engineStatus();
  res.json({ ok: true, modelsReady: engine !== "none", engine, modelsDir: MODELS_DIR });
});

function runColorize(inputPath: string, outputPath: string, saturation: number, enhance: number, scratch: number, reds: number, lang: UILang): Promise<string> {
  // colorize.py lives next to compiled js (src/ in dev, dist/ in prod).
  // In dev (tsx): __dirname = .../backend/src -> ./colorize.py
  // In prod: __dirname = .../backend/dist -> ../src/colorize.py fallback + ./colorize.py
  const candidates = [
    process.env.COLORIZE_PY ? path.resolve(process.env.COLORIZE_PY) : "",
    path.join(__dirname, "colorize.py"),
    path.join(process.cwd(), "src", "colorize.py"),
    path.join(process.cwd(), "dist", "colorize.py"),
  ].filter(Boolean);
  const script = candidates.find((p) => fs.existsSync(p));
  if (!script) throw new Error(MSG[lang].noScript);

  return new Promise((resolve, reject) => {
    const py = spawn(process.env.COLORIZE_PYTHON || "python3", [
      script,
      inputPath,
      outputPath,
      "--models-dir",
      MODELS_DIR,
      "--saturation",
      String(saturation),
      "--enhance",
      String(enhance),
      "--scratch",
      String(scratch),
      "--reds",
      String(reds),
    ]);
    let stdout = "";
    let stderr = "";
    py.stdout.on("data", (d) => (stdout += d.toString()));
    py.stderr.on("data", (d) => (stderr += d.toString()));
    py.on("error", (err) => reject(err));
    py.on("close", (code) => {
      if (code === 0 && fs.existsSync(outputPath)) {
        resolve(/ENGINE:(\w+)/.exec(stdout)?.[1] ?? "unknown");
      }
      else if (code === 2)
        reject(new Error(MSG[lang].noModels));
      else reject(new Error(stderr.slice(-2000) || MSG[lang].scriptFailed(code)));
    });
  });
}

app.post("/api/colorize", upload.single("image"), async (req, res) => {
  const lang = getLang(req);
  if (!req.file) {
    res.status(400).json({ error: MSG[lang].noImage });
    return;
  }
  const tmp = os.tmpdir();
  const id = `${Date.now()}-${Math.round(Math.random() * 1e6)}`;
  const inputPath = path.join(tmp, `gray-${id}.png`);
  const outputPath = path.join(tmp, `color-${id}.jpg`);
  let saturation = Number(req.body?.saturation ?? 1.25);
  if (!Number.isFinite(saturation)) saturation = 1.25;
  saturation = Math.min(2.5, Math.max(0, saturation));
  const enhance = req.body?.enhance === "0" ? 0 : 1;
  const scratch = req.body?.scratch === "0" ? 0 : 1;
  let reds = Number(req.body?.reds ?? 0.8);
  if (!Number.isFinite(reds)) reds = 0.8;
  reds = Math.min(1, Math.max(0.4, reds));
  try {
    fs.writeFileSync(inputPath, req.file.buffer);
    const engine = await runColorize(inputPath, outputPath, saturation, enhance, scratch, reds, lang);
    const buf = fs.readFileSync(outputPath);
    const b64 = buf.toString("base64");
    res.json({ image: `data:image/jpeg;base64,${b64}`, engine });
  } catch (err: any) {
    console.error(err);
    res.status(500).json({ error: err?.message || MSG[lang].failed });
  } finally {
    for (const p of [inputPath, outputPath]) {
      try {
        if (fs.existsSync(p)) fs.unlinkSync(p);
      } catch {}
    }
  }
});

// In packaged desktop mode the backend also serves the built frontend.
const FRONTEND_DIR = process.env.FRONTEND_DIR ? path.resolve(process.env.FRONTEND_DIR) : "";
if (FRONTEND_DIR && fs.existsSync(path.join(FRONTEND_DIR, "index.html"))) {
  app.use(express.static(FRONTEND_DIR, { maxAge: "1h" }));
  app.get(/^(?!\/api\/).*/, (_req, res) => {
    res.sendFile(path.join(FRONTEND_DIR, "index.html"));
  });
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
app.use((err: any, req: any, res: any, _next: any) => {
  const lang = getLang(req);
  const msg = err?.message === "ONLY_IMAGES" ? MSG[lang].onlyImages : err?.message;
  res.status(400).json({ error: msg || MSG[lang].failed });
});

app.listen(PORT, () => {
  console.log(`✅ Backend: http://localhost:${PORT}`);
  console.log(`   Models: ${MODELS_DIR}`);
});
