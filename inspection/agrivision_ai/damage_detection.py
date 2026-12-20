from pathlib import Path
from ultralytics import YOLO


# Existing trained YOLO11 model (car damage classes — experimental on machinery)
MODEL_PATH = (
    Path(__file__).resolve().parents[1]
    / "runs"
    / "detect"
    / "runs"
    / "damage"
    / "agrivision_yolo11"
    / "weights"
    / "best.pt"
)


def _iou(box_a, box_b):
    ax1, ay1, ax2, ay2 = box_a
    bx1, by1, bx2, by2 = box_b
    ix1, iy1 = max(ax1, bx1), max(ay1, by1)
    ix2, iy2 = min(ax2, bx2), min(ay2, by2)
    iw, ih = max(0.0, ix2 - ix1), max(0.0, iy2 - iy1)
    inter = iw * ih
    if inter <= 0:
        return 0.0
    area_a = max(1e-6, (ax2 - ax1) * (ay2 - ay1))
    area_b = max(1e-6, (bx2 - bx1) * (by2 - by1))
    return inter / (area_a + area_b - inter)


class DamageDetector:
    """Optional experimental YOLO11 car-damage detector with before/after diffing."""

    def __init__(self, model_path=MODEL_PATH, confidence=0.30):
        self.model_path = Path(model_path)
        self.confidence = confidence
        self.model = None
        self.available = False
        if self.model_path.exists():
            try:
                self.model = YOLO(str(self.model_path))
                self.available = True
            except Exception:
                self.available = False

    def detect(self, image_or_path):
        """Detect model-trained car-damage classes (experimental on equipment)."""
        if not self.available or self.model is None:
            return []

        source = image_or_path if not isinstance(image_or_path, Path) else str(image_or_path)
        results = self.model.predict(
            source=source,
            conf=self.confidence,
            imgsz=640,
            verbose=False,
        )

        detections = []
        for result in results:
            if result.boxes is None:
                continue
            for box in result.boxes:
                class_id = int(box.cls[0])
                confidence = float(box.conf[0])
                x1, y1, x2, y2 = box.xyxy[0].tolist()
                detections.append(
                    {
                        "class": self.model.names[class_id],
                        "confidence": round(confidence, 3),
                        "bbox": [round(x1, 1), round(y1, 1), round(x2, 1), round(y2, 1)],
                        "status": "experimental_unverified",
                    }
                )
        return detections

    def detect_new(self, before_image, aligned_after_image, iou_threshold=0.35):
        """Return detections appearing in aligned_after that were not in before."""
        if not self.available:
            return []

        before_dets = self.detect(before_image)
        after_dets = self.detect(aligned_after_image)

        filtered = []
        for det in after_dets:
            already_present = any(
                b["class"] == det["class"] and _iou(b["bbox"], det["bbox"]) >= iou_threshold
                for b in before_dets
            )
            det_out = dict(det)
            det_out["is_new_vs_before"] = not already_present
            filtered.append(det_out)

        return filtered
