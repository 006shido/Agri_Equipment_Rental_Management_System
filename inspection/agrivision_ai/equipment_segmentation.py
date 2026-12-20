from pathlib import Path
import cv2
import numpy as np
from ultralytics import YOLO


# COCO classes most likely to correspond to agricultural/industrial machinery
EQUIPMENT_CLASSES = {
    "truck",
    "bus",
    "car",
    "train",
    "motorcycle",
    "bicycle",
    "boat",
    "airplane",
}

# Classes we never want to mistake for the inspected equipment
EXCLUDED_CLASSES = {
    "person",
    "bird",
    "cat",
    "dog",
    "horse",
    "sheep",
    "cow",
    "elephant",
    "bear",
    "zebra",
    "giraffe",
    "potted plant",
    "chair",
    "bench",
}


class EquipmentSegmenter:
    """Multi-scale YOLO11-seg equipment segmenter with cluster merging."""

    def __init__(self, model_path="yolo11n-seg.pt", confidence=0.15):
        resolved = self._resolve_model_path(model_path)
        self.model = YOLO(str(resolved))
        self.confidence = confidence

    @staticmethod
    def _resolve_model_path(model_path):
        p = Path(model_path)
        if p.exists():
            return p
        local = Path(__file__).resolve().parents[1] / p.name
        if local.exists():
            return local
        return p

    @staticmethod
    def _load_image(image_or_path):
        if isinstance(image_or_path, np.ndarray):
            return image_or_path
        image = cv2.imread(str(image_or_path))
        if image is None:
            raise FileNotFoundError(f"Could not load image: {image_or_path}")
        return image

    def _collect_candidates(self, image, imgsz, conf):
        results = self.model.predict(
            source=image,
            conf=conf,
            imgsz=imgsz,
            retina_masks=True,
            verbose=False,
        )
        result = results[0]
        if result.masks is None or result.boxes is None:
            return []

        h, w = image.shape[:2]
        img_area = float(h * w)
        candidates = []

        mask_data = result.masks.data.cpu().numpy()
        boxes = result.boxes

        for i, raw_mask in enumerate(mask_data):
            cls_id = int(boxes.cls[i])
            cls_name = self.model.names.get(cls_id, str(cls_id))
            score = float(boxes.conf[i])

            if cls_name in EXCLUDED_CLASSES:
                continue

            if raw_mask.shape != (h, w):
                resized = cv2.resize(raw_mask, (w, h), interpolation=cv2.INTER_LINEAR)
            else:
                resized = raw_mask

            binary = (resized > 0.5).astype(np.uint8) * 255
            area = int(cv2.countNonZero(binary))

            if area < img_area * 0.015:
                continue

            candidates.append(
                {
                    "class": cls_name,
                    "confidence": score,
                    "is_equipment_class": cls_name in EQUIPMENT_CLASSES,
                    "area": area,
                    "area_ratio": area / img_area,
                    "bbox": boxes.xyxy[i].cpu().numpy().tolist(),
                    "mask": binary,
                }
            )

        return candidates

    @staticmethod
    def _postprocess_mask(mask):
        h, w = mask.shape[:2]
        # Smooth narrow gaps between wheels, fenders, and hood panels
        close_k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (11, 11))
        closed = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, close_k)

        # Keep significant connected components (>= 2% of largest component)
        num_labels, labels, stats, _ = cv2.connectedComponentsWithStats(closed, connectivity=8)
        if num_labels <= 1:
            return closed

        areas = stats[1:, cv2.CC_STAT_AREA]
        max_area = int(areas.max())
        keep = np.zeros_like(closed)
        for idx in range(1, num_labels):
            if stats[idx, cv2.CC_STAT_AREA] >= max(500, max_area * 0.02):
                keep[labels == idx] = 255

        # Fill small interior holes (< 1.5% of total kept pixels)
        kept_area = max(1, int(cv2.countNonZero(keep)))
        inv = cv2.bitwise_not(keep)
        inv_labels_count, inv_labels, inv_stats, _ = cv2.connectedComponentsWithStats(inv, connectivity=4)
        for idx in range(1, inv_labels_count):
            x = inv_stats[idx, cv2.CC_STAT_LEFT]
            y = inv_stats[idx, cv2.CC_STAT_TOP]
            bw = inv_stats[idx, cv2.CC_STAT_WIDTH]
            bh = inv_stats[idx, cv2.CC_STAT_HEIGHT]
            area = inv_stats[idx, cv2.CC_STAT_AREA]
            touches_border = (x == 0 or y == 0 or x + bw >= w or y + bh >= h)
            if not touches_border and area < kept_area * 0.015:
                keep[inv_labels == idx] = 255

        return keep

    @staticmethod
    def _masks_belong_together(anchor_mask, cand_mask):
        """Return True if candidate overlaps or sits very close to the anchor cluster."""
        inter = cv2.countNonZero(cv2.bitwise_and(anchor_mask, cand_mask))
        cand_area = max(1, cv2.countNonZero(cand_mask))
        if inter / cand_area >= 0.05:
            return True

        # Check proximity with a moderate dilation
        dil_k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (31, 31))
        dilated = cv2.dilate(anchor_mask, dil_k, iterations=1)
        touch = cv2.countNonZero(cv2.bitwise_and(dilated, cand_mask))
        return (touch / cand_area) >= 0.05

    def _merge_cluster(self, candidates):
        if not candidates:
            return None, []

        # Prefer machinery/vehicle classes if any exist
        equip_cands = [c for c in candidates if c["is_equipment_class"]]
        pool = equip_cands if equip_cands else candidates

        # Score candidates by area * (0.4 + confidence) to prefer the dominant subject
        pool.sort(key=lambda c: c["area"] * (0.4 + c["confidence"]), reverse=True)

        merged = pool[0]["mask"].copy()
        used = [pool[0]]

        # Merge any overlapping/adjacent machinery masks (fixes split hood + cab detections)
        changed = True
        remaining = pool[1:]
        while changed and remaining:
            changed = False
            next_remaining = []
            for cand in remaining:
                if cand["is_equipment_class"] and cand["confidence"] >= 0.12:
                    if self._masks_belong_together(merged, cand["mask"]):
                        merged = cv2.bitwise_or(merged, cand["mask"])
                        used.append(cand)
                        changed = True
                        continue
                next_remaining.append(cand)
            remaining = next_remaining

        return self._postprocess_mask(merged), used

    def segment_with_info(self, image_or_path):
        """Return (binary_mask_or_None, metadata_dict)."""
        image = self._load_image(image_or_path)
        h, w = image.shape[:2]
        img_area = float(h * w)

        # Primary scale (640) catches whole tractors well; secondary scale (960) adds detail
        cands_640 = self._collect_candidates(image, imgsz=640, conf=self.confidence)
        mask_640, used_640 = self._merge_cluster(cands_640)

        all_used = list(used_640)
        final_mask = mask_640

        need_multiscale = (
            final_mask is None
            or (cv2.countNonZero(final_mask) / img_area) < 0.25
            or max((u["confidence"] for u in used_640), default=0.0) < 0.45
        )

        if need_multiscale:
            cands_960 = self._collect_candidates(image, imgsz=960, conf=max(0.10, self.confidence - 0.03))
            mask_960, used_960 = self._merge_cluster(cands_960)
            if mask_960 is not None:
                if final_mask is None:
                    final_mask = mask_960
                    all_used = used_960
                else:
                    # Only union masks that overlap the primary equipment cluster
                    if self._masks_belong_together(final_mask, mask_960):
                        combined = cv2.bitwise_or(final_mask, mask_960)
                        # Guard against accidentally grabbing the entire frame (>90%)
                        if cv2.countNonZero(combined) / img_area <= 0.90:
                            final_mask = self._postprocess_mask(combined)
                            all_used.extend(used_960)

        # COCO does not include many tools (sprayers, pumps, tanks). A small
        # unrelated-class mask must not silently exclude the rest of the tool.
        foreground_fallback = False
        if not any(u['is_equipment_class'] for u in all_used):
            scale = min(1.0, 640 / max(h, w))
            small = cv2.resize(image, (max(8, round(w * scale)), max(8, round(h * scale))))
            sh, sw = small.shape[:2]
            margin = max(2, round(min(sh, sw) * 0.03))
            labels = np.zeros((sh, sw), np.uint8)
            cv2.grabCut(small, labels, (margin, margin, sw - 2 * margin, sh - 2 * margin),
                        np.zeros((1, 65), np.float64), np.zeros((1, 65), np.float64),
                        5, cv2.GC_INIT_WITH_RECT)
            foreground = ((labels == cv2.GC_FGD) | (labels == cv2.GC_PR_FGD)).astype(np.uint8) * 255
            foreground = cv2.resize(foreground, (w, h), interpolation=cv2.INTER_NEAREST)
            coverage = cv2.countNonZero(foreground) / img_area
            if 0.05 <= coverage <= 0.85:
                final_mask = self._postprocess_mask(foreground)
                foreground_fallback = True
            else:
                final_mask = None

        if final_mask is None:
            return None, {
                "success": False,
                "method": "yolo11n-seg-multiscale",
                "classes": [],
                "max_confidence": 0.0,
                "coverage_ratio": 0.0,
                "mask_pixels": 0,
            }

        mask_pixels = int(cv2.countNonZero(final_mask))
        unique_classes = sorted({u["class"] for u in all_used})
        max_conf = max((u["confidence"] for u in all_used), default=0.0)

        return final_mask, {
            "success": mask_pixels > 0,
            "method": "grabcut-foreground-fallback" if foreground_fallback else "yolo11n-seg-multiscale",
            "foreground_fallback": foreground_fallback,
            "requires_mask_review": foreground_fallback,
            "classes": [] if foreground_fallback else unique_classes,
            "yolo_class_guesses": unique_classes,
            "instances_merged": len(all_used),
            "max_confidence": round(max_conf, 3),
            "coverage_ratio": round(mask_pixels / img_area, 4),
            "mask_pixels": mask_pixels,
        }

    def segment(self, image_or_path):
        """Backward-compatible wrapper returning only the binary mask."""
        mask, _ = self.segment_with_info(image_or_path)
        return mask
