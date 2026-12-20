from pathlib import Path
import threading
import cv2
import numpy as np
from skimage.metrics import structural_similarity

try:
    import torch
    import torch.nn.functional as F
    from torchvision import transforms
    HAS_TORCH = True
except Exception:
    HAS_TORCH = False


SENSITIVITY_PRESETS = {
    "low": {
        "score_threshold": 0.48,
        "peak_threshold": 0.58,
        "min_area": 420,
        "dino_floor": 0.22,
        "color_floor": 14.0,
    },
    "balanced": {
        "score_threshold": 0.36,
        "peak_threshold": 0.48,
        "min_area": 240,
        "dino_floor": 0.16,
        "color_floor": 10.5,
    },
    "high": {
        "score_threshold": 0.26,
        "peak_threshold": 0.38,
        "min_area": 130,
        "dino_floor": 0.12,
        "color_floor": 8.0,
    },
}


class _DinoV2Scorer:
    """Lazy, thread-safe offline-first loader for cached DINOv2 ViT-S/14."""

    _instance = None
    _lock = threading.Lock()

    def __init__(self):
        self.model = None
        self.device = "cpu"
        self.available = False
        self.error = None
        self._transform = None
        self._load()

    @classmethod
    def get(cls):
        if cls._instance is None:
            with cls._lock:
                if cls._instance is None:
                    cls._instance = cls()
        return cls._instance

    def _load(self):
        if not HAS_TORCH:
            self.error = "PyTorch not installed"
            return

        try:
            self.device = "cuda" if torch.cuda.is_available() else "cpu"
            hub_dir = Path(torch.hub.get_dir())
            local_repo = hub_dir / "facebookresearch_dinov2_main"

            if local_repo.exists():
                model = torch.hub.load(
                    str(local_repo),
                    "dinov2_vits14",
                    source="local",
                    pretrained=True,
                )
            else:
                model = torch.hub.load("facebookresearch/dinov2", "dinov2_vits14", trust_repo=True)

            model = model.to(self.device)
            model.eval()
            self.model = model
            self._transform = transforms.Compose(
                [
                    transforms.ToTensor(),
                    transforms.Normalize(
                        mean=(0.485, 0.456, 0.406),
                        std=(0.229, 0.224, 0.225),
                    ),
                ]
            )
            self.available = True
        except Exception as exc:
            self.available = False
            self.error = str(exc)

    def _resize_to_patch_grid(self, bgr_crop, max_side=560):
        h, w = bgr_crop.shape[:2]
        scale = min(max_side / max(h, w), 1.5)
        new_h = max(14 * 4, int(round((h * scale) / 14.0)) * 14)
        new_w = max(14 * 4, int(round((w * scale) / 14.0)) * 14)
        resized = cv2.resize(bgr_crop, (new_w, new_h), interpolation=cv2.INTER_CUBIC)
        rgb = cv2.cvtColor(resized, cv2.COLOR_BGR2RGB)
        return rgb, new_h // 14, new_w // 14

    def _extract_patch_tokens(self, rgb):
        tensor = self._transform(rgb).unsqueeze(0).to(self.device)
        with torch.inference_mode():
            feats = self.model.forward_features(tensor)
            cls_tok = F.normalize(feats["x_norm_clstoken"], dim=-1)
            patches = F.normalize(feats["x_norm_patchtokens"], dim=-1)
        return cls_tok, patches

    def compute_patch_distance_map(self, before_bgr, after_bgr, valid_mask=None):
        """
        Compute aspect-preserving, 3x3 neighborhood-tolerant DINOv2 cosine
        distance map on the tight equipment crop.
        Returns (full_diff_map_float32, global_cosine_similarity).
        """
        h, w = before_bgr.shape[:2]
        if valid_mask is not None and cv2.countNonZero(valid_mask) > 500:
            ys, xs = np.where(valid_mask > 0)
            pad_x = max(16, int((xs.max() - xs.min()) * 0.04))
            pad_y = max(16, int((ys.max() - ys.min()) * 0.04))
            x1 = max(0, int(xs.min()) - pad_x)
            y1 = max(0, int(ys.min()) - pad_y)
            x2 = min(w, int(xs.max()) + pad_x)
            y2 = min(h, int(ys.max()) + pad_y)
        else:
            x1, y1, x2, y2 = 0, 0, w, h

        b_crop = before_bgr[y1:y2, x1:x2]
        a_crop = after_bgr[y1:y2, x1:x2]

        # Slightly mask out wildly changing background so background trees don't leak into edge patches
        if valid_mask is not None:
            m_crop = valid_mask[y1:y2, x1:x2]
            m_soft = cv2.dilate(m_crop, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (29, 29)))
            b_crop = b_crop.copy()
            a_crop = a_crop.copy()
            bg = m_soft == 0
            b_crop[bg] = (128, 128, 128)
            a_crop[bg] = (128, 128, 128)

        b_rgb, gh, gw = self._resize_to_patch_grid(b_crop, max_side=560)
        a_rgb = cv2.resize(cv2.cvtColor(a_crop, cv2.COLOR_BGR2RGB), (gw * 14, gh * 14), interpolation=cv2.INTER_CUBIC)

        b_cls, b_pat = self._extract_patch_tokens(b_rgb)
        a_cls, a_pat = self._extract_patch_tokens(a_rgb)

        global_sim = float((b_cls * a_cls).sum().item())

        # Reshape to (1, D, gh, gw)
        b_grid = b_pat.squeeze(0).reshape(gh, gw, -1).permute(2, 0, 1)  # (D, gh, gw)
        a_grid = a_pat.squeeze(0).reshape(gh, gw, -1).permute(2, 0, 1)

        # Shift-tolerant 3x3 local neighborhood best cosine match
        # Eliminates false positives from 1-14px 3D parallax on tires/struts/decals!
        b_pad = F.pad(b_grid.unsqueeze(0), (1, 1, 1, 1), mode="replicate").squeeze(0)
        a_pad = F.pad(a_grid.unsqueeze(0), (1, 1, 1, 1), mode="replicate").squeeze(0)

        max_sim_ab = torch.full((gh, gw), -1.0, device=self.device)
        max_sim_ba = torch.full((gh, gw), -1.0, device=self.device)

        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                b_shift = b_pad[:, 1 + dy : 1 + dy + gh, 1 + dx : 1 + dx + gw]
                sim_ab = (a_grid * b_shift).sum(dim=0)
                max_sim_ab = torch.maximum(max_sim_ab, sim_ab)

                a_shift = a_pad[:, 1 + dy : 1 + dy + gh, 1 + dx : 1 + dx + gw]
                sim_ba = (b_grid * a_shift).sum(dim=0)
                max_sim_ba = torch.maximum(max_sim_ba, sim_ba)

        dist_grid = (1.0 - torch.minimum(max_sim_ab, max_sim_ba)).clamp(0.0, 2.0)
        dist_np = dist_grid.cpu().numpy().astype(np.float32)

        crop_h, crop_w = y2 - y1, x2 - x1
        dist_up = cv2.resize(dist_np, (crop_w, crop_h), interpolation=cv2.INTER_CUBIC)
        dist_up = np.clip(dist_up, 0.0, 2.0)

        full_map = np.zeros((h, w), dtype=np.float32)
        full_map[y1:y2, x1:x2] = dist_up
        return full_map, round(global_sim, 4)


def get_dinov2_status():
    """Return availability status without forcing model download."""
    hub_dir = Path(torch.hub.get_dir()) if HAS_TORCH else None
    cached_ckpt = (hub_dir / "checkpoints" / "dinov2_vits14_pretrain.pth") if hub_dir else None
    return {
        "torch_available": HAS_TORCH,
        "cuda_available": bool(HAS_TORCH and torch.cuda.is_available()),
        "cached_locally": bool(cached_ckpt and cached_ckpt.exists()),
        "loaded": bool(_DinoV2Scorer._instance and _DinoV2Scorer._instance.available),
    }


def _match_illumination_lab(before_bgr, after_bgr, valid_mask):
    """
    Robust median/IQR illumination & white-balance normalization in CIE LAB.
    Corrects exposure/sunlight shifts without erasing real damage.
    """
    b_lab = cv2.cvtColor(before_bgr, cv2.COLOR_BGR2LAB).astype(np.float32)
    a_lab = cv2.cvtColor(after_bgr, cv2.COLOR_BGR2LAB).astype(np.float32)

    if valid_mask is not None and cv2.countNonZero(valid_mask) > 500:
        idx = valid_mask > 0
    else:
        idx = np.ones(before_bgr.shape[:2], dtype=bool)

    corrected = a_lab.copy()
    stats = {}

    for ch, name, gain_bounds, bias_bounds in [
        (0, "L", (0.82, 1.22), (-28.0, 28.0)),
        (1, "a", (1.0, 1.0), (-10.0, 10.0)),
        (2, "b", (1.0, 1.0), (-10.0, 10.0)),
    ]:
        b_vals = b_lab[:, :, ch][idx]
        a_vals = a_lab[:, :, ch][idx]

        b_med = float(np.median(b_vals))
        a_med = float(np.median(a_vals))

        if gain_bounds[0] != gain_bounds[1]:
            b_iqr = float(np.percentile(b_vals, 75) - np.percentile(b_vals, 25))
            a_iqr = float(np.percentile(a_vals, 75) - np.percentile(a_vals, 25))
            gain = np.clip(b_iqr / max(a_iqr, 1.0), gain_bounds[0], gain_bounds[1])
        else:
            gain = 1.0

        bias = float(np.clip(b_med - gain * a_med, bias_bounds[0], bias_bounds[1]))
        corrected[:, :, ch] = np.clip(a_lab[:, :, ch] * gain + bias, 0.0, 255.0)
        stats[name] = {"gain": round(float(gain), 3), "bias": round(bias, 2)}

    corrected_bgr = cv2.cvtColor(corrected.astype(np.uint8), cv2.COLOR_LAB2BGR)
    return b_lab, corrected, corrected_bgr, stats


def _shift_tolerant_delta_e(b_lab, a_lab, valid_mask, max_shift=4, step=2):
    """
    Compute per-pixel minimum CIE LAB delta-E across small (dx, dy) offsets.
    Suppresses thin parallax ghosting along edges/treads while keeping real
    scratches, dents, paint scrapes, and stains strongly visible.
    """
    # Scale OpenCV LAB (0..255) to approximate perceptual CIE LAB scale
    b = b_lab.copy()
    a = a_lab.copy()
    b[:, :, 0] *= 100.0 / 255.0
    a[:, :, 0] *= 100.0 / 255.0
    b[:, :, 1] -= 128.0
    b[:, :, 2] -= 128.0
    a[:, :, 1] -= 128.0
    a[:, :, 2] -= 128.0

    # Slight smoothing avoids single-pixel camera noise spikes
    b_s = cv2.GaussianBlur(b, (3, 3), 0)
    a_s = cv2.GaussianBlur(a, (3, 3), 0)

    h, w = b_s.shape[:2]
    min_de = np.full((h, w), 1e6, dtype=np.float32)

    offsets = range(-max_shift, max_shift + 1, step)
    for dy in offsets:
        for dx in offsets:
            # Slice overlapping window without wrapping borders
            by1, by2 = max(0, dy), min(h, h + dy)
            bx1, bx2 = max(0, dx), min(w, w + dx)
            ay1, ay2 = max(0, -dy), min(h, h - dy)
            ax1, ax2 = max(0, -dx), min(w, w - dx)

            diff = a_s[ay1:ay2, ax1:ax2] - b_s[by1:by2, bx1:bx2]
            de = np.sqrt(np.sum(diff * diff, axis=2))
            cur = min_de[ay1:ay2, ax1:ax2]
            np.minimum(cur, de, out=cur)

    # Also compute reverse min-diff to ensure symmetry (catches erased/missing features)
    min_de_rev = np.full((h, w), 1e6, dtype=np.float32)
    for dy in offsets:
        for dx in offsets:
            ay1, ay2 = max(0, dy), min(h, h + dy)
            ax1, ax2 = max(0, dx), min(w, w + dx)
            by1, by2 = max(0, -dy), min(h, h - dy)
            bx1, bx2 = max(0, -dx), min(w, w - dx)

            diff = b_s[by1:by2, bx1:bx2] - a_s[ay1:ay2, ax1:ax2]
            de = np.sqrt(np.sum(diff * diff, axis=2))
            cur = min_de_rev[by1:by2, bx1:bx2]
            np.minimum(cur, de, out=cur)

    sym_de = np.maximum(min_de, min_de_rev)
    if valid_mask is not None:
        sym_de = sym_de * (valid_mask > 0).astype(np.float32)
    return sym_de


def _shift_tolerant_edge_delta(before_gray, after_gray, valid_mask, radius=3):
    """Compare local gradient magnitudes with small spatial tolerance."""
    bg = cv2.GaussianBlur(before_gray, (3, 3), 0).astype(np.float32)
    ag = cv2.GaussianBlur(after_gray, (3, 3), 0).astype(np.float32)

    b_mag = cv2.magnitude(cv2.Sobel(bg, cv2.CV_32F, 1, 0, ksize=3), cv2.Sobel(bg, cv2.CV_32F, 0, 1, ksize=3))
    a_mag = cv2.magnitude(cv2.Sobel(ag, cv2.CV_32F, 1, 0, ksize=3), cv2.Sobel(ag, cv2.CV_32F, 0, 1, ksize=3))

    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (radius * 2 + 1, radius * 2 + 1))
    b_max = cv2.dilate(b_mag, k)
    a_max = cv2.dilate(a_mag, k)

    # Excess edge energy in either image not explained by nearby structure in the other
    added_edges = np.maximum(0.0, a_mag - b_max)
    lost_edges = np.maximum(0.0, b_mag - a_max)
    edge_diff = np.maximum(added_edges, lost_edges * 0.7)
    edge_diff = cv2.GaussianBlur(edge_diff, (7, 7), 0)

    if valid_mask is not None:
        edge_diff *= (valid_mask > 0).astype(np.float32)
    return edge_diff


def _merge_nearby_boxes(boxes, gap=18):
    """Merge overlapping or closely spaced candidate boxes."""
    if not boxes:
        return []
    merged = [list(b) for b in boxes]
    changed = True
    while changed:
        changed = False
        result = []
        used = [False] * len(merged)
        for i in range(len(merged)):
            if used[i]:
                continue
            x1, y1, x2, y2 = merged[i]
            used[i] = True
            for j in range(i + 1, len(merged)):
                if used[j]:
                    continue
                ox1, oy1, ox2, oy2 = merged[j]
                if not (ox2 + gap < x1 or ox1 - gap > x2 or oy2 + gap < y1 or oy1 - gap > y2):
                    x1 = min(x1, ox1)
                    y1 = min(y1, oy1)
                    x2 = max(x2, ox2)
                    y2 = max(y2, oy2)
                    used[j] = True
                    changed = True
            result.append([x1, y1, x2, y2])
        merged = result
    return merged


def _classify_region(
    before_bgr,
    after_corr_bgr,
    mask_slice,
    score_slice,
    dino_slice,
    de_slice,
    ssim_slice,
    edge_slice,
    box_y_center_norm,
    area_pct,
    has_dino,
):
    """
    Classify a candidate changed region as likely physical damage,
    wear/dirt, or general visual change using interpretable multi-cue evidence.
    """
    pix = mask_slice > 0
    if not np.any(pix):
        return None

    b_hsv = cv2.cvtColor(before_bgr, cv2.COLOR_BGR2HSV).astype(np.float32)
    a_hsv = cv2.cvtColor(after_corr_bgr, cv2.COLOR_BGR2HSV).astype(np.float32)
    b_lab = cv2.cvtColor(before_bgr, cv2.COLOR_BGR2LAB).astype(np.float32)
    a_lab = cv2.cvtColor(after_corr_bgr, cv2.COLOR_BGR2LAB).astype(np.float32)

    mean_score = float(np.mean(score_slice[pix]))
    peak_score = float(np.percentile(score_slice[pix], 92))
    mean_dino = float(np.mean(dino_slice[pix])) if has_dino else 0.0
    peak_dino = float(np.percentile(dino_slice[pix], 92)) if has_dino else 0.0
    mean_de = float(np.mean(de_slice[pix]))
    peak_de = float(np.percentile(de_slice[pix], 92))
    mean_ssim_diff = float(np.mean(ssim_slice[pix]))
    mean_edge = float(np.mean(edge_slice[pix]))

    # Color / texture shift metrics
    b_sat = float(np.mean(b_hsv[:, :, 1][pix])) / 255.0
    a_sat = float(np.mean(a_hsv[:, :, 1][pix])) / 255.0
    sat_delta = a_sat - b_sat

    b_l = float(np.mean(b_lab[:, :, 0][pix])) * (100.0 / 255.0)
    a_l = float(np.mean(a_lab[:, :, 0][pix])) * (100.0 / 255.0)
    light_delta = a_l - b_l

    # How much of the region shifted toward brown/dust/mud (low-mid saturation, earthy hue 8..32, darker or duller)
    a_h = a_hsv[:, :, 0][pix]
    a_s = a_hsv[:, :, 1][pix] / 255.0
    a_v = a_hsv[:, :, 2][pix] / 255.0
    earthy = (a_h >= 6) & (a_h <= 34) & (a_s >= 0.08) & (a_s <= 0.65) & (a_v >= 0.12) & (a_v <= 0.72)
    earthy_ratio = float(np.mean(earthy))

    # Paint-scrape / exposed-metal / scratch signature:
    # Strong drop in paint saturation + sharp texture/edge jump or bright metal exposure
    b_colorful = b_sat >= 0.30
    scrape_signal = (
        (b_colorful and sat_delta < -0.14 and (mean_edge > 16.0 or light_delta > 4.0 or peak_de > 28.0))
        or (mean_edge > 28.0 and peak_de > 24.0)
    )

    # Strong semantic + structural signature (works even for dents on neutral/black surfaces)
    strong_semantic = has_dino and (peak_dino >= 0.56 or (mean_dino >= 0.42 and peak_de >= 24.0))
    strong_color_struct = (peak_de >= 34.0 and mean_ssim_diff >= 0.32)

    is_lower_band = box_y_center_norm >= 0.62
    looks_like_dirt = (
        not (b_colorful and sat_delta < -0.14)
        and not (has_dino and peak_dino >= 0.55)
        and (
            (earthy_ratio >= 0.45 and sat_delta >= -0.05)
            or (earthy_ratio >= 0.30 and not scrape_signal and (light_delta <= 8.0 or is_lower_band))
            or (is_lower_band and not scrape_signal and b_sat < 0.28 and mean_edge < 24.0 and peak_de < 32.0)
        )
    )

    if looks_like_dirt:
        category = "wear_or_dirt"
        label = "Mud / Dirt / Wear"
        severity = "low"
        reason = "Earthy tone shift or darkening consistent with dust/mud accumulation"
    elif scrape_signal or strong_semantic or strong_color_struct:
        category = "damage"
        if scrape_signal and b_colorful and sat_delta < -0.14:
            label = "Surface Scrape / Scratch"
            reason = "Sharp paint desaturation with strong texture and semantic change"
        elif strong_semantic and mean_edge < 18.0:
            label = "Possible Dent / Deformation"
            reason = "High semantic and structural deviation relative to before view"
        else:
            label = "Possible Surface Damage"
            reason = "Strong combined perceptual, color, and structural difference"

        if (peak_score >= 0.66 or (has_dino and peak_dino >= 0.62) or (scrape_signal and area_pct >= 0.25)):
            severity = "high"
        else:
            severity = "medium"
    else:
        category = "visual_change"
        label = "Minor Visual Change"
        severity = "medium" if peak_score >= 0.56 else "low"
        reason = "Localized visual difference; verify lighting, dirt, or minor wear"

    confidence = float(np.clip(0.55 * peak_score + 0.45 * mean_score, 0.05, 0.99))

    return {
        "category": category,
        "label": label,
        "severity": severity,
        "confidence": round(confidence, 3),
        "reason": reason,
        "metrics": {
            "mean_score": round(mean_score, 3),
            "peak_score": round(peak_score, 3),
            "dino_diff": round(mean_dino, 3) if has_dino else None,
            "dino_peak": round(peak_dino, 3) if has_dino else None,
            "color_delta_e": round(mean_de, 2),
            "color_peak_de": round(peak_de, 2),
            "ssim_diff": round(mean_ssim_diff, 3),
            "edge_delta": round(mean_edge, 2),
            "lightness_delta": round(light_delta, 2),
            "saturation_delta": round(sat_delta, 3),
            "earthy_ratio": round(earthy_ratio, 3),
        },
    }


def detect_changes_detailed(
    before_image,
    aligned_after_image,
    output_path=None,
    heatmap_path=None,
    valid_mask=None,
    sensitivity="balanced",
    use_dinov2=True,
    ignore_dirt=False,
):
    """
    Hybrid DINOv2 ViT-S/14 + shift-tolerant multi-cue change/damage detection.
    Returns a detailed dictionary containing change_mask, heatmap, percentages,
    regions, engine metadata, and global similarity scores.
    """
    if before_image is None or aligned_after_image is None:
        raise ValueError("Input images cannot be empty")

    if before_image.shape != aligned_after_image.shape:
        aligned_after_image = cv2.resize(
            aligned_after_image,
            (before_image.shape[1], before_image.shape[0]),
            interpolation=cv2.INTER_LINEAR,
        )

    h, w = before_image.shape[:2]
    preset = SENSITIVITY_PRESETS.get(sensitivity, SENSITIVITY_PRESETS["balanced"])

    if valid_mask is None:
        eval_mask = np.full((h, w), 255, dtype=np.uint8)
        raw_mask = eval_mask
    else:
        if valid_mask.shape != (h, w):
            raise ValueError("Valid mask dimensions do not match images")
        raw_mask = (valid_mask > 0).astype(np.uint8) * 255
        # Erode interior mask to avoid thin segmentation/alignment halo rings
        erode_k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (13, 13))
        eval_mask = cv2.erode(raw_mask, erode_k, iterations=1)
        if cv2.countNonZero(eval_mask) < 500:
            eval_mask = raw_mask

    # Exclude warped-out black padding pixels from evaluation
    non_black = (cv2.cvtColor(aligned_after_image, cv2.COLOR_BGR2GRAY) > 2).astype(np.uint8) * 255
    eval_mask = cv2.bitwise_and(eval_mask, non_black)
    mask_bool = eval_mask > 0
    equip_area = max(1, int(cv2.countNonZero(eval_mask)))

    # Step 1: Robust illumination & color normalization in CIE LAB
    b_lab, a_lab_corr, after_corr_bgr, illum_stats = _match_illumination_lab(
        before_image, aligned_after_image, eval_mask
    )

    # Step 2: Shift-tolerant perceptual LAB delta-E
    de_map = _shift_tolerant_delta_e(b_lab, a_lab_corr, eval_mask, max_shift=4, step=2)

    # Step 3: Structural similarity (luminance on normalized images)
    b_gray = cv2.cvtColor(before_image, cv2.COLOR_BGR2GRAY)
    a_gray = cv2.cvtColor(after_corr_bgr, cv2.COLOR_BGR2GRAY)
    b_gray_s = cv2.GaussianBlur(b_gray, (5, 5), 0)
    a_gray_s = cv2.GaussianBlur(a_gray, (5, 5), 0)

    global_ssim, ssim_full = structural_similarity(
        b_gray_s, a_gray_s, full=True, data_range=255
    )
    ssim_diff = np.clip(1.0 - ssim_full.astype(np.float32), 0.0, 1.0)
    ssim_diff *= mask_bool.astype(np.float32)

    # Also compute masked SSIM for accurate reporting
    masked_ssim = float(np.mean(ssim_full[mask_bool])) if np.any(mask_bool) else float(global_ssim)

    # Step 4: Shift-tolerant edge / scratch energy delta
    edge_diff = _shift_tolerant_edge_delta(b_gray, a_gray, eval_mask, radius=3)

    # Step 5: Optional DINOv2 ViT-S/14 local patch cosine difference
    dino_map = None
    global_dino_sim = None
    dino_used = False
    dino_device = None

    if use_dinov2:
        scorer = _DinoV2Scorer.get()
        if scorer.available:
            dino_map, global_dino_sim = scorer.compute_patch_distance_map(
                before_image, after_corr_bgr, eval_mask
            )
            dino_map *= mask_bool.astype(np.float32)
            dino_used = True
            dino_device = scorer.device

    # Step 6: Normalize each cue using absolute physical thresholds (no forced percentile!)
    color_norm = np.clip((de_map - preset["color_floor"]) / 34.0, 0.0, 1.0)
    ssim_norm = np.clip((ssim_diff - 0.24) / 0.52, 0.0, 1.0)
    edge_norm = np.clip((edge_diff - 18.0) / 68.0, 0.0, 1.0)

    if dino_used:
        dino_norm = np.clip((dino_map - preset["dino_floor"]) / 0.42, 0.0, 1.0)
        score_map = 0.48 * dino_norm + 0.30 * color_norm + 0.12 * ssim_norm + 0.10 * edge_norm
        # Boost sharp localized scrapes/scratches that might be thinner than a DINO patch
        scratch_boost = np.clip((color_norm * edge_norm) * 0.65, 0.0, 0.30)
        score_map = np.clip(score_map + scratch_boost, 0.0, 1.0)
    else:
        score_map = 0.52 * color_norm + 0.28 * ssim_norm + 0.20 * edge_norm

    score_map = cv2.GaussianBlur(score_map.astype(np.float32), (5, 5), 0)
    score_map *= mask_bool.astype(np.float32)

    # Step 7: Hysteresis-like binary mask extraction
    thresh = preset["score_threshold"]
    raw_bin = ((score_map >= thresh) & mask_bool).astype(np.uint8) * 255

    open_k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
    close_k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (11, 11))
    clean_bin = cv2.morphologyEx(raw_bin, cv2.MORPH_OPEN, open_k)
    clean_bin = cv2.morphologyEx(clean_bin, cv2.MORPH_CLOSE, close_k)

    # Collect initial component boxes that pass minimum area & peak confidence
    num_labels, labels, stats, _ = cv2.connectedComponentsWithStats(clean_bin, connectivity=8)
    seed_boxes = []
    seed_mask = np.zeros_like(clean_bin)

    for idx in range(1, num_labels):
        area = int(stats[idx, cv2.CC_STAT_AREA])
        if area < max(80, preset["min_area"] // 2) or area > equip_area * 0.45:
            continue
        comp = labels == idx
        peak = float(np.percentile(score_map[comp], 90))
        if peak < preset["peak_threshold"] * 0.85:
            continue
        x = int(stats[idx, cv2.CC_STAT_LEFT])
        y = int(stats[idx, cv2.CC_STAT_TOP])
        bw = int(stats[idx, cv2.CC_STAT_WIDTH])
        bh = int(stats[idx, cv2.CC_STAT_HEIGHT])
        seed_boxes.append([x, y, x + bw, y + bh])
        seed_mask[comp] = 255

    # Merge nearby fragments belonging to the same damage cluster
    merged_boxes = _merge_nearby_boxes(seed_boxes, gap=18)

    # Build final classified regions
    ys_mask, _ = np.where(raw_mask > 0)
    equip_top = int(ys_mask.min()) if len(ys_mask) else 0
    equip_bot = int(ys_mask.max()) if len(ys_mask) else h
    equip_height = max(1, equip_bot - equip_top)

    final_mask = np.zeros_like(clean_bin)
    damage_mask = np.zeros_like(clean_bin)
    regions = []

    for x1, y1, x2, y2 in merged_boxes:
        x1 = max(0, x1)
        y1 = max(0, y1)
        x2 = min(w, x2)
        y2 = min(h, y2)
        bw, bh = x2 - x1, y2 - y1
        if bw <= 0 or bh <= 0:
            continue

        m_slice = seed_mask[y1:y2, x1:x2]
        active_area = int(cv2.countNonZero(m_slice))
        if active_area < preset["min_area"]:
            continue

        s_slice = score_map[y1:y2, x1:x2]
        peak_val = float(np.percentile(s_slice[m_slice > 0], 92))
        if peak_val < preset["peak_threshold"]:
            continue

        area_pct = active_area / equip_area * 100.0
        y_center_norm = ((y1 + y2) * 0.5 - equip_top) / equip_height

        info = _classify_region(
            before_image[y1:y2, x1:x2],
            after_corr_bgr[y1:y2, x1:x2],
            m_slice,
            s_slice,
            dino_map[y1:y2, x1:x2] if dino_used else np.zeros_like(s_slice),
            de_map[y1:y2, x1:x2],
            ssim_diff[y1:y2, x1:x2],
            edge_diff[y1:y2, x1:x2],
            y_center_norm,
            area_pct,
            dino_used,
        )
        if info is None:
            continue

        if ignore_dirt and info["category"] == "wear_or_dirt":
            continue

        final_mask[y1:y2, x1:x2] = cv2.bitwise_or(final_mask[y1:y2, x1:x2], m_slice)
        if info["category"] == "damage":
            damage_mask[y1:y2, x1:x2] = cv2.bitwise_or(damage_mask[y1:y2, x1:x2], m_slice)

        regions.append(
            {
                "x": int(x1),
                "y": int(y1),
                "width": int(bw),
                "height": int(bh),
                "area": int(active_area),
                "area_pct": round(area_pct, 2),
                **info,
            }
        )

    # Sort highest priority first: damage > visual_change > wear_or_dirt, then severity/confidence/area
    cat_rank = {"damage": 3, "visual_change": 2, "wear_or_dirt": 1}
    sev_rank = {"high": 3, "medium": 2, "low": 1}
    regions.sort(
        key=lambda r: (
            cat_rank.get(r["category"], 0),
            sev_rank.get(r["severity"], 0),
            r["confidence"],
            r["area"],
        ),
        reverse=True,
    )

    # Assign stable sequential IDs
    for idx, r in enumerate(regions, start=1):
        r["id"] = idx

    changed_pixels = int(cv2.countNonZero(final_mask))
    damage_pixels = int(cv2.countNonZero(damage_mask))
    changed_pct = round(changed_pixels / equip_area * 100.0, 2)
    damage_pct = round(damage_pixels / equip_area * 100.0, 2)

    # Build clean masked heatmap overlay (TURBO/INFERNO palette looks far sharper than JET)
    colormap = getattr(cv2, "COLORMAP_TURBO", cv2.COLORMAP_JET)
    norm_vis = np.clip(score_map / max(0.78, float(score_map.max()) if float(score_map.max()) > 0.78 else 0.78), 0.0, 1.0)
    heat_u8 = (norm_vis * 255).astype(np.uint8)
    heat_color = cv2.applyColorMap(heat_u8, colormap)

    # Blend heatmap smoothly only where score exceeds a quiet noise floor
    alpha = np.clip((score_map - 0.14) / 0.55, 0.0, 0.72) * mask_bool.astype(np.float32)
    alpha3 = alpha[:, :, None]
    heatmap_overlay = (
        aligned_after_image.astype(np.float32) * (1.0 - alpha3)
        + heat_color.astype(np.float32) * alpha3
    ).astype(np.uint8)

    # Slightly dim pixels outside the common equipment mask for instant visual focus
    outside = raw_mask == 0
    if np.any(outside):
        heatmap_overlay[outside] = (heatmap_overlay[outside].astype(np.float32) * 0.45).astype(np.uint8)

    if output_path:
        cv2.imwrite(str(output_path), final_mask)
    if heatmap_path:
        cv2.imwrite(str(heatmap_path), heatmap_overlay)

    return {
        "change_mask": final_mask,
        "damage_mask": damage_mask,
        "heatmap_overlay": heatmap_overlay,
        "score_map": score_map,
        "changed_percentage": changed_pct,
        "damage_percentage": damage_pct,
        "regions": regions,
        "metrics": {
            "masked_ssim": round(masked_ssim, 4),
            "global_ssim": round(float(global_ssim), 4),
            "global_dino_similarity": global_dino_sim,
            "dinov2_used": dino_used,
            "dinov2_device": dino_device,
            "sensitivity": sensitivity,
            "illumination_correction": illum_stats,
            "max_score": round(float(np.max(score_map)), 3),
        },
    }


def detect_changes(before_image, aligned_after_image, output_path=None, valid_mask=None):
    """Backward-compatible wrapper returning (change_mask, changed_percentage, changed_regions)."""
    res = detect_changes_detailed(
        before_image,
        aligned_after_image,
        output_path=output_path,
        valid_mask=valid_mask,
    )
    return res["change_mask"], res["changed_percentage"], res["regions"]
