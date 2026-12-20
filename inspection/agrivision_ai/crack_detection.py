"""Crack-specific detector trained on the supplied Roboflow dataset."""
from pathlib import Path

import cv2
import numpy as np

from .damage_detection import DamageDetector

MODEL_PATH = Path(__file__).resolve().parents[1] / 'models' / 'crack' / 'best.pt'


class CrackDetector(DamageDetector):
    def __init__(self):
        super().__init__(model_path=MODEL_PATH, confidence=0.30)

    def status(self):
        return {'available': self.available, 'model': 'YOLO11n crack',
                'note': 'Crack candidates require visual confirmation on machinery.'}

    def detect_new(self, before_image, aligned_after_image, valid_mask=None):
        detections = super().detect_new(before_image, aligned_after_image)
        if valid_mask is not None:
            height, width = valid_mask.shape[:2]
            detections = [d for d in detections if valid_mask[
                min(height - 1, max(0, int((d['bbox'][1] + d['bbox'][3]) / 2))),
                min(width - 1, max(0, int((d['bbox'][0] + d['bbox'][2]) / 2)))
            ] > 0]
        # Reject broad scene/object boxes rather than presenting them as cracks.
        height, width = aligned_after_image.shape[:2]
        detections = [d for d in detections if
                      (d['bbox'][2] - d['bbox'][0]) * (d['bbox'][3] - d['bbox'][1]) <= height * width * 0.20]
        for detection in detections:
            detection['status'] = 'crack_candidate_unverified'
            detection['source'] = 'yolo_crack'
        for candidate in find_new_dark_lines(before_image, aligned_after_image, valid_mask):
            # Preserve genuine localized neural detections; avoid duplicate cues.
            from .damage_detection import _iou
            if not any(_iou(candidate['bbox'], d['bbox']) > 0.25 for d in detections):
                detections.append(candidate)
        return detections


def find_new_dark_lines(before, after, valid_mask=None):
    """Uncalibrated structural cues, separate from learned crack predictions.

    Black-hat contrast removes broad shading; a dilated BEFORE response tolerates
    small alignment error and excludes existing text, seams, hoses and edges.
    This is a conservative line cue, not a confirmed crack classifier.
    """
    h, w = after.shape[:2]
    diagonal = float(np.hypot(h, w))
    kernel_size = max(9, min(41, int(diagonal * 0.017) | 1))
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (kernel_size, kernel_size))
    def contrast(image):
        return cv2.morphologyEx(cv2.cvtColor(image, cv2.COLOR_BGR2GRAY), cv2.MORPH_BLACKHAT, kernel)
    prior = contrast(before)
    current = contrast(after)
    tolerance = max(3, int(diagonal * 0.005) | 1)
    prior = cv2.dilate(prior, np.ones((tolerance, tolerance), np.uint8))
    line_mask = ((current > 55) & (current.astype(np.int16) - prior.astype(np.int16) > 35)).astype(np.uint8) * 255
    if valid_mask is not None:
        interior = cv2.erode(valid_mask, np.ones((5, 5), np.uint8))
        line_mask = cv2.bitwise_and(line_mask, interior)
    line_mask[:3] = line_mask[-3:] = 0
    line_mask[:, :3] = line_mask[:, -3:] = 0
    line_mask = cv2.morphologyEx(line_mask, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
    count, labels, stats, _ = cv2.connectedComponentsWithStats(line_mask)
    candidates = []
    for idx in range(1, count):
        x, y, bw, bh, area = map(int, stats[idx])
        span = max(bw, bh)
        if area < 40 or span < max(40, diagonal * 0.04):
            continue
        ys, xs = np.where(labels == idx)
        eigenvalues = np.linalg.eigvalsh(np.cov(np.stack([xs, ys])))
        elongation = float(np.sqrt(eigenvalues[1] / max(1.0, eigenvalues[0])))
        if elongation < 5 or area / span > max(6, diagonal * 0.004):
            continue
        candidates.append({'class': 'crack-like line', 'confidence': None,
                           'bbox': [x, y, x + bw, y + bh], 'area': area,
                           'is_new_vs_before': True, 'source': 'structural_line_cue',
                           'status': 'structural_candidate_unverified'})
    return candidates
