"""Zero-DCE inference using the bundled upstream architecture and checkpoint."""
from pathlib import Path

import cv2
import numpy as np
import torch

from .zero_dce.model import enhance_net_nopool


class LowLightEnhancer:
    def __init__(self):
        self.weights = Path(__file__).parent / "zero_dce" / "Epoch99.pth"
        self.device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
        self.model = None

    def status(self):
        return {"model": "Zero-DCE", "available": self.weights.is_file(),
                "loaded": self.model is not None, "device": str(self.device)}

    def enhance(self, image):
        if self.model is None:
            model = enhance_net_nopool()
            model.load_state_dict(torch.load(self.weights, map_location="cpu", weights_only=True))
            self.model = model.to(self.device).eval()
        # Estimate curves at bounded resolution, then apply them at original size.
        height, width = image.shape[:2]
        scale = min(1.0, 640 / max(height, width))
        rgb = cv2.cvtColor(image, cv2.COLOR_BGR2RGB).astype(np.float32) / 255.0
        small = cv2.resize(rgb, (max(1, round(width * scale)), max(1, round(height * scale))))
        tensor = torch.from_numpy(small.transpose(2, 0, 1).copy()).unsqueeze(0).to(self.device)
        with torch.inference_mode():
            _, _, curves = self.model(tensor)
        curves = curves[0].cpu().numpy().transpose(1, 2, 0)
        result = rgb.copy()
        for curve in np.split(curves, 8, axis=2):
            curve = cv2.resize(curve, (width, height), interpolation=cv2.INTER_LINEAR)
            result += curve * (result * result - result)
        return cv2.cvtColor(np.clip(np.rint(result * 255), 0, 255).astype(np.uint8), cv2.COLOR_RGB2BGR)
