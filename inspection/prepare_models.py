"""Validate bundled checkpoints and preload DINOv2 during setup."""
import os
from pathlib import Path

SERVICE = Path(__file__).resolve().parent


def main():
    os.chdir(SERVICE)
    for name in ("yolo11n-seg.pt", "models/crack/best.pt",
                 "runs/detect/runs/damage/agrivision_yolo11/weights/best.pt",
                 "agrivision_ai/zero_dce/Epoch99.pth"):
        if not (SERVICE / name).is_file():
            raise SystemExit(f"Missing bundled model: {name}. Restore it from GitHub.")
    from agrivision_ai.comparison import AgriVisionComparison
    from agrivision_ai.change_detection import _DinoV2Scorer
    engine = AgriVisionComparison()
    if not engine.crack_detector.available or not engine.damage_detector.available:
        raise SystemExit("Bundled YOLO model could not be loaded.")
    scorer = _DinoV2Scorer.get()
    if not scorer.available:
        raise SystemExit(f"DINOv2 setup failed: {scorer.error}. Check internet access and rerun setup.")
    print("Inspection models ready.")


if __name__ == "__main__":
    main()
