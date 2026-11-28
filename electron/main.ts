/**
 * ChromaPast desktop shell (Electron main process, CommonJS).
 *
 * Startup flow:
 *  1. splash window ("Setting up…")
 *  2. find Python 3 (else: message + open python.org + quit)
 *  3. ensure pip, install torch (CPU) + backend/requirements.txt if missing
 *  4. download models into userData/models (size-validated)
 *  5. spawn backend with ELECTRON_RUN_AS_NODE + env (PORT/MODELS_DIR/FRONTEND_DIR/COLORIZE_PY)
 *  6. poll /api/health, then open the app window, close splash
 */
import { app, BrowserWindow, dialog, shell } from "electron";
import { execFile, spawn, ChildProcess } from "child_process";
import { promisify } from "util";
import * as fs from "fs";
import * as http from "http";
import * as https from "https";
import * as net from "net";
import * as path from "path";

const execFileAsync = promisify(execFile);

const isPackaged = app.isPackaged;
// dev: <repo>/electron/dist -> repo root; packaged: resources are unpacked under resourcesPath
const APP_ROOT = isPackaged ? process.resourcesPath : path.join(__dirname, "..", "..");
const BACKEND_ENTRY = path.join(APP_ROOT, "backend", "dist", "index.js");
const FRONTEND_DIR = path.join(APP_ROOT, "frontend", "dist");
const COLORIZE_PY = path.join(APP_ROOT, "backend", "src", "colorize.py");
const REQUIREMENTS = path.join(APP_ROOT, "backend", "requirements.txt");
const MODELS_DIR = isPackaged
  ? path.join(app.getPath("userData"), "models")
  : path.join(APP_ROOT, "backend", "models");

const MODELS: Array<{ file: string; url: string; min: number }> = [
  {
    file: "ddcolor.pt",
    url: "https://huggingface.co/piddnad/ddcolor_modelscope/resolve/main/pytorch_model.bin",
    min: 800_000_000,
  },
  {
    file: "colorizer.onnx",
    url: "https://storage.googleapis.com/ailia-models/colorization/colorizer.onnx",
    min: 100_000_000,
  },
];

let splash: BrowserWindow | null = null;
let mainWin: BrowserWindow | null = null;
let backendProc: ChildProcess | null = null;
let serverPort = 0;

function setStatus(msg: string) {
  console.log(`[setup] ${msg}`);
  if (splash && !splash.isDestroyed()) {
    splash.webContents
      .executeJavaScript(`document.getElementById('st').textContent=${JSON.stringify(msg)};`)
      .catch(() => undefined);
  }
}

function showSplash() {
  splash = new BrowserWindow({
    width: 440, height: 210, resizable: false, minimizable: false,
    maximizable: false, title: "ChromaPast",
  });
  splash.setMenu(null);
  const html = `data:text/html;charset=utf-8,${encodeURIComponent(
    `<body style="background:#14172a;color:#eef1ff;font-family:sans-serif;display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh;margin:0">
     <div style="font-size:40px">⬛⬜ → 🎨</div><h3>ChromaPast</h3>
     <div id="st" style="color:#9aa1c7;font-size:14px">Starting…</div></body>`
  )}`;
  splash.loadURL(html);
}

async function findPython(): Promise<string[]> {
  // returns argv prefix, e.g. ["py","-3"] or ["python3"]
  const cands: string[][] =
    process.platform === "win32"
      ? [["py", "-3"], ["py"], ["python"], ["python3"]]
      : [["python3"], ["python"]];
  for (const c of cands) {
    try {
      const { stdout } = await execFileAsync(c[0], [...c.slice(1), "--version"]);
      if (/Python 3\.\d+/.test(stdout + "")) return c;
    } catch { /* try next */ }
  }
  return [];
}

async function run(cmd: string[], args: string[], what: string): Promise<void> {
  setStatus(what);
  await new Promise<void>((resolve, reject) => {
    const p = spawn(cmd[0], [...cmd.slice(1), ...args], { windowsHide: true });
    let err = "";
    p.stderr.on("data", (d) => (err += d.toString()));
    p.on("error", reject);
    p.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`${what} failed (exit ${code}): ${err.slice(-500)}`))));
  });
}

function downloadFile(url: string, dest: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const get = (u: string, redirs: number) => {
      https
        .get(u, { headers: { "User-Agent": "ChromaPast" } }, (res) => {
          if (res.statusCode && [301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
            if (redirs <= 0) return reject(new Error("Too many redirects"));
            res.resume();
            return get(new URL(res.headers.location, u).toString(), redirs - 1);
          }
          if (res.statusCode !== 200) {
            res.resume();
            return reject(new Error(`HTTP ${res.statusCode} for ${u}`));
          }
          const out = fs.createWriteStream(dest);
          res.pipe(out);
          out.on("finish", () => out.close(() => resolve()));
          out.on("error", (e) => { fs.unlink(dest, () => undefined); reject(e); });
        })
        .on("error", reject);
    };
    get(url, 5);
  });
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.on("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const a = s.address();
      const port = typeof a === "object" && a ? a.port : 3001;
      s.close(() => resolve(port));
    });
  });
}

function waitForHealth(port: number, tries = 60): Promise<void> {
  return new Promise((resolve, reject) => {
    let n = 0;
    const tick = () => {
      http
        .get({ host: "127.0.0.1", port, path: "/api/health", timeout: 2000 }, (res) => {
          res.resume();
          if (res.statusCode === 200) return resolve();
          retry();
        })
        .on("error", retry);
    };
    const retry = () => {
      if (++n >= tries) return reject(new Error("Backend did not answer /api/health"));
      setTimeout(tick, 1000);
    };
    tick();
  });
}

async function firstRunSetup(): Promise<void> {
  if (!fs.existsSync(MODELS_DIR)) fs.mkdirSync(MODELS_DIR, { recursive: true });

  const py = await findPython();
  if (py.length === 0) {
    const r = await dialog.showMessageBox({
      type: "error",
      message: "Python 3 is required",
      detail: "ChromaPast needs Python 3 for AI colorization. Install it, then reopen the app.",
      buttons: ["Download Python", "Quit"],
    });
    if (r.response === 0) shell.openExternal("https://www.python.org/downloads/");
    app.quit();
    throw new Error("python-missing");
  }

  try {
    await execFileAsync(py[0], [...py.slice(1), "-m", "pip", "--version"]);
  } catch {
    await run(py, ["-m", "ensurepip", "--default-pip"], "Setting up pip…");
  }

  try {
    await execFileAsync(py[0], [...py.slice(1), "-c", "import torch"]);
  } catch {
    const args =
      process.platform === "darwin"
        ? ["-m", "pip", "install", "torch"] // PyPI torch ships CPU/MPS mac builds
        : ["-m", "pip", "install", "--index-url", "https://download.pytorch.org/whl/cpu", "torch"];
    await run(py, args, "Installing PyTorch CPU (~200MB, one time)…");
  }

  try {
    await execFileAsync(py[0], [...py.slice(1), "-c", "import cv2, numpy"]);
  } catch {
    if (!fs.existsSync(REQUIREMENTS)) throw new Error(`requirements.txt not found: ${REQUIREMENTS}`);
    await run(py, ["-m", "pip", "install", "-r", REQUIREMENTS], "Installing image libraries…");
  }

  for (const m of MODELS) {
    const dest = path.join(MODELS_DIR, m.file);
    let ok = false;
    try {
      ok = fs.statSync(dest).size >= m.min;
    } catch { ok = false; }
    if (ok) continue;
    setStatus(`Downloading AI model ${m.file} (one time)…`);
    try {
      if (fs.existsSync(dest)) fs.unlinkSync(dest);
      await downloadFile(m.url, dest);
      if (fs.statSync(dest).size < m.min) throw new Error("incomplete download");
    } catch (e: any) {
      try { fs.unlinkSync(dest); } catch { /* ignore */ }
      // ddcolor.pt is optional (ECCV16 fallback exists); onnx is required
      if (m.file === "ddcolor.pt") {
        setStatus("DDColor model failed — continuing with lightweight engine…");
        continue;
      }
      throw e;
    }
  }
}

function startBackend(port: number): void {
  const env = {
    ...process.env,
    ELECTRON_RUN_AS_NODE: "1",
    PORT: String(port),
    MODELS_DIR,
    FRONTEND_DIR,
    COLORIZE_PY,
  };
  backendProc = spawn(process.execPath, [BACKEND_ENTRY], { env, windowsHide: true });
  backendProc.stdout?.on("data", (d) => console.log(`[backend] ${d}`.trimEnd()));
  backendProc.stderr?.on("data", (d) => console.error(`[backend] ${d}`.trimEnd()));
  backendProc.on("exit", (code) => console.log(`[backend] exit ${code}`));
}

function openMain(port: number) {
  mainWin = new BrowserWindow({
    width: 1120, height: 830, title: "ChromaPast",
    autoHideMenuBar: true,
  });
  mainWin.on("closed", () => { mainWin = null; });
  mainWin.loadURL(`http://127.0.0.1:${port}`);
  if (splash && !splash.isDestroyed()) splash.close();
  splash = null;
}

async function boot() {
  showSplash();
  try {
    await firstRunSetup();
    const port = await freePort();
    serverPort = port;
    setStatus("Starting server…");
    startBackend(port);
    await waitForHealth(port);
    setStatus("Ready!");
    openMain(port);
  } catch (e: any) {
    if (String(e?.message) === "python-missing") return;
    console.error(e);
    dialog.showErrorBox("ChromaPast failed to start", String(e?.message || e));
    app.quit();
  }
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWin) {
      if (mainWin.isMinimized()) mainWin.restore();
      mainWin.focus();
    }
  });
  app.whenReady().then(boot);
  app.on("window-all-closed", () => {
    try { backendProc?.kill(); } catch { /* ignore */ }
    if (process.platform !== "darwin") app.quit();
  });
  app.on("before-quit", () => {
    try { backendProc?.kill(); } catch { /* ignore */ }
  });
  app.on("activate", () => {
    // macOS: re-open the window when the dock icon is clicked
    if (mainWin === null && serverPort !== 0) openMain(serverPort);
  });
}
