from pathlib import Path
import cv2
import numpy as np


def _region_color_bgr(region):
    category = region.get("category", "visual_change")
    severity = region.get("severity", "medium")
    if category == "wear_or_dirt":
        return (166, 184, 20)   # Teal (#14B8A6)
    if severity == "high":
        return (68, 68, 239)    # Crimson (#EF4444)
    if category == "damage":
        return (22, 115, 249)   # Orange (#F97316)
    return (11, 158, 245)       # Amber (#F59E0B)


def _draw_pill_label(img, text, x, y, bg_color):
    font = cv2.FONT_HERSHEY_SIMPLEX
    scale = 0.48
    thickness = 1
    (tw, th), baseline = cv2.getTextSize(text, font, scale, thickness)
    pad_x, pad_y = 6, 4
    h, w = img.shape[:2]

    bx1 = max(2, min(x, w - tw - pad_x * 2 - 2))
    by1 = y - th - pad_y * 2 - 2
    if by1 < 2:
        by1 = min(y + 4, h - th - pad_y * 2 - 2)
    bx2 = bx1 + tw + pad_x * 2
    by2 = by1 + th + pad_y * 2

    cv2.rectangle(img, (bx1, by1), (bx2, by2), bg_color, -1, cv2.LINE_AA)
    cv2.putText(
        img,
        text,
        (bx1 + pad_x, by2 - pad_y - 1),
        font,
        scale,
        (255, 255, 255),
        thickness,
        cv2.LINE_AA,
    )


def annotate_image(aligned_after, regions, common_mask=None):
    """Draw clean, color-coded, numbered inspection annotations."""
    annotated = aligned_after.copy()
    h, w = annotated.shape[:2]

    # Subtle contour outline around the compared equipment area
    if common_mask is not None:
        contours, _ = cv2.findContours(
            (common_mask > 0).astype(np.uint8) * 255,
            cv2.RETR_EXTERNAL,
            cv2.CHAIN_APPROX_SIMPLE,
        )
        cv2.drawContours(annotated, contours, -1, (180, 220, 120), 1, cv2.LINE_AA)

    for idx, item in enumerate(regions, start=1):
        region = item.get("region", item)
        rid = region.get("id", idx)
        x = max(0, min(int(region["x"]), w - 1))
        y = max(0, min(int(region["y"]), h - 1))
        bw = min(int(region["width"]), w - x)
        bh = min(int(region["height"]), h - y)
        if bw <= 0 or bh <= 0:
            continue

        color = _region_color_bgr(region)
        thickness = 3 if region.get("severity") == "high" else 2
        cv2.rectangle(annotated, (x, y), (x + bw, y + bh), color, thickness, cv2.LINE_AA)

        # Short crisp label
        short_cat = {
            "damage": "DMG",
            "wear_or_dirt": "DIRT",
            "visual_change": "CHG",
        }.get(region.get("category", "visual_change"), "CHG")
        if region.get("source") in ("structural_line_cue", "yolo_crack"):
            short_cat = "CRK?"
        conf = region.get("confidence")
        if region.get("source") == "appearance_change":
            conf = None
        tag = f"#{rid} {short_cat}" + (f" {int(round(conf * 100))}%" if conf is not None else "")
        _draw_pill_label(annotated, tag, x, y, color)

    return annotated


def save_region_crops(before, aligned_after, heatmap_overlay, regions, crops_dir):
    """Save zoomed before/after/heatmap crop triplets for each detected region."""
    crops_dir = Path(crops_dir)
    crops_dir.mkdir(parents=True, exist_ok=True)
    h, w = before.shape[:2]

    crop_paths = {}
    for idx, item in enumerate(regions, start=1):
        region = item.get("region", item)
        rid = region.get("id", idx)
        x = int(region["x"])
        y = int(region["y"])
        bw = int(region["width"])
        bh = int(region["height"])

        # Add generous context padding so an inspector sees surrounding panel/part
        pad = max(28, int(max(bw, bh) * 0.45))
        cx1 = max(0, x - pad)
        cy1 = max(0, y - pad)
        cx2 = min(w, x + bw + pad)
        cy2 = min(h, y + bh + pad)

        b_crop = before[cy1:cy2, cx1:cx2].copy()
        a_crop = aligned_after[cy1:cy2, cx1:cx2].copy()
        h_crop = heatmap_overlay[cy1:cy2, cx1:cx2].copy() if heatmap_overlay is not None else a_crop.copy()

        # Subtle box showing exact region inside the padded crop
        rx1, ry1 = x - cx1, y - cy1
        rx2, ry2 = rx1 + bw, ry1 + bh
        color = _region_color_bgr(region)
        cv2.rectangle(a_crop, (rx1, ry1), (rx2, ry2), color, 2, cv2.LINE_AA)

        b_name = f"region_{rid}_before.jpg"
        a_name = f"region_{rid}_after.jpg"
        h_name = f"region_{rid}_heatmap.jpg"

        cv2.imwrite(str(crops_dir / b_name), b_crop)
        cv2.imwrite(str(crops_dir / a_name), a_crop)
        cv2.imwrite(str(crops_dir / h_name), h_crop)

        crop_paths[rid] = {
            "before": f"crops/{b_name}",
            "after": f"crops/{a_name}",
            "heatmap": f"crops/{h_name}",
        }

    return crop_paths


def create_visual_report(
    before_path,
    aligned_after_path,
    regions,
    output_path="runs/comparison/visual_report.jpg",
    common_mask=None,
    status_label="",
):
    before = before_path if isinstance(before_path, np.ndarray) else cv2.imread(str(before_path))
    after = (
        aligned_after_path
        if isinstance(aligned_after_path, np.ndarray)
        else cv2.imread(str(aligned_after_path))
    )

    if before is None or after is None:
        raise FileNotFoundError("Could not load comparison images.")

    h, w = before.shape[:2]
    if after.shape[:2] != (h, w):
        after = cv2.resize(after, (w, h), interpolation=cv2.INTER_LINEAR)

    annotated = annotate_image(after, regions, common_mask=common_mask)

    header_h = 46
    divider_w = 4
    canvas = np.full((h + header_h, w * 2 + divider_w, 3), (24, 28, 34), dtype=np.uint8)
    canvas[header_h:, :w] = before
    canvas[header_h:, w + divider_w :] = annotated

    # Crisp dark header bar
    cv2.putText(
        canvas,
        "BEFORE (REFERENCE)",
        (16, 30),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.7,
        (110, 231, 183),
        2,
        cv2.LINE_AA,
    )

    right_title = "AFTER (ALIGNED INSPECTION)"
    if status_label:
        right_title += f"  |  {status_label.replace('_', ' ')}"
    cv2.putText(
        canvas,
        right_title,
        (w + divider_w + 16, 30),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.65,
        (248, 250, 252),
        2,
        cv2.LINE_AA,
    )

    output_path = Path(output_path)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(output_path), canvas)
    return annotated
