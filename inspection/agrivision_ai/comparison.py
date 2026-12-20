import json
import time
from pathlib import Path

import cv2
import numpy as np

from .change_detection import detect_changes_detailed, get_dinov2_status
from .damage_detection import DamageDetector
from .crack_detection import CrackDetector
from .low_light import LowLightEnhancer
from .equipment_segmentation import EquipmentSegmenter
from .view_matching import _compute_alignment_diagnostics, match_views_detailed
from .visual_report import annotate_image, create_visual_report, save_region_crops


def _determine_status(regions):
    damage_regions = [r for r in regions if r["category"] == "damage"]
    visual_regions = [r for r in regions if r["category"] == "visual_change"]
    dirt_regions = [r for r in regions if r["category"] == "wear_or_dirt"]

    if damage_regions:
        return "DAMAGE_DETECTED"
    if visual_regions:
        return "POSSIBLE_DAMAGE_DETECTED"
    if dirt_regions:
        return "MINOR_WEAR_OR_DIRT"
    return "NO_SIGNIFICANT_CHANGE"


class AgriVisionComparison:
    """End-to-end agricultural equipment before/after inspection pipeline."""

    def __init__(self, load_yolo_damage=True):
        self.crack_detector = CrackDetector()
        self.low_light = LowLightEnhancer()
        self.segmenter = EquipmentSegmenter()
        self.damage_detector = DamageDetector() if load_yolo_damage else None

    def engine_status(self):
        return {
            "dinov2": get_dinov2_status(),
            "zero_dce": self.low_light.status(),
            "crack_detector": self.crack_detector.status(),
            "segmentation": {"model": "yolo11n-seg (multiscale)", "available": True},
            "experimental_yolo_damage": {
                "available": bool(self.damage_detector and self.damage_detector.available),
                "note": "Trained on car damage classes; experimental hints only.",
            },
        }

    def compare(
        self,
        before_path,
        after_path,
        output_dir="runs/comparison",
        sensitivity="balanced",
        use_dinov2=True,
        ignore_dirt=False,
        use_yolo_damage=False,
        enable_ecc=True,
        use_zero_dce=False,
        use_crack_detection=True,
    ):
        t0 = time.perf_counter()

        output_dir = Path(output_dir)
        output_dir.mkdir(parents=True, exist_ok=True)

        before_path = Path(before_path)
        after_path = Path(after_path)

        before = cv2.imread(str(before_path))
        after = cv2.imread(str(after_path))

        if before is None or after is None:
            raise FileNotFoundError("Could not load input images.")

        enhancement_artifacts = {}
        if use_zero_dce:
            cv2.imwrite(str(output_dir / "original_before.png"), before)
            cv2.imwrite(str(output_dir / "original_after.png"), after)
            before = self.low_light.enhance(before)
            after = self.low_light.enhance(after)
            enhancement_artifacts = {"original_before": "original_before.png",
                                     "original_after": "original_after.png"}

        # Save normalized input copies for reliable frontend serving
        cv2.imwrite(str(output_dir / "before.jpg"), before)
        cv2.imwrite(str(output_dir / "after.jpg"), after)

        report = {
            "before_image": str(before_path),
            "after_image": str(after_path),
            "image_size": {"width": int(before.shape[1]), "height": int(before.shape[0])},
            "options": {
                "sensitivity": sensitivity,
                "use_dinov2": bool(use_dinov2),
                "ignore_dirt": bool(ignore_dirt),
                "use_yolo_damage": bool(use_yolo_damage),
                "enable_ecc": bool(enable_ecc),
                "use_zero_dce": bool(use_zero_dce),
                "use_crack_detection": bool(use_crack_detection),
            },
            "view_matching": {
                "success": False,
                "inlier_matches": 0,
                "quality_score": 0.0,
            },
            "equipment_segmentation": {
                "success": False,
            },
            "metrics": {},
            "inspection_status": "NOT_COMPARABLE",
            "summary": {
                "total_regions": 0,
                "damage_regions": 0,
                "visual_change_regions": 0,
                "wear_or_dirt_regions": 0,
                "high_severity_regions": 0,
            },
            "new_damage": [],
            "change_percentage": 0.0,
            "damage_percentage": 0.0,
            "experimental_yolo_detections": [],
            "crack_detections": [],
            "crack_detection": {"requested": bool(use_crack_detection), "used": False, **self.crack_detector.status()},
            "low_light_enhancement": {"used": bool(use_zero_dce), **self.low_light.status()},
            "artifacts": dict(enhancement_artifacts),
            "processing_time_ms": 0,
            "limitations": [],
        }

        # STEP 1: Multi-scale equipment segmentation on both images
        before_mask, before_seg_info = self.segmenter.segment_with_info(before)
        after_mask, after_seg_info = self.segmenter.segment_with_info(after)

        if before_seg_info.get("foreground_fallback") or after_seg_info.get("foreground_fallback"):
            report["limitations"].append("Generic foreground fallback used because the tool is outside the equipment classes. Review the Equipment Mask view.")

        # If segmentation failed on one view, still try alignment and reuse the valid mask as fallback
        seg_fallback = False
        if before_mask is None and after_mask is None:
            report["inspection_status"] = "NOT_COMPARABLE"
            report["equipment_segmentation"] = {
                "success": False,
                "before": before_seg_info,
                "after": after_seg_info,
            }
            report["limitations"].append(
                "Equipment segmentation failed in both images. Try a clearer photo showing the equipment body."
            )
            report["processing_time_ms"] = int((time.perf_counter() - t0) * 1000)
            self.save_report(report, output_dir)
            return report

        if before_mask is not None:
            cv2.imwrite(str(output_dir / "before_equipment_mask.png"), before_mask)
        if after_mask is not None:
            cv2.imwrite(str(output_dir / "after_equipment_mask.png"), after_mask)

        # STEP 2: Mask-guided view alignment (SIFT + bidirectional FLANN + USAC_MAGSAC + ECC)
        align = match_views_detailed(
            before,
            after,
            before_mask=before_mask,
            after_mask=after_mask,
            output_path=output_dir / "aligned_after.jpg",
            enable_ecc=enable_ecc,
        )

        report["view_matching"] = {
            "success": align["success"],
            "inlier_matches": align["inliers"],
            "total_good_matches": align["total_good_matches"],
            "inlier_ratio": align["inlier_ratio"],
            "reproj_error_px": align["reproj_error_px"],
            "transform_type": align["transform_type"],
            "used_mask_guidance": align["used_mask_guidance"],
            "ecc_refined": align["ecc_refined"],
            "ecc_correlation": align["ecc_correlation"],
            "edge_f1": align["edge_f1"],
            "quality_score": align["quality_score"],
        }

        if not align["success"]:
            report["inspection_status"] = "NOT_COMPARABLE"
            report["limitations"].append(
                "Could not reliably align the two views. Capture photos from a similar angle."
            )
            report["processing_time_ms"] = int((time.perf_counter() - t0) * 1000)
            self.save_report(report, output_dir)
            return report

        homography = align["homography"]
        aligned_after = align["aligned_after"]
        height, width = before.shape[:2]

        # STEP 3: Warp AFTER mask & build common equipment mask
        if after_mask is not None:
            aligned_after_mask = cv2.warpPerspective(
                after_mask, homography, (width, height), flags=cv2.INTER_NEAREST
            )
        else:
            aligned_after_mask = before_mask.copy()
            seg_fallback = True

        if before_mask is None:
            before_mask = aligned_after_mask.copy()
            seg_fallback = True

        # Common equipment region with slight cleanup
        common_mask = cv2.bitwise_and(before_mask, aligned_after_mask)
        common_mask = cv2.erode(common_mask, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)), iterations=1)

        valid_pixels = int(cv2.countNonZero(common_mask))
        before_pixels = int(cv2.countNonZero(before_mask))
        after_warped_pixels = int(cv2.countNonZero(aligned_after_mask))
        union_pixels = int(cv2.countNonZero(cv2.bitwise_or(before_mask, aligned_after_mask)))
        overlap_ratio = valid_pixels / max(1, before_pixels)
        iou_ratio = valid_pixels / max(1, union_pixels)

        # If YOLO gave a slightly clipped mask on one frame, warn cleanly
        cv2.imwrite(str(output_dir / "aligned_after_mask.png"), aligned_after_mask)
        cv2.imwrite(str(output_dir / "common_equipment_mask.png"), common_mask)

        # Generate alignment diagnostic visuals
        align_overlay, edge_view, _ = _compute_alignment_diagnostics(before, aligned_after, common_mask)
        cv2.imwrite(str(output_dir / "alignment_overlay.jpg"), align_overlay)
        cv2.imwrite(str(output_dir / "edge_alignment.jpg"), edge_view)

        # Build visual equipment mask overlay for UI
        mask_vis = aligned_after.copy()
        inside = common_mask > 0
        tint = np.zeros_like(mask_vis)
        tint[:, :] = (166, 184, 20)
        mask_vis[inside] = cv2.addWeighted(mask_vis, 0.72, tint, 0.28, 0)[inside]
        mask_vis[~inside] = (mask_vis[~inside].astype(np.float32) * 0.28).astype(np.uint8)
        contours, _ = cv2.findContours(common_mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        cv2.drawContours(mask_vis, contours, -1, (180, 255, 190), 2, cv2.LINE_AA)
        cv2.imwrite(str(output_dir / "equipment_mask_overlay.jpg"), mask_vis)

        report["equipment_segmentation"] = {
            "success": valid_pixels > 0,
            "common_equipment_pixels": valid_pixels,
            "before_equipment_pixels": before_pixels,
            "after_warped_pixels": after_warped_pixels,
            "overlap_ratio": round(overlap_ratio, 4),
            "mask_iou": round(iou_ratio, 4),
            "fallback_single_mask": seg_fallback,
            "before": before_seg_info,
            "after": after_seg_info,
        }

        if valid_pixels < 1500 or overlap_ratio < 0.25:
            report["inspection_status"] = "NOT_COMPARABLE"
            report["limitations"].append(
                "Insufficient common equipment area after alignment."
            )
            report["processing_time_ms"] = int((time.perf_counter() - t0) * 1000)
            self.save_report(report, output_dir)
            return report

        if use_crack_detection and self.crack_detector.available:
            report["crack_detections"] = self.crack_detector.detect_new(before, aligned_after, common_mask)
            report["crack_detection"]["used"] = True
            crack_view = aligned_after.copy()
            for candidate in report["crack_detections"]:
                x1, y1, x2, y2 = [int(v) for v in candidate["bbox"]]
                color = (0, 80, 255) if candidate["is_new_vs_before"] else (0, 200, 220)
                cv2.rectangle(crack_view, (x1, y1), (x2, y2), color, 2)
                label = "NEW" if candidate["is_new_vs_before"] else "existing"
                cv2.putText(crack_view, f"{candidate['class']} {label}",
                            (x1, max(15, y1 - 5)), cv2.FONT_HERSHEY_SIMPLEX, 0.5, color, 1, cv2.LINE_AA)
            cv2.imwrite(str(output_dir / "crack_candidates.jpg"), crack_view)
            enhancement_artifacts["crack_candidates"] = "crack_candidates.jpg"
            report["limitations"].append("Crack detections are unverified candidates; dataset test accuracy does not establish accuracy on agricultural machinery.")
        elif use_crack_detection:
            report["limitations"].append("Crack detector weights are unavailable; crack inference was skipped.")

        # STEP 4: Hybrid DINOv2 + Shift-Tolerant Multi-Cue Change Detection
        det = detect_changes_detailed(
            before,
            aligned_after,
            output_path=output_dir / "change_mask.png",
            heatmap_path=output_dir / "heatmap_overlay.jpg",
            valid_mask=common_mask,
            sensitivity=sensitivity,
            use_dinov2=use_dinov2,
            ignore_dirt=ignore_dirt,
        )

        regions = det["regions"]
        # Appearance differences do not establish physical damage or its type.
        for region in regions:
            region["source"] = "appearance_change"
            if region["category"] == "damage":
                region["category"] = "visual_change"
                region["label"] = "Surface appearance change"
                region["reason"] = "Color/texture changed; paint wear, dirt, lighting or damage require visual review."
        for candidate in report["crack_detections"]:
            if not candidate["is_new_vs_before"]:
                continue
            x1, y1, x2, y2 = [int(v) for v in candidate["bbox"]]
            area = candidate.get("area", (x2 - x1) * (y2 - y1))
            regions.insert(0, {"x": x1, "y": y1, "width": x2 - x1, "height": y2 - y1,
                "area": area, "area_pct": round(area / valid_pixels * 100, 2),
                "category": "visual_change", "label": "Possible crack - review required",
                "severity": "medium", "confidence": candidate["confidence"],
                "source": candidate["source"],
                "reason": "New thin dark line relative to BEFORE; unverified structural cue." if candidate["source"] == "structural_line_cue" else "Crack-model candidate absent in BEFORE; visual confirmation required.",
                "metrics": {"detector_source": candidate["source"]}})
        for idx, region in enumerate(regions, 1):
            region["id"] = idx
        det["damage_percentage"] = 0.0
        report["change_percentage"] = det["changed_percentage"]
        report["damage_percentage"] = det["damage_percentage"]
        report["metrics"] = det["metrics"]

        # STEP 5: Visual report & region zoom crops
        status = _determine_status(regions)
        report["inspection_status"] = status

        annotated = create_visual_report(
            before,
            aligned_after,
            regions,
            output_path=output_dir / "visual_report.jpg",
            common_mask=common_mask,
            status_label=status,
        )
        cv2.imwrite(str(output_dir / "annotated_after.jpg"), annotated)

        crop_map = save_region_crops(
            before, aligned_after, det["heatmap_overlay"], regions, output_dir / "crops"
        )

        # STEP 6: Optional experimental YOLO car-damage hints (diffed vs BEFORE)
        yolo_results = []
        if use_yolo_damage and self.damage_detector and self.damage_detector.available:
            yolo_results = self.damage_detector.detect_new(before, aligned_after)
        report["experimental_yolo_detections"] = yolo_results

        # STEP 7: Populate structured findings
        for r in regions:
            rid = r["id"]
            report["new_damage"].append(
                {
                    "id": rid,
                    "region": {
                        "x": r["x"],
                        "y": r["y"],
                        "width": r["width"],
                        "height": r["height"],
                        "area": r["area"],
                        "area_pct": r["area_pct"],
                    },
                    "category": r["category"],
                    "source": r.get("source"),
                    "label": r["label"],
                    "severity": r["severity"],
                    "confidence": r["confidence"],
                    "reason": r["reason"],
                    "metrics": r["metrics"],
                    "crops": crop_map.get(rid, {}),
                    "status": "POSSIBLE_NEW_DAMAGE" if r["category"] == "damage" else r["category"].upper(),
                    "verification": "MANUAL_REQUIRED",
                }
            )

        report["summary"] = {
            "total_regions": len(regions),
            "damage_regions": sum(1 for r in regions if r["category"] == "damage"),
            "visual_change_regions": sum(1 for r in regions if r["category"] == "visual_change"),
            "wear_or_dirt_regions": sum(1 for r in regions if r["category"] == "wear_or_dirt"),
            "high_severity_regions": sum(1 for r in regions if r["severity"] == "high"),
        }

        report["artifacts"] = {
            **enhancement_artifacts,
            "before": "before.jpg",
            "after": "after.jpg",
            "aligned_after": "aligned_after.jpg",
            "annotated_after": "annotated_after.jpg",
            "heatmap_overlay": "heatmap_overlay.jpg",
            "equipment_mask_overlay": "equipment_mask_overlay.jpg",
            "alignment_overlay": "alignment_overlay.jpg",
            "edge_alignment": "edge_alignment.jpg",
            "visual_report": "visual_report.jpg",
            "change_mask": "change_mask.png",
            "common_equipment_mask": "common_equipment_mask.png",
            "report_json": "inspection_report.json",
        }

        report["limitations"].extend(
            [
                "Visual changes are flagged probabilistically and require human sign-off for rental decisions.",
                "Homography/affine alignment may leave minor residual parallax on highly 3D non-planar parts.",
                "Heavy mud, shadows, or water reflections can mimic surface damage even after color normalization.",
            ]
        )
        if not det["metrics"].get("dinov2_used"):
            report["limitations"].append(
                "DINOv2 semantic encoder was not active for this run; accuracy is higher with DINOv2 enabled."
            )
        if use_yolo_damage:
            report["limitations"].append(
                "Optional YOLO damage model was trained on car damage classes, not agricultural machinery."
            )

        report["processing_time_ms"] = int((time.perf_counter() - t0) * 1000)
        self.save_report(report, output_dir)
        return report

    @staticmethod
    def save_report(report, output_dir):
        report_path = Path(output_dir) / "inspection_report.json"
        with open(report_path, "w", encoding="utf-8") as file:
            json.dump(report, file, indent=2)
        print(f"\nInspection report saved: {report_path}")
