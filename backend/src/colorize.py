"""
B&W -> color. Engine 1: DDColor (ICCV 2023, photorealistic, best for old photos).
           Engine 2 (fallback): ECCV16/Zhang ONNX via OpenCV DNN (offline, lightweight).

Usage: python3 colorize.py input output --models-dir ./models [--saturation 1.3] [--engine auto]

Engines are tried in order unless --engine forces one:
  ddcolor: needs torch + backend/models/ddcolor.pt (~912MB, full modelscope model)
  eccv16:  needs only opencv + backend/models/colorizer.onnx (~129MB)
"""
import argparse
import os
import sys

import cv2
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "_vendor"))  # local ddcolor + basicsr-arch-utils

DDCOLOR_PT = "ddcolor.pt"
DDCOLOR_MIN_BYTES = 800_000_000
ECCV16_ONNX = "colorizer.onnx"
ECCV16_MIN_BYTES = 100_000_000


# ---------------------------------------------------------------- DDColor
def ddcolor_available(models_dir: str) -> bool:
    p = os.path.join(models_dir, DDCOLOR_PT)
    if not (os.path.exists(p) and os.path.getsize(p) >= DDCOLOR_MIN_BYTES):
        return False
    try:
        import torch  # noqa: F401
        from ddcolor import DDColor  # noqa: F401
        return True
    except Exception:
        return False


def ddcolor_colorize(gray: np.ndarray, models_dir: str, saturation: float) -> np.ndarray:
    import torch
    from ddcolor import DDColor, ColorizationPipeline, build_ddcolor_model

    device = torch.device("cpu")
    model = build_ddcolor_model(
        DDColor,
        model_path=os.path.join(models_dir, DDCOLOR_PT),
        input_size=512,
        model_size="large",
        device=device,
    )
    pipe = ColorizationPipeline(model, input_size=512, device=device)
    bgr = pipe.process(cv2.cvtColor(gray, cv2.COLOR_GRAY2BGR))

    if abs(saturation - 1.0) > 1e-6:
        lab = cv2.cvtColor(bgr.astype(np.float32) / 255.0, cv2.COLOR_BGR2Lab)
        lab[:, :, 1:] *= float(saturation)  # a,b κεντραρισμένα στο 0 για float Lab
        bgr = (255.0 * np.clip(cv2.cvtColor(lab, cv2.COLOR_Lab2BGR), 0.0, 1.0)).astype(np.uint8)
    return bgr


# ---------------------------------------------------------------- ECCV16 (fallback)
def eccv16_available(models_dir: str) -> bool:
    p = os.path.join(models_dir, ECCV16_ONNX)
    return os.path.exists(p) and os.path.getsize(p) >= ECCV16_MIN_BYTES


def eccv16_colorize(gray: np.ndarray, models_dir: str, saturation: float) -> np.ndarray:
    net = cv2.dnn.readNetFromONNX(os.path.join(models_dir, ECCV16_ONNX))
    h, w = gray.shape[:2]
    img_l = gray.astype(np.float32) * (100.0 / 255.0)
    l_rs = cv2.resize(img_l, (256, 256), interpolation=cv2.INTER_CUBIC)
    net.setInput(cv2.dnn.blobFromImage(l_rs))
    out = net.forward()
    if out.ndim != 4 or out.shape[0] != 1 or out.shape[1] != 2:
        raise RuntimeError(f"Απρόσμενο output shape: {out.shape}")
    a = cv2.resize(out[0, 0], (w, h)) * float(saturation)
    b = cv2.resize(out[0, 1], (w, h)) * float(saturation)
    lab = cv2.merge([img_l, a.astype(np.float32), b.astype(np.float32)])
    bgr = cv2.cvtColor(lab, cv2.COLOR_Lab2BGR)
    return (255.0 * np.clip(bgr, 0.0, 1.0)).astype(np.uint8)


# ---------------------------------------------------------------- old-photo enhance
def enhance_gray(gray: np.ndarray) -> np.ndarray:
    """Ξεθώριασμα -> πλήρες τονικό εύρος + τοπικό κοντράστ (για παλιές φωτό)."""
    lo, hi = np.percentile(gray, (1.0, 99.0))
    if hi - lo > 1e-6:
        gray = np.clip((gray.astype(np.float32) - lo) * (255.0 / (hi - lo)), 0, 255).astype(np.uint8)
    clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
    return clahe.apply(gray)


def _tophat_line_mask(gray: np.ndarray, bright: bool = True) -> np.ndarray:
    """Μάσκα μακριών λεπτών γραμμών μέσω tophat με επιμήκη SE (4 κατευθύνσεις).

    Πιάνει και αχνές γραμμές που δεν δίνουν ακμές στο Canny. Κρατάμε μόνο
    συνδεδεμένα τμήματα μακριά (>20% της μικρής διάστασης) και λεπτά (<=5px).
    """
    h, w = gray.shape[:2]
    mind = min(h, w)
    L = max(15, int(mind * 0.04))
    se_h = cv2.getStructuringElement(cv2.MORPH_RECT, (L, 1))
    se_v = cv2.getStructuringElement(cv2.MORPH_RECT, (1, L))
    se_d1 = np.eye(L, dtype=np.uint8)
    se_d2 = np.eye(L, dtype=np.uint8)[:, ::-1]
    op = cv2.MORPH_TOPHAT if bright else cv2.MORPH_BLACKHAT
    resp = None
    for se in (se_h, se_v, se_d1, se_d2):
        r = cv2.morphologyEx(gray, op, se)
        resp = r if resp is None else np.maximum(resp, r)
    _, t = cv2.threshold(resp, 8, 255, cv2.THRESH_BINARY)
    n, lab, stats, _ = cv2.connectedComponentsWithStats(t, 8)
    mask = np.zeros_like(gray)
    max_width = max(4, int(mind * 0.008))
    for i in range(1, n):
        cw, chh, area = stats[i, cv2.CC_STAT_WIDTH], stats[i, cv2.CC_STAT_HEIGHT], stats[i, cv2.CC_STAT_AREA]
        length, width = max(cw, chh), min(cw, chh)
        if length > mind * 0.20 and width <= max_width and area > length * 0.5:
            mask[lab == i] = 255
    return mask


def remove_scratches(gray: np.ndarray, passes: int = 2) -> np.ndarray:
    """Inpaint μακριών λεπτών γρατζουνιών (2 περάσματα: έντονες + αχνές).

    Hough για ευθείες + φωτομετρικό τεστ ανά γραμμή: κρατάμε μόνο γραμμές που
    ξεχωρίζουν από το φόντο τους (+/-22) και είναι σαφώς ανοιχτές (>175) ή
    σαφώς σκούρες (<80). Οι ακμές κτιρίων απορρίπτονται και δεν πειράζονται.
    """
    h, w = gray.shape[:2]
    mind = min(h, w)
    out = gray
    try:
        for _ in range(max(1, passes)):
            blur = cv2.GaussianBlur(out, (0, 0), 1.0)
            edges = cv2.Canny(blur, 40, 120)
            lines = cv2.HoughLinesP(
                edges, 1, np.pi / 180,
                threshold=int(mind * 0.10),
                minLineLength=int(mind * 0.15),
                maxLineGap=15,
            )
            if lines is None:
                break
            g = out.astype(np.float32)
            # τοπικό φόντο: median blur αφαιρεί λεπτές γραμμές, κρατά δομές
            bg = cv2.medianBlur(out, 15).astype(np.float32)
            mask = np.zeros_like(out)
            kept = 0
            # OpenCV 4: (N,1,4), OpenCV 5: (N,4) -> ομαλοποίηση
            for x1, y1, x2, y2 in lines.reshape(-1, 4):
                n = max(abs(x2 - x1), abs(y2 - y1)) + 1
                xs = np.linspace(x1, x2, n).astype(int).clip(0, w - 1)
                ys = np.linspace(y1, y2, n).astype(int).clip(0, h - 1)
                line_mean = float(g[ys, xs].mean())
                bg_mean = float(bg[ys, xs].mean())
                bright = line_mean > 175 and line_mean - bg_mean > 22
                dark = line_mean < 80 and bg_mean - line_mean > 22
                if bright or dark:
                    cv2.line(mask, (int(x1), int(y1)), (int(x2), int(y2)), 255, 2)
                    kept += 1
            if kept == 0 or int((mask > 0).sum()) > h * w * 0.05:
                break
            out = cv2.inpaint(out, mask, 3, cv2.INPAINT_TELEA)
        # 2ο στάδιο: tophat για αχνές γραμμές που ξέφυγαν από το Hough
        try:
            tm = np.maximum(_tophat_line_mask(out, True), _tophat_line_mask(out, False))
            tm_sum = int((tm > 0).sum())
            if 0 < tm_sum <= h * w * 0.05:
                out = cv2.inpaint(out, tm, 3, cv2.INPAINT_TELEA)
        except Exception:
            pass
        return out
    except Exception:
        return gray


def white_balance(bgr: np.ndarray, strength: float = 0.5) -> np.ndarray:
    """Ήπιο gray-world: διώχνει την κιτρινίλα των παλιών φωτογραφιών."""
    img = bgr.astype(np.float32) + 1.0
    means = img.reshape(-1, 3).mean(axis=0)
    target = float(means.mean())
    gains = np.clip(target / np.clip(means, 1e-6, None), 0.8, 1.25)
    balanced = np.clip(img * gains, 0, 255)
    out = bgr.astype(np.float32) * (1.0 - strength) + balanced * strength
    return np.clip(out, 0, 255).astype(np.uint8)


def tame_extremes(bgr: np.ndarray, threshold: float = 35.0, slope: float = 0.4) -> np.ndarray:
    """Κόφτης neon: συμπιέζει ΜΟΝΟ τα ακραία κορεσμένα pixel (m > threshold),
    κρατώντας κατεύθυνση απόχρωσης. Τα φυσιολογικά χρώματα δεν αγγίζονται."""
    lab = cv2.cvtColor(bgr.astype(np.float32) / 255.0, cv2.COLOR_BGR2Lab)
    a, b = lab[:, :, 1], lab[:, :, 2]
    m = np.sqrt(a * a + b * b)
    over = m > threshold
    if over.any():
        m2 = np.where(over, threshold + (m - threshold) * slope, m)
        scale = np.where(m > 1e-6, m2 / np.maximum(m, 1e-6), 1.0).astype(np.float32)
        lab[:, :, 1] *= scale
        lab[:, :, 2] *= scale
        bgr = (255.0 * np.clip(cv2.cvtColor(lab, cv2.COLOR_Lab2BGR), 0.0, 1.0)).astype(np.uint8)
    return bgr


def tame_reds(bgr: np.ndarray, factor: float = 0.8) -> np.ndarray:
    """Μαζεύει ΜΟΝΟ τα έντονα κόκκινα (S>80, H κόκκινο) προς το μέτριο.
    factor=1 -> άθικτο, 0.4 -> πολύ ήπια κόκκινα. Το δέρμα (πορτοκαλί/μέτριο S)
    επηρεάζεται ελάχιστα."""
    if factor >= 0.999:
        return bgr
    hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV).astype(np.float32)
    h, s = hsv[:, :, 0], hsv[:, :, 1]
    red = ((h < 9) | (h > 171)) & (s > 80)
    if red.any():
        hsv[:, :, 1] = np.where(red, 80.0 + (s - 80.0) * float(factor), s)
        bgr = cv2.cvtColor(np.clip(hsv, 0, 255).astype(np.uint8), cv2.COLOR_HSV2BGR)
    return bgr


# ---------------------------------------------------------------- main
def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("input")
    ap.add_argument("output")
    ap.add_argument("--models-dir", default="./models")
    ap.add_argument("--saturation", type=float, default=1.3)
    ap.add_argument("--engine", choices=["auto", "ddcolor", "eccv16"], default="auto")
    ap.add_argument("--enhance", type=int, default=1, help="1=κοντράστ+white-balance για παλιές φωτογραφίες")
    ap.add_argument("--scratch", type=int, default=1, help="1=inpaint γρατζουνιών")
    ap.add_argument("--reds", type=float, default=0.8, help="0.4-1.0: δάμασμα έντονων κόκκινων (1=άθικτα)")
    args = ap.parse_args()

    if not os.path.exists(args.input):
        print(f"Input not found: {args.input}", file=sys.stderr)
        return 1

    img = cv2.imread(args.input, cv2.IMREAD_UNCHANGED)
    if img is None:
        print("Could not read image (unsupported/corrupt).", file=sys.stderr)
        return 1
    gray = img if len(img.shape) == 2 else cv2.cvtColor(
        img[:, :, :3], cv2.COLOR_BGR2GRAY
    )
    if args.scratch:
        gray = remove_scratches(gray)
    if args.enhance:
        gray = enhance_gray(gray)

    order = (
        [args.engine]
        if args.engine != "auto"
        else (["ddcolor", "eccv16"] if ddcolor_available(args.models_dir)
              else ["eccv16"] if eccv16_available(args.models_dir) else [])
    )
    if not order:
        print(
            "ERROR: Λείπουν τα AI μοντέλα (ούτε ddcolor.pt ούτε colorizer.onnx). "
            "Τρέξε ./start.sh για να κατέβουν.",
            file=sys.stderr,
        )
        return 2

    errors = []
    for engine in order:
        try:
            if engine == "ddcolor" and ddcolor_available(args.models_dir):
                out = ddcolor_colorize(gray, args.models_dir, args.saturation)
            elif engine == "eccv16" and eccv16_available(args.models_dir):
                out = eccv16_colorize(gray, args.models_dir, args.saturation)
            else:
                errors.append(f"{engine}: λείπει το μοντέλο")
                continue
            if args.enhance:
                out = white_balance(out)
            out = tame_extremes(out)
            out = tame_reds(out, args.reds)
            ok = cv2.imwrite(args.output, out, [int(cv2.IMWRITE_JPEG_QUALITY), 92])
            print(f"ENGINE:{engine}")
            print(f"OK -> {args.output}")
            return 0
        except Exception as e:  # noqa: BLE001
            errors.append(f"{engine}: {e}")
    print("ERROR: " + " | ".join(errors[-2:]), file=sys.stderr)
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
